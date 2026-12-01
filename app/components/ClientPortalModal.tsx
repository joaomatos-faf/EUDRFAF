"use client";

import React, { useState, useEffect, useMemo } from "react";
import { useTranslation, getSubdomainUrl, isInternalNavHost } from "../hooks/useTranslation";
import { ServerStorageExplorer } from "./ServerStorageExplorer";
import { ThemeToggle } from "./ThemeToggle";
import type { ContractRecord } from "@/app/lib/contractStore";

export interface PublishedPlotRecord {
  id: string;
  contractId: string;
  clientName?: string;
  plotId: string;
  producer?: string;
  supplier?: string;
  farm?: string;
  area?: number;
  geojsonKey: string;
  updatedAt?: string;
}

import { LanguageToggle } from "./ui/LanguageToggle";

interface ClientPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  loggedUserRole?: "admin" | "operator" | "client" | "user";
  loggedClientName?: string;
  userName?: string;
  onLogout?: () => void;
}

interface AggregatedContractRecord {
  contractId: string;
  clientName: string;
  producer: string;
  farm: string;
  totalArea: number;
  geojsonKey: string;
  plotCount: number;
}

export function ClientPortalModal({
  isOpen,
  onClose,
  loggedUserRole = "operator",
  loggedClientName = "",
  userName = "",
  onLogout,
}: ClientPortalModalProps) {
  const { locale, tr } = useTranslation();
  const [currentPortalTab, setCurrentPortalTab] = useState<"contracts" | "server-files">("contracts");
  const [plots, setPlots] = useState<PublishedPlotRecord[]>([]);
  const [contractRecords, setContractRecords] = useState<ContractRecord[]>([]);
  const [expandedContractId, setExpandedContractId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [contractFilter, setContractFilter] = useState("TODOS");
  const [searchQuery, setSearchQuery] = useState("");
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const fetchPlots = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (contractFilter !== "TODOS") {
        params.set("contractId", contractFilter);
      }
      if (loggedUserRole === "client" && loggedClientName) {
        params.set("clientName", loggedClientName);
      }
      const url = `/api/r2/list${
        params.toString() ? `?${params.toString()}` : ""
      }`;
      const [plotsRes, contractsRes] = await Promise.all([
        fetch(url, { credentials: "include" }),
        fetch("/api/r2/copy-contract", { credentials: "include" }).catch(() => null),
      ]);
      const data = await plotsRes.json();
      if (data.success) {
        setPlots(data.plots || []);
      }
      if (contractsRes && contractsRes.ok) {
        const cData = await contractsRes.json();
        if (Array.isArray(cData.contracts)) {
          setContractRecords(cData.contracts);
        }
      }
    } catch {
      setFeedback({
        type: "error",
        text: tr("Não foi possível carregar os registros do portal no Cloudflare R2.", "Unable to load portal records from Cloudflare R2."),
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchPlots();
    }
  }, [isOpen, contractFilter, loggedUserRole, loggedClientName]);

  const handleDownload = async (key: string, filename: string) => {
    if (!key) {
      setFeedback({
        type: "error",
        text: tr("O arquivo não está disponível no armazenamento Cloudflare R2.", "File is not available in Cloudflare R2 storage."),
      });
      return;
    }
    setDownloadingKey(key);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/r2/download?key=${encodeURIComponent(key)}`,
        { credentials: "include" }
      );
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(
          errData.error || tr("Não foi possível baixar o arquivo do R2.", "Failed to download file from R2.")
        );
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);

      setFeedback({
        type: "success",
        text: tr(`Download de ${filename} iniciado com sucesso via Cloudflare R2!`, `Download of ${filename} started successfully via Cloudflare R2!`),
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : tr("Falha ao baixar o arquivo.", "Failed to download file.");
      setFeedback({ type: "error", text: msg });
    } finally {
      setDownloadingKey(null);
    }
  };

  const contractDetailsMap = useMemo(() => {
    const map = new Map<string, ContractRecord>();
    for (const c of contractRecords) {
      map.set(c.contractCode.toUpperCase(), c);
    }
    return map;
  }, [contractRecords]);

  const clientScopedPlots = useMemo(() => {
    if (loggedUserRole === "client" && loggedClientName) {
      const targetClient = loggedClientName.toLowerCase().trim();
      return plots.filter((plot) => {
        const pClient = (plot.clientName || "").toLowerCase().trim();
        return Boolean(pClient) && pClient === targetClient;
      });
    }
    return plots;
  }, [plots, loggedUserRole, loggedClientName]);

  // Agrupamento exclusivo por Contrato para atender ao pedido do usuário
  const aggregatedContracts = useMemo(() => {
    const map = new Map<string, AggregatedContractRecord>();

    clientScopedPlots.forEach((p) => {
      const contractCode = p.contractId || "SEM CONTRATO";
      if (!map.has(contractCode)) {
        map.set(contractCode, {
          contractId: contractCode,
          clientName: p.clientName || p.producer || "GENERAL CLIENT",
          producer: p.producer || "",
          farm: p.farm || "",
          totalArea: p.area || 0,
          geojsonKey: p.geojsonKey,
          plotCount: 1,
        });
      } else {
        const current = map.get(contractCode)!;
        current.totalArea += p.area || 0;
        current.plotCount += 1;
        if (!current.geojsonKey && p.geojsonKey) {
          current.geojsonKey = p.geojsonKey;
        }
      }
    });

    return Array.from(map.values());
  }, [clientScopedPlots]);

  const availableContracts = useMemo(() => {
    return aggregatedContracts.map((c) => c.contractId);
  }, [aggregatedContracts]);

  const filteredContracts = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return aggregatedContracts.filter((c) => {
      if (contractFilter !== "TODOS" && c.contractId !== contractFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.contractId.toLowerCase().includes(q) ||
        c.clientName.toLowerCase().includes(q)
      );
    });
  }, [aggregatedContracts, contractFilter, searchQuery]);

  const totalVerifiedHectares = useMemo(() => {
    return filteredContracts.reduce((acc, c) => acc + (c.totalArea || 0), 0);
  }, [filteredContracts]);

  if (!isOpen) return null;

  const displayName =
    userName ||
    (loggedUserRole === "admin"
      ? tr("Administrador", "Administrator")
      : loggedUserRole === "client" && loggedClientName
      ? loggedClientName
      : tr("Operador FAF", "FAF Operator"));

  if (currentPortalTab === "server-files") {
    return (
      <ServerStorageExplorer
        isOpen={true}
        onClose={() => setCurrentPortalTab("contracts")}
        userName={displayName}
        userRole={loggedUserRole}
      />
    );
  }

  const handleHomeClick = (e: React.MouseEvent) => {
    if (typeof window !== "undefined") {
      if (isInternalNavHost(window.location.hostname)) {
        e.preventDefault();
        onClose?.();
      }
    }
  };

  const homeUrl = getSubdomainUrl("https://fafeu.online", locale);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "var(--bg-canvas)",
        color: "var(--text-primary)",
        overflowY: "auto",
        display: "flex",
        flexDirection: "column",
        transition: "background 0.25s ease, color 0.25s ease",
      }}
    >
      {/* Apple-style Global Nav Header */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 100,
          background: "var(--bg-header)",
          backdropFilter: "saturate(180%) blur(20px)",
          WebkitBackdropFilter: "saturate(180%) blur(20px)",
          borderBottom: "0.5px solid var(--border-hairline)",
          height: "50px",
          display: "flex",
          alignItems: "center",
          padding: "0 32px",
          justifyContent: "space-between",
        }}
      >
        <a
          href={homeUrl}
          onClick={handleHomeClick}
          style={{ display: "flex", alignItems: "center", gap: "12px", textDecoration: "none", cursor: "pointer" }}
        >
          <img
            src="/faf-logo-transparent.png"
            alt="FAF Coffees"
            style={{
              height: "26px",
              width: "auto",
              objectFit: "contain",
              display: "block",
            }}
          />
          <span
            style={{
              fontSize: "13px",
              fontWeight: 700,
              color: "var(--text-primary)",
              letterSpacing: "-0.01em",
            }}
          >
            {tr("Portal do Cliente", "Client Portal")}
          </span>
        </a>

        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <LanguageToggle />
          <ThemeToggle />

          <span
            style={{
              fontSize: "12px",
              fontWeight: 600,
              color: "var(--text-secondary)",
            }}
          >
            {displayName}
          </span>

          <a
            href={homeUrl}
            onClick={handleHomeClick}
            style={{
              background: "var(--brand-crimson)",
              border: "none",
              color: "#ffffff",
              padding: "6px 14px",
              borderRadius: "999px",
              fontSize: "12px",
              fontWeight: 600,
              textDecoration: "none",
              cursor: "pointer",
              boxShadow: "var(--shadow-button)",
              transition: "all 0.15s ease",
            }}
          >
            {tr("Início", "Home")}
          </a>
          {onLogout && (
            <button
              onClick={onLogout}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-muted)",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {tr("Sair", "Sign Out")}
            </button>
          )}
        </div>
      </header>

      {/* Main Page Layout */}
      <main
        style={{
          maxWidth: "1480px",
          margin: "0 auto",
          padding: "28px 28px 80px",
        }}
      >
        {/* Feedback Alert */}
        {feedback && (
          <div
            style={{
              marginBottom: "20px",
              padding: "14px 20px",
              borderRadius: "12px",
              background:
                feedback.type === "success" ? "#ecfdf5" : "#fef2f2",
              border:
                feedback.type === "success"
                  ? "1px solid #6ee7b7"
                  : "1px solid #fca5a5",
              color: feedback.type === "success" ? "#065f46" : "#991b1b",
              fontWeight: 700,
              fontSize: "13.5px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span>
              {feedback.type === "success" ? "✅" : "⚠️"} {feedback.text}
            </span>
            <button
              onClick={() => setFeedback(null)}
              style={{
                background: "none",
                border: "none",
                fontSize: "16px",
                cursor: "pointer",
                color: "inherit",
              }}
            >
              ✕
            </button>
          </div>
        )}

        {/* Hero Section */}
        <div
          style={{
            background:
              "linear-gradient(135deg, #092e20 0%, #134e38 50%, #1e6b4e 100%)",
            color: "#ffffff",
            padding: "36px 40px",
            borderRadius: "20px",
            marginBottom: "28px",
            boxShadow:
              "0 12px 30px rgba(9, 46, 32, 0.25), 0 4px 10px rgba(0,0,0,0.1)",
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div style={{ maxWidth: "880px", position: "relative", zIndex: 1 }}>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                background: "rgba(255, 255, 255, 0.12)",
                border: "1px solid rgba(255, 255, 255, 0.2)",
                padding: "6px 14px",
                borderRadius: "999px",
                fontSize: "11px",
                fontWeight: 800,
                letterSpacing: ".08em",
                textTransform: "uppercase",
                marginBottom: "16px",
              }}
            >
              <span>🌿</span> EUDR COMPLIANCE DIRECTORY (EU 2023/1115)
            </div>
            <h2
              style={{
                margin: "0 0 10px",
                fontSize: "28px",
                fontWeight: 800,
                letterSpacing: "-.02em",
              }}
            >
              {loggedClientName
                ? `${tr("Dossiês de Contratos EUDR", "EUDR Contract Dossiers")} • ${loggedClientName}`
                : tr("Portal de Contratos e Download GeoJSON EUDR", "EUDR Client Contract & GeoJSON Download Portal")}
            </h2>
            <p
              style={{
                margin: 0,
                fontSize: "14.5px",
                lineHeight: "1.6",
                color: "rgba(255, 255, 255, 0.88)",
                maxWidth: "760px",
              }}
            >
              {tr(
                "Baixe as coordenadas dos polígonos e os arquivos de conformidade EUDR validados com o MapBiomas e as bases ambientais brasileiras para o desembaraço aduaneiro na União Europeia.",
                "Download polygon coordinates and EUDR compliance files validated against MapBiomas and Brazilian environmental databases for import customs clearance in the European Union."
              )}
            </p>
          </div>
        </div>

        {/* Executive KPI Cards */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: "16px",
            marginBottom: "28px",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              padding: "20px 24px",
              borderRadius: "16px",
              border: "1px solid var(--line, #dce3de)",
              boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
            }}
          >
            <div
              style={{
                fontSize: "11px",
                fontWeight: 800,
                color: "var(--subtle, #8a958f)",
                textTransform: "uppercase",
                letterSpacing: "0.08em",
              }}
            >
              {tr("Contratos Verificados", "Verified Contracts")}
            </div>
            <div
              style={{
                fontSize: "28px",
                fontWeight: 800,
                color: "#1d4ed8",
                marginTop: "4px",
              }}
            >
              {filteredContracts.length}{" "}
              <span
                style={{
                  fontSize: "13px",
                  color: "var(--muted, #66736d)",
                  fontWeight: 500,
                }}
              >
                {filteredContracts.length === 1 ? "contract" : "contracts"}
              </span>
            </div>
            <div
              style={{
                fontSize: "12px",
                color: "var(--muted, #66736d)",
                marginTop: "4px",
              }}
            >
              {tr("Prontos para download GeoJSON EUDR", "Ready for EUDR GeoJSON downloads")}
            </div>
          </div>

          <div
            style={{
              background: "#ffffff",
              padding: "20px 24px",
              borderRadius: "16px",
              border: "1px solid var(--line, #dce3de)",
              boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
            }}
          >
            <div
              style={{
                fontSize: "11px",
                fontWeight: 800,
                color: "var(--subtle, #8a958f)",
                textTransform: "uppercase",
                letterSpacing: "0.08em",
              }}
            >
              {tr("Status de Conformidade EUDR 2026", "EUDR 2026 Compliance Status")}
            </div>
            <div
              style={{
                fontSize: "16px",
                fontWeight: 800,
                color: "#047857",
                marginTop: "10px",
                display: "flex",
                alignItems: "center",
                gap: "8px",
              }}
            >
              <span
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "50%",
                  background: "#10b981",
                  boxShadow: "0 0 0 3px rgba(16,185,129,0.2)",
                }}
              ></span>
              {tr("Conforme & Verificado", "Compliant & Verified")}
            </div>
            <div
              style={{
                fontSize: "12px",
                color: "var(--muted, #66736d)",
                marginTop: "6px",
              }}
            >
              Cloudflare R2 Global Storage ({totalVerifiedHectares.toFixed(2)} ha)
            </div>
          </div>
        </div>

        {/* Search By Contract Only */}
        <div
          style={{
            background: "#ffffff",
            padding: "20px 24px",
            borderRadius: "16px",
            border: "1px solid var(--line, #dce3de)",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
            marginBottom: "24px",
            display: "flex",
            gap: "16px",
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <div style={{ flex: "1 1 360px", position: "relative" }}>
            <span
              style={{
                position: "absolute",
                left: "16px",
                top: "50%",
                transform: "translateY(-50%)",
                fontSize: "16px",
                color: "#94a3b8",
              }}
            >
              🔍
            </span>
            <input
              type="text"
              placeholder={tr("Buscar pelo número do contrato (ex.: 2026-C001)...", "Search by contract number (e.g. 2026-C001)...")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: "100%",
                padding: "12px 16px 12px 44px",
                fontSize: "14px",
                borderRadius: "12px",
                border: "1px solid var(--line-strong, #c8d3cc)",
                outline: "none",
                background: "var(--canvas, #f3f5f2)",
                fontWeight: 500,
              }}
            />
          </div>

          <div style={{ flex: "0 0 280px" }}>
            <select
              value={contractFilter}
              onChange={(e) => setContractFilter(e.target.value)}
              style={{
                width: "100%",
                padding: "12px 16px",
                fontSize: "14px",
                borderRadius: "12px",
                border: "1px solid var(--line-strong, #c8d3cc)",
                background: "var(--canvas, #f3f5f2)",
                fontWeight: 700,
                color: "var(--forest-950, #102c24)",
                cursor: "pointer",
              }}
            >
              <option value="TODOS">
                {loggedUserRole === "client"
                  ? `🌐 ${tr("Meus Contratos", "My Contracts")} (${availableContracts.length})`
                  : `🌐 ${tr("Todos os Contratos", "All Contracts")} (${availableContracts.length})`}
              </option>
              {availableContracts.map((c) => (
                <option key={c} value={c}>
                  📋 Contract {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Main Contracts Table */}
        <div
          style={{
            background: "#ffffff",
            borderRadius: "18px",
            border: "1px solid var(--line, #dce3de)",
            boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
            overflow: "hidden",
          }}
        >
          {loading ? (
            <div
              style={{
                padding: "80px 20px",
                textAlign: "center",
                color: "var(--muted, #66736d)",
              }}
            >
              <div style={{ fontSize: "36px", marginBottom: "12px" }}>⏳</div>
              <p
                style={{
                  margin: 0,
                  fontSize: "16px",
                  fontWeight: 700,
                  color: "var(--forest-950, #102c24)",
                }}
              >
                {tr("Carregando contratos e arquivos GeoJSON do Cloudflare R2...", "Loading contracts and GeoJSON files from Cloudflare R2...")}
              </p>
              <p style={{ margin: "4px 0 0", fontSize: "13px" }}>
                {tr("Aguarde enquanto verificamos seus dados.", "Please wait while we verify your data.")}
              </p>
            </div>
          ) : filteredContracts.length === 0 ? (
            <div
              style={{
                padding: "80px 20px",
                textAlign: "center",
                color: "var(--muted, #66736d)",
              }}
            >
              <div style={{ fontSize: "48px", marginBottom: "16px" }}>📂</div>
              <h4
                style={{
                  margin: 0,
                  fontSize: "19px",
                  color: "var(--forest-950, #102c24)",
                  fontWeight: 700,
                }}
              >
                {tr("Nenhum contrato publicado encontrado", "No published contracts found")}
              </h4>
              <p
                style={{
                  margin: "8px 0 20px",
                  fontSize: "14px",
                  color: "var(--muted, #66736d)",
                }}
              >
                {tr("Nenhum contrato corresponde aos critérios de busca.", "No contract records match your search criteria.")}
              </p>
              {(contractFilter !== "TODOS" || searchQuery.trim()) && (
                <button
                  onClick={() => {
                    setContractFilter("TODOS");
                    setSearchQuery("");
                  }}
                  style={{
                    padding: "10px 20px",
                    fontSize: "13px",
                    fontWeight: 700,
                    borderRadius: "10px",
                    border: "1px solid var(--line-strong, #c8d3cc)",
                    background: "var(--canvas, #f3f5f2)",
                    color: "var(--forest-900, #173b30)",
                    cursor: "pointer",
                  }}
                >
                  {tr("Limpar Filtros e Mostrar Todos", "Clear Filters & Show All")}
                </button>
              )}
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  textAlign: "left",
                  fontSize: "13.5px",
                }}
              >
                <thead>
                  <tr
                    style={{
                      background: "var(--forest-50, #f2f7f4)",
                      borderBottom: "2px solid var(--line, #dce3de)",
                    }}
                  >
                    <th
                      style={{
                        padding: "16px 22px",
                        color: "var(--forest-950, #102c24)",
                        fontWeight: 800,
                        fontSize: "12px",
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                      }}
                    >
                      {tr("Número do Contrato", "Contract Number")}
                    </th>
                    <th
                      style={{
                        padding: "16px 22px",
                        color: "var(--forest-950, #102c24)",
                        fontWeight: 800,
                        fontSize: "12px",
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                      }}
                    >
                      {tr("Cliente / Importador", "Client / Importer")}
                    </th>
                    <th
                      style={{
                        padding: "16px 22px",
                        color: "var(--forest-950, #102c24)",
                        fontWeight: 800,
                        fontSize: "12px",
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                      }}
                    >
                      {tr("Área Total Verificada", "Total Verified Area")}
                    </th>
                    <th
                      style={{
                        padding: "16px 22px",
                        color: "var(--forest-950, #102c24)",
                        fontWeight: 800,
                        fontSize: "12px",
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                      }}
                    >
                      {tr("Status EUDR", "EUDR Status")}
                    </th>
                    <th
                      style={{
                        padding: "16px 22px",
                        color: "var(--forest-950, #102c24)",
                        fontWeight: 800,
                        fontSize: "12px",
                        textTransform: "uppercase",
                        letterSpacing: "0.05em",
                        textAlign: "right",
                      }}
                    >
                      {tr("Pacote GeoJSON EUDR (R2)", "EUDR GeoJSON Package (R2)")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredContracts.map((contract, idx) => {
                    const details = contractDetailsMap.get(contract.contractId.toUpperCase());
                    const isExpanded = expandedContractId === contract.contractId;
                    return (
                      <React.Fragment key={contract.contractId || idx}>
                        <tr
                          style={{
                            borderBottom:
                              !isExpanded && idx === filteredContracts.length - 1
                                ? 0
                                : "1px solid var(--border-hairline, #dce3de)",
                            background: idx % 2 === 0 ? "var(--table-row-even)" : "var(--table-row-odd)",
                            transition: "background 0.15s ease",
                          }}
                        >
                          {/* Contract */}
                          <td style={{ padding: "18px 22px" }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: "6px", alignItems: "flex-start" }}>
                              <span
                                style={{
                                  background: "#e0e7ff",
                                  color: "#3730a3",
                                  padding: "6px 12px",
                                  borderRadius: "10px",
                                  fontSize: "13px",
                                  fontWeight: 800,
                                  border: "1px solid #c7d2fe",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "6px",
                                }}
                              >
                                📋 {contract.contractId}
                              </span>
                              {details?.officialContractKey && (
                                <span style={{ fontSize: "11px", color: "#047857", fontWeight: 700 }}>
                                  📄 {details.officialContractName || tr("Contrato Oficial PDF", "Official PDF Contract")}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Client / Importer */}
                          <td style={{ padding: "18px 22px" }}>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "12px",
                              }}
                            >
                              <div
                                style={{
                                  width: "38px",
                                  height: "38px",
                                  borderRadius: "10px",
                                  background: "#e0f2fe",
                                  color: "#0369a1",
                                  display: "grid",
                                  placeItems: "center",
                                  fontWeight: 800,
                                  fontSize: "15px",
                                }}
                              >
                                🏢
                              </div>
                              <div>
                                <div
                                  style={{
                                    fontWeight: 800,
                                    color: "var(--forest-950, #102c24)",
                                    fontSize: "14px",
                                  }}
                                >
                                  {contract.clientName}
                                </div>
                                <div
                                  style={{
                                    fontSize: "12px",
                                    color: "var(--muted, #66736d)",
                                    marginTop: "2px",
                                  }}
                                >
                                  {details?.harvestYear
                                    ? `${tr("Safra", "Crop")}: ${details.harvestYear}`
                                    : contract.producer
                                      ? `${tr("Produtor", "Producer")}: ${contract.producer}`
                                      : tr("Sincronizado com o Cloudflare R2", "Cloudflare R2 Synchronized")}
                                  {details?.totalBags ? ` · ${details.totalBags} ${tr("sacas", "bags")}` : ""}
                                  {details?.destinationPort ? ` · ${details.destinationPort}` : ""}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Total Area */}
                          <td style={{ padding: "18px 22px" }}>
                            <div
                              style={{
                                fontWeight: 800,
                                color: "var(--forest-950, #102c24)",
                                fontSize: "14px",
                              }}
                            >
                              {contract.totalArea
                                ? `${contract.totalArea.toFixed(2)} ha`
                                : "N/A"}
                            </div>
                            <div style={{ fontSize: "11.5px", color: "var(--muted, #66736d)" }}>
                              {contract.plotCount} {tr("talhão(ões)", "plot(s)")}
                            </div>
                          </td>

                          {/* EUDR Status */}
                          <td style={{ padding: "18px 22px" }}>
                            <span
                              style={{
                                background: "#ecfdf5",
                                color: "#065f46",
                                padding: "6px 12px",
                                borderRadius: "10px",
                                fontSize: "12px",
                                fontWeight: 800,
                                border: "1px solid #a7f3d0",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "6px",
                              }}
                            >
                              <span>✓</span> {tr("Conforme & Verificado", "Compliant & Verified")}
                            </span>
                          </td>

                          {/* Download & Details Actions */}
                          <td
                            style={{
                              padding: "18px 22px",
                              textAlign: "right",
                            }}
                          >
                            <div style={{ display: "inline-flex", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                              <button
                                onClick={() =>
                                  setExpandedContractId(isExpanded ? null : contract.contractId)
                                }
                                style={{
                                  padding: "10px 14px",
                                  fontSize: "12.5px",
                                  fontWeight: 700,
                                  borderRadius: "10px",
                                  border: "1px solid var(--line-strong, #c8d3cc)",
                                  background: isExpanded ? "#e0e7ff" : "#f8fafc",
                                  color: "#1e293b",
                                  cursor: "pointer",
                                }}
                              >
                                {isExpanded
                                  ? tr("▲ Ocultar Detalhes", "▲ Hide Details")
                                  : tr("▼ Ver Lotes & Contrato", "▼ View Lots & Contract")}
                              </button>

                              {details?.officialContractKey && (
                                <button
                                  onClick={() =>
                                    handleDownload(
                                      details.officialContractKey!,
                                      details.officialContractName || `${contract.contractId}_contrato_oficial.pdf`
                                    )
                                  }
                                  disabled={downloadingKey === details.officialContractKey}
                                  style={{
                                    padding: "10px 14px",
                                    fontSize: "12.5px",
                                    fontWeight: 800,
                                    borderRadius: "10px",
                                    border: "1px solid #6ee7b7",
                                    background: "#ecfdf5",
                                    color: "#065f46",
                                    cursor: "pointer",
                                  }}
                                >
                                  📄 {tr("Contrato PDF", "Contract PDF")}
                                </button>
                              )}

                              <button
                                onClick={() =>
                                  handleDownload(
                                    contract.geojsonKey,
                                    `${contract.contractId}.geojson`
                                  )
                                }
                                disabled={
                                  downloadingKey === contract.geojsonKey ||
                                  !contract.geojsonKey
                                }
                                style={{
                                  padding: "10px 18px",
                                  fontSize: "13px",
                                  fontWeight: 800,
                                  borderRadius: "10px",
                                  border: "none",
                                  background:
                                    "linear-gradient(135deg, #092e20 0%, #134e38 100%)",
                                  color: "#ffffff",
                                  cursor: contract.geojsonKey
                                    ? "pointer"
                                    : "not-allowed",
                                  opacity: contract.geojsonKey ? 1 : 0.6,
                                  boxShadow: "0 4px 12px rgba(9, 46, 32, 0.2)",
                                  transition: "all 0.15s ease",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "7px",
                                }}
                              >
                                {downloadingKey === contract.geojsonKey
                                  ? tr("⏳ Baixando...", "⏳ Downloading...")
                                  : tr("🌐 Baixar GeoJSON (.geojson)", "🌐 Download GeoJSON (.geojson)")}
                              </button>
                            </div>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr
                            style={{
                              background: "var(--bg-subtle)",
                              borderBottom:
                                idx === filteredContracts.length - 1
                                  ? 0
                                  : "1px solid var(--border-hairline, #dce3de)",
                            }}
                          >
                            <td colSpan={5} style={{ padding: "18px 24px" }}>
                              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                                {/* Resumo comercial & regulatório do contrato */}
                                <div
                                  style={{
                                    display: "grid",
                                    gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                                    gap: "10px",
                                    background: "var(--bg-surface)",
                                    border: "1px solid var(--border-hairline)",
                                    borderRadius: "12px",
                                    padding: "14px",
                                  }}
                                >
                                  <div>
                                    <div style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 700 }}>{tr("CLIENTE FINAL", "FINAL CLIENT")}</div>
                                    <div style={{ fontSize: "13.5px", fontWeight: 800, color: "var(--text-primary)" }}>{details?.finalClient || details?.clientName || "—"}</div>
                                  </div>
                                  <div>
                                    <div style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 700 }}>{tr("DATA DO CONTRATO", "CONTRACT DATE")}</div>
                                    <div style={{ fontSize: "13.5px", fontWeight: 800, color: "var(--text-primary)" }}>{details?.contractDate || "—"}</div>
                                  </div>
                                  <div>
                                    <div style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 700 }}>{tr("INCOTERM / ROTA", "INCOTERM / ROUTE")}</div>
                                    <div style={{ fontSize: "13.5px", fontWeight: 800, color: "var(--text-primary)" }}>
                                      {[details?.incoterm, details?.portOfOrigin, details?.destinationPort ? `→ ${details.destinationPort}` : ""].filter(Boolean).join(" ") || "—"}
                                    </div>
                                  </div>
                                  <div>
                                    <div style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 700 }}>{tr("SAFRA", "CROP YEAR")}</div>
                                    <div style={{ fontSize: "13.5px", fontWeight: 800, color: "var(--text-primary)" }}>{details?.harvestYear || "—"}</div>
                                  </div>
                                  <div>
                                    <div style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 700 }}>{tr("SACAS (60 KG)", "BAGS (60 KG)")}</div>
                                    <div style={{ fontSize: "13.5px", fontWeight: 800, color: "var(--text-primary)" }}>{details?.totalBags ? details.totalBags.toLocaleString() : "—"}</div>
                                  </div>
                                  <div>
                                    <div style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 700 }}>{tr("PESO LÍQUIDO", "NET WEIGHT")}</div>
                                    <div style={{ fontSize: "13.5px", fontWeight: 800, color: "var(--text-primary)" }}>{details?.netWeightKg ? `${details.netWeightKg.toLocaleString()} kg` : "—"}</div>
                                  </div>
                                  <div>
                                    <div style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 700 }}>{tr("NCM / HS CODE", "HS / CN CODE")}</div>
                                    <div style={{ fontSize: "13.5px", fontWeight: 800, color: "var(--text-primary)" }}>{details?.ncmCode || "0901.11.10"}</div>
                                  </div>
                                  <div>
                                    <div style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 700 }}>{tr("EMBARQUE", "SHIPMENT")}</div>
                                    <div style={{ fontSize: "13.5px", fontWeight: 800, color: "var(--text-primary)" }}>{details?.shipmentDate || "—"}</div>
                                  </div>
                                  <div>
                                    <div style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 700 }}>{tr("PROTOCOLO DDS TRACES", "TRACES DDS REF.")}</div>
                                    <div style={{ fontSize: "13.5px", fontWeight: 800, color: "var(--status-success)" }}>{details?.ddsReferenceNumber || "—"}</div>
                                  </div>
                                  {details?.requiredDocuments && (
                                    <div style={{ gridColumn: "1 / -1" }}>
                                      <div style={{ fontSize: "11px", color: "var(--text-muted)", fontWeight: 700 }}>{tr("DOCUMENTOS DE EMBARQUE", "SHIPPING DOCUMENTS")}</div>
                                      <div style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--text-secondary)", marginTop: "2px" }}>{details.requiredDocuments}</div>
                                    </div>
                                  )}
                                </div>

                                {/* Lotes e Talhões detalhados */}
                                {details?.lots && details.lots.length > 0 ? (
                                  <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                                    {details.lots.map((lot) => (
                                      <div
                                        key={lot.id || lot.lotNumber}
                                        style={{
                                          background: "var(--bg-surface)",
                                          border: "1px solid var(--border-hairline)",
                                          borderRadius: "10px",
                                          padding: "12px 14px",
                                        }}
                                      >
                                        <div style={{ fontWeight: 800, fontSize: "13px", color: "var(--text-primary)", marginBottom: lot.traceability ? "4px" : "8px" }}>
                                          📦 {tr("Lote", "Lot")}: {lot.lotNumber} · {tr("Região", "Region")}: {lot.region}
                                          {lot.bags ? ` · ${lot.bags} ${tr("sacas", "bags")} (${lot.packKg || 60} kg)` : ""}
                                          {" "}({lot.plots.length} {tr("talhão(ões)", "plot(s)")})
                                        </div>
                                        {lot.traceability && (
                                          <div style={{ fontSize: "12px", color: "var(--text-secondary)", marginBottom: "8px" }}>
                                            🌱 {tr("Rastreabilidade:", "Traceability:")} {lot.traceability}
                                            {lot.finalClient ? ` · ${tr("Cliente Final:", "Final Client:")} ${lot.finalClient}` : ""}
                                          </div>
                                        )}
                                        <div style={{ display: "grid", gap: "6px" }}>
                                          {lot.plots.map((plot) => (
                                            <div
                                              key={plot.plotId}
                                              style={{
                                                display: "flex",
                                                justifyContent: "space-between",
                                                alignItems: "center",
                                                flexWrap: "wrap",
                                                gap: "8px",
                                                padding: "8px 10px",
                                                borderRadius: "8px",
                                                background: "var(--bg-subtle)",
                                                fontSize: "12.5px",
                                              }}
                                            >
                                              <div>
                                                <strong style={{ color: "var(--text-primary)" }}>{plot.plotId}</strong>
                                                <span style={{ color: "var(--text-secondary)", marginLeft: "8px" }}>
                                                  {plot.producer} · {plot.farm} · <strong>{Number(plot.hectares || 0).toFixed(2)} ha</strong>
                                                </span>
                                              </div>
                                              <button
                                                onClick={() =>
                                                  handleDownload(
                                                    plot.targetGeojsonKey || plot.sourceGeojsonKey,
                                                    `${plot.plotId}.geojson`
                                                  )
                                                }
                                                disabled={downloadingKey === (plot.targetGeojsonKey || plot.sourceGeojsonKey)}
                                                style={{
                                                  padding: "5px 10px",
                                                  fontSize: "11.5px",
                                                  fontWeight: 700,
                                                  borderRadius: "7px",
                                                  border: "1px solid var(--border-strong)",
                                                  background: "var(--bg-surface)",
                                                  color: "var(--status-success)",
                                                  cursor: "pointer",
                                                }}
                                              >
                                                ⬇️ GeoJSON
                                              </button>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <div style={{ fontSize: "12.5px", color: "var(--text-muted)" }}>
                                    {tr(
                                      "Nenhum lote detalhado cadastrado para este contrato ainda.",
                                      "No detailed lots registered for this contract yet."
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Bottom Info Banner */}
        <div
          style={{
            marginTop: "32px",
            padding: "20px 24px",
            borderRadius: "14px",
            background: "#ffffff",
            border: "1px solid var(--line, #dce3de)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "16px",
            fontSize: "12.5px",
            color: "var(--muted, #66736d)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
            }}
          >
            <span style={{ color: "#10b981", fontSize: "16px" }}>⚡</span>
            <span>
              {tr("Infraestrutura Global Cloudflare R2 • Links privados assinados com integridade SHA-256.", "Cloudflare R2 Global Storage Infrastructure • Signed private links with SHA-256 integrity.")}
            </span>
          </div>
          <div>© 2026 FAF Coffees. {tr("Todos os direitos reservados.", "All rights reserved.")}</div>
        </div>
      </main>
    </div>
  );
}
