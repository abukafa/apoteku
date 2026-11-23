/**
 * Utilitas format & ekstraksi domain dan sintesis email self-domain apotek.
 */

/**
 * Ekstraksi domain bersih dari string URL atau website tenant.
 * Contoh:
 * - "https://hafidzfarma.com" -> "hafidzfarma.com"
 * - "http://www.hafidzfarma.com/about" -> "hafidzfarma.com"
 * - "hafidzfarma.com" -> "hafidzfarma.com"
 * - "http://localhost:5173" -> "hafidzfarma.com" (default fallback)
 */
export function extractDomainFromUrl(rawUrl?: string | null, fallbackDomain = "hafidzfarma.com"): string {
  if (!rawUrl || typeof rawUrl !== "string") {
    return fallbackDomain;
  }

  const trimmed = rawUrl.trim().toLowerCase();
  if (!trimmed) return fallbackDomain;

  try {
    const withProto = trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withProto);
    let host = parsed.hostname.replace(/^www\./, "");

    // Jangan gunakan localhost atau 127.0.0.1 sebagai domain email
    if (host === "localhost" || host === "127.0.0.1" || !host.includes(".")) {
      return fallbackDomain;
    }

    return host;
  } catch {
    const cleaned = trimmed
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split("/")[0]
      .split(":")[0];

    if (cleaned && cleaned.includes(".")) {
      return cleaned;
    }
    return fallbackDomain;
  }
}

/**
 * Validasi format username pengguna:
 * - Minimal 3 karakter, maksimal 50 karakter
 * - Hanya boleh huruf, angka, titik (.), strip (-), dan underscore (_)
 * - Tidak boleh diawali atau diakhiri simbol
 */
export function validateUsername(username?: string | null): { valid: boolean; error?: string; cleanUsername: string } {
  if (!username || typeof username !== "string") {
    return { valid: false, error: "Username tidak boleh kosong", cleanUsername: "" };
  }

  const clean = username.trim().toLowerCase();

  if (clean.length < 3) {
    return { valid: false, error: "Username minimal harus 3 karakter", cleanUsername: clean };
  }

  if (clean.length > 50) {
    return { valid: false, error: "Username maksimal 50 karakter", cleanUsername: clean };
  }

  if (!/^[a-z0-9][a-z0-9._-]*[a-z0-9]$/.test(clean)) {
    return {
      valid: false,
      error: "Username hanya boleh huruf, angka, titik (.), strip (-), atau underscore (_)",
      cleanUsername: clean
    };
  }

  return { valid: true, cleanUsername: clean };
}

/**
 * Sintesis email resmi self-domain apotek berdasarkan username dan domain tenant:
 * Contoh: "abukafa" + "https://hafidzfarma.com" => "abukafa@hafidzfarma.com"
 */
export function synthesizeUserEmail(username: string, rawWebsiteOrDomain?: string | null, fallbackDomain = "hafidzfarma.com"): string {
  const cleanUser = (username || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
  const domain = extractDomainFromUrl(rawWebsiteOrDomain, fallbackDomain);
  return `${cleanUser || "user"}@${domain}`;
}
