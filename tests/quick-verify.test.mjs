import test from "node:test";
import assert from "node:assert/strict";
import { detectActiveView } from "../app/hooks/useViewRouting.ts";
import { sanitizePlotId } from "../app/lib/eudr.ts";

test("detectActiveView roteia 'verify.fafeu.online', query params e hash para 'verify'", () => {
  assert.equal(detectActiveView("verify.fafeu.online"), "verify");
  assert.equal(detectActiveView("fafeu.online", "?view=verify"), "verify");
  assert.equal(detectActiveView("teste.fafeu.online", "?view=contratos"), "contratos");
  assert.equal(detectActiveView("localhost", "", "#verify"), "verify");
  assert.equal(detectActiveView("fafeu.online", "", "", "portal"), "portal");
  assert.equal(detectActiveView("fafeu.online"), "landing");
});

test("sanitizePlotId normaliza códigos de talhão com segurança", () => {
  assert.equal(sanitizePlotId("  faf-plot 01! "), "FAF-PLOT01");
  assert.equal(sanitizePlotId(""), "");
});
