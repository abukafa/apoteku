import { describe, expect, it } from "bun:test";
import {
  buildEtiketLabelsForPrescription,
  computeResepMetrics,
  filterAndSortCounselings,
  filterAndSortPrescriptions,
  filterPrescriptionsByBranch,
  getBranchPrimaryPharmacist,
  getRemainingBaseForProduct,
  getUnitResepPrice,
  isSameLocalDay,
  parseDateSafe
} from "../utils";
import type { CounselingRecord, PrescriptionRecord } from "../types";

const samplePrescriptions: PrescriptionRecord[] = [
  {
    id: "rx-1",
    recipeNumber: "RSP-001",
    branchId: "br-1",
    branchName: "Cabang Utama",
    doctorName: "dr. Adi",
    patientName: "Budi Santoso",
    date: "2026-12-15 09:00:00",
    type: "NON_RACIKAN",
    etiketType: "PUTIH",
    signa: "3 x 1",
    instruction: "Sesudah Makan",
    budDate: "2027-01-15",
    rCount: 2,
    tuslah: 2000,
    embalase: 1000,
    drugSubtotal: 30000,
    totalPrice: 33000,
    status: "VERIFIED",
    dispensedAt: null,
    notes: "",
    clinicalScreening: {
      adminComplete: true,
      doseVerified: true,
      noInteraction: true,
      allergyHistory: "Tidak ada"
    },
    items: [
      {
        productId: "p-1",
        productName: "Paracetamol",
        qty: 10,
        unit: "TAB",
        unitPrice: 1000,
        dosageNote: "500mg"
      },
      {
        productId: "p-2",
        productName: "Amoxicillin",
        qty: 10,
        unit: "KAP",
        unitPrice: 2000,
        dosageNote: "-"
      }
    ]
  },
  {
    id: "rx-2",
    recipeNumber: "RSP-002",
    branchId: "br-2",
    branchName: "Cabang Timur",
    doctorName: "dr. Citra",
    patientName: "Siti Aminah",
    date: "2026-12-14 14:30:00",
    type: "RACIKAN",
    etiketType: "BIRU",
    signa: "2 x Oles",
    instruction: "Obat Luar",
    budDate: "2027-01-10",
    rCount: 1,
    tuslah: 5000,
    embalase: 2000,
    drugSubtotal: 20000,
    totalPrice: 27000,
    status: "DISPENSED",
    dispensedAt: "2026-12-15 10:15:00",
    notes: "Salep racikan kulit",
    clinicalScreening: {
      adminComplete: true,
      doseVerified: true,
      noInteraction: true,
      allergyHistory: "Tidak ada"
    },
    items: [
      {
        productId: "p-3",
        productName: "Hidrokortison",
        qty: 1,
        unit: "TUBE",
        unitPrice: 20000,
        dosageNote: "2.5%"
      }
    ]
  }
];

describe("pelayanan/utils", () => {
  it("parses ISO and SQL dates safely and rejects invalid values", () => {
    const valid = parseDateSafe("2026-12-15 08:30:00");
    expect(valid).not.toBeNull();
    expect(valid?.getFullYear()).toBe(2026);
    expect(isSameLocalDay(valid, new Date(2026, 11, 15, 22, 0, 0))).toBe(true);
    expect(isSameLocalDay(valid, new Date(2026, 11, 14, 22, 0, 0))).toBe(false);

    expect(parseDateSafe("")).toBeNull();
    expect(parseDateSafe("invalid-date")).toBeNull();
    expect(isSameLocalDay(null, new Date())).toBe(false);
  });

  it("extracts unit prescription price with fallbacks and handles null/empty unit", () => {
    expect(getUnitResepPrice({ salePriceResep: 1500, salePriceGeneral: 1200 })).toBe(1500);
    expect(getUnitResepPrice({ prices: { prescription: 1800, general: 1400 } })).toBe(1800);
    expect(getUnitResepPrice({ salePriceGeneral: 1200 })).toBe(1200);
    expect(getUnitResepPrice(null)).toBe(0);
  });

  it("computes remaining branch stock minus items already queued in form", () => {
    const prod = { id: "p-1", totalStockBase: 50 };
    const queued = [
      {
        productId: "p-1",
        productName: "Paracetamol",
        qty: 2,
        conversionFactor: 10,
        unit: "STRIP",
        unitPrice: 5000,
        dosageNote: "-"
      }
    ];
    expect(getRemainingBaseForProduct(queued, prod)).toBe(30);
    expect(getRemainingBaseForProduct([], null)).toBe(0);
    // Negative clamp when queued exceeds available stock
    expect(getRemainingBaseForProduct([{ ...queued[0], qty: 10 }], prod)).toBe(0);
  });

  it("filters by branch and computes KPI metrics accurately", () => {
    const br1 = filterPrescriptionsByBranch(samplePrescriptions, "br-1", [
      { id: "br-1", name: "Cabang Utama" },
      { id: "br-2", name: "Cabang Timur" }
    ]);
    expect(br1).toHaveLength(1);
    expect(br1[0].id).toBe("rx-1");

    const metrics = computeResepMetrics(samplePrescriptions, new Date(2026, 11, 15, 12, 0, 0));
    expect(metrics.todayCount).toBe(1);
    expect(metrics.nonRacikanCount).toBe(1);
    expect(metrics.racikanCount).toBe(0);
    expect(metrics.preparingCount).toBe(1);
    expect(metrics.dispensedCount).toBe(1);
  });

  it("filters & sorts prescriptions and counselings cleanly", () => {
    const verified = filterAndSortPrescriptions(
      samplePrescriptions,
      "VERIFIED",
      "budi",
      "totalPrice",
      "asc"
    );
    expect(verified).toHaveLength(1);
    expect(verified[0].recipeNumber).toBe("RSP-001");

    const emptySearch = filterAndSortPrescriptions(
      samplePrescriptions,
      "ALL",
      "tidak-ditemukan",
      "recipeNumber",
      "desc"
    );
    expect(emptySearch).toHaveLength(0);

    const counselings: CounselingRecord[] = [
      {
        id: "c-1",
        recipeNumber: "RSP-002",
        branchId: "br-2",
        date: "2026-12-15 10:15:00",
        patientName: "Siti Aminah",
        doctorName: "dr. Citra",
        drugSummary: "Salep racikan",
        signa: "2 x Oles",
        allergyNote: "Tidak ada",
        pioPoints: "Oles tipis",
        pharmacistName: "Apt. Rina"
      }
    ];
    expect(filterAndSortCounselings(counselings, "br-1", "", "date", "desc")).toHaveLength(0);
    expect(filterAndSortCounselings(counselings, "br-2", "aminah", "date", "desc")).toHaveLength(1);
  });

  it("builds per-item and combined etiket labels with pharmacist resolution", () => {
    const ctx = {
      branches: [{ id: "br-1", name: "Cabang Utama", pharmacistName: ["Apt. Dina"] }],
      activeBranchObj: null,
      tenant: { name: "Apotek Demo", address: "Jl. Mawar", phone: "08123", pharmacistName: "Apt. Fallback" },
      currentUserFullName: "Kasir A"
    };

    const perItem = buildEtiketLabelsForPrescription(samplePrescriptions[0], "per_item", ctx);
    expect(perItem).toHaveLength(2);
    expect(perItem[0].labelTag).toBe("R/1");
    expect(perItem[0].drugName).toContain("Paracetamol (10 TAB)");
    expect(perItem[0].pharmacistName).toBe("Apt. Dina");

    const combined = buildEtiketLabelsForPrescription(samplePrescriptions[1], "combined", ctx);
    expect(combined).toHaveLength(1);
    expect(combined[0].labelTag).toBe("Racikan");
    expect(combined[0].drugName).toBe("Salep racikan kulit");
    expect(getBranchPrimaryPharmacist({ pharmacistName: ["", "Apt. Sari"] })).toBe("Apt. Sari");
    expect(getBranchPrimaryPharmacist(null)).toBe("");
  });
});
