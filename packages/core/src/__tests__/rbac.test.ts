import { describe, expect, it } from "bun:test";
import {
  hasPermission,
  hasAnyPermission,
  canAccessRoute,
  canAccessApi,
  resolveEffectivePermissions,
  filterNavigationGroups,
  normalizeStoreActionUrl,
  type UserRole,
  type PermissionKey
} from "../rbac/index.js";

describe("RBAC Engine - Core Permission Checks", () => {
  it("SUPERADMIN has wildcard access to standard permissions, except explicit-grant inventory:adjust", () => {
    expect(hasPermission("SUPERADMIN", "pos:access")).toBe(true);
    expect(hasPermission("SUPERADMIN", "finance:debt:pay")).toBe(true);
    expect(hasPermission("SUPERADMIN", "settings:users:manage")).toBe(true);
    expect(hasPermission("SUPERADMIN", "reports:sipnap:export")).toBe(true);
    // inventory:adjust wajib dicentang di customPermissions meskipun SUPERADMIN
    expect(hasPermission("SUPERADMIN", "inventory:adjust")).toBe(false);
    expect(hasPermission("SUPERADMIN", "inventory:adjust", ["*"])).toBe(false);
    expect(hasPermission("SUPERADMIN", "inventory:adjust", ["inventory:adjust"])).toBe(true);
  });

  it("OWNER has comprehensive management permissions, but NOT default inventory:adjust", () => {
    expect(hasPermission("OWNER", "dashboard:view")).toBe(true);
    expect(hasPermission("OWNER", "finance:read")).toBe(true);
    expect(hasPermission("OWNER", "reports:financial:view")).toBe(true);
    expect(hasPermission("OWNER", "settings:tenant:edit")).toBe(true);
    expect(hasPermission("OWNER", "inventory:opname")).toBe(true);
    expect(hasPermission("OWNER", "inventory:adjust")).toBe(false);
    expect(hasPermission("OWNER", "inventory:adjust", ["inventory:adjust"])).toBe(true);
  });

  it("PHARMACIST has clinical, drug stock, and SIPNAP permissions, but no cashflow manage", () => {
    expect(hasPermission("PHARMACIST", "prescription:read")).toBe(true);
    expect(hasPermission("PHARMACIST", "prescription:verify")).toBe(true);
    expect(hasPermission("PHARMACIST", "inventory:read")).toBe(true);
    expect(hasPermission("PHARMACIST", "reports:sipnap:export")).toBe(true);

    // Forbidden for Pharmacist:
    expect(hasPermission("PHARMACIST", "finance:read")).toBe(false);
    expect(hasPermission("PHARMACIST", "finance:debt:pay")).toBe(false);
    expect(hasPermission("PHARMACIST", "settings:tenant:edit")).toBe(false);
  });

  it("CASHIER has POS and sales checkout permissions, but no managerial access", () => {
    expect(hasPermission("CASHIER", "pos:access")).toBe(true);
    expect(hasPermission("CASHIER", "pos:checkout")).toBe(true);
    expect(hasPermission("CASHIER", "pos:shift:close")).toBe(true);
    expect(hasPermission("CASHIER", "sales:read")).toBe(true);

    // Forbidden for Cashier:
    expect(hasPermission("CASHIER", "dashboard:view")).toBe(false);
    expect(hasPermission("CASHIER", "inventory:adjust")).toBe(false);
    expect(hasPermission("CASHIER", "finance:read")).toBe(false);
    expect(hasPermission("CASHIER", "reports:view")).toBe(false);
    expect(hasPermission("CASHIER", "settings:tenant:edit")).toBe(false);
    expect(hasPermission("CASHIER", "settings:users:manage")).toBe(false);

    // Allowed for Cashier: Profil & PIN Saya
    expect(hasPermission("CASHIER", "settings:view")).toBe(true);
  });

  it("INVENTORY has logistics, warehouse, and supplier order permissions", () => {
    expect(hasPermission("INVENTORY", "inventory:read")).toBe(true);
    // inventory:opname tidak diberikan default ke INVENTORY — wajib dicentang di custom akses
    expect(hasPermission("INVENTORY", "inventory:opname")).toBe(false);
    expect(hasPermission("INVENTORY", "inventory:opname", ["inventory:opname"])).toBe(true);
    // inventory:adjust bersifat High-Risk & Explicit-Grant: default false untuk semua role kecuali dicentang di custom akses
    expect(hasPermission("INVENTORY", "inventory:adjust")).toBe(false);
    expect(hasPermission("INVENTORY", "inventory:adjust", ["inventory:adjust"])).toBe(true);
    expect(hasPermission("INVENTORY", "inventory:transfer")).toBe(true);
    expect(hasPermission("INVENTORY", "purchase:read")).toBe(true);

    // Forbidden for Inventory:
    expect(hasPermission("INVENTORY", "pos:access")).toBe(false);
    expect(hasPermission("INVENTORY", "finance:debt:pay")).toBe(false);
    expect(hasPermission("INVENTORY", "prescription:compound")).toBe(false);
  });

  it("FINANCE has debt settlement, receivables, and financial reports permissions", () => {
    expect(hasPermission("FINANCE", "finance:read")).toBe(true);
    expect(hasPermission("FINANCE", "finance:debt:pay")).toBe(true);
    expect(hasPermission("FINANCE", "finance:receivable:collect")).toBe(true);
    expect(hasPermission("FINANCE", "reports:financial:view")).toBe(true);

    // Forbidden for Finance:
    expect(hasPermission("FINANCE", "pos:access")).toBe(false);
    expect(hasPermission("FINANCE", "inventory:adjust")).toBe(false);
    expect(hasPermission("FINANCE", "prescription:compound")).toBe(false);
  });

  it("GUEST has only profile settings view permission", () => {
    expect(hasPermission("GUEST", "settings:view")).toBe(true);
    expect(hasPermission("GUEST", "settings:devices:manage")).toBe(false);
    expect(hasPermission("GUEST", "pos:access")).toBe(false);
    expect(hasPermission("GUEST", "dashboard:view")).toBe(false);
    expect(hasPermission("GUEST", "sales:read")).toBe(false);
  });

  it("grants settings:devices:manage by default to all roles except GUEST", () => {
    for (const role of ["SUPERADMIN", "OWNER", "PHARMACIST", "CASHIER", "INVENTORY", "FINANCE"] as UserRole[]) {
      expect(hasPermission(role, "settings:devices:manage")).toBe(true);
    }
    expect(hasPermission("GUEST", "settings:devices:manage")).toBe(false);
  });

  it("respects custom user permissions override", () => {
    // Regular Cashier normally cannot do inventory:adjust
    expect(hasPermission("CASHIER", "inventory:adjust")).toBe(false);

    // Cashier with special override
    expect(hasPermission("CASHIER", "inventory:adjust", ["inventory:adjust"])).toBe(true);

    // Cashier granted prescription:read
    expect(hasPermission("CASHIER", "prescription:read", ["prescription:read"])).toBe(true);
    expect(canAccessRoute("CASHIER", "/store/pelayanan", ["prescription:read"]).allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/api/prescriptions", "GET", ["prescription:read"]).allowed).toBe(true);
  });

  it("resolves effective permissions by combining role defaults with custom permissions", () => {
    const cashierPerms = resolveEffectivePermissions("CASHIER", ["prescription:read", "prescription:verify"]);
    expect(cashierPerms).toContain("pos:access");
    expect(cashierPerms).toContain("sales:read");
    expect(cashierPerms).toContain("prescription:read");
    expect(cashierPerms).toContain("prescription:verify");

    const superPerms = resolveEffectivePermissions("SUPERADMIN", []);
    expect(superPerms).toEqual(["*"]);
  });
});

describe("RBAC Engine - Web Route Access Control", () => {
  it("allows public access to Welcome page (/) and /login for all roles including GUEST and CASHIER", () => {
    expect(canAccessRoute("GUEST", "/").allowed).toBe(true);
    expect(canAccessRoute("CASHIER", "/").allowed).toBe(true);
    expect(canAccessRoute("PHARMACIST", "/").allowed).toBe(true);
    expect(canAccessRoute("GUEST", "/login").allowed).toBe(true);
    expect(canAccessRoute("CASHIER", "/login?mode=register").allowed).toBe(true);
  });

  it("normalizes trailing slashes on /store/ exact and prefix routes", () => {
    const cashierTrailing = canAccessRoute("CASHIER", "/store/");
    expect(cashierTrailing.allowed).toBe(false);
    expect(cashierTrailing.redirectTo).toBe("/store/pos");

    expect(canAccessRoute("PHARMACIST", "/store/").allowed).toBe(true);
    expect(canAccessRoute("GUEST", "/store/").allowed).toBe(false);
  });

  it("allows CASHIER to access /store/pos, /store/penjualan, /store/retur, and /store/pengaturan for profile, plus /store/stok/opname for physical count", () => {
    expect(canAccessRoute("CASHIER", "/store/pos").allowed).toBe(true);
    expect(canAccessRoute("CASHIER", "/store/penjualan").allowed).toBe(true);
    expect(canAccessRoute("CASHIER", "/store/retur").allowed).toBe(true);
    expect(canAccessRoute("CASHIER", "/store/pengaturan").allowed).toBe(true);
    expect(canAccessRoute("CASHIER", "/store/stok/opname").allowed).toBe(true);
    expect(canAccessRoute("CASHIER", "/store/stok").allowed).toBe(false);
  });

  it("redirects CASHIER away from managerial routes to /store/pos", () => {
    const dashCheck = canAccessRoute("CASHIER", "/store");
    expect(dashCheck.allowed).toBe(false);
    expect(dashCheck.redirectTo).toBe("/store/pos");

    const financeCheck = canAccessRoute("CASHIER", "/store/keuangan");
    expect(financeCheck.allowed).toBe(false);
    expect(financeCheck.redirectTo).toBe("/store/pos");

    const reportCheck = canAccessRoute("CASHIER", "/store/laporan");
    expect(reportCheck.allowed).toBe(false);
    expect(reportCheck.redirectTo).toBe("/store/pos");

    const supplierCheck = canAccessRoute("CASHIER", "/store/supplier");
    expect(supplierCheck.allowed).toBe(false);
    expect(supplierCheck.redirectTo).toBe("/store/pos");
  });

  it("allows PHARMACIST to access /store/pelayanan, /store/stok, /store/laporan, but not /store/keuangan", () => {
    expect(canAccessRoute("PHARMACIST", "/store/pelayanan").allowed).toBe(true);
    expect(canAccessRoute("PHARMACIST", "/store/stok").allowed).toBe(true);
    expect(canAccessRoute("PHARMACIST", "/store/laporan").allowed).toBe(true);
    expect(canAccessRoute("PHARMACIST", "/store").allowed).toBe(true);

    const finCheck = canAccessRoute("PHARMACIST", "/store/keuangan");
    expect(finCheck.allowed).toBe(false);
    expect(finCheck.redirectTo).toBe("/store");
  });

  it("allows FINANCE to access /store/keuangan and /store/pelanggan, but redirects from /store/pos", () => {
    expect(canAccessRoute("FINANCE", "/store/keuangan").allowed).toBe(true);
    expect(canAccessRoute("FINANCE", "/store/pelanggan").allowed).toBe(true);

    const posCheck = canAccessRoute("FINANCE", "/store/pos");
    expect(posCheck.allowed).toBe(false);
    expect(posCheck.redirectTo).toBe("/store/keuangan");
  });

  it("restricts GUEST strictly to /store/pengaturan inside /store (blocks /store/stok/opname)", () => {
    expect(canAccessRoute("GUEST", "/store/pengaturan?tab=profil").allowed).toBe(true);
    expect(canAccessRoute("GUEST", "/store/stok/opname").allowed).toBe(false);
    expect(canAccessRoute("GUEST", "/store/stok/opname").redirectTo).toBe("/store/pengaturan?tab=profil");
    expect(canAccessRoute("GUEST", "/store/pos").allowed).toBe(false);
    expect(canAccessRoute("GUEST", "/store/stok").allowed).toBe(false);
    expect(canAccessRoute("GUEST", "/store").allowed).toBe(false);
    expect(canAccessRoute("GUEST", "/store").redirectTo).toBe("/store/pengaturan?tab=profil");
  });
});

describe("RBAC Engine - API Access Control", () => {
  it("allows public endpoints for any role or unauthenticated callers", () => {
    expect(canAccessApi("GUEST", "/health", "GET").allowed).toBe(true);
    expect(canAccessApi("GUEST", "/auth/login", "POST").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/swagger", "GET").allowed).toBe(true);
  });

  it("allows CASHIER to sync sales and close shifts, but blocks debt payments", () => {
    expect(canAccessApi("CASHIER", "/pos/sync-sales", "POST").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/shifts/close", "POST").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/products", "GET").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/inventory/transfers/branch-products", "GET").allowed).toBe(true);
    // Cash mutation (kas keluar): diblokir untuk kasir biasa secara default
    const cashMutationCheck = canAccessApi("CASHIER", "/finance/cash-mutations", "POST");
    expect(cashMutationCheck.allowed).toBe(false);
    expect(cashMutationCheck.requiredPermission).toBe("finance:cashflow:manage");
    expect(cashMutationCheck.reason).toBe('Dibutuhkan akses "finance:cashflow:manage" untuk bisa melakukan aksi ini');

    // Jika owner mendelegasikan izin khusus finance:cashflow:manage di pengaturan, baru kasir bisa input
    expect(canAccessApi("CASHIER", "/finance/cash-mutations", "POST", ["finance:cashflow:manage"]).allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/products", "POST").allowed).toBe(false);

    const debtPayCheck = canAccessApi("CASHIER", "/finance/debt/pay", "POST");
    expect(debtPayCheck.allowed).toBe(false);
    expect(debtPayCheck.requiredPermission).toBe("finance:debt:pay");
    expect(debtPayCheck.reason).toBe('Dibutuhkan akses "finance:debt:pay" untuk bisa melakukan aksi ini');

    const sipnapCheck = canAccessApi("CASHIER", "/reports/sipnap", "GET");
    expect(sipnapCheck.allowed).toBe(false);
    expect(sipnapCheck.requiredPermission).toBe("reports:sipnap:export");
  });

  it("allows PHARMACIST to manage prescriptions and SIPNAP, but blocks finance debt payment", () => {
    expect(canAccessApi("PHARMACIST", "/prescriptions", "POST").allowed).toBe(true);
    expect(canAccessApi("PHARMACIST", "/reports/sipnap", "GET").allowed).toBe(true);

    expect(canAccessApi("PHARMACIST", "/finance/debt/pay", "POST").allowed).toBe(false);
  });

  it("allows FINANCE to process debt payments", () => {
    expect(canAccessApi("FINANCE", "/finance/debt/pay", "POST").allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/finance/cashflow", "POST").allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/shifts/open", "POST").allowed).toBe(false);
  });

  it("handles custom delegation for stock, opname, and strict explicit-grant adjust accurately", () => {
    // CASHIER dengan custom izin inventory:read saja
    const cashierRead = canAccessRoute("CASHIER", "/store/stok", ["inventory:read"]);
    expect(cashierRead.allowed).toBe(true);

    // POST /inventory/opname (Adjust Stok Langsung) DITOLAK untuk SEMUA role tanpa ceklis custom inventory:adjust
    for (const role of ["SUPERADMIN", "OWNER", "PHARMACIST", "INVENTORY", "CASHIER", "FINANCE", "GUEST"] as UserRole[]) {
      const blocked = canAccessApi(role, "/inventory/opname", "POST");
      expect(blocked.allowed).toBe(false);
      expect(blocked.requiredPermission).toBe("inventory:adjust");
    }

    // Bahkan dengan inventory:opname saja, Adjust Stok Langsung (POST /inventory/opname) tetap DITOLAK
    const opnameOnlyAdjustBlocked = canAccessApi("CASHIER", "/inventory/opname", "POST", [
      "inventory:read",
      "inventory:opname"
    ]);
    expect(opnameOnlyAdjustBlocked.allowed).toBe(false);
    expect(opnameOnlyAdjustBlocked.requiredPermission).toBe("inventory:adjust");

    // Baru diizinkan jika diberi ceklis khusus inventory:adjust
    expect(canAccessApi("SUPERADMIN", "/inventory/opname", "POST", ["inventory:adjust"]).allowed).toBe(true);
    expect(canAccessApi("OWNER", "/inventory/opname", "POST", ["inventory:adjust"]).allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/inventory/opname", "POST", ["inventory:read", "inventory:adjust"]).allowed).toBe(true);

    // Saat izin inventory:adjust dicabut (uncheck), akses adjust kembali ditolak
    const adjustRevoked = canAccessApi("CASHIER", "/inventory/opname", "POST", ["inventory:read"]);
    expect(adjustRevoked.allowed).toBe(false);
    expect(adjustRevoked.requiredPermission).toBe("inventory:adjust");

    // Approve / reject / recount hasil SO Kilat (/inventory/opname/:id/approve) tetap berjalan dengan izin inventory:opname
    expect(canAccessApi("SUPERADMIN", "/inventory/opname/doc-123/approve", "POST").allowed).toBe(true);
    expect(canAccessApi("OWNER", "/inventory/opname/doc-123/approve", "POST").allowed).toBe(true);
    expect(canAccessApi("PHARMACIST", "/inventory/opname/doc-123/approve", "POST").allowed).toBe(true);
    // INVENTORY tidak boleh approve/reject/recount SO secara default kecuali diberi ceklis custom inventory:opname
    expect(canAccessApi("INVENTORY", "/inventory/opname/doc-123/approve", "POST").allowed).toBe(false);
    expect(canAccessApi("INVENTORY", "/inventory/opname/doc-123/approve", "POST", ["inventory:opname"]).allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/inventory/opname/doc-123/approve", "POST", ["inventory:opname"]).allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/inventory/opname/doc-123/approve", "POST", ["inventory:read"]).allowed).toBe(false);

    // Staf operasional (termasuk CASHIER & INVENTORY tanpa inventory:opname) tetap diizinkan search & submit lembar hitung fisik via /inventory/quick-count
    expect(canAccessApi("CASHIER", "/inventory/quick-count/search", "GET").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/inventory/quick-count/submit", "POST").allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/inventory/quick-count/search", "GET").allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/inventory/quick-count/submit", "POST").allowed).toBe(true);
    // GUEST TIDAK diizinkan search maupun submit lembar hitung fisik
    expect(canAccessApi("GUEST", "/inventory/quick-count/search", "GET").allowed).toBe(false);
    expect(canAccessApi("GUEST", "/inventory/quick-count/submit", "POST").allowed).toBe(false);

    // Rekonsiliasi Stok Minus & Tukar Stok (Stock Swap) tetap jalan untuk PHARMACIST/INVENTORY/OWNER
    expect(canAccessApi("PHARMACIST", "/inventory/deficit-reconciliation", "GET").allowed).toBe(true);
    expect(canAccessApi("PHARMACIST", "/inventory/stock-swap", "POST").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/inventory/stock-swap", "POST").allowed).toBe(false);
    expect(canAccessApi("GUEST", "/inventory/deficit-reconciliation", "GET").allowed).toBe(false);

    // Koreksi SKU item faktur pembelian (purchase:invoice:receive)
    expect(canAccessApi("OWNER", "/purchases/inv-1/items/item-1/correct-sku", "POST").allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/purchases/inv-1/items/item-1/correct-sku", "POST").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/purchases/inv-1/items/item-1/correct-sku", "POST").allowed).toBe(false);
    expect(canAccessApi("FINANCE", "/purchases/inv-1/items/item-1/correct-sku", "POST").allowed).toBe(false);
  });

  it("enforces granular report permissions (reports:sales, reports:inventory, reports:financial, reports:sipnap)", () => {
    // Financial report: blocked for Pharmacist & Cashier, allowed for Finance & Owner
    const pharmFin = canAccessApi("PHARMACIST", "/reports/financial", "GET");
    expect(pharmFin.allowed).toBe(false);
    expect(pharmFin.requiredPermission).toBe("reports:financial:view");

    const cashFin = canAccessApi("CASHIER", "/reports/financial", "GET");
    expect(cashFin.allowed).toBe(false);

    const finFin = canAccessApi("FINANCE", "/reports/financial", "GET");
    expect(finFin.allowed).toBe(true);

    const ownerFin = canAccessApi("OWNER", "/reports/financial", "GET");
    expect(ownerFin.allowed).toBe(true);

    // Sales shift report: allowed for Pharmacist & Finance, blocked for Cashier & Inventory
    expect(canAccessApi("PHARMACIST", "/reports/sales-shifts", "GET").allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/reports/sales-shifts", "GET").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/reports/sales-shifts", "GET").allowed).toBe(false);
    expect(canAccessApi("INVENTORY", "/reports/sales-shifts", "GET").allowed).toBe(false);

    // Pareto inventory analysis: allowed for Inventory, Pharmacist & Owner, blocked for Cashier
    expect(canAccessApi("INVENTORY", "/reports/pareto", "GET").allowed).toBe(true);
    expect(canAccessApi("PHARMACIST", "/reports/pareto", "GET").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/reports/pareto", "GET").allowed).toBe(false);

    // SIPNAP export: allowed for Pharmacist & Owner, blocked for Finance & Cashier
    expect(canAccessApi("PHARMACIST", "/reports/sipnap", "GET").allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/reports/sipnap", "GET").allowed).toBe(false);
    expect(canAccessApi("CASHIER", "/reports/sipnap", "GET").allowed).toBe(false);
  });

  it("enforces tenant, organization, and staff management permissions (settings:tenant:edit, settings:users:manage)", () => {
    // User management: blocked for Cashier, Pharmacist, and Finance
    const cashUserGet = canAccessApi("CASHIER", "/users", "GET");
    expect(cashUserGet.allowed).toBe(false);
    expect(cashUserGet.requiredPermission).toBe("settings:users:manage");

    const pharmUserPost = canAccessApi("PHARMACIST", "/users", "POST");
    expect(pharmUserPost.allowed).toBe(false);
    expect(pharmUserPost.requiredPermission).toBe("settings:users:manage");

    const ownerUserPost = canAccessApi("OWNER", "/users", "POST");
    expect(ownerUserPost.allowed).toBe(true);

    // Tenant & Branch management: blocked for staff, allowed for Owner & Superadmin
    const pharmTenantPut = canAccessApi("PHARMACIST", "/tenant", "PUT");
    expect(pharmTenantPut.allowed).toBe(false);
    expect(pharmTenantPut.requiredPermission).toBe("settings:tenant:edit");

    const cashBranchPost = canAccessApi("CASHIER", "/branches", "POST");
    expect(cashBranchPost.allowed).toBe(false);
    expect(cashBranchPost.requiredPermission).toBe("settings:tenant:edit");

    const ownerTenantPut = canAccessApi("OWNER", "/tenant", "PUT");
    expect(ownerTenantPut.allowed).toBe(true);

    const ownerBranchPost = canAccessApi("OWNER", "/branches", "POST");
    expect(ownerBranchPost.allowed).toBe(true);

    // Edit cabang & kelola lokasi inventori: diizinkan untuk selain CASHIER & GUEST (scoping cabang diverifikasi backend)
    for (const role of ["SUPERADMIN", "OWNER", "PHARMACIST", "INVENTORY", "FINANCE"] as UserRole[]) {
      expect(canAccessApi(role, "/branches/branch-1", "PUT").allowed).toBe(true);
      expect(canAccessApi(role, "/inventory-locations", "POST").allowed).toBe(true);
      expect(canAccessApi(role, "/inventory-locations/loc-1", "PUT").allowed).toBe(true);
    }
    for (const role of ["CASHIER", "GUEST"] as UserRole[]) {
      expect(canAccessApi(role, "/branches/branch-1", "PUT").allowed).toBe(false);
      expect(canAccessApi(role, "/inventory-locations", "POST").allowed).toBe(false);
      expect(canAccessApi(role, "/inventory-locations/loc-1", "PUT").allowed).toBe(false);
    }

    // Jadwal shift cabang (/branch-shifts): baca boleh untuk POS/Settings, tulis/import khusus settings:tenant:edit
    expect(canAccessApi("CASHIER", "/branch-shifts", "GET").allowed).toBe(true);
    expect(canAccessApi("PHARMACIST", "/branch-shifts", "GET").allowed).toBe(true);
    expect(canAccessApi("OWNER", "/branch-shifts", "GET").allowed).toBe(true);
    expect(canAccessApi("SUPERADMIN", "/branch-shifts", "GET").allowed).toBe(true);

    expect(canAccessApi("CASHIER", "/branch-shifts", "POST").allowed).toBe(false);
    expect(canAccessApi("CASHIER", "/branch-shifts/s-1", "PUT").allowed).toBe(false);
    expect(canAccessApi("CASHIER", "/branch-shifts/s-1", "DELETE").allowed).toBe(false);
    expect(canAccessApi("PHARMACIST", "/branch-shifts/import", "POST").allowed).toBe(false);
    expect(canAccessApi("INVENTORY", "/branch-shifts", "POST").allowed).toBe(false);

    expect(canAccessApi("OWNER", "/branch-shifts", "POST").allowed).toBe(true);
    expect(canAccessApi("OWNER", "/branch-shifts/s-1", "PUT").allowed).toBe(true);
    expect(canAccessApi("OWNER", "/branch-shifts/s-1", "DELETE").allowed).toBe(true);
    expect(canAccessApi("OWNER", "/branch-shifts/import", "POST").allowed).toBe(true);
    expect(canAccessApi("SUPERADMIN", "/branch-shifts/import", "POST").allowed).toBe(true);
  });
});

describe("RBAC Engine - Navigation Menu Filtering", () => {
  const sampleMenuGroups = [
    {
      title: "OPERASIONAL",
      items: [
        { name: "Kasir POS", href: "/store/pos", permission: "pos:access" as PermissionKey },
        { name: "Riwayat Penjualan", href: "/store/penjualan", permission: "sales:read" as PermissionKey },
        { name: "Pelayanan Resep", href: "/store/pelayanan", permission: "prescription:read" as PermissionKey },
        { name: "Stok Obat", href: "/store/stok", permission: "inventory:read" as PermissionKey }
      ]
    },
    {
      title: "MANAJEMEN",
      items: [
        { name: "Dashboard", href: "/store", permission: "dashboard:view" as PermissionKey },
        { name: "Keuangan", href: "/store/keuangan", permission: "finance:read" as PermissionKey },
        { name: "Laporan", href: "/store/laporan", permission: "reports:view" as PermissionKey },
        { name: "Pengaturan Sistem", href: "/store/pengaturan", permission: "settings:tenant:edit" as PermissionKey }
      ]
    }
  ];

  it("filters menu groups for CASHIER: hides Pelayanan, Stok, and entire MANAJEMEN group", () => {
    const cashierGroups = filterNavigationGroups("CASHIER", sampleMenuGroups);
    expect(cashierGroups.length).toBe(1);
    expect(cashierGroups[0].title).toBe("OPERASIONAL");
    expect(cashierGroups[0].items.map((i) => i.name)).toEqual(["Kasir POS", "Riwayat Penjualan"]);
  });

  it("filters menu groups for PHARMACIST: displays Operasional and Laporan, hides Keuangan & Pengaturan Sistem", () => {
    const pharmacistGroups = filterNavigationGroups("PHARMACIST", sampleMenuGroups);
    expect(pharmacistGroups.length).toBe(2);

    const operasional = pharmacistGroups.find((g) => g.title === "OPERASIONAL");
    expect(operasional?.items.map((i) => i.name)).toEqual([
      "Kasir POS",
      "Riwayat Penjualan",
      "Pelayanan Resep",
      "Stok Obat"
    ]);

    const manajemen = pharmacistGroups.find((g) => g.title === "MANAJEMEN");
    expect(manajemen?.items.map((i) => i.name)).toEqual(["Dashboard", "Laporan"]);
  });

  it("keeps all menu groups for SUPERADMIN", () => {
    const adminGroups = filterNavigationGroups("SUPERADMIN", sampleMenuGroups);
    expect(adminGroups.length).toBe(2);
    expect(adminGroups[0].items.length).toBe(4);
    expect(adminGroups[1].items.length).toBe(4);
  });

  it("supports cross-role custom permission delegation (FINANCE <-> INVENTORY, CASHIER, GUEST)", () => {
    // 1. FINANCE diberi tugas INVENTORY (tanpa harus centang inventory:read terpisah)
    expect(canAccessRoute("FINANCE", "/store/stok", ["inventory:opname"]).allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/pos/bootstrap", "GET", ["inventory:opname"]).allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/inventory/ledger", "GET", ["inventory:opname"]).allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/inventory/opname/doc-1/approve", "POST", ["inventory:opname"]).allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/inventory/opname", "POST", ["inventory:opname"]).allowed).toBe(false);

    expect(canAccessRoute("FINANCE", "/store/pengiriman", ["inventory:transfer"]).allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/inventory/transfers", "GET", ["inventory:transfer"]).allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/inventory/transfers/branch-products", "GET", ["inventory:transfer"]).allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/inventory/transfers", "POST", ["inventory:transfer"]).allowed).toBe(true);

    // FINANCE default buka /store/pembelian termasuk konsinyasi tidak boleh 403
    expect(canAccessApi("FINANCE", "/consignments", "GET").allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/purchases", "POST", ["purchase:invoice:receive"]).allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/purchase-orders", "POST", ["purchase:order:create"]).allowed).toBe(true);

    // FINANCE diberi retur supplier
    expect(canAccessRoute("FINANCE", "/store/retur", ["returns:supplier:process"]).allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/returns", "GET", ["returns:supplier:process"]).allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/returns/supplier", "POST", ["returns:supplier:process"]).allowed).toBe(true);

    // 2. INVENTORY diberi tugas FINANCE (buku kas, shift rekonsiliasi, bayar hutang, tagih piutang, laporan keuangan)
    expect(canAccessRoute("INVENTORY", "/store/keuangan", ["finance:read"]).allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/finance/cashflow", "GET", ["finance:read"]).allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/shifts", "GET", ["finance:read"]).allowed).toBe(true);

    expect(canAccessRoute("INVENTORY", "/store/keuangan", ["finance:cashflow:manage"]).allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/finance/cash-mutations", "POST", ["finance:cashflow:manage"]).allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/finance/cash-mutations/123", "DELETE", ["finance:cashflow:manage"]).allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/finance/qris-payout", "POST", ["finance:cashflow:manage"]).allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/shifts/close", "POST", ["finance:cashflow:manage"]).allowed).toBe(true);

    expect(canAccessApi("INVENTORY", "/finance/debt-payments", "POST", ["finance:debt:pay"]).allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/finance/debt-payments/123", "DELETE", ["finance:debt:pay"]).allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/finance/debt-payments", "GET", ["finance:debt:pay"]).allowed).toBe(true);

    expect(canAccessRoute("INVENTORY", "/store/pelanggan", ["finance:receivable:collect"]).allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/customers", "GET", ["finance:receivable:collect"]).allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/customers/receivables", "GET", ["finance:receivable:collect"]).allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/customers/receivables/pay", "POST", ["finance:receivable:collect"]).allowed).toBe(true);

    expect(canAccessRoute("INVENTORY", "/store/laporan", ["reports:financial:view"]).allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/reports/financial", "GET", ["reports:financial:view"]).allowed).toBe(true);

    // 3. INVENTORY default buka /store/stok -> /pos/bootstrap tidak boleh 403
    expect(canAccessApi("INVENTORY", "/pos/bootstrap", "GET").allowed).toBe(true);

    // 4. CASHIER default akses /notifications & delegasi resep
    expect(canAccessApi("CASHIER", "/notifications", "GET").allowed).toBe(true);
    expect(canAccessRoute("CASHIER", "/store/pelayanan", ["prescription:verify"]).allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/prescriptions", "GET", ["prescription:verify"]).allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/prescriptions/rx-1/verify", "PATCH", ["prescription:verify"]).allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/prescriptions/rx-1/dispense", "POST", ["prescription:verify"]).allowed).toBe(true);

    // 5. GUEST dengan customPermissions dapat membuka rute yang didelegasikan
    expect(canAccessRoute("GUEST", "/store/stok").allowed).toBe(false);
    expect(canAccessRoute("GUEST", "/store/stok", ["inventory:read"]).allowed).toBe(true);
    expect(canAccessApi("GUEST", "/pos/bootstrap", "GET", ["inventory:read"]).allowed).toBe(true);

    // 6. Realtime SSE POS Events & Sync Delta RBAC (positif & negatif)
    expect(canAccessApi("CASHIER", "/pos/events", "GET").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/pos/sync-delta", "GET").allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/pos/events", "GET").allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/pos/events", "GET").allowed).toBe(false);
    expect(canAccessApi("GUEST", "/pos/events", "GET").allowed).toBe(false);
    expect(canAccessApi("GUEST", "/pos/sync-delta", "GET").allowed).toBe(false);
  });

  it("normalizes legacy store actionUrl values to /store prefix", () => {
    expect(normalizeStoreActionUrl(null)).toBe("/store");
    expect(normalizeStoreActionUrl("/")).toBe("/store");
    expect(normalizeStoreActionUrl("/#notifikasi")).toBe("/store#notifikasi");
    expect(normalizeStoreActionUrl("/stok")).toBe("/store/stok");
    expect(normalizeStoreActionUrl("/stok/opname?branch_id=1")).toBe("/store/stok/opname?branch_id=1");
    expect(normalizeStoreActionUrl("/pembelian?tab=faktur")).toBe("/store/pembelian?tab=faktur");
    expect(normalizeStoreActionUrl("/pengiriman")).toBe("/store/pengiriman");
    expect(normalizeStoreActionUrl("/store/stok")).toBe("/store/stok");
    expect(normalizeStoreActionUrl("/login")).toBe("/login");
    expect(normalizeStoreActionUrl("https://apoteku.com")).toBe("https://apoteku.com");
  });

  it("allows active staff roles to access /store/manual while keeping GUEST without customPermissions restricted", () => {
    for (const role of ["SUPERADMIN", "OWNER", "PHARMACIST", "CASHIER", "INVENTORY", "FINANCE"] as UserRole[]) {
      expect(canAccessRoute(role, "/store/manual").allowed).toBe(true);
      expect(canAccessRoute(role, "/store/manual?tab=pos-checkout").allowed).toBe(true);
    }

    const guestManual = canAccessRoute("GUEST", "/store/manual");
    expect(guestManual.allowed).toBe(false);
    expect(guestManual.redirectTo).toBe("/store/pengaturan?tab=profil");

    expect(canAccessRoute("GUEST", "/store/manual", ["pos:access"]).allowed).toBe(true);
  });

  it("allows FINANCE, OWNER, and SUPERADMIN to view /store/audit by default, while restricting PHARMACIST and INVENTORY unless explicitly granted", () => {
    for (const role of ["SUPERADMIN", "OWNER", "FINANCE"] as UserRole[]) {
      expect(canAccessRoute(role, "/store/audit").allowed).toBe(true);
    }
    for (const role of ["PHARMACIST", "INVENTORY", "CASHIER", "GUEST"] as UserRole[]) {
      expect(canAccessRoute(role, "/store/audit").allowed).toBe(false);
    }

    // PHARMACIST & INVENTORY bisa akses jika diberi izin manual reports:financial:view
    expect(canAccessRoute("PHARMACIST", "/store/audit", ["reports:financial:view"]).allowed).toBe(true);
    expect(canAccessRoute("INVENTORY", "/store/audit", ["reports:financial:view"]).allowed).toBe(true);

    // FINANCE dapat membaca seluruh data pendukung /store/audit tanpa 403
    expect(canAccessApi("FINANCE", "/sales", "GET").allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/shifts", "GET").allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/finance/cashflow", "GET").allowed).toBe(true);
    expect(canAccessApi("FINANCE", "/inventory/opname", "GET").allowed).toBe(true);

    // FINANCE tetap DITOLAK melakukan mutasi/adjust opname tanpa izin khusus
    expect(canAccessApi("FINANCE", "/inventory/opname", "POST").allowed).toBe(false);
    expect(canAccessApi("FINANCE", "/inventory/opname/doc-1/approve", "POST").allowed).toBe(false);
  });
});
