import crypto from "node:crypto";

// Retrieve Cloudflare R2 credentials from environment variables. Ensure these are defined in .env.local and not hardcoded.
const ACCOUNT_ID = process.env.CLOUDFLARE_R2_ACCOUNT_ID || "";
const ACCESS_KEY_ID = process.env.CLOUDFLARE_R2_ACCESS_KEY_ID || "";
const SECRET_ACCESS_KEY = process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY || "";
const BUCKET_NAME = process.env.CLOUDFLARE_R2_BUCKET_NAME || "";

export interface R2ObjectItem {
  key: string;
  size: number;
  lastModified: string;
}

interface R2BucketObject {
  key?: string;
  size?: number;
  uploaded?: string | Date;
  arrayBuffer(): Promise<ArrayBuffer>;
}

interface R2BucketListResult {
  objects?: R2BucketObject[];
  truncated?: boolean;
  cursor?: string;
}

interface R2BucketLike {
  put(key: string, body: Buffer | Uint8Array | string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<R2BucketObject | null>;
  list(options?: { prefix?: string; cursor?: string; limit?: number }): Promise<R2BucketListResult>;
  delete(key: string): Promise<unknown>;
}

async function getR2Binding(): Promise<R2BucketLike | null> {
  try {
    const cf = await import("cloudflare:workers");
    const env = cf.env as Record<string, unknown> | undefined;
    if (env && env.R2_BUCKET) {
      return env.R2_BUCKET as R2BucketLike;
    }
  } catch {
    // Em ambiente Node.js local / testes unitários, cloudflare:workers não está disponível
  }
  const procEnv = typeof process !== "undefined" ? (process.env as Record<string, unknown>) : undefined;
  if (procEnv && procEnv.R2_BUCKET) {
    return procEnv.R2_BUCKET as R2BucketLike;
  }
  const g = typeof globalThis !== "undefined" ? (globalThis as Record<string, unknown>) : undefined;
  if (g && g.R2_BUCKET) {
    return g.R2_BUCKET as R2BucketLike;
  }
  return null;
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function sha256Hex(data: string | Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function getSignatureKey(key: string, dateStamp: string, regionName: string, serviceName: string): Buffer {
  const kDate = hmacSha256("AWS4" + key, dateStamp);
  const kRegion = hmacSha256(kDate, regionName);
  const kService = hmacSha256(kRegion, serviceName);
  const kSigning = hmacSha256(kService, "aws4_request");
  return kSigning;
}

export async function uploadToR2(key: string, body: Buffer | Uint8Array | string, contentType: string) {
  try {
    const binding = await getR2Binding();
    if (binding && typeof binding.put === "function") {
      await binding.put(key, body, {
        httpMetadata: { contentType },
      });
      return { success: true };
    }

    if (!ACCOUNT_ID || !BUCKET_NAME || !ACCESS_KEY_ID || !SECRET_ACCESS_KEY) {
      console.warn("⚠️ R2 upload skipped: binding R2_BUCKET e credenciais S3 ausentes.");
      return { success: false, error: "R2 não configurado no ambiente." };
    }

    const contentBuffer = typeof body === "string" ? Buffer.from(body, "utf8") : Buffer.from(body);
    const host = `${ACCOUNT_ID}.r2.cloudflarestorage.com`;
    const url = `https://${host}/${BUCKET_NAME}/${key}`;

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:\-\.]/g, "").slice(0, 15) + "Z";
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex(contentBuffer);
    const region = "auto";
    const service = "s3";

    const canonicalHeaders =
      `content-type:${contentType}\n` +
      `host:${host}\n` +
      `x-amz-content-sha256:${payloadHash}\n` +
      `x-amz-date:${amzDate}\n`;

    const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";

    const canonicalRequest =
      `PUT\n` +
      `/${BUCKET_NAME}/${key}\n` +
      `\n` +
      `${canonicalHeaders}\n` +
      `${signedHeaders}\n` +
      `${payloadHash}`;

    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign =
      `AWS4-HMAC-SHA256\n` +
      `${amzDate}\n` +
      `${credentialScope}\n` +
      `${sha256Hex(canonicalRequest)}`;

    const signingKey = getSignatureKey(SECRET_ACCESS_KEY, dateStamp, region, service);
    const signature = crypto.createHmac("sha256", signingKey).update(stringToSign).digest("hex");

    const authorizationHeader =
      `AWS4-HMAC-SHA256 ` +
      `Credential=${ACCESS_KEY_ID}/${credentialScope}, ` +
      `SignedHeaders=${signedHeaders}, ` +
      `Signature=${signature}`;

    const res = await fetch(url, {
      method: "PUT",
      headers: {
        "Content-Type": contentType,
        "Host": host,
        "x-amz-date": amzDate,
        "x-amz-content-sha256": payloadHash,
        "Authorization": authorizationHeader,
      },
      body: contentBuffer,
    });

    if (!res.ok) {
      return { success: false, error: `R2 PUT retornou HTTP ${res.status}` };
    }

    return { success: true };
  } catch (err) {
    console.warn("⚠️ R2 upload warning:", err);
    return { success: false, error: err instanceof Error ? err.message : "Erro ao enviar para o R2" };
  }
}

export async function getObjectFromR2(key: string): Promise<Buffer | null> {
  try {
    const binding = await getR2Binding();
    if (binding && typeof binding.get === "function") {
      const obj = await binding.get(key);
      if (obj) {
        const arrayBuffer = await obj.arrayBuffer();
        return Buffer.from(arrayBuffer);
      }
      return null;
    }

    if (!ACCOUNT_ID || !BUCKET_NAME || !ACCESS_KEY_ID || !SECRET_ACCESS_KEY) {
      return null;
    }

    const host = `${ACCOUNT_ID}.r2.cloudflarestorage.com`;
    const url = `https://${host}/${BUCKET_NAME}/${key}`;

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:\-\.]/g, "").slice(0, 15) + "Z";
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex("");
    const region = "auto";
    const service = "s3";

    const canonicalHeaders =
      `host:${host}\n` +
      `x-amz-content-sha256:${payloadHash}\n` +
      `x-amz-date:${amzDate}\n`;

    const signedHeaders = "host;x-amz-content-sha256;x-amz-date";

    const canonicalRequest =
      `GET\n` +
      `/${BUCKET_NAME}/${key}\n` +
      `\n` +
      `${canonicalHeaders}\n` +
      `${signedHeaders}\n` +
      `${payloadHash}`;

    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign =
      `AWS4-HMAC-SHA256\n` +
      `${amzDate}\n` +
      `${credentialScope}\n` +
      `${sha256Hex(canonicalRequest)}`;

    const signingKey = getSignatureKey(SECRET_ACCESS_KEY, dateStamp, region, service);
    const signature = crypto.createHmac("sha256", signingKey).update(stringToSign).digest("hex");

    const authorizationHeader =
      `AWS4-HMAC-SHA256 ` +
      `Credential=${ACCESS_KEY_ID}/${credentialScope}, ` +
      `SignedHeaders=${signedHeaders}, ` +
      `Signature=${signature}`;

    const res = await fetch(url, {
      method: "GET",
      headers: {
        "Host": host,
        "x-amz-date": amzDate,
        "x-amz-content-sha256": payloadHash,
        "Authorization": authorizationHeader,
      },
    });

    if (res.ok) {
      const arrayBuffer = await res.arrayBuffer();
      return Buffer.from(arrayBuffer);
    }
  } catch (err) {
    console.warn("⚠️ getObjectFromR2 error:", err);
  }
  return null;
}

export async function getR2PresignedUrl(key: string, _expiresInSeconds = 900): Promise<string> {
  void _expiresInSeconds;
  return `/api/r2/download?key=${encodeURIComponent(key)}&raw=true`;
}

/**
 * Lista objetos do bucket. Com `strict`, falhas são lançadas em vez de retornar [],
 * para que o chamador não confunda erro de acesso com bucket vazio.
 */
export async function listR2Objects(prefix = "", includeAll = false, strict = false): Promise<R2ObjectItem[]> {
  try {
    const binding = await getR2Binding();

    // 1. Cloudflare Workers native R2 binding list
    if (binding && typeof binding.list === "function") {
      let truncated = true;
      let cursor: string | undefined = undefined;
      const items: R2ObjectItem[] = [];

      while (truncated) {
        const res = await binding.list({
          prefix: prefix || undefined,
          cursor,
          limit: 1000,
        });

        for (const obj of res.objects || []) {
          if (!obj.key) continue;
          if (!includeAll && obj.key.endsWith(".json") && !obj.key.includes("contracts_index")) continue;
          items.push({
            key: obj.key,
            size: obj.size || 0,
            lastModified: obj.uploaded ? new Date(obj.uploaded).toISOString() : new Date().toISOString(),
          });
        }

        truncated = res.truncated || false;
        cursor = res.cursor;
      }
      return items;
    }

    // 2. Pure REST fetch fallback for local environments
    const host = `${ACCOUNT_ID}.r2.cloudflarestorage.com`;
    const query = `list-type=2${prefix ? `&prefix=${encodeURIComponent(prefix)}` : ""}`;
    const url = `https://${host}/${BUCKET_NAME}?${query}`;

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:\-\.]/g, "").slice(0, 15) + "Z";
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex("");
    const region = "auto";
    const service = "s3";

    const canonicalHeaders =
      `host:${host}\n` +
      `x-amz-content-sha256:${payloadHash}\n` +
      `x-amz-date:${amzDate}\n`;

    const signedHeaders = "host;x-amz-content-sha256;x-amz-date";

    const canonicalRequest =
      `GET\n` +
      `/${BUCKET_NAME}\n` +
      `${query}\n` +
      `${canonicalHeaders}\n` +
      `${signedHeaders}\n` +
      `${payloadHash}`;

    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign =
      `AWS4-HMAC-SHA256\n` +
      `${amzDate}\n` +
      `${credentialScope}\n` +
      `${sha256Hex(canonicalRequest)}`;

    const signingKey = getSignatureKey(SECRET_ACCESS_KEY, dateStamp, region, service);
    const signature = crypto.createHmac("sha256", signingKey).update(stringToSign).digest("hex");

    const authorizationHeader =
      `AWS4-HMAC-SHA256 ` +
      `Credential=${ACCESS_KEY_ID}/${credentialScope}, ` +
      `SignedHeaders=${signedHeaders}, ` +
      `Signature=${signature}`;

    const res = await fetch(url, {
      method: "GET",
      headers: {
        "Host": host,
        "x-amz-date": amzDate,
        "x-amz-content-sha256": payloadHash,
        "Authorization": authorizationHeader,
      },
    });

    if (res.ok) {
      const xmlText = await res.text();
      const keys = Array.from(xmlText.matchAll(/<Key>(.*?)<\/Key>/g)).map((m) => m[1]);
      const sizes = Array.from(xmlText.matchAll(/<Size>(.*?)<\/Size>/g)).map((m) => Number(m[1]));
      const dates = Array.from(xmlText.matchAll(/<LastModified>(.*?)<\/LastModified>/g)).map((m) => m[1]);

      const items: R2ObjectItem[] = [];
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (!k || k.endsWith("/")) continue;
        if (!includeAll && k.endsWith(".json") && !k.includes("contracts_index")) continue;
        items.push({
          key: k,
          size: sizes[i] || 0,
          lastModified: dates[i] || new Date().toISOString(),
        });
      }
      return items;
    }
    if (strict) throw new Error(`R2 respondeu com erro ${res.status}.`);
  } catch (err) {
    console.warn("⚠️ listR2Objects error:", err);
    if (strict) throw err;
  }
  return [];
}

export async function deleteObjectFromR2(key: string): Promise<boolean> {
  try {
    const binding = await getR2Binding();
    if (binding && typeof binding.delete === "function") {
      await binding.delete(key);
      return true;
    }

    const host = `${ACCOUNT_ID}.r2.cloudflarestorage.com`;
    const url = `https://${host}/${BUCKET_NAME}/${key}`;

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:\-\.]/g, "").slice(0, 15) + "Z";
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex("");
    const region = "auto";
    const service = "s3";

    const canonicalHeaders =
      `host:${host}\n` +
      `x-amz-content-sha256:${payloadHash}\n` +
      `x-amz-date:${amzDate}\n`;

    const signedHeaders = "host;x-amz-content-sha256;x-amz-date";

    const canonicalRequest =
      `DELETE\n` +
      `/${BUCKET_NAME}/${key}\n` +
      `\n` +
      `${canonicalHeaders}\n` +
      `${signedHeaders}\n` +
      `${payloadHash}`;

    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
    const stringToSign =
      `AWS4-HMAC-SHA256\n` +
      `${amzDate}\n` +
      `${credentialScope}\n` +
      `${sha256Hex(canonicalRequest)}`;

    const signingKey = getSignatureKey(SECRET_ACCESS_KEY, dateStamp, region, service);
    const signature = crypto.createHmac("sha256", signingKey).update(stringToSign).digest("hex");

    const authorizationHeader =
      `AWS4-HMAC-SHA256 ` +
      `Credential=${ACCESS_KEY_ID}/${credentialScope}, ` +
      `SignedHeaders=${signedHeaders}, ` +
      `Signature=${signature}`;

    const res = await fetch(url, {
      method: "DELETE",
      headers: {
        "Host": host,
        "x-amz-date": amzDate,
        "x-amz-content-sha256": payloadHash,
        "Authorization": authorizationHeader,
      },
    });

    return res.ok || res.status === 204;
  } catch (err) {
    console.warn("⚠️ deleteObjectFromR2 error:", err);
    return false;
  }
}
