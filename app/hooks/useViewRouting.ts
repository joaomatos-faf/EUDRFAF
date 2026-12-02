import { useState, useEffect, useCallback } from "react";
import type { ActiveView } from "../lib/types";

export function detectActiveView(
  host: string,
  search = "",
  hash = "",
  savedView: string | null = null
): ActiveView {
  const h = host.toLowerCase();
  const s = search.toLowerCase();
  const ha = hash.toLowerCase();
  if (h.startsWith("verify.") || s.includes("view=verify") || ha.includes("verify")) return "verify";
  if (h.startsWith("dashboard.") || s.includes("view=dashboard") || ha.includes("dashboard")) return "dashboard";
  if (h.startsWith("contratos.") || s.includes("view=contratos") || ha.includes("contratos")) return "contratos";
  if (h.startsWith("portal.") || h.startsWith("cliente.") || s.includes("view=portal") || ha.includes("portal")) return "portal";
  if (h.startsWith("app.") || h.startsWith("preparador.") || s.includes("view=app") || ha.includes("app")) return "app";
  if (s.includes("view=landing") || ha.includes("landing")) return "landing";
  if (savedView && ["landing", "app", "portal", "contratos", "dashboard", "verify"].includes(savedView)) {
    return savedView as ActiveView;
  }
  return "landing";
}

/**
 * Hook para gerenciar a navegação entre views da aplicação
 * (landing, app, portal, contratos, dashboard).
 *
 * Lida com:
 * - Detecção de subdomínio (app., portal., contratos., dashboard., cloud.)
 * - Parâmetros de URL (?view=...)
 * - Persistência da view ativa no sessionStorage
 */
export function useViewRouting(loggedUserRole: string | undefined, isAuthenticated: boolean | null) {
  void isAuthenticated;
  const [activeView, setActiveViewState] = useState<ActiveView>("landing");

  const setActiveView = useCallback((view: ActiveView) => {
    setActiveViewState(view);
    if (typeof window !== "undefined") {
      sessionStorage.setItem("faf_eudr_active_view", view);
    }
  }, []);

  // Detecta view inicial baseado em hostname, query params e hash
  useEffect(() => {
    if (typeof window === "undefined") return;

    const host = window.location.hostname.toLowerCase();
    const search = window.location.search.toLowerCase();
    const hash = window.location.hash.toLowerCase();
    const savedView = sessionStorage.getItem("faf_eudr_active_view");

    // Subdomínio cloud. redireciona
    if (host.startsWith("cloud.") || search.includes("view=cloud")) {
      if (window.location.pathname !== "/cloud") {
        window.location.href = "/cloud";
        return;
      }
    }

    setActiveViewState(detectActiveView(host, search, hash, savedView));
  }, []);

  // Força redirect para portal se usuário é do tipo "client"
  useEffect(() => {
    if (loggedUserRole === "client" && activeView !== "portal") {
      setActiveView("portal");
    }
  }, [loggedUserRole, activeView, setActiveView]);

  return { activeView, setActiveView };
}
