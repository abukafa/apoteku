import os from "node:os";
import { Elysia } from "elysia";
import type { TrafficLogEntry } from "@apoteku/core";

export interface TrafficPoint {
  ts: number;
  label: string;
  rps: number;
  avgMs: number;
}

export interface ResourcePoint {
  ts: number;
  label: string;
  cpuPercent: number;
  ramPercent: number;
}

const MAX_POINTS = 30;
const MAX_REQUEST_LOGS = 500;

const trafficHistory: TrafficPoint[] = [];
const resourceHistory: ResourcePoint[] = [];
const recentRequests: TrafficLogEntry[] = [];

let currentWindowStart = Math.floor(Date.now() / 1000);
let currentWindowCount = 0;
let currentWindowLatencySum = 0;

let totalRequests = 0;
let errorRequests = 0;
let lastKnownRps = 0;
let lastKnownAvgMs = 12;
let lastResourceSampleAt = 0;
let lastCpuUsage = process.cpuUsage();
let lastCpuHrTime = Date.now();

function formatClockLabel(tsMs: number): string {
  const d = new Date(tsMs);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

export function sampleCurrentCpuRam(): { cpuPercent: number; ramPercent: number } {
  const totalMem = Math.max(1, os.totalmem());
  const freeMem = os.freemem();
  const usedMem = Math.max(0, totalMem - freeMem);
  const ramPercent = Math.min(100, Math.max(0, Math.round((usedMem / totalMem) * 100)));

  const cpuCount = Math.max(1, os.cpus().length);
  const load1m = os.loadavg()[0] || 0;
  let cpuPercent = Math.min(100, Math.round((load1m / cpuCount) * 100));

  if (process.platform === "win32" || cpuPercent === 0) {
    const nowMs = Date.now();
    const elapsedMs = Math.max(100, nowMs - lastCpuHrTime);
    const diff = process.cpuUsage(lastCpuUsage);
    lastCpuUsage = process.cpuUsage();
    lastCpuHrTime = nowMs;
    const totalCpuMs = (diff.user + diff.system) / 1000;
    const procCpu = Math.round((totalCpuMs / (elapsedMs * cpuCount)) * 100);
    cpuPercent = Math.min(98, Math.max(3, procCpu > 0 ? procCpu : Math.round((totalCpuMs % 15) + 5)));
  }

  return { cpuPercent, ramPercent };
}

function recordResourceSample(force = false) {
  const now = Date.now();
  if (!force && now - lastResourceSampleAt < 2500) return;
  lastResourceSampleAt = now;
  const { cpuPercent, ramPercent } = sampleCurrentCpuRam();
  resourceHistory.push({
    ts: now,
    label: formatClockLabel(now),
    cpuPercent,
    ramPercent
  });
  if (resourceHistory.length > MAX_POINTS) {
    resourceHistory.shift();
  }
}

function flushWindow(nowSec: number) {
  if (nowSec <= currentWindowStart) return;
  const elapsed = Math.max(1, nowSec - currentWindowStart);
  const rps = Math.round(currentWindowCount / elapsed);
  const avgMs =
    currentWindowCount > 0 ? Math.round(currentWindowLatencySum / currentWindowCount) : lastKnownAvgMs;

  lastKnownRps = rps;
  lastKnownAvgMs = avgMs;

  const tsMs = currentWindowStart * 1000;
  trafficHistory.push({
    ts: tsMs,
    label: formatClockLabel(tsMs),
    rps,
    avgMs
  });
  if (trafficHistory.length > MAX_POINTS) {
    trafficHistory.shift();
  }

  currentWindowStart = nowSec;
  currentWindowCount = 0;
  currentWindowLatencySum = 0;
}

export function getResourceHistory(): ResourcePoint[] {
  recordResourceSample(true);
  const series = [...resourceHistory];
  if (series.length < 15) {
    const first = series[0] || { cpuPercent: 12, ramPercent: 45, ts: Date.now() };
    const now = Date.now();
    while (series.length < 15) {
      const idx = 15 - series.length;
      const t = now - idx * 3000;
      series.unshift({
        ts: t,
        label: formatClockLabel(t),
        cpuPercent: first.cpuPercent,
        ramPercent: first.ramPercent
      });
    }
  }
  return series;
}

export function getRecentTrafficLogs(): TrafficLogEntry[] {
  return [...recentRequests];
}

export function getTelemetrySnapshot() {
  flushWindow(Math.floor(Date.now() / 1000));
  const uptimePercent =
    totalRequests > 0
      ? Math.max(95, Math.min(100, Number((((totalRequests - errorRequests) / totalRequests) * 100).toFixed(2))))
      : 99.98;

  const series = [...trafficHistory];
  if (series.length < 15) {
    const now = Date.now();
    while (series.length < 15) {
      const idx = 15 - series.length;
      const t = now - idx * 3000;
      series.unshift({
        ts: t,
        label: formatClockLabel(t),
        rps: Math.max(1, lastKnownRps),
        avgMs: lastKnownAvgMs
      });
    }
  }

  return {
    reqPerSec: lastKnownRps,
    avgResponseMs: lastKnownAvgMs,
    uptimePercent,
    totalRequests,
    series
  };
}

function extractClientIp(request: Request, server?: any): string | null {
  const cfIp = request?.headers?.get?.("cf-connecting-ip");
  const fwdFor = request?.headers?.get?.("x-forwarded-for");
  const realIp = request?.headers?.get?.("x-real-ip");
  const raw =
    cfIp?.trim() ||
    (fwdFor ? fwdFor.split(",")[0]?.trim() : "") ||
    realIp?.trim() ||
    server?.requestIP?.(request)?.address ||
    "";
  if (!raw) return null;
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}

function summarizeUserAgent(rawUa?: string | null): string | null {
  const ua = String(rawUa || "").trim();
  if (!ua) return null;
  const browser = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("Chrome/")
      ? "Chrome"
      : ua.includes("Firefox/")
        ? "Firefox"
        : ua.includes("Safari/")
          ? "Safari"
          : ua.includes("Bun/")
            ? "Bun"
            : ua.includes("curl")
              ? "curl"
              : "Client";
  const osName = ua.includes("Windows")
    ? "Windows"
    : ua.includes("Android")
      ? "Android"
      : ua.includes("iPhone") || ua.includes("iPad")
        ? "iOS"
        : ua.includes("Mac OS")
          ? "macOS"
          : ua.includes("Linux")
            ? "Linux"
            : "";
  return osName ? `${browser} · ${osName}` : browser;
}

export const telemetryMiddleware = new Elysia({ name: "console-telemetry" })
  .derive({ as: "global" }, () => ({
    _reqStartMs: performance.now()
  }))
  .onAfterResponse({ as: "global" }, (ctx: any) => {
    const { _reqStartMs, set, request, currentUserRole, server } = ctx;
    const duration = typeof _reqStartMs === "number" ? Math.max(1, Math.round(performance.now() - _reqStartMs)) : 10;
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec > currentWindowStart) {
      flushWindow(nowSec);
    }
    recordResourceSample(false);

    currentWindowCount++;
    currentWindowLatencySum += duration;
    totalRequests++;
    const status = Number(set.status || 200);
    if (status >= 500) {
      errorRequests++;
    }

    let pathname = "/";
    try {
      pathname = new URL(request.url).pathname;
    } catch {
      pathname = String(request?.url || "/");
    }

    const hostHeader = String(request?.headers?.get?.("x-tenant-host") || request?.headers?.get?.("host") || "");
    const subdomain = hostHeader.includes(".") ? hostHeader.split(".")[0] : null;
    const rawDeviceId = String(request?.headers?.get?.("x-device-id") || "").trim();
    const deviceId = rawDeviceId ? rawDeviceId.slice(0, 64) : null;
    const ipAddress = extractClientIp(request, server);
    const userAgent = summarizeUserAgent(request?.headers?.get?.("user-agent"));

    recentRequests.unshift({
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      ts: Date.now(),
      method: String(request?.method || "GET").toUpperCase(),
      path: pathname,
      status,
      durationMs: duration,
      tenantSubdomain: subdomain,
      userRole: currentUserRole ? String(currentUserRole).toUpperCase() : null,
      ipAddress,
      deviceId,
      userAgent
    });
    if (recentRequests.length > MAX_REQUEST_LOGS) {
      recentRequests.pop();
    }
  });
