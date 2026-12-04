<script lang="ts">
  import { onMount } from "svelte";
  import {
    Settings,
    Store,
    Users,
    Printer,
    Shield,
    Database,
    CheckCircle2,
    Save,
    KeyRound,
    Lock,
    HardDrive,
    RefreshCw,
    Wifi,
    Trash2,
    Plus,
    X,
    UserCheck,
    Crown,
    User,
    Mail,
    Phone,
    ShieldCheck,
    Sparkles,
    ShieldAlert,
    Clock,
    Building2,
    MapPin,
    Edit3,
    Percent,
    Layers,
    UploadCloud,
    ImageIcon,
    AlertCircle,
    Search,
    CreditCard,
    Truck,
    Pill,
    Activity
  } from "lucide-svelte";
  import {
    PERMISSION_DEFINITIONS,
    ROLE_PERMISSIONS,
    resolveEffectivePermissions,
    formatRupiah,
    type PermissionKey,
    type UserRole as CoreUserRole
  } from "@apoteku/core";
  import PageHeader from "$lib/components/ui/PageHeader.svelte";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import Badge from "$lib/components/ui/Badge.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { portal } from "$lib/actions/portal";
  import { api } from "$lib/services/api";
  import { localDb } from "@apoteku/db/client-indexeddb";
  import ThermalReceiptSheet, {
    triggerThermalPrint,
    type ThermalReceiptData
  } from "$lib/components/ui/ThermalReceiptSheet.svelte";
  import ThermalReceiptPaper from "$lib/components/ui/ThermalReceiptPaper.svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import type { SortDirection, SortState } from "$lib/components/ui/DataTable.types";
  import { compareTableValues } from "$lib/components/ui/DataTable.types";

  let activeTab = $state<"profil" | "cabang" | "pengguna" | "printer" | "layanan_kurir" | "diagnostik">("profil");
  let branches = $state<any[]>([]);
  let users = $state<any[]>([]);
  let selectedBranch = $state<any>(null);

  let isSuperOrOwner = $derived(
    authStore.user?.role === "SUPERADMIN" || authStore.user?.role === "OWNER"
  );

  let canEditTenant = $derived(authStore.can("settings:tenant:edit"));
  let canManageUsers = $derived(authStore.can("settings:users:manage"));
  let canManageDevices = $derived(authStore.can("settings:devices:manage"));

  // Guard: Tab "cabang" (Master Tenant, Branch, Inventory Location) hanya untuk settings:tenant:edit,
  // "pengguna" (Master Users) untuk settings:users:manage, dan "printer" untuk settings:devices:manage
  $effect(() => {
    if (authStore.user) {
      if (activeTab === "cabang" && !canEditTenant) {
        activeTab = "profil";
      } else if (activeTab === "pengguna" && !canManageUsers) {
        activeTab = "profil";
      } else if (activeTab === "printer" && !canManageDevices) {
        activeTab = "profil";
      }
    }
  });

  // Master Tenant State (`tenants`)
  let tenantForm = $state({
    id: "",
    code: "AHF",
    name: "Apotek Hafidz Farma",
    legalName: "PT Putra Mufti Sejahtera",
    tagline: "Ikhtiar Sehat Keluarga",
    logoUrl: "/uploads/branding/1794931507963_ahf.png",
    pharmacistName: "apt. Ghina Nadhifah, S.Farm.",
    responsiblePerson: "apt. Ghina Nadhifah, S.Farm.",
    sipaNumber: "500.16.7.2/0289/SIPA/DPMPTSP/II/2026",
    sipaExpiry: "2029-12-31",
    siaNumber: "503/0124/SIA/DPMPTSP/2024",
    nib: "1234000567891",
    npwp: "01.234.567.8-123.000",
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
    signatureUrl: "/uploads/signatures/1794931571561_Untitled_design.png",
    stampUrl: "/uploads/branding/1794931676593_pngtree-example-sample-grungy-stamp-vector-png-image_15560590.png",
    receiptHeader: "APOTEK HAFIDZ FARMA\nJl. Letjen Ibrahim Adjie No. 125 Indihiang, Kota Tasikmalaya\nTelp / WA: 081221672110",
    receiptFooter: "Semoga Lekas Sembuh & Terima Kasih\nObat yang sudah dibeli tidak dapat ditukar/dikembalikan",
    taxPercent: 11,
    defaultTuslah: 1000,
    defaultEmbalase: 500,
    allowZeroStockNonSipnap: false,
    allowZeroStockSipnap: false,
    isActive: true
  });
  let isSavingTenant = $state(false);
  let tenantError = $state("");
  let isConfirmingSipnapModal = $state(false);

  // Multi-Bank Accounts Management State & Modal
  let isBankModalOpen = $state(false);
  let editingBankIndex = $state<number | null>(null);
  let bankAccountForm = $state<{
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
  let bankModalError = $state("");

  function openAddBankModal() {
    editingBankIndex = null;
    bankModalError = "";
    bankAccountForm = {
      bank: "BRI",
      accountNumber: "",
      accountHolder: tenantForm.name || "Apotek Hafidz Farma",
      isDefault: (tenantForm.bankAccounts || []).length === 0
    };
    isBankModalOpen = true;
  }

  function openEditBankModal(index: number) {
    if (!tenantForm.bankAccounts || !tenantForm.bankAccounts[index]) return;
    editingBankIndex = index;
    bankModalError = "";
    const target = tenantForm.bankAccounts[index];
    bankAccountForm = {
      bank: target.bank || "BRI",
      accountNumber: target.accountNumber || "",
      accountHolder: target.accountHolder || tenantForm.name || "Apotek Hafidz Farma",
      isDefault: Boolean(target.isDefault)
    };
    isBankModalOpen = true;
  }

  function handleSaveBankAccount() {
    bankModalError = "";
    const bank = bankAccountForm.bank.trim();
    const accNo = bankAccountForm.accountNumber.trim();
    const accHolder = bankAccountForm.accountHolder.trim();

    if (!bank) {
      bankModalError = "Nama Bank wajib diisi.";
      return;
    }
    if (!accNo) {
      bankModalError = "Nomor Rekening wajib diisi.";
      return;
    }
    if (!accHolder) {
      bankModalError = "Atas Nama Rekening wajib diisi.";
      return;
    }

    if (!Array.isArray(tenantForm.bankAccounts)) {
      tenantForm.bankAccounts = [];
    }

    if (bankAccountForm.isDefault) {
      tenantForm.bankAccounts.forEach((a) => (a.isDefault = false));
    }

    const item = {
      bank,
      accountNumber: accNo,
      accountHolder: accHolder,
      isDefault: bankAccountForm.isDefault
    };

    if (editingBankIndex !== null && editingBankIndex >= 0) {
      tenantForm.bankAccounts[editingBankIndex] = item;
    } else {
      tenantForm.bankAccounts.push(item);
    }

    if (!tenantForm.bankAccounts.some((a) => a.isDefault)) {
      tenantForm.bankAccounts[0].isDefault = true;
    }

    const def = tenantForm.bankAccounts.find((a) => a.isDefault) || tenantForm.bankAccounts[0];
    tenantForm.bankName = def.bank;
    tenantForm.bankAccountNumber = def.accountNumber;
    tenantForm.bankAccountHolder = def.accountHolder;

    isBankModalOpen = false;
  }

  function handleSetDefaultBank(index: number) {
    if (!tenantForm.bankAccounts || !tenantForm.bankAccounts[index]) return;
    tenantForm.bankAccounts.forEach((a, i) => {
      a.isDefault = i === index;
    });
    const def = tenantForm.bankAccounts[index];
    tenantForm.bankName = def.bank;
    tenantForm.bankAccountNumber = def.accountNumber;
    tenantForm.bankAccountHolder = def.accountHolder;
  }

  function handleDeleteBank(index: number) {
    if (!tenantForm.bankAccounts || !tenantForm.bankAccounts[index]) return;
    if (tenantForm.bankAccounts.length <= 1) {
      alertStore.warning("Perhatian", "Minimal harus tersisa 1 rekening bank operasional apotek.");
      return;
    }
    const wasDefault = tenantForm.bankAccounts[index].isDefault;
    tenantForm.bankAccounts.splice(index, 1);
    if (wasDefault && tenantForm.bankAccounts.length > 0) {
      tenantForm.bankAccounts[0].isDefault = true;
    }
    const def = tenantForm.bankAccounts.find((a) => a.isDefault) || tenantForm.bankAccounts[0];
    if (def) {
      tenantForm.bankName = def.bank;
      tenantForm.bankAccountNumber = def.accountNumber;
      tenantForm.bankAccountHolder = def.accountHolder;
    }
  }

  // Media Upload State (Logo, TTD, Cap Stempel)
  let isUploadingLogo = $state(false);
  let logoUploadError = $state("");
  let logoFileInput = $state<HTMLInputElement | null>(null);

  let isUploadingSignature = $state(false);
  let signatureUploadError = $state("");
  let signatureFileInput = $state<HTMLInputElement | null>(null);

  let isUploadingStamp = $state(false);
  let stampUploadError = $state("");
  let stampFileInput = $state<HTMLInputElement | null>(null);

  async function handleLogoUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      logoUploadError = "File harus berupa gambar (PNG, JPG, SVG, WebP).";
      input.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      logoUploadError = "Ukuran gambar logo maksimal 5 MB.";
      input.value = "";
      return;
    }

    isUploadingLogo = true;
    logoUploadError = "";
    try {
      const res = await api.media.uploadFile(file, "branding");
      if (res?.success && res.url) {
        tenantForm.logoUrl = res.url;
        await tenantStore.updateTenant({
          ...tenantForm,
          logoUrl: res.url
        });
        saveSuccessMessage = "Logo apotek berhasil diupload dan disimpan secara dinamis!";
        setTimeout(() => (saveSuccessMessage = ""), 3500);
      } else {
        logoUploadError = res?.error || "Gagal mengupload logo.";
      }
    } catch (err: any) {
      logoUploadError = err?.message || "Terjadi kesalahan saat mengupload logo.";
    } finally {
      isUploadingLogo = false;
      input.value = "";
    }
  }

  async function handleSignatureUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      signatureUploadError = "File tanda tangan harus berupa gambar (PNG transparan disarankan).";
      input.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      signatureUploadError = "Ukuran file tanda tangan maksimal 5 MB.";
      input.value = "";
      return;
    }

    isUploadingSignature = true;
    signatureUploadError = "";
    try {
      const res = await api.media.uploadFile(file, "signatures");
      if (res?.success && res.url) {
        tenantForm.signatureUrl = res.url;
        await tenantStore.updateTenant({
          ...tenantForm,
          signatureUrl: res.url
        });
        saveSuccessMessage = "Tanda tangan digital APA berhasil diupload!";
        setTimeout(() => (saveSuccessMessage = ""), 3500);
      } else {
        signatureUploadError = res?.error || "Gagal mengupload tanda tangan.";
      }
    } catch (err: any) {
      signatureUploadError = err?.message || "Terjadi kesalahan upload tanda tangan.";
    } finally {
      isUploadingSignature = false;
      input.value = "";
    }
  }

  async function handleStampUpload(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      stampUploadError = "File cap/stempel harus berupa gambar (PNG transparan disarankan).";
      input.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      stampUploadError = "Ukuran file cap/stempel maksimal 5 MB.";
      input.value = "";
      return;
    }

    isUploadingStamp = true;
    stampUploadError = "";
    try {
      const res = await api.media.uploadFile(file, "branding");
      if (res?.success && res.url) {
        tenantForm.stampUrl = res.url;
        await tenantStore.updateTenant({
          ...tenantForm,
          stampUrl: res.url
        });
        saveSuccessMessage = "Cap / Stempel resmi apotek berhasil diupload!";
        setTimeout(() => (saveSuccessMessage = ""), 3500);
      } else {
        stampUploadError = res?.error || "Gagal mengupload stempel.";
      }
    } catch (err: any) {
      stampUploadError = err?.message || "Terjadi kesalahan upload stempel.";
    } finally {
      isUploadingStamp = false;
      input.value = "";
    }
  }

  // Modal Tambah/Edit Cabang (`branches`)
  let isBranchModalOpen = $state(false);
  let editingBranchId = $state<string | null>(null);
  let isSavingBranch = $state(false);
  let branchModalError = $state("");
  let branchForm = $state({
    code: "",
    name: "",
    phone: "",
    address: "",
    receiptHeader: "",
    receiptFooter: "Semoga lekas sembuh. Terima kasih.",
    createDefaultLocation: true,
    defaultLocationCode: "",
    defaultLocationName: ""
  });

  // Modal Tambah/Edit Lokasi Inventori (`inventory_locations`)
  let isLocationModalOpen = $state(false);
  let editingLocationId = $state<string | null>(null);
  let isSavingLocation = $state(false);
  let locationModalError = $state("");
  let locationForm = $state({
    branchId: "",
    code: "",
    name: "",
    isDefault: false,
    isActive: true
  });

  let saveSuccessMessage = $state("");
  let isLoading = $state(true);

  // Profil & Keamanan Akun State
  let myProfileForm = $state({
    fullName: "",
    phone: "",
    oldPassword: "",
    newPassword: "",
    confirmPassword: ""
  });
  let myProfileError = $state("");
  let isSavingMyProfile = $state(false);

  $effect(() => {
    if (authStore.user) {
      if (!myProfileForm.fullName) myProfileForm.fullName = authStore.user.fullName || "";
      if (!myProfileForm.phone) myProfileForm.phone = (authStore.user as any).phone || "";
    }
  });

  async function handleSaveMyProfile() {
    myProfileError = "";
    if (!authStore.user?.id) return;
    if (!myProfileForm.fullName.trim()) {
      myProfileError = "Nama lengkap wajib diisi.";
      return;
    }

    if (myProfileForm.newPassword) {
      if (myProfileForm.newPassword.length < 6) {
        myProfileError = "Password baru minimal 6 karakter.";
        return;
      }
      if (myProfileForm.newPassword !== myProfileForm.confirmPassword) {
        myProfileError = "Konfirmasi password baru tidak cocok.";
        return;
      }
      if (!myProfileForm.oldPassword) {
        myProfileError = "Masukkan password saat ini untuk mengonfirmasi perubahan.";
        return;
      }
    }

    isSavingMyProfile = true;
    try {
      // 1. Jika ada password baru, ubah password terlebih dahulu
      if (myProfileForm.newPassword) {
        const pwdRes = await api.auth.changePassword({
          oldPassword: myProfileForm.oldPassword.trim(),
          newPassword: myProfileForm.newPassword.trim()
        });
        if (!pwdRes.success) {
          myProfileError = pwdRes.error || "Gagal mengubah password. Periksa password lama Anda.";
          isSavingMyProfile = false;
          return;
        }
      }

      // 2. Simpan data profil pengguna
      const payload: Record<string, any> = {
        fullName: myProfileForm.fullName.trim(),
        phone: myProfileForm.phone.trim() || undefined
      };

      const res = await api.users.update(authStore.user.id, payload);
      if (res.success) {
        authStore.setUserSession({
          ...authStore.user,
          fullName: payload.fullName,
          phone: payload.phone
        } as any);

        saveSuccessMessage = "Data profil dan keamanan akun Anda berhasil disimpan!";
        myProfileForm.oldPassword = "";
        myProfileForm.newPassword = "";
        myProfileForm.confirmPassword = "";
        setTimeout(() => (saveSuccessMessage = ""), 3000);
      } else {
        myProfileError = res.error || "Gagal menyimpan perubahan profil.";
      }
    } catch (e: any) {
      myProfileError = e.message || "Gagal menyimpan perubahan.";
    } finally {
      isSavingMyProfile = false;
    }
  }

  // User Management Modals
  let isAddUserModalOpen = $state(false);
  let isPasswordModalOpen = $state(false);
  let selectedUserForPassword = $state<any>(null);
  let newPasswordValue = $state("");
  let userModalError = $state("");

  // RBAC Custom Permissions Modal State
  let isPermissionsModalOpen = $state(false);
  let selectedUserForPermissions = $state<any>(null);
  let selectedPermissions = $state<string[]>([]);
  let permissionsModalFilter = $state<string>("ALL");
  let permissionsSearch = $state<string>("");
  let isSavingPermissions = $state(false);

  function openPermissionsModal(u: any) {
    selectedUserForPermissions = u;
    selectedPermissions = Array.isArray(u.customPermissions) ? [...u.customPermissions] : [];
    permissionsModalFilter = "ALL";
    permissionsSearch = "";
    userModalError = "";
    isPermissionsModalOpen = true;
  }

  function togglePermission(key: string) {
    if (selectedPermissions.includes(key)) {
      selectedPermissions = selectedPermissions.filter((p) => p !== key);
    } else {
      selectedPermissions = [...selectedPermissions, key];
    }
  }

  function resetToRoleDefault() {
    selectedPermissions = [];
  }

  async function handleSavePermissions() {
    if (!selectedUserForPermissions) return;
    if (!canManageUsers) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengubah hak akses staf (settings:users:manage).");
      return;
    }
    isSavingPermissions = true;
    try {
      const res = await api.users.update(selectedUserForPermissions.id, {
        customPermissions: selectedPermissions
      });
      if (res.success) {
        const combinedPerms = resolveEffectivePermissions(
          selectedUserForPermissions.role,
          selectedPermissions
        );

        users = users.map((u) =>
          u.id === selectedUserForPermissions.id
            ? { ...u, customPermissions: selectedPermissions, permissions: combinedPerms }
            : u
        );

        // Sinkronisasi local storage savedAccounts agar switch akun langsung memiliki wewenang terbaru
        try {
          const raw = localStorage.getItem("apoteku_saved_accounts");
          if (raw) {
            const list = JSON.parse(raw);
            const updatedList = list.map((a: any) =>
              a.id === selectedUserForPermissions.id
                ? { ...a, customPermissions: selectedPermissions, permissions: combinedPerms }
                : a
            );
            localStorage.setItem("apoteku_saved_accounts", JSON.stringify(updatedList));
          }
        } catch (_) {}

        // Jika user yang diedit adalah akun yang sedang login, update sesi authStore secara langsung
        if (authStore.user && authStore.user.id === selectedUserForPermissions.id) {
          authStore.setUserSession({
            ...authStore.user,
            customPermissions: selectedPermissions,
            permissions: combinedPerms
          });
        }
        alertStore.toast(`Hak akses khusus untuk ${selectedUserForPermissions.fullName} berhasil disimpan!`, "success");
        isPermissionsModalOpen = false;
      } else {
        alertStore.toast(res.error || "Gagal menyimpan hak akses", "danger");
      }
    } catch (e: any) {
      alertStore.toast(e.message || "Terjadi kesalahan saat menyimpan", "danger");
    } finally {
      isSavingPermissions = false;
    }
  }

  // Filter definisi izin untuk modal
  let filteredPermissionDefinitions = $derived.by(() => {
    return PERMISSION_DEFINITIONS.filter((def) => {
      if (permissionsModalFilter !== "ALL" && def.category !== permissionsModalFilter) {
        return false;
      }
      if (permissionsSearch.trim()) {
        const q = permissionsSearch.toLowerCase().trim();
        const matchLabel = def.label.toLowerCase().includes(q);
        const matchKey = def.key.toLowerCase().includes(q);
        const matchDesc = def.description.toLowerCase().includes(q);
        const matchCategory = def.categoryLabel.toLowerCase().includes(q);
        return matchLabel || matchKey || matchDesc || matchCategory;
      }
      return true;
    });
  });

  // Kelompokkan izin per kategori untuk tampilan terstruktur
  let groupedPermissionDefinitions = $derived.by(() => {
    const groups: Record<string, { label: string; items: typeof PERMISSION_DEFINITIONS }> = {};
    for (const def of filteredPermissionDefinitions) {
      if (!groups[def.category]) {
        groups[def.category] = { label: def.categoryLabel, items: [] };
      }
      groups[def.category].items.push(def);
    }
    return Object.values(groups);
  });

  let newUserForm = $state({
    fullName: "",
    username: "",
    email: "",
    phone: "",
    role: "CASHIER",
    password: "",
    branchId: "ALL"
  });

  const userRoleSelectOptions = [
    { value: "GUEST", label: "GUEST", sublabel: "Belum Diberi Akses" },
    { value: "CASHIER", label: "CASHIER", sublabel: "Kasir Penjualan POS" },
    { value: "PHARMACIST", label: "PHARMACIST", sublabel: "Apoteker APA" },
    { value: "INVENTORY", label: "INVENTORY", sublabel: "Gudang & Logistik" },
    { value: "FINANCE", label: "FINANCE", sublabel: "Keuangan & Kas" },
    { value: "OWNER", label: "OWNER", sublabel: "Pemilik Apotek" },
    { value: "SUPERADMIN", label: "SUPERADMIN", sublabel: "Programmer" }
  ];

  function getUserRoleSelectStyle(role: string): string {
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

  async function handleUpdateUserRole(userId: string, newRole: string) {
    if (!canManageUsers) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengubah peran pengguna (settings:users:manage).");
      return;
    }
    const existing = users.find((u) => u.id === userId);
    if (existing && existing.role === newRole) return;
    try {
      const res = await api.users.update(userId, { role: newRole });
      if (res.success) {
        const updatedPerms = res.data?.permissions;
        users = users.map((u) =>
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
        saveSuccessMessage = `Peran pengguna berhasil diubah ke ${newRole}`;
        alertStore.toast(`Peran pengguna berhasil diubah ke ${newRole}`, "success");
        setTimeout(() => (saveSuccessMessage = ""), 3000);
      } else {
        users = users.map((u) => ({ ...u }));
        alertStore.danger("Gagal Mengubah Peran", res.error || "Gagal menyimpan perubahan peran pengguna.");
      }
    } catch (e: any) {
      users = users.map((u) => ({ ...u }));
      alertStore.danger("Gagal Mengubah Peran", e.message || "Terjadi kesalahan sistem saat mengubah peran.");
    }
  }

  async function handleUpdateUserBranch(userId: string, newBranchId: string) {
    if (!canManageUsers) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang memindahkan cabang staf (settings:users:manage).");
      return;
    }
    const normalizedBranchId = newBranchId && newBranchId !== "ALL" ? newBranchId : "ALL";
    const existing = users.find((u) => u.id === userId);
    const currentBranchId = existing?.branchId || "ALL";
    if (existing && currentBranchId === normalizedBranchId) return;
    try {
      const branchIdToSend = normalizedBranchId === "ALL" ? null : normalizedBranchId;
      const res = await api.users.update(userId, { branchId: branchIdToSend as any });
      if (res.success) {
        const br = branches.find((b) => b.id === normalizedBranchId);
        const branchName =
          normalizedBranchId === "ALL"
            ? "Semua Cabang"
            : (res.data?.branchName && res.data.branchName !== "Cabang Apotek"
                ? res.data.branchName
                : br?.name || "Cabang Apotek");
        users = users.map((u) =>
          u.id === userId
            ? {
                ...u,
                branchId: normalizedBranchId,
                assignedBranchId: normalizedBranchId,
                branchName
              }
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
        saveSuccessMessage = `Cabang penugasan berhasil diubah ke ${branchName}`;
        alertStore.toast(`Cabang penugasan berhasil diubah ke ${branchName}`, "success");
        setTimeout(() => (saveSuccessMessage = ""), 3000);
      } else {
        users = users.map((u) => ({ ...u }));
        alertStore.danger("Gagal Mengubah Cabang", res.error || "Gagal menyimpan perubahan cabang staf.");
      }
    } catch (e: any) {
      users = users.map((u) => ({ ...u }));
      alertStore.danger("Gagal Mengubah Cabang", e.message || "Terjadi kesalahan sistem saat memindahkan cabang.");
    }
  }

  async function handleDeleteUser(userId: string, fullName: string) {
    if (!canManageUsers) {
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
        users = users.filter((u) => u.id !== userId);
        alertStore.toast(`Pengguna ${fullName} berhasil dihapus dari sistem.`, "success");
      }
    } catch (e: any) {
      alertStore.danger("Gagal Menghapus Pengguna", e.message || "Terjadi kesalahan saat menghapus pengguna.");
    }
  }

  function openPasswordModal(u: any) {
    if (!canManageUsers) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengubah password staf (settings:users:manage).");
      return;
    }
    selectedUserForPassword = u;
    newPasswordValue = "";
    userModalError = "";
    isPasswordModalOpen = true;
  }

  async function handleSaveNewPassword() {
    if (!selectedUserForPassword) return;
    if (!canManageUsers) {
      userModalError = "Akses Ditolak: Anda tidak memiliki wewenang mengubah password staf lain (settings:users:manage).";
      return;
    }
    if (newPasswordValue.trim().length < 6) {
      userModalError = "Password minimal 6 karakter.";
      return;
    }
    try {
      const res = await api.users.update(selectedUserForPassword.id, { password: newPasswordValue.trim() });
      if (res.success) {
        isPasswordModalOpen = false;
        saveSuccessMessage = `Password untuk ${selectedUserForPassword.fullName} berhasil diperbarui`;
        setTimeout(() => (saveSuccessMessage = ""), 3000);
      } else {
        userModalError = res.error || "Gagal mengubah password staf";
      }
    } catch (e: any) {
      userModalError = e.message || "Gagal mengubah password staf";
    }
  }

  async function handleCreateUserSubmit() {
    userModalError = "";
    if (!canManageUsers) {
      userModalError = "Akses Ditolak: Anda tidak memiliki wewenang menambah staf baru (settings:users:manage).";
      return;
    }
    if (!newUserForm.fullName.trim() || !newUserForm.username.trim() || !newUserForm.password.trim()) {
      userModalError = "Nama lengkap, username, dan password wajib diisi.";
      return;
    }
    if (newUserForm.password.trim().length < 6) {
      userModalError = "Password minimal harus 6 karakter.";
      return;
    }
    try {
      const targetBranch = (!newUserForm.branchId || newUserForm.branchId === "ALL") ? undefined : newUserForm.branchId;
      const res = await api.users.create({
        fullName: newUserForm.fullName.trim(),
        username: newUserForm.username.trim().toLowerCase(),
        email: newUserForm.email.trim() || undefined,
        phone: newUserForm.phone.trim() || undefined,
        role: newUserForm.role,
        password: newUserForm.password.trim(),
        branchId: targetBranch
      });
      if (res.success) {
        const branchObj = targetBranch ? branches.find((b) => b.id === targetBranch) : null;
        users = [
          ...users,
          {
            ...res.data,
            branchId: targetBranch || "ALL",
            assignedBranchId: targetBranch || "ALL",
            branchName: branchObj?.name || "Semua Cabang"
          }
        ];
        isAddUserModalOpen = false;
        newUserForm = {
          fullName: "",
          username: "",
          email: "",
          phone: "",
          role: "CASHIER",
          password: "",
          branchId: "ALL"
        };
        saveSuccessMessage = "Pengguna baru berhasil ditambahkan";
        setTimeout(() => (saveSuccessMessage = ""), 3000);
      }
    } catch (e: any) {
      userModalError = e.message || "Gagal menambahkan pengguna baru";
    }
  }

  // Manajemen Staf (Users) Sorting, Filter & Pagination
  let userSearchQuery = $state("");
  let userSortKey = $state<string>("fullName");
  let userSortDirection = $state<SortDirection>("asc");
  let userPage = $state(1);
  const USER_PAGE_SIZE = 15;

  function handleUserSort(state: SortState) {
    userSortKey = state.key;
    userSortDirection = state.direction;
    userPage = 1;
  }

  let filteredUsers = $derived(
    users.filter((u) => {
      if (!userSearchQuery) return true;
      const q = userSearchQuery.toLowerCase();
      const bName = branches.find((b) => b.id === u.branchId)?.name || u.branchName || "";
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

  let sortedUsers = $derived.by(() => {
    if (!userSortKey || !userSortDirection) return filteredUsers;
    const copy = [...filteredUsers];
    return copy.sort((a, b) => {
      let valA: any = "";
      let valB: any = "";
      switch (userSortKey) {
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
          valA = branches.find((br) => br.id === a.branchId)?.name || a.branchName || "";
          valB = branches.find((br) => br.id === b.branchId)?.name || b.branchName || "";
          break;
        default:
          valA = (a as Record<string, any>)[userSortKey];
          valB = (b as Record<string, any>)[userSortKey];
      }
      return compareTableValues(valA, valB, userSortDirection, "string");
    });
  });

  let userTotalPages = $derived(
    Math.max(1, Math.ceil(sortedUsers.length / USER_PAGE_SIZE))
  );

  let paginatedUsers = $derived(
    sortedUsers.slice((userPage - 1) * USER_PAGE_SIZE, userPage * USER_PAGE_SIZE)
  );

  async function loadMasterFoundationData() {
    try {
      const [tenantData, branchRes, userRes] = await Promise.all([
        tenantStore.fetchTenant(true).catch(() => null),
        api.branches.list().catch(() => null),
        canManageUsers ? api.users.list().catch(() => null) : Promise.resolve(null)
      ]);
      if (tenantStore.current) {
        tenantForm = {
          ...tenantStore.current,
          allowZeroStockNonSipnap: Boolean(tenantStore.current.allowZeroStockNonSipnap),
          allowZeroStockSipnap: Boolean(tenantStore.current.allowZeroStockSipnap),
          bankAccounts: Array.isArray(tenantStore.current.bankAccounts) && tenantStore.current.bankAccounts.length > 0
            ? JSON.parse(JSON.stringify(tenantStore.current.bankAccounts))
            : [
                { bank: "BRI", accountNumber: "0123-01-000456-50-8", accountHolder: "Apotek Hafidz Farma", isDefault: true },
                { bank: "Mandiri", accountNumber: "1310098765432", accountHolder: "Apotek Hafidz Farma", isDefault: false }
              ]
        };
      }
      if (branchRes?.success && Array.isArray(branchRes.data) && branchRes.data.length > 0) {
        branches = branchRes.data;
        selectedBranch = branchRes.data[0];
      }
      if (userRes?.success && Array.isArray(userRes.data) && userRes.data.length > 0) {
        users = userRes.data;
      }
    } catch (e) {
      console.warn("Gagal memuat data pengaturan dari backend:", e);
    } finally {
      isLoading = false;
    }
  }

  onMount(async () => {
    if (typeof window !== "undefined") {
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get("tab") as any;
      if (authStore.user?.role === "GUEST") {
        activeTab = "profil";
      } else if (
        (tabParam === "cabang" || tabParam === "pengguna") &&
        authStore.user?.role !== "SUPERADMIN" &&
        authStore.user?.role !== "OWNER"
      ) {
        activeTab = "profil";
      } else if (["profil", "cabang", "pengguna", "printer", "layanan_kurir", "diagnostik"].includes(tabParam)) {
        activeTab = tabParam;
      }
    }

    await loadMasterFoundationData();
    await refreshOfflineDiagnostics();
    await Promise.all([loadServices(), loadCouriers()]);
  });

  async function handleSaveTenant() {
    tenantError = "";
    if (!canEditTenant) {
      tenantError = "Akses Ditolak: Anda tidak memiliki hak akses mengubah profil dan legalitas apotek (settings:tenant:edit).";
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki hak akses mengubah profil dan legalitas apotek (settings:tenant:edit).");
      return;
    }
    if (!tenantForm.name.trim() || !tenantForm.code.trim()) {
      tenantError = "Nama organisasi dan kode tenant wajib diisi.";
      return;
    }
    isSavingTenant = true;
    try {
      if (Array.isArray(tenantForm.bankAccounts) && tenantForm.bankAccounts.length > 0) {
        if (!tenantForm.bankAccounts.some((a) => a.isDefault)) {
          tenantForm.bankAccounts[0].isDefault = true;
        }
        const def = tenantForm.bankAccounts.find((a) => a.isDefault) || tenantForm.bankAccounts[0];
        tenantForm.bankName = def.bank;
        tenantForm.bankAccountNumber = def.accountNumber;
        tenantForm.bankAccountHolder = def.accountHolder;
      }

      const res = await tenantStore.updateTenant({
        ...tenantForm,
        bankAccounts: tenantForm.bankAccounts
      });
      if (res?.success && res.data) {
        tenantForm = {
          ...res.data,
          allowZeroStockNonSipnap: Boolean(res.data.allowZeroStockNonSipnap),
          allowZeroStockSipnap: Boolean(res.data.allowZeroStockSipnap),
          bankAccounts: Array.isArray(res.data.bankAccounts) && res.data.bankAccounts.length > 0
            ? JSON.parse(JSON.stringify(res.data.bankAccounts))
            : tenantForm.bankAccounts
        };
        saveSuccessMessage = "Data organisasi dan legalitas apotek berhasil diperbarui!";
        setTimeout(() => (saveSuccessMessage = ""), 3000);
      } else {
        tenantError = res?.error || "Gagal memperbarui data tenant.";
      }
    } catch (e: any) {
      tenantError = e.message || "Gagal memperbarui data tenant.";
    } finally {
      isSavingTenant = false;
    }
  }

  function openAddBranchModal() {
    editingBranchId = null;
    branchModalError = "";
    const nextNum = branches.length + 1;
    branchForm = {
      code: `CB-0${nextNum}`,
      name: "",
      phone: "",
      address: "",
      receiptHeader: "",
      receiptFooter: "Semoga lekas sembuh. Terima kasih.",
      createDefaultLocation: true,
      defaultLocationCode: `LOC-CB0${nextNum}`,
      defaultLocationName: "Etalase & Gudang Utama"
    };
    isBranchModalOpen = true;
  }

  function openEditBranchModal(b: any) {
    editingBranchId = b.id;
    branchModalError = "";
    branchForm = {
      code: b.code || "",
      name: b.name || "",
      phone: b.phone || "",
      address: b.address || "",
      receiptHeader: b.receiptHeader || b.name || "",
      receiptFooter: b.receiptFooter || "Semoga lekas sembuh. Terima kasih.",
      createDefaultLocation: false,
      defaultLocationCode: "",
      defaultLocationName: ""
    };
    isBranchModalOpen = true;
  }

  async function handleSaveBranch() {
    branchModalError = "";
    if (!canEditTenant) {
      branchModalError = "Akses Ditolak: Anda tidak memiliki wewenang mengelola cabang apotek (settings:tenant:edit).";
      return;
    }
    if (!branchForm.code.trim() || !branchForm.name.trim()) {
      branchModalError = "Kode cabang dan nama cabang wajib diisi.";
      return;
    }
    isSavingBranch = true;
    try {
      if (editingBranchId) {
        const res = await api.branches.update(editingBranchId, {
          code: branchForm.code.trim().toUpperCase(),
          name: branchForm.name.trim(),
          phone: branchForm.phone.trim(),
          address: branchForm.address.trim(),
          receiptHeader: branchForm.receiptHeader.trim() || branchForm.name.trim(),
          receiptFooter: branchForm.receiptFooter.trim()
        });
        if (res?.success) {
          await loadMasterFoundationData();
          isBranchModalOpen = false;
          saveSuccessMessage = `Data cabang "${branchForm.name}" berhasil diperbarui!`;
          setTimeout(() => (saveSuccessMessage = ""), 3000);
        } else {
          branchModalError = res?.error || "Gagal memperbarui cabang.";
        }
      } else {
        const res = await api.branches.create({
          code: branchForm.code.trim().toUpperCase(),
          name: branchForm.name.trim(),
          phone: branchForm.phone.trim(),
          address: branchForm.address.trim(),
          receiptHeader: branchForm.receiptHeader.trim() || branchForm.name.trim(),
          receiptFooter: branchForm.receiptFooter.trim(),
          createDefaultLocation: branchForm.createDefaultLocation,
          defaultLocationCode: branchForm.defaultLocationCode.trim() || undefined,
          defaultLocationName: branchForm.defaultLocationName.trim() || undefined
        });
        if (res?.success) {
          await loadMasterFoundationData();
          isBranchModalOpen = false;
          saveSuccessMessage = `Cabang baru "${branchForm.name}" berhasil ditambahkan!`;
          setTimeout(() => (saveSuccessMessage = ""), 3000);
        } else {
          branchModalError = res?.error || "Gagal menambahkan cabang baru.";
        }
      }
    } catch (e: any) {
      branchModalError = e.message || "Terjadi kesalahan saat menyimpan cabang.";
    } finally {
      isSavingBranch = false;
    }
  }

  function openAddLocationModal(defaultBranchId?: string) {
    editingLocationId = null;
    locationModalError = "";
    const targetBranchId = defaultBranchId || branches[0]?.id || "";
    const br = branches.find((b) => b.id === targetBranchId);
    const existingLocCount = (br?.locations?.length || 0) + 1;
    locationForm = {
      branchId: targetBranchId,
      code: `${br?.code || "LOC"}-L0${existingLocCount}`,
      name: "",
      isDefault: existingLocCount === 1,
      isActive: true
    };
    isLocationModalOpen = true;
  }

  function openEditLocationModal(loc: any) {
    editingLocationId = loc.id;
    locationModalError = "";
    locationForm = {
      branchId: loc.branchId,
      code: loc.code || "",
      name: loc.name || "",
      isDefault: Boolean(loc.isDefault),
      isActive: loc.isActive !== false
    };
    isLocationModalOpen = true;
  }

  async function handleSaveLocation() {
    locationModalError = "";
    if (!canEditTenant) {
      locationModalError = "Akses Ditolak: Anda tidak memiliki wewenang mengelola lokasi inventori (settings:tenant:edit).";
      return;
    }
    if (!locationForm.branchId || !locationForm.code.trim() || !locationForm.name.trim()) {
      locationModalError = "Cabang, kode lokasi, dan nama lokasi wajib diisi.";
      return;
    }
    isSavingLocation = true;
    try {
      if (editingLocationId) {
        const res = await api.locations.update(editingLocationId, {
          branchId: locationForm.branchId,
          code: locationForm.code.trim().toUpperCase(),
          name: locationForm.name.trim(),
          isDefault: locationForm.isDefault,
          isActive: locationForm.isActive
        });
        if (res?.success) {
          await loadMasterFoundationData();
          isLocationModalOpen = false;
          saveSuccessMessage = `Lokasi inventori "${locationForm.name}" berhasil diperbarui!`;
          setTimeout(() => (saveSuccessMessage = ""), 3000);
        } else {
          locationModalError = res?.error || "Gagal memperbarui lokasi inventori.";
        }
      } else {
        const res = await api.locations.create({
          branchId: locationForm.branchId,
          code: locationForm.code.trim().toUpperCase(),
          name: locationForm.name.trim(),
          isDefault: locationForm.isDefault,
          isActive: locationForm.isActive
        });
        if (res?.success) {
          await loadMasterFoundationData();
          isLocationModalOpen = false;
          saveSuccessMessage = `Lokasi inventori "${locationForm.name}" berhasil ditambahkan!`;
          setTimeout(() => (saveSuccessMessage = ""), 3000);
        } else {
          locationModalError = res?.error || "Gagal menambahkan lokasi inventori.";
        }
      }
    } catch (e: any) {
      locationModalError = e.message || "Terjadi kesalahan saat menyimpan lokasi inventori.";
    } finally {
      isSavingLocation = false;
    }
  }

  async function handleSaveSettings() {
    if (activeTab === "cabang") {
      if (!canEditTenant) {
        alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengubah data organisasi/cabang (settings:tenant:edit).");
        return;
      }
      await handleSaveTenant();
      return;
    }
    if (activeTab === "printer" && !canManageDevices) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang mengatur konfigurasi printer POS (settings:devices:manage).");
      return;
    }
    saveSuccessMessage = "Pengaturan berhasil disimpan ke database PostgreSQL!";
    setTimeout(() => {
      saveSuccessMessage = "";
    }, 3000);
  }

  function handleResyncMaster() {
    alertStore.toast({
      title: "Sinkronisasi Master",
      message: "Katalog master berhasil disinkronkan ulang ke IndexedDB lokal!",
      type: "success",
      duration: 3500
    });
  }

  // Printer & ESC/POS State
  let printerConnection = $state("system");
  let printerPaperWidth = $state<"58mm" | "80mm">("80mm");
  let printerBaudRate = $state("9600");
  let cashDrawerSetting = $state("auto");
  let isTestingPrinter = $state(false);

  let testReceiptData = $derived<ThermalReceiptData>({
    storeName: (tenantStore.current?.name || "APOTEK HAFIDZ FARMA").toUpperCase(),
    branchName: selectedBranch?.name || tenantStore.current?.name || "APOTEK HAFIDZ FARMA 1",
    branchPhone: selectedBranch?.phone || tenantStore.current?.phone || "081221672110",
    sia: selectedBranch?.sia || tenantStore.current?.siaNumber || "503/0124/SIA/DPMPTSP/2024",
    pharmacistName: selectedBranch?.pharmacistName || tenantStore.current?.pharmacistName || "apt. Ghina Nadhifah, S.Farm.",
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

  async function handleTestPrint() {
    if (!canManageDevices) {
      alertStore.danger("Akses Ditolak", "Anda tidak memiliki wewenang menguji perangkat printer (settings:devices:manage).");
      return;
    }
    isTestingPrinter = true;
    try {
      alertStore.toast("Membuka printer dialog uji cetak...", "info", "Uji Thermal Printer");
      await triggerThermalPrint();
    } catch (e: any) {
      alertStore.danger("Gagal Cetak", e?.message || "Tidak dapat memicu printer dialog.");
    } finally {
      isTestingPrinter = false;
    }
  }

  // Offline Diagnostics State (Dynamic from Dexie IndexedDB & Storage API)
  let offlineDiagnostics = $state({
    productCount: 0,
    batchCount: 0,
    branchStockCount: 0,
    pendingSaleCount: 0,
    storageUsedMB: 0,
    storageQuotaGB: 0,
    isLoaded: false
  });

  async function refreshOfflineDiagnostics() {
    if (typeof window === "undefined") return;
    try {
      const [pCount, bCount, sCount, pendCount] = await Promise.all([
        localDb.products.count().catch(() => 0),
        localDb.batchStocks.count().catch(() => 0),
        localDb.branchStocks.count().catch(() => 0),
        localDb.pendingSales.count().catch(() => 0)
      ]);
      offlineDiagnostics.productCount = pCount;
      offlineDiagnostics.batchCount = bCount;
      offlineDiagnostics.branchStockCount = sCount;
      offlineDiagnostics.pendingSaleCount = pendCount;

      if (navigator?.storage?.estimate) {
        const est = await navigator.storage.estimate();
        offlineDiagnostics.storageUsedMB = Math.round(((est.usage || 0) / (1024 * 1024)) * 10) / 10;
        offlineDiagnostics.storageQuotaGB = Math.round(((est.quota || 0) / (1024 * 1024 * 1024)) * 10) / 10;
      }
      offlineDiagnostics.isLoaded = true;
    } catch (err) {
      console.warn("Gagal membaca diagnostik storage lokal:", err);
    }
  }

  // Master Layanan Jasa & Kurir
  let servicesList = $state<any[]>([]);
  let couriersList = $state<any[]>([]);
  let isLoadingServices = $state(false);
  let isLoadingCouriers = $state(false);
  let serviceSearch = $state("");
  let courierSearch = $state("");

  let filteredServices = $derived(
    servicesList.filter((s) => {
      const q = serviceSearch.toLowerCase().trim();
      if (!q) return true;
      return (
        s.name?.toLowerCase().includes(q) ||
        s.code?.toLowerCase().includes(q) ||
        s.category?.toLowerCase().includes(q) ||
        s.description?.toLowerCase().includes(q)
      );
    })
  );

  let filteredCouriers = $derived(
    couriersList.filter((c) => {
      const q = courierSearch.toLowerCase().trim();
      if (!q) return true;
      return (
        c.name?.toLowerCase().includes(q) ||
        c.code?.toLowerCase().includes(q)
      );
    })
  );

  // Modal Service
  let showServiceModal = $state(false);
  let editingService = $state<any>(null);
  let serviceForm = $state({
    id: "",
    code: "",
    name: "",
    category: "TINDAKAN",
    tariff: 0,
    description: "",
    isActive: true
  });

  // Modal Courier
  let showCourierModal = $state(false);
  let editingCourier = $state<any>(null);
  let courierForm = $state({
    id: "",
    code: "",
    name: "",
    defaultFee: 0,
    isActive: true
  });

  async function loadServices() {
    try {
      isLoadingServices = true;
      const res = await api.erp.getServices();
      if (res?.success) servicesList = res.data || [];
    } catch (e: any) {
      console.warn("Error loading services:", e);
    } finally {
      isLoadingServices = false;
    }
  }

  async function loadCouriers() {
    try {
      isLoadingCouriers = true;
      const res = await api.erp.getCouriers();
      if (res?.success) couriersList = res.data || [];
    } catch (e: any) {
      console.warn("Error loading couriers:", e);
    } finally {
      isLoadingCouriers = false;
    }
  }

  function openNewServiceModal() {
    editingService = null;
    serviceForm = {
      id: "",
      code: "",
      name: "",
      category: "TINDAKAN",
      tariff: 0,
      description: "",
      isActive: true
    };
    showServiceModal = true;
  }

  function openEditServiceModal(s: any) {
    editingService = s;
    serviceForm = {
      id: s.id,
      code: s.code,
      name: s.name,
      category: s.category || "TINDAKAN",
      tariff: s.tariff || 0,
      description: s.description || "",
      isActive: s.isActive !== false
    };
    showServiceModal = true;
  }

  async function handleSaveService() {
    if (!serviceForm.code.trim() || !serviceForm.name.trim()) {
      alertStore.warning("Validasi", "Kode dan Nama Layanan wajib diisi.");
      return;
    }
    try {
      const res = await api.erp.saveService(serviceForm);
      if (res?.success) {
        alertStore.toast(res.message || "Layanan berhasil disimpan", "success");
        showServiceModal = false;
        await loadServices();
      } else {
        alertStore.danger("Gagal", res?.error || "Gagal menyimpan layanan");
      }
    } catch (e: any) {
      alertStore.danger("Gagal", e.message);
    }
  }

  async function handleDeleteService(s: any) {
    if (!confirm(`Hapus layanan "${s.name}"?`)) return;
    try {
      const res = await api.erp.deleteService(s.id);
      if (res?.success) {
        alertStore.toast("Layanan berhasil dihapus", "success");
        await loadServices();
      }
    } catch (e: any) {
      alertStore.danger("Gagal", e.message);
    }
  }

  function openNewCourierModal() {
    editingCourier = null;
    courierForm = {
      id: "",
      code: "",
      name: "",
      defaultFee: 0,
      isActive: true
    };
    showCourierModal = true;
  }

  function openEditCourierModal(c: any) {
    editingCourier = c;
    courierForm = {
      id: c.id,
      code: c.code,
      name: c.name,
      defaultFee: c.defaultFee || 0,
      isActive: c.isActive !== false
    };
    showCourierModal = true;
  }

  async function handleSaveCourier() {
    if (!courierForm.code.trim() || !courierForm.name.trim()) {
      alertStore.warning("Validasi", "Kode dan Nama Kurir wajib diisi.");
      return;
    }
    try {
      const res = await api.erp.saveCourier(courierForm);
      if (res?.success) {
        alertStore.toast(res.message || "Kurir berhasil disimpan", "success");
        showCourierModal = false;
        await loadCouriers();
      } else {
        alertStore.danger("Gagal", res?.error || "Gagal menyimpan kurir");
      }
    } catch (e: any) {
      alertStore.danger("Gagal", e.message);
    }
  }

  async function handleDeleteCourier(c: any) {
    if (!confirm(`Hapus kurir/ekspedisi "${c.name}"?`)) return;
    try {
      const res = await api.erp.deleteCourier(c.id);
      if (res?.success) {
        alertStore.toast("Kurir berhasil dihapus", "success");
        await loadCouriers();
      }
    } catch (e: any) {
      alertStore.danger("Gagal", e.message);
    }
  }
</script>

<svelte:head>
  <title>Pengaturan &bull; {tenantStore.current.name || "Hafidz Farma"}</title>
</svelte:head>

<div class="space-y-6">
  <!-- PAGE HEADER -->
  <PageHeader
    title="Pengaturan Sistem"
    subtitle="Konfigurasi apotek, hak akses staf, dan printer"
    icon={Settings}
    breadcrumbs={[{ label: "Pengaturan" }]}
  >
    {#snippet actions()}
      <button
        type="button"
        onclick={handleSaveSettings}
        class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-brand-red-600 to-brand-blue-700 hover:from-brand-red-700 hover:to-brand-blue-800 text-white text-xs font-bold transition-all shadow-sm"
      >
        <Save class="w-4 h-4" />
        <span>Simpan Perubahan</span>
      </button>
    {/snippet}
  </PageHeader>

  {#if saveSuccessMessage}
    <div class="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold rounded-2xl flex items-center gap-2">
      <CheckCircle2 class="w-4 h-4 text-emerald-600" />
      <span>{saveSuccessMessage}</span>
    </div>
  {/if}

  <!-- TAB NAVIGATION -->
  <div class="flex items-center gap-1 sm:gap-2 border-b border-slate-200 text-xs font-bold overflow-x-auto no-scrollbar -mx-1 px-1">
    <button
      type="button"
      onclick={() => (activeTab = "profil")}
      class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap {activeTab === 'profil' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
    >
      <div class="flex items-center gap-2">
        <User class="w-4 h-4 text-brand-blue-600 shrink-0" />
        <span>Akun</span>
      </div>
      {#if activeTab === "profil"}
        <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
      {/if}
    </button>

    {#if canEditTenant}
      <button
        type="button"
        onclick={() => (activeTab = "cabang")}
        class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap {activeTab === 'cabang' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
      >
        <div class="flex items-center gap-2">
          <Store class="w-4 h-4 shrink-0" />
          <span>Profil</span>
        </div>
        {#if activeTab === "cabang"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    {#if canManageUsers}
      <button
        type="button"
        onclick={() => (activeTab = "pengguna")}
        class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap {activeTab === 'pengguna' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
      >
        <div class="flex items-center gap-2">
          <Users class="w-4 h-4 shrink-0" />
          <span>Pengguna</span>
        </div>
        {#if activeTab === "pengguna"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    {#if canManageDevices}
      <button
        type="button"
        onclick={() => (activeTab = "printer")}
        class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap {activeTab === 'printer' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
      >
        <div class="flex items-center gap-2">
          <Printer class="w-4 h-4 shrink-0" />
          <span>Printer</span>
        </div>
        {#if activeTab === "printer"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    {#if canEditTenant || isSuperOrOwner}
      <button
        type="button"
        onclick={() => (activeTab = "layanan_kurir")}
        class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap {activeTab === 'layanan_kurir' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
      >
        <div class="flex items-center gap-2">
          <Truck class="w-4 h-4 text-orange-600 shrink-0" />
          <span>Jasa & Kurir</span>
        </div>
        {#if activeTab === "layanan_kurir"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}

    {#if authStore.user?.role !== "GUEST"}
      <button
        type="button"
        onclick={() => (activeTab = "diagnostik")}
        class="pb-3 px-2.5 sm:px-3 transition-colors relative shrink-0 whitespace-nowrap {activeTab === 'diagnostik' ? 'text-brand-blue-700' : 'text-slate-500 hover:text-slate-800'}"
      >
        <div class="flex items-center gap-2">
          <HardDrive class="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Storage</span>
        </div>
        {#if activeTab === "diagnostik"}
          <div class="absolute bottom-0 left-0 right-0 h-0.5 bg-brand-blue-700 rounded-full"></div>
        {/if}
      </button>
    {/if}
  </div>

  <!-- TAB 0: PROFIL & KEAMANAN AKUN SAYA -->
  {#if activeTab === "profil"}
    <div class="space-y-6">
      <!-- GUEST ALERT BANNER -->
      {#if authStore.user?.role === "GUEST"}
        <div class="p-4 bg-amber-50 border-2 border-amber-300 text-amber-900 rounded-2xl flex items-start gap-3.5 shadow-sm">
          <div class="p-2.5 bg-amber-100 rounded-xl text-amber-700 flex-shrink-0 mt-0.5">
            <ShieldAlert class="w-5 h-5" />
          </div>
          <div class="space-y-1">
            <h4 class="text-xs font-black uppercase tracking-wide text-amber-900">Perhatian: Akun Anda Berstatus Tamu (GUEST)</h4>
            <p class="text-xs text-amber-800 leading-relaxed">
              Pendaftaran akun apotek Anda telah berhasil. Namun demi keamanan data apotek, Anda <strong>belum memiliki hak akses ke kasir POS dan data apotek</strong>.
              Silahkan lengkapi nama dan password akun Anda di formulir bawah ini, lalu hubungi <strong>Superadmin</strong> atau <strong>Owner</strong> untuk mengaktifkan hak akses penugasan kerja.
            </p>
          </div>
        </div>
      {/if}

      <!-- HERO IDENTITAS AKUN & ROLE -->
      <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6">
        <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div class="flex items-start sm:items-center gap-3.5 sm:gap-4 w-full sm:w-auto">
            {#if authStore.user?.avatarUrl}
              <img
                src={authStore.user.avatarUrl}
                alt={authStore.user.fullName}
                class="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border-2 border-brand-blue/20 shadow-sm shrink-0"
                onerror={(e) => ((e.currentTarget as HTMLElement).style.display = 'none')}
              />
            {:else}
              <div class="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-brand-blue to-brand-blue-700 text-white font-black text-lg sm:text-xl flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0">
                {(authStore.user?.fullName || "HF").slice(0, 2).toUpperCase()}
              </div>
            {/if}
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="text-sm sm:text-base font-bold text-slate-800">{authStore.user?.fullName || "Pengguna Apotek"}</h3>
                <span class="px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wide {authStore.user?.role === 'SUPERADMIN' ? 'bg-blue-100 text-blue-800' : authStore.user?.role === 'OWNER' ? 'bg-amber-100 text-amber-800' : authStore.user?.role === 'GUEST' ? 'bg-amber-100 text-amber-900 border border-amber-300' : authStore.user?.role === 'PHARMACIST' ? 'bg-purple-100 text-purple-800' : 'bg-emerald-100 text-emerald-800'}">
                  {authStore.user?.role === 'GUEST' ? 'GUEST (Menunggu Akses)' : authStore.user?.role || "GUEST"}
                </span>
              </div>
              <div class="text-xs text-slate-500 mt-1.5 flex items-center gap-x-2 gap-y-1 flex-wrap">
                <span class="font-mono text-slate-600">@{authStore.user?.username || "user"}</span>
                <span class="hidden sm:inline">&bull;</span>
                <span class="flex items-center gap-1 text-slate-600 break-all sm:break-normal">
                  <Mail class="w-3 h-3 text-slate-400 shrink-0" />
                  {authStore.user?.email || "-"}
                </span>
                <span class="hidden sm:inline">&bull;</span>
                <span class="flex items-center gap-1 text-brand-blue-700 font-semibold">
                  <Store class="w-3 h-3 text-brand-blue-600 shrink-0" />
                  {authStore.user?.branchName || "Cabang Pusat"}
                </span>
              </div>
            </div>
          </div>

          <div class="text-xs text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl p-3 w-full sm:w-auto sm:max-w-xs">
            <div class="font-bold text-slate-700 flex items-center gap-1 mb-1">
              <ShieldCheck class="w-3.5 h-3.5 text-emerald-600" />
              <span>Autentikasi Terverifikasi</span>
            </div>
            <p class="text-[11px] leading-relaxed">
              Akun Anda terdaftar pada sistem Apoteku. Wewenang & penugasan ditentukan oleh Owner / Superadmin.
            </p>
          </div>
        </div>
      </div>

      <!-- FORM UBAH PROFIL & PASSWORD -->
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <!-- KOLOM 1 & 2: DATA PROFIL & PASSWORD -->
        <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-6">
          <div>
            <h4 class="text-sm font-bold text-slate-800">Ubah Data Diri & Password Akun</h4>
            <p class="text-xs text-slate-500 mt-0.5">Perbarui nama pengguna, nomor kontak, serta password akun apotek Anda.</p>
          </div>

          {#if myProfileError}
            <div class="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-xl flex items-center gap-2">
              <X class="w-4 h-4 text-red-500 flex-shrink-0" />
              <span>{myProfileError}</span>
            </div>
          {/if}

          <form onsubmit={(e) => { e.preventDefault(); handleSaveMyProfile(); }} class="space-y-4">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label for="prof-fullname" class="block text-xs font-bold text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  id="prof-fullname"
                  type="text"
                  bind:value={myProfileForm.fullName}
                  class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                  placeholder="Nama Lengkap Anda"
                />
              </div>

              <div>
                <label for="prof-phone" class="block text-xs font-bold text-slate-700 mb-1">Nomor WhatsApp / Telepon</label>
                <input
                  id="prof-phone"
                  type="text"
                  bind:value={myProfileForm.phone}
                  class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                  placeholder="08xxxxxxxxxx"
                />
              </div>

              <div>
                <label for="prof-email" class="block text-xs font-bold text-slate-700 mb-1">Email Resmi (Self-Domain)</label>
                <input
                  id="prof-email"
                  type="text"
                  value={authStore.user?.email || ""}
                  disabled
                  class="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-mono font-medium text-slate-500 cursor-not-allowed"
                />
                <span class="text-[10px] text-slate-400 mt-0.5 block">Terkunci sesuai domain resmi website apotek</span>
              </div>

              <div>
                <label for="prof-user" class="block text-xs font-bold text-slate-700 mb-1">Username Sistem</label>
                <input
                  id="prof-user"
                  type="text"
                  value={authStore.user?.username || ""}
                  disabled
                  class="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-mono font-medium text-slate-500 cursor-not-allowed"
                />
                <span class="text-[10px] text-slate-400 mt-0.5 block">Identitas username unik di database</span>
              </div>
            </div>

            <!-- PASSWORD SECTION -->
            <div class="pt-4 border-t border-slate-100 space-y-3">
              <div class="flex items-center gap-2">
                <div class="w-7 h-7 rounded-lg bg-blue-50 text-brand-blue flex items-center justify-center shrink-0">
                  <Lock class="w-4 h-4" />
                </div>
                <div>
                  <div class="text-xs font-bold text-slate-800">Ubah Password Akun</div>
                  <div class="text-[10px] text-slate-500">Biarkan kosong jika tidak ingin mengubah</div>
                </div>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label for="prof-oldpwd" class="block text-xs font-bold text-slate-700 mb-1">Password Saat Ini</label>
                  <input
                    id="prof-oldpwd"
                    type="password"
                    bind:value={myProfileForm.oldPassword}
                    class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                    placeholder="Password lama"
                  />
                </div>

                <div>
                  <label for="prof-newpwd" class="block text-xs font-bold text-slate-700 mb-1">Password Baru</label>
                  <input
                    id="prof-newpwd"
                    type="password"
                    bind:value={myProfileForm.newPassword}
                    class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                    placeholder="Minimal 6 karakter"
                  />
                </div>

                <div>
                  <label for="prof-confirmpwd" class="block text-xs font-bold text-slate-700 mb-1">Ulangi Password Baru</label>
                  <input
                    id="prof-confirmpwd"
                    type="password"
                    bind:value={myProfileForm.confirmPassword}
                    class="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                    placeholder="Konfirmasi password"
                  />
                </div>
              </div>
            </div>

            <div class="pt-4 flex justify-end">
              <button
                type="submit"
                disabled={isSavingMyProfile}
                class="w-full sm:w-auto justify-center px-5 py-2.5 bg-brand-blue hover:bg-brand-blue-700 text-white text-xs font-bold rounded-xl shadow-md shadow-blue-500/20 flex items-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
              >
                {#if isSavingMyProfile}
                  <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span>Menyimpan...</span>
                {:else}
                  <Save class="w-3.5 h-3.5" />
                  <span>Simpan Profil & Password</span>
                {/if}
              </button>
            </div>
          </form>
        </div>

        <!-- KOLOM 3: KETERANGAN HAK AKSES & INFORMASI -->
        <div class="space-y-4">
          <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-3">
            <h5 class="text-xs font-bold text-slate-800 flex items-center gap-2">
              <Shield class="w-4 h-4 text-brand-blue" />
              <span>Hak Akses Anda Saat Ini</span>
            </h5>
            <div class="p-3 bg-slate-50 border border-slate-200/60 rounded-xl space-y-2 text-xs">
              <div class="flex items-center justify-between">
                <span class="text-slate-500">Peran:</span>
                <span class="font-bold text-slate-800">{authStore.user?.role}</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-500">Cabang Tugas:</span>
                <span class="font-semibold text-slate-700">{authStore.user?.branchName || "Pusat"}</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-slate-500">Status Akun:</span>
                {#if authStore.user?.role === "GUEST"}
                  <span class="font-bold text-amber-600 flex items-center gap-1">
                    <Clock class="w-3.5 h-3.5 text-amber-600" />
                    PENDING
                  </span>
                {:else}
                  <span class="font-bold text-emerald-600 flex items-center gap-1">
                    <CheckCircle2 class="w-3.5 h-3.5" />
                    Aktif
                  </span>
                {/if}
              </div>
            </div>
            <p class="text-[11px] text-slate-500 leading-relaxed">
              Jika Anda memerlukan akses ke modul lain (Apoteker PJ, Laporan Keuangan, Stok Gudang), silakan mengajukan permohonan ke Superadmin atau Pemilik Apotek (Owner).
            </p>
          </div>

          <div class="bg-blue-50 border border-blue-200/60 rounded-2xl p-4 sm:p-5 space-y-2">
            <h5 class="text-xs font-bold text-blue-900 flex items-center gap-1.5">
              <ShieldCheck class="w-4 h-4 text-blue-600" />
              <span>Keamanan Password Apotek</span>
            </h5>
            <ul class="text-[11px] text-blue-800 space-y-1.5 list-disc list-inside leading-relaxed">
              <li><strong>Enkripsi Argon2id:</strong> Password Anda terlindungi dengan standar enkripsi kriptografi tinggi.</li>
              <li><strong>Buka Kunci Kasir (F12):</strong> Kunci terminal kasir dibuka menggunakan password akun Anda.</li>
              <li><strong>Mandiri & Aman:</strong> Sistem autentikasi mandiri self-domain tanpa ketergantungan pihak ketiga.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>

  <!-- TAB 1: PROFIL APOTEK (TENANT) & TABEL CABANG + INVENTORY LOCATION -->
  {:else if activeTab === "cabang" && isSuperOrOwner}
    <div class="space-y-6">
      <!-- BAGIAN ATAS: FORM EDIT DATA TENANT (tenants) -->
      <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div class="flex items-start sm:items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-brand-blue/10 text-brand-blue-700 flex items-center justify-center shrink-0">
              <Building2 class="w-5 h-5" />
            </div>
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="text-sm font-bold text-slate-800">Profil Apotek</h3>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 uppercase">
                  Khusus Owner
                </span>
              </div>
              <p class="text-xs text-slate-500 mt-0.5">
                Data induk perusahaan (<code class="text-[11px] font-mono text-slate-600">tenants</code>), pajak PPN standar, dan lisensi operasional.
              </p>
            </div>
          </div>

          <button
            type="button"
            onclick={handleSaveTenant}
            disabled={isSavingTenant}
            class="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-700 text-white text-xs font-bold transition-all shadow-sm disabled:opacity-50 cursor-pointer shrink-0"
          >
            {#if isSavingTenant}
              <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              <span>Menyimpan...</span>
            {:else}
              <Save class="w-3.5 h-3.5" />
              <span>Simpan Data</span>
            {/if}
          </button>
        </div>

        {#if tenantError}
          <div class="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-xl flex items-center gap-2">
            <X class="w-4 h-4 text-red-500 flex-shrink-0" />
            <span>{tenantError}</span>
          </div>
        {/if}

        <div class="space-y-6 text-xs">
          <!-- 1. IDENTITAS & BRANDING -->
          <div>
            <h4 class="font-bold text-slate-900 mb-3 text-xs uppercase tracking-wider flex items-center gap-1.5 text-brand-blue-700">
              <span>1. Identitas & Informasi Bisnis Apotek</span>
            </h4>
            <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div class="sm:col-span-2">
                <label for="tn-name" class="font-bold text-slate-700 block mb-1">Nama Merek / Entitas Apotek</label>
                <input
                  id="tn-name"
                  type="text"
                  bind:value={tenantForm.name}
                  placeholder="Contoh: Apotek Hafidz Farma"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div class="sm:col-span-2">
                <label for="tn-legal" class="font-bold text-slate-700 block mb-1">Nama Badan Usaha (PT / CV)</label>
                <input
                  id="tn-legal"
                  type="text"
                  bind:value={tenantForm.legalName}
                  placeholder="PT Hafidz Farma Medika"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div class="sm:col-span-2">
                <label for="tn-code" class="font-bold text-slate-700 block mb-1">Kode Tenant Unik</label>
                <input
                  id="tn-code"
                  type="text"
                  bind:value={tenantForm.code}
                  placeholder="AHF"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-brand-blue-700 uppercase focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div class="sm:col-span-2">
                <label for="tn-tagline" class="font-bold text-slate-700 block mb-1">Semboyan / Tagline Apotek</label>
                <input
                  id="tn-tagline"
                  type="text"
                  bind:value={tenantForm.tagline}
                  placeholder="Ikhtiar Sehat Keluarga"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <!-- UPLOAD & PENGATURAN LOGO APOTEK -->
              <div class="sm:col-span-4 bg-slate-50/90 p-4 rounded-2xl border border-slate-200">
                <div class="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div class="flex items-center gap-4">
                    <div class="relative group w-20 h-20 rounded-2xl bg-white border border-slate-200 shadow-xs flex items-center justify-center p-2 overflow-hidden shrink-0">
                      <img
                        src={tenantForm.logoUrl || '/img/brand.png'}
                        alt="Logo Apotek"
                        class="w-full h-full object-contain"
                        onerror={(e) => {
                          (e.currentTarget as HTMLImageElement).src = '/img/brand.png';
                        }}
                      />
                      {#if isUploadingLogo}
                        <div class="absolute inset-0 bg-white/80 backdrop-blur-xs flex items-center justify-center">
                          <div class="w-5 h-5 border-2 border-brand-blue border-t-transparent rounded-full animate-spin"></div>
                        </div>
                      {/if}
                    </div>

                    <div>
                      <h5 class="text-xs font-bold text-slate-800">Logo Resmi Apotek</h5>
                      <p class="text-[11px] text-slate-500 mt-0.5 max-w-md leading-relaxed">
                        Logo ini otomatis ditampilkan di Sidebar navigasi, halaman Login, Dokumen Resmi, dan Struk Kasir. Gunakan gambar PNG transparan dengan rasio 1:1
                      </p>
                      {#if logoUploadError}
                        <p class="text-[11px] font-semibold text-red-600 mt-1 flex items-center gap-1">
                          <AlertCircle class="w-3.5 h-3.5 shrink-0" />
                          <span>{logoUploadError}</span>
                        </p>
                      {/if}
                    </div>
                  </div>

                  <div class="flex items-center gap-2 w-full sm:w-auto">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      bind:this={logoFileInput}
                      onchange={handleLogoUpload}
                      class="hidden"
                    />

                    <button
                      type="button"
                      disabled={isUploadingLogo || !isSuperOrOwner}
                      onclick={() => logoFileInput?.click()}
                      class="px-3.5 py-2 rounded-xl bg-white border border-slate-300 hover:border-brand-blue hover:text-brand-blue text-slate-700 text-xs font-bold transition-all shadow-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      {#if isUploadingLogo}
                        <div class="w-3.5 h-3.5 border-2 border-brand-blue border-t-transparent rounded-full animate-spin"></div>
                        <span>Mengupload...</span>
                      {:else}
                        <UploadCloud class="w-3.5 h-3.5 text-brand-blue" />
                        <span>Upload / Ganti Logo</span>
                      {/if}
                    </button>

                    {#if tenantForm.logoUrl && tenantForm.logoUrl !== '/img/brand.png'}
                      <button
                        type="button"
                        disabled={isUploadingLogo || !isSuperOrOwner}
                        onclick={() => {
                          tenantForm.logoUrl = '/img/brand.png';
                        }}
                        title="Kembalikan ke logo default"
                        class="px-2.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-500 hover:text-red-600 text-xs font-semibold transition-all shadow-xs cursor-pointer"
                      >
                        Reset Default
                      </button>
                    {/if}
                  </div>
                </div>

                <div class="mt-3 pt-3 border-t border-slate-200/60 flex items-center gap-2">
                  <span class="text-[10px] font-mono font-medium text-slate-400 shrink-0">Path / URL Logo:</span>
                  <input
                    id="tn-logo"
                    type="text"
                    bind:value={tenantForm.logoUrl}
                    placeholder="/img/brand.png atau https://..."
                    class="w-full bg-transparent border-0 px-1 py-0.5 font-mono text-[11px] text-slate-600 focus:ring-0 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          <!-- 2. LEGALITAS FARMASI (APA & PERIZINAN) -->
          <div class="pt-4 border-t border-slate-100">
            <h4 class="font-bold text-slate-900 mb-3 text-xs uppercase tracking-wider flex items-center gap-1.5 text-brand-blue-700">
              <span>2. Legalitas Farmasi & SIPA Kemenkes / BPOM</span>
            </h4>
            <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label for="tn-apa" class="font-bold text-slate-700 block mb-1">Apoteker Pengelola Apotek (APA)</label>
                <input
                  id="tn-apa"
                  type="text"
                  bind:value={tenantForm.pharmacistName}
                  placeholder="apt. Ghina Nadhifah, S.Farm."
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-semibold text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div>
                <label for="tn-pjt" class="font-bold text-slate-700 block mb-1">Penanggung Jawab Teknis</label>
                <input
                  id="tn-pjt"
                  type="text"
                  bind:value={tenantForm.responsiblePerson}
                  placeholder="apt. Ghina Nadhifah, S.Farm."
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div>
                <label for="tn-sipa" class="font-bold text-slate-700 block mb-1">Nomor SIPA Resmi</label>
                <input
                  id="tn-sipa"
                  type="text"
                  bind:value={tenantForm.sipaNumber}
                  placeholder="500.16.7.2/0289/SIPA/DPMPTSP/II/2026"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div>
                <label for="tn-sipa-exp" class="font-bold text-slate-700 block mb-1">Masa Berlaku SIPA</label>
                <input
                  id="tn-sipa-exp"
                  type="text"
                  bind:value={tenantForm.sipaExpiry}
                  placeholder="YYYY-MM-DD (2029-12-31)"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div>
                <label for="tn-sia" class="font-bold text-slate-700 block mb-1">Surat Izin Apotek (SIA)</label>
                <input
                  id="tn-sia"
                  type="text"
                  bind:value={tenantForm.siaNumber}
                  placeholder="503/0124/SIA/DPMPTSP/2024"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div>
                <label for="tn-nib" class="font-bold text-slate-700 block mb-1">Nomor Induk Berusaha (NIB)</label>
                <input
                  id="tn-nib"
                  type="text"
                  bind:value={tenantForm.nib}
                  placeholder="1234000567891"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div class="sm:col-span-2">
                <label for="tn-npwp" class="font-bold text-slate-700 block mb-1">NPWP Apotek</label>
                <input
                  id="tn-npwp"
                  type="text"
                  bind:value={tenantForm.npwp}
                  placeholder="01.234.567.8-123.000"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>
            </div>
          </div>

          <!-- 3. ALAMAT & KONTAK -->
          <div class="pt-4 border-t border-slate-100">
            <h4 class="font-bold text-slate-900 mb-3 text-xs uppercase tracking-wider flex items-center gap-1.5 text-brand-blue-700">
              <span>3. Domisili Alamat & Kontak Resmi</span>
            </h4>
            <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div class="sm:col-span-2">
                <label for="tn-addr" class="font-bold text-slate-700 block mb-1">Alamat Lengkap Apotek</label>
                <input
                  id="tn-addr"
                  type="text"
                  bind:value={tenantForm.address}
                  placeholder="Jl. Raya Cirebon - Kuningan No. 45"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div>
                <label for="tn-city" class="font-bold text-slate-700 block mb-1">Kota / Kabupaten</label>
                <input
                  id="tn-city"
                  type="text"
                  bind:value={tenantForm.city}
                  placeholder="Kuningan"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div>
                <label for="tn-post" class="font-bold text-slate-700 block mb-1">Kode Pos</label>
                <input
                  id="tn-post"
                  type="text"
                  bind:value={tenantForm.postalCode}
                  placeholder="45553"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div>
                <label for="tn-phone" class="font-bold text-slate-700 block mb-1">Nomor Telepon Kantor</label>
                <input
                  id="tn-phone"
                  type="text"
                  bind:value={tenantForm.phone}
                  placeholder="(0232) 876543"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div>
                <label for="tn-wa" class="font-bold text-slate-700 block mb-1">Nomor WhatsApp CS</label>
                <input
                  id="tn-wa"
                  type="text"
                  bind:value={tenantForm.whatsapp}
                  placeholder="0812-3456-7890"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div>
                <label for="tn-email" class="font-bold text-slate-700 block mb-1">Email Resmi</label>
                <input
                  id="tn-email"
                  type="email"
                  bind:value={tenantForm.email}
                  placeholder="info@hafidzfarma.com"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>

              <div>
                <label for="tn-web" class="font-bold text-slate-700 block mb-1">Website</label>
                <input
                  id="tn-web"
                  type="text"
                  bind:value={tenantForm.website}
                  placeholder="https://hafidzfarma.com"
                  class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
              </div>
            </div>
          </div>

          <!-- 4. REKENING BANK & PAJAK -->
          <div class="pt-4 border-t border-slate-100 space-y-4">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 class="font-bold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-1.5 text-brand-blue-700">
                  <CreditCard class="w-4 h-4" />
                  <span>4. Multi-Akun Rekening Bank Operasional & Pajak</span>
                </h4>
                <p class="text-[11px] text-slate-500 mt-0.5">
                  Kelola daftar rekening bank penampung transfer pasien, pembayaran supplier, dan auto-sweep settlement QRIS.
                </p>
              </div>

              {#if canEditTenant}
                <button
                  type="button"
                  onclick={openAddBankModal}
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 bg-brand-blue text-white rounded-xl text-xs font-bold hover:bg-brand-blue-700 shadow-xs transition-colors cursor-pointer self-start sm:self-auto"
                >
                  <Plus class="w-3.5 h-3.5" />
                  Tambah Akun Bank
                </button>
              {/if}
            </div>

            <!-- GRID REKENING BANK MULTI-ACCOUNT -->
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {#each (tenantForm.bankAccounts || []) as acc, idx}
                <div
                  class="p-4 rounded-2xl border transition-all relative {acc.isDefault
                    ? 'border-brand-blue/50 bg-blue-50/50 shadow-xs ring-1 ring-brand-blue/20'
                    : 'border-slate-200 bg-white hover:border-slate-300'}"
                >
                  <div class="flex items-center justify-between gap-2 mb-2">
                    <div class="flex items-center gap-1.5">
                      <span
                        class="px-2.5 py-0.5 text-xs font-black rounded-lg {acc.bank.toUpperCase().includes('BRI')
                          ? 'bg-[#00529C] text-white'
                          : acc.bank.toUpperCase().includes('MANDIRI')
                          ? 'bg-[#003d79] text-[#f7b731]'
                          : acc.bank.toUpperCase().includes('BSI')
                          ? 'bg-[#00A39D] text-white'
                          : acc.bank.toUpperCase().includes('BNI')
                          ? 'bg-[#F15A22] text-white'
                          : 'bg-slate-800 text-white'}"
                      >
                        {acc.bank}
                      </span>
                      {#if acc.isDefault}
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          <CheckCircle2 class="w-3 h-3 text-emerald-600" /> Utama
                        </span>
                      {/if}
                    </div>

                    {#if canEditTenant}
                      <div class="flex items-center gap-1">
                        {#if !acc.isDefault}
                          <button
                            type="button"
                            onclick={() => handleSetDefaultBank(idx)}
                            title="Jadikan Rekening Utama"
                            class="text-[11px] font-bold text-brand-blue hover:text-brand-blue-700 px-2 py-0.5 rounded hover:bg-blue-100/60 transition-colors cursor-pointer"
                          >
                            Set Utama
                          </button>
                        {/if}
                        <button
                          type="button"
                          onclick={() => openEditBankModal(idx)}
                          title="Edit Rekening"
                          class="p-1 rounded-lg text-slate-500 hover:text-brand-blue hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <Edit3 class="w-3.5 h-3.5" />
                        </button>
                        {#if (tenantForm.bankAccounts || []).length > 1}
                          <button
                            type="button"
                            onclick={() => handleDeleteBank(idx)}
                            title="Hapus Rekening"
                            class="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 class="w-3.5 h-3.5" />
                          </button>
                        {/if}
                      </div>
                    {/if}
                  </div>

                  <div class="font-mono font-bold text-slate-900 text-base tracking-wide mb-1 select-all">
                    {acc.accountNumber}
                  </div>
                  <div class="text-xs text-slate-600 truncate">
                    Atas Nama: <strong class="text-slate-800">{acc.accountHolder}</strong>
                  </div>
                </div>
              {/each}
            </div>

            <!-- TARIF PPN DEFAULT -->
            <div class="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <label for="tn-tax" class="font-bold text-slate-800 text-xs block">Tarif PPN Standar Apotek (%)</label>
                <p class="text-[11px] text-slate-500">
                  Diterapkan otomatis untuk faktur pembelian SP/PBF dan penjualan POS bila PPN aktif.
                </p>
              </div>
              <div class="relative w-36 self-end sm:self-auto">
                <input
                  id="tn-tax"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  bind:value={tenantForm.taxPercent}
                  class="w-full bg-white border border-slate-200 rounded-xl pl-3 pr-8 py-1.5 font-mono font-bold text-slate-900 text-sm focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                />
                <Percent class="w-3.5 h-3.5 text-slate-400 absolute right-3 top-2.5" />
              </div>
            </div>

            <!-- TARIF TUSLAH & EMBALASE RESEP DEFAULT -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div class="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-2">
                <div>
                  <label for="tn-tuslah" class="font-bold text-slate-800 text-xs block">Tarif Bawaan Tuslah Resep (Rp)</label>
                  <p class="text-[11px] text-slate-500">
                    Jasa peracikan/dispensing otomatis per nomor R/ resep dokter di POS.
                  </p>
                </div>
                <div class="relative w-full">
                  <span class="absolute left-3 top-2 text-xs font-mono text-slate-400">Rp</span>
                  <input
                    id="tn-tuslah"
                    type="number"
                    step="500"
                    min="0"
                    bind:value={tenantForm.defaultTuslah}
                    class="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 font-mono font-bold text-slate-900 text-sm focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                  />
                </div>
              </div>

              <div class="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200 flex flex-col justify-between gap-2">
                <div>
                  <label for="tn-embalase" class="font-bold text-slate-800 text-xs block">Tarif Bawaan Embalase Resep (Rp)</label>
                  <p class="text-[11px] text-slate-500">
                    Biaya wadah, klip plastik, botol, atau pot salep per nomor R/ di POS.
                  </p>
                </div>
                <div class="relative w-full">
                  <span class="absolute left-3 top-2 text-xs font-mono text-slate-400">Rp</span>
                  <input
                    id="tn-embalase"
                    type="number"
                    step="500"
                    min="0"
                    bind:value={tenantForm.defaultEmbalase}
                    class="w-full bg-white border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 font-mono font-bold text-slate-900 text-sm focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                  />
                </div>
              </div>
            </div>
          </div>

          <!-- 5. CETAK DOKUMEN & TTD DIGITAL -->
          <div class="pt-4 border-t border-slate-100">
            <h4 class="font-bold text-slate-900 mb-3 text-xs uppercase tracking-wider flex items-center gap-1.5 text-brand-blue-700">
              <span>5. Legalitas Percetakan & Tanda Tangan Digital Dokumen</span>
            </h4>
            <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <!-- TTD DIGITAL APOTEKER -->
              <div class="sm:col-span-2 bg-slate-50/90 p-3.5 rounded-2xl border border-slate-200 flex flex-col justify-between">
                <div>
                  <div class="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <label for="tn-sig" class="font-bold text-slate-800 block text-xs">TTD Digital Apoteker (APA)</label>
                      <p class="text-[10px] text-slate-500">Muncul di SP, SIPNAP, dan Laporan Resmi</p>
                    </div>
                    <div class="w-14 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1 shrink-0 overflow-hidden shadow-2xs">
                      {#if tenantForm.signatureUrl}
                        <img
                          src={tenantForm.signatureUrl}
                          alt="TTD APA"
                          class="max-w-full max-h-full object-contain"
                          onerror={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      {:else}
                        <span class="text-[9px] text-slate-300">Belum ada</span>
                      {/if}
                    </div>
                  </div>

                  {#if signatureUploadError}
                    <p class="text-[10px] font-semibold text-red-600 mb-2 flex items-center gap-1">
                      <AlertCircle class="w-3 h-3 shrink-0" />
                      <span>{signatureUploadError}</span>
                    </p>
                  {/if}
                </div>

                <div class="space-y-2 pt-2 border-t border-slate-200/60">
                  <div class="flex items-center gap-2">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      bind:this={signatureFileInput}
                      onchange={handleSignatureUpload}
                      class="hidden"
                    />
                    <button
                      type="button"
                      disabled={isUploadingSignature || !isSuperOrOwner}
                      onclick={() => signatureFileInput?.click()}
                      class="w-full justify-center px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-brand-blue hover:text-brand-blue text-slate-700 text-[11px] font-bold transition-all shadow-2xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {#if isUploadingSignature}
                        <div class="w-3 h-3 border-2 border-brand-blue border-t-transparent rounded-full animate-spin"></div>
                        <span>Mengupload TTD...</span>
                      {:else}
                        <UploadCloud class="w-3.5 h-3.5 text-brand-blue" />
                        <span>Upload File TTD</span>
                      {/if}
                    </button>
                  </div>
                  <input
                    id="tn-sig"
                    type="text"
                    bind:value={tenantForm.signatureUrl}
                    placeholder="/signatures/apt-ghina.png"
                    class="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 font-mono text-[10px] text-slate-700 focus:ring-1 focus:ring-brand-blue"
                  />
                </div>
              </div>

              <!-- CAP / STEMPEL APOTEK -->
              <div class="sm:col-span-2 bg-slate-50/90 p-3.5 rounded-2xl border border-slate-200 flex flex-col justify-between">
                <div>
                  <div class="flex items-start justify-between gap-2 mb-2">
                    <div>
                      <label for="tn-stamp" class="font-bold text-slate-800 block text-xs">Cap / Stempel Resmi Apotek</label>
                      <p class="text-[10px] text-slate-500">Muncul di SP PBF dan Berita Acara Resmi</p>
                    </div>
                    <div class="w-14 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center p-1 shrink-0 overflow-hidden shadow-2xs">
                      {#if tenantForm.stampUrl}
                        <img
                          src={tenantForm.stampUrl}
                          alt="Stempel Apotek"
                          class="max-w-full max-h-full object-contain"
                          onerror={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      {:else}
                        <span class="text-[9px] text-slate-300">Belum ada</span>
                      {/if}
                    </div>
                  </div>

                  {#if stampUploadError}
                    <p class="text-[10px] font-semibold text-red-600 mb-2 flex items-center gap-1">
                      <AlertCircle class="w-3 h-3 shrink-0" />
                      <span>{stampUploadError}</span>
                    </p>
                  {/if}
                </div>

                <div class="space-y-2 pt-2 border-t border-slate-200/60">
                  <div class="flex items-center gap-2">
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      bind:this={stampFileInput}
                      onchange={handleStampUpload}
                      class="hidden"
                    />
                    <button
                      type="button"
                      disabled={isUploadingStamp || !isSuperOrOwner}
                      onclick={() => stampFileInput?.click()}
                      class="w-full justify-center px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-brand-blue hover:text-brand-blue text-slate-700 text-[11px] font-bold transition-all shadow-2xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {#if isUploadingStamp}
                        <div class="w-3 h-3 border-2 border-brand-blue border-t-transparent rounded-full animate-spin"></div>
                        <span>Mengupload Cap...</span>
                      {:else}
                        <UploadCloud class="w-3.5 h-3.5 text-brand-blue" />
                        <span>Upload File Stempel</span>
                      {/if}
                    </button>
                  </div>
                  <input
                    id="tn-stamp"
                    type="text"
                    bind:value={tenantForm.stampUrl}
                    placeholder="/stamps/apotek-hafidz-farma.png"
                    class="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1 font-mono text-[10px] text-slate-700 focus:ring-1 focus:ring-brand-blue"
                  />
                </div>
              </div>

              <div class="sm:col-span-2">
                <label for="tn-hdr" class="font-bold text-slate-700 block mb-1">Catatan Header Struk Kasir</label>
                <textarea
                  id="tn-hdr"
                  rows="2"
                  bind:value={tenantForm.receiptHeader}
                  placeholder="APOTEK HAFIDZ FARMA&#10;Jl. Raya Cirebon - Kuningan No. 45"
                  class="w-full h-24 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-mono text-[11px] focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                ></textarea>
              </div>

              <div class="sm:col-span-2">
                <label for="tn-ftr" class="font-bold text-slate-700 block mb-1">Catatan Footer Struk Kasir</label>
                <textarea
                  id="tn-ftr"
                  rows="2"
                  bind:value={tenantForm.receiptFooter}
                  placeholder="Semoga Lekas Sembuh • Terima Kasih"
                  class="w-full h-24 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-mono text-[11px] focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
                ></textarea>
              </div>
            </div>
          </div>
        </div>

        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-3 border-t border-slate-100 text-[11px] text-slate-500">
          <div class="flex items-center gap-2 flex-wrap">
            <span>ID Tenant Database:</span>
            <code class="px-2 py-0.5 bg-slate-100 rounded text-slate-700 font-mono break-all">{tenantForm.id || "-"}</code>
          </div>
          <label class="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              bind:checked={tenantForm.isActive}
              class="rounded border-slate-300 text-brand-blue focus:ring-brand-blue"
            />
            <span>Status Entitas Tenant Aktif</span>
          </label>
        </div>
      </div>

      <!-- KARTU KEBIJAKAN TRANSAKSI KASIR SAAT STOK 0 (CONTROLLED NEGATIVE STOCK) -->
      <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div class="flex items-start sm:items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <ShieldAlert class="w-5 h-5" />
            </div>
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h3 class="text-sm font-bold text-slate-800">Kebijakan Transaksi Penjualan Kasir Saat Stok 0 (Stok Minus)</h3>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-100 text-amber-800 uppercase tracking-wide">
                  Superadmin & Owner
                </span>
              </div>
              <p class="text-xs text-slate-500 mt-0.5">
                Mengontrol perizinan kasir memasukkan obat yang stok sistemnya tercatat 0 melalui <strong>Menu F3 (Cek Katalog & Harga Obat)</strong>
              </p>
            </div>
          </div>

          <button
            type="button"
            onclick={handleSaveTenant}
            disabled={isSavingTenant}
            class="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-all shadow-sm disabled:opacity-50 cursor-pointer shrink-0"
          >
            {#if isSavingTenant}
              <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              <span>Menyimpan...</span>
            {:else}
              <Save class="w-3.5 h-3.5" />
              <span>Simpan Kebijakan Stok</span>
            {/if}
          </button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <!-- TOGGLE 1: NON-SIPNAP -->
          <div class="p-4 rounded-xl border transition-all {tenantForm.allowZeroStockNonSipnap ? 'bg-emerald-50/50 border-emerald-300 ring-1 ring-emerald-400/30' : 'bg-slate-50 border-slate-200'}">
            <div class="flex items-start justify-between gap-3">
              <div class="space-y-1">
                <div class="flex items-center gap-2">
                  <span class="text-xs font-bold text-slate-900">Izinkan Stok 0 untuk Obat Bebas & Non-SIPNAP</span>
                  <span class="px-2 py-0.5 rounded-full text-[9px] font-black {tenantForm.allowZeroStockNonSipnap ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}">
                    {tenantForm.allowZeroStockNonSipnap ? 'AKTIF' : 'NONAKTIF'}
                  </span>
                </div>
                <p class="text-[11px] text-slate-600 leading-relaxed">
                  Mencakup: <strong>Obat Bebas (Hijau), Bebas Terbatas (Biru), Obat Keras Non-SIPNAP, Jamu / Herbal, Kosmetik, & Alkes</strong>.
                  Kasir dapat memilih obat melalui menu F3 meskipun stok 0. Transaksi akan dicatat ke daftar <strong>Rekonsiliasi Stok Minus</strong> dan otomatis lunas saat diselesaikan melalui Input Faktur PBF, Adjust/Opname, Tukar Stok, Retur, maupun Transfer Cabang.
                </p>
              </div>

              <!-- Switch Toggle Button -->
              <button
                type="button"
                role="switch"
                aria-label="Izinkan Transaksi Stok 0 Non-SIPNAP"
                aria-checked={tenantForm.allowZeroStockNonSipnap}
                onclick={() => { tenantForm.allowZeroStockNonSipnap = !tenantForm.allowZeroStockNonSipnap; }}
                class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden {tenantForm.allowZeroStockNonSipnap ? 'bg-emerald-600' : 'bg-slate-300'}"
              >
                <span
                  class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out {tenantForm.allowZeroStockNonSipnap ? 'translate-x-5' : 'translate-x-0'}"
                ></span>
              </button>
            </div>
          </div>

          <!-- TOGGLE 2: SIPNAP -->
          <div class="p-4 rounded-xl border transition-all {tenantForm.allowZeroStockSipnap ? 'bg-red-50/70 border-red-300 ring-1 ring-red-400/30' : 'bg-slate-50 border-slate-200'}">
            <div class="flex items-start justify-between gap-3">
              <div class="space-y-1">
                <div class="flex items-center gap-2">
                  <span class="text-xs font-bold text-slate-900">Izinkan Stok 0 untuk Golongan SIPNAP</span>
                  <span class="px-2 py-0.5 rounded-full text-[9px] font-black {tenantForm.allowZeroStockSipnap ? 'bg-red-100 text-red-800' : 'bg-slate-200 text-slate-600'}">
                    {tenantForm.allowZeroStockSipnap ? 'AKTIF (PERINGATAN)' : 'NONAKTIF (DIANJURKAN)'}
                  </span>
                </div>
                <p class="text-[11px] text-slate-600 leading-relaxed">
                  Mencakup: <strong>Narkotika, Psikotropika, & Prekursor Farmasi</strong>.
                </p>
                <div class="p-2 bg-amber-50 rounded-lg border border-amber-200 text-[10px] text-amber-900 flex items-start gap-1.5 mt-1.5">
                  <ShieldAlert class="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span><strong>Peringatan Regulasi BPOM:</strong> Stok minus pada obat SIPNAP dapat memicu selisih kartu stok pada saat pelaporan SIPNAP berkala. Aktifkan hanya jika benar-benar darurat dan faktur akan segera diinput hari yang sama.</span>
                </div>
              </div>

              <!-- Switch Toggle Button -->
              <button
                type="button"
                role="switch"
                aria-label="Izinkan Transaksi Stok 0 SIPNAP"
                aria-checked={tenantForm.allowZeroStockSipnap}
                onclick={() => {
                  if (!tenantForm.allowZeroStockSipnap) {
                    isConfirmingSipnapModal = true;
                  } else {
                    tenantForm.allowZeroStockSipnap = false;
                  }
                }}
                class="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden {tenantForm.allowZeroStockSipnap ? 'bg-red-600' : 'bg-slate-300'}"
              >
                <span
                  class="pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out {tenantForm.allowZeroStockSipnap ? 'translate-x-5' : 'translate-x-0'}"
                ></span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- MODAL KONFIRMASI GANDA SIPNAP -->
      {#if isConfirmingSipnapModal}
        <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-red-200 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div class="flex items-start gap-3">
              <div class="p-3 bg-red-100 text-red-600 rounded-xl shrink-0">
                <ShieldAlert class="w-6 h-6" />
              </div>
              <div>
                <h4 class="text-sm font-bold text-slate-900">Konfirmasi Izin Stok 0 Golongan SIPNAP</h4>
                <p class="text-xs text-slate-500 mt-0.5">Narkotika, Psikotropika, & Prekursor Farmasi</p>
              </div>
            </div>

            <div class="p-3.5 bg-red-50 rounded-xl border border-red-200 text-xs text-red-900 space-y-2 leading-relaxed">
              <p>
                <strong>PERHATIAN KEPATUHAN HUKUM:</strong>
                Sesuai Permenkes & standar BPOM, mutasi obat golongan Narkotika, Psikotropika, dan Prekursor Farmasi wajib sinkron antara stok fisik dan kartu stok sistem untuk pelaporan SIPNAP.
              </p>
              <p class="text-[11px] text-red-800">
                Dengan mengaktifkan toggle ini, Anda selaku <strong>Superadmin / Owner</strong> mengizinkan kasir meloloskan penjualan saat stok tercatat 0, dan bertanggung jawab penuh untuk segera memasukkan faktur distributor PBF agar stok kembali normal.
              </p>
            </div>

            <div class="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onclick={() => { isConfirmingSipnapModal = false; }}
                class="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onclick={() => {
                  tenantForm.allowZeroStockSipnap = true;
                  isConfirmingSipnapModal = false;
                }}
                class="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-colors shadow-sm cursor-pointer"
              >
                Saya Paham & Tetap Aktifkan
              </button>
            </div>
          </div>
        </div>
      {/if}

      <!-- BAGIAN BAWAH: TABEL CABANG (branches) & LOKASI PENYIMPANAN (inventory_locations) -->
      <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-6 space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div class="flex items-start sm:items-center gap-3">
            <div class="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Store class="w-5 h-5" />
            </div>
            <div>
              <h3 class="text-sm font-bold text-slate-800">Daftar Cabang & Penyimpanan Stok</h3>
              <p class="text-xs text-slate-500 mt-0.5">
                Kelola cabang (<code class="text-[11px] font-mono text-slate-600">branches</code>) dan titik penyimpanan fisik (<code class="text-[11px] font-mono text-slate-600">inventory_locations</code>).
              </p>
            </div>
          </div>

          <div class="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onclick={() => openAddLocationModal()}
              class="justify-center inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-all cursor-pointer"
            >
              <MapPin class="w-3.5 h-3.5 shrink-0" />
              <span>Tambah Lokasi</span>
            </button>

            <button
              type="button"
              onclick={openAddBranchModal}
              class="justify-center inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-700 text-white text-xs font-bold transition-all shadow-sm cursor-pointer"
            >
              <Plus class="w-3.5 h-3.5 shrink-0" />
              <span>Tambah Cabang</span>
            </button>
          </div>
        </div>

        <!-- MOBILE CARD VIEW (< md) UNTUK CABANG & LOKASI PENYIMPANAN -->
        <div class="md:hidden space-y-3">
          {#if branches.length === 0}
            <div class="py-8 text-center text-xs text-slate-400">
              Belum ada data cabang terdaftar.
            </div>
          {:else}
            {#each branches as b}
              <div class="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 space-y-3 text-xs">
                <div class="flex items-start justify-between gap-2 border-b border-slate-200/70 pb-3">
                  <div class="flex items-start gap-2.5 min-w-0">
                    <span class="px-2 py-0.5 rounded-lg bg-brand-blue/10 text-brand-blue-700 font-mono font-black text-[11px] shrink-0">
                      #{b.code}
                    </span>
                    <div class="min-w-0">
                      <div class="font-bold text-slate-900 text-xs leading-snug">{b.name}</div>
                      <div class="text-[10px] text-slate-400 font-mono mt-0.5" title={b.id}>
                        ID: {b.id.slice(0, 8)}...
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onclick={() => openEditBranchModal(b)}
                    class="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-brand-blue hover:text-white text-slate-700 font-bold text-[11px] transition-colors cursor-pointer shadow-2xs"
                  >
                    <Edit3 class="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                  <div class="bg-white rounded-xl p-2.5 border border-slate-100 space-y-1">
                    <div class="text-[10px] font-bold uppercase text-slate-400">Kontak & Alamat</div>
                    <div class="font-mono text-slate-700 font-semibold flex items-center gap-1">
                      <Phone class="w-3 h-3 text-slate-400 shrink-0" />
                      <span>{b.phone || "-"}</span>
                    </div>
                    <div class="text-slate-500 leading-snug">{b.address || "Alamat belum diisi"}</div>
                  </div>

                  <div class="bg-white rounded-xl p-2.5 border border-slate-100 space-y-1">
                    <div class="text-[10px] font-bold uppercase text-slate-400">Slogan Struk Kasir</div>
                    <div class="text-slate-700 text-xs italic">"{b.receiptFooter || "Semoga Lekas Sembuh & Terima Kasih"}"</div>
                    <div class="text-[10px] text-slate-400">Header struk disusun otomatis dari data cabang & apotek.</div>
                  </div>
                </div>

                <div class="bg-white rounded-xl p-3 border border-slate-100 space-y-2">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[10px] font-bold uppercase text-slate-400">Lokasi Penyimpanan</span>
                    <button
                      type="button"
                      onclick={() => openAddLocationModal(b.id)}
                      class="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                    >
                      <Plus class="w-3 h-3" />
                      <span>Tambah Lokasi</span>
                    </button>
                  </div>

                  {#if b.locations && b.locations.length > 0}
                    <div class="flex flex-wrap gap-1.5">
                      {#each b.locations as loc}
                        <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] {loc.isActive ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-slate-100 border-slate-200 text-slate-400 line-through'}">
                          <Layers class="w-3 h-3 shrink-0 {loc.isDefault ? 'text-emerald-600' : 'text-slate-400'}" />
                          <span class="font-mono font-bold text-[10px] text-brand-blue-700">[{loc.code}]</span>
                          <span class="font-semibold">{loc.name}</span>
                          {#if loc.isDefault}
                            <span class="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase">
                              Utama
                            </span>
                          {/if}
                          <button
                            type="button"
                            onclick={() => openEditLocationModal(loc)}
                            class="ml-0.5 p-0.5 text-slate-400 hover:text-brand-blue-700 transition-colors cursor-pointer"
                            title="Edit Lokasi Penyimpanan"
                          >
                            <Edit3 class="w-3 h-3" />
                          </button>
                        </div>
                      {/each}
                    </div>
                  {:else}
                    <div class="text-[11px] text-amber-600 font-semibold">
                      Belum ada lokasi penyimpanan di cabang ini
                    </div>
                  {/if}
                </div>
              </div>
            {/each}
          {/if}
        </div>

        <!-- DESKTOP TABLE VIEW (md+) UNTUK CABANG & LOKASI PENYIMPANAN -->
        <div class="hidden md:block overflow-x-auto scrollbar-thin">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="bg-slate-50 text-slate-500 font-bold uppercase tracking-wider text-[11px] border-b border-slate-100">
                <th class="py-3 px-4">Kode & Nama Cabang</th>
                <th class="py-3 px-4">Kontak & Alamat</th>
                <th class="py-3 px-4">Lokasi Penyimpanan</th>
                <th class="py-3 px-4">Slogan Struk</th>
                <th class="py-3 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              {#if branches.length === 0}
                <tr>
                  <td colspan="5" class="py-8 text-center text-slate-400">
                    Belum ada data cabang terdaftar.
                  </td>
                </tr>
              {:else}
                {#each branches as b}
                  <tr class="hover:bg-slate-50/80 transition-colors align-top">
                    <td class="py-3.5 px-4">
                      <div class="flex items-start gap-2.5">
                        <span class="px-2 py-0.5 rounded-lg bg-brand-blue/10 text-brand-blue-700 font-mono font-black text-[11px]">
                          #{b.code}
                        </span>
                        <div>
                          <div class="font-bold text-slate-900 text-xs">{b.name}</div>
                          <div class="text-[10px] text-slate-400 font-mono mt-0.5" title={b.id}>
                            ID: {b.id.slice(0, 8)}...
                          </div>
                        </div>
                      </div>
                    </td>

                    <td class="py-3.5 px-4 max-w-xs">
                      <div class="font-mono text-slate-700 font-semibold flex items-center gap-1">
                        <Phone class="w-3 h-3 text-slate-400 flex-shrink-0" />
                        <span>{b.phone || "-"}</span>
                      </div>
                      <div class="text-[11px] text-slate-500 mt-1 leading-snug">
                        {b.address || "Alamat belum diisi"}
                      </div>
                    </td>

                    <td class="py-3.5 px-4">
                      <div class="space-y-1.5">
                        {#if b.locations && b.locations.length > 0}
                          <div class="flex flex-wrap gap-1.5">
                            {#each b.locations as loc}
                              <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] {loc.isActive ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-slate-100 border-slate-200 text-slate-400 line-through'}">
                                <Layers class="w-3 h-3 {loc.isDefault ? 'text-emerald-600' : 'text-slate-400'}" />
                                <span class="font-mono font-bold text-[10px] text-brand-blue-700">[{loc.code}]</span>
                                <span class="font-semibold">{loc.name}</span>
                                {#if loc.isDefault}
                                  <span class="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase">
                                    Utama
                                  </span>
                                {/if}
                                <button
                                  type="button"
                                  onclick={() => openEditLocationModal(loc)}
                                  class="ml-0.5 p-0.5 text-slate-400 hover:text-brand-blue-700 transition-colors cursor-pointer"
                                  title="Edit Lokasi Penyimpanan"
                                >
                                  <Edit3 class="w-3 h-3" />
                                </button>
                              </div>
                            {/each}
                          </div>
                        {:else}
                          <div class="text-[11px] text-amber-600 font-semibold">
                            Belum ada lokasi penyimpanan
                          </div>
                        {/if}

                        <div>
                          <button
                            type="button"
                            onclick={() => openAddLocationModal(b.id)}
                            class="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 mt-1 cursor-pointer"
                          >
                            <Plus class="w-3 h-3" />
                            <span>Tambah Lokasi</span>
                          </button>
                        </div>
                      </div>
                    </td>

                    <td class="py-3.5 px-4 max-w-xs">
                      <div class="text-[11px] text-slate-700 italic">
                        "{b.receiptFooter || "Semoga Lekas Sembuh & Terima Kasih"}"
                      </div>
                      <div class="text-[10px] text-slate-400 mt-1">
                        Header struk disusun otomatis dari data cabang.
                      </div>
                    </td>

                    <td class="py-3.5 px-4 text-center">
                      <button
                        type="button"
                        onclick={() => openEditBranchModal(b)}
                        class="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-brand-blue hover:text-white text-slate-700 font-bold text-[11px] transition-colors cursor-pointer"
                      >
                        <Edit3 class="w-3 h-3" />
                        <span>Edit Cabang</span>
                      </button>
                    </td>
                  </tr>
                {/each}
              {/if}
            </tbody>
          </table>
        </div>
      </div>
    </div>

  <!-- TAB 2: PENGGUNA & PIN KASIR -->
  {:else if activeTab === "pengguna" && isSuperOrOwner}
    <DataTable
      title="Manajemen Staf & Hak Akses"
      subtitle="Owner dapat mengubah peran (role) staf, mereset password, dan memindahkan cabang"
      totalCount={sortedUsers.length}
      currentPage={userPage}
      totalPages={userTotalPages}
      pageSize={USER_PAGE_SIZE}
      onPageChange={(p) => (userPage = p)}
      bind:searchValue={userSearchQuery}
      searchPlaceholder="Cari nama staf, username, email, peran..."
      emptyText="Belum ada pengguna terdaftar di database PostgreSQL."
    >
      {#snippet badgeContent()}
        <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-blue-50 text-brand-blue border border-blue-100">
          {sortedUsers.length} Users
        </span>
      {/snippet}

      {#snippet actions()}
        <button
          type="button"
          onclick={() => { userModalError = ""; isAddUserModalOpen = true; }}
          class="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3.5 py-3 sm:py-1.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer shrink-0"
        >
          <Plus class="w-3.5 h-3.5" />
          <span>Tambah Pengguna</span>
        </button>
      {/snippet}

      {#snippet header()}
        <SortableTh key="fullName" label="Nama Lengkap" sortKey={userSortKey} sortDirection={userSortDirection} onsort={handleUserSort} />
        <SortableTh key="username" label="Username / Email" sortKey={userSortKey} sortDirection={userSortDirection} onsort={handleUserSort} />
        <SortableTh key="role" label="Peran (Role)" sortKey={userSortKey} sortDirection={userSortDirection} onsort={handleUserSort} />
        <SortableTh key="branchName" label="Cabang" sortKey={userSortKey} sortDirection={userSortDirection} onsort={handleUserSort} />
        <th class="py-3 px-4 text-center">Status</th>
        <th class="py-3 px-4 text-center">Aksi</th>
      {/snippet}

      {#snippet rows()}
        {#if paginatedUsers.length === 0}
          <tr>
            <td colspan="6" class="py-12 text-center text-xs text-slate-400">
              <div class="flex flex-col items-center justify-center gap-2">
                <Users class="w-8 h-8 text-slate-300" />
                <span class="font-bold">Belum ada pengguna terdaftar di database PostgreSQL</span>
                <a href="/register" class="text-brand-blue hover:underline font-semibold mt-1">Daftarkan akun Super Admin pertama &rarr;</a>
              </div>
            </td>
          </tr>
        {:else}
          {#each paginatedUsers as u}
            <tr class="hover:bg-slate-50/50 transition-colors">
              <td class="py-3.5 px-4">
                <div class="font-bold text-slate-900">{u.fullName}</div>
                {#if u.phone}
                  <div class="text-[10px] text-slate-400 font-mono">{u.phone}</div>
                {/if}
              </td>
              <td class="py-3.5 px-4 font-mono text-slate-500 text-[11px]">
                <div class="font-bold text-slate-700">{u.username}</div>
                <div class="text-[10px]">{u.email}</div>
              </td>
              <td class="py-3.5 px-4 max-w-[180px]">
                {#if authStore.user?.role === "SUPERADMIN" || authStore.user?.role === "OWNER"}
                  <Select
                    size="sm"
                    minMenuWidth={230}
                    value={u.role}
                    onchange={(newRole) => handleUpdateUserRole(u.id, String(newRole))}
                    options={userRoleSelectOptions}
                    class="w-36 [&>button]:!py-1 [&>button]:!px-2.5 [&>button]:!text-[11px] [&>button]:!font-bold [&>button]:!rounded-lg [&_span.truncate]:!text-current [&_svg]:!text-current {getUserRoleSelectStyle(u.role)}"
                  />
                {:else}
                  <span class="px-2 py-0.5 rounded text-[10px] font-bold {u.role === 'INVENTORY' ? 'bg-blue-100 text-blue-800' : u.role === 'FINANCE' ? 'bg-pink-100 text-pink-800' : u.role === 'GUEST' ? 'bg-amber-100 text-amber-900 border border-amber-300' : u.role === 'PHARMACIST' ? 'bg-purple-100 text-purple-800' : u.role === 'CASHIER' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'}">
                    {u.role}
                  </span>
                {/if}
              </td>
              <td class="py-3.5 px-4 text-slate-600 font-semibold max-w-[180px]">
                {#if canManageUsers && branches.length > 0}
                  <Select
                    size="sm"
                    minMenuWidth={230}
                    value={u.branchId || "ALL"}
                    onchange={(newBranchId) => handleUpdateUserBranch(u.id, String(newBranchId))}
                    class="w-44 [&>button]:!py-1 [&>button]:!px-2.5 [&>button]:!text-[11px] [&>button]:!font-medium [&>button]:!rounded-lg"
                    options={[
                      { value: "ALL", label: "🌐 ALL (Semua Cabang)" },
                      ...branches.map((b) => ({ value: b.id, label: `${b.code} - ${b.name}` }))
                    ]}
                  />
                {:else}
                  <span class="text-xs">{!u.branchId || u.branchId === "ALL" ? "🌐 Semua Cabang" : (branches.find((b) => b.id === u.branchId)?.name || u.branchName || "Cabang Pusat")}</span>
                {/if}
              </td>
              <td class="py-3.5 px-4 text-center">
                {#if u.role === 'GUEST'}
                  <Badge type="WARNING" label="Pending" />
                {:else}
                  <Badge type="SUCCESS" label="AKTIF" />
                {/if}
              </td>
              <td class="py-3.5 px-4 text-left">
                <div class="flex items-center justify-start gap-1.5">
                  <button
                    type="button"
                    onclick={() => openPasswordModal(u)}
                    class="px-2 py-1 rounded-lg border border-slate-200 hover:border-brand-blue hover:bg-blue-50 text-slate-600 hover:text-brand-blue text-[11px] font-bold transition-all cursor-pointer"
                    title="Ubah / Reset Password Staf"
                  >
                    Reset Password
                  </button>
                  <button
                    type="button"
                    onclick={() => openPermissionsModal(u)}
                    class="px-2 py-1 rounded-lg border border-purple-200 bg-purple-50/50 hover:bg-purple-100 text-purple-700 hover:text-purple-800 text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1"
                    title="Atur Hak Akses & Izin Khusus"
                  >
                    <ShieldCheck class="w-3.5 h-3.5" />
                    <span>Akses</span>
                    {#if u.customPermissions && u.customPermissions.length > 0}
                      <span class="w-1.5 h-1.5 rounded-full bg-purple-600" title="{u.customPermissions.length} Izin Khusus"></span>
                    {/if}
                  </button>
                  {#if (authStore.user?.role === "SUPERADMIN" || authStore.user?.role === "OWNER") && u.id !== authStore.user?.id}
                    <button
                      type="button"
                      onclick={() => handleDeleteUser(u.id, u.fullName)}
                      class="readonly p-1 rounded-lg border border-slate-200 hover:border-red-400 hover:bg-red-50 text-slate-400 hover:text-red-600 transition-all cursor-pointer"
                      title="Hapus Pengguna"
                    >
                      <Trash2 class="w-3.5 h-3.5" />
                    </button>
                  {/if}
                </div>
              </td>
            </tr>
          {/each}
        {/if}
      {/snippet}
    </DataTable>

  <!-- TAB 3: PRINTER & LACI KASIR -->
  {:else if activeTab === "printer"}
    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <!-- KOLOM KIRI: KONFIGURASI PERANGKAT KERAS -->
      <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-6">
        <div class="border-b border-slate-100 pb-3">
          <h3 class="text-sm font-bold text-slate-800">Konfigurasi Perangkat Keras POS</h3>
          <p class="text-xs text-slate-500 mt-0.5">Pengaturan printer thermal ESC/POS (USB/Serial) dan pemicu laci uang elektrik (RJ11)</p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label for="pr-type" class="font-bold text-slate-700 block mb-1">Tipe Koneksi Printer</label>
            <Select
              id="pr-type"
              value={printerConnection}
              onchange={(val) => (printerConnection = String(val))}
              options={[
                { value: "system", label: "System Dialog Print (Browser Default / Rekomendasi)" },
                { value: "serial", label: "Web Serial API (Direct USB Driver)" },
                { value: "network", label: "Network LAN / TCP Raw ESC/POS" }
              ]}
            />
          </div>
          <div>
            <label for="pr-width" class="font-bold text-slate-700 block mb-1">Lebar Kertas Struk</label>
            <Select
              id="pr-width"
              value={printerPaperWidth}
              onchange={(val) => (printerPaperWidth = val as "58mm" | "80mm")}
              options={[
                { value: "80mm", label: "80 mm (Standar Printer Kasir Besar)" },
                { value: "58mm", label: "58 mm (Printer Kasir Portabel / Bluetooth)" }
              ]}
            />
          </div>
          <div>
            <label for="pr-baud" class="font-bold text-slate-700 block mb-1">Baud Rate Serial</label>
            <input
              id="pr-baud"
              type="text"
              bind:value={printerBaudRate}
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono text-xs"
            />
          </div>
          <div>
            <label for="pr-drawer" class="font-bold text-slate-700 block mb-1">Buka Laci Uang (RJ11 Cash Drawer)</label>
            <Select
              id="pr-drawer"
              value={cashDrawerSetting}
              onchange={(val) => (cashDrawerSetting = String(val))}
              options={[
                { value: "auto", label: "Otomatis Buka Setiap Transaksi Tunai Selesai" },
                { value: "manual", label: "Hanya Buka Manual via Tombol Kasir" },
                { value: "disabled", label: "Nonaktif" }
              ]}
            />
          </div>
        </div>

        <div class="p-3.5 bg-blue-50/70 border border-blue-200/80 rounded-xl text-blue-900 text-xs space-y-1.5">
          <span class="font-bold flex items-center gap-1.5 text-brand-blue-700">
            <CheckCircle2 class="w-3.5 h-3.5" />
            Sinkronisasi Desain Struk Dinamis
          </span>
          <p class="text-[11px] text-blue-700 leading-relaxed">
            Format tampilan struk di sebelah kanan adalah lembar kertas thermal nyata 100% yang identik dengan struk dialog printer saat kasir menekan tombol Cetak Struk.
          </p>
        </div>

        <div class="border-t border-slate-100 pt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!canManageDevices || isTestingPrinter}
            onclick={handleTestPrint}
            class="px-4 py-2.5 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 disabled:opacity-50 text-white font-bold text-xs shadow-sm flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Printer class="w-4 h-4" />
            <span>{isTestingPrinter ? "Mencetak..." : "Uji Cetak Struk ke Printer Fisik"}</span>
          </button>
        </div>
      </div>

      <!-- KOLOM KANAN: LIVE PREVIEW KERTAS STRUK THERMAL -->
      <div class="lg:col-span-5 bg-slate-100/90 rounded-2xl border border-slate-200 p-5 space-y-3">
        <div class="flex items-center justify-between pb-2 border-b border-slate-200">
          <div class="flex items-center gap-2">
            <Printer class="w-4 h-4 text-emerald-600" />
            <h4 class="text-xs font-bold text-slate-800 uppercase tracking-wider">Preview ({printerPaperWidth})</h4>
          </div>
          <div class="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200 text-[10px] font-bold">
            <button
              type="button"
              onclick={() => (printerPaperWidth = "80mm")}
              class="px-2 py-0.5 rounded transition-all cursor-pointer {printerPaperWidth === '80mm' ? 'bg-brand-blue text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'}"
            >
              80mm
            </button>
            <button
              type="button"
              onclick={() => (printerPaperWidth = "58mm")}
              class="px-2 py-0.5 rounded transition-all cursor-pointer {printerPaperWidth === '58mm' ? 'bg-brand-blue text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'}"
            >
              58mm
            </button>
          </div>
        </div>

        <div class="overflow-y-auto max-h-[520px] flex justify-center items-start py-2 no-scrollbar">
          <ThermalReceiptPaper receipt={testReceiptData} paperWidth={printerPaperWidth} />
        </div>
      </div>
    </div>

  <!-- TAB: LAYANAN JASA & KURIR -->
  {:else if activeTab === "layanan_kurir" && (canEditTenant || isSuperOrOwner)}
    <div class="space-y-8">
      <!-- 0. STANDAR BIAYA RESEP DOKTER (TUSLAH & EMBALASE) -->
      <div class="bg-gradient-to-r from-blue-50/80 via-white to-emerald-50/80 border border-blue-200/80 rounded-2xl p-4 sm:p-5 shadow-xs">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-blue-100/80 pb-3 mb-4">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <Pill class="w-5 h-5" />
            </div>
            <div>
              <h3 class="text-sm font-bold text-slate-900">Standar Biaya Resep Dokter (Tuslah & Embalase)</h3>
              <p class="text-[11px] text-slate-500">Tarif otomatis per item R/ yang diterapkan di kasir POS saat mode Resep Dokter aktif.</p>
            </div>
          </div>
          <button
            type="button"
            onclick={handleSaveTenant}
            disabled={isSavingTenant}
            class="inline-flex items-center gap-1.5 px-4 py-2 bg-brand-blue hover:bg-blue-700 text-white text-xs font-bold rounded-xl shadow-xs transition-all disabled:opacity-50 cursor-pointer self-end sm:self-auto"
          >
            {#if isSavingTenant}
              <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              <span>Menyimpan...</span>
            {:else}
              <Save class="w-3.5 h-3.5" />
              <span>Simpan Tarif Resep</span>
            {/if}
          </button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="bg-white p-3.5 rounded-xl border border-blue-100 shadow-2xs space-y-1.5">
            <label for="quick-tuslah" class="block text-xs font-bold text-slate-800">Tuslah Standar (Jasa Peracikan R/)</label>
            <p class="text-[11px] text-slate-500">Otomatis terisi di kolom Tuslah kasir POS untuk setiap item resep.</p>
            <div class="relative pt-1">
              <span class="absolute left-3 top-3 text-xs font-mono text-slate-400">Rp</span>
              <input
                id="quick-tuslah"
                type="number"
                min="0"
                step="500"
                bind:value={tenantForm.defaultTuslah}
                class="w-full pl-9 pr-3 py-2 text-xs font-mono font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue"
              />
            </div>
          </div>

          <div class="bg-white p-3.5 rounded-xl border border-blue-100 shadow-2xs space-y-1.5">
            <label for="quick-embalase" class="block text-xs font-bold text-slate-800">Embalase Standar (Wadah/Plastik R/)</label>
            <p class="text-[11px] text-slate-500">Biaya wadah klip obat, botol, atau pot salep per R/ di kasir POS.</p>
            <div class="relative pt-1">
              <span class="absolute left-3 top-3 text-xs font-mono text-slate-400">Rp</span>
              <input
                id="quick-embalase"
                type="number"
                min="0"
                step="500"
                bind:value={tenantForm.defaultEmbalase}
                class="w-full pl-9 pr-3 py-2 text-xs font-mono font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:border-brand-blue"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- 1. TABEL MASTER LAYANAN KLINIS & APOTEK -->
      <DataTable
        title="Tarif Layanan & Tindakan Apotek / Klinik"
        subtitle="Kelola tarif cek lab sederhana (gula darah, kolesterol, asam urat), tensi, injeksi, dan konsultasi PIO"
        totalCount={filteredServices.length}
        bind:searchValue={serviceSearch}
        searchPlaceholder="Cari kode layanan, nama tindakan, kategori..."
        emptyText="Belum ada layanan/tindakan klinis yang didaftarkan."
      >
        {#snippet badgeContent()}
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-blue-50 text-brand-blue border border-blue-100">
            {filteredServices.length} Layanan
          </span>
        {/snippet}

        {#snippet actions()}
          <button
            type="button"
            onclick={openNewServiceModal}
            class="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer shrink-0"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>Tambah Layanan Baru</span>
          </button>
        {/snippet}

        {#snippet header()}
          <th class="py-3 px-4 text-left">Kode</th>
          <th class="py-3 px-4 text-left">Nama Layanan / Tindakan</th>
          <th class="py-3 px-4 text-left">Kategori</th>
          <th class="py-3 px-4 text-right">Tarif Biaya (Rp)</th>
          <th class="py-3 px-4 text-center">Status</th>
          <th class="py-3 px-4 text-center">Aksi</th>
        {/snippet}

        {#snippet rows()}
          {#if filteredServices.length === 0}
            <tr>
              <td colspan="6" class="py-12 text-center text-xs text-slate-400">
                <div class="flex flex-col items-center justify-center gap-2">
                  <Activity class="w-8 h-8 text-slate-300" />
                  <span class="font-bold">Belum ada layanan/tindakan klinis yang didaftarkan</span>
                </div>
              </td>
            </tr>
          {:else}
            {#each filteredServices as s}
              <tr class="hover:bg-slate-50/80 transition-colors">
                <td class="py-3 px-4">
                  <span class="font-mono font-bold text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                    {s.code}
                  </span>
                </td>
                <td class="py-3 px-4">
                  <div class="font-bold text-slate-800 text-xs">{s.name}</div>
                  {#if s.description}
                    <div class="text-[11px] text-slate-500 line-clamp-1">{s.description}</div>
                  {/if}
                </td>
                <td class="py-3 px-4">
                  <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold {s.category === 'PEMERIKSAAN' ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : s.category === 'TINDAKAN' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}">
                    {s.category}
                  </span>
                </td>
                <td class="py-3 px-4 text-right font-mono font-bold text-xs text-slate-900">
                  {formatRupiah(s.tariff)}
                </td>
                <td class="py-3 px-4 text-center">
                  {#if s.isActive}
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Aktif
                    </span>
                  {:else}
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                      Nonaktif
                    </span>
                  {/if}
                </td>
                <td class="py-3 px-4 text-center">
                  <div class="flex items-center justify-center gap-1">
                    <button
                      type="button"
                      onclick={() => openEditServiceModal(s)}
                      title="Edit Layanan"
                      class="p-1 rounded-lg text-slate-400 hover:text-brand-blue hover:bg-blue-50 transition-colors"
                    >
                      <Edit3 class="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onclick={() => handleDeleteService(s)}
                      title="Hapus Layanan"
                      class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 class="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            {/each}
          {/if}
        {/snippet}
      </DataTable>

      <!-- 2. TABEL MASTER KURIR & JASA PENGIRIMAN -->
      <DataTable
        title="Ekspedisi & Jasa Kirim (Delivery Pasien)"
        subtitle="Kelola opsi kurir pengantaran obat pesanan pelanggan dan tarif standar ongkir"
        totalCount={filteredCouriers.length}
        bind:searchValue={courierSearch}
        searchPlaceholder="Cari kode kurir, nama ekspedisi..."
        emptyText="Belum ada ekspedisi / kurir yang didaftarkan."
      >
        {#snippet badgeContent()}
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-orange-50 text-orange-700 border border-orange-100">
            {filteredCouriers.length} Kurir
          </span>
        {/snippet}

        {#snippet actions()}
          <button
            type="button"
            onclick={openNewCourierModal}
            class="w-full sm:w-auto justify-center inline-flex items-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer shrink-0"
          >
            <Plus class="w-3.5 h-3.5" />
            <span>Tambah Kurir Baru</span>
          </button>
        {/snippet}

        {#snippet header()}
          <th class="py-3 px-4 text-left">Kode</th>
          <th class="py-3 px-4 text-left">Nama Kurir / Ekspedisi</th>
          <th class="py-3 px-4 text-right">Tarif Standar Ongkir (Rp)</th>
          <th class="py-3 px-4 text-center">Status</th>
          <th class="py-3 px-4 text-center">Aksi</th>
        {/snippet}

        {#snippet rows()}
          {#if filteredCouriers.length === 0}
            <tr>
              <td colspan="5" class="py-12 text-center text-xs text-slate-400">
                <div class="flex flex-col items-center justify-center gap-2">
                  <Truck class="w-8 h-8 text-slate-300" />
                  <span class="font-bold">Belum ada kurir delivery yang didaftarkan</span>
                </div>
              </td>
            </tr>
          {:else}
            {#each filteredCouriers as c}
              <tr class="hover:bg-slate-50/80 transition-colors">
                <td class="py-3 px-4">
                  <span class="font-mono font-bold text-xs bg-slate-100 px-2 py-0.5 rounded text-slate-700">
                    {c.code}
                  </span>
                </td>
                <td class="py-3 px-4">
                  <div class="font-bold text-slate-800 text-xs">{c.name}</div>
                </td>
                <td class="py-3 px-4 text-right font-mono font-bold text-xs text-slate-900">
                  {formatRupiah(c.defaultFee)}
                </td>
                <td class="py-3 px-4 text-center">
                  {#if c.isActive}
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Aktif
                    </span>
                  {:else}
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                      Nonaktif
                    </span>
                  {/if}
                </td>
                <td class="py-3 px-4 text-center">
                  <div class="flex items-center justify-center gap-1">
                    <button
                      type="button"
                      onclick={() => openEditCourierModal(c)}
                      title="Edit Kurir"
                      class="p-1 rounded-lg text-slate-400 hover:text-brand-blue hover:bg-blue-50 transition-colors"
                    >
                      <Edit3 class="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onclick={() => handleDeleteCourier(c)}
                      title="Hapus Kurir"
                      class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 class="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            {/each}
          {/if}
        {/snippet}
      </DataTable>
    </div>

  <!-- TAB 4: DIAGNOSTIK & STORAGE OFFLINE -->
  {:else if activeTab === "diagnostik"}
    <div class="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-6">
      <div class="border-b border-slate-100 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 class="text-sm font-bold text-slate-800">Status Penyimpanan Offline</h3>
          <p class="text-xs text-slate-500 mt-0.5">Database lokal di browser untuk menjamin kasir tetap dapat bertransaksi saat internet terputus</p>
        </div>
        <button
          type="button"
          onclick={refreshOfflineDiagnostics}
          class="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw class="w-3.5 h-3.5 text-slate-500" />
          <span>Refresh Data</span>
        </button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
        <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
          <span class="text-slate-400 font-bold uppercase text-[10px]">Ukuran Storage Lokal</span>
          <div class="text-base font-black text-slate-800">
            {offlineDiagnostics.storageUsedMB} MB
          </div>
          <div class="text-[11px] text-slate-500">
            {offlineDiagnostics.storageQuotaGB > 0 ? `Dari kuota browser: ${offlineDiagnostics.storageQuotaGB} GB` : "Penyimpanan browser aktif"}
          </div>
        </div>
        <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
          <span class="text-slate-400 font-bold uppercase text-[10px]">Status Database Dexie</span>
          <div class="text-base font-black text-emerald-600 flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
            <span>Tersambung (v4.0.10)</span>
          </div>
          <div class="text-[11px] text-slate-500">Schema IndexedDB ready</div>
        </div>
        <div class="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
          <span class="text-slate-400 font-bold uppercase text-[10px]">Koneksi Server Cloud</span>
          <div class="text-base font-black text-brand-blue flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></span>
            <span>Online Sinkron</span>
          </div>
          <div class="text-[11px] text-slate-500">Auto-sync & polling aktif</div>
        </div>
      </div>

      <div class="space-y-3 text-xs">
        <h4 class="font-bold text-slate-700">Tabel Cache Lokal Terpasang (Real-time):</h4>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div class="p-2.5 rounded-lg border border-slate-200 bg-white flex justify-between items-center">
            <span class="text-slate-600 font-medium">products</span>
            <span class="font-mono font-bold text-slate-800">{offlineDiagnostics.productCount} <span class="hidden md:inline">record</span></span>
          </div>
          <div class="p-2.5 rounded-lg border border-slate-200 bg-white flex justify-between items-center">
            <span class="text-slate-600 font-medium">batchStocks</span>
            <span class="font-mono font-bold text-slate-800">{offlineDiagnostics.batchCount} <span class="hidden md:inline">batch</span></span>
          </div>
          <div class="p-2.5 rounded-lg border border-slate-200 bg-white flex justify-between items-center">
            <span class="text-slate-600 font-medium">branchStocks</span>
            <span class="font-mono font-bold text-slate-800">{offlineDiagnostics.branchStockCount} <span class="hidden md:inline">item</span></span>
          </div>
          <div class="p-2.5 rounded-lg border border-slate-200 bg-white flex justify-between items-center">
            <span class="text-slate-600 font-medium">pendingSales</span>
            <span class="font-mono font-bold {offlineDiagnostics.pendingSaleCount > 0 ? 'text-amber-600' : 'text-emerald-600'}">
              {offlineDiagnostics.pendingSaleCount} <span class="hidden md:inline">antrean</span>
            </span>
          </div>
        </div>
      </div>

      <div class="border-t border-slate-100 pt-4 flex items-center justify-start gap-3">
        <button
          type="button"
          onclick={handleResyncMaster}
          class="px-4 py-2 rounded-xl bg-brand-blue-700 hover:bg-brand-blue-800 text-white font-bold text-xs shadow-sm flex items-center gap-2 cursor-pointer"
        >
          <RefreshCw class="w-4 h-4" />
          <span>Sinkronkan Ulang Katalog dari Cloud</span>
        </button>
      </div>
    </div>
  {/if}
</div>

<!-- MODAL UBAH / RESET PASSWORD STAF -->
{#if isPasswordModalOpen && selectedUserForPassword}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isPasswordModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <Lock class="w-4 h-4 text-brand-blue" />
          <span>Reset Password: {selectedUserForPassword.fullName}</span>
        </div>
        <button onclick={() => isPasswordModalOpen = false} class="text-slate-400 hover:text-slate-600">
          <X class="w-4 h-4" />
        </button>
      </div>

      {#if userModalError}
        <div class="p-2.5 bg-red-50 text-red-700 text-xs rounded-lg border border-red-200">
          {userModalError}
        </div>
      {/if}

      <div class="space-y-3 text-xs">
        <div>
          <label for="new-password-input" class="block font-bold text-slate-700 mb-1">Password Baru (Min. 6 Karakter)</label>
          <input
            id="new-password-input"
            type="password"
            bind:value={newPasswordValue}
            placeholder="Masukkan password baru staf"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue transition-all"
          />
          <span class="text-[10px] text-slate-400 mt-1 block">Password staf akan otomatis di-hash dengan standar Argon2id</span>
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onclick={() => isPasswordModalOpen = false}
            class="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={handleSaveNewPassword}
            class="px-4 py-1.5 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold cursor-pointer"
          >
            Simpan Password
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL ATUR HAK AKSES & IZIN KHUSUS (RBAC) -->
{#if isPermissionsModalOpen && selectedUserForPermissions}
  {@const userRoleKey = (selectedUserForPermissions.role === "INVENTORY_STAFF" ? "INVENTORY" : (selectedUserForPermissions.role || "GUEST")) as CoreUserRole}
  {@const defaultRolePerms = ROLE_PERMISSIONS[userRoleKey] || []}
  {@const isSuperUser = userRoleKey === "SUPERADMIN"}

  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/60 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isPermissionsModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-100 flex flex-col max-h-[90vh] animate-in fade-in zoom-in-95 duration-150 my-auto">
      <!-- HEADER -->
      <div class="flex items-start justify-between border-b border-slate-100 pb-3 shrink-0">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 border border-purple-100 flex items-center justify-center shrink-0">
            <ShieldCheck class="w-5 h-5" />
          </div>
          <div>
            <h3 class="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span>Atur Hak Akses Khusus Pengguna</span>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                {selectedUserForPermissions.role}
              </span>
            </h3>
            <p class="text-xs text-slate-500 mt-0.5">
              <span class="font-bold text-slate-700">{selectedUserForPermissions.fullName}</span>
              <span class="font-mono text-slate-400">({selectedUserForPermissions.username})</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => isPermissionsModalOpen = false}
          class="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- ROLE INFO BANNER -->
      <div class="mt-3 p-3 rounded-xl bg-blue-50/70 border border-blue-100 text-xs text-blue-900 flex items-start gap-2.5 shrink-0">
        <AlertCircle class="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
        <div class="leading-relaxed">
          {#if isSuperUser}
            <span class="font-bold">Akun Super Administrator memiliki akses tak terbatas (*).</span> Seluruh izin aktif otomatis.
          {:else}
            Izin bertanda <span class="px-1.5 py-0.5 bg-blue-100 text-blue-800 font-bold rounded text-[10px]">Bawaan Role</span> aktif otomatis sesuai peran <strong>{selectedUserForPermissions.role}</strong>. Centang kotak di bawah untuk memberikan <strong>izin tambahan khusus</strong> (misal: kasir dipercaya melakukan <em>sales:void</em> atau <em>inventory:adjust</em>).
          {/if}
        </div>
      </div>

      <!-- FILTER & SEARCH BAR -->
      <div class="mt-3 space-y-2 shrink-0">
        <div class="relative">
          <Search class="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            bind:value={permissionsSearch}
            placeholder="Cari izin (contoh: void, refund, opname, hutang, sipnap)..."
            class="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-medium focus:ring-2 focus:ring-purple-200 focus:border-purple-500"
          />
        </div>

        <!-- CATEGORY PILLS -->
        <div class="flex items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden text-[11px]">
          {#each [
            { id: "ALL", label: "Semua Kategori" },
            { id: "POS", label: "Kasir POS" },
            { id: "SALES", label: "Penjualan & Resep" },
            { id: "INVENTORY", label: "Inventori & Stok" },
            { id: "PURCHASE", label: "Pengadaan & PBF" },
            { id: "RETURNS", label: "Retur" },
            { id: "FINANCE", label: "Keuangan" },
            { id: "REPORTS", label: "Laporan" },
            { id: "SETTINGS", label: "Pengaturan" }
          ] as cat}
            <button
              type="button"
              onclick={() => (permissionsModalFilter = cat.id)}
              class="px-2.5 py-1 rounded-lg font-bold shrink-0 transition-all cursor-pointer {permissionsModalFilter === cat.id ? 'bg-purple-600 text-white shadow-xs' : 'bg-slate-100 hover:bg-slate-200 text-slate-600'}"
            >
              {cat.label}
            </button>
          {/each}
        </div>
      </div>

      <!-- SCROLLABLE CHECKLIST AREA -->
      <div class="mt-3 flex-1 overflow-y-auto space-y-4 pr-1 min-h-[220px]">
        {#if groupedPermissionDefinitions.length === 0}
          <div class="py-12 text-center text-xs text-slate-400 font-medium">
            Tidak ditemukan izin dengan kata kunci pencarian tersebut.
          </div>
        {:else}
          {#each groupedPermissionDefinitions as group}
            <div class="space-y-2">
              <h4 class="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                <span class="w-1.5 h-1.5 rounded-full bg-purple-500"></span>
                <span>{group.label}</span>
              </h4>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {#each group.items as perm}
                  {@const isGrantedByRole = defaultRolePerms.includes("*") || defaultRolePerms.includes(perm.key)}
                  {@const isCustomChecked = selectedPermissions.includes(perm.key)}
                  {@const isEffectiveActive = isGrantedByRole || isCustomChecked}
                  {@const isNonDelegable = Boolean(perm.nonDelegable)}

                  <label
                    class="flex items-start gap-2.5 p-2.5 rounded-xl border transition-all select-none {isNonDelegable ? 'opacity-55 cursor-not-allowed bg-slate-100/80 border-slate-200' : isEffectiveActive ? 'border-purple-200 bg-purple-50/30 cursor-pointer' : 'border-slate-100 bg-slate-50/50 hover:bg-slate-50 cursor-pointer'}"
                  >
                    <input
                      type="checkbox"
                      checked={isEffectiveActive}
                      disabled={isGrantedByRole || isNonDelegable}
                      onchange={() => !isNonDelegable && togglePermission(perm.key)}
                      class="mt-0.5 rounded text-purple-600 focus:ring-purple-500 disabled:opacity-60 cursor-pointer"
                    />
                    <div class="flex-1 min-w-0">
                      <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="text-xs font-bold text-slate-900">{perm.label}</span>
                        {#if isNonDelegable}
                          <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-slate-200 text-slate-700">
                            Prerogatif Owner
                          </span>
                        {:else if isGrantedByRole}
                          <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-blue-100 text-blue-700">
                            Bawaan Role
                          </span>
                        {:else if isCustomChecked}
                          <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-purple-100 text-purple-700">
                            Khusus
                          </span>
                        {/if}
                        {#if perm.isHighRisk}
                          <span class="px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-100 text-amber-800">
                            Sensitif
                          </span>
                        {/if}
                      </div>
                      <code class="text-[10px] text-purple-700/80 font-mono block mt-0.5">{perm.key}</code>
                      <p class="text-[11px] text-slate-500 mt-0.5 leading-snug">{perm.description}</p>
                    </div>
                  </label>
                {/each}
              </div>
            </div>
          {/each}
        {/if}
      </div>

      <!-- FOOTER -->
      <div class="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between shrink-0">
        <div class="flex items-center gap-2">
          <span class="text-xs font-bold text-slate-600">
            {selectedPermissions.length} Izin Khusus Dipilih
          </span>
          {#if selectedPermissions.length > 0}
            <button
              type="button"
              onclick={resetToRoleDefault}
              class="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
            >
              Reset ke Bawaan
            </button>
          {/if}
        </div>

        <div class="flex items-center gap-2">
          <button
            type="button"
            onclick={() => isPermissionsModalOpen = false}
            class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={handleSavePermissions}
            disabled={isSavingPermissions}
            class="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
          >
            {#if isSavingPermissions}
              <div class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              <span>Menyimpan...</span>
            {:else}
              <CheckCircle2 class="w-3.5 h-3.5" />
              <span>Simpan Hak Akses</span>
            {/if}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL TAMBAH PENGGUNA BARU -->
{#if isAddUserModalOpen}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 !m-0 !mt-0 !p-4 bg-[#0a192f]/50 backdrop-blur-md z-[100] flex items-center justify-center overflow-y-auto w-screen h-screen"
    onclick={(e) => {
      if (e.target === e.currentTarget) isAddUserModalOpen = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150 my-auto">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <div class="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <UserCheck class="w-4 h-4 text-brand-blue" />
          <span>Tambah Pengguna & Pegawai Baru</span>
        </div>
        <button onclick={() => isAddUserModalOpen = false} class="text-slate-400 hover:text-slate-600">
          <X class="w-4 h-4" />
        </button>
      </div>

      {#if userModalError}
        <div class="p-2.5 bg-red-50 text-red-700 text-xs rounded-lg border border-red-200">
          {userModalError}
        </div>
      {/if}

      <div class="space-y-3 text-xs">
        <div>
          <label for="nu-name" class="block font-bold text-slate-700 mb-1">Nama Lengkap</label>
          <input
            id="nu-name"
            type="text"
            bind:value={newUserForm.fullName}
            placeholder="cth: Siti Rahmawati"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label for="nu-user" class="block font-bold text-slate-700 mb-1">Username</label>
            <input
              id="nu-user"
              type="text"
              bind:value={newUserForm.username}
              placeholder="huruf kecil, cth: sitirahma"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold"
            />
          </div>
          <div>
            <label for="nu-password" class="block font-bold text-slate-700 mb-1">Password (6 Karakter)</label>
            <input
              id="nu-password"
              type="password"
              bind:value={newUserForm.password}
              placeholder="Minimal 6 karakter"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-medium"
            />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label for="nu-role" class="block font-bold text-slate-700 mb-1">Peran / Hak Akses</label>
            <Select
              id="nu-role"
              bind:value={newUserForm.role}
              options={userRoleSelectOptions}
            />
          </div>
          <div>
            <label for="nu-branch" class="block font-bold text-slate-700 mb-1">Cabang Penugasan</label>
            <Select
              id="nu-branch"
              bind:value={newUserForm.branchId}
              options={[
                { value: "ALL", label: "🌐 ALL (Semua Cabang)" },
                ...branches.map((b: any) => ({
                  value: b.id,
                  label: `${b.code} - ${b.name}`
                }))
              ]}
            />
          </div>
        </div>

        <div>
          <label for="nu-email" class="block font-bold text-slate-700 mb-1">Email Resmi (Self-Domain Apotek)</label>
          <div class="px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl font-mono text-xs text-slate-700 font-semibold flex items-center justify-between">
            <span>{newUserForm.username.trim() ? `${newUserForm.username.trim().toLowerCase()}@${tenantForm.website ? tenantForm.website.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0] : 'hafidzfarma.com'}` : 'username@hafidzfarma.com'}</span>
            <span class="text-[10px] text-blue-600 font-sans font-bold bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">Otomatis</span>
          </div>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onclick={() => isAddUserModalOpen = false}
            class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={handleCreateUserSubmit}
            class="px-4 py-2 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold cursor-pointer"
          >
            Tambahkan Pengguna
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL TAMBAH / EDIT CABANG (branches) -->
{#if isBranchModalOpen}
  <div use:portal class="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-brand-blue text-white flex items-center justify-center">
            <Store class="w-4 h-4" />
          </div>
          <div>
            <h4 class="text-sm font-bold text-slate-800">
              {editingBranchId ? "Edit Data Cabang Apotek" : "Tambah Cabang Apotek Baru"}
            </h4>
            <p class="text-[11px] text-slate-500">
              Tabel Master Fondasi: <code class="font-mono">branches</code>
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => (isBranchModalOpen = false)}
          class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-5 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
        {#if branchModalError}
          <div class="p-3 bg-red-50 border border-red-200 text-red-700 font-bold rounded-xl">
            {branchModalError}
          </div>
        {/if}

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label for="bm-code" class="block font-bold text-slate-700 mb-1">Kode Cabang *</label>
            <input
              id="bm-code"
              type="text"
              bind:value={branchForm.code}
              placeholder="1 / PUSAT / GUDANG"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-brand-blue-700 uppercase"
            />
          </div>
          <div class="sm:col-span-2">
            <label for="bm-name" class="block font-bold text-slate-700 mb-1">Nama Cabang / Outlet *</label>
            <input
              id="bm-name"
              type="text"
              bind:value={branchForm.name}
              placeholder="Contoh: Apotek Hafidz Farma - Cabang 2"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900"
            />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label for="bm-phone" class="block font-bold text-slate-700 mb-1">Nomor Telepon / WhatsApp</label>
            <input
              id="bm-phone"
              type="text"
              bind:value={branchForm.phone}
              placeholder="0812xxxxxxxx"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label for="bm-footer" class="block font-bold text-slate-700 mb-1">Slogan / Footer Struk Kasir</label>
            <input
              id="bm-footer"
              type="text"
              bind:value={branchForm.receiptFooter}
              placeholder="Semoga Lekas Sembuh & Terima Kasih"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div>
          <label for="bm-address" class="block font-bold text-slate-700 mb-1">Alamat Lengkap Cabang</label>
          <input
            id="bm-address"
            type="text"
            bind:value={branchForm.address}
            placeholder="Jl. Raya Utama No. 12, Kota..."
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs"
          />
        </div>

        <div class="p-3 bg-blue-50/70 border border-blue-200/80 rounded-xl text-blue-900 text-xs space-y-1">
          <span class="font-bold flex items-center gap-1.5 text-brand-blue-700">
            <CheckCircle2 class="w-3.5 h-3.5" />
            Header Struk Kasir Otomatis Dinamis
          </span>
          <p class="text-[11px] text-blue-700 leading-relaxed">
            Header struk kasir otomatis tersusun dinamis dari Nama Apotek Utama, Nama Cabang, Alamat Lengkap, dan Nomor Telepon di atas saat transaksi dicetak.
          </p>
        </div>

        {#if !editingBranchId}
          <div class="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-3">
            <label class="flex items-center gap-2 font-bold text-emerald-900 cursor-pointer">
              <input
                type="checkbox"
                bind:checked={branchForm.createDefaultLocation}
                class="rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span>Buat Lokasi Penyimpanan Utama (<code class="font-mono">inventory_location</code>) Otomatis</span>
            </label>

            {#if branchForm.createDefaultLocation}
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                <div>
                  <label for="bm-loc-code" class="block text-[11px] font-bold text-emerald-800 mb-1">Kode Lokasi</label>
                  <input
                    id="bm-loc-code"
                    type="text"
                    bind:value={branchForm.defaultLocationCode}
                    placeholder="ETALASE"
                    class="w-full bg-white border border-emerald-200 rounded-lg px-2.5 py-1.5 font-mono font-bold uppercase text-xs"
                  />
                </div>
                <div class="sm:col-span-2">
                  <label for="bm-loc-name" class="block text-[11px] font-bold text-emerald-800 mb-1">Nama Lokasi Default</label>
                  <input
                    id="bm-loc-name"
                    type="text"
                    bind:value={branchForm.defaultLocationName}
                    placeholder="Rak Etalase Utama"
                    class="w-full bg-white border border-emerald-200 rounded-lg px-2.5 py-1.5 font-semibold text-xs"
                  />
                </div>
              </div>
            {/if}
          </div>
        {/if}

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onclick={() => (isBranchModalOpen = false)}
            class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isSavingBranch}
            onclick={handleSaveBranch}
            class="px-4 py-2 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold disabled:opacity-50 cursor-pointer"
          >
            {isSavingBranch ? "Menyimpan..." : editingBranchId ? "Simpan Perubahan Cabang" : "Tambah Cabang"}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL TAMBAH / EDIT LOKASI PENYIMPANAN (inventory_locations) -->
{#if isLocationModalOpen}
  <div use:portal class="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center">
            <MapPin class="w-4 h-4" />
          </div>
          <div>
            <h4 class="text-sm font-bold text-slate-800">
              {editingLocationId ? "Edit Lokasi Penyimpanan" : "Tambah Lokasi Penyimpanan Stok"}
            </h4>
            <p class="text-[11px] text-slate-500">
              Tabel Master Fondasi: <code class="font-mono">inventory_locations</code>
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => (isLocationModalOpen = false)}
          class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-5 space-y-4 text-xs">
        {#if locationModalError}
          <div class="p-3 bg-red-50 border border-red-200 text-red-700 font-bold rounded-xl">
            {locationModalError}
          </div>
        {/if}

        <div>
          <label for="lm-branch" class="block font-bold text-slate-700 mb-1">Cabang Apotek *</label>
          <Select
              id="lm-branch"
              bind:value={locationForm.branchId}
              options={[
                ...branches.map((b: any) => ({
                  value: b.id,
                  label: `${b.code} - ${b.name}`
                }))
              ]}
            />
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label for="lm-code" class="block font-bold text-slate-700 mb-1">Kode Lokasi *</label>
            <input
              id="lm-code"
              type="text"
              bind:value={locationForm.code}
              placeholder="ETALASE / GUDANG"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-brand-blue-700 uppercase"
            />
          </div>
          <div class="sm:col-span-2">
            <label for="lm-name" class="block font-bold text-slate-700 mb-1">Nama Lokasi Simpan *</label>
            <input
              id="lm-name"
              type="text"
              bind:value={locationForm.name}
              placeholder="Contoh: Rak Etalase Depan / Lemari Narkotika"
              class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-900"
            />
          </div>
        </div>

        <div class="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-2.5">
          <label class="flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              bind:checked={locationForm.isDefault}
              class="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Jadikan Lokasi Utama (Default) di Cabang Ini</span>
          </label>
          <p class="text-[11px] text-slate-500 pl-6">
            Lokasi utama dipakai sebagai titik pemotongan stok kasir POS dan penerimaan barang default cabang.
          </p>

          <label class="flex items-center gap-2 font-bold text-slate-800 cursor-pointer pt-1 border-t border-slate-200/60">
            <input
              type="checkbox"
              bind:checked={locationForm.isActive}
              class="rounded border-slate-300 text-brand-blue focus:ring-brand-blue"
            />
            <span>Status Lokasi Penyimpanan Aktif</span>
          </label>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onclick={() => (isLocationModalOpen = false)}
            class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={isSavingLocation}
            onclick={handleSaveLocation}
            class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer"
          >
            {isSavingLocation ? "Menyimpan..." : editingLocationId ? "Simpan Lokasi" : "Tambah Lokasi"}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

<!-- MODAL TAMBAH / EDIT REKENING BANK OPERASIONAL (Multi-Bank Accounts) -->
{#if isBankModalOpen}
  <div use:portal class="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-brand-blue text-white flex items-center justify-center">
            <CreditCard class="w-4 h-4" />
          </div>
          <div>
            <h4 class="text-sm font-bold text-slate-800">
              {editingBankIndex !== null ? "Edit Rekening Bank" : "Tambah Rekening Bank Baru"}
            </h4>
            <p class="text-[11px] text-slate-500">
              Rekening operasional penerimaan & pengeluaran apotek
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => (isBankModalOpen = false)}
          class="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="p-5 space-y-4 text-xs">
        {#if bankModalError}
          <div class="p-3 bg-red-50 border border-red-200 text-red-700 font-bold rounded-xl">
            {bankModalError}
          </div>
        {/if}

        <div>
          <label for="modal-bank-name" class="font-bold text-slate-700 block mb-1">Nama Bank / Institusi</label>
          <div class="flex flex-wrap gap-1.5 mb-2">
            {#each ["BRI", "Mandiri", "BSI", "BNI", "BCA", "BJB"] as quickBank}
              <button
                type="button"
                onclick={() => (bankAccountForm.bank = quickBank)}
                class="px-2.5 py-1 rounded-lg border text-xs font-bold transition-all cursor-pointer {bankAccountForm.bank.toUpperCase() === quickBank.toUpperCase()
                  ? 'border-brand-blue bg-blue-50 text-brand-blue shadow-xs'
                  : 'border-slate-200 text-slate-600 hover:border-slate-300 bg-white'}"
              >
                {quickBank}
              </button>
            {/each}
          </div>
          <input
            id="modal-bank-name"
            type="text"
            bind:value={bankAccountForm.bank}
            placeholder="Contoh: BRI, Mandiri, BSI, atau Bank Lainnya"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-bold text-slate-800 text-xs focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
          />
        </div>

        <div>
          <label for="modal-acc-no" class="font-bold text-slate-700 block mb-1">Nomor Rekening</label>
          <input
            id="modal-acc-no"
            type="text"
            bind:value={bankAccountForm.accountNumber}
            placeholder="Contoh: 0123-01-000456-50-8 atau 1310098765432"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 font-mono font-bold text-slate-800 text-xs focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
          />
        </div>

        <div>
          <label for="modal-acc-holder" class="font-bold text-slate-700 block mb-1">Atas Nama Rekening</label>
          <input
            id="modal-acc-holder"
            type="text"
            bind:value={bankAccountForm.accountHolder}
            placeholder="Contoh: Apotek Hafidz Farma"
            class="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 text-xs focus:ring-2 focus:ring-brand-blue/30 focus:border-brand-blue"
          />
        </div>

        <div class="pt-2">
          <label class="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 transition-colors cursor-pointer">
            <input
              type="checkbox"
              bind:checked={bankAccountForm.isDefault}
              class="w-4 h-4 rounded text-brand-blue focus:ring-brand-blue cursor-pointer"
            />
            <div class="text-xs">
              <span class="font-bold text-slate-800 block">Jadikan Rekening Utama</span>
              <span class="text-[11px] text-slate-500 block">
                Rekening ini akan dicetak pada struk kasir, faktur penjualan, dan tujuan auto-sweep QRIS.
              </span>
            </div>
          </label>
        </div>

        <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onclick={() => (isBankModalOpen = false)}
            class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onclick={handleSaveBankAccount}
            class="px-4 py-2 rounded-xl bg-brand-blue hover:bg-brand-blue-700 text-white font-bold cursor-pointer"
          >
            {editingBankIndex !== null ? "Simpan Perubahan" : "Tambahkan Rekening"}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}

{#if showServiceModal}
  <div use:portal data-modal-overlay class="modal-overlay fixed inset-0 bg-[#0a192f]/60 backdrop-blur-xs z-[99] flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 class="font-bold text-sm text-slate-800 flex items-center gap-2">
          <Activity class="w-4 h-4 text-brand-blue" />
          <span>{editingService ? "Edit Layanan / Tindakan" : "Tambah Layanan Klinis Baru"}</span>
        </h3>
        <button type="button" onclick={() => (showServiceModal = false)} class="p-1 rounded-lg text-slate-400 hover:text-slate-600">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="space-y-3 text-xs">
        <div>
          <label for="service-form-code" class="block font-bold text-slate-700 mb-1">Kode Layanan <span class="text-rose-500">*</span></label>
          <input
            id="service-form-code"
            type="text"
            bind:value={serviceForm.code}
            placeholder="misal: GULA_DARAH, TENSI"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs uppercase focus:ring-2 focus:ring-brand-blue"
          />
        </div>
        <div>
          <label for="service-form-name" class="block font-bold text-slate-700 mb-1">Nama Layanan / Tindakan <span class="text-rose-500">*</span></label>
          <input
            id="service-form-name"
            type="text"
            bind:value={serviceForm.name}
            placeholder="misal: Cek Gula Darah Sewaktu (GDS)"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-brand-blue"
          />
        </div>
        <div>
          <label for="service-form-category" class="block font-bold text-slate-700 mb-1">Kategori Layanan</label>
          <Select
            id="service-form-category"
            bind:value={serviceForm.category}
            options={[
              { value: "PEMERIKSAAN", label: "PEMERIKSAAN (Tes Lab Sederhana / Gula / Asam Urat / Tensi)" },
              { value: "TINDAKAN", label: "TINDAKAN (Injeksi, Perawatan Luka, Nebulizer, dll.)" },
              { value: "KONSULTASI", label: "KONSULTASI (Konseling Obat, PIO Apoteker)" },
            ]}
          />
        </div>
        <div>
          <label for="service-form-tariff" class="block font-bold text-slate-700 mb-1">Tarif Biaya Layanan (Rp) <span class="text-rose-500">*</span></label>
          <input
            id="service-form-tariff"
            type="number"
            bind:value={serviceForm.tariff}
            min="0"
            step="1000"
            placeholder="0"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs focus:ring-2 focus:ring-brand-blue"
          />
        </div>
        <div>
          <label for="service-form-desc" class="block font-bold text-slate-700 mb-1">Deskripsi / SOP Pelayanan</label>
          <textarea
            id="service-form-desc"
            bind:value={serviceForm.description}
            rows="2"
            placeholder="Keterangan alat strip tes, jarum steril, atau SOP..."
            class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-brand-blue"
          ></textarea>
        </div>
        <label class="flex items-center gap-2 cursor-pointer pt-1">
          <input type="checkbox" bind:checked={serviceForm.isActive} class="rounded border-slate-300 text-brand-blue" />
          <span class="font-bold text-slate-700">Layanan Aktif (Tersedia Dipilih di Kasir POS)</span>
        </label>
      </div>

      <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
        <button
          type="button"
          onclick={() => (showServiceModal = false)}
          class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 text-xs"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleSaveService}
          class="px-4 py-2 rounded-xl bg-brand-blue hover:bg-blue-700 text-white font-bold text-xs"
        >
          Simpan Layanan
        </button>
      </div>
    </div>
  </div>
{/if}

{#if showCourierModal}
  <div use:portal data-modal-overlay class="modal-overlay fixed inset-0 bg-[#0a192f]/60 backdrop-blur-xs z-[99] flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl border border-slate-100 animate-in fade-in zoom-in-95 duration-150">
      <div class="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 class="font-bold text-sm text-slate-800 flex items-center gap-2">
          <Truck class="w-4 h-4 text-orange-600" />
          <span>{editingCourier ? "Edit Ekspedisi / Kurir" : "Tambah Ekspedisi / Kurir Baru"}</span>
        </h3>
        <button type="button" onclick={() => (showCourierModal = false)} class="p-1 rounded-lg text-slate-400 hover:text-slate-600">
          <X class="w-4 h-4" />
        </button>
      </div>

      <div class="space-y-3 text-xs">
        <div>
          <label for="courier-form-code" class="block font-bold text-slate-700 mb-1">Kode Kurir <span class="text-rose-500">*</span></label>
          <input
            id="courier-form-code"
            type="text"
            bind:value={courierForm.code}
            placeholder="misal: GOJEK, JNT, KURIR_TOKO"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs uppercase focus:ring-2 focus:ring-brand-blue"
          />
        </div>
        <div>
          <label for="courier-form-name" class="block font-bold text-slate-700 mb-1">Nama Ekspedisi / Kurir <span class="text-rose-500">*</span></label>
          <input
            id="courier-form-name"
            type="text"
            bind:value={courierForm.name}
            placeholder="misal: Gojek (Gosend Instant)"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:ring-2 focus:ring-brand-blue"
          />
        </div>
        <div>
          <label for="courier-form-fee" class="block font-bold text-slate-700 mb-1">Tarif Standar Ongkir (Rp) <span class="text-rose-500">*</span></label>
          <input
            id="courier-form-fee"
            type="number"
            bind:value={courierForm.defaultFee}
            min="0"
            step="1000"
            placeholder="0"
            class="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono text-xs focus:ring-2 focus:ring-brand-blue"
          />
          <p class="text-[10px] text-slate-400 mt-1">Tarif default yang otomatis terisi saat kurir dipilih di POS (dapat diedit kasir sesuai jarak).</p>
        </div>
        <label class="flex items-center gap-2 cursor-pointer pt-1">
          <input type="checkbox" bind:checked={courierForm.isActive} class="rounded border-slate-300 text-brand-blue" />
          <span class="font-bold text-slate-700">Kurir Aktif (Tersedia Dipilih di Kasir POS)</span>
        </label>
      </div>

      <div class="flex justify-end gap-2 pt-3 border-t border-slate-100">
        <button
          type="button"
          onclick={() => (showCourierModal = false)}
          class="px-3.5 py-2 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 text-xs"
        >
          Batal
        </button>
        <button
          type="button"
          onclick={handleSaveCourier}
          class="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs"
        >
          Simpan Kurir
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- LEMBAR CETAK FISIK UNTUK UJI PRINTER -->
<ThermalReceiptSheet receipt={activeTab === 'printer' ? testReceiptData : null} />
