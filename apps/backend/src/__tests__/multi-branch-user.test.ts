import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { db, schema } from "@apoteku/db";
import { eq } from "drizzle-orm";

let app: any;
const SUFFIX = `${Date.now().toString(36)}mb`;
const TENANT_ID = crypto.randomUUID();
const B1_ID = crypto.randomUUID();
const B2_ID = crypto.randomUUID();
const B3_ID = crypto.randomUUID();
const OWNER_ID = crypto.randomUUID();
const MULTI_USER_ID = crypto.randomUUID();
const SINGLE_USER_ID = crypto.randomUUID();
const SHIFT_ID = crypto.randomUUID();
const HOST = `mb-${SUFFIX}.localhost:5173`;

async function reqApi(
  path: string,
  opts: { method?: string; userId?: string; branchId?: string; body?: unknown } = {}
) {
  const headers: Record<string, string> = {
    "x-tenant-host": HOST,
    "x-tenant-id": TENANT_ID
  };
  if (opts.userId) headers["x-user-id"] = opts.userId;
  if (opts.branchId) headers["x-branch-id"] = opts.branchId;
  if (opts.body !== undefined) headers["content-type"] = "application/json";

  const res = await app.handle(
    new Request(`http://localhost:3001${path}`, {
      method: opts.method || "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    })
  );
  return { status: res.status, json: await res.json() };
}

beforeAll(async () => {
  process.env.APOTEKU_TEST_NO_LISTEN = "1";
  const mod = await import("../index.js");
  app = mod.app;

  const pwHash = await Bun.password.hash("rahasia123", { algorithm: "argon2id" });

  await db.insert(schema.tenants).values({
    id: TENANT_ID,
    code: `MB-${SUFFIX}`.toUpperCase(),
    subdomain: `mb-${SUFFIX}`,
    name: `Apotek Multi Branch ${SUFFIX}`,
    isActive: true
  });

  await db.insert(schema.branches).values([
    { id: B1_ID, tenantId: TENANT_ID, code: "C1", name: "Cabang Satu" },
    { id: B2_ID, tenantId: TENANT_ID, code: "C2", name: "Cabang Dua" },
    { id: B3_ID, tenantId: TENANT_ID, code: "C3", name: "Cabang Tiga" }
  ]);

  await db.insert(schema.users).values([
    {
      id: OWNER_ID,
      tenantId: TENANT_ID,
      branchId: null,
      username: `own_${SUFFIX}`,
      email: `own_${SUFFIX}@mb.test`,
      passwordHash: pwHash,
      fullName: "Owner Multi",
      role: "OWNER",
      isActive: true
    },
    {
      id: MULTI_USER_ID,
      tenantId: TENANT_ID,
      branchId: B1_ID,
      username: `staf2_${SUFFIX}`,
      email: `staf2_${SUFFIX}@mb.test`,
      passwordHash: pwHash,
      fullName: "Karyawan Dua Cabang",
      role: "CASHIER",
      isActive: true
    },
    {
      id: SINGLE_USER_ID,
      tenantId: TENANT_ID,
      branchId: B1_ID,
      username: `staf1_${SUFFIX}`,
      email: `staf1_${SUFFIX}@mb.test`,
      passwordHash: pwHash,
      fullName: "Karyawan Satu Cabang",
      role: "CASHIER",
      isActive: true
    }
  ]);

  await db.insert(schema.userBranches).values([
    { tenantId: TENANT_ID, userId: MULTI_USER_ID, branchId: B1_ID, isDefault: true },
    { tenantId: TENANT_ID, userId: MULTI_USER_ID, branchId: B2_ID, isDefault: false }
  ]);

  // Open cashier shift in B1 to verify non-blocking open shift metadata in step-1 login
  await db.insert(schema.cashierShifts).values({
    id: SHIFT_ID,
    tenantId: TENANT_ID,
    branchId: B1_ID,
    userId: MULTI_USER_ID,
    shiftNumber: 1,
    initialCash: "100000",
    isOpen: true
  });
});

afterAll(async () => {
  await db.delete(schema.tenants).where(eq(schema.tenants.id, TENANT_ID));
});

describe("Multi-Branch Specific User E2E", () => {
  it("requires two-step branch selection at login ONLY for multi-branch user, showing allowed branches & open shift info", async () => {
    // Single-branch user logs in immediately in 1 step
    const singleLogin = await reqApi("/api/auth/login", {
      method: "POST",
      body: { identifier: `staf1_${SUFFIX}`, password: "rahasia123" }
    });
    expect(singleLogin.status).toBe(200);
    expect(singleLogin.json.requiresBranchSelection).toBeUndefined();
    expect(singleLogin.json.data.user.assignedBranchId).toBe(B1_ID);

    // Multi-branch user step 1 (no branchId) returns requiresBranchSelection with only B1 & B2
    const step1 = await reqApi("/api/auth/login", {
      method: "POST",
      body: { identifier: `staf2_${SUFFIX}`, password: "rahasia123" }
    });
    expect(step1.status).toBe(200);
    expect(step1.json.requiresBranchSelection).toBe(true);
    expect(step1.json.data.branches.map((b: any) => b.id).sort()).toEqual([B1_ID, B2_ID].sort());
    const b1Info = step1.json.data.branches.find((b: any) => b.id === B1_ID);
    expect(b1Info.hasOpenShift).toBe(true);

    // Multi-branch user cannot log into unassigned B3 (falls back to step 1 prompt)
    const badBranch = await reqApi("/api/auth/login", {
      method: "POST",
      body: { identifier: `staf2_${SUFFIX}`, password: "rahasia123", branchId: B3_ID }
    });
    expect(badBranch.json.requiresBranchSelection).toBe(true);

    // Multi-branch user step 2 with B2 succeeds and locks assignedBranchId to B2 (not ALL)
    const step2 = await reqApi("/api/auth/login", {
      method: "POST",
      body: { identifier: `staf2_${SUFFIX}`, password: "rahasia123", branchId: B2_ID }
    });
    expect(step2.status).toBe(200);
    expect(step2.json.data.user.branchId).toBe(B2_ID);
    expect(step2.json.data.user.assignedBranchId).toBe(B2_ID);
    expect(step2.json.data.user.allowedBranchIds.sort()).toEqual([B1_ID, B2_ID].sort());
  });

  it("enforces allowed branch scope in tenantMiddleware (allows B1/B2, blocks B3 and ALL with 403)", async () => {
    const okB2 = await reqApi("/api/branches", { userId: MULTI_USER_ID, branchId: B2_ID });
    expect(okB2.status).toBe(200);

    const blockedB3 = await reqApi("/api/branches", { userId: MULTI_USER_ID, branchId: B3_ID });
    expect(blockedB3.status).toBe(403);
    expect(blockedB3.json.error).toBe("FORBIDDEN_BRANCH_SCOPE");

    const blockedAll = await reqApi("/api/branches", { userId: MULTI_USER_ID, branchId: "ALL" });
    expect(blockedAll.status).toBe(403);
    expect(blockedAll.json.error).toBe("FORBIDDEN_BRANCH_SCOPE");

    // GET /api/auth/me harus mempertahankan cabang sesi aktif B2 (tidak me-reset ke default B1)
    const meB2 = await reqApi("/api/auth/me", { userId: MULTI_USER_ID, branchId: B2_ID });
    expect(meB2.status).toBe(200);
    expect(meB2.json.data.user.branchId).toBe(B2_ID);
    expect(meB2.json.data.user.assignedBranchId).toBe(B2_ID);
    expect(meB2.json.data.user.allowedBranchIds.sort()).toEqual([B1_ID, B2_ID].sort());

    // GET /api/auth/me dengan cabang tak diizinkan B3 harus ditolak 403 oleh tenantMiddleware
    const meB3 = await reqApi("/api/auth/me", { userId: MULTI_USER_ID, branchId: B3_ID });
    expect(meB3.status).toBe(403);
    expect(meB3.json.error).toBe("FORBIDDEN_BRANCH_SCOPE");
  });

  it("allows Owner to inspect and update multi-branch assignment via /api/users", async () => {
    const listRes = await reqApi("/api/users", { userId: OWNER_ID });
    expect(listRes.status).toBe(200);
    const multiRow = listRes.json.data.find((u: any) => u.id === MULTI_USER_ID);
    expect(multiRow.branchAssignmentMode).toBe("MULTI");
    expect(multiRow.allowedBranchIds.sort()).toEqual([B1_ID, B2_ID].sort());

    // Owner updates single user to MULTI (B2 + B3)
    const updMulti = await reqApi(`/api/users/${SINGLE_USER_ID}`, {
      method: "PUT",
      userId: OWNER_ID,
      body: { branchId: B2_ID, allowedBranchIds: [B2_ID, B3_ID] }
    });
    expect(updMulti.status).toBe(200);
    expect(updMulti.json.data.branchAssignmentMode).toBe("MULTI");
    expect(updMulti.json.data.allowedBranchIds.sort()).toEqual([B2_ID, B3_ID].sort());

    // Switching back to SINGLE clears user_branches
    const updSingle = await reqApi(`/api/users/${SINGLE_USER_ID}`, {
      method: "PUT",
      userId: OWNER_ID,
      body: { branchId: B1_ID, allowedBranchIds: [] }
    });
    expect(updSingle.status).toBe(200);
    expect(updSingle.json.data.branchAssignmentMode).toBe("SINGLE");
    expect(updSingle.json.data.allowedBranchIds).toEqual([]);
  });
});
