import { describe, it, expect } from "bun:test";
import { generateInvoiceNo, toValidPriceTier, RAW_MODE_CONFIG } from "../utils";
import { syncCartItemBatches, buildNewCartItem } from "../cartOperations";
import type { CartItem, Product } from "../types";

const makeTestProduct = (overrides: Partial<Product> = {}): Product => ({
  id: "prod-amlodipine",
  sku: "OBT-AML-10",
  barcode: "8991234567890",
  name: "AMLODIPINE HJ 10MG",
  categoryId: "cat-1",
  categoryName: "Kardiovaskular",
  drugClass: "ETHICAL" as any,
  requiresPrescription: false,
  isConsignment: false,
  manufacturer: "HEXPHARM JAYA",
  description: "",
  indication: "",
  dosage: "",
  baseUnit: "TABLET",
  totalStock: 100,
  units: [
    {
      unit: "TABLET",
      multiplier: 1,
      prices: { general: 500, prescription: 500, wholesale: 450, delivery: 500, member: 480 }
    },
    {
      unit: "STRIP",
      multiplier: 10,
      prices: { general: 4500, prescription: 4500, wholesale: 4200, delivery: 4500, member: 4400 }
    }
  ],
  batches: [
    {
      id: "batch-61921",
      batchNumber: "BCH-61921",
      branchId: "branch-1",
      expiryDate: "2027-12-31",
      stock: 100,
      buyPrice: 400
    }
  ],
  ...overrides
});

describe("pos utils", () => {
  it("generateInvoiceNo harus menghasilkan format nomor nota standar INV/YYYYMMDD/RANDOM", () => {
    const inv = generateInvoiceNo("general");
    expect(inv.startsWith("INV/")).toBe(true);
    const parts = inv.split("/");
    expect(parts.length).toBe(3);
    expect(parts[1].length).toBe(8); // YYYYMMDD
  });

  it("generateInvoiceNo harus menghasilkan prefix RSP jika tier adalah prescription", () => {
    const rsp = generateInvoiceNo("prescription");
    expect(rsp.startsWith("RSP/")).toBe(true);
  });

  it("toValidPriceTier harus memetakan string tier ke tipe resmi yang valid", () => {
    expect(toValidPriceTier("resep")).toBe("prescription");
    expect(toValidPriceTier("prescription")).toBe("prescription");
    expect(toValidPriceTier("grosir")).toBe("wholesale");
    expect(toValidPriceTier("wholesale")).toBe("wholesale");
    expect(toValidPriceTier("member")).toBe("member");
    expect(toValidPriceTier("delivery")).toBe("delivery");
    expect(toValidPriceTier("antar")).toBe("delivery");
    expect(toValidPriceTier("umum")).toBe("general");
    expect(toValidPriceTier(undefined)).toBe("general");
    expect(toValidPriceTier("invalid_tier")).toBe("general");
  });

  it("RAW_MODE_CONFIG harus memiliki konfigurasi UI lengkap untuk setiap price tier", () => {
    const tiers = ["general", "prescription", "member", "wholesale", "delivery"] as const;
    for (const t of tiers) {
      const cfg = RAW_MODE_CONFIG[t];
      expect(cfg).toBeDefined();
      expect(typeof cfg.name).toBe("string");
      expect(typeof cfg.shortName).toBe("string");
      expect(typeof cfg.badge).toBe("string");
      expect(typeof cfg.accentColor).toBe("string");
    }
  });
});

describe("syncCartItemBatches", () => {
  it("harus mengalokasikan ulang batch saat quantity naik dari 1 ke 2 sehingga tidak memecah ke BATCH-REG", () => {
    const product = makeTestProduct();
    const item = buildNewCartItem(product, "general", 0, 0);
    expect(item.batches).toHaveLength(1);
    expect(item.batches[0].quantity).toBe(1);

    item.quantity = 2;
    syncCartItemBatches(item, product);

    expect(item.batches).toHaveLength(1);
    expect(item.batches[0].batchId).toBe("batch-61921");
    expect(item.batches[0].quantity).toBe(2);
    expect(item.isZeroStockPending).toBe(false);
    expect(item.selectedBatchNo).toBe("BCH-61921");
  });

  it("harus memperhitungkan multiplier satuan (STRIP = 10 TABLET) saat sinkronisasi batch", () => {
    const product = makeTestProduct();
    const item = buildNewCartItem(product, "general", 0, 0);

    item.selectedUnit = "STRIP";
    item.multiplier = 10;
    item.quantity = 3;
    syncCartItemBatches(item, product);

    expect(item.batches).toHaveLength(1);
    expect(item.batches[0].quantity).toBe(30);
    expect(item.isZeroStockPending).toBe(false);
  });

  it("harus memecah kekurangan ke PENDING-RECON jika qty melebihi saldo batch tersedia", () => {
    const product = makeTestProduct({
      batches: [
        {
          id: "batch-61921",
          batchNumber: "BCH-61921",
          branchId: "branch-1",
          expiryDate: "2027-12-31",
          stock: 3,
          buyPrice: 400
        }
      ]
    });
    const item = buildNewCartItem(product, "general", 0, 0);

    item.quantity = 5;
    syncCartItemBatches(item, product);

    expect(item.batches).toHaveLength(2);
    expect(item.batches[0]).toMatchObject({ batchId: "batch-61921", quantity: 3 });
    expect(item.batches[1]).toMatchObject({ batchId: "PENDING-RECON", quantity: 2 });
    expect(item.isZeroStockPending).toBe(false);
  });

  it("harus menandai isZeroStockPending = true jika seluruh stok batch habis (0)", () => {
    const product = makeTestProduct({ totalStock: 0, batches: [] });
    const item = buildNewCartItem(product, "general", 0, 0);

    item.quantity = 2;
    syncCartItemBatches(item, product);

    expect(item.batches).toHaveLength(1);
    expect(item.batches[0]).toMatchObject({ batchId: "PENDING-RECON", quantity: 2 });
    expect(item.isZeroStockPending).toBe(true);
    expect(item.selectedBatchNo).toBe("PENDING-RECON");
  });

  it("harus mengosongkan batches jika item di-void atau quantity <= 0", () => {
    const product = makeTestProduct();
    const item = buildNewCartItem(product, "general", 0, 0);

    item.quantity = 0;
    syncCartItemBatches(item, product);
    expect(item.batches).toHaveLength(0);

    item.quantity = 2;
    item.isVoided = true;
    syncCartItemBatches(item, product);
    expect(item.batches).toHaveLength(0);
  });

  it("tidak boleh mengubah batches pada item layanan virtual (SERVICE / SYS-JASA)", () => {
    const serviceItem: CartItem = {
      productId: "srv-1",
      sku: "SYS-JASA",
      name: "Cek Gula Darah",
      selectedUnit: "LAYANAN",
      multiplier: 1,
      priceTier: "general",
      unitPrice: 15000,
      quantity: 2,
      discountPercent: 0,
      discountAmount: 0,
      subtotal: 30000,
      batches: [{ batchId: "LAYANAN", batchNumber: "LAYANAN", expiryDate: "-", quantity: 1 }],
      selectedBatchNo: "LAYANAN",
      selectedBatchExp: "-"
    };
    const serviceProduct = makeTestProduct({ id: "srv-1", sku: "SYS-JASA", productType: "SERVICE" });

    syncCartItemBatches(serviceItem, serviceProduct);

    expect(serviceItem.batches).toHaveLength(1);
    expect(serviceItem.batches[0].batchId).toBe("LAYANAN");
    expect(serviceItem.batches[0].quantity).toBe(1);
  });
});
