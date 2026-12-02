import test from "node:test";
import assert from "node:assert/strict";
import { uploadToR2, getObjectFromR2, deleteObjectFromR2 } from "../app/lib/r2.ts";

test("uploadToR2 retorna success: false quando não há binding R2_BUCKET nem credenciais S3", async () => {
  const prevBucket = globalThis.R2_BUCKET;
  delete globalThis.R2_BUCKET;
  try {
    const res = await uploadToR2("test/file.json", '{"ok":true}', "application/json");
    assert.equal(res.success, false, "Não deve retornar falso-sucesso sem R2 configurado");
  } finally {
    if (prevBucket !== undefined) globalThis.R2_BUCKET = prevBucket;
  }
});

test("uploadToR2, getObjectFromR2 e deleteObjectFromR2 operam sobre R2_BUCKET e propagam erros reais", async () => {
  const store = new Map();
  const prevBucket = globalThis.R2_BUCKET;

  globalThis.R2_BUCKET = {
    async put(key, body) {
      store.set(key, typeof body === "string" ? Buffer.from(body, "utf8") : Buffer.from(body));
    },
    async get(key) {
      const buf = store.get(key);
      if (!buf) return null;
      return {
        async arrayBuffer() {
          return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
        },
      };
    },
    async delete(key) {
      store.delete(key);
    },
    async list() {
      return { objects: [], truncated: false };
    },
  };

  try {
    const up = await uploadToR2("contratos_clientes/contracts_index.json", '[{"id":"c1"}]', "application/json");
    assert.equal(up.success, true);

    const fetched = await getObjectFromR2("contratos_clientes/contracts_index.json");
    assert.equal(fetched?.toString("utf8"), '[{"id":"c1"}]');

    const del = await deleteObjectFromR2("contratos_clientes/contracts_index.json");
    assert.equal(del, true);
    assert.equal(await getObjectFromR2("contratos_clientes/contracts_index.json"), null);

    // Simula falha real no bucket R2 — uploadToR2 deve retornar success: false
    globalThis.R2_BUCKET.put = async () => {
      throw new Error("R2 write error");
    };
    const failedUp = await uploadToR2("contratos_clientes/fail.json", "{}", "application/json");
    assert.equal(failedUp.success, false);
    assert.match(failedUp.error || "", /R2 write error/);
  } finally {
    if (prevBucket !== undefined) globalThis.R2_BUCKET = prevBucket;
    else delete globalThis.R2_BUCKET;
  }
});
