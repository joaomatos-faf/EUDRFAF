import { useState, useCallback } from "react";
import { buildEudrGeoJson, type GeometryData } from "../lib/eudr";
import type { FormState } from "../lib/types";
import type { AuditLogEntry } from "../lib/auditLogger";
import { useTranslation } from "./useTranslation";

type AuditLogFn = (user: string, name: string, action: AuditLogEntry["action"], category: AuditLogEntry["category"], detail: string, plotId?: string) => void;

/**
 * Hook para gerenciar publicação de GeoJSON no Cloudflare R2.
 */
export function useR2Publish(
  geometry: GeometryData | null,
  normalizedId: string,
  area: number,
  form: FormState,
  recordAuditLog: AuditLogFn,
  loggedUserKey: string | null,
) {
  const { tr } = useTranslation();
  const [contractIdToPublish] = useState("2026-C001");
  const [isPublishingR2, setIsPublishingR2] = useState(false);
  const [lastPublishedR2Key, setLastPublishedR2Key] = useState<string | null>(null);

  const publishToCloudflareR2 = useCallback(async () => {
    if (!geometry || !normalizedId) return;
    setIsPublishingR2(true);

    try {
      const geojsonContent = JSON.stringify(buildEudrGeoJson(geometry, normalizedId, area), null, 2);
      const activeUser = loggedUserKey || "usuario";
      const activeName = form.mappedBy || activeUser;

      const res = await fetch("/api/r2/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plotId: normalizedId,
          contractId: contractIdToPublish,
          producer: form.producer || "N/A",
          supplier: form.supplier || form.producer || "N/A",
          farm: form.farm || "N/A",
          region: form.region || "GERAL",
          municipality: form.municipality || "N/A",
          state: form.state || "N/A",
          area,
          compliance: form.compliance || "CONFORME",
          publishedBy: activeName,
          geojsonContent,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setLastPublishedR2Key(data.key);
        recordAuditLog(
          activeUser,
          activeName,
          "PACKAGE_EXPORTED",
          "EXPORTACAO",
          `Publicou o GeoJSON do talhão ${normalizedId} no Cloudflare R2 em ${data.key}.`,
          normalizedId,
        );
        alert(tr(`✅ Arquivo GeoJSON enviado com sucesso para o Cloudflare R2!\n\nCaminho: ${data.key}`, `✅ GeoJSON file uploaded successfully to Cloudflare R2!\n\nPath: ${data.key}`));
      } else {
        throw new Error(data.error || tr("Erro ao publicar GeoJSON no Cloudflare R2.", "Error publishing GeoJSON to Cloudflare R2."));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : tr("Erro desconhecido ao publicar no R2.", "Unknown error publishing to R2.");
      alert(`⚠️ ${tr("Falha no envio do GeoJSON", "GeoJSON upload failed")}: ${msg}`);
    } finally {
      setIsPublishingR2(false);
    }
  }, [geometry, normalizedId, area, form, contractIdToPublish, loggedUserKey, recordAuditLog, tr]);

  const handleDownloadR2GeoJsonDirect = useCallback(async (key: string) => {
    try {
      const res = await fetch(`/api/r2/download?key=${encodeURIComponent(key)}`, {
        credentials: "include",
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(
          errData.error || tr("Não foi possível baixar o arquivo do R2.", "Could not download the file from R2.")
        );
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = key.split("/").pop() || `${normalizedId}.geojson`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : tr("Erro ao baixar.", "Download error.");
      alert(`⚠️ ${msg}`);
    }
  }, [normalizedId, tr]);

  return {
    isPublishingR2,
    lastPublishedR2Key,
    publishToCloudflareR2,
    handleDownloadR2GeoJsonDirect,
  };
}
