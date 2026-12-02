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

export interface ClientMatchResult {
  matchedName: string;
  matchedCountry?: string;
  score: number;
  matchedFrom: string;
}

export interface ExtractedPdfContractData extends ContractMetadata {
  contractCode?: string;
  clientName?: string;
  matchedClient?: ClientMatchResult;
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

const CLIENT_STOPWORDS = new Set([
  "SAS",
  "SA",
  "SRL",
  "GMBH",
  "LTD",
  "LIMITED",
  "DOO",
  "CO",
  "INC",
  "LLC",
  "BV",
  "AB",
  "AG",
  "SPA",
  "COFFEE",
  "CAFE",
  "CAFES",
  "CAFFE",
  "ROASTERS",
  "ROASTERY",
  "ROAST",
  "COMPANY",
  "LAB",
  "DE",
  "DEL",
  "DU",
  "THE",
  "LES",
  "LE",
  "HAND",
  "ROASTED",
]);

function normalizeAscii(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
}

function normalizeClientTokens(name: string): string[] {
  return normalizeAscii(name)
    .replace(/[^A-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !CLIENT_STOPWORDS.has(t));
}

function normalizeClientFull(name: string): string {
  return normalizeAscii(name)
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

function stringSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 0;
  return 1 - levenshteinDistance(a, b) / maxLen;
}

/**
 * Compara os nomes extraídos do PDF (Buyer, Consignee, Final Client) com a lista interna de clientes
 * e retorna o cliente interno que melhor se aproxima (correspondência exata, por tokens ou fuzzy).
 */
export function findBestMatchingClient(
  candidates: Array<string | undefined>,
  internalClients: Array<{ name: string; country?: string }>,
  fullContractText = ""
): ClientMatchResult | null {
  const cleanCandidates = candidates
    .map((c) => (c || "").trim())
    .filter((c) => c.length >= 2);
  if (cleanCandidates.length === 0 || internalClients.length === 0) return null;

  const normContractText = normalizeAscii(fullContractText);
  let best: ClientMatchResult | null = null;

  for (const rawCandidate of cleanCandidates) {
    const candFull = normalizeClientFull(rawCandidate);
    const candTokens = normalizeClientTokens(rawCandidate);
    const candCore = candTokens.join(" ") || candFull;

    for (const client of internalClients) {
      const targetFull = normalizeClientFull(client.name);
      const targetTokens = normalizeClientTokens(client.name);
      const targetCore = targetTokens.join(" ") || targetFull;

      let score = 0;

      if (candFull === targetFull) {
        score = 1.0;
      } else if (candCore === targetCore && candCore.length >= 3) {
        score = 0.96;
      } else if (
        (candCore.length >= 4 && targetCore.includes(candCore)) ||
        (targetCore.length >= 4 && candCore.includes(targetCore))
      ) {
        const ratio = Math.min(candCore.length, targetCore.length) / Math.max(candCore.length, targetCore.length);
        score = 0.78 + ratio * 0.16;
      } else {
        // Similaridade por interseção de tokens + distância de Levenshtein por token
        let tokenHits = 0;
        for (const ct of candTokens) {
          let bestTokenSim = 0;
          for (const tt of targetTokens) {
            if (ct === tt) {
              bestTokenSim = 1;
              break;
            }
            const sim = stringSimilarity(ct, tt);
            if (sim > bestTokenSim) bestTokenSim = sim;
          }
          if (bestTokenSim >= 0.78) {
            tokenHits += bestTokenSim;
          }
        }
        const denom = Math.max(candTokens.length, targetTokens.length, 1);
        const tokenScore = tokenHits / denom;
        const fullSim = stringSimilarity(candCore, targetCore);
        score = Math.max(tokenScore * 0.92, fullSim * 0.9);
      }

      // Pequeno bônus de desempate se o país do cliente interno aparecer no texto do contrato (ex: Julius Meinl Austria vs Italy)
      if (score >= 0.55 && client.country && normContractText) {
        const normCountry = normalizeAscii(client.country);
        const countryAliases: Record<string, string[]> = {
          AUSTRIA: ["AUSTRIA", "WIEN", "VIENNA"],
          ITALIA: ["ITALIA", "ITALY", "MILANO", "GENOVA", "TRIESTE"],
          FRANCA: ["FRANCA", "FRANCE", "PARIS", "BORDEAUX", "LE HAVRE"],
          ALEMANHA: ["ALEMANHA", "GERMANY", "BERLIN", "HAMBURG"],
          SUECIA: ["SUECIA", "SWEDEN", "STOCKHOLM", "GOTHENBURG"],
          SUICA: ["SUICA", "SWITZERLAND", "GENEVA", "ZURICH"],
          "REINO UNIDO": ["UK", "UNITED KINGDOM", "LONDON", "ENGLAND"],
          IRLANDA: ["IRELAND", "DUBLIN"],
          PORTUGAL: ["PORTUGAL", "LISBOA", "LISBON", "PORTO"],
        };
        const aliases = countryAliases[normCountry] || [normCountry];
        if (aliases.some((alias) => normContractText.includes(alias))) {
          score = Math.min(1.0, score + 0.04);
        }
      }

      if (score >= 0.6 && (!best || score > best.score)) {
        best = {
          matchedName: client.name,
          matchedCountry: client.country,
          score: Number(score.toFixed(3)),
          matchedFrom: rawCandidate,
        };
      }
    }
  }

  return best;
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

function extractProducerAndFarmHints(
  traceabilityLines: string[],
  detectedRegion: string
): { producerHint?: string; farmHint?: string } {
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
    if (
      /\b(14\+|15\+|16\+|17\+|18\+|SCREEN|PENEIRA|CATUCAI|CATUAI|BOURBON|MUNDO NOVO|ARARA|ANAEROBIC|NATURAL|WASHED|CD|FERMENTED)\b/i.test(
        upper
      )
    ) {
      continue;
    }
    candidates.push(line);
  }

  if (candidates.length === 0) return {};
  if (candidates.length === 1) {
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
 * Parser estruturado para contratos oficiais da FAF Coffees (layout Odoo/PDF lado a lado ou empilhado).
 * Aceita lista interna opcional de clientes para selecionar automaticamente a melhor correspondência.
 */
export function parseFafContractText(
  rawText: string,
  fileName?: string,
  internalClients?: Array<{ name: string; country?: string }>
): ExtractedPdfContractData {
  const normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
  const flatText = lines.join(" ").replace(/\s*\|\s*/g, " ");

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
    normalized.match(
      /(?:Contrato\s*(?:N[ºo°.]?)?|Contract\s*(?:No\.?|Number|#))\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-/]{3,28})/i
    );
  if (contractMatch?.[1]) {
    result.contractCode = contractMatch[1].trim().toUpperCase();
    result.extractedFields.push("contractCode");
  }

  // 2. Buyer / Consignee (suporta layout lado a lado "Consignee: | Buyer:" do PDF.js E layout empilhado)
  const sideBySideIdx = lines.findIndex((l) => /Consignee\s*:/i.test(l) && /Buyer\s*:/i.test(l));
  if (sideBySideIdx >= 0 && lines[sideBySideIdx + 1]) {
    const nextLine = lines[sideBySideIdx + 1];
    if (nextLine.includes("|")) {
      const [leftCol, rightCol] = nextLine.split("|").map((s) => s.trim());
      if (leftCol) {
        result.consignee = leftCol;
        result.extractedFields.push("consignee");
      }
      if (rightCol) {
        result.clientName = rightCol;
        result.extractedFields.push("clientName");
      } else if (leftCol) {
        result.clientName = leftCol;
        result.extractedFields.push("clientName");
      }
    } else {
      // Se não houve separador "|", tenta detectar nome duplicado (ex: "1000 Faces 1000 Faces")
      const words = nextLine.split(" ");
      const half = Math.floor(words.length / 2);
      const firstHalf = words.slice(0, half).join(" ");
      const secondHalf = words.slice(half).join(" ");
      const resolved = words.length >= 2 && firstHalf.toLowerCase() === secondHalf.toLowerCase() ? firstHalf : nextLine;
      result.consignee = resolved;
      result.clientName = resolved;
      result.extractedFields.push("consignee", "clientName");
    }
  } else {
    const buyerIdx = lines.findIndex((l) => /^Buyer\s*:/i.test(l));
    if (buyerIdx >= 0) {
      const inline = lines[buyerIdx].replace(/^Buyer\s*:/i, "").replace(/\|/g, "").trim();
      const buyerName = inline || (lines[buyerIdx + 1] || "").split("|")[0].trim();
      if (buyerName && !/^(Consignee|Contract|FAF COFFEES)/i.test(buyerName)) {
        result.clientName = buyerName;
        result.extractedFields.push("clientName");
      }
    }

    const consigneeIdx = lines.findIndex((l) => /^Consignee\s*:/i.test(l));
    if (consigneeIdx >= 0) {
      const inline = lines[consigneeIdx].replace(/^Consignee\s*:/i, "").replace(/\|/g, "").trim();
      const consigneeName = inline || (lines[consigneeIdx + 1] || "").split("|")[0].trim();
      if (consigneeName && !/^(Buyer|Contract|FAF COFFEES)/i.test(consigneeName)) {
        result.consignee = consigneeName;
        if (!result.clientName) {
          result.clientName = consigneeName;
          result.extractedFields.push("clientName");
        }
        result.extractedFields.push("consignee");
      }
    }
  }

  // 3. Linha de cabeçalho do contrato: Contract Date | Planned Shipping Date | Incoterm | Port of Origin
  const headerIdx = lines.findIndex((l) => /Contract\s+Date\s*:/i.test(l) && /Incoterm\s*:/i.test(l));
  if (headerIdx >= 0 && lines[headerIdx + 1]) {
    const valueLine = lines[headerIdx + 1].replace(/\s*\|\s*/g, " ");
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
      const incotermPos = valueLine.toUpperCase().indexOf(incotermMatch[1].toUpperCase());
      const afterIncoterm = valueLine
        .slice(incotermPos + incotermMatch[1].length)
        .trim();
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
    const dateFallback = flatText.match(/Contract\s+Date\s*:\s*(\d{2}\/\d{2}\/\d{4})/i);
    if (dateFallback?.[1]) {
      const iso = parseBrDateToIso(dateFallback[1]);
      if (iso) {
        result.contractDate = iso;
        result.extractedFields.push("contractDate");
      }
    }
    const originFallback = flatText.match(/Port\s*of\s*Origin\s*:\s*([A-Za-zÀ-ÿ\s\-]{2,35})/i);
    if (originFallback?.[1]) {
      result.portOfOrigin = originFallback[1].trim();
      result.extractedFields.push("portOfOrigin");
    }
  }

  // 4. Destination Port (suporta "Destination | Houston\nPort:" do PDF.js E "Destination Port:\nHouston")
  const destIdx = lines.findIndex(
    (l) => /^Destination\b/i.test(l) && (/Port/i.test(l) || (lines[lines.indexOf(l) + 1] && /^Port\s*:?/i.test(lines[lines.indexOf(l) + 1])) || l.includes("|"))
  );
  if (destIdx >= 0) {
    const destLine = lines[destIdx];
    let destVal = "";
    if (destLine.includes("|")) {
      destVal = destLine.split("|").slice(1).join(" ").trim();
    } else {
      destVal = destLine.replace(/^Destination\s*(?:Port)?\s*:?\s*/i, "").trim();
    }
    if (!destVal && lines[destIdx + 1]) {
      if (/^Port\s*:?$/i.test(lines[destIdx + 1]) && lines[destIdx + 2]) {
        destVal = lines[destIdx + 2].replace(/\|/g, "").trim();
      } else {
        destVal = lines[destIdx + 1].replace(/^Port\s*:?\s*/i, "").replace(/\|/g, "").trim();
      }
    }
    if (destVal && !/^(Conditions|Payment|Documents)/i.test(destVal)) {
      result.destinationPort = destVal.replace(/[.;]+$/, "").trim();
      result.extractedFields.push("destinationPort");
    }
  } else {
    const portMatch = flatText.match(
      /(?:Destination\s*Port|Port\s*of\s*Destination|Porto\s*de\s*Destino)\s*[:\-]\s*([A-Za-zÀ-ÿ0-9,\s\-]{2,40})/i
    );
    if (portMatch?.[1]) {
      result.destinationPort = portMatch[1].trim().replace(/[.;]+$/, "");
      result.extractedFields.push("destinationPort");
    }
  }

  // 5. Documents (Página 2)
  const docsMatch = normalized.match(/Documents\s*(?:\|\s*)?([^\n]+(?:\n(?!(?:Seller:|Buyer:|Payment))[^\n]+)?)/i);
  if (docsMatch?.[1]) {
    result.requiredDocuments = docsMatch[1].replace(/\s*\|\s*/g, " ").replace(/\s+/g, " ").trim();
    result.extractedFields.push("requiredDocuments");
  }

  // 6. Extração automática dos Lotes (linhas com FAF-XXXX na tabela do contrato)
  const cleanedForLots = normalized.replace(/\s*\|\s*/g, " ");
  const lotCodeRegex = /\b(FAF-\d{3,6}[A-Z0-9\-]*)\b/g;
  const lotPositions: Array<{ code: string; start: number; end: number }> = [];
  let lotMatch: RegExpExecArray | null;
  while ((lotMatch = lotCodeRegex.exec(cleanedForLots)) !== null) {
    lotPositions.push({ code: lotMatch[1].toUpperCase(), start: lotMatch.index, end: lotMatch.index + lotMatch[0].length });
  }

  const amountHeaderMatch = cleanedForLots.match(/AMOUNT\s*\n/i);
  const tableStart = amountHeaderMatch ? (amountHeaderMatch.index || 0) + amountHeaderMatch[0].length : 0;
  const totalVolMatch = cleanedForLots.match(/Total\s*Vol\.?/i);
  const tableEnd = totalVolMatch?.index ?? cleanedForLots.length;

  let lastFinalClient = "";

  for (let i = 0; i < lotPositions.length; i++) {
    const curr = lotPositions[i];
    if (curr.start >= tableEnd) break;

    const prevBoundary = i === 0 ? tableStart : lotPositions[i - 1].end;
    const beforeBlock = cleanedForLots.slice(prevBoundary, curr.start);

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
    if (
      cleanClientCandidate &&
      cleanClientCandidate.length >= 2 &&
      cleanClientCandidate.length <= 80 &&
      !/^(Final Client|FAF|Code|PO Ref)/i.test(cleanClientCandidate)
    ) {
      lastFinalClient = cleanClientCandidate;
    }

    const nextBoundary = i + 1 < lotPositions.length ? Math.min(lotPositions[i + 1].start, tableEnd) : tableEnd;
    const afterBlock = cleanedForLots.slice(curr.end, nextBoundary);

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
    const mo = Number(result.contractDate.slice(5, 7));
    if (yr >= 2024 && yr <= 2035) {
      // Safra cafeeira brasileira inicia em maio/junho: jan-abr pertence à safra (yr-1)/yr
      result.harvestYear = mo >= 1 && mo <= 4 ? `${yr - 1}/${yr}` : `${yr}/${yr + 1}`;
      result.extractedFields.push("harvestYear");
    }
  } else if (result.contractCode) {
    const codeYearMatch = result.contractCode.match(/FCC(\d{2})-/i);
    if (codeYearMatch?.[1]) {
      const yr = 2000 + Number(codeYearMatch[1]);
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

  // 10. Correspondência inteligente com a lista interna de clientes (Buyer > Consignee > Final Client)
  if (internalClients && internalClients.length > 0) {
    const matched = findBestMatchingClient(
      [result.clientName, result.consignee, result.finalClient],
      internalClients,
      flatText
    );
    if (matched) {
      result.matchedClient = matched;
      result.clientName = matched.matchedName;
      if (!result.extractedFields.includes("clientName")) {
        result.extractedFields.push("clientName");
      }
    }
  }

  // 11. Se não houver cliente final explícito no contrato, considerar o mesmo do importador
  if (!result.finalClient && result.clientName) {
    result.finalClient = result.clientName;
    if (!result.extractedFields.includes("finalClient")) {
      result.extractedFields.push("finalClient");
    }
  }

  return result;
}

/**
 * Extrai texto posicionado de todas as páginas de um PDF usando PDF.js,
 * preservando colunas separadas por " | " quando há grande espaçamento horizontal.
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

    const rows: Array<{ y: number; items: Array<{ x: number; w: number; str: string }> }> = [];
    for (const rawItem of content.items) {
      if (!("str" in rawItem) || !rawItem.str.trim()) continue;
      const transform = rawItem.transform as number[];
      const x = transform?.[4] ?? 0;
      const y = transform?.[5] ?? 0;
      const w = "width" in rawItem && typeof rawItem.width === "number" ? rawItem.width : 0;

      let row = rows.find((r) => Math.abs(r.y - y) <= 4);
      if (!row) {
        row = { y, items: [] };
        rows.push(row);
      }
      row.items.push({ x, w, str: rawItem.str });
    }

    rows.sort((a, b) => b.y - a.y);
    const pageLines = rows.map((row) => {
      row.items.sort((a, b) => a.x - b.x);
      let lineStr = "";
      for (let idx = 0; idx < row.items.length; idx++) {
        const it = row.items[idx];
        if (idx > 0) {
          const prev = row.items[idx - 1];
          const gap = it.x - (prev.x + prev.w);
          const isClosingPunct = /^[:;,.]$/.test(it.str.trim());
          if (gap > 38) {
            lineStr += " | ";
          } else if (!isClosingPunct || gap > 12) {
            lineStr += " ";
          }
        }
        lineStr += it.str;
      }
      return lineStr.replace(/[ \t]+/g, " ").trim();
    });
    pageTexts.push(pageLines.join("\n"));
  }

  return pageTexts.join("\n\n");
}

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
 * Extrai metadados comerciais, EUDR, tabela de lotes e faz correspondência automática
 * com a lista interna de clientes a partir de um PDF de contrato oficial da FAF Coffees.
 */
export async function extractContractMetadataFromPdf(
  file: File,
  internalClients?: Array<{ name: string; country?: string }>
): Promise<ExtractedPdfContractData> {
  const buffer = await file.arrayBuffer();
  try {
    const text = await extractPositionedTextWithPdfJs(buffer);
    const parsed = parseFafContractText(text, file.name, internalClients);
    parsed.extractionEngine = "pdfjs";
    return parsed;
  } catch {
    const fallbackText = await extractRawFallbackText(buffer);
    const parsed = parseFafContractText(fallbackText, file.name, internalClients);
    parsed.extractionEngine = "fallback";
    return parsed;
  }
}
