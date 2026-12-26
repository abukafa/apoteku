import type { UserRole } from "./roles.js";
import type { PermissionKey } from "./permissions.js";

export interface RouteRule {
  pathPrefix: string;
  exact?: boolean;
  requiredPermission: PermissionKey | readonly PermissionKey[];
  description: string;
}

/**
 * Aturan Akses Rute Halaman Web
 * Menghubungkan URL Frontend dengan kunci izin yang disyaratkan.
 * Mendukung delegasi sub-izin (jika user diberi izin aksi pada modul, rute modul otomatis terbuka).
 */
export const ROUTE_ACCESS_RULES: RouteRule[] = [
  {
    pathPrefix: "/store/pos",
    requiredPermission: ["pos:access", "pos:checkout", "pos:shift:open", "pos:shift:close"] as const,
    description: "Kasir POS Terminal Kiosk"
  },
  {
    pathPrefix: "/store/penjualan",
    requiredPermission: ["sales:read", "sales:refund", "sales:void"] as const,
    description: "Riwayat Penjualan & Transaksi"
  },
  {
    pathPrefix: "/store/pelayanan",
    requiredPermission: ["prescription:read", "prescription:create", "prescription:verify", "prescription:compound"] as const,
    description: "Pelayanan Resep & Peracikan"
  },
  { pathPrefix: "/store/stok/opname", requiredPermission: "*", description: "Pencacahan Fisik Opname (Bisa Diakses Semua User)" },
  {
    pathPrefix: "/store/stok",
    requiredPermission: ["inventory:read", "inventory:opname", "inventory:adjust", "inventory:fefo"] as const,
    description: "Master Stok & Lokasi Depo"
  },
  {
    pathPrefix: "/store/pembelian",
    requiredPermission: ["purchase:read", "purchase:order:create", "purchase:invoice:receive"] as const,
    description: "Pengadaan, PO & Faktur PBF"
  },
  {
    pathPrefix: "/store/pengiriman",
    requiredPermission: ["inventory:transfer", "inventory:fefo"] as const,
    description: "Mutasi & Transfer Antar Cabang"
  },
  {
    pathPrefix: "/store/retur",
    requiredPermission: ["returns:read", "returns:customer:process", "returns:supplier:process"] as const,
    description: "Retur Pelanggan & Supplier"
  },
  {
    pathPrefix: "/store/supplier",
    requiredPermission: "supplier:manage",
    description: "Master Distributor & PBF"
  },
  {
    pathPrefix: "/store/pelanggan",
    requiredPermission: ["customer:read", "customer:manage", "finance:receivable:collect"] as const,
    description: "Buku Pelanggan & Piutang"
  },
  {
    pathPrefix: "/store/keuangan",
    requiredPermission: ["finance:read", "finance:cashflow:manage", "finance:debt:pay"] as const,
    description: "Buku Kas & Pelunasan Hutang"
  },
  {
    pathPrefix: "/store/laporan",
    requiredPermission: ["reports:view", "reports:sales:view", "reports:inventory:view", "reports:financial:view", "reports:sipnap:export"] as const,
    description: "Laporan Bisnis & SIPNAP"
  },
  {
    pathPrefix: "/store/audit",
    requiredPermission: ["reports:view", "reports:inventory:view", "reports:financial:view"] as const,
    description: "Audit & Rekonsiliasi Sistem"
  },
  { pathPrefix: "/store/pengaturan", requiredPermission: "settings:view", description: "Pengaturan Sistem Apotek" },
  { pathPrefix: "/store/manual", requiredPermission: "*", description: "Panduan Pengguna Internal (User Manual)" },
  { pathPrefix: "/store", exact: true, requiredPermission: "dashboard:view", description: "Dashboard Utama Store" },
  { pathPrefix: "/console/settings", requiredPermission: "console:platform:manage", description: "Platform Settings & RBAC Console (Superadmin Only)" },
  { pathPrefix: "/console/system", requiredPermission: "console:platform:manage", description: "System Maintenance Console (Superadmin Only)" },
  { pathPrefix: "/console", requiredPermission: ["console:access", "console:platform:manage"] as const, description: "Apoteku Platform Console" }
];

/**
 * Rute Default saat pertama kali login / saat diarahkan dari rute terlarang
 */
export const ROLE_DEFAULT_ROUTES: Record<UserRole, string> = {
  SUPERADMIN: "/console",
  OWNER: "/store",
  PHARMACIST: "/store",
  CASHIER: "/store/pos",
  INVENTORY: "/store/stok",
  FINANCE: "/store/keuangan",
  GUEST: "/store/pengaturan?tab=profil"
};

const LEGACY_STORE_SEGMENTS = [
  "/pos",
  "/penjualan",
  "/pelayanan",
  "/stok",
  "/pembelian",
  "/pengiriman",
  "/retur",
  "/supplier",
  "/pelanggan",
  "/keuangan",
  "/laporan",
  "/audit",
  "/pengaturan"
] as const;

/**
 * Menormalisasi actionUrl notifikasi lama (/stok, /pembelian, /, dll.) ke prefix /store
 * agar notifikasi yang sudah tersimpan di database atau cache tetap valid setelah restrukturisasi rute.
 */
export function normalizeStoreActionUrl(actionUrl?: string | null): string {
  const trimmed = (actionUrl ?? "").trim();
  if (!trimmed || trimmed === "/") return "/store";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/store") || trimmed.startsWith("/console") || trimmed.startsWith("/login") || trimmed.startsWith("/tenant") || trimmed.startsWith("/maintenance")) {
    return trimmed;
  }
  if (trimmed.startsWith("/#") || trimmed.startsWith("/?")) {
    return `/store${trimmed.slice(1)}`;
  }
  const matchedLegacy = LEGACY_STORE_SEGMENTS.some(
    (seg) =>
      trimmed === seg ||
      trimmed.startsWith(`${seg}/`) ||
      trimmed.startsWith(`${seg}?`) ||
      trimmed.startsWith(`${seg}#`)
  );
  if (matchedLegacy) {
    return `/store${trimmed}`;
  }
  return trimmed;
}
