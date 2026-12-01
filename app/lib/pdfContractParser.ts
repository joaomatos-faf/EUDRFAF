import type { ContractMetadata } from "./contractStore";

export interface ExtractedContractLot {
  lotNumber: string;
  finalClient?: string;
  region: string;
  producerHint?: string;
  farmHint?: string;
  traceability: string;
  packKg: number;
  bags: number;
  poRef?: string;
}

export interface ExtractedPdfContractData extends ContractMetadata {
  contractCode?: string;
  clientName?: string;
  lots: ExtractedContractLot[];
  rawTextLength: number;
  extractedFields: string[];
  extractionEngine: "pdfjs" | "fallback";
}

const KNOWN_COFFEE_REGIONS = [
  "ALTA MOGIANA",
  "SUL DE MINAS",
  "MATAS DE MINAS",
  "CERRADO MINEIRO",
  "CHAPADA DIAMANTINA",
  "MONTANHAS DO ESPIRITO SANTO",
  "MANTIQUEIRA DE MINAS",
  "MANTIQUEIRA",
  "MOGIANA",
  "CERRADO",
  "GARCA",
  "GARÇA",
  "NORTE PIONEIRO",
  "MEDIA MOGIANA",
  "MÉDIA MOGIANA",
  "RONDONIA",
  "RONDÔNIA",
  "BAHIA",
  "PARANA",
  "PARANÁ",
];

function normalizeAscii(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
}

function parseBrDateToIso(raw: string): string | undefined {
  const m = raw.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return undefined;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function parseNumberLocale(raw: string): number {
  const cleaned = raw.replace(/\s+/g, "");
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

function detectRegionFromTraceability(text: string): string {
  const norm = normalizeAscii(text);
  for (const reg of KNOWN_COFFEE_REGIONS) {
    if (norm.includes(normalizeAscii(reg))) {
      return normalizeAscii(reg);
    }
  }
  return "GERAL";
}

function extractProducerAndFarmHints(traceabilityLines: string[], detectedRegion: string): { producerHint?: string; farmHint?: string } {
  const ignoredTokens = new Set([
    "TBD",
    "RESERVE",
    "NATURAL",
    "WASHED",
    "HONEY",
    "PULPED NATURAL",
    "ANAEROBIC",
    "ANAEROBIC NATURAL",
    "ORGANIC",
    "SPECIALTY",
    "BLEND",
    "LOT",
    "LOTE",
    detectedRegion,
  ]);

  const candidates: string[] = [];
  for (const rawLine of traceabilityLines) {
    const line = rawLine.trim();
    if (!line || line.length < 3) continue;
    const upper = normalizeAscii(line);
    if (ignoredTokens.has(upper)) continue;
    // Ignora descrições puras de processo/peneira/variedade (ex: "Natural 14+", "Anaerobic natural 15+ Catucai 2SL")
    if (/\b(14\+|15\+|16\+|17\+|18\+|SCREEN|PENEIRA|CATUCAI|CATUAI|BOURBON|MUNDO NOVO|ARARA|ANAEROBIC|NATURAL|WASHED|CD|FERMENTED)\b/i.test(upper)) {
      continue;
    }
    candidates.push(line);
  }

  if (candidates.length === 0) return {};
  if (candidates.length === 1) {
    // Se for uma única palavra em maiúsculas (ex: CURUPIRA), pode ser fazenda ou lote/produtor
    const only = candidates[0];
    if (only === only.toUpperCase() && !only.includes(" ")) {
      return { farmHint: only, producerHint: only };
    }
    return { producerHint: only };
  }
  return {
    producerHint: candidates[0],
    farmHint: candidates[1],
  };
}

/**
 * Parser estruturado para contratos oficiais da FAF Coffees (layout Odoo/PDF e contratos genéricos).
 * Puro e testável em Node.js e Browser.
 */
export function parseFafContractText(rawText: string, fileName?: string): ExtractedPdfContractData {
  const normalized = rawText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  const lines = normalized
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const flatText = lines.join(" ");

  const result: ExtractedPdfContractData = {
    officialContractName: fileName,
    lots: [],
    rawTextLength: normalized.length,
    extractedFields: [],
    extractionEngine: "pdfjs",
  };

  if (!flatText) return result;

  // 1. Código do Contrato (ex: "Contract: FCC26-1328", "FAF-CA-2026-001")
  const contractMatch =
    normalized.match(/Contract\s*:\s*([A-Z0-9][A-Z0-9\-/]{3,28})/i) ||
    normalized.match(/(?:Contrato\s*(?:N[ºo°.]?)?|Contract\s*(?:No\.?|Number|#))\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{3,28})/i);
  if (contractMatch?.[1]) {
    result.contractCode = contractMatch[1].trim().toUpperCase();
    result.extractedFields.push("contractCode");
  }

  // 2. Buyer / Consignee (Cliente principal do contrato)
  const buyerIdx = lines.findIndex((l) => /^Buyer\s*:/i.test(l));
  if (buyerIdx >= 0) {
    const inline = lines[buyerIdx].replace(/^Buyer\s*:/i, "").trim();
    const buyerName = inline || lines[buyerIdx + 1] || "";
    if (buyerName && !/^(Consignee|Contract|FAF COFFEES)/i.test(buyerName)) {
      result.clientName = buyerName.trim();
      result.extractedFields.push("clientName");
    }
  }

  const consigneeIdx = lines.findIndex((l) => /^Consignee\s*:/i.test(l));
  if (consigneeIdx >= 0) {
    const inline = lines[consigneeIdx].replace(/^Consignee\s*:/i, "").trim();
    const consigneeName = inline || lines[consigneeIdx + 1] || "";
    if (consigneeName && !/^(Buyer|Contract|FAF COFFEES)/i.test(consigneeName)) {
      result.consignee = consigneeName.trim();
      if (!result.clientName) {
        result.clientName = consigneeName.trim();
        result.extractedFields.push("clientName");
      }
      result.extractedFields.push("consignee");
    }
  }

  // 3. Linha de cabeçalho do contrato: Contract Date | Planned Shipping Date | Incoterm | Port of Origin
  const headerIdx = lines.findIndex((l) => /Contract Date:/i.test(l) && /Incoterm:/i.test(l));
  if (headerIdx >= 0 && lines[headerIdx + 1]) {
    const valueLine = lines[headerIdx + 1];
    const dateMatches = valueLine.match(/\b\d{2}\/\d{2}\/\d{4}\b/g) || [];
    if (dateMatches[0]) {
      const iso = parseBrDateToIso(dateMatches[0]);
      if (iso) {
        result.contractDate = iso;
        result.extractedFields.push("contractDate");
      }
    }
    if (dateMatches[1]) {
      const isoShip = parseBrDateToIso(dateMatches[1]);
      if (isoShip) {
        result.shipmentDate = isoShip;
        result.extractedFields.push("shipmentDate");
      }
    }
    const incotermMatch = valueLine.match(/\b(FOB|CIF|CFR|EXW|FCA|CPT|CIP|DAP|DDP|FAS)\b/i);
    if (incotermMatch?.[1]) {
      result.incoterm = incotermMatch[1].toUpperCase();
      result.extractedFields.push("incoterm");
      // Porto de origem costuma vir logo após o Incoterm na mesma linha
      const afterIncoterm = valueLine.slice(valueLine.indexOf(incotermMatch[1]) + incotermMatch[1].length).trim();
      if (afterIncoterm && afterIncoterm.length <= 40) {
        result.portOfOrigin = afterIncoterm;
        result.extractedFields.push("portOfOrigin");
      }
    }
  } else {
    const incotermFallback = flatText.match(/\bIncoterm\s*:\s*(FOB|CIF|CFR|EXW|FCA|CPT|CIP|DAP|DDP|FAS)\b/i);
    if (incotermFallback?.[1]) {
      result.incoterm = incotermFallback[1].toUpperCase();
      result.extractedFields.push("incoterm");
    }
    const dateFallback = flatText.match(/Contract Date\s*:\s*(\d{2}\/\d{2}\/\d{4})/i);
    if (dateFallback?.[1]) {
      const iso = parseBrDateToIso(dateFallback[1]);
      if (iso) {
        result.contractDate = iso;
        result.extractedFields.push("contractDate");
      }
    }
  }

  // 4. Destination Port (Página 2: "Destination Port:\nHouston" ou inline)
  const destIdx = lines.findIndex((l) => /^Destination\s*(?:Port)?\s*:?$/i.test(l) || /^Destination\s+Port\s*:/i.test(l));
  if (destIdx >= 0) {
    let destVal = lines[destIdx].replace(/^Destination\s*(?:Port)?\s*:?\s*/i, "").trim();
    if (!destVal && lines[destIdx + 1]) {
      if (/^Port\s*:?$/i.test(lines[destIdx + 1]) && lines[destIdx + 2]) {
        destVal = lines[destIdx + 2].trim();
      } else {
        destVal = lines[destIdx + 1].trim();
      }
    }
    if (destVal && !/^(Conditions|Payment|Documents)/i.test(destVal)) {
      result.destinationPort = destVal.replace(/[.;]+$/, "").trim();
      result.extractedFields.push("destinationPort");
    }
  } else {
    const portMatch = flatText.match(/(?:Destination\s*Port|Port\s*of\s*Destination|Porto\s*de\s*Destino)\s*[:\-]\s*([A-Za-zÀ-ÿ0-9,\s\-]{2,40})/i);
    if (portMatch?.[1]) {
      result.destinationPort = portMatch[1].trim().replace(/[.;]+$/, "");
      result.extractedFields.push("destinationPort");
    }
  }

  // 5. Documents (Página 2)
  const docsMatch = normalized.match(/Documents\s+([^\n]+(?:\n(?!(?:Seller:|Buyer:|Payment))[^\n]+)?)/i);
  if (docsMatch?.[1]) {
    result.requiredDocuments = docsMatch[1].replace(/\s+/g, " ").trim();
    result.extractedFields.push("requiredDocuments");
  }

  // 6. Extração automática dos Lotes (linhas com FAF-XXXX na tabela do contrato)
  const lotCodeRegex = /\b(FAF-\d{3,6}[A-Z0-9\-]*)\b/g;
  const lotPositions: Array<{ code: string; start: number; end: number }> = [];
  let lotMatch: RegExpExecArray | null;
  while ((lotMatch = lotCodeRegex.exec(normalized)) !== null) {
    lotPositions.push({ code: lotMatch[1].toUpperCase(), start: lotMatch.index, end: lotMatch.index + lotMatch[0].length });
  }

  // Encontra o início da tabela de itens para captar Final Client antes do primeiro FAF-XXXX
  const amountHeaderMatch = normalized.match(/AMOUNT\s*\n/i);
  const tableStart = amountHeaderMatch ? (amountHeaderMatch.index || 0) + amountHeaderMatch[0].length : 0;
  const totalVolMatch = normalized.match(/Total\s*Vol\.?/i);
  const tableEnd = totalVolMatch?.index ?? normalized.length;

  let lastFinalClient = "";

  for (let i = 0; i < lotPositions.length; i++) {
    const curr = lotPositions[i];
    if (curr.start >= tableEnd) break;

    // Bloco anterior ao FAF Code (pode conter o Final Client desta linha)
    const prevBoundary = i === 0 ? tableStart : lotPositions[i - 1].end;
    const beforeBlock = normalized.slice(prevBoundary, curr.start);

    // Se houver preço ($X.XX) no bloco anterior, o Final Client desta linha começa logo após o último $X.XX da linha anterior
    let clientCandidate = beforeBlock;
    const lastPriceMatches = [...beforeBlock.matchAll(/\$[\d.,]+/g)];
    if (lastPriceMatches.length > 0) {
      const lastPrice = lastPriceMatches[lastPriceMatches.length - 1];
      clientCandidate = beforeBlock.slice((lastPrice.index || 0) + lastPrice[0].length);
    }
    const cleanClientCandidate = clientCandidate
      .replace(/\s+/g, " ")
      .replace(/^[\s\-|,]+|[\s\-|,]+$/g, "")
      .trim();
    if (cleanClientCandidate && cleanClientCandidate.length >= 2 && cleanClientCandidate.length <= 80 && !/^(Final Client|FAF|Code|PO Ref)/i.test(cleanClientCandidate)) {
      lastFinalClient = cleanClientCandidate;
    }

    // Bloco posterior ao FAF Code até o próximo FAF Code (ou Total Vol.)
    const nextBoundary = i + 1 < lotPositions.length ? Math.min(lotPositions[i + 1].start, tableEnd) : tableEnd;
    const afterBlock = normalized.slice(curr.end, nextBoundary);

    // Extrai Pack KGs (ex: "60 kg") e QTY (ex: "2.00")
    let packKg = 60;
    let bags = 0;
    const packQtyMatch = afterBlock.match(/(\d+(?:[.,]\d+)?)\s*kg\s+(\d+(?:[.,]\d+)?)/i);
    let traceRaw = afterBlock;
    if (packQtyMatch) {
      packKg = Math.round(parseNumberLocale(packQtyMatch[1])) || 60;
      bags = parseNumberLocale(packQtyMatch[2]);
      traceRaw = afterBlock.slice(0, packQtyMatch.index);
    } else {
      const packOnly = afterBlock.match(/(\d+(?:[.,]\d+)?)\s*kg\b/i);
      if (packOnly) {
        packKg = Math.round(parseNumberLocale(packOnly[1])) || 60;
        traceRaw = afterBlock.slice(0, packOnly.index);
      }
    }

    const traceLines = traceRaw
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !/^\$[\d.,]+/.test(l));
    const traceability = traceLines.join(" · ");
    const region = detectRegionFromTraceability(traceability);
    const { producerHint, farmHint } = extractProducerAndFarmHints(traceLines, region);

    result.lots.push({
      lotNumber: curr.code,
      finalClient: lastFinalClient || undefined,
      region,
      producerHint,
      farmHint,
      traceability,
      packKg,
      bags,
    });
  }

  if (result.lots.length > 0) {
    result.extractedFields.push("lots");
    if (lastFinalClient) {
      result.finalClient = lastFinalClient;
      result.extractedFields.push("finalClient");
    }
  }

  // 7. Total Vol. (Sacas) & Peso Líquido (kg)
  const totalVolValMatch = flatText.match(/Total\s*Vol\.?\s*[:\-]?\s*(\d[\d.,]*)/i);
  if (totalVolValMatch?.[1]) {
    const vol = parseNumberLocale(totalVolValMatch[1]);
    if (vol > 0) {
      result.totalBags = Math.round(vol);
      result.extractedFields.push("totalBags");
    }
  } else if (result.lots.length > 0) {
    const sumBags = result.lots.reduce((acc, l) => acc + (l.bags || 0), 0);
    if (sumBags > 0) {
      result.totalBags = Math.round(sumBags);
      result.extractedFields.push("totalBags");
    }
  } else {
    const bagsMatch = flatText.match(/(\d[\d.,]*)\s*(?:bags?|sacas?|sc\b)/i);
    if (bagsMatch?.[1]) {
      const bags = Math.round(parseNumberLocale(bagsMatch[1]));
      if (bags > 0 && bags < 100000) {
        result.totalBags = bags;
        result.extractedFields.push("totalBags");
      }
    }
  }

  const weightMatch = flatText.match(/(?:net\s*weight|peso\s*l[ií]quido)\s*[:\-]?\s*(\d[\d.,]*)\s*(?:kg|kgs)?/i);
  if (weightMatch?.[1]) {
    const kg = Math.round(parseNumberLocale(weightMatch[1]));
    if (kg > 0) {
      result.netWeightKg = kg;
      result.extractedFields.push("netWeightKg");
    }
  } else if (result.lots.length > 0) {
    const computedKg = Math.round(result.lots.reduce((acc, l) => acc + (l.bags || 0) * (l.packKg || 60), 0));
    if (computedKg > 0) {
      result.netWeightKg = computedKg;
      result.extractedFields.push("netWeightKg");
    }
  } else if (result.totalBags) {
    result.netWeightKg = result.totalBags * 60;
    result.extractedFields.push("netWeightKg");
  }

  // 8. Safra / Crop Year
  const harvestMatch =
    flatText.match(/(?:safra|crop(?:\s+year)?)\s*[:\-]?\s*(20\d{2}\s*[/\-]\s*(?:20)?\d{2})/i) ||
    flatText.match(/\b(202[4-9]\/202[5-9]|202[4-9]\/2[5-9])\b/);
  if (harvestMatch?.[1]) {
    result.harvestYear = harvestMatch[1].replace(/\s+/g, "");
    result.extractedFields.push("harvestYear");
  } else if (result.contractDate) {
    const yr = Number(result.contractDate.slice(0, 4));
    if (yr >= 2024 && yr <= 2035) {
      result.harvestYear = `${yr}/${yr + 1}`;
      result.extractedFields.push("harvestYear");
    }
  }

  // 9. NCM / HS Code & DDS Reference
  const ncmMatch = flatText.match(/\b(0901[.\s]?\d{2}(?:[.\s]?\d{2})?)\b/);
  if (ncmMatch?.[1]) {
    result.ncmCode = ncmMatch[1].replace(/\s+/g, ".");
    result.extractedFields.push("ncmCode");
  }

  const ddsMatch = flatText.match(/(?:dds|traces)\s*(?:ref(?:erence)?\.?|protocolo|no\.?)?\s*[:\-]?\s*([A-Z0-9]{10,28})/i);
  if (ddsMatch?.[1]) {
    result.ddsReferenceNumber = ddsMatch[1].trim().toUpperCase();
    result.extractedFields.push("ddsReferenceNumber");
  }

  return result;
}

/**
 * Extrai texto posicionado de todas as páginas de um PDF usando PDF.js (suporta CMap/UTF-16/Odoo/Word)
 */
async function extractPositionedTextWithPdfJs(buffer: ArrayBuffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  if (pdfjs.GlobalWorkerOptions) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }

  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;
  const pageTexts: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();

    // Agrupa itens de texto por linha (coordenada Y aproximada) e ordena por X (esquerda -> direita)
    const rows: Array<{ y: number; items: Array<{ x: number; str: string }> }> = [];
    for (const rawItem of content.items) {
      if (!("str" in rawItem) || !rawItem.str.trim()) continue;
      const transform = rawItem.transform as number[];
      const x = transform?.[4] ?? 0;
      const y = transform?.[5] ?? 0;

      let row = rows.find((r) => Math.abs(r.y - y) <= 4);
      if (!row) {
        row = { y, items: [] };
        rows.push(row);
      }
      row.items.push({ x, str: rawItem.str });
    }

    // Ordena linhas de cima para baixo (Y maior primeiro no sistema de coordenadas PDF)
    rows.sort((a, b) => b.y - a.y);
    const pageLines = rows.map((row) => {
      row.items.sort((a, b) => a.x - b.x);
      return row.items.map((it) => it.str).join(" ").replace(/\s+/g, " ").trim();
    });
    pageTexts.push(pageLines.join("\n"));
  }

  return pageTexts.join("\n\n");
}

/**
 * Fallback leve caso PDF.js não consiga abrir em ambiente restrito
 */
async function extractRawFallbackText(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer);
  const rawLatin1 = new TextDecoder("latin1").decode(bytes);
  const chunks: string[] = [];
  const parenRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = parenRegex.exec(rawLatin1)) !== null) {
    const cleaned = match[1]
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, " ")
      .replace(/\\\(/g, "(")
      .replace(/\\\)/g, ")")
      .replace(/\\\\/g, "\\");
    if (cleaned.trim()) chunks.push(cleaned);
  }
  return chunks.join("\n");
}

/**
 * Extrai metadados comerciais, EUDR e tabela de lotes de um PDF de contrato oficial da FAF Coffees.
 */
export async function extractContractMetadataFromPdf(file: File): Promise<ExtractedPdfContractData> {
  const buffer = await file.arrayBuffer();
  try {
    const text = await extractPositionedTextWithPdfJs(buffer);
    const parsed = parseFafContractText(text, file.name);
    parsed.extractionEngine = "pdfjs";
    return parsed;
  } catch {
    const fallbackText = await extractRawFallbackText(buffer);
    const parsed = parseFafContractText(fallbackText, file.name);
    parsed.extractionEngine = "fallback";
    return parsed;
  }
}
