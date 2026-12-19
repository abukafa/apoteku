import { t } from "elysia";
import { db, schema } from "@apoteku/db";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { resolveShiftName } from "@apoteku/core";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import { assertBranchBelongsToTenant, requireTenantId } from "../auth/tenant-scope.js";
import { createErpRouter } from "./erp-context.js";

export const erpSalesRoutes = createErpRouter()
  // 4. RIWAYAT PENJUALAN KASIR
  .get("/sales", async ({ tenantId, assignedBranchId, query, branchId, userRole }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "list penjualan");
      const isMultiBranchUser =
        userRole === "OWNER" ||
        userRole === "SUPERADMIN" ||
        !assignedBranchId ||
        assignedBranchId === "ALL" ||
        !branchId ||
        branchId === "ALL";
      const rawBranch = query.branch_id || (query as any).branchId;
      const targetBranch = isMultiBranchUser ? rawBranch || "ALL" : assignedBranchId || branchId;
      const limit = Number(query.limit || 200);

      const conditions = [eq(schema.salesTransactions.tenantId, activeTenantId)];
      if (targetBranch && targetBranch !== "ALL") {
        await assertBranchBelongsToTenant(db, targetBranch, activeTenantId, assignedBranchId);
        conditions.push(eq(schema.salesTransactions.branchId, targetBranch));
      }

      const statusParam = (query as any)?.status;
      if (statusParam) {
        conditions.push(eq(schema.salesTransactions.status, statusParam));
      } else if ((query as any)?.include_drafts !== "1" && (query as any)?.include_drafts !== "true") {
        conditions.push(ne(schema.salesTransactions.status, "DRAFT"));
      }

      const voidUsers = alias(schema.users, "void_users");
      const salesData = await db
        .select({
          id: schema.salesTransactions.id,
          invoiceNo: schema.salesTransactions.invoiceNo,
          createdAt: schema.salesTransactions.createdAt,
          branchId: schema.salesTransactions.branchId,
          branchName: schema.branches.name,
          branchCode: schema.branches.code,
          branchAddress: schema.branches.address,
          branchPhone: schema.branches.phone,
          branchSiaNumber: schema.branches.siaNumber,
          branchPharmacistName: schema.branches.pharmacistName,
          customerType: schema.salesTransactions.customerType,
          customerId: schema.salesTransactions.customerId,
          customerName: schema.customers.name,
          patientName: schema.salesTransactions.patientName,
          doctorName: schema.salesTransactions.doctorName,
          cashierUserId: schema.salesTransactions.cashierUserId,
          cashierName: schema.users.fullName,
          shiftNumber: schema.cashierShifts.shiftNumber,
          shiftName: schema.cashierShifts.shiftName,
          shiftNotes: schema.cashierShifts.notes,
          paymentMethod: schema.salesTransactions.paymentMethod,
          subtotal: schema.salesTransactions.subtotal,
          discountPercent: schema.salesTransactions.discountPercent,
          discountAmount: schema.salesTransactions.discountAmount,
          taxPercent: schema.salesTransactions.taxPercent,
          taxAmount: schema.salesTransactions.taxAmount,
          tuslahAmount: schema.salesTransactions.tuslahAmount,
          embalaseAmount: schema.salesTransactions.embalaseAmount,
          grandTotal: schema.salesTransactions.grandTotal,
          paidAmount: schema.salesTransactions.paidAmount,
          changeAmount: schema.salesTransactions.changeAmount,
          status: schema.salesTransactions.status,
          voidReason: schema.salesTransactions.voidReason,
          voidedAt: schema.salesTransactions.voidedAt,
          voidedBy: schema.salesTransactions.voidedBy,
          voidedByName: voidUsers.fullName
        })
        .from(schema.salesTransactions)
        .leftJoin(schema.branches, eq(schema.salesTransactions.branchId, schema.branches.id))
        .leftJoin(schema.customers, eq(schema.salesTransactions.customerId, schema.customers.id))
        .leftJoin(schema.users, eq(schema.salesTransactions.cashierUserId, schema.users.id))
        .leftJoin(schema.cashierShifts, eq(schema.salesTransactions.cashierShiftId, schema.cashierShifts.id))
        .leftJoin(voidUsers, eq(schema.salesTransactions.voidedBy, voidUsers.id))
        .where(and(...conditions))
        .orderBy(desc(schema.salesTransactions.createdAt))
        .limit(limit);

      const saleIds = salesData.map((s) => s.id);
      const itemsBySaleId = new Map<string, any[]>();

      if (saleIds.length > 0) {
        const itemsData = await db
          .select({
            id: schema.salesTransactionItems.id,
            transactionId: schema.salesTransactionItems.transactionId,
            productId: schema.salesTransactionItems.productId,
            productName: schema.products.name,
            productSku: schema.products.sku,
            productType: schema.products.productType,
            batchId: schema.salesTransactionItems.batchId,
            batchNo: schema.productBatches.batchNo,
            expDate: schema.productBatches.expiredDate,
            qty: schema.salesTransactionItems.qty,
            unitName: schema.salesTransactionItems.unitName,
            unitPrice: schema.salesTransactionItems.unitPrice,
            subtotal: schema.salesTransactionItems.subtotal,
            dosageRules: schema.salesTransactionItems.dosageRules,
            isVoided: schema.salesTransactionItems.isVoided,
            originalQty: schema.salesTransactionItems.originalQty,
            voidReason: schema.salesTransactionItems.voidReason
          })
          .from(schema.salesTransactionItems)
          .leftJoin(schema.products, eq(schema.salesTransactionItems.productId, schema.products.id))
          .leftJoin(schema.productBatches, eq(schema.salesTransactionItems.batchId, schema.productBatches.id))
          .where(sql`${schema.salesTransactionItems.transactionId} IN ${saleIds}`);

        for (const item of itemsData) {
          const list = itemsBySaleId.get(item.transactionId) || [];
          const isService = item.productType === "SERVICE" || item.productSku === "SYS-JASA";
          let displayProductName = item.productName || "Obat";
          let cleanDosage = item.dosageRules;
          if (isService && item.dosageRules && item.dosageRules.startsWith("[JASA] ")) {
            const stripped = item.dosageRules.slice(7).trim();
            const dashIdx = stripped.indexOf(" - ");
            if (dashIdx !== -1) {
              displayProductName = stripped.slice(0, dashIdx).trim();
              cleanDosage = stripped.slice(dashIdx + 3).trim();
            } else {
              displayProductName = stripped;
              cleanDosage = null;
            }
          }
          list.push({
            id: item.id,
            productId: item.productId,
            productName: displayProductName,
            batchNo: isService ? "LAYANAN" : item.batchNo || "BATCH-REG",
            expDate: isService ? "-" : item.expDate || "-",
            qty: Number(item.qty),
            unit: item.unitName,
            price: Number(item.unitPrice),
            subtotal: Number(item.subtotal),
            dosageRules: cleanDosage,
            isVoided: Boolean(item.isVoided),
            originalQty: item.originalQty ? Number(item.originalQty) : null,
            voidReason: item.voidReason || null
          });
          itemsBySaleId.set(item.transactionId, list);
        }
      }

      return {
        success: true,
        data: salesData.map((s) => {
          const items = itemsBySaleId.get(s.id) || [];
          const activeItems = items.filter((it) => !it.isVoided && Number(it.qty) > 0);
          const hasVoided = items.some((it) => it.isVoided);

          let subtotal = Number(s.subtotal);
          let taxAmount = Number(s.taxAmount);
          let total = Number(s.grandTotal);
          let paid = Number(s.paidAmount);

          if (hasVoided && items.length > 0) {
            const activeSubtotal = activeItems.reduce((acc, it) => acc + Number(it.subtotal || 0), 0);
            if (activeSubtotal <= 0) {
              subtotal = 0;
              taxAmount = 0;
              total = 0;
              paid = 0;
            } else if (Math.abs(activeSubtotal - subtotal) > 1) {
              subtotal = activeSubtotal;
              const taxRate = Number(s.taxPercent || 0);
              taxAmount = taxRate > 0 ? Math.round(activeSubtotal * (taxRate / 100)) : 0;
              const rawTotal =
                activeSubtotal -
                Number(s.discountAmount || 0) +
                taxAmount +
                Number(s.tuslahAmount || 0) +
                Number(s.embalaseAmount || 0);
              total = Math.round(rawTotal / 100) * 100;
              paid = total;
            }
          }

          let paymentStatus = "PAID";
          if (s.status === "VOID" || (hasVoided && activeItems.length === 0 && items.length > 0)) {
            paymentStatus = "VOID";
          } else if (paid < total) {
            paymentStatus = paid > 0 ? "PARTIAL" : "UNPAID";
          }

          const saleBranchPharmacists = Array.isArray(s.branchPharmacistName)
            ? s.branchPharmacistName.filter(Boolean)
            : [];

          return {
            id: s.id,
            branchId: s.branchId,
            branchName: s.branchName || "Apotek Hafidz Farma",
            branchAddress: s.branchAddress || "",
            branchPhone: s.branchPhone || "",
            branchSiaNumber: s.branchSiaNumber || "",
            sia: s.branchSiaNumber || "",
            pharmacistName: saleBranchPharmacists[0] || "",
            invoiceNo: s.invoiceNo,
            invoiceNumber: s.invoiceNo,
            status: hasVoided && activeItems.length === 0 && items.length > 0 ? "VOID" : s.status || "COMPLETED",
            voidReason: s.voidReason || null,
            voidedAt: s.voidedAt ? s.voidedAt.toISOString() : null,
            voidedBy: s.voidedBy || null,
            voidedByName: s.voidedByName || null,
            createdAt: s.createdAt.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }),
            transactionTime: s.createdAt.toISOString(),
            cashierName: s.cashierName || "Kasir Utama",
            cashierShift: resolveShiftName(s.shiftNumber || 1, s.shiftNotes, s.shiftName),
            customerName: s.customerName || (s.customerType === "MEMBER" ? "Member Pasien" : "Pelanggan Umum"),
            patientName: s.patientName || null,
            doctorName: s.doctorName || null,
            transactionType: s.customerType || "UMUM",
            paymentMethod: s.paymentMethod,
            paymentStatus,
            subtotal,
            discountAmount: Number(s.discountAmount),
            taxAmount,
            tuslahAmount: Number(s.tuslahAmount || 0),
            embalaseAmount: Number(s.embalaseAmount || 0),
            grandTotal: total,
            paidAmount: paid,
            changeAmount: Number(s.changeAmount),
            itemsCount: items.length,
            items
          };
        })
      };
    } catch (err: any) {
      console.error("[ERP] /sales error:", err);
      return { success: false, error: err.message, data: [] };
    }
  })

  // 4B. VOID / BATALKAN TRANSAKSI PENJUALAN KASIR
  .post(
    "/sales/:id/void",
    async ({ tenantId, params, body, userId, set }: any) => {
      try {
        const activeTenantId = requireTenantId(tenantId, "void penjualan");
        const transactionId = params.id;
        const reason = (body?.reason || "Pembatalan transaksi kasir").trim();

        const [trx] = await db
          .select()
          .from(schema.salesTransactions)
          .where(and(eq(schema.salesTransactions.id, transactionId), eq(schema.salesTransactions.tenantId, activeTenantId)))
          .limit(1);

        if (!trx) {
          set.status = 404;
          return { success: false, error: "Transaksi penjualan tidak ditemukan" };
        }
        if (trx.status === "VOID") {
          set.status = 400;
          return { success: false, error: "Transaksi ini sudah dibatalkan (VOID) sebelumnya" };
        }

        const items = await db
          .select()
          .from(schema.salesTransactionItems)
          .where(eq(schema.salesTransactionItems.transactionId, transactionId));

        const now = new Date();
        for (const item of items) {
          const qtyToRestore = Number(item.qtyBase || 0);
          if (qtyToRestore <= 0) continue;

          if (item.locationId && trx.branchId) {
            if (item.batchId) {
              await db
                .update(schema.branchBatchStocks)
                .set({ qtyBase: sql`${schema.branchBatchStocks.qtyBase} + ${qtyToRestore}`, updatedAt: now })
                .where(
                  and(
                    eq(schema.branchBatchStocks.branchId, trx.branchId),
                    eq(schema.branchBatchStocks.productId, item.productId),
                    eq(schema.branchBatchStocks.batchId, item.batchId),
                    eq(schema.branchBatchStocks.locationId, item.locationId)
                  )
                );
            }

            await db
              .update(schema.branchStocks)
              .set({ totalQtyBase: sql`${schema.branchStocks.totalQtyBase} + ${qtyToRestore}`, updatedAt: now })
              .where(
                and(
                  eq(schema.branchStocks.branchId, trx.branchId),
                  eq(schema.branchStocks.productId, item.productId),
                  eq(schema.branchStocks.locationId, item.locationId)
                )
              );
          }

          try {
            const auditUser =
              userId && typeof userId === "string" && userId.length > 10
                ? userId
                : trx.cashierUserId || crypto.randomUUID();

            await db.insert(schema.stockLedger).values({
              tenantId: trx.tenantId,
              branchId: trx.branchId,
              productId: item.productId,
              locationId: item.locationId || null,
              batchId: item.batchId || null,
              mutationType: "SALES_VOID",
              quantityBase: String(qtyToRestore),
              costPerUnit: String(item.unitPrice || 0),
              referenceId: trx.id,
              notes: `Void Penjualan Nota ${trx.invoiceNo}: ${reason}`,
              createdBy: auditUser,
              createdAt: now
            });
          } catch (_) {}
        }

        await db
          .update(schema.salesTransactions)
          .set({
            status: "VOID",
            voidReason: reason,
            voidedAt: now,
            voidedBy: userId || null
          })
          .where(and(eq(schema.salesTransactions.id, transactionId), eq(schema.salesTransactions.tenantId, activeTenantId)));

        emitPosCatalogStockChange({
          tenantId: trx.tenantId,
          branchId: trx.branchId,
          productIds: items.map((it) => it.productId),
          reason: "SALES_VOID"
        });

        return {
          success: true,
          message: `Transaksi nota ${trx.invoiceNo} berhasil dibatalkan (VOID). Saldo stok telah dipulihkan ke batch apotek.`
        };
      } catch (err: any) {
        set.status = 500;
        return { success: false, error: err.message || "Gagal membatalkan transaksi penjualan" };
      }
    },
    {
      body: t.Object({ reason: t.Optional(t.String()) }),
      detail: { tags: ["ERP & Sales"], summary: "Void / Batalkan Transaksi Penjualan Kasir" }
    }
  );
