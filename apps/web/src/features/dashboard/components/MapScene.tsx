import 'maplibre-gl/dist/maplibre-gl.css'

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from 'react'
import { Activity, Gauge, MapPinned } from 'lucide-react'
import maplibregl, {
  type GeoJSONSource,
  type LngLatBoundsLike,
  type MapLayerMouseEvent,
} from 'maplibre-gl'

import {
  DEFAULT_MAP_VIEW,
  LOCAL_DARK_MAP_STYLE,
  MAP_BASEMAP_DIM,
  MAP_LAYER_IDS,
  MAP_LINE_COLORS,
  MAP_RISK_COLORS,
  MAP_STYLE_FALLBACK_DELAY_MS,
  MAP_SOURCE_IDS,
  getMapStyleUrl,
} from './map/mapStyle'
import {
  buildLandmarkFeatureCollection,
  getTowerReferenceHint,
} from './map/mapLandmarks'
import {
  buildBasemapDimFeatureCollection,
  buildLineFeatureCollection,
  buildSelectedTowerFeatureCollection,
  buildTowerFeatureCollection,
  getLocatedTowers,
  getSelectedTowerCoordinates,
  type LocatedTower,
  type MapFeatureCollection,
} from './map/mapGeojson'
import type { AlertRecord, TowerNode } from '../../../services/types'
import { TechCard } from '../../../shared/ui/TechCard'

interface MapSceneProps {
  towers: TowerNode[]
  alerts: AlertRecord[]
  onlineRate: number
  selectedTowerId: string | null
  onSelectTower: (towerId: string) => void
}

type GeoJsonData = Parameters<GeoJSONSource['setData']>[0]

function asGeoJsonData<TGeometry, TProperties>(
  collection: MapFeatureCollection<TGeometry, TProperties>,
) {
  return collection as unknown as GeoJsonData
}

function getGeoJsonSource(map: maplibregl.Map, sourceId: string) {
  return map.getSource(sourceId) as GeoJSONSource | undefined
}

function setSourceData<TGeometry, TProperties>(
  map: maplibregl.Map,
  sourceId: string,
  collection: MapFeatureCollection<TGeometry, TProperties>,
) {
  getGeoJsonSource(map, sourceId)?.setData(asGeoJsonData(collection))
}

function addMapSourcesAndLayers(
  map: maplibregl.Map,
  basemapDimData: ReturnType<typeof buildBasemapDimFeatureCollection>,
  landmarkData: ReturnType<typeof buildLandmarkFeatureCollection>,
  lineData: ReturnType<typeof buildLineFeatureCollection>,
  towerData: ReturnType<typeof buildTowerFeatureCollection>,
  selectedTowerData: ReturnType<typeof buildSelectedTowerFeatureCollection>,
) {
  if (!map.getSource(MAP_SOURCE_IDS.basemapDim)) {
    map.addSource(MAP_SOURCE_IDS.basemapDim, {
      type: 'geojson',
      data: asGeoJsonData(basemapDimData),
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.basemapDim)) {
    map.addLayer({
      id: MAP_LAYER_IDS.basemapDim,
      type: 'fill',
      source: MAP_SOURCE_IDS.basemapDim,
      paint: {
        'fill-color': MAP_BASEMAP_DIM.color,
        'fill-opacity': MAP_BASEMAP_DIM.opacity,
      },
    })
  }

  if (!map.getSource(MAP_SOURCE_IDS.landmark)) {
    map.addSource(MAP_SOURCE_IDS.landmark, {
      type: 'geojson',
      data: asGeoJsonData(landmarkData),
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.landmarkHalo)) {
    map.addLayer({
      id: MAP_LAYER_IDS.landmarkHalo,
      type: 'circle',
      source: MAP_SOURCE_IDS.landmark,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-color': [
          'match',
          ['get', 'kind'],
          'water',
          'rgba(84,199,177,0.72)',
          'transport',
          'rgba(255,183,74,0.68)',
          'substation',
          'rgba(16,185,129,0.72)',
          'settlement',
          'rgba(23,59,56,0.42)',
          'rgba(20,184,166,0.52)',
        ],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 5, 12, 9],
        'circle-blur': 0.45,
        'circle-opacity': 0.36,
      },
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.landmarkPoint)) {
    map.addLayer({
      id: MAP_LAYER_IDS.landmarkPoint,
      type: 'circle',
      source: MAP_SOURCE_IDS.landmark,
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-color': [
          'match',
          ['get', 'kind'],
          'water',
          '#54c7b1',
          'transport',
          '#ffb74a',
          'substation',
          '#10b981',
          'settlement',
          '#173b38',
          '#14b8a6',
        ],
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 2.5, 12, 4],
        'circle-stroke-color': 'rgba(255,255,255,0.9)',
        'circle-stroke-width': 1,
        'circle-opacity': 0.88,
      },
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.landmarkLabel)) {
    map.addLayer({
      id: MAP_LAYER_IDS.landmarkLabel,
      type: 'symbol',
      source: MAP_SOURCE_IDS.landmark,
      filter: ['==', ['geometry-type'], 'Point'],
      layout: {
        'text-field': ['get', 'name'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 8, 11, 12.5, 13],
        'text-offset': [0, 1.05],
        'text-anchor': 'top',
        'text-allow-overlap': false,
        'text-ignore-placement': false,
        'symbol-sort-key': ['get', 'priority'],
      },
      paint: {
        'text-color': '#173b38',
        'text-halo-color': 'rgba(255,255,255,0.92)',
        'text-halo-width': 1.8,
        'text-opacity': ['interpolate', ['linear'], ['zoom'], 8.5, 0.62, 11, 0.96],
      },
    })
  }

  if (!map.getSource(MAP_SOURCE_IDS.line)) {
    map.addSource(MAP_SOURCE_IDS.line, {
      type: 'geojson',
      data: asGeoJsonData(lineData),
    })
  }

  if (!map.getSource(MAP_SOURCE_IDS.tower)) {
    map.addSource(MAP_SOURCE_IDS.tower, {
      type: 'geojson',
      data: asGeoJsonData(towerData),
    })
  }

  if (!map.getSource(MAP_SOURCE_IDS.selectedTower)) {
    map.addSource(MAP_SOURCE_IDS.selectedTower, {
      type: 'geojson',
      data: asGeoJsonData(selectedTowerData),
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.lineGlow)) {
    map.addLayer({
      id: MAP_LAYER_IDS.lineGlow,
      type: 'line',
      source: MAP_SOURCE_IDS.line,
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': MAP_LINE_COLORS.glow,
        'line-width': 16,
        'line-blur': 5,
        'line-opacity': 0.68,
      },
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.lineMain)) {
    map.addLayer({
      id: MAP_LAYER_IDS.lineMain,
      type: 'line',
      source: MAP_SOURCE_IDS.line,
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': MAP_LINE_COLORS.main,
        'line-width': 4,
        'line-opacity': 0.94,
      },
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.towerHalo)) {
    map.addLayer({
      id: MAP_LAYER_IDS.towerHalo,
      type: 'circle',
      source: MAP_SOURCE_IDS.tower,
      paint: {
        'circle-color': [
          'match',
          ['get', 'riskLevel'],
          'high',
          MAP_RISK_COLORS.high,
          'medium',
          MAP_RISK_COLORS.medium,
          MAP_RISK_COLORS.low,
        ],
        'circle-radius': [
          'match',
          ['get', 'riskLevel'],
          'high',
          24,
          'medium',
          20,
          16,
        ],
        'circle-blur': 0.35,
        'circle-opacity': [
          'match',
          ['get', 'riskLevel'],
          'high',
          0.42,
          'medium',
          0.36,
          0.26,
        ],
      },
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.alertPulse)) {
    map.addLayer({
      id: MAP_LAYER_IDS.alertPulse,
      type: 'circle',
      source: MAP_SOURCE_IDS.tower,
      filter: ['==', ['get', 'hasAlert'], true],
      paint: {
        'circle-color': [
          'match',
          ['get', 'riskLevel'],
          'high',
          MAP_RISK_COLORS.high,
          'medium',
          MAP_RISK_COLORS.medium,
          MAP_RISK_COLORS.low,
        ],
        'circle-radius': 19,
        'circle-blur': 0.18,
        'circle-opacity': 0.34,
        'circle-stroke-color': [
          'match',
          ['get', 'riskLevel'],
          'high',
          MAP_RISK_COLORS.high,
          'medium',
          MAP_RISK_COLORS.medium,
          MAP_RISK_COLORS.low,
        ],
        'circle-stroke-width': 1.8,
        'circle-stroke-opacity': 0.82,
      },
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.selectedHalo)) {
    map.addLayer({
      id: MAP_LAYER_IDS.selectedHalo,
      type: 'circle',
      source: MAP_SOURCE_IDS.selectedTower,
      paint: {
        'circle-color': MAP_LINE_COLORS.selected,
        'circle-radius': 24,
        'circle-opacity': 0.18,
        'circle-stroke-color': MAP_LINE_COLORS.selected,
        'circle-stroke-opacity': 0.88,
        'circle-stroke-width': 2,
      },
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.selectedPulse)) {
    map.addLayer({
      id: MAP_LAYER_IDS.selectedPulse,
      type: 'circle',
      source: MAP_SOURCE_IDS.selectedTower,
      paint: {
        'circle-color': MAP_LINE_COLORS.selected,
        'circle-radius': 28,
        'circle-blur': 0.16,
        'circle-opacity': 0.26,
        'circle-stroke-color': MAP_LINE_COLORS.selected,
        'circle-stroke-opacity': 0.92,
        'circle-stroke-width': 1.5,
      },
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.towerCircle)) {
    map.addLayer({
      id: MAP_LAYER_IDS.towerCircle,
      type: 'circle',
      source: MAP_SOURCE_IDS.tower,
      paint: {
        'circle-color': [
          'match',
          ['get', 'riskLevel'],
          'high',
          MAP_RISK_COLORS.high,
          'medium',
          MAP_RISK_COLORS.medium,
          MAP_RISK_COLORS.low,
        ],
        'circle-radius': ['case', ['boolean', ['get', 'selected'], false], 10, 7],
        'circle-stroke-color': 'rgba(255,255,255,0.95)',
        'circle-stroke-width': ['case', ['boolean', ['get', 'selected'], false], 3, 2],
        'circle-opacity': 1,
      },
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.selectedCore)) {
    map.addLayer({
      id: MAP_LAYER_IDS.selectedCore,
      type: 'circle',
      source: MAP_SOURCE_IDS.selectedTower,
      paint: {
        'circle-color': MAP_LINE_COLORS.selected,
        'circle-radius': 5,
        'circle-stroke-color': 'rgba(20,184,166,0.95)',
        'circle-stroke-width': 2,
      },
    })
  }

  if (!map.getLayer(MAP_LAYER_IDS.towerLabel)) {
    map.addLayer({
      id: MAP_LAYER_IDS.towerLabel,
      type: 'symbol',
      source: MAP_SOURCE_IDS.tower,
      layout: {
        'text-field': ['get', 'label'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 9, 11, 12.5, 13],
        'text-offset': [0, 1.2],
        'text-anchor': 'top',
        'text-allow-overlap': false,
        'text-ignore-placement': false,
      },
      paint: {
        'text-color': MAP_LINE_COLORS.label,
        'text-halo-color': MAP_LINE_COLORS.labelHalo,
        'text-halo-width': 1.5,
        'text-opacity': [
          'case',
          ['boolean', ['get', 'selected'], false],
          1,
          ['==', ['get', 'riskLevel'], 'low'],
          ['interpolate', ['linear'], ['zoom'], 10.4, 0, 12.2, 0.92],
          0.94,
        ],
      },
    })
  }

  const topLayerOrder = [
    MAP_LAYER_IDS.lineGlow,
    MAP_LAYER_IDS.lineMain,
    MAP_LAYER_IDS.towerHalo,
    MAP_LAYER_IDS.alertPulse,
    MAP_LAYER_IDS.selectedHalo,
    MAP_LAYER_IDS.selectedPulse,
    MAP_LAYER_IDS.towerCircle,
    MAP_LAYER_IDS.selectedCore,
    MAP_LAYER_IDS.landmarkHalo,
    MAP_LAYER_IDS.landmarkPoint,
    MAP_LAYER_IDS.landmarkLabel,
    MAP_LAYER_IDS.towerLabel,
  ]

  for (const layerId of topLayerOrder) {
    if (map.getLayer(layerId)) {
      map.moveLayer(layerId)
    }
  }
}

function getMapFitPadding(container: HTMLDivElement | null) {
  const width = container?.getBoundingClientRect().width ?? 0

  if (width < 1280) {
    return { top: 72, right: 96, bottom: 72, left: 96 }
  }

  return { top: 80, right: 420, bottom: 80, left: 320 }
}

function fitMapToTowers(
  map: maplibregl.Map,
  locatedTowers: LocatedTower[],
  container: HTMLDivElement | null,
) {
  if (locatedTowers.length === 0) {
    return
  }

  if (locatedTowers.length === 1) {
    const tower = locatedTowers[0]
    map.easeTo({
      center: [tower.coordinates.longitude, tower.coordinates.latitude],
      zoom: DEFAULT_MAP_VIEW.zoom,
      duration: 600,
    })
    return
  }

  const bounds = new maplibregl.LngLatBounds()
  for (const tower of locatedTowers) {
    bounds.extend([tower.coordinates.longitude, tower.coordinates.latitude])
  }

  map.fitBounds(bounds as LngLatBoundsLike, {
    padding: getMapFitPadding(container),
    maxZoom: DEFAULT_MAP_VIEW.maxZoom,
    duration: 800,
  })
}

function hasRenderableSize(container: HTMLDivElement | null) {
  if (!container) {
    return false
  }

  const rect = container.getBoundingClientRect()
  return rect.width > 80 && rect.height > 80
}

function resizeAndFitWhenReady(
  map: maplibregl.Map,
  container: HTMLDivElement | null,
  locatedTowers: LocatedTower[],
  hasInitialFitRef: MutableRefObject<boolean>,
) {
  map.resize()

  if (!hasInitialFitRef.current && hasRenderableSize(container)) {
    fitMapToTowers(map, locatedTowers, container)
    hasInitialFitRef.current = true
  }
}

export function MapScene({
  towers,
  alerts,
  onlineRate,
  selectedTowerId,
  onSelectTower,
}: MapSceneProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const locatedTowersRef = useRef<LocatedTower[]>([])
  const hasInitialFitRef = useRef(false)
  const hasSkippedInitialSelectionRef = useRef(false)
  const lastCenteredTowerIdRef = useRef<string | null>(null)
  const mapReadyRef = useRef(false)
  const fallbackStyleAppliedRef = useRef(false)
  const [mapLoaded, setMapLoaded] = useState(false)
  const [basemapWarning, setBasemapWarning] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)
  const mapStyleUrl = useMemo(() => getMapStyleUrl(), [])
  const locatedTowers = useMemo(() => getLocatedTowers(towers), [towers])
  const locatedTowerSignature = useMemo(
    () =>
      locatedTowers
        .map(
          (tower) =>
            `${tower.id}:${tower.coordinates.longitude.toFixed(6)},${tower.coordinates.latitude.toFixed(6)}`,
        )
        .join('|'),
    [locatedTowers],
  )
  const firstCoordinate = locatedTowers[0]?.coordinates
  const basemapDimFeatureCollection = useMemo(() => buildBasemapDimFeatureCollection(), [])
  const towerFeatureCollection = useMemo(
    () => buildTowerFeatureCollection(towers, alerts, selectedTowerId),
    [alerts, selectedTowerId, towers],
  )
  const lineFeatureCollection = useMemo(() => buildLineFeatureCollection(towers), [towers])
  const selectedTowerFeatureCollection = useMemo(
    () => buildSelectedTowerFeatureCollection(towers, selectedTowerId),
    [selectedTowerId, towers],
  )
  const selectedTower =
    towers.find((tower) => tower.id === selectedTowerId) ?? towers[0] ?? null
  const selectedAlert = selectedTower
    ? alerts.find((alert) => alert.towerId === selectedTower.id) ?? null
    : null
  const selectedTowerCoordinates = useMemo(
    () => getSelectedTowerCoordinates(towers, selectedTowerId),
    [selectedTowerId, towers],
  )
  const landmarkFeatureCollection = useMemo(
    () => buildLandmarkFeatureCollection(towers),
    [towers],
  )
  const selectedTowerReferenceHint = useMemo(
    () => getTowerReferenceHint(selectedTower, landmarkFeatureCollection),
    [landmarkFeatureCollection, selectedTower],
  )
  const displayLineName = selectedTower?.lineName ?? locatedTowers[0]?.lineName ?? '线路待同步'

  useEffect(() => {
    locatedTowersRef.current = locatedTowers
  }, [locatedTowers])

  useEffect(() => {
    hasInitialFitRef.current = false
  }, [locatedTowerSignature])

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current || locatedTowers.length === 0) {
      return
    }

    setMapError(null)
    setBasemapWarning(false)

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: mapStyleUrl,
      center: firstCoordinate
        ? [firstCoordinate.longitude, firstCoordinate.latitude]
        : DEFAULT_MAP_VIEW.center,
      zoom: DEFAULT_MAP_VIEW.zoom,
      attributionControl: false,
      fadeDuration: 0,
      refreshExpiredTiles: false,
      maxTileCacheSize: 256,
      maxTileCacheZoomLevels: 4,
      cancelPendingTileRequestsWhileZooming: true,
      pitch: 0,
    })

    mapRef.current = map
    map.addControl(
      new maplibregl.NavigationControl({
        visualizePitch: false,
        showZoom: true,
        showCompass: false,
      }),
      'bottom-right',
    )
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right')

    const markMapReady = () => {
      if (mapReadyRef.current) {
        return
      }

      mapReadyRef.current = true
      setMapError(null)
      setMapLoaded(true)
      window.requestAnimationFrame(() => {
        resizeAndFitWhenReady(
          map,
          mapContainerRef.current,
          locatedTowersRef.current,
          hasInitialFitRef,
        )
      })
    }

    const fallbackTimer = window.setTimeout(() => {
      if (!mapReadyRef.current && !fallbackStyleAppliedRef.current) {
        fallbackStyleAppliedRef.current = true
        setBasemapWarning(true)
        map.setStyle(LOCAL_DARK_MAP_STYLE, { diff: false })
      }
    }, MAP_STYLE_FALLBACK_DELAY_MS)

    const handleError = () => {
      if (!mapReadyRef.current && !fallbackStyleAppliedRef.current) {
        fallbackStyleAppliedRef.current = true
        setBasemapWarning(true)
        map.setStyle(LOCAL_DARK_MAP_STYLE, { diff: false })
      }
    }

    map.on('style.load', markMapReady)
    map.on('load', markMapReady)
    map.on('error', handleError)

    return () => {
      window.clearTimeout(fallbackTimer)
      map.off('style.load', markMapReady)
      map.off('load', markMapReady)
      map.off('error', handleError)
      map.remove()
      mapRef.current = null
      hasInitialFitRef.current = false
      hasSkippedInitialSelectionRef.current = false
      lastCenteredTowerIdRef.current = null
      mapReadyRef.current = false
      fallbackStyleAppliedRef.current = false
      setMapLoaded(false)
      setBasemapWarning(false)
    }
  }, [firstCoordinate, locatedTowers.length, mapStyleUrl])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded) {
      return
    }

    addMapSourcesAndLayers(
      map,
      basemapDimFeatureCollection,
      landmarkFeatureCollection,
      lineFeatureCollection,
      towerFeatureCollection,
      selectedTowerFeatureCollection,
    )
    setSourceData(map, MAP_SOURCE_IDS.basemapDim, basemapDimFeatureCollection)
    setSourceData(map, MAP_SOURCE_IDS.landmark, landmarkFeatureCollection)
    setSourceData(map, MAP_SOURCE_IDS.line, lineFeatureCollection)
    setSourceData(map, MAP_SOURCE_IDS.tower, towerFeatureCollection)
    setSourceData(map, MAP_SOURCE_IDS.selectedTower, selectedTowerFeatureCollection)

    window.requestAnimationFrame(() => {
      resizeAndFitWhenReady(map, mapContainerRef.current, locatedTowers, hasInitialFitRef)
    })
  }, [
    basemapDimFeatureCollection,
    landmarkFeatureCollection,
    lineFeatureCollection,
    locatedTowers,
    mapLoaded,
    selectedTowerFeatureCollection,
    towerFeatureCollection,
  ])

  useEffect(() => {
    const map = mapRef.current
    const container = mapContainerRef.current
    if (!map || !container) {
      return
    }

    const resizeObserver = new ResizeObserver(() => {
      window.requestAnimationFrame(() => {
        resizeAndFitWhenReady(map, container, locatedTowers, hasInitialFitRef)
      })
    })

    resizeObserver.observe(container)

    return () => {
      resizeObserver.disconnect()
    }
  }, [locatedTowers, mapLoaded])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded) {
      return
    }

    let animationFrameId = 0
    let isInteracting = false
    let lastPaintAt = 0
    const startedAt = performance.now()
    const pausePulse = () => {
      isInteracting = true
    }
    const resumePulse = () => {
      isInteracting = false
      lastPaintAt = 0
    }

    const animatePulse = (timestamp: number) => {
      if (isInteracting || timestamp - lastPaintAt < 80) {
        animationFrameId = window.requestAnimationFrame(animatePulse)
        return
      }

      lastPaintAt = timestamp
      const alertPhase = ((timestamp - startedAt) % 1800) / 1800
      const selectedPhase = ((timestamp - startedAt) % 1400) / 1400

      if (map.getLayer(MAP_LAYER_IDS.alertPulse)) {
        map.setPaintProperty(MAP_LAYER_IDS.alertPulse, 'circle-radius', 16 + alertPhase * 18)
        map.setPaintProperty(MAP_LAYER_IDS.alertPulse, 'circle-opacity', 0.34 * (1 - alertPhase))
        map.setPaintProperty(
          MAP_LAYER_IDS.alertPulse,
          'circle-stroke-opacity',
          0.82 * (1 - alertPhase),
        )
      }

      if (map.getLayer(MAP_LAYER_IDS.selectedPulse)) {
        map.setPaintProperty(
          MAP_LAYER_IDS.selectedPulse,
          'circle-radius',
          22 + selectedPhase * 18,
        )
        map.setPaintProperty(
          MAP_LAYER_IDS.selectedPulse,
          'circle-opacity',
          0.28 * (1 - selectedPhase),
        )
        map.setPaintProperty(
          MAP_LAYER_IDS.selectedPulse,
          'circle-stroke-opacity',
          0.86 * (1 - selectedPhase),
        )
      }

      animationFrameId = window.requestAnimationFrame(animatePulse)
    }

    map.on('movestart', pausePulse)
    map.on('zoomstart', pausePulse)
    map.on('moveend', resumePulse)
    map.on('zoomend', resumePulse)
    animationFrameId = window.requestAnimationFrame(animatePulse)

    return () => {
      map.off('movestart', pausePulse)
      map.off('zoomstart', pausePulse)
      map.off('moveend', resumePulse)
      map.off('zoomend', resumePulse)
      window.cancelAnimationFrame(animationFrameId)
    }
  }, [mapLoaded])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded || !selectedTowerCoordinates) {
      return
    }

    if (!hasSkippedInitialSelectionRef.current) {
      hasSkippedInitialSelectionRef.current = true
      lastCenteredTowerIdRef.current = selectedTowerId
      return
    }

    if (lastCenteredTowerIdRef.current === selectedTowerId) {
      return
    }

    lastCenteredTowerIdRef.current = selectedTowerId
    map.easeTo({
      center: selectedTowerCoordinates,
      zoom: Math.min(Math.max(map.getZoom(), DEFAULT_MAP_VIEW.zoom), 11.4),
      duration: 650,
    })
  }, [mapLoaded, selectedTowerCoordinates, selectedTowerId])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded) {
      return
    }

    const interactiveTowerLayers = [MAP_LAYER_IDS.towerCircle].filter((layerId) =>
      map.getLayer(layerId),
    )

    if (interactiveTowerLayers.length === 0) {
      return
    }

    const handleClick = (event: MapLayerMouseEvent) => {
      const towerId = event.features?.[0]?.properties?.towerId
      if (typeof towerId === 'string') {
        onSelectTower(towerId)
      }
    }
    const handleMouseEnter = () => {
      map.getCanvas().style.cursor = 'pointer'
    }
    const handleMouseLeave = () => {
      map.getCanvas().style.cursor = ''
    }

    for (const layerId of interactiveTowerLayers) {
      map.on('click', layerId, handleClick)
      map.on('mouseenter', layerId, handleMouseEnter)
      map.on('mouseleave', layerId, handleMouseLeave)
    }

    return () => {
      for (const layerId of interactiveTowerLayers) {
        map.off('click', layerId, handleClick)
        map.off('mouseenter', layerId, handleMouseEnter)
        map.off('mouseleave', layerId, handleMouseLeave)
      }
    }
  }, [mapLoaded, onSelectTower, towerFeatureCollection])

  return (
    <TechCard
      title="输电走廊全景态势"
      className="h-full min-h-0 animate-fade-slide-in p-3 [animation-delay:120ms] [&>header]:mb-2 xl:p-3"
      contentClassName="h-full"
      headerAction={
        <div className="rounded-full border border-cyan-400/25 px-3 py-1 text-xs tracking-[0.16em] text-cyan-200/78">
          数字孪生视图
        </div>
      }
    >
      <div className="relative h-full overflow-hidden">
        {locatedTowers.length > 0 ? (
          <div className="map-grid absolute inset-0 bg-slate-950">
            <div
              ref={mapContainerRef}
              className="h-full w-full"
            />
          </div>
        ) : (
          <div className="map-grid absolute inset-0" />
        )}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,_rgba(20,184,166,0.12),_transparent_58%)]" />
        <div className="scanline-overlay pointer-events-none absolute inset-x-0 h-20 opacity-25" />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/18 via-transparent to-slate-950/45" />

        <div className="absolute right-5 top-5 z-[4] flex items-stretch gap-3">
          <MapMetricBadge
            icon={<Gauge className="h-4 w-4" />}
            label="在线率"
            value={`${onlineRate.toFixed(2)}%`}
          />
          <MapMetricBadge
            icon={<Activity className="h-4 w-4" />}
            label="告警数"
            value={String(alerts.length)}
            danger
          />
        </div>

        <div className="absolute bottom-5 left-5 z-[2] flex items-center gap-3 rounded-full border border-cyan-400/15 bg-slate-950/65 px-4 py-2 text-xs tracking-[0.18em] text-cyan-100/78 backdrop-blur">
          <MapPinned className="h-4 w-4 text-cyan-300" />
          线路：{displayLineName}
        </div>

        {basemapWarning && mapLoaded ? (
          <div className="absolute bottom-5 right-20 z-[2] rounded-full border border-amber-300/30 bg-amber-950/35 px-3 py-1.5 text-xs tracking-[0.12em] text-amber-100/82 backdrop-blur">
            底图服务异常，业务态势图层已保持显示
          </div>
        ) : null}

        {selectedTower ? (
          <div
            className="absolute left-5 top-5 z-[4] w-[320px] tech-card px-4 py-4"
          >
            <div className="panel-corners">
              <span />
              <span />
              <span />
              <span />
            </div>
            <div className="relative z-[1]">
              <div className="text-xs tracking-[0.18em] text-cyan-300/72">
                选中塔位台账
              </div>
              <div className="mt-2 font-display text-lg tracking-[0.16em] text-cyan-100">
                {selectedTower.name}
              </div>
              <div className="mt-1 text-sm text-slate-300/80">{selectedTower.lineName}</div>
              {selectedTowerReferenceHint ? (
                <div className="mt-2 rounded-full border border-cyan-400/15 bg-slate-950/48 px-3 py-1 text-xs tracking-[0.1em] text-cyan-100/78">
                  {selectedTowerReferenceHint}
                </div>
              ) : null}
              <div className="mt-4 rounded-xl border border-cyan-400/15 bg-slate-950/55 p-3 text-sm text-slate-300/82">
                当前状态：
                <span className="ml-2 text-cyan-100">
                  {selectedAlert ? selectedAlert.title : '线路运行正常'}
                </span>
              </div>
              <div className="mt-3 flex items-center gap-2 text-sm tracking-[0.12em] text-cyan-200/72">
                <span className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_14px_rgba(20,184,166,0.65)]" />
                单击地图塔位可同步告警与工单建议
              </div>
            </div>
          </div>
        ) : null}

        {locatedTowers.length === 0 ? (
          <MapStatusMessage
            title="暂无塔位坐标"
            description="后端塔位数据缺少经纬度，地图图层暂未生成。"
          />
        ) : null}
        {locatedTowers.length > 0 && !mapLoaded && !mapError ? (
          <MapStatusMessage title="地图加载中" description="正在接入矢量底图与塔位图层。" />
        ) : null}
        {mapError ? <MapStatusMessage title="地图加载异常" description={mapError} /> : null}
      </div>
    </TechCard>
  )
}

interface MapMetricBadgeProps {
  icon: ReactNode
  label: string
  value: string
  danger?: boolean
}

function MapMetricBadge({ icon, label, value, danger }: MapMetricBadgeProps) {
  return (
    <div className="tech-card min-w-[104px] px-3 py-2.5 backdrop-blur-xl xl:min-w-[116px]">
      <div className="panel-corners">
        <span />
        <span />
        <span />
        <span />
      </div>
      <div className="relative z-[1]">
        <div
          className={[
            'flex items-center gap-2 text-xs tracking-[0.14em]',
            danger ? 'text-rose-300/78' : 'text-cyan-300/72',
          ].join(' ')}
        >
          {icon}
          <span>{label}</span>
        </div>
        <div
          className={[
            'mt-2 whitespace-nowrap font-display text-[24px] leading-none tracking-[0.06em] tabular-nums xl:text-[27px]',
            danger ? 'danger-text text-rose-100' : 'glow-text text-cyan-100',
          ].join(' ')}
        >
          {value}
        </div>
      </div>
    </div>
  )
}

interface MapStatusMessageProps {
  title: string
  description: string
}

function MapStatusMessage({ title, description }: MapStatusMessageProps) {
  return (
    <div className="absolute left-1/2 top-1/2 z-[4] w-[min(460px,70%)] -translate-x-1/2 -translate-y-1/2 rounded-[18px] border border-cyan-400/18 bg-slate-950/78 px-5 py-4 text-center shadow-[0_0_28px_rgba(20,184,166,0.12)] backdrop-blur">
      <div className="font-display text-lg tracking-[0.16em] text-cyan-100">{title}</div>
      <div className="mt-2 text-sm tracking-[0.08em] text-slate-300/78">{description}</div>
    </div>
  )
}
