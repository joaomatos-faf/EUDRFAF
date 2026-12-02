"use client";

import { useState, type ChangeEvent } from "react";
import { ClientSelectAutocomplete } from "../ClientSelectAutocomplete";
import { LotEditor } from "./LotEditor";
import type { DraftLotItem } from "./types";
import type { PlotMasterRecord } from "@/app/lib/plotMasterData";
import type { ContractMetadata, ContractRecord } from "@/app/lib/contractStore";
import { getSavedClientsList } from "@/app/lib/clientsStore";
import { extractContractMetadataFromPdf } from "@/app/lib/pdfContractParser";
import { useTranslation } from "@/app/hooks/useTranslation";

interface ContractFormProps {
  lots: DraftLotItem[];
  contractCode: string;
  clientName: string;
  metadata: ContractMetadata;
  officialPdfFile: File | null;
  grandTotalHectares: number;
  totalPlotsCount: number;
  isSaving: boolean;
  editingContractId: string | null;
  plotMasterList: PlotMasterRecord[];
  contracts: ContractRecord[];
  loggedUserKey?: string;
  lotsContainerRef: React.RefObject<HTMLDivElement | null>;
  onContractCodeChange: (value: string) => void;
  onClientNameChange: (value: string) => void;
  onMetadataChange: <K extends keyof ContractMetadata>(field: K, value: ContractMetadata[K]) => void;
  onOfficialPdfChange: (file: File | null) => void;
  onApplyExtractedLots?: (newLots: DraftLotItem[]) => void;
  onSave: () => void;
  onCancel: () => void;
  onAddLot: () => void;
  onToggleCollapseLot: (index: number) => void;
  onRemoveLot: (index: number) => void;
  onLotChange: (index: number, field: keyof Omit<DraftLotItem, "plots" | "isCollapsed">, value: string) => void;
  onAddPlotToLot: (lotIndex: number) => void;
  onRemovePlotFromLot: (lotIndex: number, plotIndex: number) => void;
  onPlotIdChange: (lotIndex: number, plotIndex: number, value: string) => void;
  onSelectPlot: (lotIndex: number, plotIndex: number, plot: PlotMasterRecord) => void;
  onPlotFieldChange: (lotIndex: number, plotIndex: number, field: "producer" | "supplier" | "farm" | "hectares", value: string | number) => void;
  onAddMultiplePlotsToLot: (lotIdx: number, plotsToAdd: PlotMasterRecord[]) => void;
}

export function ContractForm({
  lots,
  contractCode,
  clientName,
  metadata,
  officialPdfFile,
  grandTotalHectares,
  totalPlotsCount,
  isSaving,
  editingContractId,
  plotMasterList,
  contracts,
  loggedUserKey = "usuario",
  lotsContainerRef,
  onContractCodeChange,
  onClientNameChange,
  onMetadataChange,
  onOfficialPdfChange,
  onApplyExtractedLots,
  onSave,
  onCancel,
  onAddLot,
  onToggleCollapseLot,
  onRemoveLot,
  onLotChange,
  onAddPlotToLot,
  onRemovePlotFromLot,
  onPlotIdChange,
  onSelectPlot,
  onPlotFieldChange,
  onAddMultiplePlotsToLot,
}: ContractFormProps) {
  const { tr } = useTranslation();
  const [pdfFeedback, setPdfFeedback] = useState<string>("");
  const [isParsingPdf, setIsParsingPdf] = useState(false);

  const handleOfficialPdfSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    onOfficialPdfChange(file);
    if (!file) {
      setPdfFeedback("");
      return;
    }

    setIsParsingPdf(true);
    try {
      const internalClients = getSavedClientsList();
      const extracted = await extractContractMetadataFromPdf(file, internalClients);
      onMetadataChange("officialContractName", file.name);
      if (extracted.contractCode) {
        onContractCodeChange(extracted.contractCode);
      }
      if (extracted.clientName) {
        onClientNameChange(extracted.clientName);
      }
      if (extracted.contractDate) {
        onMetadataChange("contractDate", extracted.contractDate);
      }
      if (extracted.harvestYear) {
        onMetadataChange("harvestYear", extracted.harvestYear);
      }
      if (extracted.totalBags) {
        onMetadataChange("totalBags", extracted.totalBags);
      }
      if (extracted.netWeightKg) {
        onMetadataChange("netWeightKg", extracted.netWeightKg);
      }
      if (extracted.ncmCode || !metadata.ncmCode) {
        onMetadataChange("ncmCode", extracted.ncmCode || "0901.11.10");
      }
      if (extracted.incoterm) {
        onMetadataChange("incoterm", extracted.incoterm);
      }
      if (extracted.portOfOrigin) {
        onMetadataChange("portOfOrigin", extracted.portOfOrigin);
      }
      if (extracted.destinationPort) {
        onMetadataChange("destinationPort", extracted.destinationPort);
      }
      if (extracted.consignee) {
        onMetadataChange("consignee", extracted.consignee);
      }
      if (extracted.finalClient || extracted.clientName) {
        onMetadataChange("finalClient", extracted.finalClient || extracted.clientName || "");
      }
      if (extracted.shipmentDate) {
        onMetadataChange("shipmentDate", extracted.shipmentDate);
      }
      if (extracted.ddsReferenceNumber) {
        onMetadataChange("ddsReferenceNumber", extracted.ddsReferenceNumber);
      }
      if (extracted.requiredDocuments) {
        onMetadataChange("requiredDocuments", extracted.requiredDocuments);
      }

      // Auto-popula os lotes extraídos da tabela do contrato (ex: FAF-7880, FAF-7981)
      if (extracted.lots.length > 0 && onApplyExtractedLots) {
        const draftLots: DraftLotItem[] = extracted.lots.map((extLot) => {
          const normProducer = (extLot.producerHint || "").toLowerCase().trim();
          const normFarm = (extLot.farmHint || "").toLowerCase().trim();

          // Tenta localizar talhões correspondentes na base mestra
          const matchedMasterPlots =
            normProducer || normFarm
              ? plotMasterList.filter((mp) => {
                  const pProd = (mp.producer || "").toLowerCase();
                  const pFarm = (mp.farm || "").toLowerCase();
                  return (
                    (normProducer.length >= 4 && pProd.includes(normProducer)) ||
                    (normFarm.length >= 4 && pFarm.includes(normFarm))
                  );
                })
              : [];

          const plots =
            matchedMasterPlots.length > 0
              ? matchedMasterPlots.slice(0, 12).map((mp) => ({
                  plotId: mp.plotId,
                  producer: mp.producer,
                  supplier: mp.supplier || mp.producer,
                  farm: mp.farm,
                  hectares: Number(mp.hectares) || 0,
                }))
              : [
                  {
                    plotId: "",
                    producer: extLot.producerHint || "",
                    supplier: extLot.producerHint || "",
                    farm: extLot.farmHint || "",
                    hectares: 0,
                  },
                ];

          return {
            lotNumber: extLot.lotNumber,
            region: extLot.region === "GERAL" ? "" : extLot.region,
            plots,
            isCollapsed: false,
            finalClient: extLot.finalClient,
            traceability: extLot.traceability,
            packKg: extLot.packKg,
            bags: extLot.bags,
            poRef: extLot.poRef,
          };
        });
        onApplyExtractedLots(draftLots);
      }

      const summaryParts: string[] = [];
      if (extracted.contractCode) summaryParts.push(extracted.contractCode);
      if (extracted.matchedClient) {
        const { matchedName, matchedFrom } = extracted.matchedClient;
        if (matchedName.toLowerCase() !== matchedFrom.toLowerCase()) {
          summaryParts.push(
            `${matchedName} (${tr("associado de", "matched from")} "${matchedFrom}")`
          );
        } else {
          summaryParts.push(`${matchedName} (${tr("lista interna", "internal list")})`);
        }
      } else if (extracted.clientName) {
        summaryParts.push(extracted.clientName);
      }
      if (extracted.contractDate) summaryParts.push(extracted.contractDate);
      if (extracted.harvestYear) summaryParts.push(`${tr("Safra", "Crop")} ${extracted.harvestYear}`);
      if (extracted.lots.length > 0) {
        summaryParts.push(
          `${extracted.lots.length} ${tr("lote(s)", "lot(s)")} (${extracted.lots.map((l) => l.lotNumber).join(", ")})`
        );
      }
      if (extracted.totalBags) summaryParts.push(`${extracted.totalBags} ${tr("sacas", "bags")}`);
      if (extracted.incoterm || extracted.portOfOrigin || extracted.destinationPort) {
        summaryParts.push(
          [extracted.incoterm, extracted.portOfOrigin, extracted.destinationPort ? `→ ${extracted.destinationPort}` : ""]
            .filter(Boolean)
            .join(" ")
        );
      }

      setPdfFeedback(
        summaryParts.length > 0
          ? `${tr("Leitura inteligente concluída:", "Smart PDF extraction complete:")} ${summaryParts.join(" · ")}`
          : tr(
              `PDF anexado (${file.name}). Nenhum texto estruturado detectado — preencha os campos abaixo.`,
              `PDF attached (${file.name}). No structured text detected — fill in the fields below.`
            )
      );
    } catch {
      setPdfFeedback(
        tr(
          `PDF anexado (${file.name}). Preencha os campos do contrato abaixo.`,
          `PDF attached (${file.name}). Fill in the contract fields below.`
        )
      );
    } finally {
      setIsParsingPdf(false);
    }
  };
  const hasPreviewablePdf = Boolean(officialPdfFile || metadata.officialContractKey);

  const handleViewOfficialPdf = () => {
    if (officialPdfFile) {
      const objectUrl = URL.createObjectURL(officialPdfFile);
      window.open(objectUrl, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
      return;
    }
    if (metadata.officialContractKey) {
      const url = `/api/r2/download?key=${encodeURIComponent(metadata.officialContractKey)}&raw=true`;
      window.open(url, "_blank", "noopener,noreferrer");
    }
  };

  const isContractCodeDuplicate =
    !editingContractId && contractCode.trim()
      ? contracts.some(
          (c) =>
            c.contractCode.trim().toUpperCase() ===
            contractCode.trim().toUpperCase()
        )
      : false;

  return (
    <div style={{ background: "rgba(15, 23, 42, 0.6)", borderRadius: "16px", padding: "24px" }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "24px",
          marginBottom: "24px",
        }}
      >
        <label>
          <small style={{ display: "block", marginBottom: "6px", color: "#94a3b8", fontSize: "12px" }}>
            {tr("Cliente *", "Client *")}
          </small>
          <ClientSelectAutocomplete
            value={clientName}
            onChange={onClientNameChange}
            placeholder={tr("Selecione o cliente...", "Select the client...")}
            darkMode={true}
          />
        </label>
        <label>
          <small style={{ display: "block", marginBottom: "6px", color: "#94a3b8", fontSize: "12px" }}>
            {tr("Código do Contrato *", "Contract Code *")}
          </small>
          <input
            type="text"
            value={contractCode}
            onChange={(e) => onContractCodeChange(e.target.value.toUpperCase())}
            placeholder="Ex: FAF-CA-2026-001"
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: "8px",
              border: isContractCodeDuplicate
                ? "1.5px solid #f87171"
                : "1px solid rgba(52, 211, 153, 0.3)",
              background: "rgba(30, 41, 59, 0.6)",
              color: "#e2e8f0",
              fontSize: "13px",
              fontWeight: 700,
            }}
          />
          {isContractCodeDuplicate && (
            <small style={{ color: "#f87171", fontSize: "11px", display: "block", marginTop: "4px" }}>
              ⚠️ {tr("Código já existe. Informe um código diferente.", "This code already exists. Enter a different code.")}
            </small>
          )}
        </label>
      </div>

      {/* Anexo do Contrato Oficial (PDF) + Dados pertinentes para a tela do importador */}
      <div
        style={{
          background: "rgba(30, 41, 59, 0.55)",
          border: "1px solid rgba(52, 211, 153, 0.22)",
          borderRadius: "14px",
          padding: "16px",
          marginBottom: "24px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            marginBottom: "14px",
          }}
        >
          <div>
            <strong style={{ fontSize: "13px", color: "#e2e8f0", display: "block" }}>
              📄 {tr("Contrato Oficial (PDF) & Dados para o Importador", "Official Contract (PDF) & Importer Details")}
            </strong>
            <small style={{ color: "#94a3b8", fontSize: "11.5px" }}>
              {tr(
                "Anexe o PDF oficial para extrair dados automaticamente e disponibilizá-los no Portal do Cliente.",
                "Attach the official PDF to auto-extract details and display them in the Client Portal."
              )}
            </small>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            {hasPreviewablePdf && (
              <button
                type="button"
                onClick={handleViewOfficialPdf}
                title={tr("Visualizar PDF enviado", "View uploaded PDF")}
                aria-label={tr("Visualizar PDF enviado", "View uploaded PDF")}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "8px 12px",
                  borderRadius: "8px",
                  background: "rgba(59, 130, 246, 0.16)",
                  border: "1px solid rgba(96, 165, 250, 0.4)",
                  color: "#93c5fd",
                  fontSize: "12px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <span>{tr("Visualizar PDF", "View PDF")}</span>
              </button>
            )}
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "8px 14px",
                borderRadius: "8px",
                background: "rgba(16, 185, 129, 0.16)",
                border: "1px solid rgba(52, 211, 153, 0.4)",
                color: "#6ee7b7",
                fontSize: "12px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <span>
                {isParsingPdf
                  ? `⏳ ${tr("Lendo PDF...", "Reading PDF...")}`
                  : `📎 ${officialPdfFile || metadata.officialContractName ? tr("Trocar PDF", "Replace PDF") : tr("Anexar & Ler Contrato PDF", "Attach & Read Contract PDF")}`}
              </span>
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={handleOfficialPdfSelect}
                style={{ display: "none" }}
              />
            </label>
          </div>
        </div>

        {(pdfFeedback || metadata.officialContractName) && (
          <div
            style={{
              padding: "8px 12px",
              borderRadius: "8px",
              background: "rgba(16, 185, 129, 0.1)",
              border: "1px solid rgba(16, 185, 129, 0.25)",
              color: "#6ee7b7",
              fontSize: "12px",
              marginBottom: "14px",
            }}
          >
            ✅ {pdfFeedback || `${tr("Documento anexado:", "Attached document:")} ${metadata.officialContractName}`}
          </div>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: "12px",
          }}
        >
          <label>
            <small style={{ display: "block", marginBottom: "4px", color: "#94a3b8", fontSize: "11px" }}>
              {tr("Cliente Final (Torrefação)", "Final Client (Roastery)")}
            </small>
            <input
              type="text"
              value={metadata.finalClient || ""}
              onChange={(e) => onMetadataChange("finalClient", e.target.value)}
              placeholder="Ex: MERON Roastery & Coffee Lab"
              style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(148,163,184,0.25)", background: "rgba(15,23,42,0.7)", color: "#e2e8f0", fontSize: "12.5px" }}
            />
          </label>

          <label>
            <small style={{ display: "block", marginBottom: "4px", color: "#94a3b8", fontSize: "11px" }}>
              {tr("Data do Contrato", "Contract Date")}
            </small>
            <input
              type="date"
              value={metadata.contractDate || ""}
              onChange={(e) => onMetadataChange("contractDate", e.target.value)}
              style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(148,163,184,0.25)", background: "rgba(15,23,42,0.7)", color: "#e2e8f0", fontSize: "12.5px" }}
            />
          </label>

          <label>
            <small style={{ display: "block", marginBottom: "4px", color: "#94a3b8", fontSize: "11px" }}>
              {tr("Incoterm", "Incoterm")}
            </small>
            <input
              type="text"
              value={metadata.incoterm || ""}
              onChange={(e) => onMetadataChange("incoterm", e.target.value.toUpperCase())}
              placeholder="Ex: FOB"
              style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(148,163,184,0.25)", background: "rgba(15,23,42,0.7)", color: "#e2e8f0", fontSize: "12.5px" }}
            />
          </label>

          <label>
            <small style={{ display: "block", marginBottom: "4px", color: "#94a3b8", fontSize: "11px" }}>
              {tr("Porto de Origem", "Port of Origin")}
            </small>
            <input
              type="text"
              value={metadata.portOfOrigin || ""}
              onChange={(e) => onMetadataChange("portOfOrigin", e.target.value)}
              placeholder="Ex: Santos"
              style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(148,163,184,0.25)", background: "rgba(15,23,42,0.7)", color: "#e2e8f0", fontSize: "12.5px" }}
            />
          </label>

          <label>
            <small style={{ display: "block", marginBottom: "4px", color: "#94a3b8", fontSize: "11px" }}>
              {tr("Safra / Colheita", "Crop Year")}
            </small>
            <input
              type="text"
              value={metadata.harvestYear || ""}
              onChange={(e) => onMetadataChange("harvestYear", e.target.value)}
              placeholder="Ex: 2025/2026"
              style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(148,163,184,0.25)", background: "rgba(15,23,42,0.7)", color: "#e2e8f0", fontSize: "12.5px" }}
            />
          </label>

          <label>
            <small style={{ display: "block", marginBottom: "4px", color: "#94a3b8", fontSize: "11px" }}>
              {tr("Qtd. Sacas (60 kg)", "Bags (60 kg)")}
            </small>
            <input
              type="number"
              min={0}
              value={metadata.totalBags ?? ""}
              onChange={(e) => {
                const bags = e.target.value ? Number(e.target.value) : undefined;
                onMetadataChange("totalBags", bags);
                if (bags && !metadata.netWeightKg) {
                  onMetadataChange("netWeightKg", bags * 60);
                }
              }}
              placeholder="Ex: 320"
              style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(148,163,184,0.25)", background: "rgba(15,23,42,0.7)", color: "#e2e8f0", fontSize: "12.5px" }}
            />
          </label>

          <label>
            <small style={{ display: "block", marginBottom: "4px", color: "#94a3b8", fontSize: "11px" }}>
              {tr("Peso Líquido (kg)", "Net Weight (kg)")}
            </small>
            <input
              type="number"
              min={0}
              value={metadata.netWeightKg ?? ""}
              onChange={(e) => onMetadataChange("netWeightKg", e.target.value ? Number(e.target.value) : undefined)}
              placeholder="Ex: 19200"
              style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(148,163,184,0.25)", background: "rgba(15,23,42,0.7)", color: "#e2e8f0", fontSize: "12.5px" }}
            />
          </label>

          <label>
            <small style={{ display: "block", marginBottom: "4px", color: "#94a3b8", fontSize: "11px" }}>
              {tr("Código NCM / HS", "HS / CN Code")}
            </small>
            <input
              type="text"
              value={metadata.ncmCode || ""}
              onChange={(e) => onMetadataChange("ncmCode", e.target.value)}
              placeholder="0901.11.10"
              style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(148,163,184,0.25)", background: "rgba(15,23,42,0.7)", color: "#e2e8f0", fontSize: "12.5px" }}
            />
          </label>

          <label>
            <small style={{ display: "block", marginBottom: "4px", color: "#94a3b8", fontSize: "11px" }}>
              {tr("Porto / Destino", "Destination Port")}
            </small>
            <input
              type="text"
              value={metadata.destinationPort || ""}
              onChange={(e) => onMetadataChange("destinationPort", e.target.value)}
              placeholder="Ex: Antwerp / Hamburg"
              style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(148,163,184,0.25)", background: "rgba(15,23,42,0.7)", color: "#e2e8f0", fontSize: "12.5px" }}
            />
          </label>

          <label>
            <small style={{ display: "block", marginBottom: "4px", color: "#94a3b8", fontSize: "11px" }}>
              {tr("Data de Embarque", "Shipment Date")}
            </small>
            <input
              type="date"
              value={metadata.shipmentDate || ""}
              onChange={(e) => onMetadataChange("shipmentDate", e.target.value)}
              style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(148,163,184,0.25)", background: "rgba(15,23,42,0.7)", color: "#e2e8f0", fontSize: "12.5px" }}
            />
          </label>

          <label style={{ gridColumn: "span 2" }}>
            <small style={{ display: "block", marginBottom: "4px", color: "#94a3b8", fontSize: "11px" }}>
              {tr("Protocolo DDS TRACES NT (opcional)", "TRACES NT DDS Reference (optional)")}
            </small>
            <input
              type="text"
              value={metadata.ddsReferenceNumber || ""}
              onChange={(e) => onMetadataChange("ddsReferenceNumber", e.target.value.toUpperCase())}
              placeholder="Ex: 26BRXXXXXXXXXXXX"
              style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid rgba(148,163,184,0.25)", background: "rgba(15,23,42,0.7)", color: "#e2e8f0", fontSize: "12.5px" }}
            />
          </label>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "12px 16px",
          background: "rgba(30, 41, 59, 0.5)",
          borderRadius: "12px",
          marginBottom: "24px",
        }}
      >
        <div>
          <p style={{ margin: 0, fontSize: "12px", color: "#94a3b8" }}>
            <strong>{lots.length}</strong> {tr("lotes", "lots")} · <strong>{totalPlotsCount}</strong> {tr("talhões", "plots")}
          </p>
        </div>
        <div style={{ textAlign: "right" }}>
          <p style={{ margin: 0, fontSize: "12px", color: "#94a3b8" }}>
            {tr("Total de área", "Total area")}
          </p>
          <p style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#34d399" }}>
            {grandTotalHectares.toFixed(2)} ha
          </p>
        </div>
      </div>

      <div ref={lotsContainerRef} style={{ marginBottom: "24px" }}>
        {lots.map((lot, index) => (
          <LotEditor
            key={`${lot.lotNumber}-${index}`}
            lot={lot}
            lotIndex={index}
            plotMasterList={plotMasterList}
            onToggleCollapse={onToggleCollapseLot}
            onRemove={onRemoveLot}
            onChange={onLotChange}
            onAddPlot={onAddPlotToLot}
            onRemovePlot={onRemovePlotFromLot}
            onPlotIdChange={onPlotIdChange}
            onSelectPlot={onSelectPlot}
            onPlotFieldChange={onPlotFieldChange}
            onAddMultiplePlots={onAddMultiplePlotsToLot}
          />
        ))}
      </div>

      <div style={{ display: "flex", gap: "12px", marginBottom: "24px" }}>
        <button
          type="button"
          onClick={onAddLot}
          style={{
            flex: 1,
            padding: "12px",
            background: "rgba(52, 211, 153, 0.1)",
            border: "1px solid rgba(52, 211, 153, 0.2)",
            color: "#34d399",
            borderRadius: "8px",
            cursor: "pointer",
            fontSize: "13px",
            fontWeight: 600,
          }}
        >
          + {tr("Adicionar Lote", "Add Lot")}
        </button>
        
        <button
          type="button"
          onClick={onCancel}
          style={{
            padding: "12px 16px",
            background: "rgba(239, 68, 68, 0.15)",
            border: "1px solid rgba(239, 68, 68, 0.3)",
            color: "#f87171",
            borderRadius: "8px",
            cursor: "pointer",
            fontSize: "13px",
            fontWeight: 600,
          }}
        >
          {tr("Cancelar", "Cancel")}
        </button>
        
        <button
          type="submit"
          onClick={onSave}
          disabled={isSaving}
          style={{
            padding: "12px 20px",
            background: isSaving
              ? "rgba(52, 211, 153, 0.2)"
              : "rgba(52, 211, 153, 0.15)",
            border: "1px solid rgba(52, 211, 153, 0.3)",
            color: isSaving ? "#94a3b8" : "#34d399",
            borderRadius: "8px",
            cursor: isSaving ? "wait" : "pointer",
            fontSize: "13px",
            fontWeight: 600,
          }}
        >
          {isSaving ? tr("Salvando...", "Saving...") : editingContractId ? tr("Atualizar", "Update") : tr("Salvar", "Save")}
        </button>
      </div>
    </div>
  );
}
