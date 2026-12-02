"use client";

import { useEffect, useState, useCallback } from "react";
import { Locale, translations } from "../lib/i18n";

const LOCALE_CHANGE_EVENT = "faf_eudr_locale_change";
const STORAGE_KEY = "faf_eudr_locale";
const COOKIE_NAME = "faf_eudr_locale";

// Idioma ativo compartilhado por todas as instâncias do hook. É atualizado antes de cada
// setLocaleState, para que `tr` chamado em callbacks assíncronos use o idioma atual.
// Começa em "pt", igual ao HTML do servidor.
let activeLocale: Locale = "pt";

/**
 * Salva cookie com escopo compartilhado para todos os subdomínios (*.fafeu.online)
 */
function setSharedLocaleCookie(locale: Locale) {
  if (typeof document === "undefined") return;
  const host = window.location.hostname;
  let domainAttr = "";
  if (host.endsWith("fafeu.online")) {
    domainAttr = "; domain=.fafeu.online";
  }
  document.cookie = `${COOKIE_NAME}=${locale}; path=/${domainAttr}; max-age=31536000; SameSite=Lax`;
}

/**
 * Lê o cookie de idioma
 */
function getSharedLocaleCookie(): Locale | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp("(?:^|; )" + COOKIE_NAME + "=([^;]*)"));
  if (match && (match[1] === "pt" || match[1] === "en")) {
    return match[1] as Locale;
  }
  return null;
}

/**
 * Detecta o idioma a partir da URL (/en, /pt, ou ?lang=...)
 */
function detectLocaleFromUrl(): Locale | null {
  if (typeof window === "undefined") return null;
  const pathname = window.location.pathname.toLowerCase();
  if (pathname === "/en" || pathname.startsWith("/en/")) return "en";
  if (pathname === "/pt" || pathname.startsWith("/pt/")) return "pt";

  const searchParams = new URLSearchParams(window.location.search);
  const langParam = searchParams.get("lang")?.toLowerCase();
  if (langParam === "en" || langParam === "pt") return langParam as Locale;

  return null;
}

/**
 * Atualiza o pathname da URL no navegador para refletir o idioma (/en ou /)
 */
function syncUrlWithLocale(newLocale: Locale) {
  if (typeof window === "undefined") return;
  const currentPath = window.location.pathname;
  const currentSearch = window.location.search;
  const currentHash = window.location.hash;

  let cleanPath = currentPath;
  if (cleanPath === "/en" || cleanPath === "/pt") {
    cleanPath = "/";
  } else if (cleanPath.startsWith("/en/")) {
    cleanPath = cleanPath.slice(3);
  } else if (cleanPath.startsWith("/pt/")) {
    cleanPath = cleanPath.slice(3);
  }

  let targetPath = cleanPath;
  if (newLocale === "en") {
    targetPath = cleanPath === "/" ? "/en" : `/en${cleanPath}`;
  }

  if (currentPath !== targetPath) {
    const fullUrl = `${targetPath}${currentSearch}${currentHash}`;
    window.history.replaceState(null, "", fullUrl);
  }
}

/**
 * Detecta o idioma do cliente: URL (/en) > cookie compartilhado > localStorage > "pt"
 */
function detectClientLocale(): Locale {
  const urlLocale = detectLocaleFromUrl();
  if (urlLocale) return urlLocale;

  const cookieLocale = getSharedLocaleCookie();
  if (cookieLocale) return cookieLocale;

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "pt" || saved === "en") return saved;
  } catch {}

  return "pt";
}

export function useTranslation() {
  // Começa sempre em "pt" (igual ao HTML do servidor) para não quebrar a hidratação;
  // o idioma real do cliente é aplicado após a montagem.
  const [locale, setLocaleState] = useState<Locale>("pt");

  useEffect(() => {
    const activeLoc = detectClientLocale();
    activeLocale = activeLoc;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincroniza com URL/cookie apenas após a hidratação
    setLocaleState(activeLoc);
    setSharedLocaleCookie(activeLoc);
    syncUrlWithLocale(activeLoc);
  }, []);

  useEffect(() => {
    // Escuta evento customizado de troca de idioma disparado por qualquer componente
    const handleLocaleChange = (event: CustomEvent<Locale>) => {
      if (event.detail && (event.detail === "pt" || event.detail === "en")) {
        activeLocale = event.detail;
        setLocaleState(event.detail);
        setSharedLocaleCookie(event.detail);
        syncUrlWithLocale(event.detail);
      }
    };

    window.addEventListener(LOCALE_CHANGE_EVENT as any, handleLocaleChange);
    return () => {
      window.removeEventListener(LOCALE_CHANGE_EVENT as any, handleLocaleChange);
    };
  }, []);

  const setLocale = useCallback((newLocale: Locale) => {
    activeLocale = newLocale;
    setLocaleState(newLocale);
    try {
      localStorage.setItem(STORAGE_KEY, newLocale);
      setSharedLocaleCookie(newLocale);
      syncUrlWithLocale(newLocale);
      window.dispatchEvent(new CustomEvent(LOCALE_CHANGE_EVENT, { detail: newLocale }));
    } catch {}
  }, []);

  const t = useCallback(
    (key: string): string => {
      return translations[locale]?.[key] || translations["pt"]?.[key] || key;
    },
    [locale]
  );

  /** Tradução inline para textos de componente: tr("Salvar", "Save"). Recriada a cada troca de idioma. */
  const tr = useCallback(
    (pt: string, en: string): string => (activeLocale === "en" ? en : pt),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `locale` só força nova identidade quando o idioma muda
    [locale]
  );

  return { locale, setLocale, t, tr };
}

/**
 * Identifica hosts que utilizam navegação interna SPA (sem subdomínios de 2º nível)
 */
export function isInternalNavHost(hostname: string): boolean {
  const host = (hostname || "").toLowerCase();
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".workers.dev") ||
    host === "teste.fafeu.online" ||
    host.endsWith(".teste.fafeu.online")
  );
}

/**
 * Constrói URL com persistência de idioma para links entre subdomínios.
 * Em ambiente de preview (teste.fafeu.online) ou local, usa rotas internas (?view=... / /cloud).
 */
export function getSubdomainUrl(baseUrl: string, locale: Locale): string {
  if (typeof window !== "undefined" && isInternalNavHost(window.location.hostname)) {
    const lower = baseUrl.toLowerCase();
    const langPrefix = locale === "en" ? "/en" : "";
    if (lower.includes("cloud.fafeu.online")) return `${langPrefix}/cloud`;
    if (lower.includes("app.fafeu.online") || lower.includes("preparador.fafeu.online")) return `${langPrefix || "/"}?view=app`;
    if (lower.includes("portal.fafeu.online") || lower.includes("cliente.fafeu.online")) return `${langPrefix || "/"}?view=portal`;
    if (lower.includes("contratos.fafeu.online")) return `${langPrefix || "/"}?view=contratos`;
    if (lower.includes("dashboard.fafeu.online")) return `${langPrefix || "/"}?view=dashboard`;
    if (lower.includes("verify.fafeu.online")) return `${langPrefix || "/"}?view=verify`;
    return locale === "en" ? "/en?view=landing" : "/?view=landing";
  }

  const cleanBase = baseUrl.replace(/\/en\/?$/, "").replace(/\/pt\/?$/, "").replace(/\/$/, "");
  if (locale === "en") {
    return `${cleanBase}/en`;
  }
  return `${cleanBase}/`;
}
