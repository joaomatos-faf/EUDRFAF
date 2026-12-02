import test from "node:test";
import assert from "node:assert/strict";
import {
  parseFafContractText,
  findBestMatchingClient,
} from "../app/lib/pdfContractParser.ts";
import { INITIAL_EUROPEAN_CLIENTS } from "../app/lib/clientsStore.ts";

const SAMPLE_FAF_CONTRACT_TEXT = `
FAF COFFEES - EXPORTACAO, ASSESSORIA, EMPREENDIMENTOS E PARTICIPACOES LTDA
Consignee:
1000 Faces
N Thomas St, 510, -
Athens
Exterior, Georgia, 30601
Estados Unidos
Buyer:
1000 Faces
N Thomas St, 510, -
Athens
Exterior, Georgia, 30601
Estados Unidos
Contract: FCC26-1328
Contract Date: Planned Shipping Date: Incoterm: Port of Origin:
23/11/2026 FOB Santos
Final Client FAF Code PO Ref. Traceability Marks Pack KGs QTY ICO Price (USD/lb) AMOUNT
MERON Roastery & Coffee Lab
FAF-7880 MOGIANA
RESERVE
Mateus Jacon
Anaerobic natural 15+ Catucai 2SL
60 kg 2.00 $0.01 $2.65
MERON Roastery & Coffee Lab
FAF-7981 TBD
CURUPIRA
Natural 14+
60 kg 1.00 $0.01 $1.32
Total Vol. 3.00
Contract Total $3.97
Destination Port:
Houston
Documents Invoice, BL, ICO, Weight, Packing List, Certificate of Origin, Phytosanitary Certificate/Condition (if required)
`;

test("parseFafContractText extrai contrato, cliente, rotas, volumes e lotes do PDF oficial FAF", () => {
  const parsed = parseFafContractText(SAMPLE_FAF_CONTRACT_TEXT, "FCC26-1328.pdf");

  assert.equal(parsed.contractCode, "FCC26-1328");
  assert.equal(parsed.clientName, "1000 Faces");
  assert.equal(parsed.consignee, "1000 Faces");
  assert.equal(parsed.finalClient, "MERON Roastery & Coffee Lab");
  assert.equal(parsed.contractDate, "2026-11-23");
  assert.equal(parsed.incoterm, "FOB");
  assert.equal(parsed.portOfOrigin, "Santos");
  assert.equal(parsed.destinationPort, "Houston");
  assert.equal(parsed.totalBags, 3);
  assert.equal(parsed.netWeightKg, 180);
  assert.match(parsed.requiredDocuments || "", /Invoice, BL, ICO/i);

  assert.equal(parsed.lots.length, 2);

  assert.equal(parsed.lots[0].lotNumber, "FAF-7880");
  assert.equal(parsed.lots[0].region, "MOGIANA");
  assert.equal(parsed.lots[0].producerHint, "Mateus Jacon");
  assert.equal(parsed.lots[0].packKg, 60);
  assert.equal(parsed.lots[0].bags, 2);
  assert.equal(parsed.lots[0].finalClient, "MERON Roastery & Coffee Lab");

  assert.equal(parsed.lots[1].lotNumber, "FAF-7981");
  assert.equal(parsed.lots[1].region, "GERAL");
  assert.equal(parsed.lots[1].farmHint, "CURUPIRA");
  assert.equal(parsed.lots[1].packKg, 60);
  assert.equal(parsed.lots[1].bags, 1);
  assert.equal(parsed.harvestYear, "2026/2027");
});

const SIDE_BY_SIDE_PDFJS_CONTRACT_TEXT = `
FAF COFFEES - EXPORTACAO, ASSESSORIA, EMPREENDIMENTOS E PARTICIPACOES LTDA
Consignee: | Buyer:
BELCO | BELCO S.A.S.
Quai de Bacalan | Quai de Bacalan
Bordeaux | Bordeaux
France | France
Contract: FCC26-1499
Contract Date: | Planned Shipping Date: | Incoterm: | Port of Origin:
15/03/2026 | 20/04/2026 | FOB | Santos
Final Client | FAF Code | PO Ref. | Traceability | Marks | Pack KGs | QTY | ICO | Price (USD/lb) | AMOUNT
MERON Roastery & Coffee Lab
FAF-8120 | PO-99 | MOGIANA | RESERVE | Mateus Jacon | Anaerobic natural 15+ | 60 kg | 10.00 | $2.50 | $3306.93
Total Vol. | 10.00
Destination | Le Havre
Port:
Documents | Invoice, BL, ICO, Weight, Packing List, Certificate of Origin
`;

test("parseFafContractText suporta layout lado a lado do PDF.js e associa cliente interno mais próximo", () => {
  const parsed = parseFafContractText(
    SIDE_BY_SIDE_PDFJS_CONTRACT_TEXT,
    "FAFCoffees_Sale_Contract_-_FCC26-1499.pdf",
    INITIAL_EUROPEAN_CLIENTS
  );

  assert.equal(parsed.contractCode, "FCC26-1499");
  assert.equal(parsed.clientName, "Belco Sas");
  assert.equal(parsed.matchedClient?.matchedName, "Belco Sas");
  assert.equal(parsed.contractDate, "2026-03-15");
  assert.equal(parsed.shipmentDate, "2026-04-20");
  assert.equal(parsed.incoterm, "FOB");
  assert.equal(parsed.portOfOrigin, "Santos");
  assert.equal(parsed.destinationPort, "Le Havre");
  assert.equal(parsed.harvestYear, "2025/2026");
  assert.equal(parsed.totalBags, 10);
  assert.equal(parsed.netWeightKg, 600);
  assert.match(parsed.requiredDocuments || "", /Invoice, BL, ICO/i);
  assert.equal(parsed.lots.length, 1);
  assert.equal(parsed.lots[0].lotNumber, "FAF-8120");
});

test("findBestMatchingClient encontra o cliente interno mais próximo por nome, acento, sufixo societário e país", () => {
  const belco = findBestMatchingClient(["BELCO"], INITIAL_EUROPEAN_CLIENTS);
  assert.equal(belco?.matchedName, "Belco Sas");

  const theBarn = findBestMatchingClient(["The Barn Berlin"], INITIAL_EUROPEAN_CLIENTS);
  assert.equal(theBarn?.matchedName, "The Barn Gmbh");

  const coleur = findBestMatchingClient(["Couleur Cafe"], INITIAL_EUROPEAN_CLIENTS);
  assert.equal(coleur?.matchedName, "Coleur Café");

  const meinlAustria = findBestMatchingClient(
    ["Julius Meinl"],
    INITIAL_EUROPEAN_CLIENTS,
    "Buyer: Julius Meinl, Vienna, Austria"
  );
  assert.equal(meinlAustria?.matchedName, "Julius Meinl Austria Gmbh");

  const meinlItaly = findBestMatchingClient(
    ["Julius Meinl"],
    INITIAL_EUROPEAN_CLIENTS,
    "Buyer: Julius Meinl, Vicenza, Italy"
  );
  assert.equal(meinlItaly?.matchedName, "Julius Meinl Italy");

  const unmatched = findBestMatchingClient(["1000 Faces"], INITIAL_EUROPEAN_CLIENTS);
  assert.equal(unmatched, null);
});

test("parseFafContractText extrai data, incoterm e porto de origem com espaço antes de ':' e usa importador como cliente final quando ausente", () => {
  const spacedColonAndNoFinalClient = `
FAF COFFEES - EXPORTACAO
Consignee: | Buyer:
BELCO | BELCO S.A.S.
Contract: FCC26-2001
Contract Date : | Planned Shipping Date: | Incoterm: | Port of Origin:
23/11/2026 | FOB | Santos
Final Client | FAF Code | PO Ref. | Traceability | Marks | Pack KGs | QTY | ICO | Price (USD/lb) | AMOUNT
FAF-8200 | MOGIANA | RESERVE | Natural 14+ | 60 kg | 5.00 | $2.10 | $1388.91
Total Vol. | 5.00
Destination | Antwerp
Port:
`;
  const parsed = parseFafContractText(
    spacedColonAndNoFinalClient,
    "FCC26-2001.pdf",
    INITIAL_EUROPEAN_CLIENTS
  );

  assert.equal(parsed.contractCode, "FCC26-2001");
  assert.equal(parsed.clientName, "Belco Sas");
  assert.equal(parsed.finalClient, "Belco Sas");
  assert.equal(parsed.contractDate, "2026-11-23");
  assert.equal(parsed.incoterm, "FOB");
  assert.equal(parsed.portOfOrigin, "Santos");
  assert.equal(parsed.destinationPort, "Antwerp");
  assert.equal(parsed.harvestYear, "2026/2027");
});
