import type { PermissionKey } from "./permissions.js";

export interface ApiRule {
  pathPrefix: string;
  method?: string; // Optional: GET, POST, PUT, DELETE, PATCH
  exact?: boolean; // Jika true, hanya cocok untuk path persis (tidak mencakup subpath)
  requiredPermission: PermissionKey | readonly PermissionKey[];
  description: string;
}

/**
 * Aturan Akses Endpoint API REST Backend
 */
export const API_ACCESS_RULES: ApiRule[] = [
  // POS & Kasir
  {
    pathPrefix: "/pos/bootstrap",
    requiredPermission: [
      "pos:access",
      "pos:checkout",
      "inventory:read",
      "inventory:opname",
      "inventory:adjust",
      "inventory:transfer",
      "inventory:fefo",
      "purchase:read",
      "purchase:order:create",
      "purchase:invoice:receive",
      "returns:read",
      "returns:customer:process",
      "returns:supplier:process"
    ] as const,
    description: "Bootstrap data katalog produk, batch, dan stok cabang"
  },
  { pathPrefix: "/pos/events", method: "GET", requiredPermission: ["pos:access", "pos:checkout", "inventory:read"] as const, description: "Stream SSE realtime perubahan stok dan produk POS" },
  { pathPrefix: "/pos/sync-delta", method: "GET", requiredPermission: ["pos:access", "pos:checkout", "inventory:read"] as const, description: "Down-sync perubahan delta produk, batch, dan stok cabang" },
  { pathPrefix: "/pos/parked", requiredPermission: ["pos:access", "pos:checkout", "sales:read"] as const, description: "Ambil draft transaksi parkir" },
  { pathPrefix: "/pos/drafts", requiredPermission: ["pos:access", "pos:checkout", "sales:read"] as const, description: "Ambil daftar draft transaksi kasir" },
  { pathPrefix: "/pos/sync-sales", method: "POST", requiredPermission: "pos:checkout", description: "Sinkronisasi penjualan kasir" },
  { pathPrefix: "/pos/transactions", method: "POST", requiredPermission: "pos:checkout", description: "Submit transaksi penjualan" },
  { pathPrefix: "/pos/qris", requiredPermission: ["pos:access", "pos:checkout"] as const, description: "Generate dan cek status QRIS dinamis transaksi kasir" },
  { pathPrefix: "/pos/payments", requiredPermission: ["pos:access", "pos:checkout"] as const, description: "Generate dan cek status pembayaran digital multi-channel POS (QRIS/E-Wallet/VA)" },
  { pathPrefix: "/pos/shifts/open", method: "POST", requiredPermission: "pos:shift:open", description: "Buka shift kasir POS" },
  { pathPrefix: "/pos/shifts", method: "POST", requiredPermission: ["pos:shift:close", "finance:cashflow:manage"] as const, description: "Tutup shift kasir POS" },
  { pathPrefix: "/pos/shifts", requiredPermission: ["pos:access", "pos:shift:open", "pos:shift:close", "sales:read"] as const, description: "Status shift aktif kasir POS" },
  { pathPrefix: "/shifts/open", method: "POST", requiredPermission: "pos:shift:open", description: "Buka shift kasir" },
  { pathPrefix: "/shifts/close", method: "POST", requiredPermission: ["pos:shift:close", "finance:cashflow:manage"] as const, description: "Tutup shift kasir" },
  { pathPrefix: "/shifts/reconcile", requiredPermission: ["pos:shift:close", "finance:read", "finance:cashflow:manage"] as const, description: "Rekonsiliasi shift kasir" },
  {
    pathPrefix: "/shifts",
    requiredPermission: [
      "sales:read",
      "finance:read",
      "finance:cashflow:manage",
      "pos:access",
      "pos:shift:open",
      "pos:shift:close",
      "returns:read",
      "returns:customer:process"
    ] as const,
    description: "Informasi riwayat shift & rekonsiliasi kasir"
  },

  // Penjualan & Void
  { pathPrefix: "/sales", method: "POST", requiredPermission: "sales:void", description: "Batalkan transaksi penjualan kasir (Void)" },
  {
    pathPrefix: "/sales",
    requiredPermission: [
      "sales:read",
      "sales:void",
      "sales:refund",
      "returns:read",
      "returns:customer:process",
      "reports:sales:view"
    ] as const,
    description: "Baca riwayat transaksi penjualan"
  },

  // Resep & Pelayanan
  { pathPrefix: "/prescriptions/doctors", method: "POST", requiredPermission: ["prescription:create", "pos:access"] as const, description: "Tambah dokter baru" },
  {
    pathPrefix: "/prescriptions/doctors",
    requiredPermission: ["prescription:read", "prescription:create", "prescription:verify", "prescription:compound", "pos:access"] as const,
    description: "Daftar dokter penulis resep"
  },
  { pathPrefix: "/prescriptions", method: "PATCH", requiredPermission: "prescription:verify", description: "Skrining klinis apoteker" },
  { pathPrefix: "/prescriptions", method: "POST", exact: true, requiredPermission: "prescription:create", description: "Buat resep dokter" },
  { pathPrefix: "/prescriptions", method: "POST", requiredPermission: ["prescription:compound", "prescription:verify", "prescription:create"] as const, description: "Serahkan obat & simpan PIO konseling resep" },
  {
    pathPrefix: "/prescriptions",
    requiredPermission: ["prescription:read", "prescription:create", "prescription:verify", "prescription:compound"] as const,
    description: "Baca data resep dokter"
  },

  // Inventori & Opname & Transfer
  {
    pathPrefix: "/inventory/quick-count",
    requiredPermission: ["inventory:read", "inventory:opname", "inventory:adjust", "inventory:transfer", "pos:access", "sales:read"] as const,
    description: "Pencarian obat quick count opname"
  },
  {
    pathPrefix: "/inventory/transfers/branch-products",
    requiredPermission: [
      "inventory:read",
      "inventory:transfer",
      "inventory:opname",
      "inventory:adjust",
      "inventory:fefo",
      "pos:access",
      "returns:read",
      "returns:customer:process",
      "returns:supplier:process",
      "prescription:read",
      "prescription:create",
      "prescription:compound"
    ] as const,
    description: "Stok produk cabang untuk mutasi, transaksi, resep, & retur"
  },
  { pathPrefix: "/inventory/transfers", method: "POST", requiredPermission: "inventory:transfer", description: "Buat atau proses transfer antar cabang" },
  { pathPrefix: "/inventory/transfers", requiredPermission: ["inventory:read", "inventory:transfer", "inventory:fefo"] as const, description: "Daftar transfer antar cabang" },
  { pathPrefix: "/inventory/opname", method: "POST", exact: true, requiredPermission: "inventory:adjust", description: "Adjust stok langsung (COMMITTED) - khusus izin custom inventory:adjust" },
  { pathPrefix: "/inventory/opname", method: "POST", requiredPermission: "inventory:opname", description: "Approve, reject, atau recount hasil stok opname (SO Kilat)" },
  { pathPrefix: "/inventory/opname", requiredPermission: ["inventory:opname", "inventory:adjust", "reports:financial:view"] as const, description: "Daftar riwayat opname & penyesuaian stok (termasuk baca audit)" },
  { pathPrefix: "/inventory/stock-swap", method: "POST", requiredPermission: ["inventory:adjust", "inventory:opname"] as const, description: "Tukar stok / reklasifikasi obat identik" },
  {
    pathPrefix: "/inventory/deficit-reconciliation",
    requiredPermission: ["inventory:read", "inventory:opname", "inventory:adjust", "inventory:fefo"] as const,
    description: "Audit & daftar rekonsiliasi stok minus"
  },
  {
    pathPrefix: "/inventory/ledger",
    requiredPermission: ["inventory:read", "inventory:opname", "inventory:adjust", "inventory:fefo"] as const,
    description: "Audit kartu stok obat"
  },
  { pathPrefix: "/products", method: "POST", requiredPermission: ["inventory:read", "inventory:opname", "inventory:adjust"] as const, description: "Tambah produk baru" },
  { pathPrefix: "/products", method: "PUT", requiredPermission: ["inventory:read", "inventory:opname", "inventory:adjust"] as const, description: "Update produk master" },
  { pathPrefix: "/products", method: "DELETE", requiredPermission: ["inventory:opname", "inventory:adjust"] as const, description: "Hapus produk" },
  {
    pathPrefix: "/products",
    requiredPermission: [
      "inventory:read",
      "inventory:opname",
      "inventory:adjust",
      "inventory:transfer",
      "inventory:fefo",
      "purchase:read",
      "purchase:order:create",
      "purchase:invoice:receive",
      "pos:access",
      "sales:read",
      "returns:read",
      "returns:customer:process",
      "returns:supplier:process",
      "prescription:read"
    ] as const,
    description: "Katalog produk dan stok"
  },

  // Pengadaan & Pembelian PBF
  { pathPrefix: "/purchase-orders", method: "POST", requiredPermission: "purchase:order:create", description: "Buat Surat Pesanan (SP)" },
  { pathPrefix: "/purchase-orders", requiredPermission: ["purchase:read", "purchase:order:create", "purchase:invoice:receive"] as const, description: "Baca daftar Surat Pesanan (SP)" },
  { pathPrefix: "/purchases", method: "POST", requiredPermission: "purchase:invoice:receive", description: "Input faktur pembelian & stok masuk" },
  { pathPrefix: "/purchases", method: "DELETE", requiredPermission: "purchase:invoice:receive", description: "Hapus atau batalkan faktur pembelian" },
  {
    pathPrefix: "/purchases",
    requiredPermission: [
      "purchase:read",
      "purchase:order:create",
      "purchase:invoice:receive",
      "finance:debt:pay",
      "supplier:manage",
      "returns:supplier:process",
      "reports:financial:view"
    ] as const,
    description: "Baca daftar faktur pembelian PBF"
  },
  { pathPrefix: "/suppliers", method: "POST", requiredPermission: "supplier:manage", description: "Tambah distributor PBF" },
  { pathPrefix: "/suppliers", method: "PUT", requiredPermission: "supplier:manage", description: "Edit data distributor PBF" },
  { pathPrefix: "/suppliers", method: "DELETE", requiredPermission: "supplier:manage", description: "Hapus distributor PBF" },
  {
    pathPrefix: "/suppliers",
    requiredPermission: [
      "purchase:read",
      "purchase:order:create",
      "purchase:invoice:receive",
      "supplier:manage",
      "returns:read",
      "returns:supplier:process"
    ] as const,
    description: "Baca daftar distributor PBF"
  },
  { pathPrefix: "/consignments", method: "POST", requiredPermission: "purchase:invoice:receive", description: "Input titipan konsinyasi" },
  { pathPrefix: "/consignments", method: "DELETE", requiredPermission: "purchase:invoice:receive", description: "Batalkan titipan konsinyasi" },
  {
    pathPrefix: "/consignments",
    requiredPermission: ["inventory:read", "purchase:read", "purchase:order:create", "purchase:invoice:receive"] as const,
    description: "Data konsinyasi barang"
  },

  // Retur
  { pathPrefix: "/returns/customer", method: "POST", requiredPermission: "returns:customer:process", description: "Input atau setujui retur pelanggan" },
  { pathPrefix: "/returns/supplier", method: "POST", requiredPermission: "returns:supplier:process", description: "Input atau selesaikan retur supplier PBF" },
  { pathPrefix: "/returns", requiredPermission: ["returns:read", "returns:customer:process", "returns:supplier:process"] as const, description: "Daftar riwayat retur" },

  // Pelanggan & Piutang
  { pathPrefix: "/customers/receivables/pay", method: "POST", requiredPermission: "finance:receivable:collect", description: "Penerimaan pembayaran piutang pelanggan" },
  {
    pathPrefix: "/customers/receivables",
    requiredPermission: ["customer:read", "customer:manage", "finance:receivable:collect"] as const,
    description: "Buku piutang pelanggan"
  },
  { pathPrefix: "/customers", method: "POST", requiredPermission: "customer:manage", description: "Tambah pelanggan baru" },
  { pathPrefix: "/customers", method: "PUT", requiredPermission: "customer:manage", description: "Edit data pelanggan" },
  { pathPrefix: "/customers", method: "DELETE", requiredPermission: "customer:manage", description: "Hapus pelanggan" },
  {
    pathPrefix: "/customers",
    requiredPermission: [
      "customer:read",
      "customer:manage",
      "finance:receivable:collect",
      "pos:access",
      "prescription:read",
      "prescription:create",
      "returns:read",
      "returns:customer:process"
    ] as const,
    description: "Baca direktori pelanggan"
  },

  // Keuangan & Kas
  { pathPrefix: "/finance/cash-mutations", method: "POST", requiredPermission: "finance:cashflow:manage", description: "Catat mutasi kas masuk / kas keluar" },
  { pathPrefix: "/finance/cash-mutations", method: "DELETE", requiredPermission: "finance:cashflow:manage", description: "Hapus mutasi kas" },
  { pathPrefix: "/finance/qris-payout", method: "POST", requiredPermission: "finance:cashflow:manage", description: "Settlement / penarikan saldo QRIS ke rekening" },
  { pathPrefix: "/finance/debt-payments", method: "POST", requiredPermission: "finance:debt:pay", description: "Catat pelunasan hutang faktur PBF" },
  { pathPrefix: "/finance/debt-payments", method: "DELETE", requiredPermission: "finance:debt:pay", description: "Batalkan pelunasan hutang faktur PBF" },
  { pathPrefix: "/finance/debt-payments", requiredPermission: ["finance:read", "finance:debt:pay", "purchase:read", "supplier:manage"] as const, description: "Daftar riwayat pembayaran hutang PBF" },
  { pathPrefix: "/finance/debt-summary", requiredPermission: ["finance:read", "finance:debt:pay", "purchase:read", "supplier:manage"] as const, description: "Ringkasan hutang jatuh tempo PBF" },
  { pathPrefix: "/finance/debt/pay", method: "POST", requiredPermission: "finance:debt:pay", description: "Bayar hutang faktur PBF" },
  { pathPrefix: "/finance/debt", requiredPermission: ["finance:read", "finance:debt:pay", "purchase:read", "supplier:manage"] as const, description: "Daftar hutang jatuh tempo" },
  { pathPrefix: "/finance/cashflow", method: "POST", requiredPermission: "finance:cashflow:manage", description: "Catat kas masuk/keluar" },
  { pathPrefix: "/finance", requiredPermission: ["finance:read", "finance:cashflow:manage", "finance:debt:pay"] as const, description: "Buku kas dan keuangan" },

  // Laporan & SIPNAP
  { pathPrefix: "/reports/financial", requiredPermission: "reports:financial:view", description: "Laporan laba rugi & finansial privat Owner" },
  { pathPrefix: "/reports/sales-shifts", requiredPermission: "reports:sales:view", description: "Laporan omzet penjualan & shift kasir" },
  { pathPrefix: "/reports/pareto", requiredPermission: "reports:inventory:view", description: "Analisis pareto perputaran inventori" },
  { pathPrefix: "/reports/sipnap", requiredPermission: "reports:sipnap:export", description: "Ekspor laporan resmi SIPNAP" },
  {
    pathPrefix: "/reports",
    requiredPermission: ["reports:view", "reports:sales:view", "reports:inventory:view", "reports:financial:view", "reports:sipnap:export"] as const,
    description: "Akses laporan analitik"
  },

  // Notifikasi & Dashboard / Master Operasional POS
  {
    pathPrefix: "/dashboard",
    requiredPermission: ["dashboard:view", "pos:access", "sales:read", "inventory:read", "finance:read", "reports:view", "settings:view"] as const,
    description: "Ringkasan KPI & notifikasi dashboard utama"
  },
  {
    pathPrefix: "/stats",
    requiredPermission: ["dashboard:view", "reports:view", "sales:read", "inventory:read", "finance:read"] as const,
    description: "Statistik ringkas operasional"
  },
  { pathPrefix: "/services", method: "POST", requiredPermission: "settings:tenant:edit", description: "Tambah tarif biaya jasa apotek/klinis" },
  { pathPrefix: "/services", method: "PUT", requiredPermission: "settings:tenant:edit", description: "Edit tarif biaya jasa apotek/klinis" },
  { pathPrefix: "/services", method: "DELETE", requiredPermission: "settings:tenant:edit", description: "Hapus tarif biaya jasa apotek/klinis" },
  { pathPrefix: "/services", requiredPermission: ["pos:access", "pos:checkout", "settings:view", "settings:tenant:edit", "dashboard:view"] as const, description: "Daftar tarif biaya jasa apotek/klinis" },
  { pathPrefix: "/couriers", method: "POST", requiredPermission: "settings:tenant:edit", description: "Tambah master kurir pengiriman" },
  { pathPrefix: "/couriers", method: "PUT", requiredPermission: "settings:tenant:edit", description: "Edit master kurir pengiriman" },
  { pathPrefix: "/couriers", method: "DELETE", requiredPermission: "settings:tenant:edit", description: "Hapus master kurir pengiriman" },
  { pathPrefix: "/couriers", requiredPermission: ["pos:access", "pos:checkout", "settings:view", "settings:tenant:edit", "dashboard:view"] as const, description: "Daftar master kurir pengiriman" },
  { pathPrefix: "/bundles", method: "POST", requiredPermission: ["inventory:opname", "inventory:adjust", "settings:tenant:edit"] as const, description: "Tambah paket bundle produk" },
  { pathPrefix: "/bundles", method: "PUT", requiredPermission: ["inventory:opname", "inventory:adjust", "settings:tenant:edit"] as const, description: "Edit paket bundle produk" },
  { pathPrefix: "/bundles", method: "DELETE", requiredPermission: ["inventory:opname", "inventory:adjust", "settings:tenant:edit"] as const, description: "Hapus paket bundle produk" },
  { pathPrefix: "/bundles", requiredPermission: ["pos:access", "pos:checkout", "inventory:read", "inventory:opname", "inventory:adjust"] as const, description: "Daftar paket bundle produk" },
  {
    pathPrefix: "/notifications",
    requiredPermission: ["dashboard:view", "pos:access", "sales:read", "inventory:read", "finance:read", "settings:view"] as const,
    description: "Notifikasi operasional"
  },

  // Pengaturan, Tenant & Manajemen Staf
  { pathPrefix: "/users", method: "POST", requiredPermission: "settings:users:manage", description: "Tambah staf baru" },
  { pathPrefix: "/users", method: "PUT", requiredPermission: "settings:users:manage", description: "Update profil staf" },
  { pathPrefix: "/users", method: "DELETE", requiredPermission: "settings:users:manage", description: "Hapus staf" },
  { pathPrefix: "/users", requiredPermission: "settings:users:manage", description: "Daftar pegawai dan hak akses" },
  { pathPrefix: "/tenant", method: "PUT", requiredPermission: "settings:tenant:edit", description: "Perbarui profil dan legal apotek" },
  { pathPrefix: "/branches", method: "POST", requiredPermission: "settings:tenant:edit", description: "Tambah cabang baru" },
  { pathPrefix: "/branches", method: "PUT", requiredPermission: ["settings:tenant:edit", "dashboard:view"] as const, description: "Edit data cabang (sesuai cabang penugasan / semua cabang)" },
  { pathPrefix: "/inventory-locations", method: "POST", requiredPermission: ["settings:tenant:edit", "dashboard:view"] as const, description: "Tambah lokasi inventori cabang" },
  { pathPrefix: "/inventory-locations", method: "PUT", requiredPermission: ["settings:tenant:edit", "dashboard:view"] as const, description: "Update lokasi inventori cabang" },
  { pathPrefix: "/branch-shifts", method: "POST", requiredPermission: "settings:tenant:edit", description: "Tambah atau import jadwal shift cabang" },
  { pathPrefix: "/branch-shifts", method: "PUT", requiredPermission: "settings:tenant:edit", description: "Ubah jadwal shift cabang" },
  { pathPrefix: "/branch-shifts", method: "DELETE", requiredPermission: "settings:tenant:edit", description: "Hapus jadwal shift cabang" },
  { pathPrefix: "/branch-shifts", requiredPermission: ["pos:access", "pos:shift:open", "settings:view", "settings:tenant:edit"] as const, description: "Baca daftar jadwal shift per cabang" },

  // Platform Console (/console)
  { pathPrefix: "/console/settings", requiredPermission: "console:platform:manage", description: "Pengaturan Tim, RBAC & Platform Config (Superadmin)" },
  { pathPrefix: "/console/system", requiredPermission: "console:platform:manage", description: "VPS Health, Maintenance Mode, Docker/Backup/Cache (Superadmin)" },
  { pathPrefix: "/console/tenants", method: "POST", requiredPermission: "console:platform:manage", description: "Provisioning tenant apotek baru (Superadmin)" },
  { pathPrefix: "/console/tenants", method: "PATCH", requiredPermission: "console:platform:manage", description: "Kelola paket/status/diskon tenant (Superadmin)" },
  { pathPrefix: "/console/billing/vouchers/validate", method: "POST", requiredPermission: ["console:access", "console:platform:manage"] as const, description: "Validasi kode voucher promo saat checkout" },
  { pathPrefix: "/console/billing/vouchers", requiredPermission: "console:platform:manage", description: "Kelola voucher promo & diskon (Superadmin)" },
  { pathPrefix: "/console/billing/bank-config", method: "POST", requiredPermission: "console:platform:manage", description: "Simpan rekening bank manual & channel pembayaran (Superadmin)" },
  { pathPrefix: "/console/billing/guard-status", requiredPermission: ["dashboard:view", "console:access", "console:platform:manage"] as const, description: "Cek status kuota & grace period tagihan tenant" },
  { pathPrefix: "/console/billing/plans", method: "POST", requiredPermission: "console:platform:manage", description: "Tambah paket subscription baru (Superadmin)" },
  { pathPrefix: "/console/billing/plans", method: "PATCH", requiredPermission: "console:platform:manage", description: "Edit paket subscription (Superadmin)" },
  { pathPrefix: "/console/billing/qris-config", method: "POST", requiredPermission: "console:platform:manage", description: "Simpan konfigurasi QRIS Statis & Auto-Billing (Superadmin)" },
  { pathPrefix: "/console/billing/auto-generate", method: "POST", requiredPermission: "console:platform:manage", description: "Generate tagihan jatuh tempo otomatis (Superadmin)" },
  { pathPrefix: "/console/billing/upgrade", method: "POST", requiredPermission: ["console:access", "console:platform:manage"] as const, description: "Upgrade / ganti paket langganan tenant" },
  { pathPrefix: "/console/billing/invoices", method: "POST", exact: true, requiredPermission: "console:platform:manage", description: "Buat invoice tagihan manual (Superadmin)" },
  { pathPrefix: "/console/billing/invoices", method: "POST", requiredPermission: ["console:access", "console:platform:manage"] as const, description: "Verifikasi pembayaran (Superadmin) atau konfirmasi bayar QRIS (Owner)" },
  { pathPrefix: "/console/onboarding", requiredPermission: ["console:access", "console:platform:manage"] as const, description: "Progress onboarding & sub-akun tenant" },
  { pathPrefix: "/console/branches", requiredPermission: ["console:access", "console:platform:manage"] as const, description: "Daftar cabang & kuota langganan tenant" },
  { pathPrefix: "/console/overview", requiredPermission: ["console:access", "console:platform:manage"] as const, description: "Overview KPIs & status langganan Console" },
  { pathPrefix: "/console/tenants", requiredPermission: ["console:access", "console:platform:manage"] as const, description: "Daftar tenant & detail store di Console" },
  { pathPrefix: "/console/billing", requiredPermission: ["console:access", "console:platform:manage"] as const, description: "Daftar paket & tagihan tenant di Console" },
  { pathPrefix: "/console", requiredPermission: ["console:access", "console:platform:manage"] as const, description: "Endpoint Platform Console" }
];

/**
 * Daftar rute API publik yang dikecualikan dari guard RBAC
 */
export const PUBLIC_API_PREFIXES = [
  "/health",
  "/swagger",
  "/auth",
  "/tenant/manifest.webmanifest",
  "/tenant/pwa-icon",
  "/media/stream",
  "/uploads",
  "/console/billing/webhook",
  "/internal"
];
