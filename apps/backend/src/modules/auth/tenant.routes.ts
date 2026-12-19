import { Elysia, t } from "elysia";
import { db, schema } from "@apoteku/db";
import { eq } from "drizzle-orm";
import { resolveRequestTenantContext } from "./tenant-host.js";

async function buildTenantProfilePayload(tenantRow: typeof schema.tenants.$inferSelect) {
  const rawAccounts = Array.isArray(tenantRow.bankAccounts)
    ? tenantRow.bankAccounts
    : typeof tenantRow.bankAccounts === "string"
      ? JSON.parse(tenantRow.bankAccounts || "[]")
      : [];

  const primaryAcc = rawAccounts.find((a: any) => a.isDefault) || rawAccounts[0] || {
    bank: "BRI",
    accountNumber: "0123-01-000456-50-8",
    accountHolder: tenantRow.name,
    isDefault: true
  };

  const [primaryBranch] = await db
    .select({
      pharmacistName: schema.branches.pharmacistName,
      sipaNumber: schema.branches.sipaNumber,
      sipaExpiry: schema.branches.sipaExpiry,
      siaNumber: schema.branches.siaNumber,
      nib: schema.branches.nib,
      npwp: schema.branches.npwp,
      signatureUrl: schema.branches.signatureUrl,
      stampUrl: schema.branches.stampUrl
    })
    .from(schema.branches)
    .where(eq(schema.branches.tenantId, tenantRow.id))
    .orderBy(schema.branches.code)
    .limit(1);

  const primaryPharmacists = Array.isArray(primaryBranch?.pharmacistName)
    ? primaryBranch.pharmacistName.filter(Boolean)
    : [];
  const primarySipas = Array.isArray(primaryBranch?.sipaNumber)
    ? primaryBranch.sipaNumber.filter(Boolean)
    : [];

  return {
    id: tenantRow.id,
    code: tenantRow.code,
    subdomain: tenantRow.subdomain || "",
    name: tenantRow.name,
    legalName: tenantRow.legalName || "PT Putra Mufti Sejahtera",
    tagline: tenantRow.tagline || "Ikhtiar Sehat Keluarga",
    logoUrl: tenantRow.logoUrl || "/uploads/branding/1794931507963_ahf.png",
    pharmacistName: primaryPharmacists[0] || "",
    pharmacistNames: primaryPharmacists,
    sipaNumber: primarySipas[0] || "",
    sipaNumbers: primarySipas,
    sipaExpiry: primaryBranch?.sipaExpiry || "",
    siaNumber: primaryBranch?.siaNumber || "",
    nib: primaryBranch?.nib || "",
    npwp: primaryBranch?.npwp || "",
    address: tenantRow.address || "Jl. Letjen Ibrahim Adjie No. 125 Indihiang",
    city: tenantRow.city || "Tasikmalaya",
    province: tenantRow.province || "Jawa Barat",
    postalCode: tenantRow.postalCode || "46151",
    phone: tenantRow.phone || "081221672110",
    whatsapp: tenantRow.whatsapp || "081221672110",
    email: tenantRow.email || "hafidzfarmaapotek@gmail.com",
    website: tenantRow.website || "https://hafidzfarma.com",
    bankName: primaryAcc.bank || "BRI",
    bankAccountNumber: primaryAcc.accountNumber || "0123-01-000456-50-8",
    bankAccountHolder: primaryAcc.accountHolder || tenantRow.name,
    bankAccounts: rawAccounts,
    signatureUrl: primaryBranch?.signatureUrl || "",
    stampUrl: primaryBranch?.stampUrl || "",
    taxPercent: Number(tenantRow.taxPercent || 11),
    defaultTuslah: Number(tenantRow.defaultTuslah || 1000),
    defaultEmbalase: Number(tenantRow.defaultEmbalase || 500),
    allowZeroStockNonSipnap: Boolean(tenantRow.allowZeroStockNonSipnap ?? false),
    allowZeroStockSipnap: Boolean(tenantRow.allowZeroStockSipnap ?? false),
    isActive: tenantRow.isActive,
    createdAt: tenantRow.createdAt
  };
}

export const tenantRoutes = new Elysia({ name: "tenant-routes" })
  // 4. TENANT (GET & UPDATE MASTER ORGANISASI)
  .get(
    "/tenant",
    async ({ headers, tenant, set }: any) => {
      try {
        const activeTenantId = tenant?.tenantId;
        let tenantRow: typeof schema.tenants.$inferSelect | undefined;
        if (activeTenantId && /^[0-9a-fA-F-]{36}$/.test(activeTenantId)) {
          const [found] = await db
            .select()
            .from(schema.tenants)
            .where(eq(schema.tenants.id, activeTenantId))
            .limit(1);
          tenantRow = found;
        }
        if (!tenantRow) {
          const tenantCtx = await resolveRequestTenantContext(
            headers as Record<string, string | undefined>
          );
          if (tenantCtx.tenant) {
            tenantRow = tenantCtx.tenant;
          }
        }
        if (!tenantRow) {
          set.status = 404;
          return { success: false, error: "Data tenant aktif tidak ditemukan di database" };
        }

        return {
          success: true,
          data: await buildTenantProfilePayload(tenantRow)
        };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    },
    {
      detail: {
        tags: ["Auth & Users"],
        summary: "Ambil Profil Organisasi / Tenant Utama"
      }
    }
  )

  .put(
    "/tenant",
    async ({ body, tenant, set }: any) => {
      try {
        const resolvedTargetId = tenant?.isSuperAdmin
          ? body.id || tenant?.tenantId
          : tenant?.tenantId;
        if (!resolvedTargetId || !/^[0-9a-fA-F-]{36}$/.test(resolvedTargetId)) {
          set.status = 403;
          return { success: false, error: "Tenant aktif tidak terverifikasi untuk perubahan profil." };
        }
        if (!tenant?.isSuperAdmin && body.id && body.id !== resolvedTargetId) {
          set.status = 403;
          return { success: false, error: "Akses ditolak: tidak dapat mengubah profil tenant lain." };
        }
        const targetId = resolvedTargetId;

        const updatePayload: Record<string, any> = {};
        if (body.code !== undefined) updatePayload.code = body.code.trim().toUpperCase();
        if (body.name !== undefined) updatePayload.name = body.name.trim();
        if (body.legalName !== undefined) updatePayload.legalName = body.legalName?.trim() || null;
        if (body.tagline !== undefined) updatePayload.tagline = body.tagline?.trim() || null;
        if (body.logoUrl !== undefined) updatePayload.logoUrl = body.logoUrl?.trim() || null;
        if (body.address !== undefined) updatePayload.address = body.address?.trim() || null;
        if (body.city !== undefined) updatePayload.city = body.city?.trim() || null;
        if (body.province !== undefined) updatePayload.province = body.province?.trim() || null;
        if (body.postalCode !== undefined) updatePayload.postalCode = body.postalCode?.trim() || null;
        if (body.phone !== undefined) updatePayload.phone = body.phone?.trim() || null;
        if (body.whatsapp !== undefined) updatePayload.whatsapp = body.whatsapp?.trim() || null;
        if (body.email !== undefined) updatePayload.email = body.email?.trim() || null;
        if (body.website !== undefined) updatePayload.website = body.website?.trim() || null;
        if (body.bankAccounts !== undefined) {
          updatePayload.bankAccounts =
            typeof body.bankAccounts === "string" ? JSON.parse(body.bankAccounts) : body.bankAccounts;
        }
        if (body.taxPercent !== undefined) updatePayload.taxPercent = String(Number(body.taxPercent));
        if (body.defaultTuslah !== undefined) updatePayload.defaultTuslah = String(Number(body.defaultTuslah));
        if (body.defaultEmbalase !== undefined) updatePayload.defaultEmbalase = String(Number(body.defaultEmbalase));
        if (body.allowZeroStockNonSipnap !== undefined) {
          updatePayload.allowZeroStockNonSipnap = Boolean(body.allowZeroStockNonSipnap);
        }
        if (body.allowZeroStockSipnap !== undefined) {
          updatePayload.allowZeroStockSipnap = Boolean(body.allowZeroStockSipnap);
        }
        if (body.isActive !== undefined) updatePayload.isActive = Boolean(body.isActive);

        const [updated] = await db
          .update(schema.tenants)
          .set(updatePayload)
          .where(eq(schema.tenants.id, targetId))
          .returning();

        if (!updated) {
          set.status = 404;
          return { success: false, error: "Tenant tidak ditemukan" };
        }

        return {
          success: true,
          message: `Data organisasi "${updated.name}" berhasil diperbarui`,
          data: await buildTenantProfilePayload(updated)
        };
      } catch (err: any) {
        set.status = 400;
        return { success: false, error: err.message };
      }
    },
    {
      body: t.Object({
        id: t.Optional(t.String()),
        code: t.Optional(t.String()),
        name: t.Optional(t.String()),
        legalName: t.Optional(t.String()),
        tagline: t.Optional(t.String()),
        logoUrl: t.Optional(t.String()),
        address: t.Optional(t.String()),
        city: t.Optional(t.String()),
        province: t.Optional(t.String()),
        postalCode: t.Optional(t.String()),
        phone: t.Optional(t.String()),
        whatsapp: t.Optional(t.String()),
        email: t.Optional(t.String()),
        website: t.Optional(t.String()),
        bankName: t.Optional(t.String()),
        bankAccountNumber: t.Optional(t.String()),
        bankAccountHolder: t.Optional(t.String()),
        bankAccounts: t.Optional(t.Any()),
        taxPercent: t.Optional(t.Union([t.Number(), t.String()])),
        defaultTuslah: t.Optional(t.Union([t.Number(), t.String()])),
        defaultEmbalase: t.Optional(t.Union([t.Number(), t.String()])),
        allowZeroStockNonSipnap: t.Optional(t.Boolean()),
        allowZeroStockSipnap: t.Optional(t.Boolean()),
        isActive: t.Optional(t.Boolean())
      }),
      detail: {
        tags: ["Auth & Users"],
        summary: "Perbarui Data Organisasi / Tenant (Superadmin & Owner)"
      }
    }
  );
