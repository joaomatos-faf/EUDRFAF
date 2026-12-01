import { getAuthenticatedSession, hashPassword } from "@/app/lib/auth";
import { DEFAULT_USERS_DATA, type UserProfile } from "@/app/lib/defaultUsers";
import { checkRouteRateLimit, getClientIp } from "@/app/lib/rateLimit";

interface PublicUserProfile {
  fullName: string;
  role: "admin" | "user" | "client";
  clientName?: string;
}

interface IncomingUserProfile extends Partial<UserProfile> {
  previousUsername?: string;
}

interface CloudflareUsersEnv {
  USERS_DATA_JSON?: string;
  USERS_KV?: {
    get(key: string, options?: { type: "json" }): Promise<unknown>;
    put(key: string, value: string): Promise<void>;
  };
}

let memoryUsersStore: Record<string, UserProfile> | null = null;

async function getCloudflareEnv(): Promise<CloudflareUsersEnv> {
  try {
    const cf = await import("cloudflare:workers");
    return (cf.env || {}) as CloudflareUsersEnv;
  } catch {
    return {};
  }
}

async function loadCurrentUsers(cfEnv: CloudflareUsersEnv): Promise<Record<string, UserProfile>> {
  let currentUsers: Record<string, UserProfile> = { ...DEFAULT_USERS_DATA };

  const envUsersJson =
    cfEnv?.USERS_DATA_JSON ||
    (typeof process !== "undefined" ? process.env?.USERS_DATA_JSON : null);
  if (envUsersJson && typeof envUsersJson === "string") {
    try {
      const parsed = JSON.parse(envUsersJson);
      if (parsed && typeof parsed === "object") {
        currentUsers = { ...currentUsers, ...parsed };
      }
    } catch {}
  }

  if (cfEnv?.USERS_KV && typeof cfEnv.USERS_KV.get === "function") {
    const data = (await cfEnv.USERS_KV.get("faf_eudr_users", { type: "json" })) as Record<string, UserProfile> | null;
    if (data && typeof data === "object") {
      currentUsers = { ...currentUsers, ...data };
    }
  } else if (memoryUsersStore) {
    currentUsers = { ...currentUsers, ...memoryUsersStore };
  }

  return currentUsers;
}

/**
 * Sanitizes user records so that passwords are NEVER returned in GET responses
 */
function sanitizeUsersForPublic(users: Record<string, UserProfile>): Record<string, PublicUserProfile> {
  const sanitized: Record<string, PublicUserProfile> = {};
  for (const [key, profile] of Object.entries(users)) {
    if (typeof profile === "object" && profile !== null) {
      sanitized[key] = {
        fullName: profile.fullName || key.toUpperCase(),
        role: profile.role || "user",
        clientName: profile.clientName,
      };
    }
  }
  return sanitized;
}

const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

export async function GET(request: Request) {
  try {
    const session = await getAuthenticatedSession(request);

    if (!session || session.role !== "admin") {
      return Response.json(
        { error: "Acesso negado. Apenas administradores autenticados podem visualizar a lista de usuários." },
        { status: 403 }
      );
    }

    const cfEnv = await getCloudflareEnv();
    const currentUsers = await loadCurrentUsers(cfEnv);

    // Security: NEVER return password hashes or plaintext in GET
    const publicUsers = sanitizeUsersForPublic(currentUsers);
    return Response.json({ success: true, users: publicUsers });
  } catch (error) {
    console.error("Erro ao listar usuários:", error);
    return Response.json({ error: "Erro interno ao processar requisição." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    // 1. Rate Limiting Protection
    const clientIp = getClientIp(request);
    const rateLimit = checkRouteRateLimit("admin_users", clientIp, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);
    if (!rateLimit.allowed) {
      return Response.json(
        { error: `Muitas requisições. Aguarde ${rateLimit.retryAfter} segundos.` },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimit.retryAfter),
            "X-RateLimit-Limit": String(RATE_LIMIT_MAX),
            "X-RateLimit-Remaining": "0",
          },
        }
      );
    }

    // 2. Security: Verify Administrator Session
    const session = await getAuthenticatedSession(request);
    if (!session || session.role !== "admin") {
      return Response.json(
        { error: "Acesso negado. Apenas administradores autenticados podem gerenciar usuários." },
        { status: 403 }
      );
    }

    // 3. Load existing users first so untouched password hashes are preserved
    const payload = (await request.json()) as { users?: Record<string, IncomingUserProfile> };
    if (!payload?.users || typeof payload.users !== "object") {
      return Response.json({ error: "Dados de usuários inválidos." }, { status: 400 });
    }

    const cfEnv = await getCloudflareEnv();
    const existingUsers = await loadCurrentUsers(cfEnv);

    const processedUsers: Record<string, UserProfile> = {};
    for (const [username, profile] of Object.entries(payload.users)) {
      if (typeof profile === "object" && profile !== null) {
        let pass = typeof profile.pass === "string" ? profile.pass.trim() : "";

        if (!pass) {
          // Preserva o hash de senha atual (incluindo em caso de renomeação do login)
          const sourceKey =
            profile.previousUsername && existingUsers[profile.previousUsername]
              ? profile.previousUsername
              : username;
          const prevProfile = existingUsers[sourceKey];
          pass = typeof prevProfile === "string" ? prevProfile : (prevProfile?.pass || "");
        } else if (!pass.startsWith("pbkdf2:") && !/^[0-9a-f]{64}$/i.test(pass)) {
          pass = await hashPassword(pass);
        }

        processedUsers[username] = {
          pass,
          fullName: profile.fullName || username.toUpperCase(),
          role: profile.role || "user",
          clientName: profile.clientName,
        };
      }
    }

    memoryUsersStore = processedUsers;

    if (cfEnv?.USERS_KV && typeof cfEnv.USERS_KV.put === "function") {
      await cfEnv.USERS_KV.put("faf_eudr_users", JSON.stringify(processedUsers));
    }

    const publicUsers = sanitizeUsersForPublic(processedUsers);
    return Response.json(
      { success: true, users: publicUsers },
      {
        headers: {
          "X-RateLimit-Limit": String(RATE_LIMIT_MAX),
          "X-RateLimit-Remaining": String(rateLimit.remaining),
        },
      }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro ao salvar usuários no servidor.";
    return Response.json({ error: message }, { status: 500 });
  }
}
