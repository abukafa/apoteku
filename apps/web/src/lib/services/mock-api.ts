import type { ActiveUser } from '../stores/authStore.svelte';
import { browser } from '$app/environment';
import { localDb } from '@apoteku/db/client-indexeddb';
import { networkStore } from '../stores/networkStore.svelte';
import { api } from './api.js';

const BRANCHES_CACHE_KEY = 'apoteku_cached_branches';

export type PriceTier = 'general' | 'prescription' | 'wholesale' | 'delivery' | 'member';

export type DrugClass = 'OTC' | 'LIMITED_OTC' | 'ETHICAL' | 'NARCOTICS' | 'PSYCHOTROPIC';

export interface ProductPriceTiers {
  general: number;
  prescription: number;
  wholesale: number;
  delivery: number;
  member: number;
}

export interface ProductUnit {
  unit: string;
  multiplier: number;
  buyPrice?: number;
  isSellable?: boolean;
  isPurchaseUnit?: boolean;
  prices: ProductPriceTiers;
}

export interface ProductBatch {
  id: string;
  batchNumber: string;
  branchId: string;
  expiryDate: string;
  stock: number;
  buyPrice: number;
}

export interface Product {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  genericName?: string;
  imageUrl?: string | null;
  composition?: string;
  dosageForm?: string;
  sideEffects?: string;
  categoryId: string;
  categoryName: string;
  drugClass: DrugClass;
  requiresPrescription: boolean;
  isConsignment: boolean;
  manufacturer: string;
  description: string;
  indication: string;
  dosage: string;
  baseUnit: string;
  defaultPurchaseUnit?: string;
  referenceBuyPriceBase?: number;
  productType?: "REGULAR" | "COMPOUND" | "BUNDLE" | "SERVICE";
  totalStock?: number;
  systemStock?: number;
  unbatchedDeficit?: number;
  units: ProductUnit[];
  batches: ProductBatch[];
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  isCenter: boolean;
  phone: string;
  address: string;
  sia: string;
  siaNumber?: string;
  sipa: string;
  sipaNumber?: string[];
  sipaExpiry?: string;
  pharmacistName: string[] | string;
  nib?: string;
  npwp?: string;
  signatureUrl?: string;
  stampUrl?: string;
}

export interface Category {
  id: string;
  code: string;
  name: string;
  icon?: string;
  description?: string;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  phone: string;
  address: string;
  priceTier: PriceTier;
  loyaltyPoints: number;
}

export interface Doctor {
  id: string;
  code?: string;
  name: string;
  sip: string;
  hospital?: string;
  phone?: string;
  specialization?: string;
}

export interface Supplier {
  id: string;
  code: string;
  name: string;
  phone: string;
  address: string;
  topDays: number;
  pbfLicense: string;
  isConsignment?: boolean;
}

export interface CashierShift {
  id: string;
  branchId: string;
  shiftName: string;
  shiftNumber?: number;
  cashierId: string;
  cashierName: string;
  startTime: string;
  startingCash: number;
  initialCash?: number;
  isOpen?: boolean;
  status: 'OPEN' | 'CLOSED';
}

export interface CartItemBatchAllocation {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
}

export interface CartItem {
  id?: string;
  productId: string;
  sku: string;
  name: string;
  selectedUnit: string;
  baseUnit?: string;
  multiplier: number;
  priceTier: PriceTier;
  unitPrice: number;
  quantity: number;
  discountPercent: number;
  discountAmount: number;
  subtotal: number;
  batches: CartItemBatchAllocation[];
  isPrescription?: boolean;
  isConsignment?: boolean;
  isZeroStockPending?: boolean;
  dosageInstruction?: string;
  dosageRules?: string;
  selectedBatchNo?: string;
  selectedBatchExp?: string;
  tuslahAmount?: number;
  embalaseAmount?: number;
  isVoided?: boolean;
  originalQty?: number;
  voidReason?: string;
}

export interface CheckoutPayload {
  branchId: string;
  cashierId: string;
  cashierName: string;
  cashierShiftId?: string;
  customerId?: string;
  customerName?: string;
  customerType?: string;
  patientName?: string;
  doctorId?: string;
  doctorName?: string;
  deliveryRecipientPhone?: string;
  deliveryRecipientAddress?: string;
  deliveryAddress?: string;
  deliveryCourier?: string;
  shippingCost?: number;
  shippingCourier?: string;
  serviceFee?: number;
  serviceFeeNote?: string;
  paymentMethod: 'CASH' | 'QRIS' | 'DEBIT' | 'EDC_DEBIT' | 'EDC_CREDIT' | 'TRANSFER' | 'TEMPO';
  items: CartItem[];
  subtotal: number;
  invoiceDiscount: number;
  taxAmount: number;
  taxPercent?: number;
  tuslahAmount?: number;
  embalaseAmount?: number;
  roundingAmount: number;
  grandTotal: number;
  cashPaid: number;
  changeAmount: number;
  notes?: string;
  tempoDueDate?: string;
  downPayment?: number;
}

export interface CheckoutResult {
  success: boolean;
  invoiceNumber: string;
  transactionTime: string;
  message: string;
  payload: CheckoutPayload;
}

// Simulasi network delay
const delay = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));

const DEFAULT_CATEGORIES: Category[] = [
  { id: "cat-1", name: "Obat Bebas & Alkes", code: "BEBAS", description: "Obat bebas tanda hijau" },
  { id: "cat-2", name: "Obat Bebas Terbatas", code: "BEBAS_TERBATAS", description: "Obat bebas terbatas tanda biru" },
  { id: "cat-3", name: "Obat Keras", code: "KERAS", description: "Obat keras tanda merah lingkaran K" },
  { id: "cat-4", name: "Narkotika & Psikotropika", code: "NARKOTIKA", description: "Obat terkontrol regulasi Kemenkes" },
  { id: "cat-5", name: "Herbal & Suplemen", code: "HERBAL", description: "Jamu, herbal terstandar & fitofarmaka" }
];

const DEFAULT_DOCTORS: Doctor[] = [];

class MockApiService {
  private products: Product[] = [];
  private branches: Branch[] = [];
  private categories: Category[] = DEFAULT_CATEGORIES;
  private customers: Customer[] = [];
  private doctors: Doctor[] = DEFAULT_DOCTORS;
  private suppliers: Supplier[] = [];
  private shifts: CashierShift[] = [];
  private users: ActiveUser[] = [];

  private isLoadedFromApi = false;
  private loadedBranchId: string | undefined = undefined;
  private isSuppliersLoaded = false;
  private loadPromise: Promise<void> | null = null;

  invalidateCache(): void {
    this.isLoadedFromApi = false;
    this.loadedBranchId = undefined;
  }

  async ensureDataLoaded(branchId?: string, force = false): Promise<void> {
    while (this.loadPromise) {
      await this.loadPromise;
    }
    if (!force && this.isLoadedFromApi && (!branchId || this.loadedBranchId === branchId)) return;
    if (force) {
      this.isLoadedFromApi = false;
      this.loadedBranchId = undefined;
    }

    this.loadPromise = (async () => {
      try {
        if (!networkStore.effectiveOnline) {
          await this.hydrateProductsFromDexie(branchId || '1');
          return;
        }
        const res = await api.pos.getBootstrap(branchId, true);
        if (res?.success && res?.data) {
          const d = res.data;
          const activeBranchId = d.branch?.id || branchId || "1";

          const batchesByProductId = new Map<string, any[]>();
          for (const b of d.branchBatches || []) {
            const list = batchesByProductId.get(b.productId) || [];
            list.push(b);
            batchesByProductId.set(b.productId, list);
          }

          const stocksByProductId = new Map<string, any[]>();
          for (const s of d.branchStocks || []) {
            const list = stocksByProductId.get(s.productId) || [];
            list.push(s);
            stocksByProductId.set(s.productId, list);
          }

          const bundleItemsByBundleId = new Map<string, any[]>();
          for (const bi of d.bundleItems || []) {
            const list = bundleItemsByBundleId.get(bi.bundleProductId) || [];
            list.push(bi);
            bundleItemsByBundleId.set(bi.bundleProductId, list);
          }

          if (Array.isArray(d.products) && d.products.length > 0) {
            this.products = d.products.map((p: any) => {
              const rawClass = String(p.drugClass || "BEBAS").toUpperCase();
              const categoryId =
                rawClass === "KERAS"
                  ? "cat-3"
                  : rawClass === "NARKOTIKA" || rawClass === "PSIKOTROPIKA"
                    ? "cat-4"
                    : rawClass === "BEBAS_TERBATAS"
                      ? "cat-2"
                      : "cat-1";
              const categoryName =
                rawClass === "KERAS"
                  ? "Obat Keras"
                  : rawClass === "NARKOTIKA" || rawClass === "PSIKOTROPIKA"
                    ? "Narkotika & Psikotropika"
                    : rawClass === "BEBAS_TERBATAS"
                      ? "Obat Bebas Terbatas"
                      : "Obat Bebas & Alkes";

              const mappedUnits: ProductUnit[] = (p.units || []).map((u: any) => ({
                unit: u.unitName,
                multiplier: Number(u.conversionFactor) || 1,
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

              if (mappedUnits.length === 0) {
                mappedUnits.push({
                  unit: p.baseUnit || "PCS",
                  multiplier: 1,
                  buyPrice: Math.round(Number(p.referenceBuyPriceBase || 0)),
                  isSellable: true,
                  isPurchaseUnit: true,
                  prices: {
                    general: 0,
                    prescription: 0,
                    wholesale: 0,
                    delivery: 0,
                    member: 0
                  }
                });
              }

              const prodBatches = batchesByProductId.get(p.id) || [];
              let mappedBatches: ProductBatch[] = prodBatches.map((b: any) => ({
                id: b.batchId || b.id || `batch-${p.id}`,
                batchNumber: b.batchNo || "NON-BATCH",
                branchId: activeBranchId,
                expiryDate: b.expiredDate || "",
                stock: Number(b.qtyBase ?? 0),
                buyPrice: Number(b.buyPrice || 0)
              }));

              const prodStocks = stocksByProductId.get(p.id) || [];
              const rawTotalQtyBase = prodStocks.length > 0
                ? prodStocks.reduce((acc: number, s: any) => acc + Number(s.totalQtyBase ?? 0), 0)
                : null;
              const unbatchedDeficit = prodStocks.reduce((acc: number, s: any) => acc + Number(s.unbatchedQtyBase ?? 0), 0);

              const finalSystemStock = rawTotalQtyBase !== null
                ? rawTotalQtyBase
                : mappedBatches.reduce((acc: number, b: any) => acc + (Number(b.stock) || 0), 0);

              if (mappedBatches.length === 0) {
                if (finalSystemStock > 0) {
                  mappedBatches = [
                    {
                      id: `stock-${p.id}`,
                      batchNumber: "STOK-AKTIF",
                      branchId: activeBranchId,
                      expiryDate: "",
                      stock: finalSystemStock,
                      buyPrice: Number(p.referenceBuyPriceBase || 0)
                    }
                  ];
                } else if (finalSystemStock < 0) {
                  mappedBatches = [
                    {
                      id: `deficit-${p.id}`,
                      batchNumber: "PENDING-RECON",
                      branchId: activeBranchId,
                      expiryDate: "(Defisit / Rekon)",
                      stock: finalSystemStock,
                      buyPrice: Number(p.referenceBuyPriceBase || 0)
                    }
                  ];
                } else {
                  mappedBatches = [
                    {
                      id: `stock-${p.id}`,
                      batchNumber: "NON-BATCH",
                      branchId: activeBranchId,
                      expiryDate: "",
                      stock: 0,
                      buyPrice: Number(p.referenceBuyPriceBase || 0)
                    }
                  ];
                }
              } else if (finalSystemStock < 0 && !mappedBatches.some((b) => b.batchNumber === "PENDING-RECON")) {
                // Jika sudah ada batch reguler tapi saldo sistem defisit, tambahkan batch penampung defisit
                mappedBatches.push({
                  id: `deficit-${p.id}`,
                  batchNumber: "PENDING-RECON",
                  branchId: activeBranchId,
                  expiryDate: "(Defisit / Rekon)",
                  stock: finalSystemStock,
                  buyPrice: 0
                });
              }

              if (mappedBatches.length === 0 && (p.productType === "BUNDLE" || bundleItemsByBundleId.has(p.id))) {
                const items = bundleItemsByBundleId.get(p.id) || [];
                let availableBundleStock = items.length > 0 ? Infinity : 0;
                for (const item of items) {
                  const reqQty = Number(item.quantity) || 1;
                  const cBatches = batchesByProductId.get(item.componentProductId) || [];
                  let cStock = cBatches.reduce((acc, b) => acc + (Number(b.qtyBase) || 0), 0);
                  if (cStock === 0) {
                    const cStocks = stocksByProductId.get(item.componentProductId) || [];
                    cStock = cStocks.reduce((acc, s) => acc + (Number(s.totalQtyBase || s.unbatchedQtyBase) || 0), 0);
                  }
                  const possible = reqQty > 0 ? Math.floor(cStock / reqQty) : 0;
                  if (possible < availableBundleStock) {
                    availableBundleStock = possible;
                  }
                }
                if (availableBundleStock === Infinity) availableBundleStock = 0;
                mappedBatches = [
                  {
                    id: `virt-batch-${p.id}`,
                    batchNumber: "PAKET-BUNDLE",
                    branchId: activeBranchId,
                    expiryDate: "2029-12-31",
                    stock: availableBundleStock,
                    buyPrice: 0
                  }
                ];
              }

              return {
                id: p.id,
                sku: p.sku || "",
                barcode: p.barcode || "",
                name: p.name,
                genericName: p.activeSubstance || undefined,
                imageUrl: p.imageUrl || null,
                composition: p.composition || "",
                dosageForm: p.dosageForm || "",
                sideEffects: p.sideEffects || "",
                categoryId,
                categoryName,
                drugClass: (rawClass === "KERAS"
                  ? "ETHICAL"
                  : rawClass === "NARKOTIKA"
                    ? "NARCOTICS"
                    : rawClass === "PSIKOTROPIKA"
                      ? "PSYCHOTROPIC"
                      : rawClass === "BEBAS_TERBATAS"
                        ? "LIMITED_OTC"
                        : "OTC") as DrugClass,
                requiresPrescription:
                  rawClass === "KERAS" || rawClass === "NARKOTIKA" || rawClass === "PSIKOTROPIKA",
                isConsignment: Boolean(p.isConsignment),
                manufacturer: "PBF Terdaftar",
                description: p.description || "",
                indication: p.indications || p.indication || "",
                dosage: p.defaultDosage || "",
                productType: (p.productType || "REGULAR") as any,
                baseUnit: p.baseUnit || "PCS",
                defaultPurchaseUnit: p.defaultPurchaseUnit || undefined,
                referenceBuyPriceBase: Number(p.referenceBuyPriceBase || 0),
                totalStock: finalSystemStock,
                systemStock: finalSystemStock,
                unbatchedDeficit: unbatchedDeficit,
                units: mappedUnits,
                batches: mappedBatches
              };
            });
          }
          if (Array.isArray(d.branches) && d.branches.length > 0) {
            this.branches = d.branches;
            if (browser) {
              try {
                localStorage.setItem(BRANCHES_CACHE_KEY, JSON.stringify(d.branches));
              } catch {}
            }
          }
          if (Array.isArray(d.customers) && d.customers.length > 0) {
            this.customers = d.customers;
          }
          this.isLoadedFromApi = true;
          this.loadedBranchId = branchId || activeBranchId;
        }
      } catch (err) {
        console.warn("[MockApi] Backend unavailable, continuing with offline/local fallback:", err);
        await this.hydrateProductsFromDexie(branchId || '1');
      } finally {
        this.loadPromise = null;
      }
    })();

    return this.loadPromise;
  }

  private async hydrateProductsFromDexie(activeBranchId: string): Promise<void> {
    if (!browser) return;
    try {
      const [localProds, localBatches, localStocks] = await Promise.all([
        localDb.products.toArray(),
        localDb.batchStocks.toArray(),
        localDb.branchStocks.toArray()
      ]);
      if (localProds.length === 0) return;

      const batchMap = new Map<string, any[]>();
      for (const b of localBatches) {
        const list = batchMap.get(b.productId) || [];
        list.push(b);
        batchMap.set(b.productId, list);
      }

      const stockMap = new Map<string, number>();
      for (const s of localStocks) {
        stockMap.set(s.productId, (stockMap.get(s.productId) || 0) + Number(s.totalQtyBase || 0));
      }

      this.products = localProds.map((p) => {
        const rawClass = String(p.drugClass || 'BEBAS').toUpperCase();
        const categoryId =
          rawClass === 'KERAS'
            ? 'cat-3'
            : rawClass === 'NARKOTIKA' || rawClass === 'PSIKOTROPIKA'
              ? 'cat-4'
              : rawClass === 'BEBAS_TERBATAS'
                ? 'cat-2'
                : 'cat-1';
        const categoryName =
          rawClass === 'KERAS'
            ? 'Obat Keras'
            : rawClass === 'NARKOTIKA' || rawClass === 'PSIKOTROPIKA'
              ? 'Narkotika & Psikotropika'
              : rawClass === 'BEBAS_TERBATAS'
                ? 'Obat Bebas Terbatas'
                : 'Obat Bebas';

        const mappedUnits: ProductUnit[] = Array.isArray(p.units)
          ? p.units.map((u) => ({
              unit: u.unitName,
              multiplier: Number(u.conversionFactor || 1),
              buyPrice: Number(u.buyPrice || 0),
              isSellable: u.isSellable !== false,
              isPurchaseUnit: Boolean(u.isPurchaseUnit),
              prices: {
                general: Number(u.salePriceGeneral || 0),
                prescription: Number(u.salePriceResep || u.salePriceGeneral || 0),
                wholesale: Number(u.salePriceGrosir || u.salePriceGeneral || 0),
                delivery: Number(u.salePriceDelivery || u.salePriceGeneral || 0),
                member: Number(u.salePriceMember || u.salePriceGeneral || 0)
              }
            }))
          : [];

        const rawBatches = batchMap.get(p.id) || [];
        const totalStock = stockMap.get(p.id) ?? rawBatches.reduce((sum, b) => sum + Number(b.qtyBase || 0), 0);
        const mappedBatches: ProductBatch[] = rawBatches.map((b) => ({
          id: b.batchId || b.id,
          batchNumber: b.batchNo || 'BATCH-REG',
          branchId: activeBranchId,
          expiryDate: b.expiredDate || '2029-12-31',
          stock: Number(b.qtyBase || 0),
          buyPrice: Number(b.buyPrice || 0)
        }));

        return {
          id: p.id,
          sku: p.sku || '',
          barcode: p.barcode || '',
          name: p.name,
          genericName: p.activeSubstance || undefined,
          imageUrl: p.imageUrl || null,
          composition: p.composition || '',
          dosageForm: p.dosageForm || '',
          sideEffects: p.sideEffects || '',
          categoryId,
          categoryName,
          drugClass: (rawClass === 'KERAS'
            ? 'ETHICAL'
            : rawClass === 'NARKOTIKA'
              ? 'NARCOTICS'
              : rawClass === 'PSIKOTROPIKA'
                ? 'PSYCHOTROPIC'
                : rawClass === 'BEBAS_TERBATAS'
                  ? 'LIMITED_OTC'
                  : 'OTC') as DrugClass,
          requiresPrescription:
            rawClass === 'KERAS' || rawClass === 'NARKOTIKA' || rawClass === 'PSIKOTROPIKA',
          isConsignment: Boolean(p.isConsignment),
          manufacturer: 'PBF Terdaftar',
          description: p.description || '',
          indication: p.indications || '',
          dosage: p.defaultDosage || '',
          productType: (p.productType || 'REGULAR') as any,
          baseUnit: p.baseUnit || 'PCS',
          defaultPurchaseUnit: p.defaultPurchaseUnit || undefined,
          referenceBuyPriceBase: Number(p.referenceBuyPriceBase || 0),
          totalStock,
          systemStock: totalStock,
          unbatchedDeficit: totalStock < 0 ? Math.abs(totalStock) : 0,
          units: mappedUnits,
          batches: mappedBatches
        };
      });
      this.loadedBranchId = activeBranchId;
    } catch (dexErr) {
      console.warn('[MockApi] Gagal membaca katalog lokal Dexie:', dexErr);
    }
  }

  async getUsers(): Promise<ActiveUser[]> {
    if (!networkStore.effectiveOnline) return [...this.users];
    try {
      const res = await api.users.list();
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        this.users = res.data;
      }
    } catch (_) {}
    return [...this.users];
  }

  async getBranches(): Promise<Branch[]> {
    if (!networkStore.effectiveOnline) {
      if (this.branches.length === 0 && browser) {
        try {
          const cached = localStorage.getItem(BRANCHES_CACHE_KEY);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed)) this.branches = parsed;
          }
        } catch {}
      }
      return [...this.branches];
    }
    try {
      const res = await api.branches.list();
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        this.branches = res.data;
        if (browser) {
          try {
            localStorage.setItem(BRANCHES_CACHE_KEY, JSON.stringify(res.data));
          } catch {}
        }
      }
    } catch (_) {}
    return [...this.branches];
  }

  async getUserByEmail(email: string): Promise<ActiveUser | null> {
    await delay(50);
    return this.users.find((u) => u.email.toLowerCase() === email.toLowerCase().trim()) || null;
  }

  async getUserById(id: string): Promise<ActiveUser | null> {
    await delay(40);
    return this.users.find((u) => u.id === id) || null;
  }

  async getCategories(): Promise<Category[]> {
    await delay(60);
    return [...this.categories];
  }

  async getCustomers(searchQuery?: string): Promise<Customer[]> {
    await this.ensureDataLoaded();
    if (!searchQuery) return [...this.customers];
    const q = searchQuery.toLowerCase().trim();
    return this.customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.phone.includes(q)
    );
  }

  async getDoctors(searchQuery?: string): Promise<Doctor[]> {
    try {
      const res = await api.prescription.listDoctors();
      if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
        this.doctors = res.data;
      }
    } catch (_) {}
    if (!searchQuery) return [...this.doctors];
    const q = searchQuery.toLowerCase().trim();
    return this.doctors.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.sip.toLowerCase().includes(q) ||
        (d.specialization && d.specialization.toLowerCase().includes(q)) ||
        (d.hospital ? d.hospital.toLowerCase().includes(q) : false)
    );
  }

  async getSuppliers(searchQuery?: string): Promise<Supplier[]> {
    if (!this.isSuppliersLoaded) {
      try {
        const res = await api.erp.getSuppliers();
        if (res?.success && Array.isArray(res.data) && res.data.length > 0) {
          this.suppliers = res.data;
          this.isSuppliersLoaded = true;
        }
      } catch (_) {}
    }
    if (!searchQuery) return [...this.suppliers];
    const q = searchQuery.toLowerCase().trim();
    return this.suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q)
    );
  }

  async getCurrentShift(branchId = '1'): Promise<CashierShift | null> {
    try {
      const res = await api.shift.getCurrent(branchId);
      if (res?.success && res.data) {
        const s = res.data;
        return {
          id: s.id,
          branchId: s.branchId,
          shiftName: `Shift ${s.shiftNumber}`,
          cashierId: s.userId || "usr-1",
          cashierName: s.cashierName || "Kasir Petugas",
          startTime: s.startTime,
          startingCash: Number(s.initialCash || 0),
          status: s.isOpen ? 'OPEN' : 'CLOSED'
        };
      }
    } catch (_) {}

    await delay(50);
    return (
      this.shifts.find((s) => s.branchId === branchId && s.status === 'OPEN') || null
    );
  }

  async openShift(branchId: string, startingCash: number, shiftNumber?: number, notes?: string): Promise<CashierShift> {
    try {
      const res = await api.shift.open({
        branchId,
        initialCash: startingCash,
        shiftNumber,
        notes
      });
      if (res?.success && res.data) {
        const s = res.data;
        const newShift: CashierShift = {
          id: s.id,
          branchId: s.branchId,
          shiftName: `Shift ${s.shiftNumber}`,
          cashierId: s.userId || "usr-1",
          cashierName: "Kasir Petugas",
          startTime: s.startTime,
          startingCash: Number(s.initialCash || 0),
          status: 'OPEN'
        };
        this.shifts.unshift(newShift);
        return newShift;
      }
    } catch (_) {}

    const newShift: CashierShift = {
      id: `shf-${Date.now()}`,
      branchId,
      shiftName: `Shift ${shiftNumber || 1}`,
      cashierId: "usr-1",
      cashierName: "Kasir Petugas",
      startTime: new Date().toISOString(),
      startingCash,
      status: 'OPEN'
    };
    this.shifts.unshift(newShift);
    return newShift;
  }

  async closeShift(shiftId: string, actualCash: number, notes?: string): Promise<void> {
    try {
      await api.shift.close({
        shiftId,
        actualCash,
        notes
      });
    } catch (_) {}

    const s = this.shifts.find((item) => item.id === shiftId);
    if (s) {
      s.status = 'CLOSED';
    }
  }

  async getProducts(): Promise<Product[]> {
    await this.ensureDataLoaded();
    return [...this.products];
  }

  async searchProducts(options?: {
    query?: string;
    categoryId?: string;
    branchId?: string;
    forceReload?: boolean;
  }): Promise<Product[]> {
    await this.ensureDataLoaded(options?.branchId, options?.forceReload);
    const branchId = options?.branchId;
    let result = this.products;

    if (options?.categoryId && options.categoryId !== 'cat-all') {
      result = result.filter((p) => p.categoryId === options.categoryId);
    }

    if (options?.query) {
      const q = options.query.toLowerCase().trim();
      result = result.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          (p.genericName && p.genericName.toLowerCase().includes(q))
      );
    }

    const shouldFilterBranch = Boolean(branchId && branchId !== "ALL");
    return result.map((p) => {
      const branchBatches = shouldFilterBranch
        ? p.batches.filter((b) => b.branchId === branchId || (branchId === "1" && (b.branchId === this.loadedBranchId || !b.branchId)) || p.productType === "BUNDLE")
        : p.batches;
      return {
        ...p,
        batches: branchBatches
      };
    });
  }

  async getProductByBarcode(barcode: string, branchId?: string): Promise<Product | null> {
    await this.ensureDataLoaded(branchId);
    const trimmed = barcode.trim();
    const product = this.products.find(
      (p) => p.barcode === trimmed || p.sku === trimmed
    );
    if (!product) return null;

    const shouldFilterBranch = Boolean(branchId && branchId !== "ALL");
    const branchBatches = shouldFilterBranch
      ? product.batches.filter((b) => b.branchId === branchId || (branchId === "1" && (b.branchId === this.loadedBranchId || !b.branchId)) || product.productType === "BUNDLE")
      : product.batches;
    return {
      ...product,
      batches: branchBatches
    };
  }

  async getProductById(id: string, branchId?: string): Promise<Product | null> {
    await this.ensureDataLoaded(branchId);
    const product = this.products.find((p) => p.id === id);
    if (!product) return null;

    const shouldFilterBranch = Boolean(branchId && branchId !== "ALL");
    const branchBatches = shouldFilterBranch
      ? product.batches.filter((b) => b.branchId === branchId || (branchId === "1" && (b.branchId === this.loadedBranchId || !b.branchId)) || product.productType === "BUNDLE")
      : product.batches;
    return {
      ...product,
      batches: branchBatches
    };
  }

  async checkoutSale(payload: CheckoutPayload): Promise<CheckoutResult> {
    await delay(100);

    // Gunakan nomor faktur dari payload jika ada, atau buat format standar: INV/YYYYMMDD/{SEQ}
    const today = new Date();
    const ymd = today.toISOString().slice(0, 10).replace(/-/g, '');
    const randomSeq = Math.floor(1000 + Math.random() * 9000);
    const invoiceNumber = (payload as any).invoiceNo || (payload as any).invoiceNumber || `INV/${ymd}/${randomSeq}`;

    // Kurangi stok di memory mock data (hanya untuk item aktif, lewati item yang dinolkan)
    for (const item of payload.items) {
      if (item.isVoided || item.quantity <= 0) continue;
      const product = this.products.find((p) => p.id === item.productId);
      if (product) {
        for (const alloc of item.batches) {
          const batch = product.batches.find((b) => b.id === alloc.batchId);
          if (batch) {
            batch.stock = Math.max(0, batch.stock - alloc.quantity);
          }
        }
      }
    }

    // Catatan: networkStore.queueSale dikelola secara terpusat oleh pemanggil (pos/+page.svelte)
    // agar sinkronisasi ke PostgreSQL tidak terjadi dua kali (mencegah transaksi double/duplikat).

    return {
      success: true,
      invoiceNumber,
      transactionTime: new Date().toISOString(),
      message: 'Transaksi kasir berhasil dicatat!',
      payload: {
        ...payload,
        invoiceNo: invoiceNumber
      } as any
    };
  }

  updateProductInMemory(product: any) {
    const idx = this.products.findIndex((p) => p.id === product.id);
    if (idx !== -1) {
      this.products[idx] = { ...this.products[idx], ...product };
    } else {
      this.products.unshift(product as Product);
    }
  }

  invalidateProductsCache() {
    this.isLoadedFromApi = false;
    this.loadPromise = null;
  }
}

export const mockApi = new MockApiService();
