import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function validateProcessedAssets(processedDir) {
  const requiredFiles = ['buildings.geojson', 'roads.geojson', 'metadata.json'];
  for (const name of requiredFiles) {
    const filePath = path.join(processedDir, name);
    if (!fs.existsSync(filePath)) {
      throw new Error(
        `Missing required processed asset: ${filePath}. Run "npm run data:prepare" or restore committed assets.`,
      );
    }
  }

  let buildings;
  let roads;
  let metadata;
  try {
    buildings = JSON.parse(
      fs.readFileSync(path.join(processedDir, 'buildings.geojson'), 'utf8'),
    );
    roads = JSON.parse(
      fs.readFileSync(path.join(processedDir, 'roads.geojson'), 'utf8'),
    );
    metadata = JSON.parse(
      fs.readFileSync(path.join(processedDir, 'metadata.json'), 'utf8'),
    );
  } catch (err) {
    throw new Error(
      `Malformed JSON in processed assets: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (
    buildings?.type !== 'FeatureCollection' ||
    !Array.isArray(buildings.features) ||
    buildings.features.length === 0
  ) {
    throw new Error('buildings.geojson must be a non-empty GeoJSON FeatureCollection.');
  }
  if (
    roads?.type !== 'FeatureCollection' ||
    !Array.isArray(roads.features) ||
    roads.features.length === 0
  ) {
    throw new Error('roads.geojson must be a non-empty GeoJSON FeatureCollection.');
  }

  for (const feat of buildings.features) {
    const p = feat?.properties;
    if (
      !p ||
      typeof p.heightM !== 'number' ||
      typeof p.baseHeightM !== 'number' ||
      !p.heightSource
    ) {
      throw new Error(
        `Building feature ${feat?.id ?? 'unknown'} is missing required rendering properties (heightM, baseHeightM, heightSource).`,
      );
    }
  }

  const expectedB = metadata?.buildingStats?.validOutputBuildings;
  const expectedR = metadata?.roadStats?.validOutputRoads;
  if (expectedB !== buildings.features.length) {
    throw new Error(
      `Metadata building count (${expectedB}) does not match buildings.geojson (${buildings.features.length}).`,
    );
  }
  if (expectedR !== roads.features.length) {
    throw new Error(
      `Metadata road count (${expectedR}) does not match roads.geojson (${roads.features.length}).`,
    );
  }

  return {
    buildings: buildings.features.length,
    roads: roads.features.length,
  };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const processedDir = path.join(repoRoot, 'public', 'data', 'processed');
  const counts = validateProcessedAssets(processedDir);
  console.log(
    `Asset validation passed: ${counts.buildings} buildings, ${counts.roads} roads.`,
  );
}
