<script lang="ts">
  import { onMount, onDestroy, tick } from "svelte";
  import { afterNavigate, goto } from "$app/navigation";
  import {
    mockApi,
    type Product,
    type Branch,
    type Category,
    type Customer,
    type Doctor,
    type CashierShift,
    type CartItem,
    type PriceTier,
    type CheckoutResult
  } from "$lib/services/mock-api";
  import {
    calculateCartTotals,
    selectFefoBatches,
    calculateCashierShiftReconciliation
  } from "@apoteku/core";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { localDb } from "@apoteku/db/client-indexeddb";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { api } from "$lib/services/api";
  import { portal } from "$lib/actions/portal";
  import Select from "$lib/components/ui/Select.svelte";
  import ThermalReceiptSheet, {
    mapCheckoutToThermalReceipt,
    triggerThermalPrint,
    type ThermalReceiptData
  } from "$lib/components/ui/ThermalReceiptSheet.svelte";
  import ThermalReceiptPaper from "$lib/components/ui/ThermalReceiptPaper.svelte";
  import {
    Search,
    ShoppingCart,
    Trash2,
    Ban,
    Plus,
    Minus,
    ArrowLeft,
    Clock,
    User,
    Store,
    Printer,
    CheckCircle2,
    AlertCircle,
    X,
    CreditCard,
    DollarSign,
    QrCode,
    Sparkles,
    ShieldAlert,
    Wifi,
    WifiOff,
    RefreshCw,
    Lock,
    Monitor,
    Keyboard,
    HelpCircle,
    PackageSearch,
    FileText,
    Calendar,
    Stethoscope,
    Layers,
    RotateCcw,
    Pill,
    Truck,
    Tag,
    Phone,
    MapPin,
    Check,
    Maximize2,
    Minimize2
  } from "lucide-svelte";

  // 1. Cabang & Tenant State
  let branches = $state<Branch[]>([]);
  let selectedBranchId = $state(authStore.user?.branchId || "1");
  let categories = $state<Category[]>([]);
  let customers = $state<Customer[]>([]);
  let selectedCustomerId = $state("cust-general");
  let doctors = $state<Doctor[]>([]);
  let activeShift = $state<CashierShift | null>(null);
  let defaultLocationId = $state<string>("01931818-8000-7000-8000-000000000004");
  let branchLocations = $state<{ id: string; name: string }[]>([
    { id: "01931818-8000-7000-8000-000000000004", name: "1 - UTAMA" },
    { id: "loc-02", name: "2 - OPNAME" }
  ]);
  let selectedLocationId = $state("01931818-8000-7000-8000-000000000004");

  const POS_CACHED_BRANCH_KEY = "apoteku_pos_cached_branch_id";
  let syncRequestSeq = 0;

  // 2. Real-time Clock & Header Metadata
  function generateInvoiceNo(): string {
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const rnd = Math.floor(1000 + Math.random() * 9000);
    return `INV/${ymd}/${rnd}`;
  }

  let currentInvoiceNo = $state(generateInvoiceNo());
  let liveClock = $state(new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
  let liveDate = $state(new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" }));
  let clockInterval: any = null;

  // 3. Dynamic Sales Mode Configuration
  const MODE_CONFIG: Record<PriceTier, {
    name: string;
    shortName: string;
    badge: string;
    badgeBg: string;
    badgeText: string;
    borderActive: string;
    accentColor: string;
    hint: string;
  }> = {
    general: {
      name: "Penjualan Umum (OTC)",
      shortName: "Umum",
      badge: "🟢 UMUM",
      badgeBg: "bg-emerald-50 text-emerald-800 border-emerald-300",
      badgeText: "text-emerald-700",
      borderActive: "border-emerald-500",
      accentColor: "#10b981",
      hint: "Penjualan bebas & alkes langsung tanpa resep dokter."
    },
    prescription: {
      name: "Resep Dokter & Racikan",
      shortName: "Resep",
      badge: "🔵 RESEP DOKTER",
      badgeBg: "bg-blue-50 text-[#0c2e7a] border-blue-300",
      badgeText: "text-[#1d63d8]",
      borderActive: "border-[#1d63d8]",
      accentColor: "#1d63d8",
      hint: "Pelayanan resep dokter, obat keras (K), tuslah, embalase & cetak etiket obat."
    },
    member: {
      name: "Pelanggan Member",
      shortName: "Member",
      badge: "🟡 MEMBER",
      badgeBg: "bg-amber-50 text-amber-900 border-amber-300",
      badgeText: "text-amber-800",
      borderActive: "border-amber-500",
      accentColor: "#f59e0b",
      hint: "Pelanggan tetap terdaftar dengan akumulasi loyalty points & potongan member."
    },
    wholesale: {
      name: "Grosir / Faskes Rekanan",
      shortName: "Grosir",
      badge: "🟣 GROSIR",
      badgeBg: "bg-purple-50 text-purple-900 border-purple-300",
      badgeText: "text-purple-800",
      borderActive: "border-purple-500",
      accentColor: "#8b5cf6",
      hint: "Pembelian volume besar untuk klinik, bidan, dokter, atau apotek rekanan."
    },
    delivery: {
      name: "Pesanan Antar / Delivery",
      shortName: "Delivery",
      badge: "🟠 DELIVERY",
      badgeBg: "bg-orange-50 text-orange-900 border-orange-300",
      badgeText: "text-orange-800",
      borderActive: "border-orange-500",
      accentColor: "#ea580c",
      hint: "Pesanan via WhatsApp/Telepon untuk diantar ke alamat rumah pasien."
    }
  };

  let customerTypeDropdown = $state<PriceTier>("general");

  // Mode Specific Form Fields
  let prescriptionNo = $state("");
  let doctorName = $state("");
  let doctorSip = $state("");
  let patientName = $state("Pelanggan Umum");

  // Delivery Specific Fields
  let deliveryRecipientPhone = $state("");
  let deliveryAddress = $state("");
  let courierName = $state("Kurir Apotek");

  // Input & Button Element Bindings for Mode Auto-Focus
  let prescriptionNoInputEl = $state<HTMLInputElement | null>(null);
  let doctorSelectBtnEl = $state<HTMLButtonElement | null>(null);
  let patientInputEl = $state<HTMLInputElement | null>(null);
  let customerSelectBtnEl = $state<HTMLButtonElement | null>(null);
  let deliveryPhoneInputEl = $state<HTMLInputElement | null>(null);
  let deliveryAddressInputEl = $state<HTMLInputElement | null>(null);

  // Focus steering when modals close or modes switch
  let overrideNextFocus = $state<"search" | "prescription" | "customer" | "delivery" | null>(null);

  // Dynamic Validation Error States for Each Mode
  let isPrescriptionMissing = $derived(
    customerTypeDropdown === "prescription" && (!prescriptionNo || prescriptionNo.trim() === "")
  );
  let isDoctorMissing = $derived(
    customerTypeDropdown === "prescription" && (!doctorName || doctorName.trim() === "")
  );
  let isPatientMissing = $derived(
    (customerTypeDropdown === "prescription" && (!patientName || patientName.trim() === "" || patientName === "Pelanggan Umum")) ||
    ((customerTypeDropdown === "member" || customerTypeDropdown === "wholesale" || customerTypeDropdown === "delivery") && (!selectedCustomerId || selectedCustomerId === "cust-general"))
  );
  let isDeliveryPhoneMissing = $derived(
    customerTypeDropdown === "delivery" && (!deliveryRecipientPhone || deliveryRecipientPhone.trim() === "")
  );
  let isDeliveryAddressMissing = $derived(
    customerTypeDropdown === "delivery" && (!deliveryAddress || deliveryAddress.trim() === "")
  );

  // 4. Katalog Obat di Memori RAM (5.749 Obat dari Dexie)
  let products = $state<Product[]>([]);
  let allCatalogProducts = $state<Product[]>([]);
  let productMap = $state(new Map<string, Product>());
  let isLoading = $state(false);
  let isSyncingCatalog = $state(false);

  // In-Table Medicine Search Input (Active Row Entry)
  let fastSearchInputEl = $state<HTMLInputElement | null>(null);
  let fastSearchQuery = $state("");
  let showAutocomplete = $state(false);
  let selectedAutocompleteIndex = $state(0);

  let autocompleteMatches = $derived.by(() => {
    const q = fastSearchQuery.toLowerCase().trim();
    if (!q) return [];
    return allCatalogProducts
      .filter((p) => {
        // HANYA TAMPILKAN OBAT YG MEMILIKI STOK DI CABANG TERSEBUT
        if (getAvailableStock(p) <= 0) return false;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          (p.description && p.description.toLowerCase().includes(q))
        );
      })
      .slice(0, 10);
  });

  // Price & Stock Checker Modal State (F3) - Fast Offline In-Memory
  const PRICE_CHECK_PAGE_SIZE = 24;
  let showPriceCheckModal = $state(false);
  let priceCheckSearch = $state("");
  let priceCheckStockFilter = $state<"ALL" | "IN_STOCK" | "OUT_OF_STOCK">("ALL");
  let priceCheckClassFilter = $state<"ALL" | "ETHICAL" | "LIMITED_OTC" | "OTC">("ALL");
  let priceCheckPage = $state(1);
  let priceCheckInputEl = $state<HTMLInputElement | null>(null);

  // Precomputed Stock Summary (Zero API, Offline RAM Cache)
  let priceCheckStockCounts = $derived.by(() => {
    let inStock = 0;
    let outOfStock = 0;
    for (const p of allCatalogProducts) {
      if (getAvailableStock(p) > 0) inStock++;
      else outOfStock++;
    }
    return { inStock, outOfStock };
  });

  let priceCheckFilteredProducts = $derived.by(() => {
    const q = priceCheckSearch.toLowerCase().trim();
    return allCatalogProducts.filter((p) => {
      if (q) {
        const matchText =
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          (p.description && p.description.toLowerCase().includes(q));
        if (!matchText) return false;
      }
      const stock = getAvailableStock(p);
      if (priceCheckStockFilter === "IN_STOCK" && stock <= 0) return false;
      if (priceCheckStockFilter === "OUT_OF_STOCK" && stock > 0) return false;
      if (priceCheckClassFilter !== "ALL" && p.drugClass !== priceCheckClassFilter) return false;
      return true;
    });
  });

  let priceCheckTotalPages = $derived(
    Math.max(1, Math.ceil(priceCheckFilteredProducts.length / PRICE_CHECK_PAGE_SIZE))
  );

  let priceCheckPagedProducts = $derived(
    priceCheckFilteredProducts.slice(
      (priceCheckPage - 1) * PRICE_CHECK_PAGE_SIZE,
      priceCheckPage * PRICE_CHECK_PAGE_SIZE
    )
  );

  function prevPriceCheckPage() {
    if (priceCheckPage > 1) {
      priceCheckPage -= 1;
      selectedPriceCheckIndex = 0;
    }
  }

  function nextPriceCheckPage() {
    if (priceCheckPage < priceCheckTotalPages) {
      priceCheckPage += 1;
      selectedPriceCheckIndex = 0;
    }
  }

  async function selectFromPriceCheck(product: Product) {
    if (getAvailableStock(product) <= 0) {
      alertStore.danger("Stok Habis di Cabang", `Produk "${product.name}" saat ini tidak memiliki stok di cabang ini.`);
      return;
    }
    await addToCart(product);
    showPriceCheckModal = false;
    focusSearchInput();
  }

  $effect(() => {
    if (showPriceCheckModal) {
      tick().then(() => {
        priceCheckInputEl?.focus();
      });
    }
  });

  // 5. Cart & Financials
  let cart = $state<CartItem[]>([]);
  let invoiceDiscountPercent = $state(0);
  let isTaxApplied = $state(true);
  let selectedPaymentMethod = $state<"CASH" | "QRIS" | "DEBIT" | "TRANSFER" | "TEMPO">("CASH");
  let cashPaid = $state(0);
  let tempoDownPayment = $state(0);
  let tempoDueDate = $state("");

  // Fullscreen & In-Place Payment Panel Visibility & Element References
  let isFullscreen = $state(false);
  let showPaymentPanelInWindowed = $state(false);
  let isPaymentPanelVisible = $derived(isFullscreen || showPaymentPanelInWindowed);
  let cashPaidInputEl = $state<HTMLInputElement | null>(null);
  let paymentMethodSelectEl = $state<HTMLSelectElement | null>(null);

  // QRIS Payment State
  let qrisStatus = $state<"WAITING" | "PAID" | "EXPIRED">("WAITING");
  let qrisRef = $state("");
  let qrisCountdown = $state(300);
  let qrisTimerInterval: any = null;

  function initQris() {
    qrisStatus = "WAITING";
    cashPaid = totals.grandTotal;
    qrisCountdown = 300;
    qrisRef = "QRIS-HF-" + Math.floor(100000 + Math.random() * 900000);

    if (qrisTimerInterval) clearInterval(qrisTimerInterval);
    qrisTimerInterval = setInterval(() => {
      if (qrisCountdown > 0 && qrisStatus === "WAITING") {
        qrisCountdown -= 1;
      } else if (qrisCountdown === 0 && qrisStatus === "WAITING") {
        qrisStatus = "EXPIRED";
        clearInterval(qrisTimerInterval);
      }
    }, 1000);
  }

  function simulateQrisSuccess() {
    qrisStatus = "PAID";
    cashPaid = totals.grandTotal;
    if (qrisTimerInterval) clearInterval(qrisTimerInterval);
  }

  function formatTime(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }

  // Modals
  let showReceiptModal = $state(false);
  let showShortcutModal = $state(false);
  let showHeldModal = $state(false);
  let showPettyCashModal = $state(false);
  let showRacikanModal = $state(false);
  let showCustomerModal = $state(false);
  let showDoctorModal = $state(false);
  let showEtiketModal = $state(false);
  let showDeliverySlipModal = $state(false);
  let showB2bInvoiceModal = $state(false);
  let showBranchModal = $state(false);
  let branchSearchQuery = $state("");
  let branchSearchInputEl = $state<HTMLInputElement | null>(null);

  // Customer Modal Search State
  let customerSearchQuery = $state("");
  let customerSearchInputEl = $state<HTMLInputElement | null>(null);
  let filteredCustomers = $derived(
    customerSearchQuery.trim() === ""
      ? customers
      : customers.filter(
          (c) =>
            c.name.toLowerCase().includes(customerSearchQuery.toLowerCase()) ||
            c.code.toLowerCase().includes(customerSearchQuery.toLowerCase()) ||
            (c.phone && c.phone.toLowerCase().includes(customerSearchQuery.toLowerCase())) ||
            (c.address && c.address.toLowerCase().includes(customerSearchQuery.toLowerCase()))
        )
  );

  // Doctor Modal Search State
  let doctorSearchQuery = $state("");
  let doctorSearchInputEl = $state<HTMLInputElement | null>(null);
  let filteredDoctors = $derived(
    doctorSearchQuery.trim() === ""
      ? doctors
      : doctors.filter(
          (d) =>
            d.name.toLowerCase().includes(doctorSearchQuery.toLowerCase()) ||
            d.sip.toLowerCase().includes(doctorSearchQuery.toLowerCase()) ||
            (d.hospital && d.hospital.toLowerCase().includes(doctorSearchQuery.toLowerCase()))
        )
  );

  // Focus Input Elements for Action Modals
  let pettyCashAmountInputEl = $state<HTMLInputElement | null>(null);
  let racikanSearchInputEl = $state<HTMLInputElement | null>(null);
  let shiftInitialCashInputEl = $state<HTMLInputElement | null>(null);
  let shiftActualCashInputEl = $state<HTMLInputElement | null>(null);

  // Mode Selector Bar (Alt) State
  let showModeBar = $state(false);
  let isAltDown = false;
  let altPressStartTime = 0;

  let filteredBranches = $derived(
    branchSearchQuery.trim() === ""
      ? branches
      : branches.filter(
          (b) =>
            b.name.toLowerCase().includes(branchSearchQuery.toLowerCase()) ||
            (b.code && b.code.toLowerCase().includes(branchSearchQuery.toLowerCase())) ||
            (b.address && b.address.toLowerCase().includes(branchSearchQuery.toLowerCase()))
        )
  );

  // Modal Keyboard Navigation Indices (Arrow keys navigate, Enter confirms, Esc exits)
  let selectedBranchIndex = $state(0);
  let selectedCustomerIndex = $state(0);
  let selectedDoctorIndex = $state(0);
  let selectedHeldIndex = $state(0);
  let selectedPriceCheckIndex = $state(0);
  let receiptModalBtnIndex = $state(0);
  let etiketModalBtnIndex = $state(0);
  let deliverySlipBtnIndex = $state(0);
  let b2bInvoiceBtnIndex = $state(0);
  let shiftModalBtnIndex = $state(1);
  let pettyCashBtnIndex = $state(1);
  let racikanBtnIndex = $state(1);

  $effect(() => {
    if (showBranchModal) {
      const idx = filteredBranches.findIndex((b) => b.id === selectedBranchId);
      selectedBranchIndex = idx >= 0 ? idx : 0;
      tick().then(() => branchSearchInputEl?.focus());
    }
  });
  $effect(() => {
    if (showCustomerModal) {
      customerSearchQuery = "";
      selectedCustomerIndex = 0;
      tick().then(() => customerSearchInputEl?.focus());
    }
  });
  $effect(() => {
    customerSearchQuery;
    selectedCustomerIndex = 0;
  });
  $effect(() => {
    if (showDoctorModal) {
      doctorSearchQuery = "";
      selectedDoctorIndex = 0;
      tick().then(() => doctorSearchInputEl?.focus());
    }
  });
  $effect(() => {
    doctorSearchQuery;
    selectedDoctorIndex = 0;
  });
  $effect(() => {
    if (showHeldModal) {
      heldSearchQuery = "";
      selectedHeldIndex = 0;
      tick().then(() => heldSearchInputEl?.focus());
    }
  });
  $effect(() => {
    heldSearchQuery;
    selectedHeldIndex = 0;
  });
  $effect(() => {
    if (showPriceCheckModal) {
      selectedPriceCheckIndex = 0;
      priceCheckPage = 1;
      tick().then(() => priceCheckInputEl?.focus());
    }
  });
  $effect(() => {
    // Reset index & page if filters or search query changes in price check
    priceCheckSearch;
    priceCheckStockFilter;
    priceCheckClassFilter;
    selectedPriceCheckIndex = 0;
    priceCheckPage = 1;
  });
  $effect(() => { if (showReceiptModal) receiptModalBtnIndex = 0; });
  $effect(() => { if (showEtiketModal) etiketModalBtnIndex = 0; });
  $effect(() => { if (showDeliverySlipModal) deliverySlipBtnIndex = 0; });
  $effect(() => { if (showB2bInvoiceModal) b2bInvoiceBtnIndex = 0; });
  $effect(() => {
    if (isShiftModalOpen) {
      shiftModalBtnIndex = 1;
      tick().then(() => {
        if (!activeShift) shiftInitialCashInputEl?.focus();
        else shiftActualCashInputEl?.focus();
      });
    }
  });
  $effect(() => {
    if (showPettyCashModal) {
      pettyCashBtnIndex = 1;
      tick().then(() => pettyCashAmountInputEl?.focus());
    }
  });
  $effect(() => {
    if (showRacikanModal) {
      racikanBtnIndex = 1;
      tick().then(() => racikanSearchInputEl?.focus());
    }
  });

  let lastCheckoutResult = $state<CheckoutResult | null>(null);

  let hasExtraReceiptBtn = $derived(
    lastCheckoutResult?.payload.customerType === "RESEP" ||
    lastCheckoutResult?.payload.customerType === "DELIVERY" ||
    lastCheckoutResult?.payload.customerType === "GROSIR"
  );
  let receiptTextPreview = $state("");

  // Petty Cash Out (F5) State
  let pettyCashAmount = $state(0);
  let pettyCashReason = $state("");

  // Racikan (F9) State
  let racikanName = $state("Puyer Racikan");
  let racikanPackageQty = $state(10);
  let racikanPackageType = $state("Bungkus");
  let racikanInstruction = $state("3 x 1 sehari sesudah makan");
  let racikanTuslah = $state(5000);
  let racikanEmbalase = $state(2000);
  let racikanIngredients = $state<{ product: Product; qty: number; unitName: string }[]>([]);
  let racikanSearchQuery = $state("");

  // Parked / Held Carts (F6 & F7) State
  interface HeldCart {
    id: string;
    heldAt: string;
    refNo: string;
    patientName: string;
    customerName: string;
    cart: CartItem[];
    total: number;
    customerType: PriceTier;
  }
  let heldCarts = $state<HeldCart[]>([]);
  const HELD_CARTS_STORAGE_KEY = "apoteku_pos_held_carts";

  function persistHeldCarts() {
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(HELD_CARTS_STORAGE_KEY, JSON.stringify(heldCarts));
      } catch (_) {}
    }
  }

  function loadPersistedHeldCarts() {
    if (typeof localStorage !== "undefined") {
      try {
        const raw = localStorage.getItem(HELD_CARTS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) heldCarts = parsed;
        }
      } catch (_) {}
    }
  }

  // Held Carts Modal Search State
  let heldSearchQuery = $state("");
  let heldSearchInputEl = $state<HTMLInputElement | null>(null);
  let filteredHeldCarts = $derived(
    heldSearchQuery.trim() === ""
      ? heldCarts
      : heldCarts.filter(
          (h) =>
            h.refNo.toLowerCase().includes(heldSearchQuery.toLowerCase()) ||
            h.patientName.toLowerCase().includes(heldSearchQuery.toLowerCase()) ||
            h.customerName.toLowerCase().includes(heldSearchQuery.toLowerCase())
        )
  );

  // Shift Register State
  const SHIFT_TEMPLATES = [
    { value: "1", label: "Shift 1 - Pagi", shiftNumber: 1, name: "Pagi" },
    { value: "2", label: "Shift 2 - Siang", shiftNumber: 2, name: "Siang" },
    { value: "3", label: "Shift 3 - Malam", shiftNumber: 3, name: "Malam" },
    { value: "4", label: "Shift 4 - Lembur / Ekstra", shiftNumber: 4, name: "Lembur / Ekstra" },
    { value: "custom", label: "Kustom / Shift Tambahan", shiftNumber: 5, name: "Kustom" }
  ];

  let isShiftModalOpen = $state(false);
  let selectedShiftValue = $state("1");
  let customShiftLabel = $state("");
  let shiftInitialCash = $state(0);
  let shiftCashSales = $state(0);
  let shiftQrisSales = $state(0);
  let shiftCashRefunds = $state(0);
  let shiftPettyCashOut = $state(0);
  let shiftPettyCashIn = $state(0);
  let shiftActualCash = $state(0);
  let shiftReconciliation = $derived(
    calculateCashierShiftReconciliation({
      initialCash: shiftInitialCash,
      cashSales: shiftCashSales,
      actualCash: shiftActualCash,
      cashRefunds: shiftCashRefunds,
      pettyCashIn: shiftPettyCashIn,
      pettyCashOut: shiftPettyCashOut
    })
  );
  let shiftExpectedCash = $derived(shiftReconciliation.expectedCash);
  let shiftDiscrepancy = $derived(shiftReconciliation.cashDifference);
  let shiftNotes = $state("");
  let shiftClosureSuccess = $state("");

  // Hak Akses
  const canCheckout = $derived(authStore.can("pos:checkout"));
  const canOpenShift = $derived(authStore.can("pos:shift:open"));
  const canCloseShift = $derived(authStore.can("pos:shift:close"));

  // Derived Selection
  let selectedBranch = $derived(
    branches.find((b) => b.id === selectedBranchId) || branches[0]
  );
  let selectedCustomer = $derived(
    customers.find((c) => c.id === selectedCustomerId) || customers[0]
  );
  let currentPriceTier = $derived<PriceTier>(customerTypeDropdown);

  // Financial Calculations (Hanya menghitung item aktif, mengabaikan item yang dinolkan)
  let activeCartItems = $derived(cart.filter((i) => !i.isVoided && i.quantity > 0));
  let totalTuslah = $derived(activeCartItems.reduce((s, i) => s + (i.tuslahAmount || 0), 0));
  let totalEmbalase = $derived(activeCartItems.reduce((s, i) => s + (i.embalaseAmount || 0), 0));
  let taxRatePercent = $derived(isTaxApplied ? 11 : 0);

  let totals = $derived(
    calculateCartTotals(
      activeCartItems.map((i) => ({
        unitPrice: i.unitPrice,
        qty: i.quantity,
        discountPercent: i.discountPercent,
        discountAmount: i.discountAmount
      })),
      {
        taxRatePercent,
        tuslahAmount: totalTuslah,
        embalaseAmount: totalEmbalase,
        paidAmount: cashPaid,
        roundingStep: 100
      }
    )
  );

  let changeAmount = $derived(totals.changeAmount);

  // High-Contrast LED Screen Display Text
  let isDisplayKembali = $derived(
    selectedPaymentMethod === "CASH" && cashPaid >= totals.grandTotal && totals.grandTotal > 0
  );

  // Terminal Lock Screen (F12)
  const POS_LOCK_STORAGE_KEY = "apoteku_pos_terminal_locked";
  let isTerminalLocked = $state(
    authStore.isLockedOffline ||
      (typeof window !== "undefined" && localStorage.getItem(POS_LOCK_STORAGE_KEY) === "true")
  );
  let pinInput = $state("");
  let pinError = $state(false);

  function lockTerminal() {
    isTerminalLocked = true;
    pinInput = "";
    pinError = false;
    authStore.lockScreen();
    if (typeof window !== "undefined") {
      localStorage.setItem(POS_LOCK_STORAGE_KEY, "true");
    }
  }

  function enterPinDigit(digit: string) {
    const expectedLen = Math.max(4, Math.min(6, (authStore.user?.pin || "123456").trim().length));
    if (pinInput.length < 6) {
      pinInput += digit;
      pinError = false;
      if (pinInput.length === expectedLen || pinInput.length === 6) {
        verifyPin();
      }
    }
  }

  function clearPin() {
    pinInput = "";
    pinError = false;
  }

  function deletePinLast() {
    if (pinInput.length > 0) {
      pinInput = pinInput.slice(0, -1);
      pinError = false;
    }
  }

  function verifyPin() {
    const expectedPin = (authStore.user?.pin || "123456").trim();
    if (pinInput.trim() === expectedPin) {
      isTerminalLocked = false;
      pinInput = "";
      pinError = false;
      authStore.unlockWithPin(expectedPin);
      if (typeof window !== "undefined") {
        localStorage.removeItem(POS_LOCK_STORAGE_KEY);
      }
      focusSearchInput();
    } else {
      pinError = true;
      pinInput = "";
    }
  }

  // Focus Handling
  function focusSearchInput() {
    if (typeof window === "undefined") return;

    if (overrideNextFocus) {
      const target = overrideNextFocus;
      overrideNextFocus = null;
      tick().then(() => {
        if (target === "prescription") {
          prescriptionNoInputEl?.focus();
          prescriptionNoInputEl?.select();
        } else if (target === "customer") {
          customerSelectBtnEl?.focus();
        } else if (target === "delivery") {
          deliveryPhoneInputEl?.focus();
          deliveryPhoneInputEl?.select();
        } else {
          fastSearchInputEl?.focus();
        }
      });
      return;
    }

    if (
      isTerminalLocked ||
      showPriceCheckModal ||
      showReceiptModal ||
      showEtiketModal ||
      showDeliverySlipModal ||
      showB2bInvoiceModal ||
      isShiftModalOpen ||
      showShortcutModal ||
      showHeldModal ||
      showPettyCashModal ||
      showRacikanModal ||
      showCustomerModal ||
      showDoctorModal
    ) {
      return;
    }
    tick().then(() => {
      fastSearchInputEl?.focus();
    });
  }

  afterNavigate(() => {
    focusSearchInput();
  });

  // Modal checks
  let anyModalOpen = $derived(
    Boolean(
      isTerminalLocked ||
        showPriceCheckModal ||
        showReceiptModal ||
        showEtiketModal ||
        showDeliverySlipModal ||
        showB2bInvoiceModal ||
        isShiftModalOpen ||
        showShortcutModal ||
        showHeldModal ||
        showPettyCashModal ||
        showRacikanModal ||
        showCustomerModal ||
        showDoctorModal
    )
  );

  let prevAnyModalOpen = false;
  $effect(() => {
    const isNowOpen = anyModalOpen;
    if (prevAnyModalOpen && !isNowOpen) {
      focusSearchInput();
    }
    prevAnyModalOpen = isNowOpen;
  });

  // Customer & Doctor Modal Selection & Dismissal Handlers
  function handleSelectCustomer(cust: Customer) {
    selectedCustomerId = cust.id;
    patientName = cust.name;

    if (customerTypeDropdown === "delivery") {
      deliveryRecipientPhone = cust.phone || deliveryRecipientPhone;
      deliveryAddress = cust.address || deliveryAddress;
      showCustomerModal = false;
      overrideNextFocus = "delivery";
      tick().then(() => {
        deliveryPhoneInputEl?.focus();
        deliveryPhoneInputEl?.select();
      });
      return;
    }

    if (customerTypeDropdown === "general" && cust.priceTier && cust.priceTier !== "general") {
      handlePriceTierChange(cust.priceTier);
    }

    showCustomerModal = false;
    overrideNextFocus = "search";
    tick().then(() => {
      fastSearchInputEl?.focus();
    });
  }

  function handleDismissCustomerModal() {
    showCustomerModal = false;
    if (
      customerTypeDropdown === "member" ||
      customerTypeDropdown === "wholesale" ||
      customerTypeDropdown === "delivery"
    ) {
      if (!selectedCustomerId || selectedCustomerId === "cust-general") {
        overrideNextFocus = "customer";
        tick().then(() => {
          customerSelectBtnEl?.focus();
        });
        return;
      }
    }

    if (customerTypeDropdown === "delivery") {
      overrideNextFocus = "delivery";
      tick().then(() => {
        deliveryPhoneInputEl?.focus();
        deliveryPhoneInputEl?.select();
      });
      return;
    }

    overrideNextFocus = "search";
    tick().then(() => {
      fastSearchInputEl?.focus();
    });
  }

  function handleSelectDoctor(doc: Doctor) {
    doctorName = doc.name;
    doctorSip = doc.sip;
    showDoctorModal = false;
    if (customerTypeDropdown === "prescription") {
      if (!patientName || patientName.trim() === "" || patientName === "Pelanggan Umum") {
        overrideNextFocus = null;
        tick().then(() => {
          patientInputEl?.focus();
        });
        return;
      }
    }
    focusSearchInput();
  }

  function handleDismissDoctorModal() {
    showDoctorModal = false;
    if (customerTypeDropdown === "prescription" && (!doctorName || doctorName.trim() === "")) {
      tick().then(() => {
        doctorSelectBtnEl?.focus();
      });
      return;
    }
    focusSearchInput();
  }

  // Handle Dynamic Mode Switching
  function handlePriceTierChange(newTier: PriceTier) {
    customerTypeDropdown = newTier;
    showModeBar = false;

    // 1. Recalculate price for all items in cart based on new active price tier
    for (const item of cart) {
      const product = productMap.get(item.productId) || allCatalogProducts.find((p) => p.id === item.productId);
      if (product) {
        const unitObj = product.units.find((u) => u.unit === item.selectedUnit) || product.units[0];
        if (unitObj) {
          item.priceTier = newTier;
          item.unitPrice = Math.round(unitObj.prices[newTier] || unitObj.prices.general || 0);
          item.subtotal = item.quantity * item.unitPrice;
          if (item.discountPercent > 0) {
            item.discountAmount = Math.round((item.subtotal * item.discountPercent) / 100);
          }
        }
      }
    }

    // 2. Specific mode behavior
    if (newTier === "general") {
      patientName = "Pelanggan Umum";
      selectedCustomerId = "cust-general";
      overrideNextFocus = null;
      tick().then(() => {
        fastSearchInputEl?.focus();
      });
    } else if (newTier === "prescription") {
      // Auto-mark prescription on ethical/prescription items
      for (const item of cart) {
        const product = productMap.get(item.productId) || allCatalogProducts.find((p) => p.id === item.productId);
        if (product?.requiresPrescription) {
          item.isPrescription = true;
          if (!item.tuslahAmount) item.tuslahAmount = 1000;
          if (!item.embalaseAmount) item.embalaseAmount = 500;
        }
      }
      if (patientName === "Pelanggan Umum") {
        patientName = "";
      }
      overrideNextFocus = "prescription";
      tick().then(() => {
        prescriptionNoInputEl?.focus();
        prescriptionNoInputEl?.select();
      });
      alertStore.toast("Mode Resep Dokter aktif: No. Resep, Dokter & Pasien wajib diisi.", "info", "Resep Dokter");
    } else if (newTier === "member" || newTier === "wholesale") {
      if (!selectedCustomerId || selectedCustomerId === "cust-general") {
        showCustomerModal = true;
      } else {
        overrideNextFocus = "search";
        tick().then(() => {
          fastSearchInputEl?.focus();
        });
      }
    } else if (newTier === "delivery") {
      if (!selectedCustomerId || selectedCustomerId === "cust-general") {
        showCustomerModal = true;
      } else {
        deliveryRecipientPhone = deliveryRecipientPhone || selectedCustomer?.phone || "";
        deliveryAddress = deliveryAddress || selectedCustomer?.address || "";
        overrideNextFocus = "delivery";
        tick().then(() => {
          deliveryPhoneInputEl?.focus();
          deliveryPhoneInputEl?.select();
        });
      }
    }
  }

  // Offline Sync Actions
  async function handleManualSync() {
    await networkStore.syncPendingSales(true);
  }

  async function handleBranchSwitch(newBranchId: string) {
    selectedBranchId = newBranchId;
    clearCart();
    isLoading = true;
    try {
      if (typeof window !== "undefined") {
        await localDb.batchStocks.clear();
        await localDb.branchStocks.clear();
        localStorage.removeItem(POS_CACHED_BRANCH_KEY);
      }
      await syncFullBootstrapFromServer(true, newBranchId);
    } finally {
      isLoading = false;
    }
  }

  // Data Loading & Syncing
  async function loadLocalProducts(): Promise<boolean> {
    if (typeof window === "undefined") return false;
    try {
      const localItems = await localDb.products.toArray();
      if (localItems.length === 0) return false;

      const allBatches = await localDb.batchStocks.toArray();
      const batchMap = new Map<string, any[]>();
      for (const b of allBatches) {
        const list = batchMap.get(b.productId) || [];
        list.push({
          id: b.batchId,
          batchNumber: b.batchNo || "BATCH-REG",
          branchId: selectedBranchId,
          expiryDate: b.expiredDate || "2029-12-31",
          stock: b.qtyBase,
          buyPrice: b.buyPrice
        });
        batchMap.set(b.productId, list);
      }

      const allBranchStocks = await localDb.branchStocks.toArray();
      const branchStockMap = new Map<string, number>();
      for (const s of allBranchStocks) {
        branchStockMap.set(
          s.productId,
          (branchStockMap.get(s.productId) || 0) + Number(s.totalQtyBase || 0)
        );
      }

      productMap.clear();
      allCatalogProducts = localItems.map((lp) => {
        let productBatches = batchMap.get(lp.id);
        if (!productBatches || productBatches.length === 0) {
          const realStock = branchStockMap.get(lp.id) || 0;
          if (realStock > 0) {
            productBatches = [
              {
                id: "batch-local-01",
                batchNumber: "REGULER",
                branchId: selectedBranchId,
                expiryDate: "2029-12-31",
                stock: realStock,
                buyPrice: 0
              }
            ];
          } else {
            productBatches = [];
          }
        }

        const item: Product = {
          id: lp.id,
          sku: lp.sku,
          barcode: lp.barcode || "",
          name: lp.name,
          categoryId: "cat-1",
          categoryName: "Obat Bebas & Terbatas",
          drugClass: (lp.drugClass as any) || "OTC",
          requiresPrescription: lp.drugClass === "ETHICAL" || lp.drugClass === "KERAS",
          isConsignment: Boolean(lp.isConsignment),
          manufacturer: "Generik",
          baseUnit: lp.baseUnit,
          defaultPurchaseUnit: lp.defaultPurchaseUnit || undefined,
          referenceBuyPriceBase: Number(lp.referenceBuyPriceBase || 0),
          description: lp.activeSubstance || "",
          indication: "Sesuai anjuran medis",
          dosage: lp.defaultDosage || "3x1 Sehari",
          units: (() => {
            const sellableUnits = (lp.units || []).filter((u) => u.isSellable !== false);
            const activeUnits = sellableUnits.length > 0 ? sellableUnits : lp.units || [];
            return activeUnits.map((u) => ({
              unit: u.unitName,
              multiplier: u.conversionFactor,
              buyPrice: Number(u.buyPrice || 0),
              isSellable: u.isSellable !== false,
              isPurchaseUnit: Boolean(u.isPurchaseUnit),
              prices: {
                general: Math.round(Number(u.salePriceGeneral || 0)),
                prescription: Math.round(Number(u.salePriceResep || u.salePriceGeneral || 0)),
                wholesale: Math.round(Number(u.salePriceGrosir || u.salePriceGeneral || 0)),
                delivery: Math.round(Number(u.salePriceDelivery || u.salePriceGeneral || 0)),
                member: Math.round(Number(u.salePriceMember || u.salePriceGeneral || 0))
              }
            }));
          })(),
          batches: productBatches
        };
        productMap.set(item.id, item);
        return item;
      });

      products = allCatalogProducts;
      return true;
    } catch (dexErr) {
      console.warn("[POS] Gagal load dari lokal IndexedDB:", dexErr);
      return false;
    }
  }

  async function syncFullBootstrapFromServer(force = false, targetBranchId?: string) {
    if (!networkStore.effectiveOnline) return;
    if (isSyncingCatalog && !force) return;

    const reqSeq = ++syncRequestSeq;
    const requestedBranch = targetBranchId || selectedBranchId;
    isSyncingCatalog = true;

    try {
      const res = await api.pos.getBootstrap(requestedBranch);
      if (reqSeq !== syncRequestSeq) return;

      if (res && res.success && res.data) {
        const d = res.data;
        if (d.branches && d.branches.length > 0) branches = d.branches;
        if (d.branch?.id && d.branch.id !== selectedBranchId) {
          selectedBranchId = d.branch.id;
        }
        const resolvedBranchId = d.branch?.id || requestedBranch;

        if (d.customers && d.customers.length > 0) customers = d.customers;
        if (d.cashierShifts) {
          activeShift = d.cashierShifts;
          shiftInitialCash = d.cashierShifts.initialCash || 0;
          shiftActualCash = d.cashierShifts.expectedCash || d.cashierShifts.initialCash || 0;
        } else {
          activeShift = null;
          shiftInitialCash = 0;
          shiftActualCash = 0;
        }
        if (d.locations && d.locations.length > 0) {
          branchLocations = d.locations.map((l: any) => ({ id: l.id, name: l.name }));
          const defLoc = d.locations.find((l: any) => l.isDefault) || d.locations[0];
          defaultLocationId = defLoc.id;
          selectedLocationId = defLoc.id;
        }

        if (typeof window !== "undefined") {
          if (d.products && d.products.length > 0) {
            const dexieProds = d.products.map((p: any) => ({
              id: p.id,
              sku: p.sku,
              barcode: p.barcode || null,
              name: p.name,
              activeSubstance: p.activeSubstance || null,
              dosageForm: p.dosageForm || "Tablet",
              defaultDosage: p.defaultDosage || "3x1 Sehari",
              rackLocation: p.rackLocation || "RAK-01",
              drugClass: p.drugClass,
              baseUnit: p.baseUnit,
              defaultPurchaseUnit: p.defaultPurchaseUnit || null,
              referenceBuyPriceBase: Number(p.referenceBuyPriceBase || 0),
              isConsignment: Boolean(p.isConsignment),
              isActive: p.isActive,
              units: p.units || [],
              updatedAt: new Date().toISOString()
            }));
            await localDb.products.clear();
            await localDb.products.bulkPut(dexieProds);
          }

          await localDb.batchStocks.clear();
          await localDb.branchStocks.clear();

          if (d.branchBatches && d.branchBatches.length > 0) {
            const dexieBatches = d.branchBatches.map((b: any) => ({
              id: `${b.locationId}_${b.productId}_${b.batchId}`,
              productId: b.productId,
              locationId: b.locationId,
              batchId: b.batchId,
              batchNo: b.batchNo || "BATCH-REG",
              expiredDate: b.expiredDate || "2029-12-31",
              qtyBase: Number(b.qtyBase || 0),
              buyPrice: Number(b.buyPrice || 0),
              updatedAt: new Date().toISOString()
            }));
            await localDb.batchStocks.bulkPut(dexieBatches);
          }

          if (d.branchStocks && d.branchStocks.length > 0) {
            const dexieStocks = d.branchStocks.map((s: any) => ({
              productId: s.productId,
              locationId: s.locationId,
              totalQtyBase: Number(s.totalQtyBase || 0),
              unbatchedQtyBase: Number(s.unbatchedQtyBase || 0),
              updatedAt: new Date().toISOString()
            }));
            await localDb.branchStocks.bulkPut(dexieStocks);
          }

          localStorage.setItem(POS_CACHED_BRANCH_KEY, resolvedBranchId);
          await loadLocalProducts();
        }
      }
    } catch (bootErr) {
      console.warn("[POS] Gagal bootstrap dari server:", bootErr);
    } finally {
      if (reqSeq === syncRequestSeq) {
        isSyncingCatalog = false;
      }
    }
  }

  // Fullscreen Mode Management & Keyboard Lock (Press-and-Hold Esc to Exit)
  async function lockEscapeKey() {
    if (typeof navigator !== "undefined" && "keyboard" in navigator) {
      try {
        const kb = (navigator as any).keyboard;
        if (kb && typeof kb.lock === "function") {
          await kb.lock(["Escape"]);
        }
      } catch (_) {}
    }
  }

  function unlockEscapeKey() {
    if (typeof navigator !== "undefined" && "keyboard" in navigator) {
      try {
        const kb = (navigator as any).keyboard;
        if (kb && typeof kb.unlock === "function") {
          kb.unlock();
        }
      } catch (_) {}
    }
  }

  function updateFullscreenState() {
    if (typeof document !== "undefined") {
      isFullscreen = Boolean(document.fullscreenElement);
      if (isFullscreen) {
        showPaymentPanelInWindowed = false;
        lockEscapeKey().catch(() => {});
      } else {
        unlockEscapeKey();
      }
    }
  }

  async function enterFullscreen() {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      try {
        const docEl = document.documentElement;
        if (docEl.requestFullscreen) {
          await docEl.requestFullscreen();
        } else if ((docEl as any).webkitRequestFullscreen) {
          await (docEl as any).webkitRequestFullscreen();
        } else if ((docEl as any).msRequestFullscreen) {
          await (docEl as any).msRequestFullscreen();
        }
      } catch (_) {
        // Akan diaktifkan pada interaksi pertama jika diblokir oleh kebijakan keamanan browser
      }
    }
    updateFullscreenState();
  }

  async function exitFullscreen() {
    unlockEscapeKey();
    if (typeof document === "undefined") return;
    if (document.fullscreenElement) {
      try {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if ((document as any).webkitExitFullscreen) {
          await (document as any).webkitExitFullscreen();
        } else if ((document as any).msExitFullscreen) {
          await (document as any).msExitFullscreen();
        }
      } catch (_) {}
    }
    updateFullscreenState();
  }

  function handleFirstInteractionForFullscreen() {
    if (typeof document !== "undefined" && !document.fullscreenElement) {
      enterFullscreen();
    }
  }

  async function handleBack() {
    await exitFullscreen();
    goto("/penjualan");
  }

  onMount(async () => {
    // Otomatis masuk ke mode fullscreen saat membuka POS
    enterFullscreen();
    if (typeof document !== "undefined") {
      document.addEventListener("fullscreenchange", updateFullscreenState);
      updateFullscreenState();
    }
    if (typeof window !== "undefined") {
      window.addEventListener("pointerdown", handleFirstInteractionForFullscreen, { once: true });
      window.addEventListener("keydown", handleFirstInteractionForFullscreen, { once: true });
    }

    focusSearchInput();
    loadPersistedHeldCarts();
    clockInterval = setInterval(() => {
      const now = new Date();
      liveClock = now.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      liveDate = now.toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" });
    }, 1000);

    if (authStore.user?.branchId) {
      selectedBranchId = authStore.user.branchId;
    }

    try {
      const [branchList, catList, custList, docList] = await Promise.all([
        mockApi.getBranches(),
        mockApi.getCategories(),
        mockApi.getCustomers(),
        mockApi.getDoctors()
      ]);
      if (branchList.length > 0) branches = branchList;
      categories = catList;
      customers = custList;
      doctors = docList;
    } catch (_) {}

    let hasLocal = false;
    if (typeof window !== "undefined") {
      try {
        const cachedBranchId = localStorage.getItem(POS_CACHED_BRANCH_KEY);
        const prodCount = await localDb.products.count();
        if (prodCount > 0 && cachedBranchId === selectedBranchId) {
          hasLocal = await loadLocalProducts();
        }
      } catch (e) {
        console.warn("[POS] Gagal mengecek data lokal:", e);
      }
    }

    if (networkStore.effectiveOnline) {
      api.pos.getActiveShift(selectedBranchId).then((res) => {
        if (res?.success && res.shift) {
          activeShift = res.shift;
          shiftInitialCash = res.shift.initialCash || 0;
          shiftActualCash = res.shift.expectedCash || res.shift.initialCash || 0;
        }
      }).catch(() => {});
    }

    if (!hasLocal) {
      isLoading = true;
      try {
        await syncFullBootstrapFromServer(true, selectedBranchId);
      } finally {
        isLoading = false;
        focusSearchInput();
      }
    } else if (networkStore.effectiveOnline) {
      syncFullBootstrapFromServer(false, selectedBranchId);
    }
  });

  onDestroy(() => {
    unlockEscapeKey();
    if (clockInterval) clearInterval(clockInterval);
    if (qrisTimerInterval) clearInterval(qrisTimerInterval);
    if (typeof window !== "undefined") {
      window.removeEventListener("pointerdown", handleFirstInteractionForFullscreen);
      window.removeEventListener("keydown", handleFirstInteractionForFullscreen);
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("fullscreenchange", updateFullscreenState);
      document.removeEventListener("webkitfullscreenchange", updateFullscreenState);
      document.removeEventListener("msfullscreenchange", updateFullscreenState);
      if (document.fullscreenElement) {
        exitFullscreen().catch(() => {});
      }
    }
  });

  // Stock & Unit Helpers
  function getAvailableStock(product: Product): number {
    return product.batches.reduce((sum, b) => sum + b.stock, 0);
  }

  function allocateBatches(product: Product, requiredUnits: number) {
    const candidates = [...product.batches]
      .sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime())
      .map((b) => ({
        batchId: b.id,
        batchNo: b.batchNumber,
        expiredDate: b.expiryDate,
        qtyBase: b.stock
      }));

    const result = selectFefoBatches(candidates, requiredUnits);
    const allocated = result.batches.map((b) => ({
      batchId: b.batchId,
      batchNumber: b.batchNo || "-",
      expiryDate: b.expiredDate || "-",
      quantity: b.allocatedQtyBase
    }));

    if (result.remainingRequiredBase > 0) {
      allocated.push({
        batchId: "batch-local-01",
        batchNumber: "UNBATCHED",
        expiryDate: "-",
        quantity: result.remainingRequiredBase
      });
    }

    return allocated;
  }

  // Cart Operations
  async function addToCart(product: Product, unitIndex = 0) {
    if (!activeShift) {
      alertStore.danger(
        "Shift Kasir Belum Dibuka",
        "Buka shift kasir terlebih dahulu untuk mencatat saldo kas awal dan melayani transaksi.",
        {
          actionButton: {
            label: "Buka Shift Sekarang",
            onClick: () => openShiftModal()
          }
        }
      );
      return;
    }

    productMap.set(product.id, product);
    const selectedUnitObj = product.units[unitIndex] || product.units[0];
    const unitPrice = Math.round(selectedUnitObj.prices[currentPriceTier] || selectedUnitObj.prices.general || 0);

    const availableStock = getAvailableStock(product);
    if (availableStock <= 0) {
      alertStore.danger("Stok Produk Kosong", `Produk "${product.name}" saat ini memiliki stok 0 ${product.baseUnit}.`);
      return;
    }

    const existingIndex = cart.findIndex(
      (item) => item.productId === product.id && item.selectedUnit === selectedUnitObj.unit
    );

    const requestedQty = existingIndex >= 0 ? cart[existingIndex].quantity + 1 : 1;
    const requestedQtyBase = requestedQty * selectedUnitObj.multiplier;

    if (requestedQtyBase > availableStock) {
      alertStore.danger(
        "Stok Tidak Mencukupi",
        `Permintaan untuk "${product.name}" (${requestedQty} ${selectedUnitObj.unit}) melebihi stok yang tersedia (${availableStock} ${product.baseUnit}).`
      );
      return;
    }

    const batchAllocations = allocateBatches(product, requestedQtyBase);
    const primaryBatch = batchAllocations[0];
    const isAutoResep = customerTypeDropdown === "prescription" || product.requiresPrescription;

    if (existingIndex >= 0) {
      cart[existingIndex].quantity += 1;
      cart[existingIndex].subtotal = cart[existingIndex].quantity * cart[existingIndex].unitPrice;
      cart[existingIndex].batches = batchAllocations;
    } else {
      cart.push({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        selectedUnit: selectedUnitObj.unit,
        multiplier: selectedUnitObj.multiplier,
        priceTier: currentPriceTier,
        unitPrice,
        quantity: 1,
        discountPercent: 0,
        discountAmount: 0,
        subtotal: unitPrice,
        batches: batchAllocations,
        isPrescription: isAutoResep,
        dosageInstruction: product.dosage || "3 x 1 sehari sesudah makan",
        selectedBatchNo: primaryBatch?.batchNumber || "BATCH-REG",
        selectedBatchExp: primaryBatch?.expiryDate || "12/2027",
        tuslahAmount: isAutoResep ? 1000 : 0,
        embalaseAmount: isAutoResep ? 500 : 0
      });
    }

    focusSearchInput();
  }

  function updateItemUnit(index: number, newUnitName: string) {
    const item = cart[index];
    if (!item || item.selectedUnit === newUnitName) return;

    const product = productMap.get(item.productId) || allCatalogProducts.find((p) => p.id === item.productId);
    if (!product) return;

    const unitObj = product.units.find((u) => u.unit === newUnitName) || product.units[0];
    const newUnitPrice = Math.round(unitObj.prices[currentPriceTier] || unitObj.prices.general || 0);

    const neededQtyBase = item.quantity * unitObj.multiplier;
    const availableStock = getAvailableStock(product);
    if (neededQtyBase > availableStock) {
      alertStore.danger(
        "Stok Tidak Mencukupi",
        `Satuan ${unitObj.unit} butuh ${neededQtyBase} ${product.baseUnit}, sisa stok ${availableStock} ${product.baseUnit}.`
      );
      return;
    }

    item.selectedUnit = unitObj.unit;
    item.multiplier = unitObj.multiplier;
    item.unitPrice = newUnitPrice;
    item.subtotal = item.quantity * newUnitPrice;
    item.batches = allocateBatches(product, item.quantity * unitObj.multiplier);
    item.selectedBatchNo = item.batches[0]?.batchNumber || item.selectedBatchNo;
    item.selectedBatchExp = item.batches[0]?.expiryDate || item.selectedBatchExp;
  }

  function handleToggleRsp(index: number) {
    const item = cart[index];
    if (!item) return;
    if (item.isPrescription) {
      if (!item.tuslahAmount) item.tuslahAmount = 1000;
      if (!item.embalaseAmount) item.embalaseAmount = 500;
    } else {
      item.tuslahAmount = 0;
      item.embalaseAmount = 0;
    }
  }

  // Audit Void / Nolkan Item di Keranjang (Fraud Prevention)
  function voidCartItem(index: number, reason: string = "Ditolkan di kasir") {
    const item = cart[index];
    if (!item) return;
    item.isVoided = true;
    item.originalQty = item.quantity > 0 ? item.quantity : (item.originalQty || 1);
    item.quantity = 0;
    item.subtotal = 0;
    item.discountAmount = 0;
    item.tuslahAmount = 0;
    item.embalaseAmount = 0;
    item.voidReason = reason;
    alertStore.toast(`Item "${item.name}" dinolkan. Tercatat di riwayat audit.`, "warning", "Audit Nolkan Item");
  }

  function restoreCartItem(index: number) {
    const item = cart[index];
    if (!item) return;
    const qty = item.originalQty && item.originalQty > 0 ? item.originalQty : 1;
    const product = productMap.get(item.productId) || allCatalogProducts.find((p) => p.id === item.productId);
    if (product) {
      const avail = getAvailableStock(product);
      if (qty * item.multiplier > avail) {
        alertStore.danger("Stok Tidak Cukup", `Stok tersisa: ${avail} ${product.baseUnit}`);
        return;
      }
      item.batches = allocateBatches(product, qty * item.multiplier);
    }
    item.isVoided = false;
    item.quantity = qty;
    item.subtotal = qty * item.unitPrice;
    item.voidReason = undefined;
    alertStore.toast(`Item "${item.name}" dipulihkan kembali.`, "success", "Item Dipulihkan");
  }

  function updateItemQty(index: number, val: number) {
    const item = cart[index];
    if (!item) return;
    const num = Number(val);
    if (isNaN(num) || num <= 0) {
      voidCartItem(index, "Jumlah obat diset ke 0");
      return;
    }
    const qty = num;
    const product = productMap.get(item.productId) || allCatalogProducts.find((p) => p.id === item.productId);
    if (product) {
      const avail = getAvailableStock(product);
      if (qty * item.multiplier > avail) {
        alertStore.danger("Stok Tidak Cukup", `Stok tersisa: ${avail} ${product.baseUnit}`);
        return;
      }
      item.batches = allocateBatches(product, qty * item.multiplier);
    }
    item.isVoided = false;
    item.quantity = qty;
    item.subtotal = qty * item.unitPrice;
    if (item.discountPercent > 0) {
      item.discountAmount = Math.round((item.subtotal * item.discountPercent) / 100);
    }
  }

  function updateItemDiscountPercent(index: number, val: number) {
    const item = cart[index];
    if (!item) return;
    const pct = Math.min(100, Math.max(0, Number(val) || 0));
    item.discountPercent = pct;
    item.discountAmount = Math.round((item.quantity * item.unitPrice * pct) / 100);
  }

  function updateItemDiscountAmount(index: number, val: number) {
    const item = cart[index];
    if (!item) return;
    const amt = Math.max(0, Number(val) || 0);
    item.discountAmount = amt;
    const baseTotal = item.quantity * item.unitPrice;
    item.discountPercent = baseTotal > 0 ? Math.round((amt / baseTotal) * 100) : 0;
  }

  function removeFromCart(index: number) {
    voidCartItem(index, "Baris obat dibatalkan oleh kasir");
  }

  function clearCart() {
    cart = [];
    invoiceDiscountPercent = 0;
    cashPaid = 0;
    tempoDownPayment = 0;
    prescriptionNo = "";
    patientName = "Pelanggan Umum";
    doctorName = "";
    selectedCustomerId = "cust-general";
    deliveryAddress = "";
    deliveryRecipientPhone = "";
    tempoDueDate = "";
    selectedPaymentMethod = "CASH";
    overrideNextFocus = null;
    showPaymentPanelInWindowed = false;
  }

  // Helpers for In-Place Payment Focus & F2 / Table Navigation
  function focusPaymentInput() {
    if (selectedPaymentMethod === "CASH") {
      cashPaidInputEl?.focus();
      cashPaidInputEl?.select();
    } else {
      paymentMethodSelectEl?.focus();
    }
  }

  function handleF2Action() {
    if (!isPaymentPanelVisible) {
      showPaymentPanelInWindowed = true;
      tick().then(() => {
        focusPaymentInput();
      });
      return;
    }
    handleCheckoutSubmit();
  }

  function handleCancelCart() {
    if (cart.length === 0) return;
    alertStore.confirm({
      type: "warning",
      title: "Batalkan Transaksi (F4)?",
      message: "Semua item pada tabel transaksi kasir akan dikosongkan.",
      confirmText: "Ya, Kosongkan",
      cancelText: "Kembali"
    }).then((proceed) => {
      if (proceed) {
        clearCart();
        alertStore.toast("Keranjang transaksi berhasil dikosongkan.", "info", "F4 - Batal");
        focusSearchInput();
      }
    });
  }

  // Fast Medicine Search Dropdown & Keyboard Entry
  function handleFastSearchKeydown(e: KeyboardEvent) {
    // Tombol TAB atau ArrowDown saat tidak autocomplete: Pindah dari tabel obat ke panel pembayaran bawah
    if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      showPaymentPanelInWindowed = true;
      tick().then(() => {
        focusPaymentInput();
      });
      return;
    }

    if (e.key === "ArrowDown" && (!showAutocomplete || autocompleteMatches.length === 0)) {
      e.preventDefault();
      showPaymentPanelInWindowed = true;
      tick().then(() => {
        focusPaymentInput();
      });
      return;
    }

    if (showAutocomplete && autocompleteMatches.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        selectedAutocompleteIndex = (selectedAutocompleteIndex + 1) % autocompleteMatches.length;
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        selectedAutocompleteIndex =
          (selectedAutocompleteIndex - 1 + autocompleteMatches.length) % autocompleteMatches.length;
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const chosen = autocompleteMatches[selectedAutocompleteIndex] || autocompleteMatches[0];
        if (chosen) {
          selectFastProduct(chosen);
        }
        return;
      }
    } else if (e.key === "Enter") {
      const q = fastSearchQuery.toLowerCase().trim();
      if (!q) return;
      const exact = allCatalogProducts.find(
        (p) =>
          getAvailableStock(p) > 0 &&
          ((p.barcode && p.barcode.toLowerCase() === q) || p.sku.toLowerCase() === q)
      );
      if (exact) {
        e.preventDefault();
        selectFastProduct(exact);
      } else {
        const outOfStockExact = allCatalogProducts.find(
          (p) => (p.barcode && p.barcode.toLowerCase() === q) || p.sku.toLowerCase() === q
        );
        if (outOfStockExact) {
          alertStore.warning(
            "Stok 0 di Cabang Ini",
            `Produk "${outOfStockExact.name}" ditemukan namun stoknya 0 di cabang ini.`
          );
        }
      }
    }
  }

  async function selectFastProduct(prod: Product) {
    await addToCart(prod);
    fastSearchQuery = "";
    showAutocomplete = false;
    selectedAutocompleteIndex = 0;
    tick().then(() => {
      const qtyInputs = document.querySelectorAll<HTMLInputElement>(".cart-qty-input");
      if (qtyInputs.length > 0) {
        const lastInput = qtyInputs[qtyInputs.length - 1];
        lastInput.focus();
        lastInput.select();
      }
    });
  }

  // Pending / Hold Cart (F6) & Recall (F7)
  function holdCurrentCart() {
    if (cart.length === 0) {
      alertStore.warning("Keranjang Kosong", "Tidak ada item untuk diparkir (F6).");
      return;
    }
    heldCarts.push({
      id: "HOLD-" + Date.now().toString(36).toUpperCase(),
      heldAt: new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }),
      refNo: currentInvoiceNo,
      patientName: patientName || "Pasien Umum",
      customerName: selectedCustomer?.name || "Pelanggan Umum",
      cart: [...cart],
      total: totals.grandTotal,
      customerType: currentPriceTier
    });
    persistHeldCarts();
    clearCart();
    currentInvoiceNo = generateInvoiceNo();
    alertStore.toast("Transaksi diparkir. Kasir siap melayani antrean berikutnya.", "info", "F6 - Pending");
    focusSearchInput();
  }

  function recallCart(index: number) {
    const target = heldCarts[index];
    if (!target) return;
    cart = [...target.cart];
    patientName = target.patientName;
    customerTypeDropdown = target.customerType;
    currentInvoiceNo = target.refNo;
    heldCarts.splice(index, 1);
    persistHeldCarts();
    showHeldModal = false;
    alertStore.toast(`Transaksi ${target.refNo} dimuat kembali.`, "success", "F7 - Recall");
    focusSearchInput();
  }

  // Petty Cash (F5) Save
  function handleSavePettyCash() {
    if (pettyCashAmount <= 0) {
      alertStore.warning("Nominal Tidak Valid", "Masukkan nominal kas kecil yang dikeluarkan.");
      return;
    }
    shiftPettyCashOut += pettyCashAmount;
    alertStore.toast(
      `Pengeluaran kas kecil Rp ${pettyCashAmount.toLocaleString("id-ID")} dicatat.`,
      "info",
      "F5 - Kas Keluar"
    );
    pettyCashAmount = 0;
    pettyCashReason = "";
    showPettyCashModal = false;
    focusSearchInput();
  }

  // Racikan (F9) Submit to Cart
  function handleAddRacikanToCart() {
    if (racikanIngredients.length === 0) {
      alertStore.warning("Komposisi Kosong", "Tambahkan minimal satu bahan obat racikan.");
      return;
    }

    const calculatedIngredientTotal = racikanIngredients.reduce(
      (s, ing) => s + (ing.product.units[0]?.prices[currentPriceTier] || ing.product.units[0]?.prices.general || 0) * ing.qty,
      0
    );

    const finalRacikUnitPrice = Math.round(
      calculatedIngredientTotal + Number(racikanTuslah || 0) + Number(racikanEmbalase || 0)
    );

    cart.push({
      productId: "racik-" + Date.now().toString(36),
      sku: "RCK-" + Math.floor(100 + Math.random() * 900),
      name: `${racikanName} (${racikanPackageQty} ${racikanPackageType})`,
      selectedUnit: racikanPackageType,
      multiplier: 1,
      priceTier: currentPriceTier,
      unitPrice: finalRacikUnitPrice,
      quantity: 1,
      discountPercent: 0,
      discountAmount: 0,
      subtotal: finalRacikUnitPrice,
      batches: [
        {
          batchId: "batch-racik-01",
          batchNumber: "RCK-" + new Date().toISOString().slice(2, 10).replace(/-/g, ""),
          expiryDate: new Date(Date.now() + 30 * 24 * 3600 * 1000).toLocaleDateString("id-ID"),
          quantity: 1
        }
      ],
      isPrescription: true,
      dosageInstruction: racikanInstruction,
      selectedBatchNo: "RACIK-" + racikanPackageQty,
      selectedBatchExp: "30 Hari",
      tuslahAmount: Number(racikanTuslah || 0),
      embalaseAmount: Number(racikanEmbalase || 0)
    });

    racikanIngredients = [];
    showRacikanModal = false;
    alertStore.toast("Obat racikan berhasil ditambahkan ke tabel transaksi.", "success", "F9 - Racikan");
    focusSearchInput();
  }

  // In-Place Checkout Submit (F2)
  async function handleCheckoutSubmit() {
    if (!canCheckout) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang kasir (pos:checkout).");
      return;
    }

    if (!activeShift) {
      alertStore.danger(
        "Shift Belum Dibuka",
        "Buka shift kasir terlebih dahulu untuk mencatat transaksi.",
        {
          actionButton: {
            label: "Buka Shift Sekarang",
            onClick: () => openShiftModal()
          }
        }
      );
      return;
    }

    if (cart.length === 0 || activeCartItems.length === 0) {
      alertStore.warning("Tabel Masih Kosong", "Masukkan obat terlebih dahulu atau pulihkan item yang dinolkan.");
      return;
    }

    // Validasi Khusus Berdasarkan Mode Transaksi
    if (customerTypeDropdown === "prescription") {
      if (isPrescriptionMissing) {
        prescriptionNoInputEl?.focus();
        alertStore.warning("No. Resep Wajib Diisi", "Mode Resep Dokter mewajibkan Nomor Resep.");
        return;
      }
      if (isDoctorMissing) {
        showDoctorModal = true;
        alertStore.warning("Dokter Wajib Dipilih", "Mode Resep Dokter mewajibkan Dokter Penulis Resep.");
        return;
      }
      if (isPatientMissing) {
        patientInputEl?.focus();
        alertStore.warning("Nama Pasien Wajib Diisi", "Mode Resep Dokter mewajibkan Nama Pasien.");
        return;
      }
    } else if (customerTypeDropdown === "member" || customerTypeDropdown === "wholesale") {
      if (isPatientMissing) {
        customerSelectBtnEl?.focus();
        showCustomerModal = true;
        alertStore.warning(
          "Pelanggan Wajib Dipilih",
          `Mode ${MODE_CONFIG[customerTypeDropdown].shortName} mewajibkan data pelanggan terdaftar.`
        );
        return;
      }
    } else if (customerTypeDropdown === "delivery") {
      if (isPatientMissing) {
        customerSelectBtnEl?.focus();
        showCustomerModal = true;
        alertStore.warning("Pelanggan Wajib Dipilih", "Mode Pengantaran / Delivery mewajibkan data pelanggan terdaftar.");
        return;
      }
      if (isDeliveryPhoneMissing) {
        deliveryPhoneInputEl?.focus();
        alertStore.warning("No. Telepon Penerima Wajib Diisi", "Masukkan nomor HP / WhatsApp penerima pengantaran.");
        return;
      }
      if (isDeliveryAddressMissing) {
        deliveryAddressInputEl?.focus();
        alertStore.warning("Alamat Pengantaran Wajib Diisi", "Masukkan alamat lengkap tujuan pengantaran obat.");
        return;
      }
    }

    if (selectedPaymentMethod === "CASH" && cashPaid < totals.grandTotal) {
      alertStore.warning(
        "Uang Pembayaran Kurang",
        `Tagihan: Rp ${totals.grandTotal.toLocaleString("id-ID")}, Uang Diterima: Rp ${cashPaid.toLocaleString("id-ID")}. Kurang Rp ${(totals.grandTotal - cashPaid).toLocaleString("id-ID")}.`
      );
      return;
    }

    if (selectedPaymentMethod === "QRIS" && qrisStatus !== "PAID") {
      alertStore.warning(
        "QRIS Belum Lunas",
        "Menunggu verifikasi scan perbankan atau klik 'Simulasi Berhasil'."
      );
      return;
    }

    if (selectedPaymentMethod === "TEMPO") {
      if (!selectedCustomer || selectedCustomer.id === "cust-general") {
        alertStore.warning(
          "Pilih Pelanggan",
          "Transaksi Bon / Tempo wajib memilih pelanggan terdaftar."
        );
        return;
      }
    }

    const customerTypeMap: Record<string, "UMUM" | "RESEP" | "GROSIR" | "MEMBER" | "DELIVERY"> = {
      general: "UMUM",
      prescription: "RESEP",
      wholesale: "GROSIR",
      delivery: "DELIVERY",
      member: "MEMBER"
    };

    const payload = {
      branchId: selectedBranchId,
      locationId: selectedLocationId || defaultLocationId,
      cashierShiftId: activeShift?.id || null,
      cashierId: authStore.user?.id || activeShift?.cashierId || "usr-01",
      cashierName: authStore.user?.fullName || "Kasir Utama",
      customerId: selectedCustomer?.id && selectedCustomer.id !== "cust-general" ? selectedCustomer.id : undefined,
      customerName: selectedCustomer?.name,
      customerType: customerTypeMap[currentPriceTier] || "UMUM",
      patientName: patientName || selectedCustomer?.name || "Pasien Umum",
      doctorName: doctorName || undefined,
      deliveryRecipientPhone: currentPriceTier === "delivery" ? (deliveryRecipientPhone || selectedCustomer?.phone) : undefined,
      deliveryRecipientAddress: currentPriceTier === "delivery" ? (deliveryAddress || selectedCustomer?.address) : undefined,
      deliveryAddress: currentPriceTier === "delivery" ? (deliveryAddress || selectedCustomer?.address) : undefined,
      deliveryCourier: currentPriceTier === "delivery" ? courierName : undefined,
      paymentMethod: selectedPaymentMethod,
      items: cart.map((i) => ({
        ...i,
        locationId: selectedLocationId || defaultLocationId,
        dosageRules: i.dosageInstruction || undefined,
        isVoided: Boolean(i.isVoided),
        originalQty: i.originalQty || i.quantity,
        voidReason: i.voidReason || undefined
      })),
      subtotal: totals.subtotal,
      invoiceDiscount: totals.totalDiscount,
      taxAmount: totals.taxAmount,
      tuslahAmount: totalTuslah,
      embalaseAmount: totalEmbalase,
      roundingAmount: totals.roundingDifference,
      grandTotal: totals.grandTotal,
      cashPaid:
        selectedPaymentMethod === "QRIS"
          ? totals.grandTotal
          : selectedPaymentMethod === "TEMPO"
          ? Number(tempoDownPayment || 0)
          : cashPaid,
      changeAmount: selectedPaymentMethod === "CASH" ? changeAmount : 0,
      tempoDueDate: selectedPaymentMethod === "TEMPO" ? tempoDueDate : undefined,
      downPayment: selectedPaymentMethod === "TEMPO" ? Number(tempoDownPayment || 0) : undefined
    };

    const result = await mockApi.checkoutSale(payload);
    lastCheckoutResult = result;

    const saleId = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : "01931818-" + Date.now().toString(16).padStart(12, "0");
    await networkStore.queueSale({
      id: saleId,
      invoiceNo: result.invoiceNumber,
      payload: JSON.parse(JSON.stringify(payload))
    });

    buildReceiptPreview(result);
    showReceiptModal = true;

    clearCart();
    currentInvoiceNo = generateInvoiceNo();
    await loadLocalProducts();
    focusSearchInput();
  }

  function buildReceiptPreview(res: CheckoutResult) {
    const p = res.payload;
    const lines = [
      "========================================",
      `          ${(tenantStore.current?.name || "APOTEK HAFIDZ FARMA").toUpperCase()}          `,
      `      ${selectedBranch?.name || tenantStore.current?.city || "KOTA TASIKMALAYA"}      `,
      `Telp: ${selectedBranch?.phone || tenantStore.current?.phone || "-"}`,
      `SIA: ${selectedBranch?.sia || tenantStore.current?.siaNumber || "-"}`,
      `Apoteker: ${selectedBranch?.pharmacistName || tenantStore.current?.pharmacistName || "-"}`,
      "========================================",
      `No. Faktur: ${res.invoiceNumber}`,
      `Waktu     : ${new Date(res.transactionTime).toLocaleString("id-ID")}`,
      `Kasir     : ${p.cashierName}`,
      `Mode / Tier: ${p.customerType}`,
      `Pelanggan : ${p.customerName || "Umum"}`,
      p.doctorName ? `Dokter    : dr. ${p.doctorName}` : "",
      "----------------------------------------",
      ...p.items
        .filter((i: any) => !i.isVoided && Number(i.quantity || 0) > 0)
        .map((i) => {
        const line1 = `${i.name.slice(0, 24)} (${i.selectedUnit})`;
        const line2 = `${i.quantity} x Rp ${i.unitPrice.toLocaleString("id-ID")} = Rp ${i.subtotal.toLocaleString("id-ID")}`;
        const signa = (i.dosageRules || i.dosageInstruction) ? `   Signa: ${i.dosageRules || i.dosageInstruction}` : "";
        return `${line1}\n  ${line2}${signa ? "\n" + signa : ""}`;
      }),
      "----------------------------------------",
      `Subtotal       : Rp ${p.subtotal.toLocaleString("id-ID")}`,
      p.invoiceDiscount > 0 ? `Diskon Faktur  : -Rp ${p.invoiceDiscount.toLocaleString("id-ID")}` : "",
      (p.tuslahAmount || 0) > 0 ? `Tuslah (Jasa)  : Rp ${(p.tuslahAmount || 0).toLocaleString("id-ID")}` : "",
      (p.embalaseAmount || 0) > 0 ? `Embalase       : Rp ${(p.embalaseAmount || 0).toLocaleString("id-ID")}` : "",
      p.taxAmount > 0 ? `PPN (11%)      : Rp ${p.taxAmount.toLocaleString("id-ID")}` : "",
      p.roundingAmount !== 0 ? `Pembulatan     : Rp ${p.roundingAmount.toLocaleString("id-ID")}` : "",
      "----------------------------------------",
      `TOTAL AKHIR    : Rp ${p.grandTotal.toLocaleString("id-ID")}`,
      ...(p.paymentMethod === "TEMPO"
        ? [
            `METODE         : BON / TEMPO (PIUTANG)`,
            `Uang Muka (DP) : Rp ${(p.cashPaid || 0).toLocaleString("id-ID")}`,
            `Sisa Piutang   : Rp ${Math.max(0, p.grandTotal - (p.cashPaid || 0)).toLocaleString("id-ID")}`
          ]
        : [
            `Pembayaran     : Rp ${p.cashPaid.toLocaleString("id-ID")} (${p.paymentMethod})`,
            `Kembalian      : Rp ${p.changeAmount.toLocaleString("id-ID")}`
          ]),
      "========================================",
      "    Terima kasih atas kunjungan Anda    ",
      "         Semoga Lekas Sembuh            ",
      "========================================"
    ].filter(Boolean);

    receiptTextPreview = lines.join("\n");
  }

  let activeThermalReceipt = $derived<ThermalReceiptData | null>(
    showReceiptModal && lastCheckoutResult
      ? mapCheckoutToThermalReceipt(lastCheckoutResult, selectedBranch)
      : null
  );

  async function handlePrintThermalReceipt() {
    await triggerThermalPrint();
    showReceiptModal = false;
    focusSearchInput();
  }

  // Keyboard Shortcuts (F1 - F12 & Alt+1..5)
  function handlePosKeydown(e: KeyboardEvent) {
    if (isTerminalLocked) {
      if (e.key >= "0" && e.key <= "9") {
        e.preventDefault();
        e.stopPropagation();
        enterPinDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        e.stopPropagation();
        deletePinLast();
      } else if (e.key === "Escape" || e.key === "Delete") {
        e.preventDefault();
        e.stopPropagation();
        clearPin();
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (pinInput.length > 0) verifyPin();
      }
      return;
    }

    // Modal Keyboard Navigation & Control (Arrow keys navigate, Enter confirms, Esc exits)
    if (showShortcutModal) {
      if (e.key === "Escape" || e.key === "Enter") {
        e.preventDefault(); e.stopPropagation();
        showShortcutModal = false;
        focusSearchInput();
        return;
      }
      return;
    }

    if (showBranchModal) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        showBranchModal = false;
        focusSearchInput();
        return;
      }
      if (filteredBranches.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault(); e.stopPropagation();
          selectedBranchIndex = (selectedBranchIndex + 1) % filteredBranches.length;
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault(); e.stopPropagation();
          selectedBranchIndex = (selectedBranchIndex - 1 + filteredBranches.length) % filteredBranches.length;
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault(); e.stopPropagation();
          const target = filteredBranches[selectedBranchIndex];
          if (target) {
            showBranchModal = false;
            if (target.id !== selectedBranchId) {
              handleBranchSwitch(target.id);
            }
            focusSearchInput();
          }
          return;
        }
      }
      return;
    }

    if (showCustomerModal) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        handleDismissCustomerModal();
        return;
      }
      if (filteredCustomers.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault(); e.stopPropagation();
          selectedCustomerIndex = (selectedCustomerIndex + 1) % filteredCustomers.length;
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault(); e.stopPropagation();
          selectedCustomerIndex = (selectedCustomerIndex - 1 + filteredCustomers.length) % filteredCustomers.length;
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault(); e.stopPropagation();
          const cust = filteredCustomers[selectedCustomerIndex];
          if (cust) {
            handleSelectCustomer(cust);
          }
          return;
        }
      }
      return;
    }

    if (showDoctorModal) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        handleDismissDoctorModal();
        return;
      }
      if (filteredDoctors.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault(); e.stopPropagation();
          selectedDoctorIndex = (selectedDoctorIndex + 1) % filteredDoctors.length;
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault(); e.stopPropagation();
          selectedDoctorIndex = (selectedDoctorIndex - 1 + filteredDoctors.length) % filteredDoctors.length;
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault(); e.stopPropagation();
          const doc = filteredDoctors[selectedDoctorIndex];
          if (doc) {
            handleSelectDoctor(doc);
          }
          return;
        }
      }
      return;
    }

    if (showHeldModal) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        showHeldModal = false;
        focusSearchInput();
        return;
      }
      if (filteredHeldCarts.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault(); e.stopPropagation();
          selectedHeldIndex = (selectedHeldIndex + 1) % filteredHeldCarts.length;
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault(); e.stopPropagation();
          selectedHeldIndex = (selectedHeldIndex - 1 + filteredHeldCarts.length) % filteredHeldCarts.length;
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault(); e.stopPropagation();
          const target = filteredHeldCarts[selectedHeldIndex];
          if (target) {
            const originalIdx = heldCarts.indexOf(target);
            if (originalIdx >= 0) recallCart(originalIdx);
          }
          return;
        }
      }
      return;
    }

    if (showPriceCheckModal) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        showPriceCheckModal = false;
        focusSearchInput();
        return;
      }
      if (e.key === "PageDown") {
        e.preventDefault(); e.stopPropagation();
        nextPriceCheckPage();
        return;
      }
      if (e.key === "PageUp") {
        e.preventDefault(); e.stopPropagation();
        prevPriceCheckPage();
        return;
      }
      if (priceCheckPagedProducts.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault(); e.stopPropagation();
          if (selectedPriceCheckIndex + 3 < priceCheckPagedProducts.length) {
            selectedPriceCheckIndex += 3;
          } else if (priceCheckPage < priceCheckTotalPages) {
            nextPriceCheckPage();
            selectedPriceCheckIndex = Math.min(selectedPriceCheckIndex % 3, priceCheckPagedProducts.length - 1);
          }
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault(); e.stopPropagation();
          if (selectedPriceCheckIndex - 3 >= 0) {
            selectedPriceCheckIndex -= 3;
          } else if (priceCheckPage > 1) {
            prevPriceCheckPage();
            selectedPriceCheckIndex = Math.min(selectedPriceCheckIndex + 21, priceCheckPagedProducts.length - 1);
          }
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault(); e.stopPropagation();
          if (selectedPriceCheckIndex + 1 < priceCheckPagedProducts.length) {
            selectedPriceCheckIndex += 1;
          } else if (priceCheckPage < priceCheckTotalPages) {
            nextPriceCheckPage();
            selectedPriceCheckIndex = 0;
          }
          return;
        }
        if (e.key === "ArrowLeft") {
          e.preventDefault(); e.stopPropagation();
          if (selectedPriceCheckIndex > 0) {
            selectedPriceCheckIndex -= 1;
          } else if (priceCheckPage > 1) {
            prevPriceCheckPage();
            selectedPriceCheckIndex = priceCheckPagedProducts.length - 1;
          }
          return;
        }
        if (e.key === "Enter") {
          e.preventDefault(); e.stopPropagation();
          const target = priceCheckPagedProducts[selectedPriceCheckIndex];
          if (target && getAvailableStock(target) > 0) {
            selectFromPriceCheck(target);
          }
          return;
        }
      }
      return;
    }

    if (showReceiptModal && lastCheckoutResult) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        showReceiptModal = false;
        focusSearchInput();
        return;
      }
      const totalBtns = hasExtraReceiptBtn ? 3 : 2;

      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault(); e.stopPropagation();
        receiptModalBtnIndex = (receiptModalBtnIndex + 1) % totalBtns;
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault(); e.stopPropagation();
        receiptModalBtnIndex = (receiptModalBtnIndex - 1 + totalBtns) % totalBtns;
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault(); e.stopPropagation();
        if (receiptModalBtnIndex === 0) {
          handlePrintThermalReceipt();
        } else if (receiptModalBtnIndex === 1 && hasExtraReceiptBtn) {
          if (lastCheckoutResult.payload.customerType === "RESEP") showEtiketModal = true;
          else if (lastCheckoutResult.payload.customerType === "DELIVERY") showDeliverySlipModal = true;
          else if (lastCheckoutResult.payload.customerType === "GROSIR") showB2bInvoiceModal = true;
        } else {
          showReceiptModal = false;
          focusSearchInput();
        }
        return;
      }
      return;
    }

    if (showEtiketModal && lastCheckoutResult) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        showEtiketModal = false;
        return;
      }
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault(); e.stopPropagation();
        etiketModalBtnIndex = etiketModalBtnIndex === 0 ? 1 : 0;
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault(); e.stopPropagation();
        if (etiketModalBtnIndex === 0) {
          alertStore.toast("Etiket obat berhasil dikirim ke printer label.", "success", "Cetak Etiket");
        }
        showEtiketModal = false;
        return;
      }
      return;
    }

    if (showDeliverySlipModal && lastCheckoutResult) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        showDeliverySlipModal = false;
        return;
      }
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault(); e.stopPropagation();
        deliverySlipBtnIndex = deliverySlipBtnIndex === 0 ? 1 : 0;
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault(); e.stopPropagation();
        if (deliverySlipBtnIndex === 0) {
          alertStore.toast("Surat jalan dicetak.", "success", "Cetak");
        }
        showDeliverySlipModal = false;
        return;
      }
      return;
    }

    if (showB2bInvoiceModal && lastCheckoutResult) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        showB2bInvoiceModal = false;
        return;
      }
      if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault(); e.stopPropagation();
        b2bInvoiceBtnIndex = b2bInvoiceBtnIndex === 0 ? 1 : 0;
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault(); e.stopPropagation();
        if (b2bInvoiceBtnIndex === 0) {
          alertStore.toast("Faktur niaga B2B berhasil dicetak.", "success", "Cetak Faktur");
        }
        showB2bInvoiceModal = false;
        return;
      }
      return;
    }

    if (isShiftModalOpen) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        isShiftModalOpen = false;
        focusSearchInput();
        return;
      }
      const activeEl = typeof document !== "undefined" ? document.activeElement : null;
      const isInput = activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "SELECT");
      if (!isInput && (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowUp")) {
        e.preventDefault(); e.stopPropagation();
        shiftModalBtnIndex = shiftModalBtnIndex === 0 ? 1 : 0;
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault(); e.stopPropagation();
        if (shiftModalBtnIndex === 1) {
          if (!activeShift) {
            handleOpenShift();
          } else {
            handleCloseShift();
          }
        } else {
          isShiftModalOpen = false;
          focusSearchInput();
        }
        return;
      }
      return;
    }

    if (showPettyCashModal) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        showPettyCashModal = false;
        focusSearchInput();
        return;
      }
      const activeEl = typeof document !== "undefined" ? document.activeElement : null;
      const isInput = activeEl && activeEl.tagName === "INPUT";
      if (!isInput && (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowUp")) {
        e.preventDefault(); e.stopPropagation();
        pettyCashBtnIndex = pettyCashBtnIndex === 0 ? 1 : 0;
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault(); e.stopPropagation();
        if (pettyCashBtnIndex === 1) {
          handleSavePettyCash();
        } else {
          showPettyCashModal = false;
          focusSearchInput();
        }
        return;
      }
      return;
    }

    if (showRacikanModal) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        showRacikanModal = false;
        focusSearchInput();
        return;
      }
      const activeEl = typeof document !== "undefined" ? document.activeElement : null;
      const isInput = activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "SELECT");
      if (!isInput && (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowUp")) {
        e.preventDefault(); e.stopPropagation();
        racikanBtnIndex = racikanBtnIndex === 0 ? 1 : 0;
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault(); e.stopPropagation();
        if (racikanBtnIndex === 1) {
          handleAddRacikanToCart();
        } else {
          showRacikanModal = false;
          focusSearchInput();
        }
        return;
      }
      return;
    }

    // Alt key alone: Show / Toggle Mode Selector Bar
    if (e.key === "Alt") {
      e.preventDefault();
      if (!isAltDown) {
        isAltDown = true;
        altPressStartTime = Date.now();
        showModeBar = !showModeBar;
      }
      return;
    }

    // Alt + 1..5: Fast Transaction Mode Switching
    if (e.altKey) {
      if (e.key === "1") { e.preventDefault(); handlePriceTierChange("general"); return; }
      if (e.key === "2") { e.preventDefault(); handlePriceTierChange("prescription"); return; }
      if (e.key === "3") { e.preventDefault(); handlePriceTierChange("member"); return; }
      if (e.key === "4") { e.preventDefault(); handlePriceTierChange("wholesale"); return; }
      if (e.key === "5") { e.preventDefault(); handlePriceTierChange("delivery"); return; }
    }

    if (e.key === "F1") {
      e.preventDefault();
      e.stopPropagation();
      showShortcutModal = !showShortcutModal;
      return;
    }

    if (e.key === "F2") {
      e.preventDefault();
      e.stopPropagation();
      handleF2Action();
      return;
    }

    if (e.key === "F3") {
      e.preventDefault();
      e.stopPropagation();
      showPriceCheckModal = !showPriceCheckModal;
      if (!showPriceCheckModal) {
        focusSearchInput();
      }
      return;
    }

    if (e.key === "F4") {
      e.preventDefault();
      e.stopPropagation();
      handleCancelCart();
      return;
    }

    if (e.key === "F5") {
      e.preventDefault();
      e.stopPropagation();
      showPettyCashModal = true;
      return;
    }

    if (e.key === "F6") {
      e.preventDefault();
      e.stopPropagation();
      holdCurrentCart();
      return;
    }

    if (e.key === "F7") {
      e.preventDefault();
      e.stopPropagation();
      showHeldModal = true;
      return;
    }

    if (e.key === "F8") {
      e.preventDefault();
      e.stopPropagation();
      showCustomerModal = true;
      return;
    }

    if (e.key === "F9") {
      e.preventDefault();
      e.stopPropagation();
      showRacikanModal = true;
      return;
    }

    if (e.key === "F10") {
      e.preventDefault();
      e.stopPropagation();
      openShiftModal();
      return;
    }

    if (e.key === "F11") {
      e.preventDefault();
      e.stopPropagation();
      goto("/penjualan/retur");
      return;
    }

    if (e.key === "F12") {
      e.preventDefault();
      e.stopPropagation();
      lockTerminal();
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      if (showModeBar) { showModeBar = false; focusSearchInput(); return; }
      if (showBranchModal) { showBranchModal = false; focusSearchInput(); return; }
      if (showPriceCheckModal) { showPriceCheckModal = false; focusSearchInput(); return; }
      if (showShortcutModal) { showShortcutModal = false; focusSearchInput(); return; }
      if (showReceiptModal) { showReceiptModal = false; focusSearchInput(); return; }
      if (showEtiketModal) { showEtiketModal = false; focusSearchInput(); return; }
      if (showDeliverySlipModal) { showDeliverySlipModal = false; focusSearchInput(); return; }
      if (showB2bInvoiceModal) { showB2bInvoiceModal = false; focusSearchInput(); return; }
      if (isShiftModalOpen) { isShiftModalOpen = false; focusSearchInput(); return; }
      if (showHeldModal) { showHeldModal = false; focusSearchInput(); return; }
      if (showPettyCashModal) { showPettyCashModal = false; focusSearchInput(); return; }
      if (showRacikanModal) { showRacikanModal = false; focusSearchInput(); return; }
      if (showCustomerModal) { handleDismissCustomerModal(); return; }
      if (showDoctorModal) { handleDismissDoctorModal(); return; }
      if (!isFullscreen && showPaymentPanelInWindowed) {
        showPaymentPanelInWindowed = false;
        focusSearchInput();
        return;
      }
      if (fastSearchQuery) { fastSearchQuery = ""; showAutocomplete = false; focusSearchInput(); return; }
    }
  }

  function handlePosKeyup(e: KeyboardEvent) {
    if (e.key === "Alt") {
      isAltDown = false;
      const duration = Date.now() - altPressStartTime;
      // Jika tombol Alt ditahan > 350ms, sembunyikan bar saat dilepas
      if (duration > 350 && showModeBar) {
        showModeBar = false;
      }
    }
  }

  // Shift Modal Handlers
  async function openShiftModal() {
    if (!activeShift && !canOpenShift) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang untuk membuka shift kasir.");
      return;
    }
    if (activeShift && !canCloseShift) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang untuk menutup shift kasir.");
      return;
    }
    isShiftModalOpen = true;

    if (!activeShift) {
      const currentHour = new Date().getHours();
      if (currentHour >= 6 && currentHour < 14) selectedShiftValue = "1";
      else if (currentHour >= 14 && currentHour < 21) selectedShiftValue = "2";
      else selectedShiftValue = "3";
    }

    if (networkStore.effectiveOnline) {
      try {
        const res = await api.pos.getActiveShift(selectedBranchId);
        if (res?.success && res.shift) {
          activeShift = res.shift;
          shiftInitialCash = Number(res.shift.initialCash || 0);
          shiftCashSales = Number(res.shift.cashSales || res.shift.currentCashSales || 0);
          shiftQrisSales = Number(res.shift.qrisSales || res.shift.currentNonCashSales || 0);
          shiftCashRefunds = Number(res.shift.currentCashRefunds ?? res.shift.cashRefunds ?? 0);
          shiftPettyCashOut = Number(res.shift.pettyCashOut || 0);
          shiftPettyCashIn = Number(res.shift.pettyCashIn || 0);
          shiftActualCash = Number(res.shift.expectedCash ?? (shiftInitialCash + shiftCashSales - shiftCashRefunds + shiftPettyCashIn - shiftPettyCashOut));
        }
      } catch (err) {
        console.warn("[POS] Gagal memuat rekap shift kasir dari API:", err);
      }
    }
  }

  async function handleOpenShift() {
    try {
      const selectedTemplate = SHIFT_TEMPLATES.find((t) => t.value === selectedShiftValue);
      const shiftNumber = selectedTemplate?.shiftNumber || 1;
      const shiftTag =
        selectedTemplate?.value === "custom" && customShiftLabel.trim()
          ? customShiftLabel.trim()
          : selectedTemplate?.label || `Shift ${shiftNumber}`;
      const combinedNotes = shiftNotes.trim() ? `[${shiftTag}] ${shiftNotes.trim()}` : `[${shiftTag}]`;

      if (networkStore.effectiveOnline) {
        const res = await api.pos.openShift({
          branchId: selectedBranchId,
          initialCash: shiftInitialCash,
          shiftNumber,
          notes: combinedNotes
        });
        if (res?.success && res.shift) {
          activeShift = res.shift;
        } else {
          activeShift = await mockApi.openShift(selectedBranchId, shiftInitialCash, shiftNumber, combinedNotes);
        }
      } else {
        activeShift = await mockApi.openShift(selectedBranchId, shiftInitialCash, shiftNumber, combinedNotes);
      }

      shiftClosureSuccess = `${shiftTag} berhasil dibuka!`;
      setTimeout(() => {
        shiftClosureSuccess = "";
        isShiftModalOpen = false;
        focusSearchInput();
      }, 1200);
    } catch (e) {
      console.warn("Failed to open shift:", e);
    }
  }

  async function handleCloseShift() {
    if (activeShift?.id) {
      try {
        if (networkStore.effectiveOnline) {
          await api.pos.closeShift(activeShift.id, {
            actualCash: shiftActualCash,
            notes: shiftNotes
          });
        }
        await mockApi.closeShift(activeShift.id, shiftActualCash, shiftNotes);
        activeShift = null;
      } catch (e) {
        console.warn("Failed to close shift:", e);
      }
    }
    shiftClosureSuccess = "Shift kasir ditutup & Berita Acara dicetak!";
    setTimeout(() => {
      shiftClosureSuccess = "";
      isShiftModalOpen = false;
      focusSearchInput();
    }, 1500);
  }
</script>

<svelte:head>
  <title>Kasir POS &bull; {tenantStore.current.name || "Apotek Hafidz Farma"}</title>
</svelte:head>

<svelte:window
  onkeydown={handlePosKeydown}
  onkeyup={handlePosKeyup}
  onblur={() => {
    isAltDown = false;
  }}
/>

<!-- 1. BLOKIR RESOLUSI LAYAR KECIL (< LG / < 1024px) -->
<div class="pos-screen-blocker print:!hidden fixed inset-0 z-[9999] bg-[#091b42] flex flex-col items-center justify-center p-6 text-center lg:hidden overflow-y-auto">
  <div class="max-w-md w-full bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-2xl space-y-4">
    <div class="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto text-amber-600">
      <Monitor class="w-8 h-8" />
    </div>
    <h2 class="text-base font-black text-slate-900 leading-snug">
      Terminal Kasir POS Memerlukan Layar PC / Tablet Landscape (&ge; 1024px)
    </h2>
    <p class="text-xs text-slate-600 leading-relaxed">
      Sistem antarmuka kasir farmasi didesain dengan format tabel multi-kolom berkecepatan tinggi sesuai standar operasional apotek.
    </p>
    <div class="pt-2">
      <button
        type="button"
        onclick={handleBack}
        class="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0c2e7a] hover:bg-[#091b42] text-white text-xs font-bold shadow-md transition-all cursor-pointer"
      >
        <ArrowLeft class="w-4 h-4" />
        <span>Kembali ke Penjualan</span>
      </button>
    </div>
  </div>
</div>

<!-- 2. MAIN POS HIGH-DENSITY INTERFACE (>= 1024px) -->
<div class="pos-main-screen print:!hidden hidden lg:flex h-screen w-screen p-2.5 sm:p-3 bg-[#f0f4f9] flex-col overflow-hidden space-y-2 text-slate-800">
  <!-- TOP APP HEADER -->
  <header class="bg-white rounded-xl px-3.5 py-1.5 border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3 flex-shrink-0">
    <!-- Left: Identity & Back Button -->
    <div class="flex items-center gap-2">
      <button
        type="button"
        onclick={handleBack}
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-all shadow-2xs cursor-pointer"
        title="Kembali ke Penjualan (Keluar Layar Penuh)"
      >
        <ArrowLeft class="w-4 h-4 text-[#1d63d8]" />
        <span>Kembali</span>
      </button>

      <div class="h-5 w-px bg-slate-200"></div>

      <!-- Header Text: Current Branch Data (Code, Name, Address) -->
      <div class="flex items-center gap-2.5">
        {#if authStore.canSelectBranch}
          <button
            type="button"
            onclick={() => {
              branchSearchQuery = "";
              showBranchModal = true;
            }}
            class="h-8 px-2 rounded-lg bg-[#0c2e7a] hover:bg-[#1d63d8] active:scale-95 text-white flex items-center justify-center font-black text-xs sm:text-sm shadow-2xs transition-all cursor-pointer group relative border border-blue-900/40"
            title="Klik untuk memilih / ganti cabang aktif ({branches.length} cabang)"
          >
            <span>{selectedBranch?.code || tenantStore.current?.code || "HF"}</span>
          </button>
        {:else}
          <div
            class="h-8 px-2 rounded-lg bg-[#0c2e7a] text-white flex items-center justify-center font-black text-xs sm:text-sm shadow-2xs"
            title="Cabang Penugasan: {selectedBranch?.name || 'Cabang Utama'}"
          >
            {selectedBranch?.code || tenantStore.current?.code || "HF"}
          </div>
        {/if}
        <div>
          <div class="flex items-center gap-2">
            <h1 class="text-xs sm:text-sm font-black text-[#091b42] leading-tight">
              {selectedBranch?.name || tenantStore.current?.name || "Apotek Hafidz Farma"}
            </h1>
            <span class="text-[9px] font-bold px-1.5 py-0.2 rounded bg-blue-50 text-[#1d63d8] border border-blue-200">
              Terminal Kasir POS
            </span>
          </div>
          <div class="text-[10px] text-slate-500 font-medium">
            {selectedBranch?.address || tenantStore.current?.address || "Indihiang Tasikmalaya"}
          </div>
        </div>
      </div>
    </div>

    <!-- Right Controls: Ganti Cabang, Buka/Tutup Sif, Update Master, Sinkron Offline, Online/Offline, Lock Terminal -->
    <div class="flex items-center gap-2 text-xs">
      <!-- 1. Buka Tutup Sif Kasir (Clickable) -->
      <button
        type="button"
        onclick={openShiftModal}
        class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-all {activeShift ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700' : 'bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-800 animate-pulse'}"
        title="Klik untuk membuka atau menutup / rekonsiliasi shift kasir (F10)"
      >
        <Clock class="w-3.5 h-3.5 {activeShift ? 'text-slate-500' : 'text-amber-600'}" />
        <span class="text-[11px]">
          {authStore.user?.fullName || activeShift?.cashierName || "Kasir"}
          {#if activeShift}
            <strong class="text-[#0c2e7a]">({activeShift.shiftName || "Shift Pagi"})</strong>
          {:else}
            <strong class="text-amber-700 font-bold">(Belum Buka Shift)</strong>
          {/if}
        </span>
      </button>

      <!-- 2. Network / Offline Simulator Toggle -->
      <button
        type="button"
        onclick={() => networkStore.toggleOfflineSimulation()}
        class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-all {!networkStore.effectiveOnline ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-emerald-50 text-emerald-800 border-emerald-300'}"
        title="Simulasi Mode Offline (Dexie.js) / Cloud Online"
      >
        {#if !networkStore.effectiveOnline}
          <WifiOff class="w-3.5 h-3.5 text-amber-600" />
          <span>Offline</span>
        {:else}
          <Wifi class="w-3.5 h-3.5 text-emerald-600" />
          <span>Online</span>
        {/if}
      </button>

      <!-- 3. Update Master Katalog dari Server Cloud -->
      {#if networkStore.effectiveOnline}
        <button
          type="button"
          onclick={async () => {
            await syncFullBootstrapFromServer(true);
            alertStore.toast("Katalog & saldo stok berhasil disinkronkan dengan server cloud.", "success", "Update Berhasil");
          }}
          disabled={isSyncingCatalog}
          class="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-white text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer"
          title="Tarik pembaruan master obat terbaru dari server cloud"
        >
          <RefreshCw class="w-3.5 h-3.5 text-slate-500 {isSyncingCatalog ? 'animate-spin text-[#1d63d8]' : ''}" />
          <span>{isSyncingCatalog ? 'Updating...' : 'Update'}</span>
        </button>
      {/if}

      <!-- 4. Indikator Antrean Offline Sync -->
      {#if networkStore.pendingCount > 0 || networkStore.isSyncing}
        <button
          type="button"
          onclick={handleManualSync}
          disabled={networkStore.isSyncing}
          class="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-blue-50 text-[#1d63d8] border border-blue-200 hover:bg-blue-100 transition-colors animate-pulse"
          title="Klik untuk sinkronisasi transaksi offline ke server"
        >
          <RefreshCw class="w-3.5 h-3.5 {networkStore.isSyncing ? 'animate-spin' : ''}" />
          <span>Sinkron ({networkStore.pendingCount})</span>
        </button>
      {/if}

      <!-- 5. Layar Penuh -->
      <button
        type="button"
        onclick={() => (isFullscreen ? exitFullscreen() : enterFullscreen())}
        class="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
        title={isFullscreen ? "Keluar Layar Penuh (Klik / Tahan Esc)" : "Masuk Layar Penuh (Fullscreen)"}
      >
        {#if isFullscreen}
          <Minimize2 class="w-3.5 h-3.5" />
        {:else}
          <Maximize2 class="w-3.5 h-3.5 text-blue-600 border-blue-600" />
        {/if}
      </button>

      <!-- 6. Kunci Terminal Kasir (F12) -->
      <button
        type="button"
        onclick={lockTerminal}
        class="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
        title="Kunci Layar Terminal Kasir (PIN Quick Lock - F12)"
      >
        <Lock class="w-3.5 h-3.5" />
      </button>
    </div>
  </header>

  <!-- DYNAMIC TRANSACTION MODE SELECTOR BAR (5 CHIPS BERBEDA) - Tampil saat tekan Alt -->
  {#if showModeBar}
    <div
      class="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-slate-200/90 shadow-2xs overflow-x-auto text-xs flex-shrink-0 animate-fadeIn"
    >
      <div class="flex items-center gap-1 p-2 shrink-0 text-[11px] font-bold text-slate-500">
        <Tag class="w-3.5 h-3.5 text-slate-400" />
        <span>Kategori Transaksi:</span>
      </div>

      {#each (['general', 'prescription', 'member', 'wholesale', 'delivery'] as PriceTier[]) as tier, tIdx}
        {@const cfg = MODE_CONFIG[tier]}
        <button
          type="button"
          onclick={() => {
            handlePriceTierChange(tier);
            showModeBar = false;
          }}
          class="px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer {customerTypeDropdown === tier ? `${cfg.badgeBg} ${cfg.borderActive} shadow-xs font-black` : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}"
          title={cfg.hint}
        >
          <span>{cfg.badge}</span>
          <kbd class="text-[9px] font-mono px-1 rounded bg-white/90 border border-slate-300 text-slate-500">Alt+{tIdx + 1}</kbd>
        </button>
      {/each}

      <!-- Mode Specific Active Hint & Close Button -->
      <div class="ml-auto pr-2 text-[10px] text-slate-400 hidden xl:flex items-center gap-2 italic">
        <span>{MODE_CONFIG[customerTypeDropdown].hint}</span>
        <button
          type="button"
          onclick={() => (showModeBar = false)}
          class="text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer not-italic hover:bg-slate-100"
          title="Tutup (Alt / Esc)"
        >
          <X class="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  {/if}

  <!-- METADATA INFORMATION & HIGH-CONTRAST DIGITAL LED DISPLAY -->
  <div class="bg-white rounded-xl p-3 border border-slate-200/90 shadow-2xs flex-shrink-0 grid grid-cols-12 gap-3 items-stretch {MODE_CONFIG[customerTypeDropdown].borderActive}">
    <!-- Col 1: Left Form Fields (Nomor Ref, Tanggal, No. Resep & Dokter, Pasien) -->
    <div class="col-span-12 md:col-span-6 space-y-1.5 text-xs border-r pr-5">
      <div class="grid grid-cols-12 gap-2 items-center">
        <label for="pos-ref-no" class="col-span-3 text-[11px] font-bold text-slate-600">Nomor Ref:</label>
        <div class="col-span-9 flex items-center gap-1.5">
          <input
            id="pos-ref-no"
            type="text"
            readonly
            value={currentInvoiceNo}
            class="flex-1 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-xs font-mono font-bold text-slate-800"
          />
          <button
            type="button"
            onclick={() => (showModeBar = !showModeBar)}
            class="px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer hover:opacity-80 active:scale-95 transition-all flex items-center gap-1 {MODE_CONFIG[customerTypeDropdown].badgeBg}"
            title="Klik atau tekan Alt untuk menampilkan pilihan mode transaksi (Alt+1..5)"
          >
            <span>{MODE_CONFIG[customerTypeDropdown].shortName.toUpperCase()}</span>
            <kbd class="text-[8px] opacity-70 font-mono px-1 rounded bg-black/10">Alt</kbd>
          </button>
        </div>
      </div>

      <div class="grid grid-cols-12 gap-2 items-center">
        <label for="pos-live-date" class="col-span-3 text-[11px] font-bold text-slate-600">Waktu:</label>
        <div class="col-span-9 flex items-center gap-1.5">
          <input
            id="pos-live-date"
            type="text"
            readonly
            value={liveDate}
            class="w-32 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 text-xs font-semibold text-slate-700"
          />
          <select
          id="pos-select-location"
          bind:value={selectedLocationId}
          class="w-full bg-white border border-slate-200 rounded-md px-2 py-1 text-xs font-semibold text-slate-800 focus:border-[#1d63d8] focus:outline-none"
        >
          {#each branchLocations as loc}
            <option value={loc.id}>{loc.name}</option>
          {/each}
        </select>
        </div>
      </div>

      <!-- No. Resep & Dokter Lookup (Highlighted saat Mode RESEP) -->
      <div class="grid grid-cols-12 gap-2 items-center">
        <label for="pos-prescription-no" class="col-span-3 text-[11px] font-bold text-slate-600">
          No. Resep/Dr:
        </label>
        <div class="col-span-9 flex items-center gap-1.5">
          <input
            id="pos-prescription-no"
            bind:this={prescriptionNoInputEl}
            type="text"
            bind:value={prescriptionNo}
            placeholder={customerTypeDropdown === "prescription" ? "No. Resep (Wajib)..." : "No. Resep..."}
            class="w-32 rounded-md px-2 py-1 text-xs text-slate-800 focus:outline-none transition-all {isPrescriptionMissing
              ? 'border-2 border-red-500 bg-red-50 text-red-900 font-bold placeholder:text-red-400 ring-1 ring-red-400'
              : customerTypeDropdown === 'prescription'
                ? 'border border-blue-400 font-bold bg-blue-50/30'
                : 'border border-slate-200 bg-white'}"
          />
          <button
            type="button"
            bind:this={doctorSelectBtnEl}
            onclick={() => (showDoctorModal = true)}
            class="flex-1 px-2 py-1 rounded-md border text-xs font-semibold flex items-center justify-between transition-colors {isDoctorMissing
              ? 'border-2 border-red-500 bg-red-50 hover:bg-red-100 text-red-700 ring-1 ring-red-400 font-bold'
              : customerTypeDropdown === 'prescription'
                ? 'bg-blue-50 hover:bg-blue-100 border-blue-300 text-blue-900'
                : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'}"
            title="Pilih Dokter Penulis Resep"
          >
            <span class="truncate">{doctorName ? `dr. ${doctorName}` : "-- Pilih Dokter --"}</span>
            <Stethoscope class="w-3.5 h-3.5 {isDoctorMissing ? 'text-red-600' : 'text-blue-600'} shrink-0 ml-1" />
          </button>
        </div>
      </div>

      <!-- Pasien Lookup (Highlighted saat Mode MEMBER / RESEP / GROSIR) -->
      <div class="grid grid-cols-12 gap-2 items-center">
        <label for="pos-patient-input" class="col-span-3 text-[11px] font-bold text-slate-600">
          {customerTypeDropdown === "wholesale" ? "Faskes / Instansi:" : "Nama Pasien:"}
        </label>
        <div class="col-span-9 flex items-center gap-1.5">
          <input
            id="pos-patient-input"
            bind:this={patientInputEl}
            type="text"
            bind:value={patientName}
            placeholder={customerTypeDropdown === "prescription" ? "Nama Pasien (Wajib)..." : customerTypeDropdown === "wholesale" ? "Faskes / Instansi..." : "Nama Pasien..."}
            class="flex-1 rounded-md px-2 py-1 text-xs font-bold text-slate-800 focus:outline-none transition-all {isPatientMissing
              ? 'border-2 border-red-500 bg-red-50 text-red-900 placeholder:text-red-400 ring-1 ring-red-400'
              : 'border border-slate-200 bg-white focus:border-[#1d63d8]'}"
          />
          <button
            type="button"
            bind:this={customerSelectBtnEl}
            onclick={() => (showCustomerModal = true)}
            class="px-2 py-1 rounded-md text-xs font-bold flex items-center gap-1 transition-colors {isPatientMissing && (customerTypeDropdown === 'member' || customerTypeDropdown === 'wholesale' || customerTypeDropdown === 'delivery')
              ? 'bg-red-100 hover:bg-red-200 text-red-800 border-2 border-red-500 ring-2 ring-red-400 animate-pulse'
              : customerTypeDropdown === 'member'
                ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'
                : customerTypeDropdown === 'wholesale'
                  ? 'bg-purple-100 hover:bg-purple-200 text-purple-900 border border-purple-300'
                  : customerTypeDropdown === 'delivery'
                    ? 'bg-orange-100 hover:bg-orange-200 text-orange-900 border border-orange-300'
                    : 'bg-blue-50 hover:bg-blue-100 text-[#0c2e7a] border border-blue-200'}"
            title="Pilih Pelanggan / Pasien (F8)"
          >
            <Search class="w-3.5 h-3.5 {isPatientMissing && (customerTypeDropdown === 'member' || customerTypeDropdown === 'wholesale' || customerTypeDropdown === 'delivery') ? 'text-red-700' : 'text-blue-600'}" />
            <span>F8</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Col 2: Center Controls (Lokasi, Mode Tier, Checkbox Kredit, Info Khusus Mode) -->
    <div class="{customerTypeDropdown === "delivery" ? "" : "hidden"} col-span-12 md:col-span-3 space-y-2 text-xs border-t md:border-t-0 px-2">
      <!-- Mode Khusus Delivery: Input Alamat & HP Antar -->
      {#if customerTypeDropdown === "delivery"}
        <div class="bg-orange-50/80 p-4 rounded-xl border border-orange-200 space-y-1.5 animate-fadeIn h-full">
          <div class="flex items-center gap-1 text-xs font-bold text-orange-900">
            <Truck class="w-3 h-3 text-orange-600" />
            <span>Info Pengantaran Pasien:</span>
          </div>
          <input
            type="text"
            bind:this={deliveryPhoneInputEl}
            bind:value={deliveryRecipientPhone}
            placeholder="No. HP / WA Penerima (Wajib)..."
            class="w-full rounded-md px-2 py-1 text-xs transition-all {isDeliveryPhoneMissing
              ? 'border-2 border-red-500 bg-red-50 text-red-900 placeholder:text-red-400 ring-1 ring-red-400'
              : 'bg-white border border-orange-200'}"
          />
          <input
            type="text"
            bind:this={deliveryAddressInputEl}
            bind:value={deliveryAddress}
            placeholder="Alamat lengkap antar (Wajib)..."
            class="w-full rounded-md px-2 py-1 text-xs transition-all {isDeliveryAddressMissing
              ? 'border-2 border-red-500 bg-red-50 text-red-900 placeholder:text-red-400 ring-1 ring-red-400'
              : 'bg-white border border-orange-200'}"
          />
        </div>
      {/if}
    </div>

    <!-- Col 3: High-Contrast Big Digital LED Display -->
    <div class="col-span-12 {customerTypeDropdown === "delivery" ? "md:col-span-3" : "md:col-span-6 pl-2"} flex flex-col justify-center">
      <div class="bg-[#071638] rounded-xl p-3 border border-slate-800 shadow-inner text-white flex flex-col justify-between h-full min-h-[95px]">
        <div class="flex items-center justify-between text-xs font-mono font-bold tracking-wider text-slate-300">
          <span>{isDisplayKembali ? "KEMBALI" : "TOTAL TAGIHAN"}</span>
          <span class="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400 font-mono">
            {selectedPaymentMethod} &bull; {MODE_CONFIG[customerTypeDropdown].shortName}
          </span>
        </div>
        <div class="text-right font-mono font-black tracking-tight text-3xl sm:text-4xl text-[#10b981] drop-shadow-[0_0_12px_rgba(16,185,129,0.4)]">
          {isDisplayKembali
            ? changeAmount.toLocaleString("id-ID")
            : totals.grandTotal.toLocaleString("id-ID")}
        </div>
      </div>
    </div>
  </div>

  <!-- PRIMARY TRANSACTION TABLE CONTAINER (REAL-LOOK EDITABLE GRID) -->
  <div class="flex-1 min-h-0 flex flex-col bg-white rounded-xl border border-slate-300 shadow-2xs overflow-hidden">
    <!-- TRANSACTION TABLE BODY (SCROLLABLE SPREADSHEET GRID) -->
    <div class="flex-1 min-h-0 overflow-auto scrollbar-minimalist">
      <table class="w-full border-collapse text-left text-xs">
        <thead class="bg-slate-100 text-slate-700 font-bold sticky top-0 z-10 border-b border-slate-300 text-[11px] select-none">
          <tr>
            <th class="px-2 py-2 text-center w-10 border-r border-slate-300">Rsp</th>
            <th class="px-2 py-2 min-w-[260px] border-r border-slate-300">Nama Produk / Barcode</th>
            <th class="px-2 py-2 w-24 border-r border-slate-300">Satuan</th>
            <th class="px-2 py-2 min-w-[150px] border-r border-slate-300">Aturan Pakai (Signa)</th>
            <th class="px-2 py-2 w-24 border-r border-slate-300">No. Batch</th>
            <th class="px-2 py-2 w-24 border-r border-slate-300">Exp. Date</th>
            <th class="px-2 py-2 text-center w-16 border-r border-slate-300">Qty</th>
            <th class="px-2 py-2 text-right w-24 border-r border-slate-300">Harga Satuan</th>
            <th class="px-2 py-2 text-center w-16 border-r border-slate-300">Disc %</th>
            <th class="px-2 py-2 text-right w-24 border-r border-slate-300">Discount</th>
            <th class="px-2 py-2 text-right w-20 border-r border-slate-300">Tuslah</th>
            <th class="px-2 py-2 text-right w-20 border-r border-slate-300">Embalase</th>
            <th class="px-2 py-2 text-right w-28 border-r border-slate-300">Jumlah Total</th>
            <th class="px-2 py-2 text-center w-10">#</th>
          </tr>
        </thead>
        <tbody>
          <!-- 1. BARIS ITEM DALAM KERANJANG (REAL-LOOK IN-CELL EDITABLE) -->
          {#each cart as item, idx}
            {@const product = productMap.get(item.productId) || allCatalogProducts.find((p) => p.id === item.productId)}
            {@const itemRowTotal = item.isVoided ? 0 : (item.quantity * item.unitPrice) - (item.discountAmount || 0) + (item.tuslahAmount || 0) + (item.embalaseAmount || 0)}
            <tr class="transition-colors border-b border-slate-200 {item.isVoided ? 'bg-rose-50/50 text-slate-400 opacity-75' : 'hover:bg-blue-50/20 focus-within:bg-blue-50/30'}">
              <!-- 1. Rsp Checkbox Cell -->
              <td class="p-0 h-9 w-10 text-center border-r border-slate-200 align-middle">
                <input
                  type="checkbox"
                  disabled={item.isVoided}
                  bind:checked={item.isPrescription}
                  onchange={() => handleToggleRsp(idx)}
                  class="w-4 h-4 rounded text-[#0c2e7a] border-slate-300 focus:ring-0 focus:outline-none cursor-pointer disabled:opacity-40"
                  title="Centang jika resep dokter (otomatis menerapkan tuslah/embalase)"
                />
              </td>

              <!-- 2. Nama Produk Cell -->
              <td class="p-0 h-9 px-2 border-r border-slate-200 align-middle">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-1.5 truncate">
                    <span class="font-bold leading-tight truncate {item.isVoided ? 'line-through text-slate-400' : 'text-slate-900'}">{item.name}</span>
                  </div>
                  <span class="text-[10px] text-slate-400 font-mono ml-1.5 flex-shrink-0">{item.sku}</span>
                </div>
              </td>

              <!-- 3. Satuan Dropdown Cell -->
              <td class="p-0 h-9 w-24 border-r border-slate-200 relative focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
                {#if product && product.units.length > 1}
                  <select
                    value={item.selectedUnit}
                    onchange={(e) => updateItemUnit(idx, e.currentTarget.value)}
                    class="w-full h-full px-2 py-1 text-xs font-bold text-slate-800 bg-transparent border-0 outline-none focus:outline-none focus:ring-0 cursor-pointer"
                  >
                    {#each product.units as u}
                      <option value={u.unit}>{u.unit}</option>
                    {/each}
                  </select>
                {:else}
                  <div class="w-full h-full px-2 flex items-center font-semibold text-slate-700">
                    {item.selectedUnit}
                  </div>
                {/if}
              </td>

              <!-- 4. Aturan Pakai (Signa) Cell -->
              <td class="p-0 h-9 border-r border-slate-200 focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
                <input
                  type="text"
                  bind:value={item.dosageInstruction}
                  placeholder="3 x 1 sehari..."
                  class="w-full h-full px-2 py-1 text-xs bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-slate-800 placeholder:text-slate-300"
                />
              </td>

              <!-- 5. No. Batch Cell -->
              <td class="p-0 h-9 w-24 px-2 border-r border-slate-200 align-middle font-mono text-[11px] text-slate-700 truncate">
                {item.selectedBatchNo || "REGULER"}
              </td>

              <!-- 6. Exp. Date Cell -->
              <td class="p-0 h-9 w-24 px-2 border-r border-slate-200 align-middle font-mono text-[11px] text-slate-600">
                {item.selectedBatchExp || "-"}
              </td>

              <!-- 7. Qty Input Cell -->
              <td class="p-0 h-9 w-16 border-r border-slate-200 text-center focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
                <input
                  type="number"
                  min="1"
                  value={item.quantity}
                  oninput={(e) => updateItemQty(idx, Number(e.currentTarget.value))}
                  class="cart-qty-input w-full h-full px-1 py-1 text-xs font-mono font-bold text-center bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-slate-900"
                />
              </td>

              <!-- 8. Harga Satuan Cell -->
              <td class="p-0 h-9 w-24 px-2 border-r border-slate-200 text-right align-middle font-mono text-slate-800">
                {Math.round(item.unitPrice).toLocaleString("id-ID")}
              </td>

              <!-- 9. Disc % Input Cell -->
              <td class="p-0 h-9 w-16 border-r border-slate-200 text-center focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={item.discountPercent}
                  oninput={(e) => updateItemDiscountPercent(idx, Number(e.currentTarget.value))}
                  class="w-full h-full px-1 py-1 text-xs font-mono text-center bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-slate-900"
                />
              </td>

              <!-- 10. Discount Rp Input Cell -->
              <td class="p-0 h-9 w-24 border-r border-slate-200 text-right focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
                <input
                  type="number"
                  min="0"
                  value={item.discountAmount}
                  oninput={(e) => updateItemDiscountAmount(idx, Number(e.currentTarget.value))}
                  class="w-full h-full px-2 py-1 text-xs font-mono text-right bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-slate-900"
                />
              </td>

              <!-- 11. Tuslah Rp Input Cell -->
              <td class="p-0 h-9 w-20 border-r border-slate-200 text-right focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
                <input
                  type="number"
                  min="0"
                  bind:value={item.tuslahAmount}
                  class="w-full h-full px-2 py-1 text-xs font-mono text-right bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-slate-900"
                />
              </td>

              <!-- 12. Embalase Rp Input Cell -->
              <td class="p-0 h-9 w-20 border-r border-slate-200 text-right focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
                <input
                  type="number"
                  min="0"
                  bind:value={item.embalaseAmount}
                  class="w-full h-full px-2 py-1 text-xs font-mono text-right bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-slate-900"
                />
              </td>

              <!-- 13. Jumlah Total Row Cell -->
              <td class="p-0 h-9 w-28 px-2 border-r border-slate-200 text-right align-middle font-mono font-black text-slate-900">
                {Math.round(itemRowTotal).toLocaleString("id-ID")}
              </td>

              <!-- 14. Action Cell (Nolkan / Pulihkan) -->
              <td class="p-0 h-9 w-10 text-center align-middle">
                {#if item.isVoided}
                  <button
                    type="button"
                    onclick={() => restoreCartItem(idx)}
                    class="w-full h-full flex items-center justify-center text-blue-600 hover:text-blue-800 hover:bg-blue-50/80 transition-colors cursor-pointer"
                    title="Pulihkan kembali baris obat ini (Undo)"
                  >
                    <RotateCcw class="w-3.5 h-3.5" />
                  </button>
                {:else}
                  <button
                    type="button"
                    onclick={() => voidCartItem(idx)}
                    class="w-full h-full flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50/60 transition-colors cursor-pointer"
                    title="Nolkan / Batalkan baris obat ini (Audit Void)"
                  >
                    <Ban class="w-3.5 h-3.5" />
                  </button>
                {/if}
              </td>
            </tr>
          {/each}

          <!-- 2. BARIS INPUT OBAT LANGSUNG DI TABEL (ACTIVE EDITABLE ROW) -->
          <tr class="bg-blue-50/20 focus-within:bg-blue-50/40 border-b border-slate-200 transition-colors">
            <!-- 1. Row Index Indicator Cell -->
            <td class="p-0 h-9 w-10 text-center border-r border-slate-200 align-middle">
              <span class="text-[10px] font-mono font-bold text-blue-600">+{cart.length + 1}</span>
            </td>

            <!-- 2. Nama Produk / Barcode Cell with Autocomplete Dropdown -->
            <td class="p-0 h-9 border-r border-slate-200 relative focus-within:ring-2 focus-within:ring-inset focus-within:ring-blue-600 focus-within:bg-white transition-all">
              <div class="relative w-full h-full flex items-center">
                <Search class="w-3.5 h-3.5 text-blue-500 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  bind:this={fastSearchInputEl}
                  type="text"
                  bind:value={fastSearchQuery}
                  onfocus={() => {
                    if (fastSearchQuery.trim()) showAutocomplete = true;
                  }}
                  oninput={() => {
                    showAutocomplete = true;
                    selectedAutocompleteIndex = 0;
                  }}
                  onkeydown={handleFastSearchKeydown}
                  placeholder="Ketik nama obat / scan barcode di sini... [F3 Katalog Stok]"
                  class="w-full h-full pl-7 pr-6 text-xs font-semibold bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-blue-950 placeholder:text-slate-400"
                />
                {#if fastSearchQuery}
                  <button
                    type="button"
                    tabindex="-1"
                    onclick={() => {
                      fastSearchQuery = "";
                      showAutocomplete = false;
                      focusSearchInput();
                    }}
                    class="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X class="w-3.5 h-3.5" />
                  </button>
                {/if}
              </div>

              <!-- AUTOCOMPLETE POPUP DROPDOWN (HANYA STOK > 0 DI CABANG INI) -->
              {#if showAutocomplete && autocompleteMatches.length > 0}
                <div
                  class="absolute left-0 right-0 top-full mt-0.5 bg-white rounded-lg border border-slate-300 shadow-2xl z-50 max-h-72 overflow-y-auto"
                >
                  {#each autocompleteMatches as match, mIdx}
                    {@const primaryUnit = match.units[0]}
                    {@const price = primaryUnit ? primaryUnit.prices[currentPriceTier] || primaryUnit.prices.general : 0}
                    {@const stock = getAvailableStock(match)}
                    <button
                      type="button"
                      onclick={() => selectFastProduct(match)}
                      class="w-full px-3 py-2 text-left border-b border-slate-100 last:border-0 flex items-center justify-between text-xs transition-colors cursor-pointer {mIdx === selectedAutocompleteIndex ? 'bg-blue-100/90 text-blue-950 font-bold' : 'hover:bg-slate-50'}"
                    >
                      <div class="flex items-center gap-2">
                        <span class="w-5 h-5 rounded {match.drugClass === 'ETHICAL' ? 'bg-rose-100 text-rose-800' : match.drugClass === 'LIMITED_OTC' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'} text-[10px] font-bold flex items-center justify-center">
                          {match.drugClass === 'ETHICAL' ? 'K' : match.drugClass === 'LIMITED_OTC' ? 'W' : 'G'}
                        </span>
                        <div>
                          <div class="font-bold text-[11px] text-slate-900">{match.name}</div>
                          <div class="text-[9px] text-slate-500 font-normal"><span class="text-blue-700">Rp {Math.round(price).toLocaleString("id-ID")}/{primaryUnit?.unit || "Pcs"}</span> • <span class="text-emerald-600">Stok: {stock} {match.baseUnit}</span></div>
                        </div>
                      </div>
                    </button>
                  {/each}
                </div>
              {:else if showAutocomplete && fastSearchQuery.trim().length >= 2}
                <div class="absolute left-0 right-0 top-full mt-0.5 bg-white p-3 rounded-lg border border-slate-300 shadow-xl z-50 text-center text-xs text-slate-500">
                  Tidak ada obat dengan stok &gt; 0 untuk "<strong>{fastSearchQuery}</strong>" di cabang ini.<br>
                  <button
                    type="button"
                    onclick={() => { showPriceCheckModal = true; showAutocomplete = false; }}
                    class="mt-1 text-[11px] text-blue-600 font-bold hover:underline inline-block cursor-pointer"
                  >
                    Buka Cek Harga & Katalog Semua Stok (F3) →
                  </button>
                </div>
              {/if}
            </td>

            <!-- 3. Satuan Placeholder Cell -->
            <td class="p-0 h-9 border-r border-slate-200 px-2 align-middle text-slate-400 font-mono text-[11px]">-</td>

            <!-- 4. Aturan Pakai Placeholder Cell -->
            <td class="p-0 h-9 border-r border-slate-200 px-2 align-middle text-slate-300 text-[11px] italic">Signa di baris</td>

            <!-- 5. No. Batch Placeholder Cell -->
            <td class="p-0 h-9 border-r border-slate-200 px-2 align-middle text-slate-400 font-mono text-[11px]">-</td>

            <!-- 6. Exp. Date Placeholder Cell -->
            <td class="p-0 h-9 border-r border-slate-200 px-2 align-middle text-slate-400 font-mono text-[11px]">-</td>

            <!-- 7. Qty Placeholder Cell -->
            <td class="p-0 h-9 border-r border-slate-200 text-center align-middle text-slate-400 font-mono text-xs">1</td>

            <!-- 8. Harga Satuan Placeholder Cell -->
            <td class="p-0 h-9 border-r border-slate-200 px-2 text-right align-middle text-slate-400 font-mono text-xs">0</td>

            <!-- 9. Disc % Placeholder Cell -->
            <td class="p-0 h-9 border-r border-slate-200 text-center align-middle text-slate-400 font-mono text-xs">0%</td>

            <!-- 10. Discount Placeholder Cell -->
            <td class="p-0 h-9 border-r border-slate-200 px-2 text-right align-middle text-slate-400 font-mono text-xs">0</td>

            <!-- 11. Tuslah Placeholder Cell -->
            <td class="p-0 h-9 border-r border-slate-200 px-2 text-right align-middle text-slate-400 font-mono text-xs">0</td>

            <!-- 12. Embalase Placeholder Cell -->
            <td class="p-0 h-9 border-r border-slate-200 px-2 text-right align-middle text-slate-400 font-mono text-xs">0</td>

            <!-- 13. Jumlah Total Placeholder Cell -->
            <td class="p-0 h-9 border-r border-slate-200 px-2 text-right align-middle text-slate-400 font-mono text-xs font-bold">0</td>

            <!-- 14. Action Placeholder Cell -->
            <td class="p-0 h-9 text-center align-middle text-slate-300">-</td>
          </tr>

          <!-- 3. HELPER JIKA KERANJANG MASIH KOSONG -->
          {#if cart.length === 0}
            <tr>
              <td colspan="14" class="py-10 text-center text-slate-400 bg-slate-50/40">
                <div class="flex flex-col items-center justify-center space-y-1">
                  <ShoppingCart class="w-7 h-7 text-slate-300 mb-1" />
                  <span class="text-xs font-bold text-slate-600">Keranjang Transaksi {MODE_CONFIG[customerTypeDropdown].badge}</span>
                  <span class="text-[11px] text-slate-400">
                    Ketik nama obat atau scan barcode, atau tekan <kbd class="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono text-[10px] text-blue-700 font-bold">F3</kbd> untuk Cek Katalog.
                  </span>
                </div>
              </td>
            </tr>
          {/if}
        </tbody>
      </table>
    </div>
  </div>

  <!-- BOTTOM SUMMARIES & IN-PLACE PAYMENT PANEL (ZERO MODAL) -->
  <div
    tabindex="-1"
    onfocusin={() => {
      if (!isFullscreen) showPaymentPanelInWindowed = true;
    }}
    class="{isPaymentPanelVisible ? 'grid' : 'hidden'} bg-white rounded-xl p-3 border border-slate-200/90 shadow-2xs flex-shrink-0 grid-cols-12 gap-3 text-xs animate-fadeIn"
  >
    <!-- Col 3: In-Place Payment Controls -->
    <div class="col-span-12 md:col-span-6 space-y-2 border-r pr-5">
      <div class="grid grid-cols-12 gap-2 items-center">
        <label for="pos-payment-method-select" class="col-span-3 text-xs font-bold text-slate-700">Pembayaran:</label>
        <div class="col-span-9 flex items-center gap-1.5">
          <select
            id="pos-payment-method-select"
            bind:this={paymentMethodSelectEl}
            bind:value={selectedPaymentMethod}
            onkeydown={(e) => {
              if (e.key === "Tab" && e.shiftKey) {
                e.preventDefault();
                focusSearchInput();
              }
            }}
            onchange={() => {
              if (selectedPaymentMethod === "QRIS") initQris();
              if (selectedPaymentMethod === "TEMPO" && !tempoDueDate) {
                const d = new Date();
                d.setDate(d.getDate() + 30);
                tempoDueDate = d.toISOString().slice(0, 10);
              }
            }}
            class="w-full bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-800"
          >
            <option value="CASH">1 - Tunai / Uang</option>
            <option value="QRIS">2 - QRIS Dinamis</option>
            <option value="TEMPO">3 - Bon / Kredit Tempo</option>
            <option value="TRANSFER">4 - Transfer Bank</option>
            <option value="DEBIT">5 - Kartu Debit / EDC</option>
          </select>
          {#if !isFullscreen}
            <button
              type="button"
              onclick={() => {
                showPaymentPanelInWindowed = false;
                focusSearchInput();
              }}
              class="w-20 px-2 py-1.5 rounded-md text-[10px] font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded border border-slate-200 flex-shrink-0 cursor-pointer"
              title="Sembunyikan panel pembayaran di mode layar biasa (Esc)"
              tabindex="-1"
            >
              Esc ✕
            </button>
          {/if}
        </div>
      </div>

      {#if selectedPaymentMethod === "CASH"}
        <div class="grid grid-cols-12 gap-2 items-center">
          <label for="pos-cash-paid-input" class="col-span-3 text-sm font-bold text-slate-700">Bayar Uang:</label>
          <div class="col-span-9 flex items-center gap-1.5">
            <input
              id="pos-cash-paid-input"
              bind:this={cashPaidInputEl}
              type="number"
              bind:value={cashPaid}
              onkeydown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCheckoutSubmit();
                }
              }}
              class="flex-1 bg-white border border-slate-300 rounded-lg px-2 py-1.5 text-sm font-mono font-bold text-slate-900 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              onclick={() => (cashPaid = totals.grandTotal)}
              class="w-20 px-2 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 border border-slate-200 focus:border-blue-500 focus:outline-none cursor-pointer"
            >
              Uang Pas
            </button>
          </div>
        </div>

        <div class="flex justify-between items-center text-xs pt-1 border-t border-slate-100">
          <span class="text-slate-600">Kembalian:</span>
          <span class="font-mono font-black text-sm text-[#10b981]">
            Rp {changeAmount.toLocaleString("id-ID")}
          </span>
        </div>
      {:else if selectedPaymentMethod === "QRIS"}
        <div class="grid grid-cols-12 gap-2 items-center">
          <div class="col-span-3"></div>
          <div class="col-span-9">
            <div class="p-2 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-between text-xs">
              <div>
                <div class="font-bold text-blue-900">QRIS Dinamis: {qrisRef}</div>
                <div class="text-[10px] text-blue-700">Waktu: {formatTime(qrisCountdown)} &bull; Status: {qrisStatus}</div>
              </div>
              {#if qrisStatus === "WAITING"}
                <button
                  type="button"
                  onclick={simulateQrisSuccess}
                  class="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white font-bold text-[10px]"
                >
                  Simulasi Berhasil
                </button>
              {:else}
                <span class="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                  Lunas
                </span>
              {/if}
            </div>
          </div>
        </div>
      {:else if selectedPaymentMethod === "TEMPO"}
        <div class="grid grid-cols-12 gap-2 items-center">
          <div class="col-span-3"></div>
          <div class="col-span-9">
            <div class="p-2 rounded-lg bg-amber-50 border border-amber-200 text-xs">
              <div class="grid grid-cols-2 gap-3 items-center">
                <div class="space-y-1 pr-2 border-r border-amber-200/80">
                  <div class="flex items-center justify-between">
                    <span class="font-bold text-amber-900">Bon / Piutang:</span>
                    <span class="font-medium text-amber-800 truncate max-w-[130px]">{selectedCustomer?.name || patientName}</span>
                  </div>
                  <div class="flex items-center justify-between text-[11px] font-bold text-amber-950 pt-1 border-t border-amber-200">
                    <span>Sisa Piutang:</span>
                    <span class="font-mono">Rp {Math.max(0, totals.grandTotal - tempoDownPayment).toLocaleString("id-ID")}</span>
                  </div>
                </div>
                <div class="space-y-1">
                  <div class="flex items-center justify-between text-[11px] text-amber-800">
                    <span>Uang Muka (DP):</span>
                    <div class="flex items-center gap-1">
                      <span class="font-mono text-[10px]">Rp</span>
                      <input
                        type="number"
                        bind:value={tempoDownPayment}
                        class="w-24 bg-white border border-amber-300 rounded px-1.5 py-0.5 text-right font-mono font-bold text-slate-800"
                      />
                    </div>
                  </div>
                  <div class="flex items-center justify-between text-[11px] text-amber-800">
                    <span>Jatuh Tempo:</span>
                    <input
                      type="date"
                      bind:value={tempoDueDate}
                      class="w-32 bg-white border border-amber-300 rounded px-1.5 py-0.5 text-right font-mono text-[11px] text-slate-800"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      {/if}
    </div>

    <!-- Col 2: Physical Quantities Stats -->
    <div class="col-span-12 md:col-span-3 space-y-1.5 border-b md:border-b-0 md:border-r border-slate-200/80 pl-2 pr-5">
      <div class="flex justify-between text-slate-600">
        <span>Jumlah Item:</span>
        <span class="font-mono font-bold text-slate-800">{cart.length} Jenis</span>
      </div>
      <div class="flex justify-between text-slate-600">
        <span>Total Qty Obat:</span>
        <span class="font-mono font-bold text-slate-800">{cart.reduce((s, i) => s + i.quantity, 0)} Pcs/Satuan</span>
      </div>
      <div class="flex justify-between text-slate-600">
        <span>Item Resep (R/):</span>
        <span class="font-mono font-bold text-blue-700">{cart.filter((i) => i.isPrescription).length} R/</span>
      </div>
      <div class="flex justify-between text-slate-600">
        <span>Total Tuslah:</span>
        <span class="font-mono font-bold text-slate-800">Rp {totalTuslah.toLocaleString("id-ID")}</span>
      </div>
      <div class="flex justify-between text-slate-600">
        <span>Total Embalase:</span>
        <span class="font-mono font-bold text-slate-800">Rp {totalEmbalase.toLocaleString("id-ID")}</span>
      </div>
    </div>

    <!-- Col 3: Financial Breakdown -->
    <div class="col-span-12 md:col-span-3 space-y-1.5 px-2">
      <div class="flex justify-between text-slate-600">
        <span>Subtotal Obat:</span>
        <span class="font-mono font-semibold text-slate-800">Rp {totals.subtotal.toLocaleString("id-ID")}</span>
      </div>
      <div class="flex justify-between text-slate-600 items-center">
        <span>Total Diskon:</span>
        <span class="font-mono font-semibold text-rose-600">- Rp {totals.totalDiscount.toLocaleString("id-ID")}</span>
      </div>
      <div class="flex justify-between text-slate-600 items-center">
        <label class="inline-flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" bind:checked={isTaxApplied} class="w-3.5 h-3.5 rounded text-blue-600" />
          <span>PPN 11%:</span>
        </label>
        <span class="font-mono text-slate-700">Rp {totals.taxAmount.toLocaleString("id-ID")}</span>
      </div>
      <div class="flex justify-between text-slate-600">
        <span>Pembulatan Kasir:</span>
        <span class="font-mono text-slate-600">Rp {totals.roundingDifference.toLocaleString("id-ID")}</span>
      </div>
      <div class="flex justify-between text-slate-800 font-black border-t border-slate-100 pt-1 text-sm">
        <span>TOTAL TAGIHAN:</span>
        <span class="font-mono text-[#0c2e7a]">Rp {totals.grandTotal.toLocaleString("id-ID")}</span>
      </div>
    </div>
  </div>

  <!-- BOTTOM FUNCTION KEYS TOOLBAR (F1 - F12) -->
  <div class="bg-white rounded-xl px-2 py-1.5 border border-slate-200/90 shadow-2xs flex-shrink-0 flex items-center justify-between gap-1 overflow-x-auto text-xs">
    <div class="flex items-center gap-1 flex-wrap">
      <button
        type="button"
        onclick={() => (showShortcutModal = true)}
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F1</kbd>
        <span>Bantuan</span>
      </button>

      <button
        type="button"
        onclick={handleF2Action}
        class="px-2.5 py-1 rounded-md bg-[#10b981] hover:bg-emerald-700 text-white font-bold text-[11px] shadow-2xs flex items-center gap-1 cursor-pointer"
      >
        <kbd class="font-mono text-[9px] bg-emerald-800 text-emerald-100 px-1 py-0.2 rounded">F2</kbd>
        <span>Simpan</span>
      </button>

      <button
        type="button"
        onclick={() => (showPriceCheckModal = true)}
        class="px-2 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-800 font-bold text-[11px] border border-blue-200 flex items-center gap-1 cursor-pointer"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border border-blue-300">F3</kbd>
        <span>Cek Obat</span>
      </button>

      <button
        type="button"
        onclick={handleCancelCart}
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-red-50 text-slate-700 hover:text-red-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F4</kbd>
        <span>Batal</span>
      </button>

      <button
        type="button"
        onclick={() => (showPettyCashModal = true)}
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F5</kbd>
        <span>Kas Keluar</span>
      </button>

      <button
        type="button"
        onclick={holdCurrentCart}
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F6</kbd>
        <span>Pending</span>
      </button>

      <button
        type="button"
        onclick={() => (showHeldModal = true)}
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F7</kbd>
        <span>Recall ({heldCarts.length})</span>
      </button>

      <button
        type="button"
        onclick={() => (showCustomerModal = true)}
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F8</kbd>
        <span>Pasien</span>
      </button>

      <button
        type="button"
        onclick={() => (showRacikanModal = true)}
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F9</kbd>
        <span>Racikan</span>
      </button>

      <button
        type="button"
        onclick={openShiftModal}
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F10</kbd>
        <span>Shift</span>
      </button>

      <a
        href="/retur"
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F11</kbd>
        <span>Retur</span>
      </a>

      <button
        type="button"
        onclick={lockTerminal}
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-amber-50 text-slate-700 hover:text-amber-800 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F12</kbd>
        <span>Kunci</span>
      </button>
    </div>

    <!-- Right Live Shift User -->
    <div class="text-xs text-slate-400 font-medium flex items-center gap-2 mr-3">
      <span class="font-mono">{liveClock}</span>
    </div>
  </div>
</div>

<!-- MODAL: STRUK PREVIEW & DYNAMIC OUTPUT ACTIONS -->
{#if showReceiptModal && lastCheckoutResult}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 top-0 left-0 right-0 bottom-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-4 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100">
        <div class="flex items-center gap-2">
          <Printer class="w-4 h-4 text-emerald-600" />
          <h3 class="text-sm font-bold text-slate-900">Nota Penjualan & Output Kasir</h3>
          <span class="px-2 py-0.5 rounded text-[10px] font-bold border {MODE_CONFIG[customerTypeDropdown].badgeBg}">
            {lastCheckoutResult.payload.customerType}
          </span>
        </div>
        <button onclick={() => (showReceiptModal = false)} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Thermal Paper Box -->
      <div class="bg-slate-100 p-3 rounded-xl overflow-y-auto max-h-[50vh] flex justify-center border border-slate-200">
        <ThermalReceiptPaper receipt={activeThermalReceipt} paperWidth="80mm" />
      </div>

      <!-- DYNAMIC OUTPUT BUTTONS BERDASARKAN KATEGORI -->
      <div class="space-y-2 pt-1 border-t border-slate-100">
        <div class="flex items-center gap-2">
          <button
            onclick={handlePrintThermalReceipt}
            class="flex-1 py-2 px-4 rounded-xl bg-[#0c2e7a] hover:bg-[#091b42] text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-sm transition-all {receiptModalBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
          >
            <Printer class="w-4 h-4" />
            <span>Cetak Thermal (Enter)</span>
          </button>

          <!-- Output Tambahan: Etiket Obat jika RESEP -->
          {#if lastCheckoutResult.payload.customerType === "RESEP"}
            <button
              type="button"
              onclick={() => (showEtiketModal = true)}
              class="py-2 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#0c2e7a] border border-blue-200 font-bold text-xs flex items-center gap-1 cursor-pointer transition-all {receiptModalBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
              title="Cetak Etiket Obat Putih / Biru"
            >
              <Pill class="w-3.5 h-3.5 text-blue-600" />
              <span>Etiket Obat</span>
            </button>
          {/if}

          <!-- Output Tambahan: Surat Jalan jika DELIVERY -->
          {#if lastCheckoutResult.payload.customerType === "DELIVERY"}
            <button
              type="button"
              onclick={() => (showDeliverySlipModal = true)}
              class="py-2 px-3 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-900 border border-orange-200 font-bold text-xs flex items-center gap-1 cursor-pointer transition-all {receiptModalBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-orange-500 scale-[1.01]' : ''}"
              title="Cetak Surat Jalan Antar Pasien"
            >
              <Truck class="w-3.5 h-3.5 text-orange-600" />
              <span>Surat Jalan</span>
            </button>
          {/if}

          <!-- Output Tambahan: Faktur Niaga jika GROSIR -->
          {#if lastCheckoutResult.payload.customerType === "GROSIR"}
            <button
              type="button"
              onclick={() => (showB2bInvoiceModal = true)}
              class="py-2 px-3 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-900 border border-purple-200 font-bold text-xs flex items-center gap-1 cursor-pointer transition-all {receiptModalBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-purple-500 scale-[1.01]' : ''}"
              title="Cetak Faktur Niaga Grosir"
            >
              <FileText class="w-3.5 h-3.5 text-purple-600" />
              <span>Faktur B2B</span>
            </button>
          {/if}

          <button
            onclick={() => (showReceiptModal = false)}
            class="py-2 px-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs cursor-pointer transition-all {receiptModalBtnIndex === (hasExtraReceiptBtn ? 2 : 1) ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL OUTPUT KHUSUS: ETIKET OBAT FARMASI (RESEP DOKTER) -->
{#if showEtiketModal && lastCheckoutResult}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[110] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Pill class="w-4 h-4 text-blue-600" />
          <span>Pratinjau Etiket Obat Farmasi (Standar BPOM)</span>
        </h3>
        <button onclick={() => (showEtiketModal = false)} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Daftar Etiket Per Item Obat -->
      <div class="space-y-3 max-h-[60vh] overflow-y-auto p-1">
        {#each lastCheckoutResult.payload.items as it, itIdx}
          {@const isExternal = it.name.toLowerCase().includes("salep") || it.name.toLowerCase().includes("tetes") || it.name.toLowerCase().includes("krim")}
          <div class="rounded-xl border-2 p-3 text-xs space-y-1.5 shadow-xs {isExternal ? 'border-blue-600 bg-blue-50/50' : 'border-slate-800 bg-white'}">
            <!-- Header Apotek -->
            <div class="text-center pb-1.5 border-b border-dashed {isExternal ? 'border-blue-300' : 'border-slate-300'}">
              <div class="font-black text-xs tracking-wide">{(tenantStore.current?.name || "APOTEK HAFIDZ FARMA").toUpperCase()}</div>
              <div class="text-[9px] text-slate-600">{selectedBranch?.address || "Indihiang Tasikmalaya"} &bull; SIA: {selectedBranch?.sia || "-"}</div>
              <div class="text-[9px] text-slate-500">APA: {selectedBranch?.pharmacistName || "Apoteker Pengelola"}</div>
            </div>

            <!-- Banner Obat Luar jika Biru -->
            {#if isExternal}
              <div class="bg-blue-600 text-white font-black text-center py-0.5 rounded text-[10px] tracking-wider uppercase">
                OBAT LUAR - TIDAK BOLEH DITELAN
              </div>
            {/if}

            <div class="flex justify-between text-[10px] font-mono font-semibold pt-0.5">
              <span>No: {lastCheckoutResult.invoiceNumber}</span>
              <span>Tgl: {new Date(lastCheckoutResult.transactionTime).toLocaleDateString("id-ID")}</span>
            </div>

            <div class="text-sm font-black text-slate-900">
              Pasien: {lastCheckoutResult.payload.patientName || "Pasien"}
            </div>

            <div class="bg-slate-100 p-2 rounded-lg text-center my-1">
              <div class="font-bold text-slate-700 text-xs">{it.name} ({it.quantity} {it.selectedUnit})</div>
              <div class="text-sm font-black text-blue-900 mt-0.5 font-mono">
                {it.dosageRules || it.dosageInstruction || "3 x 1 sehari sesudah makan"}
              </div>
            </div>

            <div class="flex justify-between text-[9px] text-slate-500 font-mono pt-1 border-t border-dashed {isExternal ? 'border-blue-200' : 'border-slate-200'}">
              <span>Exp / BUD: 30 Hari</span>
              <span>Semoga Lekas Sembuh</span>
            </div>
          </div>
        {/each}
      </div>

      <div class="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => {
            alertStore.toast("Etiket obat berhasil dikirim ke printer label.", "success", "Cetak Etiket");
            showEtiketModal = false;
          }}
          class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all {etiketModalBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          <Printer class="w-4 h-4" />
          <span>Cetak Semua Etiket Stiker</span>
        </button>
        <button
          type="button"
          onclick={() => (showEtiketModal = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs transition-all {etiketModalBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          Tutup
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL OUTPUT KHUSUS: SURAT JALAN PENGANTARAN (DELIVERY) -->
{#if showDeliverySlipModal && lastCheckoutResult}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[110] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Truck class="w-4 h-4 text-orange-600" />
          <span>Surat Jalan Pengantaran Pasien (Delivery)</span>
        </h3>
        <button onclick={() => (showDeliverySlipModal = false)} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-xs">
        <div class="text-center border-b border-slate-200 pb-2">
          <div class="font-black text-sm">SURAT JALAN PENGANTARAN OBAT</div>
          <div class="text-[10px] text-slate-500 font-mono">No. Ref: {lastCheckoutResult.invoiceNumber}</div>
        </div>

        <div class="space-y-1">
          <div class="flex justify-between"><span class="text-slate-500">Penerima:</span> <strong class="text-slate-900">{lastCheckoutResult.payload.patientName}</strong></div>
          <div class="flex justify-between"><span class="text-slate-500">Telepon / WA:</span> <strong class="text-slate-900">{lastCheckoutResult.payload.deliveryRecipientPhone || deliveryRecipientPhone || "-"}</strong></div>
          <div class="flex justify-between"><span class="text-slate-500">Alamat Antar:</span> <span class="text-right text-slate-800 font-medium max-w-[200px]">{lastCheckoutResult.payload.deliveryAddress || lastCheckoutResult.payload.deliveryRecipientAddress || deliveryAddress || "Alamat Pasien"}</span></div>
          <div class="flex justify-between"><span class="text-slate-500">Kurir Pengantar:</span> <span class="font-bold text-orange-800">{lastCheckoutResult.payload.deliveryCourier || courierName}</span></div>
          <div class="flex justify-between"><span class="text-slate-500">Metode Tagihan:</span> <span class="font-bold text-emerald-700">{lastCheckoutResult.payload.paymentMethod} (Rp {lastCheckoutResult.payload.grandTotal.toLocaleString("id-ID")})</span></div>
        </div>

        <div class="border-t border-slate-200 pt-2">
          <div class="font-bold text-[11px] mb-1">Rincian Paket Obat:</div>
          {#each lastCheckoutResult.payload.items as it}
            <div class="flex justify-between text-[11px] text-slate-700">
              <span>{it.name}</span>
              <span class="font-mono">{it.quantity} {it.selectedUnit}</span>
            </div>
          {/each}
        </div>

        <!-- Kolom Tanda Tangan -->
        <div class="grid grid-cols-2 gap-4 pt-4 text-center text-[10px]">
          <div>
            <div class="text-slate-500 mb-8">Kurir Pengantar,</div>
            <div class="border-t border-slate-300 pt-1 font-bold">({courierName})</div>
          </div>
          <div>
            <div class="text-slate-500 mb-8">Penerima Paket,</div>
            <div class="border-t border-slate-300 pt-1 font-bold">({lastCheckoutResult.payload.patientName})</div>
          </div>
        </div>
      </div>

      <div class="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => {
            alertStore.toast("Surat jalan dicetak.", "success", "Cetak");
            showDeliverySlipModal = false;
          }}
          class="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all {deliverySlipBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-orange-500 scale-[1.01]' : ''}"
        >
          <Printer class="w-4 h-4" />
          <span>Cetak Surat Jalan</span>
        </button>
        <button
          type="button"
          onclick={() => (showDeliverySlipModal = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs transition-all {deliverySlipBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          Tutup
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL OUTPUT KHUSUS: FAKTUR NIAGA B2B (GROSIR) -->
{#if showB2bInvoiceModal && lastCheckoutResult}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[110] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <FileText class="w-4 h-4 text-purple-600" />
          <span>Faktur Penjualan Niaga Grosir / Faskes</span>
        </h3>
        <button onclick={() => (showB2bInvoiceModal = false)} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-xs">
        <div class="flex justify-between items-start border-b border-slate-200 pb-2">
          <div>
            <div class="font-black text-sm text-[#091b42]">{(tenantStore.current?.name || "APOTEK HAFIDZ FARMA").toUpperCase()}</div>
            <div class="text-[10px] text-slate-500">SIA: {selectedBranch?.sia || "-"} &bull; NPWP Terdaftar</div>
          </div>
          <div class="text-right">
            <div class="font-mono font-bold text-xs text-purple-900">{lastCheckoutResult.invoiceNumber}</div>
            <div class="text-[10px] text-slate-500">{new Date(lastCheckoutResult.transactionTime).toLocaleDateString("id-ID")}</div>
          </div>
        </div>

        <div>
          <div class="text-[10px] text-slate-500">Kepada Yth:</div>
          <div class="font-bold text-sm text-slate-900">{lastCheckoutResult.payload.customerName || "Klinik / Faskes Rekanan"}</div>
          <div class="text-[11px] text-slate-600">{selectedCustomer?.address || "-"}</div>
        </div>

        <table class="w-full text-left text-[11px] border-collapse">
          <thead>
            <tr class="border-y border-slate-200 text-slate-600 font-bold">
              <th class="py-1">Item Obat</th>
              <th class="py-1 text-center">Qty</th>
              <th class="py-1 text-right">Harga Grosir</th>
              <th class="py-1 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            {#each lastCheckoutResult.payload.items as it}
              <tr>
                <td class="py-1.5 font-medium">{it.name}</td>
                <td class="py-1.5 text-center font-mono">{it.quantity} {it.selectedUnit}</td>
                <td class="py-1.5 text-right font-mono">Rp {it.unitPrice.toLocaleString("id-ID")}</td>
                <td class="py-1.5 text-right font-mono font-bold">Rp {it.subtotal.toLocaleString("id-ID")}</td>
              </tr>
            {/each}
          </tbody>
        </table>

        <div class="border-t border-slate-200 pt-2 flex justify-between items-center text-xs font-black">
          <span>TOTAL TAGIHAN FAKTUR:</span>
          <span class="font-mono text-purple-900 text-sm">Rp {lastCheckoutResult.payload.grandTotal.toLocaleString("id-ID")}</span>
        </div>
      </div>

      <div class="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => {
            alertStore.toast("Faktur niaga B2B berhasil dicetak.", "success", "Cetak Faktur");
            showB2bInvoiceModal = false;
          }}
          class="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center gap-1.5 transition-all {b2bInvoiceBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-purple-500 scale-[1.01]' : ''}"
        >
          <Printer class="w-4 h-4" />
          <span>Cetak Faktur A4 / 80mm</span>
        </button>
        <button
          type="button"
          onclick={() => (showB2bInvoiceModal = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs transition-all {b2bInvoiceBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          Tutup
        </button>
      </div>
    </div>
  </div>
{/if}

<ThermalReceiptSheet receipt={activeThermalReceipt} />

<!-- MODAL: RECALL TRANSAKSI TERTUNDA (F7) -->
{#if showHeldModal}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <RotateCcw class="w-4 h-4 text-blue-600" />
          <span>Daftar Transaksi Diparkir / Pending (F7)</span>
        </h3>
        <button onclick={() => (showHeldModal = false)} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      {#if heldCarts.length === 0}
        <div class="py-8 text-center text-slate-400 text-xs">
          Tidak ada transaksi yang sedang diparkir saat ini.
        </div>
      {:else}
        <!-- Search Filter -->
        <div class="pb-1 flex-shrink-0">
          <div class="relative flex items-center">
            <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              bind:this={heldSearchInputEl}
              type="text"
              bind:value={heldSearchQuery}
              placeholder="Cari no. ref / invoice, nama pasien, atau pelanggan..."
              class="w-full pl-9 pr-8 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
            />
            {#if heldSearchQuery}
              <button
                type="button"
                onclick={() => { heldSearchQuery = ""; heldSearchInputEl?.focus(); }}
                class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X class="w-4 h-4" />
              </button>
            {/if}
          </div>
        </div>

        {#if filteredHeldCarts.length === 0}
          <div class="py-8 text-center text-slate-400 text-xs">
            Tidak ada transaksi diparkir yang cocok dengan "{heldSearchQuery}".
          </div>
        {:else}
          <div class="space-y-2 max-h-80 overflow-y-auto">
            {#each filteredHeldCarts as hc, hcIdx}
              {@const originalIndex = heldCarts.indexOf(hc)}
              <div class="p-3 rounded-xl flex items-center justify-between text-xs border transition-all {selectedHeldIndex === hcIdx ? 'bg-blue-50/90 border-blue-400 ring-2 ring-blue-500/40 shadow-xs' : 'bg-slate-50 border-slate-200'}">
                <div>
                  <div class="font-bold text-slate-900">{hc.refNo} &bull; {hc.patientName}</div>
                  <div class="text-[10px] text-slate-500">Diparkir pukul {hc.heldAt} &bull; {hc.cart.length} item obat &bull; Mode: {hc.customerType}</div>
                  <div class="font-mono font-bold text-blue-700 mt-0.5">Rp {hc.total.toLocaleString("id-ID")}</div>
                </div>
                <div class="flex items-center gap-1.5">
                  <button
                    type="button"
                    onclick={() => recallCart(originalIndex)}
                    class="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs"
                  >
                    Muat Kembali
                  </button>
                  <button
                    type="button"
                    onclick={() => {
                      heldCarts.splice(originalIndex, 1);
                      persistHeldCarts();
                    }}
                    class="p-1.5 text-slate-400 hover:text-red-600"
                    title="Hapus"
                  >
                    <Trash2 class="w-4 h-4" />
                  </button>
                </div>
              </div>
            {/each}
          </div>
        {/if}
      {/if}

      <div class="pt-2 border-t border-slate-100 flex justify-end">
        <button
          type="button"
          onclick={() => (showHeldModal = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold"
        >
          Tutup (Esc)
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL: KAS KELUAR / PETTY CASH (F5) -->
{#if showPettyCashModal}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <DollarSign class="w-4 h-4 text-amber-600" />
          <span>Input Kas Keluar / Kas Kecil (F5)</span>
        </h3>
        <button onclick={() => (showPettyCashModal = false)} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="space-y-3 text-xs">
        <div>
          <label for="pos-petty-amount" class="font-bold text-slate-700 block mb-1">Nominal Pengeluaran (Rp):</label>
          <input
            bind:this={pettyCashAmountInputEl}
            id="pos-petty-amount"
            type="number"
            min="0"
            bind:value={pettyCashAmount}
            placeholder="0"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono font-bold text-slate-900"
          />
        </div>

        <div>
          <label for="pos-petty-reason" class="font-bold text-slate-700 block mb-1">Keperluan / Keterangan:</label>
          <input
            id="pos-petty-reason"
            type="text"
            bind:value={pettyCashReason}
            placeholder="Contoh: Beli plastik kresek, air galon apotek..."
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
          />
        </div>
      </div>

      <div class="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (showPettyCashModal = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold transition-all {pettyCashBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleSavePettyCash}
          class="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-all {pettyCashBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-amber-500 scale-[1.01]' : ''}"
        >
          Simpan Kas Keluar
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL: RACIKAN / RESEP KHUSUS (F9) -->
{#if showRacikanModal}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Layers class="w-4 h-4 text-blue-600" />
          <span>Formulir Obat Racikan (F9)</span>
        </h3>
        <button onclick={() => (showRacikanModal = false)} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="space-y-3 text-xs">
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="pos-racikan-name" class="font-bold text-slate-700 block mb-1">Nama Racikan:</label>
            <input
              id="pos-racikan-name"
              type="text"
              bind:value={racikanName}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
            />
          </div>
          <div>
            <label for="pos-racikan-qty" class="font-bold text-slate-700 block mb-1">Jumlah & Satuan Jadi:</label>
            <div class="flex gap-2">
              <input
                id="pos-racikan-qty"
                type="number"
                min="1"
                bind:value={racikanPackageQty}
                class="w-20 bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 text-center font-bold"
              />
              <select
                bind:value={racikanPackageType}
                class="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-2 py-2 font-bold"
              >
                <option value="Bungkus">Bungkus (Puyer)</option>
                <option value="Kapsul">Kapsul</option>
                <option value="Botol">Botol (Sirup Campur)</option>
                <option value="Pot">Pot (Salep Racik)</option>
              </select>
            </div>
          </div>
        </div>

        <div>
          <label for="pos-racikan-instruction" class="font-bold text-slate-700 block mb-1">Aturan Pakai (Signa):</label>
          <input
            id="pos-racikan-instruction"
            type="text"
            bind:value={racikanInstruction}
            placeholder="3 x 1 sehari sesudah makan"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
          />
        </div>

        <!-- Tambah Bahan Obat -->
        <div>
          <label for="pos-racikan-ingredient-search" class="font-bold text-slate-700 block mb-1">Pilih Bahan Baku Obat:</label>
          <div class="flex gap-2">
            <input
              bind:this={racikanSearchInputEl}
              id="pos-racikan-ingredient-search"
              type="text"
              bind:value={racikanSearchQuery}
              placeholder="Cari nama obat bahan racik..."
              class="flex-1 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />
          </div>
          {#if racikanSearchQuery}
            <div class="mt-1 max-h-36 overflow-y-auto bg-slate-50 border border-slate-200 rounded-xl divide-y">
              {#each allCatalogProducts.filter((p) => p.name.toLowerCase().includes(racikanSearchQuery.toLowerCase())).slice(0, 5) as item}
                <button
                  type="button"
                  onclick={() => {
                    racikanIngredients.push({ product: item, qty: 1, unitName: item.baseUnit });
                    racikanSearchQuery = "";
                  }}
                  class="w-full p-2 text-left hover:bg-blue-50 flex items-center justify-between text-xs"
                >
                  <span class="font-bold text-slate-800">{item.name}</span>
                  <span class="text-blue-700 font-mono">Pilih</span>
                </button>
              {/each}
            </div>
          {/if}
        </div>

        <!-- Daftar Komposisi -->
        {#if racikanIngredients.length > 0}
          <div class="bg-slate-50 p-2.5 rounded-xl border border-slate-200 space-y-1.5">
            <div class="font-bold text-slate-700 text-[11px]">Komposisi Bahan:</div>
            {#each racikanIngredients as ing, ingIdx}
              <div class="flex items-center justify-between text-xs">
                <span>{ing.product.name}</span>
                <div class="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="1"
                    bind:value={ing.qty}
                    class="w-16 bg-white border border-slate-200 rounded px-1.5 py-0.5 text-center font-bold"
                  />
                  <span>{ing.unitName}</span>
                  <button
                    type="button"
                    onclick={() => racikanIngredients.splice(ingIdx, 1)}
                    class="text-red-500 p-1"
                  >
                    <X class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            {/each}
          </div>
        {/if}

        <div class="grid grid-cols-2 gap-3 pt-1">
          <div>
            <label for="pos-racikan-tuslah" class="font-bold text-slate-700 block mb-1">Jasa Racik / Tuslah (Rp):</label>
            <input
              id="pos-racikan-tuslah"
              type="number"
              bind:value={racikanTuslah}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
            />
          </div>
          <div>
            <label for="pos-racikan-embalase" class="font-bold text-slate-700 block mb-1">Embalase / Kemasan (Rp):</label>
            <input
              id="pos-racikan-embalase"
              type="number"
              bind:value={racikanEmbalase}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
            />
          </div>
        </div>
      </div>

      <div class="pt-2 border-t border-slate-100 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => (showRacikanModal = false)}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold transition-all {racikanBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleAddRacikanToCart}
          class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition-all {racikanBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          Masukkan ke Transaksi
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL: PILIH PELANGGAN (F8) -->
{#if showCustomerModal}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <User class="w-4 h-4 text-blue-600" />
          <span>Pilih Pelanggan / Pasien (F8)</span>
        </h3>
        <button onclick={handleDismissCustomerModal} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Search Filter -->
      <div class="pb-1 flex-shrink-0">
        <div class="relative flex items-center">
          <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            bind:this={customerSearchInputEl}
            type="text"
            bind:value={customerSearchQuery}
            placeholder="Cari nama pelanggan, kode, telepon, atau alamat..."
            class="w-full pl-9 pr-8 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
          />
          {#if customerSearchQuery}
            <button
              type="button"
              onclick={() => { customerSearchQuery = ""; customerSearchInputEl?.focus(); }}
              class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X class="w-4 h-4" />
            </button>
          {/if}
        </div>
      </div>

      {#if filteredCustomers.length === 0}
        <div class="py-8 text-center text-slate-400 text-xs">
          Tidak ada pelanggan yang cocok dengan pencarian "{customerSearchQuery}".
        </div>
      {:else}
        <div class="space-y-2 max-h-80 overflow-y-auto text-xs">
          {#each filteredCustomers as cust, cIdx}
            <button
              type="button"
              onclick={() => handleSelectCustomer(cust)}
              class="w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between {selectedCustomerIndex === cIdx ? 'bg-blue-100 border-blue-400 ring-2 ring-blue-500/40 shadow-xs' : selectedCustomerId === cust.id ? 'bg-blue-50/80 border-blue-300' : 'bg-slate-50 border-slate-200 hover:bg-blue-50'}"
            >
              <div>
                <div class="font-bold text-slate-900">{cust.name}</div>
                <div class="text-[10px] text-slate-500 font-mono">{cust.code} &bull; {cust.phone || "-"}</div>
                <div class="text-[10px] text-slate-400 truncate max-w-[220px]">{cust.address || "-"}</div>
              </div>
              <span class="px-2 py-0.5 rounded text-[10px] font-bold uppercase {cust.priceTier === 'wholesale' ? 'bg-purple-100 text-purple-700' : cust.priceTier === 'member' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-700'}">
                {cust.priceTier}
              </span>
            </button>
          {/each}
        </div>
      {/if}

      <div class="pt-2 border-t border-slate-100 flex justify-end">
        <button
          type="button"
          onclick={handleDismissCustomerModal}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold"
        >
          Tutup (Esc)
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL: PILIH DOKTER -->
{#if showDoctorModal}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Stethoscope class="w-4 h-4 text-blue-600" />
          <span>Pilih Dokter Penulis Resep</span>
        </h3>
        <button onclick={handleDismissDoctorModal} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Search Filter -->
      <div class="pb-1 flex-shrink-0">
        <div class="relative flex items-center">
          <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            bind:this={doctorSearchInputEl}
            type="text"
            bind:value={doctorSearchQuery}
            placeholder="Cari nama dokter, SIP, rumah sakit / klinik..."
            class="w-full pl-9 pr-8 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
          />
          {#if doctorSearchQuery}
            <button
              type="button"
              onclick={() => { doctorSearchQuery = ""; doctorSearchInputEl?.focus(); }}
              class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X class="w-4 h-4" />
            </button>
          {/if}
        </div>
      </div>

      {#if filteredDoctors.length === 0}
        <div class="py-8 text-center text-slate-400 text-xs">
          Tidak ada dokter yang cocok dengan pencarian "{doctorSearchQuery}".
        </div>
      {:else}
        <div class="space-y-2 max-h-80 overflow-y-auto text-xs">
          {#each filteredDoctors as doc, dIdx}
            <button
              type="button"
              onclick={() => handleSelectDoctor(doc)}
              class="w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between {selectedDoctorIndex === dIdx ? 'bg-blue-100 border-blue-400 ring-2 ring-blue-500/40 shadow-xs' : 'bg-slate-50 border-slate-200 hover:bg-blue-50'}"
            >
              <div>
                <div class="font-bold text-slate-900">{doc.name}</div>
                <div class="text-[10px] text-slate-500 font-mono">SIP: {doc.sip}</div>
                <div class="text-[10px] text-slate-400">{doc.hospital || "Praktik Mandiri"}</div>
              </div>
              <span class="text-blue-700 font-bold text-xs">Pilih</span>
            </button>
          {/each}
        </div>
      {/if}

      <div class="pt-2 border-t border-slate-100 flex justify-end">
        <button
          type="button"
          onclick={handleDismissDoctorModal}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold"
        >
          Tutup (Esc)
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL: REKONSILIASI & SHIFT KASIR (F10) -->
{#if isShiftModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Clock class="w-4 h-4 text-blue-600" />
          <span>Rekonsiliasi & Shift Kasir (F10)</span>
        </h3>
        <button onclick={() => (isShiftModalOpen = false)} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      {#if shiftClosureSuccess}
        <div class="p-3 bg-emerald-50 text-emerald-800 rounded-xl text-xs font-bold border border-emerald-200 flex items-center gap-2">
          <CheckCircle2 class="w-4 h-4 text-emerald-600" />
          <span>{shiftClosureSuccess}</span>
        </div>
      {:else if !activeShift}
        <div class="space-y-3 text-xs">
          <div class="bg-amber-50 p-3 rounded-xl border border-amber-200 text-amber-900 space-y-1">
            <span class="font-bold flex items-center gap-1.5">
              <AlertCircle class="w-4 h-4 text-amber-600" />
              Shift Kasir Belum Dibuka
            </span>
            <p class="text-[11px] text-amber-700">
              Pilih jadwal shift kerja Anda dan masukkan modal awal kas di laci untuk memulai transaksi.
            </p>
          </div>

          <div>
            <label for="pos-shift-select" class="font-bold text-slate-700 block mb-1">Pilihan Shift:</label>
            <select
              id="pos-shift-select"
              bind:value={selectedShiftValue}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-bold"
            >
              {#each SHIFT_TEMPLATES as t}
                <option value={t.value}>{t.label}</option>
              {/each}
            </select>
          </div>

          <div>
            <label for="pos-shift-initial-cash" class="font-bold text-slate-700 block mb-1">Modal Awal Kas di Laci (Rp):</label>
            <input
              bind:this={shiftInitialCashInputEl}
              id="pos-shift-initial-cash"
              type="number"
              bind:value={shiftInitialCash}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-slate-900 text-sm"
            />
          </div>

          <div>
            <label for="pos-shift-notes-input" class="font-bold text-slate-700 block mb-1">Catatan Buka Shift (Opsional):</label>
            <input
              id="pos-shift-notes-input"
              type="text"
              bind:value={shiftNotes}
              placeholder="Contoh: Pecahan uang kecil..."
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2">
          <button
            type="button"
            onclick={() => (isShiftModalOpen = false)}
            class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs transition-all {shiftModalBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={handleOpenShift}
            class="px-4 py-2 rounded-xl bg-[#0c2e7a] hover:bg-[#091b42] text-white font-bold text-xs transition-all {shiftModalBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
          >
            Buka Shift Sekarang
          </button>
        </div>
      {:else}
        <div class="space-y-3 text-xs">
          <div class="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
            <div class="flex justify-between text-slate-600">
              <span>Modal Awal Kas:</span>
              <span class="font-mono font-bold text-slate-800">Rp {shiftInitialCash.toLocaleString("id-ID")}</span>
            </div>
            <div class="flex justify-between text-slate-600">
              <span>Penjualan Tunai:</span>
              <span class="font-mono font-bold text-emerald-600">+ Rp {shiftCashSales.toLocaleString("id-ID")}</span>
            </div>
            {#if shiftPettyCashOut > 0}
              <div class="flex justify-between text-amber-800">
                <span>Pengeluaran Kas Kecil:</span>
                <span class="font-mono font-bold text-red-600">- Rp {shiftPettyCashOut.toLocaleString("id-ID")}</span>
              </div>
            {/if}
            <div class="pt-2 border-t border-slate-200 flex justify-between font-bold text-blue-900">
              <span>Uang Seharusnya di Laci:</span>
              <span class="font-mono text-sm">Rp {shiftExpectedCash.toLocaleString("id-ID")}</span>
            </div>
          </div>

          <div>
            <label for="pos-shift-actual-cash" class="font-bold text-slate-700 block mb-1">Fisik Kas Aktual di Laci (Rp):</label>
            <input
              bind:this={shiftActualCashInputEl}
              id="pos-shift-actual-cash"
              type="number"
              bind:value={shiftActualCash}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-slate-900 text-sm"
            />
          </div>

          <div class="p-2.5 rounded-xl border text-xs font-bold flex justify-between items-center {shiftDiscrepancy === 0 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-600 border-red-200'}">
            <span>Selisih Kas Fisik:</span>
            <span class="font-mono">{shiftDiscrepancy === 0 ? 'Seimbang (Rp 0)' : `Selisih Rp ${shiftDiscrepancy.toLocaleString('id-ID')}`}</span>
          </div>
        </div>

        <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2">
          <button
            type="button"
            onclick={() => (isShiftModalOpen = false)}
            class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs transition-all {shiftModalBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={handleCloseShift}
            class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs transition-all {shiftModalBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-red-500 scale-[1.01]' : ''}"
          >
            Tutup Shift Kasir
          </button>
        </div>
      {/if}
    </div>
  </div>
{/if}

<!-- MODAL: CEK HARGA & KATALOG SEMUA STOK (F3) -->
{#if showPriceCheckModal}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/60 backdrop-blur-md z-[100] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-4xl w-full p-4 sm:p-5 shadow-2xl border border-slate-200 flex flex-col max-h-[92vh] my-auto">
      <!-- Header Modal -->
      <div class="flex items-center justify-between pb-2.5 border-b border-slate-100 flex-shrink-0">
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold text-xs">
            F3
          </div>
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Cek Katalog & Harga Obat</span>
            </h3>
          </div>
        </div>
        <button
          onclick={() => {
            showPriceCheckModal = false;
            focusSearchInput();
          }}
          class="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
          title="Tutup (Esc)"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- Search Bar & Filters Controls -->
      <div class="py-2.5 flex-shrink-0 space-y-2">
        <div class="relative flex items-center">
          <Search class="w-4 h-4 text-blue-600 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            bind:this={priceCheckInputEl}
            type="text"
            bind:value={priceCheckSearch}
            placeholder="Cari nama obat, barcode, atau SKU..."
            class="w-full pl-9 pr-8 py-2 text-xs font-semibold rounded-xl border border-blue-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8]"
          />
          {#if priceCheckSearch}
            <button
              type="button"
              onclick={() => {
                priceCheckSearch = "";
                priceCheckInputEl?.focus();
              }}
              class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X class="w-4 h-4" />
            </button>
          {/if}
        </div>

        <!-- Filter Chips -->
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs pt-0.5">
          <!-- Ketersediaan Stok -->
          <div class="flex items-center gap-1">
            <span class="text-[10px] font-bold text-slate-400 uppercase mr-1">Stok:</span>
            <button
              type="button"
              onclick={() => (priceCheckStockFilter = "ALL")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckStockFilter === 'ALL' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
            >
              Semua ({allCatalogProducts.length.toLocaleString("id-ID")})
            </button>
            <button
              type="button"
              onclick={() => (priceCheckStockFilter = "IN_STOCK")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckStockFilter === 'IN_STOCK' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-emerald-800 hover:bg-emerald-50'}"
            >
              Ada Stok ({priceCheckStockCounts.inStock.toLocaleString("id-ID")})
            </button>
            <button
              type="button"
              onclick={() => (priceCheckStockFilter = "OUT_OF_STOCK")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckStockFilter === 'OUT_OF_STOCK' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-rose-800 hover:bg-rose-50'}"
            >
              Stok Kosong ({priceCheckStockCounts.outOfStock.toLocaleString("id-ID")})
            </button>
          </div>

          <!-- Golongan Obat -->
          <div class="flex items-center gap-1">
            <span class="text-[10px] font-bold text-slate-400 uppercase mr-1">Golongan:</span>
            <button
              type="button"
              onclick={() => (priceCheckClassFilter = "ALL")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckClassFilter === 'ALL' ? 'bg-slate-800 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}"
            >
              Semua
            </button>
            <button
              type="button"
              onclick={() => (priceCheckClassFilter = "OTC")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckClassFilter === 'OTC' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-emerald-800 hover:bg-emerald-50'}"
            >
              Bebas (G)
            </button>
            <button
              type="button"
              onclick={() => (priceCheckClassFilter = "LIMITED_OTC")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckClassFilter === 'LIMITED_OTC' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-blue-800 hover:bg-blue-50'}"
            >
              Terbatas (W)
            </button>
            <button
              type="button"
              onclick={() => (priceCheckClassFilter = "ETHICAL")}
              class="px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer {priceCheckClassFilter === 'ETHICAL' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-rose-800 hover:bg-rose-50'}"
            >
              Keras (K)
            </button>
          </div>
        </div>
      </div>

      <!-- Body: Responsive Cards Grid (Fast In-Memory Paginated Slice) -->
      <div class="flex-1 min-h-0 overflow-y-auto py-3 pr-1 scrollbar-minimalist p-4 border rounded-xl">
        {#if priceCheckFilteredProducts.length === 0}
          <div class="py-16 text-center text-slate-400 space-y-2">
            <PackageSearch class="w-10 h-10 text-slate-300 mx-auto" />
            <div class="text-xs font-bold text-slate-600">Tidak ada obat yang cocok dengan filter pencarian.</div>
            <div class="text-[11px] text-slate-400">Coba ubah kata kunci atau ganti filter stok/golongan obat.</div>
          </div>
        {:else}
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {#each priceCheckPagedProducts as product, pIdx}
              {@const stock = getAvailableStock(product)}
              {@const primaryUnit = product.units[0]}
              {@const isSelected = selectedPriceCheckIndex === pIdx}
              {@const earliestBatch = product.batches.find((b) => b.stock > 0) || product.batches[0]}
              <div class="bg-white rounded-xl border transition-all p-3 flex flex-col justify-between {isSelected ? 'border-blue-500 ring-2 ring-blue-500/40 shadow-md scale-[1.01]' : 'border-slate-200/90 shadow-2xs hover:shadow-md hover:border-blue-300'}">
                <div class="space-y-2">
                  <!-- Header: Badge & Nama Produk -->
                  <div class="flex items-start justify-between gap-1.5">
                    <div class="flex items-center gap-1.5 min-w-0">
                      <span class="w-5 h-5 rounded shrink-0 {product.drugClass === 'ETHICAL' ? 'bg-rose-100 text-rose-800' : product.drugClass === 'LIMITED_OTC' ? 'bg-blue-100 text-blue-800' : 'bg-emerald-100 text-emerald-800'} text-[10px] font-bold flex items-center justify-center">
                        {product.drugClass === 'ETHICAL' ? 'K' : product.drugClass === 'LIMITED_OTC' ? 'W' : 'G'}
                      </span>
                      <h4 class="font-bold text-xs text-slate-900 leading-snug truncate" title={product.name}>
                        {product.name}
                      </h4>
                    </div>
                    <span class="text-[10px] font-mono text-slate-400 shrink-0">
                      {product.sku}
                    </span>
                  </div>

                  <!-- Status Stok & ED -->
                  <div class="flex items-center justify-between text-xs px-2 py-1 rounded-lg {stock > 0 ? 'bg-emerald-50 text-emerald-800 border border-emerald-200/70' : 'bg-rose-50 text-rose-700 border border-rose-200/70'}">
                    <div class="flex items-center gap-1.5">
                      <span class="w-2 h-2 rounded-full {stock > 0 ? 'bg-emerald-500' : 'bg-rose-500'}"></span>
                      <span class="font-bold text-[11px]">
                        {stock > 0 ? `${stock} ${product.baseUnit}` : 'Stok Habis (0)'}
                      </span>
                    </div>
                    {#if stock > 0 && earliestBatch}
                      <span class="text-[10px] font-mono text-slate-500">
                        ED: {earliestBatch.expiryDate}
                      </span>
                    {/if}
                  </div>

                  <!-- Rincian Harga 4 Tier (Umum, Resep, Member, Grosir) -->
                  <div class="bg-slate-50 border border-slate-200/80 rounded-lg p-2 text-[11px] font-mono space-y-1">
                    <div class="flex justify-between items-center text-[10px] text-slate-400 border-b border-slate-200/60 pb-0.5">
                      <span>Harga ({primaryUnit?.unit || product.baseUnit}):</span>
                    </div>
                    <div class="grid grid-cols-2 gap-x-2 gap-y-0.5">
                      <div class="flex justify-between">
                        <span class="text-slate-500">Umum:</span>
                        <span class="font-bold text-slate-900">Rp {Math.round(primaryUnit?.prices.general || 0).toLocaleString("id-ID")}</span>
                      </div>
                      <div class="flex justify-between">
                        <span class="text-blue-600">Resep:</span>
                        <span class="font-bold text-blue-800">Rp {Math.round(primaryUnit?.prices.prescription || primaryUnit?.prices.general || 0).toLocaleString("id-ID")}</span>
                      </div>
                      <div class="flex justify-between">
                        <span class="text-amber-600">Member:</span>
                        <span class="font-bold text-amber-800">Rp {Math.round(primaryUnit?.prices.member || primaryUnit?.prices.general || 0).toLocaleString("id-ID")}</span>
                      </div>
                      <div class="flex justify-between">
                        <span class="text-purple-600">Grosir:</span>
                        <span class="font-bold text-purple-800">Rp {Math.round(primaryUnit?.prices.wholesale || primaryUnit?.prices.general || 0).toLocaleString("id-ID")}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Action Button -->
                <div class="pt-2">
                  {#if stock > 0}
                    <button
                      type="button"
                      onclick={() => selectFromPriceCheck(product)}
                      class="w-full py-1.5 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                    >
                      <ShoppingCart class="w-3.5 h-3.5" />
                      <span>Pilih ke Keranjang</span>
                    </button>
                  {:else}
                    <button
                      type="button"
                      disabled
                      class="w-full py-1.5 px-3 rounded-lg bg-slate-100 text-slate-400 font-bold text-xs flex items-center justify-center cursor-not-allowed border border-slate-200"
                    >
                      Stok Kosong di Cabang
                    </button>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>

      <!-- Pagination Controls Bar -->
      {#if priceCheckFilteredProducts.length > 0}
        <div class="flex items-center justify-between pt-2.5 px-1 flex-shrink-0 text-xs">
          <div class="text-[11px] text-slate-500 font-medium">
            Menampilkan <span class="font-bold text-slate-700">{((priceCheckPage - 1) * PRICE_CHECK_PAGE_SIZE) + 1} - {Math.min(priceCheckPage * PRICE_CHECK_PAGE_SIZE, priceCheckFilteredProducts.length)}</span> dari <span class="font-bold text-slate-700">{priceCheckFilteredProducts.length.toLocaleString("id-ID")}</span> obat
          </div>

          <div class="flex items-center gap-1.5">
            <button
              type="button"
              disabled={priceCheckPage <= 1}
              onclick={prevPriceCheckPage}
              class="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
              title="Halaman Sebelumnya (PageUp)"
            >
              &larr; Prev
            </button>
            <div class="flex items-center gap-1 px-1">
              <span class="text-xs font-bold text-slate-800">{priceCheckPage}</span>
              <span class="text-xs text-slate-400">/</span>
              <span class="text-xs font-semibold text-slate-500">{priceCheckTotalPages}</span>
            </div>
            <button
              type="button"
              disabled={priceCheckPage >= priceCheckTotalPages}
              onclick={nextPriceCheckPage}
              class="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:bg-slate-100 cursor-pointer"
              title="Halaman Selanjutnya (PageDown)"
            >
              Next &rarr;
            </button>
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}

<!-- MODAL: DAFTAR PINTASAN KEYBOARD (F1) -->
{#if showShortcutModal}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Keyboard class="w-4 h-4 text-blue-600" />
          <span>Panduan Pintasan Keyboard Kasir (Sortcut)</span>
        </h3>
        <button onclick={() => (showShortcutModal = false)} class="text-slate-400 hover:text-slate-600 p-1">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="space-y-3 text-xs">
        <!-- Shortcut Mode Transaksi -->
        <div>
          <div class="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Pintasan Mode Transaksi</div>
          <div class="grid grid-cols-2 gap-1.5">
            <div class="p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span class="font-bold text-slate-900 pl-2">Buka Panel Transaksi</span>
              <kbd class="px-1.5 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">Alt</kbd>
            </div>
            <div class="p-2 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-between">
              <span class="font-bold text-emerald-900">🟢 1. Penjualan Umum</span>
              <kbd class="px-1.5 py-0.5 rounded bg-white font-mono font-bold text-emerald-800 border">Alt+1</kbd>
            </div>
            <div class="p-2 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-between">
              <span class="font-bold text-blue-900">🔵 2. Resep Dokter</span>
              <kbd class="px-1.5 py-0.5 rounded bg-white font-mono font-bold text-blue-800 border">Alt+2</kbd>
            </div>
            <div class="p-2 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between">
              <span class="font-bold text-amber-900">🟡 3. Pelanggan Member</span>
              <kbd class="px-1.5 py-0.5 rounded bg-white font-mono font-bold text-amber-800 border">Alt+3</kbd>
            </div>
            <div class="p-2 rounded-lg bg-purple-50 border border-purple-200 flex items-center justify-between">
              <span class="font-bold text-purple-900">🟣 4. Grosir / Faskes</span>
              <kbd class="px-1.5 py-0.5 rounded bg-white font-mono font-bold text-purple-800 border">Alt+4</kbd>
            </div>
            <div class="p-2 rounded-lg bg-orange-50 border border-orange-200 flex items-center justify-between">
              <span class="font-bold text-orange-900">🟠 5. Pesanan Antar / DO</span>
              <kbd class="px-1.5 py-0.5 rounded bg-white font-mono font-bold text-orange-800 border">Alt+5</kbd>
            </div>
          </div>
        </div>

        <!-- Shortcut Function Keys -->
        <div class="pt-2 border-t border-slate-100">
          <div class="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Pintasan Operasional</div>
          <div class="grid grid-cols-2 gap-2 text-xs">
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Bantuan Panduan</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F1</kbd>
            </div>
            <div class="p-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-emerald-900 font-bold">
              <span>Simpan & Bayar</span>
              <kbd class="px-2 py-0.5 rounded bg-emerald-600 text-white font-mono font-bold">F2</kbd>
            </div>
            <div class="p-2 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-between text-blue-900 font-bold">
              <span>Cek Harga & Katalog Stok</span>
              <kbd class="px-2 py-0.5 rounded bg-blue-600 text-white font-mono font-bold">F3</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Batal / Reset Transaksi</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F4</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Kas Keluar / Kas Kecil</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F5</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Pending (Parkir Transaksi)</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F6</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Recall (Muat Parkir)</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F7</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Pilih Pasien / Pelanggan</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F8</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Obat Racikan / Resep</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F9</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Shift Kasir & Rekap</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F10</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Retur Penjualan</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F11</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Kunci Layar Kasir</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F12</kbd>
            </div>
          </div>
        </div>
      </div>

      <div class="pt-2 border-t border-slate-100 flex justify-end">
        <button
          type="button"
          onclick={() => (showShortcutModal = false)}
          class="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold text-xs cursor-pointer ring-2 ring-offset-2 ring-blue-500 transition-all scale-[1.01]"
        >
          Mengerti (Esc)
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL: PILIH CABANG OPERASIONAL POS -->
{#if showBranchModal}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/60 backdrop-blur-md z-[110] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] my-auto animate-fadeIn">
      <!-- Modal Header -->
      <div class="flex items-center justify-between pb-3 border-b border-slate-100 flex-shrink-0">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center border border-blue-100 shadow-2xs">
            <Store class="w-5 h-5" />
          </div>
          <div>
            <h3 id="branch-modal-title" class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Pilih Cabang Operasional Kasir</span>
            </h3>
            <p class="text-[11px] text-slate-500">
              Pilih untuk memuat stok fisik dan lokasi transaksi POS.
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => {
            showBranchModal = false;
            focusSearchInput();
          }}
          class="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
          title="Tutup (Esc)"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- Search Filter -->
      <div class="pt-3 pb-1 flex-shrink-0">
        <div class="relative flex items-center">
          <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            bind:this={branchSearchInputEl}
            type="text"
            bind:value={branchSearchQuery}
            placeholder="Cari kode, nama cabang, atau alamat..."
            class="w-full pl-9 pr-8 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
          />
          {#if branchSearchQuery}
            <button
              type="button"
              onclick={() => { branchSearchQuery = ""; branchSearchInputEl?.focus(); }}
              class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X class="w-4 h-4" />
            </button>
          {/if}
        </div>
      </div>

      <!-- Branch Cards List -->
      <div class="py-3 overflow-y-auto no-scrollbar space-y-2.5 max-h-[55vh] pr-1">
        {#if filteredBranches.length === 0}
          <div class="text-center py-8 text-xs text-slate-400">
            Tidak ada cabang yang cocok dengan pencarian "{branchSearchQuery}"
          </div>
        {:else}
          {#each filteredBranches as branch, bIdx (branch.id)}
            {@const isCurrent = branch.id === selectedBranchId}
            {@const isNavSelected = selectedBranchIndex === bIdx}
            <button
              type="button"
              onclick={async () => {
                showBranchModal = false;
                if (!isCurrent) {
                  await handleBranchSwitch(branch.id);
                }
                focusSearchInput();
              }}
              class="w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start justify-between gap-3 {isNavSelected ? 'ring-2 ring-blue-500/50 bg-blue-50 border-[#1d63d8] shadow-xs' : isCurrent ? 'bg-blue-50/70 border-[#1d63d8] ring-2 ring-blue-500/20 shadow-xs' : 'bg-white hover:bg-slate-50/90 border-slate-200 hover:border-blue-300'}"
            >
              <div class="flex items-start gap-3">
                <div class="w-9 h-9 rounded-lg flex items-center justify-center font-black text-xs flex-shrink-0 mt-0.5 {isCurrent ? 'bg-[#0c2e7a] text-white shadow-2xs' : 'bg-slate-100 text-slate-700 border border-slate-200'}">
                  {branch.code || "BR"}
                </div>
                <div class="space-y-1">
                  <div class="flex items-center gap-2">
                    <span class="text-xs sm:text-sm font-bold text-slate-900 leading-tight">
                      {branch.name}
                    </span>
                  </div>
                  {#if branch.address || branch.sia}
                    <div class="flex items-center gap-3 text-[10px] text-slate-400">
                      {#if branch.address}
                        <span class="flex items-center gap-1">
                          <MapPin class="w-2.5 h-2.5" />
                          <span class="truncate max-w-[240px]">{branch.address}</span>
                        </span>
                      {:else if branch.sia}
                        <span>SIA: {branch.sia}</span>
                      {/if}
                    </div>
                  {/if}
                </div>
              </div>

              <div class="flex-shrink-0 pt-1">
                {#if isCurrent}
                  <div class="flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-100 text-emerald-800 font-bold text-[10px] border border-emerald-200 shadow-2xs">
                    <Check class="w-3 h-3" />
                    <span>Aktif</span>
                  </div>
                {:else}
                  <div class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-600 font-bold text-[10px] border border-slate-200 transition-all">
                    Pilih
                  </div>
                {/if}
              </div>
            </button>
          {/each}
        {/if}
      </div>
    </div>
  </div>
{/if}

<!-- MODAL: PIN LOCK SCREEN (F12) -->
{#if isTerminalLocked}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-slate-900/95 backdrop-blur-xl z-[120] flex items-center justify-center p-4 overflow-y-auto"
    role="dialog"
  >
    <div class="bg-white/10 border border-white/20 rounded-3xl p-6 sm:p-8 max-w-sm w-full text-center text-white space-y-4 shadow-2xl backdrop-blur-2xl">
      <div class="w-16 h-16 rounded-full bg-gradient-to-tr from-rose-600 to-blue-600 mx-auto flex items-center justify-center shadow-lg border border-white/30">
        <Lock class="w-7 h-7 text-white" />
      </div>

      <div>
        <h3 class="text-base font-bold">Terminal Kasir Terkunci (F12)</h3>
        <p class="text-xs text-slate-300 mt-1">Masukkan 6-digit PIN kasir untuk membuka</p>
      </div>

      <div class="flex items-center justify-center gap-3 py-2">
        {#each [0, 1, 2, 3, 4, 5] as i}
          <div class="w-3.5 h-3.5 rounded-full transition-all duration-150 {i < pinInput.length ? 'bg-white scale-110 shadow-[0_0_8px_rgba(255,255,255,0.8)]' : 'bg-white/20 border border-white/30'}"></div>
        {/each}
      </div>

      {#if pinError}
        <div class="text-xs font-bold text-rose-300 bg-rose-500/20 py-1.5 px-3 rounded-xl border border-rose-400/30">
          PIN tidak sesuai! Silakan coba lagi.
        </div>
      {/if}

      <div class="grid grid-cols-3 gap-2.5 max-w-[240px] mx-auto text-base font-bold">
        {#each ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as d}
          <button
            type="button"
            onclick={() => enterPinDigit(d)}
            class="h-12 rounded-2xl bg-white/10 hover:bg-white/20 active:bg-white/30 border border-white/15 transition-all text-white flex items-center justify-center"
          >
            {d}
          </button>
        {/each}
        <button
          type="button"
          onclick={clearPin}
          class="h-12 rounded-2xl bg-white/5 hover:bg-white/15 text-slate-300 text-xs font-bold"
        >
          Reset
        </button>
        <button
          type="button"
          onclick={() => enterPinDigit("0")}
          class="h-12 rounded-2xl bg-white/10 hover:bg-white/20 active:bg-white/30 border border-white/15 transition-all text-white flex items-center justify-center"
        >
          0
        </button>
        <button
          type="button"
          onclick={deletePinLast}
          class="h-12 rounded-2xl bg-white/5 hover:bg-white/15 text-slate-300 text-xs font-bold"
        >
          Hapus
        </button>
      </div>

      <p class="text-[11px] text-slate-400">
        Bisa diketik via <span class="text-slate-200 font-semibold">Keyboard Numpad</span> atau <span class="text-slate-200 font-semibold">Esc</span>
      </p>
    </div>
  </div>
{/if}
