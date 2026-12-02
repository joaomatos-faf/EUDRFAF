export type Position = [number, number];
export type PolygonCoordinates = Position[][];
export type GeometryData = { polygons: PolygonCoordinates[] };
export type ShapefileAttributes = {
  farm?: string;
  producer?: string;
  supplier?: string;
  region?: string;
  municipality?: string;
  state?: string;
  mappedAt?: string;
  checkedAt?: string;
  compliance?: string;
  mappedBy?: string;
  car?: string;
};

const encoder = new TextEncoder();

/**
 * Escolhe a mensagem pelo idioma ativo no navegador (cookie faf_eudr_locale).
 * No servidor e nos testes, onde não há document, retorna sempre PT.
 */
function msg(pt: string, en: string): string {
  if (typeof document === "undefined") return pt;
  return /(?:^|; )faf_eudr_locale=en(?:;|$)/.test(document.cookie) ? en : pt;
}

/**
 * Conversão de coordenadas métricas UTM (Universal Transverse Mercator) para coordenadas geográficas WGS 84 (EPSG:4326).
 * Utiliza a formulação Transversa de Mercator baseada no elipsoide WGS84 / GRS80.
 *
 * Distinção de Sistemas de Coordenadas de Referência (CRS):
 * - EPSG:4326: WGS 84 Geográfico (graus decimais, formato obrigatório para submissões EUDR / TRACES)
 * - EPSG:4674: SIRGAS 2000 Geográfico (sistema geodésico oficial brasileiro do IBGE/CAR)
 * - EPSG:31981 a 31985: SIRGAS 2000 / UTM Zonas 21S a 25S (projetado métrico)
 * - EPSG:32721 a 32725: WGS 84 / UTM Zonas 21S a 25S (projetado métrico)
 */
export function utmToWgs84(easting: number, northing: number, zoneNumber = 23, isSouth = true): Position {
  const a = 6378137.0; // WGS84 / GRS80 semi-major axis
  const f = 1 / 298.257223563; // flattening
  const e2 = 2 * f - f * f; // first eccentricity squared
  const ePrime2 = e2 / (1 - e2); // second eccentricity squared
  const k0 = 0.9996;

  const x = easting - 500000.0;
  const y = isSouth ? northing - 10000000.0 : northing;

  const m = y / k0;
  const mu = m / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 * e2 * e2) / 256));

  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));

  const phi1Rad =
    mu +
    ((3 * e1) / 2 - (27 * Math.pow(e1, 3)) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * Math.pow(e1, 4)) / 32) * Math.sin(4 * mu) +
    ((151 * Math.pow(e1, 3)) / 96) * Math.sin(6 * mu) +
    ((1097 * Math.pow(e1, 4)) / 512) * Math.sin(8 * mu);

  const sinPhi1 = Math.sin(phi1Rad);
  const cosPhi1 = Math.cos(phi1Rad);
  const tanPhi1 = Math.tan(phi1Rad);

  const n1 = a / Math.sqrt(1 - e2 * sinPhi1 * sinPhi1);
  const t1 = tanPhi1 * tanPhi1;
  const c1 = ePrime2 * cosPhi1 * cosPhi1;
  const r1 = (a * (1 - e2)) / Math.pow(1 - e2 * sinPhi1 * sinPhi1, 1.5);
  const d = x / (n1 * k0);

  const latRad =
    phi1Rad -
    ((n1 * tanPhi1) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * ePrime2) * Math.pow(d, 4)) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * ePrime2 - 3 * c1 * c1) * Math.pow(d, 6)) / 720);

  const lonOrigin = (zoneNumber - 1) * 6 - 180 + 3; // Central meridian
  const lonRad =
    (d -
      ((1 + 2 * t1 + c1) * Math.pow(d, 3)) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * ePrime2 + 24 * t1 * t1) * Math.pow(d, 5)) / 120) /
    cosPhi1;

  const lat = (latRad * 180) / Math.PI;
  const lon = lonOrigin + (lonRad * 180) / Math.PI;

  return [Number(lon.toFixed(7)), Number(lat.toFixed(7))];
}

/**
 * Normaliza coordenadas: Caso sejam detectadas coordenadas projetadas UTM (ex: Shapefile CAR com CRS omitido),
 * converte automaticamente para graus decimais geográficos WGS84.
 * Nota: Caso o fuso UTM não seja informado explicitamente, utiliza o fuso padrão parametrizado (ex: Zona 23S).
 */
export function normalizePosition(pos: Position, defaultZone = 23): Position {
  const [x, y] = pos;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return pos;

  // Standard WGS84 degrees check (-180..180, -90..90)
  if (x >= -180 && x <= 180 && y >= -90 && y <= 90) {
    return [Number(x.toFixed(7)), Number(y.toFixed(7))];
  }

  // Check if coordinates are in UTM South [Easting, Northing]
  if (x >= 100_000 && x <= 900_000 && y >= 6_000_000 && y <= 10_000_000) {
    return utmToWgs84(x, y, defaultZone, true);
  }

  // Check if coordinates were inverted [Northing, Easting]
  if (y >= 100_000 && y <= 900_000 && x >= 6_000_000 && x <= 10_000_000) {
    return utmToWgs84(y, x, defaultZone, true);
  }

  return pos;
}

function closeRing(ring: Position[]): Position[] {
  if (ring.length < 3) throw new Error(msg("O polígono precisa ter pelo menos três pontos.", "The polygon must have at least three points."));
  const normalizedRing = ring.map((p) => normalizePosition(p));
  const first = normalizedRing[0];
  const last = normalizedRing[normalizedRing.length - 1];
  return first[0] === last[0] && first[1] === last[1] ? normalizedRing : [...normalizedRing, [...first] as Position];
}

function coordinatesFromText(text: string): Position[] {
  const points = text
    .trim()
    .split(/\s+/)
    .map((item) => item.split(",").slice(0, 2).map(Number) as Position)
    .filter(([longitude, latitude]) => Number.isFinite(longitude) && Number.isFinite(latitude))
    .map((p) => normalizePosition(p));
  return closeRing(points);
}

function parseKml(text: string): GeometryData {
  const xml = new DOMParser().parseFromString(text, "application/xml");
  if (xml.querySelector("parsererror")) throw new Error(msg("O KML está inválido ou corrompido.", "The KML is invalid or corrupted."));
  const polygons = Array.from(xml.getElementsByTagName("Polygon")).map((polygon) => {
    const outer = polygon.getElementsByTagName("outerBoundaryIs")[0]?.getElementsByTagName("coordinates")[0]?.textContent;
    if (!outer) throw new Error(msg("Foi encontrado um polígono sem limite externo.", "A polygon without an outer boundary was found."));
    const holes = Array.from(polygon.getElementsByTagName("innerBoundaryIs")).map((boundary) => {
      const content = boundary.getElementsByTagName("coordinates")[0]?.textContent;
      if (!content) throw new Error(msg("Foi encontrado um limite interno inválido.", "An invalid inner boundary was found."));
      return coordinatesFromText(content);
    });
    return [coordinatesFromText(outer), ...holes];
  });
  if (!polygons.length) throw new Error(msg("Nenhum polígono foi encontrado no KML.", "No polygon was found in the KML."));
  return { polygons };
}

function parseGeoJson(text: string): GeometryData {
  const document = JSON.parse(text);
  const geometries = document.type === "FeatureCollection"
    ? document.features.map((feature: { geometry: unknown }) => feature.geometry)
    : document.type === "Feature"
      ? [document.geometry]
      : [document];
  const polygons: PolygonCoordinates[] = [];
  geometries.forEach((geometry: { type?: string; coordinates?: unknown }) => {
    if (geometry?.type === "Polygon") polygons.push(geometry.coordinates as PolygonCoordinates);
    if (geometry?.type === "MultiPolygon") polygons.push(...(geometry.coordinates as PolygonCoordinates[]));
  });
  if (!polygons.length) throw new Error(msg("O GeoJSON não contém Polygon ou MultiPolygon.", "The GeoJSON does not contain a Polygon or MultiPolygon."));
  return { polygons: polygons.map((polygon) => polygon.map((ring) => closeRing(ring.map(([x, y]) => normalizePosition([Number(x), Number(y)]))))) };
}

export async function parseGeometryFile(file: File): Promise<GeometryData> {
  const text = await file.text();
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".kml")) return parseKml(text);
  if (lower.endsWith(".json") || lower.endsWith(".geojson")) return parseGeoJson(text);
  throw new Error(msg("Selecione um arquivo .kml, .geojson ou .json.", "Select a .kml, .geojson or .json file."));
}

function ringArea(ring: Position[]): number {
  if (ring.length < 3) return 0;
  // WGS-84 authalic mean radius for sub-0.1% geodesic area accuracy worldwide
  const radius = 6371007.2;
  let total = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const current = ring[index];
    const next = ring[index + 1];
    const lonDelta = ((next[0] - current[0]) * Math.PI) / 180;
    const lat1 = (current[1] * Math.PI) / 180;
    const lat2 = (next[1] * Math.PI) / 180;
    total += lonDelta * (2 + Math.sin(lat1) + Math.sin(lat2));
  }
  return Math.abs((total * radius * radius) / 2);
}

export function calculateAreaHectares(data: GeometryData): number {
  const squareMeters = data.polygons.reduce((sum, polygon) => {
    const outer = ringArea(polygon[0]);
    const holes = polygon.slice(1).reduce((holeSum, ring) => holeSum + ringArea(ring), 0);
    return sum + Math.max(0, outer - holes);
  }, 0);
  const rawHectares = squareMeters / 10000;
  return Math.round(rawHectares * 100) / 100;
}

function perpendicularDistance(point: Position, lineStart: Position, lineEnd: Position): number {
  const [x, y] = point;
  const [x1, y1] = lineStart;
  const [x2, y2] = lineEnd;
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (dx === 0 && dy === 0) {
    return Math.hypot(x - x1, y - y1);
  }
  const numerator = Math.abs(dy * x - dx * y + x2 * y1 - y2 * x1);
  const denominator = Math.hypot(dx, dy);
  return numerator / denominator;
}

export function douglasPeucker(points: Position[], tolerance: number): Position[] {
  if (points.length <= 2) return points;
  let maxDistance = 0;
  let index = 0;
  const end = points.length - 1;
  for (let i = 1; i < end; i += 1) {
    const dist = perpendicularDistance(points[i], points[0], points[end]);
    if (dist > maxDistance) {
      maxDistance = dist;
      index = i;
    }
  }
  if (maxDistance > tolerance) {
    const rec1 = douglasPeucker(points.slice(0, index + 1), tolerance);
    const rec2 = douglasPeucker(points.slice(index), tolerance);
    return [...rec1.slice(0, rec1.length - 1), ...rec2];
  }
  return [points[0], points[end]];
}

/**
 * Helper to test if a 2D point [x, y] is inside a polygon ring (Ray-casting algorithm)
 */
export function isPointInPolygon(point: Position, ring: Position[]): boolean {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Helper to test if two 2D line segments [p1, p2] and [p3, p4] intersect strictly
 */
export function doSegmentsIntersect(p1: Position, p2: Position, p3: Position, p4: Position): boolean {
  const ccw = (a: Position, b: Position, c: Position) => {
    return (c[1] - a[1]) * (b[0] - a[0]) > (b[1] - a[1]) * (c[0] - a[0]);
  };
  return ccw(p1, p3, p4) !== ccw(p2, p3, p4) && ccw(p1, p2, p3) !== ccw(p1, p2, p4);
}

export function simplifyGeometry(
  data: GeometryData,
  maxPoints = 50000,
  tolerance = 0.00005,
  toleranceMeters?: number
): GeometryData {
  let totalPoints = 0;
  data.polygons.forEach((p) => p.forEach((r) => (totalPoints += r.length)));
  if (totalPoints <= maxPoints) return data;

  const simplifiedPolygons = data.polygons.map((polygon) =>
    polygon.map((ring) => {
      if (ring.length <= 4) return ring;
      const latRad = ((ring[0]?.[1] || -20) * Math.PI) / 180;
      const effectiveTolerance = toleranceMeters
        ? toleranceMeters / (111320 * Math.max(0.1, Math.cos(latRad)))
        : tolerance;
      let currentTol = effectiveTolerance;
      let simplified = douglasPeucker(ring, currentTol);
      let attempts = 0;
      while (simplified.length < 4 && currentTol > 1e-9 && attempts < 10) {
        currentTol /= 2;
        simplified = douglasPeucker(ring, currentTol);
        attempts += 1;
      }
      if (simplified.length >= 4 && simplified.length < ring.length) {
        const candidate = closeRing(simplified);
        // Garante que a simplificação não corrompeu a validade topológica
        const check = validatePolygonTopology({ polygons: [[candidate]] });
        if (check.valid) return candidate;
      }
      return ring;
    })
  );
  return { polygons: simplifiedPolygons };
}

export interface TopologyValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  stats: {
    polygonCount: number;
    ringCount: number;
    totalVertices: number;
    bbox: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
    areaHa: number;
  };
}

/**
 * Validates topological correctness of EUDR polygons:
 * - Closed rings & minimum 4 coordinates
 * - Valid WGS84 range
 * - Self-intersections (bowtie) on outer & inner rings
 * - Hole containment & intersection with outer boundary
 * - Multi-polygon overlap detection
 */
export function validatePolygonTopology(geometry: GeometryData | null): TopologyValidationResult {
  const result: TopologyValidationResult = {
    valid: true,
    errors: [],
    warnings: [],
    stats: {
      polygonCount: 0,
      ringCount: 0,
      totalVertices: 0,
      bbox: [0, 0, 0, 0],
      areaHa: 0,
    },
  };

  if (!geometry || !geometry.polygons || geometry.polygons.length === 0) {
    result.valid = false;
    result.errors.push(msg("Nenhum polígono encontrado na geometria.", "No polygon found in the geometry."));
    return result;
  }

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let totalVertices = 0;
  let ringCount = 0;

  result.stats.polygonCount = geometry.polygons.length;
  result.stats.areaHa = calculateAreaHectares(geometry);

  const polygonBBoxes: Array<[number, number, number, number]> = [];

  for (let pIdx = 0; pIdx < geometry.polygons.length; pIdx++) {
    const polygon = geometry.polygons[pIdx];
    if (!polygon || polygon.length === 0) {
      result.valid = false;
      result.errors.push(msg(`Polígono #${pIdx + 1} está vazio.`, `Polygon #${pIdx + 1} is empty.`));
      continue;
    }

    ringCount += polygon.length;
    const outerRing = polygon[0];
    let pMinX = Infinity, pMinY = Infinity, pMaxX = -Infinity, pMaxY = -Infinity;

    for (let rIdx = 0; rIdx < polygon.length; rIdx++) {
      const ring = polygon[rIdx];
      const isOuter = rIdx === 0;
      const ringName = isOuter
        ? msg(`Polígono #${pIdx + 1} (Anel Exterior)`, `Polygon #${pIdx + 1} (Outer Ring)`)
        : msg(`Polígono #${pIdx + 1} (Furo #${rIdx})`, `Polygon #${pIdx + 1} (Hole #${rIdx})`);

      if (ring.length < 4) {
        result.valid = false;
        result.errors.push(msg(`${ringName} possui menos de 4 pontos (mínimo 3 vértices + fechamento).`, `${ringName} has fewer than 4 points (minimum 3 vertices + closing point).`));
        continue;
      }

      // Check if ring is closed
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (Math.abs(first[0] - last[0]) > 1e-7 || Math.abs(first[1] - last[1]) > 1e-7) {
        result.warnings.push(msg(`${ringName} não está explicitamente fechado no arquivo original; deve ser normalizado antes da exportação.`, `${ringName} is not explicitly closed in the original file; it must be normalized before export.`));
      }

      // Check coordinates bounds & coordinate inversion
      for (let i = 0; i < ring.length; i++) {
        const [lng, lat] = ring[i];
        totalVertices++;

        if (isNaN(lng) || isNaN(lat)) {
          result.valid = false;
          result.errors.push(msg(`${ringName} contém coordenadas inválidas (NaN).`, `${ringName} contains invalid coordinates (NaN).`));
          continue;
        }

        if (lng < -180 || lng > 180 || lat < -90 || lat > 90) {
          result.valid = false;
          result.errors.push(msg(`${ringName} possui coordenadas fora dos limites WGS84: [${lng}, ${lat}].`, `${ringName} has coordinates outside the WGS84 limits: [${lng}, ${lat}].`));
        }

        // Detect swapped Lat/Lng in Brazil context (Brazil Latitude is negative -34 to +5, Longitude is negative -74 to -34)
        if (lat < -34 && lat > -75 && lng > -35 && lng < 6) {
          result.warnings.push(msg(`${ringName} pode ter coordenadas invertidas (Latitude/Longitude trocadas).`, `${ringName} may have inverted coordinates (Latitude/Longitude swapped).`));
        }

        minLng = Math.min(minLng, lng);
        maxLng = Math.max(maxLng, lng);
        minLat = Math.min(minLat, lat);
        maxLat = Math.max(maxLat, lat);

        if (isOuter) {
          pMinX = Math.min(pMinX, lng);
          pMaxX = Math.max(pMaxX, lng);
          pMinY = Math.min(pMinY, lat);
          pMaxY = Math.max(pMaxY, lat);
        }
      }

      // Check self-intersection (bowtie polygon) on rings with reasonable point counts
      if (ring.length <= 1000) {
        let hasSelfIntersection = false;
        for (let i = 0; i < ring.length - 1; i++) {
          for (let j = i + 2; j < ring.length - 1; j++) {
            if (i === 0 && j === ring.length - 2) continue; // Skip adjacent start/end
            if (doSegmentsIntersect(ring[i], ring[i + 1], ring[j], ring[j + 1])) {
              hasSelfIntersection = true;
              break;
            }
          }
          if (hasSelfIntersection) break;
        }
        if (hasSelfIntersection) {
          result.valid = false;
          result.errors.push(msg(`${ringName} possui auto-interseção (linhas cruzadas em formato de gravata/laço).`, `${ringName} self-intersects (edges cross in a bow-tie shape).`));
        }
      }

      // Validação de Furos (Inner Rings)
      if (!isOuter && outerRing && outerRing.length >= 4) {
        // 1. Furo deve estar contido dentro do anel externo
        const isHoleInside = ring.some((pt) => isPointInPolygon(pt, outerRing));
        if (!isHoleInside) {
          result.valid = false;
          result.errors.push(msg(`Furo #${rIdx} do Polígono #${pIdx + 1} está localizado fora do anel externo.`, `Hole #${rIdx} of Polygon #${pIdx + 1} lies outside the outer ring.`));
        }

        // 2. Furo não pode cruzar os limites do anel externo
        if (ring.length <= 500 && outerRing.length <= 500) {
          let crossesOuter = false;
          for (let i = 0; i < ring.length - 1; i++) {
            for (let j = 0; j < outerRing.length - 1; j++) {
              if (doSegmentsIntersect(ring[i], ring[i + 1], outerRing[j], outerRing[j + 1])) {
                crossesOuter = true;
                break;
              }
            }
            if (crossesOuter) break;
          }
          if (crossesOuter) {
            result.valid = false;
            result.errors.push(msg(`Furo #${rIdx} do Polígono #${pIdx + 1} cruza os limites do anel externo.`, `Hole #${rIdx} of Polygon #${pIdx + 1} crosses the outer ring boundary.`));
          }
        }

        // 3. Furos não podem se interceptar entre si
        for (let h2 = rIdx + 1; h2 < polygon.length; h2++) {
          const ring2 = polygon[h2];
          if (ring.length <= 300 && ring2.length <= 300) {
            let intersectOtherHole = false;
            for (let i = 0; i < ring.length - 1; i++) {
              for (let j = 0; j < ring2.length - 1; j++) {
                if (doSegmentsIntersect(ring[i], ring[i + 1], ring2[j], ring2[j + 1])) {
                  intersectOtherHole = true;
                  break;
                }
              }
              if (intersectOtherHole) break;
            }
            if (intersectOtherHole) {
              result.valid = false;
              result.errors.push(msg(`Furo #${rIdx} e Furo #${h2} do Polígono #${pIdx + 1} se sobrepõem.`, `Hole #${rIdx} and Hole #${h2} of Polygon #${pIdx + 1} overlap.`));
            }
          }
        }
      }
    }

    polygonBBoxes.push([pMinX, pMinY, pMaxX, pMaxY]);
  }

  // Validação de Sobreposição entre Polígonos Diferentes (MultiPolygons)
  if (geometry.polygons.length > 1) {
    for (let i = 0; i < geometry.polygons.length; i++) {
      for (let j = i + 1; j < geometry.polygons.length; j++) {
        const bbox1 = polygonBBoxes[i];
        const bbox2 = polygonBBoxes[j];
        if (!bbox1 || !bbox2) continue;

        // Bounding Box overlap check
        const overlapX = bbox1[0] <= bbox2[2] && bbox1[2] >= bbox2[0];
        const overlapY = bbox1[1] <= bbox2[3] && bbox1[3] >= bbox2[1];

        if (overlapX && overlapY) {
          const poly1Outer = geometry.polygons[i][0];
          const poly2Outer = geometry.polygons[j][0];
          let edgesOverlap = false;

          if (poly1Outer && poly2Outer && poly1Outer.length <= 500 && poly2Outer.length <= 500) {
            for (let e1 = 0; e1 < poly1Outer.length - 1; e1++) {
              for (let e2 = 0; e2 < poly2Outer.length - 1; e2++) {
                if (doSegmentsIntersect(poly1Outer[e1], poly1Outer[e1 + 1], poly2Outer[e2], poly2Outer[e2 + 1])) {
                  edgesOverlap = true;
                  break;
                }
              }
              if (edgesOverlap) break;
            }
          }

          if (edgesOverlap) {
            result.warnings.push(msg(`Sobreposição de limites detectada entre Polígono #${i + 1} e Polígono #${j + 1}. Verifique se os talhões são contíguos ou duplicados.`, `Boundary overlap detected between Polygon #${i + 1} and Polygon #${j + 1}. Check whether the plots are adjacent or duplicated.`));
          }
        }
      }
    }
  }

  result.stats.ringCount = ringCount;
  result.stats.totalVertices = totalVertices;
  result.stats.bbox = [
    isFinite(minLng) ? Number(minLng.toFixed(6)) : 0,
    isFinite(minLat) ? Number(minLat.toFixed(6)) : 0,
    isFinite(maxLng) ? Number(maxLng.toFixed(6)) : 0,
    isFinite(maxLat) ? Number(maxLat.toFixed(6)) : 0,
  ];

  if (result.stats.areaHa <= 0) {
    result.valid = false;
    result.errors.push(msg("A área calculada é zero ou negativa.", "The calculated area is zero or negative."));
  } else if (result.stats.areaHa > 50000) {
    result.warnings.push(msg(`A área calculada é excepcionalmente grande (${result.stats.areaHa.toFixed(2)} ha). Verifique se o arquivo não contém múltiplos talhões.`, `The calculated area is exceptionally large (${result.stats.areaHa.toFixed(2)} ha). Check that the file does not contain multiple plots.`));
  }

  return result;
}

/**
 * Registra auditoria de preservação de área geométrica (Original vs Simplificada)
 */
export function calculateAreaAudit(
  originalGeometry: GeometryData,
  exportedGeometry: GeometryData
): {
  originalAreaHa: number;
  exportedAreaHa: number;
  differenceHa: number;
  differencePercent: number;
} {
  const originalAreaHa = calculateAreaHectares(originalGeometry);
  const exportedAreaHa = calculateAreaHectares(exportedGeometry);
  const differenceHa = Math.abs(exportedAreaHa - originalAreaHa);
  const differencePercent = originalAreaHa > 0 ? (differenceHa / originalAreaHa) * 100 : 0;
  return {
    originalAreaHa: Number(originalAreaHa.toFixed(2)),
    exportedAreaHa: Number(exportedAreaHa.toFixed(2)),
    differenceHa: Number(differenceHa.toFixed(4)),
    differencePercent: Number(differencePercent.toFixed(4)),
  };
}

export function sanitizePlotId(value: string): string {
  return value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").replace(/-+/g, "-");
}

export function getTwoLetterInitials(name: string): string {
  if (!name || !name.trim()) return "";
  const clean = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  const words = clean
    .replace(/[^A-Z0-9\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 0 && !["DE", "DA", "DO", "DOS", "DAS", "E"].includes(w));

  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  } else if (words.length === 1) {
    const w = words[0];
    return w.slice(0, 2).toUpperCase();
  }
  return "";
}

export function generateAutoPlotId(supplierOrProducer: string, municipality: string, plotNumber = "01"): string {
  const companyPrefix = "FAF";
  const supplierCode = getTwoLetterInitials(supplierOrProducer);
  const cityCode = getTwoLetterInitials(municipality);
  const cleanNumber = plotNumber.replace(/[^0-9A-Z]/gi, "") || "01";

  if (!supplierCode && !cityCode) {
    return "";
  }

  return `${companyPrefix}${supplierCode || "XX"}${cityCode || "XX"}-${cleanNumber}`;
}

export function incrementPlotIdNumber(currentPlotId: string): string {
  if (!currentPlotId || !currentPlotId.trim()) return "FAF-02";
  const trimmed = currentPlotId.trim();

  const dashMatch = trimmed.match(/^(.*?-)(\d+)$/);
  if (dashMatch) {
    const prefix = dashMatch[1];
    const numStr = dashMatch[2];
    const nextNum = parseInt(numStr, 10) + 1;
    const padded = String(nextNum).padStart(numStr.length, "0");
    return `${prefix}${padded}`;
  }

  const numMatch = trimmed.match(/^(.*?)(\d+)$/);
  if (numMatch) {
    const prefix = numMatch[1];
    const numStr = numMatch[2];
    const nextNum = parseInt(numStr, 10) + 1;
    const padded = String(nextNum).padStart(numStr.length, "0");
    return `${prefix}-${padded}`;
  }

  return `${trimmed}-02`;
}

export function buildEudrGeoJson(data: GeometryData, plotId: string, area: number) {
  const geometry = data.polygons.length === 1
    ? { type: "Polygon" as const, coordinates: data.polygons[0] }
    : { type: "MultiPolygon" as const, coordinates: data.polygons };
  return {
    type: "FeatureCollection" as const,
    name: plotId,
    crs: { type: "name", properties: { name: "urn:ogc:def:crs:OGC:1.3:CRS84" } },
    features: [{ type: "Feature" as const, properties: { name: plotId, area: Number(area.toFixed(2)), productioncountry: "BR" }, geometry }],
  };
}

function setAscii(view: DataView, offset: number, value: string, length: number) {
  for (let index = 0; index < length; index += 1) view.setUint8(offset + index, value.charCodeAt(index) || 0);
}

function planarSignedArea(ring: Position[]) {
  let area = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    area += ring[index][0] * ring[index + 1][1] - ring[index + 1][0] * ring[index][1];
  }
  return area / 2;
}

function orientRing(ring: Position[], clockwise: boolean) {
  const isClockwise = planarSignedArea(ring) < 0;
  return isClockwise === clockwise ? ring : [...ring].reverse();
}

function createShapeFiles(data: GeometryData) {
  const parts: Position[][] = [];
  data.polygons.forEach((polygon) => polygon.forEach((ring, index) => parts.push(orientRing(ring, index === 0))));
  const points = parts.flat();
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const bounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const contentBytes = 44 + parts.length * 4 + points.length * 16;
  const shpBytes = 100 + 8 + contentBytes;
  const shp = new ArrayBuffer(shpBytes);
  const shpView = new DataView(shp);
  const writeHeader = (view: DataView, fileBytes: number) => {
    view.setInt32(0, 9994, false);
    view.setInt32(24, fileBytes / 2, false);
    view.setInt32(28, 1000, true);
    view.setInt32(32, 5, true);
    bounds.forEach((value, index) => view.setFloat64(36 + index * 8, value, true));
  };
  writeHeader(shpView, shpBytes);
  shpView.setInt32(100, 1, false);
  shpView.setInt32(104, contentBytes / 2, false);
  shpView.setInt32(108, 5, true);
  bounds.forEach((value, index) => shpView.setFloat64(112 + index * 8, value, true));
  shpView.setInt32(144, parts.length, true);
  shpView.setInt32(148, points.length, true);
  let pointIndex = 0;
  parts.forEach((part, index) => {
    shpView.setInt32(152 + index * 4, pointIndex, true);
    pointIndex += part.length;
  });
  let pointOffset = 152 + parts.length * 4;
  points.forEach(([x, y]) => {
    shpView.setFloat64(pointOffset, x, true);
    shpView.setFloat64(pointOffset + 8, y, true);
    pointOffset += 16;
  });

  const shx = new ArrayBuffer(108);
  const shxView = new DataView(shx);
  writeHeader(shxView, 108);
  shxView.setInt32(100, 50, false);
  shxView.setInt32(104, contentBytes / 2, false);
  return { shp: new Uint8Array(shp), shx: new Uint8Array(shx) };
}

function dbfText(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "?");
}

function createDbf(plotId: string, area: number, attributes: ShapefileAttributes = {}) {
  const fields = [
    { name: "PLOT_ID", type: "C", length: 40, decimals: 0, value: plotId },
    { name: "FARM", type: "C", length: 80, decimals: 0, value: attributes.farm },
    { name: "PRODUCER", type: "C", length: 80, decimals: 0, value: attributes.producer },
    { name: "SUPPLIER", type: "C", length: 80, decimals: 0, value: attributes.supplier },
    { name: "REGION", type: "C", length: 60, decimals: 0, value: attributes.region },
    { name: "MUNICIPAL", type: "C", length: 60, decimals: 0, value: attributes.municipality },
    { name: "STATE", type: "C", length: 40, decimals: 0, value: attributes.state },
    { name: "AREA_HA", type: "N", length: 14, decimals: 2, value: area.toFixed(2) },
    { name: "MAP_DATE", type: "C", length: 10, decimals: 0, value: attributes.mappedAt },
    { name: "CHECK_DATE", type: "C", length: 10, decimals: 0, value: attributes.checkedAt },
    { name: "RESULT", type: "C", length: 30, decimals: 0, value: attributes.compliance },
    { name: "MAPPED_BY", type: "C", length: 80, decimals: 0, value: attributes.mappedBy },
    { name: "CAR", type: "C", length: 80, decimals: 0, value: attributes.car },
    { name: "COUNTRY", type: "C", length: 2, decimals: 0, value: "BR" },
  ];
  const headerLength = 32 + fields.length * 32 + 1;
  const recordLength = 1 + fields.reduce((sum, field) => sum + field.length, 0);
  const buffer = new ArrayBuffer(headerLength + recordLength + 1);
  const view = new DataView(buffer);
  const date = new Date();
  view.setUint8(0, 3);
  view.setUint8(1, date.getFullYear() - 1900);
  view.setUint8(2, date.getMonth() + 1);
  view.setUint8(3, date.getDate());
  view.setUint32(4, 1, true);
  view.setUint16(8, headerLength, true);
  view.setUint16(10, recordLength, true);
  fields.forEach((field, index) => {
    const offset = 32 + index * 32;
    setAscii(view, offset, field.name, 11);
    view.setUint8(offset + 11, field.type.charCodeAt(0));
    view.setUint8(offset + 16, field.length);
    view.setUint8(offset + 17, field.decimals);
  });
  view.setUint8(headerLength - 1, 13);
  view.setUint8(headerLength, 32);
  let offset = headerLength + 1;
  fields.forEach((field) => {
    const formatted = field.type === "N"
      ? String(field.value).padStart(field.length, " ")
      : dbfText(field.value).slice(0, field.length).padEnd(field.length, " ");
    setAscii(view, offset, formatted, field.length);
    offset += field.length;
  });
  view.setUint8(headerLength + recordLength, 26);
  return new Uint8Array(buffer);
}

let crcTable: Uint32Array | null = null;
function crc32(bytes: Uint8Array) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  bytes.forEach((byte) => { crc = (crcTable as Uint32Array)[(crc ^ byte) & 0xff] ^ (crc >>> 8); });
  return (crc ^ 0xffffffff) >>> 0;
}

export function zipStoreBytes(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;
  files.forEach(({ name, data }) => {
    const nameBytes = encoder.encode(name);
    const crc = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    localParts.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, data.length, true);
    centralView.setUint32(24, data.length, true);
    centralView.setUint16(28, nameBytes.length, true);
    centralView.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centralParts.push(central);
    offset += local.length;
  });
  const centralLength = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralLength, true);
  endView.setUint32(16, offset, true);

  const totalSize = localParts.reduce((sum, p) => sum + p.length, 0) + centralLength + 22;
  const result = new Uint8Array(totalSize);
  let pos = 0;
  localParts.forEach((p) => { result.set(p, pos); pos += p.length; });
  centralParts.forEach((p) => { result.set(p, pos); pos += p.length; });
  result.set(end, pos);
  return result;
}

export function zipStore(files: { name: string; data: Uint8Array }[]) {
  const bytes = zipStoreBytes(files);
  return new Blob([bytes as unknown as BlobPart], { type: "application/zip" });
}

export function buildShapefileParts(
  data: GeometryData,
  plotId: string,
  area: number,
  attributes: ShapefileAttributes = {},
) {
  const { shp, shx } = createShapeFiles(data);
  const prj = encoder.encode('GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]');
  const cpg = encoder.encode("UTF-8");
  return [
    { name: `${plotId}.shp`, data: shp },
    { name: `${plotId}.shx`, data: shx },
    { name: `${plotId}.dbf`, data: createDbf(plotId, area, attributes) },
    { name: `${plotId}.prj`, data: prj },
    { name: `${plotId}.cpg`, data: cpg },
  ];
}

export function buildShapefileZip(
  data: GeometryData,
  plotId: string,
  area: number,
  attributes: ShapefileAttributes = {},
) {
  return zipStore(buildShapefileParts(data, plotId, area, attributes));
}

function displayDate(value: string) {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function xmlEscape(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildProducerXlsxBytes(form: Record<string, string | number>): Uint8Array {
  const enc = new TextEncoder();

  const values = [
    String(form.plotId || ""),
    String(form.farm || "NA"),
    String(form.producer || "NA"),
    String(form.supplier || "NA"),
    String(form.region || ""),
    String(form.municipality || ""),
    String(form.state || ""),
    String(form.area ? Number(form.area).toFixed(2) : "0"),
    displayDate(String(form.mappedAt || "")),
    displayDate(String(form.checkedAt || "")),
    String(form.compliance || ""),
    String(form.notes || ""),
    String(form.mappedBy || ""),
    String(form.car || ""),
  ];

  const colLetters = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N"];
  const headers = [
    "Plot ID", "Nome da fazenda", "Nome do produtor", "Fornecedor", "Região",
    "Município", "Estado", "Hectare", "Mapeado", "Verificado", "Conformidade",
    "Comment", "Who mapped", "CAR"
  ];

  const headerCellsXml = headers
    .map((h, i) => `<c r="${colLetters[i]}1" t="inlineStr"><is><t>${xmlEscape(h)}</t></is></c>`)
    .join("");

  const dataCellsXml = values
    .map((v, i) => `<c r="${colLetters[i]}2" t="inlineStr"><is><t>${xmlEscape(v)}</t></is></c>`)
    .join("");

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/tables/table1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="EUDR" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>
  <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>
</styleSheet>`;

  const sheet1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <dimension ref="A1:N2"/>
  <sheetData>
    <row r="1">${headerCellsXml}</row>
    <row r="2">${dataCellsXml}</row>
  </sheetData>
  <tableParts count="1">
    <tablePart r:id="rId1"/>
  </tableParts>
</worksheet>`;

  const sheet1RelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/table" Target="../tables/table1.xml"/>
</Relationships>`;

  const table1ColumnsXml = headers
    .map((h, i) => `<tableColumn id="${i + 1}" name="${xmlEscape(h)}"/>`)
    .join("");

  const table1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<table xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" id="1" name="Table1" displayName="Table1" ref="A1:N2" totalsRowShown="0">
  <autoFilter ref="A1:N2"/>
  <tableColumns count="14">${table1ColumnsXml}</tableColumns>
  <tableStyleInfo name="TableStyleMedium9" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/>
</table>`;

  const files = [
    { name: "[Content_Types].xml", data: enc.encode(contentTypesXml) },
    { name: "_rels/.rels", data: enc.encode(relsXml) },
    { name: "xl/workbook.xml", data: enc.encode(workbookXml) },
    { name: "xl/_rels/workbook.xml.rels", data: enc.encode(workbookRelsXml) },
    { name: "xl/styles.xml", data: enc.encode(stylesXml) },
    { name: "xl/worksheets/sheet1.xml", data: enc.encode(sheet1Xml) },
    { name: "xl/worksheets/_rels/sheet1.xml.rels", data: enc.encode(sheet1RelsXml) },
    { name: "xl/tables/table1.xml", data: enc.encode(table1Xml) },
  ];

  return zipStoreBytes(files);
}

export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PBKDF2_ITERATIONS = 100_000;
const PBKDF2_HASH_ALGO = "SHA-512";
const PBKDF2_KEY_LEN_BITS = 256;

function pbkdf2BufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function pbkdf2HexToBuffer(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

/**
 * Generates a cryptographically secure PBKDF2-HMAC-SHA512 hash with unique 16-byte salt
 * Output format: pbkdf2:100000:<salt_hex>:<hash_hex>
 */
export async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);

  const baseKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: salt as unknown as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: PBKDF2_HASH_ALGO,
    },
    baseKey,
    PBKDF2_KEY_LEN_BITS
  );

  const saltHex = pbkdf2BufferToHex(salt.buffer as ArrayBuffer);
  const hashHex = pbkdf2BufferToHex(derivedBits);

  return `pbkdf2:${PBKDF2_ITERATIONS}:${saltHex}:${hashHex}`;
}

/**
 * Legacy SHA-256 + Salt hashing for backward compatibility
 */
export async function hashPasswordLegacy(password: string): Promise<string> {
  const msgUint8 = new TextEncoder().encode("FAF_EUDR_SALT_2026_" + password);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgUint8);
  return pbkdf2BufferToHex(hashBuffer);
}

/**
 * Verifies password match against:
 * 1. Modern PBKDF2 (pbkdf2:100000:salt:hash)
 * 2. Legacy SHA-256 (64 hex characters)
 * Plaintext passwords are strictly rejected.
 */
export async function checkPasswordMatch(inputPass: string, storedValue: string): Promise<boolean> {
  if (!storedValue || typeof storedValue !== "string") return false;

  // Case 1: PBKDF2 format
  if (storedValue.startsWith("pbkdf2:")) {
    const parts = storedValue.split(":");
    if (parts.length === 4) {
      const iterations = parseInt(parts[1], 10) || PBKDF2_ITERATIONS;
      const saltHex = parts[2];
      const targetHashHex = parts[3];

      const encoder = new TextEncoder();
      const salt = pbkdf2HexToBuffer(saltHex);

      const baseKey = await crypto.subtle.importKey(
        "raw",
        encoder.encode(inputPass),
        "PBKDF2",
        false,
        ["deriveBits"]
      );

      const derivedBits = await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          salt: salt as unknown as ArrayBuffer,
          iterations,
          hash: PBKDF2_HASH_ALGO,
        },
        baseKey,
        PBKDF2_KEY_LEN_BITS
      );

      const computedHashHex = pbkdf2BufferToHex(derivedBits);
      return constantTimeEqual(computedHashHex, targetHashHex);
    }
    return false;
  }

  // Case 2: Legacy SHA-256 (64 hex digits)
  if (storedValue.length === 64 && /^[0-9a-f]+$/i.test(storedValue)) {
    const legacyHash = await hashPasswordLegacy(inputPass);
    return constantTimeEqual(legacyHash.toLowerCase(), storedValue.toLowerCase());
  }

  return false;
}

/**
 * Gera um hash SHA-256 determinístico para uma geometria EUDR (usado no cache de verificações ambientais).
 */
export async function computeGeometryHash(geometry: GeometryData): Promise<string> {
  const coordsStr = geometry.polygons
    .map((poly) =>
      poly
        .map((ring) => ring.map(([lon, lat]) => `${lon.toFixed(6)},${lat.toFixed(6)}`).join(";"))
        .join("|")
    )
    .join("#");
  const msgUint8 = new TextEncoder().encode(coordsStr);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgUint8);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}



