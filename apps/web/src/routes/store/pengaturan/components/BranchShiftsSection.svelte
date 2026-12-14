<script lang="ts">
  import { AlertTriangle, Clock, Download, Edit3, Plus, Trash2 } from "lucide-svelte";
  import { normalizeBranchShiftName, validateShiftTimeFormat } from "@apoteku/core";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import BranchShiftFormPanel from "./BranchShiftFormPanel.svelte";

  export interface BranchShiftItem {
    id?: string;
    tempId?: string;
    name: string;
    startTime: string;
    endTime: string;
    sortOrder: number;
    isActive: boolean;
  }

  let {
    branchId = null,
    branches = [],
    canEdit = false,
    draftShifts = $bindable<BranchShiftItem[]>([]),
    onShiftsChanged
  }: {
    branchId: string | null;
    branches: any[];
    canEdit?: boolean;
    draftShifts?: BranchShiftItem[];
    onShiftsChanged?: () => Promise<void> | void;
  } = $props();

  let savedShifts = $state<BranchShiftItem[]>([]);
  let isLoading = $state(false);
  let isSubmitting = $state(false);
  let isImporting = $state(false);
  let formError = $state("");

  let panelMode = $state<"none" | "form" | "import">("none");
  let editingKey = $state<string | null>(null);
  let formName = $state("");
  let formStartTime = $state("07:00");
  let formEndTime = $state("14:00");
  let formSortOrder = $state(1);
  let formIsActive = $state(true);
  let importSourceBranchId = $state("");

  const displayedShifts = $derived(branchId ? savedShifts : draftShifts);
  const activeCount = $derived(displayedShifts.filter((s) => s.isActive).length);
  const otherBranchOptions = $derived(
    branches
      .filter((b) => b.id !== branchId)
      .map((b) => {
        const count = Array.isArray(b.shifts) ? b.shifts.length : Number(b.shiftCount || 0);
        return {
          value: b.id,
          label: `${b.name} (#${b.code})`,
          sublabel: count > 0 ? `${count} jadwal shift terdaftar` : "Belum ada jadwal shift"
        };
      })
  );

  function sortShiftItems(items: BranchShiftItem[]): BranchShiftItem[] {
    return [...items].sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      if (a.startTime !== b.startTime) return a.startTime.localeCompare(b.startTime);
      return a.name.localeCompare(b.name);
    });
  }

  async function fetchBranchShifts(targetBranchId: string) {
    isLoading = true;
    formError = "";
    try {
      const res = await api.branchShifts.list(targetBranchId, false);
      if (res?.success && Array.isArray(res.data)) {
        savedShifts = sortShiftItems(
          res.data.map((s: any) => ({
            id: s.id,
            name: s.name,
            startTime: s.startTime,
            endTime: s.endTime,
            sortOrder: Number(s.sortOrder || 1),
            isActive: s.isActive !== false
          }))
        );
      } else {
        savedShifts = [];
      }
    } catch (err: any) {
      formError = err?.message || "Gagal memuat jadwal shift cabang.";
    } finally {
      isLoading = false;
    }
  }

  $effect(() => {
    const id = branchId;
    panelMode = "none";
    editingKey = null;
    formError = "";
    importSourceBranchId = "";
    if (id) {
      fetchBranchShifts(id);
    } else {
      savedShifts = [];
    }
  });

  function closePanel() {
    panelMode = "none";
    editingKey = null;
    formError = "";
  }

  function openAddForm() {
    if (!canEdit) return;
    editingKey = null;
    formError = "";
    const nextOrder =
      displayedShifts.length > 0
        ? Math.max(...displayedShifts.map((s) => Number(s.sortOrder || 0))) + 1
        : 1;
    formName = "";
    formStartTime = nextOrder === 1 ? "07:00" : nextOrder === 2 ? "14:00" : "21:00";
    formEndTime = nextOrder === 1 ? "14:00" : nextOrder === 2 ? "21:00" : "07:00";
    formSortOrder = nextOrder;
    formIsActive = true;
    panelMode = "form";
  }

  function openEditForm(item: BranchShiftItem) {
    if (!canEdit) return;
    editingKey = item.id || item.tempId || null;
    formError = "";
    formName = item.name;
    formStartTime = item.startTime;
    formEndTime = item.endTime;
    formSortOrder = Number(item.sortOrder || 1);
    formIsActive = item.isActive !== false;
    panelMode = "form";
  }

  async function handleSaveForm() {
    if (!canEdit) return;
    formError = "";
    const trimmedName = formName.trim();
    if (!trimmedName) {
      formError = "Nama shift wajib diisi (contoh: Shift Pagi).";
      return;
    }
    if (!validateShiftTimeFormat(formStartTime) || !validateShiftTimeFormat(formEndTime)) {
      formError = "Jam mulai dan jam selesai wajib berformat HH:MM (contoh: 07:00).";
      return;
    }
    const normalized = normalizeBranchShiftName(trimmedName);
    const duplicate = displayedShifts.find(
      (s) => (s.id || s.tempId) !== editingKey && normalizeBranchShiftName(s.name) === normalized
    );
    if (duplicate) {
      formError = `Nama shift "${trimmedName}" sudah ada di cabang ini.`;
      return;
    }

    const orderVal =
      Number.isFinite(Number(formSortOrder)) && Number(formSortOrder) > 0
        ? Math.floor(Number(formSortOrder))
        : 1;

    if (!branchId) {
      draftShifts = editingKey
        ? sortShiftItems(
            draftShifts.map((s) =>
              (s.tempId || s.id) === editingKey
                ? {
                    ...s,
                    name: trimmedName,
                    startTime: formStartTime,
                    endTime: formEndTime,
                    sortOrder: orderVal,
                    isActive: formIsActive
                  }
                : s
            )
          )
        : sortShiftItems([
            ...draftShifts,
            {
              tempId: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              name: trimmedName,
              startTime: formStartTime,
              endTime: formEndTime,
              sortOrder: orderVal,
              isActive: formIsActive
            }
          ]);
      alertStore.toast(
        editingKey
          ? `Jadwal "${trimmedName}" diperbarui pada draft cabang.`
          : `Jadwal "${trimmedName}" ditambahkan ke draft cabang.`,
        "success"
      );
      closePanel();
      return;
    }

    isSubmitting = true;
    try {
      const res = editingKey
        ? await api.branchShifts.update(editingKey, {
            name: trimmedName,
            startTime: formStartTime,
            endTime: formEndTime,
            sortOrder: orderVal,
            isActive: formIsActive
          })
        : await api.branchShifts.create({
            branchId,
            name: trimmedName,
            startTime: formStartTime,
            endTime: formEndTime,
            sortOrder: orderVal,
            isActive: formIsActive
          });
      if (!res?.success) {
        formError = res?.error || "Gagal menyimpan jadwal shift.";
        return;
      }
      alertStore.toast(
        editingKey
          ? `Jadwal shift "${trimmedName}" berhasil diperbarui.`
          : `Jadwal shift "${trimmedName}" berhasil ditambahkan.`,
        "success"
      );
      closePanel();
      await fetchBranchShifts(branchId);
      await onShiftsChanged?.();
    } catch (err: any) {
      formError = err?.message || "Gagal menyimpan jadwal shift.";
    } finally {
      isSubmitting = false;
    }
  }

  async function handleDeleteShift(item: BranchShiftItem) {
    if (!canEdit) return;
    const confirmed = await alertStore.confirm({
      type: "danger",
      title: "Hapus Jadwal Shift?",
      message: `Jadwal "${item.name} (${item.startTime} - ${item.endTime})" akan dihapus dari daftar shift cabang ini. Riwayat transaksi & laporan shift terdahulu tetap aman.`,
      confirmText: "Ya, Hapus Shift",
      cancelText: "Batal"
    });
    if (!confirmed) return;

    if (!branchId) {
      const targetKey = item.tempId || item.id;
      draftShifts = draftShifts.filter((s) => (s.tempId || s.id) !== targetKey);
      alertStore.toast(`Jadwal "${item.name}" dihapus dari draft.`, "info");
      return;
    }
    if (!item.id) return;

    isSubmitting = true;
    try {
      const res = await api.branchShifts.delete(item.id);
      if (!res?.success) {
        alertStore.danger("Gagal Menghapus Shift", res?.error || "Terjadi kesalahan saat menghapus shift.");
        return;
      }
      alertStore.toast(`Jadwal shift "${item.name}" berhasil dihapus.`, "success");
      await fetchBranchShifts(branchId);
      await onShiftsChanged?.();
    } catch (err: any) {
      alertStore.danger("Gagal Menghapus Shift", err?.message || "Terjadi kesalahan jaringan.");
    } finally {
      isSubmitting = false;
    }
  }

  async function handleImportShifts() {
    if (!canEdit || !importSourceBranchId) return;
    const sourceBranch = branches.find((b) => b.id === importSourceBranchId);
    const sourceLabel = sourceBranch ? `${sourceBranch.name} (#${sourceBranch.code})` : "cabang sumber";

    const confirmed = await alertStore.confirm({
      type: "info",
      title: "Import Jadwal Shift Cabang",
      message: `Salin seluruh jadwal shift dari ${sourceLabel} ke cabang ini? Shift dengan nama yang sama akan otomatis dilewati (tidak duplikat).`,
      confirmText: "Import Sekarang",
      cancelText: "Batal"
    });
    if (!confirmed) return;

    isImporting = true;
    formError = "";
    try {
      if (!branchId) {
        const res = await api.branchShifts.list(importSourceBranchId, false);
        if (!res?.success || !Array.isArray(res.data) || res.data.length === 0) {
          formError = `Cabang ${sourceLabel} belum memiliki jadwal shift untuk diimpor.`;
          return;
        }
        const existingNames = new Set(draftShifts.map((s) => normalizeBranchShiftName(s.name)));
        let imported = 0;
        let skipped = 0;
        const merged = [...draftShifts];

        for (const src of res.data) {
          const norm = normalizeBranchShiftName(src.name);
          if (existingNames.has(norm)) {
            skipped += 1;
            continue;
          }
          existingNames.add(norm);
          merged.push({
            tempId: `draft-imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: src.name,
            startTime: src.startTime,
            endTime: src.endTime,
            sortOrder: Number(src.sortOrder || merged.length + 1),
            isActive: src.isActive !== false
          });
          imported += 1;
        }
        draftShifts = sortShiftItems(merged);
        importSourceBranchId = "";
        closePanel();
        alertStore.toast(
          `${imported} shift ditambahkan ke draft${skipped > 0 ? ` (${skipped} duplikat dilewati)` : ""}.`,
          imported > 0 ? "success" : "info"
        );
        return;
      }

      const res = await api.branchShifts.importFromBranch(importSourceBranchId, branchId);
      if (!res?.success) {
        formError = res?.error || "Gagal mengimpor jadwal shift.";
        return;
      }
      importSourceBranchId = "";
      closePanel();
      alertStore.toast(res.message || "Jadwal shift berhasil diimpor.", "success");
      await fetchBranchShifts(branchId);
      await onShiftsChanged?.();
    } catch (err: any) {
      formError = err?.message || "Gagal mengimpor jadwal shift.";
    } finally {
      isImporting = false;
    }
  }
</script>

<!-- 2B. JADWAL SHIFT KASIR PER CABANG (`branch_shifts`) -->
<div class="pt-5 border-t border-slate-200 space-y-3">
  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
    <div>
      <h4 class="font-bold text-indigo-700 text-xs uppercase tracking-wider flex items-center gap-1.5">
        <Clock class="w-4 h-4" />
        <span>Jadwal Shift Kasir Cabang ({activeCount} Aktif / {displayedShifts.length} Total)</span>
      </h4>
      <p class="text-[11px] text-slate-500 mt-0.5">
        Pilihan shift saat kasir membuka shift di POS (F10) khusus cabang ini.
        {#if !branchId}
          <span class="text-indigo-600 font-semibold">Draft akan otomatis disimpan saat cabang dibuat.</span>
        {/if}
      </p>
    </div>

    {#if canEdit}
      <div class="flex items-center gap-2 shrink-0 flex-wrap">
        {#if otherBranchOptions.length > 0}
          <button
            type="button"
            onclick={() => {
              formError = "";
              panelMode = panelMode === "import" ? "none" : "import";
            }}
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-slate-700 border border-slate-200 font-bold text-[11px] transition-colors cursor-pointer"
          >
            <Download class="w-3.5 h-3.5" />
            <span>Import dari Cabang Lain</span>
          </button>
        {/if}
        <button
          type="button"
          onclick={openAddForm}
          class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-700 font-bold text-[11px] transition-colors cursor-pointer"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>Tambah Shift</span>
        </button>
      </div>
    {/if}
  </div>

  {#if formError}
    <div class="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-semibold text-[11px] flex items-start gap-2">
      <AlertTriangle class="w-4 h-4 shrink-0 mt-0.5" />
      <span>{formError}</span>
    </div>
  {/if}

  {#if canEdit}
    <BranchShiftFormPanel
      mode={panelMode}
      isEditing={Boolean(editingKey)}
      {isSubmitting}
      {isImporting}
      bind:formName
      bind:formStartTime
      bind:formEndTime
      bind:formSortOrder
      bind:formIsActive
      bind:importSourceBranchId
      {otherBranchOptions}
      onSaveForm={handleSaveForm}
      onImport={handleImportShifts}
      onClose={closePanel}
    />
  {/if}

  {#if isLoading}
    <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/60 text-center text-[11px] text-slate-500 font-semibold">
      Memuat jadwal shift cabang...
    </div>
  {:else if displayedShifts.length === 0}
    <div class="p-4 rounded-xl border border-dashed border-amber-300 bg-amber-50/70 flex items-start gap-2.5">
      <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
      <div class="text-[11px] text-amber-900 space-y-0.5">
        <div class="font-bold">Belum ada jadwal shift untuk cabang ini</div>
        <p class="text-amber-800/90 leading-relaxed">
          Pilihan shift di modal <strong>Rekonsiliasi &amp; Shift Kasir (F10)</strong> POS akan kosong hingga Anda menambahkan minimal 1 jadwal shift aktif atau mengimpor dari cabang lain.
        </p>
      </div>
    </div>
  {:else}
    <div class="space-y-2">
      {#each displayedShifts as sh (sh.id || sh.tempId)}
        <div
          class="p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 {sh.isActive ? 'bg-slate-50 border-slate-200/90' : 'bg-slate-100/70 border-slate-200 opacity-75'}"
        >
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="px-2 py-0.5 rounded-lg bg-indigo-100 text-indigo-800 font-mono font-black text-[10px] shrink-0">
              #{sh.sortOrder}
            </span>
            <div class="flex items-center gap-2 flex-wrap min-w-0">
              <span class="font-bold text-slate-900 text-xs">{sh.name}</span>
              <span class="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-mono text-[10px] font-bold text-slate-700">
                {sh.startTime} - {sh.endTime}
              </span>
              {#if sh.isActive}
                <span class="px-1.5 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase">
                  Aktif
                </span>
              {:else}
                <span class="px-1.5 py-0.5 rounded-md bg-slate-200 text-slate-600 text-[9px] font-black uppercase">
                  Nonaktif
                </span>
              {/if}
            </div>
          </div>

          {#if canEdit}
            <div class="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onclick={() => openEditForm(sh)}
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-400 hover:text-indigo-700 text-slate-600 font-bold text-[10px] transition-colors cursor-pointer"
                title="Edit jadwal shift"
              >
                <Edit3 class="w-3 h-3" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onclick={() => handleDeleteShift(sh)}
                class="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-50"
                title="Hapus jadwal shift"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>
