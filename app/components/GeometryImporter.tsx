import { ChangeEvent, DragEvent, useMemo } from "react";
import dynamic from "next/dynamic";
import { type GeometryData, validatePolygonTopology } from "../lib/eudr";
import { useTranslation } from "../hooks/useTranslation";

const MapPreviewComponent = dynamic(() => import("../MapPreviewComponent"), {
  ssr: false,
  loading: () => (
    <div style={{ width: 560, height: 320, background: "#f3f6ee", borderRadius: 8 }} />
  ),
});

type Props = {
  geometry: GeometryData | null;
  fileName: string;
  error: string;
  area: number;
  centerCoord: { lng: number; lat: number } | null;
  isDragging: boolean;
  onFileSelected: (event: ChangeEvent<HTMLInputElement>) => void;
  onDragOver: (event: DragEvent<HTMLLabelElement>) => void;
  onDragLeave: (event: DragEvent<HTMLLabelElement>) => void;
  onDrop: (event: DragEvent<HTMLLabelElement>) => void;
};

export function GeometryImporter({
  geometry,
  fileName,
  error,
  area,
  centerCoord,
  isDragging,
  onFileSelected,
  onDragOver,
  onDragLeave,
  onDrop,
}: Props) {
  const { locale, tr } = useTranslation();
  const topology = useMemo(() => {
    return geometry ? validatePolygonTopology(geometry) : null;
  }, [geometry]);

  return (
    <article className="card">
      <div className="card-title">
        <span>02</span>
        <div>
          <h3>{tr("Geometria da área", "Area geometry")}</h3>
          <p>{tr("A área em hectares e a consistência topológica são calculadas automaticamente.", "Area in hectares and topological consistency are calculated automatically.")}</p>
        </div>
      </div>

      <label
        className={`dropzone ${geometry ? "loaded" : ""} ${isDragging ? "dragging" : ""}`}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        style={{
          border: isDragging
            ? "2px dashed #0284c7"
            : geometry
            ? topology?.valid
              ? "2px solid var(--status-success)"
              : "2px solid var(--status-danger)"
            : "1.5px dashed var(--border-strong)",
          background: isDragging
            ? "rgba(2, 132, 199, 0.12)"
            : geometry
            ? topology?.valid
              ? "var(--status-success-bg)"
              : "var(--status-danger-bg)"
            : "var(--bg-subtle)",
          padding: "26px 20px",
          borderRadius: "14px",
          textAlign: "center",
          cursor: "pointer",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "8px",
          transition: "all 0.2s ease-in-out",
          boxShadow: isDragging ? "0 8px 25px rgba(2, 132, 199, 0.22)" : "none",
        }}
      >
        <input
          type="file"
          accept=".kml,.geojson,.json"
          onChange={onFileSelected}
          style={{ display: "none" }}
        />
        <span
          className="upload-icon"
          style={{
            fontSize: "24px",
            transform: isDragging ? "scale(1.15)" : "scale(1)",
            transition: "transform 0.2s",
          }}
        >
          {isDragging ? "📥" : geometry ? (topology?.valid ? "✅" : "⚠️") : "↥"}
        </span>
        <strong
          style={{
            fontSize: "14px",
            color: isDragging ? "#0284c7" : "var(--text-primary)",
          }}
        >
          {isDragging
            ? tr("Solte o arquivo KML ou GeoJSON aqui...", "Drop the KML or GeoJSON file here...")
            : fileName
            ? `${tr("Arquivo", "File")}: ${fileName}`
            : tr("Arraste e solte o arquivo KML/GeoJSON aqui ou clique para selecionar", "Drag and drop the KML/GeoJSON file here or click to select")}
        </strong>
        <small
          style={{
            color: isDragging ? "#0284c7" : "var(--text-secondary)",
            fontSize: "12px",
          }}
        >
          {isDragging
            ? tr("Suporta arquivos .kml, .geojson e .json", "Supports .kml, .geojson and .json files")
            : geometry
            ? tr("Arquivo carregado. Clique ou arraste outro para substituir.", "File loaded. Click or drag another one to replace it.")
            : tr("Formatos aceitos: .kml, .geojson ou .json (WGS84 ou UTM SIRGAS 2000)", "Accepted formats: .kml, .geojson or .json (WGS84 or UTM SIRGAS 2000)")}
        </small>
      </label>

      {error && <p className="error-box">{error}</p>}

      {/* Alertas de Topologia */}
      {topology && !topology.valid && (
        <div style={{ background: "var(--status-danger-bg)", border: "1px solid var(--status-danger-border)", borderRadius: "10px", padding: "12px 16px", marginTop: "12px" }}>
          <strong style={{ color: "var(--status-danger)", fontSize: "13px", display: "block", marginBottom: "4px" }}>⚠️ {tr("Problemas Topológicos Detectados:", "Topology Problems Detected:")}</strong>
          <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "12px", color: "var(--status-danger)" }}>
            {topology.errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {topology && topology.warnings.length > 0 && (
        <div style={{ background: "var(--status-warning-bg)", border: "1px solid var(--status-warning-border)", borderRadius: "10px", padding: "12px 16px", marginTop: "12px" }}>
          <strong style={{ color: "var(--status-warning)", fontSize: "13px", display: "block", marginBottom: "4px" }}>ℹ️ {tr("Avisos de Conformidade da Geometria:", "Geometry Compliance Warnings:")}</strong>
          <ul style={{ margin: 0, paddingLeft: "18px", fontSize: "12px", color: "var(--status-warning)" }}>
            {topology.warnings.map((warn, i) => (
              <li key={i}>{warn}</li>
            ))}
          </ul>
        </div>
      )}

      {geometry && (
        <div className="geometry-result">
          <MapPreviewComponent geometry={geometry} />
          <div className="metrics">
            <div>
              <span>{tr("Área calculada", "Calculated area")}</span>
              <strong>
                {area.toLocaleString(locale === "en" ? "en-US" : "pt-BR", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{" "}
                ha
              </strong>
            </div>
            <div>
              <span>{tr("Polígonos / Furos", "Polygons / Holes")}</span>
              <strong>
                {geometry.polygons.length} pol. ({topology?.stats.totalVertices || 0} {tr("vértices", "vertices")})
              </strong>
            </div>
            <div>
              <span>{tr("Sistema de Coordenadas", "Coordinate System")}</span>
              <strong>WGS 84 (EPSG:4326)</strong>
            </div>
            <p style={{ color: topology?.valid ? "#166534" : "#991b1b" }}>
              {topology?.valid
                ? tr("✓ Geometria fechada e validada para submissão EUDR.", "✓ Geometry closed and validated for EUDR submission.")
                : tr("⚠️ Ajuste os erros topológicos antes de submeter.", "⚠️ Fix the topology errors before submitting.")}
            </p>
            {centerCoord && (
              <a
                className="text-link"
                style={{ marginTop: "8px", display: "inline-block" }}
                href={`https://www.google.com/maps/search/?api=1&query=${centerCoord.lat},${centerCoord.lng}`}
                target="_blank"
                rel="noreferrer"
              >
                {tr("Visualizar no Google Maps ↗", "View on Google Maps ↗")}
              </a>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
