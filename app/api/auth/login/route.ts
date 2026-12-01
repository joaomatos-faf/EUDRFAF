import { checkPasswordMatch, createSessionToken, SESSION_COOKIE_NAME } from "@/app/lib/auth";
import { DEFAULT_USERS_DATA, type UserProfile } from "@/app/lib/defaultUsers";
import { checkRouteRateLimit, getClientIp } from "@/app/lib/rateLimit";

interface CloudflareAuthEnv {
  USERS_DATA_JSON?: string;
  USERS_KV?: {
    get(key: string, options?: { type: "json" }): Promise<unknown>;
  };
}

async function getCloudflareEnv(): Promise<CloudflareAuthEnv> {
  try {
    const cf = await import("cloudflare:workers");
    return (cf.env || {}) as CloudflareAuthEnv;
  } catch {
    return {};
  }
}

export async function POST(request: Request) {
  try {
    // 1. Proteção contra força bruta / credential stuffing (10 tentativas por minuto por IP)
    const clientIp = getClientIp(request);
    const rateLimit = checkRouteRateLimit("auth_login", clientIp, 10, 60_000);
    if (!rateLimit.allowed) {
      return Response.json(
        { error: `Muitas tentativas de login. Aguarde ${rateLimit.retryAfter} segundos.` },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimit.retryAfter),
            "X-RateLimit-Limit": String(rateLimit.limit),
            "X-RateLimit-Remaining": "0",
          },
        }
      );
    }

    const body = (await request.json()) as { username?: string; password?: string };
    const username = (body?.username || "").trim().toLowerCase();
    const password = body?.password || "";

    if (!username || !password) {
      return Response.json({ error: "Informe usuário e senha." }, { status: 400 });
    }

    // Load users from environment variables and Cloudflare KV (ZERO credentials in git code)
    let users: Record<string, UserProfile> = { ...DEFAULT_USERS_DATA };
    const cfEnv = await getCloudflareEnv();

    const envUsersJson =
      cfEnv?.USERS_DATA_JSON ||
      (typeof process !== "undefined" ? process.env?.USERS_DATA_JSON : null);
    if (envUsersJson && typeof envUsersJson === "string") {
      try {
        const parsed = JSON.parse(envUsersJson);
        if (parsed && typeof parsed === "object") {
          users = { ...users, ...parsed };
        }
      } catch {}
    }

    if (cfEnv?.USERS_KV && typeof cfEnv.USERS_KV.get === "function") {
      const data = (await cfEnv.USERS_KV.get("faf_eudr_users", { type: "json" })) as Record<string, UserProfile> | null;
      if (data && typeof data === "object") {
        users = { ...users, ...data };
      }
    }

    const profile = users[username];
    if (!profile) {
      return Response.json({ error: "Usuário ou senha incorretos." }, { status: 401 });
    }

    const storedPass = typeof profile === "string" ? profile : (profile.pass || "");
    const isMatch = await checkPasswordMatch(password, storedPass);

    if (!isMatch) {
      return Response.json({ error: "Usuário ou senha incorretos." }, { status: 401 });
    }

    const fullName = typeof profile === "string" ? username.toUpperCase() : (profile.fullName || username.toUpperCase());
    const role = typeof profile === "string" ? "user" : (profile.role || "user");
    const clientName = typeof profile === "string" ? "" : (profile.clientName || fullName);

    const token = await createSessionToken({
      userKey: username,
      fullName,
      role,
      clientName,
    });

    const maxAge = 7 * 24 * 60 * 60; // 7 days
    const cookieHeader = `${SESSION_COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;

    return Response.json(
      {
        success: true,
        user: { userKey: username, fullName, role, clientName },
      },
      {
        headers: {
          "Set-Cookie": cookieHeader,
        },
      }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro ao processar login.";
    return Response.json({ error: message }, { status: 500 });
  }
}
