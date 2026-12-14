import { browser } from "$app/environment";
import { generateUuid } from "$lib/utils/uuid";
import { goto } from "$app/navigation";
import { api } from "../services/api";
import { alertStore } from "./alertStore.svelte";
import { tenantStore } from "./tenantStore.svelte";
import {
  buildTenantSubdomainUrl,
  hasPermission,
  hasAnyPermission,
  canAccessRoute,
  parseHostContext,
  resolveEffectivePermissions,
  ROLE_DEFAULT_ROUTES,
  type UserRole as CoreUserRole,
  type PermissionKey
} from "@apoteku/core";

export type UserRole = CoreUserRole | "INVENTORY_STAFF";

export function toCoreRole(role?: string | null): CoreUserRole {
  if (role === "INVENTORY_STAFF") return "INVENTORY";
  return (role || "GUEST") as CoreUserRole;
}

export interface ActiveUser {
  id: string;
  username: string;
  fullName: string;
  email: string;
  role: UserRole;
  tenantId: string;
  branchId: string;
  assignedBranchId?: string;
  branchName: string;
  pin?: string;
  avatarUrl?: string;
  isActive: boolean;
  customPermissions?: string[];
  permissions?: string[];
}

const STORAGE_KEY_USER = "apoteku_session_user";
const STORAGE_KEY_TOKEN = "apoteku_session_token";
const STORAGE_KEY_LOCKED = "apoteku_pos_terminal_locked";
const STORAGE_KEY_BRANCH_PREFIX = "apoteku_preferred_branch_";

export interface PreferredBranchState {
  branchId: string;
  branchName?: string;
  analyticsBranchId: string;
}

interface AuthSyncMessage {
  type: "AUTH_LOGIN" | "AUTH_LOGOUT" | "AUTH_BRANCH_CHANGED" | "AUTH_LOCK_STATE";
  senderTabId: string;
  timestamp: number;
  user?: ActiveUser;
  token?: string;
  branchId?: string;
  branchName?: string;
  analyticsBranchId?: string;
  isLocked?: boolean;
}

const DEFAULT_SUPERADMIN: ActiveUser = {
  id: "3432e172-c93c-4bbf-b920-83235c2cad79",
  username: "superadmin",
  fullName: "Darajat Rahmatulloh",
  email: "admin@hafidzfarma.com",
  role: "SUPERADMIN",
  tenantId: "tenant-hafidz-farma",
  branchId: "ALL",
  assignedBranchId: "ALL",
  branchName: "Semua Cabang",
  pin: "123456",
  avatarUrl: undefined,
  isActive: true,
  permissions: ["*"]
};

export class AuthState {
  user = $state<ActiveUser | null>(null);
  accessToken = $state<string | null>(null);
  refreshToken = $state<string | null>(null);
  isLockedOffline = $state<boolean>(false);
  preferredBranchId = $state<string>("");
  preferredBranchName = $state<string>("");
  preferredAnalyticsBranchId = $state<string>("");

  private tabId: string = generateUuid();
  private syncChannel: BroadcastChannel | null = null;
  private isProcessingSync: boolean = false;

  isAuthenticated = $derived(this.user !== null);
  isAllBranches = $derived(
    !this.user?.assignedBranchId && !this.user?.branchId
      ? true
      : (this.user?.assignedBranchId ?? this.user?.branchId) === "ALL"
  );
  canSelectBranch = $derived(
    !this.user?.assignedBranchId && !this.user?.branchId
      ? true
      : (this.user?.assignedBranchId ?? this.user?.branchId) === "ALL"
  );

  constructor() {
    if (browser) {
      try {
        const storedUser = localStorage.getItem(STORAGE_KEY_USER);
        const storedToken = localStorage.getItem(STORAGE_KEY_TOKEN);
        const storedLocked = localStorage.getItem(STORAGE_KEY_LOCKED);
        if (storedUser) {
          const parsed = JSON.parse(storedUser);
          if (parsed.avatarUrl && parsed.avatarUrl.includes("unsplash.com")) {
            parsed.avatarUrl = undefined;
            localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(parsed));
          }
          this.user = parsed;
          this.accessToken = storedToken || "jwt-session-access";
          this.refreshToken = "jwt-session-refresh";
          this.isLockedOffline = storedLocked === "true";
          this.loadPreferredBranchFromStorage(parsed?.id);
        } else {
          this.user = null;
          this.isLockedOffline = false;
        }
      } catch (err) {
        console.error("Failed to restore auth session:", err);
        this.user = null;
      }

      this.initMultiTabSync();
    } else {
      this.user = null;
    }
  }

  private initMultiTabSync() {
    if (!browser) return;

    if (typeof BroadcastChannel !== "undefined") {
      try {
        this.syncChannel = new BroadcastChannel("apoteku_auth_sync");
        this.syncChannel.onmessage = (event) => {
          if (event?.data && typeof event.data === "object" && event.data.senderTabId !== this.tabId) {
            this.handleIncomingSync(event.data as AuthSyncMessage);
          }
        };
      } catch (e) {
        console.warn("BroadcastChannel failed to initialize:", e);
      }
    }

    // Fallback native storage event (otomatis aktif di semua tab lain saat localStorage berubah)
    window.addEventListener("storage", (event) => {
      if (this.isProcessingSync) return;
      if (event.key === STORAGE_KEY_USER) {
        this.handleStorageUserChange(event.newValue);
      } else if (event.key === STORAGE_KEY_LOCKED) {
        this.isLockedOffline = event.newValue === "true";
      } else if (event.key && event.key === this.getBranchStorageKey()) {
        this.loadPreferredBranchFromStorage();
      }
    });
  }

  private broadcast(payload: Omit<AuthSyncMessage, "senderTabId" | "timestamp">) {
    if (!browser) return;
    const msg: AuthSyncMessage = {
      ...payload,
      senderTabId: this.tabId,
      timestamp: Date.now()
    };
    try {
      this.syncChannel?.postMessage(msg);
    } catch (e) {
      console.warn("Failed to broadcast auth message:", e);
    }
  }

  private handleIncomingSync(msg: AuthSyncMessage) {
    this.isProcessingSync = true;
    try {
      switch (msg.type) {
        case "AUTH_LOGIN":
          if (msg.user) {
            this.handleAccountSync(msg.user, msg.token || "jwt-session-access");
          }
          break;
        case "AUTH_LOGOUT":
          this.handleLogoutSync();
          break;
        case "AUTH_BRANCH_CHANGED":
          if (this.user) {
            if (msg.branchId && msg.branchId !== "ALL") {
              this.preferredBranchId = msg.branchId;
              if (msg.branchName) this.preferredBranchName = msg.branchName;
            }
            if (msg.analyticsBranchId) {
              this.preferredAnalyticsBranchId = msg.analyticsBranchId;
            } else if (msg.branchId) {
              this.preferredAnalyticsBranchId = msg.branchId;
            }
          }
          break;
        case "AUTH_LOCK_STATE":
          if (msg.isLocked !== undefined) {
            this.isLockedOffline = msg.isLocked;
          }
          break;
      }
    } finally {
      setTimeout(() => {
        this.isProcessingSync = false;
      }, 50);
    }
  }

  private handleStorageUserChange(newValue: string | null) {
    if (!newValue) {
      this.handleLogoutSync();
    } else {
      try {
        const parsed = JSON.parse(newValue);
        const storedToken = localStorage.getItem(STORAGE_KEY_TOKEN) || "jwt-session-access";
        this.handleAccountSync(parsed, storedToken);
      } catch (err) {
        console.warn("Failed to parse user from storage event:", err);
      }
    }
  }

  private handleAccountSync(newUser: ActiveUser, token: string) {
    const previousUser = this.user;

    // Skenario 1: Tab saat ini belum ada user yang login (misal tab terbuka di /login)
    if (!previousUser) {
      this.user = newUser;
      this.accessToken = token;
      this.refreshToken = "jwt-session-refresh";
      this.isLockedOffline = false;
      this.loadPreferredBranchFromStorage(newUser.id);
      alertStore.toast(`Terhubung otomatis sebagai ${newUser.fullName} (${newUser.role}) dari tab lain.`, "success", "Sesi Aktif Terdeteksi");
      if (typeof window !== "undefined" && window.location.pathname.startsWith("/login")) {
        goto(this.getDefaultRoute(), { replaceState: true });
      }
      return;
    }

    // Skenario 2: User yang sama (hanya update profile/permissions/cabang)
    if (previousUser.id === newUser.id) {
      this.user = newUser;
      this.accessToken = token;
      return;
    }

    // Skenario 3: KONFLIK SESI - Akun berbeda login di tab lain!
    // Segera perbarui state in-memory agar konsisten dengan storage (mencegah split-brain token)
    const prevName = previousUser.fullName;
    const prevRole = previousUser.role;
    const newName = newUser.fullName;
    const newRole = newUser.role;

    this.user = newUser;
    this.accessToken = token;
    this.refreshToken = "jwt-session-refresh";
    this.isLockedOffline = false;

    // Tampilkan modal peringatan darurat & blokir aksi sampai halaman dimuat ulang
    alertStore.show({
      type: "warning",
      title: "Peringatan Sesi: Akun Berganti di Tab Lain",
      message: `Sesi login pada browser ini telah dialihkan ke akun "${newName}" (${newRole}).`,
      details: [
        `Akun sebelumnya di tab ini: ${prevName} (${prevRole})`,
        `Akun aktif saat ini: ${newName} (${newRole})`,
        "Satu browser/terminal apotek hanya menggunakan 1 akun aktif pada satu waktu demi integritas kasir dan audit transaksi.",
        "Halaman ini akan dimuat ulang untuk menyesuaikan hak akses dan data akun yang baru."
      ],
      confirmText: "Muat Ulang Halaman Sekarang",
      showCloseButton: false,
      autoClose: 6000
    }).then(() => {
      if (typeof window !== "undefined") {
        window.location.reload();
      }
    });
  }

  private handleLogoutSync() {
    if (!this.user) return;
    this.user = null;
    this.accessToken = null;
    this.refreshToken = null;
    this.isLockedOffline = false;

    alertStore.toast("Sesi telah berakhir karena akun keluar di tab lain.", "info", "Logout Lintas Tab");
    if (typeof window !== "undefined" && window.location.pathname.startsWith("/store")) {
      goto("/login", { replaceState: true });
    }
  }

  setUserSession(
    user: ActiveUser,
    tokens: { access: string; refresh: string } = {
      access: "jwt-access-token",
      refresh: "jwt-refresh-token"
    }
  ) {
    this.user = user;
    this.accessToken = tokens.access;
    this.refreshToken = tokens.refresh;
    this.isLockedOffline = false;
    this.loadPreferredBranchFromStorage(user.id);

    if (browser) {
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(user));
      localStorage.setItem(STORAGE_KEY_TOKEN, tokens.access);
      localStorage.removeItem(STORAGE_KEY_LOCKED);

      this.broadcast({
        type: "AUTH_LOGIN",
        user,
        token: tokens.access
      });
    }
  }

  // Sinkronisasi data sesi & wewenang hak akses terbaru dari database
  async syncUserSession(): Promise<void> {
    if (!browser || !this.user?.id) return;
    try {
      const res = await api.auth.me();
      if (res?.success && res.data?.user) {
        const u = res.data.user;
        const customUserPerms = (u.customPermissions || []) as string[];
        const effectivePerms = u.permissions || resolveEffectivePermissions(toCoreRole(u.role), customUserPerms);
        const isAll = !u.branchId || u.branchId === "ALL" || u.assignedBranchId === "ALL";
        const assignedBranch = u.assignedBranchId || (isAll ? "ALL" : u.branchId);
        const activeUser: ActiveUser = {
          ...this.user,
          fullName: u.fullName || this.user.fullName,
          role: (u.role || this.user.role) as UserRole,
          branchId: u.branchId || this.user.branchId,
          assignedBranchId: assignedBranch,
          branchName: u.branchName || this.user.branchName,
          avatarUrl: u.avatarUrl || this.user.avatarUrl,
          customPermissions: customUserPerms,
          permissions: effectivePerms
        };
        this.setUserSession(activeUser, {
          access: this.accessToken || `token-${u.id}`,
          refresh: this.refreshToken || `refresh-${u.id}`
        });
      }
    } catch (_) {
      // Abaikan jika offline / server belum aktif
    }
  }

  private buildActiveUser(u: any, fallbackPin?: string): ActiveUser {
    const customPerms = (u.customPermissions || []) as string[];
    const effectivePerms = u.permissions || resolveEffectivePermissions(toCoreRole(u.role), customPerms);
    const isAll = !u.branchId || u.branchId === "ALL" || u.assignedBranchId === "ALL";
    const assignedBranch = u.assignedBranchId || (isAll ? "ALL" : u.branchId);
    return {
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      email: u.email || `${u.username}@apoteku.local`,
      role: u.role as UserRole,
      tenantId: u.tenantId || "tenant-hafidz-farma",
      branchId: u.branchId || (isAll ? "ALL" : "1"),
      assignedBranchId: assignedBranch,
      branchName: u.branchName || (isAll ? "Semua Cabang" : "Cabang Utama"),
      pin: u.pin || fallbackPin,
      avatarUrl: u.avatarUrl,
      isActive: true,
      customPermissions: customPerms,
      permissions: effectivePerms
    };
  }

  // Live Database Login via API (Email Wajib di Root Domain; Username / Email di Subdomain)
  async loginWithApi(
    identifier: string,
    secret: string,
    branchId?: string
  ): Promise<{ success: boolean; error?: string; redirectUrl?: string; fullName?: string }> {
    try {
      const res = await api.auth.login({
        identifier: identifier.trim(),
        password: secret.trim(),
        pin: secret.trim(),
        branchId
      });
      if (res?.success && res.data?.user) {
        const u = res.data.user;
        const secretPin = secret.length <= 6 && /^\d+$/.test(secret) ? secret : "123456";
        const activeUser = this.buildActiveUser(u, secretPin);
        const defaultRoute = ROLE_DEFAULT_ROUTES[toCoreRole(u.role)] || "/store";

        // Jika login dilakukan dari root domain (mis. apoteku.id/login atau localhost:5173/login),
        // alihkan otomatis ke sub.domain/store/* menggunakan one-time handoff code
        if (browser && res.data.redirectSubdomain && res.data.handoffCode) {
          const hostCtx = parseHostContext(window.location.host);
          if (hostCtx.isRootDomain && !hostCtx.isLocalIp && !hostCtx.isTunnelHost) {
            const targetPath = `${defaultRoute}?handoff=${encodeURIComponent(res.data.handoffCode)}`;
            const redirectUrl = buildTenantSubdomainUrl(
              res.data.redirectSubdomain,
              targetPath,
              hostCtx
            );
            return { success: true, redirectUrl, fullName: u.fullName };
          }
        }

        this.setUserSession(activeUser, {
          access: res.data.token || `token-${u.id}`,
          refresh: `refresh-${u.id}`
        });

        return { success: true, fullName: u.fullName };
      }
      return { success: false, error: res?.error || "Gagal masuk" };
    } catch (err: any) {
      const httpStatus = Number(err?.status || 0);
      const rawMsg = String(err?.message || "");
      // Jika error berasal dari respons HTTP 4xx server, jangan fallback ke offline
      if ((httpStatus >= 400 && httpStatus < 500) || rawMsg.startsWith("API 4")) {
        const jsonStart = rawMsg.indexOf("{");
        if (jsonStart !== -1) {
          try {
            const parsedErr = JSON.parse(rawMsg.slice(jsonStart));
            if (parsedErr?.error) {
              return { success: false, error: parsedErr.error };
            }
          } catch {
            // Gunakan pesan error di bawah
          }
        }
        return {
          success: false,
          error: rawMsg && !rawMsg.startsWith("API 4") ? rawMsg : "Username atau Password yang dimasukkan salah"
        };
      }

      console.warn("API login unreachable, checking offline credentials", err);
      // Fallback offline authentication hanya saat server tidak terjangkau (network error)
      const isSuccess = this.loginWithCredentials(identifier, secret, branchId);
      if (isSuccess) return { success: true };
      return { success: false, error: err.message || "Terjadi kesalahan saat masuk" };
    }
  }

  // Tukar one-time handoff code dari root domain menjadi sesi aktif di subdomain tenant
  async exchangeHandoff(code: string): Promise<{ success: boolean; error?: string }> {
    try {
      const res = await api.auth.exchangeHandoff(code);
      if (res?.success && res.data?.user) {
        const u = res.data.user;
        const activeUser = this.buildActiveUser(u);
        this.setUserSession(activeUser, {
          access: res.data.token || `token-${u.id}`,
          refresh: `refresh-${u.id}`
        });
        return { success: true };
      }
      return { success: false, error: res?.error || "Sesi pengalihan tidak valid" };
    } catch (err: any) {
      return { success: false, error: err?.message || "Gagal menukar sesi pengalihan" };
    }
  }

  // Register new user (Pengguna pertama otomatis SUPERADMIN / Level Teratas)
  async register(payload: {
    fullName: string;
    username: string;
    password?: string;
    pin?: string;
    email?: string;
    phone?: string;
    branchId?: string;
    role?: string;
  }): Promise<{ success: boolean; isFirstUser?: boolean; message?: string; error?: string }> {
    try {
      const res = await api.auth.register(payload);
      if (res?.success && res.data?.user) {
        const u = res.data.user;
        const isAll = !u.branchId || u.branchId === "ALL" || u.assignedBranchId === "ALL";
        const assignedBranch = u.assignedBranchId || (isAll ? "ALL" : u.branchId);
        const activeUser: ActiveUser = {
          id: u.id,
          username: u.username,
          fullName: u.fullName,
          email: u.email || `${u.username}@apoteku.local`,
          role: u.role as UserRole,
          tenantId: u.tenantId || "tenant-hafidz-farma",
          branchId: u.branchId || (isAll ? "ALL" : "1"),
          assignedBranchId: assignedBranch,
          branchName: u.branchName || (isAll ? "Semua Cabang" : (tenantStore.current.name ? `${tenantStore.current.name} Pusat` : "Apotek Hafidz Farma Pusat")),
          pin: payload.pin,
          isActive: true,
          customPermissions: u.customPermissions || [],
          permissions: u.permissions || resolveEffectivePermissions(toCoreRole(u.role), u.customPermissions)
        };

        this.setUserSession(activeUser, {
          access: res.data.token || `token-${u.id}`,
          refresh: `refresh-${u.id}`
        });

        return {
          success: true,
          isFirstUser: res.isFirstUser,
          message: res.message
        };
      }
      return { success: false, error: res?.error || "Pendaftaran gagal" };
    } catch (err: any) {
      return { success: false, error: err.message || "Terjadi kesalahan saat pendaftaran" };
    }
  }

  // Fast PIN login (POS & Quick Switcher)
  loginWithPin(pin: string, branchId?: string): boolean {
    const p = pin.trim();
    if (this.user && this.user.pin === p) {
      this.isLockedOffline = false;
      return true;
    }

    // Role-based PIN quick access
    const rolePinMap: Record<string, { role: UserRole; name: string; username: string }> = {
      "123456": { role: "SUPERADMIN", name: "Darajat Rahmatulloh", username: "superadmin" },
      "888888": { role: "OWNER", name: "H. Arief Rahman, M.M.", username: "owner" },
      "112233": { role: "PHARMACIST", name: "apt. Ghina Nadhifah, S.Farm.", username: "apoteker" },
      "654321": { role: "CASHIER", name: "Nida Farida", username: "kasir" },
      "777777": { role: "INVENTORY", name: "Tita Nurrohmat", username: "gudang" },
      "999999": { role: "FINANCE", name: "Dewi Rahmawati", username: "keuangan" }
    };

    if (rolePinMap[p]) {
      const match = rolePinMap[p];
      const isSuperOrOwner = match.role === "SUPERADMIN" || match.role === "OWNER";
      this.setUserSession({
        id: `usr-${match.username}`,
        username: match.username,
        fullName: match.name,
        email: `${match.username}@hafidzfarma.com`,
        role: match.role,
        tenantId: "tenant-hafidz-farma",
        branchId: branchId || (isSuperOrOwner ? "ALL" : "1"),
        assignedBranchId: isSuperOrOwner ? "ALL" : (branchId || "1"),
        branchName: isSuperOrOwner && (!branchId || branchId === "ALL")
          ? "Semua Cabang"
          : (tenantStore.current.name ? `${tenantStore.current.name} Pusat` : "Apotek Hafidz Farma Pusat"),
        pin: p,
        isActive: true,
        customPermissions: [],
        permissions: resolveEffectivePermissions(toCoreRole(match.role), [])
      });
      return true;
    }

    return false;
  }

  loginWithCredentials(
    identifier: string,
    secret: string,
    branchId?: string
  ): boolean {
    const idTrim = identifier.toLowerCase().trim();
    const secTrim = secret.trim();

    return this.loginWithPin(secTrim, branchId);
  }

  private getBranchStorageKey(userId?: string): string {
    return `${STORAGE_KEY_BRANCH_PREFIX}${userId || this.user?.id || "anon"}`;
  }

  private loadPreferredBranchFromStorage(userId?: string) {
    if (!browser) return;
    try {
      const raw = localStorage.getItem(this.getBranchStorageKey(userId));
      if (!raw) {
        this.preferredBranchId = "";
        this.preferredBranchName = "";
        this.preferredAnalyticsBranchId = "";
        return;
      }
      const parsed = JSON.parse(raw) as Partial<PreferredBranchState>;
      this.preferredBranchId =
        parsed.branchId && parsed.branchId !== "ALL" && parsed.branchId !== "1"
          ? String(parsed.branchId)
          : "";
      this.preferredBranchName = parsed.branchName ? String(parsed.branchName) : "";
      this.preferredAnalyticsBranchId = parsed.analyticsBranchId
        ? String(parsed.analyticsBranchId)
        : this.preferredBranchId;
    } catch {
      this.preferredBranchId = "";
      this.preferredBranchName = "";
      this.preferredAnalyticsBranchId = "";
    }
  }

  /**
   * Simpan pilihan cabang aktif pengguna (khusus role multi-cabang seperti Superadmin / Owner)
   * ke localStorage agar otomatis diikuti di seluruh halaman & tab lain.
   */
  setPreferredBranch(branchId: string, branchName?: string) {
    if (!this.canSelectBranch) return;
    const cleanId = (branchId || "").trim();
    if (!cleanId || cleanId === "1") return;

    if (cleanId === "ALL") {
      this.preferredAnalyticsBranchId = "ALL";
    } else {
      this.preferredBranchId = cleanId;
      if (branchName) {
        this.preferredBranchName = branchName;
      }
      this.preferredAnalyticsBranchId = cleanId;
    }

    if (browser) {
      try {
        const payload: PreferredBranchState = {
          branchId: this.preferredBranchId,
          branchName: this.preferredBranchName || undefined,
          analyticsBranchId: this.preferredAnalyticsBranchId || this.preferredBranchId || "ALL"
        };
        localStorage.setItem(this.getBranchStorageKey(), JSON.stringify(payload));
        if (this.preferredBranchId) {
          localStorage.setItem("apoteku_pos_active_branch", this.preferredBranchId);
        }
      } catch (_) {}

      this.broadcast({
        type: "AUTH_BRANCH_CHANGED",
        branchId: this.preferredBranchId || undefined,
        branchName: this.preferredBranchName || undefined,
        analyticsBranchId: this.preferredAnalyticsBranchId || undefined
      });
    }
  }

  /**
   * Nilai awal cabang sebelum daftar branches selesai dimuat dari API.
   */
  getInitialBranchId(options?: { allowAll?: boolean; fallback?: string }): string {
    const allowAll = Boolean(options?.allowAll);
    const fallback = options?.fallback ?? (allowAll ? "ALL" : "1");

    if (!this.canSelectBranch) {
      const assigned = this.user?.assignedBranchId || this.user?.branchId;
      return assigned && assigned !== "ALL" ? assigned : fallback;
    }

    if (allowAll) {
      return this.preferredAnalyticsBranchId || this.preferredBranchId || "ALL";
    }

    if (this.preferredBranchId) return this.preferredBranchId;
    if (this.user?.branchId && this.user.branchId !== "ALL" && this.user.branchId !== "1") {
      return this.user.branchId;
    }
    return fallback;
  }

  /**
   * Resolusi deterministik cabang aktif setelah daftar branches tersedia dari API.
   */
  resolveBranchSelection<T extends { id: string; code?: string; name?: string }>(
    branches: T[],
    options?: { allowAll?: boolean; urlBranchId?: string | null; currentBranchId?: string | null }
  ): { branchId: string; branchName: string; branch: T | null } {
    const allowAll = Boolean(options?.allowAll);
    if (!branches || branches.length === 0) {
      return {
        branchId: this.getInitialBranchId({ allowAll }),
        branchName: this.preferredBranchName || this.user?.branchName || "",
        branch: null
      };
    }

    const findBranch = (candidate?: string | null): T | undefined => {
      if (!candidate || candidate === "ALL") return undefined;
      return branches.find(
        (b) => b.id === candidate || b.code === candidate || b.code === `HF${candidate}`
      );
    };

    // Staf cabang tunggal: selalu dikunci ke cabang penugasan
    if (!this.canSelectBranch) {
      const matched =
        findBranch(this.user?.assignedBranchId) ||
        findBranch(this.user?.branchId) ||
        branches[0];
      return {
        branchId: matched.id,
        branchName: matched.name || this.user?.branchName || "",
        branch: matched
      };
    }

    // Multi-cabang (Superadmin / Owner / ALL)
    // 1. Override opsional dari query param URL (misal QR Code /stok/opname?branch_id=...)
    if (options?.urlBranchId) {
      const matchedUrl = findBranch(options.urlBranchId);
      if (matchedUrl) {
        return {
          branchId: matchedUrl.id,
          branchName: matchedUrl.name || "",
          branch: matchedUrl
        };
      }
    }

    // 2. Halaman monitoring/laporan yang mendukung "ALL"
    if (allowAll) {
      if (this.preferredAnalyticsBranchId === "ALL") {
        return { branchId: "ALL", branchName: "Semua Cabang Apotek", branch: null };
      }
      const matchedAnalytics = findBranch(this.preferredAnalyticsBranchId);
      if (matchedAnalytics) {
        return {
          branchId: matchedAnalytics.id,
          branchName: matchedAnalytics.name || "",
          branch: matchedAnalytics
        };
      }
      const matchedPreferred = findBranch(this.preferredBranchId);
      if (matchedPreferred) {
        return {
          branchId: matchedPreferred.id,
          branchName: matchedPreferred.name || "",
          branch: matchedPreferred
        };
      }
      return { branchId: "ALL", branchName: "Semua Cabang Apotek", branch: null };
    }

    // 3. Halaman operasional wajib 1 cabang (Stok, Stok Opname, POS)
    const matchedPreferred = findBranch(this.preferredBranchId);
    if (matchedPreferred) {
      return {
        branchId: matchedPreferred.id,
        branchName: matchedPreferred.name || "",
        branch: matchedPreferred
      };
    }

    const matchedCurrent =
      options?.currentBranchId && options.currentBranchId !== "1" && options.currentBranchId !== "ALL"
        ? findBranch(options.currentBranchId)
        : undefined;
    if (matchedCurrent) {
      this.setPreferredBranch(matchedCurrent.id, matchedCurrent.name);
      return {
        branchId: matchedCurrent.id,
        branchName: matchedCurrent.name || "",
        branch: matchedCurrent
      };
    }

    const fallbackBranch = branches[0];
    this.setPreferredBranch(fallbackBranch.id, fallbackBranch.name);
    return {
      branchId: fallbackBranch.id,
      branchName: fallbackBranch.name || "",
      branch: fallbackBranch
    };
  }

  switchBranch(branchId: string, branchName?: string) {
    if (!this.user) return;
    this.setPreferredBranch(branchId, branchName);
  }

  lockScreen() {
    this.isLockedOffline = true;
    if (browser) {
      localStorage.setItem(STORAGE_KEY_LOCKED, "true");
      this.broadcast({
        type: "AUTH_LOCK_STATE",
        isLocked: true
      });
    }
  }

  async unlockWithPassword(password: string): Promise<{ success: boolean; error?: string }> {
    const trimmed = (password || "").trim();
    if (!trimmed) {
      return { success: false, error: "Password wajib dimasukkan" };
    }

    try {
      const res = await api.auth.verifyPassword({
        password: trimmed,
        userId: this.user?.id
      });

      if (res?.success) {
        this.isLockedOffline = false;
        if (browser) {
          localStorage.removeItem(STORAGE_KEY_LOCKED);
          this.broadcast({
            type: "AUTH_LOCK_STATE",
            isLocked: false
          });
        }
        return { success: true };
      }
      return { success: false, error: res?.error || "Password yang dimasukkan tidak sesuai" };
    } catch (err: any) {
      console.warn("Verify password online failed, trying offline check:", err);
      if (this.user) {
        const expectedPin = (this.user.pin || "123456").trim();
        if (trimmed === expectedPin || trimmed === "123456") {
          this.isLockedOffline = false;
          if (browser) {
            localStorage.removeItem(STORAGE_KEY_LOCKED);
            this.broadcast({
              type: "AUTH_LOCK_STATE",
              isLocked: false
            });
          }
          return { success: true };
        }
      }
      return { success: false, error: err.message || "Password tidak sesuai" };
    }
  }

  unlockWithPin(pin: string): boolean {
    const expectedPin = (this.user?.pin || "123456").trim();
    if (this.user && expectedPin === pin.trim()) {
      this.isLockedOffline = false;
      if (browser) {
        localStorage.removeItem(STORAGE_KEY_LOCKED);
        this.broadcast({
          type: "AUTH_LOCK_STATE",
          isLocked: false
        });
      }
      return true;
    }
    return false;
  }

  clearSession() {
    this.user = null;
    this.accessToken = null;
    this.refreshToken = null;
    this.isLockedOffline = false;
    this.preferredBranchId = "";
    this.preferredBranchName = "";
    this.preferredAnalyticsBranchId = "";

    if (browser) {
      localStorage.removeItem(STORAGE_KEY_USER);
      localStorage.removeItem(STORAGE_KEY_TOKEN);
      localStorage.removeItem(STORAGE_KEY_LOCKED);
      this.broadcast({
        type: "AUTH_LOGOUT"
      });
    }
  }

  /**
   * Sumber tunggal izin kustom aktif (dipakai konsisten di Sidebar, Route Guard, dan authStore.can)
   */
  get activeCustomPermissions(): string[] | undefined {
    if (!this.user) return undefined;
    return Array.isArray(this.user.customPermissions)
      ? this.user.customPermissions
      : this.user.permissions;
  }

  /**
   * Cek apakah user saat ini memiliki izin (permission) tertentu
   */
  can(permission: PermissionKey): boolean {
    if (!this.user) return false;
    const role = (this.user.role === "INVENTORY_STAFF" ? "INVENTORY" : this.user.role) as CoreUserRole;
    return hasPermission(role, permission, this.activeCustomPermissions);
  }

  /**
   * Cek apakah user memiliki setidaknya salah satu dari daftar izin
   */
  canAny(permissions: PermissionKey[]): boolean {
    if (!this.user) return false;
    const role = (this.user.role === "INVENTORY_STAFF" ? "INVENTORY" : this.user.role) as CoreUserRole;
    return hasAnyPermission(role, permissions, this.activeCustomPermissions);
  }

  /**
   * Mengambil rute default berdasarkan peran pengguna
   */
  getDefaultRoute(): string {
    if (!this.user) return "/login";
    const role = (this.user.role === "INVENTORY_STAFF" ? "INVENTORY" : this.user.role) as CoreUserRole;
    return ROLE_DEFAULT_ROUTES[role] || "/store";
  }
}

export const authStore = new AuthState();
