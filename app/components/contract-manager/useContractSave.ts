import { useState } from "react";
import type { DraftLotItem } from "./types";
import { useTranslation } from "@/app/hooks/useTranslation";

/**
 * Hook para gerenciar a lógica de salvamento do contrato
 */
export function useContractSave(lots: DraftLotItem[], loggedUserKey?: string) {
  const { tr } = useTranslation();
  const [isSaving, setIsSaving] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const validateContract = (contractCode: string, clientName: string): string | null => {
    if (!contractCode.trim() || !clientName.trim()) {
      return tr("⚠️ Preencha o código do contrato e o nome do cliente.", "⚠️ Fill in the contract code and the client name.");
    }

    for (let i = 0; i < lots.length; i++) {
      const lot = lots[i];
      if (!lot.plots || lot.plots.length === 0) {
        const lotLabel = lot.lotNumber || `${tr("Lote", "Lot")} ${i + 1}`;
        return tr(`⚠️ Adicione ao menos 1 talhão ao ${lotLabel}.`, `⚠️ Add at least 1 plot to ${lotLabel}.`);
      }
      for (let j = 0; j < lot.plots.length; j++) {
        if (!lot.plots[j].plotId.trim()) {
          const lotLabel = lot.lotNumber || `${tr("Lote", "Lot")} ${i + 1}`;
          return tr(`⚠️ Preencha o Código do Talhão ${j + 1} no ${lotLabel}.`, `⚠️ Fill in the Plot Code ${j + 1} in ${lotLabel}.`);
        }
      }
    }

    return null;
  };

  const saveContract = async (
    contractCode: string,
    clientName: string,
    editingContractId: string | null,
    contracts: { contractCode: string }[],
    onRefresh: () => void,
    onCancel: () => void
  ): Promise<boolean> => {
    const validationError = validateContract(contractCode, clientName);
    if (validationError) {
      alert(validationError);
      return false;
    }

    const isContractCodeDuplicate =
      !editingContractId && contractCode.trim()
        ? contracts.some(
            (c) =>
              c.contractCode.trim().toUpperCase() ===
              contractCode.trim().toUpperCase()
          )
        : false;

    if (isContractCodeDuplicate) {
      const code = contractCode.trim().toUpperCase();
      alert(
        tr(
          `⚠️ Já existe um contrato cadastrado com o código "${code}".\n\nPor favor, informe um código diferente.`,
          `⚠️ A contract with the code "${code}" already exists.\n\nPlease enter a different code.`
        )
      );
      return false;
    }

    setIsSaving(true);
    try {
      // Salva plots no lookup
      for (const lot of lots) {
        for (const p of lot.plots) {
          if (p.plotId.trim()) {
            await fetch("/api/plot-lookup", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                plotId: p.plotId,
                producer: p.producer,
                supplier: p.supplier,
                farm: p.farm,
                region: lot.region,
                hectares: p.hectares,
              }),
            });
          }
        }
      }

      const isEditing = Boolean(editingContractId);
      const res = await fetch("/api/r2/copy-contract", {
        method: isEditing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingContractId || undefined,
          contractCode: contractCode.trim().toUpperCase(),
          clientName: clientName.trim(),
          lots,
          createdBy: loggedUserKey,
        }),
      });

      const data = await res.json();
      if (data.success) {
        alert(
          isEditing
            ? tr(`✅ Contrato ${data.record.contractCode} atualizado com sucesso no Cloudflare R2!`, `✅ Contract ${data.record.contractCode} updated successfully in Cloudflare R2!`)
            : tr(`✅ Contrato ${data.record.contractCode} criado com sucesso no Cloudflare R2!`, `✅ Contract ${data.record.contractCode} created successfully in Cloudflare R2!`)
        );
        onCancel();
        onCancel();
        onRefresh();
        return true;
      } else {
        throw new Error(data.error || tr("Erro ao salvar contrato.", "Error saving the contract."));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : tr("Erro ao processar contrato.", "Error processing the contract.");
      alert(`⚠️ ${msg}`);
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const deleteContract = async (id: string, onRefresh: () => void) => {
    if (!confirm(tr("Tem certeza que deseja excluir este contrato? Esta ação não pode ser desfeita.", "Are you sure you want to delete this contract? This action cannot be undone."))) {
      return;
    }

    try {
      const res = await fetch(`/api/r2/copy-contract?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });

      const data = await res.json();
      if (data.success) {
        alert(tr("✅ Contrato excluído com sucesso!", "✅ Contract deleted successfully!"));
        onRefresh();
      } else {
        throw new Error(data.error || tr("Erro ao excluir contrato.", "Error deleting the contract."));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : tr("Erro ao excluir contrato.", "Error deleting the contract.");
      alert(`⚠️ ${msg}`);
    }
  };

  const downloadGeoJson = async (storageKey: string) => {
    setDownloadingKey(storageKey);
    try {
      const res = await fetch(`/api/r2/download?key=${encodeURIComponent(storageKey)}`);
      const data = await res.json();
      if (data.success && data.downloadUrl) {
        const a = document.createElement("a");
        a.href = data.downloadUrl;
        a.download = `${storageKey.split('/').pop() || 'contract'}.zip`;
        a.target = "_blank";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        throw new Error(data.error || tr("Não foi possível obter a URL do R2.", "Could not get the R2 URL."));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : tr("Erro ao baixar.", "Download error.");
      alert(`⚠️ ${msg}`);
    } finally {
      setDownloadingKey(null);
    }
  };

  return {
    isSaving,
    downloadingKey,
    saveContract,
    deleteContract,
    downloadGeoJson,
  };
}
