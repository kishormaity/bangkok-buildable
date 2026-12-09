import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  geoPoint,
  geoToMetricPolygon,
  metricPoint,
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
  const reg = evaluateRegulations({
    plotAreaM2: 787.68,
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
  return { env, designs };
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
      for (let i = 0; i < 30; i++) {
        const t0 = performance.now();
        const { env, designs } = runFullPipeline(f.plot, f.frontageIdx);
        const dt = performance.now() - t0;
        lastEnvStatus = env.status;
        if (env.status === 'ASSUMPTION_REQUIRED' && designs.status === 'READY') {
          succ++;
          times.push(dt);
          alts = designs.alternatives.length;
        } else {
          fail++;
        }
      }
      times.sort((a, b) => a - b);
      const medianMs = times.length > 0 ? times[Math.floor(times.length / 2)]! : 0;
      const p95Ms = times.length > 0 ? times[Math.floor(times.length * 0.95)]! : 0;
      const maxMs = times.length > 0 ? times[times.length - 1]! : 0;
      expect(succ).toBe(30);
      expect(fail).toBe(0);
      results.push({
        fixture: f.name,
        vertices: (f.plot.coordinates[0]?.length ?? 1) - 1,
        successfulIterations: succ,
        failedIterations: fail,
        alternatives: alts,
        medianMs: Number(medianMs.toFixed(2)),
        p95Ms: Number(p95Ms.toFixed(2)),
        maxMs: Number(maxMs.toFixed(2)),
        observedStatus: lastEnvStatus,
      });
    }

    const outDir = path.resolve('artifacts/review/phase5b-final');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, 'benchmark-results.json'),
      JSON.stringify({ runtime: process.version, results }, null, 2),
    );
    console.table(results);
  });
});
