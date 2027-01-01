<script lang="ts">
  import { onMount } from "svelte";
  import {
    Building2,
    CheckCircle2,
    HardDrive,
    Lock,
    Printer,
    Save,
    Settings,
    Store,
    Truck,
    User,
    Users
  } from "lucide-svelte";
  import { getOfflineRoutePolicy, isOfflineTabAllowed } from "@apoteku/core";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import OfflineRestrictedScreen from "$lib/components/ui/OfflineRestrictedScreen.svelte";
  import OfflineSnapshotBanner from "$lib/components/ui/OfflineSnapshotBanner.svelte";
  import ThermalReceiptSheet from "$lib/components/ui/ThermalReceiptSheet.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
  import { PengaturanState, type PengaturanTab } from "./pengaturanController.svelte";

  import TabAkunSaya from "./tabs/TabAkunSaya.svelte";
  import TabProfilApotek from "./tabs/TabProfilApotek.svelte";
  import TabDaftarCabang from "./tabs/TabDaftarCabang.svelte";
  import TabPengguna from "./tabs/TabPengguna.svelte";
  import TabPrinter from "./tabs/TabPrinter.svelte";
  import TabLayananKurir from "./tabs/TabLayananKurir.svelte";
  import TabDiagnostik from "./tabs/TabDiagnostik.svelte";

  import ModalBankAccount from "./modals/ModalBankAccount.svelte";
  import ModalConfirmSipnap from "./modals/ModalConfirmSipnap.svelte";
  import ModalUserManagement from "./modals/ModalUserManagement.svelte";
  import ModalUserPermissions from "./modals/ModalUserPermissions.svelte";
  import ModalUserBranches from "./modals/ModalUserBranches.svelte";
  import ModalServiceCourier from "./modals/ModalServiceCourier.svelte";

  const ctrl = new PengaturanState();

  bindUrlTab<PengaturanTab>({
    allowedTabs: ["profil", "apotek", "cabang", "pengguna", "printer", "layanan_kurir", "diagnostik"],
    defaultTab: "profil",
    slugs: { layanan_kurir: "layanan" },
    getTab: () => ctrl.activeTab,
    setTab: (tab) => {
      ctrl.activeTab = tab;
    }
  });

  $effect(() => {
    ctrl.syncGuardsAndUser();
  });

  onMount(async () => {
    await ctrl.init();
  });

  const pengaturanOfflinePolicy = getOfflineRoutePolicy("/store/pengaturan");
  let isActiveTabAllowedOffline = $derived(
    isOfflineTabAllowed("/store/pengaturan", ctrl.activeTab, networkStore.effectiveOnline)
  );
  let canSaveCurrentTabOffline = $derived(
    networkStore.effectiveOnline || ctrl.activeTab === "printer"
  );
</script>

<svelte:head>
  <title>Pengaturan &bull; {tenantStore.current.name || "Hafidz Farma"}</title>
</svelte:head>

<div class="space-y-6">
  <!-- PAGE HEADER -->
  <PageHeader
    title="Pengaturan Sistem"
    subtitle="Konfigurasi profil apotek, cabang, hak akses staf, dan printer"
    icon={Settings}
    breadcrumbs={[{ label: "Pengaturan" }]}
  >
    {#snippet actions()}
      <button
        type="button"
        disabled={!canSaveCurrentTabOffline}
        title={canSaveCurrentTabOffline ? "Simpan Pengaturan" : "Membutuhkan koneksi online"}
        onclick={() => ctrl.handleSaveSettings()}
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {#if !canSaveCurrentTabOffline}
          <Lock class="w-4 h-4" />
        {:else}
          <Save class="w-4 h-4" />
        {/if}
        <span>Simpan Perubahan</span>
      </button>
    {/snippet}
  </PageHeader>

  {#if ctrl.saveSuccessMessage}
    <div class="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-2xl flex items-center gap-2">
      <CheckCircle2 class="w-4 h-4 text-emerald-600" />
      <span>{ctrl.saveSuccessMessage}</span>
    </div>
  {/if}

  <!-- TAB NAVIGATION -->
  <div class="flex items-center gap-1 sm:gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto no-scrollbar -mx-1 px-1">
    <button
      type="button"
      onclick={() => (ctrl.activeTab = "profil")}
      class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap cursor-pointer {ctrl.activeTab === 'profil' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <User class="w-4 h-4 text-brand-blue-600 shrink-0" />
        <span>Akun</span>
      </div>
      {#if ctrl.activeTab === "profil"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    {#if ctrl.canEditTenant}
      <button
        type="button"
        onclick={() => (ctrl.activeTab = "apotek")}
        class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap cursor-pointer {ctrl.activeTab === 'apotek' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/pengaturan', 'apotek', networkStore.effectiveOnline) ? 'opacity-50' : ''}"
      >
        <div class="flex items-center gap-2">
          <Building2 class="w-4 h-4 shrink-0" />
          <span>Profil Apotek</span>
          {#if !isOfflineTabAllowed('/store/pengaturan', 'apotek', networkStore.effectiveOnline)}
            <Lock class="w-3 h-3 text-amber-500 shrink-0" />
          {/if}
        </div>
        {#if ctrl.activeTab === "apotek"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    {#if ctrl.canAccessBranchTab}
      <button
        type="button"
        onclick={() => (ctrl.activeTab = "cabang")}
        class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap cursor-pointer {ctrl.activeTab === 'cabang' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/pengaturan', 'cabang', networkStore.effectiveOnline) ? 'opacity-50' : ''}"
      >
        <div class="flex items-center gap-2">
          <Store class="w-4 h-4 shrink-0" />
          <span>{ctrl.canViewBranchList ? "Daftar Cabang" : "Data Cabang"}</span>
          {#if !isOfflineTabAllowed('/store/pengaturan', 'cabang', networkStore.effectiveOnline)}
            <Lock class="w-3 h-3 text-amber-500 shrink-0" />
          {/if}
        </div>
        {#if ctrl.activeTab === "cabang"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    {#if ctrl.canEditTenant || ctrl.canAccessBranchTab}
      <button
        type="button"
        onclick={() => (ctrl.activeTab = "layanan_kurir")}
        class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap cursor-pointer {ctrl.activeTab === 'layanan_kurir' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/pengaturan', 'layanan_kurir', networkStore.effectiveOnline) ? 'opacity-50' : ''}"
      >
        <div class="flex items-center gap-2">
          <Truck class="w-4 h-4 shrink-0" />
          <span>Jasa & Kurir</span>
          {#if !isOfflineTabAllowed('/store/pengaturan', 'layanan_kurir', networkStore.effectiveOnline)}
            <Lock class="w-3 h-3 text-amber-500 shrink-0" />
          {/if}
        </div>
        {#if ctrl.activeTab === "layanan_kurir"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    {#if ctrl.canManageUsers}
      <button
        type="button"
        onclick={() => (ctrl.activeTab = "pengguna")}
        class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap cursor-pointer {ctrl.activeTab === 'pengguna' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'} {!isOfflineTabAllowed('/store/pengaturan', 'pengguna', networkStore.effectiveOnline) ? 'opacity-50' : ''}"
      >
        <div class="flex items-center gap-2">
          <Users class="w-4 h-4 shrink-0" />
          <span>Pengguna</span>
          {#if !isOfflineTabAllowed('/store/pengaturan', 'pengguna', networkStore.effectiveOnline)}
            <Lock class="w-3 h-3 text-amber-500 shrink-0" />
          {/if}
        </div>
        {#if ctrl.activeTab === "pengguna"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    {#if ctrl.canManageDevices}
      <button
        type="button"
        onclick={() => (ctrl.activeTab = "printer")}
        class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap cursor-pointer {ctrl.activeTab === 'printer' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
      >
        <div class="flex items-center gap-2">
          <Printer class="w-4 h-4 shrink-0" />
          <span>Printer</span>
        </div>
        {#if ctrl.activeTab === "printer"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    {#if authStore.user?.role !== "GUEST"}
      <button
        type="button"
        onclick={() => (ctrl.activeTab = "diagnostik")}
        class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap cursor-pointer {ctrl.activeTab === 'diagnostik' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
      >
        <div class="flex items-center gap-2">
          <HardDrive class="w-4 h-4 shrink-0" />
          <span>Storage</span>
        </div>
        {#if ctrl.activeTab === "diagnostik"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}
  </div>

  <!-- TAB CONTENT -->
  {#if !isActiveTabAllowedOffline}
    <OfflineRestrictedScreen
      isTabOnly={true}
      title="Tab Pengaturan Membutuhkan Koneksi Internet"
      reason={pengaturanOfflinePolicy.offlineNoticeReason}
    />
  {:else if ctrl.activeTab === "profil"}
    <TabAkunSaya {ctrl} />
  {:else if ctrl.activeTab === "apotek" && ctrl.canEditTenant}
    <TabProfilApotek {ctrl} />
  {:else if ctrl.activeTab === "cabang" && ctrl.canAccessBranchTab}
    <TabDaftarCabang {ctrl} />
  {:else if ctrl.activeTab === "pengguna" && ctrl.canManageUsers}
    <TabPengguna {ctrl} />
  {:else if ctrl.activeTab === "printer" && ctrl.canManageDevices}
    <TabPrinter {ctrl} />
  {:else if ctrl.activeTab === "layanan_kurir" && (ctrl.canEditTenant || ctrl.canAccessBranchTab)}
    <TabLayananKurir {ctrl} />
  {:else if ctrl.activeTab === "diagnostik"}
    <TabDiagnostik {ctrl} />
  {/if}
</div>

<!-- MODALS -->
<ModalConfirmSipnap {ctrl} />
<ModalBankAccount {ctrl} />
<ModalUserManagement {ctrl} />
<ModalUserPermissions {ctrl} />
<ModalUserBranches {ctrl} />
<ModalServiceCourier {ctrl} />

<!-- LEMBAR CETAK FISIK UNTUK UJI PRINTER -->
<ThermalReceiptSheet receipt={ctrl.activeTab === "printer" ? ctrl.testReceiptData : null} />
