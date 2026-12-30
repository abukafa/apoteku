import { Elysia } from "elysia";
import { db, schema } from "@apoteku/db";
import { eq } from "drizzle-orm";
import { isUuidString } from "@apoteku/core";

export interface MaintenanceState {
  maintenanceMode: boolean;
  maintenanceMessage: string;
  maintenanceScheduledAt: string | null;
  ts: number;
}

const CACHE_TTL_MS = 5000;
let cachedState: MaintenanceState | null = null;

export function invalidateMaintenanceCache() {
  cachedState = null;
}

export async function getMaintenanceState(): Promise<Omit<MaintenanceState, "ts">> {
  const now = Date.now();
  if (cachedState && now - cachedState.ts < CACHE_TTL_MS) {
    return {
      maintenanceMode: cachedState.maintenanceMode,
      maintenanceMessage: cachedState.maintenanceMessage,
      maintenanceScheduledAt: cachedState.maintenanceScheduledAt
    };
  }

  try {
    const [row] = await db
      .select()
      .from(schema.platformSettings)
      .where(eq(schema.platformSettings.id, "global"))
      .limit(1);

    const state: MaintenanceState = {
      maintenanceMode: Boolean(row?.maintenanceMode),
      maintenanceMessage:
        row?.maintenanceMessage ||
        "Sistem sedang dalam pemeliharaan terjadwal. Silakan coba beberapa saat lagi.",
      maintenanceScheduledAt: row?.maintenanceScheduledAt
        ? row.maintenanceScheduledAt.toISOString()
        : null,
      ts: now
    };
    cachedState = state;
    return {
      maintenanceMode: state.maintenanceMode,
      maintenanceMessage: state.maintenanceMessage,
      maintenanceScheduledAt: state.maintenanceScheduledAt
    };
  } catch {
    return {
      maintenanceMode: false,
      maintenanceMessage: "Sistem sedang dalam pemeliharaan terjadwal.",
      maintenanceScheduledAt: null
    };
  }
}

export const maintenanceGuard = new Elysia({ name: "maintenance-guard" }).onBeforeHandle(
  { as: "global" },
  async ({ request, headers, set }) => {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const normPath = pathname.startsWith("/api") ? pathname.slice(4) || "/" : pathname;

    // Selalu izinkan health check, auth, swagger, aset media, dan seluruh rute /console
    if (
      normPath === "/health" ||
      normPath.startsWith("/health/") ||
      normPath === "/auth" ||
      normPath.startsWith("/auth/") ||
      normPath === "/console" ||
      normPath.startsWith("/console/") ||
      normPath.startsWith("/swagger") ||
      normPath.startsWith("/uploads") ||
      normPath.startsWith("/media/stream") ||
      normPath.startsWith("/internal/")
    ) {
      return;
    }

    // Verifikasi SUPERADMIN langsung ke DB (bukan header x-user-role yang bisa di-spoof)
    const rawUserId = String(headers["x-user-id"] || "").trim();
    if (isUuidString(rawUserId)) {
      const [dbUser] = await db
        .select({ role: schema.users.role, isActive: schema.users.isActive })
        .from(schema.users)
        .where(eq(schema.users.id, rawUserId))
        .limit(1);
      if (dbUser?.isActive && String(dbUser.role || "").toUpperCase() === "SUPERADMIN") {
        return;
      }
    }

    const state = await getMaintenanceState();
    if (state.maintenanceMode) {
      set.status = 503;
      return {
        success: false,
        error: "MAINTENANCE_MODE",
        message: state.maintenanceMessage,
        scheduledAt: state.maintenanceScheduledAt
      };
    }
  }
);
