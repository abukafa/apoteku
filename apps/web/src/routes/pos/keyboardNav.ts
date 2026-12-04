import type { PriceTier } from "./types";

export interface PosKeyNavContext {
  isTerminalLocked: boolean;
  onUnlockTerminal: () => void;
  resetLockFields: () => void;

  showShortcutModal: boolean;
  setShowShortcutModal: (val: boolean) => void;
  showServiceFeeModal: boolean;
  setShowServiceFeeModal: (val: boolean) => void;
  showShippingModal: boolean;
  setShowShippingModal: (val: boolean) => void;
  showBranchModal: boolean;
  setShowBranchModal: (val: boolean) => void;
  showCustomerModal: boolean;
  setShowCustomerModal: (val: boolean) => void;
  showDoctorModal: boolean;
  setShowDoctorModal: (val: boolean) => void;
  showHeldModal: boolean;
  setShowHeldModal: (val: boolean) => void;
  showPriceCheckModal: boolean;
  setShowPriceCheckModal: (val: boolean) => void;
  showReceiptModal: boolean;
  setShowReceiptModal: (val: boolean) => void;
  showEtiketModal: boolean;
  setShowEtiketModal: (val: boolean) => void;
  showDeliverySlipModal: boolean;
  setShowDeliverySlipModal: (val: boolean) => void;
  showB2bInvoiceModal: boolean;
  setShowB2bInvoiceModal: (val: boolean) => void;
  isShiftModalOpen: boolean;
  setIsShiftModalOpen: (val: boolean) => void;
  showPettyCashModal: boolean;
  setShowPettyCashModal: (val: boolean) => void;

  showModeBar: boolean;
  setShowModeBar: (val: boolean) => void;
  isAltDown: boolean;
  setIsAltDown: (val: boolean) => void;
  altPressStartTime: number;
  setAltPressStartTime: (val: number) => void;

  isFullscreen: boolean;
  showPaymentPanelInWindowed: boolean;
  setShowPaymentPanelInWindowed: (val: boolean) => void;
  fastSearchQuery: string;
  setFastSearchQuery: (val: string) => void;
  setShowAutocomplete: (val: boolean) => void;

  onPriceTierChange: (tier: PriceTier) => void;
  onF2Action: () => void;
  onOpenServiceFeeModal: () => void;
  onHoldCurrentCart: () => void;
  onOpenHeldModal: () => void;
  onCloseHeldModal: () => void;
  onOpenShiftModal: () => void;
  onLockTerminal: () => void;
  onDismissCustomerModal: () => void;
  onDismissDoctorModal: () => void;
  onFocusSearchInput: () => void;
  onGoto: (url: string) => void;
}

export function isAnyModalOpen(ctx: PosKeyNavContext): boolean {
  return Boolean(
    ctx.isTerminalLocked ||
    ctx.showShortcutModal ||
    ctx.showServiceFeeModal ||
    ctx.showShippingModal ||
    ctx.showBranchModal ||
    ctx.showCustomerModal ||
    ctx.showDoctorModal ||
    ctx.showHeldModal ||
    ctx.showPriceCheckModal ||
    ctx.showReceiptModal ||
    ctx.showEtiketModal ||
    ctx.showDeliverySlipModal ||
    ctx.showB2bInvoiceModal ||
    ctx.isShiftModalOpen ||
    ctx.showPettyCashModal
  );
}

export function handlePosKeydown(e: KeyboardEvent, ctx: PosKeyNavContext): void {
  if (ctx.isTerminalLocked) {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      ctx.onUnlockTerminal();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      ctx.resetLockFields();
    }
    return;
  }

  // Modals handle their own Arrow / Enter navigation when open.
  // Escape key closes open modals:
  if (ctx.showShortcutModal) {
    if (e.key === "Escape" || e.key === "Enter") {
      e.preventDefault(); e.stopPropagation();
      ctx.setShowShortcutModal(false);
      ctx.onFocusSearchInput();
    }
    return;
  }

  if (ctx.showServiceFeeModal && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowServiceFeeModal(false);
    ctx.onFocusSearchInput();
    return;
  }

  if (ctx.showShippingModal && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowShippingModal(false);
    ctx.onFocusSearchInput();
    return;
  }

  if (ctx.showBranchModal && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowBranchModal(false);
    ctx.onFocusSearchInput();
    return;
  }

  if (ctx.showCustomerModal && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.onDismissCustomerModal();
    return;
  }

  if (ctx.showDoctorModal && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.onDismissDoctorModal();
    return;
  }

  if (ctx.showHeldModal && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.onCloseHeldModal();
    return;
  }

  if (ctx.showPriceCheckModal && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowPriceCheckModal(false);
    ctx.onFocusSearchInput();
    return;
  }

  if (ctx.showReceiptModal && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowReceiptModal(false);
    ctx.onFocusSearchInput();
    return;
  }

  if (ctx.showEtiketModal && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowEtiketModal(false);
    return;
  }

  if (ctx.showDeliverySlipModal && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowDeliverySlipModal(false);
    return;
  }

  if (ctx.showB2bInvoiceModal && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowB2bInvoiceModal(false);
    return;
  }

  if (ctx.isShiftModalOpen && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.setIsShiftModalOpen(false);
    ctx.onFocusSearchInput();
    return;
  }

  if (ctx.showPettyCashModal && e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowPettyCashModal(false);
    ctx.onFocusSearchInput();
    return;
  }

  // Jika salah satu modal sedang aktif, jangan jalankan shortcut keyboard halaman utama
  if (isAnyModalOpen(ctx)) {
    return;
  }

  // Alt key alone: Show / Toggle Mode Selector Bar
  if (e.key === "Alt") {
    e.preventDefault();
    if (!ctx.isAltDown) {
      ctx.setIsAltDown(true);
      ctx.setAltPressStartTime(Date.now());
      ctx.setShowModeBar(!ctx.showModeBar);
    }
    return;
  }

  // Alt + 1..5: Fast Transaction Mode Switching
  if (e.altKey) {
    if (e.key === "1") { e.preventDefault(); ctx.onPriceTierChange("general"); return; }
    if (e.key === "2") { e.preventDefault(); ctx.onPriceTierChange("prescription"); return; }
    if (e.key === "3") { e.preventDefault(); ctx.onPriceTierChange("member"); return; }
    if (e.key === "4") { e.preventDefault(); ctx.onPriceTierChange("wholesale"); return; }
    if (e.key === "5") { e.preventDefault(); ctx.onPriceTierChange("delivery"); return; }
  }

  // Functional Keys Toolbar (F1 - F12)
  if (e.key === "F1") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowShortcutModal(!ctx.showShortcutModal);
    return;
  }

  if (e.key === "F2") {
    e.preventDefault(); e.stopPropagation();
    ctx.onF2Action();
    return;
  }

  if (e.key === "F3") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowPriceCheckModal(!ctx.showPriceCheckModal);
    if (!ctx.showPriceCheckModal) {
      ctx.onFocusSearchInput();
    }
    return;
  }

  if (e.key === "F4") {
    e.preventDefault(); e.stopPropagation();
    ctx.onOpenServiceFeeModal();
    return;
  }

  if (e.key === "F5") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowPettyCashModal(true);
    return;
  }

  if (e.key === "F6") {
    e.preventDefault(); e.stopPropagation();
    ctx.onHoldCurrentCart();
    return;
  }

  if (e.key === "F7") {
    e.preventDefault(); e.stopPropagation();
    ctx.onOpenHeldModal();
    return;
  }

  if (e.key === "F8") {
    e.preventDefault(); e.stopPropagation();
    ctx.setShowCustomerModal(true);
    return;
  }

  if (e.key === "F9") {
    e.preventDefault(); e.stopPropagation();
    ctx.onGoto("/retur");
    return;
  }

  if (e.key === "F10") {
    e.preventDefault(); e.stopPropagation();
    ctx.onOpenShiftModal();
    return;
  }

  if (e.key === "F11") {
    // Biarkan fungsi bawaan browser (Fullscreen) berjalan tanpa preventDefault
    return;
  }

  if (e.key === "F12") {
    e.preventDefault(); e.stopPropagation();
    ctx.onLockTerminal();
    return;
  }

  // Menutup Panel Pembayaran dengan Escape & Shortcut Global (F1–F12, Alt+1..5)
  if (e.key === "Escape") {
    e.preventDefault();
    if (ctx.showModeBar) { ctx.setShowModeBar(false); ctx.onFocusSearchInput(); return; }
    if (!ctx.isFullscreen && ctx.showPaymentPanelInWindowed) {
      ctx.setShowPaymentPanelInWindowed(false);
      ctx.onFocusSearchInput();
      return;
    }
    if (ctx.fastSearchQuery) {
      ctx.setFastSearchQuery("");
      ctx.setShowAutocomplete(false);
      ctx.onFocusSearchInput();
      return;
    }
  }
}

export function handlePosKeyup(e: KeyboardEvent, ctx: PosKeyNavContext): void {
  if (e.key === "Alt") {
    ctx.setIsAltDown(false);
    const duration = Date.now() - ctx.altPressStartTime;
    if (duration > 350 && ctx.showModeBar) {
      ctx.setShowModeBar(false);
    }
  }
}
