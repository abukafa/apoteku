/**
 * Resolver Deskripsi Error Dinamis (4xx, 5xx, Maintenance, Suspended, Blocked, DB Down, Offline)
 */
import {
  classifyErrorCode,
  detectErrorZone,
  formatMaintenanceSchedule,
  isUsefulRealMessage,
  type DynamicErrorInput,
  type ErrorTone,
  type ResolvedDynamicError
} from "./http-error-types.js";

export * from "./http-error-types.js";

export function resolveDynamicError(input: DynamicErrorInput): ResolvedDynamicError {
  const zone = input.zone || detectErrorZone(input.path);
  const kind = classifyErrorCode(input);
  const zoneLabel =
    zone === "console" ? "Apoteku Console" : zone === "store" ? "Portal Apotek" : "Apoteku.id";

  const rawMsg = String(input.message || "").trim();
  const hasRealMsg = isUsefulRealMessage(rawMsg);
  const cleanPath = String(input.path || "/").trim() || "/";
  const cleanRole = String(input.userRole || "").trim().toUpperCase();
  const cleanPerm = String(input.requiredPermission || "").trim();
  const cleanSub = String(input.subdomain || "").trim();
  const cleanRoot = String(input.rootDomain || "apoteku.id").trim();
  const scheduledRaw = input.scheduledAt || input.healthProbe?.maintenance?.scheduledAt || null;
  const scheduledAtFormatted = formatMaintenanceSchedule(scheduledRaw);

  let statusCode = Number(input.status || 0);
  let statusLabel = statusCode > 0 ? String(statusCode) : "ERR";
  let badge = "Gangguan Sistem";
  let title = "Terjadi Kesalahan";
  let description = hasRealMsg
    ? rawMsg
    : "Sistem mengalami kendala saat memproses permintaan Anda.";
  let causes: string[] = [];
  let tips: string[] = [];
  let tone: ErrorTone = "rose";
  let retryable = true;
  let showHealthStatus = false;
  let showMaintenanceSchedule = false;

  switch (kind) {
    case "MAINTENANCE_MODE": {
      statusCode = 503;
      statusLabel = "503";
      badge = "Pemeliharaan Sistem (Maintenance)";
      title = "Sistem Sedang Dalam Pemeliharaan";
      description =
        input.healthProbe?.maintenance?.message ||
        (hasRealMsg ? rawMsg : "Tim teknis sedang melakukan pembaruan dan pemeliharaan sistem terjadwal.");
      causes = [
        "Administrator platform mengaktifkan Mode Pemeliharaan untuk pembaruan aplikasi atau migrasi database.",
        "Seluruh transaksi operasional toko dibekukan sementara demi menjaga integritas data stok & keuangan."
      ];
      tips = [
        scheduledAtFormatted
          ? `Perkiraan jadwal pemeliharaan: ${scheduledAtFormatted}.`
          : "Tunggu beberapa menit lalu klik tombol Cek Status Pemeliharaan.",
        "Halaman akan otomatis kembali normal setelah pemeliharaan dinonaktifkan."
      ];
      tone = "indigo";
      showHealthStatus = true;
      showMaintenanceSchedule = true;
      break;
    }

    case "BLOCKED_SUBDOMAIN": {
      statusCode = 403;
      statusLabel = "403";
      badge = "Subdomain Tidak Terdaftar";
      title = "Akses Subdomain Diblokir";
      description = hasRealMsg
        ? rawMsg
        : cleanSub
          ? `Subdomain ${cleanSub}.${cleanRoot} belum terdaftar atau sedang tidak aktif pada sistem ${cleanRoot}.`
          : `Subdomain yang Anda akses tidak terdaftar atau tidak aktif di sistem ${cleanRoot}.`;
      causes = [
        "Alamat subdomain salah ketik (typo) atau belum didaftarkan di Platform Console.",
        "Subdomain tenant sedang dinonaktifkan oleh administrator platform."
      ];
      tips = [
        `Periksa kembali ejaan alamat apotek Anda atau kembali ke beranda ${cleanRoot}.`,
        "Hubungi administrator tenant untuk memastikan alamat portal resmi apotek."
      ];
      retryable = false;
      break;
    }

    case "TENANT_SUSPENDED":
    case "TENANT_INACTIVE": {
      statusCode = 403;
      statusLabel = "403";
      badge = kind === "TENANT_INACTIVE" ? "Apotek Nonaktif" : "Langganan Ditangguhkan";
      title =
        kind === "TENANT_INACTIVE"
          ? "Akun Apotek Sedang Nonaktif"
          : "Akses Operasional Apotek Dibekukan Sementara";
      description = hasRealMsg
        ? rawMsg
        : kind === "TENANT_INACTIVE"
          ? "Status organisasi apotek ini sedang dinonaktifkan oleh administrator platform sehingga modul operasional tidak dapat diakses."
          : "Langganan apotek sedang ditangguhkan (SUSPENDED) sehingga modul kasir, stok, pembelian, dan laporan dibekukan sementara.";
      causes =
        kind === "TENANT_INACTIVE"
          ? ["Tenant dinonaktifkan secara administratif melalui Apoteku Console."]
          : [
              "Masa aktif langganan telah berakhir atau terdapat tagihan yang melewati jatuh tempo.",
              "Akses operasional akan pulih otomatis segera setelah tagihan terverifikasi."
            ];
      tips =
        kind === "TENANT_INACTIVE"
          ? ["Hubungi tim support platform Apoteku untuk pengaktifan kembali tenant."]
          : [
              "Owner dapat membuka Billing Console untuk menyelesaikan atau mengonfirmasi pembayaran.",
              "Staf apotek dapat menghubungi Owner agar layanan segera diaktifkan kembali."
            ];
      tone = "amber";
      break;
    }

    case "TENANT_MISMATCH": {
      statusCode = 403;
      statusLabel = "403";
      badge = "Isolasi Tenant";
      title = "Akun Tidak Cocok Dengan Portal Ini";
      description = hasRealMsg
        ? rawMsg
        : "Sesi akun Anda terdaftar pada apotek lain dan tidak diizinkan mengakses subdomain apotek ini.";
      causes = [
        "Anda membuka subdomain apotek lain saat masih menyimpan sesi login sebelumnya.",
        "Identitas tenant pada sesi browser tidak cocok dengan kepemilikan akun di database."
      ];
      tips = ["Klik Masuk Kembali lalu login melalui subdomain resmi apotek Anda."];
      retryable = false;
      break;
    }

    case "FORBIDDEN": {
      statusCode = 403;
      statusLabel = "403";
      badge = "Akses Ditolak (RBAC)";
      title =
        zone === "console"
          ? "Akses Apoteku Console Ditolak"
          : "Anda Tidak Memiliki Izin Membuka Halaman Ini";
      const permNote = cleanPerm ? ` (izin diperlukan: ${cleanPerm})` : "";
      const roleNote = cleanRole ? `Peran aktif Anda adalah ${cleanRole}` : "Peran akun Anda saat ini";
      description = hasRealMsg
        ? rawMsg
        : `${roleNote} dan tidak memiliki wewenang mengakses rute ${cleanPath}${permNote}.`;
      causes = [
        cleanPerm
          ? `Rute atau aksi ini mensyaratkan hak akses "${cleanPerm}".`
          : `Halaman ${cleanPath} dibatasi hanya untuk peran tertentu di ${zoneLabel}.`,
        "Pemilik apotek (Owner) belum mencentang izin tambahan untuk akun Anda."
      ];
      tips = [
        "Kembali ke halaman utama sesuai peran Anda.",
        "Minta Owner / Superadmin mengaktifkan hak akses terkait di menu Pengaturan → Pengguna & Akses."
      ];
      tone = "amber";
      retryable = false;
      break;
    }

    case "UNAUTHORIZED":
    case "ACCOUNT_INACTIVE": {
      statusCode = 401;
      statusLabel = "401";
      badge = kind === "ACCOUNT_INACTIVE" ? "Akun Nonaktif" : "Sesi Tidak Valid";
      title = kind === "ACCOUNT_INACTIVE" ? "Akun Pengguna Tidak Aktif" : "Sesi Login Kedaluwarsa";
      description = hasRealMsg
        ? rawMsg
        : kind === "ACCOUNT_INACTIVE"
          ? "Akun Anda telah dinonaktifkan oleh administrator apotek dan tidak dapat melanjutkan sesi."
          : "Sesi login Anda tidak valid atau sudah berakhir. Silakan masuk kembali untuk melanjutkan.";
      causes =
        kind === "ACCOUNT_INACTIVE"
          ? ["Status akun diubah menjadi nonaktif oleh Owner atau Superadmin."]
          : ["Token sesi browser kedaluwarsa, terhapus, atau belum terautentikasi."];
      tips = ["Klik tombol Masuk Kembali untuk mengautentikasi ulang akun Anda."];
      tone = "amber";
      retryable = false;
      break;
    }

    case "NOT_FOUND": {
      statusCode = 404;
      statusLabel = "404";
      badge = "Halaman Tidak Ditemukan";
      title = `Halaman Tidak Tersedia di ${zoneLabel}`;
      description = hasRealMsg
        ? rawMsg
        : `Alamat "${cleanPath}" tidak ditemukan di ${zoneLabel}. Halaman mungkin telah dipindahkan, dihapus, atau alamat URL salah ketik.`;
      causes = [
        `URL "${cleanPath}" tidak cocok dengan rute aktif mana pun di ${zoneLabel}.`,
        "Bookmark lama atau tautan eksternal merujuk ke halaman yang sudah berubah."
      ];
      tips = [
        "Periksa kembali ejaan alamat URL di bilah alamat browser.",
        zone === "console"
          ? "Gunakan menu navigasi Apoteku Console atau kembali ke Overview."
          : "Gunakan menu samping atau kembali ke Dashboard / Kasir POS."
      ];
      tone = "blue";
      retryable = false;
      break;
    }

    case "BAD_REQUEST": {
      statusCode = statusCode === 422 ? 422 : 400;
      statusLabel = String(statusCode);
      badge = "Permintaan Tidak Valid";
      title = "Data Permintaan Tidak Dapat Diproses";
      description = hasRealMsg ? rawMsg : "Parameter atau format data yang dikirim ke server tidak valid.";
      causes = [
        "Parameter URL atau payload formulir tidak memenuhi validasi server.",
        "Referensi ID dokumen tidak valid atau formatnya rusak."
      ];
      tips = ["Kembali ke halaman sebelumnya dan periksa kembali data yang dikirim."];
      tone = "amber";
      break;
    }

    case "REQUEST_TIMEOUT": {
      statusCode = 408;
      statusLabel = "408";
      badge = "Waktu Permintaan Habis";
      title = "Permintaan Melebihi Batas Waktu";
      description = hasRealMsg
        ? rawMsg
        : "Server tidak menerima permintaan secara utuh dalam batas waktu yang ditentukan.";
      causes = ["Koneksi internet lambat atau terputus di tengah pengiriman data."];
      tips = ["Periksa kestabilan koneksi internet Anda lalu klik Coba Lagi."];
      tone = "amber";
      showHealthStatus = true;
      break;
    }

    case "TOO_MANY_REQUESTS": {
      statusCode = 429;
      statusLabel = "429";
      badge = "Batas Permintaan Tercapai";
      title = "Terlalu Banyak Permintaan";
      description = hasRealMsg
        ? rawMsg
        : "Anda mengirim terlalu banyak permintaan dalam waktu singkat. Mohon tunggu beberapa detik sebelum mencoba lagi.";
      causes = ["Proteksi batas laju (rate limit) aktif untuk menjaga kestabilan server."];
      tips = ["Tunggu 15–30 detik lalu klik tombol Coba Lagi."];
      tone = "amber";
      break;
    }

    case "CLIENT_ERROR_GENERIC": {
      statusCode = statusCode >= 400 && statusCode < 500 ? statusCode : 400;
      statusLabel = String(statusCode);
      badge = `Kesalahan Klien (${statusCode})`;
      title = `Permintaan Ditolak (${statusCode})`;
      description = hasRealMsg
        ? rawMsg
        : `Server menolak permintaan pada "${cleanPath}" dengan kode status HTTP ${statusCode}.`;
      causes = ["Permintaan tidak dapat dipenuhi pada kondisi sumber daya saat ini."];
      tips = ["Muat ulang halaman atau kembali ke halaman utama."];
      tone = "amber";
      break;
    }

    case "DB_DISCONNECTED": {
      statusCode = 503;
      statusLabel = "503";
      badge = "Gangguan Database";
      title = "Koneksi Database PostgreSQL Terputus";
      description = hasRealMsg
        ? rawMsg
        : "Server API dapat dijangkau, namun koneksi ke database PostgreSQL sedang terputus sehingga data tidak dapat dibaca atau disimpan.";
      causes = [
        "Layanan PostgreSQL sedang restart, penuh koneksi, atau tidak aktif.",
        "Konfigurasi jaringan antara backend dan database sedang bermasalah."
      ];
      tips = [
        "Tunggu beberapa saat lalu klik Cek Status & Coba Lagi untuk memeriksa apakah database sudah terhubung kembali.",
        "Salin laporan diagnostik di bawah dan kirim ke administrator server bila berlangsung lama."
      ];
      showHealthStatus = true;
      break;
    }

    case "BAD_GATEWAY":
    case "GATEWAY_TIMEOUT": {
      const isTimeout = kind === "GATEWAY_TIMEOUT";
      statusCode = isTimeout ? 504 : 502;
      statusLabel = String(statusCode);
      badge = isTimeout ? "Gateway Timeout" : "Server Backend Tidak Terjangkau";
      title = isTimeout ? "Server Terlalu Lama Merespons" : "Koneksi ke Server Backend Terputus";
      description = hasRealMsg
        ? rawMsg
        : isTimeout
          ? "Gateway tidak menerima jawaban tepat waktu dari server backend Apoteku."
          : "Reverse proxy atau browser tidak dapat menghubungi server backend Apoteku saat ini.";
      causes = isTimeout
        ? [
            "Query laporan/sinkronisasi sedang memproses data besar atau beban server tinggi.",
            "Koneksi tunnel/proxy menuju backend mengalami latensi ekstrem."
          ]
        : [
            "Server backend sedang restart (misalnya proses deploy pembaruan).",
            "Layanan backend tidak berjalan atau koneksi gateway/ngrok terputus."
          ];
      tips = [
        "Tunggu 5–10 detik lalu klik Cek Status & Coba Lagi.",
        zone === "store"
          ? "Untuk transaksi mendesak saat gangguan jaringan, Kasir POS tetap dapat dibuka dalam Mode Offline."
          : "Periksa status container/service backend di VPS atau log reverse proxy."
      ];
      showHealthStatus = true;
      break;
    }

    case "SERVICE_UNAVAILABLE": {
      statusCode = 503;
      statusLabel = "503";
      badge = "Layanan Sementara Tidak Tersedia";
      title = "Layanan Sedang Sibuk / Tidak Tersedia";
      description = hasRealMsg
        ? rawMsg
        : "Server Apoteku sementara belum dapat melayani permintaan karena sedang memuat ulang atau kelebihan beban.";
      causes = [
        "Server sedang menjalani restart layanan atau beban trafik puncak.",
        "Koneksi gateway menuju layanan utama terganggu sementara."
      ];
      tips = ["Klik tombol Cek Status & Coba Lagi beberapa saat lagi."];
      tone = "amber";
      showHealthStatus = true;
      break;
    }

    case "OFFLINE": {
      statusCode = 0;
      statusLabel = "OFFLINE";
      badge = "Perangkat Offline";
      title = "Tidak Ada Koneksi Internet";
      description = hasRealMsg
        ? rawMsg
        : zone === "console"
          ? "Apoteku Console membutuhkan koneksi internet langsung untuk mengelola tenant, billing, dan server."
          : "Perangkat Anda sedang terputus dari jaringan internet sehingga halaman ini tidak dapat memuat data langsung dari server.";
      causes = [
        "Koneksi Wi-Fi / LAN / seluler pada perangkat terputus.",
        "Jaringan lokal tidak memiliki akses menuju server Apoteku."
      ];
      tips =
        zone === "store"
          ? [
              "Periksa koneksi internet Anda lalu klik Coba Lagi.",
              "Anda tetap dapat menggunakan Kasir POS secara offline dan menyinkronkan nota saat kembali online."
            ]
          : ["Pastikan koneksi internet aktif lalu klik Coba Lagi."];
      tone = "amber";
      showHealthStatus = true;
      break;
    }

    case "INTERNAL_SERVER_ERROR":
    case "SERVER_ERROR_GENERIC":
    default: {
      statusCode = statusCode >= 500 && statusCode < 600 ? statusCode : 500;
      statusLabel = String(statusCode);
      badge = `Kesalahan Server (${statusCode})`;
      title = "Terjadi Kesalahan Internal pada Sistem";
      description = hasRealMsg
        ? rawMsg
        : `Terjadi kendala tak terduga saat memuat ${zoneLabel} (HTTP ${statusCode}). Data Anda aman; silakan coba muat ulang halaman.`;
      causes = [
        "Kesalahan tak terduga saat memproses data di server atau saat merender komponen aplikasi.",
        "Data respons server tidak sesuai dengan format yang diharapkan."
      ];
      tips = [
        "Klik Coba Lagi untuk mencoba kembali.",
        "Jika masalah berulang, klik Salin Laporan dan kirimkan ke tim teknis beserta Error ID."
      ];
      showHealthStatus = true;
      break;
    }
  }

  const timestamp = input.timestamp || new Date().toISOString();
  const errorId = String(input.errorId || `ERR-${statusLabel}-${Date.now().toString(36).toUpperCase()}`);

  return {
    kind,
    zone,
    statusCode,
    statusLabel,
    badge,
    title,
    description,
    causes,
    tips,
    tone,
    retryable,
    showHealthStatus,
    showMaintenanceSchedule,
    scheduledAtFormatted,
    technicalSummary: {
      statusCode,
      code: String(input.code || kind),
      path: cleanPath,
      endpoint: String(input.endpoint || "-"),
      errorId,
      timestamp,
      userRole: cleanRole || "-",
      requiredPermission: cleanPerm || "-",
      subdomain: cleanSub || "-",
      rawMessage: rawMsg || "-"
    }
  };
}
