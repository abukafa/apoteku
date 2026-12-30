import { writeFileSync } from "node:fs";
import { deflateRawSync } from "node:zlib";

export type CellValue = string | number | null | undefined;

export interface XlsxCellSpec {
  value: CellValue;
  styleIndex?: number;
}

export interface XlsxSheetInput {
  name: string;
  headers: string[];
  rows: Array<Array<CellValue | XlsxCellSpec>>;
  colWidths?: number[];
  freezeTopRow?: boolean;
  autoFilter?: boolean;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function stripIllegalXmlChars(s: string): string {
  // Remove XML 1.0 disallowed control characters (keep tab, LF, CR)
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

function escapeXml(raw: string): string {
  return stripIllegalXmlChars(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function colIndexToLetter(idx: number): string {
  let n = idx + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function buildZip(entries: Array<{ name: string; data: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf-8");
    const uncompressed = entry.data;
    const compressed = deflateRawSync(uncompressed);
    const crc = crc32(uncompressed);

    // Local File Header (30 bytes + filename)
    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4); // version needed
    localHdr.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    localHdr.writeUInt16LE(8, 8); // deflate
    localHdr.writeUInt16LE(0, 10);
    localHdr.writeUInt16LE(0, 12);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(compressed.length, 18);
    localHdr.writeUInt32LE(uncompressed.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, compressed);

    // Central Directory Header (46 bytes + filename)
    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0x0800, 8);
    centralHdr.writeUInt16LE(8, 10);
    centralHdr.writeUInt16LE(0, 12);
    centralHdr.writeUInt16LE(0, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(compressed.length, 20);
    centralHdr.writeUInt32LE(uncompressed.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);

    centralParts.push(centralHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function buildStylesXml(): string {
  // Styles:
  // 0: Normal
  // 1: Bold navy header with light blue fill
  // 2: Integer / money (#,##0)
  // 3: Decimal (#,##0.##)
  // 4: Green status badge (SUDAH ADA / BENAR-BENAR IDENTIK)
  // 5: Amber status badge (SKU SAMA / NAMA BEDA / MIRIP)
  // 6: Red status badge (BELUM ADA / BEDA BARANG TOTAL)
  // 7: Cyan/Teal badge (BENAR-BENAR IDENTIK - Beda Ejaan)
  // 8: Slate gray badge (BELUM DI VPS - PLU Aman)
  // 9: Orange badge (PLU Bentrok Internal Excel)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="#,##0"/>
    <numFmt numFmtId="165" formatCode="#,##0.##"/>
  </numFmts>
  <fonts count="8">
    <font><sz val="10"/><name val="Calibri"/><color rgb="FF1E293B"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF065F46"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF92400E"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF991B1B"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF0E7490"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF475569"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/><color rgb="FF9A3412"/></font>
  </fonts>
  <fills count="9">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1D4ED8"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFCFFAFE"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFEDD5"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFE2E8F0"/></left>
      <right style="thin"><color rgb="FFE2E8F0"/></right>
      <top style="thin"><color rgb="FFE2E8F0"/></top>
      <bottom style="thin"><color rgb="FFE2E8F0"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="10">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="5" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="6" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="7" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;
}

export function writeXlsxWorkbook(filePath: string, sheets: XlsxSheetInput[]): void {
  const sharedStrings: string[] = [];
  const ssMap = new Map<string, number>();
  let totalStringRefs = 0;

  function internString(raw: string): number {
    totalStringRefs++;
    const clean = stripIllegalXmlChars(raw);
    const existing = ssMap.get(clean);
    if (existing !== undefined) return existing;
    const idx = sharedStrings.length;
    sharedStrings.push(clean);
    ssMap.set(clean, idx);
    return idx;
  }

  const sheetXmlBuffers: Buffer[] = [];

  for (const sheet of sheets) {
    const numCols = sheet.headers.length;
    const totalRows = sheet.rows.length + 1;
    const lastColLetter = colIndexToLetter(Math.max(0, numCols - 1));

    const parts: string[] = [];
    parts.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>');
    parts.push('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">');

    if (sheet.freezeTopRow) {
      parts.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>');
    } else {
      parts.push('<sheetViews><sheetView workbookViewId="0"/></sheetViews>');
    }

    if (sheet.colWidths && sheet.colWidths.length > 0) {
      parts.push("<cols>");
      sheet.colWidths.forEach((w, idx) => {
        const colNum = idx + 1;
        parts.push(`<col min="${colNum}" max="${colNum}" width="${w}" customWidth="1"/>`);
      });
      parts.push("</cols>");
    }

    parts.push("<sheetData>");

    // Header row (row 1)
    parts.push('<row r="1" ht="28" customHeight="1">');
    for (let c = 0; c < numCols; c++) {
      const ref = `${colIndexToLetter(c)}1`;
      const ssIdx = internString(sheet.headers[c] ?? "");
      parts.push(`<c r="${ref}" t="s" s="1"><v>${ssIdx}</v></c>`);
    }
    parts.push("</row>");

    // Data rows
    for (let rIdx = 0; rIdx < sheet.rows.length; rIdx++) {
      const rowNum = rIdx + 2;
      const row = sheet.rows[rIdx];
      parts.push(`<row r="${rowNum}">`);
      for (let c = 0; c < numCols; c++) {
        const rawCell = row[c];
        const isSpec =
          rawCell !== null &&
          typeof rawCell === "object" &&
          "value" in rawCell;
        const val = isSpec ? (rawCell as XlsxCellSpec).value : (rawCell as CellValue);
        const styleIdx = isSpec && (rawCell as XlsxCellSpec).styleIndex !== undefined
          ? (rawCell as XlsxCellSpec).styleIndex!
          : 0;

        if (val === null || val === undefined || val === "") {
          if (styleIdx !== 0) {
            parts.push(`<c r="${colIndexToLetter(c)}${rowNum}" s="${styleIdx}"/>`);
          }
          continue;
        }

        const ref = `${colIndexToLetter(c)}${rowNum}`;
        if (typeof val === "number" && Number.isFinite(val)) {
          parts.push(`<c r="${ref}" s="${styleIdx}"><v>${val}</v></c>`);
        } else {
          const ssIdx = internString(String(val));
          parts.push(`<c r="${ref}" t="s" s="${styleIdx}"><v>${ssIdx}</v></c>`);
        }
      }
      parts.push("</row>");
    }

    parts.push("</sheetData>");
    if (sheet.autoFilter && numCols > 0 && totalRows >= 1) {
      parts.push(`<autoFilter ref="A1:${lastColLetter}${totalRows}"/>`);
    }
    parts.push("</worksheet>");

    sheetXmlBuffers.push(Buffer.from(parts.join(""), "utf-8"));
  }

  // SharedStrings XML
  const ssParts: string[] = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${totalStringRefs}" uniqueCount="${sharedStrings.length}">`
  ];
  for (const s of sharedStrings) {
    const needsSpace = /^\s|\s$/.test(s);
    ssParts.push(
      needsSpace
        ? `<si><t xml:space="preserve">${escapeXml(s)}</t></si>`
        : `<si><t>${escapeXml(s)}</t></si>`
    );
  }
  ssParts.push("</sst>");

  // Content Types & Rels & Workbook
  const sheetContentTypes = sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join("");

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
  ${sheetContentTypes}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const sheetRels = sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join("");

  const wbRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheetRels}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId${sheets.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;

  const sheetNodes = sheets
    .map(
      (s, i) =>
        `<sheet name="${escapeXml(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
    )
    .join("");

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${sheetNodes}</sheets>
</workbook>`;

  const zipEntries: Array<{ name: string; data: Buffer }> = [
    { name: "[Content_Types].xml", data: Buffer.from(contentTypesXml, "utf-8") },
    { name: "_rels/.rels", data: Buffer.from(rootRelsXml, "utf-8") },
    { name: "xl/workbook.xml", data: Buffer.from(workbookXml, "utf-8") },
    { name: "xl/_rels/workbook.xml.rels", data: Buffer.from(wbRelsXml, "utf-8") },
    { name: "xl/styles.xml", data: Buffer.from(buildStylesXml(), "utf-8") },
    { name: "xl/sharedStrings.xml", data: Buffer.from(ssParts.join(""), "utf-8") },
    ...sheetXmlBuffers.map((buf, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: buf
    }))
  ];

  writeFileSync(filePath, buildZip(zipEntries));
}
