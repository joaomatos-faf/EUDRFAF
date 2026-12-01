import { getAuthenticatedSession } from "@/app/lib/auth";
import { checkRouteRateLimit, getClientIp } from "@/app/lib/rateLimit";

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  user: string;
  userFullName: string;
  action:
    | "LOGIN"
    | "LOGOUT"
    | "USER_CREATED"
    | "USER_UPDATED"
    | "PASSWORD_CHANGED"
    | "FILE_UPLOADED"
    | "GEOMETRY_LOADED"
    | "MAPBIOMAS_CHECKED"
    | "GFW_CHECKED"
    | "PACKAGE_EXPORTED"
    | "GEOJSON_EXPORTED"
    | "SHAREPOINT_COPIED"
    | "R2_PUBLISHED"
    | "PROCESS_RESET"
    | "AUDITORIA";
  category: "ACESSO" | "USUARIOS" | "GEOMETRIA" | "MAPBIOMAS" | "GFW" | "EXPORTACAO" | "AUDITORIA";
  details: string;
  plotId?: string;
  meta?: Record<string, unknown>;
}

interface CloudflareLogsEnv {
  USERS_KV?: {
    get(key: string, options?: { type: "json" }): Promise<unknown>;
    put(key: string, value: string): Promise<void>;
  };
}

let memoryLogsStore: AuditLogEntry[] = [];
const MAX_BATCH_SIZE = 20;

async function getCloudflareEnv(): Promise<CloudflareLogsEnv> {
  try {
    const cf = await import("cloudflare:workers");
    return (cf.env || {}) as CloudflareLogsEnv;
  } catch {
    return {};
  }
}

export async function GET(request: Request) {
  try {
    const session = await getAuthenticatedSession(request);
    if (!session) {
      return Response.json(
        { error: "Acesso negado. Autenticação obrigatória para consultar logs." },
        { status: 401 }
      );
    }

    if (session.role !== "admin" && session.role !== "user") {
      return Response.json(
        { error: "Acesso proibido. Apenas administradores e operadores podem acessar logs de auditoria." },
        { status: 403 }
      );
    }

    const cfEnv = await getCloudflareEnv();
    if (cfEnv?.USERS_KV && typeof cfEnv.USERS_KV.get === "function") {
      const data = await cfEnv.USERS_KV.get("faf_eudr_audit_logs", { type: "json" });
      if (Array.isArray(data)) {
        return Response.json({ success: true, logs: data });
      }
    }

    return Response.json({ success: true, logs: memoryLogsStore });
  } catch {
    return Response.json({ success: true, logs: memoryLogsStore });
  }
}

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const rateLimit = checkRouteRateLimit("audit_logs_post", clientIp, 60, 60_000);
    if (!rateLimit.allowed) {
      return Response.json(
        { error: `Muitas requisições de log. Aguarde ${rateLimit.retryAfter} segundos.` },
        { status: 429, headers: { "Retry-After": String(rateLimit.retryAfter) } }
      );
    }

    const session = await getAuthenticatedSession(request);
    if (!session) {
      return Response.json(
        { error: "Acesso negado. Autenticação obrigatória para gravar logs de auditoria." },
        { status: 401 }
      );
    }

    const payload = (await request.json()) as { log?: AuditLogEntry; logs?: AuditLogEntry[] };
    const incomingRaw: AuditLogEntry[] = payload.log
      ? [payload.log]
      : Array.isArray(payload.logs)
        ? payload.logs.slice(0, MAX_BATCH_SIZE)
        : [];

    if (incomingRaw.length === 0) {
      return Response.json({ error: "Nenhum registro de log informado." }, { status: 400 });
    }

    // Garante integridade: identidade do autor vem estritamente da sessão autenticada
    const verifiedEntries: AuditLogEntry[] = incomingRaw.map((entry) => ({
      ...entry,
      id: typeof entry.id === "string" && entry.id.trim() ? entry.id.slice(0, 80) : `log_${Date.now()}`,
      timestamp: typeof entry.timestamp === "string" && entry.timestamp.trim() ? entry.timestamp : new Date().toISOString(),
      user: session.userKey,
      userFullName: session.fullName || session.userKey,
      details: typeof entry.details === "string" ? entry.details.slice(0, 1000) : "",
    }));

    let currentLogs: AuditLogEntry[] = [];

    const cfEnv = await getCloudflareEnv();
    if (cfEnv?.USERS_KV && typeof cfEnv.USERS_KV.get === "function") {
      const existing = await cfEnv.USERS_KV.get("faf_eudr_audit_logs", { type: "json" });
      if (Array.isArray(existing)) {
        currentLogs = existing as AuditLogEntry[];
      }
    } else {
      currentLogs = [...memoryLogsStore];
    }

    currentLogs = [...verifiedEntries, ...currentLogs];

    // Limita o histórico a 500 registros para otimizar desempenho
    if (currentLogs.length > 500) {
      currentLogs = currentLogs.slice(0, 500);
    }

    memoryLogsStore = currentLogs;

    if (cfEnv?.USERS_KV && typeof cfEnv.USERS_KV.put === "function") {
      await cfEnv.USERS_KV.put("faf_eudr_audit_logs", JSON.stringify(currentLogs));
    }

    return Response.json({ success: true, count: currentLogs.length });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro ao registrar log de auditoria.";
    return Response.json({ error: message }, { status: 500 });
  }
}
