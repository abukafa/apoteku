import { db, schema } from "@apoteku/db";
import { and, count, desc, eq, sql } from "drizzle-orm";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import { fetchDirectPurchaseMetaMap, getBranchDrawerBalance } from "./direct-purchase.service.js";
import { correctPurchaseInvoiceItemSku } from "./purchase-correction.service.js";
import { assertBranchBelongsToTenant, requireTenantId } from "../auth/tenant-scope.js";
import { createErpRouter } from "./erp-context.js";
import { recordPurchaseInvoiceReceipt } from "./erp-purchase-receipt.service.js";
import { voidPurchaseInvoice } from "./erp-purchase-void.service.js";

export const erpPurchasesRoutes = createErpRouter()
  // 5. FAKTUR PEMBELIAN PBF
  .get("/purchases", async ({ tenantId, assignedBranchId, query }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "list pembelian");
      const limit = Number(query.limit || 100);
      const purConditions = [eq(schema.purchaseInvoices.tenantId, activeTenantId)];
      const requestedBranch = String((query as any)?.branch_id || (query as any)?.branchId || "").trim();
      if (requestedBranch && requestedBranch !== "ALL") {
        await assertBranchBelongsToTenant(db, requestedBranch, activeTenantId, assignedBranchId);
        purConditions.push(eq(schema.purchaseInvoices.branchId, requestedBranch));
      } else if (assignedBranchId && assignedBranchId !== "ALL") {
        purConditions.push(eq(schema.purchaseInvoices.branchId, assignedBranchId));
      }

      const purchases = await db
        .select({
          id: schema.purchaseInvoices.id,
          branchId: schema.purchaseInvoices.branchId,
          branchName: schema.branches.name,
          supplierId: schema.purchaseInvoices.supplierId,
          supplierName: schema.suppliers.name,
          purchaseOrderId: schema.purchaseInvoices.purchaseOrderId,
          poNumber: schema.purchaseOrders.poNumber,
          invoiceNumber: schema.purchaseInvoices.invoiceNumber,
          receiveDate: schema.purchaseInvoices.receiveDate,
          invoiceDate: schema.purchaseInvoices.invoiceDate,
          dueDate: schema.purchaseInvoices.dueDate,
          isCredit: schema.purchaseInvoices.isCredit,
          subtotal: schema.purchaseInvoices.subtotal,
          discountAmount: schema.purchaseInvoices.discountAmount,
          taxAmount: schema.purchaseInvoices.taxAmount,
          grandTotal: schema.purchaseInvoices.grandTotal,
          paidAmount: schema.purchaseInvoices.paidAmount,
          isPaidOff: schema.purchaseInvoices.isPaidOff,
          receivedBy: schema.purchaseInvoices.receivedBy,
          receivedByName: schema.users.fullName
        })
        .from(schema.purchaseInvoices)
        .leftJoin(schema.suppliers, eq(schema.purchaseInvoices.supplierId, schema.suppliers.id))
        .leftJoin(schema.branches, eq(schema.purchaseInvoices.branchId, schema.branches.id))
        .leftJoin(schema.purchaseOrders, eq(schema.purchaseInvoices.purchaseOrderId, schema.purchaseOrders.id))
        .leftJoin(schema.users, eq(schema.purchaseInvoices.receivedBy, schema.users.id))
        .where(and(...purConditions))
        .orderBy(desc(schema.purchaseInvoices.receiveDate), desc(schema.purchaseInvoices.createdAt))
        .limit(limit);

      const invoiceIds = purchases.map((p) => p.id);
      const itemsCountMap = new Map<string, number>();

      if (invoiceIds.length > 0) {
        const itemCounts = await db
          .select({ invoiceId: schema.purchaseInvoiceItems.invoiceId, cnt: count() })
          .from(schema.purchaseInvoiceItems)
          .where(sql`${schema.purchaseInvoiceItems.invoiceId} IN ${invoiceIds}`)
          .groupBy(schema.purchaseInvoiceItems.invoiceId);
        for (const ic of itemCounts) itemsCountMap.set(ic.invoiceId, Number(ic.cnt));
      }

      const directMetaMap = await fetchDirectPurchaseMetaMap(purchases);

      return {
        success: true,
        data: purchases.map((p) => {
          const directMeta = directMetaMap.get(`${p.branchId}::${p.invoiceNumber}`);
          const displaySupplier =
            p.isCredit === false && directMeta?.directVendorName
              ? directMeta.directVendorName
              : p.supplierName || (p.isCredit === false ? "Pembelian Langsung" : "PBF");
          return {
            id: p.id,
            invoiceNumber: p.invoiceNumber,
            poNumber: p.poNumber || (p.purchaseOrderId ? `SP-${p.invoiceNumber.slice(0, 6)}` : undefined),
            supplierId: p.supplierId,
            supplierName: displaySupplier,
            directVendorName: directMeta?.directVendorName,
            branchId: p.branchId,
            branchName: p.branchName || "Apotek Hafidz Farma",
            invoiceDate: p.invoiceDate || p.receiveDate,
            receiveDate: p.receiveDate,
            dueDate: p.dueDate,
            isCredit: p.isCredit,
            paymentMethod: directMeta?.paymentMethod,
            paymentAccount: directMeta?.paymentAccount,
            subtotal: Number(p.subtotal),
            discountAmount: Number(p.discountAmount),
            taxAmount: Number(p.taxAmount),
            grandTotal: Number(p.grandTotal),
            totalAmount: Number(p.grandTotal),
            paidAmount: Number(p.paidAmount),
            isPaidOff: p.isPaidOff,
            receivedBy: p.receivedBy,
            receivedByName: p.receivedByName || "Petugas Gudang",
            itemsCount: itemsCountMap.get(p.id) || 1,
            taxPercent: Number(p.taxAmount || 0) > 0 ? 11 : 0,
            notes: directMeta?.notes || (p.isCredit === false ? "Pembelian Langsung (Lunas)" : "Faktur Pembelian PBF Terverifikasi")
          };
        })
      };
    } catch (err: any) {
      return { success: false, error: err.message, data: [] };
    }
  })

  // 5A-0. CEK SALDO KAS LACI SHIFT AKTIF CABANG
  .get("/purchases/drawer-balance", async ({ tenantId, assignedBranchId, query, headers }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "drawer balance");
      const targetBranch = String((query as any)?.branch_id || (query as any)?.branchId || headers["x-branch-id"] || "").trim();
      if (!targetBranch) return { success: false, error: "branch_id wajib diisi" };
      await assertBranchBelongsToTenant(db, targetBranch, activeTenantId, assignedBranchId);
      const data = await getBranchDrawerBalance(targetBranch);
      return { success: true, data };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 5A-1. DETAIL 1 FAKTUR PEMBELIAN LENGKAP
  .get("/purchases/:id", async ({ tenantId, params }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "detail faktur pembelian");
      const [invoice] = await db
        .select({
          id: schema.purchaseInvoices.id,
          branchId: schema.purchaseInvoices.branchId,
          branchName: schema.branches.name,
          supplierId: schema.purchaseInvoices.supplierId,
          supplierName: schema.suppliers.name,
          purchaseOrderId: schema.purchaseInvoices.purchaseOrderId,
          poNumber: schema.purchaseOrders.poNumber,
          invoiceNumber: schema.purchaseInvoices.invoiceNumber,
          receiveDate: schema.purchaseInvoices.receiveDate,
          invoiceDate: schema.purchaseInvoices.invoiceDate,
          dueDate: schema.purchaseInvoices.dueDate,
          isCredit: schema.purchaseInvoices.isCredit,
          subtotal: schema.purchaseInvoices.subtotal,
          discountAmount: schema.purchaseInvoices.discountAmount,
          taxAmount: schema.purchaseInvoices.taxAmount,
          grandTotal: schema.purchaseInvoices.grandTotal,
          paidAmount: schema.purchaseInvoices.paidAmount,
          isPaidOff: schema.purchaseInvoices.isPaidOff,
          receivedBy: schema.purchaseInvoices.receivedBy,
          receivedByName: schema.users.fullName
        })
        .from(schema.purchaseInvoices)
        .leftJoin(schema.suppliers, eq(schema.purchaseInvoices.supplierId, schema.suppliers.id))
        .leftJoin(schema.branches, eq(schema.purchaseInvoices.branchId, schema.branches.id))
        .leftJoin(schema.purchaseOrders, eq(schema.purchaseInvoices.purchaseOrderId, schema.purchaseOrders.id))
        .leftJoin(schema.users, eq(schema.purchaseInvoices.receivedBy, schema.users.id))
        .where(and(eq(schema.purchaseInvoices.id, params.id), eq(schema.purchaseInvoices.tenantId, activeTenantId)))
        .limit(1);

      if (!invoice) return { success: false, error: "Faktur pembelian tidak ditemukan" };

      const items = await db
        .select({
          id: schema.purchaseInvoiceItems.id,
          productId: schema.purchaseInvoiceItems.productId,
          productName: schema.products.name,
          batchNo: schema.productBatches.batchNo,
          expiredDate: schema.productBatches.expiredDate,
          unit: schema.purchaseInvoiceItems.unitName,
          conversionFactor: schema.purchaseInvoiceItems.conversionFactor,
          qty: schema.purchaseInvoiceItems.qty,
          qtyBase: schema.purchaseInvoiceItems.qtyBase,
          buyPrice: schema.purchaseInvoiceItems.buyPrice,
          priceGrowthAmount: schema.purchaseInvoiceItems.priceGrowthAmount,
          priceGrowthPercent: schema.purchaseInvoiceItems.priceGrowthPercent,
          hnaUpdatedToCatalog: schema.purchaseInvoiceItems.hnaUpdatedToCatalog,
          salePriceUpdated: schema.purchaseInvoiceItems.salePriceUpdated,
          disc1: schema.purchaseInvoiceItems.discountPercent,
          discountAmount: schema.purchaseInvoiceItems.discountAmount,
          subtotal: schema.purchaseInvoiceItems.subtotal
        })
        .from(schema.purchaseInvoiceItems)
        .leftJoin(schema.products, eq(schema.purchaseInvoiceItems.productId, schema.products.id))
        .leftJoin(schema.productBatches, eq(schema.purchaseInvoiceItems.batchId, schema.productBatches.id))
        .where(eq(schema.purchaseInvoiceItems.invoiceId, invoice.id))
        .orderBy(schema.purchaseInvoiceItems.lineNo);

      const payments = await db
        .select({
          id: schema.debtPayments.id,
          paymentNumber: schema.debtPayments.paymentNumber,
          paymentDate: schema.debtPayments.paymentDate,
          paymentMethod: schema.debtPayments.paymentMethod,
          amountPaid: schema.debtPayments.amountPaid
        })
        .from(schema.debtPayments)
        .where(eq(schema.debtPayments.purchaseInvoiceId, invoice.id))
        .orderBy(desc(schema.debtPayments.paymentDate));

      const directMetaMap = await fetchDirectPurchaseMetaMap([invoice]);
      const directMeta = directMetaMap.get(`${invoice.branchId}::${invoice.invoiceNumber}`);
      const displaySupplier =
        invoice.isCredit === false && directMeta?.directVendorName
          ? directMeta.directVendorName
          : invoice.supplierName || (invoice.isCredit === false ? "Pembelian Langsung" : "Distributor Farmasi");

      return {
        success: true,
        data: {
          ...invoice,
          supplierName: displaySupplier,
          directVendorName: directMeta?.directVendorName,
          paymentMethod: directMeta?.paymentMethod,
          paymentAccount: directMeta?.paymentAccount,
          subtotal: Number(invoice.subtotal),
          discountAmount: Number(invoice.discountAmount),
          taxAmount: Number(invoice.taxAmount),
          grandTotal: Number(invoice.grandTotal),
          totalAmount: Number(invoice.grandTotal),
          paidAmount: Number(invoice.paidAmount),
          receivedByName: invoice.receivedByName || "Petugas Gudang",
          itemsCount: items.length,
          taxPercent: Number(invoice.taxAmount || 0) > 0 ? 11 : 0,
          notes: directMeta?.notes || (invoice.isCredit === false ? "Pembelian Langsung (Lunas)" : "Faktur Pembelian PBF Terverifikasi"),
          items: items.map((it) => ({
            id: it.id,
            productId: it.productId,
            productName: it.productName || "Obat",
            batchNo: it.batchNo || "BATCH",
            expiredDate: it.expiredDate || "-",
            unit: it.unit,
            conversionFactor: Number(it.conversionFactor || 1),
            qty: Number(it.qty),
            qtyBase: Number(it.qtyBase || 0),
            hna: Number(it.buyPrice),
            growPrice: Number(it.priceGrowthAmount || 0),
            growPercent: Number(it.priceGrowthPercent || 0),
            updateCatalogHna: Boolean(it.hnaUpdatedToCatalog),
            salePriceUpdated: Boolean(it.salePriceUpdated),
            disc1: Number(it.disc1),
            disc2: 0,
            subtotal: Number(it.subtotal)
          })),
          payments: payments.map((p) => ({
            paymentNumber: p.paymentNumber,
            paymentDate: p.paymentDate,
            paymentMethod: p.paymentMethod,
            amountPaid: Number(p.amountPaid)
          }))
        }
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 5A-1B. KOREKSI SKU / BATCH / ED ITEM FAKTUR PEMBELIAN
  .post("/purchases/:id/items/:itemId/correct-sku", async ({ tenantId, params, body, userId, set }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "koreksi sku faktur");
      const result = await correctPurchaseInvoiceItemSku({
        tenantId: activeTenantId,
        invoiceId: params.id,
        itemId: params.itemId,
        newProductId: body?.newProductId,
        newBatchNo: body?.newBatchNo,
        newExpiredDate: body?.newExpiredDate,
        notes: body?.notes || "",
        operatorId: userId
      });

      emitPosCatalogStockChange({
        tenantId: result.tenantId,
        branchId: result.branchId,
        productIds: Array.from(new Set([result.oldProductId, result.newProductId])),
        reason: "PURCHASE_CORRECTION"
      });

      const reconInfo =
        result.reconciledOffset > 0 ? ` (otomatis merekonsiliasi ${result.reconciledOffset} unit stok minus)` : "";
      return {
        success: true,
        message: `SKU item faktur ${result.invoiceNumber} dikoreksi dari "${result.oldProductName}" ke "${result.newProductName}"${reconInfo}.`,
        data: result
      };
    } catch (err: any) {
      set.status = 400;
      return { success: false, error: err?.message || "Gagal mengoreksi SKU item faktur." };
    }
  })

  // 5A-2. BATALKAN / VOID FAKTUR PEMBELIAN
  .delete("/purchases/:id", async ({ tenantId, userId, params }: any) => {
    try {
      return await voidPurchaseInvoice({ tenantId, userId, invoiceId: params.id });
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 5B. INPUT FAKTUR PEMBELIAN MASUK PBF
  .post("/purchases", async ({ tenantId, assignedBranchId, body, userId }: any) => {
    try {
      return await recordPurchaseInvoiceReceipt({ tenantId, assignedBranchId, userId, body });
    } catch (err: any) {
      console.error("[ERP POST /purchases error]:", err);
      return { success: false, error: err.message };
    }
  });
