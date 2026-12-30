import { describe, it, expect } from "bun:test";
import { applyDeltaToCatalog } from "../deltaCatalog";
import type { Product } from "../types";

const BRANCH_ID = "01931818-8000-7000-8000-000000000002";
const LOC_ID = "01931818-8000-7000-8000-000000000004";
const PROD_1 = "01931818-8000-7000-8000-000000000101";
const PROD_2 = "01931818-8000-7000-8000-000000000102";
const PROD_3 = "01931818-8000-7000-8000-000000000103";

const makeCatalogProd = (id: string, name: string, stock: number, batchStock = stock): Product => ({
  id,
  sku: `SKU-${id.slice(-3)}`,
  barcode: `899${id.slice(-6)}`,
  name,
  categoryId: "cat-1",
  categoryName: "Obat",
  drugClass: "OTC" as any,
  requiresPrescription: false,
  isConsignment: false,
  manufacturer: "Generik",
  description: "",
  indication: "",
  dosage: "",
  baseUnit: "TABLET",
  totalStock: stock,
  systemStock: stock,
  units: [
    {
      unit: "TABLET",
      multiplier: 1,
      prices: { general: 1000, prescription: 1000, wholesale: 900, delivery: 1000, member: 950 }
    }
  ],
  batches:
    batchStock > 0
      ? [
          {
            id: `batch-${id.slice(-3)}`,
            batchNumber: "BCH-001",
            branchId: BRANCH_ID,
            expiryDate: "2027-12-31",
            stock: batchStock,
            buyPrice: 700
          }
        ]
      : []
});

describe("applyDeltaToCatalog", () => {
  it("memperbarui stok, batch, dan harga hanya pada produk yang berubah tanpa menyentuh produk lain", () => {
    const prod1 = makeCatalogProd(PROD_1, "AMLODIPINE 10MG", 100);
    const prod2 = makeCatalogProd(PROD_2, "PARACETAMOL 500MG", 50);

    const res = applyDeltaToCatalog([prod1, prod2], BRANCH_ID, {
      affectedProductIds: [PROD_1],
      updatedProducts: [
        {
          id: PROD_1,
          sku: prod1.sku,
          barcode: prod1.barcode,
          name: "AMLODIPINE 10MG UPDATE",
          drugClass: "ETHICAL",
          baseUnit: "TABLET",
          isActive: true,
          units: [
            {
              unitName: "TABLET",
              conversionFactor: 1,
              buyPrice: 800,
              salePriceGeneral: 1200,
              salePriceResep: 1200,
              salePriceGrosir: 1100,
              salePriceDelivery: 1200,
              salePriceMember: 1150,
              isBaseUnit: true,
              isSellable: true,
              isPurchaseUnit: true
            }
          ]
        }
      ],
      updatedStocks: [{ productId: PROD_1, locationId: LOC_ID, totalQtyBase: 85, unbatchedQtyBase: 0 }],
      updatedBatches: [
        {
          productId: PROD_1,
          locationId: LOC_ID,
          batchId: "batch-new-1",
          batchNo: "BCH-NEW",
          expiredDate: "2028-06-30",
          qtyBase: 85,
          buyPrice: 800
        }
      ]
    });

    expect(res.changedProductIds).toEqual([PROD_1]);
    expect(res.allCatalogProducts).toHaveLength(2);

    const updated1 = res.productMap.get(PROD_1)!;
    expect(updated1.name).toBe("AMLODIPINE 10MG UPDATE");
    expect(updated1.totalStock).toBe(85);
    expect(updated1.units[0].prices.general).toBe(1200);
    expect(updated1.batches).toHaveLength(1);
    expect(updated1.batches[0].batchNumber).toBe("BCH-NEW");

    // Produk 2 tetap identik referensinya
    expect(res.productMap.get(PROD_2)).toBe(prod2);
  });

  it("menghapus produk yang dinonaktifkan / dihapus dan menambahkan produk baru dari delta", () => {
    const prod1 = makeCatalogProd(PROD_1, "PRODUK LAMA", 10);
    const prod2 = makeCatalogProd(PROD_2, "PRODUK TETAP", 20);

    const res = applyDeltaToCatalog([prod1, prod2], BRANCH_ID, {
      affectedProductIds: [PROD_1, PROD_3],
      deletedProductIds: [PROD_1],
      updatedProducts: [
        {
          id: PROD_3,
          sku: "SKU-103",
          barcode: "899000103",
          name: "PRODUK BARU",
          drugClass: "OTC",
          baseUnit: "BOX",
          isActive: true,
          units: [
            {
              unitName: "BOX",
              conversionFactor: 1,
              buyPrice: 10000,
              salePriceGeneral: 15000,
              salePriceResep: 15000,
              salePriceGrosir: 14000,
              salePriceDelivery: 15000,
              salePriceMember: 14500,
              isBaseUnit: true,
              isSellable: true,
              isPurchaseUnit: true
            }
          ]
        }
      ],
      updatedStocks: [{ productId: PROD_3, locationId: LOC_ID, totalQtyBase: 12, unbatchedQtyBase: 0 }],
      updatedBatches: [
        {
          productId: PROD_3,
          locationId: LOC_ID,
          batchId: "b-103",
          batchNo: "BCH-103",
          expiredDate: "2028-12-31",
          qtyBase: 12,
          buyPrice: 10000
        }
      ]
    });

    expect(res.productMap.get(PROD_1)).toBeUndefined();
    expect(res.productMap.get(PROD_2)).toBe(prod2);
    const added3 = res.productMap.get(PROD_3)!;
    expect(added3.name).toBe("PRODUK BARU");
    expect(added3.totalStock).toBe(12);
    expect(added3.batches[0].stock).toBe(12);
  });

  it("mengosongkan batch lama jika affectedProductIds memiliki updatedBatches kosong (stok jadi 0)", () => {
    const prod1 = makeCatalogProd(PROD_1, "OBAT HABIS", 5);

    const res = applyDeltaToCatalog([prod1], BRANCH_ID, {
      affectedProductIds: [PROD_1],
      updatedProducts: [],
      updatedStocks: [{ productId: PROD_1, locationId: LOC_ID, totalQtyBase: 0, unbatchedQtyBase: 0 }],
      updatedBatches: []
    });

    const p = res.productMap.get(PROD_1)!;
    expect(p.totalStock).toBe(0);
    expect(p.batches).toHaveLength(0);
  });

  it("mengembalikan array produk yang sama persis jika delta kosong", () => {
    const initial = [makeCatalogProd(PROD_1, "STABIL", 10)];
    const res = applyDeltaToCatalog(initial, BRANCH_ID, {});
    expect(res.changedProductIds).toHaveLength(0);
    expect(res.allCatalogProducts).toBe(initial);
  });

  it("menggabungkan dua delta beruntun secara berantai tanpa kehilangan perubahan patch pertama", () => {
    const prod1 = makeCatalogProd(PROD_1, "OBAT SATU", 10);
    const prod2 = makeCatalogProd(PROD_2, "OBAT DUA", 20);

    const patch1 = applyDeltaToCatalog([prod1, prod2], BRANCH_ID, {
      affectedProductIds: [PROD_1],
      updatedStocks: [{ productId: PROD_1, locationId: LOC_ID, totalQtyBase: 7, unbatchedQtyBase: 0 }],
      updatedBatches: [
        {
          productId: PROD_1,
          locationId: LOC_ID,
          batchId: "b-1",
          batchNo: "BCH-001",
          expiredDate: "2027-12-31",
          qtyBase: 7,
          buyPrice: 700
        }
      ]
    });

    const patch2 = applyDeltaToCatalog(patch1.allCatalogProducts, BRANCH_ID, {
      affectedProductIds: [PROD_2],
      updatedStocks: [{ productId: PROD_2, locationId: LOC_ID, totalQtyBase: 15, unbatchedQtyBase: 0 }],
      updatedBatches: [
        {
          productId: PROD_2,
          locationId: LOC_ID,
          batchId: "b-2",
          batchNo: "BCH-002",
          expiredDate: "2028-01-31",
          qtyBase: 15,
          buyPrice: 700
        }
      ]
    });

    expect(patch2.productMap.get(PROD_1)?.totalStock).toBe(7);
    expect(patch2.productMap.get(PROD_2)?.totalStock).toBe(15);
  });
});
