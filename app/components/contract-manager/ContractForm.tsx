"use client";

import { useState, type ChangeEvent } from "react";
import { ClientSelectAutocomplete } from "../ClientSelectAutocomplete";
import { LotEditor } from "./LotEditor";
import type { DraftLotItem } from "./types";
import type { PlotMasterRecord } from "@/app/lib/plotMasterData";
import type { ContractMetadata, ContractRecord } from "@/app/lib/contractStore";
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

  const handleOfficialPdfSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    onOfficialPdfChange(file);
    if (!file) {
      setPdfFeedback("");
      return;
    }

    try {
      const extracted = await extractContractMetadataFromPdf(file);
      onMetadataChange("officialContractName", file.name);
      if (extracted.contractCode && !contractCode.trim()) {
        onContractCodeChange(extracted.contractCode);
      }
      if (extracted.harvestYear && !metadata.harvestYear) {
        onMetadataChange("harvestYear", extracted.harvestYear);
      }
      if (extracted.totalBags && !metadata.totalBags) {
        onMetadataChange("totalBags", extracted.totalBags);
      }
      if (extracted.netWeightKg && !metadata.netWeightKg) {
        onMetadataChange("netWeightKg", extracted.netWeightKg);
      }
      if (extracted.ncmCode) {
        onMetadataChange("ncmCode", extracted.ncmCode);
      }
      if (extracted.destinationPort && !metadata.destinationPort) {
        onMetadataChange("destinationPort", extracted.destinationPort);
      }
      if (extracted.ddsReferenceNumber && !metadata.ddsReferenceNumber) {
        onMetadataChange("ddsReferenceNumber", extracted.ddsReferenceNumber);
      }

      setPdfFeedback(
        extracted.extractedFields.length > 0
          ? tr(
              `PDF anexado (${file.name}). ${extracted.extractedFields.length} campo(s) preenchido(s) automaticamente — revise abaixo.`,
              `PDF attached (${file.name}). ${extracted.extractedFields.length} field(s) auto-filled — review below.`
            )
          : tr(
              `PDF anexado (${file.name}). Preencha ou revise os dados do contrato abaixo.`,
              `PDF attached (${file.name}). Fill or review the contract details below.`
            )
      );
    } catch {
      setPdfFeedback(
        tr(
          `PDF anexado (${file.name}). Preencha os campos do contrato abaixo.`,
          `PDF attached (${file.name}). Fill in the contract fields below.`
        )
      );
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
            <span>📎 {officialPdfFile || metadata.officialContractName ? tr("Trocar PDF", "Replace PDF") : tr("Anexar Contrato PDF", "Attach Contract PDF")}</span>
            <input
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleOfficialPdfSelect}
              style={{ display: "none" }}
            />
          </label>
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
