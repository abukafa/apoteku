export interface DenominationItem {
  value: number;
  label: string;
  type: "BANKNOTE" | "COIN";
  colorClass: string;
}

export const IDR_DENOMINATIONS: DenominationItem[] = [
  { value: 100000, label: "Rp 100.000", type: "BANKNOTE", colorClass: "text-rose-600 bg-rose-50 border-rose-200" },
  { value: 50000, label: "Rp 50.000", type: "BANKNOTE", colorClass: "text-blue-600 bg-blue-50 border-blue-200" },
  { value: 20000, label: "Rp 20.000", type: "BANKNOTE", colorClass: "text-emerald-600 bg-emerald-50 border-emerald-200" },
  { value: 10000, label: "Rp 10.000", type: "BANKNOTE", colorClass: "text-purple-600 bg-purple-50 border-purple-200" },
  { value: 5000, label: "Rp 5.000", type: "BANKNOTE", colorClass: "text-amber-600 bg-amber-50 border-amber-200" },
  { value: 2000, label: "Rp 2.000", type: "BANKNOTE", colorClass: "text-slate-600 bg-slate-100 border-slate-300" },
  { value: 1000, label: "Rp 1.000", type: "BANKNOTE", colorClass: "text-teal-600 bg-teal-50 border-teal-200" },
  { value: 500, label: "Rp 500", type: "COIN", colorClass: "text-slate-500 bg-slate-50 border-slate-200" },
  { value: 200, label: "Rp 200", type: "COIN", colorClass: "text-slate-500 bg-slate-50 border-slate-200" },
  { value: 100, label: "Rp 100", type: "COIN", colorClass: "text-slate-500 bg-slate-50 border-slate-200" }
];

export type DenominationCounts = Record<number, number>;

export interface DenominationSummary {
  totalAmount: number;
  totalPieces: number;
  breakdown: Array<{ value: number; count: number; subtotal: number }>;
}

/**
 * Menghitung total nominal uang fisik kasir berdasarkan rincian lembar / keping pecahan
 */
export function calculateDenominationTotal(counts: DenominationCounts): DenominationSummary {
  let totalAmount = 0;
  let totalPieces = 0;
  const breakdown: Array<{ value: number; count: number; subtotal: number }> = [];

  for (const item of IDR_DENOMINATIONS) {
    const count = Math.max(0, Math.floor(Number(counts[item.value]) || 0));
    if (count > 0) {
      const subtotal = count * item.value;
      totalAmount += subtotal;
      totalPieces += count;
      breakdown.push({
        value: item.value,
        count,
        subtotal
      });
    }
  }

  return {
    totalAmount,
    totalPieces,
    breakdown
  };
}

/**
 * Memformat rincian pecahan fisik uang ke dalam string catatan berita acara tutup shift
 * Contoh output: "[Pecahan: 100kx10, 50kx5, 20kx3 | Total: Rp 1.310.000] Catatan kasir..."
 */
export function formatDenominationNotes(counts: DenominationCounts, userNotes?: string): string {
  const summary = calculateDenominationTotal(counts);
  if (summary.totalPieces === 0) {
    return (userNotes || "").trim();
  }

  const parts = summary.breakdown.map((b) => {
    const kVal = b.value >= 1000 ? `${b.value / 1000}k` : `${b.value}`;
    return `${kVal}x${b.count}`;
  });

  const formattedTotal = `Rp ${summary.totalAmount.toLocaleString("id-ID")}`;
  const denomHeader = `[Pecahan: ${parts.join(", ")} | Total: ${formattedTotal}]`;

  const extraNotes = (userNotes || "").replace(/\[Pecahan:.*?\]/gi, "").trim();
  return extraNotes ? `${denomHeader} ${extraNotes}` : denomHeader;
}

/**
 * Membaca kembali (parsing) string rincian pecahan fisik uang dari catatan shift
 */
export function parseDenominationNotes(
  notes?: string | null
): { counts: DenominationCounts; totalAmount: number; userNotes: string } | null {
  if (!notes || !notes.includes("[Pecahan:")) return null;

  const match = notes.match(/\[Pecahan:\s*(.*?)\s*\|\s*Total:\s*([^\]]+)\]/i);
  if (!match) return null;

  const content = match[1];
  const counts: DenominationCounts = {};
  let calculatedTotal = 0;

  const items = content.split(",").map((s) => s.trim());
  for (const item of items) {
    const pair = item.split("x");
    if (pair.length === 2) {
      let rawVal = pair[0].trim().toLowerCase();
      let multiplier = 1;
      if (rawVal.endsWith("k")) {
        multiplier = 1000;
        rawVal = rawVal.slice(0, -1);
      }
      const val = Number(rawVal) * multiplier;
      const count = Number(pair[1].trim());
      if (!isNaN(val) && !isNaN(count) && count > 0) {
        counts[val] = count;
        calculatedTotal += val * count;
      }
    }
  }

  const userNotes = notes.replace(match[0], "").trim();
  return {
    counts,
    totalAmount: calculatedTotal,
    userNotes
  };
}
