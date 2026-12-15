export type OfflineCapability = "full" | "readonly" | "online_only";

export interface OfflineRoutePolicy {
  prefix: string;
  capability: OfflineCapability;
  exact?: boolean;
  offlineNoticeTitle: string;
  offlineNoticeReason: string;
  allowedTabs?: readonly string[];
  lockedTabs?: readonly string[];
}

export interface OfflineRouteAccessResult {
  allowed: boolean;
  capability: OfflineCapability;
  isReadOnly: boolean;
  policy: OfflineRoutePolicy;
}

/**
 * Sumber kebenaran terpusat untuk menentukan modul /store/* mana saja yang dapat dibuka saat offline.
 * Modul baru yang kelak mendukung offline cukup didaftarkan di array ini.
 * Rute lain di luar daftar otomatis berstatus fail-closed ("online_only").
 */
export const OFFLINE_ROUTE_POLICIES: readonly OfflineRoutePolicy[] = [
  {
    prefix: "/store/pos",
    capability: "full",
    offlineNoticeTitle: "Terminal Kasir Offline-First",
    offlineNoticeReason:
      "Transaksi kasir, pencarian katalog, alokasi FEFO, cetak struk, dan buka/tutup shift tetap berjalan dari database lokal Dexie."
  },
  {
    prefix: "/store/penjualan",
    capability: "readonly",
    allowedTabs: ["SEMUA", "VOID", "HOLD", "VOID_ITEMS"],
    lockedTabs: [],
    offlineNoticeTitle: "Riwayat Penjualan Lokal (Read-Only)",
    offlineNoticeReason:
      "Saat offline, Anda dapat meninjau antrean transaksi lokal, draft HOLD, serta snapshot nota void & item dinolkan. Aksi void, retur, dan audit server membutuhkan koneksi online."
  },
  {
    prefix: "/store/pelayanan",
    capability: "readonly",
    allowedTabs: ["resep", "etiket", "konseling"],
    lockedTabs: [],
    offlineNoticeTitle: "Pelayanan & Resep (Read-Only)",
    offlineNoticeReason:
      "Saat offline, Anda dapat melihat riwayat resep, histori PIO/konseling, dan mencetak ulang e-etiket dari snapshot lokal. Pembuatan resep, verifikasi, dan penyerahan obat membutuhkan koneksi online."
  },
  {
    prefix: "/store/stok/opname",
    capability: "online_only",
    offlineNoticeTitle: "Stok Opname Membutuhkan Koneksi",
    offlineNoticeReason:
      "Pemindaian dan pengiriman hasil stok opname fisik harus tersambung langsung ke server agar kartu stok & audit batch tetap konsisten."
  },
  {
    prefix: "/store/stok",
    capability: "readonly",
    allowedTabs: ["katalog", "ed_defekta", "paket"],
    lockedTabs: ["kartu_stok", "riwayat_opname", "rekonsiliasi_minus"],
    offlineNoticeTitle: "Katalog, ED & Paket Bundling (Read-Only)",
    offlineNoticeReason:
      "Saat offline, Anda dapat meninjau katalog obat, saldo stok lokal, batch mendekati ED, dan daftar paket bundling. Mutasi, kartu stok, dan opname memerlukan koneksi online."
  },
  {
    prefix: "/store/pengaturan",
    capability: "readonly",
    allowedTabs: ["profil", "printer", "diagnostik"],
    lockedTabs: ["apotek", "cabang", "pengguna", "layanan_kurir"],
    offlineNoticeTitle: "Pengaturan Terbatas (Offline)",
    offlineNoticeReason:
      "Saat offline, Anda tetap dapat meninjau Profil Akun (read-only), menguji Printer POS lokal, dan memeriksa Diagnostik Storage. Perubahan profil apotek, cabang, kurir, dan pengguna memerlukan koneksi online."
  },
  {
    prefix: "/store/manual",
    capability: "readonly",
    offlineNoticeTitle: "User Manual & SOP Internal",
    offlineNoticeReason:
      "Seluruh panduan operasional apotek tersimpan lokal dan dapat dibaca kapan saja termasuk saat perangkat offline."
  },
  {
    prefix: "/store",
    exact: true,
    capability: "readonly",
    offlineNoticeTitle: "Ringkasan Operasional Lokal",
    offlineNoticeReason:
      "Menampilkan status koneksi, shift kasir lokal, serta antrean sinkronisasi saat internet belum tersambung."
  }
];

const DEFAULT_ONLINE_ONLY_POLICY: OfflineRoutePolicy = {
  prefix: "/store",
  capability: "online_only",
  offlineNoticeTitle: "Halaman Ini Membutuhkan Koneksi Internet",
  offlineNoticeReason:
    "Modul back-office, pengadaan, keuangan, dan laporan memerlukan koneksi langsung ke server agar tidak terjadi selisih data antar cabang."
};

export function normalizeOfflinePath(pathname?: string | null): string {
  const raw = String(pathname || "/").split(/[?#]/)[0].trim();
  if (!raw || raw === "/") return "/";
  return raw.length > 1 && raw.endsWith("/") ? raw.slice(0, -1) : raw;
}

export function getOfflineRoutePolicy(pathname?: string | null): OfflineRoutePolicy {
  const norm = normalizeOfflinePath(pathname);

  // Urutkan longest prefix first agar sub-rute spesifik (mis. /store/stok/opname) mengalahkan /store/stok
  const sorted = [...OFFLINE_ROUTE_POLICIES].sort((a, b) => b.prefix.length - a.prefix.length);

  for (const policy of sorted) {
    if (policy.exact) {
      if (norm === policy.prefix) return policy;
    } else if (norm === policy.prefix || norm.startsWith(`${policy.prefix}/`)) {
      return policy;
    }
  }

  return {
    ...DEFAULT_ONLINE_ONLY_POLICY,
    prefix: norm
  };
}

export function evaluateOfflineRouteAccess(
  pathname: string | null | undefined,
  isOnline: boolean
): OfflineRouteAccessResult {
  const policy = getOfflineRoutePolicy(pathname);

  if (isOnline) {
    return {
      allowed: true,
      capability: policy.capability,
      isReadOnly: false,
      policy
    };
  }

  return {
    allowed: policy.capability !== "online_only",
    capability: policy.capability,
    isReadOnly: policy.capability === "readonly",
    policy
  };
}

export function isOfflineTabAllowed(
  pathname: string | null | undefined,
  tabKey: string,
  isOnline: boolean
): boolean {
  if (isOnline) return true;
  const policy = getOfflineRoutePolicy(pathname);
  if (policy.capability === "online_only") return false;
  if (policy.lockedTabs && policy.lockedTabs.includes(tabKey)) return false;
  if (policy.allowedTabs && policy.allowedTabs.length > 0) {
    return policy.allowedTabs.includes(tabKey);
  }
  return true;
}
