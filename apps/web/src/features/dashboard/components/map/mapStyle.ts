import type { StyleSpecification } from 'maplibre-gl'

import type { RiskLevel } from '../../../../services/types'

export const MAP_SOURCE_IDS = {
  basemapDim: 'basemap-dim-source',
  landmark: 'reference-landmark-source',
  line: 'transmission-line-source',
  tower: 'tower-source',
  selectedTower: 'selected-tower-source',
} as const

export const MAP_LAYER_IDS = {
  basemapDim: 'basemap-dim-layer',
  landmarkHalo: 'reference-landmark-halo-layer',
  landmarkPoint: 'reference-landmark-point-layer',
  landmarkLabel: 'reference-landmark-label-layer',
  lineGlow: 'line-glow-layer',
  lineMain: 'line-main-layer',
  towerHalo: 'tower-halo-layer',
  alertPulse: 'alert-pulse-layer',
  selectedHalo: 'selected-tower-halo-layer',
  selectedPulse: 'selected-tower-pulse-layer',
  selectedCore: 'selected-tower-core-layer',
  towerCircle: 'tower-circle-layer',
  towerLabel: 'tower-label-layer',
} as const

export const DEFAULT_MAP_STYLE_URL = 'https://demotiles.maplibre.org/style.json'
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

export const OSM_LABELED_RASTER_STYLE: StyleSpecification = {
  version: 8,
  name: 'OSM labeled raster basemap',
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  sources: {
    osm: {
      type: 'raster',
      tiles: [OSM_TILE_URL],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-labeled-raster-layer',
      type: 'raster',
      source: 'osm',
      paint: {
        'raster-opacity': 1,
        'raster-saturation': -0.08,
        'raster-contrast': 0.18,
        'raster-brightness-min': 0.42,
        'raster-brightness-max': 0.92,
      },
    },
  ],
}

export const LOCAL_DARK_MAP_STYLE: StyleSpecification = {
  version: 8,
  name: '智慧电力深色兜底底图',
  glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
  sources: {},
  layers: [
    {
      id: 'local-dark-background',
      type: 'background',
      paint: {
        'background-color': '#e7f5ef',
      },
    },
  ],
}

export const MAP_STYLE_FALLBACK_DELAY_MS = 3_500

export const DEFAULT_MAP_VIEW = {
  center: [118.65, 37.53] as [number, number],
  zoom: 10.2,
  maxZoom: 13.4,
} as const

export const MAP_RISK_COLORS: Record<RiskLevel, string> = {
  high: '#dc2626',
  medium: '#d97706',
  low: '#0f9f8b',
}

export const MAP_LINE_COLORS = {
  glow: 'rgba(4,120,87,0.3)',
  main: '#047857',
  selected: '#064e3b',
  label: '#0f2f2c',
  labelHalo: 'rgba(255,255,255,0.92)',
} as const

export const MAP_BASEMAP_DIM = {
  color: '#dff4ec',
  opacity: 0.03,
} as const

export function getMapStyleUrl() {
  const styleUrl = import.meta.env.VITE_MAP_STYLE_URL?.trim()
  return styleUrl || OSM_LABELED_RASTER_STYLE
}
