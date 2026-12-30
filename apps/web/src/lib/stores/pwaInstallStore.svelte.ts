import { browser } from "$app/environment";
import { alertStore } from "./alertStore.svelte";
import { isPwaInstallEligibleRoute } from "./pwaInstallEligibility";

const DISMISS_STORAGE_KEY = "apoteku_pwa_install_dismissed_at";
const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

export { isPwaInstallEligibleRoute };

class PwaInstallStore {
  deferredPrompt = $state<BeforeInstallPromptEvent | null>(null);
  isInstalled = $state(false);
  isDismissed = $state(false);
  isPrompting = $state(false);
  private initialized = false;
  private hasShownToast = false;

  canInstall = $derived(Boolean(this.deferredPrompt) && !this.isInstalled);

  init() {
    if (!browser || this.initialized) return;
    this.initialized = true;

    this.checkStandaloneInstalled();
    this.loadDismissState();

    window.addEventListener("beforeinstallprompt", (event: Event) => {
      event.preventDefault();
      this.deferredPrompt = event as BeforeInstallPromptEvent;
      this.maybeNotifyEligibleToast(window.location.pathname, window.location.host);
    });

    window.addEventListener("appinstalled", () => {
      this.isInstalled = true;
      this.deferredPrompt = null;
      alertStore.toast({
        title: "Aplikasi Berhasil Diinstal",
        message: "Apoteku kini terpasang di perangkat Anda dan siap dipakai untuk akses cepat & mode offline.",
        type: "success",
        duration: 4000
      });
    });
  }

  private checkStandaloneInstalled() {
    if (!browser) return;
    const isStandaloneMedia =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches;
    const isIosStandalone = Boolean((window.navigator as { standalone?: boolean }).standalone);
    this.isInstalled = isStandaloneMedia || isIosStandalone;
  }

  private loadDismissState() {
    if (!browser) return;
    try {
      const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
      if (!raw) {
        this.isDismissed = false;
        return;
      }
      const dismissedAt = Number(raw);
      if (!Number.isFinite(dismissedAt) || Date.now() - dismissedAt > DISMISS_COOLDOWN_MS) {
        localStorage.removeItem(DISMISS_STORAGE_KEY);
        this.isDismissed = false;
        return;
      }
      this.isDismissed = true;
    } catch {
      this.isDismissed = false;
    }
  }

  shouldShowBanner(pathname: string, host?: string): boolean {
    if (!this.canInstall || this.isDismissed) return false;
    const targetHost = host ?? (browser ? window.location.host : "");
    return isPwaInstallEligibleRoute(pathname, targetHost);
  }

  maybeNotifyEligibleToast(pathname: string, host?: string) {
    if (!browser || this.hasShownToast || !this.canInstall || this.isDismissed) return;
    const targetHost = host ?? window.location.host;
    if (!isPwaInstallEligibleRoute(pathname, targetHost)) return;

    this.hasShownToast = true;
    alertStore.toast({
      title: "Install Aplikasi Apoteku",
      message: "Aplikasi siap dipasang ke perangkat untuk akses kasir lebih cepat & mode offline.",
      type: "info",
      duration: 5000
    });
  }

  dismissBanner() {
    this.isDismissed = true;
    if (!browser) return;
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // Abaikan kegagalan akses localStorage
    }
  }

  async promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
    if (!this.deferredPrompt || this.isPrompting) return "unavailable";
    this.isPrompting = true;
    try {
      await this.deferredPrompt.prompt();
      const choice = await this.deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        this.deferredPrompt = null;
        this.isInstalled = true;
      } else {
        this.dismissBanner();
      }
      return choice.outcome;
    } catch {
      return "unavailable";
    } finally {
      this.isPrompting = false;
    }
  }
}

export const pwaInstallStore = new PwaInstallStore();
