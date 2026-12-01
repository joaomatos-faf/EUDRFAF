"use client";

import React, { useState, useCallback, useMemo, ChangeEvent, DragEvent } from "react";
import dynamic from "next/dynamic";
import {
  type GeometryData,
  calculateAreaHectares,
  validatePolygonTopology,
  parseGeometryFile,
  buildEudrGeoJson,
  downloadBlob,
} from "../lib/eudr";
import type { MapbiomasCheck } from "../lib/types";
import { ThemeToggle } from "./ThemeToggle";
import { LanguageToggle } from "./ui/LanguageToggle";
import { TracesStandardCard } from "./TracesStandardCard";
import { useTranslation, getSubdomainUrl } from "../hooks/useTranslation";

const MapPreviewComponent = dynamic<any>(() => import("../MapPreviewComponent"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        width: "100%",
        height: 380,
        background: "var(--surface)",
        borderRadius: "14px",
        display: "grid",
        placeItems: "center",
        color: "var(--text-tertiary)",
        border: "1px solid var(--line)",
      }}
    >
      🗺️ …
    </div>
  ),
});

interface QuickVerifyViewProps {
  userName?: string;
  userRole?: string;
  onLogout: () => void;
  onOpenApp?: () => void;
  onOpenDashboard?: () => void;
  onOpenContracts?: () => void;
  onOpenLanding?: () => void;
}

export function QuickVerifyView({
  userName,
  userRole,
  onLogout,
  onOpenApp,
  onOpenDashboard,
  onOpenContracts,
  onOpenLanding,
}: QuickVerifyViewProps) {
  const { locale, tr } = useTranslation();
  const numberLocale = locale === "en" ? "en-US" : "pt-BR";
  const [geometry, setGeometry] = useState<GeometryData | null>(null);
  const [fileName, setFileName] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [isLoadingCheck, setIsLoadingCheck] = useState(false);
  const [checkResult, setCheckResult] = useState<MapbiomasCheck | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [showApiModal, setShowApiModal] = useState(false);
  const [copiedPlatformName, setCopiedPlatformName] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<"all" | "direct" | "portal">("all");
  const [downloadFeedback, setDownloadFeedback] = useState<string | null>(null);

  // Calcula área em hectares
  const area = useMemo(() => {
    return geometry ? calculateAreaHectares(geometry) : 0;
  }, [geometry]);

  // Validação topológica do polígono
  const topology = useMemo(() => {
    return geometry ? validatePolygonTopology(geometry) : null;
  }, [geometry]);

  // Centróide
  const centerCoord = useMemo(() => {
    if (!geometry) return null;
    const points = geometry.polygons.flat(2);
    if (!points.length) return null;
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    return {
      lng: (Math.min(...xs) + Math.max(...xs)) / 2,
      lat: (Math.min(...ys) + Math.max(...ys)) / 2,
    };
  }, [geometry]);

  // Total de vértices
  const totalVertices = useMemo(() => {
    if (!geometry) return 0;
    return geometry.polygons.reduce((acc, poly) => acc + poly.reduce((rAcc, r) => rAcc + r.length, 0), 0);
  }, [geometry]);

  // Executa checagem multi-plataforma
  const runDeforestationCheck = useCallback(async (geoData: GeometryData) => {
    setIsLoadingCheck(true);
    setErrorMessage("");
    try {
      const details = {
        plotId: "VERIFY-KML",
        supplier: "Verificação Rápida",
        municipality: "Consulta Direta",
        state: "BR",
        mappedBy: userName || "Operador FAF",
      };

      const [mapRes, sentinelRes] = await Promise.all([
        fetch("/api/mapbiomas/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ geometry: geoData, details }),
        }),
        fetch("/api/sentinel/stats", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ geometry: geoData }),
        }).catch(() => null),
      ]);

      if (!mapRes.ok) {
        const errJson = await mapRes.json().catch(() => ({}));
        throw new Error(errJson.error || tr("Erro ao consultar bases de desmatamento.", "Error querying deforestation databases."));
      }

      const data = await mapRes.json();
      const sentinelData = sentinelRes && sentinelRes.ok ? await sentinelRes.json().catch(() => null) : null;
      const hasCoverageChange = Boolean(data.hasChanges || (data.changes && data.changes.length > 0));
      const ndviDrop = sentinelData?.status === "attention";
      const hasChanges = hasCoverageChange || ndviDrop;

      const coverageMessage = hasCoverageChange
        ? tr("Alerta: Identificada supressão florestal pós-2020 ou alteração de cobertura.", "Alert: post-2020 forest clearing or land cover change identified.")
        : tr("Cobertura MapBiomas/GFW sem indício de desmate após 31/12/2020.", "MapBiomas/GFW cover shows no sign of deforestation after 31/12/2020.");
      const ndviMessage = ndviDrop
        ? ` NDVI Sentinel-2: ${sentinelData.reason}`
        : sentinelData?.configured
          ? ` NDVI 2020 ${sentinelData.ndvi2020 ?? "—"} → ${tr("recente", "recent")} ${sentinelData.ndviRecent ?? "—"}.`
          : "";

      setCheckResult({
        status: hasChanges ? "attention" : "clear",
        areaHa: data.areaHa || calculateAreaHectares(geoData),
        checkedAt: data.checkedAt || new Date().toISOString(),
        message: hasChanges
          ? `${coverageMessage}${ndviMessage}`
          : `${tr("100% Conforme EUDR: Nenhum indício de desmatamento detectado após 31/12/2020.", "100% EUDR Compliant: No sign of deforestation detected after 31/12/2020.")}${ndviMessage}`,
        verificationUrl: data.verificationUrl || "",
        mapbiomasUrl: data.mapbiomasUrl,
        mapbiomasAlertaUrl: data.mapbiomasAlertaUrl,
        gfwUrl: data.gfwUrl,
        sentinelUrl: data.sentinelUrl,
        googleMapsUrl: data.googleMapsUrl,
        eufoUrl: data.eufoUrl,
        inpeUrl: data.inpeUrl,
        sicarUrl: data.sicarUrl,
        ibamaUrl: data.ibamaUrl,
        sentinelNdvi: sentinelData
          ? {
              configured: Boolean(sentinelData.configured),
              ndvi2020: sentinelData.ndvi2020 ?? null,
              ndviRecent: sentinelData.ndviRecent ?? null,
              delta: sentinelData.delta ?? null,
              status: sentinelData.status || "insufficient",
              reason: sentinelData.reason || "",
            }
          : undefined,
        changes: data.changes || [],
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : tr("Falha na verificação de satélite.", "Satellite verification failed."));
      setCheckResult({
        status: "error",
        areaHa: calculateAreaHectares(geoData),
        checkedAt: new Date().toISOString(),
        message: tr("Não foi possível concluir a verificação remota com os servidores de satélite.", "The remote verification with the satellite servers could not be completed."),
        verificationUrl: "",
        changes: [],
      });
    } finally {
      setIsLoadingCheck(false);
    }
  }, [userName, tr]);

  // Processa arquivo importado
  const handleFileProcess = useCallback(async (file: File) => {
    setErrorMessage("");
    setCheckResult(null);
    try {
      const parsed = await parseGeometryFile(file);
      setGeometry(parsed);
      setFileName(file.name);
      runDeforestationCheck(parsed);
    } catch (err) {
      setGeometry(null);
      setFileName("");
      setErrorMessage(err instanceof Error ? err.message : tr("Não foi possível processar o arquivo.", "The file could not be processed."));
    }
  }, [runDeforestationCheck, tr]);

  const onFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFileProcess(file);
  };

  const onDragOverHandler = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const onDragLeaveHandler = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const onDropHandler = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileProcess(file);
  };

  const handleCopyCoords = (platformName?: string | React.MouseEvent) => {
    if (!centerCoord) return;
    const text = `${centerCoord.lat.toFixed(6)}, ${centerCoord.lng.toFixed(6)}`;
    navigator.clipboard.writeText(text);
    if (typeof platformName === "string") {
      setCopiedPlatformName(platformName);
      setTimeout(() => setCopiedPlatformName(null), 2000);
    } else {
      setCopiedCoords(true);
      setTimeout(() => setCopiedCoords(false), 2000);
    }
  };

  const handleDownloadGeoJson = () => {
    if (!geometry) return;
    const baseName = fileName ? fileName.replace(/\.[^/.]+$/, "") : "talhao";
    const geoJson = buildEudrGeoJson(geometry, "VERIFICADO-EUDR", area);
    const blob = new Blob([JSON.stringify(geoJson, null, 2)], { type: "application/geo+json" });
    downloadBlob(`${baseName}-eudr.geojson`, blob);
    setDownloadFeedback(tr("GeoJSON baixado com sucesso!", "GeoJSON downloaded successfully!"));
    setTimeout(() => setDownloadFeedback(null), 2500);
  };

  const handleDownloadKml = () => {
    if (!geometry) return;
    const baseName = fileName ? fileName.replace(/\.[^/.]+$/, "") : "talhao";
    const placemarks = geometry.polygons
      .map((polygon, i) => {
        const outer = polygon[0].map(([lon, lat]) => `${lon},${lat},0`).join(" ");
        const innerHoles = polygon
          .slice(1)
          .map(
            (ring) => `
          <innerBoundaryIs>
            <LinearRing>
              <coordinates>${ring.map(([lon, lat]) => `${lon},${lat},0`).join(" ")}</coordinates>
            </LinearRing>
          </innerBoundaryIs>`
          )
          .join("");
        return `
    <Placemark>
      <name>${baseName} - Polígono ${i + 1}</name>
      <Polygon>
        <outerBoundaryIs>
          <LinearRing>
            <coordinates>${outer}</coordinates>
          </LinearRing>
        </outerBoundaryIs>${innerHoles}
      </Polygon>
    </Placemark>`;
      })
      .join("");

    const kmlContent = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>${baseName}</name>
    <description>Talhão exportado para verificação EUDR (FAF Coffees)</description>
    ${placemarks}
  </Document>
</kml>`;

    const blob = new Blob([kmlContent], { type: "application/vnd.google-earth.kml+xml" });
    downloadBlob(`${baseName}-eudr.kml`, blob);
    setDownloadFeedback(tr("KML baixado com sucesso!", "KML downloaded successfully!"));
    setTimeout(() => setDownloadFeedback(null), 2500);
  };

  const handleReset = () => {
    setGeometry(null);
    setFileName("");
    setCheckResult(null);
    setErrorMessage("");
    setDownloadFeedback(null);
  };

  const centroidLat = centerCoord?.lat?.toFixed(6) || "0";
  const centroidLng = centerCoord?.lng?.toFixed(6) || "0";

  const platforms = [
    // 1. Zoom Direto no Talhão (Automático por coordenadas)
    {
      id: "gfw",
      name: "Global Forest Watch (GFW)",
      icon: "🌲",
      category: "direct" as const,
      badgeText: tr("Zoom Automático no Talhão", "Automatic Zoom to Plot"),
      badgeColor: "#10b981",
      mainUrl:
        checkResult?.gfwUrl ||
        `https://www.globalforestwatch.org/map/?map=center,lat:${centroidLat},lng:${centroidLng},zoom:15`,
      mainLabel: tr("Abrir no GFW com Zoom Exato ↗", "Open in GFW with Exact Zoom ↗"),
      desc: tr("Monitoramento global de cobertura florestal com coordenadas e contorno de satélite aplicados", "Global forest cover monitoring with coordinates and satellite outline applied"),
      allowDirectDownload: true,
      requiresUploadNote: "",
      apiName: "GFW Data API",
      apiStatus: tr("Chave Gratuita Imediata", "Instant Free Key"),
      apiHowTo: tr("Crie uma conta gratuita em globalforestwatch.org/my-gfw e gere sua API Key no menu Developer API.", "Create a free account at globalforestwatch.org/my-gfw and generate your API key in the Developer API menu."),
    },
    {
      id: "sentinel",
      name: "Sentinel Hub EO Browser",
      icon: "🛰️",
      category: "direct" as const,
      badgeText: tr("Zoom Automático + Marco 2020", "Automatic Zoom + 2020 Baseline"),
      badgeColor: "#10b981",
      mainUrl:
        checkResult?.sentinelUrl ||
        `https://apps.sentinel-hub.com/eo-browser/?zoom=15&lat=${centroidLat}&lng=${centroidLng}&themeId=DEFAULT-THEME`,
      mainLabel: tr("Abrir no Sentinel Hub com Zoom Exato ↗", "Open in Sentinel Hub with Exact Zoom ↗"),
      desc: tr("Imagens de satélite Sentinel-2/Landsat no talhão com comparação histórica antes e após 31/12/2020", "Sentinel-2/Landsat imagery of the plot with historical comparison before and after 31/12/2020"),
      allowDirectDownload: true,
      requiresUploadNote: "",
      apiName: "Copernicus Data Space",
      apiStatus: tr("Acesso Aberto & APIs REST", "Open Access & REST APIs"),
      apiHowTo: tr("Conta em dataspace.copernicus.eu → shapps.dataspace.copernicus.eu/dashboard → OAuth clients (Client credentials). Grave SH_CLIENT_ID e SH_CLIENT_SECRET com wrangler secret put.", "Account at dataspace.copernicus.eu → shapps.dataspace.copernicus.eu/dashboard → OAuth clients (Client credentials). Store SH_CLIENT_ID and SH_CLIENT_SECRET with wrangler secret put."),
    },
    {
      id: "google_sat",
      name: tr("Google Maps Satélite HD", "Google Maps HD Satellite"),
      icon: "🗺️",
      category: "direct" as const,
      badgeText: tr("Zoom Automático Satélite", "Automatic Satellite Zoom"),
      badgeColor: "#10b981",
      mainUrl:
        checkResult?.googleMapsUrl ||
        `https://www.google.com/maps/@${centroidLat},${centroidLng},16z/data=!3m1!1e3`,
      mainLabel: tr("Abrir no Google Satélite com Zoom Exato ↗", "Open in Google Satellite with Exact Zoom ↗"),
      desc: tr("Visualização em alta resolução de satélite centralizada no centróide exato do talhão", "High-resolution satellite view centered on the plot's exact centroid"),
      allowDirectDownload: false,
      requiresUploadNote: "",
      apiName: "Google Maps Platform",
      apiStatus: tr("Disponível", "Available"),
      apiHowTo: tr("Ative a API Maps JavaScript ou Static Maps no console Google Cloud (console.cloud.google.com).", "Enable the Maps JavaScript or Static Maps API in the Google Cloud console (console.cloud.google.com)."),
    },

    // 2. Portais Governamentais / Requerem Importação do Arquivo ou Token
    {
      id: "mapbiomas",
      name: tr("MapBiomas Cobertura", "MapBiomas Coverage"),
      icon: "🇧🇷",
      category: "portal" as const,
      badgeText: checkResult?.mapbiomasUrl?.includes("territoryId") ? tr("Polígono Vinculado via API", "Polygon Linked via API") : tr("Requer Importar ou Token API", "Requires Import or API Token"),
      badgeColor: checkResult?.mapbiomasUrl?.includes("territoryId") ? "#10b981" : "#f59e0b",
      mainUrl:
        checkResult?.mapbiomasUrl ||
        checkResult?.verificationUrl ||
        `https://plataforma.brasil.mapbiomas.org/?theme=coverage_lclu`,
      mainLabel: tr("Abrir Portal MapBiomas ↗", "Open MapBiomas Portal ↗"),
      desc: tr("Série temporal oficial 1985–2024 de uso e cobertura do solo do Brasil", "Official 1985–2024 land use and cover time series for Brazil"),
      requiresUploadNote: tr("O portal web abre na visão do Brasil. Baixe o GeoJSON ou KML abaixo e clique em 'Importar Território' no MapBiomas (ou configure MAPBIOMAS_TOKEN na API para abrir com zoom direto).", "The web portal opens on the Brazil view. Download the GeoJSON or KML below and click 'Import Territory' in MapBiomas (or set MAPBIOMAS_TOKEN in the API to open with direct zoom)."),
      allowDirectDownload: true,
      apiName: "MapBiomas API",
      apiStatus: tr("Token Institucional Gratuito", "Free Institutional Token"),
      apiHowTo: tr("Solicite o token da API de Estatísticas/Upload de Territórios pelo e-mail contato@mapbiomas.org e configure a variável MAPBIOMAS_TOKEN nas configurações do sistema.", "Request the Statistics/Territory Upload API token by e-mail at contato@mapbiomas.org and set the MAPBIOMAS_TOKEN variable in the system settings."),
    },
    {
      id: "eufo",
      name: "EU Forest Observatory (EUFO)",
      icon: "🇪🇺",
      category: "portal" as const,
      badgeText: tr("Importar AOI no Portal", "Import AOI in Portal"),
      badgeColor: "#0284c7",
      mainUrl: "https://forest-observatory.ec.europa.eu/forest/rmap",
      mainLabel: tr("Abrir Mapa EUFO (GFC 2020) ↗", "Open EUFO Map (GFC 2020) ↗"),
      desc: tr("Base oficial da Comissão Europeia para auditoria do marco temporal EUDR (31/12/2020)", "Official European Commission dataset for auditing the EUDR cutoff date (31/12/2020)"),
      requiresUploadNote: tr("O portal da Comissão Europeia não aceita zoom por URL. Baixe o GeoJSON ou KML abaixo e utilize a ferramenta 'Upload AOI' no mapa do portal.", "The European Commission portal does not support zoom by URL. Download the GeoJSON or KML below and use the 'Upload AOI' tool on the portal map."),
      allowDirectDownload: true,
      apiName: "JRC WMS & Earth Engine",
      apiStatus: tr("100% Público e Gratuito", "100% Public and Free"),
      apiHowTo: tr("Consuma as camadas raster WMS via https://ies-ows.jrc.ec.europa.eu/iforce/gfc2020/wms.py? ou Google Earth Engine (JRC/GFC2020/V1).", "Consume the WMS raster layers via https://ies-ows.jrc.ec.europa.eu/iforce/gfc2020/wms.py? or Google Earth Engine (JRC/GFC2020/V1)."),
    },
    {
      id: "terrabrasilis",
      name: "TerraBrasilis / INPE",
      icon: "🛰️",
      category: "portal" as const,
      badgeText: tr("Importar Camada no Portal", "Import Layer in Portal"),
      badgeColor: "#0284c7",
      mainUrl: "https://terrabrasilis.dpi.inpe.br/app/map/deforestation",
      mainLabel: tr("Abrir TerraBrasilis (DETER/PRODES) ↗", "Open TerraBrasilis (DETER/PRODES) ↗"),
      desc: tr("Alertas DETER e taxas de desmatamento PRODES do Instituto Nacional de Pesquisas Espaciais (INPE)", "DETER alerts and PRODES deforestation rates from Brazil's National Institute for Space Research (INPE)"),
      requiresUploadNote: tr("O visualizador do INPE não aceita coordenadas na barra de endereço. Baixe o GeoJSON ou KML abaixo e importe na aba de camadas do portal.", "The INPE viewer does not accept coordinates in the address bar. Download the GeoJSON or KML below and import it in the portal's layers tab."),
      allowDirectDownload: true,
      apiName: "GeoServer OGC WMS/WFS",
      apiStatus: tr("API Pública e Gratuita", "Public and Free API"),
      apiHowTo: tr("Conecte camadas WMS diretamente via https://terrabrasilis.dpi.inpe.br/geoserver/ows ou consuma a REST API em terrabrasilis.dpi.inpe.br/api/v1/.", "Connect WMS layers directly via https://terrabrasilis.dpi.inpe.br/geoserver/ows or use the REST API at terrabrasilis.dpi.inpe.br/api/v1/."),
    },
    {
      id: "sicar",
      name: tr("SICAR - Cadastro Rural", "SICAR - Rural Registry"),
      icon: "📋",
      category: "portal" as const,
      badgeText: tr("Consulta Pública CAR", "Public CAR Lookup"),
      badgeColor: "#64748b",
      mainUrl: "https://consulta.car.gov.br/",
      mainLabel: tr("Abrir Mapa de Imóveis do CAR ↗", "Open CAR Property Map ↗"),
      secondaryUrl: "https://consultapublica.car.gov.br/publico/imoveis/index",
      secondaryLabel: tr("Consulta Textual por Município ↗", "Text Search by Municipality ↗"),
      desc: tr("Base pública dos limites de imóveis rurais e reservas ambientais do Brasil", "Public dataset of rural property boundaries and environmental reserves in Brazil"),
      requiresUploadNote: tr("Use as coordenadas copiadas ou o código do CAR para pesquisar e localizar a propriedade no mapa oficial do Governo Federal.", "Use the copied coordinates or the CAR code to search for and locate the property on the official Federal Government map."),
      allowDirectDownload: true,
      apiName: "API SICAR (ConectaGov/Serpro)",
      apiStatus: tr("Credenciamento Federal", "Federal Accreditation"),
      apiHowTo: tr("Disponível no catálogo do Governo Federal (apigateway.conectagov.estaleiro.serpro.gov.br) para entes públicos e empresas autorizadas.", "Available in the Federal Government catalog (apigateway.conectagov.estaleiro.serpro.gov.br) for public bodies and authorized companies."),
    },
    {
      id: "ibama",
      name: tr("IBAMA Embargos", "IBAMA Embargoes"),
      icon: "⚖️",
      category: "portal" as const,
      badgeText: tr("Painel Espacial IBAMA", "IBAMA Spatial Panel"),
      badgeColor: "#64748b",
      mainUrl: "https://pam.ibama.gov.br/",
      mainLabel: tr("Abrir Painel Espacial IBAMA ↗", "Open IBAMA Spatial Panel ↗"),
      secondaryUrl: "https://servicos.ibama.gov.br/ctf/publico/areasembargadas/ConsultaPublicaAreasEmbargadas.php",
      secondaryLabel: tr("Formulário de Certidões ↗", "Certificates Form ↗"),
      desc: tr("Painel espacial de autuações e polígonos embargados pelo IBAMA", "Spatial panel of IBAMA infractions and embargoed polygons"),
      requiresUploadNote: tr("Verifique se o centróide ou polígono intercepta áreas com embargo ambiental emitido pelo órgão fiscalizador.", "Check whether the centroid or polygon intersects areas under an environmental embargo issued by the enforcement agency."),
      allowDirectDownload: false,
      apiName: tr("Dados Abertos / Shapefiles IBAMA", "IBAMA Open Data / Shapefiles"),
      apiStatus: tr("Download Público Aberto", "Open Public Download"),
      apiHowTo: tr("Download direto de shapefiles de embargos em dadosabertos.ibama.gov.br e pam.ibama.gov.br sem necessidade de chave.", "Direct download of embargo shapefiles at dadosabertos.ibama.gov.br and pam.ibama.gov.br, no key required."),
    },
    {
      id: "mapbiomas_alerta",
      name: "MapBiomas Alerta",
      icon: "🚨",
      category: "portal" as const,
      badgeText: tr("Laudos com Satélite Planet", "Planet Satellite Reports"),
      badgeColor: "#f59e0b",
      mainUrl: "https://alerta.mapbiomas.org/",
      mainLabel: tr("Abrir Portal de Alertas ↗", "Open Alerts Portal ↗"),
      desc: tr("Laudos técnicos de desmatamento validados com imagens de alta resolução (3m) do satélite Planet", "Technical deforestation reports validated with high-resolution (3 m) Planet satellite imagery"),
      requiresUploadNote: tr("Faça upload do arquivo do talhão na consulta espacial do MapBiomas Alerta para cruzar com o histórico de alertas validados.", "Upload the plot file in the MapBiomas Alerta spatial search to cross-check it against the history of validated alerts."),
      allowDirectDownload: true,
      apiName: "API MapBiomas Alerta",
      apiStatus: tr("Parceria Institucional", "Institutional Partnership"),
      apiHowTo: tr("Integração direta de laudos e alertas via API REST mediante termo de cooperação institucional.", "Direct integration of reports and alerts via REST API under an institutional cooperation agreement."),
    },
  ];

  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-canvas)", color: "var(--text-primary)" }}>
      {/* Topbar Específica do Verificador */}
      <header
        style={{
          height: "64px",
          padding: "0 28px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: "1px solid var(--line)",
          background: "var(--surface)",
          backdropFilter: "blur(8px)",
          position: "sticky",
          top: 0,
          zIndex: 100,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <a
            href={getSubdomainUrl("https://fafeu.online", locale)}
            onClick={(e) => {
              if (onOpenLanding) {
                e.preventDefault();
                onOpenLanding();
              }
            }}
            style={{ display: "flex", alignItems: "center", gap: "12px", textDecoration: "none", color: "inherit" }}
          >
            <img src="/faf-logo-transparent.png" alt="FAF Coffees" style={{ height: "30px", width: "auto" }} />
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "14px", fontWeight: 700 }}>FAF EUDR</span>
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 650,
                  textTransform: "uppercase",
                  letterSpacing: "0.06em",
                  padding: "3px 8px",
                  borderRadius: "999px",
                  background: "rgba(16, 185, 129, 0.12)",
                  color: "#10b981",
                  border: "1px solid rgba(16, 185, 129, 0.3)",
                }}
              >
                {tr("Verificador KML", "KML Verifier")}
              </span>
            </div>
          </a>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          {onOpenApp && (
            <button
              onClick={onOpenApp}
              style={{
                background: "transparent",
                border: "1px solid var(--line-strong)",
                color: "var(--text-secondary)",
                padding: "6px 14px",
                borderRadius: "8px",
                fontSize: "12.5px",
                fontWeight: 600,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              {tr("Abrir Preparador Completo ➔", "Open Full Preparer ➔")}
            </button>
          )}

          {onOpenDashboard && (
            <button
              onClick={onOpenDashboard}
              style={{
                background: "transparent",
                border: "1px solid var(--line-strong)",
                color: "var(--text-secondary)",
                padding: "6px 14px",
                borderRadius: "8px",
                fontSize: "12.5px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Dashboard
            </button>
          )}

          <button
            onClick={() => setShowApiModal(true)}
            style={{
              background: "rgba(3, 105, 161, 0.1)",
              border: "1px solid rgba(3, 105, 161, 0.3)",
              color: "#0284c7",
              padding: "6px 12px",
              borderRadius: "8px",
              fontSize: "12px",
              fontWeight: 650,
              cursor: "pointer",
            }}
          >
            🔑 {tr("Como Obter APIs", "How to Get APIs")}
          </button>

          <LanguageToggle />
          <ThemeToggle />

          <div style={{ display: "flex", alignItems: "center", gap: "8px", marginLeft: "6px" }}>
            <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
              {userName || tr("Operador", "Operator")} ({userRole === "admin" ? "Admin" : tr("Operador", "Operator")})
            </span>
            <button
              onClick={onLogout}
              style={{
                background: "rgba(239, 68, 68, 0.08)",
                border: "1px solid rgba(239, 68, 68, 0.25)",
                color: "#ef4444",
                padding: "5px 12px",
                borderRadius: "8px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {tr("Sair", "Sign Out")}
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main style={{ maxWidth: "1160px", margin: "0 auto", padding: "36px 24px" }}>
        {/* Banner de Apresentação */}
        <section style={{ textAlign: "center", marginBottom: "32px" }}>
          <h1 style={{ fontSize: "28px", fontWeight: 800, margin: "0 0 8px 0", letterSpacing: "-0.02em" }}>
            {tr("Verificação Instantânea de KML", "Instant KML Verification")}
          </h1>
          <p style={{ fontSize: "14px", color: "var(--text-secondary)", maxWidth: "680px", margin: "0 auto" }}>
            {tr(
              "Arraste seu arquivo de coordenadas (KML ou GeoJSON). O sistema calcula a área, valida a consistência topológica e audita a conformidade com o marco temporal EUDR (31/12/2020) sem necessidade de formulários.",
              "Drag in your coordinates file (KML or GeoJSON). The system calculates the area, validates topological consistency and audits compliance with the EUDR cutoff date (31/12/2020) with no forms required.",
            )}
          </p>
        </section>

        {/* Zona de Dropzone (Upload) */}
        {!geometry ? (
          <div
            onDragOver={onDragOverHandler}
            onDragLeave={onDragLeaveHandler}
            onDrop={onDropHandler}
            style={{
              background: isDragging ? "rgba(16, 185, 129, 0.08)" : "var(--surface)",
              border: isDragging ? "2px dashed #10b981" : "2px dashed var(--line-strong)",
              borderRadius: "20px",
              padding: "64px 32px",
              textAlign: "center",
              cursor: "pointer",
              transition: "all 0.2s ease",
              boxShadow: "var(--shadow-card)",
              position: "relative",
            }}
          >
            <input
              type="file"
              accept=".kml,.geojson,.json"
              onChange={onFileInputChange}
              style={{
                position: "absolute",
                inset: 0,
                opacity: 0,
                cursor: "pointer",
                width: "100%",
                height: "100%",
              }}
            />
            <div
              style={{
                width: "68px",
                height: "68px",
                borderRadius: "50%",
                background: "rgba(16, 185, 129, 0.12)",
                color: "#10b981",
                display: "grid",
                placeItems: "center",
                fontSize: "32px",
                margin: "0 auto 20px auto",
              }}
            >
              📥
            </div>
            <h2 style={{ fontSize: "20px", fontWeight: 700, margin: "0 0 8px 0" }}>
              {tr("Solte o arquivo KML aqui para verificar", "Drop the KML file here to verify")}
            </h2>
            <p style={{ fontSize: "13.5px", color: "var(--text-secondary)", margin: "0 0 20px 0" }}>
              {tr("Suporta arquivos", "Supports")} <strong>.kml</strong>, <strong>.geojson</strong> {tr("ou", "or")} <strong>.json</strong> {tr("(WGS84)", "files (WGS84)")}
            </p>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "10px 24px",
                borderRadius: "999px",
                background: "var(--brand-crimson)",
                color: "#ffffff",
                fontSize: "13px",
                fontWeight: 650,
                pointerEvents: "none",
              }}
            >
              {tr("Selecionar arquivo do computador", "Select a file from your computer")}
            </div>

            {errorMessage && (
              <div
                style={{
                  marginTop: "24px",
                  padding: "12px 20px",
                  borderRadius: "10px",
                  background: "rgba(239, 68, 68, 0.1)",
                  border: "1px solid rgba(239, 68, 68, 0.3)",
                  color: "#ef4444",
                  fontSize: "13px",
                  display: "inline-block",
                }}
              >
                ⚠️ {errorMessage}
              </div>
            )}
          </div>
        ) : (
          /* Visualização de Resultados */
          <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
            {/* Header do Arquivo Carregado */}
            <div
              style={{
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: "16px",
                padding: "20px 28px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "16px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                <div
                  style={{
                    width: "48px",
                    height: "48px",
                    borderRadius: "12px",
                    background: "rgba(16, 185, 129, 0.1)",
                    display: "grid",
                    placeItems: "center",
                    fontSize: "24px",
                  }}
                >
                  🗺️
                </div>
                <div>
                  <h3 style={{ fontSize: "17px", fontWeight: 700, margin: 0 }}>{fileName}</h3>
                  <p style={{ fontSize: "12.5px", color: "var(--text-secondary)", margin: "4px 0 0 0" }}>
                    {geometry.polygons.length} {tr("polígono(s)", "polygon(s)")} • {totalVertices} {tr("vértices", "vertices")} • {tr("Topologia", "Topology")}:{" "}
                    {topology?.valid ? (
                      <span style={{ color: "#10b981", fontWeight: 600 }}>{tr("Válida (Sem auto-interseção)", "Valid (No self-intersection)")}</span>
                    ) : (
                      <span style={{ color: "#ef4444", fontWeight: 600 }}>{topology?.errors?.[0] || tr("Erro topológico", "Topology error")}</span>
                    )}
                  </p>
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <button
                  onClick={handleDownloadGeoJson}
                  style={{
                    padding: "8px 16px",
                    borderRadius: "8px",
                    background: "var(--surface-raised, #f3f4f6)",
                    border: "1px solid var(--line-strong)",
                    color: "var(--text-primary)",
                    fontSize: "12.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {tr("Exportar GeoJSON", "Export GeoJSON")}
                </button>
                <button
                  onClick={handleReset}
                  style={{
                    padding: "8px 16px",
                    borderRadius: "8px",
                    background: "rgba(239, 68, 68, 0.1)",
                    border: "1px solid rgba(239, 68, 68, 0.3)",
                    color: "#ef4444",
                    fontSize: "12.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {tr("Verificar Outro KML", "Verify Another KML")}
                </button>
              </div>
            </div>

            {/* Grid com Métricas Rápidas */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: "16px",
              }}
            >
              <div
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--line)",
                  borderRadius: "14px",
                  padding: "18px 20px",
                }}
              >
                <span style={{ fontSize: "12px", color: "var(--text-tertiary)", fontWeight: 600 }}>{tr("ÁREA MEDIDA", "MEASURED AREA")}</span>
                <div style={{ fontSize: "24px", fontWeight: 800, marginTop: "6px", color: "#10b981" }}>
                  {area.toLocaleString(numberLocale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ha
                </div>
                <span style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>{tr("Cálculo geodésico WGS84", "WGS84 geodesic calculation")}</span>
              </div>

              <div
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--line)",
                  borderRadius: "14px",
                  padding: "18px 20px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: "12px", color: "var(--text-tertiary)", fontWeight: 600 }}>
                    {tr("COORDENADA CENTRÓIDE", "CENTROID COORDINATE")}
                  </span>
                  {centerCoord && (
                    <button
                      onClick={() => handleCopyCoords()}
                      style={{
                        background: "none",
                        border: "none",
                        color: copiedCoords ? "#10b981" : "var(--brand-crimson)",
                        fontSize: "11px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {copiedCoords ? tr("Copiado!", "Copied!") : tr("Copiar", "Copy")}
                    </button>
                  )}
                </div>
                <div style={{ fontSize: "16px", fontWeight: 700, marginTop: "10px" }}>
                  {centerCoord ? `${centerCoord.lat.toFixed(6)}, ${centerCoord.lng.toFixed(6)}` : "—"}
                </div>
                <span style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>{tr("Ponto focal para auditoria", "Audit focal point")}</span>
              </div>

              <div
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--line)",
                  borderRadius: "14px",
                  padding: "18px 20px",
                }}
              >
                <span style={{ fontSize: "12px", color: "var(--text-tertiary)", fontWeight: 600 }}>
                  {tr("MARCO TEMPORAL EUDR", "EUDR CUTOFF DATE")}
                </span>
                <div style={{ fontSize: "20px", fontWeight: 700, marginTop: "8px" }}>31 / 12 / 2020</div>
                <span style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>{tr("Data de corte regulatório", "Regulatory cutoff date")}</span>
              </div>

              <div
                style={{
                  background: "var(--surface)",
                  border: "1px solid var(--line)",
                  borderRadius: "14px",
                  padding: "18px 20px",
                }}
              >
                <span style={{ fontSize: "12px", color: "var(--text-tertiary)", fontWeight: 600 }}>{tr("STATUS EUDR", "EUDR STATUS")}</span>
                <div style={{ marginTop: "8px" }}>
                  {isLoadingCheck ? (
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#0284c7" }}>
                      <span className="spinner" style={{ width: "14px", height: "14px" }} />
                      <span style={{ fontSize: "14px", fontWeight: 700 }}>{tr("Consultando satélites...", "Querying satellites...")}</span>
                    </div>
                  ) : checkResult?.status === "clear" ? (
                    <span style={{ color: "#10b981", fontSize: "15px", fontWeight: 800, display: "flex", alignItems: "center", gap: "6px" }}>
                      ✅ {tr("Conforme EUDR", "EUDR Compliant")}
                    </span>
                  ) : checkResult?.status === "attention" ? (
                    <span style={{ color: "#f59e0b", fontSize: "15px", fontWeight: 800, display: "flex", alignItems: "center", gap: "6px" }}>
                      ⚠️ {tr("Alerta Detectado", "Alert Detected")}
                    </span>
                  ) : (
                    <span style={{ color: "#ef4444", fontSize: "14px", fontWeight: 700 }}>{tr("Erro na consulta", "Query error")}</span>
                  )}
                </div>
                <span style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>
                  {checkResult ? `${tr("Auditado em", "Audited on")} ${new Date(checkResult.checkedAt).toLocaleDateString(numberLocale)}` : tr("Aguardando retorno", "Awaiting response")}
                </span>
              </div>
            </div>

            {/* Banner de Resultado de Auditoria */}
            {checkResult && (
              <div
                style={{
                  padding: "20px 24px",
                  borderRadius: "14px",
                  border:
                    checkResult.status === "clear"
                      ? "1px solid rgba(16, 185, 129, 0.4)"
                      : checkResult.status === "attention"
                      ? "1px solid rgba(245, 158, 11, 0.4)"
                      : "1px solid rgba(239, 68, 68, 0.4)",
                  background:
                    checkResult.status === "clear"
                      ? "rgba(16, 185, 129, 0.08)"
                      : checkResult.status === "attention"
                      ? "rgba(245, 158, 11, 0.08)"
                      : "rgba(239, 68, 68, 0.08)",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "14px",
                }}
              >
                <span style={{ fontSize: "24px", lineHeight: 1 }}>
                  {checkResult.status === "clear" ? "🛡️" : checkResult.status === "attention" ? "⚠️" : "❌"}
                </span>
                <div style={{ flex: 1 }}>
                  <h4
                    style={{
                      fontSize: "16px",
                      fontWeight: 700,
                      margin: "0 0 4px 0",
                      color:
                        checkResult.status === "clear"
                          ? "#10b981"
                          : checkResult.status === "attention"
                          ? "#f59e0b"
                          : "#ef4444",
                    }}
                  >
                    {checkResult.status === "clear"
                      ? tr("Área Sem Desmatamento Após 31/12/2020", "Deforestation-Free Area After 31/12/2020")
                      : checkResult.status === "attention"
                      ? tr("Alerta de Supressão / Mudança de Cobertura", "Clearing / Land Cover Change Alert")
                      : tr("Erro na Checagem Remota", "Remote Check Error")}
                  </h4>
                  <p style={{ fontSize: "13px", margin: 0, color: "var(--text-secondary)" }}>
                    {checkResult.message}
                  </p>
                  {checkResult.sentinelNdvi && (
                    <div
                      style={{
                        marginTop: "12px",
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "10px",
                        fontSize: "12px",
                      }}
                    >
                      <span
                        style={{
                          padding: "4px 8px",
                          borderRadius: "6px",
                          background: "var(--surface)",
                          border: "1px solid var(--line)",
                        }}
                      >
                        NDVI 2020: <strong>{checkResult.sentinelNdvi.ndvi2020 ?? "—"}</strong>
                      </span>
                      <span
                        style={{
                          padding: "4px 8px",
                          borderRadius: "6px",
                          background: "var(--surface)",
                          border: "1px solid var(--line)",
                        }}
                      >
                        {tr("NDVI recente", "Recent NDVI")}: <strong>{checkResult.sentinelNdvi.ndviRecent ?? "—"}</strong>
                      </span>
                      <span
                        style={{
                          padding: "4px 8px",
                          borderRadius: "6px",
                          background: "var(--surface)",
                          border: "1px solid var(--line)",
                          color:
                            checkResult.sentinelNdvi.status === "attention"
                              ? "#f59e0b"
                              : "var(--text-secondary)",
                        }}
                      >
                        Δ: <strong>{checkResult.sentinelNdvi.delta ?? "—"}</strong>
                      </span>
                      {!checkResult.sentinelNdvi.configured && (
                        <span style={{ color: "var(--text-tertiary)" }}>
                          {tr("Configure SH_CLIENT_ID e SH_CLIENT_SECRET para NDVI automático.", "Set SH_CLIENT_ID and SH_CLIENT_SECRET for automatic NDVI.")}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Mapa Interativo de Satélite */}
            <div
              style={{
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: "16px",
                padding: "20px",
                overflow: "hidden",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
                <h4 style={{ fontSize: "15px", fontWeight: 700, margin: 0 }}>
                  {tr("Visualização de Satélite do Polígono", "Satellite View of the Polygon")}
                </h4>
                <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
                  {tr("Camadas: Imagem de Alta Resolução + Vetor KML", "Layers: High-Resolution Imagery + KML Vector")}
                </span>
              </div>

              <div style={{ borderRadius: "12px", overflow: "hidden", height: "400px" }}>
                <MapPreviewComponent
                  geometry={geometry}
                  plotName={fileName || tr("Talhão KML", "KML Plot")}
                  plotArea={area}
                />
              </div>
            </div>

            {/* Conferência visual do Padrão TRACES NT (sem alterar o GeoJSON exportado) */}
            <TracesStandardCard geometry={geometry} plotId={fileName || "PLOT"} />

            {/* Hub de Auditoria Cruzada - 9 Plataformas */}
            <div
              style={{
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: "16px",
                padding: "24px",
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: "12px", marginBottom: "16px" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <h4 style={{ fontSize: "17px", fontWeight: 700, margin: 0 }}>
                      {tr("Hub de Auditoria Cruzada — 9 Plataformas Oficiais", "Cross-Audit Hub — 9 Official Platforms")}
                    </h4>
                    {downloadFeedback && (
                      <span
                        style={{
                          fontSize: "11.5px",
                          fontWeight: 700,
                          color: "#10b981",
                          background: "rgba(16, 185, 129, 0.12)",
                          border: "1px solid rgba(16, 185, 129, 0.3)",
                          padding: "2px 8px",
                          borderRadius: "6px",
                        }}
                      >
                        ✓ {downloadFeedback}
                      </span>
                    )}
                  </div>
                  <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: "4px 0 0 0", maxWidth: "720px" }}>
                    {tr("Valide a conformidade do talhão em múltiplos satélites e portais oficiais com coordenadas, links diretos e arquivos prontos para importação.", "Validate the plot's compliance across multiple satellites and official portals with coordinates, direct links and import-ready files.")}
                  </p>
                </div>
                <button
                  onClick={() => setShowApiModal(true)}
                  style={{
                    background: "rgba(3, 105, 161, 0.08)",
                    border: "1px solid rgba(3, 105, 161, 0.25)",
                    color: "#0284c7",
                    padding: "8px 16px",
                    borderRadius: "8px",
                    fontSize: "12.5px",
                    fontWeight: 650,
                    cursor: "pointer",
                  }}
                >
                  🔑 {tr("Guia de APIs & Conexões", "APIs & Connections Guide")}
                </button>
              </div>

              {/* Banner Didático de Explicação de Portais Governamentais */}
              <div
                style={{
                  background: "rgba(2, 132, 199, 0.06)",
                  border: "1px solid rgba(2, 132, 199, 0.2)",
                  borderRadius: "12px",
                  padding: "12px 16px",
                  marginBottom: "18px",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: "10px",
                }}
              >
                <span style={{ fontSize: "18px", lineHeight: 1 }}>💡</span>
                <div style={{ fontSize: "12px", color: "var(--text-secondary)", lineHeight: 1.45 }}>
                  <strong style={{ color: "var(--text-primary)" }}>{tr("Como funcionam os acessos às plataformas:", "How platform access works:")}</strong>
                  <br />
                  {locale === "en" ? (
                    <>
                      Platforms such as <strong>Global Forest Watch</strong>, <strong>Sentinel Hub</strong> and <strong>Google Satellite</strong> open with <strong>direct zoom on your plot</strong>.
                      Government portals such as <strong>MapBiomas</strong>, <strong>Forest EU</strong> and <strong>TerraBrasilis</strong> do not read coordinates from the URL; to check them, click <strong>"📥 Download GeoJSON"</strong> or <strong>"📥 Download KML"</strong> on the platform card and load the file on the portal map (Upload AOI / Import Layer).
                    </>
                  ) : (
                    <>
                      Plataformas como <strong>Global Forest Watch</strong>, <strong>Sentinel Hub</strong> e <strong>Google Satélite</strong> abrem com <strong>zoom direto no seu talhão</strong>.
                      Já portais governamentais como <strong>MapBiomas</strong>, <strong>Forest EU</strong> e <strong>TerraBrasilis</strong> não leem coordenadas na URL; para consultá-los, clique no botão <strong>"📥 Baixar GeoJSON"</strong> ou <strong>"📥 Baixar KML"</strong> no card da plataforma e carregue o arquivo no mapa do portal (Upload AOI / Importar Camada).
                    </>
                  )}
                </div>
              </div>

              {/* Filtros de Categoria */}
              <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "16px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "12px", fontWeight: 700, color: "var(--text-tertiary)", marginRight: "4px" }}>
                  {tr("FILTRAR:", "FILTER:")}
                </span>
                <button
                  onClick={() => setFilterCategory("all")}
                  style={{
                    background: filterCategory === "all" ? "var(--brand-crimson)" : "var(--bg-canvas)",
                    color: filterCategory === "all" ? "#ffffff" : "var(--text-secondary)",
                    border: "1px solid var(--line)",
                    borderRadius: "8px",
                    padding: "6px 12px",
                    fontSize: "12px",
                    fontWeight: 650,
                    cursor: "pointer",
                  }}
                >
                  🌐 {tr("Todas", "All")} ({platforms.length})
                </button>
                <button
                  onClick={() => setFilterCategory("direct")}
                  style={{
                    background: filterCategory === "direct" ? "#10b981" : "var(--bg-canvas)",
                    color: filterCategory === "direct" ? "#ffffff" : "var(--text-secondary)",
                    border: "1px solid var(--line)",
                    borderRadius: "8px",
                    padding: "6px 12px",
                    fontSize: "12px",
                    fontWeight: 650,
                    cursor: "pointer",
                  }}
                >
                  🚀 {tr("Zoom Direto no Talhão", "Direct Zoom to Plot")} ({platforms.filter((p) => p.category === "direct").length})
                </button>
                <button
                  onClick={() => setFilterCategory("portal")}
                  style={{
                    background: filterCategory === "portal" ? "#0284c7" : "var(--bg-canvas)",
                    color: filterCategory === "portal" ? "#ffffff" : "var(--text-secondary)",
                    border: "1px solid var(--line)",
                    borderRadius: "8px",
                    padding: "6px 12px",
                    fontSize: "12px",
                    fontWeight: 650,
                    cursor: "pointer",
                  }}
                >
                  🏛️ {tr("Portais Oficiais & Governamentais", "Official & Government Portals")} ({platforms.filter((p) => p.category === "portal").length})
                </button>
              </div>

              {/* Grade de Cards das Plataformas */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
                  gap: "14px",
                }}
              >
                {platforms
                  .filter((plat) => filterCategory === "all" || plat.category === filterCategory)
                  .map((plat) => (
                    <div
                      key={plat.id}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        gap: "12px",
                        padding: "16px 18px",
                        borderRadius: "14px",
                        background: "var(--bg-canvas)",
                        border: "1px solid var(--line)",
                        transition: "border-color 0.15s ease",
                      }}
                    >
                      <div>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", marginBottom: "6px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                            <span style={{ fontSize: "22px" }}>{plat.icon}</span>
                            <div>
                              <div style={{ fontSize: "14px", fontWeight: 700, color: "var(--text-primary)" }}>
                                {plat.name}
                              </div>
                              <span style={{ fontSize: "11px", color: plat.badgeColor, fontWeight: 650 }}>
                                {plat.badgeText}
                              </span>
                            </div>
                          </div>
                          <span
                            style={{
                              fontSize: "10px",
                              fontWeight: 700,
                              textTransform: "uppercase",
                              letterSpacing: "0.04em",
                              padding: "2px 6px",
                              borderRadius: "4px",
                              background: plat.category === "direct" ? "rgba(16, 185, 129, 0.1)" : "rgba(2, 132, 199, 0.1)",
                              color: plat.category === "direct" ? "#10b981" : "#0284c7",
                            }}
                          >
                            {plat.category === "direct" ? tr("Zoom Direto", "Direct Zoom") : tr("Portal Oficial", "Official Portal")}
                          </span>
                        </div>
                        <p
                          style={{
                            fontSize: "12px",
                            color: "var(--text-secondary)",
                            margin: "6px 0 0 0",
                            lineHeight: 1.35,
                          }}
                        >
                          {plat.desc}
                        </p>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "8px" }}>
                        {/* Botão de Acesso Principal e Copiar Coordenadas */}
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <a
                            href={plat.mainUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              flex: 1,
                              textAlign: "center",
                              background: plat.category === "direct" ? "var(--brand-crimson)" : "#0284c7",
                              color: "#ffffff",
                              padding: "8px 12px",
                              borderRadius: "8px",
                              fontSize: "12px",
                              fontWeight: 700,
                              textDecoration: "none",
                              display: "block",
                            }}
                          >
                            {plat.mainLabel}
                          </a>

                          <button
                            onClick={() => handleCopyCoords(plat.name)}
                            title={tr("Copiar latitude e longitude para colar na busca do portal", "Copy latitude and longitude to paste into the portal search")}
                            style={{
                              background: "var(--surface)",
                              border: "1px solid var(--line-strong)",
                              color: copiedPlatformName === plat.name ? "#10b981" : "var(--text-secondary)",
                              padding: "8px 12px",
                              borderRadius: "8px",
                              fontSize: "11.5px",
                              fontWeight: 600,
                              cursor: "pointer",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {copiedPlatformName === plat.name ? tr("✓ Copiado!", "✓ Copied!") : "📋 Lat/Lng"}
                          </button>
                        </div>

                        {/* Ações de Download 1-Clique do Arquivo para Importação no Portal */}
                        {plat.allowDirectDownload && (
                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <button
                              onClick={handleDownloadGeoJson}
                              title={tr("Baixar arquivo GeoJSON para importar neste portal", "Download a GeoJSON file to import into this portal")}
                              style={{
                                flex: 1,
                                background: "rgba(2, 132, 199, 0.08)",
                                border: "1px solid rgba(2, 132, 199, 0.25)",
                                color: "#0284c7",
                                padding: "6px 8px",
                                borderRadius: "6px",
                                fontSize: "11px",
                                fontWeight: 650,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: "4px",
                              }}
                            >
                              📥 {tr("Baixar GeoJSON", "Download GeoJSON")}
                            </button>

                            <button
                              onClick={handleDownloadKml}
                              title={tr("Baixar arquivo KML para importar neste portal", "Download a KML file to import into this portal")}
                              style={{
                                flex: 1,
                                background: "rgba(16, 185, 129, 0.08)",
                                border: "1px solid rgba(16, 185, 129, 0.25)",
                                color: "#10b981",
                                padding: "6px 8px",
                                borderRadius: "6px",
                                fontSize: "11px",
                                fontWeight: 650,
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: "4px",
                              }}
                            >
                              📥 {tr("Baixar KML", "Download KML")}
                            </button>
                          </div>
                        )}

                        {/* Nota Explicativa para Portais que requerem upload */}
                        {plat.requiresUploadNote && (
                          <div
                            style={{
                              background: "rgba(245, 158, 11, 0.07)",
                              border: "1px solid rgba(245, 158, 11, 0.22)",
                              borderRadius: "8px",
                              padding: "8px 10px",
                              fontSize: "11px",
                              color: "var(--text-secondary)",
                              lineHeight: 1.35,
                              display: "flex",
                              alignItems: "flex-start",
                              gap: "6px",
                            }}
                          >
                            <span style={{ fontSize: "13px", lineHeight: 1 }}>💡</span>
                            <span>{plat.requiresUploadNote}</span>
                          </div>
                        )}

                        {plat.secondaryUrl && (
                          <a
                            href={plat.secondaryUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              textAlign: "center",
                              color: "var(--text-secondary)",
                              fontSize: "11px",
                              padding: "2px 6px",
                              textDecoration: "underline",
                            }}
                          >
                            {plat.secondaryLabel}
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Modal: Guia Completo de APIs e Integração */}
      {showApiModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.65)",
            backdropFilter: "blur(6px)",
            zIndex: 9999,
            display: "grid",
            placeItems: "center",
            padding: "20px",
          }}
          onClick={() => setShowApiModal(false)}
        >
          <div
            style={{
              background: "var(--surface)",
              border: "1px solid var(--line)",
              borderRadius: "20px",
              padding: "32px",
              maxWidth: "760px",
              width: "100%",
              maxHeight: "85vh",
              overflowY: "auto",
              boxShadow: "0 25px 50px -12px rgba(0,0,0,0.5)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "20px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <span style={{ fontSize: "28px" }}>🔑</span>
                <div>
                  <h3 style={{ fontSize: "19px", fontWeight: 800, margin: 0 }}>
                    {tr("Guia de Obtenção de APIs & Acessos", "Guide to Obtaining APIs & Access")}
                  </h3>
                  <p style={{ fontSize: "12.5px", color: "var(--text-secondary)", margin: "2px 0 0 0" }}>
                    {tr("Como obter chaves, tokens e conectar cada uma das 9 plataformas ao sistema FAF", "How to get keys and tokens and connect each of the 9 platforms to the FAF system")}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowApiModal(false)}
                style={{
                  background: "transparent",
                  border: "none",
                  fontSize: "22px",
                  cursor: "pointer",
                  color: "var(--text-secondary)",
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              {platforms.map((p) => (
                <div
                  key={p.name}
                  style={{
                    padding: "16px",
                    borderRadius: "12px",
                    background: "var(--bg-canvas)",
                    border: "1px solid var(--line)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "6px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span>{p.icon}</span>
                      <strong style={{ fontSize: "14px" }}>{p.name}</strong>
                      <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>({p.apiName})</span>
                    </div>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: 650,
                        padding: "2px 8px",
                        borderRadius: "999px",
                        background: "rgba(16, 185, 129, 0.12)",
                        color: "#10b981",
                        border: "1px solid rgba(16, 185, 129, 0.3)",
                      }}
                    >
                      {p.apiStatus}
                    </span>
                  </div>
                  <p style={{ fontSize: "12.5px", color: "var(--text-secondary)", margin: 0, lineHeight: 1.4 }}>
                    {p.apiHowTo}
                  </p>
                </div>
              ))}
            </div>

            <div style={{ marginTop: "24px", textAlign: "right" }}>
              <button
                onClick={() => setShowApiModal(false)}
                style={{
                  background: "var(--brand-crimson)",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: "8px",
                  padding: "10px 22px",
                  fontSize: "13px",
                  fontWeight: 650,
                  cursor: "pointer",
                }}
              >
                {tr("Entendido, Fechar", "Got it, Close")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
