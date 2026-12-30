<script lang="ts">
  import { onMount, onDestroy } from "svelte";
  import { beforeNavigate, goto } from "$app/navigation";
  import { evaluateOfflineRouteAccess } from "@apoteku/core";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { api } from "$lib/services/api";

  import { POS_CACHED_BRANCH_KEY, loadLocalProducts } from "./catalogSync";
  import { loadStoredHeldCarts, saveStoredHeldCarts } from "./cartOperations";
  import { handlePosKeydown, handlePosKeyup, type PosKeyNavContext } from "./keyboardNav";
  import { PosState } from "./posController.svelte";
  import { generateInvoiceNo } from "./utils";
  import { generateUuid } from "$lib/utils/uuid";

  import PosMobileBlocker from "./components/PosMobileBlocker.svelte";
  import PosHeader from "./components/PosHeader.svelte";
  import PosMetadataBar from "./components/PosMetadataBar.svelte";
  import PosCartTable from "./components/PosCartTable.svelte";
  import PosPaymentPanel from "./components/PosPaymentPanel.svelte";
  import PosToolbar from "./components/PosToolbar.svelte";
  import PosModals from "./components/PosModals.svelte";

  const pos = new PosState();

  let clockInterval: ReturnType<typeof setInterval> | null = null;
  const handleFullscreenChange = () => {
    pos.isFullscreen = typeof document !== "undefined" && !!document.fullscreenElement;
  };
  const handleVisibilityRefresh = () => {
    if (typeof document !== "undefined" && document.visibilityState === "visible" && networkStore.effectiveOnline) {
      pos.syncCatalogDelta({ forceSince: true });
    }
  };
  const handleSalesSynced = () => {
    pos.syncCatalogDelta({ forceSince: true });
  };
  const handleShiftSynced = (ev: Event) => {
    const detail = (ev as CustomEvent<{ localShiftId: string; serverShiftId: string }>).detail;
    if (detail && pos.activeShift && pos.activeShift.id === detail.localShiftId) {
      pos.activeShift = {
        ...pos.activeShift,
        id: detail.serverShiftId
      };
    }
  };

  onMount(async () => {
    if (typeof document !== "undefined") {
      pos.isFullscreen = !!document.fullscreenElement;
      document.addEventListener("fullscreenchange", handleFullscreenChange);
      document.addEventListener("visibilitychange", handleVisibilityRefresh);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("apoteku:pos-sales-synced", handleSalesSynced);
      window.addEventListener("apoteku:pos-shift-synced", handleShiftSynced);
    }

    clockInterval = setInterval(() => {
      pos.liveClock = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      pos.liveDate = new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" });
    }, 1000);

    pos.heldCarts = loadStoredHeldCarts();
    pos.restoreWorkspace();

    const preferredBranch = authStore.getInitialBranchId({ allowAll: false, fallback: "" });
    const cachedBranch = typeof window !== "undefined" ? localStorage.getItem(POS_CACHED_BRANCH_KEY) : null;
    const branchToUse =
      (preferredBranch && preferredBranch !== "1" && preferredBranch !== "ALL" ? preferredBranch : null) ||
      (authStore.canSelectBranch ? cachedBranch : null) ||
      pos.selectedBranchId;
    pos.selectedBranchId = branchToUse;

    const localData = await loadLocalProducts(branchToUse);
    if (localData) {
      pos.allCatalogProducts = localData.allCatalogProducts;
      pos.productMap = localData.productMap;
    }
    await pos.syncBootstrap(branchToUse);

    // Auto-focus ke item nama barang / barcode jika berada di mode umum saat pertama kali masuk kasir
    if (pos.customerTypeDropdown === "general" && !pos.isTerminalLocked) {
      pos.focusSearchInput();
    }
  });

  // Terapkan pembaruan katalog yang ditahan segera setelah kasir selesai mengetik / checkout
  $effect(() => {
    const q = pos.fastSearchQuery.trim();
    const busy = pos.isCompletingCheckout;
    if (!q && !busy && pos.pendingCatalogPatch) {
      pos.flushPendingCatalogPatch();
    }
  });

  // Stream SSE real-time per cabang untuk auto-update stok & katalog kasir secara senyap
  $effect(() => {
    const branchId = pos.selectedBranchId;
    const online = networkStore.effectiveOnline;
    const isValidBranch = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(branchId || "");
    if (!online || !isValidBranch) return;

    const ac = new AbortController();
    let active = true;
    let backoffMs = 2000;
    let hasConnectedOnce = false;

    (async () => {
      while (active && !ac.signal.aborted) {
        try {
          await api.pos.subscribeStockEvents(
            branchId,
            {
              onConnected: () => {
                backoffMs = 2000;
                if (hasConnectedOnce) {
                  pos.syncCatalogDelta({ forceSince: true });
                }
                hasConnectedOnce = true;
              },
              onStockChanged: (evt) => {
                pos.queueRealtimeStockUpdate(evt);
              }
            },
            ac.signal
          );
          if (!active || ac.signal.aborted) break;
          await new Promise((r) => setTimeout(r, backoffMs));
          backoffMs = Math.min(30000, backoffMs * 2);
        } catch {
          if (!active || ac.signal.aborted) break;
          await new Promise((r) => setTimeout(r, backoffMs));
          backoffMs = Math.min(30000, backoffMs * 2);
        }
      }
    })();

    return () => {
      active = false;
      ac.abort();
    };
  });

  onDestroy(() => {
    pos.disposeRealtime();
    if (clockInterval) clearInterval(clockInterval);
    if (typeof document !== "undefined") {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("visibilitychange", handleVisibilityRefresh);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("apoteku:pos-sales-synced", handleSalesSynced);
      window.removeEventListener("apoteku:pos-shift-synced", handleShiftSynced);
    }
  });

  beforeNavigate((navigation) => {
    if (pos.cart.length > 0 && !pos.isCompletingCheckout && navigation.to) {
      navigation.cancel();
      const destinationUrl = navigation.to.url.href;
      alertStore
        .confirm({
          type: "warning",
          title: "Keranjang Belum Diselesaikan",
          message: `Masih ada ${pos.cart.length} item transaksi di keranjang kasir!`,
          details: [
            "Apakah Anda yakin ingin meninggalkan halaman kasir?",
            "Transaksi Anda saat ini akan tersimpan otomatis sebagai DRAFT di sistem.",
            "Anda dapat membukanya kembali kapan saja melalui menu 'Daftar Draft (F7)'."
          ],
          confirmText: "Simpan Draft & Tinggalkan",
          cancelText: "Tetap di Kasir",
          confirmClass: "bg-amber-600 hover:bg-amber-700 text-white"
        })
        .then((confirmed: boolean) => {
          if (confirmed) {
            pos.saveWorkspace();
            pos.isCompletingCheckout = true;
            goto(destinationUrl);
          }
        });
    }
  });

  function holdCartAction() {
    if (pos.cart.length > 0) {
      pos.heldCarts.push({
        id: pos.currentTransactionId,
        refNo: pos.currentInvoiceNo,
        customerType: pos.customerTypeDropdown,
        patientName: pos.patientName,
        customerName: pos.selectedCustomer?.name || "Pelanggan Umum",
        heldAt: new Date().toLocaleTimeString("id-ID"),
        total: pos.totals.grandTotal,
        cart: [...pos.cart]
      });
      saveStoredHeldCarts(pos.heldCarts);
      pos.clearCart();
      pos.currentInvoiceNo = generateInvoiceNo(pos.customerTypeDropdown);
      pos.currentTransactionId = generateUuid();
      alertStore.toast("Draft disimpan ke antrean kasir (F7).", "success", "Draft Tersimpan");
      if (pos.customerTypeDropdown === "general" && !pos.isTerminalLocked) {
        pos.focusSearchInput();
      }
    }
  }

  let keyNavContext = $derived<PosKeyNavContext>({
    isTerminalLocked: pos.isTerminalLocked,
    onUnlockTerminal: () => {
      if (pos.lockPasswordInput.trim()) {
        pos.isTerminalLocked = false;
        pos.lockPasswordInput = "";
      }
    },
    resetLockFields: () => {
      pos.lockPasswordInput = "";
      pos.lockPasswordError = "";
    },
    showShortcutModal: pos.showShortcutModal,
    setShowShortcutModal: (v) => (pos.showShortcutModal = v),
    showServiceFeeModal: pos.showServiceFeeModal,
    setShowServiceFeeModal: (v) => (pos.showServiceFeeModal = v),
    showShippingModal: pos.showShippingModal,
    setShowShippingModal: (v) => (pos.showShippingModal = v),
    showCustomerModal: pos.showCustomerModal,
    setShowCustomerModal: (v) => (pos.showCustomerModal = v),
    showDoctorModal: pos.showDoctorModal,
    setShowDoctorModal: (v) => (pos.showDoctorModal = v),
    showHeldModal: pos.showHeldModal,
    setShowHeldModal: (v) => (pos.showHeldModal = v),
    showPriceCheckModal: pos.showPriceCheckModal,
    setShowPriceCheckModal: (v) => (pos.showPriceCheckModal = v),
    showReceiptModal: pos.showReceiptModal,
    setShowReceiptModal: (v) => (pos.showReceiptModal = v),
    showEtiketModal: pos.showEtiketModal,
    setShowEtiketModal: (v) => (pos.showEtiketModal = v),
    showDeliverySlipModal: pos.showDeliverySlipModal,
    setShowDeliverySlipModal: (v) => (pos.showDeliverySlipModal = v),
    showB2bInvoiceModal: pos.showB2bInvoiceModal,
    setShowB2bInvoiceModal: (v) => (pos.showB2bInvoiceModal = v),
    isShiftModalOpen: pos.isShiftModalOpen,
    setIsShiftModalOpen: (v) => (pos.isShiftModalOpen = v),
    showPettyCashModal: pos.showPettyCashModal,
    setShowPettyCashModal: (v) => (pos.showPettyCashModal = v),

    showModeBar: pos.showModeBar,
    setShowModeBar: (v) => (pos.showModeBar = v),
    isAltDown: pos.isAltDown,
    setIsAltDown: (v) => (pos.isAltDown = v),
    altPressStartTime: pos.altPressStartTime,
    setAltPressStartTime: (v) => (pos.altPressStartTime = v),

    isFullscreen: pos.isFullscreen,
    showPaymentPanelInWindowed: pos.showPaymentPanelInWindowed,
    setShowPaymentPanelInWindowed: (v) => (pos.showPaymentPanelInWindowed = v),
    fastSearchQuery: pos.fastSearchQuery,
    setFastSearchQuery: (v) => (pos.fastSearchQuery = v),
    setShowAutocomplete: (v) => (pos.showAutocomplete = v),

    onPriceTierChange: (t) => { pos.changePriceTier(t); },
    onF2Action: () => {
      if (pos.cart.length > 0) pos.handleCheckoutSubmit();
      else pos.focusSearchInput();
    },
    onOpenServiceFeeModal: () => (pos.showServiceFeeModal = true),
    onHoldCurrentCart: holdCartAction,
    onOpenHeldModal: () => (pos.showHeldModal = true),
    onCloseHeldModal: () => {
      pos.showHeldModal = false;
      pos.focusSearchInput();
    },
    onOpenShiftModal: () => (pos.isShiftModalOpen = true),
    onLockTerminal: () => (pos.isTerminalLocked = true),
    onDismissCustomerModal: () => {
      pos.showCustomerModal = false;
      pos.focusSearchInput();
    },
    onDismissDoctorModal: () => {
      pos.showDoctorModal = false;
      pos.focusSearchInput();
    },
    onFocusSearchInput: () => pos.focusSearchInput(),
    onGoto: (url) => {
      const check = evaluateOfflineRouteAccess(url, networkStore.effectiveOnline);
      if (!check.allowed) {
        alertStore.toast({
          title: "Butuh Koneksi Internet",
          message: check.policy.offlineNoticeReason,
          type: "warning",
          duration: 3000
        });
        return;
      }
      goto(url);
    }
  });
</script>

<svelte:head>
  <title>Kasir POS &bull; {tenantStore.current?.name || "Apotek Hafidz Farma"}</title>
</svelte:head>

<svelte:window
  onkeydown={(e) => handlePosKeydown(e, keyNavContext)}
  onkeyup={(e) => handlePosKeyup(e, keyNavContext)}
  onblur={() => { pos.isAltDown = false; }}
/>

<!-- 1. BLOKIR RESOLUSI LAYAR KECIL (< LG / < 1024px) -->
<PosMobileBlocker onBack={() => goto("/store/penjualan")} />

<!-- 2. MAIN POS HIGH-DENSITY INTERFACE (>= 1024px) -->
<div class="pos-main-screen print:!hidden hidden lg:flex h-screen w-screen p-2.5 sm:p-3 bg-[#f0f4f9] flex-col overflow-hidden space-y-2 text-slate-800">
  <PosHeader
    selectedBranch={pos.selectedBranch}
    activeShift={pos.activeShift}
    isSyncingCatalog={pos.isSyncingCatalog}
    isFullscreen={pos.isFullscreen}
    bind:showModeBar={pos.showModeBar}
    customerTypeDropdown={pos.customerTypeDropdown}
    onBack={() => goto("/store/penjualan")}
    onOpenShiftModal={() => (pos.isShiftModalOpen = true)}
    onSyncCatalog={() => pos.syncBootstrap(pos.selectedBranchId)}
    onManualSync={() => pos.syncBootstrap(pos.selectedBranchId)}
    onSelectPriceTier={(t) => pos.changePriceTier(t)}
  />

  <PosMetadataBar
    currentInvoiceNo={pos.currentInvoiceNo}
    isAutosaving={pos.isAutosaving}
    lastAutosavedAt={pos.lastAutosavedAt}
    bind:showModeBar={pos.showModeBar}
    customerTypeDropdown={pos.customerTypeDropdown}
    liveDate={pos.liveDate}
    branchLocations={pos.branchLocations}
    bind:selectedLocationId={pos.selectedLocationId}
    bind:prescriptionNo={pos.prescriptionNo}
    bind:prescriptionNoInputEl={pos.prescriptionNoInputEl}
    doctorName={pos.doctorName}
    bind:doctorSelectBtnEl={pos.doctorSelectBtnEl}
    bind:patientName={pos.patientName}
    bind:patientInputEl={pos.patientInputEl}
    bind:customerSelectBtnEl={pos.customerSelectBtnEl}
    isPrescriptionMissing={pos.isPrescriptionMissing}
    isDoctorMissing={pos.isDoctorMissing}
    isPatientMissing={pos.isPatientMissing}
    isDeliveryPhoneMissing={pos.isDeliveryPhoneMissing}
    isDeliveryAddressMissing={pos.isDeliveryAddressMissing}
    bind:deliveryRecipientPhone={pos.deliveryRecipientPhone}
    bind:deliveryAddress={pos.deliveryAddress}
    bind:deliveryPhoneInputEl={pos.deliveryPhoneInputEl}
    bind:deliveryAddressInputEl={pos.deliveryAddressInputEl}
    cart={pos.cart}
    shippingCost={pos.shippingCost}
    courierName={pos.courierName}
    isDisplayKembali={pos.isDisplayKembali}
    changeAmount={pos.changeAmount}
    grandTotal={pos.totals.grandTotal}
    selectedPaymentMethod={pos.selectedPaymentMethod}
    onOpenDoctorModal={() => (pos.showDoctorModal = true)}
    onOpenCustomerModal={() => (pos.showCustomerModal = true)}
    onOpenShippingModal={() => (pos.showShippingModal = true)}
  />

  <PosCartTable
    bind:cart={pos.cart}
    productMap={pos.productMap}
    allCatalogProducts={pos.allCatalogProducts}
    customerTypeDropdown={pos.customerTypeDropdown}
    currentPriceTier={pos.currentPriceTier}
    bind:fastSearchInputEl={pos.fastSearchInputEl}
    bind:fastSearchQuery={pos.fastSearchQuery}
    bind:showAutocomplete={pos.showAutocomplete}
    autocompleteMatches={pos.autocompleteMatches}
    bind:selectedAutocompleteIndex={pos.selectedAutocompleteIndex}
    onToggleRsp={(idx) => {
      const it = pos.cart[idx];
      if (it) it.isPrescription = !it.isPrescription;
      pos.saveWorkspace();
    }}
    onUpdateUnit={(idx, u) => pos.updateItemUnit(idx, u)}
    onUpdateQty={(idx, q) => pos.updateItemQty(idx, q)}
    onUpdateDiscountPercent={(idx, pct) => {
      const it = pos.cart[idx];
      if (it) {
        it.discountPercent = pct;
        it.discountAmount = Math.round((it.quantity * it.unitPrice * pct) / 100);
        pos.saveWorkspace();
      }
    }}
    onUpdateDiscountAmount={(idx, amt) => {
      const it = pos.cart[idx];
      if (it) {
        it.discountAmount = amt;
        const base = it.quantity * it.unitPrice;
        it.discountPercent = base > 0 ? Math.round((amt / base) * 100) : 0;
        pos.saveWorkspace();
      }
    }}
    onVoidItem={(idx) => pos.voidCartItem(idx)}
    onRestoreItem={(idx) => pos.restoreCartItem(idx)}
    // Handler ArrowDown, ArrowUp, Escape, Enter pada input obat
    onFastSearchKeydown={(e) => {
      if (e.key === "ArrowDown") {
        if (pos.autocompleteMatches.length > 0) {
          e.preventDefault();
          pos.showAutocomplete = true;
          pos.selectedAutocompleteIndex = Math.min(
            pos.selectedAutocompleteIndex + 1,
            pos.autocompleteMatches.length - 1
          );
        }
      } else if (e.key === "ArrowUp") {
        if (pos.autocompleteMatches.length > 0) {
          e.preventDefault();
          pos.selectedAutocompleteIndex = Math.max(pos.selectedAutocompleteIndex - 1, 0);
        }
      } else if (e.key === "Escape") {
        if (pos.showAutocomplete || pos.fastSearchQuery) {
          e.preventDefault();
          e.stopPropagation();
          pos.showAutocomplete = false;
          pos.fastSearchQuery = "";
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        const q = pos.fastSearchQuery.trim().toLowerCase();
        const exactMatch = q
          ? pos.autocompleteMatches.find(
              (p) => (p.barcode || "").toLowerCase() === q || (p.sku || "").toLowerCase() === q
            )
          : undefined;
        const chosen =
          exactMatch ||
          pos.autocompleteMatches[pos.selectedAutocompleteIndex] ||
          pos.autocompleteMatches[0];
        if (chosen) {
          pos.fastSearchQuery = "";
          pos.showAutocomplete = false;
          pos.handleSelectProduct(chosen);
        } else if (pos.cart.length > 0 && !q) {
          pos.showPaymentPanelInWindowed = true;
          if (pos.selectedPaymentMethod === "CASH") {
            if (pos.cashPaidInputEl) {
              pos.cashPaidInputEl.focus();
            } else {
              setTimeout(() => pos.cashPaidInputEl?.focus(), 0);
            }
          } else {
            pos.paymentMethodSelectEl?.focus();
          }
        }
      }
    }}
    onSelectFastProduct={(prod) => {
      pos.fastSearchQuery = "";
      pos.showAutocomplete = false;
      pos.handleSelectProduct(prod);
    }}
    onOpenPriceCheck={() => (pos.showPriceCheckModal = true)}
    onFocusSearchInput={() => pos.focusSearchInput()}
    onFocusCartQty={(idx) => pos.focusCartQtyCell(idx)}
  />

  <PosPaymentPanel
    isPaymentPanelVisible={pos.isPaymentPanelVisible}
    isFullscreen={pos.isFullscreen}
    bind:showPaymentPanelInWindowed={pos.showPaymentPanelInWindowed}
    bind:paymentMethodSelectEl={pos.paymentMethodSelectEl}
    bind:cashPaidInputEl={pos.cashPaidInputEl}
    bind:selectedPaymentMethod={pos.selectedPaymentMethod}
    bind:cashPaid={pos.cashPaid}
    changeAmount={pos.changeAmount}
    qrisRef={pos.qrisRef}
    qrisChannel={pos.qrisChannel}
    qrisCountdown={pos.qrisCountdown}
    qrisStatus={pos.qrisStatus}
    qrisQrString={pos.qrisQrString}
    qrisQrImageUrl={pos.qrisQrImageUrl}
    qrisDeeplinkUrl={pos.qrisDeeplinkUrl}
    qrisBankName={pos.qrisBankName}
    qrisVaNumber={pos.qrisVaNumber}
    qrisBillerCode={pos.qrisBillerCode}
    qrisBillKey={pos.qrisBillKey}
    qrisProvider={pos.qrisProvider}
    qrisMode={pos.qrisMode}
    qrisLoading={pos.qrisLoading}
    qrisChecking={pos.qrisChecking}
    bind:tempoDueDate={pos.tempoDueDate}
    bind:tempoDownPayment={pos.tempoDownPayment}
    selectedCustomer={pos.selectedCustomer}
    patientName={pos.patientName}
    cart={pos.cart}
    totalTuslah={pos.totalTuslah}
    totalEmbalase={pos.totalEmbalase}
    totals={pos.totals}
    serviceFee={pos.serviceFee}
    serviceFeeNote={pos.serviceFeeNote}
    customerTypeDropdown={pos.customerTypeDropdown}
    shippingCost={pos.shippingCost}
    courierName={pos.courierName}
    bind:isTaxApplied={pos.isTaxApplied}
    onCheckoutSubmit={() => pos.handleCheckoutSubmit()}
    onInitQris={(force = false) => {
      void pos.initQrisPayment(force);
    }}
    onSwitchDigitalChannel={(channel) => {
      void pos.switchDigitalPaymentChannel(channel);
    }}
    onCheckQrisStatus={() => {
      void pos.checkQrisPaymentStatus(false);
    }}
    onSimulateQrisSuccess={() => {
      pos.markQrisManualPaid();
      pos.handleCheckoutSubmit();
    }}
    onFocusSearchInput={() => pos.focusSearchInput()}
  />

  <PosToolbar
    heldCartsCount={pos.heldCarts.length}
    liveClock={pos.liveClock}
    onF1={() => (pos.showShortcutModal = !pos.showShortcutModal)}
    onF2={() => pos.handleCheckoutSubmit()}
    onF3={() => (pos.showPriceCheckModal = true)}
    onF4={() => (pos.showServiceFeeModal = true)}
    onF5={() => (pos.showPettyCashModal = true)}
    onF6={holdCartAction}
    onF7={() => (pos.showHeldModal = true)}
    onF8={() => (pos.showCustomerModal = true)}
    onF10={() => (pos.isShiftModalOpen = true)}
    onF11={() => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    }}
    onF12={() => (pos.isTerminalLocked = true)}
  />
</div>

<PosModals {pos} />
