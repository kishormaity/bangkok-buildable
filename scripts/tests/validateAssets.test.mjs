import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateProcessedAssets } from '../validate_assets.mjs';

describe('Build-time processed asset validation', () => {
  it('fails when required files are missing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-assets-missing-'));
    try {
      expect(() => validateProcessedAssets(dir)).toThrow(/Missing required processed asset/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails on malformed JSON', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-assets-badjson-'));
    try {
      fs.writeFileSync(path.join(dir, 'buildings.geojson'), '{bad json');
      fs.writeFileSync(path.join(dir, 'roads.geojson'), '{}');
      fs.writeFileSync(path.join(dir, 'metadata.json'), '{}');
      expect(() => validateProcessedAssets(dir)).toThrow(/Malformed JSON/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('fails on empty FeatureCollection', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-assets-empty-'));
    try {
      fs.writeFileSync(
        path.join(dir, 'buildings.geojson'),
        JSON.stringify({ type: 'FeatureCollection', features: [] }),
      );
      fs.writeFileSync(
        path.join(dir, 'roads.geojson'),
        JSON.stringify({ type: 'FeatureCollection', features: [] }),
      );
      fs.writeFileSync(path.join(dir, 'metadata.json'), '{}');
      expect(() => validateProcessedAssets(dir)).toThrow(/non-empty GeoJSON FeatureCollection/);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
