import { Elysia } from "elysia";
import { db } from "@apoteku/db";
import { posService } from "./pos.service.js";
import { posRealtimeHub } from "./pos-realtime.js";
import { assertBranchBelongsToTenant, resolveBranchInTenant, requireTenantId } from "../auth/tenant-scope.js";
import {
  BootstrapQuerySchema,
  SyncSalesBodySchema,
  DeltaSyncQuerySchema,
  EventsQuerySchema,
  OpenShiftBodySchema,
  CloseShiftBodySchema,
  ActiveShiftQuerySchema
} from "./pos.schema.js";

export const posRoutes = new Elysia({ prefix: "/api/pos" })
  .get(
    "/bootstrap",
    async ({ tenant, query, set }: any) => {
      try {
        const tenantId = requireTenantId(tenant?.tenantId, "POS bootstrap");
        const resolved = await resolveBranchInTenant(db, tenantId, query.branch_id || tenant?.branchId, tenant?.assignedBranchId);
        const includeAllUnits = query.include_all_units === "1" || query.include_all_units === "true";
        return await posService.getBootstrap(tenantId, resolved.id, includeAllUnits);
      } catch (err: any) {
        set.status = err?.status || 403;
        return { success: false, error: err.message };
      }
    },
    {
      query: BootstrapQuerySchema,
      detail: {
        tags: ["POS"],
        summary: "Initial Bootstrap POS Offline Data",
        description:
          "Mengunduh seluruh katalog produk, multi-satuan, dan saldo batch untuk di-cache di IndexedDB"
      }
    }
  )
  .post(
    "/sync-sales",
    async ({ tenant, body, set }: any) => {
      try {
        const tenantId = requireTenantId(tenant?.tenantId, "sync-sales");
        await assertBranchBelongsToTenant(db, body.branchId, tenantId, tenant?.assignedBranchId);
        return await posService.syncSales(tenantId, body);
      } catch (err: any) {
        set.status = err?.status || 403;
        return { success: false, error: err.message };
      }
    },
    {
      body: SyncSalesBodySchema,
      detail: {
        tags: ["POS"],
        summary: "Up-Sync Penjualan Offline",
        description:
          "Sinkronisasi kumpulan transaksi penjualan offline secara idempotent dengan rekonsiliasi defisit oversell"
      }
    }
  )
  .get(
    "/events",
    async ({ tenant, query, request, set }: any) => {
      let tenantId: string;
      let targetBranchId: string;
      try {
        tenantId = requireTenantId(tenant?.tenantId, "POS realtime SSE");
        const resolved = await resolveBranchInTenant(db, tenantId, query.branch_id || tenant?.branchId, tenant?.assignedBranchId);
        targetBranchId = resolved.id;
      } catch (err: any) {
        set.status = err?.status || 403;
        return { success: false, error: err.message };
      }
      const encoder = new TextEncoder();
      let unsubscribe: (() => void) | null = null;
      let pingTimer: ReturnType<typeof setInterval> | null = null;
      let closed = false;

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (unsubscribe) {
          unsubscribe();
          unsubscribe = null;
        }
      };

      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const safeEnqueue = (chunk: string) => {
            if (closed) return;
            try {
              controller.enqueue(encoder.encode(chunk));
            } catch {
              cleanup();
            }
          };

          safeEnqueue(
            `event: connected\ndata: ${JSON.stringify({
              branchId: targetBranchId,
              version: posRealtimeHub.currentVersion,
              serverTimestamp: new Date().toISOString()
            })}\n\n`
          );

          unsubscribe = posRealtimeHub.subscribe(tenantId, targetBranchId, (evt) => {
            safeEnqueue(`event: stock_changed\ndata: ${JSON.stringify(evt)}\n\n`);
          });

          pingTimer = setInterval(() => {
            safeEnqueue(`: ping ${Date.now()}\n\n`);
          }, 25000);

          if (request.signal) {
            request.signal.addEventListener("abort", () => {
              cleanup();
              try {
                controller.close();
              } catch {}
            });
          }
        },
        cancel() {
          cleanup();
        }
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no"
        }
      });
    },
    {
      query: EventsQuerySchema,
      detail: {
        tags: ["POS"],
        summary: "Stream SSE Perubahan Stok & Katalog Real-Time",
        description:
          "Mendorong notifikasi delta ringan ke terminal kasir (/pos) setiap kali ada perubahan stok atau harga produk di server"
      }
    }
  )
  .get(
    "/sync-delta",
    async ({ tenant, query, set }: any) => {
      try {
        const tenantId = requireTenantId(tenant?.tenantId, "sync-delta");
        const resolved = await resolveBranchInTenant(db, tenantId, query.branch_id || tenant?.branchId, tenant?.assignedBranchId);
        return await posService.getDeltaSync(
          tenantId,
          resolved.id,
          query.since,
          query.product_ids
        );
      } catch (err: any) {
        set.status = err?.status || 403;
        return { success: false, error: err.message };
      }
    },
    {
      query: DeltaSyncQuerySchema,
      detail: {
        tags: ["POS"],
        summary: "Down-Sync Perubahan Data Delta",
        description:
          "Mengambil perubahan master obat dan inventori sejak sinkronisasi terakhir atau berdasarkan product_ids tertentu"
      }
    }
  )
  .get(
    "/shifts/active",
    async ({ tenant, query, set }: any) => {
      try {
        const tenantId = requireTenantId(tenant?.tenantId, "shifts/active");
        const resolved = await resolveBranchInTenant(db, tenantId, query.branch_id || tenant?.branchId, tenant?.assignedBranchId);
        return await posService.getActiveShift(tenantId, resolved.id);
      } catch (err: any) {
        set.status = err?.status || 403;
        return { success: false, error: err.message, shift: null };
      }
    },
    {
      query: ActiveShiftQuerySchema,
      detail: {
        tags: ["POS"],
        summary: "Ambil Shift Kasir Aktif & Rekapitulasi Kas",
        description:
          "Menghitung omzet tunai dan non-tunai pada shift kasir yang sedang berjalan"
      }
    }
  )
  .post(
    "/shifts/open",
    async ({ tenant, body, set }: any) => {
      try {
        const tenantId = requireTenantId(tenant?.tenantId, "shifts/open");
        const branch = await assertBranchBelongsToTenant(db, body.branchId, tenantId, tenant?.assignedBranchId);
        return await posService.openShift(
          tenantId,
          branch.id,
          tenant.userId,
          body.initialCash,
          body.shiftNumber || 1,
          body.notes,
          body.branchShiftId,
          body.shiftName
        );
      } catch (err: any) {
        set.status = err?.status || 403;
        return { success: false, error: err.message };
      }
    },
    {
      body: OpenShiftBodySchema,
      detail: {
        tags: ["POS"],
        summary: "Buka Shift Kasir Baru",
        description: "Mencatat modal awal laci kasir dan memulai sesi transaksi"
      }
    }
  )
  .post(
    "/shifts/:id/close",
    async ({ tenant, params, body, set }: any) => {
      try {
        const tenantId = requireTenantId(tenant?.tenantId, "shifts/close");
        return await posService.closeShift(
          tenantId,
          params.id,
          body.actualCash,
          body.notes
        );
      } catch (err: any) {
        set.status = err?.status || 403;
        return { success: false, error: err.message };
      }
    },
    {
      body: CloseShiftBodySchema,
      detail: {
        tags: ["POS"],
        summary: "Tutup Shift Kasir & Rekonsiliasi Kas Laci",
        description:
          "Mencatat fisik uang kasir, menghitung selisih kas (discrepancy), dan menutup shift"
      }
    }
  )
  .get(
    "/parked",
    async ({ tenant, query, set }: any) => {
      try {
        const tenantId = requireTenantId(tenant?.tenantId, "parked");
        const resolved = await resolveBranchInTenant(db, tenantId, query.branch_id || tenant?.branchId, tenant?.assignedBranchId);
        return await posService.getParkedTransactions(tenantId, resolved.id);
      } catch (err: any) {
        set.status = err?.status || 403;
        return { success: false, error: err.message, data: [] };
      }
    },
    {
      query: ActiveShiftQuerySchema,
      detail: {
        tags: ["POS"],
        summary: "Ambil Daftar Transaksi Parkir / Pending",
        description: "Mengambil daftar draft/parked cart kasir untuk cabang ini"
      }
    }
  )
  .get(
    "/drafts",
    async ({ tenant, query, set }: any) => {
      try {
        const tenantId = requireTenantId(tenant?.tenantId, "drafts");
        const resolved = await resolveBranchInTenant(db, tenantId, query.branch_id || tenant?.branchId, tenant?.assignedBranchId);
        return await posService.getParkedTransactions(tenantId, resolved.id);
      } catch (err: any) {
        set.status = err?.status || 403;
        return { success: false, error: err.message, data: [] };
      }
    },
    {
      query: ActiveShiftQuerySchema,
      detail: {
        tags: ["POS"],
        summary: "Ambil Daftar Draft Transaksi Kasir",
        description: "Mengambil daftar draft transaksi kasir yang belum diselesaikan untuk cabang ini"
      }
    }
  )
  .delete(
    "/drafts/:id",
    async ({ tenant, params, set }: any) => {
      try {
        const tenantId = requireTenantId(tenant?.tenantId, "deleteDraft");
        return await posService.deleteDraft(tenantId, params.id);
      } catch (err: any) {
        set.status = err?.status || 403;
        return { success: false, error: err.message };
      }
    },
    {
      detail: {
        tags: ["POS"],
        summary: "Hapus Draft Transaksi",
        description: "Menghapus draft transaksi kasir yang dibatalkan / tidak dilanjutkan"
      }
    }
  );
