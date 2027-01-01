import { describe, expect, it } from "bun:test";
import { computeApprovedOpnameBalance } from "../opname-approval.service.js";

describe("computeApprovedOpnameBalance", () => {
  it("melunasi defisit unbatched ke batch dan total cabang saat SO 100 pcs diapprove setelah terjual 4 pcs (stok awal 0 -> -4)", () => {
    // Kasus batch sudah ada dengan qty 0
    const withExistingBatch = computeApprovedOpnameBalance({
      currentTotal: -4,
      currentUnbatched: 4,
      diffQty: 100,
      actualQty: 100,
      hasExistingBranchStock: true,
      sumBatchesPrev: 0,
      currentBatchQty: 0
    });
    expect(withExistingBatch.newTotal).toBe(96);
    expect(withExistingBatch.newUnbatched).toBe(0);
    expect(withExistingBatch.reconciledOffset).toBe(4);
    expect(withExistingBatch.newBatchQty).toBe(96);

    // Kasus baris branch_batch_stocks belum pernah ada (insert baru)
    const withNewBatch = computeApprovedOpnameBalance({
      currentTotal: -4,
      currentUnbatched: 4,
      diffQty: 100,
      actualQty: 100,
      hasExistingBranchStock: true,
      sumBatchesPrev: 0,
      currentBatchQty: null
    });
    expect(withNewBatch.newTotal).toBe(96);
    expect(withNewBatch.newUnbatched).toBe(0);
    expect(withNewBatch.insertedBatchQty).toBe(96);
  });

  it("menghitung delta normal saat stok positif terjual sebelum SO diapprove", () => {
    const res = computeApprovedOpnameBalance({
      currentTotal: 46,
      currentUnbatched: 0,
      diffQty: 10, // T0: fisik 60 vs sistem 50
      actualQty: 60,
      hasExistingBranchStock: true,
      sumBatchesPrev: 46,
      currentBatchQty: 46
    });
    expect(res.newTotal).toBe(56);
    expect(res.newUnbatched).toBe(0);
    expect(res.reconciledOffset).toBe(0);
    expect(res.newBatchQty).toBe(56);
  });

  it("menjaga batch tetap sinkron saat ada saldo batch dan unbatched defisit bersamaan", () => {
    const res = computeApprovedOpnameBalance({
      currentTotal: 2, // batch 5 - unbatched 3
      currentUnbatched: 3,
      diffQty: 8, // T0: fisik 10 vs sistem 2
      actualQty: 10,
      hasExistingBranchStock: true,
      sumBatchesPrev: 5,
      currentBatchQty: 5
    });
    expect(res.newTotal).toBe(10);
    expect(res.newUnbatched).toBe(0);
    expect(res.reconciledOffset).toBe(3);
    expect(res.newBatchQty).toBe(10);
  });

  it("menjaga saldo tidak pernah minus (clamped >= 0) jika diff lebih kecil dari defisit", () => {
    const res = computeApprovedOpnameBalance({
      currentTotal: -4,
      currentUnbatched: 4,
      diffQty: 2,
      actualQty: 2,
      hasExistingBranchStock: true,
      sumBatchesPrev: 0,
      currentBatchQty: 0
    });
    expect(res.newTotal).toBe(0);
    expect(res.newUnbatched).toBe(0);
    expect(res.newBatchQty).toBe(0);
  });
});
