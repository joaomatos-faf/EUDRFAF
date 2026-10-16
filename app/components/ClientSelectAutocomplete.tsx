"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  EuropeanClientRecord,
  getSavedClientsList,
  saveNewCustomClient,
} from "@/app/lib/clientsStore";
import { useTranslation } from "@/app/hooks/useTranslation";

interface ClientSelectAutocompleteProps {
  value: string;
  onChange: (clientName: string) => void;
  label?: string;
  placeholder?: string;
  required?: boolean;
  darkMode?: boolean;
}

const COUNTRY_FLAGS: Record<string, string> = {
  frança: "🇫🇷",
  germany: "🇩🇪",
  alemanha: "🇩🇪",
  suécia: "🇸🇪",
  sweden: "🇸🇪",
  itália: "🇮🇹",
  italy: "🇮🇹",
  "reino unido": "🇬🇧",
  uk: "🇬🇧",
  irlanda: "🇮🇪",
  ireland: "🇮🇪",
  portugal: "🇵🇹",
  áustria: "🇦🇹",
  austria: "🇦🇹",
  tchéquia: "🇨🇿",
  czechia: "🇨🇿",
  suíça: "🇨🇭",
  switzerland: "🇨🇭",
  sérvia: "🇷🇸",
  chipre: "🇨🇾",
  rússia: "🇷🇺",
  holanda: "🇳🇱",
  netherlands: "🇳🇱",
  bélgica: "🇧🇪",
  belgium: "🇧🇪",
  espanha: "🇪🇸",
  spain: "🇪🇸",
  dinamarca: "🇩🇰",
  noruega: "🇳🇴",
  finlândia: "🇫🇮",
  polônia: "🇵🇱",
  europa: "🇪🇺",
};

function getCountryFlag(country = ""): string {
  const norm = country.toLowerCase().trim();
  return COUNTRY_FLAGS[norm] || "🇪🇺";
}

export function ClientSelectAutocomplete({
  value,
  onChange,
  label: labelProp,
  placeholder: placeholderProp,
  required = false,
  darkMode = false,
}: ClientSelectAutocompleteProps) {
  const { tr } = useTranslation();
  const label = labelProp ?? tr("Cliente / Importador Europeu *", "European Client / Importer *");
  const placeholder = placeholderProp ?? tr("Selecione ou pesquise uma empresa...", "Select or search for a company...");
  const [clients, setClients] = useState<EuropeanClientRecord[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [showAddModal, setShowAddModal] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState("");
  const [newCompanyCountry, setNewCompanyCountry] = useState("Alemanha");
  const [errorMsg, setErrorMsg] = useState("");

  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const reloadClients = () => {
    setClients(getSavedClientsList());
  };

  useEffect(() => {
    reloadClients();
  }, []);

  // Fechar dropdown ao clicar fora
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Foco automático no campo de busca ao abrir o dropdown
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    }
  }, [isOpen]);

  const filteredClients = useMemo(() => {
    const q = searchTerm.toLowerCase().trim();
    if (!q) return clients;
    return clients.filter((c) => {
      return (
        c.name.toLowerCase().includes(q) ||
        (c.country && c.country.toLowerCase().includes(q))
      );
    });
  }, [clients, searchTerm]);

  const selectedClientObj = useMemo(() => {
    return clients.find(
      (c) => c.name.toLowerCase().trim() === (value || "").toLowerCase().trim()
    );
  }, [clients, value]);

  const handleSelectClient = (client: EuropeanClientRecord) => {
    onChange(client.name);
    setSearchTerm("");
    setIsOpen(false);
  };

  const handleClearSelection = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange("");
    setSearchTerm("");
  };

  const handleCreateNewCompany = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompanyName.trim()) {
      setErrorMsg(tr("Informe o nome da empresa.", "Enter the company name."));
      return;
    }

    try {
      const created = saveNewCustomClient(newCompanyName, newCompanyCountry);
      reloadClients();
      onChange(created.name);
      setNewCompanyName("");
      setNewCompanyCountry("Alemanha");
      setShowAddModal(false);
      setIsOpen(false);
      setErrorMsg("");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : tr("Erro ao adicionar empresa.", "Error adding the company.");
      setErrorMsg(msg);
    }
  };

  return (
    <div ref={containerRef} style={{ position: "relative", width: "100%" }}>
      {label && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "6px",
          }}
        >
          <label
            style={{
              fontSize: "12px",
              fontWeight: 700,
              color: darkMode ? "#a7f3d0" : "var(--forest-950, #0f261e)",
              display: "flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <span style={{ fontSize: "14px" }}>🏢</span>
            <span>{label}</span>
          </label>
          <button
            type="button"
            onClick={() => {
              setNewCompanyName(searchTerm);
              setShowAddModal(true);
            }}
            style={{
              background: "transparent",
              border: "none",
              color: darkMode ? "#34d399" : "#059669",
              fontSize: "11.5px",
              fontWeight: 700,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
              padding: "2px 6px",
              borderRadius: "4px",
              transition: "color 0.15s ease",
            }}
          >
            <span>➕</span> {tr("Nova Empresa", "New Company")}
          </button>
        </div>
      )}

      {/* Input de Seleção / Dropdown Trigger */}
      <div style={{ position: "relative" }}>
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          style={{
            width: "100%",
            padding: "11px 14px",
            borderRadius: "10px",
            border: value
              ? "1.5px solid #10b981"
              : isOpen
              ? "1.5px solid #34d399"
              : darkMode
              ? "1px solid rgba(52, 211, 153, 0.3)"
              : "1px solid var(--line-strong, #cbd5e1)",
            background: value
              ? darkMode
                ? "rgba(16, 185, 129, 0.18)"
                : "#f0fdf4"
              : darkMode
              ? "#081611"
              : "#ffffff",
            fontSize: "13.5px",
            textAlign: "left",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            cursor: "pointer",
            boxShadow: isOpen
              ? "0 0 0 3px rgba(16, 185, 129, 0.25)"
              : "0 1px 2px rgba(0, 0, 0, 0.04)",
            transition: "all 0.15s ease",
            outline: "none",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              flex: 1,
            }}
          >
            {value ? (
              <>
                <span style={{ fontSize: "15px" }}>
                  {getCountryFlag(selectedClientObj?.country)}
                </span>
                <span
                  style={{
                    fontWeight: 700,
                    color: darkMode ? "#ffffff" : "var(--forest-950, #0f261e)",
                    fontSize: "13.5px",
                  }}
                >
                  {value}
                </span>
                {selectedClientObj?.country && (
                  <span
                    style={{
                      fontSize: "11px",
                      background: darkMode
                        ? "rgba(52, 211, 153, 0.2)"
                        : "rgba(16, 185, 129, 0.14)",
                      color: darkMode ? "#6ee7b7" : "#065f46",
                      padding: "2px 8px",
                      borderRadius: "6px",
                      fontWeight: 700,
                      letterSpacing: "0.2px",
                    }}
                  >
                    {selectedClientObj.country}
                  </span>
                )}
              </>
            ) : (
              <span
                style={{
                  color: darkMode ? "#64748b" : "var(--muted, #64748b)",
                  fontWeight: 500,
                }}
              >
                {placeholder}
              </span>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
            {value && (
              <span
                onClick={handleClearSelection}
                title={tr("Limpar seleção", "Clear selection")}
                style={{
                  fontSize: "12px",
                  color: darkMode ? "#94a3b8" : "#94a3b8",
                  padding: "2px 6px",
                  borderRadius: "4px",
                  cursor: "pointer",
                  transition: "color 0.15s ease",
                }}
              >
                ✕
              </span>
            )}
            <span
              style={{
                fontSize: "11px",
                color: value
                  ? "#34d399"
                  : darkMode
                  ? "#64748b"
                  : "var(--muted, #94a3b8)",
                transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                transition: "transform 0.15s ease",
              }}
            >
              ▼
            </span>
          </div>
        </button>

        {required && (
          <input
            type="text"
            value={value}
            required={required}
            onChange={() => {}}
            style={{
              position: "absolute",
              opacity: 0,
              pointerEvents: "none",
              bottom: 0,
              left: 0,
              width: "100%",
              height: 0,
            }}
          />
        )}
      </div>

      {/* Floating Dropdown Menu */}
      {isOpen && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            left: 0,
            right: 0,
            zIndex: 999,
            background: darkMode ? "#0b1d17" : "#ffffff",
            border: darkMode
              ? "1px solid rgba(52, 211, 153, 0.3)"
              : "1px solid #e2e8f0",
            borderRadius: "14px",
            boxShadow: darkMode
              ? "0 16px 40px rgba(0, 0, 0, 0.8)"
              : "0 12px 36px -4px rgba(15, 38, 30, 0.15), 0 4px 12px -2px rgba(15, 38, 30, 0.08)",
            overflow: "hidden",
            maxHeight: "360px",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {/* Search Box */}
          <div
            style={{
              padding: "10px 12px",
              borderBottom: darkMode
                ? "1px solid rgba(52, 211, 153, 0.15)"
                : "1px solid #f1f5f9",
              background: darkMode ? "#06130e" : "#f8fafc",
            }}
          >
            <div style={{ position: "relative" }}>
              <span
                style={{
                  position: "absolute",
                  left: "10px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  fontSize: "13px",
                  color: "#94a3b8",
                }}
              >
                🔍
              </span>
              <input
                ref={searchInputRef}
                type="text"
                placeholder={tr("Buscar cliente europeu ou país...", "Search European client or country...")}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px 10px 8px 32px",
                  fontSize: "13px",
                  borderRadius: "8px",
                  border: darkMode
                    ? "1px solid rgba(52, 211, 153, 0.3)"
                    : "1px solid #cbd5e1",
                  outline: "none",
                  background: darkMode ? "#081611" : "#ffffff",
                  color: darkMode ? "#ffffff" : "#1e293b",
                  fontWeight: 500,
                }}
              />
            </div>
          </div>

          {/* List of Clients */}
          <div
            style={{
              overflowY: "auto",
              flex: 1,
              padding: "6px 0",
              maxHeight: "240px",
            }}
          >
            {filteredClients.length === 0 ? (
              <div
                style={{
                  padding: "24px 16px",
                  textAlign: "center",
                  color: "#64748b",
                  fontSize: "13px",
                }}
              >
                <p style={{ margin: "0 0 10px", fontWeight: 500 }}>
                  {tr("Nenhuma empresa encontrada para", "No company found for")} &quot;{searchTerm}&quot;.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setNewCompanyName(searchTerm);
                    setShowAddModal(true);
                    setIsOpen(false);
                  }}
                  style={{
                    background:
                      "linear-gradient(135deg, #092e20 0%, #134e38 100%)",
                    color: "#ffffff",
                    border: "none",
                    padding: "8px 14px",
                    borderRadius: "8px",
                    fontSize: "12px",
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 2px 6px rgba(9, 46, 32, 0.2)",
                  }}
                >
                  ➕ {tr("Cadastrar", "Register")} &quot;{searchTerm}&quot;
                </button>
              </div>
            ) : (
              filteredClients.map((client) => {
                const isSelected =
                  (value || "").toLowerCase().trim() ===
                  client.name.toLowerCase().trim();
                const flag = getCountryFlag(client.country);

                return (
                  <button
                    key={client.name}
                    type="button"
                    onClick={() => handleSelectClient(client)}
                    style={{
                      width: "100%",
                      padding: "9px 14px",
                      border: "none",
                      background: isSelected
                        ? darkMode
                          ? "rgba(16, 185, 129, 0.25)"
                          : "#ecfdf5"
                        : "transparent",
                      color: isSelected
                        ? darkMode
                          ? "#34d399"
                          : "#065f46"
                        : darkMode
                        ? "#f1f5f9"
                        : "#1e293b",
                      fontSize: "13px",
                      fontWeight: isSelected ? 800 : 500,
                      textAlign: "left",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      cursor: "pointer",
                      transition: "background 0.12s ease",
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected)
                        (e.currentTarget as HTMLButtonElement).style.background =
                          darkMode ? "rgba(52, 211, 153, 0.12)" : "#f8fafc";
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected)
                        (e.currentTarget as HTMLButtonElement).style.background =
                          "transparent";
                    }}
                  >
                    <span
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <span style={{ fontSize: "14px" }}>{flag}</span>
                      <span>{client.name}</span>
                    </span>
                    <span
                      style={{
                        fontSize: "11px",
                        color: isSelected
                          ? darkMode
                            ? "#34d399"
                            : "#065f46"
                          : darkMode
                          ? "#94a3b8"
                          : "#64748b",
                        background: isSelected
                          ? darkMode
                            ? "rgba(16, 185, 129, 0.3)"
                            : "rgba(16, 185, 129, 0.18)"
                          : darkMode
                          ? "rgba(255, 255, 255, 0.06)"
                          : "#f1f5f9",
                        padding: "2px 8px",
                        borderRadius: "6px",
                        fontWeight: 600,
                      }}
                    >
                      {client.country || tr("Europa", "Europe")}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Bar */}
          <div
            style={{
              padding: "10px 14px",
              borderTop: darkMode
                ? "1px solid rgba(52, 211, 153, 0.15)"
                : "1px solid #f1f5f9",
              background: darkMode ? "#06130e" : "#f8fafc",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span
              style={{
                fontSize: "11.5px",
                color: darkMode ? "#94a3b8" : "#64748b",
                fontWeight: 600,
              }}
            >
              🇪🇺 {clients.length} {tr("empresas europeias cadastradas", "European companies registered")}
            </span>
            <button
              type="button"
              onClick={() => {
                setShowAddModal(true);
                setIsOpen(false);
              }}
              style={{
                background: "transparent",
                border: "none",
                color: darkMode ? "#34d399" : "#059669",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer",
                padding: "4px 6px",
                display: "inline-flex",
                alignItems: "center",
                gap: "3px",
              }}
            >
              <span>➕</span> {tr("Cadastrar Nova", "Register New")}
            </button>
          </div>
        </div>
      )}

      {/* Modal / Backdrop para Cadastrar Nova Empresa */}
      {showAddModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(4, 12, 9, 0.75)",
            backdropFilter: "blur(8px)",
            display: "grid",
            placeItems: "center",
            padding: "16px",
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "440px",
              background: darkMode ? "#0b1d17" : "#ffffff",
              borderRadius: "16px",
              padding: "26px",
              boxShadow: "0 24px 48px rgba(0, 0, 0, 0.6)",
              border: darkMode
                ? "1px solid rgba(52, 211, 153, 0.3)"
                : "1px solid rgba(255, 255, 255, 0.8)",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "18px",
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: 800,
                    color: "var(--orange-500, #d77442)",
                    letterSpacing: ".08em",
                    textTransform: "uppercase",
                  }}
                >
                  FAF EUDR • {tr("BASE DE CLIENTES", "CLIENT DATABASE")}
                </span>
                <h3
                  style={{
                    margin: "2px 0 0",
                    fontSize: "17px",
                    color: darkMode ? "#ffffff" : "var(--forest-950, #0f261e)",
                    fontWeight: 800,
                  }}
                >
                  🏢 {tr("Cadastrar Empresa Europeia", "Register European Company")}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setErrorMsg("");
                }}
                style={{
                  background: darkMode
                    ? "rgba(255, 255, 255, 0.1)"
                    : "#f1f5f9",
                  border: "none",
                  width: "32px",
                  height: "32px",
                  borderRadius: "50%",
                  fontSize: "14px",
                  cursor: "pointer",
                  color: darkMode ? "#ffffff" : "#64748b",
                  display: "grid",
                  placeItems: "center",
                }}
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleCreateNewCompany}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "14px",
              }}
            >
              <label
                style={{
                  fontSize: "12px",
                  fontWeight: 700,
                  color: darkMode ? "#a7f3d0" : "var(--forest-950, #0f261e)",
                }}
              >
                {tr("Nome da Empresa / Torrefação *", "Company / Roaster Name *")}
                <input
                  type="text"
                  placeholder="Ex: Nordic Roastery AB"
                  value={newCompanyName}
                  onChange={(e) => setNewCompanyName(e.target.value)}
                  autoFocus
                  required
                  style={{
                    width: "100%",
                    marginTop: "5px",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: darkMode
                      ? "1px solid rgba(52, 211, 153, 0.3)"
                      : "1px solid #cbd5e1",
                    background: darkMode ? "#081611" : "#ffffff",
                    color: darkMode ? "#ffffff" : "#1e293b",
                    fontSize: "13.5px",
                    outline: "none",
                  }}
                />
              </label>

              <label
                style={{
                  fontSize: "12px",
                  fontWeight: 700,
                  color: darkMode ? "#a7f3d0" : "var(--forest-950, #0f261e)",
                }}
              >
                {tr("País Europeu de Destino", "European Destination Country")}
                <input
                  type="text"
                  placeholder={tr("Ex: Alemanha, França, Suécia, Holanda...", "e.g. Germany, France, Sweden, Netherlands...")}
                  value={newCompanyCountry}
                  onChange={(e) => setNewCompanyCountry(e.target.value)}
                  style={{
                    width: "100%",
                    marginTop: "5px",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: darkMode
                      ? "1px solid rgba(52, 211, 153, 0.3)"
                      : "1px solid #cbd5e1",
                    background: darkMode ? "#081611" : "#ffffff",
                    color: darkMode ? "#ffffff" : "#1e293b",
                    fontSize: "13.5px",
                    outline: "none",
                  }}
                />
              </label>

              {errorMsg && (
                <div
                  style={{
                    padding: "8px 12px",
                    background: "rgba(239, 68, 68, 0.15)",
                    borderRadius: "8px",
                    border: "1px solid rgba(239, 68, 68, 0.3)",
                    color: "#fca5a5",
                    fontSize: "12px",
                    fontWeight: 600,
                  }}
                >
                  {errorMsg}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  gap: "10px",
                  marginTop: "6px",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setErrorMsg("");
                  }}
                  style={{
                    flex: 1,
                    padding: "11px",
                    borderRadius: "8px",
                    border: darkMode
                      ? "1px solid rgba(52, 211, 153, 0.2)"
                      : "1px solid #cbd5e1",
                    background: darkMode ? "#06130e" : "#f8fafc",
                    color: darkMode ? "#94a3b8" : "#475569",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {tr("Cancelar", "Cancel")}
                </button>
                <button
                  type="submit"
                  style={{
                    flex: 1.2,
                    padding: "11px",
                    borderRadius: "8px",
                    border: "none",
                    background:
                      "linear-gradient(135deg, #059669 0%, #10b981 100%)",
                    color: "#ffffff",
                    fontSize: "13px",
                    fontWeight: 700,
                    cursor: "pointer",
                    boxShadow: "0 4px 12px rgba(16, 185, 129, 0.3)",
                  }}
                >
                  {tr("Salvar e Selecionar", "Save and Select")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
