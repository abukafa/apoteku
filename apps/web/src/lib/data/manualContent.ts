export type ManualCategory = "SEMUA" | "MEMULAI" | "OPERASIONAL" | "LOGISTIK" | "KEUANGAN";

export interface PortalModuleOverview {
  id: string;
  title: string;
  route: string;
  category: Exclude<ManualCategory, "SEMUA">;
  roles: string[];
  summary: string;
  highlights: string[];
}

export interface ManualScreenshot {
  src: string;
  alt: string;
  caption?: string;
}

export interface ManualStep {
  title: string;
  detail: string;
  screenshot?: ManualScreenshot;
}

export interface ManualChapter {
  id: string;
  title: string;
  category: Exclude<ManualCategory, "SEMUA">;
  targetRoles: string;
  relatedRoute: string;
  status: "tersedia" | "bertahap";
  summary: string;
  screenshot?: ManualScreenshot;
  steps: ManualStep[];
  tips?: string;
}

export interface PortalWorkspaceRoadmap {
  prefix: string;
  name: string;
  status: "aktif" | "segera";
  description: string;
}

export const PORTAL_WORKSPACES: PortalWorkspaceRoadmap[] = [
  {
    prefix: "/store",
    name: "Portal Operasional Apotek",
    status: "aktif",
    description: "Kasir POS Offline-First, pelayanan resep, stok FEFO & opname HP, pengadaan PBF, keuangan, dan pelaporan SIPNAP."
  },
  {
    prefix: "/tenant",
    name: "Portal Manajemen Tenant",
    status: "segera",
    description: "Disiapkan untuk pengelolaan profil multi-tenant terpusat, langganan, serta konsolidasi cabang lintas organisasi."
  },
  {
    prefix: "/maintenance",
    name: "Portal System Maintenance",
    status: "segera",
    description: "Disiapkan untuk pemantauan kesehatan server, migrasi skema database, pencadangan, dan utilitas diagnostik administrator."
  }
];

export const APP_MODULE_OVERVIEWS: PortalModuleOverview[] = [
  {
    id: "pos",
    title: "Kasir POS Offline-First",
    route: "/store/pos",
    category: "OPERASIONAL",
    roles: ["Kasir", "Apoteker", "Owner"],
    summary: "Terminal penjualan cepat dengan alokasi batch FEFO otomatis, multi-tier harga, dan penyimpanan lokal IndexedDB saat offline.",
    highlights: ["Shortcut keyboard F2–F12", "Tahan & panggil antrean", "Cetak struk thermal 58/80mm"]
  },
  {
    id: "pelayanan",
    title: "Pelayanan & Resep Dokter",
    route: "/store/pelayanan",
    category: "OPERASIONAL",
    roles: ["Apoteker", "Owner"],
    summary: "Skrining resep klinis, peracikan kapsul/puyer, kalkulasi Tuslah & Embalase, cetak etiket Putih/Biru, serta log PIO.",
    highlights: ["Etiket Obat Dalam & Luar", "Upload foto resep fisik", "Rekam edukasi PIO"]
  },
  {
    id: "stok",
    title: "Stok Obat, Batch FEFO & QR Opname",
    route: "/store/stok",
    category: "OPERASIONAL",
    roles: ["Gudang", "Apoteker", "Semua Staf (Opname)"],
    summary: "Pemantauan stok multi-satuan per lokasi depo, kartu stok double-entry, defekta ED, dan pencacahan fisik via kamera HP.",
    highlights: ["Scan QR ke /store/stok/opname", "Approval supervisor", "Rekonsiliasi stok minus"]
  },
  {
    id: "pembelian",
    title: "Pembelian PBF, SP & Konsinyasi",
    route: "/store/pembelian",
    category: "LOGISTIK",
    roles: ["Gudang", "Apoteker", "Keuangan"],
    summary: "Penerbitan Surat Pesanan (Reguler/Prekursor/OOT/Psikotropika), input faktur PBF multi-batch, pembelian langsung, dan konsinyasi.",
    highlights: ["Hitung otomatis TOP jatuh tempo", "Update harga katalog", "Audit bukti penerimaan"]
  },
  {
    id: "pengiriman",
    title: "Mutasi & Retur Barang",
    route: "/store/pengiriman",
    category: "LOGISTIK",
    roles: ["Gudang", "Apoteker", "Kasir"],
    summary: "Transfer stok antar cabang dengan verifikasi fisik penerima, serta penanganan retur pelanggan maupun klaim Nota Kredit PBF.",
    highlights: ["Handshake kirim vs terima", "Pemisahan rak karantina", "Klaim Nota Kredit PBF"]
  },
  {
    id: "keuangan",
    title: "Keuangan, Audit & SIPNAP",
    route: "/store/keuangan",
    category: "KEUANGAN",
    roles: ["Keuangan", "Apoteker", "Owner"],
    summary: "Buku kas harian, tutup & rekonsiliasi shift kasir, pelunasan hutang/piutang, serta laporan laba rugi dan SIPNAP Kemenkes.",
    highlights: ["Rekonsiliasi uang fisik laci", "Laporan Narkotika & Psikotropika", "Analisis Pareto ABC"]
  }
];

export const MANUAL_CHAPTERS: ManualChapter[] = [
  {
    id: "getting-started",
    title: "1. Memulai: Registrasi Akun, Login & Aktivasi Hak Akses",
    category: "MEMULAI",
    targetRoles: "Semua Pengguna Baru, Superadmin, Owner",
    relatedRoute: "/login",
    status: "tersedia",
    summary: "Panduan mendaftarkan akun staf baru, penetapan peran oleh Owner/Superadmin, dan alur masuk ke ruang kerja cabang.",
    screenshot: {
      src: "/img/mockup/ui-dashboard.png",
      alt: "Dashboard Portal Operasional Store Apoteku",
      caption: "Halaman beranda portal /store yang terbuka setelah peran staf diaktifkan oleh Owner/Superadmin."
    },
    steps: [
      {
        title: "Buka halaman Masuk (/login)",
        detail: "Gunakan mode 'Daftar Akun Baru' bagi staf yang belum memiliki akun. Pengguna pertama pada sistem kosong otomatis menjadi Superadmin."
      },
      {
        title: "Aktivasi Peran dari Tamu (Guest)",
        detail: "Akun pendaftar baru berstatus Tamu hanya dapat membuka Profil (/store/pengaturan?tab=profil) sampai Owner/Superadmin menetapkan peran (Kasir, Apoteker, Gudang, Keuangan) di tab Pengguna."
      },
      {
        title: "Pemilihan Cabang Otomatis",
        detail: "Staf cabang tunggal otomatis terkunci ke cabang penugasan, sedangkan Owner/Superadmin dapat berganti cabang aktif pada pemilih cabang di tiap halaman."
      }
    ],
    tips: "Jika halaman POS (/store/pos) mengalami kendala internet saat jam sibuk, sesi aktif dan kunci PIN tetap tersimpan secara lokal."
  },
  {
    id: "pos-checkout",
    title: "2. Transaksi Kasir POS & Mode Offline",
    category: "OPERASIONAL",
    targetRoles: "Kasir, Apoteker",
    relatedRoute: "/store/pos",
    status: "tersedia",
    summary: "Langkah membuka shift kasir, mencari obat, memilih paket atau resep, menyelesaikan pembayaran, dan sinkronisasi data offline.",
    screenshot: {
      src: "/img/mockup/ui-kasir.png",
      alt: "Terminal Kasir POS Offline-First Apoteku",
      caption: "Layar utama Terminal Kasir POS (/store/pos) dengan shortcut F2–F12 dan alokasi batch FEFO otomatis."
    },
    steps: [
      {
        title: "Buka Shift Kasir (F10)",
        detail: "Sebelum transaksi pertama, buka shift kasir dan masukkan modal awal uang tunai laci."
      },
      {
        title: "Tambah Item & Atur Satuan",
        detail: "Scan barcode atau cari nama/zat aktif obat di kolom pencarian. Sistem otomatis memilih batch dengan kedaluwarsa terdekat (FEFO)."
      },
      {
        title: "Pembayaran & Cetak Struk",
        detail: "Pilih metode Tunai, QRIS, EDC, Transfer, atau Tempo, lalu cetak struk thermal. Jika internet terputus, transaksi tetap masuk antrean lokal dan tersinkron otomatis saat online."
      }
    ],
    tips: "Gunakan tombol F7 untuk memanggil kembali transaksi yang ditahan (Held Cart) atau F9 untuk membuka halaman Retur."
  },
  {
    id: "stok-opname",
    title: "3. Stok Opname Cepat via QR Code HP",
    category: "OPERASIONAL",
    targetRoles: "Semua Staf (Pencacah) & Supervisor/Apoteker (Persetujuan)",
    relatedRoute: "/store/stok/opname",
    status: "tersedia",
    summary: "Cara melakukan hitung fisik rak obat menggunakan kamera smartphone tanpa mengganggu transaksi kasir.",
    screenshot: {
      src: "/img/mockup/ui-opname.png",
      alt: "Tampilan Stok Opname QR Mobile Apoteku",
      caption: "Antarmuka mobile pencacahan stok fisik (/store/stok/opname) via pemindaian QR Code HP."
    },
    steps: [
      {
        title: "Scan QR Opname dari Modul Stok",
        detail: "Supervisor membuka /store/stok lalu menekan tombol QR Opname HP agar staf memindai URL /store/stok/opname dengan cabang yang tepat.",
        screenshot: {
          src: "/img/mockup/ui-stok.png",
          alt: "Halaman Manajemen Stok & Batch FEFO Apoteku",
          caption: "Daftar stok depo & tombol QR Opname HP di modul /store/stok."
        }
      },
      {
        title: "Hitung Fisik & Kirim Draft",
        detail: "Staf memindai barcode rak/obat dan menginput jumlah fisik per batch. Hasil hitungan dikirim sebagai draf pending."
      },
      {
        title: "Review & Approve Selisih",
        detail: "Apoteker/Supervisor memeriksa daftar pending opname di /store/stok dan menyetujui penyesuaian agar tercatat ke stock_ledger."
      }
    ]
  },
  {
    id: "pembelian-pbf",
    title: "4. Pembuatan Surat Pesanan (SP) & Faktur Masuk PBF",
    category: "LOGISTIK",
    targetRoles: "Gudang, Apoteker",
    relatedRoute: "/store/pembelian",
    status: "bertahap",
    summary: "Panduan lengkap penyusunan SP Reguler/Prekursor/OOT/Psikotropika, konversi SP ke faktur masuk PBF, dan pencatatan batch baru.",
    steps: [
      {
        title: "Penerbitan SP & Cetak 4 Rangkap",
        detail: "Dokumentasi langkah detail pembuatan SP sesuai regulasi Kemenkes sedang dilengkapi bertahap."
      },
      {
        title: "Input Faktur Multi-Batch & TOP",
        detail: "Panduan verifikasi HNA, diskon bertingkat, PPN 11%, serta pembaruan harga jual katalog sedang dilengkapi bertahap."
      }
    ]
  },
  {
    id: "pelayanan-resep",
    title: "5. Skrining Resep, Peracikan & Pelaporan SIPNAP",
    category: "OPERASIONAL",
    targetRoles: "Apoteker",
    relatedRoute: "/store/pelayanan",
    status: "bertahap",
    summary: "Prosedur verifikasi klinis resep dokter, cetak etiket putih/biru, edukasi PIO, dan rekonsiliasi laporan bulanan SIPNAP.",
    steps: [
      {
        title: "Skrining Resep & Racikan",
        detail: "Panduan detail alur skrining administratif/klinis dan perhitungan Tuslah/Embalase sedang dilengkapi bertahap."
      },
      {
        title: "Export & Validasi SIPNAP",
        detail: "Panduan pemeriksaan saldo awal/akhir Narkotika dan Psikotropika di /store/laporan sedang dilengkapi bertahap."
      }
    ]
  },
  {
    id: "keuangan-shift",
    title: "6. Rekonsiliasi Shift Kasir, Kas Kecil & Hutang PBF",
    category: "KEUANGAN",
    targetRoles: "Keuangan, Owner",
    relatedRoute: "/store/keuangan",
    status: "bertahap",
    summary: "Tata cara tutup shift kasir, validasi selisih setoran uang laci, pengeluaran kas kecil, serta pelunasan hutang distributor.",
    steps: [
      {
        title: "Audit Tutup Shift & Setoran Laci",
        detail: "Panduan rinci pencocokan uang tunai sistem vs aktual fisik sedang dilengkapi bertahap."
      },
      {
        title: "Pelunasan Faktur PBF & Piutang",
        detail: "Panduan pencatatan bukti pelunasan (RLH) dan penagihan piutang pelanggan sedang dilengkapi bertahap."
      }
    ]
  }
];
