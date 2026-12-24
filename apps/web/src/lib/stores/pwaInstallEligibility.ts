import { parseHostContext } from "@apoteku/core";

/**
 * Menentukan apakah kombinasi pathname + host berhak menampilkan ajakan install PWA.
 * Hanya aktif untuk `/store/*` dan `<tenant>.domain/login/`.
 */
export function isPwaInstallEligibleRoute(pathname: string, host: string): boolean {
  const cleanPath = pathname || "/";
  if (cleanPath === "/store" || cleanPath.startsWith("/store/")) {
    return true;
  }
  if (cleanPath === "/login" || cleanPath === "/login/") {
    const hostCtx = parseHostContext(host);
    return hostCtx.isSubdomain;
  }
  return false;
}
