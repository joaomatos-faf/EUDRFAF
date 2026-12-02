import { useState } from "react";
import type { ContractMetadata, ContractRecord } from "@/app/lib/contractStore";

const EMPTY_METADATA: ContractMetadata = {
  officialContractKey: "",
  officialContractName: "",
  contractDate: "",
  harvestYear: "",
  totalBags: undefined,
  netWeightKg: undefined,
  ncmCode: "0901.11.10",
  incoterm: "",
  portOfOrigin: "",
  destinationPort: "",
  consignee: "",
  finalClient: "",
  ddsReferenceNumber: "",
  shipmentDate: "",
  requiredDocuments: "",
  notes: "",
};

/**
 * Hook para gerenciar o estado de edição de contrato e metadados do documento oficial
 */
export function useContractEditing() {
  const [contractCode, setContractCode] = useState("");
  const [clientName, setClientName] = useState("");
  const [metadata, setMetadata] = useState<ContractMetadata>(EMPTY_METADATA);
  const [officialPdfFile, setOfficialPdfFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [editingContractId, setEditingContractId] = useState<string | null>(null);

  const updateMetadataField = <K extends keyof ContractMetadata>(
    field: K,
    value: ContractMetadata[K]
  ) => {
    setMetadata((prev) => ({ ...prev, [field]: value }));
  };

  const handleStartEditContract = (c: ContractRecord) => {
    setEditingContractId(c.id);
    setClientName(c.clientName);
    setContractCode(c.contractCode);
    setOfficialPdfFile(null);
    setMetadata({
      officialContractKey: c.officialContractKey || "",
      officialContractName: c.officialContractName || "",
      contractDate: c.contractDate || "",
      harvestYear: c.harvestYear || "",
      totalBags: c.totalBags,
      netWeightKg: c.netWeightKg,
      ncmCode: c.ncmCode || "0901.11.10",
      incoterm: c.incoterm || "",
      portOfOrigin: c.portOfOrigin || "",
      destinationPort: c.destinationPort || "",
      consignee: c.consignee || "",
      finalClient: c.finalClient || "",
      ddsReferenceNumber: c.ddsReferenceNumber || "",
      shipmentDate: c.shipmentDate || "",
      requiredDocuments: c.requiredDocuments || "",
      notes: c.notes || "",
    });
  };

  const handleCancelEdit = () => {
    setEditingContractId(null);
    setContractCode("");
    setClientName("");
    setOfficialPdfFile(null);
    setMetadata(EMPTY_METADATA);
  };

  return {
    contractCode,
    setContractCode,
    clientName,
    setClientName,
    metadata,
    setMetadata,
    updateMetadataField,
    officialPdfFile,
    setOfficialPdfFile,
    isSaving,
    setIsSaving,
    editingContractId,
    setEditingContractId,
    handleStartEditContract,
    handleCancelEdit,
  };
}
