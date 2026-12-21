import type { HandleServerError } from "@sveltejs/kit";

export const handleError: HandleServerError = ({ error, event, status, message }) => {
  const errObj = error as Record<string, any> | null;
  const errorId =
    (typeof errObj?.errorId === "string" && errObj.errorId) ||
    `SSR-${status || 500}-${Date.now().toString(36).toUpperCase()}`;
  const path = event?.url?.pathname || "/";
  const timestamp = new Date().toISOString();

  if ((status || 500) >= 500) {
    console.error(`[SvelteKit Server Error ${errorId}] ${status} ${path}:`, error);
  }

  return {
    message:
      (typeof errObj?.message === "string" && errObj.message) ||
      message ||
      "Terjadi kesalahan saat memproses halaman di server.",
    code: typeof errObj?.code === "string" ? errObj.code : undefined,
    status: Number(errObj?.status || status || 500),
    errorId,
    path,
    endpoint: typeof errObj?.endpoint === "string" ? errObj.endpoint : undefined,
    requiredPermission:
      typeof errObj?.requiredPermission === "string" ? errObj.requiredPermission : undefined,
    scheduledAt: typeof errObj?.scheduledAt === "string" ? errObj.scheduledAt : null,
    timestamp
  };
};
