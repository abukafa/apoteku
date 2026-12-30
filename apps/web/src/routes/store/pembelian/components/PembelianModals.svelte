<script lang="ts">
  import ModalInputFaktur from "../modals/ModalInputFaktur.svelte";
  import ModalPembelianLangsung from "../modals/ModalPembelianLangsung.svelte";
  import ModalDetailFaktur from "../modals/ModalDetailFaktur.svelte";
  import ModalPelunasanHutang from "../modals/ModalPelunasanHutang.svelte";
  import ModalBuatSp from "../modals/ModalBuatSp.svelte";
  import ModalCetakSp from "../modals/ModalCetakSp.svelte";
  import ModalBagiHasilKonsinyasi from "../modals/ModalBagiHasilKonsinyasi.svelte";
  import ModalKonsinyasiBaru from "../modals/ModalKonsinyasiBaru.svelte";
  import type { PurchaseInvoiceRecord, PurchaseOrderRecord, ConsignmentRecord } from "../types";

  let {
    // Open states (bindable)
    isInputInvoiceOpen = $bindable(false),
    isDirectPurchaseOpen = $bindable(false),
    isInvoiceDetailOpen = $bindable(false),
    isPayDebtOpen = $bindable(false),
    isCreateSpOpen = $bindable(false),
    isPrintSpOpen = $bindable(false),
    isSettleKsnOpen = $bindable(false),
    isAddKsnOpen = $bindable(false),

    // Selected objects
    prefillSpForInvoice = null,
    selectedInvoiceDetail = null,
    selectedInvoiceForPayment = null,
    selectedSpForPrint = null,
    selectedKsnForSettle = null,

    // Shared data
    branches = [],
    suppliers = [],
    products = [],
    purchaseOrders = [],
    pendingPurchaseOrders = [],
    pendingConsignmentPurchaseOrders = [],
    invoices = [],
    selectedBranchId = "1",

    // Permissions
    canReceiveInvoice = true,
    canCreatePO = true,
    canPayDebt = true,

    // Callbacks
    onInvoiceSaved,
    onPurchaseOrderSaved,
    onConsignmentSaved,
    onReloadProducts
  }: {
    isInputInvoiceOpen?: boolean;
    isDirectPurchaseOpen?: boolean;
    isInvoiceDetailOpen?: boolean;
    isPayDebtOpen?: boolean;
    isCreateSpOpen?: boolean;
    isPrintSpOpen?: boolean;
    isSettleKsnOpen?: boolean;
    isAddKsnOpen?: boolean;

    prefillSpForInvoice?: PurchaseOrderRecord | null;
    selectedInvoiceDetail?: PurchaseInvoiceRecord | null;
    selectedInvoiceForPayment?: PurchaseInvoiceRecord | null;
    selectedSpForPrint?: PurchaseOrderRecord | null;
    selectedKsnForSettle?: ConsignmentRecord | null;

    branches: any[];
    suppliers: any[];
    products: any[];
    purchaseOrders: PurchaseOrderRecord[];
    pendingPurchaseOrders: PurchaseOrderRecord[];
    pendingConsignmentPurchaseOrders: PurchaseOrderRecord[];
    invoices: PurchaseInvoiceRecord[];
    selectedBranchId: string;

    canReceiveInvoice?: boolean;
    canCreatePO?: boolean;
    canPayDebt?: boolean;

    onInvoiceSaved: () => Promise<void>;
    onPurchaseOrderSaved: () => Promise<void>;
    onConsignmentSaved: () => Promise<void>;
    onReloadProducts?: () => Promise<void>;
  } = $props();
</script>

<ModalInputFaktur
  bind:open={isInputInvoiceOpen}
  {branches}
  {suppliers}
  {products}
  {purchaseOrders}
  {pendingPurchaseOrders}
  {selectedBranchId}
  prefillSp={prefillSpForInvoice}
  {canReceiveInvoice}
  onSuccess={async () => {
    await onInvoiceSaved();
  }}
/>

<ModalPembelianLangsung
  bind:open={isDirectPurchaseOpen}
  {branches}
  {suppliers}
  {products}
  {selectedBranchId}
  {canReceiveInvoice}
  onSuccess={async () => {
    await onInvoiceSaved();
  }}
/>

<ModalDetailFaktur
  bind:open={isInvoiceDetailOpen}
  invoice={selectedInvoiceDetail}
  {products}
  canCorrectSku={canReceiveInvoice}
  onCorrected={async () => {
    await onInvoiceSaved();
  }}
/>

<ModalPelunasanHutang
  bind:open={isPayDebtOpen}
  invoice={selectedInvoiceForPayment}
  {canPayDebt}
  onSuccess={async () => {
    await onInvoiceSaved();
  }}
/>

<ModalBuatSp
  bind:open={isCreateSpOpen}
  {branches}
  {suppliers}
  {products}
  {purchaseOrders}
  {invoices}
  {canCreatePO}
  defaultBranchId={selectedBranchId}
  onSuccess={async () => {
    await onPurchaseOrderSaved();
  }}
/>

<ModalCetakSp
  bind:open={isPrintSpOpen}
  sp={selectedSpForPrint}
/>

<ModalBagiHasilKonsinyasi
  bind:open={isSettleKsnOpen}
  consignment={selectedKsnForSettle}
  onSuccess={async () => {
    await onConsignmentSaved();
  }}
/>

<ModalKonsinyasiBaru
  bind:open={isAddKsnOpen}
  {branches}
  {suppliers}
  {products}
  pendingPurchaseOrders={pendingConsignmentPurchaseOrders}
  {canReceiveInvoice}
  defaultBranchId={selectedBranchId}
  onSuccess={async () => {
    await onConsignmentSaved();
    if (onReloadProducts) await onReloadProducts();
  }}
/>
