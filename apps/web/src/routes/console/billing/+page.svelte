<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { page } from "$app/stores";
  import { AlertCircle, Plus, QrCode, RefreshCw, Sparkles, Settings2 } from "lucide-svelte";
  import { formatRupiah } from "@apoteku/core";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import ModalCreateInvoice from "../modals/ModalCreateInvoice.svelte";
  import ModalPayQris from "../modals/ModalPayQris.svelte";
  import ModalManagePlan from "../modals/ModalManagePlan.svelte";
  import BillingOwnerPlans from "./components/BillingOwnerPlans.svelte";
  import BillingInvoicesTable from "./components/BillingInvoicesTable.svelte";
  import BillingPlansTable from "./components/BillingPlansTable.svelte";
  import BillingQrisSettings from "./components/BillingQrisSettings.svelte";
  import { BillingController } from "./billingController.svelte";

  const isSuperAdmin = $derived(authStore.user?.role === "SUPERADMIN");
  const ctrl = new BillingController();
  const unpaidInvoices = $derived(ctrl.invoices.filter((inv) => inv.status === "UNPAID"));
  let hasHandledInitialPlanParam = false;

  onDestroy(() => ctrl.stopQrisPolling());

  onMount(async () => {
    const planParam = $page.url.searchParams.get("plan")?.trim().toUpperCase() || null;
    if (planParam) ctrl.highlightedPlanCode = planParam;

    await ctrl.loadData();

    if (!hasHandledInitialPlanParam && planParam && !isSuperAdmin) {
      hasHandledInitialPlanParam = true;
      const matchedPlan = ctrl.plans.find((p) => String(p.code || "").toUpperCase() === planParam);
      const isTrialPlan = String(matchedPlan?.billingCycle || "").toUpperCase() === "TRIAL";
      const isAlreadyActiveSamePlan =
        ctrl.currentSub?.planId === matchedPlan?.id &&
        String(ctrl.currentSub?.status || "").toUpperCase() === "ACTIVE";

      if (typeof window !== "undefined") {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("plan");
        window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
      }

      if (matchedPlan && !isTrialPlan && !isAlreadyActiveSamePlan) {
        await ctrl.handleUpgradePlan(matchedPlan, isSuperAdmin);
      }
    }
  });
</script>

<div class="space-y-5">
  <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
    <div>
      <h1 class="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
        Billing &amp; Subscriptions
      </h1>
      <p class="text-xs sm:text-sm text-slate-500 mt-0.5">
        Paket langganan, auto-invoice, dan pembayaran multi-channel
      </p>
    </div>

    {#if isSuperAdmin}
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={ctrl.isAutoGenerating}
          onclick={() => void ctrl.handleAutoGenerate()}
          class="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 shadow-sm disabled:opacity-50"
        >
          <RefreshCw class="w-3.5 h-3.5" />
          <span>{ctrl.isAutoGenerating ? "Memproses..." : "Generate Tagihan Jatuh Tempo"}</span>
        </button>
        <button
          type="button"
          onclick={() => (ctrl.showCreateModal = true)}
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-[#4F46E5] hover:bg-[#4338CA] shadow-sm"
        >
          <Plus class="w-4 h-4" />
          <span>Buat Invoice Manual</span>
        </button>
      </div>
    {/if}
  </div>

  {#if isSuperAdmin}
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <div class="bg-white rounded-xl border border-slate-200/90 p-4 shadow-sm">
        <div class="text-xs font-semibold text-slate-500">Monthly Recurring Revenue</div>
        <div class="text-2xl font-bold text-slate-900 mt-1">{formatRupiah(ctrl.summary.mrr)}</div>
        <div class="text-[11px] text-emerald-600 mt-0.5">Rasio lunas: {ctrl.summary.paidRatioPercent}%</div>
      </div>
      <div class="bg-white rounded-xl border border-slate-200/90 p-4 shadow-sm">
        <div class="text-xs font-semibold text-slate-500">Menunggu Verifikasi Pembayaran</div>
        <div class="text-2xl font-bold text-amber-600 mt-1">{ctrl.summary.pendingVerificationCount} Invoice</div>
      </div>
      <div class="bg-white rounded-xl border border-slate-200/90 p-4 shadow-sm">
        <div class="text-xs font-semibold text-slate-500">Total Pembayaran Lunas</div>
        <div class="text-2xl font-bold text-emerald-600 mt-1">{formatRupiah(ctrl.summary.paidTotal)}</div>
      </div>
    </div>
  {/if}

  {#if !isSuperAdmin}
    {#if unpaidInvoices.length > 0}
      <div class="rounded-xl bg-amber-50 border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="flex items-start gap-2.5 text-xs">
          <AlertCircle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div class="font-bold text-amber-900">Ada {unpaidInvoices.length} Tagihan Pending</div>
            <p class="text-[11px] text-amber-800 mt-0.5">
              Invoice <span class="font-mono font-bold">{unpaidInvoices[0].invoiceNo}</span> sebesar
              <strong>{formatRupiah(Number(unpaidInvoices[0].amount || 0))}</strong> siap dilanjutkan kapan saja.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={ctrl.busyId === unpaidInvoices[0].id}
          onclick={() => void ctrl.handleOpenQris(unpaidInvoices[0], isSuperAdmin)}
          class="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 shadow-xs"
        >
          <QrCode class="w-3.5 h-3.5" />
          <span>Lanjutkan Pembayaran</span>
        </button>
      </div>
    {/if}

    <BillingOwnerPlans
      currentSub={ctrl.currentSub}
      plans={ctrl.plans}
      isLoading={ctrl.isLoading}
      busyId={ctrl.busyId}
      highlightedPlanCode={ctrl.highlightedPlanCode}
      onUpgradePlan={(plan) => void ctrl.handleUpgradePlan(plan, isSuperAdmin)}
      onCancelScheduledDowngrade={() => void ctrl.handleCancelScheduledDowngrade()}
    />
  {/if}

  {#if isSuperAdmin}
    <div class="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
      <button
        type="button"
        onclick={() => (ctrl.activeTab = "invoices")}
        class="px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors {ctrl.activeTab === 'invoices' ? 'bg-[#4F46E5] text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}"
      >
        Daftar Tagihan &amp; Invoice
      </button>
      <button
        type="button"
        onclick={() => (ctrl.activeTab = "plans")}
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors {ctrl.activeTab === 'plans' ? 'bg-[#4F46E5] text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}"
      >
        <Sparkles class="w-3.5 h-3.5" />
        <span>Kelola Paket Subscription</span>
      </button>
      <button
        type="button"
        onclick={() => (ctrl.activeTab = "qris")}
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors {ctrl.activeTab === 'qris' ? 'bg-[#4F46E5] text-white' : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'}"
      >
        <Settings2 class="w-3.5 h-3.5" />
        <span>Pengaturan Pembayaran &amp; Auto-Billing</span>
      </button>
    </div>
  {/if}

  {#if ctrl.activeTab === "invoices" || !isSuperAdmin}
    <BillingInvoicesTable
      invoices={ctrl.invoices}
      isLoading={ctrl.isLoading}
      {isSuperAdmin}
      busyId={ctrl.busyId}
      bind:search={ctrl.search}
      bind:statusFilter={ctrl.statusFilter}
      onSearchOrFilterChange={() => void ctrl.loadData()}
      onOpenQris={(inv) => void ctrl.handleOpenQris(inv, isSuperAdmin)}
      onVerify={(id) => void ctrl.handleVerify(id)}
    />
  {/if}

  {#if isSuperAdmin && ctrl.activeTab === "plans"}
    <BillingPlansTable
      plans={ctrl.plans}
      onAddPlan={() => {
        ctrl.editPlanTarget = null;
        ctrl.showPlanModal = true;
      }}
      onEditPlan={(p) => {
        ctrl.editPlanTarget = p;
        ctrl.showPlanModal = true;
      }}
    />
  {/if}

  {#if isSuperAdmin && ctrl.activeTab === "qris"}
    <div class="rounded-xl border p-4 text-xs {ctrl.qrisConfig.midtrans?.configured ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="font-bold">
          Midtrans Payment Gateway:
          <span class="font-mono ml-1">
            {ctrl.qrisConfig.midtrans?.configured ? `${ctrl.qrisConfig.midtrans.mode} AKTIF` : "BELUM DIKONFIGURASI"}
          </span>
        </div>
        {#if ctrl.qrisConfig.midtrans?.keyPrefix}
          <span class="px-2 py-0.5 rounded bg-white/80 border border-emerald-200 font-mono text-[11px]">
            Server Key: {ctrl.qrisConfig.midtrans.keyPrefix}
          </span>
        {/if}
      </div>
      {#if ctrl.qrisConfig.midtrans?.sandboxNotes}
        <p class="mt-1 text-[11px] opacity-90">{ctrl.qrisConfig.midtrans.sandboxNotes}</p>
      {/if}
    </div>
    <BillingQrisSettings
      bind:qrisConfig={ctrl.qrisConfig}
      isSaving={ctrl.isSavingQris}
      onSubmit={(e) => void ctrl.handleSaveQrisConfig(e)}
    />
  {/if}
</div>

<ModalCreateInvoice
  open={ctrl.showCreateModal}
  tenants={ctrl.tenantOptions}
  onClose={() => (ctrl.showCreateModal = false)}
  onSuccess={() => void ctrl.loadData()}
/>

<ModalManagePlan
  open={ctrl.showPlanModal}
  editPlan={ctrl.editPlanTarget}
  onClose={() => (ctrl.showPlanModal = false)}
  onSuccess={() => void ctrl.loadData()}
/>

<ModalPayQris
  open={ctrl.qrisModal.open}
  invoiceNo={ctrl.qrisModal.invoiceNo}
  amount={ctrl.qrisModal.amount}
  merchantName={ctrl.qrisModal.merchantName}
  paymentChannel={ctrl.qrisModal.paymentChannel}
  paymentInstructions={ctrl.qrisModal.paymentInstructions}
  enabledPaymentChannels={ctrl.qrisModal.enabledPaymentChannels}
  manualBankAccounts={ctrl.qrisModal.manualBankAccounts}
  dynamicQris={ctrl.qrisModal.dynamicQris}
  qrImageUrl={ctrl.qrisModal.qrImageUrl}
  qrExpiresAt={ctrl.qrisModal.qrExpiresAt}
  gatewayProvider={ctrl.qrisModal.gatewayProvider}
  gatewayMode={ctrl.qrisModal.gatewayMode}
  gatewayWarning={ctrl.qrisModal.gatewayWarning}
  qrisConfigured={ctrl.qrisModal.qrisConfigured}
  canConfirmPayment={ctrl.qrisModal.canConfirm}
  isConfirming={ctrl.busyId === ctrl.qrisModal.invoiceId}
  isCheckingStatus={ctrl.isCheckingQrisStatus}
  isSwitchingChannel={ctrl.isSwitchingChannel}
  onSelectChannel={(ch) => void ctrl.handleSwitchPaymentChannel(ch)}
  onCheckStatus={() => void ctrl.checkQrisStatus(false)}
  onClose={() => {
    ctrl.stopQrisPolling();
    const wasWaitingUserPayment = ctrl.qrisModal.canConfirm;
    ctrl.qrisModal.open = false;
    if (wasWaitingUserPayment) {
      alertStore.info(
        "Pembayaran Pending",
        "Tagihan tetap tersimpan di Daftar Tagihan & Invoice dan dapat Anda lanjutkan kapan saja."
      );
    }
  }}
  onConfirmPayment={() => {
    ctrl.stopQrisPolling();
    void ctrl.handleConfirmQrisFromModal();
  }}
/>
