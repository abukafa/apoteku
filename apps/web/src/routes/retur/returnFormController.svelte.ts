import { api } from "$lib/services/api";
import { mockApi } from "$lib/services/mock-api";
import { authStore } from "$lib/stores/authStore.svelte";
import { alertStore } from "$lib/stores/alertStore.svelte";
import type { CustomerReturnRecord, SupplierReturnRecord, NewReturFormData } from "./types";
import {
  calculateEligibleProducts,
  calculateMaxAllowedQty,
  calculateAvailableUnits,
  computeUnitPriceForUnit
} from "./returnHelpers";
import { saveNewReturn } from "./returnActions";

export interface ReturnFormDeps {
  getBranches: () => any[];
  getSalesInvoices: () => any[];
  getPurchaseInvoices: () => any[];
  getCustomers: () => any[];
  getSuppliers: () => any[];
  getProducts: () => any[];
  getMasterProducts: () => any[];
  onReturnSaved: (record: CustomerReturnRecord | SupplierReturnRecord, category: "PENJUALAN" | "PEMBELIAN") => void;
  loadProductsForBranch: (branchId: string) => Promise<void>;
}

export class ReturnFormState {
  isOpen = $state(false);
  isSubmitting = $state(false);
  selectedPurchaseItems = $state<any[]>([]);

  newReturForm = $state<NewReturFormData>({
    returCategory: "PENJUALAN",
    branchId: authStore.user?.branchId || "",
    referenceNo: "",
    customerName: "",
    supplierName: "",
    productId: "",
    productName: "",
    batchNo: "",
    qty: 1,
    unit: "STRIP",
    unitPrice: 0,
    stockDisposition: "LAYAK_JUAL",
    compensationType: "REFUND_TUNAI",
    settlementType: "NOTA_KREDIT",
    reason: ""
  });

  private deps: ReturnFormDeps;

  constructor(deps: ReturnFormDeps) {
    this.deps = deps;
  }

  // Getters for reactive invoice & product derivation
  get selectedSaleInvoice() {
    return this.deps.getSalesInvoices().find(
      (s) =>
        s.invoiceNo === this.newReturForm.referenceNo ||
        s.invoiceNumber === this.newReturForm.referenceNo
    );
  }

  get selectedPurchaseInvoice() {
    return this.deps.getPurchaseInvoices().find(
      (p) => p.invoiceNumber === this.newReturForm.referenceNo
    );
  }

  get eligibleProducts() {
    return calculateEligibleProducts(
      this.newReturForm.returCategory,
      this.selectedSaleInvoice,
      this.selectedPurchaseItems,
      this.deps.getMasterProducts(),
      this.deps.getProducts()
    );
  }

  get maxAllowedQty() {
    return calculateMaxAllowedQty(
      this.newReturForm.productName,
      this.newReturForm.unit,
      this.eligibleProducts
    );
  }

  get availableUnits() {
    return calculateAvailableUnits(
      this.newReturForm.productName,
      this.eligibleProducts,
      this.deps.getMasterProducts(),
      this.deps.getProducts()
    );
  }

  get newReturCalculatedTotal() {
    return (Number(this.newReturForm.qty) || 0) * (Number(this.newReturForm.unitPrice) || 0);
  }

  get branchSalesInvoices() {
    return this.deps.getSalesInvoices().filter(
      (s) => !s.branchId || s.branchId === this.newReturForm.branchId
    );
  }

  get branchPurchaseInvoices() {
    return this.deps.getPurchaseInvoices().filter(
      (p) => !p.branchId || p.branchId === this.newReturForm.branchId
    );
  }

  handleProductSelect = (prodName: string) => {
    this.newReturForm.productName = prodName;
    const found =
      this.eligibleProducts.find((p: any) => p.name === prodName) ||
      this.deps.getMasterProducts().find((p: any) => p.name === prodName) ||
      this.deps.getProducts().find((p: any) => p.name === prodName);

    if (found) {
      this.newReturForm.productId = found.id;
      this.newReturForm.batchNo =
        found.batchNo ||
        found.batches?.[0]?.batchNumber ||
        found.batches?.[0]?.batchNo ||
        "BATCH-REG";

      const primaryUnit =
        found.purchasedUnit ||
        found.baseUnit ||
        found.units?.[0]?.unitName ||
        found.units?.[0]?.unit ||
        (this.newReturForm.returCategory === "PENJUALAN" ? "STRIP" : "BOX");
      this.newReturForm.unit = primaryUnit;
      this.newReturForm.unitPrice = computeUnitPriceForUnit(found, primaryUnit, this.newReturForm.returCategory);
      this.newReturForm.qty = 1;
    }
  };

  handleUnitChange = (newUnit: string) => {
    this.newReturForm.unit = newUnit;
    const found =
      this.eligibleProducts.find((p: any) => p.name === this.newReturForm.productName) ||
      this.deps.getMasterProducts().find((p: any) => p.name === this.newReturForm.productName) ||
      this.deps.getProducts().find((p: any) => p.name === this.newReturForm.productName);

    if (found) {
      this.newReturForm.unitPrice = computeUnitPriceForUnit(found, newUnit, this.newReturForm.returCategory);
    }
  };

  handleSaleInvoiceChange = (invNo: string) => {
    this.newReturForm.referenceNo = invNo;
    const sale = this.deps.getSalesInvoices().find(
      (s) => s.invoiceNo === invNo || s.invoiceNumber === invNo
    );
    if (sale) {
      this.newReturForm.customerName =
        sale.customerName || sale.patientName || "Pelanggan Umum";
      const validItems = (sale.items || []).filter(
        (it: any) => !it.isVoided && Number(it.qty ?? it.quantity ?? 0) > 0 && Number(it.subtotal ?? 0) > 0
      );
      if (validItems.length > 0) {
        this.handleProductSelect(validItems[0].productName);
      } else {
        this.newReturForm.productId = "";
        this.newReturForm.productName = "";
        this.newReturForm.unitPrice = 0;
        this.newReturForm.qty = 1;
      }
    } else {
      const custs = this.deps.getCustomers();
      if (custs.length > 0 && !this.newReturForm.customerName) {
        this.newReturForm.customerName = custs[0].name;
      }
      const prods = this.deps.getProducts();
      if (prods.length > 0) {
        this.handleProductSelect(prods[0].name);
      }
    }
  };

  handlePurchaseInvoiceChange = async (invNumber: string) => {
    this.newReturForm.referenceNo = invNumber;
    this.selectedPurchaseItems = [];
    const inv = this.deps.getPurchaseInvoices().find((i) => i.invoiceNumber === invNumber);
    if (inv?.supplierName) this.newReturForm.supplierName = inv.supplierName;

    if (inv?.id) {
      try {
        const res = await api.erp.getPurchaseById(inv.id);
        if (res?.success && res.data?.items && Array.isArray(res.data.items)) {
          this.selectedPurchaseItems = res.data.items;
          if (this.selectedPurchaseItems.length > 0) {
            this.handleProductSelect(this.selectedPurchaseItems[0].productName);
          }
        }
      } catch (e) {
        console.warn("Gagal memuat detail faktur pembelian:", e);
      }
    }

    if (this.selectedPurchaseItems.length === 0) {
      const prods = this.deps.getProducts();
      if (prods.length > 0) {
        this.handleProductSelect(prods[0].name);
      }
    }
  };

  async openModal(
    category: "PENJUALAN" | "PEMBELIAN",
    branchId: string,
    ensureMasterProducts: () => void
  ) {
    this.newReturForm = {
      returCategory: category,
      branchId: branchId,
      referenceNo: "",
      customerName: this.deps.getCustomers()[0]?.name || "Pelanggan Umum (Walk-in)",
      supplierName: this.deps.getSuppliers()[0]?.name || "Distributor PBF",
      productId: "",
      productName: "",
      batchNo: "BATCH-REG",
      qty: 1,
      unit: category === "PENJUALAN" ? "STRIP" : "BOX",
      unitPrice: 0,
      stockDisposition: "LAYAK_JUAL",
      compensationType: "REFUND_TUNAI",
      settlementType: "NOTA_KREDIT",
      reason: ""
    };

    ensureMasterProducts();

    if (category === "PENJUALAN") {
      const branchSales = this.deps.getSalesInvoices().filter(
        (s) => !s.branchId || s.branchId === branchId
      );
      if (branchSales.length > 0) {
        this.handleSaleInvoiceChange(branchSales[0].invoiceNo);
      } else if (this.deps.getProducts().length > 0) {
        this.handleProductSelect(this.deps.getProducts()[0].name);
      }
    } else {
      const branchPurchases = this.deps.getPurchaseInvoices().filter(
        (p) => !p.branchId || p.branchId === branchId
      );
      if (branchPurchases.length > 0) {
        await this.handlePurchaseInvoiceChange(branchPurchases[0].invoiceNumber);
      } else if (this.deps.getProducts().length > 0) {
        this.handleProductSelect(this.deps.getProducts()[0].name);
      }
    }

    this.isOpen = true;
  }

  async handleSaveNewRetur(canCustomerReturn: boolean, canSupplierReturn: boolean) {
    if (this.newReturForm.returCategory === "PENJUALAN" && !canCustomerReturn) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang memproses retur penjualan (returns:customer:process).");
      return;
    }
    if (this.newReturForm.returCategory === "PEMBELIAN" && !canSupplierReturn) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang memproses retur ke PBF (returns:supplier:process).");
      return;
    }
    if (!this.newReturForm.productName) {
      alertStore.danger("Produk Belum Dipilih", "Silakan pilih produk obat yang akan diretur.");
      return;
    }
    const qtyVal = Number(this.newReturForm.qty) || 0;
    if (qtyVal <= 0) {
      alertStore.danger("Kuantitas Tidak Valid", "Kuantitas retur harus lebih besar dari 0.");
      return;
    }

    if (this.maxAllowedQty !== undefined && qtyVal > this.maxAllowedQty) {
      alertStore.danger(
        "Kuantitas Melebihi Pembelian",
        `Kuantitas retur (${qtyVal} ${this.newReturForm.unit}) tidak boleh melebihi jumlah pembelian pada struk (${this.maxAllowedQty} ${this.newReturForm.unit}).`
      );
      return;
    }

    this.isSubmitting = true;
    try {
      const res = await saveNewReturn(
        this.newReturForm,
        this.newReturCalculatedTotal,
        authStore.user?.fullName || "apt. Hafidz Nurul"
      );

      if (res?.success && res.data) {
        this.deps.onReturnSaved(res.data, this.newReturForm.returCategory);
      } else {
        throw new Error(res?.error || "Gagal menyimpan data retur ke database");
      }

      await Promise.all([
        mockApi.ensureDataLoaded(this.newReturForm.branchId, true),
        this.deps.loadProductsForBranch(this.newReturForm.branchId)
      ]);

      this.newReturForm.reason = "";
      this.isOpen = false;
      alertStore.toast("Data retur berhasil disimpan.", "success");
    } catch (err: any) {
      alertStore.danger("Gagal Menyimpan Retur", err?.message || "Terjadi kesalahan");
    } finally {
      this.isSubmitting = false;
    }
  }
}
