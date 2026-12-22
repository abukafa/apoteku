import { api } from "$lib/services/api";
import { networkStore } from "$lib/stores/networkStore.svelte";

export interface BankAccountItem {
  bank: string;
  accountNumber: string;
  accountHolder: string;
  isDefault?: boolean;
}

export interface TenantProfile {
  id: string;
  code: string;
  name: string;
  legalName: string;
  tagline: string;
  logoUrl: string;
  // Read-only fallback ringkasan legalitas dari cabang utama (master disimpan di tabel branches)
  pharmacistName: string;
  pharmacistNames?: string[];
  sipaNumber: string;
  sipaNumbers?: string[];
  sipaExpiry: string;
  siaNumber: string;
  nib: string;
  npwp: string;
  address: string;
  city: string;
  province: string;
  postalCode: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  bankName: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  bankAccounts: BankAccountItem[];
  // Read-only fallback TTD & Stempel dari cabang utama (master disimpan di tabel branches)
  signatureUrl: string;
  stampUrl: string;
  taxPercent: number;
  defaultTuslah: number;
  defaultEmbalase: number;
  allowZeroStockNonSipnap: boolean;
  allowZeroStockSipnap: boolean;
  isActive: boolean;
  createdAt?: string;
}

const DEFAULT_TENANT_PROFILE: TenantProfile = {
  id: "bdc6fb84-837c-4c51-9744-b503b212c1fc",
  code: "AHF",
  name: "Apotek Hafidz Farma",
  legalName: "PT Putra Mufti Sejahtera",
  tagline: "Ikhtiar Sehat Keluarga",
  logoUrl: "/uploads/branding/1794931507963_ahf.png",
  pharmacistName: "apt. Ghina Nadhifah, S.Farm.",
  pharmacistNames: ["apt. Ghina Nadhifah, S.Farm."],
  sipaNumber: "500.16.7.2/0289/SIPA/DPMPTSP/II/2026",
  sipaNumbers: ["500.16.7.2/0289/SIPA/DPMPTSP/II/2026"],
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
  taxPercent: 11,
  defaultTuslah: 1000,
  defaultEmbalase: 500,
  allowZeroStockNonSipnap: false,
  allowZeroStockSipnap: false,
  isActive: true
};

const STORAGE_KEY = "apoteku_tenant_profile_cache";

function parseBankAccounts(raw: any): BankAccountItem[] {
  if (Array.isArray(raw) && raw.length > 0) return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      // ignore
    }
  }
  return DEFAULT_TENANT_PROFILE.bankAccounts;
}

class TenantStore {
  current = $state<TenantProfile>(DEFAULT_TENANT_PROFILE);
  isLoading = $state(false);
  error = $state<string | null>(null);
  suspended = $state(false);
  suspendedCode = $state<
    "TENANT_SUSPENDED" | "TENANT_INACTIVE" | "TENANT_TRIAL_EXPIRED" | "TENANT_PAYMENT_REQUIRED" | null
  >(null);
  suspendedMessage = $state<string | null>(null);
  private isInitialized = false;

  get primaryBankAccount(): BankAccountItem {
    const list = this.current.bankAccounts || [];
    return list.find((a) => a.isDefault) || list[0] || DEFAULT_TENANT_PROFILE.bankAccounts[0];
  }

  constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("apoteku:tenant-suspended", (ev: Event) => {
        const detail = (
          ev as CustomEvent<{
            code?: "TENANT_SUSPENDED" | "TENANT_INACTIVE" | "TENANT_TRIAL_EXPIRED" | "TENANT_PAYMENT_REQUIRED";
            message?: string;
          }>
        ).detail;
        this.suspended = true;
        this.suspendedCode = detail?.code || "TENANT_SUSPENDED";
        this.suspendedMessage =
          detail?.message ||
          "Langganan apotek sedang ditangguhkan (SUSPENDED). Akses operasional dibekukan sementara.";
      });
      try {
        const cached = localStorage.getItem(STORAGE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          this.current = {
            ...DEFAULT_TENANT_PROFILE,
            ...parsed,
            bankAccounts: parseBankAccounts(parsed.bankAccounts)
          };
        }
      } catch (e) {
        console.warn("[TenantStore] Failed to load cached tenant:", e);
      }
    }
  }

  async fetchTenant(force = false): Promise<TenantProfile> {
    if (!networkStore.effectiveOnline) {
      this.isInitialized = true;
      return this.current;
    }
    if (this.isInitialized && !force) {
      return this.current;
    }

    this.isLoading = true;
    this.error = null;

    try {
      const res = await api.tenant.get();
      if (res?.success && res.data) {
        const d = res.data;
        const normalized: TenantProfile = {
          id: d.id || this.current.id,
          code: d.code || this.current.code,
          name: d.name || this.current.name,
          legalName: d.legalName || this.current.legalName,
          tagline: d.tagline || this.current.tagline,
          logoUrl: d.logoUrl || this.current.logoUrl,
          pharmacistName: d.pharmacistName ?? this.current.pharmacistName,
          pharmacistNames: Array.isArray(d.pharmacistNames) ? d.pharmacistNames : (d.pharmacistName ? [d.pharmacistName] : this.current.pharmacistNames),
          sipaNumber: d.sipaNumber ?? this.current.sipaNumber,
          sipaNumbers: Array.isArray(d.sipaNumbers) ? d.sipaNumbers : (d.sipaNumber ? [d.sipaNumber] : this.current.sipaNumbers),
          sipaExpiry: d.sipaExpiry ?? this.current.sipaExpiry,
          siaNumber: d.siaNumber ?? this.current.siaNumber,
          nib: d.nib ?? this.current.nib,
          npwp: d.npwp ?? this.current.npwp,
          address: d.address || this.current.address,
          city: d.city || this.current.city,
          province: d.province || this.current.province,
          postalCode: d.postalCode || this.current.postalCode,
          phone: d.phone || this.current.phone,
          whatsapp: d.whatsapp || this.current.whatsapp,
          email: d.email || this.current.email,
          website: d.website || this.current.website,
          bankName: d.bankName || this.current.bankName,
          bankAccountNumber: d.bankAccountNumber || this.current.bankAccountNumber,
          bankAccountHolder: d.bankAccountHolder || d.name || this.current.bankAccountHolder,
          bankAccounts: parseBankAccounts(d.bankAccounts),
          signatureUrl: d.signatureUrl ?? this.current.signatureUrl,
          stampUrl: d.stampUrl ?? this.current.stampUrl,
          taxPercent: Number(d.taxPercent ?? this.current.taxPercent),
          defaultTuslah: Number(d.defaultTuslah ?? this.current.defaultTuslah ?? 1000),
          defaultEmbalase: Number(d.defaultEmbalase ?? this.current.defaultEmbalase ?? 500),
          allowZeroStockNonSipnap: Boolean(d.allowZeroStockNonSipnap ?? this.current.allowZeroStockNonSipnap ?? false),
          allowZeroStockSipnap: Boolean(d.allowZeroStockSipnap ?? this.current.allowZeroStockSipnap ?? false),
          isActive: d.isActive !== false,
          createdAt: d.createdAt
        };

        this.current = normalized;
        this.isInitialized = true;
        this.suspended = false;
        this.suspendedCode = null;
        this.suspendedMessage = null;

        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
          } catch {}
        }
      }
    } catch (e: any) {
      console.warn("[TenantStore] Failed to fetch tenant from API:", e);
      this.error = e?.message || "Gagal memuat profil organisasi";
      if (
        e?.code === "TENANT_SUSPENDED" ||
        e?.code === "TENANT_INACTIVE" ||
        e?.code === "TENANT_TRIAL_EXPIRED" ||
        e?.code === "TENANT_PAYMENT_REQUIRED"
      ) {
        this.suspended = true;
        this.suspendedCode = e.code;
        this.suspendedMessage = e?.message || null;
      }
    } finally {
      this.isLoading = false;
    }

    return this.current;
  }

  async updateTenant(payload: Partial<TenantProfile>): Promise<{ success: boolean; data?: TenantProfile; error?: string }> {
    this.isLoading = true;
    this.error = null;

    try {
      const res = await api.tenant.update({
        ...payload,
        id: this.current.id,
        bankAccounts: payload.bankAccounts ? JSON.stringify(payload.bankAccounts) : undefined
      });

      if (res?.success && res.data) {
        const d = res.data;
        const finalAccounts = parseBankAccounts(d.bankAccounts ?? payload.bankAccounts);
        const finalPrimary = finalAccounts.find((a) => a.isDefault) || finalAccounts[0] || DEFAULT_TENANT_PROFILE.bankAccounts[0];
        const updated: TenantProfile = {
          ...this.current,
          ...d,
          bankName: d.bankName || finalPrimary.bank,
          bankAccountNumber: d.bankAccountNumber || finalPrimary.accountNumber,
          bankAccountHolder: d.bankAccountHolder || finalPrimary.accountHolder,
          bankAccounts: finalAccounts
        };
        this.current = updated;

        if (typeof window !== "undefined") {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
          } catch {}
        }

        return { success: true, data: updated };
      } else {
        throw new Error(res?.error || "Gagal memperbarui profil organisasi");
      }
    } catch (e: any) {
      const msg = e?.message || "Gagal memperbarui profil organisasi";
      this.error = msg;
      return { success: false, error: msg };
    } finally {
      this.isLoading = false;
    }
  }
}

export const tenantStore = new TenantStore();
