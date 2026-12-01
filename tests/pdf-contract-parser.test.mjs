import test from "node:test";
import assert from "node:assert/strict";
import { parseFafContractText } from "../app/lib/pdfContractParser.ts";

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
});
