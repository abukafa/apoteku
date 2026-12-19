import { describe, it, expect } from "bun:test";
import { PosRealtimeHub, type PosRealtimeEvent } from "../pos-realtime.js";

const TENANT_A = "01931818-8000-7000-8000-000000000001";
const TENANT_B = "01931818-8000-7000-8000-000000000099";
const BRANCH_1 = "01931818-8000-7000-8000-000000000002";
const BRANCH_2 = "01931818-8000-7000-8000-000000000008";
const PROD_1 = "01931818-8000-7000-8000-000000000101";
const PROD_2 = "01931818-8000-7000-8000-000000000102";

describe("PosRealtimeHub", () => {
  it("mengirim event hanya ke subscriber pada tenant & cabang yang sama serta menaikkan version", () => {
    const hub = new PosRealtimeHub();
    const receivedBranch1: PosRealtimeEvent[] = [];
    const receivedBranch2: PosRealtimeEvent[] = [];

    const unsub1 = hub.subscribe(TENANT_A, BRANCH_1, (evt) => receivedBranch1.push(evt));
    const unsub2 = hub.subscribe(TENANT_A, BRANCH_2, (evt) => receivedBranch2.push(evt));

    expect(hub.subscriberCount).toBe(2);

    const emitted = hub.emit({
      tenantId: TENANT_A,
      branchId: BRANCH_1,
      productIds: [PROD_1, PROD_1, "not-a-uuid", PROD_2],
      reason: "OPNAME_APPROVE"
    });

    expect(emitted.version).toBe(1);
    expect(emitted.productIds).toEqual([PROD_1, PROD_2]);
    expect(receivedBranch1).toHaveLength(1);
    expect(receivedBranch1[0].reason).toBe("OPNAME_APPROVE");
    expect(receivedBranch2).toHaveLength(0);

    unsub1();
    unsub2();
    expect(hub.subscriberCount).toBe(0);
  });

  it("mendistribusikan update master produk (branchId null) ke semua cabang dalam tenant yang sama, tetapi memblokir tenant lain", () => {
    const hub = new PosRealtimeHub();
    const receivedA1: PosRealtimeEvent[] = [];
    const receivedA2: PosRealtimeEvent[] = [];
    const receivedB1: PosRealtimeEvent[] = [];

    hub.subscribe(TENANT_A, BRANCH_1, (evt) => receivedA1.push(evt));
    hub.subscribe(TENANT_A, BRANCH_2, (evt) => receivedA2.push(evt));
    hub.subscribe(TENANT_B, BRANCH_1, (evt) => receivedB1.push(evt));

    hub.emit({
      tenantId: TENANT_A,
      branchId: null,
      productIds: [PROD_1],
      reason: "PRODUCT_UPDATE"
    });

    expect(receivedA1).toHaveLength(1);
    expect(receivedA2).toHaveLength(1);
    expect(receivedB1).toHaveLength(0);
  });

  it("berhenti mengirim event setelah subscriber memanggil unsubscribe", () => {
    const hub = new PosRealtimeHub();
    const events: PosRealtimeEvent[] = [];
    const unsub = hub.subscribe(TENANT_A, BRANCH_1, (evt) => events.push(evt));

    hub.emit({ tenantId: TENANT_A, branchId: BRANCH_1, productIds: [PROD_1], reason: "POS_SALE" });
    expect(events).toHaveLength(1);

    unsub();
    hub.emit({ tenantId: TENANT_A, branchId: BRANCH_1, productIds: [PROD_2], reason: "PURCHASE_IN" });
    expect(events).toHaveLength(1);
  });

  it("menolak broadcast ke subscriber bertenant apabila event memiliki tenantId null / tidak valid", () => {
    const hub = new PosRealtimeHub();
    const receivedA: PosRealtimeEvent[] = [];
    const receivedB: PosRealtimeEvent[] = [];

    hub.subscribe(TENANT_A, BRANCH_1, (evt) => receivedA.push(evt));
    hub.subscribe(TENANT_B, null, (evt) => receivedB.push(evt));

    hub.emit({
      tenantId: null,
      branchId: null,
      productIds: [PROD_1],
      reason: "BUNDLE_UPDATE"
    });

    expect(receivedA).toHaveLength(0);
    expect(receivedB).toHaveLength(0);
  });

  it("menolak pendaftaran subscriber tanpa tenantId valid agar tidak menjadi wildcard listener", () => {
    const hub = new PosRealtimeHub();
    const receivedWildcard: PosRealtimeEvent[] = [];

    const unsub = hub.subscribe(null, BRANCH_1, (evt) => receivedWildcard.push(evt));
    expect(hub.subscriberCount).toBe(0);

    hub.emit({
      tenantId: TENANT_A,
      branchId: BRANCH_1,
      productIds: [PROD_1],
      reason: "POS_SALE"
    });
    expect(receivedWildcard).toHaveLength(0);
    unsub();
  });
});
