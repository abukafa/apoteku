import { describe, expect, test } from "bun:test";
import type { ActiveUser } from "../authStore.svelte.js";
import {
  isLegacyDummyUser,
  readOfflineAuthProfiles,
  saveRealOfflineAuthProfile,
  verifyOfflineCredential,
  verifyOfflineSecretForUserId
} from "../offlineAuthCache.js";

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

const realUser: ActiveUser = {
  id: "fb9d9c0d-40ef-44ee-9937-0b920c506649",
  username: "abukafa",
  fullName: "Abu Kafa",
  email: "abukafa@hafidzfarma.apoteku.id",
  role: "SUPERADMIN",
  tenantId: "bdc6fb84-837c-4c51-9744-b503b212c1fc",
  branchId: "ALL",
  assignedBranchId: "ALL",
  branchName: "Semua Cabang",
  pin: "123456",
  isActive: true,
  permissions: ["*"]
};

describe("offlineAuthCache", () => {
  test("isLegacyDummyUser mendeteksi akun dummy usr-*, DEFAULT_SUPERADMIN, dan tenant-hafidz-farma", () => {
    expect(isLegacyDummyUser({ id: "usr-superadmin", tenantId: "tenant-hafidz-farma" })).toBe(true);
    expect(isLegacyDummyUser({ id: "3432e172-c93c-4bbf-b920-83235c2cad79" })).toBe(true);
    expect(isLegacyDummyUser({ id: "abc", tenantId: "tenant-hafidz-farma" })).toBe(true);
    expect(isLegacyDummyUser(realUser)).toBe(false);
    expect(isLegacyDummyUser(null)).toBe(false);
  });

  test("saveRealOfflineAuthProfile & verifyOfflineCredential mengautentikasi akun asli saat offline dan menolak akun dummy/salah", async () => {
    const storage = createMemoryStorage();
    const host = "hafidzfarma.localhost:4173";

    await saveRealOfflineAuthProfile(host, realUser, "Rahasia#2026", storage);

    // Tidak menyimpan plaintext pin ke cache profil offline
    const saved = readOfflineAuthProfiles(host, storage);
    expect(saved).toHaveLength(1);
    expect(saved[0].user.id).toBe(realUser.id);
    expect(saved[0].user.pin).toBeUndefined();

    // Kasus positif: username dan email cocok
    const okUsername = await verifyOfflineCredential(host, "AbuKafa", "Rahasia#2026", storage);
    expect(okUsername?.fullName).toBe("Abu Kafa");

    const okEmail = await verifyOfflineCredential(host, "abukafa@hafidzfarma.apoteku.id", "Rahasia#2026", storage);
    expect(okEmail?.id).toBe(realUser.id);

    // Kasus negatif: password salah, username dummy ("superadmin" / "123456"), atau host/tenant berbeda
    expect(await verifyOfflineCredential(host, "abukafa", "salah", storage)).toBeNull();
    expect(await verifyOfflineCredential(host, "superadmin", "123456", storage)).toBeNull();
    expect(await verifyOfflineCredential("tokolain.localhost:4173", "abukafa", "Rahasia#2026", storage)).toBeNull();
  });

  test("saveRealOfflineAuthProfile menolak menyimpan user dummy", async () => {
    const storage = createMemoryStorage();
    await saveRealOfflineAuthProfile(
      "hafidzfarma.localhost:4173",
      {
        ...realUser,
        id: "usr-superadmin",
        fullName: "Darajat Rahmatulloh",
        tenantId: "tenant-hafidz-farma"
      },
      "123456",
      storage
    );
    expect(readOfflineAuthProfiles("hafidzfarma.localhost:4173", storage)).toHaveLength(0);
  });

  test("verifyOfflineSecretForUserId memverifikasi unlock layar offline per userId", async () => {
    const storage = createMemoryStorage();
    const host = "hafidzfarma.localhost:4173";
    await saveRealOfflineAuthProfile(host, realUser, "Rahasia#2026", storage);

    expect(await verifyOfflineSecretForUserId(host, realUser.id, "Rahasia#2026", storage)).toBe(true);
    expect(await verifyOfflineSecretForUserId(host, realUser.id, "123456", storage)).toBe(false);
    expect(await verifyOfflineSecretForUserId(host, "other-id", "Rahasia#2026", storage)).toBe(false);
  });
});
