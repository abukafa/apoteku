import {
  formatRupiah,
  getInvoiceAgingBadgeMeta,
  resolveInvoiceBreakdown
} from "@apoteku/core";

export interface PrintableInvoiceData {
  invoiceNo: string;
  tenantName: string;
  subdomain?: string | null;
  baseAmount?: number | string | null;
  discountAmount?: number | string | null;
  prorationCredit?: number | string | null;
  voucherCode?: string | null;
  amount: number | string;
  status: string;
  paymentMethod: string;
  notes?: string | null;
  createdAt: string;
  paidAt?: string | null;
}

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function printSaasInvoice(inv: PrintableInvoiceData) {
  if (typeof window === "undefined") return;
  const win = window.open("", "_blank", "width=840,height=900");
  if (!win) return;

  const aging = getInvoiceAgingBadgeMeta(inv.status, inv.createdAt);
  const breakdown = resolveInvoiceBreakdown({
    amount: inv.amount,
    baseAmount: inv.baseAmount,
    discountAmount: inv.discountAmount,
    prorationCredit: inv.prorationCredit,
    voucherCode: inv.voucherCode
  });

  const discountLabelParts = ["Diskon"];
  if (breakdown.voucherCode) discountLabelParts.push(`[${breakdown.voucherCode}]`);
  if (breakdown.discountPercent !== null) discountLabelParts.push(`(${breakdown.discountPercent}%)`);
  const discountLabel = discountLabelParts.join(" ");

  const issuedDate = new Date(inv.createdAt).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric"
  });
  const paidDate = inv.paidAt
    ? new Date(inv.paidAt).toLocaleDateString("id-ID", {
        day: "2-digit",
        month: "long",
        year: "numeric"
      })
    : "-";

  const isPaid = String(inv.status).toUpperCase() === "PAID";
  const logoUrl = `${window.location.origin}/img/apoteku-logo.png`;

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Invoice ${escapeHtml(inv.invoiceNo)} - Apoteku.id</title>
  <style>
    * { box-sizing: border-box; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
    body { margin: 0; padding: 32px; color: #0f172a; background: #fff; }
    .sheet { max-width: 740px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 32px; }
    .kop { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #1e1b4b; padding-bottom: 18px; margin-bottom: 24px; }
    .kop-left { display: flex; align-items: center; gap: 14px; }
    .kop-logo { width: 52px; height: 52px; object-fit: contain; }
    .brand { font-size: 18px; font-weight: 800; color: #1e1b4b; letter-spacing: -0.02em; }
    .subbrand { font-size: 12px; color: #475569; margin-top: 2px; }
    .kop-right { text-align: right; font-size: 11px; color: #475569; line-height: 1.5; }
    .meta { display: flex; justify-content: space-between; gap: 24px; margin-bottom: 24px; font-size: 12px; }
    .meta h4 { margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; color: #64748b; letter-spacing: 0.05em; }
    .stamp { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; border: 1px solid; }
    .stamp.paid { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
    .stamp.warn { background: #fffbeb; color: #b45309; border-color: #fde68a; }
    .stamp.danger { background: #fff1f2; color: #be123c; border-color: #fecdd3; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
    th { text-align: left; background: #f8fafc; color: #475569; font-size: 11px; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; }
    td { padding: 12px; border-bottom: 1px solid #f1f5f9; }
    .right { text-align: right; }
    .total-box { margin-top: 18px; display: flex; justify-content: flex-end; }
    .total-inner { width: 320px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; display: flex; flex-direction: column; gap: 7px; }
    .summary-row { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; color: #475569; }
    .summary-row.discount { color: #047857; font-weight: 600; }
    .summary-row.proration { color: #4338ca; font-weight: 600; }
    .total-row { display: flex; justify-content: space-between; gap: 12px; font-size: 14px; font-weight: 800; color: #0f172a; border-top: 1px solid #cbd5e1; padding-top: 8px; margin-top: 2px; }
    .footer { margin-top: 36px; padding-top: 16px; border-top: 1px dashed #cbd5e1; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; }
    @media print { body { padding: 0; } .sheet { border: none; padding: 0; } .no-print { display: none; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="kop">
      <div class="kop-left">
        <img src="${logoUrl}" alt="Apoteku.id" class="kop-logo" />
        <div>
          <div class="brand">APOTEKU.ID</div>
          <div class="subbrand">Platform Manajemen Apotek</div>
        </div>
      </div>
      <div class="kop-right">
        <div><strong>INVOICE TAGIHAN</strong></div>
        <div>No: <strong>${escapeHtml(inv.invoiceNo)}</strong></div>
        <div>https://apoteku.id</div>
      </div>
    </div>

    <div class="meta">
      <div>
        <h4>Ditagihkan Kepada</h4>
        <div style="font-weight:700;font-size:14px;">${escapeHtml(inv.tenantName)}</div>
        <div style="color:#475569;">${inv.subdomain ? escapeHtml(`${inv.subdomain}.apoteku.id`) : "-"}</div>
      </div>
      <div style="text-align:right;">
        <h4>Detail Tagihan</h4>
        <div>Tanggal Terbit: <strong>${escapeHtml(issuedDate)}</strong></div>
        <div>Tanggal Lunas: <strong>${escapeHtml(paidDate)}</strong></div>
        <div style="margin-top:6px;">
          <span class="stamp ${isPaid ? "paid" : aging.tone === "rose" ? "danger" : "warn"}">
            ${escapeHtml(aging.label)}
          </span>
        </div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Deskripsi Layanan</th>
          <th>Metode</th>
          <th class="right">Harga Normal</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>${escapeHtml(inv.notes || "Langganan Platform SaaS Apoteku.id")}</td>
          <td>${escapeHtml(inv.paymentMethod)}</td>
          <td class="right" style="font-weight:600;">${escapeHtml(formatRupiah(breakdown.normalAmount))}</td>
        </tr>
      </tbody>
    </table>

    <div class="total-box">
      <div class="total-inner">
        <div class="summary-row">
          <span>Harga Normal</span>
          <span style="font-weight:600;color:#0f172a;">${escapeHtml(formatRupiah(breakdown.normalAmount))}</span>
        </div>
        <div class="summary-row ${breakdown.hasDiscount ? "discount" : ""}">
          <span>${escapeHtml(discountLabel)}</span>
          <span>${breakdown.hasDiscount ? `- ${escapeHtml(formatRupiah(breakdown.discountAmount))}` : escapeHtml(formatRupiah(0))}</span>
        </div>
        ${
          breakdown.hasProration
            ? `<div class="summary-row proration">
          <span>Kredit Sisa Masa</span>
          <span>- ${escapeHtml(formatRupiah(breakdown.prorationCredit))}</span>
        </div>`
            : ""
        }
        <div class="total-row">
          <span>Total Ditagihkan</span>
          <span>${escapeHtml(formatRupiah(breakdown.totalBilled))}</span>
        </div>
      </div>
    </div>

    <div class="footer">
      <div>Diterbitkan secara resmi oleh <strong>Apoteku.id • Semangkamedia</strong>.</div>
      <div>Dicetak: ${escapeHtml(new Date().toLocaleString("id-ID"))}</div>
    </div>
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
