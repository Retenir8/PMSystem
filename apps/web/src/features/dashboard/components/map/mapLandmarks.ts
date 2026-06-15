import type { TowerNode } from '../../../../services/types'
import type { MapFeatureCollection } from './mapGeojson'

type LandmarkKind = 'district' | 'transport' | 'water' | 'substation' | 'settlement'

type LandmarkPointGeometry = {
  type: 'Point'
  coordinates: [number, number]
}

export interface LandmarkProperties {
  id: string
  name: string
  kind: LandmarkKind
  priority: number
}

type Landmark = LandmarkProperties & {
  coordinates: [number, number]
}

const REFERENCE_LANDMARKS: Landmark[] = [
  {
    id: 'west-lake',
    name: '西湖',
    kind: 'water',
    priority: 2,
    coordinates: [120.143, 30.246],
  },
  {
    id: 'qiantang-river',
    name: '钱塘江',
    kind: 'water',
    priority: 1,
    coordinates: [120.186, 30.223],
  },
  {
    id: 'binjiang-district',
    name: '滨江区',
    kind: 'district',
    priority: 3,
    coordinates: [120.21, 30.187],
  },
  {
    id: 'hangzhou-east-station',
    name: '杭州东站',
    kind: 'transport',
    priority: 5,
    coordinates: [120.214, 30.291],
  },
  {
    id: 'deqing-county',
    name: '德清县',
    kind: 'settlement',
    priority: 2,
    coordinates: [120.071, 30.542],
  },
  {
    id: 'huzhou-south-taihu',
    name: '南太湖新区',
    kind: 'district',
    priority: 4,
    coordinates: [120.104, 30.829],
  },
]

const toRadians = (degrees: number) => (degrees * Math.PI) / 180

function hasCoordinates(tower: TowerNode) {
  return (
    typeof tower.coordinates?.latitude === 'number' &&
    Number.isFinite(tower.coordinates.latitude) &&
    typeof tower.coordinates.longitude === 'number' &&
    Number.isFinite(tower.coordinates.longitude)
  )
}

function getTowerBounds(towers: TowerNode[]) {
  const locatedTowers = towers.filter(hasCoordinates)
  if (locatedTowers.length === 0) {
    return null
  }

  const longitudes = locatedTowers.map((tower) => tower.coordinates!.longitude)
  const latitudes = locatedTowers.map((tower) => tower.coordinates!.latitude)

  return {
    minLongitude: Math.min(...longitudes),
    maxLongitude: Math.max(...longitudes),
    minLatitude: Math.min(...latitudes),
    maxLatitude: Math.max(...latitudes),
  }
}

function getTowerCenter(towers: TowerNode[]): [number, number] | null {
  const bounds = getTowerBounds(towers)
  if (!bounds) {
    return null
  }

  return [
    (bounds.minLongitude + bounds.maxLongitude) / 2,
    (bounds.minLatitude + bounds.maxLatitude) / 2,
  ]
}

function isLandmarkNearBounds(landmark: Landmark, towers: TowerNode[]) {
  const bounds = getTowerBounds(towers)
  if (!bounds) {
    return true
  }

  const longitudePadding = Math.max((bounds.maxLongitude - bounds.minLongitude) * 1.4, 0.12)
  const latitudePadding = Math.max((bounds.maxLatitude - bounds.minLatitude) * 1.4, 0.12)
  const [longitude, latitude] = landmark.coordinates

  return (
    longitude >= bounds.minLongitude - longitudePadding &&
    longitude <= bounds.maxLongitude + longitudePadding &&
    latitude >= bounds.minLatitude - latitudePadding &&
    latitude <= bounds.maxLatitude + latitudePadding
  )
}

function distanceKm(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
) {
  const earthRadiusKm = 6371
  const latitudeDelta = toRadians(to.latitude - from.latitude)
  const longitudeDelta = toRadians(to.longitude - from.longitude)
  const fromLatitude = toRadians(from.latitude)
  const toLatitude = toRadians(to.latitude)
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(longitudeDelta / 2) ** 2

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
}

function formatDistance(distance: number) {
  if (distance < 1) {
    return `${Math.round(distance * 1000)}m`
  }

  return `${distance.toFixed(distance < 10 ? 1 : 0)}km`
}

function getLandmarksForTowerExtent(towers: TowerNode[]) {
  const nearLandmarks = REFERENCE_LANDMARKS.filter((landmark) =>
    isLandmarkNearBounds(landmark, towers),
  )

  if (nearLandmarks.length > 0) {
    return nearLandmarks
  }

  const center = getTowerCenter(towers)
  if (!center) {
    return REFERENCE_LANDMARKS
  }

  return [...REFERENCE_LANDMARKS]
    .sort(
      (left, right) =>
        distanceKm(
          { longitude: center[0], latitude: center[1] },
          { longitude: left.coordinates[0], latitude: left.coordinates[1] },
        ) -
        distanceKm(
          { longitude: center[0], latitude: center[1] },
          { longitude: right.coordinates[0], latitude: right.coordinates[1] },
        ),
    )
    .slice(0, 4)
}

export function buildLandmarkFeatureCollection(
  towers: TowerNode[],
): MapFeatureCollection<LandmarkPointGeometry, LandmarkProperties> {
  return {
    type: 'FeatureCollection',
    features: getLandmarksForTowerExtent(towers).map((landmark) => ({
      type: 'Feature',
      id: landmark.id,
      geometry: {
        type: 'Point',
        coordinates: landmark.coordinates,
      },
      properties: {
        id: landmark.id,
        name: landmark.name,
        kind: landmark.kind,
        priority: landmark.priority,
      },
    })),
  }
}

export function getTowerReferenceHint(
  tower: TowerNode | null,
  landmarks: MapFeatureCollection<LandmarkPointGeometry, LandmarkProperties>,
) {
  if (!tower?.coordinates || landmarks.features.length === 0) {
    return null
  }

  const origin = {
    latitude: tower.coordinates.latitude,
    longitude: tower.coordinates.longitude,
  }
  const nearest = landmarks.features
    .map((landmark) => ({
      landmark,
      distance: distanceKm(origin, {
        longitude: landmark.geometry.coordinates[0],
        latitude: landmark.geometry.coordinates[1],
      }),
    }))
    .sort((left, right) => left.distance - right.distance)[0]

  if (!nearest) {
    return null
  }

  return `距 ${nearest.landmark.properties.name} 约 ${formatDistance(nearest.distance)}`
}
