import type { AlertRecord, RiskLevel, TowerNode } from '../../../../services/types'

type PointGeometry = {
  type: 'Point'
  coordinates: [number, number]
}

type LineStringGeometry = {
  type: 'LineString'
  coordinates: Array<[number, number]>
}

type PolygonGeometry = {
  type: 'Polygon'
  coordinates: Array<Array<[number, number]>>
}

type MapFeature<TGeometry, TProperties> = {
  type: 'Feature'
  id?: string
  geometry: TGeometry
  properties: TProperties
}

export type MapFeatureCollection<TGeometry, TProperties> = {
  type: 'FeatureCollection'
  features: Array<MapFeature<TGeometry, TProperties>>
}

export type LocatedTower = TowerNode & {
  coordinates: {
    latitude: number
    longitude: number
  }
}

export interface TowerPointProperties {
  towerId: string
  name: string
  lineName: string
  riskLevel: RiskLevel
  alertTitle: string
  selected: boolean
  hasAlert: boolean
  label: string
}

export interface LineProperties {
  lineName: string
}

export interface BasemapDimProperties {
  role: 'basemap-dim'
}

const riskLabelMap: Record<RiskLevel, string> = {
  high: '高危',
  medium: '中危',
  low: '低危',
}

function hasCoordinates(tower: TowerNode): tower is LocatedTower {
  return (
    typeof tower.coordinates?.latitude === 'number' &&
    Number.isFinite(tower.coordinates.latitude) &&
    typeof tower.coordinates.longitude === 'number' &&
    Number.isFinite(tower.coordinates.longitude)
  )
}

function toLngLat(tower: LocatedTower): [number, number] {
  return [tower.coordinates.longitude, tower.coordinates.latitude]
}

function getTowerLabel(tower: TowerNode) {
  const compactName = tower.name.replace(/\s+/g, '')
  const explicitCode = compactName.match(/T[-－]?\d+/i)?.[0]
  if (explicitCode) {
    return explicitCode.toUpperCase().replace('－', '-')
  }

  const numberLabel = compactName.match(/(\d+)号塔?/)
  if (numberLabel) {
    return `${numberLabel[1]}号`
  }

  return tower.name
}

export function getLocatedTowers(towers: TowerNode[]) {
  return towers.filter(hasCoordinates)
}

export function buildBasemapDimFeatureCollection(): MapFeatureCollection<
  PolygonGeometry,
  BasemapDimProperties
> {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [-180, -85],
              [180, -85],
              [180, 85],
              [-180, 85],
              [-180, -85],
            ],
          ],
        },
        properties: {
          role: 'basemap-dim',
        },
      },
    ],
  }
}

export function buildTowerFeatureCollection(
  towers: TowerNode[],
  alerts: AlertRecord[],
  selectedTowerId: string | null,
): MapFeatureCollection<PointGeometry, TowerPointProperties> {
  const alertByTower = new Map(alerts.map((alert) => [alert.towerId, alert]))

  return {
    type: 'FeatureCollection',
    features: getLocatedTowers(towers).map((tower) => {
      const alert = alertByTower.get(tower.id)
      const riskLabel = riskLabelMap[alert?.riskLevel ?? tower.riskLevel]
      const alertTitle = alert ? `${riskLabel} · ${alert.title}` : '线路运行正常'
      const riskLevel = alert?.riskLevel ?? tower.riskLevel

      return {
        type: 'Feature',
        id: tower.id,
        geometry: {
          type: 'Point',
          coordinates: toLngLat(tower),
        },
        properties: {
          towerId: tower.id,
          name: tower.name,
          lineName: tower.lineName,
          riskLevel,
          alertTitle,
          selected: tower.id === selectedTowerId,
          hasAlert: Boolean(alert),
          label: getTowerLabel(tower),
        },
      }
    }),
  }
}

export function buildLineFeatureCollection(
  towers: TowerNode[],
): MapFeatureCollection<LineStringGeometry, LineProperties> {
  const locatedTowers = getLocatedTowers(towers)
  const towersByLine = new Map<string, LocatedTower[]>()

  for (const tower of locatedTowers) {
    const group = towersByLine.get(tower.lineName) ?? []
    group.push(tower)
    towersByLine.set(tower.lineName, group)
  }

  const sortByRouteOrder = (lineTowers: LocatedTower[]) =>
    [...lineTowers].sort((left, right) => {
      const longitudeDelta = left.coordinates.longitude - right.coordinates.longitude
      return longitudeDelta || left.coordinates.latitude - right.coordinates.latitude
    })

  const lineFeatures: Array<MapFeature<LineStringGeometry, LineProperties>> = [
    ...towersByLine.entries(),
  ]
    .filter(([, lineTowers]) => lineTowers.length >= 2)
    .map(([lineName, lineTowers]) => ({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: sortByRouteOrder(lineTowers).map(toLngLat),
      },
      properties: {
        lineName,
      },
    }))

  if (lineFeatures.length > 1 && locatedTowers.length >= 2) {
    lineFeatures.unshift({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: sortByRouteOrder(locatedTowers).map(toLngLat),
      },
      properties: {
        lineName: '输电走廊总览',
      },
    })
  }

  return {
    type: 'FeatureCollection',
    features: lineFeatures,
  }
}

export function buildSelectedTowerFeatureCollection(
  towers: TowerNode[],
  selectedTowerId: string | null,
): MapFeatureCollection<PointGeometry, TowerPointProperties> {
  const selectedTower = getLocatedTowers(towers).find((tower) => tower.id === selectedTowerId)

  if (!selectedTower) {
    return {
      type: 'FeatureCollection',
      features: [],
    }
  }

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: selectedTower.id,
        geometry: {
          type: 'Point',
          coordinates: toLngLat(selectedTower),
        },
        properties: {
          towerId: selectedTower.id,
          name: selectedTower.name,
          lineName: selectedTower.lineName,
          riskLevel: selectedTower.riskLevel,
          alertTitle: '',
          selected: true,
          hasAlert: true,
          label: getTowerLabel(selectedTower),
        },
      },
    ],
  }
}

export function getSelectedTowerCoordinates(
  towers: TowerNode[],
  selectedTowerId: string | null,
) {
  const selectedTower = getLocatedTowers(towers).find((tower) => tower.id === selectedTowerId)
  return selectedTower ? toLngLat(selectedTower) : null
}
