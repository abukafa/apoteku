import {
  PERMISSION_DEFINITIONS,
  extractSubdomainFromUrlOrHost,
  parseHostContext,
  type TenantUserVisibilityContext
} from "@apoteku/core";
import { authStore } from "$lib/stores/authStore.svelte";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { networkStore } from "$lib/stores/networkStore.svelte";
import { preSyncOfflineReadSnapshots } from "$lib/stores/readSnapshotCache";
import { tenantStore } from "$lib/stores/tenantStore.svelte";
import { api } from "$lib/services/api";
import {
  triggerThermalPrint,
  type ThermalReceiptData
} from "$lib/components/ui/ThermalReceiptSheet.svelte";
import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
import type { BranchShiftItem } from "./components/BranchShiftsSection.svelte";
import { resolveUrlTab } from "$lib/utils/urlTab";
import { ensureOfflineCatalogPreSynced } from "../pos/catalogSync";
import {
  USER_ROLE_SELECT_OPTIONS,
  buildTestPrinterReceipt,
  createInitialTenantForm,
  filterAndSortUsersList,
  getUserRoleSelectStyle,
  groupFilteredPermissions,
  mapTenantToForm,
  type EditableBranchLocation,
  type PengaturanTab
} from "./pengaturanTypes";
import {
  mapBranchToEditForm,
  normalizeAndValidateBranchLocations,
  saveDraftBranchShifts,
  syncBranchLocationsToApi,
  validateAndUploadImage
} from "./pengaturanMediaAndBranch";
import {
  readOfflineDiagnosticsSnapshot,
  saveUserPermissionsAction,
  saveUserBranchesAction,
  updateUserBranchAction,
  updateUserRoleAction
} from "./pengaturanUsersAndLogistics";
import {
  createUserAction,
  deleteCourierEntityAction,
  deleteServiceEntityAction,
  saveCourierEntityAction,
  saveMyProfileAction,
  saveServiceEntityAction
} from "./pengaturanLogisticsAndProfile";

export { USER_ROLE_SELECT_OPTIONS, getUserRoleSelectStyle, type EditableBranchLocation, type PengaturanTab };

export class PengaturanState {
  activeTab = $state<PengaturanTab>("profil");
  branches = $state<any[]>([]);
  users = $state<any[]>([]);
  selectedBranch = $state<any>(null);
  saveSuccessMessage = $state("");
  isLoading = $state(true);

  isSuperOrOwner = $derived(authStore.user?.role === "SUPERADMIN" || authStore.user?.role === "OWNER");
  canEditTenant = $derived(authStore.can("settings:tenant:edit"));
  canManageUsers = $derived(authStore.can("settings:users:manage"));
  canManageDevices = $derived(authStore.can("settings:devices:manage"));
  isAllBranchesAssigned = $derived(authStore.isAllBranches);
  assignedBranchId = $derived((authStore.user?.assignedBranchId ?? authStore.user?.branchId) || "");
  canAccessBranchTab = $derived(
    Boolean(authStore.user && (this.canEditTenant || (authStore.user.role !== "CASHIER" && authStore.user.role !== "GUEST")))
  );
  canViewBranchList = $derived(this.canAccessBranchTab && this.isAllBranchesAssigned);
  canCreateBranch = $derived(this.canEditTenant && this.isAllBranchesAssigned);

  // Master Tenant State
  tenantForm = $state(createInitialTenantForm());
  isSavingTenant = $state(false);
  tenantError = $state("");
  isConfirmingSipnapModal = $state(false);

  // Multi-Bank Accounts Modal
  isBankModalOpen = $state(false);
  editingBankIndex = $state<number | null>(null);
  bankAccountForm = $state({ bank: "BRI", accountNumber: "", accountHolder: "Apotek Hafidz Farma", isDefault: false });
  bankModalError = $state("");

  // Media Upload State
  isUploadingLogo = $state(false);
  logoUploadError = $state("");
  isUploadingSignature = $state(false);
  signatureUploadError = $state("");
  isUploadingStamp = $state(false);
  stampUploadError = $state("");

  // Cabang & Lokasi Penyimpanan
  isBranchModalOpen = $state(false);
  editingBranchId = $state<string | null>(null);
  isSavingBranch = $state(false);
  branchModalError = $state("");
  draftBranchShifts = $state<BranchShiftItem[]>([]);
  branchForm = $state(mapBranchToEditForm({}));

  // Akun Saya
  myProfileForm = $state({ fullName: "", phone: "", oldPassword: "", newPassword: "", confirmPassword: "" });
  myProfileError = $state("");
  isSavingMyProfile = $state(false);

  // User Management & Permissions
  isAddUserModalOpen = $state(false);
  isPasswordModalOpen = $state(false);
  selectedUserForPassword = $state<any>(null);
  newPasswordValue = $state("");
  userModalError = $state("");
  newUserForm = $state({
    fullName: "",
    username: "",
    email: "",
    phone: "",
    role: "CASHIER",
    password: "",
    branchId: "ALL",
    branchMode: "ALL" as "ALL" | "SINGLE" | "MULTI",
    allowedBranchIds: [] as string[]
  });

  isUserBranchesModalOpen = $state(false);
  selectedUserForBranches = $state<any>(null);
  userBranchMode = $state<"ALL" | "SINGLE" | "MULTI">("SINGLE");
  userSingleBranchId = $state("");
  userAllowedBranchIds = $state<string[]>([]);
  isSavingUserBranches = $state(false);

  isPermissionsModalOpen = $state(false);
  selectedUserForPermissions = $state<any>(null);
  selectedPermissions = $state<string[]>([]);
  permissionsModalFilter = $state<string>("ALL");
  permissionsSearch = $state<string>("");
  isSavingPermissions = $state(false);

  private permissionBuckets = $derived(groupFilteredPermissions(this.permissionsModalFilter, this.permissionsSearch));
  filteredPermissionDefinitions = $derived<typeof PERMISSION_DEFINITIONS>(this.permissionBuckets.filtered);
  groupedPermissionDefinitions = $derived(this.permissionBuckets.grouped);

  userSearchQuery = $state("");
  userSortKey = $state<string>("fullName");
  userSortDirection = $state<SortDirection>("asc");
  userPage = $state(1);
  readonly USER_PAGE_SIZE = 15;

  activeTenantUserScope = $derived.by<TenantUserVisibilityContext>(() => {
    const hostCtx = typeof window !== "undefined" ? parseHostContext(window.location.host) : null;
    const tenantId = tenantStore.current?.id || authStore.user?.tenantId || null;
    const subdomain =
      hostCtx?.subdomain ||
      (tenantStore.current as any)?.subdomain ||
      extractSubdomainFromUrlOrHost(tenantStore.current?.website) ||
      null;
    const rootDomains = hostCtx?.rootDomain ? [hostCtx.rootDomain] : [];
    return { tenantId, subdomain, rootDomains };
  });

  filteredUsers = $derived(
    filterAndSortUsersList(this.users, this.branches, this.userSearchQuery, "", null, this.activeTenantUserScope)
  );
  sortedUsers = $derived(
    filterAndSortUsersList(
      this.users,
      this.branches,
      this.userSearchQuery,
      this.userSortKey,
      this.userSortDirection,
      this.activeTenantUserScope
    )
  );
  userTotalPages = $derived(Math.max(1, Math.ceil(this.sortedUsers.length / this.USER_PAGE_SIZE)));
  paginatedUsers = $derived(this.sortedUsers.slice((this.userPage - 1) * this.USER_PAGE_SIZE, this.userPage * this.USER_PAGE_SIZE));

  // Printer & Diagnostics State
  printerConnection = $state("system");
  printerPaperWidth = $state<"58mm" | "80mm">("80mm");
  printerBaudRate = $state("9600");
  cashDrawerSetting = $state("auto");
  isTestingPrinter = $state(false);
  testReceiptData = $derived<ThermalReceiptData>(buildTestPrinterReceipt(this.selectedBranch, tenantStore.current, authStore.user?.fullName));

  offlineDiagnostics = $state({
    productCount: 0,
    batchCount: 0,
    branchStockCount: 0,
    pendingSaleCount: 0,
    storageUsedMB: 0,
    storageQuotaGB: 0,
    isLoaded: false
  });

  // Layanan Jasa & Kurir
  servicesList = $state<any[]>([]);
  couriersList = $state<any[]>([]);
  isLoadingServices = $state(false);
  isLoadingCouriers = $state(false);
  serviceSearch = $state("");
  courierSearch = $state("");

  filteredServices = $derived(
    this.servicesList.filter((s) => {
      const q = this.serviceSearch.toLowerCase().trim();
      if (!q) return true;
      return [s.name, s.code, s.category, s.description].some((v) => v?.toLowerCase().includes(q));
    })
  );
  filteredCouriers = $derived(
    this.couriersList.filter((c) => {
      const q = this.courierSearch.toLowerCase().trim();
      return !q || c.name?.toLowerCase().includes(q) || c.code?.toLowerCase().includes(q);
    })
  );

  showServiceModal = $state(false);
  editingService = $state<any>(null);
  serviceForm = $state({ id: "", code: "", name: "", category: "TINDAKAN", tariff: 0, description: "", isActive: true });

  showCourierModal = $state(false);
  editingCourier = $state<any>(null);
  courierForm = $state({ id: "", code: "", name: "", defaultFee: 0, isActive: true });

  private flashSuccess(message: string, duration = 3000) {
    this.saveSuccessMessage = message;
    setTimeout(() => {
      if (this.saveSuccessMessage === message) this.saveSuccessMessage = "";
    }, duration);
  }

  private resolveAllowedTab(tab: PengaturanTab): PengaturanTab {
    if (authStore.user?.role === "GUEST") return "profil";
    if (tab === "apotek" && !this.canEditTenant) return "profil";
    if (tab === "cabang" && !this.canAccessBranchTab) return "profil";
    if (tab === "layanan_kurir" && !this.canEditTenant && !this.canAccessBranchTab) return "profil";
    if (tab === "pengguna" && !this.canManageUsers) return "profil";
    if (tab === "printer" && !this.canManageDevices) return "profil";
    return tab;
  }

  syncGuardsAndUser() {
    if (!authStore.user) return;
    this.activeTab = this.resolveAllowedTab(this.activeTab);
    if (this.activeTab === "cabang" && this.canAccessBranchTab && !this.canViewBranchList && this.branches.length > 0) {
      const assigned = this.branches.find((b) => b.id === this.assignedBranchId);
      if (assigned && (!this.isBranchModalOpen || this.editingBranchId !== assigned.id)) {
        this.openEditBranchModal(assigned);
      }
    }
    if (!this.myProfileForm.fullName) this.myProfileForm.fullName = authStore.user.fullName || "";
    if (!this.myProfileForm.phone) this.myProfileForm.phone = (authStore.user as any).phone || "";
  }

  async init() {
    let requestedBranchId: string | null = null;
    if (typeof window !== "undefined") {
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = resolveUrlTab<PengaturanTab>(
        urlParams.get("tab"),
        ["profil", "apotek", "cabang", "pengguna", "printer", "layanan_kurir", "diagnostik"],
        this.activeTab,
        { layanan_kurir: "layanan" }
      );
      requestedBranchId = urlParams.get("branch_id");
      this.activeTab = tabParam === "apotek" && this.isSuperOrOwner ? tabParam : this.resolveAllowedTab(tabParam);
    }

    await this.loadMasterFoundationData();
    if (this.activeTab === "cabang" && requestedBranchId && this.canAccessBranchTab) {
      const matchedBranch = this.branches.find((b) => b.id === requestedBranchId);
      if (matchedBranch) this.openEditBranchModal(matchedBranch);
    }
    await this.refreshOfflineDiagnostics();
    if (networkStore.effectiveOnline && (this.canEditTenant || this.canAccessBranchTab)) {
      await Promise.all([this.loadServices(), this.loadCouriers()]);
    }
  }

  async loadMasterFoundationData() {
    if (!networkStore.effectiveOnline) {
      if (tenantStore.current) this.tenantForm = mapTenantToForm(tenantStore.current);
      this.isLoading = false;
      return;
    }
    try {
      const [, branchRes, userRes] = await Promise.all([
        tenantStore.fetchTenant(true).catch(() => null),
        api.branches.list().catch(() => null),
        this.canManageUsers ? api.users.list().catch(() => null) : Promise.resolve(null)
      ]);
      if (tenantStore.current) {
        this.tenantForm = mapTenantToForm(tenantStore.current, this.tenantForm.bankAccounts);
      }
      if (branchRes?.success && Array.isArray(branchRes.data) && branchRes.data.length > 0) {
        this.branches = branchRes.data;
        const prevId = this.selectedBranch?.id;
        this.selectedBranch = (prevId ? branchRes.data.find((b: any) => b.id === prevId) : null) || branchRes.data[0];
        if (this.canAccessBranchTab && !this.canViewBranchList) {
          const assigned = branchRes.data.find((b: any) => b.id === this.assignedBranchId);
          if (assigned && (!this.isBranchModalOpen || this.editingBranchId !== assigned.id)) this.openEditBranchModal(assigned);
        }
      }
      if (userRes?.success && Array.isArray(userRes.data)) this.users = userRes.data;
    } catch (e) {
      console.warn("Gagal memuat data pengaturan dari backend:", e);
    } finally {
      this.isLoading = false;
    }
  }

  private syncDefaultBankFields() {
    const accounts = this.tenantForm.bankAccounts || [];
    if (accounts.length === 0) return;
    if (!accounts.some((a) => a.isDefault)) accounts[0].isDefault = true;
    const def = accounts.find((a) => a.isDefault) || accounts[0];
    this.tenantForm.bankName = def.bank;
    this.tenantForm.bankAccountNumber = def.accountNumber;
    this.tenantForm.bankAccountHolder = def.accountHolder;
  }

  openAddBankModal() {
    this.editingBankIndex = null;
    this.bankModalError = "";
    this.bankAccountForm = { bank: "BRI", accountNumber: "", accountHolder: this.tenantForm.name || "Apotek Hafidz Farma", isDefault: (this.tenantForm.bankAccounts || []).length === 0 };
    this.isBankModalOpen = true;
  }

  openEditBankModal(index: number) {
    const target = this.tenantForm.bankAccounts?.[index];
    if (!target) return;
    this.editingBankIndex = index;
    this.bankModalError = "";
    this.bankAccountForm = { bank: target.bank || "BRI", accountNumber: target.accountNumber || "", accountHolder: target.accountHolder || this.tenantForm.name || "Apotek Hafidz Farma", isDefault: Boolean(target.isDefault) };
    this.isBankModalOpen = true;
  }

  handleSaveBankAccount() {
    this.bankModalError = "";
    const bank = this.bankAccountForm.bank.trim();
    const accNo = this.bankAccountForm.accountNumber.trim();
    const accHolder = this.bankAccountForm.accountHolder.trim();
    if (!bank) return (this.bankModalError = "Nama Bank wajib diisi.");
    if (!accNo) return (this.bankModalError = "Nomor Rekening wajib diisi.");
    if (!accHolder) return (this.bankModalError = "Atas Nama Rekening wajib diisi.");

    if (!Array.isArray(this.tenantForm.bankAccounts)) this.tenantForm.bankAccounts = [];
    if (this.bankAccountForm.isDefault) this.tenantForm.bankAccounts.forEach((a) => (a.isDefault = false));
    const item = { bank, accountNumber: accNo, accountHolder: accHolder, isDefault: this.bankAccountForm.isDefault };
    if (this.editingBankIndex !== null && this.editingBankIndex >= 0) this.tenantForm.bankAccounts[this.editingBankIndex] = item;
    else this.tenantForm.bankAccounts.push(item);
    this.syncDefaultBankFields();
    this.isBankModalOpen = false;
  }

  handleSetDefaultBank(index: number) {
    if (!this.tenantForm.bankAccounts?.[index]) return;
    this.tenantForm.bankAccounts.forEach((a, i) => (a.isDefault = i === index));
    this.syncDefaultBankFields();
  }

  handleDeleteBank(index: number) {
    if (!this.tenantForm.bankAccounts?.[index]) return;
    if (this.tenantForm.bankAccounts.length <= 1) return alertStore.warning("Perhatian", "Minimal harus tersisa 1 rekening bank operasional apotek.");
    this.tenantForm.bankAccounts.splice(index, 1);
    this.syncDefaultBankFields();
  }

  async handleLogoUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.isUploadingLogo = true;
    this.logoUploadError = "";
    const res = await validateAndUploadImage(file, "branding", { invalidType: "File harus berupa gambar (PNG, JPG, SVG, WebP).", tooLarge: "Ukuran gambar logo maksimal 5 MB.", uploadFailed: "Gagal mengupload logo." });
    if (res.ok) {
      this.tenantForm.logoUrl = res.url;
      await tenantStore.updateTenant({ ...this.tenantForm, logoUrl: res.url });
      this.flashSuccess("Logo apotek berhasil diupload dan disimpan secara dinamis!", 3500);
    } else this.logoUploadError = res.error;
    this.isUploadingLogo = false;
    input.value = "";
  }

  async handleSignatureUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.isUploadingSignature = true;
    this.signatureUploadError = "";
    const res = await validateAndUploadImage(file, "signatures", { invalidType: "File tanda tangan harus berupa gambar (PNG transparan disarankan).", tooLarge: "Ukuran file tanda tangan maksimal 5 MB.", uploadFailed: "Gagal mengupload tanda tangan." });
    if (res.ok) {
      this.branchForm.signatureUrl = res.url;
      alertStore.toast("File TTD berhasil diupload. Klik Simpan Cabang untuk menerapkan.", "success");
    } else this.signatureUploadError = res.error;
    this.isUploadingSignature = false;
    input.value = "";
  }

  async handleStampUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.isUploadingStamp = true;
    this.stampUploadError = "";
    const res = await validateAndUploadImage(file, "branding", { invalidType: "File cap/stempel harus berupa gambar (PNG transparan disarankan).", tooLarge: "Ukuran file cap/stempel maksimal 5 MB.", uploadFailed: "Gagal mengupload stempel." });
    if (res.ok) {
      this.branchForm.stampUrl = res.url;
      alertStore.toast("File stempel berhasil diupload. Klik Simpan Cabang untuk menerapkan.", "success");
    } else this.stampUploadError = res.error;
    this.isUploadingStamp = false;
    input.value = "";
  }

  async handleSaveTenant() {
    this.tenantError = "";
    if (!this.canEditTenant) {
      this.tenantError = "Akses Ditolak: Anda tidak memiliki hak akses mengubah profil apotek (settings:tenant:edit).";
      alertStore.danger("Akses Ditolak", this.tenantError);
      return;
    }
    if (!this.tenantForm.name.trim() || !this.tenantForm.code.trim()) return (this.tenantError = "Nama organisasi dan kode tenant wajib diisi.");
    this.isSavingTenant = true;
    try {
      this.syncDefaultBankFields();
      const res = await tenantStore.updateTenant({ ...this.tenantForm, bankAccounts: this.tenantForm.bankAccounts });
      if (res?.success && res.data) {
        this.tenantForm = mapTenantToForm(res.data, this.tenantForm.bankAccounts);
        this.flashSuccess("Data profil organisasi apotek berhasil diperbarui!");
      } else this.tenantError = res?.error || "Gagal memperbarui data tenant.";
    } catch (e: any) {
      this.tenantError = e.message || "Gagal memperbarui data tenant.";
    } finally {
      this.isSavingTenant = false;
    }
  }

  addBranchPharmacistRow() { this.branchForm.pharmacists = [...this.branchForm.pharmacists, { name: "", sipa: "" }]; }
  removeBranchPharmacistRow(index: number) {
    this.branchForm.pharmacists = this.branchForm.pharmacists.length <= 1 ? [{ name: "", sipa: "" }] : this.branchForm.pharmacists.filter((_, i) => i !== index);
  }
  addBranchLocationRow() {
    const clean = (this.branchForm.code || "LOC").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "") || "LOC";
    const hasDefault = this.branchForm.locations.some((l) => l.isDefault);
    this.branchForm.locations = [...this.branchForm.locations, { code: `${clean}-L0${this.branchForm.locations.length + 1}`, name: "", isDefault: !hasDefault, isActive: true }];
  }
  removeBranchLocationRow(index: number) {
    const target = this.branchForm.locations[index];
    if (!target || target.id) return;
    const next = this.branchForm.locations.filter((_, i) => i !== index);
    if (target.isDefault && next.length > 0) {
      const idx = Math.max(0, next.findIndex((l) => l.isActive));
      next[idx] = { ...next[idx], isDefault: true, isActive: true };
    }
    this.branchForm.locations = next;
  }
  setBranchLocationDefault(index: number) {
    this.branchForm.locations = this.branchForm.locations.map((loc, i) => ({ ...loc, isDefault: i === index, isActive: i === index ? true : loc.isActive }));
  }
  closeBranchEditor() {
    if (!this.canViewBranchList) return;
    this.branchModalError = this.signatureUploadError = this.stampUploadError = "";
    this.isBranchModalOpen = false;
  }

  openAddBranchModal() {
    if (!this.canCreateBranch) return alertStore.danger("Akses Ditolak", "Hanya pengguna dengan wewenang semua cabang yang dapat menambah cabang baru.");
    this.editingBranchId = null;
    this.draftBranchShifts = [];
    this.branchModalError = this.signatureUploadError = this.stampUploadError = "";
    const n = this.branches.length + 1;
    this.branchForm = {
      ...mapBranchToEditForm({}),
      code: `CB-0${n}`,
      createDefaultLocation: true,
      defaultLocationCode: `LOC-CB0${n}`,
      defaultLocationName: "Etalase & Gudang Utama",
      locations: [{ code: `LOC-CB0${n}`, name: "Etalase & Gudang Utama", isDefault: true, isActive: true }]
    };
    this.isBranchModalOpen = true;
  }

  openEditBranchModal(b: any, options?: { appendNewLocation?: boolean }) {
    if (!this.canAccessBranchTab) return;
    if (!this.isAllBranchesAssigned && b.id !== this.assignedBranchId) return alertStore.danger("Akses Ditolak", "Anda hanya berhak mengubah data pada cabang penugasan Anda.");
    this.editingBranchId = b.id;
    this.draftBranchShifts = [];
    this.branchModalError = this.signatureUploadError = this.stampUploadError = "";
    this.branchForm = mapBranchToEditForm(b);
    if (options?.appendNewLocation) this.addBranchLocationRow();
    this.isBranchModalOpen = true;
  }

  async handleSaveBranch() {
    this.branchModalError = "";
    if (!this.canAccessBranchTab) return (this.branchModalError = "Akses Ditolak: Anda tidak memiliki wewenang mengelola cabang apotek.");
    if (!this.editingBranchId && !this.canCreateBranch) return (this.branchModalError = "Akses Ditolak: Anda tidak memiliki wewenang menambah cabang baru.");
    if (this.editingBranchId && !this.isAllBranchesAssigned && this.editingBranchId !== this.assignedBranchId) return (this.branchModalError = "Akses Ditolak: Anda hanya dapat menyimpan perubahan pada cabang penugasan Anda.");
    if (!this.branchForm.code.trim() || !this.branchForm.name.trim()) return (this.branchModalError = "Kode cabang dan nama cabang wajib diisi.");

    const locCheck = normalizeAndValidateBranchLocations(this.branchForm.locations);
    if (!locCheck.ok) return (this.branchModalError = locCheck.error);

    this.isSavingBranch = true;
    try {
      const payload = {
        code: this.branchForm.code.trim().toUpperCase(),
        name: this.branchForm.name.trim(),
        phone: this.branchForm.phone.trim(),
        address: this.branchForm.address.trim(),
        pharmacistName: this.branchForm.pharmacists.map((p) => p.name.trim()).filter(Boolean),
        sipaNumber: this.branchForm.pharmacists.map((p) => p.sipa.trim()).filter(Boolean),
        sipaExpiry: this.branchForm.sipaExpiry.trim(),
        siaNumber: this.branchForm.siaNumber.trim(),
        nib: this.branchForm.nib.trim(),
        npwp: this.branchForm.npwp.trim(),
        signatureUrl: this.branchForm.signatureUrl.trim(),
        stampUrl: this.branchForm.stampUrl.trim()
      };

      if (this.editingBranchId) {
        const targetId = this.editingBranchId;
        const res = await api.branches.update(targetId, payload);
        if (!res?.success) return (this.branchModalError = res?.error || "Gagal memperbarui cabang.");
        const locErr = await syncBranchLocationsToApi(targetId, locCheck.locations);
        await this.loadMasterFoundationData();
        const refreshed = this.branches.find((b) => b.id === targetId);
        if (locErr) {
          if (refreshed) this.openEditBranchModal(refreshed);
          return (this.branchModalError = `Data cabang tersimpan, namun ada kendala pada lokasi penyimpanan: ${locErr}`);
        }
        if (this.canViewBranchList) this.isBranchModalOpen = false;
        else if (refreshed) this.openEditBranchModal(refreshed);
        this.flashSuccess(`Data cabang "${payload.name}" & lokasi penyimpanan berhasil diperbarui!`);
      } else {
        const res = await api.branches.create({ ...payload, createDefaultLocation: false });
        if (!res?.success || !res.data?.id) return (this.branchModalError = res?.error || "Gagal menambahkan cabang baru.");
        const newId = res.data.id;
        const locErr = await syncBranchLocationsToApi(newId, locCheck.locations);
        const shiftErr = this.draftBranchShifts.length > 0 ? await saveDraftBranchShifts(newId, this.draftBranchShifts) : null;
        if (!shiftErr) this.draftBranchShifts = [];
        await this.loadMasterFoundationData();
        if (locErr || shiftErr) {
          const refreshed = this.branches.find((b) => b.id === newId);
          if (refreshed) this.openEditBranchModal(refreshed);
          this.branchModalError = locErr ? `Cabang baru berhasil dibuat, namun gagal menyimpan lokasi: ${locErr}` : `Cabang baru berhasil dibuat, namun gagal menyimpan jadwal shift: ${shiftErr}`;
          return;
        }
        this.isBranchModalOpen = false;
        this.flashSuccess(`Cabang baru "${payload.name}" & lokasi penyimpanan berhasil ditambahkan!`);
      }
    } catch (e: any) {
      this.branchModalError = e.message || "Terjadi kesalahan saat menyimpan cabang.";
    } finally {
      this.isSavingBranch = false;
    }
  }

  async handleSaveMyProfile() {
    this.myProfileError = "";
    if (!networkStore.effectiveOnline) {
      this.myProfileError = "Perubahan profil & password membutuhkan koneksi internet.";
      return alertStore.warning("Butuh Koneksi Online", "Tab Profil dalam mode read-only saat perangkat offline.");
    }
    this.isSavingMyProfile = true;
    try {
      const res = await saveMyProfileAction(this.myProfileForm);
      if (res.ok) {
        this.myProfileForm.oldPassword = this.myProfileForm.newPassword = this.myProfileForm.confirmPassword = "";
        this.flashSuccess("Data profil dan keamanan akun Anda berhasil disimpan!");
      } else if (res.error) this.myProfileError = res.error;
    } catch (e: any) {
      this.myProfileError = e.message || "Gagal menyimpan perubahan.";
    } finally {
      this.isSavingMyProfile = false;
    }
  }

  handleUserSort(state: SortState) { this.userSortKey = state.key; this.userSortDirection = state.direction; this.userPage = 1; }
  openPermissionsModal(u: any) {
    this.selectedUserForPermissions = u;
    this.selectedPermissions = Array.isArray(u.customPermissions) ? [...u.customPermissions] : [];
    this.permissionsModalFilter = "ALL";
    this.permissionsSearch = "";
    this.userModalError = "";
    this.isPermissionsModalOpen = true;
  }
  togglePermission(key: string) {
    this.selectedPermissions = this.selectedPermissions.includes(key)
      ? this.selectedPermissions.filter((p) => p !== key)
      : [...this.selectedPermissions, key];
  }
  resetToRoleDefault() { this.selectedPermissions = []; }

  async handleSavePermissions() {
    if (!this.selectedUserForPermissions) return;
    if (!this.canManageUsers) return alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengubah hak akses staf (settings:users:manage).");
    this.isSavingPermissions = true;
    try {
      const res = await saveUserPermissionsAction(this.selectedUserForPermissions, this.selectedPermissions, this.users);
      this.users = res.users;
      if (res.ok) this.isPermissionsModalOpen = false;
    } catch (e: any) {
      alertStore.toast(e.message || "Terjadi kesalahan saat menyimpan", "danger");
    } finally {
      this.isSavingPermissions = false;
    }
  }

  async handleUpdateUserRole(userId: string, newRole: string) {
    if (!this.canManageUsers) return alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengubah peran pengguna (settings:users:manage).");
    if (this.users.find((u) => u.id === userId)?.role === newRole) return;
    try {
      const res = await updateUserRoleAction(userId, newRole, this.users);
      this.users = res.users;
      if (res.ok && res.message) this.flashSuccess(res.message);
    } catch (e: any) {
      this.users = this.users.map((u) => ({ ...u }));
      alertStore.danger("Gagal Mengubah Peran", e.message || "Terjadi kesalahan sistem saat mengubah peran.");
    }
  }

  async handleUpdateUserBranch(userId: string, newBranchId: string) {
    if (!this.canManageUsers) return alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang memindahkan cabang staf (settings:users:manage).");
    const norm = newBranchId && newBranchId !== "ALL" ? newBranchId : "ALL";
    if ((this.users.find((u) => u.id === userId)?.branchId || "ALL") === norm && (this.users.find((u) => u.id === userId)?.branchAssignmentMode || "SINGLE") !== "MULTI") return;
    try {
      const res = await updateUserBranchAction(userId, norm, this.users, this.branches);
      this.users = res.users;
      if (res.ok && res.message) this.flashSuccess(res.message);
    } catch (e: any) {
      this.users = this.users.map((u) => ({ ...u }));
      alertStore.danger("Gagal Mengubah Cabang", e.message || "Terjadi kesalahan sistem saat memindahkan cabang.");
    }
  }

  openUserBranchesModal(u: any) {
    if (!this.canManageUsers) return alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengatur cabang staf (settings:users:manage).");
    this.selectedUserForBranches = u;
    this.userModalError = "";
    const existingMulti = Array.isArray(u.allowedBranchIds) ? u.allowedBranchIds : [];
    if (existingMulti.length >= 2 || u.branchAssignmentMode === "MULTI") {
      this.userBranchMode = "MULTI";
      this.userAllowedBranchIds = [...existingMulti];
      this.userSingleBranchId = u.branchId && existingMulti.includes(u.branchId) ? u.branchId : existingMulti[0] || "";
    } else if (!u.branchId || u.branchId === "ALL") {
      this.userBranchMode = "ALL";
      this.userAllowedBranchIds = [];
      this.userSingleBranchId = this.branches[0]?.id || "";
    } else {
      this.userBranchMode = "SINGLE";
      this.userAllowedBranchIds = [];
      this.userSingleBranchId = u.branchId;
    }
    this.isUserBranchesModalOpen = true;
  }

  toggleUserAllowedBranch(branchId: string, isNewUser = false) {
    const list = isNewUser ? this.newUserForm.allowedBranchIds : this.userAllowedBranchIds;
    const exists = list.includes(branchId);
    const next = exists ? list.filter((id) => id !== branchId) : [...list, branchId];
    if (isNewUser) {
      this.newUserForm.allowedBranchIds = next;
      if (!next.includes(this.newUserForm.branchId)) {
        this.newUserForm.branchId = next[0] || "ALL";
      }
    } else {
      this.userAllowedBranchIds = next;
      if (!next.includes(this.userSingleBranchId)) {
        this.userSingleBranchId = next[0] || "";
      }
    }
  }

  async handleSaveUserBranches() {
    if (!this.selectedUserForBranches) return;
    if (!this.canManageUsers) return (this.userModalError = "Akses Ditolak (settings:users:manage).");
    this.userModalError = "";
    this.isSavingUserBranches = true;
    try {
      const res = await saveUserBranchesAction(
        this.selectedUserForBranches.id,
        this.userBranchMode,
        this.userSingleBranchId,
        this.userAllowedBranchIds,
        this.users,
        this.branches
      );
      if (!res.ok) {
        this.userModalError = res.error || "Gagal menyimpan penugasan cabang.";
        return;
      }
      this.users = res.users;
      this.isUserBranchesModalOpen = false;
      if (res.message) this.flashSuccess(res.message);
    } catch (e: any) {
      this.userModalError = e.message || "Gagal menyimpan penugasan cabang.";
    } finally {
      this.isSavingUserBranches = false;
    }
  }

  async handleDeleteUser(userId: string, fullName: string) {
    if (!this.canManageUsers) return alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang menghapus akun staf (settings:users:manage).");
    const ok = await alertStore.confirm({ type: "danger", title: "Hapus Akses Pengguna", message: `Apakah Anda yakin ingin menghapus pengguna "${fullName}"? Pengguna tidak akan dapat login lagi ke sistem.`, confirmText: "Ya, Hapus Pengguna", cancelText: "Batal" });
    if (!ok) return;
    try {
      const res = await api.users.delete(userId);
      if (res.success) {
        this.users = this.users.filter((u) => u.id !== userId);
        alertStore.toast(`Pengguna ${fullName} berhasil dihapus dari sistem.`, "success");
      }
    } catch (e: any) {
      alertStore.danger("Gagal Menghapus Pengguna", e.message || "Terjadi kesalahan saat menghapus pengguna.");
    }
  }

  openPasswordModal(u: any) {
    if (!this.canManageUsers) return alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengubah password staf (settings:users:manage).");
    this.selectedUserForPassword = u;
    this.newPasswordValue = this.userModalError = "";
    this.isPasswordModalOpen = true;
  }

  async handleSaveNewPassword() {
    if (!this.selectedUserForPassword) return;
    if (!this.canManageUsers) return (this.userModalError = "Akses Ditolak: Anda tidak memiliki wewenang mengubah password staf lain (settings:users:manage).");
    if (this.newPasswordValue.trim().length < 6) return (this.userModalError = "Password minimal 6 karakter.");
    try {
      const res = await api.users.update(this.selectedUserForPassword.id, { password: this.newPasswordValue.trim() });
      if (res.success) {
        this.isPasswordModalOpen = false;
        this.flashSuccess(`Password untuk ${this.selectedUserForPassword.fullName} berhasil diperbarui`);
      } else this.userModalError = res.error || "Gagal mengubah password staf";
    } catch (e: any) {
      this.userModalError = e.message || "Gagal mengubah password staf";
    }
  }

  async handleCreateUserSubmit() {
    this.userModalError = "";
    if (!this.canManageUsers) return (this.userModalError = "Akses Ditolak: Anda tidak memiliki wewenang menambah staf baru (settings:users:manage).");
    try {
      const res = await createUserAction(this.newUserForm, this.branches);
      if (!res.ok) return (this.userModalError = res.error);
      this.users = [...this.users, res.createdUser];
      this.isAddUserModalOpen = false;
      this.newUserForm = {
        fullName: "",
        username: "",
        email: "",
        phone: "",
        role: "CASHIER",
        password: "",
        branchId: "ALL",
        branchMode: "ALL",
        allowedBranchIds: []
      };
      this.flashSuccess("Pengguna baru berhasil ditambahkan");
    } catch (e: any) {
      this.userModalError = e.message || "Gagal menambahkan pengguna baru";
    }
  }

  async handleSaveSettings() {
    if (!networkStore.effectiveOnline && this.activeTab !== "printer") return alertStore.warning("Butuh Koneksi Online", "Penyimpanan pengaturan membutuhkan koneksi ke server.");
    if (this.activeTab === "profil") return this.handleSaveMyProfile();
    if (this.activeTab === "apotek") return this.canEditTenant ? this.handleSaveTenant() : alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengubah data profil apotek (settings:tenant:edit).");
    if (this.activeTab === "cabang" && this.isBranchModalOpen) return this.handleSaveBranch();
    if (this.activeTab === "printer" && !this.canManageDevices) return alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengatur konfigurasi printer POS (settings:devices:manage).");
    this.flashSuccess("Pengaturan berhasil disimpan ke database PostgreSQL!");
  }

  async handleTestPrint() {
    if (!this.canManageDevices) return alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang menguji perangkat printer (settings:devices:manage).");
    this.isTestingPrinter = true;
    try {
      alertStore.toast("Membuka printer dialog uji cetak...", "info", "Uji Thermal Printer");
      await triggerThermalPrint();
    } catch (e: any) {
      alertStore.danger("Gagal Cetak", e?.message || "Tidak dapat memicu printer dialog.");
    } finally {
      this.isTestingPrinter = false;
    }
  }

  async handleResyncMaster() {
    if (!networkStore.effectiveOnline) return alertStore.warning("Butuh Koneksi Online", "Sinkronisasi ulang katalog cloud membutuhkan koneksi internet.");
    const branchId = authStore.getInitialBranchId({ allowAll: false, fallback: "" });
    await Promise.all([
      ensureOfflineCatalogPreSynced(branchId || undefined),
      preSyncOfflineReadSnapshots({
        tenantId: authStore.user?.tenantId,
        branchId,
        isAllBranches: authStore.isAllBranches,
        canReadSales: authStore.canAny(["sales:read", "sales:refund", "sales:void"]),
        canReadInventory: authStore.canAny(["inventory:read", "inventory:opname", "inventory:adjust", "inventory:fefo"]),
        canReadPrescription: authStore.canAny(["prescription:read", "prescription:create", "prescription:verify", "prescription:compound"]),
        force: true
      })
    ]);
    await this.refreshOfflineDiagnostics();
    alertStore.toast({ title: "Sinkronisasi Master", message: "Katalog master & snapshot offline berhasil disinkronkan ulang ke IndexedDB lokal!", type: "success", duration: 3500 });
  }

  async refreshOfflineDiagnostics() {
    if (typeof window === "undefined") return;
    try { this.offlineDiagnostics = await readOfflineDiagnosticsSnapshot(); } catch (err) { console.warn("Gagal membaca diagnostik storage lokal:", err); }
  }

  async loadServices() {
    try { this.isLoadingServices = true; const res = await api.erp.getServices(); if (res?.success) this.servicesList = res.data || []; }
    catch (e: any) { console.warn("Error loading services:", e); } finally { this.isLoadingServices = false; }
  }
  async loadCouriers() {
    try { this.isLoadingCouriers = true; const res = await api.erp.getCouriers(); if (res?.success) this.couriersList = res.data || []; }
    catch (e: any) { console.warn("Error loading couriers:", e); } finally { this.isLoadingCouriers = false; }
  }

  openNewServiceModal() { this.editingService = null; this.serviceForm = { id: "", code: "", name: "", category: "TINDAKAN", tariff: 0, description: "", isActive: true }; this.showServiceModal = true; }
  openEditServiceModal(s: any) { this.editingService = s; this.serviceForm = { id: s.id, code: s.code, name: s.name, category: s.category || "TINDAKAN", tariff: s.tariff || 0, description: s.description || "", isActive: s.isActive !== false }; this.showServiceModal = true; }
  async handleSaveService() { if (await saveServiceEntityAction(this.serviceForm)) { this.showServiceModal = false; await this.loadServices(); } }
  async handleDeleteService(s: any) { if (await deleteServiceEntityAction(s)) await this.loadServices(); }

  openNewCourierModal() { this.editingCourier = null; this.courierForm = { id: "", code: "", name: "", defaultFee: 0, isActive: true }; this.showCourierModal = true; }
  openEditCourierModal(c: any) { this.editingCourier = c; this.courierForm = { id: c.id, code: c.code, name: c.name, defaultFee: c.defaultFee || 0, isActive: c.isActive !== false }; this.showCourierModal = true; }
  async handleSaveCourier() { if (await saveCourierEntityAction(this.courierForm)) { this.showCourierModal = false; await this.loadCouriers(); } }
  async handleDeleteCourier(c: any) { if (await deleteCourierEntityAction(c)) await this.loadCouriers(); }
}
