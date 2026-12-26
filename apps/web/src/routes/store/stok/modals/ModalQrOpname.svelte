<script lang="ts">
  import { ScanBarcode, X, RotateCcw } from "lucide-svelte";
  import QRCode from "qrcode";
  import { portal } from "$lib/actions/portal";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";

  let {
    open = $bindable(false),
    selectedBranchId = ""
  }: {
    open?: boolean;
    selectedBranchId?: string;
  } = $props();

  let lastInitBranchId = $state("");

  function buildOpnamePath(): string {
    const cleanBranch = (selectedBranchId || "").trim();
    if (cleanBranch && cleanBranch !== "1" && cleanBranch !== "ALL") {
      return `/store/stok/opname?branch_id=${encodeURIComponent(cleanBranch)}`;
    }
    return "/store/stok/opname";
  }

  let qrDataUrl = $state("");
  let qrTargetUrl = $state("");
  let isGeneratingQr = $state(false);
  let isEnvConfigured = $state(false);
  let availableNetworkIps = $state<{ name: string; address: string }[]>([]);

  async function generateQrForUrl(targetUrl: string) {
    if (!targetUrl.trim()) return;
    try {
      qrDataUrl = await QRCode.toDataURL(targetUrl.trim(), {
        width: 320,
        margin: 2,
        color: {
          dark: "#0f172a",
          light: "#ffffff"
        },
        errorCorrectionLevel: "M"
      });
    } catch (e) {
      console.error("Gagal menghasilkan QR Code:", e);
    }
  }

  function handleQrUrlInput(newUrl: string) {
    qrTargetUrl = newUrl;
    generateQrForUrl(newUrl);
  }

  function selectNetworkIp(ipAddress: string) {
    const port = window.location.port ? `:${window.location.port}` : "";
    const protocol = window.location.protocol;
    qrTargetUrl = `${protocol}//${ipAddress}${port}${buildOpnamePath()}`;
    generateQrForUrl(qrTargetUrl);
  }

  async function initQr() {
    isGeneratingQr = true;
    try {
      let baseUrl = "";
      let detectedPrimaryIp = "";

      const currentHost = window.location.hostname;
      const isLocalLoopback =
        currentHost === "localhost" || currentHost === "127.0.0.1" || currentHost === "::1";

      // Di domain publik / subdomain tenant (mis. hafidzfarma.apoteku.id), selalu gunakan origin subdomain aktif
      if (!isLocalLoopback) {
        baseUrl = window.location.origin.replace(/\/+$/, "");
      } else {
        baseUrl = (import.meta.env.PUBLIC_APP_URL || "").trim().replace(/\/+$/, "");
      }

      try {
        const netRes = await api.inventory.getQuickCountNetworkInfo();
        if (netRes?.success && netRes.data) {
          if (isLocalLoopback && !baseUrl && netRes.data.configuredUrl) {
            baseUrl = netRes.data.configuredUrl.trim().replace(/\/+$/, "");
          }
          if (Array.isArray(netRes.data.interfaces)) {
            availableNetworkIps = netRes.data.interfaces;
          }
          if (netRes.data.primaryIp && netRes.data.primaryIp !== "127.0.0.1") {
            detectedPrimaryIp = netRes.data.primaryIp;
          }
        }
      } catch (_) {}

      if (baseUrl) {
        isEnvConfigured = true;
        qrTargetUrl = `${baseUrl}${buildOpnamePath()}`;
      } else {
        isEnvConfigured = false;
        let host = currentHost;
        const port = window.location.port ? `:${window.location.port}` : "";
        const protocol = window.location.protocol;

        if (isLocalLoopback && detectedPrimaryIp) {
          host = detectedPrimaryIp;
        }
        qrTargetUrl = `${protocol}//${host}${port}${buildOpnamePath()}`;
      }

      lastInitBranchId = selectedBranchId || "";
      await generateQrForUrl(qrTargetUrl);
    } catch (e) {
      console.error("Gagal menyiapkan QR Code:", e);
    } finally {
      isGeneratingQr = false;
    }
  }

  $effect(() => {
    if (open && (!qrDataUrl || lastInitBranchId !== (selectedBranchId || ""))) {
      initQr();
    }
  });
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay fixed inset-0 top-0 left-0 right-0 bottom-0 bg-[#0a192f]/60 backdrop-blur-md z-[100] flex items-center justify-center p-4"
    onclick={(e) => {
      if (e.target === e.currentTarget) open = false;
    }}
    role="presentation"
  >
    <div class="bg-white rounded-3xl max-w-sm w-full p-6 text-center space-y-4 shadow-2xl border border-slate-100 animate-in zoom-in-95">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100">
        <div class="flex items-center gap-2 text-slate-900 font-bold text-sm">
          <ScanBarcode class="w-5 h-5 text-teal-600" />
          <span>Buka Stok Opname di HP</span>
        </div>
        <button
          onclick={() => (open = false)}
          class="p-1 text-slate-400 hover:text-slate-600 rounded-lg cursor-pointer"
          aria-label="Tutup"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="py-2 flex flex-col items-center">
        <div class="p-4 bg-white rounded-2xl shadow-md border border-slate-200 flex flex-col items-center justify-center">
          {#if isGeneratingQr}
            <div class="w-52 h-52 flex flex-col items-center justify-center gap-2 text-slate-400">
              <RotateCcw class="w-7 h-7 animate-spin text-teal-600" />
              <span class="text-xs font-medium">Membuat QR Code...</span>
            </div>
          {:else if qrDataUrl}
            <img src={qrDataUrl} alt="QR Code Stok Opname" class="w-52 h-52 rounded-lg object-contain shadow-xs" />
          {:else}
            <div class="w-52 h-52 flex items-center justify-center text-xs text-rose-500 font-medium">
              Gagal memuat QR Code
            </div>
          {/if}
        </div>

        <div class="w-full mt-3 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-left space-y-1.5">
          <div class="flex items-center justify-between text-[11px] text-slate-500 font-medium">
            <span class="flex items-center gap-1.5">
              <span>Target URL Scanner:</span>
              {#if isEnvConfigured}
                <span class="px-1.5 py-0.2 text-[9px] font-bold rounded-md bg-teal-100 text-teal-800 border border-teal-200">
                  .env
                </span>
              {:else}
                <span class="px-1.5 py-0.2 text-[9px] font-bold rounded-md bg-amber-100 text-amber-800 border border-amber-200">
                  Auto Wi-Fi
                </span>
              {/if}
            </span>
            <button
              type="button"
              onclick={() => {
                if (qrTargetUrl) {
                  navigator.clipboard.writeText(qrTargetUrl);
                  alertStore.success("Disalin", "URL berhasil disalin ke clipboard!");
                }
              }}
              class="text-teal-600 hover:text-teal-700 font-bold hover:underline cursor-pointer text-[11px]"
            >
              Salin URL
            </button>
          </div>

          <input
            type="text"
            value={qrTargetUrl}
            oninput={(e) => handleQrUrlInput((e.target as HTMLInputElement).value)}
            class="w-full px-2.5 py-1 text-xs font-mono font-bold text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-500"
            placeholder="http://192.168.x.x:5173/store/stok/opname"
          />

          {#if availableNetworkIps.length > 1}
            <div class="pt-1 flex flex-wrap items-center gap-1">
              {#each availableNetworkIps as iface}
                <button
                  type="button"
                  onclick={() => selectNetworkIp(iface.address)}
                  class="px-1.5 py-0.5 rounded text-[10px] font-mono font-medium transition-colors cursor-pointer border {qrTargetUrl.includes(iface.address) ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-600 hover:bg-slate-100 border-slate-200'}"
                  title="Ganti ke IP {iface.name} ({iface.address})"
                >
                  {iface.name}: {iface.address}
                </button>
              {/each}
            </div>
          {/if}
        </div>
      </div>

      <div class="space-y-2">
        <a
          href={qrTargetUrl || "/store/stok/opname"}
          target="_blank"
          class="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-sm"
        >
          <ScanBarcode class="w-4 h-4" />
          <span>Buka di Tab Baru (Scanner USB/PC)</span>
        </a>
      </div>
    </div>
  </div>
{/if}
