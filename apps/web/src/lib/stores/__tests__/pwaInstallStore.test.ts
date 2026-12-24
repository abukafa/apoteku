import { describe, expect, test } from "bun:test";
import { isPwaInstallEligibleRoute } from "../pwaInstallEligibility.js";

describe("isPwaInstallEligibleRoute", () => {
  test("mengizinkan route /store dan sub-route /store/* di host mana pun", () => {
    expect(isPwaInstallEligibleRoute("/store", "apoteku.id")).toBe(true);
    expect(isPwaInstallEligibleRoute("/store/pos", "hafidzfarma.apoteku.id")).toBe(true);
    expect(isPwaInstallEligibleRoute("/store/stok/opname", "hafidzfarma.localhost:5173")).toBe(true);
  });

  test("mengizinkan /login dan /login/ hanya pada subdomain tenant", () => {
    expect(isPwaInstallEligibleRoute("/login", "hafidzfarma.apoteku.id")).toBe(true);
    expect(isPwaInstallEligibleRoute("/login/", "hafidzfarma.localhost:5173")).toBe(true);
  });

  test("menolak /login pada root domain, landing page /, dan /console/*", () => {
    expect(isPwaInstallEligibleRoute("/login", "apoteku.id")).toBe(false);
    expect(isPwaInstallEligibleRoute("/login", "www.apoteku.id")).toBe(false);
    expect(isPwaInstallEligibleRoute("/login", "localhost:5173")).toBe(false);
    expect(isPwaInstallEligibleRoute("/", "apoteku.id")).toBe(false);
    expect(isPwaInstallEligibleRoute("/", "hafidzfarma.apoteku.id")).toBe(false);
    expect(isPwaInstallEligibleRoute("/console", "apoteku.id")).toBe(false);
    expect(isPwaInstallEligibleRoute("/console/billing", "hafidzfarma.apoteku.id")).toBe(false);
  });
});
