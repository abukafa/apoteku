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
    pathPrefix: "/pos",
    requiredPermission: ["pos:access", "pos:checkout", "pos:shift:open", "pos:shift:close"] as const,
    description: "Kasir POS Terminal Kiosk"
  },
  {
    pathPrefix: "/penjualan",
    requiredPermission: ["sales:read", "sales:refund", "sales:void"] as const,
    description: "Riwayat Penjualan & Transaksi"
  },
  {
    pathPrefix: "/pelayanan",
    requiredPermission: ["prescription:read", "prescription:create", "prescription:verify", "prescription:compound"] as const,
    description: "Pelayanan Resep & Peracikan"
  },
  { pathPrefix: "/stok/opname", requiredPermission: "*", description: "Pencacahan Fisik Opname (Bisa Diakses Semua User)" },
  {
    pathPrefix: "/stok",
    requiredPermission: ["inventory:read", "inventory:opname", "inventory:adjust", "inventory:fefo"] as const,
    description: "Master Stok & Lokasi Depo"
  },
  {
    pathPrefix: "/pembelian",
    requiredPermission: ["purchase:read", "purchase:order:create", "purchase:invoice:receive"] as const,
    description: "Pengadaan, PO & Faktur PBF"
  },
  {
    pathPrefix: "/pengiriman",
    requiredPermission: ["inventory:transfer", "inventory:fefo"] as const,
    description: "Mutasi & Transfer Antar Cabang"
  },
  {
    pathPrefix: "/retur",
    requiredPermission: ["returns:read", "returns:customer:process", "returns:supplier:process"] as const,
    description: "Retur Pelanggan & Supplier"
  },
  {
    pathPrefix: "/supplier",
    requiredPermission: "supplier:manage",
    description: "Master Distributor & PBF"
  },
  {
    pathPrefix: "/pelanggan",
    requiredPermission: ["customer:read", "customer:manage", "finance:receivable:collect"] as const,
    description: "Buku Pelanggan & Piutang"
  },
  {
    pathPrefix: "/keuangan",
    requiredPermission: ["finance:read", "finance:cashflow:manage", "finance:debt:pay"] as const,
    description: "Buku Kas & Pelunasan Hutang"
  },
  {
    pathPrefix: "/laporan",
    requiredPermission: ["reports:view", "reports:sales:view", "reports:inventory:view", "reports:financial:view", "reports:sipnap:export"] as const,
    description: "Laporan Bisnis & SIPNAP"
  },
  {
    pathPrefix: "/audit",
    requiredPermission: ["reports:view", "reports:inventory:view", "reports:financial:view"] as const,
    description: "Audit & Rekonsiliasi Sistem"
  },
  { pathPrefix: "/pengaturan", requiredPermission: "settings:view", description: "Pengaturan Sistem Apotek" },
  { pathPrefix: "/", exact: true, requiredPermission: "dashboard:view", description: "Dashboard Utama" }
];

/**
 * Rute Default saat pertama kali login / saat diarahkan dari rute terlarang
 */
export const ROLE_DEFAULT_ROUTES: Record<UserRole, string> = {
  SUPERADMIN: "/",
  OWNER: "/",
  PHARMACIST: "/",
  CASHIER: "/pos",
  INVENTORY: "/stok",
  FINANCE: "/keuangan",
  GUEST: "/pengaturan?tab=profil"
};
