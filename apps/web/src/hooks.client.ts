import type { HandleClientError } from "@sveltejs/kit";

export const handleError: HandleClientError = ({ error, event, status, message }) => {
  const errObj = error as Record<string, any> | null;
  const errorId =
    (typeof errObj?.errorId === "string" && errObj.errorId) ||
    `CLI-${status || 500}-${Date.now().toString(36).toUpperCase()}`;
  const path =
    event?.url?.pathname || (typeof window !== "undefined" ? window.location.pathname : "/");
  const timestamp = new Date().toISOString();

  if ((status || 500) >= 500) {
    console.error(`[SvelteKit Client Error ${errorId}] ${status} ${path}:`, error);
  }

  return {
    message:
      (typeof errObj?.message === "string" && errObj.message) ||
      message ||
      "Terjadi kesalahan pada antarmuka aplikasi.",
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
