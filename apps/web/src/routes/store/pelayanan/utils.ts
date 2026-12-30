import { compareTableValues, type SortDirection } from "$lib/components/ui/DataTable.types";
import type {
  CounselingRecord,
  EtiketLabelItem,
  NewResepForm,
  PrescriptionItem,
  PrescriptionRecord,
  ResepStatusFilter
} from "./types";

export function formatTodayDdMmYyyy(): string {
  return new Date().toLocaleDateString("id-ID");
}

export function parseDateSafe(value?: string | Date | null): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const trimmed = String(value).trim();
  if (!trimmed) return null;
  const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (ymdMatch) {
    const [, y, m, d, hh = "0", mm = "0", ss = "0"] = ymdMatch;
    return new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isSameLocalDay(date: Date | null, ref: Date): boolean {
  if (!date) return false;
  return (
    date.getFullYear() === ref.getFullYear() &&
    date.getMonth() === ref.getMonth() &&
    date.getDate() === ref.getDate()
  );
}

export function defaultBudIsoDate(daysAhead = 30): string {
  return new Date(Date.now() + daysAhead * 86400000).toISOString().slice(0, 10);
}

export function getUnitResepPrice(unitObj: any): number {
  if (!unitObj) return 0;
  return Number(
    unitObj.salePriceResep ??
      unitObj.prices?.prescription ??
      unitObj.salePriceGeneral ??
      unitObj.prices?.general ??
      0
  );
}

export function roundQty(val: number): number {
  return Math.round(val * 10000) / 10000;
}

export function formatQty(val: number): string {
  return Number(val || 0).toLocaleString("id-ID", { maximumFractionDigits: 4 });
}

export function getBranchPrimaryPharmacist(br: any): string {
  if (!br) return "";
  if (Array.isArray(br.pharmacistName)) return br.pharmacistName.filter(Boolean)[0] || "";
  return typeof br.pharmacistName === "string" ? br.pharmacistName : "";
}

export function getQueuedBaseForProduct(items: PrescriptionItem[], productId: string): number {
  if (!productId) return 0;
  return roundQty(
    items
      .filter((i) => i.productId === productId)
      .reduce((sum, i) => sum + Number(i.qty || 0) * Math.max(1, Number(i.conversionFactor || 1)), 0)
  );
}

export function getRemainingBaseForProduct(items: PrescriptionItem[], prod: any): number {
  if (!prod) return 0;
  return roundQty(Math.max(0, Number(prod.totalStockBase || 0) - getQueuedBaseForProduct(items, prod.id)));
}

export function createInitialNewResepForm(branchId = ""): NewResepForm {
  return {
    branchId,
    type: "NON_RACIKAN",
    compoundForm: "KAPSUL",
    compoundQty: 10,
    etiketType: "PUTIH",
    signa: "3 x Sehari 1",
    instruction: "Sesudah Makan",
    budDate: defaultBudIsoDate(30),
    tuslah: 0,
    embalase: 0,
    notes: "",
    allergyHistory: "Tidak ada",
    prescriptionImageUrl: "",
    items: []
  };
}

export function filterPrescriptionsByBranch(
  prescriptions: PrescriptionRecord[],
  selectedBranchId: string,
  branches: Array<{ id: string; name: string }>
): PrescriptionRecord[] {
  return prescriptions.filter((r) => {
    if (selectedBranchId === "ALL") return true;
    if (r.branchId === selectedBranchId) return true;
    const matched = branches.find((b) => b.id === selectedBranchId);
    if (matched && (r.branchId === matched.id || r.branchName === matched.name)) return true;
    return false;
  });
}

export function computeResepMetrics(
  branchFiltered: PrescriptionRecord[],
  now: Date = new Date()
) {
  const today = branchFiltered.filter((r) => isSameLocalDay(parseDateSafe(r.date), now));
  const racikanCount = today.filter((r) => r.type === "RACIKAN").length;
  const nonRacikanCount = today.filter((r) => r.type === "NON_RACIKAN").length;
  const preparingCount = branchFiltered.filter(
    (r) => r.status === "DRAFT" || r.status === "VERIFIED"
  ).length;
  const preparingTodayCount = today.filter(
    (r) => r.status === "DRAFT" || r.status === "VERIFIED"
  ).length;
  const dispensedCount = branchFiltered.filter(
    (r) => r.status === "DISPENSED" && isSameLocalDay(parseDateSafe(r.dispensedAt || r.date), now)
  ).length;

  return {
    todayCount: today.length,
    racikanCount,
    nonRacikanCount,
    preparingCount,
    preparingTodayCount,
    dispensedCount
  };
}

export function filterAndSortPrescriptions(
  branchFiltered: PrescriptionRecord[],
  statusFilter: ResepStatusFilter,
  searchQuery: string,
  sortKey: string,
  sortDirection: SortDirection
): PrescriptionRecord[] {
  const q = searchQuery.trim().toLowerCase();
  const filtered = branchFiltered.filter((r) => {
    const matchStatus = statusFilter === "ALL" || r.status === statusFilter;
    if (!q) return matchStatus;
    const matchSearch =
      (r.recipeNumber || "").toLowerCase().includes(q) ||
      (r.patientName || "").toLowerCase().includes(q) ||
      (r.doctorName || "").toLowerCase().includes(q) ||
      (r.notes || "").toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  if (!sortKey || !sortDirection) return filtered;
  return [...filtered].sort((a, b) => {
    let valA: any;
    let valB: any;
    let type: "string" | "number" = "string";

    switch (sortKey) {
      case "recipeNumber":
        valA = a.recipeNumber;
        valB = b.recipeNumber;
        break;
      case "patientName":
        valA = a.patientName;
        valB = b.patientName;
        break;
      case "tuslah":
        valA = Number(a.tuslah || 0) + Number(a.embalase || 0);
        valB = Number(b.tuslah || 0) + Number(b.embalase || 0);
        type = "number";
        break;
      case "totalPrice":
        valA = Number(a.totalPrice || 0);
        valB = Number(b.totalPrice || 0);
        type = "number";
        break;
      case "status":
        valA = a.status;
        valB = b.status;
        break;
      default:
        valA = (a as Record<string, any>)[sortKey];
        valB = (b as Record<string, any>)[sortKey];
    }
    return compareTableValues(valA, valB, sortDirection, type);
  });
}

export function filterAndSortCounselings(
  records: CounselingRecord[],
  selectedBranchId: string,
  searchQuery: string,
  sortKey: string,
  sortDirection: SortDirection
): CounselingRecord[] {
  const q = searchQuery.trim().toLowerCase();
  const filtered = records.filter((c) => {
    const matchBranch = selectedBranchId === "ALL" || c.branchId === selectedBranchId;
    if (!q) return matchBranch;
    const matchSearch =
      (c.recipeNumber || "").toLowerCase().includes(q) ||
      (c.patientName || "").toLowerCase().includes(q) ||
      (c.drugSummary || "").toLowerCase().includes(q) ||
      (c.doctorName || "").toLowerCase().includes(q);
    return matchBranch && matchSearch;
  });

  if (!sortKey || !sortDirection) return filtered;
  return [...filtered].sort((a, b) => {
    let valA: any;
    let valB: any;
    let type: "string" | "number" | "date" = "string";

    switch (sortKey) {
      case "date":
        valA = a.date;
        valB = b.date;
        type = "date";
        break;
      case "patientName":
        valA = a.patientName;
        valB = b.patientName;
        break;
      case "drugSummary":
        valA = a.drugSummary;
        valB = b.drugSummary;
        break;
      case "allergyNote":
        valA = a.allergyNote;
        valB = b.allergyNote;
        break;
      case "pioPoints":
        valA = a.pioPoints;
        valB = b.pioPoints;
        break;
      case "pharmacistName":
        valA = a.pharmacistName;
        valB = b.pharmacistName;
        break;
      default:
        valA = (a as Record<string, any>)[sortKey];
        valB = (b as Record<string, any>)[sortKey];
    }
    return compareTableValues(valA, valB, sortDirection, type);
  });
}

export interface EtiketDefaultsContext {
  branches: any[];
  activeBranchObj: any;
  tenant: {
    name: string;
    address?: string;
    phone?: string;
    pharmacistName?: string;
  };
  currentUserFullName?: string;
}

export function buildEtiketLabelsForPrescription(
  r: PrescriptionRecord,
  mode: "per_item" | "combined",
  ctx: EtiketDefaultsContext
): EtiketLabelItem[] {
  const rxBranch =
    ctx.branches.find((b) => (r.branchId && b.id === r.branchId) || (r.branchName && b.name === r.branchName)) ||
    ctx.activeBranchObj;
  const rxBranchPharmacist = getBranchPrimaryPharmacist(rxBranch);
  const baseHeader = {
    recipeNumber: r.recipeNumber,
    branchName: (r.branchName || rxBranch?.name || ctx.tenant.name).toUpperCase(),
    branchAddress: r.branchAddress || rxBranch?.address || ctx.tenant.address || "",
    branchPhone: r.branchPhone || rxBranch?.phone || ctx.tenant.phone || "",
    pharmacistName:
      r.verifiedByName ||
      rxBranchPharmacist ||
      ctx.currentUserFullName ||
      ctx.tenant.pharmacistName ||
      "",
    patientName: r.patientName,
    instruction: r.instruction || "Sesudah Makan",
    date: (r.date || "").split(" ")[0] || formatTodayDdMmYyyy(),
    budDate: r.budDate || defaultBudIsoDate(30),
    type: r.etiketType
  };

  const items = Array.isArray(r.items) ? r.items : [];
  if (mode === "per_item" && items.length > 0) {
    return items.map((item, idx) => {
      const dosageSuffix =
        item.dosageNote && item.dosageNote !== "-" ? ` • ${item.dosageNote}` : "";
      return {
        id: `${r.id}-item-${idx}`,
        labelTag: `R/${idx + 1}`,
        enabled: true,
        ...baseHeader,
        drugName: `${item.productName} (${item.qty} ${item.unit})${dosageSuffix}`,
        signa: r.signa || "Sesuai aturan pakai"
      };
    });
  }

  const combinedSummary =
    r.notes || items.map((i) => `${i.productName} (${i.qty} ${i.unit})`).join(", ");

  return [
    {
      id: `${r.id}-combined`,
      labelTag: r.type === "RACIKAN" ? "Racikan" : "Gabungan",
      enabled: true,
      ...baseHeader,
      drugName: combinedSummary || "Obat Resep",
      signa: r.signa || "Sesuai aturan pakai"
    }
  ];
}
