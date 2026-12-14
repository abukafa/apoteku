import { t } from "elysia";

export const BootstrapQuerySchema = t.Object({
  branch_id: t.Optional(t.String({ description: "Target Branch UUID" })),
  include_all_units: t.Optional(t.String({ description: "Set '1' untuk modul manajemen stok agar unit non-POS tetap tampil" }))
});

export const SyncSalesBodySchema = t.Object({
  branchId: t.String(),
  cashierShiftId: t.Optional(t.Nullable(t.String())),
  cashierUserId: t.Optional(t.Nullable(t.String())),
  transactions: t.Array(
    t.Object({
      id: t.String({ description: "Offline Client Transaction UUIDv7" }),
      invoiceNo: t.String(),
      cashierUserId: t.Optional(t.Nullable(t.String())),
      customerType: t.String({ description: "UMUM | RESEP | GROSIR | MEMBER | DELIVERY atau varian string" }),
      customerId: t.Optional(t.Nullable(t.String())),
      patientName: t.Optional(t.Nullable(t.String())),
      doctorName: t.Optional(t.Nullable(t.String())),
      deliveryAddress: t.Optional(t.Nullable(t.String())),
      deliveryPhone: t.Optional(t.Nullable(t.String())),
      notes: t.Optional(t.Nullable(t.String())),
      shippingCost: t.Optional(t.Number()),
      shippingCourier: t.Optional(t.Nullable(t.String())),
      serviceFee: t.Optional(t.Number()),
      serviceFeeNote: t.Optional(t.Nullable(t.String())),
      paymentMethod: t.String({ description: "CASH | QRIS | EDC_DEBIT | EDC_CREDIT | DEBIT | TRANSFER | TEMPO" }),
      subtotal: t.Number(),
      discountPercent: t.Number(),
      discountAmount: t.Number(),
      taxPercent: t.Number(),
      taxAmount: t.Number(),
      tuslahAmount: t.Number(),
      embalaseAmount: t.Number(),
      grandTotal: t.Number(),
      paidAmount: t.Number(),
      changeAmount: t.Number(),
      status: t.Optional(t.String()),
      createdAt: t.String(),
      items: t.Array(
        t.Object({
          id: t.String({ description: "Transaction Item UUIDv7" }),
          productId: t.String(),
          sku: t.Optional(t.String()),
          productName: t.Optional(t.String()),
          isService: t.Optional(t.Boolean()),
          batchId: t.Optional(t.Nullable(t.String())),
          locationId: t.Optional(t.Nullable(t.String())),
          unitName: t.String(),
          conversionFactor: t.Number(),
          qty: t.Number(),
          qtyBase: t.Number(),
          unitPrice: t.Number(),
          discountPercent: t.Number(),
          discountAmount: t.Number(),
          subtotal: t.Number(),
          dosageRules: t.Optional(t.Nullable(t.String())),
          isVoided: t.Optional(t.Boolean()),
          originalQty: t.Optional(t.Nullable(t.Number())),
          voidReason: t.Optional(t.Nullable(t.String()))
        })
      )
    })
  )
});

export const DeltaSyncQuerySchema = t.Object({
  branch_id: t.Optional(t.String()),
  since: t.Optional(t.String()),
  product_ids: t.Optional(t.String({ description: "Daftar UUID produk terpisah koma untuk refresh delta terarah" }))
});

export const EventsQuerySchema = t.Object({
  branch_id: t.Optional(t.String({ description: "Target Branch UUID untuk filter stream stok kasir" }))
});

export const OpenShiftBodySchema = t.Object({
  branchId: t.String({ description: "Branch UUID" }),
  initialCash: t.Number({ description: "Modal awal laci kasir" }),
  shiftNumber: t.Optional(t.Number({ description: "Nomor urut shift cabang" })),
  branchShiftId: t.Optional(t.String({ description: "UUID jadwal shift cabang (branch_shifts.id)" })),
  shiftName: t.Optional(t.String({ description: "Snapshot label jadwal shift cabang" })),
  notes: t.Optional(t.String({ description: "Catatan serah terima kasir" }))
});

export const CloseShiftBodySchema = t.Object({
  actualCash: t.Number({ description: "Hitungan fisik uang tunai di laci" }),
  notes: t.Optional(t.String({ description: "Catatan penutupan / penjelasan selisih kas" }))
});

export const ActiveShiftQuerySchema = t.Object({
  branch_id: t.Optional(t.String())
});
