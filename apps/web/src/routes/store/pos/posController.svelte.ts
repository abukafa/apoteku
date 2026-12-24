import {
  calculateCartTotals,
  classifySipnapCategory,
  formatBranchShiftLabel
} from "@apoteku/core";
import { authStore } from "$lib/stores/authStore.svelte";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { tenantStore } from "$lib/stores/tenantStore.svelte";
import { networkStore } from "$lib/stores/networkStore.svelte";
import { api } from "$lib/services/api";
import { generateUuid } from "$lib/utils/uuid";
import { mapCheckoutToThermalReceipt, triggerThermalPrint, type ThermalReceiptData } from "$lib/components/ui/ThermalReceiptSheet.svelte";
import type {
  Product,
  Branch,
  Customer,
  Doctor,
  CashierShift,
  BranchShiftOption,
  CartItem,
  PriceTier,
  CheckoutResult,
  HeldCart,
  ClinicService,
  Courier,
  PaymentMethod,
  DenominationCounts
} from "./types";
import {
  generateInvoiceNo,
  toValidPriceTier,
  MODE_CONFIG,
  getAvailableStock,
  playBeep,
  defaultClinicServices
} from "./utils";
import {
  loadLocalProducts,
  syncBootstrapData,
  readCachedBranchShifts,
  writeCachedBranchShifts,
  applyDeltaToCatalog,
  applyDeltaToLocalDb,
  type DeltaSyncPayload
} from "./catalogSync";
import {
  buildNewCartItem,
  syncCartItemBatches,
  saveStoredHeldCarts,
  POS_ACTIVE_WORKSPACE_KEY
} from "./cartOperations";

import { POS_ACTIVE_SHIFT_STORAGE_KEY } from "$lib/stores/syncQueueBuilder";

export const POS_ACTIVE_SHIFT_KEY = POS_ACTIVE_SHIFT_STORAGE_KEY;

export class PosState {
  // Master Data
  branches = $state<Branch[]>([]);
  selectedBranchId = $state(authStore.getInitialBranchId({ allowAll: false, fallback: "1" }));
  customers = $state<Customer[]>([]);
  selectedCustomerId = $state<string | null>("cust-general");
  doctors = $state<Doctor[]>([]);
  isLoadingDoctors = $state(false);
  activeShift = $state<CashierShift | null>(null);
  branchLocations = $state<{ id: string; name: string }[]>([
    { id: "01931818-8000-7000-8000-000000000004", name: "1 - UTAMA" }
  ]);
  selectedLocationId = $state("01931818-8000-7000-8000-000000000004");

  // Transaksi
  currentInvoiceNo = $state(generateInvoiceNo());
  currentTransactionId = $state(generateUuid());
  liveClock = $state(new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
  liveDate = $state(new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" }));
  customerTypeDropdown = $state<PriceTier>("general");
  currentPriceTier = $derived(toValidPriceTier(this.customerTypeDropdown));

  // Form Fields
  prescriptionNo = $state("");
  prescriptionNoInputEl = $state<HTMLInputElement | null>(null);
  doctorName = $state("");
  doctorSelectBtnEl = $state<HTMLButtonElement | null>(null);
  patientName = $state("Pelanggan Umum");
  patientInputEl = $state<HTMLInputElement | null>(null);
  customerSelectBtnEl = $state<HTMLButtonElement | null>(null);

  deliveryRecipientPhone = $state("");
  deliveryAddress = $state("");
  deliveryPhoneInputEl = $state<HTMLInputElement | null>(null);
  deliveryAddressInputEl = $state<HTMLInputElement | null>(null);
  courierName = $state("Kurir Apotek");
  couriers = $state<Courier[]>([]);
  clinicServices = $state<ClinicService[]>(defaultClinicServices);

  // Cart & Catalog
  allCatalogProducts = $state<Product[]>([]);
  productMap = $state<Map<string, Product>>(new Map());
  cart = $state<CartItem[]>([]);
  serviceFee = $state(0);
  serviceFeeNote = $state("");
  shippingCost = $state(0);
  isTaxApplied = $state(false);
  invoiceDiscountPercent = $state(0);

  // Payments
  selectedPaymentMethod = $state<PaymentMethod>("CASH");
  cashPaid = $state(0);
  tempoDueDate = $state("");
  tempoDownPayment = $state(0);
  qrisRef = $state("");
  qrisChannel = $state("QRIS");
  qrisOrderId = $state("");
  qrisQrString = $state("");
  qrisQrImageUrl = $state("");
  qrisDeeplinkUrl = $state("");
  qrisBankName = $state("");
  qrisVaNumber = $state("");
  qrisBillerCode = $state("");
  qrisBillKey = $state("");
  qrisProvider = $state<"MIDTRANS" | "SIMULATION">("SIMULATION");
  qrisMode = $state("UNCONFIGURED");
  qrisAmount = $state(0);
  qrisLoading = $state(false);
  qrisChecking = $state(false);
  qrisCountdown = $state(900);
  qrisStatus = $state("WAITING");
  private qrisCountdownTimer: ReturnType<typeof setInterval> | null = null;
  private qrisPollTimer: ReturnType<typeof setInterval> | null = null;

  // Held & Autosave
  heldCarts = $state<HeldCart[]>([]);
  isAutosaving = $state(false);
  lastAutosavedAt = $state("");

  // Modals Flags
  showReceiptModal = $state(false);
  showEtiketModal = $state(false);
  showDeliverySlipModal = $state(false);
  showB2bInvoiceModal = $state(false);
  showHeldModal = $state(false);
  showPettyCashModal = $state(false);
  showCustomerModal = $state(false);
  showDoctorModal = $state(false);
  isShiftModalOpen = $state(false);
  showPriceCheckModal = $state(false);
  showShortcutModal = $state(false);
  showServiceFeeModal = $state(false);
  showShippingModal = $state(false);
  isTerminalLocked = $state(false);
  showModeBar = $state(false);
  showPaymentPanelInWindowed = $state(false);

  // Search & Active indexes
  fastSearchQuery = $state("");
  fastSearchInputEl = $state<HTMLInputElement | null>(null);
  showAutocomplete = $state(false);
  selectedAutocompleteIndex = $state(0);
  paymentMethodSelectEl = $state<HTMLSelectElement | null>(null);
  cashPaidInputEl = $state<HTMLInputElement | null>(null);

  isSyncingCatalog = $state(false);
  lastDeltaSyncAt = $state<string | null>(null);
  pendingCatalogPatch = $state<{
    allCatalogProducts: Product[];
    productMap: Map<string, Product>;
    changedProductIds: string[];
  } | null>(null);
  private pendingRealtimeProductIds = new Set<string>();
  private deltaSyncTimer: ReturnType<typeof setTimeout> | null = null;
  private isFetchingDelta = false;
  isFullscreen = $state(false);
  isAltDown = $state(false);
  altPressStartTime = $state(0);
  isCompletingCheckout = $state(false);
  lastCheckoutResult = $state<CheckoutResult | null>(null);
  activeThermalReceipt = $state<ThermalReceiptData | null>(null);

  // Shift & Petty Cash
  branchShifts = $state<BranchShiftOption[]>([]);
  isLoadingBranchShifts = $state(false);
  selectedShiftValue = $state("");
  shiftInitialCash = $state(0);
  shiftNotes = $state("");
  shiftCloseMode = $state<"DIRECT" | "DENOMINATION">("DENOMINATION");
  shiftDenomCounts = $state<DenominationCounts>({});
  shiftActualCash = $state(0);
  shiftCashSales = $state(0);
  shiftPettyCashOut = $state(0);
  shiftPettyCashIn = $state(0);
  shiftCashRefunds = $state(0);
  shiftClosureSuccess = $state("");

  pettyCashCategory = $state("KONSUMSI");
  pettyCashAmount = $state(0);
  pettyCashReason = $state("");
  isSubmittingPettyCash = $state(false);

  lockPasswordInput = $state("");
  lockPasswordError = $state("");
  isUnlockingTerminal = $state(false);

  modalSelectedServiceId = $state<string | null>(null);
  modalServiceFee = $state(0);
  modalServiceFeeNote = $state("");
  modalCourierName = $state("");
  modalShippingCost = $state(0);
  modalDeliveryAddress = $state("");
  modalDeliveryPhone = $state("");

  // Derived Calculations
  selectedBranch = $derived(this.branches.find((b) => b.id === this.selectedBranchId) || null);
  selectedCustomer = $derived(this.customers.find((c) => c.id === this.selectedCustomerId) || null);
  isSupervisorOrAbove = $derived(
    authStore.user?.role === "SUPERADMIN" ||
    authStore.user?.role === "OWNER" ||
    authStore.user?.role === "PHARMACIST" ||
    authStore.can("sales:void")
  );
  totalTuslah = $derived(this.cart.filter((i) => !i.isVoided).reduce((s, i) => s + (i.tuslahAmount || 0), 0));
  totalEmbalase = $derived(this.cart.filter((i) => !i.isVoided).reduce((s, i) => s + (i.embalaseAmount || 0), 0));

  totals = $derived.by(() => {
    const hasJasaInCart = this.cart.some((i) => !i.isVoided && i.sku === "SYS-JASA");
    const hasOngkirInCart = this.cart.some((i) => !i.isVoided && i.sku === "SYS-ONGKIR");

    return calculateCartTotals(
      this.cart.filter((item) => !item.isVoided).map((item) => ({
        unitPrice: item.unitPrice,
        qty: item.quantity,
        discountPercent: item.discountPercent || 0,
        discountAmount: item.discountAmount || 0
      })),
      {
        taxRatePercent: this.isTaxApplied ? 11 : 0,
        tuslahAmount: this.totalTuslah,
        embalaseAmount: this.totalEmbalase,
        shippingCost: hasOngkirInCart ? 0 : (this.customerTypeDropdown === "delivery" ? (this.shippingCost || 0) : 0),
        serviceFee: hasJasaInCart ? 0 : (this.serviceFee || 0),
        paidAmount: this.cashPaid,
        roundingStep: 100
      }
    );
  });

  changeAmount = $derived(
    this.selectedPaymentMethod === "CASH" ? Math.max(0, this.cashPaid - this.totals.grandTotal) : 0
  );
  isDisplayKembali = $derived(
    this.selectedPaymentMethod === "CASH" &&
      this.totals.grandTotal > 0 &&
      this.cashPaid >= this.totals.grandTotal
  );
  shiftExpectedCash = $derived(
    Math.max(0, this.shiftInitialCash + this.shiftCashSales + this.shiftPettyCashIn - this.shiftPettyCashOut - this.shiftCashRefunds)
  );
  shiftDiscrepancy = $derived(this.shiftActualCash - this.shiftExpectedCash);

  isPaymentPanelVisible = $derived(
    this.isFullscreen ? true : this.showPaymentPanelInWindowed || this.cart.length > 0
  );

  isPrescriptionMissing = $derived(this.customerTypeDropdown === "prescription" && !this.prescriptionNo.trim());
  isDoctorMissing = $derived(this.customerTypeDropdown === "prescription" && !this.doctorName.trim());
  isPatientMissing = $derived(
    (this.customerTypeDropdown === "prescription" || this.customerTypeDropdown === "member" || this.customerTypeDropdown === "wholesale" || this.customerTypeDropdown === "delivery") &&
    (!this.patientName.trim() || this.patientName === "Pelanggan Umum")
  );
  isDeliveryPhoneMissing = $derived(this.customerTypeDropdown === "delivery" && !this.deliveryRecipientPhone.trim());
  isDeliveryAddressMissing = $derived(this.customerTypeDropdown === "delivery" && !this.deliveryAddress.trim());

  // Virtual Service Products (dipetakan dari master clinicServices, terpisah dari inventori gudang)
  virtualServiceProducts = $derived.by<Product[]>(() => {
    return (this.clinicServices || [])
      .filter((s) => s && s.isActive !== false)
      .map((srv) => {
        const tariff = Math.round(Number(srv.tariff ?? srv.fee ?? 0));
        const srvName = srv.name || srv.serviceName || "Layanan Klinik";
        const safeId = String(srv.id || srv.code || srvName).startsWith("srv-")
          ? String(srv.id)
          : `srv-${srv.id || srv.code || srvName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
        return {
          id: safeId,
          sku: "SYS-JASA",
          barcode: srv.code || "",
          name: srvName,
          genericName: srv.category || "LAYANAN KLINIK",
          categoryId: "cat-service",
          categoryName: "Biaya Jasa & Tindakan Klinik",
          drugClass: "OTC",
          requiresPrescription: false,
          isConsignment: false,
          manufacturer: srv.category || "Klinik Apotek",
          description: srv.description || "Biaya Jasa & Tindakan Klinik",
          indication: "",
          dosage: "",
          baseUnit: "Tindakan",
          productType: "SERVICE",
          units: [
            {
              unit: "Tindakan",
              multiplier: 1,
              buyPrice: 0,
              isSellable: true,
              prices: {
                general: tariff,
                prescription: tariff,
                wholesale: tariff,
                delivery: tariff,
                member: tariff
              }
            }
          ],
          batches: []
        } as Product;
      });
  });

  autocompleteMatches = $derived.by(() => {
    const q = this.fastSearchQuery.trim().toLowerCase();
    if (!q) return [];
    const allowNonSipnap = Boolean(tenantStore.current.allowZeroStockNonSipnap);
    const allowSipnap = Boolean(tenantStore.current.allowZeroStockSipnap);

    const matchedDrugs = this.allCatalogProducts.filter((p) => {
      const matchesQuery =
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || "").toLowerCase().includes(q);
      if (!matchesQuery) return false;

      if (getAvailableStock(p) > 0) return true;

      const sipnapCat = classifySipnapCategory({
        drugClass: p.drugClass,
        activeSubstance: p.genericName,
        name: p.name
      });
      return sipnapCat !== null ? allowSipnap : allowNonSipnap;
    });

    const isServiceKeyword = q.includes("jasa") || q.includes("tindakan") || q.includes("layanan") || q.includes("klinik");
    const matchedServices = this.virtualServiceProducts.filter((srv) => {
      return (
        isServiceKeyword ||
        srv.name.toLowerCase().includes(q) ||
        (srv.barcode || "").toLowerCase().includes(q) ||
        (srv.genericName || "").toLowerCase().includes(q) ||
        (srv.description || "").toLowerCase().includes(q)
      );
    });

    return [...matchedDrugs, ...matchedServices]
      .sort((a, b) => {
        const isSrvA = a.productType === "SERVICE" || a.sku === "SYS-JASA";
        const isSrvB = b.productType === "SERVICE" || b.sku === "SYS-JASA";
        // Jika user eksplisit mengetik "jasa"/"tindakan", tampilkan layanan di paling atas
        if (isServiceKeyword && isSrvA !== isSrvB) {
          return isSrvA ? -1 : 1;
        }
        const rankA = isSrvA ? 1 : getAvailableStock(a) > 0 ? 2 : 0;
        const rankB = isSrvB ? 1 : getAvailableStock(b) > 0 ? 2 : 0;
        return rankB - rankA;
      })
      .slice(0, 10);
  });

  // Referensi Elemen Fokus
  focusSearchInput() {
    if (typeof window === "undefined") return;
    this.fastSearchInputEl?.focus();
    this.fastSearchInputEl?.scrollIntoView({ block: "nearest" });
    // Cadangan timeout kecil untuk menjamin fokus saat transisi modal atau render DOM
    setTimeout(() => {
      if (!this.isTerminalLocked) {
        this.fastSearchInputEl?.focus();
      }
    }, 50);
  }

  focusCartUnitCell(rowIndex: number) {
    if (typeof window === "undefined") return;
    const tryFocus = () => {
      const unitEl = document.querySelector(`[data-cart-unit="${rowIndex}"]`) as HTMLElement | null;
      if (unitEl) {
        unitEl.focus();
        unitEl.scrollIntoView({ block: "nearest" });
        return true;
      }
      const qtyEl = document.querySelector(`[data-cart-qty="${rowIndex}"]`) as HTMLInputElement | null;
      if (qtyEl) {
        qtyEl.focus();
        qtyEl.select();
        return true;
      }
      return false;
    };
    requestAnimationFrame(() => {
      if (!tryFocus()) {
        setTimeout(tryFocus, 40);
      }
    });
  }

  focusCartQtyCell(rowIndex: number) {
    if (typeof window === "undefined") return;
    const tryFocus = () => {
      const qtyEl = document.querySelector(`[data-cart-qty="${rowIndex}"]`) as HTMLInputElement | null;
      if (qtyEl) {
        qtyEl.focus();
        qtyEl.select();
        qtyEl.scrollIntoView({ block: "nearest" });
        return true;
      }
      return false;
    };
    if (!tryFocus()) {
      requestAnimationFrame(() => {
        if (!tryFocus()) {
          setTimeout(tryFocus, 30);
        }
      });
    }
  }

  syncCartDosageForTier(tier: PriceTier) {
    if (tier === "prescription") {
      for (const item of this.cart) {
        if (!item.dosageInstruction) {
          const prod =
            this.productMap.get(item.productId) ||
            this.allCatalogProducts.find((p) => p.id === item.productId);
          item.dosageInstruction = prod?.dosage || "3x1 Sehari";
        }
      }
    } else {
      for (const item of this.cart) {
        item.dosageInstruction = "";
      }
    }
  }

  changePriceTier(tier: PriceTier) {
    this.customerTypeDropdown = tier;
    this.syncCartDosageForTier(tier);
    this.saveWorkspace();

    setTimeout(() => {
      if (tier === "general") {
        this.focusSearchInput();
      } else if (tier === "prescription") {
        this.prescriptionNoInputEl?.focus();
        this.prescriptionNoInputEl?.select();
      } else if (tier === "member" || tier === "wholesale" || tier === "delivery") {
        this.showCustomerModal = true;
      }
    }, 50);
  }

  saveWorkspace() {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(
        POS_ACTIVE_WORKSPACE_KEY,
        JSON.stringify({
          currentTransactionId: this.currentTransactionId,
          currentInvoiceNo: this.currentInvoiceNo,
          customerTypeDropdown: this.customerTypeDropdown,
          prescriptionNo: this.prescriptionNo,
          patientName: this.patientName,
          doctorName: this.doctorName,
          selectedCustomerId: this.selectedCustomerId,
          cart: this.cart,
          serviceFee: this.serviceFee,
          serviceFeeNote: this.serviceFeeNote,
          shippingCost: this.shippingCost,
          courierName: this.courierName,
          deliveryRecipientPhone: this.deliveryRecipientPhone,
          deliveryAddress: this.deliveryAddress,
          selectedLocationId: this.selectedLocationId
        })
      );
      this.lastAutosavedAt = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch (_) {}
  }

  restoreWorkspace() {
    this.restoreShiftFromStorage();
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(POS_ACTIVE_WORKSPACE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data.cart && data.cart.length > 0) {
        this.currentTransactionId = data.currentTransactionId || this.currentTransactionId;
        this.currentInvoiceNo = data.currentInvoiceNo || this.currentInvoiceNo;
        this.customerTypeDropdown = data.customerTypeDropdown || "general";
        this.prescriptionNo = data.prescriptionNo || "";
        this.patientName = data.patientName || "Pelanggan Umum";
        this.doctorName = data.doctorName || "";
        this.selectedCustomerId = data.selectedCustomerId || "cust-general";
        this.cart = data.cart;
        this.serviceFee = data.serviceFee || 0;
        this.serviceFeeNote = data.serviceFeeNote || "";
        this.shippingCost = data.shippingCost || 0;
        this.courierName = data.courierName || "Kurir Apotek";
        this.deliveryRecipientPhone = data.deliveryRecipientPhone || "";
        this.deliveryAddress = data.deliveryAddress || "";
        this.selectedLocationId = data.selectedLocationId || this.selectedLocationId;
        if (this.customerTypeDropdown !== "prescription") {
          this.syncCartDosageForTier(this.customerTypeDropdown);
        }
      }
    } catch (_) {}
  }

  clearCart() {
    this.cart = [];
    this.invoiceDiscountPercent = 0;
    this.cashPaid = 0;
    this.tempoDownPayment = 0;
    this.prescriptionNo = "";
    this.patientName = "Pelanggan Umum";
    this.doctorName = "";
    this.selectedCustomerId = "cust-general";
    this.deliveryAddress = "";
    this.deliveryRecipientPhone = "";
    this.tempoDueDate = "";
    this.selectedPaymentMethod = "CASH";
    this.resetQrisState();
    this.shippingCost = 0;
    this.isTaxApplied = false;
    this.serviceFee = 0;
    this.serviceFeeNote = "";
    if (typeof window !== "undefined") {
      try { localStorage.removeItem(POS_ACTIVE_WORKSPACE_KEY); } catch (_) {}
    }
  }

  handleSelectProduct(product: Product) {
    if (!this.activeShift) {
      alertStore.danger(
        "Shift Kasir Belum Dibuka",
        "Buka shift kasir terlebih dahulu untuk mencatat saldo kas awal dan melayani transaksi.",
        { actionButton: { label: "Buka Shift Sekarang", onClick: () => { this.isShiftModalOpen = true; } } }
      );
      return;
    }
    const item = buildNewCartItem(
      product,
      0,
      this.currentPriceTier,
      this.customerTypeDropdown,
      Number(tenantStore.current?.defaultTuslah ?? 1000),
      Number(tenantStore.current?.defaultEmbalase ?? 500)
    );
    const isService = item.sku === "SYS-JASA" || String(item.productId).startsWith("srv-");
    const existingIdx = this.cart.findIndex((i) => {
      if (i.isVoided) return false;
      if (isService) {
        return i.productId === product.id && i.name === item.name && i.unitPrice === item.unitPrice;
      }
      return i.productId === product.id && i.selectedUnit === item.selectedUnit;
    });
    let targetIdx: number;
    if (existingIdx !== -1) {
      const existingItem = this.cart[existingIdx];
      existingItem.quantity += 1;
      existingItem.subtotal = existingItem.quantity * existingItem.unitPrice;
      const catalogProd =
        this.productMap.get(existingItem.productId) ||
        this.allCatalogProducts.find((p) => p.id === existingItem.productId) ||
        product;
      syncCartItemBatches(existingItem, catalogProd);
      targetIdx = existingIdx;
    } else {
      this.cart.push(item);
      targetIdx = this.cart.length - 1;
    }
    this.saveWorkspace();
    this.focusCartUnitCell(targetIdx);
  }

  addClinicServiceToCart(name: string, tariff: number, serviceId?: string | null, code?: string) {
    const cleanName = (name || "Biaya Jasa & Tindakan").trim();
    const cleanTariff = Math.max(0, Math.round(Number(tariff || 0)));
    if (cleanTariff <= 0) {
      alertStore.danger("Tarif Tidak Valid", "Masukkan nominal biaya jasa / tindakan lebih dari Rp 0.");
      return;
    }
    const existingVirtual = serviceId
      ? this.virtualServiceProducts.find(
          (v) => v.id === serviceId || v.id === `srv-${serviceId}`
        )
      : undefined;

    const virtualProduct: Product = existingVirtual
      ? {
          ...existingVirtual,
          name: cleanName,
          units: [
            {
              unit: "Tindakan",
              multiplier: 1,
              buyPrice: 0,
              isSellable: true,
              prices: {
                general: cleanTariff,
                prescription: cleanTariff,
                wholesale: cleanTariff,
                delivery: cleanTariff,
                member: cleanTariff
              }
            }
          ]
        }
      : {
          id: `srv-custom-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          sku: "SYS-JASA",
          barcode: code || "JASA-MANUAL",
          name: cleanName,
          genericName: "LAYANAN KLINIK",
          categoryId: "cat-service",
          categoryName: "Biaya Jasa & Tindakan Klinik",
          drugClass: "OTC",
          requiresPrescription: false,
          isConsignment: false,
          manufacturer: "Klinik Apotek",
          description: cleanName,
          indication: "",
          dosage: "",
          baseUnit: "Tindakan",
          productType: "SERVICE",
          units: [
            {
              unit: "Tindakan",
              multiplier: 1,
              buyPrice: 0,
              isSellable: true,
              prices: {
                general: cleanTariff,
                prescription: cleanTariff,
                wholesale: cleanTariff,
                delivery: cleanTariff,
                member: cleanTariff
              }
            }
          ],
          batches: []
        };

    this.handleSelectProduct(virtualProduct);
  }

  updateItemUnit(index: number, newUnitName: string) {
    const item = this.cart[index];
    if (!item) return;
    const product = this.productMap.get(item.productId) || this.allCatalogProducts.find((p) => p.id === item.productId);
    if (!product) return;
    const unitObj = product.units.find((u) => u.unit === newUnitName) || product.units[0];
    item.selectedUnit = unitObj.unit;
    item.multiplier = unitObj.multiplier;
    item.unitPrice = Math.round(unitObj.prices[this.currentPriceTier] || unitObj.prices.general || 0);
    item.subtotal = item.quantity * item.unitPrice;
    syncCartItemBatches(item, product);
    this.saveWorkspace();
  }

  updateItemQty(index: number, val: number) {
    const item = this.cart[index];
    if (!item) return;
    const product = this.productMap.get(item.productId) || this.allCatalogProducts.find((p) => p.id === item.productId);
    if (val <= 0) {
      item.isVoided = true;
      item.quantity = 0;
      item.subtotal = 0;
    } else {
      item.isVoided = false;
      item.quantity = val;
      item.subtotal = val * item.unitPrice;
    }
    syncCartItemBatches(item, product);
    this.saveWorkspace();
  }

  voidCartItem(index: number) {
    const item = this.cart[index];
    if (!item) return;
    item.isVoided = true;
    item.originalQty = item.quantity;
    item.quantity = 0;
    item.subtotal = 0;
    this.saveWorkspace();
    alertStore.toast(`Item "${item.name}" dinolkan.`, "warning", "Audit Nolkan Item");
  }

  restoreCartItem(index: number) {
    const item = this.cart[index];
    if (!item) return;
    item.isVoided = false;
    item.quantity = item.originalQty || 1;
    item.subtotal = item.quantity * item.unitPrice;
    const product = this.productMap.get(item.productId) || this.allCatalogProducts.find((p) => p.id === item.productId);
    syncCartItemBatches(item, product);
    this.saveWorkspace();
    alertStore.toast(`Item "${item.name}" dipulihkan.`, "success", "Item Dipulihkan");
  }

  async handleCheckoutSubmit() {
    if (this.cart.length === 0 || this.cart.every((i) => i.isVoided)) {
      alertStore.danger("Keranjang Masih Kosong", "Tambahkan minimal 1 obat untuk menyelesaikan transaksi.");
      return;
    }
    if (this.isPrescriptionMissing) {
      alertStore.danger("Data Resep Tidak Lengkap", "Nomor resep wajib diisi pada mode Resep Dokter.");
      this.prescriptionNoInputEl?.focus();
      return;
    }
    if (this.isDoctorMissing) {
      alertStore.danger("Dokter Belum Dipilih", "Pilih dokter penulis resep terlebih dahulu.");
      this.doctorSelectBtnEl?.focus();
      return;
    }
    if (this.selectedPaymentMethod === "CASH" && this.cashPaid < this.totals.grandTotal) {
      alertStore.danger("Nominal Pembayaran Kurang", `Nominal bayar Rp ${this.cashPaid.toLocaleString("id-ID")} kurang dari total Rp ${this.totals.grandTotal.toLocaleString("id-ID")}.`);
      this.cashPaidInputEl?.focus();
      return;
    }

    this.isCompletingCheckout = true;
    try {
      const activeCartItems = this.cart.filter((i) => !i.isVoided);
      const serviceItemsInCart = activeCartItems.filter(
        (i) => i.sku === "SYS-JASA" || String(i.productId || "").startsWith("srv-")
      );
      const aggregatedServiceFee =
        serviceItemsInCart.length > 0
          ? serviceItemsInCart.reduce(
              (sum, i) => sum + Math.max(0, i.quantity * i.unitPrice - (i.discountAmount || 0)),
              0
            )
          : this.serviceFee;
      const aggregatedServiceNote =
        serviceItemsInCart.length > 0
          ? serviceItemsInCart.map((i) => (i.quantity > 1 ? `${i.name} (x${i.quantity})` : i.name)).join(", ")
          : this.serviceFeeNote;

      const result: CheckoutResult = {
        success: true,
        invoiceNumber: this.currentInvoiceNo,
        transactionTime: new Date().toISOString(),
        message: "Transaksi berhasil diproses",
        payload: {
          branchId: this.selectedBranchId,
          cashierId: authStore.user?.id || "01931818-8000-7000-8000-000000000003",
          cashierName: authStore.user?.fullName || "Kasir Bertugas",
          cashierShiftId: this.activeShift?.id || "01931818-8000-7000-8000-000000000005",
          customerId: this.selectedCustomerId || undefined,
          customerName: this.selectedCustomer?.name || this.patientName,
          customerType: this.customerTypeDropdown === "prescription" ? "RESEP" : this.customerTypeDropdown === "wholesale" ? "GROSIR" : this.customerTypeDropdown === "member" ? "MEMBER" : this.customerTypeDropdown === "delivery" ? "DELIVERY" : "UMUM",
          patientName: this.patientName,
          doctorId: this.doctors.find((d) => d.name === this.doctorName)?.id,
          doctorName: this.doctorName,
          deliveryAddress: this.deliveryAddress,
          deliveryRecipientPhone: this.deliveryRecipientPhone,
          deliveryCourier: this.courierName,
          shippingCost: this.customerTypeDropdown === "delivery" ? this.shippingCost : 0,
          shippingCourier: this.courierName,
          serviceFee: aggregatedServiceFee,
          serviceFeeNote: aggregatedServiceNote,
          paymentMethod:
            this.selectedPaymentMethod === "DEBIT"
              ? "EDC_DEBIT"
              : this.selectedPaymentMethod === "QRIS" && this.qrisChannel.startsWith("VA_")
                ? "TRANSFER"
                : this.selectedPaymentMethod,
          items: activeCartItems,
          subtotal: this.totals.subtotal,
          invoiceDiscount: this.totals.totalDiscount,
          taxAmount: this.totals.taxAmount,
          taxPercent: this.isTaxApplied ? 11 : 0,
          tuslahAmount: this.totalTuslah,
          embalaseAmount: this.totalEmbalase,
          roundingAmount: this.totals.roundingDifference,
          grandTotal: this.totals.grandTotal,
          cashPaid: this.selectedPaymentMethod === "CASH" ? this.cashPaid : this.totals.grandTotal,
          changeAmount: this.changeAmount
        }
      };

      // Simpan transaksi ke Dexie pendingSales (offline-first); queueSale otomatis memicu sync jika online
      await networkStore.queueSale({
        id: this.currentTransactionId,
        invoiceNo: result.invoiceNumber,
        payload: result.payload
      });

      // Refresh katalog in-memory dari Dexie segera saat offline agar penjualan berikutnya melihat stok & batch terbaru
      if (!networkStore.effectiveOnline) {
        const updatedLocal = await loadLocalProducts(this.selectedBranchId);
        if (updatedLocal) {
          this.allCatalogProducts = updatedLocal.allCatalogProducts;
          this.productMap = updatedLocal.productMap;
        }
      }

      this.lastCheckoutResult = result;
      this.activeThermalReceipt = mapCheckoutToThermalReceipt(result, this.selectedBranch);
      if (this.selectedPaymentMethod === "CASH") {
        this.shiftCashSales += this.totals.grandTotal;
      }
      playBeep(true);
      this.showReceiptModal = true;
      this.clearCart();
      this.currentInvoiceNo = generateInvoiceNo(this.customerTypeDropdown);
      this.currentTransactionId = generateUuid();
    } finally {
      this.isCompletingCheckout = false;
      this.flushPendingCatalogPatch();
    }
  }

  restoreShiftFromStorage() {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(POS_ACTIVE_SHIFT_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        (parsed.status === "OPEN" || parsed.isOpen) &&
        (!this.selectedBranchId || !parsed.branchId || parsed.branchId === this.selectedBranchId)
      ) {
        this.activeShift = parsed;
        const initCash = Number(parsed.startingCash ?? parsed.initialCash ?? 0);
        this.shiftInitialCash = initCash;
        this.shiftActualCash = initCash;
      }
    } catch (_) {}
  }

  private applyBranchShifts(shifts: BranchShiftOption[], branchId?: string) {
    const activeOnly = (Array.isArray(shifts) ? shifts : []).filter((s) => s && s.isActive !== false);
    this.branchShifts = activeOnly;
    if (branchId) {
      writeCachedBranchShifts(branchId, activeOnly);
    }
    if (activeOnly.length === 0) {
      this.selectedShiftValue = "";
    } else if (!activeOnly.some((s) => s.id === this.selectedShiftValue)) {
      this.selectedShiftValue = activeOnly[0].id;
    }
  }

  async loadBranchShifts(branchId?: string) {
    const targetBranchId = branchId || this.selectedBranchId;
    if (!targetBranchId) {
      this.applyBranchShifts([]);
      return;
    }

    if (!networkStore.effectiveOnline) {
      this.applyBranchShifts(readCachedBranchShifts(targetBranchId));
      return;
    }

    this.isLoadingBranchShifts = true;
    try {
      const res = await api.branchShifts.list(targetBranchId, true);
      if (res?.success && Array.isArray(res.data)) {
        this.applyBranchShifts(res.data as BranchShiftOption[], targetBranchId);
      } else {
        this.applyBranchShifts(readCachedBranchShifts(targetBranchId));
      }
    } catch (err) {
      console.warn("[POS] Gagal memuat jadwal shift cabang (pakai cache lokal):", err);
      this.applyBranchShifts(readCachedBranchShifts(targetBranchId));
    } finally {
      this.isLoadingBranchShifts = false;
    }
  }

  async openCashierShift() {
    const chosenShift = this.branchShifts.find((s) => s.id === this.selectedShiftValue);
    if (!chosenShift) {
      alertStore.warning(
        "Jadwal Shift Belum Tersedia",
        "Cabang ini belum memiliki jadwal shift aktif atau Anda belum memilih jadwal shift. Silakan atur jadwal shift di Pengaturan → Daftar Cabang."
      );
      return;
    }

    const shiftNum = chosenShift.sortOrder || 1;
    const shiftName = formatBranchShiftLabel(chosenShift);

    let createdShift: CashierShift = {
      id: "shift-" + Date.now(),
      branchId: this.selectedBranchId,
      cashierId: authStore.user?.id || "usr-1",
      cashierName: authStore.user?.fullName || "Kasir",
      shiftName,
      startTime: new Date().toISOString(),
      startingCash: Number(this.shiftInitialCash) || 0,
      status: "OPEN"
    };

    if (!networkStore.effectiveOnline) {
      await networkStore.queueShiftOpen({
        localShiftId: createdShift.id,
        branchId: this.selectedBranchId,
        userId: authStore.user?.id || "usr-1",
        branchShiftId: chosenShift.id,
        shiftNumber: shiftNum,
        shiftName,
        initialCash: createdShift.startingCash,
        notes: this.shiftNotes || shiftName
      });
    } else {
      try {
        const res = await api.pos.openShift({
          branchId: this.selectedBranchId,
          branchShiftId: chosenShift.id,
          shiftNumber: shiftNum,
          shiftName,
          initialCash: Number(this.shiftInitialCash) || 0,
          notes: this.shiftNotes || shiftName
        });

        if (res && res.success === false) {
          alertStore.danger(
            "Gagal Membuka Shift",
            res.error || "Permintaan buka shift ditolak oleh server."
          );
          return;
        }

        if (res?.shift) {
          createdShift = {
            id: res.shift.id,
            branchId: res.shift.branchId || this.selectedBranchId,
            cashierId: res.shift.userId || authStore.user?.id || "usr-1",
            cashierName: authStore.user?.fullName || "Kasir",
            shiftName: res.shift.shiftName || shiftName,
            startTime: res.shift.startTime || new Date().toISOString(),
            startingCash: Number(res.shift.startingCash ?? res.shift.initialCash ?? this.shiftInitialCash),
            status: "OPEN"
          };
        }
      } catch (err: any) {
        if (networkStore.effectiveOnline) {
          alertStore.danger(
            "Gagal Membuka Shift",
            err?.message || "Terjadi kesalahan saat membuka shift kasir."
          );
          return;
        }
        await networkStore.queueShiftOpen({
          localShiftId: createdShift.id,
          branchId: this.selectedBranchId,
          userId: authStore.user?.id || "usr-1",
          branchShiftId: chosenShift.id,
          shiftNumber: shiftNum,
          shiftName,
          initialCash: createdShift.startingCash,
          notes: this.shiftNotes || shiftName
        });
      }
    }

    this.activeShift = createdShift;
    this.shiftInitialCash = createdShift.startingCash;
    this.shiftActualCash = createdShift.startingCash;
    if (typeof window !== "undefined") {
      localStorage.setItem(POS_ACTIVE_SHIFT_KEY, JSON.stringify(createdShift));
    }
    this.isShiftModalOpen = false;
    alertStore.toast(`Shift "${createdShift.shiftName}" berhasil dibuka.`, "success", "Shift Dibuka");
    this.focusSearchInput();
  }

  async closeCashierShift() {
    const shiftToClose = this.activeShift;
    const closeNotes = `Tutup shift kasir. Selisih kas: Rp ${this.shiftDiscrepancy.toLocaleString("id-ID")}`;
    const actualCash = Number(this.shiftActualCash) || 0;

    if (shiftToClose) {
      const isLocalOnlyShift = !shiftToClose.id || shiftToClose.id.startsWith("shift-");
      if (!networkStore.effectiveOnline || isLocalOnlyShift) {
        await networkStore.queueShiftClose({
          localShiftId: shiftToClose.id,
          serverShiftId: isLocalOnlyShift ? null : shiftToClose.id,
          branchId: shiftToClose.branchId || this.selectedBranchId,
          userId: shiftToClose.cashierId || authStore.user?.id || "usr-1",
          actualCash,
          notes: closeNotes
        });
      } else {
        try {
          await api.pos.closeShift(shiftToClose.id, {
            actualCash,
            notes: closeNotes
          });
        } catch (err) {
          console.warn("[POS] Gagal tutup shift ke server, menyimpan ke antrean offline:", err);
          await networkStore.queueShiftClose({
            localShiftId: shiftToClose.id,
            serverShiftId: shiftToClose.id,
            branchId: shiftToClose.branchId || this.selectedBranchId,
            userId: shiftToClose.cashierId || authStore.user?.id || "usr-1",
            actualCash,
            notes: closeNotes
          });
        }
      }
    }

    this.activeShift = null;
    if (typeof window !== "undefined") {
      localStorage.removeItem(POS_ACTIVE_SHIFT_KEY);
    }
    this.shiftClosureSuccess = `Shift kasir resmi ditutup dengan selisih Rp ${this.shiftDiscrepancy.toLocaleString("id-ID")}.`;
    setTimeout(() => {
      this.isShiftModalOpen = false;
      this.shiftClosureSuccess = "";
      this.focusSearchInput();
    }, 1500);
  }

  async refreshShiftSummary() {
    if (!this.activeShift || !networkStore.effectiveOnline || this.activeShift.id.startsWith("shift-")) return;
    try {
      const res = await api.pos.getActiveShift(this.selectedBranchId);
      if (res?.success && res.shift) {
        this.shiftCashSales = Number(res.shift.cashSales ?? res.shift.currentCashSales ?? this.shiftCashSales);
        this.shiftPettyCashOut = Number(res.shift.pettyCashOut || 0);
        this.shiftPettyCashIn = Number(res.shift.pettyCashIn || 0);
        this.shiftCashRefunds = Number(res.shift.cashRefunds ?? res.shift.currentCashRefunds ?? 0);
      }
    } catch (_) {}
  }

  async syncBootstrap(targetBranchId: string) {
    this.isSyncingCatalog = true;
    const syncStartedAt = new Date().toISOString();
    try {
      const d = await syncBootstrapData(targetBranchId);
      if (d) {
        if (d.branches && d.branches.length > 0) this.branches = d.branches;
        if (d.branch?.id) {
          this.selectedBranchId = d.branch.id;
          if (authStore.canSelectBranch && !authStore.preferredBranchId) {
            authStore.setPreferredBranch(d.branch.id, d.branch.name);
          }
        }
        if (d.customers && d.customers.length > 0) this.customers = d.customers;
        if (Array.isArray(d.branchShifts)) {
          this.applyBranchShifts(d.branchShifts, this.selectedBranchId);
        } else {
          await this.loadBranchShifts(this.selectedBranchId);
        }
        if (d.cashierShifts) {
          const shiftData: CashierShift = {
            id: d.cashierShifts.id,
            branchId: (d.cashierShifts as any).branchId || targetBranchId,
            cashierId: authStore.user?.id || "usr-1",
            cashierName: authStore.user?.fullName || "Kasir",
            shiftName: (d.cashierShifts as any).shiftName || ((d.cashierShifts as any).shiftNumber === 1 ? "Shift Pagi" : (d.cashierShifts as any).shiftNumber === 2 ? "Shift Siang" : "Shift Malam"),
            startTime: d.cashierShifts.startTime,
            startingCash: Number(d.cashierShifts.startingCash ?? (d.cashierShifts as any).initialCash ?? 0),
            status: "OPEN"
          };
          this.activeShift = shiftData;
          this.shiftInitialCash = shiftData.startingCash;
          this.shiftActualCash = shiftData.startingCash;
          if (typeof window !== "undefined") {
            localStorage.setItem(POS_ACTIVE_SHIFT_KEY, JSON.stringify(shiftData));
          }
        } else {
          if (this.activeShift && this.activeShift.branchId && this.activeShift.branchId !== this.selectedBranchId) {
            this.activeShift = null;
          }
          if (!this.activeShift) {
            this.restoreShiftFromStorage();
          }
        }
        if (d.locations && d.locations.length > 0) {
          this.branchLocations = d.locations.map((l) => ({ id: l.id, name: l.name }));
          this.selectedLocationId = d.locations[0].id;
        }
        const refreshed = await loadLocalProducts(this.selectedBranchId);
        if (refreshed) {
          this.allCatalogProducts = refreshed.allCatalogProducts;
          this.productMap = refreshed.productMap;
        }
        this.lastDeltaSyncAt = syncStartedAt;
        this.pendingCatalogPatch = null;
      } else {
        this.applyBranchShifts(readCachedBranchShifts(this.selectedBranchId));
      }
    } finally {
      this.isSyncingCatalog = false;
    }
  }

  /**
   * Terima sinyal SSE perubahan stok/produk dari server, debounce 1 detik agar
   * mutasi faktur multi-item tidak memicu fetch berulang.
   */
  queueRealtimeStockUpdate(event: { branchId?: string | null; productIds?: string[] }) {
    if (event.branchId && this.selectedBranchId && event.branchId !== this.selectedBranchId) {
      return;
    }
    for (const id of event.productIds || []) {
      if (id) this.pendingRealtimeProductIds.add(id);
    }
    if (this.deltaSyncTimer) {
      clearTimeout(this.deltaSyncTimer);
    }
    this.deltaSyncTimer = setTimeout(() => {
      this.deltaSyncTimer = null;
      const queuedIds = Array.from(this.pendingRealtimeProductIds);
      this.pendingRealtimeProductIds.clear();
      this.syncCatalogDelta({
        productIds: queuedIds.length > 0 ? queuedIds : undefined,
        forceSince: queuedIds.length === 0
      });
    }, 900);
  }

  async syncCatalogDelta(opts: { productIds?: string[]; forceSince?: boolean } = {}) {
    if (!networkStore.effectiveOnline || !this.selectedBranchId) return;
    if (this.isFetchingDelta) {
      for (const id of opts.productIds || []) {
        if (id) this.pendingRealtimeProductIds.add(id);
      }
      return;
    }

    this.isFetchingDelta = true;
    try {
      const targetIds = opts.productIds && opts.productIds.length > 0 ? opts.productIds : undefined;
      if (!this.lastDeltaSyncAt && !targetIds) {
        await this.syncBootstrap(this.selectedBranchId);
        return;
      }

      const sinceParam = opts.forceSince || !targetIds ? (this.lastDeltaSyncAt || undefined) : undefined;
      const res = await api.pos.getDelta(this.selectedBranchId, sinceParam, targetIds);
      if (!res?.success) return;

      const delta = res as DeltaSyncPayload;
      if (delta.serverTimestamp) {
        this.lastDeltaSyncAt = delta.serverTimestamp;
      }

      const affected = [
        ...(delta.affectedProductIds || []),
        ...(delta.deletedProductIds || []),
        ...(delta.updatedProducts || []).map((p: any) => p?.id).filter(Boolean),
        ...(delta.updatedStocks || []).map((s) => s.productId),
        ...(delta.updatedBatches || []).map((b) => b.productId)
      ];
      if (affected.length === 0) return;

      // Update IndexedDB di latar belakang tanpa mengganggu layar kasir
      await applyDeltaToLocalDb(delta);

      // Gunakan pendingCatalogPatch sebagai baseline bila ada patch sebelumnya agar patch beruntun tidak saling menimpa
      const baseCatalog = this.pendingCatalogPatch?.allCatalogProducts ?? this.allCatalogProducts;
      const merged = applyDeltaToCatalog(baseCatalog, this.selectedBranchId, delta);
      const combinedChangedIds = Array.from(
        new Set([...(this.pendingCatalogPatch?.changedProductIds || []), ...merged.changedProductIds])
      );
      const nextPatch = {
        allCatalogProducts: merged.allCatalogProducts,
        productMap: merged.productMap,
        changedProductIds: combinedChangedIds
      };
      const isBusyTypingOrPaying =
        this.fastSearchQuery.trim().length > 0 || this.isCompletingCheckout;

      if (isBusyTypingOrPaying) {
        // Tunda penerapan ke array UI sampai kasir selesai mengetik/checkout agar dropdown tidak melompat
        this.pendingCatalogPatch = nextPatch;
      } else {
        this.pendingCatalogPatch = null;
        this.applyCatalogPatch(nextPatch);
      }
    } catch (err) {
      console.warn("[POS] Gagal sync delta realtime (diabaikan dengan aman):", err);
    } finally {
      this.isFetchingDelta = false;
      if (this.pendingRealtimeProductIds.size > 0 && !this.deltaSyncTimer) {
        const queued = Array.from(this.pendingRealtimeProductIds);
        this.pendingRealtimeProductIds.clear();
        this.syncCatalogDelta({ productIds: queued });
      }
    }
  }

  flushPendingCatalogPatch() {
    if (!this.pendingCatalogPatch) return;
    if (this.fastSearchQuery.trim().length > 0 || this.isCompletingCheckout) return;
    const patch = this.pendingCatalogPatch;
    this.pendingCatalogPatch = null;
    this.applyCatalogPatch(patch);
  }

  private applyCatalogPatch(patch: {
    allCatalogProducts: Product[];
    productMap: Map<string, Product>;
    changedProductIds: string[];
  }) {
    this.allCatalogProducts = patch.allCatalogProducts;
    this.productMap = patch.productMap;

    // Sinkronkan hanya alokasi batch item keranjang yang produknya berubah (jangan ubah qty/harga yang sedang dilayani)
    const changedSet = new Set(patch.changedProductIds);
    let cartBatchesTouched = false;
    for (const item of this.cart) {
      if (item.isVoided || !changedSet.has(item.productId)) continue;
      const updatedProd = patch.productMap.get(item.productId);
      if (updatedProd) {
        syncCartItemBatches(item, updatedProd);
        cartBatchesTouched = true;
      }
    }
    if (cartBatchesTouched) {
      this.saveWorkspace();
    }
  }

  stopQrisSessionTimers() {
    if (this.qrisCountdownTimer) {
      clearInterval(this.qrisCountdownTimer);
      this.qrisCountdownTimer = null;
    }
    if (this.qrisPollTimer) {
      clearInterval(this.qrisPollTimer);
      this.qrisPollTimer = null;
    }
  }

  resetQrisState() {
    this.stopQrisSessionTimers();
    this.qrisRef = "";
    this.qrisChannel = "QRIS";
    this.qrisOrderId = "";
    this.qrisQrString = "";
    this.qrisQrImageUrl = "";
    this.qrisDeeplinkUrl = "";
    this.qrisBankName = "";
    this.qrisVaNumber = "";
    this.qrisBillerCode = "";
    this.qrisBillKey = "";
    this.qrisProvider = "SIMULATION";
    this.qrisMode = "UNCONFIGURED";
    this.qrisAmount = 0;
    this.qrisLoading = false;
    this.qrisChecking = false;
    this.qrisCountdown = 900;
    this.qrisStatus = "WAITING";
  }

  async switchDigitalPaymentChannel(channel: string) {
    const nextChannel = String(channel || "QRIS").toUpperCase();
    if (this.qrisChannel === nextChannel && this.qrisOrderId && this.qrisStatus === "WAITING") {
      return;
    }
    this.qrisChannel = nextChannel;
    await this.initQrisPayment(true);
  }

  async initQrisPayment(forceRegenerate = false) {
    const grandTotal = Math.round(Number(this.totals?.grandTotal || 0));
    if (grandTotal <= 0) {
      this.resetQrisState();
      return;
    }

    const activeChannel = this.qrisChannel || "QRIS";

    if (
      !forceRegenerate &&
      this.qrisOrderId &&
      this.qrisAmount === grandTotal &&
      this.qrisStatus === "WAITING" &&
      this.qrisCountdown > 30
    ) {
      return;
    }

    this.stopQrisSessionTimers();
    this.qrisStatus = "WAITING";
    this.qrisAmount = grandTotal;
    this.qrisDeeplinkUrl = "";
    this.qrisBankName = "";
    this.qrisVaNumber = "";
    this.qrisBillerCode = "";
    this.qrisBillKey = "";

    if (!networkStore.effectiveOnline) {
      const localOrderId = `POS-OFF-${Date.now().toString(36).toUpperCase()}`;
      this.qrisOrderId = localOrderId;
      this.qrisRef = localOrderId;
      this.qrisProvider = "SIMULATION";
      this.qrisMode = "UNCONFIGURED";
      this.qrisQrString = activeChannel === "QRIS" ? `APOTEKU-POS|${localOrderId}|IDR${grandTotal}` : "";
      this.qrisQrImageUrl = "";
      this.qrisCountdown = 900;
      this.startQrisCountdownTimer();
      return;
    }

    this.qrisLoading = true;
    try {
      const activeItems = this.cart
        .filter((i) => !i.isVoided && i.quantity > 0)
        .map((i) => ({
          id: String(i.productId || i.id).slice(0, 50),
          name: String(i.name || "Produk Apotek").slice(0, 50),
          price: Math.max(1, Math.round(Number(i.unitPrice || 1))),
          quantity: Math.max(1, Math.round(Number(i.quantity || 1)))
        }));

      const res = await api.pos.chargePayment({
        branchId: this.selectedBranchId,
        channel: activeChannel,
        amount: grandTotal,
        customerName: this.patientName || "Pelanggan Umum",
        items: activeItems.length > 0 ? activeItems : undefined
      });

      if (res?.success && res.data) {
        const d = res.data;
        this.qrisOrderId = d.orderId;
        this.qrisRef = d.orderId;
        this.qrisQrString = d.qrString || "";
        this.qrisQrImageUrl = d.qrImageUrl || "";
        this.qrisDeeplinkUrl = d.deeplinkUrl || "";
        this.qrisBankName = d.bankName || "";
        this.qrisVaNumber = d.vaNumber || "";
        this.qrisBillerCode = d.billerCode || "";
        this.qrisBillKey = d.billKey || "";
        this.qrisProvider = d.provider === "MIDTRANS" ? "MIDTRANS" : "SIMULATION";
        this.qrisMode = d.mode || "UNCONFIGURED";
        this.qrisCountdown = d.expiresAt
          ? Math.max(30, Math.floor((new Date(d.expiresAt).getTime() - Date.now()) / 1000))
          : 900;
        this.qrisStatus = d.normalizedStatus === "PAID" ? "PAID" : "WAITING";

        this.startQrisCountdownTimer();
        if (this.qrisProvider === "MIDTRANS" && this.qrisStatus !== "PAID") {
          this.qrisPollTimer = setInterval(() => {
            void this.checkQrisPaymentStatus(true);
          }, 3000);
        }
      } else {
        throw new Error(res?.error || "Gagal membuat pembayaran digital.");
      }
    } catch (err: any) {
      const fallbackId = `POS-SIM-${Date.now().toString(36).toUpperCase()}`;
      this.qrisOrderId = fallbackId;
      this.qrisRef = fallbackId;
      this.qrisProvider = "SIMULATION";
      this.qrisMode = "UNCONFIGURED";
      this.qrisQrString = activeChannel === "QRIS" ? `APOTEKU-POS|${fallbackId}|IDR${grandTotal}` : "";
      this.qrisQrImageUrl = "";
      this.qrisCountdown = 900;
      this.startQrisCountdownTimer();
      alertStore.toast(err?.message || "Gateway pembayaran offline, memakai mode simulasi.", "warning", "Fallback Pembayaran");
    } finally {
      this.qrisLoading = false;
    }
  }

  private startQrisCountdownTimer() {
    if (this.qrisCountdownTimer) clearInterval(this.qrisCountdownTimer);
    this.qrisCountdownTimer = setInterval(() => {
      if (this.qrisCountdown > 0) {
        this.qrisCountdown -= 1;
      } else {
        this.stopQrisSessionTimers();
      }
    }, 1000);
  }

  async checkQrisPaymentStatus(silent = false) {
    if (
      !this.qrisOrderId ||
      this.qrisChecking ||
      this.qrisStatus === "PAID" ||
      this.selectedPaymentMethod !== "QRIS"
    ) {
      return;
    }

    this.qrisChecking = true;
    try {
      const res = await api.pos.checkPaymentStatus(this.qrisOrderId, this.selectedBranchId);
      if (res?.success && res.data?.paid) {
        this.qrisStatus = "PAID";
        this.stopQrisSessionTimers();
        playBeep(true);
        alertStore.toast("Pembayaran QRIS terkonfirmasi lunas!", "success", "QRIS Lunas");
        if (this.cart.some((i) => !i.isVoided && i.quantity > 0) && !this.isCompletingCheckout) {
          await this.handleCheckoutSubmit();
        }
      } else if (res?.success && (res.data?.status === "EXPIRED" || res.data?.status === "FAILED")) {
        this.stopQrisSessionTimers();
        this.qrisStatus = res.data.status;
        if (!silent) {
          alertStore.warning("QRIS Kadaluarsa", "Silakan buat ulang kode QRIS baru.");
        }
      } else if (!silent) {
        alertStore.toast(
          `Status Midtrans: ${res?.data?.transactionStatus || "pending"}`,
          "info",
          "Menunggu Pembayaran"
        );
      }
    } catch (err: any) {
      if (!silent) {
        alertStore.toast(err?.message || "Gagal cek status QRIS.", "warning", "Cek Status QRIS");
      }
    } finally {
      this.qrisChecking = false;
    }
  }

  markQrisManualPaid() {
    this.qrisStatus = "PAID";
    this.stopQrisSessionTimers();
    alertStore.toast("Pembayaran QRIS ditandai lunas.", "success", "QRIS Terkonfirmasi");
  }

  disposeRealtime() {
    this.stopQrisSessionTimers();
    if (this.deltaSyncTimer) {
      clearTimeout(this.deltaSyncTimer);
      this.deltaSyncTimer = null;
    }
  }
}

