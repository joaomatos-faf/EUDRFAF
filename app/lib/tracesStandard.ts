import {
  buildEudrGeoJson,
  calculateAreaHectares,
  validatePolygonTopology,
  type GeometryData,
  type Position,
} from "./eudr";

export type TracesCheckStatus = "ok" | "warning" | "fail";

export interface TracesCheckItem {
  id: string;
  labelPt: string;
  labelEn: string;
  status: TracesCheckStatus;
  detailPt: string;
  detailEn: string;
}

export interface TracesStandardReport {
  overallStatus: "compliant" | "attention" | "non_compliant";
  passedCount: number;
  warningCount: number;
  failedCount: number;
  totalCount: number;
  areaHa: number;
  vertexCount: number;
  estimatedBytes: number;
  checks: TracesCheckItem[];
}

function ringSignedArea(ring: Position[]): number {
  let area = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return area / 2;
}

function countDecimals(num: number): number {
  if (!Number.isFinite(num)) return 0;
  const str = String(num);
  const dot = str.indexOf(".");
  if (dot === -1) return 0;
  const exp = str.indexOf("e", dot);
  return exp === -1 ? str.length - dot - 1 : exp - dot - 1;
}

export function evaluateTracesStandard(
  geometry: GeometryData | null,
  plotId = "PLOT"
): TracesStandardReport | null {
  if (!geometry || !geometry.polygons || geometry.polygons.length === 0) {
    return null;
  }

  const topology = validatePolygonTopology(geometry);
  const areaHa = calculateAreaHectares(geometry);
  const checks: TracesCheckItem[] = [];

  let totalVertices = 0;
  let allRingsClosed = true;
  let allWgs84Valid = true;
  let hasZCoords = false;
  let maxDecimals = 0;
  let rightHandRuleOk = true;

  for (const polygon of geometry.polygons) {
    for (let rIdx = 0; rIdx < polygon.length; rIdx++) {
      const ring = polygon[rIdx];
      if (!ring || ring.length < 4) {
        allRingsClosed = false;
        continue;
      }

      const first = ring[0];
      const last = ring[ring.length - 1];
      if (Math.abs(first[0] - last[0]) > 1e-7 || Math.abs(first[1] - last[1]) > 1e-7) {
        allRingsClosed = false;
      }

      const signed = ringSignedArea(ring);
      // RFC 7946 Right-Hand Rule: outer ring CCW (signed > 0), holes CW (signed < 0)
      if (rIdx === 0 && signed < 0) {
        rightHandRuleOk = false;
      } else if (rIdx > 0 && signed > 0) {
        rightHandRuleOk = false;
      }

      for (const pos of ring) {
        totalVertices++;
        if (pos.length > 2) {
          hasZCoords = true;
        }
        const [lng, lat] = pos;
        if (
          !Number.isFinite(lng) ||
          !Number.isFinite(lat) ||
          lng < -180 ||
          lng > 180 ||
          lat < -90 ||
          lat > 90
        ) {
          allWgs84Valid = false;
        }
        maxDecimals = Math.max(maxDecimals, countDecimals(lng), countDecimals(lat));
      }
    }
  }

  // 1. Sistema de coordenadas WGS 84 (EPSG:4326)
  checks.push({
    id: "wgs84",
    labelPt: "Sistema WGS 84 (EPSG:4326)",
    labelEn: "WGS 84 CRS (EPSG:4326)",
    status: allWgs84Valid ? "ok" : "fail",
    detailPt: allWgs84Valid
      ? "Todas as coordenadas estão em graus decimais WGS 84 válidos."
      : "Existem coordenadas fora dos limites WGS 84 [-180..180, -90..90].",
    detailEn: allWgs84Valid
      ? "All coordinates are valid WGS 84 decimal degrees."
      : "Coordinates found outside WGS 84 limits [-180..180, -90..90].",
  });

  // 2. Anéis fechados
  checks.push({
    id: "closed_rings",
    labelPt: "Anéis fechados (≥ 4 pontos)",
    labelEn: "Closed rings (≥ 4 points)",
    status: allRingsClosed ? "ok" : "fail",
    detailPt: allRingsClosed
      ? "Todos os polígonos possuem anel inicial/final fechado corretamente."
      : "Um ou mais anéis não estão fechados ou têm menos de 4 vértices.",
    detailEn: allRingsClosed
      ? "All polygons have properly closed start/end rings."
      : "One or more rings are unclosed or have fewer than 4 vertices.",
  });

  // 3. Topologia (sem auto-interseção)
  checks.push({
    id: "topology",
    labelPt: "Topologia sem auto-interseção",
    labelEn: "Self-intersection-free topology",
    status: topology.valid ? (topology.warnings.length > 0 ? "warning" : "ok") : "fail",
    detailPt: topology.valid
      ? topology.warnings.length > 0
        ? `${topology.warnings.length} alerta(s) topológico(s) detectado(s).`
        : "Polígono sem auto-interseções ou furos inválidos."
      : topology.errors[0] || "Erro topológico detectado no polígono.",
    detailEn: topology.valid
      ? topology.warnings.length > 0
        ? `${topology.warnings.length} topological warning(s) detected.`
        : "Polygon has no self-intersections or invalid holes."
      : topology.errors[0] || "Topological error detected in polygon.",
  });

  // 4. Regra dos 4 hectares (Art. 2(28) EUDR)
  const over4Ha = areaHa > 4;
  checks.push({
    id: "four_hectares_rule",
    labelPt: "Regra dos 4 hectares (Art. 2º EUDR)",
    labelEn: "4-hectare rule (EUDR Art. 2)",
    status: "ok",
    detailPt: over4Ha
      ? `${areaHa.toFixed(2)} ha (> 4 ha): polígono obrigatório — atendido com ${geometry.polygons.length === 1 ? "Polygon" : "MultiPolygon"}.`
      : `${areaHa.toFixed(2)} ha (≤ 4 ha): ponto ou polígono aceitos — atendido com polígono completo.`,
    detailEn: over4Ha
      ? `${areaHa.toFixed(2)} ha (> 4 ha): polygon required — met with ${geometry.polygons.length === 1 ? "Polygon" : "MultiPolygon"}.`
      : `${areaHa.toFixed(2)} ha (≤ 4 ha): point or polygon accepted — met with full polygon.`,
  });

  // 5. Orientação dos anéis (RFC 7946 Right-Hand Rule)
  checks.push({
    id: "winding_order",
    labelPt: "Orientação RFC 7946 (Mão Direita)",
    labelEn: "RFC 7946 Right-Hand Rule",
    status: rightHandRuleOk ? "ok" : "warning",
    detailPt: rightHandRuleOk
      ? "Anel externo anti-horário e furos horários conforme RFC 7946."
      : "Orientação de vértices invertida em relação à RFC 7946 (recomendação TRACES NT).",
    detailEn: rightHandRuleOk
      ? "Counter-clockwise outer ring and clockwise holes per RFC 7946."
      : "Vertex winding order is inverted relative to RFC 7946 (TRACES NT recommendation).",
  });

  // 6. Precisão de 6 casas decimais
  checks.push({
    id: "precision_6_decimals",
    labelPt: "Precisão de coordenadas (6 casas decimais)",
    labelEn: "Coordinate precision (6 decimal places)",
    status: maxDecimals <= 6 ? "ok" : "warning",
    detailPt:
      maxDecimals <= 6
        ? `Máximo de ${maxDecimals} casas decimais (dentro do padrão de 6 casas do TRACES NT).`
        : `Detectadas até ${maxDecimals} casas decimais (TRACES NT recomenda até 6 casas ~0,11 m).`,
    detailEn:
      maxDecimals <= 6
        ? `Maximum of ${maxDecimals} decimal places (within TRACES NT 6-decimal standard).`
        : `Up to ${maxDecimals} decimal places found (TRACES NT recommends up to 6 decimals ~0.11 m).`,
  });

  // 7. Geometria 2D (sem altitude Z)
  checks.push({
    id: "geometry_2d",
    labelPt: "Coordenadas 2D (sem altitude Z)",
    labelEn: "2D coordinates (no Z altitude)",
    status: hasZCoords ? "warning" : "ok",
    detailPt: hasZCoords
      ? "Coordenadas 3D (Z/altitude) detectadas; TRACES NT espera apenas [lon, lat]."
      : "Apenas coordenadas 2D [longitude, latitude], conforme esperado.",
    detailEn: hasZCoords
      ? "3D (Z/altitude) coordinates detected; TRACES NT expects [lon, lat] only."
      : "2D [longitude, latitude] coordinates only, as expected.",
  });

  // 8. Tamanho do GeoJSON (< 25 MB)
  const geoJsonStr = JSON.stringify(buildEudrGeoJson(geometry, plotId || "PLOT", areaHa));
  const estimatedBytes = new TextEncoder().encode(geoJsonStr).length;
  const maxBytes = 25 * 1024 * 1024;
  const sizeKb = (estimatedBytes / 1024).toFixed(1);
  checks.push({
    id: "file_size",
    labelPt: "Limite de tamanho TRACES NT (< 25 MB)",
    labelEn: "TRACES NT file size limit (< 25 MB)",
    status: estimatedBytes <= maxBytes ? "ok" : "fail",
    detailPt:
      estimatedBytes <= maxBytes
        ? `Tamanho estimado de ${sizeKb} KB (${totalVertices.toLocaleString("pt-BR")} vértices).`
        : `Tamanho de ${(estimatedBytes / (1024 * 1024)).toFixed(2)} MB excede o limite de 25 MB do TRACES NT.`,
    detailEn:
      estimatedBytes <= maxBytes
        ? `Estimated size of ${sizeKb} KB (${totalVertices.toLocaleString("en-US")} vertices).`
        : `Size of ${(estimatedBytes / (1024 * 1024)).toFixed(2)} MB exceeds the 25 MB TRACES NT limit.`,
  });

  const passedCount = checks.filter((c) => c.status === "ok").length;
  const warningCount = checks.filter((c) => c.status === "warning").length;
  const failedCount = checks.filter((c) => c.status === "fail").length;

  const overallStatus =
    failedCount > 0 ? "non_compliant" : warningCount > 0 ? "attention" : "compliant";

  return {
    overallStatus,
    passedCount,
    warningCount,
    failedCount,
    totalCount: checks.length,
    areaHa,
    vertexCount: totalVertices,
    estimatedBytes,
    checks,
  };
}
