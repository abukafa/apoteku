<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import {
    CheckCircle2,
    Clock,
    FileText,
    Lock,
    Plus,
    Printer,
    Stethoscope,
    Store
  } from "lucide-svelte";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import OfflineSnapshotBanner from "$lib/components/ui/OfflineSnapshotBanner.svelte";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import ModalCetakEtiket from "./modals/ModalCetakEtiket.svelte";
  import ModalDetailResep from "./modals/ModalDetailResep.svelte";
  import ModalInputResep from "./modals/ModalInputResep.svelte";
  import ModalPioHandover from "./modals/ModalPioHandover.svelte";
  import { PelayananState } from "./pelayananController.svelte";
  import TabGeneratorEtiket from "./tabs/TabGeneratorEtiket.svelte";
  import TabKonselingPio from "./tabs/TabKonselingPio.svelte";
  import TabResepMasuk from "./tabs/TabResepMasuk.svelte";

  const state = new PelayananState();

  onMount(() => state.init());
  onDestroy(() => state.destroy());
</script>

<svelte:head>
  <title>Pelayanan &bull; {tenantStore.current.name || "Hafidz Farma"}</title>
</svelte:head>

<div class="space-y-6">
  <PageHeader
    title="Pelayanan & Resep"
    subtitle="Skrining klinis resep dokter dan obat"
    icon={FileText}
    breadcrumbs={[{ label: "Pelayanan Kefarmasian" }]}
  >
    {#snippet actions()}
      <div class="grid grid-rows-2 sm:justify-items-end gap-2">
        <div class="flex justify-end gap-2">
          <button
            type="button"
            onclick={state.openManualEtiketModal}
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-all shadow-xs"
          >
            <Printer class="w-4 h-4 text-brand-blue" />
            <span>Etiket Manual</span>
          </button>

          {#if state.canCreatePrescription}
            <button
              type="button"
              onclick={state.resetNewResepModal}
              disabled={!networkStore.effectiveOnline}
              title={networkStore.effectiveOnline ? "Input Resep Dokter Baru" : "Membutuhkan koneksi online"}
              class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {#if !networkStore.effectiveOnline}
                <Lock class="w-4 h-4" />
              {:else}
                <Plus class="w-4 h-4" />
              {/if}
              <span>Input Resep Dokter</span>
            </button>
          {/if}
        </div>

        {#if state.isPrivilegedBranchSwitcher}
          <div class="w-56">
            <Select
              value={state.selectedBranchId}
              onchange={(val) => state.handleBranchChange(val)}
              options={[
                { value: "ALL", label: "Semua Cabang Apotek" },
                ...state.branches.map((b) => ({ value: b.id, label: b.name }))
              ]}
            />
          </div>
        {:else}
          <div class="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 font-bold text-xs" title="Cabang Penugasan">
            <Store class="w-3.5 h-3.5 text-brand-blue" />
            <span>{authStore.user?.branchName || state.activeBranchObj?.name || tenantStore.current.name || "Apotek Hafidz Farma"}</span>
          </div>
        {/if}
      </div>
    {/snippet}
  </PageHeader>

  {#if !networkStore.effectiveOnline}
    <OfflineSnapshotBanner syncedAt={state.lastSnapshotAt} />
  {/if}

  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    <MetricCard
      title="Resep Hari Ini"
      value="{state.metrics.todayCount} Resep"
      subtext="{state.metrics.racikanCount} Racikan, {state.metrics.nonRacikanCount} Non-Racikan"
      icon={FileText}
      variant="brand"
    />
    <MetricCard
      title="Sedang Disiapkan"
      value="{state.metrics.preparingCount} Resep"
      subtext={state.metrics.preparingTodayCount === state.metrics.preparingCount
        ? "Skrining & peracikan aktif"
        : `${state.metrics.preparingTodayCount} hari ini • ${state.metrics.preparingCount} antrean aktif`}
      icon={Clock}
      variant="warning"
    />
    <MetricCard
      title="Selesai (PIO)"
      value="{state.metrics.dispensedCount} Resep"
      subtext="Diserahkan hari ini beserta edukasi"
      icon={CheckCircle2}
      variant="success"
    />
    <MetricCard
      title="Total Perujuk"
      value="{state.doctors.length} Dokter"
      subtext="Terdaftar di database apotek"
      icon={Stethoscope}
      variant="default"
    />
  </div>

  <div class="flex items-center gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto pb-1 no-scrollbar">
    <button
      type="button"
      onclick={() => (state.activeTab = "resep")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {state.activeTab === 'resep' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <span>Resep Masuk ({state.branchFilteredPrescriptions.length})</span>
      {#if state.activeTab === "resep"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => (state.activeTab = "etiket")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {state.activeTab === 'etiket' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <span>Generator Etiket</span>
      {#if state.activeTab === "etiket"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    <button
      type="button"
      onclick={() => (state.activeTab = "konseling")}
      class="pb-3 px-3 transition-colors relative whitespace-nowrap {state.activeTab === 'konseling' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <span>PIO & Konseling ({state.sortedCounselings.length})</span>
      {#if state.activeTab === "konseling"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>
  </div>

  {#if state.activeTab === "resep"}
    <TabResepMasuk {state} />
  {:else if state.activeTab === "etiket"}
    <TabGeneratorEtiket {state} />
  {:else if state.activeTab === "konseling"}
    <TabKonselingPio {state} />
  {/if}
</div>

<ModalInputResep {state} />
<ModalPioHandover {state} />
<ModalDetailResep {state} />
<ModalCetakEtiket {state} />
