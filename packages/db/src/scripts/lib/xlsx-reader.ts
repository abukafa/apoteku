import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

export interface ParsedSheet {
  name: string;
  rows: Array<{ rowNum: number; cells: Record<string, string> }>;
}

/**
 * Lightweight zero-dependency ZIP entry extractor using Node/Bun built-in zlib.
 */
function readZipEntries(filePath: string): Map<string, Buffer> {
  const buf = readFileSync(filePath);
  const entries = new Map<string, Buffer>();

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from end
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error(`Invalid XLSX/ZIP file: EOCD signature not found in ${filePath}`);
  }

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  let cdOffset = buf.readUInt32LE(eocdOffset + 16);

  for (let i = 0; i < totalEntries; i++) {
    if (buf.readUInt32LE(cdOffset) !== 0x02014b50) break;

    const method = buf.readUInt16LE(cdOffset + 10);
    const compressedSize = buf.readUInt32LE(cdOffset + 20);
    const nameLen = buf.readUInt16LE(cdOffset + 28);
    const extraLen = buf.readUInt16LE(cdOffset + 30);
    const commentLen = buf.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = buf.readUInt32LE(cdOffset + 42);

    const name = buf.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString("utf-8");

    // Read local file header to find exact data start
    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawData = buf.subarray(dataStart, dataStart + compressedSize);

    if (method === 0) {
      entries.set(name, Buffer.from(rawData));
    } else if (method === 8) {
      entries.set(name, inflateRawSync(rawData));
    }

    cdOffset += 46 + nameLen + extraLen + commentLen;
  }

  return entries;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function parseSharedStrings(xml: string): string[] {
  const result: string[] = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
  let siMatch: RegExpExecArray | null;

  while ((siMatch = siRegex.exec(xml)) !== null) {
    let combined = "";
    let tMatch: RegExpExecArray | null;
    tRegex.lastIndex = 0;
    while ((tMatch = tRegex.exec(siMatch[1])) !== null) {
      combined += decodeXmlEntities(tMatch[1]);
    }
    result.push(combined);
  }
  return result;
}

function parseSheetXml(xml: string, sharedStrings: string[]): ParsedSheet["rows"] {
  const rows: ParsedSheet["rows"] = [];
  const rowRegex = /<row\b([^>]*)>([\s\S]*?)<\/row>/g;
  const cellRegex = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;

  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRegex.exec(xml)) !== null) {
    const rowAttrs = rowMatch[1];
    const rowBody = rowMatch[2];
    const rNumMatch = /\br="(\d+)"/.exec(rowAttrs);
    const rowNum = rNumMatch ? Number(rNumMatch[1]) : rows.length + 1;

    const cells: Record<string, string> = {};
    cellRegex.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRegex.exec(rowBody)) !== null) {
      const cAttrs = cellMatch[1];
      const cBody = cellMatch[2] || "";
      if (!cBody) continue;

      const refMatch = /\br="([A-Z]+)\d+"/.exec(cAttrs);
      if (!refMatch) continue;
      const col = refMatch[1];

      const typeMatch = /\bt="([^"]+)"/.exec(cAttrs);
      const cellType = typeMatch ? typeMatch[1] : "";

      let value = "";
      if (cellType === "inlineStr") {
        const tMatch = /<t\b[^>]*>([\s\S]*?)<\/t>/.exec(cBody);
        if (tMatch) value = decodeXmlEntities(tMatch[1]);
      } else {
        const vMatch = /<v>([\s\S]*?)<\/v>/.exec(cBody);
        if (vMatch) {
          const raw = vMatch[1];
          if (cellType === "s") {
            value = sharedStrings[Number(raw)] ?? "";
          } else {
            value = decodeXmlEntities(raw);
          }
        }
      }

      const trimmed = value.trim();
      if (trimmed !== "") {
        cells[col] = trimmed;
      }
    }

    if (Object.keys(cells).length > 0) {
      rows.push({ rowNum, cells });
    }
  }
  return rows;
}

export function readXlsxWorkbook(filePath: string): ParsedSheet[] {
  const entries = readZipEntries(filePath);

  const wbBuf = entries.get("xl/workbook.xml");
  const relsBuf = entries.get("xl/_rels/workbook.xml.rels");
  if (!wbBuf || !relsBuf) {
    throw new Error("Invalid XLSX structure: missing workbook.xml or relationships");
  }

  const relMap = new Map<string, string>();
  const relsXml = relsBuf.toString("utf-8");
  const relRegex = /<Relationship\b[^>]*>/g;
  let relMatch: RegExpExecArray | null;
  while ((relMatch = relRegex.exec(relsXml)) !== null) {
    const tag = relMatch[0];
    const id = /\bId="([^"]+)"/.exec(tag)?.[1];
    const target = /\bTarget="([^"]+)"/.exec(tag)?.[1];
    if (id && target) relMap.set(id, target);
  }

  const ssBuf = entries.get("xl/sharedStrings.xml");
  const sharedStrings = ssBuf ? parseSharedStrings(ssBuf.toString("utf-8")) : [];

  const wbXml = wbBuf.toString("utf-8");
  const sheetRegex = /<sheet\b[^>]*>/g;
  const sheets: ParsedSheet[] = [];

  let sMatch: RegExpExecArray | null;
  while ((sMatch = sheetRegex.exec(wbXml)) !== null) {
    const tag = sMatch[0];
    const name = decodeXmlEntities(/\bname="([^"]+)"/.exec(tag)?.[1] || "");
    const rId = /\br:id="([^"]+)"/.exec(tag)?.[1] || "";
    const target = relMap.get(rId);
    if (!name || !target) continue;

    const entryPath = target.startsWith("xl/") ? target : `xl/${target.replace(/^\/+/, "")}`;
    const sheetBuf = entries.get(entryPath);
    if (!sheetBuf) continue;

    sheets.push({
      name,
      rows: parseSheetXml(sheetBuf.toString("utf-8"), sharedStrings)
    });
  }

  return sheets;
}
