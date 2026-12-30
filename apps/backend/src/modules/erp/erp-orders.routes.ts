import { db, schema } from "@apoteku/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { generateOrderNumber, inferPurchaseOrderType } from "@apoteku/core";
import { consignmentService } from "./consignment.service.js";
import { emitPosCatalogStockChange } from "../pos/pos-realtime.js";
import {
  assertBranchBelongsToTenant,
  assertEntityBelongsToTenant,
  requireTenantId,
  resolveActorUserIdForTenant,
  resolveBranchInTenant
} from "../auth/tenant-scope.js";
import { createErpRouter } from "./erp-context.js";

const isUuid = (val?: string) =>
  Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

export const erpOrdersRoutes = createErpRouter()
  // 6. SURAT PESANAN (PURCHASE ORDERS / SP)
  .get("/purchase-orders", async ({ tenantId, assignedBranchId, query }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "list purchase orders");
      const limit = Number(query.limit || 100);
      const poConditions = [eq(schema.purchaseOrders.tenantId, activeTenantId)];
      const reqBranch = String((query as any)?.branch_id || (query as any)?.branchId || "").trim();
      if (reqBranch && reqBranch !== "ALL") {
        await assertBranchBelongsToTenant(db, reqBranch, activeTenantId, assignedBranchId);
        poConditions.push(eq(schema.purchaseOrders.branchId, reqBranch));
      } else if (assignedBranchId && assignedBranchId !== "ALL") {
        poConditions.push(eq(schema.purchaseOrders.branchId, assignedBranchId));
      }

      const orders = await db
        .select({
          id: schema.purchaseOrders.id,
          poNumber: schema.purchaseOrders.poNumber,
          orderDate: schema.purchaseOrders.orderDate,
          status: schema.purchaseOrders.status,
          totalAmount: schema.purchaseOrders.totalAmount,
          notes: schema.purchaseOrders.notes,
          supplierName: schema.suppliers.name,
          supplierId: schema.suppliers.id,
          branchName: schema.branches.name,
          branchAddress: schema.branches.address,
          branchPhone: schema.branches.phone,
          branchId: schema.branches.id,
          branchPharmacistName: schema.branches.pharmacistName,
          branchSipaNumber: schema.branches.sipaNumber,
          branchSiaNumber: schema.branches.siaNumber,
          branchSignatureUrl: schema.branches.signatureUrl,
          branchStampUrl: schema.branches.stampUrl,
          createdBy: schema.purchaseOrders.createdBy,
          createdByName: schema.users.fullName
        })
        .from(schema.purchaseOrders)
        .leftJoin(schema.suppliers, eq(schema.purchaseOrders.supplierId, schema.suppliers.id))
        .leftJoin(schema.branches, eq(schema.purchaseOrders.branchId, schema.branches.id))
        .leftJoin(schema.users, eq(schema.purchaseOrders.createdBy, schema.users.id))
        .where(and(...poConditions))
        .orderBy(desc(schema.purchaseOrders.orderDate))
        .limit(limit);

      const orderIds = orders.map((o) => o.id);
      const itemsMap = new Map<string, any[]>();

      if (orderIds.length > 0) {
        const allItems = await db
          .select({
            id: schema.purchaseOrderItems.id,
            purchaseOrderId: schema.purchaseOrderItems.purchaseOrderId,
            productId: schema.purchaseOrderItems.productId,
            productName: schema.products.name,
            lineNo: schema.purchaseOrderItems.lineNo,
            unitName: schema.purchaseOrderItems.unitName,
            qtyOrdered: schema.purchaseOrderItems.qtyOrdered,
            qtyReceived: schema.purchaseOrderItems.qtyReceived,
            estimatedPrice: schema.purchaseOrderItems.estimatedPrice,
            subtotal: schema.purchaseOrderItems.subtotal,
            notes: schema.purchaseOrderItems.notes
          })
          .from(schema.purchaseOrderItems)
          .leftJoin(schema.products, eq(schema.purchaseOrderItems.productId, schema.products.id))
          .where(sql`${schema.purchaseOrderItems.purchaseOrderId} IN ${orderIds}`);

        for (const it of allItems) {
          const list = itemsMap.get(it.purchaseOrderId) || [];
          const ordered = Number(it.qtyOrdered || 0);
          const received = Number(it.qtyReceived || 0);
          list.push({
            id: it.id,
            productId: it.productId,
            productName: it.productName || "Obat Pesanan",
            unit: it.unitName,
            qty: ordered,
            qtyOrdered: ordered,
            qtyReceived: received,
            qtyRemaining: Math.max(0, ordered - received),
            estimatedHna: Number(it.estimatedPrice),
            subtotal: Number(it.subtotal),
            notes: it.notes || ""
          });
          itemsMap.set(it.purchaseOrderId, list);
        }
      }

      return {
        success: true,
        data: orders.map((o) => {
          const items = itemsMap.get(o.id) || [];
          const inferredType = inferPurchaseOrderType(o.poNumber, o.notes);
          const branchPharmacists = Array.isArray(o.branchPharmacistName) ? o.branchPharmacistName.filter(Boolean) : [];
          const branchSipas = Array.isArray(o.branchSipaNumber) ? o.branchSipaNumber.filter(Boolean) : [];

          return {
            id: o.id,
            orderNumber: o.poNumber,
            orderType: inferredType,
            supplierId: o.supplierId || "supp-1",
            supplierName: o.supplierName || "PT. Kimia Farma Trading & Distribution",
            branchId: o.branchId || "1",
            branchName: o.branchName || "Apotek Hafidz Farma 1",
            branchAddress: o.branchAddress || "",
            branchPhone: o.branchPhone || "",
            branchSiaNumber: o.branchSiaNumber || "",
            branchSignatureUrl: o.branchSignatureUrl || "",
            branchStampUrl: o.branchStampUrl || "",
            orderDate: o.orderDate,
            status: o.status,
            pharmacistName: branchPharmacists[0] || "",
            pharmacistNames: branchPharmacists,
            sipa: branchSipas[0] || "",
            sipaNumbers: branchSipas,
            createdBy: o.createdBy,
            createdByName: o.createdByName || "Petugas Pengadaan",
            totalItems: items.length > 0 ? items.length : 1,
            estimatedAmount: Number(o.totalAmount || 0),
            items
          };
        })
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 6B. GET DETAIL 1 SURAT PESANAN
  .get("/purchase-orders/:id", async ({ tenantId, params }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "detail purchase order");
      const [order] = await db
        .select({
          id: schema.purchaseOrders.id,
          poNumber: schema.purchaseOrders.poNumber,
          orderDate: schema.purchaseOrders.orderDate,
          status: schema.purchaseOrders.status,
          totalAmount: schema.purchaseOrders.totalAmount,
          notes: schema.purchaseOrders.notes,
          supplierName: schema.suppliers.name,
          supplierAddress: schema.suppliers.address,
          supplierPhone: schema.suppliers.phone,
          branchName: schema.branches.name,
          branchAddress: schema.branches.address,
          branchPhone: schema.branches.phone,
          branchPharmacistName: schema.branches.pharmacistName,
          branchSipaNumber: schema.branches.sipaNumber,
          branchSiaNumber: schema.branches.siaNumber,
          branchSignatureUrl: schema.branches.signatureUrl,
          branchStampUrl: schema.branches.stampUrl,
          createdBy: schema.purchaseOrders.createdBy,
          createdByName: schema.users.fullName
        })
        .from(schema.purchaseOrders)
        .leftJoin(schema.suppliers, eq(schema.purchaseOrders.supplierId, schema.suppliers.id))
        .leftJoin(schema.branches, eq(schema.purchaseOrders.branchId, schema.branches.id))
        .leftJoin(schema.users, eq(schema.purchaseOrders.createdBy, schema.users.id))
        .where(and(eq(schema.purchaseOrders.id, params.id), eq(schema.purchaseOrders.tenantId, activeTenantId)))
        .limit(1);

      if (!order) return { success: false, error: "Surat Pesanan tidak ditemukan" };

      const items = await db
        .select({
          id: schema.purchaseOrderItems.id,
          productId: schema.purchaseOrderItems.productId,
          productName: schema.products.name,
          lineNo: schema.purchaseOrderItems.lineNo,
          unitName: schema.purchaseOrderItems.unitName,
          qtyOrdered: schema.purchaseOrderItems.qtyOrdered,
          qtyReceived: schema.purchaseOrderItems.qtyReceived,
          estimatedPrice: schema.purchaseOrderItems.estimatedPrice,
          subtotal: schema.purchaseOrderItems.subtotal,
          notes: schema.purchaseOrderItems.notes
        })
        .from(schema.purchaseOrderItems)
        .leftJoin(schema.products, eq(schema.purchaseOrderItems.productId, schema.products.id))
        .where(eq(schema.purchaseOrderItems.purchaseOrderId, order.id))
        .orderBy(schema.purchaseOrderItems.lineNo);

      return {
        success: true,
        data: {
          ...order,
          createdByName: order.createdByName || "Petugas Pengadaan",
          items: items.map((it) => {
            const ord = Number(it.qtyOrdered || 0);
            const rcv = Number(it.qtyReceived || 0);
            return {
              id: it.id,
              productId: it.productId,
              productName: it.productName || "Obat",
              unit: it.unitName,
              qty: ord,
              qtyOrdered: ord,
              qtyReceived: rcv,
              qtyRemaining: Math.max(0, ord - rcv),
              estimatedHna: Number(it.estimatedPrice),
              subtotal: Number(it.subtotal),
              notes: it.notes || ""
            };
          })
        }
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 7. BUAT SURAT PESANAN (PO) BARU
  .post("/purchase-orders", async ({ tenantId: ctxTenantId, assignedBranchId, body, userId }: any) => {
    try {
      const activeTenantId = requireTenantId(ctxTenantId, "buat purchase order");
      const resolvedBranch = await resolveBranchInTenant(db, activeTenantId, body.branchId, assignedBranchId);
      const branchId = resolvedBranch.id;

      let supplierId: string | undefined;
      if (isUuid(body.supplierId)) {
        supplierId = await assertEntityBelongsToTenant(db, schema.suppliers, body.supplierId, activeTenantId, "Supplier");
      }
      if (!supplierId && body.supplierName) {
        const [s] = await db
          .select({ id: schema.suppliers.id })
          .from(schema.suppliers)
          .where(and(eq(schema.suppliers.tenantId, activeTenantId), sql`${schema.suppliers.name} ILIKE ${body.supplierName}`))
          .limit(1);
        if (s) supplierId = s.id;
      }
      if (!supplierId) {
        const [anySup] = await db
          .select({ id: schema.suppliers.id })
          .from(schema.suppliers)
          .where(eq(schema.suppliers.tenantId, activeTenantId))
          .limit(1);
        if (!anySup) throw new Error("Master distributor/supplier belum tersedia pada tenant ini.");
        supplierId = anySup.id;
      }

      const createdByCandidate = isUuid(body.createdBy) ? body.createdBy : isUuid(userId) ? userId : undefined;
      const createdBy = (await resolveActorUserIdForTenant(db, createdByCandidate, activeTenantId)) || crypto.randomUUID();
      const poId = crypto.randomUUID();

      let poNumber = (
        body.poNumber ||
        (body.orderType === "KONSINYASI"
          ? `SP-KSN-HF-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
          : generateOrderNumber(body.orderType || "REGULER"))
      ).trim();

      const basePoNumber = poNumber;
      for (let counter = 1; ; counter++) {
        const [existing] = await db
          .select({ id: schema.purchaseOrders.id })
          .from(schema.purchaseOrders)
          .where(and(eq(schema.purchaseOrders.tenantId, activeTenantId), eq(schema.purchaseOrders.poNumber, poNumber)))
          .limit(1);
        if (!existing) break;
        poNumber = `${basePoNumber}-${String(counter).padStart(2, "0")}`;
      }

      const orderDate = body.orderDate || new Date().toISOString().slice(0, 10);
      const rawItems = Array.isArray(body.items) ? body.items : [];
      const totalAmount = rawItems.reduce((sum: number, it: any) => {
        const itemSubtotal = Number(it.subtotal || 0);
        if (itemSubtotal > 0) return sum + itemSubtotal;
        return sum + Number(it.qtyOrdered || it.qty || 1) * Number(it.estimatedPrice || it.estimatedHna || it.buyPrice || 0);
      }, 0);

      const result = await db.transaction(async (tx) => {
        const [createdOrder] = await tx
          .insert(schema.purchaseOrders)
          .values({
            id: poId,
            tenantId: activeTenantId,
            branchId,
            supplierId: supplierId!,
            poNumber,
            orderDate,
            status: "ORDERED",
            totalAmount: String(body.totalAmount || totalAmount),
            notes: body.orderType || "REGULER",
            createdBy
          })
          .returning();

        let lineNo = 1;
        const insertedItems = [];
        for (const item of rawItems) {
          let productId: string | undefined;
          if (isUuid(item.productId)) {
            productId = await assertEntityBelongsToTenant(tx, schema.products, item.productId, activeTenantId, "Produk");
          }
          if (!productId && item.productName) {
            const [p] = await tx
              .select({ id: schema.products.id })
              .from(schema.products)
              .where(and(eq(schema.products.tenantId, activeTenantId), sql`${schema.products.name} ILIKE ${item.productName}`))
              .limit(1);
            if (p) productId = p.id;
          }
          if (!productId) {
            throw new Error(`Produk "${item.productName || item.productId || "-"}" tidak ditemukan pada tenant ini.`);
          }

          const qty = Number(item.qty || 1);
          const price = Number(item.estimatedHna || item.buyPrice || 0);
          const [insertedItem] = await tx
            .insert(schema.purchaseOrderItems)
            .values({
              id: crypto.randomUUID(),
              purchaseOrderId: poId,
              productId,
              lineNo: lineNo++,
              unitName: item.unit || item.unitName || "BOX",
              qtyOrdered: String(qty),
              qtyReceived: "0",
              estimatedPrice: String(price),
              subtotal: String(qty * price),
              notes: item.notes || null
            })
            .returning();
          insertedItems.push(insertedItem);
        }

        return { order: createdOrder, items: insertedItems };
      });

      return {
        success: true,
        message: `Surat Pesanan ${poNumber} berhasil diterbitkan dengan ${result.items.length} item obat.`,
        data: result
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  // 8. KONSINYASI
  .get("/consignments", async ({ tenantId, assignedBranchId, query }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "list konsinyasi");
      const reqBranch = query?.branchId && query.branchId !== "ALL" ? query.branchId : assignedBranchId && assignedBranchId !== "ALL" ? assignedBranchId : undefined;
      return { success: true, data: await consignmentService.listConsignments(activeTenantId, reqBranch) };
    } catch (err: any) {
      return { success: false, error: err.message, data: [] };
    }
  })

  .get("/consignments/settlements", async ({ tenantId, assignedBranchId, query }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "list setoran konsinyasi");
      const reqBranch = query?.branchId && query.branchId !== "ALL" ? query.branchId : assignedBranchId && assignedBranchId !== "ALL" ? assignedBranchId : undefined;
      return { success: true, data: await consignmentService.listSettlements(activeTenantId, reqBranch) };
    } catch (err: any) {
      return { success: false, error: err.message, data: [] };
    }
  })

  .post("/consignments", async ({ tenantId, body }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "terima konsinyasi");
      const result = await consignmentService.createConsignment(activeTenantId, body);
      emitPosCatalogStockChange({
        tenantId: result.tenantId,
        branchId: result.branchId,
        productIds: (result.items || []).map((i: any) => i.productId),
        reason: "CONSIGNMENT_IN"
      });
      return {
        success: true,
        message: `Penerimaan titipan konsinyasi ${result.receiptNumber} (${result.itemsCount} item) berhasil disimpan & stok jual langsung bertambah.`,
        data: result
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  .post("/consignments/:id/settle", async ({ tenantId, params, body }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "setor konsinyasi");
      const result = await consignmentService.settleConsignment(activeTenantId, params.id, body || {});
      emitPosCatalogStockChange({
        tenantId: result.tenantId,
        branchId: result.branchId,
        productIds: [result.productId],
        reason: "CONSIGNMENT_SETTLE"
      });
      return {
        success: true,
        message: `Setoran konsinyasi ${result.settlementNumber} berhasil dicatat (${result.soldQtySettled} terjual dibayar${result.returnedQty > 0 ? `, ${result.returnedQty} diretur` : ""}).`,
        data: result
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  })

  .delete("/consignments/:id", async ({ tenantId, params }: any) => {
    try {
      const activeTenantId = requireTenantId(tenantId, "hapus konsinyasi");
      const result = await consignmentService.deleteConsignment(activeTenantId, params.id);
      emitPosCatalogStockChange({
        tenantId: result.tenantId,
        branchId: result.branchId,
        productIds: result.productIds,
        reason: "CONSIGNMENT_VOID"
      });
      return {
        success: true,
        message: `Titipan konsinyasi ${result.receiptNumber} berhasil dibatalkan & saldo stok telah ditarik kembali.`
      };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  });
