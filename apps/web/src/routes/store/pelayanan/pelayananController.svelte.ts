import { tick } from "svelte";
import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
import { api } from "$lib/services/api";
import { mockApi } from "$lib/services/mock-api";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { authStore } from "$lib/stores/authStore.svelte";
import { networkStore } from "$lib/stores/networkStore.svelte";
import { loadReadSnapshot, saveReadSnapshot } from "$lib/stores/readSnapshotCache";
import { tenantStore } from "$lib/stores/tenantStore.svelte";
import { bindUrlTab } from "$lib/utils/useUrlTab.svelte";
import { calculateCartTotals } from "@apoteku/core";
import {
  createQuickDoctorAction,
  submitNewPrescriptionAction,
  submitPioHandoverAction,
  verifyPrescriptionAction
} from "./pelayananMutations";
import type {
  CounselingRecord,
  DoctorRecord,
  EtiketFormState,
  EtiketLabelItem,
  NewResepForm,
  PelayananTab,
  PioFormState,
  PrescriptionRecord,
  QuickDoctorForm,
  ResepStatusFilter
} from "./types";
import {
  buildEtiketLabelsForPrescription,
  computeResepMetrics,
  createInitialNewResepForm,
  defaultBudIsoDate,
  filterAndSortCounselings,
  filterAndSortPrescriptions,
  filterPrescriptionsByBranch,
  formatQty,
  formatTodayDdMmYyyy,
  getBranchPrimaryPharmacist,
  getRemainingBaseForProduct,
  getUnitResepPrice
} from "./utils";

export class PelayananState {
  readonly PAGE_SIZE = 25;

  isPrivilegedBranchSwitcher = $derived(authStore.canSelectBranch);
  canCreatePrescription = $derived(authStore.can("prescription:create"));
  canVerifyPrescription = $derived(authStore.can("prescription:verify"));
  canCompound = $derived(authStore.can("prescription:compound"));

  doctors = $state<DoctorRecord[]>([]);
  customers = $state<any[]>([]);
  branchProducts = $state<any[]>([]);
  isLoadingBranchProducts = $state(false);
  loadedProductsBranchId = $state("");
  branches = $state<any[]>([]);

  prescriptions = $state<PrescriptionRecord[]>([]);
  counselingRecords = $state<CounselingRecord[]>([]);
  isLoadingData = $state(true);
  lastSnapshotAt = $state<string | null>(null);

  selectedBranchId = $state(authStore.getInitialBranchId({ allowAll: true, fallback: "ALL" }));
  activeTab = $state<PelayananTab>("resep");
  statusFilter = $state<ResepStatusFilter>("ALL");
  searchQuery = $state("");
  pioSearchQuery = $state("");

  isAddResepModalOpen = $state(false);
  isEtiketModalOpen = $state(false);
  isDetailModalOpen = $state(false);
  isPioModalOpen = $state(false);

  isSubmittingResep = $state(false);
  isSubmittingPio = $state(false);
  verifyingPrescriptionId = $state<string | null>(null);
  isPrintingEtiket = $state(false);
  private cleanupEtiketPrint: (() => void) | null = null;

  selectedPrescription = $state<PrescriptionRecord | null>(null);
  etiketSourcePrescription = $state<PrescriptionRecord | null>(null);
  etiketSplitMode = $state<"per_item" | "combined">("per_item");
  etiketModalLabels = $state<EtiketLabelItem[]>([]);
  enabledEtiketLabels = $derived(this.etiketModalLabels.filter((e) => e.enabled));

  activeBranchObj = $derived.by(() => {
    if (this.selectedBranchId && this.selectedBranchId !== "ALL") {
      return this.branches.find((b) => b.id === this.selectedBranchId) || this.branches[0] || null;
    }
    if (authStore.user?.branchId) {
      return this.branches.find((b) => b.id === authStore.user?.branchId) || this.branches[0] || null;
    }
    return this.branches[0] || null;
  });

  selectedEtiket = $state<EtiketFormState>({
    recipeNumber: "",
    branchName: authStore.user?.branchName || tenantStore.current.name,
    branchAddress: tenantStore.current.address,
    branchPhone: tenantStore.current.phone,
    pharmacistName: authStore.user?.fullName || tenantStore.current.pharmacistName,
    patientName: "",
    drugName: "",
    signa: "",
    instruction: "Sesudah Makan",
    date: formatTodayDdMmYyyy(),
    budDate: defaultBudIsoDate(30),
    type: "PUTIH"
  });

  patientInputMode = $state<"select" | "manual">("select");
  selectedCustomerId = $state("");
  manualPatientName = $state("");
  isQuickAddDoctorOpen = $state(false);
  isSavingDoctor = $state(false);
  quickDoctorForm = $state<QuickDoctorForm>({
    name: "",
    sip: "",
    specialization: "Dokter Umum",
    hospital: ""
  });
  selectedDoctorId = $state("");
  manualDoctorName = $state("");
  newResepForm = $state<NewResepForm>(createInitialNewResepForm(authStore.user?.branchId || ""));

  draftItemProductId = $state("");
  draftItemUnit = $state("");
  draftItemQty = $state(1);
  draftItemDosageNote = $state("");
  isUploadingPrescription = $state(false);
  uploadError = $state("");

  pioForm = $state<PioFormState>({
    recipeId: "",
    recipeNumber: "",
    patientName: "",
    doctorName: "",
    drugSummary: "",
    signa: "",
    allergyNote: "Tidak ada alergi obat",
    pioPoints:
      "Pasien telah diedukasi cara pakai obat sesuai Signa, waktu minum obat, potensi efek samping, dan cara penyimpanan (BUD).",
    pharmacistName: authStore.user?.fullName || "Apoteker Penjaga"
  });

  resepPage = $state(1);
  pioPage = $state(1);
  resepSortKey = $state<string>("recipeNumber");
  resepSortDirection = $state<SortDirection>("desc");
  pioSortKey = $state<string>("date");
  pioSortDirection = $state<SortDirection>("desc");

  constructor() {
    bindUrlTab<PelayananTab>({
      allowedTabs: ["resep", "etiket", "konseling"],
      defaultTab: "resep",
      getTab: () => this.activeTab,
      setTab: (tab) => {
        this.activeTab = tab;
      }
    });

    $effect(() => {
      if (this.activeBranchObj && !this.selectedEtiket.recipeNumber) {
        this.selectedEtiket.branchName = this.activeBranchObj.name || tenantStore.current.name;
        this.selectedEtiket.branchAddress =
          this.activeBranchObj.address || tenantStore.current.address || "";
        this.selectedEtiket.branchPhone =
          this.activeBranchObj.phone || tenantStore.current.phone || "";
        const brPharmacist = getBranchPrimaryPharmacist(this.activeBranchObj);
        this.selectedEtiket.pharmacistName =
          brPharmacist || authStore.user?.fullName || tenantStore.current.pharmacistName;
      } else if (authStore.user?.fullName && !this.selectedEtiket.pharmacistName) {
        this.selectedEtiket.pharmacistName = authStore.user.fullName;
      }
    });
  }

  selectedModalBranchName = $derived(
    this.branches.find((b) => b.id === this.newResepForm.branchId)?.name ||
      this.activeBranchObj?.name ||
      "Cabang Aktif"
  );
  selectedDraftProduct = $derived(
    this.branchProducts.find((p) => p.id === this.draftItemProductId) || this.branchProducts[0] || null
  );
  draftProductUnits = $derived.by(() =>
    !this.selectedDraftProduct || !Array.isArray(this.selectedDraftProduct.units)
      ? []
      : this.selectedDraftProduct.units
  );
  selectedDraftRemainingBase = $derived(
    this.selectedDraftProduct
      ? getRemainingBaseForProduct(this.newResepForm.items, this.selectedDraftProduct)
      : 0
  );
  selectedUnitMeta = $derived.by(() => {
    if (!this.selectedDraftProduct || this.draftProductUnits.length === 0) return null;
    return (
      this.draftProductUnits.find((u: any) => u.unitName === this.draftItemUnit) ||
      this.draftProductUnits[0] ||
      null
    );
  });
  selectedConversionFactor = $derived(
    Math.max(1, Number(this.selectedUnitMeta?.conversionFactor || 1))
  );
  maxDraftQty = $derived(
    this.selectedDraftProduct && this.selectedConversionFactor > 0
      ? Math.floor((this.selectedDraftRemainingBase + 1e-6) / this.selectedConversionFactor)
      : 0
  );
  draftUnitOptions = $derived(
    !this.selectedDraftProduct
      ? []
      : this.draftProductUnits.map((u: any) => ({ value: u.unitName, label: u.unitName }))
  );
  draftValidationError = $derived.by(() => {
    if (!this.selectedDraftProduct) return "";
    if (this.selectedDraftRemainingBase <= 0) {
      return `Stok ${this.selectedDraftProduct.name} pada cabang ini sudah habis atau seluruhnya masuk ke daftar R/.`;
    }
    if (this.maxDraftQty <= 0) {
      return `Stok tersisa (${formatQty(this.selectedDraftRemainingBase)} ${this.selectedDraftProduct.baseUnit}) kurang dari 1 ${this.draftItemUnit} (${formatQty(this.selectedConversionFactor)} ${this.selectedDraftProduct.baseUnit}). Pilih satuan lebih kecil.`;
    }
    const q = Number(this.draftItemQty);
    if (!Number.isFinite(q) || q <= 0) return "Qty harus minimal 1.";
    if (q > this.maxDraftQty) {
      return `Melebihi stok cabang tersedia (maksimal ${formatQty(this.maxDraftQty)} ${this.draftItemUnit} = ${formatQty(this.selectedDraftRemainingBase)} ${this.selectedDraftProduct.baseUnit}).`;
    }
    return "";
  });

  branchFilteredPrescriptions = $derived(
    filterPrescriptionsByBranch(this.prescriptions, this.selectedBranchId, this.branches)
  );
  metrics = $derived(computeResepMetrics(this.branchFilteredPrescriptions));
  sortedPrescriptions = $derived(
    filterAndSortPrescriptions(
      this.branchFilteredPrescriptions,
      this.statusFilter,
      this.searchQuery,
      this.resepSortKey,
      this.resepSortDirection
    )
  );
  resepTotalPages = $derived(Math.max(1, Math.ceil(this.sortedPrescriptions.length / this.PAGE_SIZE)));
  paginatedPrescriptions = $derived(
    this.sortedPrescriptions.slice((this.resepPage - 1) * this.PAGE_SIZE, this.resepPage * this.PAGE_SIZE)
  );

  sortedCounselings = $derived(
    filterAndSortCounselings(
      this.counselingRecords,
      this.selectedBranchId,
      this.pioSearchQuery,
      this.pioSortKey,
      this.pioSortDirection
    )
  );
  pioTotalPages = $derived(Math.max(1, Math.ceil(this.sortedCounselings.length / this.PAGE_SIZE)));
  paginatedCounselings = $derived(
    this.sortedCounselings.slice((this.pioPage - 1) * this.PAGE_SIZE, this.pioPage * this.PAGE_SIZE)
  );

  resepTotals = $derived(
    calculateCartTotals(
      this.newResepForm.items.map((it) => ({ qty: it.qty, unitPrice: it.unitPrice })),
      {
        taxRatePercent: 0,
        tuslahAmount: Number(this.newResepForm.tuslah) || 0,
        embalaseAmount: Number(this.newResepForm.embalase) || 0
      }
    )
  );

  async init() {
    if (!networkStore.effectiveOnline) {
      try {
        const [localBranches, docSnap] = await Promise.all([
          mockApi.getBranches().catch(() => []),
          loadReadSnapshot<DoctorRecord>(authStore.user?.tenantId, "ALL", "doctors")
        ]);
        if (Array.isArray(localBranches) && localBranches.length > 0) {
          this.branches = localBranches;
          const resolved = authStore.resolveBranchSelection(this.branches, {
            allowAll: true,
            currentBranchId: this.selectedBranchId
          });
          this.selectedBranchId = resolved.branchId;
        }
        this.doctors = docSnap.data;
        if (this.doctors[0]?.id) this.selectedDoctorId = this.doctors[0].id;
        await this.loadPrescriptionData(this.selectedBranchId);
      } catch {
        this.isLoadingData = false;
      }
      return;
    }

    try {
      const [branchRes, custRes, docRes] = await Promise.all([
        api.erp.getBranches(),
        api.erp.getCustomers(),
        api.prescription.listDoctors()
      ]);

      if (branchRes?.success && Array.isArray(branchRes.data)) {
        this.branches = branchRes.data;
        const resolved = authStore.resolveBranchSelection(this.branches, {
          allowAll: true,
          currentBranchId: this.selectedBranchId
        });
        this.selectedBranchId = resolved.branchId;
        this.newResepForm.branchId =
          this.selectedBranchId !== "ALL"
            ? this.selectedBranchId
            : authStore.resolveBranchSelection(this.branches, { allowAll: false }).branchId ||
              this.branches[0]?.id ||
              "";
      }
      if (custRes?.success && Array.isArray(custRes.data)) this.customers = custRes.data;
      if (docRes?.success && Array.isArray(docRes.data)) {
        this.doctors = docRes.data;
        void saveReadSnapshot(authStore.user?.tenantId, "ALL", "doctors", this.doctors, 250);
        if (this.doctors[0]?.id) this.selectedDoctorId = this.doctors[0].id;
      }

      const initialProductsBranch = this.newResepForm.branchId || this.branches[0]?.id || "";
      await Promise.all([
        this.loadPrescriptionData(this.selectedBranchId),
        initialProductsBranch ? this.loadBranchProducts(initialProductsBranch) : Promise.resolve()
      ]);
    } catch (err: any) {
      console.error("[Pelayanan] Inisialisasi gagal:", err);
      await this.loadPrescriptionData(this.selectedBranchId);
    }
  }

  destroy() {
    this.cleanupEtiketPrint?.();
  }

  async loadBranchProducts(branchId: string) {
    if (!networkStore.effectiveOnline) return;
    if (!branchId || branchId === "ALL") {
      this.branchProducts = [];
      this.loadedProductsBranchId = "";
      this.syncDraftDefaultsForProduct(undefined);
      return;
    }
    this.isLoadingBranchProducts = true;
    try {
      const res = await api.transfer.getBranchProducts(branchId);
      if (res?.success && Array.isArray(res.data)) {
        this.branchProducts = res.data;
        this.loadedProductsBranchId = branchId;
        this.syncDraftDefaultsForProduct(this.branchProducts[0]);
      } else {
        throw new Error(res?.error || "Gagal memuat stok obat cabang");
      }
    } catch (err: any) {
      this.branchProducts = [];
      this.loadedProductsBranchId = "";
      this.syncDraftDefaultsForProduct(undefined);
      alertStore.toast(err?.message || "Gagal memuat stok obat cabang", "danger", "Stok Cabang");
    } finally {
      this.isLoadingBranchProducts = false;
    }
  }

  async loadPrescriptionData(targetBranchId = this.selectedBranchId) {
    this.isLoadingData = true;
    const scopeBranch = targetBranchId || "ALL";
    if (!networkStore.effectiveOnline) {
      const [prescSnap, pioSnap] = await Promise.all([
        loadReadSnapshot<PrescriptionRecord>(authStore.user?.tenantId, scopeBranch, "prescriptions"),
        loadReadSnapshot<CounselingRecord>(authStore.user?.tenantId, scopeBranch, "counselings")
      ]);
      this.prescriptions = prescSnap.data;
      this.counselingRecords = pioSnap.data;
      this.lastSnapshotAt = prescSnap.syncedAt || pioSnap.syncedAt;
      this.isLoadingData = false;
      return;
    }

    try {
      const [prescRes, pioRes] = await Promise.all([
        api.prescription.list({ branchId: scopeBranch, limit: 100 }),
        api.prescription.listCounselings({ branchId: scopeBranch, limit: 100 })
      ]);

      if (prescRes?.success && Array.isArray(prescRes.data)) {
        this.prescriptions = prescRes.data;
        const synced = await saveReadSnapshot(
          authStore.user?.tenantId,
          scopeBranch,
          "prescriptions",
          this.prescriptions,
          100
        );
        if (synced) this.lastSnapshotAt = synced;
      } else {
        this.prescriptions = [];
      }

      if (pioRes?.success && Array.isArray(pioRes.data)) {
        this.counselingRecords = pioRes.data;
        const synced = await saveReadSnapshot(
          authStore.user?.tenantId,
          scopeBranch,
          "counselings",
          this.counselingRecords,
          100
        );
        if (synced && !this.lastSnapshotAt) this.lastSnapshotAt = synced;
      } else {
        this.counselingRecords = [];
      }
    } catch (err: any) {
      console.warn("[Pelayanan] Gagal memuat data resep / PIO dari server, fallback snapshot lokal:", err);
      const [prescSnap, pioSnap] = await Promise.all([
        loadReadSnapshot<PrescriptionRecord>(authStore.user?.tenantId, scopeBranch, "prescriptions"),
        loadReadSnapshot<CounselingRecord>(authStore.user?.tenantId, scopeBranch, "counselings")
      ]);
      this.prescriptions = prescSnap.data;
      this.counselingRecords = pioSnap.data;
      this.lastSnapshotAt = prescSnap.syncedAt || pioSnap.syncedAt;
      if (prescSnap.data.length === 0 && pioSnap.data.length === 0) {
        alertStore.danger("Gagal Memuat Data", err?.message || "Tidak dapat terhubung ke server pelayanan.");
      }
    } finally {
      this.isLoadingData = false;
    }
  }

  async handleBranchChange(branchId: string) {
    this.selectedBranchId = branchId;
    const matched = this.branches.find((b) => b.id === branchId);
    authStore.setPreferredBranch(branchId, matched?.name);
    const productsBranch = branchId !== "ALL" ? branchId : this.branches[0]?.id || "";
    await Promise.all([
      this.loadPrescriptionData(branchId),
      productsBranch ? this.loadBranchProducts(productsBranch) : Promise.resolve()
    ]);
  }

  async handleModalBranchChange(branchId: string) {
    const previousBranchId = this.newResepForm.branchId;
    this.newResepForm.branchId = branchId;
    if (previousBranchId !== branchId && this.newResepForm.items.length > 0) {
      this.newResepForm.items = [];
      alertStore.toast("Daftar R/ direset agar sesuai stok cabang terpilih", "info", "Cabang Diubah");
    }
    await this.loadBranchProducts(branchId);
  }

  syncDraftDefaultsForProduct(prod: any) {
    if (!prod) {
      this.draftItemProductId = "";
      this.draftItemUnit = "";
      this.draftItemQty = 0;
      return;
    }
    this.draftItemProductId = prod.id;
    const availBase = getRemainingBaseForProduct(this.newResepForm.items, prod);
    const units = Array.isArray(prod.units) ? prod.units : [];
    const preferredUnit =
      units.find((u: any) => u.isBaseUnit && availBase >= Math.max(1, Number(u.conversionFactor || 1))) ||
      units.find((u: any) => availBase >= Math.max(1, Number(u.conversionFactor || 1))) ||
      units[0];
    this.draftItemUnit = preferredUnit?.unitName || prod.baseUnit || "TABLET";
    const factor = Math.max(1, Number(preferredUnit?.conversionFactor || 1));
    this.draftItemQty = Math.floor((availBase + 1e-6) / factor) >= 1 ? 1 : 0;
  }

  handleDraftProductChange = (productId: string) => {
    const prod = this.branchProducts.find((p) => p.id === productId);
    this.syncDraftDefaultsForProduct(prod);
  };

  handleDraftUnitChange = (unitName: string) => {
    this.draftItemUnit = unitName;
    const unitMeta =
      this.draftProductUnits.find((u: any) => u.unitName === unitName) || this.draftProductUnits[0];
    const factor = Math.max(1, Number(unitMeta?.conversionFactor || 1));
    const maxForUnit = Math.floor((this.selectedDraftRemainingBase + 1e-6) / factor);
    this.draftItemQty = maxForUnit <= 0 ? 0 : Math.min(Math.max(1, Number(this.draftItemQty) || 1), maxForUnit);
  };

  addDraftItemToResep = () => {
    const prod = this.selectedDraftProduct;
    if (!prod) {
      alertStore.warning("Obat Belum Dipilih", "Cabang aktif belum memiliki obat tersedia atau belum dipilih.");
      return;
    }
    if (this.draftValidationError) {
      alertStore.warning("Qty Melebihi / Tidak Valid", this.draftValidationError);
      return;
    }
    const chosenUnit = this.selectedUnitMeta || this.draftProductUnits[0];
    const conversionFactor = Math.max(1, Number(chosenUnit?.conversionFactor || 1));
    this.newResepForm.items = [
      ...this.newResepForm.items,
      {
        productId: prod.id,
        productName: prod.name,
        qty: Number(this.draftItemQty),
        conversionFactor,
        unit: chosenUnit?.unitName || prod.baseUnit || "TABLET",
        unitPrice: getUnitResepPrice(chosenUnit),
        dosageNote: this.draftItemDosageNote.trim() || "-"
      }
    ];
    const remainingAfterAdd = getRemainingBaseForProduct(this.newResepForm.items, prod);
    this.draftItemQty = Math.floor((remainingAfterAdd + 1e-6) / conversionFactor) >= 1 ? 1 : 0;
    this.draftItemDosageNote = "";
  };

  removeDraftItemFromResep = (idx: number) => {
    const removed = this.newResepForm.items[idx];
    this.newResepForm.items = this.newResepForm.items.filter((_, i) => i !== idx);
    if (removed && this.selectedDraftProduct?.id === removed.productId && this.draftItemQty <= 0) {
      const remBase = getRemainingBaseForProduct(this.newResepForm.items, this.selectedDraftProduct);
      if (Math.floor((remBase + 1e-6) / this.selectedConversionFactor) >= 1) this.draftItemQty = 1;
    }
  };

  resetNewResepModal = async () => {
    if (!networkStore.effectiveOnline) {
      alertStore.warning("Butuh Koneksi Online", "Pembuatan resep baru membutuhkan koneksi ke server.");
      return;
    }
    if (!this.canCreatePrescription) {
      alertStore.warning("Akses Ditolak", "Anda tidak memiliki wewenang untuk membuat resep baru.");
      return;
    }
    const fallbackBranchId =
      this.selectedBranchId !== "ALL"
        ? this.selectedBranchId
        : authStore.user?.branchId || this.branches[0]?.id || "";
    this.patientInputMode = this.customers.length > 0 ? "select" : "manual";
    this.selectedCustomerId = this.customers[0]?.id || "";
    this.manualPatientName = "";
    this.isQuickAddDoctorOpen = false;
    this.selectedDoctorId = this.doctors[0]?.id || "";
    this.manualDoctorName = "";
    this.newResepForm = createInitialNewResepForm(fallbackBranchId);
    this.uploadError = "";
    this.draftItemDosageNote = "";
    this.isAddResepModalOpen = true;
    await this.loadBranchProducts(fallbackBranchId);
  };

  async handlePrescriptionFileChange(e: Event) {
    const input = e.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;
    this.isUploadingPrescription = true;
    this.uploadError = "";
    try {
      const res = await api.media.uploadFile(input.files[0], "prescriptions");
      if (res?.success && res.url) this.newResepForm.prescriptionImageUrl = res.url;
      else this.uploadError = "Upload gagal, format tidak didukung.";
    } catch (err: any) {
      this.uploadError = err?.message || "Gagal mengunggah berkas resep";
    } finally {
      this.isUploadingPrescription = false;
    }
  }

  submitQuickDoctor = async () => {
    this.isSavingDoctor = true;
    const created = await createQuickDoctorAction(this.quickDoctorForm);
    if (created) {
      this.doctors = [...this.doctors, created].sort((a, b) => a.name.localeCompare(b.name));
      this.selectedDoctorId = created.id;
      this.manualDoctorName = "";
      this.isQuickAddDoctorOpen = false;
      this.quickDoctorForm = { name: "", sip: "", specialization: "Dokter Umum", hospital: "" };
    }
    this.isSavingDoctor = false;
  };

  private resolvePatientName(): string {
    if (this.patientInputMode === "manual") return this.manualPatientName.trim();
    return this.customers.find((c) => c.id === this.selectedCustomerId)?.name || "";
  }

  private resolveDoctorName(): string {
    if (this.doctors.length > 0 && this.selectedDoctorId) {
      const doc = this.doctors.find((d) => d.id === this.selectedDoctorId);
      if (doc) return doc.hospital ? `${doc.name} (${doc.hospital})` : doc.name;
    }
    return this.manualDoctorName.trim();
  }

  submitNewPrescription = async (initialStatus: "DRAFT" | "VERIFIED" = "VERIFIED") => {
    this.isSubmittingResep = true;
    const created = await submitNewPrescriptionAction({
      form: this.newResepForm,
      initialStatus,
      resolvedPatient: this.resolvePatientName(),
      resolvedDoctor: this.resolveDoctorName(),
      selectedBranchId: this.selectedBranchId,
      branches: this.branches,
      canCreatePrescription: this.canCreatePrescription,
      canVerifyPrescription: this.canVerifyPrescription,
      canCompound: this.canCompound
    });
    if (created) {
      if (this.selectedBranchId === "ALL" || created.branchId === this.selectedBranchId) {
        this.prescriptions = [created, ...this.prescriptions];
      } else {
        this.selectedBranchId = created.branchId;
        await this.loadPrescriptionData(created.branchId);
      }
      this.isAddResepModalOpen = false;
    }
    this.isSubmittingResep = false;
  };

  verifyPrescription = async (r: PrescriptionRecord) => {
    this.verifyingPrescriptionId = r.id;
    const updated = await verifyPrescriptionAction(r, this.canVerifyPrescription);
    if (updated) {
      this.prescriptions = this.prescriptions.map((item) => (item.id === r.id ? updated : item));
    }
    this.verifyingPrescriptionId = null;
  };

  openPioHandoverModal = (r: PrescriptionRecord) => {
    if (!networkStore.effectiveOnline) {
      alertStore.warning("Butuh Koneksi Online", "Penyerahan obat & dokumentasi PIO membutuhkan koneksi ke server.");
      return;
    }
    this.pioForm = {
      recipeId: r.id,
      recipeNumber: r.recipeNumber,
      patientName: r.patientName,
      doctorName: r.doctorName,
      drugSummary: r.notes || r.items.map((i) => i.productName).join(", "),
      signa: `${r.signa} (${r.instruction})`,
      allergyNote: r.clinicalScreening.allergyHistory || "Tidak ada alergi obat",
      pioPoints:
        "Pasien telah diedukasi cara pakai obat sesuai Signa, aturan waktu minum, serta batas simpan obat (BUD).",
      pharmacistName: authStore.user?.fullName || "Apoteker Penjaga"
    };
    this.isPioModalOpen = true;
  };

  submitPioHandover = async () => {
    this.isSubmittingPio = true;
    const result = await submitPioHandoverAction(this.pioForm);
    if (result) {
      if (result.prescription) {
        this.prescriptions = this.prescriptions.map((item) =>
          item.id === this.pioForm.recipeId ? result.prescription! : item
        );
      }
      if (result.counseling) {
        this.counselingRecords = [result.counseling, ...this.counselingRecords];
      }
      this.isPioModalOpen = false;
    }
    this.isSubmittingPio = false;
  };

  handleResepSort = (state: SortState) => {
    this.resepSortKey = state.key;
    this.resepSortDirection = state.direction;
    this.resepPage = 1;
  };

  handlePioSort = (state: SortState) => {
    this.pioSortKey = state.key;
    this.pioSortDirection = state.direction;
    this.pioPage = 1;
  };

  openEtiketForPrescription = (r: PrescriptionRecord) => {
    this.etiketSourcePrescription = r;
    const initialMode: "per_item" | "combined" =
      r.type !== "RACIKAN" && r.items && r.items.length > 0 ? "per_item" : "combined";
    this.etiketSplitMode = initialMode;
    this.etiketModalLabels = buildEtiketLabelsForPrescription(r, initialMode, {
      branches: this.branches,
      activeBranchObj: this.activeBranchObj,
      tenant: tenantStore.current,
      currentUserFullName: authStore.user?.fullName
    });
    const first = this.etiketModalLabels[0];
    if (first) {
      const { id: _id, labelTag: _tag, enabled: _en, ...rest } = first;
      this.selectedEtiket = { ...rest };
    }
    this.isEtiketModalOpen = true;
  };

  toggleEtiketSplitMode = (mode: "per_item" | "combined") => {
    if (!this.etiketSourcePrescription) return;
    this.etiketSplitMode = mode;
    this.etiketModalLabels = buildEtiketLabelsForPrescription(this.etiketSourcePrescription, mode, {
      branches: this.branches,
      activeBranchObj: this.activeBranchObj,
      tenant: tenantStore.current,
      currentUserFullName: authStore.user?.fullName
    });
  };

  openManualEtiketModal = () => {
    this.etiketSourcePrescription = null;
    this.etiketSplitMode = "combined";
    this.etiketModalLabels = [
      { id: "manual-1", labelTag: "Manual", enabled: true, ...this.selectedEtiket }
    ];
    this.isEtiketModalOpen = true;
  };

  openDetailModal = (r: PrescriptionRecord) => {
    this.selectedPrescription = r;
    this.isDetailModalOpen = true;
  };

  handlePrintEtiket = async () => {
    if (typeof window === "undefined") return;
    if (this.enabledEtiketLabels.length === 0) {
      alertStore.warning("Etiket Belum Dipilih", "Centang minimal 1 etiket obat untuk dicetak.");
      return;
    }
    this.cleanupEtiketPrint?.();
    this.isPrintingEtiket = true;
    document.body.classList.add("printing-etiket");
    await tick();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const handleAfterPrint = () => {
      document.body.classList.remove("printing-etiket");
      this.isPrintingEtiket = false;
    };
    window.addEventListener("afterprint", handleAfterPrint, { once: true });
    this.cleanupEtiketPrint = () => {
      window.removeEventListener("afterprint", handleAfterPrint);
      document.body.classList.remove("printing-etiket");
    };
    window.print();
    this.isEtiketModalOpen = false;
  };
}
