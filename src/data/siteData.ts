export interface BuildingProperties {
  id: string;
  osmId: string;
  osmType: 'way' | 'relation';
  name: string | null;
  nameEn: string | null;
  buildingType: string;
  heightM: number;
  baseHeightM: number;
  levels: number | null;
  heightSource: 'tagged' | 'levels' | 'estimated';
  areaM2: number;
}

export interface SiteMetadata {
  datasetName: string;
  provider: string;
  license: string;
  attribution: string;
  rawSha256: string;
  buildingStats: {
    validOutputBuildings: number;
    excludedBuildings: number;
    buildingPartsExcludedFromPrimary: number;
    heightProvenance: {
      tagged: number;
      levels: number;
      estimated: number;
    };
  };
  roadStats: {
    validOutputRoads: number;
    namedRoads: number;
    byCategory: Record<string, number>;
  };
}

export interface LoadedSiteData {
  buildings: GeoJSON.FeatureCollection<GeoJSON.Geometry, BuildingProperties>;
  roads: GeoJSON.FeatureCollection<GeoJSON.Geometry>;
  metadata: SiteMetadata;
}

async function fetchJson<T>(url: string, label: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load ${label} (${res.status} ${res.statusText}).`);
  }
  return (await res.json()) as T;
}

export async function loadProcessedSiteData(): Promise<LoadedSiteData> {
  const [buildings, roads, metadata] = await Promise.all([
    fetchJson<LoadedSiteData['buildings']>(
      '/data/processed/buildings.geojson',
      'building footprints',
    ),
    fetchJson<LoadedSiteData['roads']>(
      '/data/processed/roads.geojson',
      'road network',
    ),
    fetchJson<SiteMetadata>('/data/processed/metadata.json', 'dataset metadata'),
  ]);

  if (
    buildings.type !== 'FeatureCollection' ||
    !Array.isArray(buildings.features) ||
    buildings.features.length === 0
  ) {
    throw new Error('Processed buildings.geojson is empty or invalid.');
  }
  if (
    roads.type !== 'FeatureCollection' ||
    !Array.isArray(roads.features) ||
    roads.features.length === 0
  ) {
    throw new Error('Processed roads.geojson is empty or invalid.');
  }

  return { buildings, roads, metadata };
}
