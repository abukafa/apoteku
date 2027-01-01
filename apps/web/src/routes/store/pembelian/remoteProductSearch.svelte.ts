import { api } from "$lib/services/api";
import { formatRupiah } from "@apoteku/core";
import { resolvePurchaseUnitMeta } from "./utils";
import type { SelectOption } from "$lib/components/ui/Select.svelte";

export function buildPurchaseProductOption(p: any): SelectOption {
  const meta = resolvePurchaseUnitMeta(p);
  const codePart = p.sku ? `SKU: ${p.sku}${p.barcode ? ` (${p.barcode})` : ""} • ` : "";
  return {
    value: p.name,
    label: p.name,
    sublabel: `${codePart}Beli: ${meta.unit} (${meta.factor} ${p.baseUnit}) • HNA: ${formatRupiah(meta.buyPrice)}`
  };
}

/**
 * Reusable Svelte 5 state helper for remote server-side product search
 * in Pembelian SearchableSelect controls (covers catalogs > 5,000 items).
 */
export function createPembelianProductSearch(getBaseProducts: () => any[]) {
  let remoteResults = $state<any[]>([]);
  let isSearching = $state(false);
  let activeQuery = $state("");
  let reqSeq = 0;

  let mergedProducts = $derived.by(() => {
    const base = getBaseProducts() || [];
    if (!activeQuery || remoteResults.length === 0) return base;
    const seen = new Set(remoteResults.map((p) => p.id));
    const extras = base.filter((p) => !seen.has(p.id));
    return [...remoteResults, ...extras];
  });

  async function search(query: string) {
    const q = query.trim();
    activeQuery = q;
    const seq = ++reqSeq;
    if (!q) {
      remoteResults = [];
      isSearching = false;
      return;
    }

    isSearching = true;
    try {
      const res = await api.erp.getProducts({ q, limit: 60 });
      if (seq !== reqSeq) return;
      if (res?.success && Array.isArray(res.data)) {
        remoteResults = res.data;
      }
    } catch {
      // Keep local options on transient network failure
    } finally {
      if (seq === reqSeq) {
        isSearching = false;
      }
    }
  }

  function resolveAndRemember(idOrName: string): any | undefined {
    const base = getBaseProducts() || [];
    const hit =
      mergedProducts.find((p) => p.id === idOrName || p.name === idOrName) ||
      base.find((p) => p.id === idOrName || p.name === idOrName);
    if (hit && !base.some((p) => p.id === hit.id)) {
      base.push(hit);
    }
    return hit;
  }

  return {
    get products() {
      return mergedProducts;
    },
    get isSearching() {
      return isSearching;
    },
    search,
    resolveAndRemember
  };
}
