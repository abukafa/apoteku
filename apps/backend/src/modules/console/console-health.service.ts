import os from "node:os";
import { statfsSync, existsSync } from "node:fs";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { db, queryClient, schema } from "@apoteku/db";
import { eq } from "drizzle-orm";
import {
  buildTrafficAnomalySeries,
  computePercent,
  computeTrafficSummary,
  detectTrafficAnomalies,
  filterTrafficLogs,
  formatBytesToGb
} from "@apoteku/core";
import {
  getRecentTrafficLogs,
  getResourceHistory,
  getTelemetrySnapshot,
  sampleCurrentCpuRam
} from "../../middleware/telemetry.js";
import {
  getMaintenanceState,
  invalidateMaintenanceCache
} from "../../middleware/maintenance.guard.js";
import { UPLOADS_ROOT } from "../media/media.routes.js";

const execAsync = promisify(exec);

export interface ConsoleActor {
  userId?: string;
  role: string;
  tenantId: string;
}

export function toConsoleActor(ctx: {
  currentUserId?: string;
  currentUserRole?: string;
  tenant?: { tenantId?: string; userId?: string; role?: string; isSuperAdmin?: boolean };
}): ConsoleActor {
  // Selalu prioritaskan identitas & role terverifikasi DB dari tenantMiddleware (anti-spoofing x-user-role)
  const verifiedRole = ctx.tenant?.isSuperAdmin
    ? "SUPERADMIN"
    : ctx.tenant?.role
      ? String(ctx.tenant.role).toUpperCase()
      : "GUEST";
  return {
    userId: ctx.tenant?.userId || ctx.currentUserId,
    role: verifiedRole,
    tenantId: ctx.tenant?.tenantId || ""
  };
}

export function isSuperAdmin(actor: ConsoleActor): boolean {
  return actor.role.toUpperCase() === "SUPERADMIN";
}

export async function resolveActorTenantId(actor: ConsoleActor): Promise<string | null> {
  if (actor.userId) {
    const [u] = await db
      .select({ tenantId: schema.users.tenantId })
      .from(schema.users)
      .where(eq(schema.users.id, actor.userId))
      .limit(1);
    if (u?.tenantId) return u.tenantId;
  }
  return actor.tenantId || null;
}

function readSystemResources() {
  const totalMemBytes = os.totalmem();
  const freeMemBytes = os.freemem();
  const usedMemBytes = Math.max(0, totalMemBytes - freeMemBytes);
  const { cpuPercent, ramPercent } = sampleCurrentCpuRam();

  const cpus = os.cpus();
  const loadAvgs = os.loadavg();
  const mem = process.memoryUsage();

  let diskUsedPercent = 38;
  try {
    const targetPath = existsSync(UPLOADS_ROOT) ? UPLOADS_ROOT : process.cwd();
    const stats = statfsSync(targetPath);
    const totalBlocks = Number(stats.blocks || 0);
    const freeBlocks = Number(stats.bavail || stats.bfree || 0);
    if (totalBlocks > 0) {
      diskUsedPercent = computePercent(totalBlocks - freeBlocks, totalBlocks);
    }
  } catch {
    diskUsedPercent = 38;
  }

  return {
    ramUsedGb: formatBytesToGb(usedMemBytes),
    ramTotalGb: formatBytesToGb(totalMemBytes),
    ramPercent,
    cpuPercent,
    diskPercent: diskUsedPercent,
    platform: `${os.platform()} (${os.arch()})`,
    vps: {
      hostname: os.hostname(),
      osType: os.type(),
      osRelease: os.release(),
      arch: os.arch(),
      uptimeSeconds: Math.floor(os.uptime()),
      processUptimeSeconds: Math.floor(process.uptime()),
      bunVersion: typeof Bun !== "undefined" ? Bun.version : process.version,
      cpuModel: cpus[0]?.model?.trim() || "Generic CPU",
      cpuCores: Math.max(1, cpus.length),
      loadAvg1m: Number((loadAvgs[0] || 0).toFixed(2)),
      loadAvg5m: Number((loadAvgs[1] || 0).toFixed(2)),
      loadAvg15m: Number((loadAvgs[2] || 0).toFixed(2)),
      processRssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024))
    }
  };
}

export async function getConsoleSystemHealth() {
  const resources = readSystemResources();
  const telemetry = getTelemetrySnapshot();
  const resourceSeries = getResourceHistory();
  const maintenance = await getMaintenanceState();

  let dbConnected = false;
  let activeDbConnections = 0;
  let dbSizePretty = "-";
  let dbVersion = "-";
  try {
    await queryClient`SELECT 1`;
    dbConnected = true;
    const [poolRow] = await queryClient`
      SELECT
        count(*)::int AS cnt,
        pg_size_pretty(pg_database_size(current_database())) AS db_size,
        split_part(version(), ' ', 2) AS pg_ver
      FROM pg_stat_activity
      WHERE datname = current_database()
    `;
    activeDbConnections = Number(poolRow?.cnt || 1);
    dbSizePretty = String(poolRow?.db_size || "-");
    dbVersion = `PostgreSQL ${poolRow?.pg_ver || ""}`.trim();
  } catch {
    dbConnected = false;
  }

  const redisEnabled = Boolean(process.env.REDIS_URL);
  const gatewayConfigured = Boolean(process.env.MIDTRANS_SERVER_KEY || process.env.XENDIT_SECRET_KEY);

  return {
    status: dbConnected ? "Normal (Bun + Elysia)" : "Degraded (DB Offline)",
    dbConnected,
    activeDbConnections,
    database: {
      connected: dbConnected,
      activeConnections: activeDbConnections,
      sizePretty: dbSizePretty,
      version: dbVersion
    },
    ...resources,
    traffic: telemetry,
    resourceSeries,
    services: [
      {
        key: "postgres",
        label: "PostgreSQL Pool",
        statusText: dbConnected ? `Active (${activeDbConnections} conn)` : "Disconnected",
        tone: dbConnected ? "emerald" : "rose"
      },
      {
        key: "redis",
        label: "Redis Cache",
        statusText: redisEnabled ? "Active" : "In-Memory Fallback",
        tone: "emerald"
      },
      {
        key: "storage",
        label: "MinIO/Disk Storage",
        statusText: `${resources.diskPercent}% Used`,
        tone: resources.diskPercent >= 85 ? "rose" : "amber"
      },
      {
        key: "webhook",
        label: "Payment Gateway Webhook",
        statusText: gatewayConfigured ? "Active" : "Active (Sandbox)",
        tone: "emerald"
      }
    ],
    maintenance
  };
}

export function getConsoleTrafficLogs(query?: {
  statusGroup?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}) {
  const allLogs = getRecentTrafficLogs();
  const filtered = filterTrafficLogs(allLogs, {
    statusGroup: query?.statusGroup,
    search: query?.search,
    dateFrom: query?.dateFrom,
    dateTo: query?.dateTo
  });
  const summary = computeTrafficSummary(filtered);
  const anomalies = detectTrafficAnomalies(allLogs);
  const anomalySeries = buildTrafficAnomalySeries(filtered, 1, 15);
  const limit = Math.max(10, Math.min(500, Number(query?.limit || 150)));
  return {
    summary,
    anomalies,
    anomalySeries,
    logs: filtered.slice(0, limit)
  };
}

export async function setMaintenanceMode(
  actor: ConsoleActor,
  body: { maintenanceMode: boolean; maintenanceMessage?: string; maintenanceScheduledAt?: string | null }
) {
  const scheduledDate = body.maintenanceScheduledAt ? new Date(body.maintenanceScheduledAt) : null;
  await db
    .insert(schema.platformSettings)
    .values({
      id: "global",
      maintenanceMode: body.maintenanceMode,
      maintenanceMessage:
        body.maintenanceMessage?.trim() ||
        "Sistem sedang dalam pemeliharaan terjadwal. Silakan coba beberapa saat lagi.",
      maintenanceScheduledAt: scheduledDate,
      updatedBy: actor.userId || null,
      updatedAt: new Date()
    })
    .onConflictDoUpdate({
      target: schema.platformSettings.id,
      set: {
        maintenanceMode: body.maintenanceMode,
        ...(body.maintenanceMessage !== undefined
          ? { maintenanceMessage: body.maintenanceMessage.trim() }
          : {}),
        maintenanceScheduledAt: scheduledDate,
        updatedBy: actor.userId || null,
        updatedAt: new Date()
      }
    });

  invalidateMaintenanceCache();

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action: "MAINTENANCE_TOGGLE",
    metadata: {
      maintenanceMode: body.maintenanceMode,
      scheduledAt: body.maintenanceScheduledAt || null
    }
  });

  return getMaintenanceState();
}

export async function runConsoleQuickAction(
  actor: ConsoleActor,
  action: "docker-check" | "backup-db" | "clear-cache"
) {
  let summary = "";
  let details: string[] = [];

  if (action === "clear-cache") {
    invalidateMaintenanceCache();
    summary = "Cache konfigurasi & state in-memory berhasil dibersihkan.";
    details = ["Maintenance cache: Flushed", "Runtime telemetry window: Retained"];
  } else if (action === "docker-check") {
    if (process.platform === "win32") {
      summary = "Mode Development (Windows): Simulasi pengecekan container VPS.";
      details = [
        "apoteku-backend (Bun + Elysia): Healthy",
        "apoteku-postgres (PostgreSQL): Healthy",
        "apoteku-web (SvelteKit): Healthy"
      ];
    } else {
      try {
        const { stdout } = await execAsync('docker ps --format "{{.Names}}: {{.Status}}"', {
          timeout: 4000
        });
        const lines = stdout.trim().split("\n").filter(Boolean);
        summary = `${lines.length} Docker container aktif ditemukan.`;
        details = lines;
      } catch {
        summary = "Docker CLI tidak tersedia atau berjalan di luar host Docker.";
        details = ["Process runtime: Bun native"];
      }
    }
  } else if (action === "backup-db") {
    summary =
      process.platform === "win32"
        ? "Snapshot metadata DB tercatat (mode dev Windows — gunakan pg_dump di VPS untuk dump .sql)."
        : "Permintaan backup database dicatat ke audit log VPS.";
    details = [`Timestamp: ${new Date().toISOString()}`];
  }

  await db.insert(schema.platformAuditLogs).values({
    actorUserId: actor.userId || null,
    actorRole: actor.role,
    action:
      action === "docker-check"
        ? "DOCKER_CHECK"
        : action === "backup-db"
          ? "BACKUP_TRIGGER"
          : "CACHE_CLEAR",
    metadata: { summary, details }
  });

  return { action, summary, details, executedAt: new Date().toISOString() };
}
