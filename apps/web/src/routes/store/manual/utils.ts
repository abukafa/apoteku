import type { ManualCategory, ManualChapter } from "$lib/data/manualContent";

export const MANUAL_CATEGORY_OPTIONS: { value: ManualCategory; label: string }[] = [
  { value: "SEMUA", label: "Semua Kategori" },
  { value: "MEMULAI", label: "Memulai" },
  { value: "OPERASIONAL", label: "Operasional" },
  { value: "LOGISTIK", label: "Logistik & PBF" },
  { value: "KEUANGAN", label: "Keuangan & Audit" }
];

export function filterManualChapters(
  chapters: readonly ManualChapter[],
  category: ManualCategory,
  rawQuery: string
): ManualChapter[] {
  const q = rawQuery.trim().toLowerCase();
  return chapters.filter((ch) => {
    const matchCategory = category === "SEMUA" || ch.category === category;
    if (!matchCategory) return false;
    if (!q) return true;

    return (
      ch.title.toLowerCase().includes(q) ||
      ch.summary.toLowerCase().includes(q) ||
      ch.targetRoles.toLowerCase().includes(q) ||
      ch.relatedRoute.toLowerCase().includes(q) ||
      (ch.tips ?? "").toLowerCase().includes(q) ||
      ch.steps.some(
        (step) =>
          step.title.toLowerCase().includes(q) ||
          step.detail.toLowerCase().includes(q)
      )
    );
  });
}

export interface ChapterNeighbors {
  prev: ManualChapter | null;
  next: ManualChapter | null;
  index: number;
  total: number;
}

export function getChapterNeighbors(
  chapters: readonly ManualChapter[],
  activeId: string
): ChapterNeighbors {
  const total = chapters.length;
  if (total === 0) {
    return { prev: null, next: null, index: -1, total: 0 };
  }

  const idx = chapters.findIndex((c) => c.id === activeId);
  if (idx === -1) {
    return { prev: null, next: total > 1 ? chapters[1] : null, index: 0, total };
  }

  return {
    prev: idx > 0 ? chapters[idx - 1] : null,
    next: idx < total - 1 ? chapters[idx + 1] : null,
    index: idx,
    total
  };
}
