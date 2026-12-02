import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyNdviDelta,
  eudrNdviPeriods,
  geometryToGeoJson,
  parseNdviMean,
} from "../app/lib/sentinelStats.ts";

test("classifyNdviDelta marca atenção quando vegetação cai após 2020", () => {
  const result = classifyNdviDelta(0.72, 0.41);
  assert.equal(result.status, "attention");
  assert.equal(result.delta, -0.31);
});

test("classifyNdviDelta mantém conforme para café com NDVI estável", () => {
  const result = classifyNdviDelta(0.58, 0.55);
  assert.equal(result.status, "clear");
  assert.equal(result.delta, -0.03);
});

test("classifyNdviDelta é insuficiente sem amostras", () => {
  const result = classifyNdviDelta(null, 0.5);
  assert.equal(result.status, "insufficient");
  assert.equal(result.delta, null);
});

test("eudrNdviPeriods usa 2020 como baseline e 12 meses recentes", () => {
  const now = new Date("2026-09-21T15:00:00.000Z");
  const periods = eudrNdviPeriods(now);
  assert.equal(periods.baseline.from, "2020-01-01T00:00:00Z");
  assert.equal(periods.baseline.to, "2020-12-31T23:59:59Z");
  assert.equal(periods.recent.from, "2025-09-21T15:00:00Z");
  assert.equal(periods.recent.to, "2026-09-21T15:00:00Z");
});

test("geometryToGeoJson usa Polygon para um anel e MultiPolygon para vários", () => {
  const ring = [
    [
      [-40.5, -20.1],
      [-40.4, -20.1],
      [-40.4, -20.2],
      [-40.5, -20.2],
      [-40.5, -20.1],
    ],
  ];
  const polygon = geometryToGeoJson({ polygons: [ring] });
  assert.equal(polygon.type, "Polygon");
  assert.equal(polygon.coordinates, ring);

  const multi = geometryToGeoJson({ polygons: [ring, ring] });
  assert.equal(multi.type, "MultiPolygon");
  assert.equal(multi.coordinates.length, 2);
});

test("parseNdviMean ignora intervalos só com noData e média os demais", () => {
  const payload = {
    data: [
      {
        outputs: {
          ndvi: { bands: { B0: { stats: { mean: 0.6, sampleCount: 10, noDataCount: 10 } } } },
        },
      },
      {
        outputs: {
          ndvi: { bands: { B0: { stats: { mean: 0.5, sampleCount: 20, noDataCount: 2 } } } },
        },
      },
      {
        outputs: {
          ndvi: { bands: { B0: { stats: { mean: 0.7, sampleCount: 20, noDataCount: 0 } } } },
        },
      },
    ],
  };
  const parsed = parseNdviMean(payload, {
    from: "2020-01-01T00:00:00Z",
    to: "2020-12-31T23:59:59Z",
  });
  assert.equal(parsed.mean, 0.6);
  assert.equal(parsed.sampleCount, 50);
  assert.equal(parsed.from, "2020-01-01T00:00:00Z");
});
