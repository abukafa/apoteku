import { compareTableValues, type SortDirection } from "$lib/components/ui/DataTable.types";
import type { CustomerReturnRecord, SupplierReturnRecord } from "./types";

export function sortCustomerReturns(
  items: CustomerReturnRecord[],
  sortKey: string,
  sortDirection: SortDirection
): CustomerReturnRecord[] {
  if (!sortKey || !sortDirection) return items;
  const copy = [...items];
  return copy.sort((a, b) => {
    let valA: any;
    let valB: any;
    let type: "string" | "number" | "date" = "string";

    switch (sortKey) {
      case "date":
        valA = a.date;
        valB = b.date;
        type = "date";
        break;
      case "productName":
        valA = a.productName;
        valB = b.productName;
        break;
      case "stockDisposition":
        valA = a.stockDisposition;
        valB = b.stockDisposition;
        break;
      case "customerName":
        valA = a.customerName;
        valB = b.customerName;
        break;
      case "refundAmount":
        valA = Number(a.refundAmount || 0);
        valB = Number(b.refundAmount || 0);
        type = "number";
        break;
      case "status":
        valA = a.status;
        valB = b.status;
        break;
      default:
        valA = (a as Record<string, any>)[sortKey];
        valB = (b as Record<string, any>)[sortKey];
    }
    return compareTableValues(valA, valB, sortDirection, type);
  });
}

export function sortSupplierReturns(
  items: SupplierReturnRecord[],
  sortKey: string,
  sortDirection: SortDirection
): SupplierReturnRecord[] {
  if (!sortKey || !sortDirection) return items;
  const copy = [...items];
  return copy.sort((a, b) => {
    let valA: any;
    let valB: any;
    let type: "string" | "number" | "date" = "string";

    switch (sortKey) {
      case "returnNumber":
        valA = a.returnNumber;
        valB = b.returnNumber;
        break;
      case "invoiceRef":
        valA = a.invoiceRef;
        valB = b.invoiceRef;
        break;
      case "supplierName":
        valA = a.supplierName;
        valB = b.supplierName;
        break;
      case "productName":
        valA = a.productName;
        valB = b.productName;
        break;
      case "reason":
        valA = a.reason;
        valB = b.reason;
        break;
      case "totalValue":
        valA = Number(a.totalValue || 0);
        valB = Number(b.totalValue || 0);
        type = "number";
        break;
      case "status":
        valA = a.status;
        valB = b.status;
        break;
      default:
        valA = (a as Record<string, any>)[sortKey];
        valB = (b as Record<string, any>)[sortKey];
    }
    return compareTableValues(valA, valB, sortDirection, type);
  });
}
