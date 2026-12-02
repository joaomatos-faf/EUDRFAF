import test from "node:test";
import assert from "node:assert/strict";
import { computeGeometryHash } from "../app/lib/eudr.ts";

test("computeGeometryHash gera hash SHA-256 determinístico e consistente", async () => {
  const geometry1 = {
    polygons: [
      [
        [
          [-46.987654, -21.123456],
          [-46.98, -21.12],
          [-46.985, -21.13],
          [-46.987654, -21.123456],
        ],
      ],
    ],
  };

  const geometry2 = JSON.parse(JSON.stringify(geometry1));

  const hash1 = await computeGeometryHash(geometry1);
  const hash2 = await computeGeometryHash(geometry2);

  assert.equal(hash1, hash2, "Geometrias idênticas devem gerar exatamente o mesmo hash SHA-256");
  assert.equal(hash1.length, 64, "O hash SHA-256 deve ter 64 caracteres hexadecimais");
});
