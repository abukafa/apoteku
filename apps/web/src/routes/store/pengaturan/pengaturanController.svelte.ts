import {
  PERMISSION_DEFINITIONS,
  resolveEffectivePermissions
} from "@apoteku/core";
import { authStore } from "$lib/stores/authStore.svelte";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { networkStore } from "$lib/stores/networkStore.svelte";
import { preSyncOfflineReadSnapshots } from "$lib/stores/readSnapshotCache";
import { tenantStore } from "$lib/stores/tenantStore.svelte";
import { ensureOfflineCatalogPreSynced } from "../pos/catalogSync";
import { api } from "$lib/services/api";
import { localDb } from "@apoteku/db/client-indexeddb";
import {
  triggerThermalPrint,
  type ThermalReceiptData
} from "$lib/components/ui/ThermalReceiptSheet.svelte";
import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
import { compareTableValues } from "$lib/components/ui/DataTable.types";
import type { BranchShiftItem } from "./components/BranchShiftsSection.svelte";
import { resolveUrlTab } from "$lib/utils/urlTab";

export type PengaturanTab =
  | "profil"
  | "apotek"
  | "cabang"
  | "pengguna"
  | "printer"
  | "layanan_kurir"
  | "diagnostik";

export interface EditableBranchLocation {
  id?: string;
  code: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
  _origCode?: string;
  _origName?: string;
  _origIsDefault?: boolean;
  _origIsActive?: boolean;
}

export const USER_ROLE_SELECT_OPTIONS = [
  { value: "GUEST", label: "GUEST", sublabel: "Belum Diberi Akses" },
  { value: "CASHIER", label: "CASHIER", sublabel: "Kasir Penjualan POS" },
  { value: "PHARMACIST", label: "PHARMACIST", sublabel: "Apoteker APA" },
  { value: "INVENTORY", label: "INVENTORY", sublabel: "Gudang & Logistik" },
  { value: "FINANCE", label: "FINANCE", sublabel: "Keuangan & Kas" },
  { value: "OWNER", label: "OWNER", sublabel: "Pemilik Apotek" }
];

export function getUserRoleSelectStyle(role: string): string {
  switch (role) {
    case "INVENTORY":
      return "[&>button]:!bg-blue-100 [&>button]:!text-blue-800 [&>button]:!border-blue-300";
    case "FINANCE":
      return "[&>button]:!bg-pink-100 [&>button]:!text-pink-800 [&>button]:!border-pink-300";
    case "GUEST":
      return "[&>button]:!bg-amber-100 [&>button]:!text-amber-900 [&>button]:!border-amber-300";
    case "PHARMACIST":
      return "[&>button]:!bg-purple-100 [&>button]:!text-purple-800 [&>button]:!border-purple-300";
    case "CASHIER":
      return "[&>button]:!bg-emerald-100 [&>button]:!text-emerald-800 [&>button]:!border-emerald-300";
    default:
      return "[&>button]:!bg-slate-100 [&>button]:!text-slate-700 [&>button]:!border-slate-300";
  }
}

export class PengaturanState {
  activeTab = $state<PengaturanTab>("profil");
  branches = $state<any[]>([]);
  users = $state<any[]>([]);
  selectedBranch = $state<any>(null);

  saveSuccessMessage = $state("");
  isLoading = $state(true);

  isSuperOrOwner = $derived(
    authStore.user?.role === "SUPERADMIN" || authStore.user?.role === "OWNER"
  );
  canEditTenant = $derived(authStore.can("settings:tenant:edit"));
  canManageUsers = $derived(authStore.can("settings:users:manage"));
  canManageDevices = $derived(authStore.can("settings:devices:manage"));

  // Akses & Penugasan Cabang
  isAllBranchesAssigned = $derived(authStore.isAllBranches);
  assignedBranchId = $derived((authStore.user?.assignedBranchId ?? authStore.user?.branchId) || "");
  canAccessBranchTab = $derived(
    Boolean(
      authStore.user &&
        (this.canEditTenant || (authStore.user.role !== "CASHIER" && authStore.user.role !== "GUEST"))
    )
  );
  canViewBranchList = $derived(this.canAccessBranchTab && this.isAllBranchesAssigned);
  canCreateBranch = $derived(this.canEditTenant && this.isAllBranchesAssigned);

  // Master Tenant State (`tenants`)
  tenantForm = $state({
    id: "",
    code: "AHF",
    name: "Apotek Hafidz Farma",
    legalName: "PT Putra Mufti Sejahtera",
    tagline: "Ikhtiar Sehat Keluarga",
    logoUrl: "/uploads/branding/1794931507963_ahf.png",
    address: "Jl. Letjen Ibrahim Adjie No. 125 Indihiang",
    city: "Tasikmalaya",
    province: "Jawa Barat",
    postalCode: "46151",
    phone: "081221672110",
    whatsapp: "081221672110",
    email: "hafidzfarmaapotek@gmail.com",
    website: "https://hafidzfarma.com",
    bankName: "BRI",
    bankAccountNumber: "0123-01-000456-50-8",
    bankAccountHolder: "Apotek Hafidz Farma",
    bankAccounts: [
      { bank: "BRI", accountNumber: "0123-01-000456-50-8", accountHolder: "Apotek Hafidz Farma", isDefault: true },
      { bank: "Mandiri", accountNumber: "1310098765432", accountHolder: "Apotek Hafidz Farma", isDefault: false }
    ],
    taxPercent: 11,
    defaultTuslah: 1000,
    defaultEmbalase: 500,
    allowZeroStockNonSipnap: false,
    allowZeroStockSipnap: false,
    isActive: true
  });
  isSavingTenant = $state(false);
  tenantError = $state("");
  isConfirmingSipnapModal = $state(false);

  // Multi-Bank Accounts Modal
  isBankModalOpen = $state(false);
  editingBankIndex = $state<number | null>(null);
  bankAccountForm = $state<{
    bank: string;
    accountNumber: string;
    accountHolder: string;
    isDefault: boolean;
  }>({
    bank: "BRI",
    accountNumber: "",
    accountHolder: "Apotek Hafidz Farma",
    isDefault: false
  });
  bankModalError = $state("");

  // Media Upload State (Logo, TTD, Cap Stempel)
  isUploadingLogo = $state(false);
  logoUploadError = $state("");
  isUploadingSignature = $state(false);
  signatureUploadError = $state("");
  isUploadingStamp = $state(false);
  stampUploadError = $state("");

  // Card Tambah/Edit Cabang (`branches`) + Lokasi Penyimpanan Inline (`inventory_locations`)
  isBranchModalOpen = $state(false);
  editingBranchId = $state<string | null>(null);
  isSavingBranch = $state(false);
  branchModalError = $state("");
  draftBranchShifts = $state<BranchShiftItem[]>([]);
  branchForm = $state({
    code: "",
    name: "",
    phone: "",
    address: "",
    pharmacists: [{ name: "", sipa: "" }] as Array<{ name: string; sipa: string }>,
    sipaExpiry: "",
    siaNumber: "",
    nib: "",
    npwp: "",
    signatureUrl: "",
    stampUrl: "",
    createDefaultLocation: true,
    defaultLocationCode: "",
    defaultLocationName: "",
    locations: [] as EditableBranchLocation[]
  });

  // Profil & Keamanan Akun Saya
  myProfileForm = $state({
    fullName: "",
    phone: "",
    oldPassword: "",
    newPassword: "",
    confirmPassword: ""
  });
  myProfileError = $state("");
  isSavingMyProfile = $state(false);

  // User Management Modals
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
    branchId: "ALL"
  });

  // RBAC Custom Permissions Modal State
  isPermissionsModalOpen = $state(false);
  selectedUserForPermissions = $state<any>(null);
  selectedPermissions = $state<string[]>([]);
  permissionsModalFilter = $state<string>("ALL");
  permissionsSearch = $state<string>("");
  isSavingPermissions = $state(false);

  filteredPermissionDefinitions = $derived.by(() => {
    return PERMISSION_DEFINITIONS.filter((def) => {
      if (this.permissionsModalFilter !== "ALL" && def.category !== this.permissionsModalFilter) {
        return false;
      }
      if (this.permissionsSearch.trim()) {
        const q = this.permissionsSearch.toLowerCase().trim();
        return (
          def.label.toLowerCase().includes(q) ||
          def.key.toLowerCase().includes(q) ||
          def.description.toLowerCase().includes(q) ||
          def.categoryLabel.toLowerCase().includes(q)
        );
      }
      return true;
    });
  });

  groupedPermissionDefinitions = $derived.by(() => {
    const groups: Record<string, { label: string; items: typeof PERMISSION_DEFINITIONS }> = {};
    for (const def of this.filteredPermissionDefinitions) {
      if (!groups[def.category]) {
        groups[def.category] = { label: def.categoryLabel, items: [] };
      }
      groups[def.category].items.push(def);
    }
    return Object.values(groups);
  });

  // Manajemen Staf (Users) Sorting, Filter & Pagination
  userSearchQuery = $state("");
  userSortKey = $state<string>("fullName");
  userSortDirection = $state<SortDirection>("asc");
  userPage = $state(1);
  readonly USER_PAGE_SIZE = 15;

  filteredUsers = $derived(
    this.users.filter((u) => {
      if (!this.userSearchQuery) return true;
      const q = this.userSearchQuery.toLowerCase();
      const bName = this.branches.find((b) => b.id === u.branchId)?.name || u.branchName || "";
      return (
        (u.fullName || "").toLowerCase().includes(q) ||
        (u.username || "").toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q) ||
        (u.phone || "").toLowerCase().includes(q) ||
        (u.role || "").toLowerCase().includes(q) ||
        bName.toLowerCase().includes(q)
      );
    })
  );

  sortedUsers = $derived.by(() => {
    if (!this.userSortKey || !this.userSortDirection) return this.filteredUsers;
    const copy = [...this.filteredUsers];
    return copy.sort((a, b) => {
      let valA: any = "";
      let valB: any = "";
      switch (this.userSortKey) {
        case "fullName":
          valA = a.fullName || "";
          valB = b.fullName || "";
          break;
        case "username":
          valA = a.username || a.email || "";
          valB = b.username || b.email || "";
          break;
        case "role":
          valA = a.role || "";
          valB = b.role || "";
          break;
        case "branchName":
          valA = this.branches.find((br) => br.id === a.branchId)?.name || a.branchName || "";
          valB = this.branches.find((br) => br.id === b.branchId)?.name || b.branchName || "";
          break;
        default:
          valA = (a as Record<string, any>)[this.userSortKey];
          valB = (b as Record<string, any>)[this.userSortKey];
      }
      return compareTableValues(valA, valB, this.userSortDirection, "string");
    });
  });

  userTotalPages = $derived(
    Math.max(1, Math.ceil(this.sortedUsers.length / this.USER_PAGE_SIZE))
  );

  paginatedUsers = $derived(
    this.sortedUsers.slice(
      (this.userPage - 1) * this.USER_PAGE_SIZE,
      this.userPage * this.USER_PAGE_SIZE
    )
  );

  // Printer & ESC/POS State
  printerConnection = $state("system");
  printerPaperWidth = $state<"58mm" | "80mm">("80mm");
  printerBaudRate = $state("9600");
  cashDrawerSetting = $state("auto");
  isTestingPrinter = $state(false);

  testReceiptData = $derived<ThermalReceiptData>({
    storeName: (tenantStore.current?.name || "APOTEK HAFIDZ FARMA").toUpperCase(),
    branchName: this.selectedBranch?.name || tenantStore.current?.name || "APOTEK HAFIDZ FARMA 1",
    branchAddress: this.selectedBranch?.address || tenantStore.current?.address || "",
    branchPhone: this.selectedBranch?.phone || tenantStore.current?.phone || "081221672110",
    sia: this.selectedBranch?.siaNumber || this.selectedBranch?.sia || tenantStore.current?.siaNumber || "503/0124/SIA/DPMPTSP/2024",
    pharmacistName:
      (Array.isArray(this.selectedBranch?.pharmacistName)
        ? this.selectedBranch.pharmacistName[0]
        : this.selectedBranch?.pharmacistName) ||
      tenantStore.current?.pharmacistName ||
      "apt. Ghina Nadhifah, S.Farm.",
    invoiceNumber: "INV/TEST/2026/001",
    transactionTime: new Date(),
    cashierName: authStore.user?.fullName || "Kasir Utama",
    customerName: "Pasien Umum",
    priceTier: "UMUM",
    paymentMethod: "CASH",
    items: [
      {
        name: "Paracetamol 500 mg Tablet",
        unit: "Strip",
        quantity: 2,
        unitPrice: 6500,
        subtotal: 13000,
        batches: [{ batchNumber: "BCH-2401", expiryDate: "2027-10-31" }]
      },
      {
        name: "Amoxicillin 500 mg Kapsul",
        unit: "Strip",
        quantity: 1,
        unitPrice: 12000,
        subtotal: 12000,
        batches: [{ batchNumber: "AMX-9902", expiryDate: "2026-12-31" }]
      },
      {
        name: "Vitamin C 500 mg IPI",
        unit: "Botol",
        quantity: 1,
        unitPrice: 8500,
        subtotal: 8500,
        batches: [{ batchNumber: "VTC-1104", expiryDate: "2028-05-15" }]
      }
    ],
    subtotal: 33500,
    discountAmount: 0,
    taxAmount: 0,
    grandTotal: 33500,
    paidAmount: 50000,
    changeAmount: 16500,
    isReprint: false
  });

  // Offline Diagnostics State
  offlineDiagnostics = $state({
    productCount: 0,
    batchCount: 0,
    branchStockCount: 0,
    pendingSaleCount: 0,
    storageUsedMB: 0,
    storageQuotaGB: 0,
    isLoaded: false
  });

  // Master Layanan Jasa & Kurir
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
      return (
        s.name?.toLowerCase().includes(q) ||
        s.code?.toLowerCase().includes(q) ||
        s.category?.toLowerCase().includes(q) ||
        s.description?.toLowerCase().includes(q)
      );
    })
  );

  filteredCouriers = $derived(
    this.couriersList.filter((c) => {
      const q = this.courierSearch.toLowerCase().trim();
      if (!q) return true;
      return c.name?.toLowerCase().includes(q) || c.code?.toLowerCase().includes(q);
    })
  );

  // Modal Service
  showServiceModal = $state(false);
  editingService = $state<any>(null);
  serviceForm = $state({
    id: "",
    code: "",
    name: "",
    category: "TINDAKAN",
    tariff: 0,
    description: "",
    isActive: true
  });

  // Modal Courier
  showCourierModal = $state(false);
  editingCourier = $state<any>(null);
  courierForm = $state({
    id: "",
    code: "",
    name: "",
    defaultFee: 0,
    isActive: true
  });

  private flashSuccess(message: string, duration = 3000) {
    this.saveSuccessMessage = message;
    setTimeout(() => {
      if (this.saveSuccessMessage === message) {
        this.saveSuccessMessage = "";
      }
    }, duration);
  }

  syncGuardsAndUser() {
    if (authStore.user) {
      if (this.activeTab === "apotek" && !this.canEditTenant) {
        this.activeTab = "profil";
      } else if (this.activeTab === "cabang" && !this.canAccessBranchTab) {
        this.activeTab = "profil";
      } else if (this.activeTab === "layanan_kurir" && !this.canEditTenant && !this.canAccessBranchTab) {
        this.activeTab = "profil";
      } else if (this.activeTab === "pengguna" && !this.canManageUsers) {
        this.activeTab = "profil";
      } else if (this.activeTab === "printer" && !this.canManageDevices) {
        this.activeTab = "profil";
      }

      // Jika user ditugaskan pada 1 cabang spesifik (bukan ALL), langsung tampilkan Card Edit cabang penugasannya
      if (this.activeTab === "cabang" && this.canAccessBranchTab && !this.canViewBranchList && this.branches.length > 0) {
        const assigned = this.branches.find((b) => b.id === this.assignedBranchId);
        if (assigned && (!this.isBranchModalOpen || this.editingBranchId !== assigned.id)) {
          this.openEditBranchModal(assigned);
        }
      }

      if (!this.myProfileForm.fullName) {
        this.myProfileForm.fullName = authStore.user.fullName || "";
      }
      if (!this.myProfileForm.phone) {
        this.myProfileForm.phone = (authStore.user as any).phone || "";
      }
    }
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
      if (authStore.user?.role === "GUEST") {
        this.activeTab = "profil";
      } else if (tabParam === "apotek" && !this.canEditTenant && !this.isSuperOrOwner) {
        this.activeTab = "profil";
      } else if (tabParam === "layanan_kurir" && !this.canEditTenant && !this.canAccessBranchTab) {
        this.activeTab = "profil";
      } else if (tabParam === "cabang" && !this.canAccessBranchTab) {
        this.activeTab = "profil";
      } else if (tabParam === "pengguna" && !this.canManageUsers) {
        this.activeTab = "profil";
      } else if (tabParam === "printer" && !this.canManageDevices) {
        this.activeTab = "profil";
      } else {
        this.activeTab = tabParam;
      }
    }

    await this.loadMasterFoundationData();
    if (this.activeTab === "cabang" && requestedBranchId && this.canAccessBranchTab) {
      const matchedBranch = this.branches.find((b) => b.id === requestedBranchId);
      if (matchedBranch) {
        this.openEditBranchModal(matchedBranch);
      }
    }
    await this.refreshOfflineDiagnostics();
    if (networkStore.effectiveOnline && (this.canEditTenant || this.canAccessBranchTab)) {
      await Promise.all([this.loadServices(), this.loadCouriers()]);
    }
  }

  async loadMasterFoundationData() {
    if (!networkStore.effectiveOnline) {
      if (tenantStore.current) {
        const cur = tenantStore.current;
        this.tenantForm = {
          id: cur.id,
          code: cur.code,
          name: cur.name,
          legalName: cur.legalName,
          tagline: cur.tagline,
          logoUrl: cur.logoUrl,
          address: cur.address,
          city: cur.city,
          province: cur.province,
          postalCode: cur.postalCode,
          phone: cur.phone,
          whatsapp: cur.whatsapp,
          email: cur.email,
          website: cur.website,
          bankName: cur.bankName,
          bankAccountNumber: cur.bankAccountNumber,
          bankAccountHolder: cur.bankAccountHolder,
          bankAccounts:
            Array.isArray(cur.bankAccounts) && cur.bankAccounts.length > 0
              ? JSON.parse(JSON.stringify(cur.bankAccounts))
              : [],
          taxPercent: cur.taxPercent,
          defaultTuslah: cur.defaultTuslah,
          defaultEmbalase: cur.defaultEmbalase,
          allowZeroStockNonSipnap: Boolean(cur.allowZeroStockNonSipnap),
          allowZeroStockSipnap: Boolean(cur.allowZeroStockSipnap),
          isActive: cur.isActive
        };
      }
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
        const cur = tenantStore.current;
        this.tenantForm = {
          id: cur.id,
          code: cur.code,
          name: cur.name,
          legalName: cur.legalName,
          tagline: cur.tagline,
          logoUrl: cur.logoUrl,
          address: cur.address,
          city: cur.city,
          province: cur.province,
          postalCode: cur.postalCode,
          phone: cur.phone,
          whatsapp: cur.whatsapp,
          email: cur.email,
          website: cur.website,
          bankName: cur.bankName,
          bankAccountNumber: cur.bankAccountNumber,
          bankAccountHolder: cur.bankAccountHolder,
          bankAccounts:
            Array.isArray(cur.bankAccounts) && cur.bankAccounts.length > 0
              ? JSON.parse(JSON.stringify(cur.bankAccounts))
              : [
                  { bank: "BRI", accountNumber: "0123-01-000456-50-8", accountHolder: "Apotek Hafidz Farma", isDefault: true },
                  { bank: "Mandiri", accountNumber: "1310098765432", accountHolder: "Apotek Hafidz Farma", isDefault: false }
                ],
          taxPercent: cur.taxPercent,
          defaultTuslah: cur.defaultTuslah,
          defaultEmbalase: cur.defaultEmbalase,
          allowZeroStockNonSipnap: Boolean(cur.allowZeroStockNonSipnap),
          allowZeroStockSipnap: Boolean(cur.allowZeroStockSipnap),
          isActive: cur.isActive
        };
      }
      if (branchRes?.success && Array.isArray(branchRes.data) && branchRes.data.length > 0) {
        this.branches = branchRes.data;
        const prevId = this.selectedBranch?.id;
        this.selectedBranch =
          (prevId ? branchRes.data.find((b: any) => b.id === prevId) : null) || branchRes.data[0];

        // Auto-buka form edit cabang penugasan bagi user yang tidak ditugaskan ALL
        if (this.canAccessBranchTab && !this.canViewBranchList) {
          const assigned = branchRes.data.find((b: any) => b.id === this.assignedBranchId);
          if (assigned && (!this.isBranchModalOpen || this.editingBranchId !== assigned.id)) {
            this.openEditBranchModal(assigned);
          }
        }
      }
      if (userRes?.success && Array.isArray(userRes.data) && userRes.data.length > 0) {
        this.users = userRes.data;
      }
    } catch (e) {
      console.warn("Gagal memuat data pengaturan dari backend:", e);
    } finally {
      this.isLoading = false;
    }
  }

  // Bank Accounts Handlers
  openAddBankModal() {
    this.editingBankIndex = null;
    this.bankModalError = "";
    this.bankAccountForm = {
      bank: "BRI",
      accountNumber: "",
      accountHolder: this.tenantForm.name || "Apotek Hafidz Farma",
      isDefault: (this.tenantForm.bankAccounts || []).length === 0
    };
    this.isBankModalOpen = true;
  }

  openEditBankModal(index: number) {
    if (!this.tenantForm.bankAccounts || !this.tenantForm.bankAccounts[index]) return;
    this.editingBankIndex = index;
    this.bankModalError = "";
    const target = this.tenantForm.bankAccounts[index];
    this.bankAccountForm = {
      bank: target.bank || "BRI",
      accountNumber: target.accountNumber || "",
      accountHolder: target.accountHolder || this.tenantForm.name || "Apotek Hafidz Farma",
      isDefault: Boolean(target.isDefault)
    };
    this.isBankModalOpen = true;
  }

  handleSaveBankAccount() {
    this.bankModalError = "";
    const bank = this.bankAccountForm.bank.trim();
    const accNo = this.bankAccountForm.accountNumber.trim();
    const accHolder = this.bankAccountForm.accountHolder.trim();

    if (!bank) {
      this.bankModalError = "Nama Bank wajib diisi.";
      return;
    }
    if (!accNo) {
      this.bankModalError = "Nomor Rekening wajib diisi.";
      return;
    }
    if (!accHolder) {
      this.bankModalError = "Atas Nama Rekening wajib diisi.";
      return;
    }

    if (!Array.isArray(this.tenantForm.bankAccounts)) {
      this.tenantForm.bankAccounts = [];
    }

    if (this.bankAccountForm.isDefault) {
      this.tenantForm.bankAccounts.forEach((a) => (a.isDefault = false));
    }

    const item = {
      bank,
      accountNumber: accNo,
      accountHolder: accHolder,
      isDefault: this.bankAccountForm.isDefault
    };

    if (this.editingBankIndex !== null && this.editingBankIndex >= 0) {
      this.tenantForm.bankAccounts[this.editingBankIndex] = item;
    } else {
      this.tenantForm.bankAccounts.push(item);
    }

    if (!this.tenantForm.bankAccounts.some((a) => a.isDefault)) {
      this.tenantForm.bankAccounts[0].isDefault = true;
    }

    const def = this.tenantForm.bankAccounts.find((a) => a.isDefault) || this.tenantForm.bankAccounts[0];
    this.tenantForm.bankName = def.bank;
    this.tenantForm.bankAccountNumber = def.accountNumber;
    this.tenantForm.bankAccountHolder = def.accountHolder;

    this.isBankModalOpen = false;
  }

  handleSetDefaultBank(index: number) {
    if (!this.tenantForm.bankAccounts || !this.tenantForm.bankAccounts[index]) return;
    this.tenantForm.bankAccounts.forEach((a, i) => {
      a.isDefault = i === index;
    });
    const def = this.tenantForm.bankAccounts[index];
    this.tenantForm.bankName = def.bank;
    this.tenantForm.bankAccountNumber = def.accountNumber;
    this.tenantForm.bankAccountHolder = def.accountHolder;
  }

  handleDeleteBank(index: number) {
    if (!this.tenantForm.bankAccounts || !this.tenantForm.bankAccounts[index]) return;
    if (this.tenantForm.bankAccounts.length <= 1) {
      alertStore.warning("Perhatian", "Minimal harus tersisa 1 rekening bank operasional apotek.");
      return;
    }
    const wasDefault = this.tenantForm.bankAccounts[index].isDefault;
    this.tenantForm.bankAccounts.splice(index, 1);
    if (wasDefault && this.tenantForm.bankAccounts.length > 0) {
      this.tenantForm.bankAccounts[0].isDefault = true;
    }
    const def = this.tenantForm.bankAccounts.find((a) => a.isDefault) || this.tenantForm.bankAccounts[0];
    if (def) {
      this.tenantForm.bankName = def.bank;
      this.tenantForm.bankAccountNumber = def.accountNumber;
      this.tenantForm.bankAccountHolder = def.accountHolder;
    }
  }

  // Media Uploads
  async handleLogoUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      this.logoUploadError = "File harus berupa gambar (PNG, JPG, SVG, WebP).";
      input.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.logoUploadError = "Ukuran gambar logo maksimal 5 MB.";
      input.value = "";
      return;
    }

    this.isUploadingLogo = true;
    this.logoUploadError = "";
    try {
      const res = await api.media.uploadFile(file, "branding");
      if (res?.success && res.url) {
        this.tenantForm.logoUrl = res.url;
        await tenantStore.updateTenant({
          ...this.tenantForm,
          logoUrl: res.url
        });
        this.flashSuccess("Logo apotek berhasil diupload dan disimpan secara dinamis!", 3500);
      } else {
        this.logoUploadError = res?.error || "Gagal mengupload logo.";
      }
    } catch (err: any) {
      this.logoUploadError = err?.message || "Terjadi kesalahan saat mengupload logo.";
    } finally {
      this.isUploadingLogo = false;
      input.value = "";
    }
  }

  async handleSignatureUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      this.signatureUploadError = "File tanda tangan harus berupa gambar (PNG transparan disarankan).";
      input.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.signatureUploadError = "Ukuran file tanda tangan maksimal 5 MB.";
      input.value = "";
      return;
    }

    this.isUploadingSignature = true;
    this.signatureUploadError = "";
    try {
      const res = await api.media.uploadFile(file, "signatures");
      if (res?.success && res.url) {
        this.branchForm.signatureUrl = res.url;
        alertStore.toast("File TTD berhasil diupload. Klik Simpan Cabang untuk menerapkan.", "success");
      } else {
        this.signatureUploadError = res?.error || "Gagal mengupload tanda tangan.";
      }
    } catch (err: any) {
      this.signatureUploadError = err?.message || "Terjadi kesalahan upload tanda tangan.";
    } finally {
      this.isUploadingSignature = false;
      input.value = "";
    }
  }

  async handleStampUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      this.stampUploadError = "File cap/stempel harus berupa gambar (PNG transparan disarankan).";
      input.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.stampUploadError = "Ukuran file cap/stempel maksimal 5 MB.";
      input.value = "";
      return;
    }

    this.isUploadingStamp = true;
    this.stampUploadError = "";
    try {
      const res = await api.media.uploadFile(file, "branding");
      if (res?.success && res.url) {
        this.branchForm.stampUrl = res.url;
        alertStore.toast("File stempel berhasil diupload. Klik Simpan Cabang untuk menerapkan.", "success");
      } else {
        this.stampUploadError = res?.error || "Gagal mengupload stempel.";
      }
    } catch (err: any) {
      this.stampUploadError = err?.message || "Terjadi kesalahan upload stempel.";
    } finally {
      this.isUploadingStamp = false;
      input.value = "";
    }
  }

  // Tenant Save
  async handleSaveTenant() {
    this.tenantError = "";
    if (!this.canEditTenant) {
      this.tenantError = "Akses Ditolak: Anda tidak memiliki hak akses mengubah profil apotek (settings:tenant:edit).";
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki hak akses mengubah profil apotek (settings:tenant:edit).");
      return;
    }
    if (!this.tenantForm.name.trim() || !this.tenantForm.code.trim()) {
      this.tenantError = "Nama organisasi dan kode tenant wajib diisi.";
      return;
    }
    this.isSavingTenant = true;
    try {
      if (Array.isArray(this.tenantForm.bankAccounts) && this.tenantForm.bankAccounts.length > 0) {
        if (!this.tenantForm.bankAccounts.some((a) => a.isDefault)) {
          this.tenantForm.bankAccounts[0].isDefault = true;
        }
        const def = this.tenantForm.bankAccounts.find((a) => a.isDefault) || this.tenantForm.bankAccounts[0];
        this.tenantForm.bankName = def.bank;
        this.tenantForm.bankAccountNumber = def.accountNumber;
        this.tenantForm.bankAccountHolder = def.accountHolder;
      }

      const res = await tenantStore.updateTenant({
        ...this.tenantForm,
        bankAccounts: this.tenantForm.bankAccounts
      });
      if (res?.success && res.data) {
        const d = res.data;
        this.tenantForm = {
          id: d.id,
          code: d.code,
          name: d.name,
          legalName: d.legalName,
          tagline: d.tagline,
          logoUrl: d.logoUrl,
          address: d.address,
          city: d.city,
          province: d.province,
          postalCode: d.postalCode,
          phone: d.phone,
          whatsapp: d.whatsapp,
          email: d.email,
          website: d.website,
          bankName: d.bankName,
          bankAccountNumber: d.bankAccountNumber,
          bankAccountHolder: d.bankAccountHolder,
          bankAccounts:
            Array.isArray(d.bankAccounts) && d.bankAccounts.length > 0
              ? JSON.parse(JSON.stringify(d.bankAccounts))
              : this.tenantForm.bankAccounts,
          taxPercent: d.taxPercent,
          defaultTuslah: d.defaultTuslah,
          defaultEmbalase: d.defaultEmbalase,
          allowZeroStockNonSipnap: Boolean(d.allowZeroStockNonSipnap),
          allowZeroStockSipnap: Boolean(d.allowZeroStockSipnap),
          isActive: d.isActive
        };
        this.flashSuccess("Data profil organisasi apotek berhasil diperbarui!");
      } else {
        this.tenantError = res?.error || "Gagal memperbarui data tenant.";
      }
    } catch (e: any) {
      this.tenantError = e.message || "Gagal memperbarui data tenant.";
    } finally {
      this.isSavingTenant = false;
    }
  }

  // Branch Handlers
  addBranchPharmacistRow() {
    this.branchForm.pharmacists = [...this.branchForm.pharmacists, { name: "", sipa: "" }];
  }

  removeBranchPharmacistRow(index: number) {
    if (this.branchForm.pharmacists.length <= 1) {
      this.branchForm.pharmacists = [{ name: "", sipa: "" }];
      return;
    }
    this.branchForm.pharmacists = this.branchForm.pharmacists.filter((_, i) => i !== index);
  }

  addBranchLocationRow() {
    const cleanBranchCode = (this.branchForm.code || "LOC").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "") || "LOC";
    const nextIdx = this.branchForm.locations.length + 1;
    const hasDefault = this.branchForm.locations.some((l) => l.isDefault);
    this.branchForm.locations = [
      ...this.branchForm.locations,
      {
        code: `${cleanBranchCode}-L0${nextIdx}`,
        name: "",
        isDefault: !hasDefault,
        isActive: true
      }
    ];
  }

  removeBranchLocationRow(index: number) {
    const target = this.branchForm.locations[index];
    // Lokasi yang sudah tersimpan di database tidak dihapus paksa (gunakan nonaktif agar relasi kartu stok aman)
    if (!target || target.id) return;
    const next = this.branchForm.locations.filter((_, i) => i !== index);
    if (target.isDefault && next.length > 0) {
      const firstActiveIdx = next.findIndex((l) => l.isActive);
      const promoteIdx = firstActiveIdx !== -1 ? firstActiveIdx : 0;
      next[promoteIdx] = { ...next[promoteIdx], isDefault: true, isActive: true };
    }
    this.branchForm.locations = next;
  }

  setBranchLocationDefault(index: number) {
    this.branchForm.locations = this.branchForm.locations.map((loc, i) => ({
      ...loc,
      isDefault: i === index,
      isActive: i === index ? true : loc.isActive
    }));
  }

  closeBranchEditor() {
    if (!this.canViewBranchList) return;
    this.branchModalError = "";
    this.signatureUploadError = "";
    this.stampUploadError = "";
    this.isBranchModalOpen = false;
  }

  openAddBranchModal() {
    if (!this.canCreateBranch) {
      alertStore.danger("Akses Ditolak", "Hanya pengguna dengan wewenang semua cabang yang dapat menambah cabang baru.");
      return;
    }
    this.editingBranchId = null;
    this.draftBranchShifts = [];
    this.branchModalError = "";
    this.signatureUploadError = "";
    this.stampUploadError = "";
    const nextNum = this.branches.length + 1;
    const defaultCode = `CB-0${nextNum}`;
    this.branchForm = {
      code: defaultCode,
      name: "",
      phone: "",
      address: "",
      pharmacists: [{ name: "", sipa: "" }],
      sipaExpiry: "",
      siaNumber: "",
      nib: "",
      npwp: "",
      signatureUrl: "",
      stampUrl: "",
      createDefaultLocation: true,
      defaultLocationCode: `LOC-CB0${nextNum}`,
      defaultLocationName: "Etalase & Gudang Utama",
      locations: [
        {
          code: `LOC-CB0${nextNum}`,
          name: "Etalase & Gudang Utama",
          isDefault: true,
          isActive: true
        }
      ]
    };
    this.isBranchModalOpen = true;
  }

  openEditBranchModal(b: any, options?: { appendNewLocation?: boolean }) {
    if (!this.canAccessBranchTab) return;
    if (!this.isAllBranchesAssigned && b.id !== this.assignedBranchId) {
      alertStore.danger("Akses Ditolak", "Anda hanya berhak mengubah data pada cabang penugasan Anda.");
      return;
    }
    this.editingBranchId = b.id;
    this.draftBranchShifts = [];
    this.branchModalError = "";
    this.signatureUploadError = "";
    this.stampUploadError = "";
    const names = Array.isArray(b.pharmacistName)
      ? b.pharmacistName.map((v: any) => String(v ?? "").trim()).filter(Boolean)
      : b.pharmacistName
        ? [String(b.pharmacistName).trim()]
        : [];
    const sipas = Array.isArray(b.sipaNumber)
      ? b.sipaNumber.map((v: any) => String(v ?? "").trim()).filter(Boolean)
      : b.sipa
        ? [String(b.sipa).trim()]
        : [];
    const rowCount = Math.max(names.length, sipas.length, 1);
    const pharmacists = Array.from({ length: rowCount }, (_, i) => ({
      name: names[i] || "",
      sipa: sipas[i] || ""
    }));

    const mappedLocations: EditableBranchLocation[] = Array.isArray(b.locations)
      ? b.locations.map((loc: any) => {
          const code = String(loc.code || "").trim().toUpperCase();
          const name = String(loc.name || "").trim();
          const isDefault = Boolean(loc.isDefault);
          const isActive = loc.isActive !== false;
          return {
            id: loc.id,
            code,
            name,
            isDefault,
            isActive,
            _origCode: code,
            _origName: name,
            _origIsDefault: isDefault,
            _origIsActive: isActive
          };
        })
      : [];

    this.branchForm = {
      code: b.code || "",
      name: b.name || "",
      phone: b.phone || "",
      address: b.address || "",
      pharmacists,
      sipaExpiry: b.sipaExpiry || "",
      siaNumber: b.siaNumber || b.sia || "",
      nib: b.nib || "",
      npwp: b.npwp || "",
      signatureUrl: b.signatureUrl || "",
      stampUrl: b.stampUrl || "",
      createDefaultLocation: false,
      defaultLocationCode: "",
      defaultLocationName: "",
      locations: mappedLocations
    };
    if (options?.appendNewLocation) {
      this.addBranchLocationRow();
    }
    this.isBranchModalOpen = true;
  }

  async handleSaveBranch() {
    this.branchModalError = "";
    if (!this.canAccessBranchTab) {
      this.branchModalError = "Akses Ditolak: Anda tidak memiliki wewenang mengelola cabang apotek.";
      return;
    }
    if (!this.editingBranchId && !this.canCreateBranch) {
      this.branchModalError = "Akses Ditolak: Anda tidak memiliki wewenang menambah cabang baru.";
      return;
    }
    if (this.editingBranchId && !this.isAllBranchesAssigned && this.editingBranchId !== this.assignedBranchId) {
      this.branchModalError = "Akses Ditolak: Anda hanya dapat menyimpan perubahan pada cabang penugasan Anda.";
      return;
    }
    if (!this.branchForm.code.trim() || !this.branchForm.name.trim()) {
      this.branchModalError = "Kode cabang dan nama cabang wajib diisi.";
      return;
    }

    // Validasi daftar lokasi penyimpanan inline sebelum mengirim ke server
    const normalizedLocations: EditableBranchLocation[] = [];
    const seenLocCodes = new Set<string>();
    for (let i = 0; i < this.branchForm.locations.length; i++) {
      const raw = this.branchForm.locations[i];
      const code = (raw.code || "").trim().toUpperCase();
      const name = (raw.name || "").trim();

      // Abaikan baris baru yang benar-benar kosong
      if (!raw.id && !code && !name) continue;

      if (!code || !name) {
        this.branchModalError = `Kode lokasi dan nama lokasi wajib diisi pada baris Lokasi Penyimpanan #${i + 1}.`;
        return;
      }
      if (seenLocCodes.has(code)) {
        this.branchModalError = `Kode lokasi "${code}" duplikat. Gunakan kode lokasi yang berbeda dalam satu cabang.`;
        return;
      }
      seenLocCodes.add(code);
      normalizedLocations.push({
        ...raw,
        code,
        name,
        isDefault: Boolean(raw.isDefault),
        isActive: raw.isDefault ? true : Boolean(raw.isActive)
      });
    }

    // Pastikan jika ada lokasi aktif, minimal 1 ditandai default
    if (normalizedLocations.length > 0 && !normalizedLocations.some((l) => l.isDefault)) {
      const firstActive = normalizedLocations.find((l) => l.isActive) || normalizedLocations[0];
      firstActive.isDefault = true;
      firstActive.isActive = true;
    }

    const pharmacistName = this.branchForm.pharmacists
      .map((p) => p.name.trim())
      .filter(Boolean);
    const sipaNumber = this.branchForm.pharmacists
      .map((p) => p.sipa.trim())
      .filter(Boolean);

    const syncLocationsForBranch = async (branchId: string): Promise<string | null> => {
      // Jalankan non-default dulu, lalu default paling akhir agar flag isDefault tetap akurat di PostgreSQL
      const ordered = [
        ...normalizedLocations.filter((l) => !l.isDefault),
        ...normalizedLocations.filter((l) => l.isDefault)
      ];

      for (const loc of ordered) {
        if (loc.id) {
          const isChanged =
            loc.code !== loc._origCode ||
            loc.name !== loc._origName ||
            loc.isDefault !== loc._origIsDefault ||
            loc.isActive !== loc._origIsActive;
          if (!isChanged) continue;

          const locRes = await api.locations.update(loc.id, {
            branchId,
            code: loc.code,
            name: loc.name,
            isDefault: loc.isDefault,
            isActive: loc.isActive
          });
          if (!locRes?.success) {
            return locRes?.error || `Gagal memperbarui lokasi "${loc.name}".`;
          }
        } else {
          const locRes = await api.locations.create({
            branchId,
            code: loc.code,
            name: loc.name,
            isDefault: loc.isDefault,
            isActive: loc.isActive
          });
          if (!locRes?.success) {
            return locRes?.error || `Gagal menambahkan lokasi "${loc.name}".`;
          }
        }
      }
      return null;
    };

    this.isSavingBranch = true;
    try {
      const branchBasePayload = {
        code: this.branchForm.code.trim().toUpperCase(),
        name: this.branchForm.name.trim(),
        phone: this.branchForm.phone.trim(),
        address: this.branchForm.address.trim(),
        pharmacistName,
        sipaNumber,
        sipaExpiry: this.branchForm.sipaExpiry.trim(),
        siaNumber: this.branchForm.siaNumber.trim(),
        nib: this.branchForm.nib.trim(),
        npwp: this.branchForm.npwp.trim(),
        signatureUrl: this.branchForm.signatureUrl.trim(),
        stampUrl: this.branchForm.stampUrl.trim()
      };

      if (this.editingBranchId) {
        const targetId = this.editingBranchId;
        const res = await api.branches.update(targetId, branchBasePayload);
        if (!res?.success) {
          this.branchModalError = res?.error || "Gagal memperbarui cabang.";
          return;
        }

        const locErr = await syncLocationsForBranch(targetId);
        await this.loadMasterFoundationData();

        if (locErr) {
          const refreshed = this.branches.find((b) => b.id === targetId);
          if (refreshed) this.openEditBranchModal(refreshed);
          this.branchModalError = `Data cabang tersimpan, namun ada kendala pada lokasi penyimpanan: ${locErr}`;
          return;
        }

        if (this.canViewBranchList) {
          this.isBranchModalOpen = false;
        } else {
          // User cabang tunggal: tetap tampilkan card edit dengan data & ID lokasi terbaru dari DB
          const refreshed = this.branches.find((b) => b.id === targetId);
          if (refreshed) this.openEditBranchModal(refreshed);
        }
        this.flashSuccess(`Data cabang "${branchBasePayload.name}" & lokasi penyimpanan berhasil diperbarui!`);
      } else {
        const res = await api.branches.create({
          ...branchBasePayload,
          createDefaultLocation: false
        });
        if (!res?.success || !res.data?.id) {
          this.branchModalError = res?.error || "Gagal menambahkan cabang baru.";
          return;
        }

        const newBranchId = res.data.id;
        const locErr = await syncLocationsForBranch(newBranchId);

        // Simpan seluruh draft jadwal shift yang disiapkan saat pembuatan cabang baru
        let shiftErr: string | null = null;
        if (this.draftBranchShifts.length > 0) {
          for (const sh of this.draftBranchShifts) {
            const shRes = await api.branchShifts.create({
              branchId: newBranchId,
              name: sh.name,
              startTime: sh.startTime,
              endTime: sh.endTime,
              sortOrder: sh.sortOrder,
              isActive: sh.isActive
            });
            if (!shRes?.success) {
              shiftErr = shRes?.error || `Gagal menyimpan shift "${sh.name}".`;
              break;
            }
          }
          if (!shiftErr) {
            this.draftBranchShifts = [];
          }
        }

        await this.loadMasterFoundationData();

        if (locErr || shiftErr) {
          // Beralih ke mode edit cabang baru agar tidak terjadi double-create bila user simpan ulang
          const refreshed = this.branches.find((b) => b.id === newBranchId);
          if (refreshed) this.openEditBranchModal(refreshed);
          this.branchModalError = locErr
            ? `Cabang baru berhasil dibuat, namun gagal menyimpan lokasi: ${locErr}`
            : `Cabang baru berhasil dibuat, namun gagal menyimpan jadwal shift: ${shiftErr}`;
          return;
        }

        this.isBranchModalOpen = false;
        this.flashSuccess(`Cabang baru "${branchBasePayload.name}" & lokasi penyimpanan berhasil ditambahkan!`);
      }
    } catch (e: any) {
      this.branchModalError = e.message || "Terjadi kesalahan saat menyimpan cabang.";
    } finally {
      this.isSavingBranch = false;
    }
  }

  // My Account Handlers
  async handleSaveMyProfile() {
    this.myProfileError = "";
    if (!networkStore.effectiveOnline) {
      this.myProfileError = "Perubahan profil & password membutuhkan koneksi internet.";
      alertStore.warning("Butuh Koneksi Online", "Tab Profil dalam mode read-only saat perangkat offline.");
      return;
    }
    if (!authStore.user?.id) return;
    if (!this.myProfileForm.fullName.trim()) {
      this.myProfileError = "Nama lengkap wajib diisi.";
      return;
    }

    if (this.myProfileForm.newPassword) {
      if (this.myProfileForm.newPassword.length < 6) {
        this.myProfileError = "Password baru minimal 6 karakter.";
        return;
      }
      if (this.myProfileForm.newPassword !== this.myProfileForm.confirmPassword) {
        this.myProfileError = "Konfirmasi password baru tidak cocok.";
        return;
      }
      if (!this.myProfileForm.oldPassword) {
        this.myProfileError = "Masukkan password saat ini untuk mengonfirmasi perubahan.";
        return;
      }
    }

    this.isSavingMyProfile = true;
    try {
      if (this.myProfileForm.newPassword) {
        const pwdRes = await api.auth.changePassword({
          oldPassword: this.myProfileForm.oldPassword.trim(),
          newPassword: this.myProfileForm.newPassword.trim()
        });
        if (!pwdRes.success) {
          this.myProfileError = pwdRes.error || "Gagal mengubah password. Periksa password lama Anda.";
          this.isSavingMyProfile = false;
          return;
        }
      }

      const payload: Record<string, any> = {
        fullName: this.myProfileForm.fullName.trim(),
        phone: this.myProfileForm.phone.trim() || undefined
      };

      const res = await api.users.update(authStore.user.id, payload);
      if (res.success) {
        authStore.setUserSession({
          ...authStore.user,
          fullName: payload.fullName,
          phone: payload.phone
        } as any);

        this.myProfileForm.oldPassword = "";
        this.myProfileForm.newPassword = "";
        this.myProfileForm.confirmPassword = "";
        this.flashSuccess("Data profil dan keamanan akun Anda berhasil disimpan!");
      } else {
        this.myProfileError = res.error || "Gagal menyimpan perubahan profil.";
      }
    } catch (e: any) {
      this.myProfileError = e.message || "Gagal menyimpan perubahan.";
    } finally {
      this.isSavingMyProfile = false;
    }
  }

  // Users & Permissions Handlers
  handleUserSort(state: SortState) {
    this.userSortKey = state.key;
    this.userSortDirection = state.direction;
    this.userPage = 1;
  }

  openPermissionsModal(u: any) {
    this.selectedUserForPermissions = u;
    this.selectedPermissions = Array.isArray(u.customPermissions) ? [...u.customPermissions] : [];
    this.permissionsModalFilter = "ALL";
    this.permissionsSearch = "";
    this.userModalError = "";
    this.isPermissionsModalOpen = true;
  }

  togglePermission(key: string) {
    if (this.selectedPermissions.includes(key)) {
      this.selectedPermissions = this.selectedPermissions.filter((p) => p !== key);
    } else {
      this.selectedPermissions = [...this.selectedPermissions, key];
    }
  }

  resetToRoleDefault() {
    this.selectedPermissions = [];
  }

  async handleSavePermissions() {
    if (!this.selectedUserForPermissions) return;
    if (!this.canManageUsers) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengubah hak akses staf (settings:users:manage).");
      return;
    }
    this.isSavingPermissions = true;
    try {
      const res = await api.users.update(this.selectedUserForPermissions.id, {
        customPermissions: this.selectedPermissions
      });
      if (res.success) {
        const combinedPerms = resolveEffectivePermissions(
          this.selectedUserForPermissions.role,
          this.selectedPermissions
        );

        this.users = this.users.map((u) =>
          u.id === this.selectedUserForPermissions.id
            ? { ...u, customPermissions: this.selectedPermissions, permissions: combinedPerms }
            : u
        );

        try {
          const raw = localStorage.getItem("apoteku_saved_accounts");
          if (raw) {
            const list = JSON.parse(raw);
            const updatedList = list.map((a: any) =>
              a.id === this.selectedUserForPermissions.id
                ? { ...a, customPermissions: this.selectedPermissions, permissions: combinedPerms }
                : a
            );
            localStorage.setItem("apoteku_saved_accounts", JSON.stringify(updatedList));
          }
        } catch (_) {}

        if (authStore.user && authStore.user.id === this.selectedUserForPermissions.id) {
          authStore.setUserSession({
            ...authStore.user,
            customPermissions: this.selectedPermissions,
            permissions: combinedPerms
          });
        }
        alertStore.toast(`Hak akses khusus untuk ${this.selectedUserForPermissions.fullName} berhasil disimpan!`, "success");
        this.isPermissionsModalOpen = false;
      } else {
        alertStore.toast(res.error || "Gagal menyimpan hak akses", "danger");
      }
    } catch (e: any) {
      alertStore.toast(e.message || "Terjadi kesalahan saat menyimpan", "danger");
    } finally {
      this.isSavingPermissions = false;
    }
  }

  async handleUpdateUserRole(userId: string, newRole: string) {
    if (!this.canManageUsers) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengubah peran pengguna (settings:users:manage).");
      return;
    }
    const existing = this.users.find((u) => u.id === userId);
    if (existing && existing.role === newRole) return;
    try {
      const res = await api.users.update(userId, { role: newRole });
      if (res.success) {
        const updatedPerms = res.data?.permissions;
        this.users = this.users.map((u) =>
          u.id === userId
            ? { ...u, role: newRole, ...(Array.isArray(updatedPerms) ? { permissions: updatedPerms } : {}) }
            : u
        );
        if (authStore.user?.id === userId) {
          authStore.setUserSession({
            ...authStore.user,
            role: newRole as any,
            ...(Array.isArray(updatedPerms) ? { permissions: updatedPerms } : {})
          });
        }
        this.flashSuccess(`Peran pengguna berhasil diubah ke ${newRole}`);
        alertStore.toast(`Peran pengguna berhasil diubah ke ${newRole}`, "success");
      } else {
        this.users = this.users.map((u) => ({ ...u }));
        alertStore.danger("Gagal Mengubah Peran", res.error || "Gagal menyimpan perubahan peran pengguna.");
      }
    } catch (e: any) {
      this.users = this.users.map((u) => ({ ...u }));
      alertStore.danger("Gagal Mengubah Peran", e.message || "Terjadi kesalahan sistem saat mengubah peran.");
    }
  }

  async handleUpdateUserBranch(userId: string, newBranchId: string) {
    if (!this.canManageUsers) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang memindahkan cabang staf (settings:users:manage).");
      return;
    }
    const normalizedBranchId = newBranchId && newBranchId !== "ALL" ? newBranchId : "ALL";
    const existing = this.users.find((u) => u.id === userId);
    const currentBranchId = existing?.branchId || "ALL";
    if (existing && currentBranchId === normalizedBranchId) return;
    try {
      const branchIdToSend = normalizedBranchId === "ALL" ? null : normalizedBranchId;
      const res = await api.users.update(userId, { branchId: branchIdToSend as any });
      if (res.success) {
        const br = this.branches.find((b) => b.id === normalizedBranchId);
        const branchName =
          normalizedBranchId === "ALL"
            ? "Semua Cabang"
            : res.data?.branchName && res.data.branchName !== "Cabang Apotek"
              ? res.data.branchName
              : br?.name || "Cabang Apotek";
        this.users = this.users.map((u) =>
          u.id === userId
            ? { ...u, branchId: normalizedBranchId, assignedBranchId: normalizedBranchId, branchName }
            : u
        );
        if (authStore.user?.id === userId) {
          authStore.setUserSession({
            ...authStore.user,
            branchId: normalizedBranchId,
            assignedBranchId: normalizedBranchId,
            branchName
          });
        }
        this.flashSuccess(`Cabang penugasan berhasil diubah ke ${branchName}`);
        alertStore.toast(`Cabang penugasan berhasil diubah ke ${branchName}`, "success");
      } else {
        this.users = this.users.map((u) => ({ ...u }));
        alertStore.danger("Gagal Mengubah Cabang", res.error || "Gagal menyimpan perubahan cabang staf.");
      }
    } catch (e: any) {
      this.users = this.users.map((u) => ({ ...u }));
      alertStore.danger("Gagal Mengubah Cabang", e.message || "Terjadi kesalahan sistem saat memindahkan cabang.");
    }
  }

  async handleDeleteUser(userId: string, fullName: string) {
    if (!this.canManageUsers) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang menghapus akun staf (settings:users:manage).");
      return;
    }
    const isConfirmed = await alertStore.confirm({
      type: "danger",
      title: "Hapus Akses Pengguna",
      message: `Apakah Anda yakin ingin menghapus pengguna "${fullName}"? Pengguna tidak akan dapat login lagi ke sistem.`,
      confirmText: "Ya, Hapus Pengguna",
      cancelText: "Batal"
    });
    if (!isConfirmed) return;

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
    if (!this.canManageUsers) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengubah password staf (settings:users:manage).");
      return;
    }
    this.selectedUserForPassword = u;
    this.newPasswordValue = "";
    this.userModalError = "";
    this.isPasswordModalOpen = true;
  }

  async handleSaveNewPassword() {
    if (!this.selectedUserForPassword) return;
    if (!this.canManageUsers) {
      this.userModalError = "Akses Ditolak: Anda tidak memiliki wewenang mengubah password staf lain (settings:users:manage).";
      return;
    }
    if (this.newPasswordValue.trim().length < 6) {
      this.userModalError = "Password minimal 6 karakter.";
      return;
    }
    try {
      const res = await api.users.update(this.selectedUserForPassword.id, {
        password: this.newPasswordValue.trim()
      });
      if (res.success) {
        this.isPasswordModalOpen = false;
        this.flashSuccess(`Password untuk ${this.selectedUserForPassword.fullName} berhasil diperbarui`);
      } else {
        this.userModalError = res.error || "Gagal mengubah password staf";
      }
    } catch (e: any) {
      this.userModalError = e.message || "Gagal mengubah password staf";
    }
  }

  async handleCreateUserSubmit() {
    this.userModalError = "";
    if (!this.canManageUsers) {
      this.userModalError = "Akses Ditolak: Anda tidak memiliki wewenang menambah staf baru (settings:users:manage).";
      return;
    }
    if (!this.newUserForm.fullName.trim() || !this.newUserForm.username.trim() || !this.newUserForm.password.trim()) {
      this.userModalError = "Nama lengkap, username, dan password wajib diisi.";
      return;
    }
    if (this.newUserForm.password.trim().length < 6) {
      this.userModalError = "Password minimal harus 6 karakter.";
      return;
    }
    try {
      const targetBranch = !this.newUserForm.branchId || this.newUserForm.branchId === "ALL" ? undefined : this.newUserForm.branchId;
      const res = await api.users.create({
        fullName: this.newUserForm.fullName.trim(),
        username: this.newUserForm.username.trim().toLowerCase(),
        email: this.newUserForm.email.trim() || undefined,
        phone: this.newUserForm.phone.trim() || undefined,
        role: this.newUserForm.role,
        password: this.newUserForm.password.trim(),
        branchId: targetBranch
      });
      if (res.success) {
        const branchObj = targetBranch ? this.branches.find((b) => b.id === targetBranch) : null;
        this.users = [
          ...this.users,
          {
            ...res.data,
            branchId: targetBranch || "ALL",
            assignedBranchId: targetBranch || "ALL",
            branchName: branchObj?.name || "Semua Cabang"
          }
        ];
        this.isAddUserModalOpen = false;
        this.newUserForm = {
          fullName: "",
          username: "",
          email: "",
          phone: "",
          role: "CASHIER",
          password: "",
          branchId: "ALL"
        };
        this.flashSuccess("Pengguna baru berhasil ditambahkan");
      }
    } catch (e: any) {
      this.userModalError = e.message || "Gagal menambahkan pengguna baru";
    }
  }

  // Global Save Button Handler
  async handleSaveSettings() {
    if (!networkStore.effectiveOnline && this.activeTab !== "printer") {
      alertStore.warning("Butuh Koneksi Online", "Penyimpanan pengaturan membutuhkan koneksi ke server.");
      return;
    }
    if (this.activeTab === "profil") {
      await this.handleSaveMyProfile();
      return;
    }
    if (this.activeTab === "apotek") {
      if (!this.canEditTenant) {
        alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengubah data profil apotek (settings:tenant:edit).");
        return;
      }
      await this.handleSaveTenant();
      return;
    }
    if (this.activeTab === "cabang" && this.isBranchModalOpen) {
      await this.handleSaveBranch();
      return;
    }
    if (this.activeTab === "printer" && !this.canManageDevices) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengatur konfigurasi printer POS (settings:devices:manage).");
      return;
    }
    this.flashSuccess("Pengaturan berhasil disimpan ke database PostgreSQL!");
  }

  // Printer & Diagnostics Handlers
  async handleTestPrint() {
    if (!this.canManageDevices) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang menguji perangkat printer (settings:devices:manage).");
      return;
    }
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
    if (!networkStore.effectiveOnline) {
      alertStore.warning("Butuh Koneksi Online", "Sinkronisasi ulang katalog cloud membutuhkan koneksi internet.");
      return;
    }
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
    alertStore.toast({
      title: "Sinkronisasi Master",
      message: "Katalog master & snapshot offline berhasil disinkronkan ulang ke IndexedDB lokal!",
      type: "success",
      duration: 3500
    });
  }

  async refreshOfflineDiagnostics() {
    if (typeof window === "undefined") return;
    try {
      const [pCount, bCount, sCount, pendCount] = await Promise.all([
        localDb.products.count().catch(() => 0),
        localDb.batchStocks.count().catch(() => 0),
        localDb.branchStocks.count().catch(() => 0),
        localDb.pendingSales.count().catch(() => 0)
      ]);
      this.offlineDiagnostics.productCount = pCount;
      this.offlineDiagnostics.batchCount = bCount;
      this.offlineDiagnostics.branchStockCount = sCount;
      this.offlineDiagnostics.pendingSaleCount = pendCount;

      if (navigator?.storage?.estimate) {
        const est = await navigator.storage.estimate();
        this.offlineDiagnostics.storageUsedMB = Math.round(((est.usage || 0) / (1024 * 1024)) * 10) / 10;
        this.offlineDiagnostics.storageQuotaGB = Math.round(((est.quota || 0) / (1024 * 1024 * 1024)) * 10) / 10;
      }
      this.offlineDiagnostics.isLoaded = true;
    } catch (err) {
      console.warn("Gagal membaca diagnostik storage lokal:", err);
    }
  }

  // Master Layanan Jasa & Kurir Handlers
  async loadServices() {
    try {
      this.isLoadingServices = true;
      const res = await api.erp.getServices();
      if (res?.success) this.servicesList = res.data || [];
    } catch (e: any) {
      console.warn("Error loading services:", e);
    } finally {
      this.isLoadingServices = false;
    }
  }

  async loadCouriers() {
    try {
      this.isLoadingCouriers = true;
      const res = await api.erp.getCouriers();
      if (res?.success) this.couriersList = res.data || [];
    } catch (e: any) {
      console.warn("Error loading couriers:", e);
    } finally {
      this.isLoadingCouriers = false;
    }
  }

  openNewServiceModal() {
    this.editingService = null;
    this.serviceForm = {
      id: "",
      code: "",
      name: "",
      category: "TINDAKAN",
      tariff: 0,
      description: "",
      isActive: true
    };
    this.showServiceModal = true;
  }

  openEditServiceModal(s: any) {
    this.editingService = s;
    this.serviceForm = {
      id: s.id,
      code: s.code,
      name: s.name,
      category: s.category || "TINDAKAN",
      tariff: s.tariff || 0,
      description: s.description || "",
      isActive: s.isActive !== false
    };
    this.showServiceModal = true;
  }

  async handleSaveService() {
    if (!this.serviceForm.code.trim() || !this.serviceForm.name.trim()) {
      alertStore.warning("Validasi", "Kode dan Nama Layanan wajib diisi.");
      return;
    }
    try {
      const res = await api.erp.saveService(this.serviceForm);
      if (res?.success) {
        alertStore.toast(res.message || "Layanan berhasil disimpan", "success");
        this.showServiceModal = false;
        await this.loadServices();
      } else {
        alertStore.danger("Gagal", res?.error || "Gagal menyimpan layanan");
      }
    } catch (e: any) {
      alertStore.danger("Gagal", e.message);
    }
  }

  async handleDeleteService(s: any) {
    const confirmed = await alertStore.confirm({
      type: "danger",
      title: "Hapus Layanan Klinik",
      message: `Apakah Anda yakin ingin menghapus layanan "${s.name}"?`,
      confirmText: "Ya, Hapus",
      cancelText: "Batal"
    });
    if (!confirmed) return;
    try {
      const res = await api.erp.deleteService(s.id);
      if (res?.success) {
        alertStore.toast("Layanan berhasil dihapus", "success");
        await this.loadServices();
      }
    } catch (e: any) {
      alertStore.danger("Gagal", e.message);
    }
  }

  openNewCourierModal() {
    this.editingCourier = null;
    this.courierForm = {
      id: "",
      code: "",
      name: "",
      defaultFee: 0,
      isActive: true
    };
    this.showCourierModal = true;
  }

  openEditCourierModal(c: any) {
    this.editingCourier = c;
    this.courierForm = {
      id: c.id,
      code: c.code,
      name: c.name,
      defaultFee: c.defaultFee || 0,
      isActive: c.isActive !== false
    };
    this.showCourierModal = true;
  }

  async handleSaveCourier() {
    if (!this.courierForm.code.trim() || !this.courierForm.name.trim()) {
      alertStore.warning("Validasi", "Kode dan Nama Kurir wajib diisi.");
      return;
    }
    try {
      const res = await api.erp.saveCourier(this.courierForm);
      if (res?.success) {
        alertStore.toast(res.message || "Kurir berhasil disimpan", "success");
        this.showCourierModal = false;
        await this.loadCouriers();
      } else {
        alertStore.danger("Gagal", res?.error || "Gagal menyimpan kurir");
      }
    } catch (e: any) {
      alertStore.danger("Gagal", e.message);
    }
  }

  async handleDeleteCourier(c: any) {
    const confirmed = await alertStore.confirm({
      type: "danger",
      title: "Hapus Kurir / Ekspedisi",
      message: `Apakah Anda yakin ingin menghapus kurir/ekspedisi "${c.name}"?`,
      confirmText: "Ya, Hapus",
      cancelText: "Batal"
    });
    if (!confirmed) return;
    try {
      const res = await api.erp.deleteCourier(c.id);
      if (res?.success) {
        alertStore.toast("Kurir berhasil dihapus", "success");
        await this.loadCouriers();
      }
    } catch (e: any) {
      alertStore.danger("Gagal", e.message);
    }
  }
}
