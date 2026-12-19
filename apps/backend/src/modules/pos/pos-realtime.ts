export type PosRealtimeReason =
  | "POS_SALE"
  | "SALES_VOID"
  | "PURCHASE_IN"
  | "PURCHASE_VOID"
  | "PURCHASE_CORRECTION"
  | "OPNAME_ADJUST"
  | "OPNAME_APPROVE"
  | "TRANSFER_OUT"
  | "TRANSFER_IN"
  | "STOCK_SWAP"
  | "CUSTOMER_RETURN"
  | "SUPPLIER_RETURN"
  | "SUPPLIER_RETURN_REPLACEMENT"
  | "CONSIGNMENT_IN"
  | "CONSIGNMENT_SETTLE"
  | "CONSIGNMENT_VOID"
  | "PRODUCT_CREATE"
  | "PRODUCT_UPDATE"
  | "PRODUCT_DELETE"
  | "BUNDLE_UPDATE"
  | "PRESCRIPTION_DISPENSE";

export interface PosRealtimeEvent {
  type: "stock_changed";
  tenantId: string | null;
  branchId: string | null;
  productIds: string[];
  reason: PosRealtimeReason;
  version: number;
  serverTimestamp: string;
}

export interface EmitPosChangeInput {
  tenantId?: string | null;
  branchId?: string | null;
  productIds?: Array<string | null | undefined>;
  reason: PosRealtimeReason;
}

export interface PosRealtimeSubscriber {
  id: string;
  tenantId: string | null;
  branchId: string | null;
  onEvent: (event: PosRealtimeEvent) => void;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeId(val?: string | null): string | null {
  const clean = typeof val === "string" ? val.trim() : "";
  return clean && UUID_REGEX.test(clean) ? clean : null;
}

/**
 * Pub/Sub event hub ringan in-memory untuk mendorong perubahan stok & master produk
 * ke terminal kasir (/pos) via Server-Sent Events (SSE) sesuai isolasi tenant & cabang.
 */
export class PosRealtimeHub {
  private subscribers = new Map<string, PosRealtimeSubscriber>();
  private version = 0;

  get currentVersion(): number {
    return this.version;
  }

  get subscriberCount(): number {
    return this.subscribers.size;
  }

  subscribe(
    tenantId: string | null | undefined,
    branchId: string | null | undefined,
    onEvent: (event: PosRealtimeEvent) => void
  ): () => void {
    const validTenantId = normalizeId(tenantId);
    if (!validTenantId) {
      // Tolak subscription tanpa tenantId valid (mencegah wildcard listener lintas tenant)
      return () => {};
    }
    const id = crypto.randomUUID();
    this.subscribers.set(id, {
      id,
      tenantId: validTenantId,
      branchId: normalizeId(branchId),
      onEvent
    });
    return () => {
      this.subscribers.delete(id);
    };
  }

  emit(input: EmitPosChangeInput): PosRealtimeEvent {
    const cleanTenantId = normalizeId(input.tenantId);
    const cleanBranchId = normalizeId(input.branchId);
    const uniqueProductIds = Array.from(
      new Set(
        (input.productIds || [])
          .map((p) => (typeof p === "string" ? p.trim() : ""))
          .filter((p) => UUID_REGEX.test(p))
      )
    );

    this.version += 1;
    const event: PosRealtimeEvent = {
      type: "stock_changed",
      tenantId: cleanTenantId,
      branchId: cleanBranchId,
      productIds: uniqueProductIds,
      reason: input.reason,
      version: this.version,
      serverTimestamp: new Date().toISOString()
    };

    for (const sub of this.subscribers.values()) {
      // Isolasi tenant ketat: kedua sisi wajib valid UUID & cocok persis
      if (!sub.tenantId || !cleanTenantId || cleanTenantId !== sub.tenantId) {
        continue;
      }
      // Isolasi cabang: jika event spesifik ke branchId, hanya kirim ke kasir cabang itu (atau yang belum terikat branchId)
      if (cleanBranchId && sub.branchId && cleanBranchId !== sub.branchId) {
        continue;
      }
      try {
        sub.onEvent(event);
      } catch (err) {
        console.warn("[PosRealtimeHub] Subscriber callback error:", err);
      }
    }

    return event;
  }
}

export const posRealtimeHub = new PosRealtimeHub();

export function emitPosCatalogStockChange(input: EmitPosChangeInput): PosRealtimeEvent {
  return posRealtimeHub.emit(input);
}
