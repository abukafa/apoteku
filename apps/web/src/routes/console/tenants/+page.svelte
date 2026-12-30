<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { ConsoleController } from "../consoleController.svelte";
  import TenantActivityTable from "../components/TenantActivityTable.svelte";
  import ModalTambahTenant from "../modals/ModalTambahTenant.svelte";
  import ModalKelolaTenant from "../modals/ModalKelolaTenant.svelte";
  import ModalBillingTenant from "../modals/ModalBillingTenant.svelte";

  const ctrl = new ConsoleController();

  onMount(() => {
    void ctrl.init();
  });

  onDestroy(() => {
    ctrl.destroy();
  });
</script>

<div class="space-y-5">
  <div>
    <h1 class="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight">
      Management Tenant
    </h1>
    <p class="text-[11px] sm:text-sm text-slate-500 mt-0.5 line-clamp-1 sm:line-clamp-none">
      {ctrl.isSuperAdmin
        ? "Status seluruh apotek terdaftar, paket langganan, verifikasi pembayaran, dan Support Mode."
        : "Status langganan, tagihan, dan akses store apotek Anda."}
    </p>
  </div>

  <TenantActivityTable
    tenants={ctrl.tenants}
    plans={ctrl.plans}
    total={ctrl.totalTenantsCount}
    page={ctrl.page}
    totalPages={ctrl.totalPages}
    bind:searchQuery={ctrl.searchQuery}
    bind:selectedPlan={ctrl.selectedPlan}
    bind:selectedStatus={ctrl.selectedStatus}
    isSuperAdmin={ctrl.isSuperAdmin}
    impersonatingTenantId={ctrl.impersonatingTenantId}
    onFilterChange={() => {
      ctrl.page = 1;
      void ctrl.loadTenants();
    }}
    onPageChange={(nextPage) => {
      ctrl.page = nextPage;
      void ctrl.loadTenants();
    }}
    onEnterStore={(t) => ctrl.enterStore(t)}
    onManageTenant={(t) => (ctrl.manageTenantTarget = t)}
    onOpenBilling={(t) => ctrl.openBillingModal(t)}
    onAddTenant={() => (ctrl.showAddTenantModal = true)}
    onExportLogs={() => ctrl.exportAuditLogsCsv()}
  />
</div>

<ModalTambahTenant
  open={ctrl.showAddTenantModal}
  plans={ctrl.plans}
  onClose={() => (ctrl.showAddTenantModal = false)}
  onSuccess={() => {
    void ctrl.loadOverview();
    void ctrl.loadTenants();
  }}
/>

<ModalKelolaTenant
  tenant={ctrl.manageTenantTarget}
  plans={ctrl.plans}
  onClose={() => (ctrl.manageTenantTarget = null)}
  onSuccess={() => {
    void ctrl.loadOverview();
    void ctrl.loadTenants();
  }}
/>

<ModalBillingTenant
  tenant={ctrl.billingTenantTarget}
  invoices={ctrl.tenantInvoices}
  isLoading={ctrl.isLoadingInvoices}
  isSuperAdmin={ctrl.isSuperAdmin}
  onClose={() => (ctrl.billingTenantTarget = null)}
  onVerifyInvoice={(id) => ctrl.verifyInvoice(id)}
/>
