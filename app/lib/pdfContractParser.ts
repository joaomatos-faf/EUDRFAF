import type { ContractMetadata } from "./contractStore";

export interface ExtractedPdfContractData extends ContractMetadata {
  contractCode?: string;
  rawTextLength: number;
  extractedFields: string[];
}

function decodePdfLiteralStrings(content: string): string {
  const chunks: string[] = [];
  const parenRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = parenRegex.exec(content)) !== null) {
    const cleaned = match[1]
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, " ")
      .replace(/\\t/g, " ")
      .replace(/\\\(/g, "(")
      .replace(/\\\)/g, ")")
      .replace(/\\\\/g, "\\");
    if (cleaned.trim()) {
      chunks.push(cleaned);
    }
  }
  return chunks.join(" ");
}

async function tryInflateStream(bytes: Uint8Array): Promise<string> {
  if (typeof DecompressionStream === "undefined") return "";
  try {
    const ds = new DecompressionStream("deflate");
    const writer = ds.writable.getWriter();
    writer.write(new Uint8Array(bytes)).catch(() => {});
    writer.close().catch(() => {});
    const response = new Response(ds.readable);
    const buffer = await response.arrayBuffer();
    return new TextDecoder("latin1").decode(buffer);
  } catch {
    return "";
  }
}

async function extractTextFromPdfBuffer(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const rawLatin1 = new TextDecoder("latin1").decode(bytes);
  const textParts: string[] = [];

  // 1. Extrai texto direto de operadores não comprimidos
  const directText = decodePdfLiteralStrings(rawLatin1);
  if (directText.trim()) {
    textParts.push(directText);
  }

  // 2. Descomprime streams FlateDecode (padrão da maioria dos PDFs gerados por ERP/Word/Odoo)
  const streamMarker = "stream";
  const endMarker = "endstream";
  let cursor = 0;
  let streamsProcessed = 0;

  while (cursor < rawLatin1.length && streamsProcessed < 40) {
    const startIdx = rawLatin1.indexOf(streamMarker, cursor);
    if (startIdx === -1) break;
    let dataStart = startIdx + streamMarker.length;
    if (rawLatin1[dataStart] === "\r" && rawLatin1[dataStart + 1] === "\n") {
      dataStart += 2;
    } else if (rawLatin1[dataStart] === "\n" || rawLatin1[dataStart] === "\r") {
      dataStart += 1;
    }

    const endIdx = rawLatin1.indexOf(endMarker, dataStart);
    if (endIdx === -1) break;

    const slice = bytes.subarray(dataStart, endIdx);
    // Zlib header normalmente começa com 0x78
    if (slice.length > 8 && slice.length < 2_000_000 && slice[0] === 0x78) {
      const inflated = await tryInflateStream(slice);
      if (inflated) {
        const extracted = decodePdfLiteralStrings(inflated);
        if (extracted.trim()) {
          textParts.push(extracted);
        }
      }
      streamsProcessed++;
    }
    cursor = endIdx + endMarker.length;
  }

  return textParts.join("\n").replace(/\s+/g, " ").trim();
}

function parseNumberLocale(raw: string): number {
  const cleaned = raw.replace(/\s+/g, "");
  // Ex: 19.200,00 ou 19,200.00
  if (cleaned.includes(".") && cleaned.includes(",")) {
    const lastDot = cleaned.lastIndexOf(".");
    const lastComma = cleaned.lastIndexOf(",");
    if (lastComma > lastDot) {
      return Number(cleaned.replace(/\./g, "").replace(",", ".")) || 0;
    }
    return Number(cleaned.replace(/,/g, "")) || 0;
  }
  if (cleaned.includes(",")) {
    const parts = cleaned.split(",");
    if (parts[1] && parts[1].length === 3) {
      return Number(cleaned.replace(/,/g, "")) || 0;
    }
    return Number(cleaned.replace(",", ".")) || 0;
  }
  if (cleaned.includes(".")) {
    const parts = cleaned.split(".");
    if (parts[1] && parts[1].length === 3) {
      return Number(cleaned.replace(/\./g, "")) || 0;
    }
  }
  return Number(cleaned) || 0;
}

/**
 * Extrai metadados comerciais e regulatórios EUDR de um arquivo PDF de contrato oficial.
 */
export async function extractContractMetadataFromPdf(file: File): Promise<ExtractedPdfContractData> {
  const buffer = await file.arrayBuffer();
  const text = await extractTextFromPdfBuffer(buffer);
  const result: ExtractedPdfContractData = {
    officialContractName: file.name,
    rawTextLength: text.length,
    extractedFields: [],
  };

  if (!text) return result;

  // Código do contrato (ex: FAF-CA-2026-001, 2026-C001, Contract No. XXX)
  const contractMatch =
    text.match(/\b(FAF-[A-Z0-9-]{4,24})\b/i) ||
    text.match(/(?:contract\s*(?:no\.?|number|#)?|contrato\s*(?:n[ºo°.]?)?)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{3,24})/i);
  if (contractMatch?.[1]) {
    result.contractCode = contractMatch[1].trim().toUpperCase();
    result.extractedFields.push("contractCode");
  }

  // Safra (ex: 2025/2026, 2025/26)
  const harvestMatch = text.match(/(?:safra|crop(?:\s+year)?)\s*[:\-]?\s*(20\d{2}\s*[/\-]\s*(?:20)?\d{2})/i)
    || text.match(/\b(202[4-9]\/202[5-9]|202[4-9]\/2[5-9])\b/);
  if (harvestMatch?.[1]) {
    result.harvestYear = harvestMatch[1].replace(/\s+/g, "");
    result.extractedFields.push("harvestYear");
  }

  // Quantidade de sacas
  const bagsMatch = text.match(/(\d[\d.,]*)\s*(?:bags?|sacas?|sc\b)/i);
  if (bagsMatch?.[1]) {
    const bags = Math.round(parseNumberLocale(bagsMatch[1]));
    if (bags > 0 && bags < 100000) {
      result.totalBags = bags;
      result.extractedFields.push("totalBags");
    }
  }

  // Peso líquido (kg)
  const weightMatch =
    text.match(/(?:net\s*weight|peso\s*l[ií]quido)\s*[:\-]?\s*(\d[\d.,]*)\s*(?:kg|kgs)?/i) ||
    text.match(/(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?)\s*kg\b/i);
  if (weightMatch?.[1]) {
    const kg = Math.round(parseNumberLocale(weightMatch[1]));
    if (kg > 0) {
      result.netWeightKg = kg;
      result.extractedFields.push("netWeightKg");
    }
  } else if (result.totalBags) {
    result.netWeightKg = result.totalBags * 60;
    result.extractedFields.push("netWeightKg");
  }

  // Código NCM / HS (café: 0901...)
  const ncmMatch = text.match(/\b(0901[.\s]?\d{2}(?:[.\s]?\d{2})?)\b/);
  if (ncmMatch?.[1]) {
    result.ncmCode = ncmMatch[1].replace(/\s+/g, ".");
    result.extractedFields.push("ncmCode");
  }

  // Porto de destino
  const portMatch = text.match(/(?:port\s*of\s*destination|destination\s*port|porto\s*de\s*destino|destino)\s*[:\-]\s*([A-Za-zÀ-ÿ0-9,\s\-]{3,45})/i);
  if (portMatch?.[1]) {
    result.destinationPort = portMatch[1].trim().replace(/[.;]+$/, "");
    result.extractedFields.push("destinationPort");
  }

  // Protocolo DDS TRACES NT
  const ddsMatch = text.match(/(?:dds|traces)\s*(?:ref(?:erence)?\.?|protocolo|no\.?)?\s*[:\-]?\s*([A-Z0-9]{10,28})/i);
  if (ddsMatch?.[1]) {
    result.ddsReferenceNumber = ddsMatch[1].trim().toUpperCase();
    result.extractedFields.push("ddsReferenceNumber");
  }

  return result;
}
