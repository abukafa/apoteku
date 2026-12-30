import { describe, expect, it } from "bun:test";
import { resolveDomainContextWithFallback } from "../domainCache";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    }
  };
}

describe("domainCache fallback (network failure / offline vs real blocked subdomain)", () => {
  it("caches valid tenant subdomain online and serves offline_cached when backend is down", async () => {
    const storage = createMemoryStorage();

    // 1. Online valid response -> cached
    const online = await resolveDomainContextWithFallback(
      "hafidzfarma.localhost:5173",
      async () => ({
        success: true,
        data: {
          isRootDomain: false,
          isSubdomain: true,
          isValidTenant: true,
          isBlocked: false,
          subdomain: "hafidzfarma",
          rootDomain: "localhost",
          rootOrigin: "http://localhost:5173",
          tenantId: "t-1",
          domain: "hafidzfarma.apoteku.id",
          website: "https://hafidzfarma.apoteku.id",
          pharmacyName: "Apotek Hafidz Farma",
          logoUrl: "/img/ahf.png",
          branches: [{ id: "b-1", code: "HF1", name: "Pusat" }]
        }
      }),
      storage
    );
    expect(online.status).toBe("online");

    // 2. Backend down (502 / offline) -> MUST NOT become blocked, returns offline_cached
    const offlineCached = await resolveDomainContextWithFallback(
      "hafidzfarma.localhost:5173",
      async () => {
        throw new Error("502 Bad Gateway");
      },
      storage
    );
    expect(offlineCached.status).toBe("offline_cached");
    expect(offlineCached.data.isBlocked).toBe(false);
    expect(offlineCached.data.isValidTenant).toBe(true);
    expect(offlineCached.data.pharmacyName).toBe("Apotek Hafidz Farma");
  });

  it("returns unreachable (not blocked) when backend fails and no cache exists", async () => {
    const storage = createMemoryStorage();
    const res = await resolveDomainContextWithFallback(
      "hafidzfarma.localhost:5173",
      async () => {
        throw new Error("Failed to fetch");
      },
      storage
    );
    expect(res.status).toBe("unreachable");
    expect(res.data.isBlocked).toBe(false);
  });

  it("returns blocked and purges cache only when backend explicitly marks subdomain as blocked", async () => {
    const storage = createMemoryStorage();
    storage.setItem(
      "apoteku_domain_info_cache::random.localhost",
      JSON.stringify({ isValidTenant: true, isBlocked: false, subdomain: "random" })
    );

    const res = await resolveDomainContextWithFallback(
      "random.localhost:5173",
      async () => ({
        success: true,
        data: {
          isRootDomain: false,
          isSubdomain: true,
          isValidTenant: false,
          isBlocked: true,
          subdomain: "random",
          rootDomain: "localhost",
          rootOrigin: "http://localhost:5173",
          pharmacyName: "apoteku.id"
        }
      }),
      storage
    );

    expect(res.status).toBe("blocked");
    expect(res.data.isBlocked).toBe(true);
    expect(storage.getItem("apoteku_domain_info_cache::random.localhost")).toBeNull();
  });
});
