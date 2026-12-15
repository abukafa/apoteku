<script lang="ts">
  import { Eye, FileText, Lock, Printer } from "lucide-svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { PelayananState } from "../pelayananController.svelte";
  import type { ResepStatusFilter } from "../types";

  let { state }: { state: PelayananState } = $props();
</script>

<DataTable
  title="Antrian Resep Dokter & Racikan"
  subtitle="Verifikasi legalitas skrining resep dokter, perhitungan tuslah/embalase, dan penyiapan obat"
  searchPlaceholder="Cari nomor resep, nama pasien, atau dokter..."
  bind:searchValue={state.searchQuery}
  totalCount={state.sortedPrescriptions.length}
  currentPage={state.resepPage}
  totalPages={state.resepTotalPages}
  pageSize={state.PAGE_SIZE}
  onPageChange={(p) => (state.resepPage = p)}
  isLoading={state.isLoadingData}
  emptyText="Belum ada antrian resep dokter di database."
  emptyIcon={FileText}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
        <FileText class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Antrian Resep Dokter & Racikan</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200/60">
            {state.sortedPrescriptions.length}
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Skrining resep dokter, tuslah/embalase</p>
      </div>
    </div>
  {/snippet}

  {#snippet filters()}
    <div class="w-44 shrink-0">
      <Select
        value={state.statusFilter}
        onchange={(val) => {
          state.statusFilter = val as ResepStatusFilter;
          state.resepPage = 1;
        }}
        options={[
          { value: "ALL", label: "Semua Status" },
          { value: "DRAFT", label: "Draft Skrining" },
          { value: "VERIFIED", label: "Disiapkan" },
          { value: "DISPENSED", label: "Selesai (PIO)" }
        ]}
      />
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="recipeNumber" label="No. Resep" sortKey={state.resepSortKey} sortDirection={state.resepSortDirection} onsort={state.handleResepSort} />
    <SortableTh key="patientName" label="Pasien" sortKey={state.resepSortKey} sortDirection={state.resepSortDirection} onsort={state.handleResepSort} />
    <SortableTh key="tuslah" label="Tuslah & Embalase" dataType="currency" align="right" sortKey={state.resepSortKey} sortDirection={state.resepSortDirection} onsort={state.handleResepSort} />
    <SortableTh key="totalPrice" label="Total Resep" dataType="currency" align="right" sortKey={state.resepSortKey} sortDirection={state.resepSortDirection} onsort={state.handleResepSort} />
    <SortableTh key="status" label="Status" align="center" sortKey={state.resepSortKey} sortDirection={state.resepSortDirection} onsort={state.handleResepSort} />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if state.isLoadingData}
      <tr>
        <td colspan="7" class="py-12 text-center text-xs text-slate-400">
          Memuat data pelayanan resep dari server...
        </td>
      </tr>
    {:else if state.paginatedPrescriptions.length === 0}
      <tr>
        <td colspan="7" class="py-12 text-center text-xs text-slate-400">
          <div class="flex flex-col items-center justify-center gap-2">
            <FileText class="w-8 h-8 text-slate-300" />
            <span>Belum ada antrian resep dokter di database. Klik tombol "Input Resep Dokter Baru" atau lakukan transaksi resep di POS.</span>
          </div>
        </td>
      </tr>
    {:else}
      {#each state.paginatedPrescriptions as r}
        <tr class="hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
            {r.recipeNumber}
            <div class="text-[10px] text-slate-400 font-normal">{r.date}</div>
            <div class="text-[10px] text-brand-blue font-sans font-semibold">{r.branchName}</div>
          </td>
          <td class="py-3.5 px-4 font-bold text-slate-800">
            {r.patientName}
            <div class="text-slate-500 font-semibold text-xs">{r.doctorName}</div>
          </td>
          <td class="py-3.5 px-4 text-right font-mono text-[11px] text-slate-600">
            <div>Tuslah: {formatRupiah(r.tuslah)}</div>
            <div>Embalase: {formatRupiah(r.embalase)}</div>
          </td>
          <td class="py-3.5 px-4 text-right font-mono font-bold text-brand-blue">
            {formatRupiah(r.totalPrice)}
            <div class="text-[10px] text-slate-400 font-normal">
              Obat: {formatRupiah(r.drugSubtotal)}
            </div>
          </td>
          <td class="py-3.5 px-4 text-center">
            {#if r.status === "DISPENSED"}
              <Badge type="SUCCESS" label="SELESAI (PIO)" />
            {:else if r.status === "VERIFIED"}
              <Badge type="WARNING" label="DISIAPKAN" />
            {:else}
              <Badge type="INFO" label="DRAFT" />
            {/if}
          </td>
          <td class="py-3.5 px-4 text-center">
            <div class="flex items-center justify-center gap-1.5">
              {#if r.status === "DRAFT" && state.canVerifyPrescription}
                <button
                  type="button"
                  disabled={state.verifyingPrescriptionId === r.id || !networkStore.effectiveOnline}
                  onclick={() => state.verifyPrescription(r)}
                  class="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-bold transition-colors shadow-xs inline-flex items-center gap-1"
                  title={networkStore.effectiveOnline ? "Verifikasi Skrining Klinis & Mulai Racik" : "Membutuhkan koneksi online"}
                >
                  {#if !networkStore.effectiveOnline}
                    <Lock class="w-3 h-3" />
                  {/if}
                  <span>{state.verifyingPrescriptionId === r.id ? "Memproses..." : "Verifikasi"}</span>
                </button>
              {:else if r.status === "VERIFIED"}
                <button
                  type="button"
                  disabled={!networkStore.effectiveOnline}
                  onclick={() => state.openPioHandoverModal(r)}
                  class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-[11px] font-bold transition-colors shadow-xs inline-flex items-center gap-1"
                  title={networkStore.effectiveOnline ? "Serahkan Obat & Catat Edukasi PIO" : "Membutuhkan koneksi online"}
                >
                  {#if !networkStore.effectiveOnline}
                    <Lock class="w-3 h-3" />
                  {/if}
                  <span>Serahkan</span>
                </button>
              {/if}

              <button
                type="button"
                onclick={() => state.openEtiketForPrescription(r)}
                class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue"
                title="Cetak Etiket Obat"
              >
                <Printer class="w-4 h-4" />
              </button>

              <button
                type="button"
                onclick={() => state.openDetailModal(r)}
                class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue"
                title="Detail Skrining & Komposisi Resep"
              >
                <Eye class="w-4 h-4" />
              </button>
            </div>
          </td>
        </tr>
      {/each}
    {/if}
  {/snippet}
</DataTable>
