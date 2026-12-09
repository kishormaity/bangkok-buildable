import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  geoPoint,
  geoToMetricPolygon,
  metricPoint,
  polygonArea,
  validateMetricPolygon,
  type GeoPolygon,
  type MetricPolygon,
} from '../src/geometry';
import { ASOK_DEMO_PLOT } from '../src/data/demoSite';
import { computeBuildableEnvelope } from '../src/envelope';
import { evaluateRegulations } from '../src/regulations';
import { generateDesignAlternatives } from '../src/design';

function regPoly(n: number, r = 30): MetricPolygon {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    pts.push(metricPoint(r * Math.cos(t), r * Math.sin(t)));
  }
  pts.push(pts[0]!);
  return { type: 'Polygon', coordinates: [pts] };
}

function runFullPipeline(plot: MetricPolygon, frontageIdx: number) {
  const v = validateMetricPolygon(plot);
  if (!v.ok) throw new Error(v.error.message);
  const actualArea = polygonArea(v.value);
  const reg = evaluateRegulations({
    plotAreaM2: actualArea,
    zoneCode: 'พ.5-3',
    zoneProvenance: 'user-assumed',
    buildingType: 'office',
    roadWidthM: 16,
    roadWidthRangeM: [16, 29.99],
    roadWidthProvenance: 'scenario',
    legalAdjacency: 'assumed-adjoining',
  });
  const env = computeBuildableEnvelope({
    metricPlot: v.value,
    isPlotValid: true,
    frontageEdgeIndex: frontageIdx,
    frontSetbackM: reg.roadSetbackM,
    privateSetbackM: 3,
    heightModelWidthM: 16,
    buildingType: 'office',
    hasAssumptions: true,
  });
  const designs = generateDesignAlternatives({
    metricPlot: v.value,
    envelope: env,
    buildingType: 'office',
    zoneCode: 'พ.5-3',
    zoneProvenance: 'user-assumed',
    roadWidthM: 16,
    roadWidthRangeM: [16, 29.99],
    roadWidthProvenance: 'scenario',
    legalAdjacency: 'assumed-adjoining',
    frontSetbackM: reg.roadSetbackM,
    privateSetbackM: 3,
    heightModelWidthM: 16,
    frontageFrame: env.frontageFrame,
  });
  return { actualArea, reg, env, designs };
}

describe('Phase 5B Full-Pipeline Benchmark', () => {
  it('benchmarks 6 fixtures (5 warm-up + 30 measured iterations) and writes JSON', () => {
    const demoRing = ASOK_DEMO_PLOT.geometry.coordinates[0] ?? [];
    const demoGeo: GeoPolygon = {
      type: 'Polygon',
      coordinates: [demoRing.map(([lon, lat]) => geoPoint(lon, lat))],
    };
    const fixtures: Array<{ name: string; plot: MetricPolygon; frontageIdx: number }> = [
      { name: 'Asok-Demo', plot: geoToMetricPolygon(demoGeo), frontageIdx: 3 },
      {
        name: 'Rectangle-40x50',
        plot: {
          type: 'Polygon',
          coordinates: [
            [
              metricPoint(0, 0),
              metricPoint(40, 0),
              metricPoint(40, 50),
              metricPoint(0, 50),
              metricPoint(0, 0),
            ],
          ],
        },
        frontageIdx: 0,
      },
      {
        name: 'Concave-L',
        plot: {
          type: 'Polygon',
          coordinates: [
            [
              metricPoint(0, 0),
              metricPoint(40, 0),
              metricPoint(40, 30),
              metricPoint(20, 30),
              metricPoint(20, 50),
              metricPoint(0, 50),
              metricPoint(0, 0),
            ],
          ],
        },
        frontageIdx: 0,
      },
      { name: '32-gon', plot: regPoly(32), frontageIdx: 0 },
      { name: '64-gon', plot: regPoly(64), frontageIdx: 0 },
      { name: '128-gon', plot: regPoly(128), frontageIdx: 0 },
    ];

    const results = [];
    for (const f of fixtures) {
      for (let w = 0; w < 5; w++) runFullPipeline(f.plot, f.frontageIdx);

      const times: number[] = [];
      let succ = 0;
      let fail = 0;
      let alts = 0;
      let lastEnvStatus = '';
      let lastActualArea = 0;
      let lastRegArea = 0;
      const nVerts = (f.plot.coordinates[0]?.length ?? 1) - 1;
      const expectedArea =
        f.name === 'Asok-Demo'
          ? 787.68
          : f.name === 'Rectangle-40x50'
            ? 2000
            : f.name === 'Concave-L'
              ? 1600
              : (nVerts / 2) * 30 * 30 * Math.sin((2 * Math.PI) / nVerts);
      const areaTol = f.name === 'Asok-Demo' ? 0.05 : 1e-6;

      for (let i = 0; i < 30; i++) {
        const t0 = performance.now();
        const { actualArea, reg, env, designs } = runFullPipeline(f.plot, f.frontageIdx);
        const dt = performance.now() - t0;
        lastEnvStatus = env.status;
        lastActualArea = actualArea;
        lastRegArea = actualArea;

        expect(Math.abs(actualArea - expectedArea)).toBeLessThanOrEqual(areaTol);
        expect(env.status).toBe('ASSUMPTION_REQUIRED');
        expect(Number.isFinite(env.buildableAreaM2)).toBe(true);
        expect(env.buildableAreaM2).toBeGreaterThanOrEqual(0);
        expect(env.buildableAreaM2).toBeLessThanOrEqual(actualArea + 1e-6);
        expect(designs.status).toBe('READY');
        expect(designs.alternatives.length).toBe(2);

        const ids = new Set(designs.alternatives.map((a) => a.id));
        expect(ids.size).toBe(2);
        for (const alt of designs.alternatives) {
          expect(Number.isFinite(alt.metrics.groundFootprintM2)).toBe(true);
          expect(Number.isFinite(alt.metrics.totalGfaM2)).toBe(true);
          expect(Number.isFinite(alt.metrics.heightM)).toBe(true);
          expect(Number.isFinite(alt.metrics.uncoveredGroundM2)).toBe(true);
          expect(alt.assessment.modeledStatus).not.toBe('FAIL');
          expect(alt.assessment.legalEvidenceStatus).not.toBe('VERIFIED');
          const c = alt.assessment.counts;
          const r = alt.assessment.rules;
          expect(c.pass + c.fail + c.unknown + c.notApplicable).toBe(r.length);
          expect(c.pass).toBe(r.filter((x) => x.status === 'PASS').length);
          expect(c.fail).toBe(r.filter((x) => x.status === 'FAIL').length);
          expect(c.unknown).toBe(r.filter((x) => x.status === 'UNKNOWN').length);
          expect(c.notApplicable).toBe(r.filter((x) => x.status === 'NOT_APPLICABLE').length);
        }
        expect(designs.alternatives[0]!.id).not.toBe(designs.alternatives[1]!.id);

        succ++;
        times.push(dt);
        alts = designs.alternatives.length;
      }
      times.sort((a, b) => a - b);
      const mid = Math.floor(times.length / 2);
      const medianMs =
        times.length === 0
          ? 0
          : times.length % 2 === 0
            ? (times[mid - 1]! + times[mid]!) / 2
            : times[mid]!;
      const p95Ms = times.length > 0 ? times[Math.floor(times.length * 0.95)]! : 0;
      const maxMs = times.length > 0 ? times[times.length - 1]! : 0;
      expect(succ).toBe(30);
      expect(fail).toBe(0);
      results.push({
        fixture: f.name,
        vertices: nVerts,
        expectedAreaM2: Number(expectedArea.toFixed(4)),
        measuredPlotAreaM2: Number(lastActualArea.toFixed(4)),
        regulatoryInputAreaM2: Number(lastRegArea.toFixed(4)),
        successfulIterations: succ,
        failedIterations: fail,
        alternatives: alts,
        medianMs: Number(medianMs.toFixed(2)),
        p95Ms: Number(p95Ms.toFixed(2)),
        maxMs: Number(maxMs.toFixed(2)),
        observedStatus: lastEnvStatus,
      });
    }

    const outDir = path.resolve('artifacts/review/phase5b-complete');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, 'benchmark-results.json'),
      JSON.stringify({ runtime: process.version, results }, null, 2),
    );
    console.table(results);
  });
});
