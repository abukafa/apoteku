import { Elysia } from "elysia";

export interface TrafficPoint {
  ts: number;
  label: string;
  rps: number;
  avgMs: number;
}

const MAX_POINTS = 24;
const trafficHistory: TrafficPoint[] = [];

let currentWindowStart = Math.floor(Date.now() / 1000);
let currentWindowCount = 0;
let currentWindowLatencySum = 0;

let totalRequests = 0;
let errorRequests = 0;
let lastKnownRps = 0;
let lastKnownAvgMs = 12;

function flushWindow(nowSec: number) {
  if (nowSec <= currentWindowStart) return;
  const elapsed = Math.max(1, nowSec - currentWindowStart);
  const rps = Math.round(currentWindowCount / elapsed);
  const avgMs =
    currentWindowCount > 0 ? Math.round(currentWindowLatencySum / currentWindowCount) : lastKnownAvgMs;

  lastKnownRps = rps;
  lastKnownAvgMs = avgMs;

  const d = new Date(currentWindowStart * 1000);
  const label = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;

  trafficHistory.push({
    ts: currentWindowStart * 1000,
    label,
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

export function getTelemetrySnapshot() {
  flushWindow(Math.floor(Date.now() / 1000));
  const uptimePercent =
    totalRequests > 0
      ? Math.max(95, Math.min(100, Number((((totalRequests - errorRequests) / totalRequests) * 100).toFixed(2))))
      : 99.98;

  // Ensure chart always has at least 12 points for smooth SVG rendering
  const series = [...trafficHistory];
  if (series.length < 12) {
    const now = Date.now();
    while (series.length < 12) {
      const idx = 12 - series.length;
      const t = new Date(now - idx * 5000);
      series.unshift({
        ts: t.getTime(),
        label: `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`,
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

export const telemetryMiddleware = new Elysia({ name: "console-telemetry" })
  .derive({ as: "global" }, () => ({
    _reqStartMs: performance.now()
  }))
  .onAfterResponse({ as: "global" }, ({ _reqStartMs, set }) => {
    const duration = typeof _reqStartMs === "number" ? Math.max(1, performance.now() - _reqStartMs) : 10;
    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec > currentWindowStart) {
      flushWindow(nowSec);
    }
    currentWindowCount++;
    currentWindowLatencySum += duration;
    totalRequests++;
    const status = Number(set.status || 200);
    if (status >= 500) {
      errorRequests++;
    }
  });
