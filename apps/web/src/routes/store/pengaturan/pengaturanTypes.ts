import {
  PERMISSION_DEFINITIONS,
  isUserVisibleInTenantManagement,
  type TenantUserVisibilityContext
} from "@apoteku/core";
import { compareTableValues, type SortDirection } from "$lib/components/ui/DataTable.types";
import type { ThermalReceiptData } from "$lib/components/ui/ThermalReceiptSheet.svelte";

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

export function createInitialTenantForm() {
  return {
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
  };
}

export function mapTenantToForm(cur: any, fallbackBankAccounts?: any[]) {
  return {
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
        : fallbackBankAccounts || [],
    taxPercent: cur.taxPercent,
    defaultTuslah: cur.defaultTuslah,
    defaultEmbalase: cur.defaultEmbalase,
    allowZeroStockNonSipnap: Boolean(cur.allowZeroStockNonSipnap),
    allowZeroStockSipnap: Boolean(cur.allowZeroStockSipnap),
    isActive: cur.isActive
  };
}

export function buildTestPrinterReceipt(selectedBranch: any, tenant: any, cashierName?: string): ThermalReceiptData {
  return {
    storeName: (tenant?.name || "APOTEK HAFIDZ FARMA").toUpperCase(),
    branchName: selectedBranch?.name || tenant?.name || "APOTEK HAFIDZ FARMA 1",
    branchAddress: selectedBranch?.address || tenant?.address || "",
    branchPhone: selectedBranch?.phone || tenant?.phone || "081221672110",
    sia: selectedBranch?.siaNumber || selectedBranch?.sia || tenant?.siaNumber || "503/0124/SIA/DPMPTSP/2024",
    pharmacistName:
      (Array.isArray(selectedBranch?.pharmacistName)
        ? selectedBranch.pharmacistName[0]
        : selectedBranch?.pharmacistName) ||
      tenant?.pharmacistName ||
      "apt. Ghina Nadhifah, S.Farm.",
    invoiceNumber: "INV/TEST/2026/001",
    transactionTime: new Date(),
    cashierName: cashierName || "Kasir Utama",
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
  };
}

export function groupFilteredPermissions(filterCat: string, search: string) {
  const q = search.toLowerCase().trim();
  const filtered = PERMISSION_DEFINITIONS.filter((def) => {
    if (filterCat !== "ALL" && def.category !== filterCat) return false;
    if (q) {
      return (
        def.label.toLowerCase().includes(q) ||
        def.key.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q) ||
        def.categoryLabel.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const groups: Record<string, { label: string; items: typeof PERMISSION_DEFINITIONS }> = {};
  for (const def of filtered) {
    if (!groups[def.category]) {
      groups[def.category] = { label: def.categoryLabel, items: [] };
    }
    groups[def.category].items.push(def);
  }
  return { filtered, grouped: Object.values(groups) };
}

export function filterAndSortUsersList(
  users: any[],
  branches: any[],
  searchQuery: string,
  sortKey: string,
  sortDirection: SortDirection,
  tenantScope?: TenantUserVisibilityContext
): any[] {
  const scopedUsers = tenantScope?.tenantId
    ? users.filter((u) => isUserVisibleInTenantManagement(u, tenantScope))
    : users.filter((u) => String(u?.role || "").toUpperCase() !== "SUPERADMIN");

  const q = searchQuery.toLowerCase();
  const filtered = q
    ? scopedUsers.filter((u) => {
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
    : scopedUsers;

  if (!sortKey || !sortDirection) return filtered;
  return [...filtered].sort((a, b) => {
    let valA: any = "";
    let valB: any = "";
    switch (sortKey) {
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
        valA = (a as Record<string, any>)[sortKey];
        valB = (b as Record<string, any>)[sortKey];
    }
    return compareTableValues(valA, valB, sortDirection, "string");
  });
}
