import { describe, expect, it } from 'vitest';
import { geoPoint, geoToMetricPolygon, metricPoint, type GeoPolygon, type MetricPolygon } from '../../geometry';
import { ASOK_DEMO_PLOT } from '../../data/demoSite';
import { computeBuildableEnvelope } from '../index';

function regularPolygon(n: number, radius = 30): MetricPolygon {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    pts.push(metricPoint(radius * Math.cos(t), radius * Math.sin(t)));
  }
  pts.push(pts[0]!);
  return { type: 'Polygon', coordinates: [pts] };
}

function measure(name: string, plot: MetricPolygon, frontageIdx: number, iterations = 30) {
  const input = {
    metricPlot: plot,
    isPlotValid: true,
    frontageEdgeIndex: frontageIdx,
    frontSetbackM: 2,
    privateSetbackM: 3,
    heightModelWidthM: 16,
    buildingType: 'office' as const,
  };
  for (let i = 0; i < 5; i++) computeBuildableEnvelope(input);

  const times: number[] = [];
  let lastStatus = '';
  for (let i = 0; i < iterations; i++) {
    const t0 = performance.now();
    const res = computeBuildableEnvelope(input);
    times.push(performance.now() - t0);
    lastStatus = res.status;
  }
  times.sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)]!;
  const p95 = times[Math.floor(times.length * 0.95)]!;
  const max = times[times.length - 1]!;
  console.log(
    `BENCH | ${name} | vertices=${(plot.coordinates[0]?.length ?? 1) - 1} | iters=${iterations} | median=${median.toFixed(2)}ms | p95=${p95.toFixed(2)}ms | max=${max.toFixed(2)}ms | status=${lastStatus}`,
  );
  expect(['READY', 'GEOMETRY_ERROR']).toContain(lastStatus);
}

describe('Phase 3B Envelope Performance Benchmark', () => {
  it('measures 30 iterations across 5 fixtures', () => {
    const demoRing = ASOK_DEMO_PLOT.geometry.coordinates[0] ?? [];
    const demoGeo: GeoPolygon = {
      type: 'Polygon',
      coordinates: [demoRing.map(([lon, lat]) => geoPoint(lon, lat))],
    };
    measure('Demo', geoToMetricPolygon(demoGeo), 3);
    measure('Rectangle', regularPolygon(4, 30), 0);
    measure(
      'Concave-L',
      {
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
      0,
    );
    measure('32-gon', regularPolygon(32, 30), 0);
    measure('64-gon', regularPolygon(64, 30), 0);
  });
});
