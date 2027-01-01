import { browser } from "$app/environment";
import { env } from "$env/dynamic/public";

const API_BASE_URL =
  (browser && (window as any).__API_BASE_URL__) ||
  env.PUBLIC_API_URL ||
  (browser ? "" : "http://localhost:3001");

export interface ApiFetchOptions extends RequestInit {
  tenantId?: string;
  branchId?: string;
  userId?: string;
}

const CLIENT_DEVICE_STORAGE_KEY = "apoteku_device_id";

export function getClientDeviceId(): string {
  if (!browser) return "";
  try {
    let existing = localStorage.getItem(CLIENT_DEVICE_STORAGE_KEY);
    if (!existing) {
      const rand =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID().slice(0, 12)
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      existing = `dev-${rand}`;
      localStorage.setItem(CLIENT_DEVICE_STORAGE_KEY, existing);
    }
    return existing;
  } catch {
    return "";
  }
}

function getStoredAuthHeaders(): Record<string, string> {
  if (!browser) return {};
  const authHeaders: Record<string, string> = {};
  try {
    const isSupportTab = Boolean(sessionStorage.getItem("apoteku_support_mode"));
    const rawToken = isSupportTab
      ? sessionStorage.getItem("apoteku_support_token")
      : localStorage.getItem("apoteku_session_token");
    if (rawToken) {
      authHeaders["Authorization"] = `Bearer ${rawToken}`;
    }
    const rawUser = isSupportTab
      ? sessionStorage.getItem("apoteku_support_user")
      : localStorage.getItem("apoteku_session_user");
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      if (parsed?.tenantId) authHeaders["x-tenant-id"] = String(parsed.tenantId);
      if (parsed?.branchId) authHeaders["x-branch-id"] = String(parsed.branchId);
      if (parsed?.id) authHeaders["x-user-id"] = String(parsed.id);
      if (parsed?.role) authHeaders["x-user-role"] = String(parsed.role);
      const perms = Array.isArray(parsed?.customPermissions)
        ? parsed.customPermissions
        : Array.isArray(parsed?.permissions) && parsed.permissions.length > 0
          ? parsed.permissions
          : [];
      if (perms.length > 0) {
        authHeaders["x-custom-permissions"] = JSON.stringify(perms);
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return authHeaders;
}

export interface ApiErrorMeta {
  code?: string;
  endpoint?: string;
  requiredPermission?: string;
  scheduledAt?: string | null;
  errorId?: string;
}

function makeApiError(message: string, status: number, meta?: string | ApiErrorMeta): Error {
  const normalized: ApiErrorMeta = typeof meta === "string" ? { code: meta } : (meta || {});
  const err = new Error(message) as Error & {
    status?: number;
    code?: string;
    endpoint?: string;
    requiredPermission?: string;
    scheduledAt?: string | null;
    errorId?: string;
  };
  err.status = status;
  if (normalized.code) err.code = normalized.code;
  if (normalized.endpoint) err.endpoint = normalized.endpoint;
  if (normalized.requiredPermission) err.requiredPermission = normalized.requiredPermission;
  if (normalized.scheduledAt !== undefined) err.scheduledAt = normalized.scheduledAt;
  if (normalized.errorId) err.errorId = normalized.errorId;
  return err;
}

function humanizeApiError(
  status: number,
  statusText: string,
  errorText: string,
  endpoint?: string
): Error {
  try {
    const parsed = JSON.parse(errorText);
    const errorCode = typeof parsed?.error === "string" ? parsed.error : undefined;
    const errorId = typeof parsed?.errorId === "string" ? parsed.errorId : undefined;
    const scheduledAt = typeof parsed?.scheduledAt === "string" ? parsed.scheduledAt : null;

    if (browser && status === 503 && errorCode === "MAINTENANCE_MODE") {
      window.dispatchEvent(
        new CustomEvent("apoteku:maintenance-mode", {
          detail: {
            message: parsed.message || "Sistem sedang dalam pemeliharaan terjadwal.",
            scheduledAt,
            endpoint
          }
        })
      );
      return makeApiError(
        parsed.message || "Sistem sedang dalam pemeliharaan terjadwal.",
        503,
        { code: "MAINTENANCE_MODE", endpoint, scheduledAt, errorId }
      );
    }

    if (
      browser &&
      status === 403 &&
      (errorCode === "TENANT_SUSPENDED" ||
        errorCode === "TENANT_INACTIVE" ||
        errorCode === "TENANT_TRIAL_EXPIRED" ||
        errorCode === "TENANT_PAYMENT_REQUIRED")
    ) {
      window.dispatchEvent(
        new CustomEvent("apoteku:tenant-suspended", {
          detail: { code: errorCode, message: parsed.message || parsed.error }
        })
      );
    }

    if (
      browser &&
      ((status === 403 &&
        (errorCode === "BLOCKED_SUBDOMAIN" ||
          errorCode === "TENANT_MISMATCH" ||
          errorCode === "TENANT_SPOOF_BLOCKED" ||
          errorCode === "TENANT_UNBOUND")) ||
        (status === 401 && errorCode === "ACCOUNT_INACTIVE"))
    ) {
      window.dispatchEvent(
        new CustomEvent("apoteku:system-error", {
          detail: {
            status,
            code: errorCode,
            message: parsed.message || parsed.error,
            endpoint,
            errorId
          }
        })
      );
    }

    // 1. Tangani error 403 Forbidden / Hak Akses Wewenang
    if (status === 403 || parsed.error === "FORBIDDEN") {
      const permMatch =
        (parsed.message && String(parsed.message).match(/tidak memiliki hak akses '([^']+)'/i)) ||
        (parsed.message && String(parsed.message).match(/tidak memiliki izin '([^']+)'/i)) ||
        (parsed.message && String(parsed.message).match(/akses "([^"]+)"/i));
      const perm = parsed.requiredPermission || (permMatch ? permMatch[1] : undefined);

      if (perm) {
        return makeApiError(`Dibutuhkan akses "${perm}" untuk bisa melakukan aksi ini`, status, {
          code: errorCode || "FORBIDDEN",
          endpoint,
          requiredPermission: perm,
          errorId
        });
      }
      if (parsed.message) {
        return makeApiError(parsed.message, status, { code: errorCode, endpoint, errorId });
      }
    }

    // 2. Tangani pesan error standar dari response JSON backend
    if (parsed.message && typeof parsed.message === "string") {
      return makeApiError(parsed.message, status, { code: errorCode, endpoint, errorId, scheduledAt });
    }
    if (parsed.error && typeof parsed.error === "string") {
      return makeApiError(parsed.error, status, { code: errorCode, endpoint, errorId, scheduledAt });
    }
  } catch (_) {}

  // Tangani respons HTML dari gateway/proxy (ngrok ERR_NGROK_3004, 502/503/504)
  const trimmed = (errorText || "").trim();
  const isHtmlResponse = trimmed.startsWith("<!DOCTYPE") || trimmed.startsWith("<html");
  if (isHtmlResponse || status === 502 || status === 503 || status === 504) {
    const gatewayCode = status === 504 ? "GATEWAY_TIMEOUT" : status === 503 ? "SERVICE_UNAVAILABLE" : "BAD_GATEWAY";
    if (trimmed.includes("ERR_NGROK_3004")) {
      return makeApiError(
        "Koneksi ke server sempat terputus di gateway ngrok (503). Silakan coba ulangi aksi Anda.",
        503,
        { code: "SERVICE_UNAVAILABLE", endpoint }
      );
    }
    return makeApiError(
      `Server sedang sibuk atau koneksi gateway terputus (${status}). Silakan coba beberapa saat lagi.`,
      status,
      { code: gatewayCode, endpoint }
    );
  }

  // Fallback pesan error jaringan umum
  return makeApiError(`API ${status} [${statusText}]: ${errorText}`, status, { endpoint });
}

export type NetworkReachabilityReporter = {
  reportReachable: () => void;
  reportUnreachable: () => void;
};

let reachabilityReporter: NetworkReachabilityReporter | null = null;

export function setNetworkReachabilityReporter(reporter: NetworkReachabilityReporter | null) {
  reachabilityReporter = reporter;
}

export async function pingBackendHealth(timeoutMs = 3500): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE_URL}/health`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal
    });
    if (res.ok) {
      reachabilityReporter?.reportReachable();
      return true;
    }
    if (res.status >= 500) {
      reachabilityReporter?.reportUnreachable();
    }
    return false;
  } catch {
    reachabilityReporter?.reportUnreachable();
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  const { tenantId, branchId, userId, headers, ...rest } = options;

  const reqHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    ...getStoredAuthHeaders(),
    ...(headers as Record<string, string>)
  };

  if (browser && !reqHeaders["x-tenant-host"]) {
    reqHeaders["x-tenant-host"] = window.location.host;
  }
  if (browser && !reqHeaders["x-device-id"]) {
    const devId = getClientDeviceId();
    if (devId) reqHeaders["x-device-id"] = devId;
  }

  if (tenantId) reqHeaders["x-tenant-id"] = tenantId;
  if (branchId) reqHeaders["x-branch-id"] = branchId;
  if (userId) reqHeaders["x-user-id"] = userId;

  const url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const method = (rest.method || "GET").toUpperCase();
  const canRetryTransient = method === "GET" || method === "PUT" || method === "HEAD" || method === "OPTIONS";

  const performFetch = async (): Promise<Response> => {
    try {
      return await fetch(url, {
        ...rest,
        headers: reqHeaders
      });
    } catch (err: any) {
      const isCallerAborted = Boolean(
        (rest.signal && rest.signal.aborted) || err?.name === "AbortError"
      );
      if (!isCallerAborted) {
        reachabilityReporter?.reportUnreachable();
      }
      throw err;
    }
  };

  let res = await performFetch();

  // Deteksi dini 503 MAINTENANCE_MODE agar tidak salah dianggap jaringan putus / di-retry
  const isJsonMaintenance503 =
    res.status === 503 &&
    Boolean(res.headers.get("content-type")?.includes("application/json"));

  // Auto-retry 1x untuk gangguan gateway sementara (502/503 non-JSON/504 seperti stale keep-alive / ERR_NGROK_3004)
  if (!res.ok && !isJsonMaintenance503 && canRetryTransient && (res.status === 502 || res.status === 503 || res.status === 504)) {
    await new Promise((r) => setTimeout(r, 350));
    res = await performFetch();
  }

  if (!res.ok) {
    const errorText = await res.text().catch(() => "Unknown network error");
    let isMaintenanceResponse = false;
    try {
      const parsedErr = JSON.parse(errorText);
      isMaintenanceResponse = res.status === 503 && parsedErr?.error === "MAINTENANCE_MODE";
    } catch {
      // ignore non-JSON body
    }

    if (isMaintenanceResponse) {
      reachabilityReporter?.reportReachable();
    } else if (res.status === 502 || res.status === 503 || res.status === 504) {
      reachabilityReporter?.reportUnreachable();
      if (browser && window.location.pathname.startsWith("/console")) {
        window.dispatchEvent(
          new CustomEvent("apoteku:system-error", {
            detail: {
              status: res.status,
              code: res.status === 504 ? "GATEWAY_TIMEOUT" : res.status === 503 ? "SERVICE_UNAVAILABLE" : "BAD_GATEWAY",
              endpoint: path
            }
          })
        );
      }
    } else if (res.status < 500) {
      reachabilityReporter?.reportReachable();
    } else if (!res.headers.get("content-type")?.includes("application/json")) {
      // Proxy lokal (vite preview / reverse proxy) sering mengembalikan 500 non-JSON saat backend mati
      void pingBackendHealth();
    }

    throw humanizeApiError(res.status, res.statusText, errorText, path);
  }

  reachabilityReporter?.reportReachable();
  return (await res.json()) as T;
}

export const api = {
  pos: {
    async getBootstrap(branchId?: string, includeAllUnits = false) {
      const params = new URLSearchParams();
      if (branchId) params.set("branch_id", branchId);
      if (includeAllUnits) params.set("include_all_units", "1");
      const query = params.toString() ? `?${params.toString()}` : "";
      return await apiFetch<any>(`/api/pos/bootstrap${query}`, { branchId });
    },
    async syncSales(payload: any) {
      return await apiFetch<any>("/api/pos/sync-sales", {
        method: "POST",
        branchId: payload.branchId,
        body: JSON.stringify(payload)
      });
    },
    async getDelta(branchId: string, since?: string, productIds?: string[]) {
      const params = new URLSearchParams({ branch_id: branchId });
      if (since) params.append("since", since);
      if (productIds && productIds.length > 0) {
        params.append("product_ids", productIds.join(","));
      }
      return await apiFetch<any>(`/api/pos/sync-delta?${params.toString()}`, { branchId });
    },
    async subscribeStockEvents(
      branchId: string,
      handlers: {
        onConnected?: (data: any) => void;
        onStockChanged: (data: {
          branchId?: string | null;
          productIds?: string[];
          reason?: string;
          version?: number;
          serverTimestamp?: string;
        }) => void;
        onError?: (err: unknown) => void;
      },
      signal?: AbortSignal
    ): Promise<void> {
      const reqHeaders: Record<string, string> = {
        Accept: "text/event-stream",
        ...getStoredAuthHeaders(),
        "x-branch-id": branchId
      };
      if (browser && !reqHeaders["x-tenant-host"]) {
        reqHeaders["x-tenant-host"] = window.location.host;
      }
      const url = `${API_BASE_URL}/api/pos/events?branch_id=${encodeURIComponent(branchId)}`;
      const res = await fetch(url, {
        method: "GET",
        headers: reqHeaders,
        signal,
        cache: "no-store"
      });

      if (!res.ok || !res.body) {
        const errorText = await res.text().catch(() => res.statusText || "SSE connection failed");
        throw humanizeApiError(res.status, res.statusText, errorText);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let eventName = "message";
      let dataLines: string[] = [];

      const flushEvent = () => {
        if (dataLines.length === 0) {
          eventName = "message";
          return;
        }
        const raw = dataLines.join("\n");
        dataLines = [];
        try {
          const parsed = JSON.parse(raw);
          if (eventName === "connected") {
            handlers.onConnected?.(parsed);
          } else if (eventName === "stock_changed" || parsed?.type === "stock_changed") {
            handlers.onStockChanged(parsed);
          }
        } catch (err) {
          handlers.onError?.(err);
        }
        eventName = "message";
      };

      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (line === "") {
              flushEvent();
            } else if (line.startsWith(":")) {
              // Keep-alive heartbeat comment
            } else if (line.startsWith("event:")) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith("data:")) {
              dataLines.push(line.slice(5).trimStart());
            }
          }
        }
        flushEvent();
      } finally {
        reader.releaseLock();
      }
    },
    async getActiveShift(branchId?: string) {
      const query = branchId ? `?branch_id=${encodeURIComponent(branchId)}` : "";
      return await apiFetch<any>(`/api/pos/shifts/active${query}`, { branchId });
    },
    async getParkedSales(branchId?: string) {
      const query = branchId ? `?branch_id=${encodeURIComponent(branchId)}` : "";
      return await apiFetch<any>(`/api/pos/parked${query}`, { branchId });
    },
    async getDrafts(branchId?: string) {
      const query = branchId ? `?branch_id=${encodeURIComponent(branchId)}` : "";
      return await apiFetch<any>(`/api/pos/drafts${query}`, { branchId });
    },
    async deleteDraft(id: string, branchId?: string) {
      return await apiFetch<any>(`/api/pos/drafts/${id}`, {
        method: "DELETE",
        branchId
      });
    },
    async openShift(payload: {
      branchId: string;
      initialCash: number;
      shiftNumber?: number;
      branchShiftId?: string;
      shiftName?: string;
      notes?: string;
    }) {
      return await apiFetch<any>("/api/pos/shifts/open", {
        method: "POST",
        branchId: payload.branchId,
        body: JSON.stringify(payload)
      });
    },
    async closeShift(shiftId: string, payload: { actualCash: number; notes?: string }) {
      return await apiFetch<any>(`/api/pos/shifts/${shiftId}/close`, {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async chargeQris(payload: {
      branchId?: string;
      orderId?: string;
      channel?: string;
      callbackUrl?: string;
      amount: number;
      customerName?: string;
      items?: Array<{ id: string; name: string; price: number; quantity: number }>;
    }) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>("/api/pos/qris/charge", {
        method: "POST",
        branchId: payload.branchId,
        body: JSON.stringify(payload)
      });
    },
    async checkQrisStatus(orderId: string, branchId?: string) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        `/api/pos/qris/${encodeURIComponent(orderId)}/status`,
        { branchId }
      );
    },
    async chargePayment(payload: {
      branchId?: string;
      orderId?: string;
      channel: string;
      callbackUrl?: string;
      amount: number;
      customerName?: string;
      items?: Array<{ id: string; name: string; price: number; quantity: number }>;
    }) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>("/api/pos/payments/charge", {
        method: "POST",
        branchId: payload.branchId,
        body: JSON.stringify(payload)
      });
    },
    async checkPaymentStatus(orderId: string, branchId?: string) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        `/api/pos/payments/${encodeURIComponent(orderId)}/status`,
        { branchId }
      );
    }
  },
  media: {
    async uploadFile(
      file: File,
      category: "prescriptions" | "invoices" | "products" | "general" | "branding" | "signatures" = "general"
    ) {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("category", category);

      const res = await fetch(`${API_BASE_URL}/api/uploads`, {
        method: "POST",
        headers: getStoredAuthHeaders(),
        body: formData
      });

      if (!res.ok) throw new Error("Upload failed");
      return await res.json();
    }
  },
  system: {
    async checkHealth() {
      try {
        return await apiFetch<{ status: string }>("/health");
      } catch (_) {
        return { status: "offline" };
      }
    }
  },
  erp: {
    async getDashboard() {
      return await apiFetch<any>("/api/dashboard");
    },
    async getStats() {
      return await apiFetch<any>("/api/stats");
    },
    async getSuppliers() {
      return await apiFetch<any>("/api/suppliers");
    },
    async getCustomers() {
      return await apiFetch<any>("/api/customers");
    },
    async getSales(paramsOrLimit: number | { limit?: number; branchId?: string } = 100, branchId?: string) {
      let limit = 100;
      let targetBranch = branchId;
      if (typeof paramsOrLimit === "number") {
        limit = paramsOrLimit;
      } else if (paramsOrLimit && typeof paramsOrLimit === "object") {
        limit = paramsOrLimit.limit ?? 100;
        targetBranch = paramsOrLimit.branchId ?? branchId;
      }
      const sp = new URLSearchParams();
      if (limit) sp.append("limit", String(limit));
      if (targetBranch) sp.append("branch_id", targetBranch);
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/sales${qs}`);
    },
    async voidSale(id: string, reason?: string) {
      return await apiFetch<any>(`/api/sales/${id}/void`, {
        method: "POST",
        body: JSON.stringify({ reason })
      });
    },
    async getPurchases(limit = 100) {
      return await apiFetch<any>(`/api/purchases?limit=${limit}`);
    },
    async createPurchase(payload: any) {
      return await apiFetch<any>("/api/purchases", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async getPurchaseOrders(limit = 100) {
      return await apiFetch<any>(`/api/purchase-orders?limit=${limit}`);
    },
    async createPurchaseOrder(payload: any) {
      return await apiFetch<any>("/api/purchase-orders", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async getPurchaseOrderById(id: string) {
      return await apiFetch<any>(`/api/purchase-orders/${id}`);
    },
    async getBranches() {
      return await apiFetch<any>("/api/branches");
    },
    async getProducts(params?: { q?: string; limit?: number }) {
      const qs = new URLSearchParams();
      if (params?.q?.trim()) qs.set("q", params.q.trim());
      if (params?.limit) qs.set("limit", String(params.limit));
      const queryStr = qs.toString();
      return await apiFetch<any>(`/api/products${queryStr ? `?${queryStr}` : ""}`);
    },
    async getPurchaseById(id: string) {
      return await apiFetch<any>(`/api/purchases/${id}`);
    },
    async getPurchaseDrawerBalance(branchId: string) {
      const qs = branchId ? `?branch_id=${encodeURIComponent(branchId)}` : "";
      return await apiFetch<{
        success: boolean;
        data?: {
          branchId: string;
          isShiftOpen: boolean;
          shiftId: string | null;
          shiftName: string | null;
          cashierName: string | null;
          expectedCash: number;
          startTime: string | null;
        };
        error?: string;
      }>(`/api/purchases/drawer-balance${qs}`, { branchId });
    },
    async deletePurchase(id: string) {
      return await apiFetch<any>(`/api/purchases/${id}`, {
        method: "DELETE"
      });
    },
    async correctPurchaseItemSku(
      invoiceId: string,
      itemId: string,
      payload: {
        newProductId: string;
        newBatchNo?: string | null;
        newExpiredDate?: string | null;
        notes: string;
      }
    ) {
      return await apiFetch<any>(
        `/api/purchases/${encodeURIComponent(invoiceId)}/items/${encodeURIComponent(itemId)}/correct-sku`,
        {
          method: "POST",
          body: JSON.stringify(payload)
        }
      );
    },
    async getConsignments(branchId?: string) {
      const qs = branchId && branchId !== "ALL" ? `?branchId=${encodeURIComponent(branchId)}` : "";
      return await apiFetch<any>(`/api/consignments${qs}`);
    },
    async getConsignmentSettlements(branchId?: string) {
      const qs = branchId && branchId !== "ALL" ? `?branchId=${encodeURIComponent(branchId)}` : "";
      return await apiFetch<any>(`/api/consignments/settlements${qs}`);
    },
    async createConsignment(payload: any) {
      return await apiFetch<any>("/api/consignments", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async settleConsignment(id: string, payload?: any) {
      return await apiFetch<any>(`/api/consignments/${id}/settle`, {
        method: "POST",
        body: payload ? JSON.stringify(payload) : "{}"
      });
    },
    async deleteConsignment(id: string) {
      return await apiFetch<any>(`/api/consignments/${id}`, {
        method: "DELETE"
      });
    },
    async getBundles(branchId?: string) {
      const qs = branchId && branchId !== "ALL" ? `?branch_id=${encodeURIComponent(branchId)}` : "";
      return await apiFetch<any>(`/api/bundles${qs}`);
    },
    async saveBundle(payload: any) {
      return await apiFetch<any>("/api/bundles", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async deleteBundle(id: string) {
      return await apiFetch<any>(`/api/bundles/${id}`, {
        method: "DELETE"
      });
    },
    async getServices() {
      return await apiFetch<any>("/api/services");
    },
    async saveService(payload: any) {
      return await apiFetch<any>("/api/services", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async deleteService(id: string) {
      return await apiFetch<any>(`/api/services/${id}`, {
        method: "DELETE"
      });
    },
    async getCouriers() {
      return await apiFetch<any>("/api/couriers");
    },
    async saveCourier(payload: any) {
      return await apiFetch<any>("/api/couriers", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async deleteCourier(id: string) {
      return await apiFetch<any>(`/api/couriers/${id}`, {
        method: "DELETE"
      });
    }
  },
  customers: {
    async list() {
      return await apiFetch<any>("/api/customers");
    },
    async create(payload: {
      name: string;
      code?: string;
      phone?: string;
      address?: string;
      customerType?: string;
      priceTier?: string;
      pointBalance?: number;
      isActive?: boolean;
    }) {
      return await apiFetch<any>("/api/customers", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async update(
      id: string,
      payload: {
        name?: string;
        code?: string;
        phone?: string;
        address?: string;
        customerType?: string;
        priceTier?: string;
        pointBalance?: number;
        isActive?: boolean;
      }
    ) {
      return await apiFetch<any>(`/api/customers/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload)
      });
    },
    async delete(id: string) {
      return await apiFetch<any>(`/api/customers/${id}`, {
        method: "DELETE"
      });
    },
    async getReceivables() {
      return await apiFetch<any>("/api/customers/receivables");
    },
    async payReceivable(payload: {
      transactionId: string;
      amountPaid: number;
      paymentMethod?: string;
      operator?: string;
    }) {
      return await apiFetch<any>("/api/customers/receivables/pay", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    }
  },
  suppliers: {
    async list() {
      return await apiFetch<any>("/api/suppliers");
    },
    async create(payload: {
      name: string;
      code?: string;
      phone?: string;
      email?: string;
      address?: string;
      contactPerson?: string;
      paymentTermDays?: number;
      topDays?: number;
      isConsignment?: boolean;
      isActive?: boolean;
    }) {
      return await apiFetch<any>("/api/suppliers", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async update(
      id: string,
      payload: {
        name?: string;
        code?: string;
        phone?: string;
        email?: string;
        address?: string;
        contactPerson?: string;
        paymentTermDays?: number;
        topDays?: number;
        isConsignment?: boolean;
        isActive?: boolean;
      }
    ) {
      return await apiFetch<any>(`/api/suppliers/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload)
      });
    },
    async delete(id: string) {
      return await apiFetch<any>(`/api/suppliers/${id}`, {
        method: "DELETE"
      });
    }
  },
  products: {
    async create(payload: any) {
      return await apiFetch<any>("/api/products", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async update(id: string, payload: any) {
      return await apiFetch<any>(`/api/products/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload)
      });
    },
    async delete(id: string) {
      return await apiFetch<any>(`/api/products/${id}`, {
        method: "DELETE"
      });
    }
  },
  auth: {
    async login(payload: { identifier: string; password?: string; pin?: string; branchId?: string }) {
      return await apiFetch<any>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async exchangeHandoff(code: string) {
      return await apiFetch<any>("/api/auth/handoff", {
        method: "POST",
        body: JSON.stringify({ code })
      });
    },
    async register(payload: {
      fullName: string;
      username: string;
      password?: string;
      pin?: string;
      email?: string;
      phone?: string;
      branchId?: string;
      role?: string;
    }) {
      return await apiFetch<any>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async getPublicPlans() {
      return await apiFetch<{ success: boolean; data?: any[]; error?: string }>("/api/auth/plans");
    },
    async registerTenant(payload: {
      pharmacyName: string;
      subdomain: string;
      planCode?: string;
      ownerName: string;
      ownerEmail: string;
      ownerUsername: string;
      ownerPassword: string;
      phone?: string;
    }) {
      return await apiFetch<any>("/api/auth/register-tenant", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async getDomainInfo(hostOverride?: string) {
      const q = hostOverride ? `?host=${encodeURIComponent(hostOverride)}` : "";
      return await apiFetch<{
        success: boolean;
        data: {
          isRootDomain: boolean;
          isSubdomain: boolean;
          isValidTenant: boolean;
          isBlocked: boolean;
          subdomain: string | null;
          rootDomain: string;
          rootOrigin: string;
          tenantId: string | null;
          domain: string;
          website: string;
          pharmacyName: string;
          logoUrl?: string;
          branches?: Array<{ id: string; code: string; name: string }>;
        };
      }>(`/api/auth/domain${q}`);
    },
    async changePassword(payload: { oldPassword: string; newPassword: string }) {
      return await apiFetch<any>("/api/auth/change-password", {
        method: "PUT",
        body: JSON.stringify(payload)
      });
    },
    async verifyPassword(payload: { password: string; userId?: string }) {
      return await apiFetch<any>("/api/auth/verify-password", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async getStatus() {
      return await apiFetch<any>("/api/auth/status");
    },
    async me() {
      return await apiFetch<{ success: boolean; data?: { user: any; subscription?: any }; error?: string }>("/api/auth/me");
    }
  },
  users: {
    async list() {
      return await apiFetch<any>("/api/users");
    },
    async create(payload: any) {
      return await apiFetch<any>("/api/users", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async update(id: string, payload: any) {
      return await apiFetch<any>(`/api/users/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload)
      });
    },
    async delete(id: string) {
      return await apiFetch<any>(`/api/users/${id}`, {
        method: "DELETE"
      });
    }
  },
  tenant: {
    async get() {
      return await apiFetch<any>("/api/tenant");
    },
    async update(payload: {
      id?: string;
      code?: string;
      name?: string;
      legalName?: string;
      tagline?: string;
      logoUrl?: string;
      address?: string;
      city?: string;
      province?: string;
      postalCode?: string;
      phone?: string;
      whatsapp?: string;
      email?: string;
      website?: string;
      bankName?: string;
      bankAccountNumber?: string;
      bankAccountHolder?: string;
      bankAccounts?: any;
      taxPercent?: number;
      isActive?: boolean;
      [key: string]: any;
    }) {
      return await apiFetch<any>("/api/tenant", {
        method: "PUT",
        body: JSON.stringify(payload)
      });
    }
  },
  branches: {
    async list() {
      return await apiFetch<any>("/api/branches");
    },
    async create(payload: {
      code: string;
      name: string;
      address?: string;
      phone?: string;
      pharmacistName?: string[];
      sipaNumber?: string[];
      sipaExpiry?: string;
      siaNumber?: string;
      nib?: string;
      npwp?: string;
      signatureUrl?: string;
      stampUrl?: string;
      createDefaultLocation?: boolean;
      defaultLocationCode?: string;
      defaultLocationName?: string;
    }) {
      return await apiFetch<any>("/api/branches", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async update(
      id: string,
      payload: {
        code?: string;
        name?: string;
        address?: string;
        phone?: string;
        pharmacistName?: string[];
        sipaNumber?: string[];
        sipaExpiry?: string;
        siaNumber?: string;
        nib?: string;
        npwp?: string;
        signatureUrl?: string;
        stampUrl?: string;
        [key: string]: any;
      }
    ) {
      return await apiFetch<any>(`/api/branches/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload)
      });
    }
  },
  locations: {
    async list(branchId?: string) {
      const q = branchId ? `?branch_id=${encodeURIComponent(branchId)}` : "";
      return await apiFetch<any>(`/api/inventory-locations${q}`);
    },
    async create(payload: {
      branchId: string;
      code: string;
      name: string;
      isDefault?: boolean;
      isActive?: boolean;
    }) {
      return await apiFetch<any>("/api/inventory-locations", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async update(
      id: string,
      payload: {
        branchId?: string;
        code?: string;
        name?: string;
        isDefault?: boolean;
        isActive?: boolean;
      }
    ) {
      return await apiFetch<any>(`/api/inventory-locations/${id}`, {
        method: "PUT",
        body: JSON.stringify(payload)
      });
    }
  },
  shift: {
    async getCurrent(branchId?: string) {
      const q = branchId ? `?branch_id=${encodeURIComponent(branchId)}` : "";
      return await apiFetch<any>(`/api/shifts/current${q}`);
    },
    async list(params: { branchId?: string; status?: "ALL" | "OPEN" | "CLOSED"; limit?: number } = {}) {
      const sp = new URLSearchParams();
      if (params.branchId) sp.append("branch_id", params.branchId);
      if (params.status) sp.append("status", params.status);
      if (params.limit) sp.append("limit", String(params.limit));
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/shifts${qs}`);
    },
    async open(payload: {
      branchId?: string;
      initialCash: number;
      shiftNumber?: number;
      branchShiftId?: string;
      shiftName?: string;
      notes?: string;
    }) {
      return await apiFetch<any>("/api/shifts/open", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async close(payload: { shiftId: string; actualCash: number; notes?: string }) {
      return await apiFetch<any>("/api/shifts/close", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    }
  },
  branchShifts: {
    async list(branchId: string, activeOnly = false) {
      const sp = new URLSearchParams({ branch_id: branchId });
      if (activeOnly) sp.set("active_only", "1");
      return await apiFetch<{ success: boolean; data: any[]; error?: string }>(
        `/api/branch-shifts?${sp.toString()}`,
        { branchId }
      );
    },
    async create(payload: {
      branchId: string;
      name: string;
      startTime: string;
      endTime: string;
      sortOrder?: number;
      isActive?: boolean;
    }) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        "/api/branch-shifts",
        {
          method: "POST",
          branchId: payload.branchId,
          body: JSON.stringify(payload)
        }
      );
    },
    async update(
      id: string,
      payload: {
        name?: string;
        startTime?: string;
        endTime?: string;
        sortOrder?: number;
        isActive?: boolean;
      }
    ) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        `/api/branch-shifts/${encodeURIComponent(id)}`,
        {
          method: "PUT",
          body: JSON.stringify(payload)
        }
      );
    },
    async delete(id: string) {
      return await apiFetch<{ success: boolean; message?: string; error?: string }>(
        `/api/branch-shifts/${encodeURIComponent(id)}`,
        {
          method: "DELETE"
        }
      );
    },
    async importFromBranch(sourceBranchId: string, targetBranchId: string) {
      return await apiFetch<{
        success: boolean;
        data?: { imported: number; skipped: number; shifts: any[] };
        message?: string;
        error?: string;
      }>("/api/branch-shifts/import", {
        method: "POST",
        branchId: targetBranchId,
        body: JSON.stringify({ sourceBranchId, targetBranchId })
      });
    }
  },
  prescription: {
    async list(params: { branchId?: string; limit?: number } = {}) {
      const sp = new URLSearchParams();
      if (params.branchId) sp.append("branch_id", params.branchId);
      if (params.limit) sp.append("limit", String(params.limit));
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/prescriptions${qs}`);
    },
    async create(payload: any) {
      return await apiFetch<any>("/api/prescriptions", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async verify(id: string, payload: any = {}) {
      return await apiFetch<any>(`/api/prescriptions/${encodeURIComponent(id)}/verify`, {
        method: "PATCH",
        body: JSON.stringify(payload)
      });
    },
    async dispense(id: string, payload: any) {
      return await apiFetch<any>(`/api/prescriptions/${encodeURIComponent(id)}/dispense`, {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async listCounselings(params: { branchId?: string; limit?: number } = {}) {
      const sp = new URLSearchParams();
      if (params.branchId) sp.append("branch_id", params.branchId);
      if (params.limit) sp.append("limit", String(params.limit));
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/prescriptions/counselings${qs}`);
    },
    async listDoctors() {
      return await apiFetch<any>("/api/prescriptions/doctors");
    },
    async createDoctor(payload: any) {
      return await apiFetch<any>("/api/prescriptions/doctors", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    }
  },
  transfer: {
    async list(params: { branchId?: string; limit?: number } = {}) {
      const sp = new URLSearchParams();
      if (params.branchId) sp.append("branch_id", params.branchId);
      if (params.limit) sp.append("limit", String(params.limit));
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/inventory/transfers${qs}`);
    },
    async getBranchProducts(branchId: string) {
      const qs = `?branch_id=${encodeURIComponent(branchId)}`;
      return await apiFetch<any>(`/api/inventory/transfers/branch-products${qs}`, { branchId });
    },
    async create(payload: any) {
      return await apiFetch<any>("/api/inventory/transfers", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async receive(transferId: string, payload: any) {
      return await apiFetch<any>(`/api/inventory/transfers/${transferId}/receive`, {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async dispatch(transferId: string, courierName?: string, operator?: string) {
      return await apiFetch<any>(`/api/inventory/transfers/${transferId}/dispatch`, {
        method: "POST",
        body: JSON.stringify({ courierName, operator })
      });
    }
  },
  inventory: {
    async recordOpname(payload: any) {
      return await apiFetch<any>("/api/inventory/opname", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async approveOpname(id: string) {
      return await apiFetch<any>(`/api/inventory/opname/${id}/approve`, {
        method: "POST"
      });
    },
    async rejectOpname(id: string, notes?: string) {
      return await apiFetch<any>(`/api/inventory/opname/${id}/reject`, {
        method: "POST",
        body: JSON.stringify({ notes })
      });
    },
    async recountOpname(id: string, notes?: string) {
      return await apiFetch<any>(`/api/inventory/opname/${id}/recount`, {
        method: "POST",
        body: JSON.stringify({ notes })
      });
    },
    async searchQuickCount(q: string, branchId?: string) {
      const sp = new URLSearchParams({ q });
      if (branchId) sp.append("branch_id", branchId);
      return await apiFetch<any>(`/api/inventory/quick-count/search?${sp.toString()}`);
    },
    async getQuickCountNetworkInfo() {
      return await apiFetch<any>("/api/inventory/quick-count/network-info");
    },
    async submitQuickCountTally(payload: any) {
      return await apiFetch<any>("/api/inventory/quick-count/submit", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async submitQuickCount(payload: any) {
      return await apiFetch<any>("/api/inventory/quick-count/submit", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async getOpnameHistory(params: { branchId?: string; status?: string; limit?: number } = {}) {
      const sp = new URLSearchParams();
      if (params.branchId) sp.append("branch_id", params.branchId);
      if (params.status) sp.append("status", params.status);
      if (params.limit) sp.append("limit", String(params.limit));
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/inventory/opname${qs}`);
    },
    async getLedger(params: { branchId?: string; productId?: string; limit?: number } = {}) {
      const sp = new URLSearchParams();
      if (params.branchId) sp.append("branch_id", params.branchId);
      if (params.productId) sp.append("product_id", params.productId);
      if (params.limit) sp.append("limit", String(params.limit));
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/inventory/ledger${qs}`);
    },
    async getDeficitReconciliation(branchId?: string) {
      const qs = branchId ? `?branchId=${branchId}` : "";
      return await apiFetch<{
        success: boolean;
        data: Array<{
          id: string;
          branchId: string;
          locationId: string;
          productId: string;
          productName: string;
          sku: string;
          barcode: string;
          drugClass: string;
          baseUnit: string;
          totalStock: number;
          unbatchedQty?: number;
          deficitQty: number;
          lastDeficitNote?: string | null;
          lastDeficitAt?: string | null;
          updatedAt: string;
        }>;
        error?: string;
      }>(`/api/inventory/deficit-reconciliation${qs}`);
    },
    async executeStockSwap(payload: {
      branchId: string;
      sourceProductId: string;
      sourceBatchId?: string | null;
      targetProductId: string;
      qtyBase: number;
      notes: string;
      hppMode?: "TARGET" | "SOURCE";
    }) {
      return await apiFetch<{
        success: boolean;
        message?: string;
        data?: any;
        error?: string;
      }>("/api/inventory/stock-swap", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    }
  },
  finance: {
    async getDebtPayments(params: { branchId?: string; invoiceId?: string; limit?: number } = {}) {
      const sp = new URLSearchParams();
      if (params.branchId) sp.append("branch_id", params.branchId);
      if (params.invoiceId) sp.append("invoice_id", params.invoiceId);
      if (params.limit) sp.append("limit", String(params.limit));
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/finance/debt-payments${qs}`);
    },
    async getDebtSummary(branchId?: string) {
      const qs = branchId ? `?branch_id=${branchId}` : "";
      return await apiFetch<any>(`/api/finance/debt-summary${qs}`);
    },
    async recordDebtPayment(payload: {
      purchaseInvoiceId: string;
      branchId?: string;
      amountPaid: number;
      paymentMethod: string;
      paymentAccount?: string;
      paymentDate?: string;
      paymentNumber?: string;
      receiptScanUrl?: string;
      paidBy?: string;
    }) {
      return await apiFetch<any>("/api/finance/debt-payments", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async deleteDebtPayment(paymentId: string) {
      return await apiFetch<any>(`/api/finance/debt-payments/${paymentId}`, {
        method: "DELETE"
      });
    },
    async getCashflow(branchId?: string) {
      const q = branchId ? `?branch_id=${encodeURIComponent(branchId)}` : "";
      return await apiFetch<any>(`/api/finance/cashflow${q}`);
    },
    async recordCashMutation(payload: {
      branchId?: string;
      type: "IN" | "OUT";
      category: string;
      account?: string;
      refNumber?: string;
      amount: number;
      description?: string;
      operator?: string;
    }) {
      return await apiFetch<any>("/api/finance/cash-mutations", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async recordQrisPayout(payload: {
      branchId?: string;
      amount: number;
      operator?: string;
    }) {
      return await apiFetch<any>("/api/finance/qris-payout", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async deleteCashMutation(id: string) {
      return await apiFetch<any>(`/api/finance/cash-mutations/${id}`, {
        method: "DELETE"
      });
    }
  },
  reports: {
    async getFinancialSummary() {
      return await apiFetch<any>("/api/reports/financial");
    },
    async getSalesShifts(params: { branchId?: string; period?: string } = {}) {
      const sp = new URLSearchParams();
      if (params.branchId) sp.append("branchId", params.branchId);
      if (params.period) sp.append("period", params.period);
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/reports/sales-shifts${qs}`);
    },
    async getSipnap(params: { category?: string; branchId?: string; period?: string } | string = "ALL") {
      const sp = new URLSearchParams();
      if (typeof params === "string") {
        if (params && params !== "ALL") sp.append("category", params);
      } else {
        if (params.category && params.category !== "ALL") sp.append("category", params.category);
        if (params.branchId) sp.append("branchId", params.branchId);
        if (params.period) sp.append("period", params.period);
      }
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/reports/sipnap${qs}`);
    },
    async getPareto(params: { branchId?: string; period?: string } = {}) {
      const sp = new URLSearchParams();
      if (params.branchId) sp.append("branchId", params.branchId);
      if (params.period) sp.append("period", params.period);
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/reports/pareto${qs}`);
    }
  },
  returns: {
    async getCustomerReturns(params: { branchId?: string; limit?: number } = {}) {
      const sp = new URLSearchParams();
      if (params.branchId) sp.append("branch_id", params.branchId);
      if (params.limit) sp.append("limit", String(params.limit));
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/returns/customer${qs}`);
    },
    async createCustomerReturn(payload: {
      branchId?: string;
      customerName: string;
      originalTrx?: string;
      productId?: string;
      productName: string;
      batchNo?: string;
      qty: number;
      unit?: string;
      refundAmount: number;
      stockDisposition: "LAYAK_JUAL" | "KARANTINA";
      compensationType: "REFUND_TUNAI" | "TUKAR_BARANG";
      reason?: string;
      cashier?: string;
      replacementItems?: Array<{
        productId: string;
        productName: string;
        batchNo?: string;
        qty: number;
        unit: string;
        unitPrice: number;
        subtotal: number;
      }>;
      additionalPaid?: number;
      paymentMethod?: string;
    }) {
      return await apiFetch<any>("/api/returns/customer", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async approveCustomerReturn(id: string) {
      return await apiFetch<any>(`/api/returns/customer/${id}/approve`, {
        method: "POST"
      });
    },
    async getSupplierReturns(params: { branchId?: string; limit?: number } = {}) {
      const sp = new URLSearchParams();
      if (params.branchId) sp.append("branch_id", params.branchId);
      if (params.limit) sp.append("limit", String(params.limit));
      const qs = sp.toString() ? `?${sp.toString()}` : "";
      return await apiFetch<any>(`/api/returns/supplier${qs}`);
    },
    async createSupplierReturn(payload: {
      branchId?: string;
      supplierName: string;
      invoiceRef?: string;
      productId?: string;
      productName: string;
      batchNo?: string;
      qty: number;
      unit?: string;
      totalValue: number;
      settlementType: "NOTA_KREDIT" | "TUKAR_BATCH";
      reason?: string;
      pic?: string;
    }) {
      return await apiFetch<any>("/api/returns/supplier", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    async resolveSupplierReturn(id: string, payload: { settlementType?: string; creditNoteNo?: string } = {}) {
      return await apiFetch<any>(`/api/returns/supplier/${id}/resolve`, {
        method: "POST",
        body: JSON.stringify(payload)
      });
    }
  },
  notifications: {
    async list(params?: { limit?: number; unread?: boolean; category?: string }) {
      const q = new URLSearchParams();
      if (params?.limit) q.set("limit", String(params.limit));
      if (params?.unread) q.set("unread", "true");
      if (params?.category) q.set("category", params.category);
      const qs = q.toString() ? `?${q.toString()}` : "";
      return await apiFetch<{
        success: boolean;
        data: any[];
        unreadCount: number;
        error?: string;
      }>(`/api/notifications${qs}`);
    },
    async syncAlerts() {
      return await apiFetch<{ success: boolean; synced: number; error?: string }>(
        "/api/notifications/sync-alerts",
        { method: "POST" }
      );
    },
    async markAsRead(id: string) {
      return await apiFetch<{ success: boolean; error?: string }>(
        `/api/notifications/${id}/read`,
        { method: "PATCH" }
      );
    },
    async markAllRead() {
      return await apiFetch<{ success: boolean; error?: string }>(
        "/api/notifications/mark-all-read",
        { method: "POST" }
      );
    },
    async delete(id: string) {
      return await apiFetch<{ success: boolean; error?: string }>(
        `/api/notifications/${id}`,
        { method: "DELETE" }
      );
    },
    async clearRead() {
      return await apiFetch<{ success: boolean; error?: string }>(
        "/api/notifications/clear-read",
        { method: "POST" }
      );
    },
    async clearAll() {
      return await apiFetch<{ success: boolean; error?: string }>(
        "/api/notifications/clear-all",
        { method: "POST" }
      );
    }
  },
  console: {
    async getOverview() {
      return await apiFetch<{ success: boolean; data: any; error?: string }>("/api/console/overview");
    },
    async listTenants(params?: {
      search?: string;
      planCode?: string;
      status?: string;
      page?: number;
      limit?: number;
    }) {
      const qs = new URLSearchParams();
      if (params?.search) qs.set("search", params.search);
      if (params?.planCode) qs.set("planCode", params.planCode);
      if (params?.status) qs.set("status", params.status);
      if (params?.page) qs.set("page", String(params.page));
      if (params?.limit) qs.set("limit", String(params.limit));
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      return await apiFetch<{ success: boolean; data: any; error?: string }>(`/api/console/tenants${suffix}`);
    },
    async createTenant(payload: {
      name: string;
      subdomain: string;
      planCode: string;
      ownerName: string;
      ownerEmail: string;
      ownerUsername: string;
      ownerPassword: string;
      branchName?: string;
      phone?: string;
      discountType?: string;
      discountValue?: number;
      voucherCode?: string;
      discountNotes?: string;
    }) {
      return await apiFetch<{ success: boolean; message?: string; data?: any; error?: string }>(
        "/api/console/tenants",
        { method: "POST", body: JSON.stringify(payload) }
      );
    },
    async updateTenant(
      tenantId: string,
      payload: {
        name?: string;
        planCode?: string;
        subscriptionStatus?: string;
        maxBranches?: number;
        maxUsers?: number;
        userQuotaPerBranch?: number;
        discountType?: string;
        discountValue?: number;
        voucherCode?: string | null;
        discountNotes?: string | null;
        isActive?: boolean;
      }
    ) {
      return await apiFetch<{ success: boolean; message?: string; error?: string }>(
        `/api/console/tenants/${tenantId}`,
        { method: "PATCH", body: JSON.stringify(payload) }
      );
    },
    async updateTenantDiscount(
      tenantId: string,
      payload: {
        discountType: string;
        discountValue: number;
        voucherCode?: string | null;
        discountNotes?: string | null;
      }
    ) {
      return await apiFetch<{ success: boolean; message?: string; data?: any; error?: string }>(
        `/api/console/tenants/${tenantId}/discount`,
        { method: "PATCH", body: JSON.stringify(payload) }
      );
    },
    async impersonateTenant(tenantId: string, reason?: string) {
      return await apiFetch<{
        success: boolean;
        data?: { handoffCode: string; targetSubdomain: string; tenantName: string };
        error?: string;
      }>(`/api/console/tenants/${tenantId}/impersonate`, {
        method: "POST",
        body: JSON.stringify({ reason })
      });
    },
    async listTenantInvoices(tenantId: string) {
      return await apiFetch<{ success: boolean; data?: any[]; error?: string }>(
        `/api/console/billing/tenants/${tenantId}/invoices`
      );
    },
    async verifyInvoice(invoiceId: string) {
      return await apiFetch<{ success: boolean; message?: string; error?: string }>(
        `/api/console/billing/invoices/${invoiceId}/verify`,
        { method: "POST" }
      );
    },
    async getSystemHealth() {
      return await apiFetch<{ success: boolean; data: any; error?: string }>("/api/console/system/health");
    },
    async getSystemLogs(params?: {
      statusGroup?: string;
      search?: string;
      dateFrom?: string;
      dateTo?: string;
      limit?: number;
    }) {
      const qs = new URLSearchParams();
      if (params?.statusGroup) qs.set("statusGroup", params.statusGroup);
      if (params?.search) qs.set("search", params.search);
      if (params?.dateFrom) qs.set("dateFrom", params.dateFrom);
      if (params?.dateTo) qs.set("dateTo", params.dateTo);
      if (params?.limit) qs.set("limit", String(params.limit));
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      return await apiFetch<{ success: boolean; data: any; error?: string }>(
        `/api/console/system/logs${suffix}`
      );
    },
    async getImpersonationHistory() {
      return await apiFetch<{ success: boolean; data: any[]; error?: string }>(
        "/api/console/system/impersonations"
      );
    },
    async setMaintenanceMode(payload: {
      maintenanceMode: boolean;
      maintenanceMessage?: string;
      maintenanceScheduledAt?: string | null;
    }) {
      return await apiFetch<{ success: boolean; data: any; error?: string }>(
        "/api/console/system/maintenance",
        { method: "POST", body: JSON.stringify(payload) }
      );
    },
    async runSystemAction(action: "docker-check" | "backup-db" | "clear-cache") {
      return await apiFetch<{ success: boolean; data: any; error?: string }>(
        `/api/console/system/action/${action}`,
        { method: "POST" }
      );
    },
    async getAuditLogs(params?: { dateFrom?: string; dateTo?: string; search?: string }) {
      const qs = new URLSearchParams();
      if (params?.dateFrom) qs.set("dateFrom", params.dateFrom);
      if (params?.dateTo) qs.set("dateTo", params.dateTo);
      if (params?.search) qs.set("search", params.search);
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      return await apiFetch<{ success: boolean; data: any[]; error?: string }>(
        `/api/console/system/audit-logs${suffix}`
      );
    },
    async getRbacUsers(params?: {
      scope?: "platform" | "all";
      search?: string;
      role?: string;
      tenantId?: string;
      page?: number;
      limit?: number;
    }) {
      const qs = new URLSearchParams();
      if (params?.scope) qs.set("scope", params.scope);
      if (params?.search) qs.set("search", params.search);
      if (params?.role) qs.set("role", params.role);
      if (params?.tenantId) qs.set("tenantId", params.tenantId);
      if (params?.page) qs.set("page", String(params.page));
      if (params?.limit) qs.set("limit", String(params.limit));
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      return await apiFetch<{ success: boolean; data: any; error?: string }>(
        `/api/console/settings/rbac/users${suffix}`
      );
    },
    async createPlatformSuperadmin(payload: {
      fullName: string;
      email: string;
      username: string;
      password: string;
      phone?: string;
    }) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        "/api/console/settings/rbac/superadmins",
        { method: "POST", body: JSON.stringify(payload) }
      );
    },
    async updateRbacUserAccess(
      userId: string,
      payload: {
        isActive?: boolean;
        role?: string;
        customPermissions?: string[];
        resetPassword?: string;
      }
    ) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        `/api/console/settings/rbac/users/${userId}`,
        { method: "PATCH", body: JSON.stringify(payload) }
      );
    },
    async getRbacMatrix() {
      return await apiFetch<{
        success: boolean;
        data?: {
          defaults: Record<string, string[]>;
          overrides: Record<string, string[]>;
          effective: Record<string, string[]>;
        };
        error?: string;
      }>("/api/console/settings/rbac/matrix");
    },
    async updateRbacMatrix(overrides: Record<string, string[]>) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        "/api/console/settings/rbac/matrix",
        { method: "PUT", body: JSON.stringify({ overrides }) }
      );
    },
    async resetRbacMatrix(role?: string) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        "/api/console/settings/rbac/matrix/reset",
        { method: "POST", body: JSON.stringify({ role }) }
      );
    },
    async getPlatformConfig() {
      return await apiFetch<{ success: boolean; data: any; error?: string }>(
        "/api/console/settings/config"
      );
    },
    async updatePlatformConfig(payload: {
      platformName: string;
      baseDomain: string;
      supportEmail?: string;
      supportWhatsapp?: string;
      defaultTrialDays: number;
      allowPublicRegistration: boolean;
      impersonationMaxMinutes: number;
    }) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        "/api/console/settings/config",
        { method: "PUT", body: JSON.stringify(payload) }
      );
    },
    async getOnboarding(search?: string) {
      const suffix = search ? `?search=${encodeURIComponent(search)}` : "";
      return await apiFetch<{ success: boolean; data: any; error?: string }>(
        `/api/console/onboarding${suffix}`
      );
    },
    async getBillingOverview(params?: { search?: string; status?: string }) {
      const qs = new URLSearchParams();
      if (params?.search) qs.set("search", params.search);
      if (params?.status) qs.set("status", params.status);
      const suffix = qs.toString() ? `?${qs.toString()}` : "";
      return await apiFetch<{ success: boolean; data: any; error?: string }>(
        `/api/console/billing/overview${suffix}`
      );
    },
    async createInvoice(payload: {
      tenantId: string;
      amount: number;
      paymentMethod?: string;
      notes?: string;
    }) {
      return await apiFetch<{ success: boolean; message?: string; data?: any; error?: string }>(
        "/api/console/billing/invoices",
        { method: "POST", body: JSON.stringify(payload) }
      );
    },
    async submitInvoicePayment(
      invoiceId: string,
      payload: {
        paymentMethod?: string;
        gatewayRef?: string;
        payerName?: string;
        paymentRef?: string;
        proofImageUrl?: string;
        notes?: string;
      }
    ) {
      return await apiFetch<{ success: boolean; message?: string; data?: any; error?: string }>(
        `/api/console/billing/invoices/${invoiceId}/submit-payment`,
        { method: "POST", body: JSON.stringify(payload) }
      );
    },
    async getBranchesOverview(search?: string) {
      const suffix = search ? `?search=${encodeURIComponent(search)}` : "";
      return await apiFetch<{ success: boolean; data: any; error?: string }>(
        `/api/console/branches${suffix}`
      );
    },
    async createPlan(payload: {
      code: string;
      name: string;
      billingCycle: string;
      pricingModel?: string;
      price: number;
      minBranches?: number;
      maxBranches: number;
      maxUsers?: number;
      userQuotaPerBranch?: number;
      trialDays?: number;
    }) {
      return await apiFetch<{ success: boolean; message?: string; data?: any; error?: string }>(
        "/api/console/billing/plans",
        { method: "POST", body: JSON.stringify(payload) }
      );
    },
    async updatePlan(
      planId: string,
      payload: {
        name?: string;
        pricingModel?: string;
        price?: number;
        minBranches?: number;
        maxBranches?: number;
        maxUsers?: number;
        userQuotaPerBranch?: number;
        trialDays?: number;
        isActive?: boolean;
      }
    ) {
      return await apiFetch<{ success: boolean; message?: string; data?: any; error?: string }>(
        `/api/console/billing/plans/${planId}`,
        { method: "PATCH", body: JSON.stringify(payload) }
      );
    },
    async updateQrisConfig(payload: {
      qrisStaticPayload: string;
      qrisMerchantName?: string;
      billingAutoGenerateDaysBefore?: number;
      enabledPaymentChannels?: string[];
      manualBankAccounts?: Array<{
        bankName: string;
        accountNumber: string;
        accountHolder: string;
        isActive?: boolean;
      }>;
    }) {
      return await apiFetch<{ success: boolean; message?: string; data?: any; error?: string }>(
        "/api/console/billing/qris-config",
        { method: "POST", body: JSON.stringify(payload) }
      );
    },
    async autoGenerateInvoices() {
      return await apiFetch<{ success: boolean; message?: string; data?: any; error?: string }>(
        "/api/console/billing/auto-generate",
        { method: "POST" }
      );
    },
    async upgradePlan(payload: {
      tenantId?: string;
      planId: string;
      paymentMethod?: string;
      paymentChannel?: string;
      voucherCode?: string;
    }) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        "/api/console/billing/upgrade",
        { method: "POST", body: JSON.stringify(payload) }
      );
    },
    async cancelScheduledDowngrade(tenantId?: string) {
      return await apiFetch<{ success: boolean; message?: string; data?: any; error?: string }>(
        "/api/console/billing/cancel-downgrade",
        { method: "POST", body: JSON.stringify({ tenantId }) }
      );
    },
    async getInvoiceQris(invoiceId: string) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        `/api/console/billing/invoices/${invoiceId}/qris`
      );
    },
    async switchInvoiceChannel(invoiceId: string, channel: string) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        `/api/console/billing/invoices/${invoiceId}/channel`,
        { method: "POST", body: JSON.stringify({ channel }) }
      );
    },
    async checkInvoiceStatus(invoiceId: string) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        `/api/console/billing/invoices/${invoiceId}/status`
      );
    },
    async listVouchers() {
      return await apiFetch<{ success: boolean; data?: any[]; error?: string }>(
        "/api/console/billing/vouchers"
      );
    },
    async createVoucher(payload: {
      code: string;
      description?: string;
      discountType: string;
      discountValue: number;
      duration?: string;
      maxUses?: number;
      expiresAt?: string | null;
    }) {
      return await apiFetch<{ success: boolean; message?: string; data?: any; error?: string }>(
        "/api/console/billing/vouchers",
        { method: "POST", body: JSON.stringify(payload) }
      );
    },
    async toggleVoucher(voucherId: string, isActive: boolean) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        `/api/console/billing/vouchers/${voucherId}`,
        { method: "PATCH", body: JSON.stringify({ isActive }) }
      );
    },
    async deleteVoucher(voucherId: string) {
      return await apiFetch<{ success: boolean; message?: string; error?: string }>(
        `/api/console/billing/vouchers/${voucherId}`,
        { method: "DELETE" }
      );
    },
    async validateVoucher(code: string, baseAmount: number) {
      return await apiFetch<{ success: boolean; data?: any; error?: string }>(
        "/api/console/billing/vouchers/validate",
        { method: "POST", body: JSON.stringify({ code, baseAmount }) }
      );
    },
    async getBillingGuardStatus() {
      return await apiFetch<{
        success: boolean;
        data?: {
          lockState: "NORMAL" | "DUE_REMINDER" | "GRACE_WARNING" | "LOCKED";
          daysOverdue: number;
          graceRemainingDays: number;
          daysUntilDue?: number | null;
          dueDate?: string | null;
          warnings: string[];
        };
        error?: string;
      }>("/api/console/billing/guard-status");
    }
  }
};
