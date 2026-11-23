<script lang="ts">
  import { onMount, onDestroy, tick } from "svelte";
  import { afterNavigate, beforeNavigate, goto } from "$app/navigation";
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
    calculateCashierShiftReconciliation,
    formatDenominationNotes,
    type DenominationCounts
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
  import CashDenominationCounter from "$lib/components/pos/CashDenominationCounter.svelte";
  import {
    Search,
    ShoppingCart,
    Trash2,
    Ban,
    Plus,
    Minus,
    ArrowLeft,
    ArrowDownLeft,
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
    Eye,
    EyeOff,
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
    Minimize2,
    Banknote,
    Coins,
    History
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
  function generateInvoiceNo(tier?: PriceTier): string {
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const rnd = Math.floor(1000 + Math.random() * 9000);
    const prefix = tier === "prescription" ? "RSP" : "INV";
    return `${prefix}/${ymd}/${rnd}`;
  }

  let currentInvoiceNo = $state(generateInvoiceNo());
  let currentTransactionId = $state(
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : "01931818-" + Date.now().toString(16).padStart(12, "0")
  );
  let liveClock = $state(new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
  let liveDate = $state(new Date().toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" }));
  let clockInterval: any = null;

  function toValidPriceTier(tier?: any): PriceTier {
    if (!tier || typeof tier !== "string") return "general";
    const t = tier.toLowerCase().trim();
    if (t === "resep" || t === "prescription") return "prescription";
    if (t === "grosir" || t === "wholesale") return "wholesale";
    if (t === "member") return "member";
    if (t === "delivery" || t === "antar") return "delivery";
    return "general";
  }

  // 3. Dynamic Sales Mode Configuration
  const RAW_MODE_CONFIG: Record<PriceTier, {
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

  const MODE_CONFIG: Record<string, {
    name: string;
    shortName: string;
    badge: string;
    badgeBg: string;
    badgeText: string;
    borderActive: string;
    accentColor: string;
    hint: string;
  }> = new Proxy(RAW_MODE_CONFIG as any, {
    get(target, prop: string) {
      if (typeof prop === "string" && prop in target) return target[prop];
      const valid = toValidPriceTier(prop);
      return target[valid] || target.general;
    }
  });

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
  let shippingCost = $state<number>(0);
  let couriers = $state<any[]>([]);
  const defaultClinicServices = [
    { id: "srv-gds", code: "GULA_DARAH", name: "Cek Gula Darah Sewaktu (GDS)", category: "PEMERIKSAAN", tariff: 15000, description: "Pemeriksaan kadar glukosa darah kapiler." },
    { id: "srv-kolesterol", code: "KOLESTEROL", name: "Cek Kolesterol Total", category: "PEMERIKSAAN", tariff: 25000, description: "Pemeriksaan kolesterol total kapiler." },
    { id: "srv-asamurat", code: "ASAM_URAT", name: "Cek Asam Urat (Uric Acid)", category: "PEMERIKSAAN", tariff: 15000, description: "Pemeriksaan kadar asam urat kapiler." },
    { id: "srv-tensi", code: "TENSI_DARAH", name: "Pemeriksaan Tekanan Darah (Tensi)", category: "PEMERIKSAAN", tariff: 5000, description: "Pemeriksaan tekanan darah digital/tensimeter." },
    { id: "srv-injeksi", code: "INJEKSI_VIT", name: "Jasa Injeksi / Suntik Vitamin", category: "TINDAKAN", tariff: 20000, description: "Jasa penyuntikan obat/vitamin." },
    { id: "srv-verband", code: "GANTI_VERBAND", name: "Perawatan Luka & Ganti Verband", category: "TINDAKAN", tariff: 30000, description: "Pembersihan luka minor & ganti perban." },
    { id: "srv-konsul", code: "KONSULTASI_PIO", name: "Konsultasi Apoteker Khusus (PIO)", category: "KONSULTASI", tariff: 10000, description: "Konseling mendalam mengenai obat." }
  ];
  let clinicServices = $state<any[]>(defaultClinicServices);

  // Jasa / Tindakan Layanan Apotek / Klinik
  let serviceFee = $state<number>(0);
  let serviceFeeNote = $state<string>("");
  let selectedServiceId = $state<string | null>(null);
  let showServiceFeeModal = $state<boolean>(false);
  let modalServiceFee = $state<number>(0);
  let modalServiceFeeNote = $state<string>("");
  let modalSelectedServiceId = $state<string | null>(null);

  function openServiceFeeModal() {
    modalServiceFee = serviceFee;
    modalServiceFeeNote = serviceFeeNote;
    modalSelectedServiceId = selectedServiceId;
    showServiceFeeModal = true;
  }

  function selectPresetService(srv: any) {
    modalSelectedServiceId = srv.id;
    modalServiceFee = Number(srv.tariff ?? srv.fee ?? 0);
    modalServiceFeeNote = srv.name || srv.serviceName || srv.code || "";
  }

  function applyServiceFee() {
    const fee = Number(modalServiceFee || 0);
    const note = (modalServiceFeeNote || "Tindakan / Layanan Medis").trim();
    if (fee <= 0) {
      alertStore.warning("Nominal Jasa", "Masukkan nominal biaya jasa lebih dari 0.");
      return;
    }

    const serviceProd = allCatalogProducts.find((p) => p.sku === "SYS-JASA") || {
      id: "a78e5455-573c-417f-8255-3add9cb0f98d",
      sku: "SYS-JASA",
      name: "Biaya Jasa / Tindakan Medis",
      baseUnit: "LAYANAN",
      productType: "SERVICE" as any,
      units: [{ unit: "LAYANAN", multiplier: 1, prices: { general: fee } }],
      batches: [
        {
          id: "batch-service-jasa",
          batchNumber: "LAYANAN",
          expiryDate: "2099-12-31",
          stock: 999999
        }
      ]
    };
    productMap.set(serviceProd.id, serviceProd as any);

    const existingIdx = cart.findIndex((i) => i.sku === "SYS-JASA" && !i.isVoided);
    if (existingIdx >= 0) {
      cart[existingIdx].name = `[JASA] ${note}`;
      cart[existingIdx].unitPrice = fee;
      cart[existingIdx].subtotal = cart[existingIdx].quantity * fee;
      cart[existingIdx].dosageRules = note;
    } else {
      cart.push({
        productId: serviceProd.id,
        sku: "SYS-JASA",
        name: `[JASA] ${note}`,
        selectedUnit: "LAYANAN",
        multiplier: 1,
        priceTier: currentPriceTier,
        unitPrice: fee,
        quantity: 1,
        discountPercent: 0,
        discountAmount: 0,
        subtotal: fee,
        batches: [
          {
            batchId: `service-${Date.now()}`,
            batchNumber: "LAYANAN",
            expiryDate: "2099-12-31",
            quantity: 1
          }
        ],
        dosageRules: note
      });
    }

    serviceFee = fee;
    serviceFeeNote = note;
    selectedServiceId = modalSelectedServiceId;
    showServiceFeeModal = false;
    alertStore.toast(`Jasa "${note}" (Rp ${fee.toLocaleString("id-ID")}) dimasukkan ke keranjang.`, "success");
    focusSearchInput();
  }

  function removeServiceFee() {
    serviceFee = 0;
    serviceFeeNote = "";
    selectedServiceId = null;
    modalServiceFee = 0;
    modalServiceFeeNote = "";
    modalSelectedServiceId = null;
    showServiceFeeModal = false;
    const existingIdx = cart.findIndex((i) => i.sku === "SYS-JASA" && !i.isVoided);
    if (existingIdx >= 0) {
      cart.splice(existingIdx, 1);
    }
    focusSearchInput();
  }

  // Pengiriman & Ongkir Modal
  let showShippingModal = $state(false);
  let modalCourierName = $state("Kurir Internal Apotek");
  let modalShippingCost = $state(5000);
  let modalDeliveryAddress = $state("");
  let modalDeliveryPhone = $state("");

  function openShippingModal() {
    modalCourierName = courierName || (couriers[0]?.name ?? "Kurir Internal Apotek");
    modalShippingCost = shippingCost || Number(couriers[0]?.defaultFee || couriers[0]?.defaultCost || 5000);
    modalDeliveryAddress = deliveryAddress;
    modalDeliveryPhone = deliveryRecipientPhone;
    showShippingModal = true;
  }

  function selectPresetCourier(c: any) {
    modalCourierName = c.name;
    modalShippingCost = Number(c.defaultFee || c.defaultCost || 0);
  }

  function applyShippingFee() {
    const cost = Number(modalShippingCost || 0);
    const cName = (modalCourierName || "Kurir Pengantar").trim();
    if (cost <= 0) {
      alertStore.warning("Nominal Ongkir", "Masukkan nominal ongkir lebih dari 0.");
      return;
    }

    const ongkirProd = allCatalogProducts.find((p) => p.sku === "SYS-ONGKIR") || {
      id: "7341b57c-1c09-430f-ae2f-986100b6a462",
      sku: "SYS-ONGKIR",
      name: "Biaya Pengiriman & Kurir",
      baseUnit: "PENGIRIMAN",
      units: [{ unit: "PENGIRIMAN", multiplier: 1, prices: { general: cost } }],
      batches: []
    };
    productMap.set(ongkirProd.id, ongkirProd as any);

    courierName = cName;
    shippingCost = cost;
    if (modalDeliveryAddress) deliveryAddress = modalDeliveryAddress;
    if (modalDeliveryPhone) deliveryRecipientPhone = modalDeliveryPhone;

    const existingIdx = cart.findIndex((i) => i.sku === "SYS-ONGKIR" && !i.isVoided);
    const note = modalDeliveryAddress ? `${cName} - Alamat: ${modalDeliveryAddress}` : cName;
    if (existingIdx >= 0) {
      cart[existingIdx].name = `[ONGKIR] ${cName}`;
      cart[existingIdx].unitPrice = cost;
      cart[existingIdx].subtotal = cart[existingIdx].quantity * cost;
      cart[existingIdx].dosageRules = note;
    } else {
      cart.push({
        productId: ongkirProd.id,
        sku: "SYS-ONGKIR",
        name: `[ONGKIR] ${cName}`,
        selectedUnit: "PENGIRIMAN",
        multiplier: 1,
        priceTier: currentPriceTier,
        unitPrice: cost,
        quantity: 1,
        discountPercent: 0,
        discountAmount: 0,
        subtotal: cost,
        batches: [
          {
            batchId: `shipping-${Date.now()}`,
            batchNumber: "DELIVERY",
            expiryDate: "2099-12-31",
            quantity: 1
          }
        ],
        dosageRules: note
      });
    }

    showShippingModal = false;
    alertStore.toast(`Ongkir "${cName}" (Rp ${cost.toLocaleString("id-ID")}) dimasukkan ke keranjang.`, "success");
    focusSearchInput();
  }

  function removeShippingFee() {
    shippingCost = 0;
    showShippingModal = false;
    const existingIdx = cart.findIndex((i) => i.sku === "SYS-ONGKIR" && !i.isVoided);
    if (existingIdx >= 0) {
      cart.splice(existingIdx, 1);
    }
    focusSearchInput();
  }

  function onCourierChange(cName: string) {
    courierName = cName;
    const found = couriers.find((c: any) => c.name === cName);
    if (found && Number(found.defaultCost || found.defaultFee || 0) > 0 && Number(shippingCost || 0) === 0) {
      shippingCost = Number(found.defaultCost || found.defaultFee);
    }
  }

  // Sinkronisasi otomatis alamat antar dari card ke item keranjang SYS-ONGKIR
  $effect(() => {
    const addr = deliveryAddress;
    const cName = courierName;
    const existingIdx = cart.findIndex((i) => i.sku === "SYS-ONGKIR" && !i.isVoided);
    if (existingIdx >= 0) {
      const note = addr ? `${cName} - Alamat: ${addr}` : cName;
      if (cart[existingIdx].dosageRules !== note) {
        cart[existingIdx].dosageRules = note;
      }
    }
  });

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

  // Doctor Selection & Management State
  let showAddDoctorForm = $state(false);
  let newDoctorName = $state("");
  let newDoctorSip = $state("");
  let newDoctorSpecialization = $state("");
  let newDoctorHospital = $state("");
  let newDoctorPhone = $state("");
  let isSavingDoctor = $state(false);
  let isLoadingDoctors = $state(false);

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
            (d.specialization && d.specialization.toLowerCase().includes(doctorSearchQuery.toLowerCase())) ||
            (d.hospital && d.hospital.toLowerCase().includes(doctorSearchQuery.toLowerCase()))
        )
  );

  // Focus Input Elements for Action Modals
  let pettyCashAmountInputEl = $state<HTMLInputElement | null>(null);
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
      showAddDoctorForm = false;
      doctorSearchQuery = "";
      selectedDoctorIndex = 0;
      loadDoctors();
      tick().then(() => doctorSearchInputEl?.focus());
    }
  });
  $effect(() => {
    doctorSearchQuery;
    selectedDoctorIndex = 0;
  });
  $effect(() => {
    if (showHeldModal) {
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

  let lastCheckoutResult = $state<CheckoutResult | null>(null);

  let hasExtraReceiptBtn = $derived(
    lastCheckoutResult?.payload.customerType === "RESEP" ||
    lastCheckoutResult?.payload.customerType === "DELIVERY" ||
    lastCheckoutResult?.payload.customerType === "GROSIR"
  );
  let receiptTextPreview = $state("");

  // Petty Cash Out (F5) State
  let pettyCashAmount = $state<number>(0);
  let pettyCashReason = $state("");
  let pettyCashCategory = $state("Perlengkapan Kasir (Kertas, Plastik, ATK)");
  let isSubmittingPettyCash = $state(false);

  const pettyCashCategories = [
    "Perlengkapan Kasir (Kertas, Plastik, ATK)",
    "Kebersihan & Operasional",
    "Konsumsi Karyawan",
    "Listrik, Air & Internet",
    "Sewa & Pemeliharaan Gedung",
    "Biaya Lain-Lain"
  ];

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
          if (Array.isArray(parsed)) {
            // Filter otomatis: Bersihkan draft kosong tanpa item obat dari sesi sebelumnya
            const validHeld = parsed.filter(
              (h: any) =>
                (Array.isArray(h.cart) && h.cart.length > 0) ||
                (Array.isArray(h.items) && h.items.length > 0)
            );
            heldCarts = validHeld;
            localStorage.setItem(HELD_CARTS_STORAGE_KEY, JSON.stringify(validHeld));
          }
        }
      } catch (_) {}
    }
  }

  // Workspace Autosave (Anti-Data Loss & Server Draft Audit)
  const POS_ACTIVE_WORKSPACE_KEY = "apoteku_pos_active_workspace";
  let isPosMounted = $state(false);
  let isAutosaving = $state(false);
  let lastAutosavedAt = $state<string | null>(null);
  let autosaveTimeout: any = null;
  let isCompletingCheckout = $state(false);

  function saveActiveWorkspace() {
    if (typeof localStorage === "undefined" || isCompletingCheckout) return;
    try {
      if (cart.length === 0) {
        localStorage.removeItem(POS_ACTIVE_WORKSPACE_KEY);
        return;
      }
      const data = {
        currentTransactionId,
        currentInvoiceNo,
        patientName,
        doctorName,
        prescriptionNo,
        customerTypeDropdown,
        selectedCustomerId,
        selectedPaymentMethod,
        invoiceDiscountPercent,
        cart,
        savedAt: new Date().toISOString()
      };
      localStorage.setItem(POS_ACTIVE_WORKSPACE_KEY, JSON.stringify(data));
    } catch (_) {}
  }

  function clearActiveWorkspace() {
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.removeItem(POS_ACTIVE_WORKSPACE_KEY);
      } catch (_) {}
    }
  }

  function restoreActiveWorkspace() {
    if (typeof localStorage === "undefined") return;
    try {
      const raw = localStorage.getItem(POS_ACTIVE_WORKSPACE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.cart) && parsed.cart.length > 0) {
          cart = parsed.cart;
          if (parsed.currentTransactionId) currentTransactionId = parsed.currentTransactionId;
          if (parsed.currentInvoiceNo) currentInvoiceNo = parsed.currentInvoiceNo;
          if (parsed.patientName) patientName = parsed.patientName;
          if (parsed.doctorName) doctorName = parsed.doctorName;
          if (parsed.prescriptionNo) prescriptionNo = parsed.prescriptionNo;
          if (parsed.customerTypeDropdown) customerTypeDropdown = toValidPriceTier(parsed.customerTypeDropdown);
          if (parsed.selectedCustomerId) selectedCustomerId = parsed.selectedCustomerId;
          if (parsed.selectedPaymentMethod) selectedPaymentMethod = parsed.selectedPaymentMethod;
          if (parsed.invoiceDiscountPercent) invoiceDiscountPercent = parsed.invoiceDiscountPercent;

          lastAutosavedAt = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
          alertStore.toast(
            `Keranjang aktif (${parsed.cart.length} item) berhasil dipulihkan otomatis dari sesi sebelumnya.`,
            "info",
            "Pemulihan Otomatis"
          );
        }
      }
    } catch (_) {}
  }

  async function syncDraftToServer(overrideStatus?: "DRAFT" | "PARKED" | "VOID" | "CANCELLED") {
    const statusToSend = overrideStatus || "DRAFT";
    // Cegah draft kosong (0 item) tersimpan di database
    if (cart.length === 0 && statusToSend !== "CANCELLED" && statusToSend !== "VOID") return;
    if (!networkStore.effectiveOnline) return;

    try {
      isAutosaving = true;
      const mappedCustomerType =
        customerTypeDropdown === "prescription"
          ? "RESEP"
          : customerTypeDropdown === "wholesale"
            ? "GROSIR"
            : customerTypeDropdown === "member"
              ? "MEMBER"
              : customerTypeDropdown === "delivery"
                ? "DELIVERY"
                : "UMUM";

      const payload = {
        branchId: selectedBranchId,
        cashierShiftId: activeShift?.id || null,
        cashierUserId: authStore.user?.id || null,
        transactions: [
          {
            id: currentTransactionId,
            invoiceNo: currentInvoiceNo,
            cashierUserId: authStore.user?.id || null,
            customerType: mappedCustomerType as any,
            customerId: selectedCustomer?.id || null,
            patientName: patientName || null,
            doctorName: doctorName || null,
            deliveryAddress: deliveryAddress || null,
            deliveryPhone: deliveryRecipientPhone || null,
            notes: prescriptionNo ? `Resep: ${prescriptionNo}` : null,
            paymentMethod: selectedPaymentMethod,
            subtotal: totals.subtotal,
            discountPercent: invoiceDiscountPercent,
            discountAmount: totals.totalDiscount,
            taxPercent: isTaxApplied ? 11 : 0,
            taxAmount: totals.taxAmount,
            tuslahAmount: totalTuslah,
            embalaseAmount: totalEmbalase,
            shippingCost: Number(shippingCost || 0),
            shippingCourier: courierName || null,
            serviceFee: Number(serviceFee || 0),
            serviceFeeNote: serviceFeeNote || (cart.some(i => i.sku === "SYS-JASA") ? "Layanan Jasa Kasir" : null),
            grandTotal: totals.grandTotal,
            paidAmount: 0,
            changeAmount: 0,
            status: statusToSend,
            createdAt: new Date().toISOString(),
            items: cart.map((item, idx) => ({
              id: item.id && item.id.length === 36 ? item.id : `01931818-b000-7000-8000-${String(idx + 1).padStart(12, "0")}`,
              productId: item.productId,
              batchId: item.batches && item.batches[0]?.batchId && item.batches[0].batchId !== "batch-local-01" ? item.batches[0].batchId : null,
              locationId: null,
              unitName: item.selectedUnit || "TABLET",
              conversionFactor: item.multiplier || 1,
              qty: item.isVoided ? 0 : item.quantity,
              qtyBase: item.isVoided ? 0 : item.quantity * (item.multiplier || 1),
              unitPrice: item.unitPrice,
              discountPercent: item.discountPercent || 0,
              discountAmount: item.discountAmount || 0,
              subtotal: item.isVoided ? 0 : item.subtotal || 0,
              dosageRules: item.dosageRules || null,
              isVoided: Boolean(item.isVoided),
              originalQty: item.originalQty || item.quantity,
              voidReason: item.voidReason || null
            }))
          }
        ]
      };

      await api.pos.syncSales(payload);
      lastAutosavedAt = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    } catch (err) {
      console.warn("[POS Autosave] Gagal autosave draft ke server:", err);
    } finally {
      isAutosaving = false;
    }
  }

  function triggerAutosave() {
    saveActiveWorkspace();
    if (autosaveTimeout) clearTimeout(autosaveTimeout);
    autosaveTimeout = setTimeout(() => {
      syncDraftToServer("DRAFT");
    }, 800);
  }

  let isNavigatingWithConfirmation = false;

  // Guard navigasi: Cegah kasir berpindah halaman tanpa sengaja saat ada item di keranjang menggunakan Alert Standar
  beforeNavigate((navigation) => {
    if (isNavigatingWithConfirmation) {
      isNavigatingWithConfirmation = false;
      return;
    }

    if (cart.length > 0 && !isCompletingCheckout && navigation.to) {
      navigation.cancel();
      const destinationUrl = navigation.to.url.href;

      alertStore
        .confirm({
          type: "warning",
          title: "Keranjang Belum Diselesaikan",
          message: `Masih ada ${cart.length} item transaksi di keranjang kasir!`,
          details: [
            "Apakah Anda yakin ingin meninggalkan halaman kasir?",
            "Transaksi Anda saat ini akan tersimpan otomatis sebagai DRAFT di sistem.",
            "Anda dapat membukanya kembali kapan saja melalui menu 'Daftar Draft (F7)'."
          ],
          confirmText: "Simpan Draft & Tinggalkan",
          cancelText: "Tetap di Kasir",
          confirmClass: "bg-amber-600 hover:bg-amber-700 text-white"
        })
        .then(async (confirmed) => {
          if (confirmed) {
            await syncDraftToServer("DRAFT");
            isNavigatingWithConfirmation = true;
            goto(destinationUrl);
          }
        });
    }
  });

  // Reaktifitas perubahan keranjang -> Autosave
  $effect(() => {
    const count = cart.length;
    const voidCount = cart.filter((c) => c.isVoided).length;
    const total = totals.grandTotal;
    if (isPosMounted) {
      if (count > 0) {
        triggerAutosave();
      } else {
        clearActiveWorkspace();
      }
    }
  });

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
  let shiftCloseMode = $state<"DENOMINATION" | "DIRECT">("DENOMINATION");
  let shiftDenomCounts = $state<DenominationCounts>({});
  let lastClosedShift = $state<any | null>(null);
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
  const isSupervisorOrAbove = $derived(
    authStore.user?.role === "SUPERADMIN" ||
    authStore.user?.role === "OWNER" ||
    authStore.user?.role === "PHARMACIST"
  );
  const isCashierOnly = $derived(authStore.user?.role === "CASHIER");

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

  // Cek apakah item Jasa / Ongkir sudah ada di baris keranjang agar tidak double counting
  let hasJasaInCart = $derived(activeCartItems.some((i) => i.sku === "SYS-JASA"));
  let hasOngkirInCart = $derived(activeCartItems.some((i) => i.sku === "SYS-ONGKIR"));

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
        shippingCost: hasOngkirInCart ? 0 : (customerTypeDropdown === "delivery" ? (shippingCost || 0) : 0),
        serviceFee: hasJasaInCart ? 0 : (serviceFee || 0),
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
  let lockPasswordInput = $state("");
  let lockPasswordError = $state("");
  let isUnlockingTerminal = $state(false);
  let showLockPassword = $state(false);
  let lockPasswordInputEl = $state<HTMLInputElement | null>(null);

  function lockTerminal() {
    isTerminalLocked = true;
    lockPasswordInput = "";
    lockPasswordError = "";
    authStore.lockScreen();
    if (typeof window !== "undefined") {
      localStorage.setItem(POS_LOCK_STORAGE_KEY, "true");
    }
    tick().then(() => {
      lockPasswordInputEl?.focus();
    });
  }

  async function handleUnlockTerminal() {
    const pwd = lockPasswordInput.trim();
    if (!pwd) {
      lockPasswordError = "Masukkan password akun Anda untuk membuka kunci";
      lockPasswordInputEl?.focus();
      return;
    }

    isUnlockingTerminal = true;
    lockPasswordError = "";

    try {
      const res = await authStore.unlockWithPassword(pwd);
      isUnlockingTerminal = false;

      if (res.success) {
        isTerminalLocked = false;
        lockPasswordInput = "";
        lockPasswordError = "";
        if (typeof window !== "undefined") {
          localStorage.removeItem(POS_LOCK_STORAGE_KEY);
        }
        focusSearchInput();
      } else {
        lockPasswordError = res.error || "Password kasir tidak sesuai! Silakan coba lagi.";
        lockPasswordInput = "";
        lockPasswordInputEl?.focus();
      }
    } catch (e: any) {
      isUnlockingTerminal = false;
      lockPasswordError = e.message || "Gagal memverifikasi password kasir";
      lockPasswordInputEl?.focus();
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
      showCustomerModal ||
      showDoctorModal ||
      showServiceFeeModal ||
      showShippingModal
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
        showCustomerModal ||
        showDoctorModal ||
        showServiceFeeModal ||
        showShippingModal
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

  async function loadDoctors() {
    isLoadingDoctors = true;
    try {
      const res = await api.prescription.listDoctors();
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        doctors = res.data;
        return;
      }
    } catch (_) {}
    try {
      const fallback = await mockApi.getDoctors();
      if (fallback.length > 0) doctors = fallback;
    } catch (_) {}
    finally {
      isLoadingDoctors = false;
    }
  }

  function resetAddDoctorForm() {
    showAddDoctorForm = false;
    newDoctorName = "";
    newDoctorSip = "";
    newDoctorSpecialization = "";
    newDoctorHospital = "";
    newDoctorPhone = "";
  }

  async function handleSaveNewDoctor() {
    const trimmed = newDoctorName.trim();
    if (!trimmed) {
      alertStore.warning("Nama Dokter Wajib Diisi", "Silakan masukkan nama dokter penulis resep.");
      return;
    }
    isSavingDoctor = true;
    try {
      const formattedName = trimmed.toLowerCase().startsWith("dr") ? trimmed : `dr. ${trimmed}`;
      const payload = {
        name: formattedName,
        sip: newDoctorSip.trim() || undefined,
        specialization: newDoctorSpecialization.trim() || "Dokter Umum",
        hospital: newDoctorHospital.trim() || "Praktek Mandiri",
        phone: newDoctorPhone.trim() || undefined
      };

      if (networkStore.effectiveOnline) {
        const res = await api.prescription.createDoctor(payload);
        if (res?.success && res.data) {
          const savedDoc: Doctor = {
            id: res.data.id,
            name: res.data.name,
            sip: res.data.sip || "-",
            specialization: res.data.specialization,
            hospital: res.data.hospital,
            phone: res.data.phone
          };
          doctors = [savedDoc, ...doctors.filter((d) => d.id !== savedDoc.id)];
          handleSelectDoctor(savedDoc);
          resetAddDoctorForm();
          alertStore.toast(`Dokter ${savedDoc.name} berhasil disimpan dan dipilih.`, "success", "Dokter Baru");
          return;
        } else if (res?.error) {
          throw new Error(res.error);
        }
      }

      // Offline fallback: save locally to state
      const localDoc: Doctor = {
        id: "doc-local-" + Date.now(),
        name: formattedName,
        sip: payload.sip || "-",
        specialization: payload.specialization,
        hospital: payload.hospital,
        phone: payload.phone
      };
      doctors = [localDoc, ...doctors];
      handleSelectDoctor(localDoc);
      resetAddDoctorForm();
      alertStore.toast(`Dokter ${localDoc.name} berhasil dipilih (disimpan lokal).`, "success", "Dokter Baru");
    } catch (err: any) {
      alertStore.danger("Gagal Menambahkan Dokter", err.message || "Terjadi kesalahan saat menyimpan data dokter.");
    } finally {
      isSavingDoctor = false;
    }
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
      if (currentInvoiceNo.startsWith("RSP/")) {
        currentInvoiceNo = currentInvoiceNo.replace(/^RSP\//, "INV/");
      }
      patientName = "Pelanggan Umum";
      selectedCustomerId = "cust-general";
      overrideNextFocus = null;
      tick().then(() => {
        fastSearchInputEl?.focus();
      });
    } else if (newTier === "prescription") {
      // Ubah prefix nomor nota/ref menjadi RSP
      if (currentInvoiceNo.startsWith("INV/")) {
        currentInvoiceNo = currentInvoiceNo.replace(/^INV\//, "RSP/");
      }
      // Ceklis Rsp & isi tuslah/embalase otomatis untuk SEMUA item di keranjang pada mode ini
      for (const item of cart) {
        item.isPrescription = true;
        if (!item.tuslahAmount || item.tuslahAmount === 0) item.tuslahAmount = Number(tenantStore.current?.defaultTuslah ?? 1000);
        if (!item.embalaseAmount || item.embalaseAmount === 0) item.embalaseAmount = Number(tenantStore.current?.defaultEmbalase ?? 500);
      }
      if (patientName === "Pelanggan Umum") {
        patientName = "";
      }
      if (cart.length > 0) {
        tick().then(() => {
          const firstQty = document.querySelector<HTMLInputElement>(".cart-qty-input");
          if (firstQty) {
            firstQty.focus();
            firstQty.select();
          } else {
            fastSearchInputEl?.focus();
          }
        });
      } else {
        overrideNextFocus = "prescription";
        tick().then(() => {
          prescriptionNoInputEl?.focus();
          prescriptionNoInputEl?.select();
        });
      }
      alertStore.toast("Mode Resep Dokter (Alt+2) aktif: No. Ref RSP, item otomatis ditandai Resep (Tuslah & Embalase).", "info", "Resep Dokter");
    } else {
      if (currentInvoiceNo.startsWith("RSP/")) {
        currentInvoiceNo = currentInvoiceNo.replace(/^RSP\//, "INV/");
      }
      if (newTier === "member" || newTier === "wholesale") {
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

  function handleBeforeUnloadPrompt(e: BeforeUnloadEvent) {
    if (cart.length > 0 && !isCompletingCheckout) {
      saveActiveWorkspace();
      e.preventDefault();
      e.returnValue = "";
      return "";
    }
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
      window.addEventListener("beforeunload", handleBeforeUnloadPrompt);
    }

    focusSearchInput();
    loadPersistedHeldCarts();
    restoreActiveWorkspace();

    try {
      const [cRes, sRes] = await Promise.all([
        api.erp.getCouriers().catch(() => null),
        api.erp.getServices().catch(() => null)
      ]);
      if (cRes?.success && Array.isArray(cRes.data)) couriers = cRes.data;
      if (sRes?.success && Array.isArray(sRes.data) && sRes.data.length > 0) clinicServices = sRes.data;
    } catch (_) {}

    // Cek apakah dipanggil dari menu Daftar Penjualan dengan URL ?recallId=...
    const urlParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const recallId = urlParams?.get("recallId");
    if (recallId) {
      setTimeout(async () => {
        let found = heldCarts.find((h) => h.id === recallId || h.refNo === recallId);
        if (!found && networkStore.effectiveOnline && selectedBranchId) {
          try {
            const res = await api.pos.getDrafts(selectedBranchId);
            if (res?.success && Array.isArray(res.data)) {
              const sp = res.data.find((d: any) => d.id === recallId || d.invoiceNo === recallId);
              if (sp && sp.items && sp.items.length > 0) {
                found = {
                  id: sp.id,
                  heldAt: "Tersimpan",
                  refNo: sp.invoiceNo,
                  patientName: sp.patientName || "Pasien Umum",
                  customerName: sp.customerName || "Pelanggan Umum",
                  cart: (sp.items || []).map((it: any) => ({
                    id: it.id,
                    productId: it.productId,
                    name: it.productName || "Obat",
                    sku: "",
                    barcode: "",
                    selectedUnit: it.unitName || "TABLET",
                    multiplier: Number(it.conversionFactor || 1),
                    priceTier: toValidPriceTier(sp.customerType),
                    unitPrice: Number(it.unitPrice || 0),
                    quantity: Number(it.qty || 1),
                    discountPercent: 0,
                    discountAmount: Number(it.discountAmount || 0),
                    subtotal: Number(it.subtotal || 0),
                    batches: []
                  })),
                  total: Number(sp.grandTotal || 0),
                  customerType: toValidPriceTier(sp.customerType)
                };
              }
            }
          } catch (_) {}
        }
        if (found) {
          recallCart(found);
        }
      }, 250);
    }
    isPosMounted = true;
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
      if (docList.length > 0) doctors = docList;
    } catch (_) {}
    loadDoctors();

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
        if (res?.success) {
          if (res.shift) {
            activeShift = res.shift;
            shiftInitialCash = res.shift.initialCash || 0;
            shiftActualCash = res.shift.expectedCash || res.shift.initialCash || 0;
            lastClosedShift = null;
          } else {
            activeShift = null;
            lastClosedShift = res.lastClosedShift || null;
          }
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
    if (autosaveTimeout) clearTimeout(autosaveTimeout);
    if (typeof window !== "undefined") {
      window.removeEventListener("pointerdown", handleFirstInteractionForFullscreen);
      window.removeEventListener("keydown", handleFirstInteractionForFullscreen);
      window.removeEventListener("beforeunload", handleBeforeUnloadPrompt);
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
    if (
      (product as any)?.productType === "SERVICE" ||
      product?.sku === "SYS-JASA" ||
      product?.sku === "SYS-ONGKIR" ||
      product?.sku?.startsWith("SYS-")
    ) {
      return 999999;
    }
    return product.batches.reduce((sum, b) => sum + b.stock, 0);
  }

  function allocateBatches(product: Product, requiredUnits: number) {
    if (
      (product as any)?.productType === "SERVICE" ||
      product?.sku === "SYS-JASA" ||
      product?.sku === "SYS-ONGKIR" ||
      product?.sku?.startsWith("SYS-")
    ) {
      return [
        {
          batchId: `service-${product.sku || "jasa"}`,
          batchNumber: "LAYANAN",
          expiryDate: "-",
          quantity: requiredUnits
        }
      ];
    }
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

    const isService =
      (product as any)?.productType === "SERVICE" ||
      product.sku === "SYS-JASA" ||
      product.sku === "SYS-ONGKIR" ||
      product.sku?.startsWith("SYS-");

    const availableStock = getAvailableStock(product);
    if (!isService && availableStock <= 0) {
      alertStore.danger("Stok Produk Kosong", `Produk "${product.name}" saat ini memiliki stok 0 ${product.baseUnit}.`);
      return;
    }

    const existingIndex = cart.findIndex(
      (item) => item.productId === product.id && item.selectedUnit === selectedUnitObj.unit
    );

    const requestedQty = existingIndex >= 0 ? cart[existingIndex].quantity + 1 : 1;
    const requestedQtyBase = requestedQty * selectedUnitObj.multiplier;

    if (!isService && requestedQtyBase > availableStock) {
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
        tuslahAmount: isAutoResep ? Number(tenantStore.current?.defaultTuslah ?? 1000) : 0,
        embalaseAmount: isAutoResep ? Number(tenantStore.current?.defaultEmbalase ?? 500) : 0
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

    const isService =
      (product as any)?.productType === "SERVICE" ||
      product.sku === "SYS-JASA" ||
      product.sku === "SYS-ONGKIR" ||
      product.sku?.startsWith("SYS-");

    const neededQtyBase = item.quantity * unitObj.multiplier;
    const availableStock = getAvailableStock(product);
    if (!isService && neededQtyBase > availableStock) {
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
      if (!item.tuslahAmount) item.tuslahAmount = Number(tenantStore.current?.defaultTuslah ?? 1000);
      if (!item.embalaseAmount) item.embalaseAmount = Number(tenantStore.current?.defaultEmbalase ?? 500);
    } else {
      item.tuslahAmount = 0;
      item.embalaseAmount = 0;
    }
  }

  // Audit Void / Nolkan Item di Keranjang (Fraud Prevention)
  function voidCartItem(index: number, reason: string = "Dinolkan di kasir") {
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
    if (item.sku === "SYS-JASA") {
      serviceFee = 0;
    }
    alertStore.toast(`Item "${item.name}" dinolkan. Tercatat di riwayat audit.`, "warning", "Audit Nolkan Item");
  }

  function restoreCartItem(index: number) {
    const item = cart[index];
    if (!item) return;
    const qty = item.originalQty && item.originalQty > 0 ? item.originalQty : 1;
    const product = productMap.get(item.productId) || allCatalogProducts.find((p) => p.id === item.productId);
    const isService =
      (product as any)?.productType === "SERVICE" ||
      item.sku === "SYS-JASA" ||
      item.sku === "SYS-ONGKIR" ||
      item.sku?.startsWith("SYS-");
    if (product && !isService) {
      const avail = getAvailableStock(product);
      if (qty * item.multiplier > avail) {
        alertStore.danger("Stok Tidak Cukup", `Stok tersisa: ${avail} ${product.baseUnit}`);
        return;
      }
      item.batches = allocateBatches(product, qty * item.multiplier);
    } else if (isService) {
      item.batches = [
        {
          batchId: `service-${item.sku}`,
          batchNumber: "LAYANAN",
          expiryDate: "-",
          quantity: qty
        }
      ];
    }
    item.isVoided = false;
    item.quantity = qty;
    item.subtotal = qty * item.unitPrice;
    item.voidReason = undefined;
    if (item.sku === "SYS-JASA") {
      serviceFee = item.subtotal;
    }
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
    const isService =
      (product as any)?.productType === "SERVICE" ||
      item.sku === "SYS-JASA" ||
      item.sku === "SYS-ONGKIR" ||
      item.sku?.startsWith("SYS-");
    if (product && !isService) {
      const avail = getAvailableStock(product);
      if (qty * item.multiplier > avail) {
        alertStore.danger("Stok Tidak Cukup", `Stok tersisa: ${avail} ${product.baseUnit}`);
        return;
      }
      item.batches = allocateBatches(product, qty * item.multiplier);
    } else if (isService) {
      item.batches = [
        {
          batchId: `service-${item.sku}`,
          batchNumber: "LAYANAN",
          expiryDate: "-",
          quantity: qty
        }
      ];
    }
    item.isVoided = false;
    item.quantity = qty;
    item.subtotal = qty * item.unitPrice;
    if (item.discountPercent > 0) {
      item.discountAmount = Math.round((item.subtotal * item.discountPercent) / 100);
    }
    if (item.sku === "SYS-JASA") {
      serviceFee = item.subtotal;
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
    shippingCost = 0;
    courierName = "Kurir Apotek";
    serviceFee = 0;
    serviceFeeNote = "";
    selectedServiceId = null;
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

  async function handleResetCart() {
    const draftId = currentTransactionId;
    clearCart();
    currentInvoiceNo = generateInvoiceNo(customerTypeDropdown);
    currentTransactionId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : "01931818-" + Date.now().toString(16).padStart(12, "0");
    clearActiveWorkspace();
    if (networkStore.effectiveOnline && draftId) {
      try {
        await api.pos.deleteDraft(draftId, selectedBranchId);
      } catch (_) {}
    }
    alertStore.toast("Layar kasir dibersihkan untuk transaksi baru.", "info", "Transaksi Baru");
    focusSearchInput();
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

  // Simpan Draft & Transaksi Baru (F6)
  async function holdCurrentCart() {
    if (cart.length > 0) {
      await syncDraftToServer("DRAFT");
      alertStore.toast(`Draft ${currentInvoiceNo} tersimpan. Meja kasir siap melayani transaksi baru.`, "info", "F6 - Draft Baru");
    } else {
      alertStore.toast("Meja kasir siap melayani transaksi baru.", "info", "F6 - Transaksi Baru");
    }

    clearCart();
    currentInvoiceNo = generateInvoiceNo(customerTypeDropdown);
    currentTransactionId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : "01931818-" + Date.now().toString(16).padStart(12, "0");
    clearActiveWorkspace();
    focusSearchInput();
  }

  // Buka Draft Transaksi (F7)
  function recallCart(targetOrIndex: HeldCart | number) {
    const target = typeof targetOrIndex === "number" ? heldCarts[targetOrIndex] : targetOrIndex;
    if (!target) return;

    // Normalisasi daftar item dari target.cart atau target.items
    const rawItems = Array.isArray(target.cart) && target.cart.length > 0
      ? target.cart
      : Array.isArray((target as any).items) && (target as any).items.length > 0
        ? (target as any).items
        : [];

    if (rawItems.length === 0) {
      alertStore.warning(
        "Draft Kosong",
        `Draft transaksi ${target.refNo} tidak memiliki daftar obat untuk dibuka.`
      );
      showHeldModal = false;
      return;
    }

    // Tutup modal seketika
    showHeldModal = false;

    // Jika sedang ada keranjang aktif yang berbeda dengan target, simpan dulu draft saat ini ke server
    if (cart.length > 0 && currentTransactionId !== target.id) {
      syncDraftToServer("DRAFT");
    }

    const safeCartItems: CartItem[] = rawItems.map((it: any) => {
      const qty = Number(it.quantity ?? it.qty ?? 1);
      const price = Number(it.unitPrice ?? it.price ?? 0);
      const discAmt = Number(it.discountAmount ?? 0);
      const discPct = Number(it.discountPercent ?? 0);
      const calculatedSubtotal = Number(it.subtotal ?? (qty * price - discAmt));
      const rules = it.dosageRules || it.dosageInstruction || "";
      let resolvedName = it.name || it.productName || "Obat";
      if (rules && rules.includes("[RACIKAN:")) {
        const match = rules.match(/\[RACIKAN:\s*([^\]]+)\]/);
        if (match && match[1]) resolvedName = match[1].trim();
      }
      return {
        id: it.id && it.id.length === 36 ? it.id : (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : undefined),
        productId: it.productId,
        name: resolvedName,
        sku: it.sku || "",
        barcode: it.barcode || "",
        activeSubstance: it.activeSubstance || "",
        dosageForm: it.dosageForm || "",
        baseUnit: it.baseUnit || it.unitName || it.selectedUnit || "TABLET",
        selectedUnit: it.selectedUnit || it.unitName || "TABLET",
        multiplier: Number(it.multiplier ?? it.conversionFactor ?? 1),
        priceTier: toValidPriceTier(it.priceTier || target.customerType),
        unitPrice: price,
        quantity: qty > 0 ? qty : 1,
        discountPercent: discPct,
        discountAmount: discAmt,
        subtotal: calculatedSubtotal,
        dosageRules: it.dosageRules || it.dosageInstruction || "",
        dosageInstruction: it.dosageInstruction || it.dosageRules || "",
        isConsignment: Boolean(it.isConsignment),
        isVoided: Boolean(it.isVoided),
        originalQty: Number(it.originalQty ?? qty ?? 1),
        voidReason: it.voidReason || undefined,
        batches: Array.isArray(it.batches) && it.batches.length > 0
          ? it.batches
          : (it.batchId ? [{ batchId: it.batchId, batchNo: it.batchNo || it.batchNumber || "-", quantity: qty }] : [])
      };
    });

    cart = safeCartItems;
    patientName = target.patientName || "";
    customerTypeDropdown = toValidPriceTier(target.customerType);
    currentInvoiceNo = target.refNo;
    currentTransactionId =
      target.id && target.id.length === 36 ? target.id : currentTransactionId;

    saveActiveWorkspace();
    alertStore.toast(`Draft transaksi ${target.refNo} dibuka di meja kasir (${safeCartItems.length} item).`, "success", "F7 - Buka Draft");
    focusSearchInput();
  }

  // Buka Modal Daftar Draft (F7)
  async function openHeldModal() {
    showHeldModal = true;
    heldSearchQuery = "";
    selectedHeldIndex = 0;

    // Pastikan draft aktif tercermin di heldCarts tanpa mutasi berulang di $effect
    if (cart.length > 0) {
      const activeIdx = heldCarts.findIndex((hc) => hc.id === currentTransactionId || hc.refNo === currentInvoiceNo);
      const currentActiveDraft: HeldCart = {
        id: currentTransactionId,
        heldAt: "Sedang Aktif",
        refNo: currentInvoiceNo,
        patientName: patientName || "Pasien Umum",
        customerName: selectedCustomer?.name || "Pelanggan Umum",
        cart: [...cart],
        total: totals.grandTotal,
        customerType: currentPriceTier
      };
      if (activeIdx !== -1) {
        heldCarts[activeIdx] = currentActiveDraft;
      } else {
        heldCarts = [currentActiveDraft, ...heldCarts];
      }
      persistHeldCarts();
    }

    if (networkStore.effectiveOnline && selectedBranchId) {
      try {
        const res = await api.pos.getDrafts(selectedBranchId);
        if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
          let updatedHeld = [...heldCarts];
          for (const sp of res.data) {
            if (sp.id === currentTransactionId || sp.invoiceNo === currentInvoiceNo) continue;
            // Hanya masukkan draft yang memiliki item obat
            if (!sp.items || sp.items.length === 0) continue;

            const existingIdx = updatedHeld.findIndex((hc) => hc.id === sp.id || hc.refNo === sp.invoiceNo);
            const mappedDraft: HeldCart = {
              id: sp.id,
              heldAt: sp.createdAt ? new Date(sp.createdAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }) : "Tersimpan",
              refNo: sp.invoiceNo,
              patientName: sp.patientName || "Pasien Umum",
              customerName: sp.customerName || "Pelanggan Umum",
              cart: (sp.items || []).map((it: any) => {
                const rules = it.dosageRules || it.dosageInstruction || "";
                let resolvedItemName = it.productName || it.name || "Obat";
                if (rules && rules.includes("[RACIKAN:")) {
                  const match = rules.match(/\[RACIKAN:\s*([^\]]+)\]/);
                  if (match && match[1]) resolvedItemName = match[1].trim();
                }
                return {
                  id: it.id,
                  productId: it.productId,
                  name: resolvedItemName,
                  sku: it.sku || "",
                  barcode: it.barcode || "",
                  activeSubstance: it.activeSubstance || "",
                  dosageForm: it.dosageForm || "",
                  baseUnit: it.unitName || "TABLET",
                  selectedUnit: it.unitName || "TABLET",
                  multiplier: Number(it.conversionFactor || 1),
                  priceTier: toValidPriceTier(sp.customerType),
                  unitPrice: Number(it.unitPrice || 0),
                  quantity: Number(it.qty || 1),
                  discountPercent: 0,
                  discountAmount: Number(it.discountAmount || 0),
                  subtotal: Number(it.subtotal || 0),
                  dosageRules: rules,
                  dosageInstruction: rules,
                  isConsignment: false,
                  isVoided: Boolean(it.isVoided),
                  originalQty: Number(it.originalQty || it.qty || 1),
                  voidReason: it.voidReason || undefined,
                  batches: it.batchId ? [{ batchId: it.batchId, batchNo: it.batchNo || "-", quantity: Number(it.qty || 1) }] : []
                };
              }),
              total: Number(sp.grandTotal || 0),
              customerType: toValidPriceTier(sp.customerType)
            };

            if (existingIdx !== -1) {
              updatedHeld[existingIdx] = mappedDraft;
            } else {
              updatedHeld.push(mappedDraft);
            }
          }
          // Filter hanya draft yang valid dan memiliki obat
          heldCarts = updatedHeld.filter((h) => h.cart && h.cart.length > 0);
          persistHeldCarts();
        }
      } catch (_) {}
    }

    await tick();
    heldSearchInputEl?.focus();
  }

  function closeHeldModal() {
    showHeldModal = false;
    focusSearchInput();
  }

  // Pembatalan Draft Resmi ber-Audit Trail (Hanya untuk Supervisor / Apoteker / Owner)
  async function handleCancelParkedCart(targetOrIndex: HeldCart | number) {
    const target = typeof targetOrIndex === "number" ? heldCarts[targetOrIndex] : targetOrIndex;
    if (!target) return;
    const index = heldCarts.indexOf(target);

    if (isCashierOnly) {
      alertStore.warning(
        "Akses Terbatas",
        "Kasir tidak diizinkan menghapus draft transaksi. Silakan klik 'Buka Draft' lalu klik 'Batal Transaksi' untuk membatalkan dengan alasan resmi."
      );
      return;
    }

    const confirmed = await alertStore.confirm({
      type: "danger",
      title: "Batalkan Draft Transaksi",
      message: `Apakah Anda yakin ingin membatalkan draft ${target.refNo}?`,
      details: [
        `Pasien: ${target.patientName}`,
        `Total: Rp ${target.total.toLocaleString("id-ID")}`,
        "Tindakan ini akan membatalkan draft secara permanen dan dicatat dalam audit trail."
      ],
      confirmText: "Ya, Batalkan Draft",
      cancelText: "Kembali",
      confirmClass: "bg-red-600 hover:bg-red-700 text-white"
    });
    if (!confirmed) return;
    const reason = "Dibatalkan oleh Supervisor di meja kasir";

    // Kirim status CANCELLED ke database agar tercatat di audit trail
    if (networkStore.effectiveOnline && target.id) {
      try {
        await api.pos.syncSales({
          sales: [
            {
              id: target.id,
              branchId: selectedBranchId,
              invoiceNo: target.refNo,
              cashierUserId: authStore.user?.id || null,
              customerType: target.customerType ? (target.customerType.toUpperCase() as any) : "UMUM",
              customerId: null,
              patientName: target.patientName || null,
              doctorName: null,
              subtotal: target.total,
              discountAmount: 0,
              taxPercent: 0,
              taxAmount: 0,
              tuslahAmount: 0,
              embalaseAmount: 0,
              grandTotal: target.total,
              paidAmount: 0,
              changeAmount: 0,
              status: "CANCELLED",
              createdAt: new Date().toISOString(),
              items: target.cart.map((item, idx) => ({
                id: item.id && item.id.length === 36 ? item.id : `01931818-b000-7000-8000-${String(idx + 1).padStart(12, "0")}`,
                productId: item.productId,
                batchId: null,
                locationId: null,
                unitName: item.selectedUnit || "TABLET",
                conversionFactor: item.multiplier || 1,
                qty: 0,
                qtyBase: 0,
                unitPrice: item.unitPrice,
                discountPercent: item.discountPercent || 0,
                discountAmount: item.discountAmount || 0,
                subtotal: 0,
                dosageRules: item.dosageRules || null,
                isVoided: true,
                originalQty: item.quantity,
                voidReason: `[Batal Draft oleh ${authStore.user?.fullName || "Supervisor"}] ${reason.trim()}`
              }))
            }
          ]
        });
      } catch (err) {
        console.warn("Gagal sinkron pembatalan draft ke server:", err);
      }
    }

    if (index !== -1) {
      heldCarts.splice(index, 1);
    } else {
      heldCarts = heldCarts.filter((hc) => hc.id !== target.id && hc.refNo !== target.refNo);
    }
    persistHeldCarts();
    alertStore.toast(`Draft ${target.refNo} berhasil dibatalkan dan tercatat di audit trail.`, "info", "Batal Draft");
  }

  async function refreshActiveShift() {
    if (!networkStore.effectiveOnline) return;
    try {
      const res = await api.pos.getActiveShift(selectedBranchId);
      if (res?.success) {
        if (res.shift) {
          activeShift = res.shift;
          shiftInitialCash = Number(res.shift.initialCash || 0);
          shiftCashSales = Number(res.shift.cashSales || res.shift.currentCashSales || 0);
          shiftQrisSales = Number(res.shift.qrisSales || res.shift.currentNonCashSales || 0);
          shiftCashRefunds = Number(res.shift.currentCashRefunds ?? res.shift.cashRefunds ?? 0);
          shiftPettyCashOut = Number(res.shift.pettyCashOut || 0);
          shiftPettyCashIn = Number(res.shift.pettyCashIn || 0);
          shiftActualCash = Number(res.shift.expectedCash || res.shift.initialCash || 0);
          lastClosedShift = null;
        } else {
          activeShift = null;
          lastClosedShift = res.lastClosedShift || null;
        }
      }
    } catch (e) {
      console.warn("[POS] Gagal memuat data shift kasir terbaru:", e);
    }
  }

  // Petty Cash (F5) Save to Database
  async function handleSavePettyCash() {
    if (isSubmittingPettyCash) return;
    if (!pettyCashAmount || Number(pettyCashAmount) <= 0) {
      alertStore.warning("Nominal Tidak Valid", "Masukkan nominal kas kecil yang dikeluarkan (minimal Rp 500).");
      tick().then(() => pettyCashAmountInputEl?.focus());
      return;
    }

    const amt = Number(pettyCashAmount);
    const targetBranch = selectedBranchId || authStore.user?.branchId || "1";
    const operatorName = authStore.user?.fullName || "Kasir Utama";
    const desc = pettyCashReason.trim() || `${pettyCashCategory} (KAS_LACI)`;

    isSubmittingPettyCash = true;
    try {
      const res = await api.finance.recordCashMutation({
        branchId: targetBranch,
        type: "OUT",
        category: pettyCashCategory,
        account: "KAS_LACI",
        amount: amt,
        description: desc,
        operator: operatorName
      });

      if (res?.success) {
        shiftPettyCashOut += amt;
        alertStore.success(
          `Pengeluaran kas kecil Rp ${amt.toLocaleString("id-ID")} berhasil dicatat ke buku kas laci.`,
          "F5 - Kas Keluar"
        );
        await refreshActiveShift();
        pettyCashAmount = 0;
        pettyCashReason = "";
        pettyCashCategory = "Perlengkapan Kasir (Kertas, Plastik, ATK)";
        showPettyCashModal = false;
        focusSearchInput();
      } else {
        throw new Error(res?.error || "Gagal menyimpan pengeluaran kas kecil");
      }
    } catch (err: any) {
      console.error("[POS] Gagal menyimpan kas kecil:", err);
      alertStore.danger(
        "Gagal Menyimpan Kas Keluar",
        err?.message || "Terjadi kesalahan saat menyimpan transaksi kas kecil."
      );
    } finally {
      isSubmittingPettyCash = false;
    }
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

    const isResepTrx =
      currentPriceTier === "prescription" ||
      cart.some(
        (i) =>
          i.isPrescription ||
          (i.tuslahAmount && i.tuslahAmount > 0) ||
          i.dosageInstruction?.includes("[RACIKAN:")
      );

    const customerTypeMap: Record<string, "UMUM" | "RESEP" | "GROSIR" | "MEMBER" | "DELIVERY"> = {
      general: "UMUM",
      prescription: "RESEP",
      wholesale: "GROSIR",
      delivery: "DELIVERY",
      member: "MEMBER"
    };

    const finalCustomerType = (isResepTrx ? "RESEP" : (customerTypeMap[currentPriceTier] || "UMUM")) as "UMUM" | "RESEP" | "GROSIR" | "MEMBER" | "DELIVERY";
    const finalPatientName = patientName || selectedCustomer?.name || (isResepTrx ? "Pasien Resep" : "Pasien Umum");
    const finalDoctorName = doctorName || (isResepTrx ? (doctorName || "Dokter Luar / Mandiri") : undefined);

    const payload = {
      invoiceNo: currentInvoiceNo,
      branchId: selectedBranchId,
      locationId: selectedLocationId || defaultLocationId,
      cashierShiftId: activeShift?.id || null,
      cashierId: authStore.user?.id || activeShift?.cashierId || "usr-01",
      cashierName: authStore.user?.fullName || "Kasir Utama",
      customerId: selectedCustomer?.id && selectedCustomer.id !== "cust-general" ? selectedCustomer.id : undefined,
      customerName: selectedCustomer?.name,
      customerType: finalCustomerType,
      patientName: finalPatientName,
      doctorName: finalDoctorName,
      deliveryRecipientPhone: (currentPriceTier === "delivery" || cart.some(i => i.sku === "SYS-ONGKIR")) ? (deliveryRecipientPhone || selectedCustomer?.phone) : undefined,
      deliveryRecipientAddress: (currentPriceTier === "delivery" || cart.some(i => i.sku === "SYS-ONGKIR")) ? (deliveryAddress || selectedCustomer?.address) : undefined,
      deliveryAddress: (currentPriceTier === "delivery" || cart.some(i => i.sku === "SYS-ONGKIR")) ? (deliveryAddress || selectedCustomer?.address) : undefined,
      deliveryCourier: courierName || "Kurir Apotek",
      shippingCost: cart.filter(i => !i.isVoided && i.sku === "SYS-ONGKIR").reduce((s, i) => s + i.subtotal, 0) || (currentPriceTier === "delivery" ? Number(shippingCost || 0) : 0),
      shippingCourier: courierName || "Kurir Apotek",
      serviceFee: cart.filter(i => !i.isVoided && i.sku === "SYS-JASA").reduce((s, i) => s + i.subtotal, 0) || Number(serviceFee || 0),
      serviceFeeNote: serviceFeeNote || (cart.some(i => i.sku === "SYS-JASA") ? "Layanan Jasa Kasir" : undefined),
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

    isCompletingCheckout = true;
    try {
      const saleId = currentTransactionId;
      await networkStore.queueSale({
        id: saleId,
        invoiceNo: result.invoiceNumber || currentInvoiceNo,
        payload: JSON.parse(JSON.stringify({ ...payload, invoiceNo: result.invoiceNumber || currentInvoiceNo }))
      });

      buildReceiptPreview(result);
      showReceiptModal = true;

      clearCart();
      currentInvoiceNo = generateInvoiceNo(customerTypeDropdown);
      currentTransactionId =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : "01931818-" + Date.now().toString(16).padStart(12, "0");
      clearActiveWorkspace();
      await loadLocalProducts();
      focusSearchInput();
    } finally {
      isCompletingCheckout = false;
    }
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
      p.doctorName ? `Dokter    : ${p.doctorName.toLowerCase().startsWith("dr") ? p.doctorName : "dr. " + p.doctorName}` : "",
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
      (p.serviceFee || 0) > 0 ? `Biaya Jasa     : Rp ${(p.serviceFee || 0).toLocaleString("id-ID")}${p.serviceFeeNote ? " (" + p.serviceFeeNote + ")" : ""}` : "",
      (p.shippingCost || 0) > 0 ? `Ongkir (${p.shippingCourier || "Kurir"}): Rp ${(p.shippingCost || 0).toLocaleString("id-ID")}` : "",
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
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        handleUnlockTerminal();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        lockPasswordInput = "";
        lockPasswordError = "";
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

    if (showServiceFeeModal) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        showServiceFeeModal = false;
        focusSearchInput();
        return;
      }
      return;
    }

    if (showShippingModal) {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopPropagation();
        showShippingModal = false;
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
        if (showAddDoctorForm) {
          resetAddDoctorForm();
        } else {
          handleDismissDoctorModal();
        }
        return;
      }
      if (!showAddDoctorForm && filteredDoctors.length > 0) {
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
        closeHeldModal();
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
            recallCart(target);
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
      openServiceFeeModal();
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
      openHeldModal();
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
      goto("/pelayanan");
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
      goto("/retur");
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
      if (showHeldModal) { closeHeldModal(); return; }
      if (showPettyCashModal) { showPettyCashModal = false; focusSearchInput(); return; }
      if (showCustomerModal) { handleDismissCustomerModal(); return; }
      if (showDoctorModal) { handleDismissDoctorModal(); return; }
      if (showServiceFeeModal) { showServiceFeeModal = false; focusSearchInput(); return; }
      if (showShippingModal) { showShippingModal = false; focusSearchInput(); return; }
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
    shiftCloseMode = "DENOMINATION";
    shiftDenomCounts = {};

    if (!activeShift) {
      const currentHour = new Date().getHours();
      if (currentHour >= 6 && currentHour < 14) selectedShiftValue = "1";
      else if (currentHour >= 14 && currentHour < 21) selectedShiftValue = "2";
      else selectedShiftValue = "3";
    }

    if (networkStore.effectiveOnline) {
      try {
        const res = await api.pos.getActiveShift(selectedBranchId);
        if (res?.success) {
          if (res.shift) {
            activeShift = res.shift;
            shiftInitialCash = Number(res.shift.initialCash || 0);
            shiftCashSales = Number(res.shift.cashSales || res.shift.currentCashSales || 0);
            shiftQrisSales = Number(res.shift.qrisSales || res.shift.currentNonCashSales || 0);
            shiftCashRefunds = Number(res.shift.currentCashRefunds ?? res.shift.cashRefunds ?? 0);
            shiftPettyCashOut = Number(res.shift.pettyCashOut || 0);
            shiftPettyCashIn = Number(res.shift.pettyCashIn || 0);
            shiftActualCash = Number(res.shift.expectedCash ?? (shiftInitialCash + shiftCashSales - shiftCashRefunds + shiftPettyCashIn - shiftPettyCashOut));
            lastClosedShift = null;
          } else {
            activeShift = null;
            lastClosedShift = res.lastClosedShift || null;
          }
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
    if (heldCarts.length > 0) {
      const confirmClose = await alertStore.confirm({
        type: "warning",
        title: "Draft Transaksi Belum Selesai",
        message: `Terdapat ${heldCarts.length} draft transaksi yang belum diselesaikan atau dibatalkan.`,
        details: [
          "Draft yang tersisa tidak akan hilang dan dapat dilanjutkan pada shift berikutnya.",
          "Apakah Anda yakin ingin tetap menutup shift kasir sekarang?"
        ],
        confirmText: "Ya, Tetap Tutup Shift",
        cancelText: "Batal",
        confirmClass: "bg-amber-600 hover:bg-amber-700 text-white"
      });
      if (!confirmClose) return;
    }

    let finalNotes = shiftNotes;
    if (shiftCloseMode === "DENOMINATION" && Object.keys(shiftDenomCounts).length > 0) {
      finalNotes = formatDenominationNotes(shiftDenomCounts, shiftNotes);
    }

    if (activeShift?.id) {
      try {
        if (networkStore.effectiveOnline) {
          await api.pos.closeShift(activeShift.id, {
            actualCash: shiftActualCash,
            notes: finalNotes
          });
        }
        await mockApi.closeShift(activeShift.id, shiftActualCash, finalNotes);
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
        title="Kunci Layar Terminal Kasir (F12)"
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
          {#if isAutosaving}
            <span class="flex items-center gap-1 text-[10px] text-blue-700 bg-blue-50 px-2 py-1 rounded-lg border border-blue-200 font-medium shrink-0 animate-pulse" title="Menyimpan draft secara otomatis ke server">
              <RefreshCw class="w-2.5 h-2.5 animate-spin text-blue-600" />
              <span>Menyimpan...</span>
            </span>
          {:else if lastAutosavedAt && cart.length > 0}
            <span class="flex items-center gap-1 text-[10px] text-emerald-700 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200 font-medium shrink-0" title={`Draft tersimpan aman pada ${lastAutosavedAt}`}>
              <CheckCircle2 class="w-2.5 h-2.5 text-emerald-600" />
              <span>Draft Tersimpan</span>
            </span>
          {/if}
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
            onclick={() => {
              showDoctorModal = true;
              loadDoctors();
            }}
            class="flex-1 px-2 py-1 rounded-md border text-xs font-semibold flex items-center justify-between transition-colors {isDoctorMissing
              ? 'border-2 border-red-500 bg-red-50 hover:bg-red-100 text-red-700 ring-1 ring-red-400 font-bold'
              : customerTypeDropdown === 'prescription'
                ? 'bg-blue-50 hover:bg-blue-100 border-blue-300 text-blue-900'
                : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'}"
            title="Pilih Dokter Penulis Resep"
          >
            <span class="truncate">{doctorName ? (doctorName.toLowerCase().startsWith('dr') ? doctorName : `dr. ${doctorName}`) : "-- Pilih Dokter --"}</span>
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
      <!-- Mode Khusus Delivery: Input Alamat & HP Antar serta Tombol Ongkir & Jasa -->
      {#if customerTypeDropdown === "delivery"}
        {@const ongkirItem = cart.find(i => i.sku === "SYS-ONGKIR" && !i.isVoided)}
        {@const jasaItem = cart.find(i => i.sku === "SYS-JASA" && !i.isVoided)}
        <div class="bg-orange-50/80 p-2.5 rounded-xl border border-orange-200 space-y-2 animate-fadeIn h-full flex flex-col justify-between">
          <div class="space-y-1.5">
            <input
              type="text"
              bind:this={deliveryPhoneInputEl}
              bind:value={deliveryRecipientPhone}
              placeholder="No. HP / WA Penerima (Wajib)..."
              class="w-full rounded-md px-2 py-1 text-[11px] transition-all {isDeliveryPhoneMissing
                ? 'border-2 border-red-500 bg-red-50 text-red-900 placeholder:text-red-400 ring-1 ring-red-400'
                : 'bg-white border border-orange-200'}"
            />
            <input
              type="text"
              bind:this={deliveryAddressInputEl}
              bind:value={deliveryAddress}
              placeholder="Alamat lengkap antar (Wajib)..."
              class="w-full rounded-md px-2 py-1 text-[11px] transition-all {isDeliveryAddressMissing
                ? 'border-2 border-red-500 bg-red-50 text-red-900 placeholder:text-red-400 ring-1 ring-red-400'
                : 'bg-white border border-orange-200'}"
            />
          </div>

          <!-- Pindahkan Tombol Ongkir & Jasa ke Card Pengantaran -->
          <div class="grid grid-cols-2 gap-1.5">
            <div class="flex items-center gap-1 text-[11px] text-orange-900 font-semibold ml-2">
              <span>Info Pengantaran</span>
            </div>
            <button
              type="button"
              onclick={openShippingModal}
              class="w-full py-1 px-2 rounded-lg font-bold text-[11px] transition-all flex items-center justify-center gap-1 shadow-2xs cursor-pointer {ongkirItem || shippingCost > 0
                ? 'bg-orange-600 hover:bg-orange-700 text-white'
                : 'bg-white hover:bg-orange-100/80 border border-orange-300 text-orange-900'}"
              title="Atur Kurir dan Masukkan Biaya Ongkir ke Keranjang"
            >
              <Truck class="w-3.5 h-3.5" />
              <span class="truncate">{ongkirItem || shippingCost > 0 ? (courierName || "Ubah Ongkir") : "+ Ongkir / Kurir"}</span>
            </button>
          </div>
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
                  disabled={item.isVoided || item.sku === 'SYS-JASA' || item.sku === 'SYS-ONGKIR'}
                  bind:checked={item.isPrescription}
                  onchange={() => handleToggleRsp(idx)}
                  class="w-4 h-4 rounded text-[#0c2e7a] border-slate-300 focus:ring-0 focus:outline-none cursor-pointer disabled:opacity-40"
                  title={item.sku === 'SYS-JASA' || item.sku === 'SYS-ONGKIR' ? 'Layanan/Ongkir (Bukan obat resep)' : 'Centang jika resep dokter (otomatis menerapkan tuslah/embalase)'}
                />
              </td>

              <!-- 2. Nama Produk Cell -->
              <td class="p-0 h-9 px-2 border-r border-slate-200 align-middle">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-1.5 truncate">
                    {#if item.sku === 'SYS-JASA'}
                      <span class="px-1.5 py-0.2 rounded text-[9px] bg-emerald-100 text-emerald-800 font-bold border border-emerald-200 flex-shrink-0">JASA</span>
                    {:else if item.sku === 'SYS-ONGKIR'}
                      <span class="px-1.5 py-0.2 rounded text-[9px] bg-orange-100 text-orange-800 font-bold border border-orange-200 flex-shrink-0">ONGKIR</span>
                    {:else if product?.productType === 'BUNDLE'}
                      <span class="px-1.5 py-0.2 rounded text-[9px] bg-purple-100 text-purple-800 font-bold border border-purple-200 flex-shrink-0">PAKET</span>
                    {/if}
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
                {item.sku === 'SYS-JASA' || item.sku === 'SYS-ONGKIR' ? '-' : (item.selectedBatchNo || "REGULER")}
              </td>

              <!-- 6. Exp. Date Cell -->
              <td class="p-0 h-9 w-24 px-2 border-r border-slate-200 align-middle font-mono text-[11px] text-slate-600">
                {item.sku === 'SYS-JASA' || item.sku === 'SYS-ONGKIR' ? '-' : (item.selectedBatchExp || "-")}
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
                  placeholder="Ketik nama obat / scan barcode di sini..."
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
              <td colspan="14" class="py-10 text-center text-slate-400">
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
      {#if serviceFee > 0}
        <div class="flex justify-between text-slate-600 items-center">
          <span>Biaya Jasa{serviceFeeNote ? ` (${serviceFeeNote})` : ""}:</span>
          <span class="font-mono font-semibold text-emerald-700">Rp {serviceFee.toLocaleString("id-ID")}</span>
        </div>
      {/if}
      {#if customerTypeDropdown === "delivery" && shippingCost > 0}
        <div class="flex justify-between text-slate-600 items-center">
          <span>Ongkir ({courierName}):</span>
          <span class="font-mono font-semibold text-orange-700">Rp {shippingCost.toLocaleString("id-ID")}</span>
        </div>
      {/if}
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
        onclick={openServiceFeeModal}
        class="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-[11px] border border-emerald-300 flex items-center gap-1 cursor-pointer"
        title="Input Jasa & Tindakan Medis (F4)"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border border-emerald-300">F4</kbd>
        <Stethoscope class="w-3 h-3 text-emerald-600 inline" />
        <span>Jasa / Tindakan</span>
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
        title="Simpan draft dan buka transaksi baru untuk pelanggan berikutnya (F6)"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F6</kbd>
        <span>Draft Baru</span>
      </button>

      <button
        type="button"
        onclick={openHeldModal}
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
        title="Daftar Draft Transaksi Kasir (F7)"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F7</kbd>
        <span>Daftar Draft ({heldCarts.length})</span>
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
        onclick={() => goto("/pelayanan")}
        class="px-2 py-1 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 font-bold text-[11px] border border-slate-200 flex items-center gap-1 cursor-pointer"
        title="Buka Halaman Pelayanan Resep Dokter & Racikan (F9)"
      >
        <kbd class="font-mono text-[9px] bg-white px-1 py-0.2 rounded border">F9</kbd>
        <span>Pelayanan</span>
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

<!-- MODAL: DAFTAR DRAFT TRANSAKSI KASIR (F7) -->
{#if showHeldModal}
  <div
    use:portal
    data-modal-overlay
    onclick={(e) => { if (e.target === e.currentTarget) closeHeldModal(); }}
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <RotateCcw class="w-4 h-4 text-blue-600" />
          <span>Daftar Draft Transaksi (F7)</span>
        </h3>
        <button type="button" onclick={closeHeldModal} class="text-slate-400 hover:text-slate-600 p-1 cursor-pointer transition-colors" title="Tutup (Esc)">
          <X class="w-4 h-4" />
        </button>
      </div>

      {#if heldCarts.length === 0}
        <div class="py-8 text-center text-slate-400 text-xs">
          Tidak ada draft transaksi saat ini.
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
              placeholder="Cari no. draft / invoice, nama pasien, atau pelanggan..."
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
            Tidak ada draft transaksi yang cocok dengan "{heldSearchQuery}".
          </div>
        {:else}
          <div class="space-y-2 max-h-80 overflow-y-auto">
            {#each filteredHeldCarts as hc, hcIdx}
              <div
                role="button"
                tabindex="0"
                onclick={() => recallCart(hc)}
                onkeydown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    recallCart(hc);
                  }
                }}
                class="p-3 rounded-xl flex items-center justify-between text-xs border transition-all cursor-pointer hover:border-blue-400 hover:shadow-xs {hc.id === currentTransactionId ? 'bg-emerald-50/90 border-emerald-300 ring-2 ring-emerald-500/40 shadow-xs' : (selectedHeldIndex === hcIdx ? 'bg-blue-50/90 border-blue-400 ring-2 ring-blue-500/40 shadow-xs' : 'bg-slate-50 border-slate-200 hover:bg-slate-100/70')}"
              >
                <div>
                  <div class="flex items-center gap-2">
                    <span class="font-bold text-slate-900">{hc.refNo} &bull; {hc.patientName}</span>
                    {#if hc.id === currentTransactionId}
                      <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-emerald-600 text-white shadow-2xs">Sedang Aktif</span>
                    {/if}
                  </div>
                  <div class="text-[10px] text-slate-500">Draft disimpan: {hc.heldAt} &bull; {hc.cart.length} item obat &bull; Mode: {MODE_CONFIG[toValidPriceTier(hc.customerType)]?.name || hc.customerType}</div>
                  <div class="font-mono font-bold text-blue-700 mt-0.5">Rp {hc.total.toLocaleString("id-ID")}</div>
                </div>
                <div class="flex items-center gap-1.5">
                  {#if isSupervisorOrAbove}
                    <button
                      type="button"
                      onclick={(e) => {
                        e.stopPropagation();
                        handleCancelParkedCart(hc);
                      }}
                      class="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                      title="Batalkan Draft (Khusus Supervisor / Rekam Audit)"
                    >
                      <Trash2 class="w-4 h-4" />
                    </button>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      {/if}

      <div class="pt-2 border-t border-slate-100 flex justify-end">
        <button
          type="button"
          onclick={closeHeldModal}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer transition-colors"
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
    class="modal-overlay print:!hidden fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) {
        showPettyCashModal = false;
        focusSearchInput();
      }
    }}
    role="presentation"
  >
    <div
      class="bg-white/95 backdrop-blur-xl rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-white/80 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto"
    >
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold">
          <ArrowDownLeft class="w-5 h-5 text-brand-red-600" />
          <span>Input Kas Keluar / Kas Kecil (F5)</span>
        </div>
        <button
          onclick={() => {
            showPettyCashModal = false;
            focusSearchInput();
          }}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg transition-colors cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="grid grid-cols-2 gap-3 text-xs">
        <div>
          <span class="font-bold text-slate-700 block mb-1">Jenis Arus Kas</span>
          <div class="px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-rose-600 flex items-center justify-between select-none">
            <span class="flex items-center gap-1.5">
              <span>Pengeluaran Kas (OUT)</span>
            </span>
          </div>
        </div>

        <div>
          <span class="font-bold text-slate-700 block mb-1">Sumber / Akun Kas</span>
          <div class="px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-amber-700 flex items-center justify-between select-none">
            <span>Kas Kecil / Laci Kasir (KAS_LACI)</span>
          </div>
        </div>

        <div class="col-span-2">
          <label for="pos-petty-cat" class="font-bold text-slate-700 block mb-1">Kategori Transaksi</label>
          <Select
            id="pos-petty-cat"
            value={pettyCashCategory}
            onchange={(val) => (pettyCashCategory = val)}
            options={pettyCashCategories}
          />
        </div>

        <div>
          <label for="pos-petty-amount" class="font-bold text-slate-700 block mb-1">Nominal (Rp)</label>
          <input
            bind:this={pettyCashAmountInputEl}
            id="pos-petty-amount"
            type="number"
            min="500"
            step="500"
            bind:value={pettyCashAmount}
            placeholder="0"
            onkeydown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleSavePettyCash();
              }
            }}
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-brand-red-600 text-sm focus:bg-white focus:ring-2 focus:ring-brand-red-500"
          />
          {#if pettyCashAmount > 0}
            <span class="pl-1 text-[11px] font-mono font-semibold text-slate-500 block mt-1">
              Rp {pettyCashAmount.toLocaleString("id-ID")}
            </span>
          {/if}
        </div>

        <div>
          <span class="font-bold text-slate-700 block mb-1">Cabang Apotek</span>
          <div class="px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center justify-between select-none">
            <div class="flex items-center gap-1.5 truncate">
              <Store class="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span class="truncate">{selectedBranch?.name || authStore.user?.branchName || "Cabang Utama"}</span>
            </div>
            <span class="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded font-mono shrink-0">Terkunci</span>
          </div>
        </div>

        <div class="col-span-2">
          <label for="pos-petty-desc" class="font-bold text-slate-700 block mb-1">Keterangan Lengkap</label>
          <textarea
            id="pos-petty-desc"
            rows="2"
            bind:value={pettyCashReason}
            placeholder="Contoh: Beli 5 roll kertas thermal 80mm kasir, plastik kresek apotek..."
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs focus:bg-white focus:ring-2 focus:ring-amber-500"
          ></textarea>
        </div>
      </div>

      <div class="border-t border-slate-100 pt-4 flex items-center justify-end gap-2">
        <button
          type="button"
          onclick={() => {
            showPettyCashModal = false;
            focusSearchInput();
          }}
          class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 transition-all cursor-pointer {pettyCashBtnIndex === 0 ? 'ring-2 ring-offset-2 ring-blue-500 scale-[1.01]' : ''}"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleSavePettyCash}
          disabled={isSubmittingPettyCash}
          class="px-4 py-2 rounded-xl bg-brand-red-600 hover:bg-brand-red-700 text-white font-bold text-xs shadow-sm disabled:opacity-50 transition-all cursor-pointer {pettyCashBtnIndex === 1 ? 'ring-2 ring-offset-2 ring-brand-red-500 scale-[1.01]' : ''}"
        >
          {isSubmittingPettyCash ? "Menyimpan..." : "Simpan ke Buku Kas"}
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
          <span>{showAddDoctorForm ? "Tambah Dokter Baru" : "Pilih Dokter Penulis Resep"}</span>
        </h3>
        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={() => {
              showAddDoctorForm = !showAddDoctorForm;
              if (showAddDoctorForm && doctorSearchQuery.trim() && !newDoctorName) {
                newDoctorName = doctorSearchQuery.trim();
              }
            }}
            class="flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-lg transition-colors {showAddDoctorForm
              ? 'bg-slate-100 text-slate-700 border border-slate-300 hover:bg-slate-200'
              : 'bg-blue-600 hover:bg-blue-700 text-white shadow-xs'}"
          >
            {#if showAddDoctorForm}
              <ArrowLeft class="w-3.5 h-3.5" />
              <span>Daftar</span>
            {:else}
              <Plus class="w-3.5 h-3.5" />
              <span>+ Tambah</span>
            {/if}
          </button>
          <button onclick={handleDismissDoctorModal} class="text-slate-400 hover:text-slate-600 p-1">
            <X class="w-4 h-4" />
          </button>
        </div>
      </div>

      {#if showAddDoctorForm}
        <!-- Form Tambah Dokter Baru -->
        <form onsubmit={(e) => { e.preventDefault(); handleSaveNewDoctor(); }} class="space-y-3">
          <div>
            <label for="new-doc-name" class="block text-[11px] font-bold text-slate-700 mb-1">
              Nama Dokter <span class="text-red-500">*</span>
            </label>
            <input
              id="new-doc-name"
              type="text"
              bind:value={newDoctorName}
              placeholder="Contoh: dr. Andi Pratama, Sp.A"
              class="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
              required
            />
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label for="new-doc-sip" class="block text-[11px] font-bold text-slate-700 mb-1">
                No. SIP
              </label>
              <input
                id="new-doc-sip"
                type="text"
                bind:value={newDoctorSip}
                placeholder="503/SIP/2024 (opsional)"
                class="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
              />
            </div>
            <div>
              <label for="new-doc-spec" class="block text-[11px] font-bold text-slate-700 mb-1">
                Spesialisasi
              </label>
              <input
                id="new-doc-spec"
                type="text"
                bind:value={newDoctorSpecialization}
                placeholder="Dokter Umum / Spesialis"
                class="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
              />
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label for="new-doc-hosp" class="block text-[11px] font-bold text-slate-700 mb-1">
                Rumah Sakit / Klinik
              </label>
              <input
                id="new-doc-hosp"
                type="text"
                bind:value={newDoctorHospital}
                placeholder="Praktik Mandiri / RSUD"
                class="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
              />
            </div>
            <div>
              <label for="new-doc-phone" class="block text-[11px] font-bold text-slate-700 mb-1">
                No. Telepon / HP
              </label>
              <input
                id="new-doc-phone"
                type="text"
                bind:value={newDoctorPhone}
                placeholder="08xxxxxxxxxx (opsional)"
                class="w-full px-3 py-2 text-xs font-medium rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-[#1d63d8] transition-all"
              />
            </div>
          </div>

          <div class="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              onclick={resetAddDoctorForm}
              class="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSavingDoctor}
              class="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50"
            >
              {#if isSavingDoctor}
                <RefreshCw class="w-3.5 h-3.5 animate-spin" />
                <span>Menyimpan...</span>
              {:else}
                <Check class="w-3.5 h-3.5" />
                <span>Simpan & Pilih Dokter</span>
              {/if}
            </button>
          </div>
        </form>
      {:else}
        <!-- Search Filter -->
        <div class="pb-1 flex-shrink-0">
          <div class="relative flex items-center">
            <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              bind:this={doctorSearchInputEl}
              type="text"
              bind:value={doctorSearchQuery}
              placeholder="Cari nama dokter, SIP, spesialisasi, atau RS/klinik..."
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

        {#if isLoadingDoctors && doctors.length === 0}
          <div class="py-12 flex flex-col items-center justify-center text-slate-400 text-xs space-y-2">
            <RefreshCw class="w-6 h-6 animate-spin text-blue-600" />
            <span>Memuat daftar dokter...</span>
          </div>
        {:else if filteredDoctors.length === 0}
          <div class="py-8 text-center text-slate-400 text-xs space-y-3">
            {#if doctors.length === 0}
              <p class="font-medium text-slate-600">Belum ada data dokter terdaftar di sistem.</p>
              <button
                type="button"
                onclick={() => {
                  showAddDoctorForm = true;
                }}
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold transition-colors shadow-xs"
              >
                <Plus class="w-3.5 h-3.5" />
                Tambah Dokter Baru
              </button>
            {:else}
              <p>Tidak ada dokter yang cocok dengan pencarian "{doctorSearchQuery}".</p>
              {#if doctorSearchQuery.trim()}
                <button
                  type="button"
                  onclick={() => {
                    newDoctorName = doctorSearchQuery.trim();
                    showAddDoctorForm = true;
                  }}
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold border border-blue-200 transition-colors"
                >
                  <Plus class="w-3.5 h-3.5" />
                  Tambah "{doctorSearchQuery.trim()}" sebagai Dokter Baru
                </button>
              {/if}
            {/if}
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
                  <div class="text-[10px] text-slate-500 font-mono">SIP: {doc.sip || "-"}</div>
                  <div class="text-[10px] text-slate-400">{doc.specialization ? `${doc.specialization} • ` : ""}{doc.hospital || "Praktik Mandiri"}</div>
                </div>
                <span class="text-blue-700 font-bold text-xs">Pilih</span>
              </button>
            {/each}
          </div>
        {/if}

        <div class="pt-2 border-t border-slate-100 flex justify-between items-center">
          <span class="text-[11px] text-slate-400">{filteredDoctors.length} dokter terdaftar</span>
          <button
            type="button"
            onclick={handleDismissDoctorModal}
            class="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50"
          >
            Tutup (Esc)
          </button>
        </div>
      {/if}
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
    <div class="bg-white rounded-2xl {activeShift && shiftCloseMode === 'DENOMINATION' ? 'max-w-xl' : 'max-w-md'} w-full p-6 shadow-2xl border border-slate-200 space-y-4 my-auto max-h-[92vh] flex flex-col">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100 flex-shrink-0">
        <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Clock class="w-4 h-4 text-blue-600" />
          <span>Rekonsiliasi & Shift Kasir (F10)</span>
        </h3>
        <button onclick={() => (isShiftModalOpen = false)} class="text-slate-400 hover:text-slate-600 p-1" aria-label="Tutup Modal Shift">
          <X class="w-4 h-4" />
        </button>
      </div>

      {#if shiftClosureSuccess}
        <div class="p-3 bg-emerald-50 text-emerald-800 rounded-xl text-xs font-bold border border-emerald-200 flex items-center gap-2">
          <CheckCircle2 class="w-4 h-4 text-emerald-600" />
          <span>{shiftClosureSuccess}</span>
        </div>
      {:else if !activeShift}
        <!-- BUKA SHIFT -->
        <div class="space-y-3 text-xs overflow-y-auto pr-1">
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

        <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2 flex-shrink-0">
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
        <!-- TUTUP SHIFT -->
        <div class="space-y-3 text-xs overflow-y-auto scrollbar-minimalist pr-1">
          <!-- RINGKASAN DATA SISTEM -->
          <div class="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-1.5">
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
            {#if shiftPettyCashIn > 0}
              <div class="flex justify-between text-emerald-800">
                <span>Pemasukan Kas Kecil:</span>
                <span class="font-mono font-bold text-emerald-600">+ Rp {shiftPettyCashIn.toLocaleString("id-ID")}</span>
              </div>
            {/if}
            {#if shiftCashRefunds > 0}
              <div class="flex justify-between text-rose-800">
                <span>Retur Tunai:</span>
                <span class="font-mono font-bold text-rose-600">- Rp {shiftCashRefunds.toLocaleString("id-ID")}</span>
              </div>
            {/if}
            <div class="pt-2 border-t border-slate-200 flex justify-between font-bold text-blue-900">
              <span>Uang Seharusnya di Laci (Expected):</span>
              <span class="font-mono text-sm">Rp {shiftExpectedCash.toLocaleString("id-ID")}</span>
            </div>
          </div>

          <!-- TAB SWITCH: HITUNG PECAHAN VS MANUAL -->
          <div class="flex items-center p-1 bg-slate-100 rounded-xl gap-1">
            <button
              type="button"
              onclick={() => (shiftCloseMode = "DENOMINATION")}
              class="flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 {shiftCloseMode === 'DENOMINATION' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'}"
            >
              <Banknote class="w-3.5 h-3.5" />
              Hitung Pecahan
            </button>
            <button
              type="button"
              onclick={() => (shiftCloseMode = "DIRECT")}
              class="flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 {shiftCloseMode === 'DIRECT' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'}"
            >
              <DollarSign class="w-3.5 h-3.5" />
              Input Manual
            </button>
          </div>

          <!-- MODE HITUNG PECAHAN -->
          {#if shiftCloseMode === "DENOMINATION"}
            <CashDenominationCounter
              bind:counts={shiftDenomCounts}
              expectedCash={shiftExpectedCash}
              onTotalChange={(tot) => {
                shiftActualCash = tot;
              }}
            />
          {:else}
            <!-- MODE INPUT LANGSUNG -->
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
          {/if}

          <!-- CATATAN TAMBAHAN -->
          <div>
            <label for="pos-shift-close-notes" class="font-bold text-slate-700 block mb-1">Catatan Tambahan (Opsional):</label>
            <input
              id="pos-shift-close-notes"
              type="text"
              bind:value={shiftNotes}
              placeholder="Keterangan kondisi kasir / selisih jika ada..."
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div class="border-t border-slate-100 pt-3 flex items-center justify-end gap-2 flex-shrink-0">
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
              <span class="flex items-center gap-1.5">
                <Stethoscope class="w-3.5 h-3.5 text-emerald-600" />
                <span>Input Jasa & Tindakan Medis</span>
              </span>
              <kbd class="px-2 py-0.5 rounded bg-emerald-100 font-mono font-bold text-emerald-900 border border-emerald-300">F4</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Kas Keluar / Kas Kecil</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F5</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Draft Baru (Buka Transaksi Baru)</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F6</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Daftar Draft Transaksi</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F7</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Pilih Pasien / Pelanggan</span>
              <kbd class="px-2 py-0.5 rounded bg-white font-mono font-bold text-slate-800 border">F8</kbd>
            </div>
            <div class="p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
              <span>Pelayanan Resep & Racikan</span>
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

<!-- MODAL: BIAYA JASA & TINDAKAN KLINIK -->
{#if showServiceFeeModal}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/60 backdrop-blur-md z-[110] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] my-auto animate-fadeIn">
      <!-- Modal Header -->
      <div class="flex items-center justify-between pb-3 border-b border-slate-100 flex-shrink-0">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100 shadow-2xs">
            <Stethoscope class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Biaya Jasa & Tindakan Klinik</span>
            </h3>
            <p class="text-[11px] text-slate-500">
              Pilih layanan standar apotek atau input biaya tindakan manual.
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => {
            showServiceFeeModal = false;
            focusSearchInput();
          }}
          class="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
          title="Tutup (Esc)"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- Presets from clinicServices -->
      <div class="py-3 flex-1 overflow-y-auto space-y-3">
        {#if clinicServices.some((s) => s.isActive !== false)}
          <div>
            <div class="flex items-center justify-between mb-2">
              <span class="text-[11px] font-bold text-slate-700">Layanan & Tindakan Standar:</span>
              <span class="text-[10px] text-slate-400 font-medium">Klik untuk memilih tarif preset</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-0.5">
              {#each clinicServices.filter((s) => s.isActive !== false) as srv}
                {@const isSelected = modalSelectedServiceId === srv.id}
                {@const srvName = srv.name || srv.serviceName || srv.code || "Layanan Apotek"}
                {@const srvTariff = Number(srv.tariff ?? srv.fee ?? 0)}
                {@const cat = (srv.category || "TINDAKAN").toUpperCase()}
                {@const badgeClass =
                  cat.includes("PEMERIKSAAN") || cat.includes("LAB")
                    ? "bg-sky-50 text-sky-700 border-sky-200/80"
                    : cat.includes("KONSULTASI")
                    ? "bg-indigo-50 text-indigo-700 border-indigo-200/80"
                    : "bg-emerald-50 text-emerald-700 border-emerald-200/80"}
                <button
                  type="button"
                  onclick={() => selectPresetService(srv)}
                  class="text-left p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-1.5 {isSelected ? 'bg-emerald-50/90 border-emerald-500 ring-2 ring-emerald-500/20 shadow-xs' : 'bg-white hover:bg-slate-50/80 border-slate-200 hover:border-emerald-300'}"
                >
                  <div>
                    <div class="flex items-start justify-between gap-1.5">
                      <span class="text-xs font-bold text-slate-800 leading-snug">{srvName}</span>
                      {#if srv.category}
                        <span class="text-[9px] px-1.5 py-0.5 rounded border font-semibold shrink-0 uppercase {badgeClass}">
                          {srv.category}
                        </span>
                      {/if}
                    </div>
                    {#if srv.description}
                      <p class="text-[10px] text-slate-500 line-clamp-1 mt-0.5 leading-tight">{srv.description}</p>
                    {/if}
                  </div>
                  <div class="pt-1.5 border-t border-slate-100 flex items-center justify-between mt-auto">
                    <span class="font-mono text-xs font-bold text-emerald-700">Rp {srvTariff.toLocaleString("id-ID")}</span>
                    {#if isSelected}
                      <span class="text-[10px] text-emerald-700 font-bold flex items-center gap-0.5 bg-emerald-100/80 px-1.5 py-0.5 rounded-md">
                        <Check class="w-3 h-3" /> Dipilih
                      </span>
                    {/if}
                  </div>
                </button>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Custom / Edit Inputs -->
        <div class="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
          <span class="text-[11px] font-bold text-slate-700 block">Keterangan & Nominal Jasa:</span>
          <div>
            <label for="pos-modal-fee-note" class="text-[10px] text-slate-500 font-semibold block mb-0.5">Nama / Catatan Tindakan:</label>
            <input
              id="pos-modal-fee-note"
              type="text"
              bind:value={modalServiceFeeNote}
              placeholder="Contoh: Cek Gula Darah Puasa, Injeksi Obat..."
              class="w-full px-2.5 py-1.5 text-xs bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-slate-800 font-medium"
            />
          </div>
          <div>
            <label for="pos-modal-fee-amount" class="text-[10px] text-slate-500 font-semibold block mb-0.5">Nominal Biaya Jasa (Rp):</label>
            <div class="relative">
              <span class="absolute left-2.5 top-1.5 text-xs text-slate-400 font-mono">Rp</span>
              <input
                id="pos-modal-fee-amount"
                type="number"
                min="0"
                step="1000"
                bind:value={modalServiceFee}
                placeholder="0"
                class="w-full pl-8 pr-2.5 py-1.5 text-xs font-mono font-bold text-slate-800 bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- Modal Footer -->
      <div class="flex items-center justify-between pt-3 border-t border-slate-100 flex-shrink-0">
        {#if serviceFee > 0 || modalServiceFee > 0}
          <button
            type="button"
            onclick={removeServiceFee}
            class="px-3 py-1.5 text-xs font-bold text-red-600 hover:text-red-800 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
          >
            Hapus Jasa
          </button>
        {:else}
          <div></div>
        {/if}
        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={() => {
              showServiceFeeModal = false;
              focusSearchInput();
            }}
            class="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={applyServiceFee}
            class="px-4 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            Terapkan Jasa
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL: BIAYA ONGKIR & EKSPEDISI PENGIRIMAN -->
{#if showShippingModal}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-[#0a192f]/60 backdrop-blur-md z-[110] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 flex flex-col max-h-[90vh] my-auto animate-fadeIn">
      <!-- Modal Header -->
      <div class="flex items-center justify-between pb-3 border-b border-slate-100 flex-shrink-0">
        <div class="flex items-center gap-2.5">
          <div class="w-9 h-9 rounded-xl bg-orange-50 text-orange-700 flex items-center justify-center border border-orange-100 shadow-2xs">
            <Truck class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Biaya Ongkos Kirim & Kurir</span>
            </h3>
            <p class="text-[11px] text-slate-500">
              Pilih kurir / ekspedisi standar atau input ongkir manual ke keranjang.
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => {
            showShippingModal = false;
            focusSearchInput();
          }}
          class="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors"
          title="Tutup (Esc)"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- Presets from couriers -->
      <div class="py-3 flex-1 overflow-y-auto space-y-3">
        {#if couriers.length > 0}
          <div>
            <span class="text-[11px] font-bold text-slate-700 block mb-1.5">Pilihan Kurir & Ekspedisi Tersedia:</span>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {#each couriers as c}
                {@const isSelected = modalCourierName === c.name}
                <button
                  type="button"
                  onclick={() => selectPresetCourier(c)}
                  class="text-left p-2.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between {isSelected ? 'bg-orange-50/80 border-orange-500 ring-2 ring-orange-500/20 shadow-xs' : 'bg-slate-50/70 hover:bg-white border-slate-200 hover:border-orange-300'}"
                >
                  <div class="flex items-start justify-between gap-1">
                    <span class="text-xs font-bold text-slate-800">{c.name}</span>
                    {#if c.code}
                      <span class="text-[9px] px-1.5 py-0.2 rounded bg-slate-200/70 text-slate-600 font-semibold">{c.code}</span>
                    {/if}
                  </div>
                  <div class="mt-1 flex items-center justify-between">
                    <span class="font-mono text-xs font-bold text-orange-700">Rp {Number(c.defaultFee || c.defaultCost || 0).toLocaleString("id-ID")}</span>
                    {#if isSelected}
                      <span class="text-[10px] text-orange-700 font-bold flex items-center gap-0.5"><Check class="w-3 h-3" /> Dipilih</span>
                    {/if}
                  </div>
                </button>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Custom / Edit Inputs -->
        <div class="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200 space-y-2.5">
          <span class="text-[11px] font-bold text-slate-700 block">Detail Pengiriman:</span>
          <div>
            <label for="pos-modal-courier-name" class="text-[10px] text-slate-500 font-semibold block mb-0.5">Nama Kurir / Ekspedisi:</label>
            <input
              id="pos-modal-courier-name"
              type="text"
              bind:value={modalCourierName}
              placeholder="Contoh: Kurir Internal Apotek, Grab, J&T..."
              class="w-full px-2.5 py-1.5 text-xs bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-slate-800 font-medium"
            />
          </div>
          <div>
            <label for="pos-modal-shipping-amount" class="text-[10px] text-slate-500 font-semibold block mb-0.5">Nominal Ongkir (Rp):</label>
            <div class="relative">
              <span class="absolute left-2.5 top-1.5 text-xs text-slate-400 font-mono">Rp</span>
              <input
                id="pos-modal-shipping-amount"
                type="number"
                min="0"
                step="500"
                bind:value={modalShippingCost}
                placeholder="0"
                class="w-full pl-8 pr-2.5 py-1.5 text-xs font-mono font-bold text-slate-800 bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500"
              />
            </div>
          </div>
          <div>
            <label for="pos-modal-delivery-addr" class="text-[10px] text-slate-500 font-semibold block mb-0.5">Alamat Tujuan Pengantaran (Opsional):</label>
            <input
              id="pos-modal-delivery-addr"
              type="text"
              bind:value={modalDeliveryAddress}
              placeholder="Jl. Perintis Kemerdekaan No. 12..."
              class="w-full px-2.5 py-1.5 text-xs bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-slate-800 font-medium"
            />
          </div>
          <div>
            <label for="pos-modal-delivery-phone" class="text-[10px] text-slate-500 font-semibold block mb-0.5">No. Telepon / WhatsApp Penerima (Opsional):</label>
            <input
              id="pos-modal-delivery-phone"
              type="text"
              bind:value={modalDeliveryPhone}
              placeholder="08123456789"
              class="w-full px-2.5 py-1.5 text-xs bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 text-slate-800 font-medium"
            />
          </div>
        </div>
      </div>

      <!-- Modal Footer -->
      <div class="flex items-center justify-between pt-3 border-t border-slate-100 flex-shrink-0">
        {#if shippingCost > 0 || modalShippingCost > 0 || cart.some(i => i.sku === "SYS-ONGKIR")}
          <button
            type="button"
            onclick={removeShippingFee}
            class="px-3 py-1.5 text-xs font-bold text-red-600 hover:text-red-800 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
          >
            Hapus Ongkir
          </button>
        {:else}
          <div></div>
        {/if}
        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={() => {
              showShippingModal = false;
              focusSearchInput();
            }}
            class="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={applyShippingFee}
            class="px-4 py-1.5 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            Terapkan Ongkir
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL: PASSWORD LOCK SCREEN (F12) -->
{#if isTerminalLocked}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-slate-950/95 backdrop-blur-xl z-[120] flex items-center justify-center p-4 overflow-y-auto"
    role="dialog"
  >
    <div class="bg-white/10 border border-white/20 rounded-3xl p-6 sm:p-8 max-w-sm w-full text-center text-white space-y-4 shadow-2xl backdrop-blur-2xl">
      <div class="w-16 h-16 rounded-full bg-gradient-to-tr from-rose-600 to-blue-600 mx-auto flex items-center justify-center shadow-lg border border-white/30">
        <Lock class="w-7 h-7 text-white" />
      </div>

      <div>
        <h3 class="text-base font-bold">Terminal Kasir Terkunci (F12)</h3>
        <p class="text-xs text-slate-300 mt-1">Masukkan password akun untuk membuka kunci</p>
      </div>

      <!-- Kasir Info Card -->
      <div class="p-3 rounded-2xl bg-white/5 border border-white/10 flex items-center gap-3 text-left">
        <div class="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-500 to-indigo-600 text-white font-bold text-xs flex items-center justify-center border border-white/20 overflow-hidden flex-shrink-0">
          {#if authStore.user?.avatarUrl}
            <img src={authStore.user.avatarUrl} alt="Avatar" class="w-full h-full object-cover" />
          {:else}
            <span>{(authStore.user?.fullName || "Kasir").slice(0, 2).toUpperCase()}</span>
          {/if}
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-bold text-white truncate">{authStore.user?.fullName || "Kasir Bertugas"}</div>
          <div class="text-[11px] text-blue-300 font-mono truncate">@{authStore.user?.username || "kasir"} &bull; {authStore.user?.branchName || "Apotek"}</div>
        </div>
      </div>

      {#if lockPasswordError}
        <div class="text-xs font-semibold text-rose-200 bg-rose-500/20 py-2 px-3 rounded-xl border border-rose-400/30 text-left flex items-center gap-2">
          <AlertCircle class="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{lockPasswordError}</span>
        </div>
      {/if}

      <!-- Form Password -->
      <form onsubmit={(e) => { e.preventDefault(); handleUnlockTerminal(); }} class="space-y-3">
        <div class="relative">
          <input
            bind:this={lockPasswordInputEl}
            type={showLockPassword ? "text" : "password"}
            bind:value={lockPasswordInput}
            placeholder="Password akun Anda"
            autocomplete="current-password"
            class="w-full pl-4 pr-10 py-3 bg-white/10 border border-white/20 rounded-2xl text-xs text-white placeholder-slate-400 focus:bg-white/20 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-transparent transition-all"
          />
          <button
            type="button"
            onclick={() => (showLockPassword = !showLockPassword)}
            class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 hover:text-white p-1"
            title={showLockPassword ? "Sembunyikan password" : "Lihat password"}
          >
            {#if showLockPassword}
              <EyeOff class="w-4 h-4" />
            {:else}
              <Eye class="w-4 h-4" />
            {/if}
          </button>
        </div>

        <button
          type="submit"
          disabled={isUnlockingTerminal || !lockPasswordInput.trim()}
          class="w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:from-blue-700 active:to-indigo-700 disabled:opacity-50 text-white font-bold rounded-2xl text-xs transition-all shadow-lg shadow-blue-900/40 cursor-pointer flex items-center justify-center gap-2"
        >
          {#if isUnlockingTerminal}
            <span class="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
            <span>Memverifikasi...</span>
          {:else}
            <span>Buka Kunci Layar (Enter)</span>
          {/if}
        </button>
      </form>

      <div class="pt-1 border-t border-white/10">
        <button
          type="button"
          onclick={() => {
            isTerminalLocked = false;
            if (typeof window !== "undefined") {
              localStorage.removeItem(POS_LOCK_STORAGE_KEY);
            }
            authStore.clearSession();
            goto("/login");
          }}
          class="text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          Bukan Anda? <span class="text-blue-300 underline font-semibold">Ganti Akun Kasir</span>
        </button>
      </div>
    </div>
  </div>
{/if}
