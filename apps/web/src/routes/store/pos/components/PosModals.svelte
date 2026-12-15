<script lang="ts">
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { api } from "$lib/services/api";
  import ThermalReceiptSheet, { triggerThermalPrint } from "$lib/components/ui/ThermalReceiptSheet.svelte";
  import { toValidPriceTier } from "../utils";
  import { saveStoredHeldCarts } from "../cartOperations";
  import type { PosState } from "../posController.svelte";

  import ModalStrukReceipt from "../modals/ModalStrukReceipt.svelte";
  import ModalEtiketFarmasi from "../modals/ModalEtiketFarmasi.svelte";
  import ModalSuratJalanDelivery from "../modals/ModalSuratJalanDelivery.svelte";
  import ModalFakturB2b from "../modals/ModalFakturB2b.svelte";
  import ModalDraftHeldTransactions from "../modals/ModalDraftHeldTransactions.svelte";
  import ModalPettyCash from "../modals/ModalPettyCash.svelte";
  import ModalCustomerPicker from "../modals/ModalCustomerPicker.svelte";
  import ModalDoctorPicker from "../modals/ModalDoctorPicker.svelte";
  import ModalShiftKasir from "../modals/ModalShiftKasir.svelte";
  import ModalPriceCheck from "../modals/ModalPriceCheck.svelte";
  import ModalKeyboardShortcuts from "../modals/ModalKeyboardShortcuts.svelte";
  import ModalServiceFee from "../modals/ModalServiceFee.svelte";
  import ModalShippingFee from "../modals/ModalShippingFee.svelte";
  import ModalLockScreen from "../modals/ModalLockScreen.svelte";

  let { pos }: { pos: PosState } = $props();

  let wasPostCheckoutModalOpen = $state(false);
  $effect(() => {
    const isAnyPostCheckoutOpen = Boolean(
      pos.showReceiptModal ||
      pos.showEtiketModal ||
      pos.showDeliverySlipModal ||
      pos.showB2bInvoiceModal
    );
    if (wasPostCheckoutModalOpen && !isAnyPostCheckoutOpen) {
      // Transaksi baru setelah pembayaran selesai: otomatis fokus ke nama barang di mode umum
      if (pos.customerTypeDropdown === "general" && !pos.isTerminalLocked) {
        pos.focusSearchInput();
      }
    }
    wasPostCheckoutModalOpen = isAnyPostCheckoutOpen;
  });

  $effect(() => {
    if (pos.isShiftModalOpen) {
      if (pos.activeShift) {
        pos.refreshShiftSummary();
      } else {
        pos.loadBranchShifts(pos.selectedBranchId);
      }
    }
  });
</script>

<!-- 1. MODAL STRUK RECEIPT PREVIEW -->
<ModalStrukReceipt
  bind:open={pos.showReceiptModal}
  lastCheckoutResult={pos.lastCheckoutResult}
  activeThermalReceipt={pos.activeThermalReceipt}
  customerTypeDropdown={pos.customerTypeDropdown}
  onPrintThermal={() => {
    if (pos.activeThermalReceipt) triggerThermalPrint();
  }}
  onOpenEtiket={() => { pos.showReceiptModal = false; pos.showEtiketModal = true; }}
  onOpenDeliverySlip={() => { pos.showReceiptModal = false; pos.showDeliverySlipModal = true; }}
  onOpenB2bInvoice={() => { pos.showReceiptModal = false; pos.showB2bInvoiceModal = true; }}
/>

<!-- 2. MODAL ETIKET FARMASI -->
<ModalEtiketFarmasi
  bind:open={pos.showEtiketModal}
  lastCheckoutResult={pos.lastCheckoutResult}
  selectedBranch={pos.selectedBranch}
/>

<!-- 3. MODAL SURAT JALAN DELIVERY -->
<ModalSuratJalanDelivery
  bind:open={pos.showDeliverySlipModal}
  lastCheckoutResult={pos.lastCheckoutResult}
  courierName={pos.courierName}
  deliveryRecipientPhone={pos.deliveryRecipientPhone}
  deliveryAddress={pos.deliveryAddress}
/>

<!-- 4. MODAL FAKTUR NIAGA B2B -->
<ModalFakturB2b
  bind:open={pos.showB2bInvoiceModal}
  lastCheckoutResult={pos.lastCheckoutResult}
  selectedBranch={pos.selectedBranch}
  selectedCustomer={pos.selectedCustomer}
/>

<!-- THERMAL RECEIPT SHEET COMPONENT -->
<ThermalReceiptSheet receipt={pos.activeThermalReceipt} />

<!-- 5. MODAL DAFTAR DRAFT TRANSAKSI -->
<ModalDraftHeldTransactions
  bind:open={pos.showHeldModal}
  heldCarts={pos.heldCarts}
  currentTransactionId={pos.currentTransactionId}
  isSupervisorOrAbove={pos.isSupervisorOrAbove}
  onRecall={(hc) => {
    pos.cart = [...hc.cart];
    pos.currentInvoiceNo = hc.refNo;
    pos.currentTransactionId = hc.id;
    pos.customerTypeDropdown = toValidPriceTier(hc.customerType);
    pos.patientName = hc.patientName || "Pelanggan Umum";
    pos.showHeldModal = false;
    pos.saveWorkspace();
    pos.focusSearchInput();
  }}
  onCancel={(hc) => {
    pos.heldCarts = pos.heldCarts.filter((c) => c.id !== hc.id);
    saveStoredHeldCarts(pos.heldCarts);
    alertStore.toast("Draft transaksi dibatalkan.", "warning", "Draft Dibatalkan");
  }}
  onClose={() => { pos.showHeldModal = false; pos.focusSearchInput(); }}
/>

<!-- 6. MODAL KAS KELUAR / PETTY CASH -->
<ModalPettyCash
  bind:open={pos.showPettyCashModal}
  bind:pettyCashCategory={pos.pettyCashCategory}
  bind:pettyCashAmount={pos.pettyCashAmount}
  bind:pettyCashReason={pos.pettyCashReason}
  isSubmittingPettyCash={pos.isSubmittingPettyCash}
  selectedBranch={pos.selectedBranch}
  onSave={async () => {
    if (!networkStore.effectiveOnline) {
      alertStore.toast("Kas keluar (Petty Cash) membutuhkan koneksi online ke server.", "warning", "Mode Offline");
      return;
    }
    if (pos.pettyCashAmount <= 0) return;
    const amount = pos.pettyCashAmount;
    const category = pos.pettyCashCategory;
    const reason = pos.pettyCashReason;

    pos.shiftPettyCashOut += amount;
    pos.showPettyCashModal = false;
    pos.pettyCashAmount = 0;
    pos.pettyCashReason = "";

    try {
      await api.finance.recordCashMutation({
        branchId: pos.selectedBranchId,
        type: "OUT",
        category,
        account: "KAS_LACI",
        amount,
        description: reason || "Pengeluaran Kas Kecil Kasir"
      });
    } catch (e) {
      console.warn("[POS] Gagal catat petty cash ke server:", e);
    }

    alertStore.toast("Kas keluar berhasil dicatat ke buku kas.", "success", "Kas Keluar");
    pos.focusSearchInput();
  }}
  onClose={() => { pos.showPettyCashModal = false; pos.focusSearchInput(); }}
/>

<!-- 7. MODAL PILIH PELANGGAN -->
<ModalCustomerPicker
  bind:open={pos.showCustomerModal}
  customers={pos.customers}
  selectedCustomerId={pos.selectedCustomerId}
  onSelect={(cust) => {
    pos.selectedCustomerId = cust.id;
    pos.patientName = cust.name;
    const nextTier = toValidPriceTier(cust.priceTier);
    pos.customerTypeDropdown = nextTier;
    pos.syncCartDosageForTier(nextTier);
    pos.showCustomerModal = false;
    pos.focusSearchInput();
  }}
  onClose={() => { pos.showCustomerModal = false; pos.focusSearchInput(); }}
/>

<!-- 8. MODAL PILIH DOKTER -->
<ModalDoctorPicker
  bind:open={pos.showDoctorModal}
  doctors={pos.doctors}
  isLoadingDoctors={pos.isLoadingDoctors}
  onSelect={(doc) => {
    pos.doctorName = doc.name;
    pos.showDoctorModal = false;
    pos.focusSearchInput();
  }}
  onSaveNewDoctor={(data) => {
    pos.doctors.push({
      id: "doc-" + Date.now(),
      name: data.name,
      sip: data.sip,
      specialization: data.specialization,
      hospital: data.hospital,
      phone: data.phone
    });
    pos.doctorName = data.name;
    pos.showDoctorModal = false;
    alertStore.toast(`Dokter ${data.name} berhasil ditambahkan.`, "success", "Dokter Ditambahkan");
    pos.focusSearchInput();
  }}
  onClose={() => { pos.showDoctorModal = false; pos.focusSearchInput(); }}
/>

<!-- 9. MODAL SHIFT KASIR -->
<ModalShiftKasir
  bind:open={pos.isShiftModalOpen}
  activeShift={pos.activeShift}
  branchShifts={pos.branchShifts}
  isLoadingBranchShifts={pos.isLoadingBranchShifts}
  selectedBranchId={pos.selectedBranchId}
  selectedBranchName={pos.selectedBranch?.name || ""}
  canConfigureShifts={authStore.can("settings:tenant:edit")}
  shiftClosureSuccess={pos.shiftClosureSuccess}
  bind:selectedShiftValue={pos.selectedShiftValue}
  bind:shiftInitialCash={pos.shiftInitialCash}
  bind:shiftNotes={pos.shiftNotes}
  bind:shiftCloseMode={pos.shiftCloseMode}
  bind:shiftDenomCounts={pos.shiftDenomCounts}
  bind:shiftActualCash={pos.shiftActualCash}
  shiftCashSales={pos.shiftCashSales}
  shiftPettyCashOut={pos.shiftPettyCashOut}
  shiftPettyCashIn={pos.shiftPettyCashIn}
  shiftCashRefunds={pos.shiftCashRefunds}
  shiftExpectedCash={pos.shiftExpectedCash}
  shiftDiscrepancy={pos.shiftDiscrepancy}
  onOpenShift={() => {
    pos.openCashierShift();
  }}
  onCloseShift={() => {
    pos.closeCashierShift();
  }}
/>

<!-- 10. MODAL CEK HARGA & KATALOG STOK -->
<ModalPriceCheck
  bind:open={pos.showPriceCheckModal}
  allCatalogProducts={pos.allCatalogProducts}
  currentPriceTier={pos.currentPriceTier}
  onSelectProduct={(prod) => {
    pos.showPriceCheckModal = false;
    pos.handleSelectProduct(prod);
  }}
  onClose={() => { pos.showPriceCheckModal = false; pos.focusSearchInput(); }}
/>

<!-- 11. MODAL SHORTCUT KEYBOARD -->
<ModalKeyboardShortcuts
  bind:open={pos.showShortcutModal}
  onClose={() => { pos.showShortcutModal = false; pos.focusSearchInput(); }}
/>

<!-- 13. MODAL BIAYA JASA & TINDAKAN -->
<ModalServiceFee
  bind:open={pos.showServiceFeeModal}
  clinicServices={pos.clinicServices}
  serviceFee={pos.serviceFee}
  bind:modalSelectedServiceId={pos.modalSelectedServiceId}
  bind:modalServiceFee={pos.modalServiceFee}
  bind:modalServiceFeeNote={pos.modalServiceFeeNote}
  onApply={() => {
    const feeVal = Number(pos.modalServiceFee || 0);
    const noteVal = (pos.modalServiceFeeNote || "Biaya Jasa & Tindakan").trim();
    pos.showServiceFeeModal = false;
    if (feeVal > 0) {
      pos.addClinicServiceToCart(noteVal, feeVal, pos.modalSelectedServiceId);
    } else {
      pos.focusSearchInput();
    }
  }}
  onRemove={() => {
    pos.cart = pos.cart.filter(
      (i) => i.sku !== "SYS-JASA" && !String(i.productId || "").startsWith("srv-")
    );
    pos.serviceFee = 0;
    pos.serviceFeeNote = "";
    pos.showServiceFeeModal = false;
    pos.saveWorkspace();
    pos.focusSearchInput();
  }}
  onClose={() => { pos.showServiceFeeModal = false; pos.focusSearchInput(); }}
/>

<!-- 14. MODAL BIAYA ONGKIR & KURIR -->
<ModalShippingFee
  bind:open={pos.showShippingModal}
  couriers={pos.couriers}
  shippingCost={pos.shippingCost}
  cart={pos.cart}
  bind:modalCourierName={pos.modalCourierName}
  bind:modalShippingCost={pos.modalShippingCost}
  bind:modalDeliveryAddress={pos.modalDeliveryAddress}
  bind:modalDeliveryPhone={pos.modalDeliveryPhone}
  onApply={() => {
    pos.shippingCost = pos.modalShippingCost;
    pos.courierName = pos.modalCourierName;
    if (pos.modalDeliveryAddress) pos.deliveryAddress = pos.modalDeliveryAddress;
    if (pos.modalDeliveryPhone) pos.deliveryRecipientPhone = pos.modalDeliveryPhone;
    pos.showShippingModal = false;
    pos.saveWorkspace();
    pos.focusSearchInput();
  }}
  onRemove={() => {
    pos.shippingCost = 0;
    pos.showShippingModal = false;
    pos.saveWorkspace();
    pos.focusSearchInput();
  }}
  onClose={() => { pos.showShippingModal = false; pos.focusSearchInput(); }}
/>

<!-- 15. MODAL LOCK SCREEN -->
<ModalLockScreen
  bind:open={pos.isTerminalLocked}
  bind:lockPasswordInput={pos.lockPasswordInput}
  lockPasswordError={pos.lockPasswordError}
  isUnlockingTerminal={pos.isUnlockingTerminal}
  onUnlock={() => {
    if (pos.lockPasswordInput.trim()) {
      pos.isTerminalLocked = false;
      pos.lockPasswordInput = "";
      alertStore.toast("Layar kasir berhasil dibuka.", "success", "Terminal Terbuka");
      pos.focusSearchInput();
    } else {
      pos.lockPasswordError = "Password akun kasir wajib diisi.";
    }
  }}
  onSwitchAccount={() => {
    pos.isTerminalLocked = false;
    authStore.clearSession();
    window.location.href = "/login";
  }}
/>
