import './offline/offlineLanding';
import {
  StrictMode,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  CSSProperties,
  ChangeEvent,
  FormEvent,
  ReactNode,
  TouchEvent,
} from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal } from 'react-dom';
import '@arcgis/core/assets/esri/themes/dark/main.css';
import Camera from '@arcgis/core/Camera.js';
import Graphic from '@arcgis/core/Graphic.js';
import GeoJSONLayer from '@arcgis/core/layers/GeoJSONLayer.js';
import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer.js';
import Map from '@arcgis/core/Map.js';
import SceneView from '@arcgis/core/views/SceneView.js';
import type { ResourceHandle } from '@arcgis/core/core/Handles.js';
import type LayerView from '@arcgis/core/views/layers/LayerView.js';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';
import { getActivitySeason } from './activitySeason';
import { ExtraCreditLink, ExtraCreditManager, useCreditLedger, type CreditLedger } from './ExtraCredit';
import { equatorPaths, equatorKilometers, extraCreditColor, type CreditEntry } from './creditLedger';
import './styles.css';
import { siteVersion } from './siteVersion';
import OfflinePreview from './offline/OfflinePreview';
import ImportTrailPage from './ImportTrailPage';
import ActivityEditor from './ActivityEditor';
import ResilientMap from './ResilientMap';
import type { MapFailure } from './mapSupport';
const RasterActivityMap = lazy(() => import('./RasterMap'));
import { activityTypes, earnsDirectCredit, type ActivityType } from './activityTypes';
import ImageZoomSurface from './ImageZoomSurface';
import ActivityMediaTools from './ActivityMediaTools';
import { imageTag, insertMediaTag } from './activityMediaTags';
import ActivityOverlapNavigator from './ActivityOverlapNavigator';
import { uniqueActivitiesAtPoint, cycleActivityIndex } from './activityOverlaps';
import { attachActivityDirectionOverlay } from './activityDirectionOverlay';
import { listFarPointTrails, loadTrailGeometry } from './trailCatalog';

type LatLon = {
  latitude: number;
  longitude: number;
};

type Vector3 = [number, number, number];

type ProjectActivity = {
  id: string;
  name: string;
  sport_type: string | null;
  started_at: string | null;
  created_at?: string;
  pfp_type: 'Voyager' | 'Far Point Trail' | null;
  trail_name: string | null;
  city: string | null;
  state: string | null;
  province: string | null;
  country: string | null;
  continent: string | null;
  corrected_distance: number | string | null;
  distance_made_good: number | string | null;
  strava_type: 'Activity' | 'Route' | null;
  strava_url: string | null;
  text_description: string | null;
  progress_story?: string | null;
  geometry_simplified_medium?: {
    type: 'LineString';
    coordinates: number[][];
  } | null;
  geometry_geojson?: {
    type: 'LineString';
    coordinates: number[][];
  } | null;
};

type SelectedProjectActivity = Pick<
  ProjectActivity,
  | 'id'
  | 'name'
  | 'sport_type'
  | 'started_at'
  | 'pfp_type'
  | 'trail_name'
  | 'city'
  | 'state'
  | 'province'
  | 'country'
  | 'continent'
  | 'corrected_distance'
  | 'distance_made_good'
  | 'strava_type'
  | 'strava_url'
  | 'text_description'
  | 'progress_story'
  | 'geometry_simplified_medium'
  | 'geometry_geojson'
>;

type ProjectActivityImage = {
  id: string;
  activity_id: string;
  name: string;
  storage_bucket: string;
  storage_path: string;
  caption: string | null;
  alt_text: string | null;
  sort_order: number;
};

type StravaActivity = {
  id: number;
  name: string;
  sport_type: string;
  start_date: string;
  distance: number;
  moving_time: number;
  total_elevation_gain: number;
  location_city: string | null;
  location_state: string | null;
  location_country: string | null;
};

type StravaRoute = {
  id: string;
  name: string;
  distance: number;
  elevation_gain: number | null;
  estimated_moving_time: number | null;
  created_at: string | null;
  updated_at: string | null;
  type: number | null;
  sub_type: number | null;
};

type StravaImportKind = 'activity' | 'route';
type StravaImportItem = StravaActivity | StravaRoute;

type ActivityMetadata = {
  startedAt: string;
  trailName: string;
  pfpType: 'Voyager' | 'Far Point Trail';
  textDescription: string;
  activityType: ActivityType;
  applyExtraCredit: boolean;
};

type ActivityImageInput = {
  id: string;
  name: string;
  caption: string;
  file: File | null;
};

type ProjectPathFilter = 'Voyager' | 'Far Point Trail' | '';
type SearchSortField = 'date' | 'distance' | 'name' | 'location';
type SearchSortDirection = 'asc' | 'desc';
type ActivityPanelMode = 'story' | 'progress';

type SearchPanelProps = {
  activityRevision: number;
  onActivitySelect: (activity: ProjectActivity) => void;
};

type ProgressPath = 'Voyager' | 'Far Point Trail';

type ProgressPosition = {
  activity: ProjectActivity;
  progressKilometers: number;
  position: LatLon;
};

type JourneyProgressSummary = Record<ProgressPath, number>;

type NearbyPlaceLookup =
  | { status: 'idle' | 'loading' }
  | { status: 'ready'; label: string }
  | { status: 'error' };

type ArcgisReverseGeocodeResponse = {
  address?: {
    Match_addr?: string;
    City?: string;
    Subregion?: string;
    Region?: string;
    CntryName?: string;
    CountryCode?: string;
  };
  location?: {
    x?: number;
    y?: number;
  };
  error?: {
    message?: string;
  };
};

type ArcgisAddressCandidate = {
  address?: string;
  location?: {
    x?: number;
    y?: number;
  };
  attributes?: {
    PlaceName?: string;
    City?: string;
    Region?: string;
    CntryName?: string;
    CountryCode?: string;
  };
};

type ArcgisAddressCandidatesResponse = {
  candidates?: ArcgisAddressCandidate[];
  error?: {
    message?: string;
  };
};

type ArcgisWorldCityFeature = {
  attributes?: {
    CITY_NAME?: string;
    CNTRY_NAME?: string;
    POP?: number;
  };
  geometry?: {
    x?: number;
    y?: number;
  };
};

type ArcgisWorldCitiesResponse = {
  features?: ArcgisWorldCityFeature[];
  error?: {
    message?: string;
  };
};

const projectActivityBaseSelectColumns =
  'id,name,sport_type,started_at,created_at,pfp_type,trail_name,city,state,province,country,continent,corrected_distance,distance_made_good,strava_type,strava_url,text_description,geometry_simplified_medium';
const projectActivitySelectColumns = `${projectActivityBaseSelectColumns},progress_story`;
const arcgisWorldGeocodeServiceUrl =
  'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer';
const arcgisWorldCitiesLayerUrl =
  'https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/World_Cities/FeatureServer/0';

const voyagerStart: LatLon = {
  latitude: -42.905573,
  longitude: 171.625734,
};

const voyagerWaypoint: LatLon = {
  latitude: -2.475473,
  longitude: -66.263427,
};

const farPointTrailWaypoint: LatLon = {
  latitude: -voyagerWaypoint.latitude,
  longitude: normalizeLongitude(voyagerWaypoint.longitude + 180),
};

const calgary: LatLon = {
  latitude: 51.0447,
  longitude: -114.0719,
};

const halfJourneyKilometers = 20038;
const earthCircumferenceKilometers = halfJourneyKilometers * 2;
const journeyProgressAnimationKilometersPerSecond = 1000;
const guideRouteWidth = 3.4;
const progressMarkersVisibleWidthKilometers = 300;
const progressLabelsVisibleWidthKilometers = 100;

const voyagerAntipode: LatLon = {
  latitude: -voyagerStart.latitude,
  longitude: normalizeLongitude(voyagerStart.longitude + 180),
};

function degreesToRadians(degrees: number) {
  return (degrees * Math.PI) / 180;
}

function radiansToDegrees(radians: number) {
  return (radians * 180) / Math.PI;
}

function normalizeLongitude(longitude: number) {
  return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

function toVector({ latitude, longitude }: LatLon): Vector3 {
  const latitudeRadians = degreesToRadians(latitude);
  const longitudeRadians = degreesToRadians(longitude);
  const cosLatitude = Math.cos(latitudeRadians);

  return [
    cosLatitude * Math.cos(longitudeRadians),
    cosLatitude * Math.sin(longitudeRadians),
    Math.sin(latitudeRadians),
  ];
}

function toLatLon([x, y, z]: Vector3): LatLon {
  return {
    latitude: radiansToDegrees(Math.atan2(z, Math.hypot(x, y))),
    longitude: normalizeLongitude(radiansToDegrees(Math.atan2(y, x))),
  };
}

function dot(left: Vector3, right: Vector3) {
  return left[0] * right[0] + left[1] * right[1] + left[2] * right[2];
}

function normalize([x, y, z]: Vector3): Vector3 {
  const length = Math.hypot(x, y, z);

  return [x / length, y / length, z / length];
}

function greatCirclePoint(start: Vector3, direction: Vector3, angle: number) {
  return normalize([
    Math.cos(angle) * start[0] + Math.sin(angle) * direction[0],
    Math.cos(angle) * start[1] + Math.sin(angle) * direction[1],
    Math.cos(angle) * start[2] + Math.sin(angle) * direction[2],
  ]);
}

function splitPathAtAntimeridian(path: number[][]) {
  const paths: number[][][] = [[path[0]]];
  let previousLatitude = path[0][1];
  let previousUnwrappedLongitude = path[0][0];

  for (const [longitude, latitude] of path.slice(1)) {
    let unwrappedLongitude = longitude;

    while (unwrappedLongitude - previousUnwrappedLongitude > 180) {
      unwrappedLongitude -= 360;
    }

    while (unwrappedLongitude - previousUnwrappedLongitude < -180) {
      unwrappedLongitude += 360;
    }

    const longitudeDelta = unwrappedLongitude - previousUnwrappedLongitude;
    const crossesAntimeridian =
      Math.abs(longitudeDelta) > 0 &&
      (Math.abs(previousUnwrappedLongitude) < 180 ||
        Math.abs(unwrappedLongitude) < 180) &&
      Math.trunc(previousUnwrappedLongitude / 180) !==
        Math.trunc(unwrappedLongitude / 180);

    if (crossesAntimeridian) {
      const boundary = longitudeDelta > 0 ? 180 : -180;
      const oppositeBoundary = longitudeDelta > 0 ? -180 : 180;
      const progress = (boundary - previousUnwrappedLongitude) / longitudeDelta;
      const boundaryLatitude =
        previousLatitude + progress * (latitude - previousLatitude);
      const currentPath = paths[paths.length - 1];

      currentPath.push([boundary, boundaryLatitude]);
      paths.push([[oppositeBoundary, boundaryLatitude]]);
    }

    paths[paths.length - 1].push([
      normalizeLongitude(unwrappedLongitude),
      latitude,
    ]);
    previousLatitude = latitude;
    previousUnwrappedLongitude = unwrappedLongitude;
  }

  return paths;
}

const journeyRouteCache = new globalThis.Map<string, { angles: number[]; coordinates: number[][] }>();

function createAntipodalRoutePath(
  startPoint: LatLon,
  waypoint: LatLon,
  maxAngle = Math.PI,
) {
  const key = JSON.stringify([startPoint, waypoint]);
  let route = journeyRouteCache.get(key);
  if (!route) {
    const start = toVector(startPoint);
    const waypointVector = toVector(waypoint);
    const direction = normalize([
      waypointVector[0] - dot(waypointVector, start) * start[0],
      waypointVector[1] - dot(waypointVector, start) * start[1],
      waypointVector[2] - dot(waypointVector, start) * start[2],
    ]);
    const waypointAngle = Math.atan2(
      dot(waypointVector, direction),
      dot(waypointVector, start),
    );
    // A fixed grid for the entire journey, shared by its guide and progress.
    // Two-kilometer segments keep the curve accurate at close zoom levels.
    const segments = Math.ceil(halfJourneyKilometers / 2);
    const routeAngles = Array.from({ length: segments + 1 }, (_, index) => Math.PI * index / segments);

    if (waypointAngle > 0 && waypointAngle < Math.PI) {
      routeAngles.push(waypointAngle);
      routeAngles.sort((left, right) => left - right);
    }

    const path = routeAngles.map((angle) => {
      const { latitude, longitude } = toLatLon(
        greatCirclePoint(start, direction, angle),
      );

      return [longitude, latitude];
    });

    route = { angles: routeAngles, coordinates: path };
    journeyRouteCache.set(key, route);
  }

  const limit = Number.isNaN(maxAngle) ? 0 : Math.max(0, Math.min(Math.PI, maxAngle));
  if (limit === 0) return [];
  if (limit === Math.PI) return splitPathAtAntimeridian(route.coordinates);
  let low = 0, high = route.angles.length - 1;
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2);
    if (route.angles[mid] <= limit) low = mid;
    else high = mid;
  }
  const path = route.coordinates.slice(0, low + 1);
  if (limit > route.angles[low]) {
    const fraction = (limit - route.angles[low]) / (route.angles[low + 1] - route.angles[low]);
    const from = route.coordinates[low], to = route.coordinates[low + 1];
    // Cut the final guide segment, rather than generating an independently
    // sampled curve. Unwrap longitude before interpolation at the date line.
    path.push([
      normalizeLongitude(from[0] + normalizeLongitude(to[0] - from[0]) * fraction),
      from[1] + (to[1] - from[1]) * fraction,
    ]);
  }
  return splitPathAtAntimeridian(path);
}

function createVoyagerRoutePath() {
  return createAntipodalRoutePath(voyagerStart, voyagerWaypoint);
}

function createFarPointTrailPath() {
  return createAntipodalRoutePath(voyagerStart, farPointTrailWaypoint);
}

function clampJourneyProgressKilometers(distanceKilometers: number) {
  return Math.min(halfJourneyKilometers, Math.max(0, distanceKilometers));
}

function createVoyagerProgressPath(distanceKilometers: number) {
  return createAntipodalRoutePath(
    voyagerStart,
    voyagerWaypoint,
    Math.PI *
      (clampJourneyProgressKilometers(distanceKilometers) /
        halfJourneyKilometers),
  );
}

function createFarPointProgressPath(distanceKilometers: number) {
  return createAntipodalRoutePath(
    voyagerStart,
    farPointTrailWaypoint,
    Math.PI *
      (clampJourneyProgressKilometers(distanceKilometers) /
        halfJourneyKilometers),
  );
}

function getGreatCirclePosition(
  startPoint: LatLon,
  waypoint: LatLon,
  distanceKilometers: number,
) {
  const start = toVector(startPoint);
  const waypointVector = toVector(waypoint);
  const direction = normalize([
    waypointVector[0] - dot(waypointVector, start) * start[0],
    waypointVector[1] - dot(waypointVector, start) * start[1],
    waypointVector[2] - dot(waypointVector, start) * start[2],
  ]);
  const angle = Math.PI * (distanceKilometers / halfJourneyKilometers);

  return toLatLon(greatCirclePoint(start, direction, angle));
}

function getProgressPosition(path: ProgressPath, distanceKilometers: number) {
  const wrappedDistance =
    ((distanceKilometers % earthCircumferenceKilometers) +
      earthCircumferenceKilometers) %
    earthCircumferenceKilometers;
  const isPastFirstHalf = wrappedDistance > halfJourneyKilometers;
  const segmentDistance = isPastFirstHalf
    ? wrappedDistance - halfJourneyKilometers
    : wrappedDistance;

  if (path === 'Voyager') {
    return isPastFirstHalf
      ? getGreatCirclePosition(
          voyagerAntipode,
          farPointTrailWaypoint,
          segmentDistance,
        )
      : getGreatCirclePosition(voyagerStart, voyagerWaypoint, segmentDistance);
  }

  return isPastFirstHalf
    ? getGreatCirclePosition(voyagerAntipode, voyagerWaypoint, segmentDistance)
    : getGreatCirclePosition(
        voyagerStart,
        farPointTrailWaypoint,
        segmentDistance,
      );
}

function createActivityPaths(activity: ProjectActivity) {
  const geometry =
    activity.geometry_simplified_medium ?? activity.geometry_geojson;

  if (!geometry?.coordinates?.length) {
    return [];
  }

  return splitPathAtAntimeridian(
    geometry.coordinates.map(([longitude, latitude]) => [longitude, latitude]),
  );
}

function isMissingProgressStoryColumnError(error: unknown) {
  const queryError = error as { code?: string; message?: string } | null;

  return (
    queryError?.code === '42703' &&
    Boolean(queryError.message?.includes('progress_story'))
  );
}

function getActivityLineColor(
  activity: ProjectActivity,
): [number, number, number, number] {
  if (activity.pfp_type === 'Far Point Trail') {
    return [166, 224, 49, 0.96];
  }

  return [51, 198, 255, 0.96];
}

function createActivityLineSymbol(
  activity: ProjectActivity,
  isSelected = false,
) {
  return {
    type: 'simple-line',
    color: isSelected ? [255, 220, 70, 1] : getActivityLineColor(activity),
    width: isSelected ? 7 : 4,
  } as const;
}

function getKilometerValue(value: number | string | null) {
  if (value === null || value === '') {
    return 0;
  }

  const numberValue = typeof value === 'string' ? Number(value) : value;

  return Number.isFinite(numberValue) ? Math.max(numberValue, 0) : 0;
}

function getActivityStartTime(activity: ProjectActivity) {
  if (!activity.started_at) {
    return Number.POSITIVE_INFINITY;
  }

  const time = new Date(activity.started_at).getTime();

  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

function createProgressPositions(activities: ProjectActivity[], credits: CreditEntry[] = []) {
  const positions: ProgressPosition[] = [];
  const activitiesByPath = new globalThis.Map<
    ProgressPath,
    ProjectActivity[]
  >();

  activities.forEach((activity) => {
    if (
      activity.pfp_type !== 'Voyager' &&
      activity.pfp_type !== 'Far Point Trail'
    ) {
      return;
    }

    const pathActivities = activitiesByPath.get(activity.pfp_type) ?? [];
    pathActivities.push(activity);
    activitiesByPath.set(activity.pfp_type, pathActivities);
  });

  activitiesByPath.forEach((pathActivities, path) => {
    let runningTotal = 0;
    const transfers = credits.filter(entry => entry.kind === 'transfer' && entry.destination === path)
      .sort((a, b) => a.occurred_on.localeCompare(b.occurred_on));
    let nextTransfer = 0;

    pathActivities
      .sort((left, right) => {
        const dateDifference =
          getActivityStartTime(left) - getActivityStartTime(right);

        if (dateDifference !== 0) {
          return dateDifference;
        }

        return left.id.localeCompare(right.id);
      })
      .forEach((activity) => {
        while (nextTransfer < transfers.length && transfers[nextTransfer].occurred_on <= (activity.started_at ?? '').slice(0, 10)) {
          runningTotal += getKilometerValue(transfers[nextTransfer++].kilometers);
        }
        runningTotal += getKilometerValue(activity.distance_made_good);
        positions.push({
          activity,
          progressKilometers: runningTotal,
          position: getProgressPosition(path, runningTotal),
        });
      });
  });

  return positions;
}

function createJourneyProgressSummary(
  activities: ProjectActivity[],
): JourneyProgressSummary {
  return activities.reduce<JourneyProgressSummary>(
    (summary, activity) => {
      if (
        activity.pfp_type !== 'Voyager' &&
        activity.pfp_type !== 'Far Point Trail'
      ) {
        return summary;
      }

      summary[activity.pfp_type] += getKilometerValue(
        activity.distance_made_good,
      );

      return summary;
    },
    {
      Voyager: 0,
      'Far Point Trail': 0,
    },
  );
}

function useAnimatedJourneyProgress(
  targetProgress: JourneyProgressSummary,
  isEnabled: boolean,
) {
  const [animatedProgress, setAnimatedProgress] =
    useState<JourneyProgressSummary>({
      Voyager: 0,
      'Far Point Trail': 0,
    });
  const animatedProgressRef = useRef(animatedProgress);

  useEffect(() => {
    if (!isEnabled) {
      const emptyProgress = {
        Voyager: 0,
        'Far Point Trail': 0,
      };

      animatedProgressRef.current = emptyProgress;
      setAnimatedProgress(emptyProgress);
      return;
    }

    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    if (prefersReducedMotion) {
      animatedProgressRef.current = targetProgress;
      setAnimatedProgress(targetProgress);
      return;
    }

    let animationFrame = 0;
    let previousTimestamp: number | null = null;
    const progressPaths: ProgressPath[] = ['Voyager', 'Far Point Trail'];

    function step(timestamp: number) {
      if (previousTimestamp === null) {
        previousTimestamp = timestamp;
      }

      const elapsedSeconds = (timestamp - previousTimestamp) / 1000;
      const maximumStepKilometers =
        elapsedSeconds * journeyProgressAnimationKilometersPerSecond;
      previousTimestamp = timestamp;
      let isComplete = true;
      const nextProgress = progressPaths.reduce<JourneyProgressSummary>(
        (next, path) => {
          const currentDistance = animatedProgressRef.current[path];
          const targetDistance = targetProgress[path];
          const remainingDistance = targetDistance - currentDistance;

          if (Math.abs(remainingDistance) <= maximumStepKilometers) {
            next[path] = targetDistance;
            return next;
          }

          isComplete = false;
          next[path] =
            currentDistance +
            Math.sign(remainingDistance) * maximumStepKilometers;

          return next;
        },
        {
          Voyager: 0,
          'Far Point Trail': 0,
        },
      );

      animatedProgressRef.current = nextProgress;
      setAnimatedProgress(nextProgress);

      if (!isComplete) {
        animationFrame = window.requestAnimationFrame(step);
      }
    }

    animationFrame = window.requestAnimationFrame(step);

    return () => {
      window.cancelAnimationFrame(animationFrame);
    };
  }, [isEnabled, targetProgress]);

  return animatedProgress;
}

function createProgressMarkerSymbol(
  activity: ProjectActivity,
  isSelected = false,
) {
  const isFarPoint = activity.pfp_type === 'Far Point Trail';
  const fillColor = isSelected ? '#ffdc46' : isFarPoint ? '#a6e031' : '#33c6ff';
  const haloColor = isFarPoint ? '#24340d' : '#082b3d';
  const size = isSelected ? 30 : 24;
  const pinSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 44">
      <path d="M16 42 10.6 27.6C5.2 25.5 2 20.7 2 15.4 2 7.8 8.3 2 16 2s14 5.8 14 13.4c0 5.3-3.2 10.1-8.6 12.2L16 42Z" fill="${fillColor}" stroke="#020611" stroke-width="3"/>
      <circle cx="16" cy="15.5" r="6.1" fill="#fffef8" fill-opacity="0.92" stroke="${haloColor}" stroke-width="2"/>
    </svg>
  `.trim();

  return {
    type: 'picture-marker',
    url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pinSvg)}`,
    width: size,
    height: Math.round(size * 1.375),
    yoffset: Math.round((size * 1.375) / 2),
  } as const;
}

function createProgressLabelSymbol(activity: ProjectActivity) {
  return {
    type: 'text',
    text: activity.trail_name || activity.name,
    color:
      activity.pfp_type === 'Far Point Trail'
        ? [219, 255, 127, 1]
        : [155, 228, 255, 1],
    haloColor: [2, 6, 17, 0.96],
    haloSize: 1.4,
    font: {
      family: 'Inter, Arial, sans-serif',
      size: 10.5,
      weight: 'bold',
    },
    yoffset: 14,
  } as const;
}

function getHaversineKilometers(start: LatLon, end: LatLon) {
  const earthRadiusKilometers = 6371.0088;
  const startLatitude = degreesToRadians(start.latitude);
  const endLatitude = degreesToRadians(end.latitude);
  const latitudeDelta = degreesToRadians(end.latitude - start.latitude);
  const longitudeDelta = degreesToRadians(end.longitude - start.longitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(startLatitude) *
      Math.cos(endLatitude) *
      Math.sin(longitudeDelta / 2) ** 2;

  return (
    2 *
    earthRadiusKilometers *
    Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))
  );
}

function getViewWidthKilometers(view: SceneView) {
  if (!view.width || !view.height) {
    return Number.POSITIVE_INFINITY;
  }

  const centerY = view.height / 2;
  const leftPoint = view.toMap({ x: 0, y: centerY });
  const rightPoint = view.toMap({ x: view.width, y: centerY });

  if (!leftPoint || !rightPoint) {
    return Number.POSITIVE_INFINITY;
  }

  const leftLatitude = leftPoint.latitude;
  const leftLongitude = leftPoint.longitude;
  const rightLatitude = rightPoint.latitude;
  const rightLongitude = rightPoint.longitude;

  if (
    typeof leftLatitude !== 'number' ||
    typeof leftLongitude !== 'number' ||
    typeof rightLatitude !== 'number' ||
    typeof rightLongitude !== 'number' ||
    !Number.isFinite(leftLatitude) ||
    !Number.isFinite(leftLongitude) ||
    !Number.isFinite(rightLatitude) ||
    !Number.isFinite(rightLongitude)
  ) {
    return Number.POSITIVE_INFINITY;
  }

  return getHaversineKilometers(
    {
      latitude: leftLatitude,
      longitude: leftLongitude,
    },
    {
      latitude: rightLatitude,
      longitude: rightLongitude,
    },
  );
}

function getNiceScaleBarKilometers(targetKilometers: number) {
  if (!Number.isFinite(targetKilometers) || targetKilometers <= 0) {
    return null;
  }

  const magnitude = 10 ** Math.floor(Math.log10(targetKilometers));
  const normalizedTarget = targetKilometers / magnitude;
  const niceMultiplier =
    normalizedTarget >= 5 ? 5 : normalizedTarget >= 2 ? 2 : 1;

  return niceMultiplier * magnitude;
}

function createScaleBarState(view: SceneView) {
  const widthKilometers = getViewWidthKilometers(view);

  if (!Number.isFinite(widthKilometers) || !view.width) {
    return null;
  }

  const targetPixels = Math.min(170, Math.max(86, view.width * 0.22));
  const kilometersPerPixel = widthKilometers / view.width;
  const scaleKilometers = getNiceScaleBarKilometers(
    targetPixels * kilometersPerPixel,
  );

  if (!scaleKilometers) {
    return null;
  }

  const widthPixels = Math.max(48, scaleKilometers / kilometersPerPixel);
  const label =
    scaleKilometers >= 1
      ? `${scaleKilometers.toLocaleString(undefined, {
          maximumFractionDigits: scaleKilometers >= 10 ? 0 : 1,
        })} km`
      : `${Math.round(scaleKilometers * 1000).toLocaleString()} m`;

  return {
    label,
    widthPixels,
  };
}

function formatDateTimeLocalInput(value?: string | null) {
  if (!value) {
    return '';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  const offsetDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60_000,
  );

  return offsetDate.toISOString().slice(0, 16);
}

function localDateTimeInputToIso(value: string) {
  if (!value) {
    return '';
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function createActivityMetadata(item?: StravaImportItem): ActivityMetadata {
  const isActivity = Boolean(item && 'start_date' in item);
  const activity = isActivity ? (item as StravaActivity) : null;
  const route = !isActivity ? (item as StravaRoute | undefined) : null;

  return {
    startedAt: formatDateTimeLocalInput(
      activity?.start_date ?? route?.created_at,
    ),
    trailName: '',
    pfpType: 'Voyager',
    textDescription: '',
    activityType: 'Walk',
    applyExtraCredit: false,
  };
}

function prepareActivityMetadata(metadata: ActivityMetadata): ActivityMetadata {
  return {
    ...metadata,
    startedAt: localDateTimeInputToIso(metadata.startedAt),
  };
}

async function getFunctionErrorMessage(
  error: unknown,
  fallbackMessage: string,
) {
  const context =
    typeof error === 'object' && error !== null && 'context' in error
      ? (error as { context?: Response }).context
      : null;

  if (context) {
    try {
      const body = await context.clone().json();
      const message = body?.error ?? body?.message;

      if (typeof message === 'string' && message.trim()) {
        return message;
      }
    } catch {
      try {
        const text = await context.clone().text();

        if (text.trim()) {
          return text;
        }
      } catch {
        // Fall through to the generic error below.
      }
    }
  }

  return error instanceof Error &&
    error.message !== 'Edge Function returned a non-2xx status code'
    ? error.message
    : fallbackMessage;
}

function extractStravaRouteId(value: string) {
  const trimmedValue = value.trim();

  if (!trimmedValue) {
    return '';
  }

  const routeIdMatch = trimmedValue.match(/(?:^|\/routes\/)(\d+)(?:[/?#]|$)/);

  return routeIdMatch?.[1] ?? trimmedValue;
}

function createActivityImageInput(): ActivityImageInput {
  return {
    id: crypto.randomUUID(),
    name: '',
    caption: '',
    file: null,
  };
}

function formatKilometers(value: number | string | null) {
  if (value === null || value === '') {
    return null;
  }

  const numberValue = typeof value === 'string' ? Number(value) : value;

  if (!Number.isFinite(numberValue)) {
    return null;
  }

  return `${numberValue.toLocaleString(undefined, {
    maximumFractionDigits: 2,
  })} km`;
}

function formatCoordinate(
  value: number,
  directionA: string,
  directionB: string,
) {
  const direction = value >= 0 ? directionA : directionB;

  return `${Math.abs(value).toFixed(5)}° ${direction}`;
}

function formatLatLon(position: LatLon) {
  return `${formatCoordinate(position.latitude, 'N', 'S')} / ${formatCoordinate(
    position.longitude,
    'E',
    'W',
  )}`;
}

function formatPercent(value: number) {
  return `${value.toLocaleString(undefined, {
    maximumFractionDigits: 2,
  })}%`;
}

function getGreatCircleDistanceKilometers(from: LatLon, to: LatLon) {
  const fromVector = toVector(from);
  const toPointVector = toVector(to);
  const clampedDot = Math.min(1, Math.max(-1, dot(fromVector, toPointVector)));
  const earthRadiusKilometers = earthCircumferenceKilometers / (2 * Math.PI);

  return Math.acos(clampedDot) * earthRadiusKilometers;
}

function getBearingDegrees(from: LatLon, to: LatLon) {
  const fromLatitude = degreesToRadians(from.latitude);
  const toLatitude = degreesToRadians(to.latitude);
  const longitudeDelta = degreesToRadians(to.longitude - from.longitude);
  const y = Math.sin(longitudeDelta) * Math.cos(toLatitude);
  const x =
    Math.cos(fromLatitude) * Math.sin(toLatitude) -
    Math.sin(fromLatitude) * Math.cos(toLatitude) * Math.cos(longitudeDelta);

  return (radiansToDegrees(Math.atan2(y, x)) + 360) % 360;
}

function getCompassDirection(from: LatLon, to: LatLon) {
  const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const index =
    Math.round(getBearingDegrees(from, to) / 45) % directions.length;

  return directions[index];
}

function cleanCountryName(value: string) {
  return value
    .replace(/^Kingdom of\s+/i, '')
    .replace(/^Republic of\s+/i, '')
    .replace(/^The\s+/i, '')
    .replace(/\s+Republic$/i, '')
    .replace(/\s+Kingdom$/i, '')
    .trim();
}

function formatNearbyPlaceLabel(
  searchPosition: LatLon,
  placePosition: LatLon,
  city: string,
  country: string,
) {
  const distanceKilometers = getGreatCircleDistanceKilometers(
    searchPosition,
    placePosition,
  );
  const distanceLabel = formatKilometers(distanceKilometers) ?? '0 km';
  const direction = getCompassDirection(placePosition, searchPosition);

  return `${distanceLabel} ${direction} of ${city}, ${cleanCountryName(country)}`;
}

function getCandidatePlace(
  position: LatLon,
  candidate: ArcgisAddressCandidate,
) {
  const attributes = candidate.attributes;
  const country = attributes?.CntryName || attributes?.CountryCode;
  const placeName =
    attributes?.PlaceName || attributes?.City || candidate.address;
  const longitude = candidate.location?.x;
  const latitude = candidate.location?.y;

  if (
    !placeName ||
    !country ||
    cleanCountryName(placeName) === cleanCountryName(country) ||
    typeof longitude !== 'number' ||
    typeof latitude !== 'number' ||
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude)
  ) {
    return null;
  }

  const placePosition = {
    latitude,
    longitude,
  };

  return {
    distanceKilometers: getGreatCircleDistanceKilometers(
      position,
      placePosition,
    ),
    label: formatNearbyPlaceLabel(position, placePosition, placeName, country),
  };
}

function getWorldCityPlace(position: LatLon, feature: ArcgisWorldCityFeature) {
  const city = feature.attributes?.CITY_NAME;
  const country = feature.attributes?.CNTRY_NAME;
  const longitude = feature.geometry?.x;
  const latitude = feature.geometry?.y;

  if (
    !city ||
    !country ||
    typeof longitude !== 'number' ||
    typeof latitude !== 'number' ||
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude)
  ) {
    return null;
  }

  const placePosition = {
    latitude,
    longitude,
  };

  return {
    distanceKilometers: getGreatCircleDistanceKilometers(
      position,
      placePosition,
    ),
    label: formatNearbyPlaceLabel(position, placePosition, city, country),
  };
}

function getLongitudeRanges(centerLongitude: number, radiusDegrees: number) {
  if (radiusDegrees >= 180) {
    return [[-180, 180]];
  }

  const minimumLongitude = centerLongitude - radiusDegrees;
  const maximumLongitude = centerLongitude + radiusDegrees;

  if (minimumLongitude < -180) {
    return [
      [minimumLongitude + 360, 180],
      [-180, maximumLongitude],
    ];
  }

  if (maximumLongitude > 180) {
    return [
      [minimumLongitude, 180],
      [-180, maximumLongitude - 360],
    ];
  }

  return [[minimumLongitude, maximumLongitude]];
}

async function queryWorldCityCandidates(
  position: LatLon,
  radiusKilometers: number,
  signal: AbortSignal,
) {
  const latitudeRadiusDegrees = Math.min(90, radiusKilometers / 111.32);
  const latitudeCosine = Math.cos(degreesToRadians(position.latitude));
  const longitudeRadiusDegrees =
    Math.abs(latitudeCosine) < 0.08
      ? 180
      : Math.min(180, radiusKilometers / (111.32 * Math.abs(latitudeCosine)));
  const minimumLatitude = Math.max(
    -90,
    position.latitude - latitudeRadiusDegrees,
  );
  const maximumLatitude = Math.min(
    90,
    position.latitude + latitudeRadiusDegrees,
  );
  const longitudeRanges = getLongitudeRanges(
    position.longitude,
    longitudeRadiusDegrees,
  );
  const features = await Promise.all(
    longitudeRanges.map(async ([minimumLongitude, maximumLongitude]) => {
      const params = new URLSearchParams({
        f: 'json',
        geometry: [
          minimumLongitude,
          minimumLatitude,
          maximumLongitude,
          maximumLatitude,
        ].join(','),
        geometryType: 'esriGeometryEnvelope',
        inSR: '4326',
        outFields: 'CITY_NAME,CNTRY_NAME,POP',
        outSR: '4326',
        resultRecordCount: '2000',
        returnGeometry: 'true',
        spatialRel: 'esriSpatialRelIntersects',
        where: '1=1',
      });
      const response = await fetch(
        `${arcgisWorldCitiesLayerUrl}/query?${params.toString()}`,
        { signal },
      );

      if (!response.ok) {
        throw new Error('Could not lookup world cities.');
      }

      const data = (await response.json()) as ArcgisWorldCitiesResponse;

      if (data.error) {
        throw new Error(data.error.message ?? 'Could not lookup world cities.');
      }

      return data.features ?? [];
    }),
  );

  return features.flat();
}

async function lookupNearbyCity(position: LatLon, signal: AbortSignal) {
  const params = new URLSearchParams({
    f: 'json',
    category: 'City',
    langCode: 'en',
    location: `${position.longitude},${position.latitude}`,
    maxLocations: '12',
    outFields: 'PlaceName,City,Region,CntryName,CountryCode',
  });
  const response = await fetch(
    `${arcgisWorldGeocodeServiceUrl}/findAddressCandidates?${params.toString()}`,
    { signal },
  );

  if (!response.ok) {
    throw new Error('Could not lookup nearby place.');
  }

  const data = (await response.json()) as ArcgisAddressCandidatesResponse;

  if (data.error) {
    throw new Error(data.error.message ?? 'Could not lookup nearby place.');
  }

  const candidatePlaces = (data.candidates ?? [])
    .map((candidate) => getCandidatePlace(position, candidate))
    .filter((place): place is { distanceKilometers: number; label: string } =>
      Boolean(place),
    )
    .sort((left, right) => left.distanceKilometers - right.distanceKilometers);

  if (!candidatePlaces.length) {
    throw new Error('Could not lookup nearby city.');
  }

  return candidatePlaces[0].label;
}

async function lookupNearestWorldCity(position: LatLon, signal: AbortSignal) {
  const searchRadiiKilometers = [
    100,
    250,
    500,
    1000,
    2000,
    4000,
    8000,
    12000,
    halfJourneyKilometers,
  ];

  for (const radiusKilometers of searchRadiiKilometers) {
    const candidatePlaces = (
      await queryWorldCityCandidates(position, radiusKilometers, signal)
    )
      .map((feature) => getWorldCityPlace(position, feature))
      .filter((place): place is { distanceKilometers: number; label: string } =>
        Boolean(place),
      )
      .sort(
        (left, right) => left.distanceKilometers - right.distanceKilometers,
      );

    if (candidatePlaces.length) {
      return candidatePlaces[0].label;
    }
  }

  throw new Error('Could not lookup nearest world city.');
}

async function reverseLookupNearbyPlace(position: LatLon, signal: AbortSignal) {
  const params = new URLSearchParams({
    f: 'json',
    langCode: 'en',
    location: `${position.longitude},${position.latitude}`,
    outSR: '4326',
  });
  const response = await fetch(
    `${arcgisWorldGeocodeServiceUrl}/reverseGeocode?${params.toString()}`,
    { signal },
  );

  if (!response.ok) {
    throw new Error('Could not lookup nearby place.');
  }

  const data = (await response.json()) as ArcgisReverseGeocodeResponse;

  if (data.error) {
    throw new Error(data.error.message ?? 'Could not lookup nearby place.');
  }

  const address = data.address;
  const location = data.location;
  const city =
    address?.City ||
    address?.Subregion ||
    address?.Region ||
    address?.Match_addr;
  const country = address?.CntryName || address?.CountryCode;
  const longitude = location?.x;
  const latitude = location?.y;

  if (
    !city ||
    !country ||
    typeof longitude !== 'number' ||
    typeof latitude !== 'number' ||
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude)
  ) {
    throw new Error('Could not lookup nearby place.');
  }

  return formatNearbyPlaceLabel(
    position,
    {
      latitude,
      longitude,
    },
    city,
    country,
  );
}

async function lookupNearbyPlace(position: LatLon, signal: AbortSignal) {
  try {
    return await lookupNearbyCity(position, signal);
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
  }

  try {
    return await reverseLookupNearbyPlace(position, signal);
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }

    return lookupNearestWorldCity(position, signal);
  }
}

function formatActivityDateTime(value: string | null) {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

const videoShortcodeOrYouTubeUrlPattern =
  /\{(Video|Image|ImageCarousel|ExternalImage)\s+([^{}]+)\}|https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\/[^\s<>"']+/gi;
const quotedAttributePattern = /(\w+)\s*=\s*["\u201c\u201d]([^"\u201c\u201d]*)["\u201c\u201d]/g;
const trailingUrlPunctuationPattern = /[),.;:!?]+$/;
const imageNamePattern = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const mobileMapControlMinX = 6;
const mobileMapControlMaxX = 94;
const mobileMapOpacityMin = 0.25;
const mobileMapOpacityMax = 1;
const mobileMapStoryPreset = {
  controlX: 32,
  height: 34,
  opacity: 0.46,
};
const mobileMapFocusPreset = {
  controlX: mobileMapControlMaxX,
  height: 70,
  opacity: mobileMapOpacityMax,
};

function parseYouTubeStartSeconds(startTime: string) {
  if (/^\d+$/.test(startTime)) {
    return startTime;
  }

  const hours = Number(startTime.match(/(\d+)h/)?.[1] ?? 0);
  const minutes = Number(startTime.match(/(\d+)m/)?.[1] ?? 0);
  const seconds = Number(startTime.match(/(\d+)s/)?.[1] ?? 0);
  const totalSeconds = hours * 3600 + minutes * 60 + seconds;

  return totalSeconds > 0 ? String(totalSeconds) : '';
}

function getYouTubeEmbedUrl(rawUrl: string) {
  try {
    const parsedUrl = new URL(rawUrl);
    const hostname = parsedUrl.hostname.replace(/^(www|m)\./, '');
    let videoId: string | null = null;

    if (hostname === 'youtu.be') {
      videoId = parsedUrl.pathname.split('/').filter(Boolean)[0] ?? null;
    }

    if (hostname === 'youtube.com') {
      if (parsedUrl.pathname === '/watch') {
        videoId = parsedUrl.searchParams.get('v');
      } else {
        const [, route, id] = parsedUrl.pathname.split('/');

        if (['embed', 'shorts', 'live'].includes(route)) {
          videoId = id ?? null;
        }
      }
    }

    if (!videoId) {
      return null;
    }

    const embedUrl = new URL(
      `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`,
    );
    const playlistId = parsedUrl.searchParams.get('list');
    const startTime =
      parsedUrl.searchParams.get('t') ?? parsedUrl.searchParams.get('start');

    if (playlistId) {
      embedUrl.searchParams.set('list', playlistId);
    }

    if (startTime) {
      const startSeconds = parseYouTubeStartSeconds(startTime);

      if (startSeconds) {
        embedUrl.searchParams.set('start', startSeconds);
      }
    }

    return embedUrl.toString();
  } catch {
    return null;
  }
}

function splitTrailingUrlPunctuation(url: string) {
  const punctuation = url.match(trailingUrlPunctuationPattern)?.[0] ?? '';

  return {
    url: punctuation ? url.slice(0, -punctuation.length) : url,
    punctuation,
  };
}

function parseQuotedAttributes(value: string) {
  const attributes: Record<string, string> = {};

  for (const match of value.matchAll(quotedAttributePattern)) {
    attributes[match[1]] = match[2];
  }

  return attributes;
}

function getImageFileExtension(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';

  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(extension)) {
    return extension === 'jpeg' ? 'jpg' : extension;
  }

  switch (file.type) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    default:
      return 'jpg';
  }
}

function getActivityImagePublicUrl(image: ProjectActivityImage) {
  if (!supabase) {
    return '';
  }

  return supabase.storage
    .from(image.storage_bucket)
    .getPublicUrl(image.storage_path).data.publicUrl;
}

function setBasemapLabelsVisible(map: Map, isVisible: boolean) {
  map.basemap?.referenceLayers?.forEach((layer) => {
    layer.visible = isVisible;
  });
}

async function playOpeningGlobeAnimation(view: SceneView, isCancelled: () => boolean) {
  if (isCancelled()) return;
  const finalCamera = new Camera({
    position: {
      longitude: -3.7,
      latitude: 39.8,
      z: 6500000,
    },
    heading: 0,
    tilt: 0,
  });

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    await view.goTo(finalCamera, { animate: false });
    return;
  }

  const cameraStops = [
    new Camera({
      position: {
        longitude: -58,
        latitude: 18,
        z: 23000000,
      },
      heading: 0,
      tilt: 0,
    }),
    new Camera({
      position: {
        longitude: -12,
        latitude: 33,
        z: 12500000,
      },
      heading: 0,
      tilt: 0,
    }),
    finalCamera,
  ];

  for (const camera of cameraStops) {
    if (isCancelled()) return;
    await view.goTo(camera, {
      duration: 4200,
      easing: 'ease-in-out',
    });
  }
}

type GlobeViewProps = {
  selectedActivityId: string | null;
  focusActivityId: string | null;
  focusActivityKey: number;
  focusProgressActivityId: string | null;
  focusProgressActivityKey: number;
  journeyProgress: JourneyProgressSummary;
  extraCredit: { earned: number; transferred: number };
  onMapActivitiesSelect: (activities: SelectedProjectActivity[], mode: ActivityPanelMode) => void;
  onGlobeReadyChange: (isReady: boolean) => void;
};

function GlobeView(props: GlobeViewProps & { activities: ProjectActivity[]; positions: ProgressPosition[] }) {
  const journeys = useMemo(() => [
    { name: 'Voyager', color: '#33c6ff', paths: createVoyagerRoutePath(), progressPaths: createVoyagerProgressPath(props.journeyProgress.Voyager) },
    { name: 'Far Point Trail', color: '#a6e031', paths: createFarPointTrailPath(), progressPaths: createFarPointProgressPath(props.journeyProgress['Far Point Trail']) },
  ], [props.journeyProgress]);
  return <ResilientMap onReadyChange={props.onGlobeReadyChange}
    render3D={(onUnavailable, onReady) => <GlobeSceneView {...props} onUnavailable={onUnavailable} onGlobeReadyChange={onReady} />}
    render2D={onReady => <RasterActivityMap {...props} journeys={journeys} onReady={onReady}
      onSelect={(activity, mode) => {
        const selected = props.activities.find(item => item.id === activity.id);
        if (selected) props.onMapActivitiesSelect([selected], mode);
      }} />}
  />;
}

function GlobeSceneView({
  selectedActivityId,
  focusActivityId,
  focusActivityKey,
  focusProgressActivityId,
  focusProgressActivityKey,
  journeyProgress,
  extraCredit,
  onGlobeReadyChange,
  onMapActivitiesSelect,
  onUnavailable,
}: GlobeViewProps & { onUnavailable: (reason: MapFailure) => void }) {
  const sceneNode = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<SceneView | null>(null);
  const openingAnimationCancelled = useRef(false);
  const importedActivityGraphics = useRef(
    new globalThis.Map<string, Graphic>(),
  );
  const progressActivityGraphics = useRef(
    new globalThis.Map<string, Graphic>(),
  );
  const extraCreditRef = useRef(extraCredit);
  const extraEarnedGraphic = useRef<Graphic | null>(null);
  const extraUsedGraphic = useRef<Graphic | null>(null);
  const journeyProgressRef = useRef(journeyProgress);
  const voyagerProgressGraphic = useRef<Graphic | null>(null);
  const farPointProgressGraphic = useRef<Graphic | null>(null);
  const focusedProgressLayerRef = useRef<GraphicsLayer | null>(null);
  const selectedActivityGraphic = useRef<Graphic | null>(null);
  const directionOverlayRef = useRef<ReturnType<typeof attachActivityDirectionOverlay> | null>(null);
  const selectedProgressGraphic = useRef<Graphic | null>(null);
  const [isGlobeReady, setIsGlobeReady] = useState(false);
  const [scaleBar, setScaleBar] = useState<{
    label: string;
    widthPixels: number;
  } | null>(null);
  const [overlapStatus, setOverlapStatus] = useState('');
  const [activityGraphicsRevision, setActivityGraphicsRevision] = useState(0);

  useEffect(() => {
    setOverlapStatus('');
    const view = viewRef.current;
    const activity = selectedActivityId
      ? importedActivityGraphics.current.get(selectedActivityId)?.attributes.activity as ProjectActivity | undefined
      : undefined;
    if (!isGlobeReady || !view || !supabase || !activity || activity.pfp_type !== 'Voyager' ||
      activity.distance_made_good === null || activity.corrected_distance === null ||
      Number(activity.distance_made_good) >= Number(activity.corrected_distance)) return;

    let cancelled = false;
    const layer = new GraphicsLayer({ title: 'Excluded Voyager overlap', listMode: 'hide',
      elevationInfo: { mode: 'on-the-ground' } });
    view.map?.add(layer);
    setOverlapStatus('Checking earlier activity overlap�');
    void supabase.rpc('pfp_voyager_overlap_preview', { activity_id: activity.id }).then(({ data, error }) => {
      if (cancelled) return;
      if (error || !data) {
        setOverlapStatus('Overlap preview unavailable.');
        return;
      }
      if (data.reason === 'sport') {
        setOverlapStatus('This activity type earns Extra Credit rather than direct journey credit.');
        return;
      }
      const geometry = data.geometry as { type: string; coordinates: number[][] | number[][][] } | null;
      if (geometry) {
        layer.add(new Graphic({
          geometry: { type: 'polyline', spatialReference: { wkid: 4326 },
            paths: geometry.type === 'LineString' ? [geometry.coordinates as number[][]] : geometry.coordinates as number[][][] },
          symbol: { type: 'simple-line', color: '#ff962f', width: 5, style: 'solid' },
        }));
      }
      const mismatch = data.calculatedKilometers !== null &&
        Math.abs(Number(data.calculatedKilometers) - Number(data.storedKilometers)) > 0.002;
      setOverlapStatus((geometry
        ? 'Orange: excluded overlap � within 15 m of earlier Voyager routes in the same direction and season; sections under 50 m keep credit.'
        : 'No earlier same-season overlap found.') + (mismatch
          ? ` Current calculation: ${formatKilometers(data.calculatedKilometers)}; saved: ${formatKilometers(data.storedKilometers)}.` : ''));
    });
    return () => {
      cancelled = true;
      view.map?.remove(layer);
      layer.destroy();
    };
  }, [selectedActivityId, isGlobeReady, activityGraphicsRevision]);

  const loadingLogoUrl = `${import.meta.env.BASE_URL}ProjectFarPointLoader.png`;

  useEffect(() => {
    const previousGraphic = selectedActivityGraphic.current;

    if (previousGraphic) {
      previousGraphic.symbol = createActivityLineSymbol(
        previousGraphic.attributes.activity as ProjectActivity,
      );
      selectedActivityGraphic.current = null;
    }

    directionOverlayRef.current?.refresh();

    if (!selectedActivityId) {
      return;
    }

    const nextGraphic =
      importedActivityGraphics.current.get(selectedActivityId);

    if (nextGraphic) {
      nextGraphic.symbol = createActivityLineSymbol(
        nextGraphic.attributes.activity as ProjectActivity,
        true,
      );
      selectedActivityGraphic.current = nextGraphic;
    }
  }, [selectedActivityId]);

  useEffect(() => {
    const previousProgressGraphic = selectedProgressGraphic.current;

    if (previousProgressGraphic) {
      previousProgressGraphic.symbol = createProgressMarkerSymbol(
        previousProgressGraphic.attributes.activity as ProjectActivity,
      );
      selectedProgressGraphic.current = null;
    }

    if (!selectedActivityId) {
      return;
    }

    const nextProgressGraphic =
      progressActivityGraphics.current.get(selectedActivityId);

    if (nextProgressGraphic) {
      nextProgressGraphic.symbol = createProgressMarkerSymbol(
        nextProgressGraphic.attributes.activity as ProjectActivity,
        true,
      );
      selectedProgressGraphic.current = nextProgressGraphic;
    }
  }, [selectedActivityId]);

  useEffect(() => {
    if (!focusActivityId || focusActivityKey === 0) {
      return;
    }

    // Cancel both the active opening flight and any opening stages still scheduled.
    openingAnimationCancelled.current = true;
    viewRef.current?.animation?.stop();

    const targetActivityId = focusActivityId;
    let retryCount = 0;
    let retryTimeout: number | null = null;

    function focusActivity() {
      const view = viewRef.current;
      const graphic = importedActivityGraphics.current.get(targetActivityId);
      const extent = graphic?.geometry?.extent;

      if (!view || !extent) {
        if (retryCount < 12) {
          retryCount += 1;
          retryTimeout = window.setTimeout(focusActivity, 250);
        }

        return;
      }

      focusedProgressLayerRef.current?.removeAll();
      view
        .goTo(extent.expand(1.35), {
          animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          duration: 3600,
          maxDuration: 5000,
          easing: 'ease-in-out',
        })
        .catch(() => {
          // The view may be interrupted by a user pan/zoom.
        });
    }

    focusActivity();

    return () => {
      if (retryTimeout) {
        window.clearTimeout(retryTimeout);
      }
    };
  }, [focusActivityId, focusActivityKey]);

  useEffect(() => {
    if (!focusProgressActivityId || focusProgressActivityKey === 0) {
      return;
    }

    openingAnimationCancelled.current = true;
    viewRef.current?.animation?.stop();

    const targetActivityId = focusProgressActivityId;
    let retryCount = 0;
    let retryTimeout: number | null = null;

    function focusProgressPosition() {
      const view = viewRef.current;
      const graphic = progressActivityGraphics.current.get(targetActivityId);
      const focusedProgressLayer = focusedProgressLayerRef.current;

      if (!view || !graphic?.geometry || !focusedProgressLayer) {
        if (retryCount < 12) {
          retryCount += 1;
          retryTimeout = window.setTimeout(focusProgressPosition, 250);
        }

        return;
      }

      const activity = graphic.attributes.activity as ProjectActivity;

      focusedProgressLayer.removeAll();
      focusedProgressLayer.add(
        new Graphic({
          geometry: graphic.geometry,
          symbol: createProgressMarkerSymbol(activity, true),
          attributes: {
            activityId: activity.id,
            activity,
            isFocusedProgressPosition: true,
          },
        }),
      );
      focusedProgressLayer.add(
        new Graphic({
          geometry: graphic.geometry,
          symbol: createProgressLabelSymbol(activity),
          attributes: {
            activityId: activity.id,
            activity,
            isFocusedProgressLabel: true,
          },
        }),
      );
      view
        .goTo(
          {
            target: graphic.geometry,
            scale: 18000000,
            tilt: 0,
          },
          {
            animate: true,
            duration: 1200,
          },
        )
        .catch(() => {
          // The view may be interrupted by a user pan/zoom.
        });
    }

    focusProgressPosition();

    return () => {
      if (retryTimeout) {
        window.clearTimeout(retryTimeout);
      }
    };
  }, [focusProgressActivityId, focusProgressActivityKey]);

  useEffect(() => {
    extraCreditRef.current = extraCredit;
    if (extraEarnedGraphic.current) extraEarnedGraphic.current.geometry = {
      type: 'polyline', paths: equatorPaths(extraCredit.transferred, extraCredit.earned), spatialReference: { wkid: 4326 },
    };
    if (extraUsedGraphic.current) extraUsedGraphic.current.geometry = {
      type: 'polyline', paths: equatorPaths(0, extraCredit.transferred), spatialReference: { wkid: 4326 },
    };
  }, [extraCredit]);

  useEffect(() => {
    journeyProgressRef.current = journeyProgress;

    if (voyagerProgressGraphic.current) {
      voyagerProgressGraphic.current.geometry = {
        type: 'polyline',
        paths: createVoyagerProgressPath(journeyProgress.Voyager),
        spatialReference: {
          wkid: 4326,
        },
      };
      voyagerProgressGraphic.current.attributes.distance =
        formatKilometers(journeyProgress.Voyager) ?? '0 km';
    }

    if (farPointProgressGraphic.current) {
      farPointProgressGraphic.current.geometry = {
        type: 'polyline',
        paths: createFarPointProgressPath(journeyProgress['Far Point Trail']),
        spatialReference: {
          wkid: 4326,
        },
      };
      farPointProgressGraphic.current.attributes.distance =
        formatKilometers(journeyProgress['Far Point Trail']) ?? '0 km';
    }
  }, [journeyProgress]);

  useEffect(() => {
    if (!sceneNode.current) {
      return;
    }

    openingAnimationCancelled.current = false;
    setIsGlobeReady(false);
    onGlobeReadyChange(false);
    let isDestroyed = false;
    let importedActivitiesLayer: GraphicsLayer | null = null;
    let directionOverlay: ReturnType<typeof attachActivityDirectionOverlay> | undefined;
    const projectActivities = new globalThis.Map<string, ProjectActivity>();

    const map = new Map({
      basemap: 'hybrid',
      ground: 'world-elevation',
    });
    const teAraroaTrailLayer = new GeoJSONLayer({
      title: 'Te Araroa Trail 2026–27',
      url: `${import.meta.env.BASE_URL}TeAraroaTrail_2026_27.geojson`,
      copyright: 'Te Araroa Trust, 2026 — Creative Commons 4.0 New Zealand',
      popupEnabled: false,
      elevationInfo: {
        mode: 'on-the-ground',
      },
      renderer: {
        type: 'simple',
        symbol: {
          type: 'simple-line',
          color: [220, 204, 128, 0.95],
          width: '3px',
        },
      },
    });
    map.add(teAraroaTrailLayer);
    const farPointTrailUrls: string[] = [];
    // Bound concurrency as the catalogue grows beyond 100 GPX segments.
    void (async () => {
      const trails = await listFarPointTrails();
      for (
        let offset = 0;
        offset < trails.length && !isDestroyed;
        offset += 4
      ) {
        await Promise.all(
          trails.slice(offset, offset + 4).map(async (trail) => {
            try {
              const geometry = await loadTrailGeometry(trail);
              if (isDestroyed) return;
              const url = URL.createObjectURL(
                new Blob([JSON.stringify(geometry.geojson)], {
                  type: 'application/geo+json',
                }),
              );
              farPointTrailUrls.push(url);
              map.add(
                new GeoJSONLayer({
                  title: trail.name,
                  url,
                  copyright: `${geometry.attribution} — ${geometry.license}`,
                  popupEnabled: false,
                  elevationInfo: { mode: 'on-the-ground' },
                  renderer: {
                    type: 'simple',
                    symbol: {
                      type: 'simple-line',
                      color: [220, 204, 128, 0.95],
                      width: '3px',
                    },
                  },
                }),
                1,
              );
            } catch (error) {
              if (!isDestroyed)
                console.error(`Could not display ${trail.code}`, error);
            }
          }),
        );
      }
    })().catch((error: unknown) => {
      if (!isDestroyed)
        console.error('Could not load Far Point Trail catalogue', error);
    });
    const voyagerRouteLayer = new GraphicsLayer({
      title: 'Project Far Point routes',
      elevationInfo: {
        mode: 'on-the-ground',
      },
    });
    const progressMarkerLayer = new GraphicsLayer({
      title: 'Progress positions',
      visible: false,
      elevationInfo: {
        mode: 'on-the-ground',
      },
    });
    const progressLabelLayer = new GraphicsLayer({
      title: 'Progress position labels',
      visible: false,
      elevationInfo: {
        mode: 'on-the-ground',
      },
    });
    const focusedProgressLayer = new GraphicsLayer({
      title: 'Focused progress position',
      elevationInfo: {
        mode: 'on-the-ground',
      },
    });
    focusedProgressLayerRef.current = focusedProgressLayer;
    const voyagerRoute = new Graphic({
      geometry: {
        type: 'polyline',
        paths: createVoyagerRoutePath(),
        spatialReference: {
          wkid: 4326,
        },
      },
      symbol: {
        type: 'simple-line',
        color: [51, 198, 255, 0.4],
        width: guideRouteWidth,
      },
      attributes: {
        name: 'Voyager',
        start: `${voyagerStart.latitude}, ${voyagerStart.longitude}`,
        end: `${voyagerAntipode.latitude}, ${voyagerAntipode.longitude}`,
        via: `${voyagerWaypoint.latitude}, ${voyagerWaypoint.longitude}`,
      },
    });
    const farPointTrail = new Graphic({
      geometry: {
        type: 'polyline',
        paths: createFarPointTrailPath(),
        spatialReference: {
          wkid: 4326,
        },
      },
      symbol: {
        type: 'simple-line',
        color: [166, 224, 49, 0.4],
        width: guideRouteWidth,
      },
      attributes: {
        name: 'Far Point Trail',
        start: `${voyagerStart.latitude}, ${voyagerStart.longitude}`,
        end: `${voyagerAntipode.latitude}, ${voyagerAntipode.longitude}`,
        via: `${farPointTrailWaypoint.latitude}, ${farPointTrailWaypoint.longitude}`,
      },
    });
    const currentJourneyProgress = journeyProgressRef.current;
    const voyagerProgress = new Graphic({
      geometry: {
        type: 'polyline',
        paths: createVoyagerProgressPath(currentJourneyProgress.Voyager),
        spatialReference: {
          wkid: 4326,
        },
      },
      symbol: {
        type: 'simple-line',
        color: [51, 198, 255, 1],
        width: 7,
      },
      attributes: {
        name: 'Voyager progress',
        distance: formatKilometers(currentJourneyProgress.Voyager) ?? '0 km',
      },
    });
    const farPointProgress = new Graphic({
      geometry: {
        type: 'polyline',
        paths: createFarPointProgressPath(
          currentJourneyProgress['Far Point Trail'],
        ),
        spatialReference: {
          wkid: 4326,
        },
      },
      symbol: {
        type: 'simple-line',
        color: [166, 224, 49, 1],
        width: 7,
      },
      attributes: {
        name: 'Far Point Trail progress',
        distance:
          formatKilometers(currentJourneyProgress['Far Point Trail']) ?? '0 km',
      },
    });
    voyagerProgressGraphic.current = voyagerProgress;
    farPointProgressGraphic.current = farPointProgress;
    const cathedralMarker = new Graphic({
      geometry: {
        type: 'point',
        longitude: voyagerAntipode.longitude,
        latitude: voyagerAntipode.latitude,
        spatialReference: {
          wkid: 4326,
        },
      },
      symbol: {
        type: 'simple-marker',
        style: 'diamond',
        color: [248, 246, 239, 0.96],
        size: 14,
        outline: {
          color: [79, 180, 255, 0.96],
          width: 2.5,
        },
      },
      attributes: {
        name: 'St. James Cathedral',
      },
    });
    const cathedralLabel = new Graphic({
      geometry: {
        type: 'point',
        longitude: voyagerAntipode.longitude,
        latitude: voyagerAntipode.latitude,
        spatialReference: {
          wkid: 4326,
        },
      },
      symbol: {
        type: 'text',
        text: 'Camino De Santiago',
        color: [255, 253, 247, 1],
        haloColor: [2, 6, 17, 0.92],
        haloSize: 1.5,
        font: {
          family: 'Inter, Arial, sans-serif',
          size: 12,
          weight: 'bold',
        },
        yoffset: 18,
      },
      attributes: {
        name: 'Camino De Santiago label',
      },
    });
    const teAraroaLabel = new Graphic({
      geometry: {
        type: 'point',
        longitude: voyagerStart.longitude,
        latitude: voyagerStart.latitude,
        spatialReference: {
          wkid: 4326,
        },
      },
      symbol: {
        type: 'text',
        text: 'Te Araroa Trail',
        color: [255, 253, 247, 1],
        haloColor: [2, 6, 17, 0.92],
        haloSize: 1.5,
        font: {
          family: 'Inter, Arial, sans-serif',
          size: 12,
          weight: 'bold',
        },
        yoffset: 18,
      },
      attributes: {
        name: 'Te Araroa Trail label',
      },
    });
    const calgaryMarker = new Graphic({
      geometry: {
        type: 'point',
        longitude: calgary.longitude,
        latitude: calgary.latitude,
        spatialReference: {
          wkid: 4326,
        },
      },
      symbol: {
        type: 'simple-marker',
        style: 'diamond',
        color: [248, 246, 239, 0.96],
        size: 14,
        outline: {
          color: [79, 180, 255, 0.96],
          width: 2.5,
        },
      },
      attributes: {
        name: 'Calgary',
      },
    });
    const calgaryLabel = new Graphic({
      geometry: {
        type: 'point',
        longitude: calgary.longitude,
        latitude: calgary.latitude,
        spatialReference: {
          wkid: 4326,
        },
      },
      symbol: {
        type: 'text',
        text: 'Calgary',
        color: [255, 253, 247, 1],
        haloColor: [2, 6, 17, 0.92],
        haloSize: 1.5,
        font: {
          family: 'Inter, Arial, sans-serif',
          size: 12,
          weight: 'bold',
        },
        yoffset: 18,
      },
      attributes: {
        name: 'Calgary, Alberta label',
      },
    });

    voyagerRouteLayer.add(voyagerRoute);
    voyagerRouteLayer.add(farPointTrail);
    voyagerRouteLayer.add(voyagerProgress);
    voyagerRouteLayer.add(farPointProgress);
    voyagerRouteLayer.add(cathedralMarker);
    voyagerRouteLayer.add(cathedralLabel);
    voyagerRouteLayer.add(teAraroaLabel);
    voyagerRouteLayer.add(calgaryMarker);
    voyagerRouteLayer.add(calgaryLabel);
    const equatorLayer = new GraphicsLayer({ title: 'Extra Credit · Equator', elevationInfo: { mode: 'on-the-ground' } });
    const equatorGuide = new Graphic({
      geometry: { type: 'polyline', paths: equatorPaths(0, equatorKilometers), spatialReference: { wkid: 4326 } },
      symbol: { type: 'simple-line', color: [246, 183, 80, 0.16], width: 1.5, style: 'dash' },
    });
    const earnedEquator = new Graphic({
      geometry: { type: 'polyline', paths: equatorPaths(extraCreditRef.current.transferred, extraCreditRef.current.earned), spatialReference: { wkid: 4326 } },
      symbol: { type: 'simple-line', color: extraCreditColor, width: 6 },
    });
    const usedEquator = new Graphic({
      geometry: { type: 'polyline', paths: equatorPaths(0, extraCreditRef.current.transferred), spatialReference: { wkid: 4326 } },
      symbol: { type: 'simple-line', color: [141, 105, 64, 0.9], width: 5 },
    });
    extraEarnedGraphic.current = earnedEquator;
    extraUsedGraphic.current = usedEquator;
    equatorLayer.addMany([equatorGuide, usedEquator, earnedEquator]);
    map.add(equatorLayer);
    map.add(voyagerRouteLayer);
    const farPointStartLandmark = new GraphicsLayer({
      title: 'Far Point Trail start',
      minScale: 40_000_000,
      elevationInfo: { mode: 'on-the-ground' },
    });
    const farPointFinishLandmark = new GraphicsLayer({
      title: 'Far Point Trail finish',
      minScale: 40_000_000,
      elevationInfo: { mode: 'on-the-ground' },
    });
    const farPointLandmarks = new GraphicsLayer({
      title: 'Far Point Trail regional landmarks',
      minScale: 5_000_000,
      elevationInfo: { mode: 'on-the-ground' },
    });
    const startFlagSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 36"><path d="M16 34V3" stroke="#020611" stroke-width="5" stroke-linecap="round"/><path d="M16 34V3" stroke="#d7e4bc" stroke-width="2" stroke-linecap="round"/><path d="M17 3h13l-4 6 4 6H17Z" fill="#8fbc3b" stroke="#24340d" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    const finishFlagSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 36"><path d="M16 34V3" stroke="#020611" stroke-width="5" stroke-linecap="round"/><path d="M16 34V3" stroke="#d7e4bc" stroke-width="2" stroke-linecap="round"/><path d="M17 3H31V15H17Z" fill="#fff"/><path d="M17 3h3.5v4H17ZM24 3h3.5v4H24ZM20.5 7H24v4h-3.5ZM27.5 7H31v4h-3.5ZM17 11h3.5v4H17ZM24 11h3.5v4H24Z" fill="#020611"/><path d="M17 3H31V15H17Z" fill="none" stroke="#020611" stroke-width="1"/></svg>';
    const trailLandmarks = [
      {
        name: 'Far Point Trail',
        longitude: -113.90596000000001,
        latitude: 48.999,
        flag: 'start',
      },
      {
        name: 'Far Point Trail finish',
        label: 'Finish\nMt. Whitney',
        // USGS GNIS Mount Whitney summit (feature 269051).
        longitude: -118.292422,
        latitude: 36.57857,
        flag: 'finish',
      },
      {
        name: 'Great Divide Trail',
        longitude: -116.48957000000001,
        latitude: 51.395030000000006,
      },
      {
        name: 'Upper Columbia River',
        longitude: -119.17413,
        latitude: 52.78248000000001,
      },
      {
        name: 'Trans Canada Trail',
        longitude: -118.68026,
        latitude: 49.09619000000001,
      },
      {
        name: 'Pacific Northwest Trail',
        longitude: -119.43703000000001,
        latitude: 48.93676000000001,
      },
      {
        name: 'Continental Divide Trail Montana/Idaho',
        label: 'Continental Divide Trail\nMontana/Idaho',
        longitude: -112.89287000000002,
        latitude: 47.50564000000001,
      },
      {
        name: 'Continental Divide Trail Wyoming',
        label: 'Continental Divide Trail\nWyoming',
        longitude: -110.06837000000002,
        latitude: 43.754960000000004,
      },
      {
        name: 'Continental Divide Trail Colorado',
        label: 'Continental Divide Trail\nColorado',
        longitude: -106.04263,
        latitude: 39.539280000000005,
      },
      {
        name: 'Continental Divide Trail New Mexico',
        label: 'Continental Divide Trail\nNew Mexico',
        longitude: -108.14143992505149,
        latitude: 34.302856733596315,
      },
      {
        name: 'Arizona Trail',
        longitude: -111.44056,
        latitude: 34.37053,
      },
      {
        name: 'Colorado River',
        longitude: -113.92269330099536,
        latitude: 36.098443338974654,
      },
      {
        name: 'Pacific Crest Trail California',
        label: 'Pacific Crest Trail\nCalifornia',
        longitude: -120.03997000000001,
        latitude: 38.82302,
      },
      {
        name: 'Pacific Crest Trail Oregon',
        label: 'Pacific Crest Trail\nOregon',
        longitude: -122.15312000000002,
        latitude: 42.907140000000005,
      },
    ];
    for (const landmark of trailLandmarks) {
      const landmarkLayer = landmark.flag === 'finish'
        ? farPointFinishLandmark
        : landmark.flag === 'start' ? farPointStartLandmark : farPointLandmarks;
      const geometry = {
        type: 'point' as const,
        longitude: landmark.longitude,
        latitude: landmark.latitude,
        spatialReference: { wkid: 4326 },
      };
      landmarkLayer.add(
        new Graphic({
          geometry,
          symbol: landmark.flag
            ? {
                type: 'picture-marker',
                url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(landmark.flag === 'finish' ? finishFlagSvg : startFlagSvg)}`,
                width: 28,
                height: 32,
                yoffset: 16,
              }
            : {
                type: 'simple-marker',
                style: 'circle',
                size: 6,
                color: [202, 188, 120, 1],
                outline: { color: [2, 6, 17, 0.9], width: 1 },
              },
          attributes: { name: landmark.name },
        }),
      );
      landmarkLayer.add(
        new Graphic({
          geometry,
          symbol: {
            type: 'text',
            text: landmark.label ?? landmark.name,
            color: [230, 223, 188, 1],
            haloColor: [2, 6, 17, 0.92],
            haloSize: 1.5,
            font: {
              family: 'Inter, Arial, sans-serif',
              size: 12,
              weight: 'bold',
            },
            yoffset: landmark.flag ? 38 : 14,
          },
          attributes: { name: `${landmark.name} label` },
        }),
      );
    }
    map.add(farPointStartLandmark);
    map.add(farPointFinishLandmark);
    map.add(farPointLandmarks);
    map.add(progressMarkerLayer);
    map.add(progressLabelLayer);
    map.add(focusedProgressLayer);

    function rebuildProgressGraphics() {
      progressMarkerLayer.removeAll();
      progressLabelLayer.removeAll();
      progressActivityGraphics.current.clear();

      createProgressPositions(Array.from(projectActivities.values())).forEach(
        ({ activity, progressKilometers, position }) => {
          const geometry = {
            type: 'point',
            longitude: position.longitude,
            latitude: position.latitude,
            spatialReference: {
              wkid: 4326,
            },
          } as const;
          const isSelected = activity.id === selectedActivityId;
          const markerGraphic = new Graphic({
            geometry,
            symbol: createProgressMarkerSymbol(activity, isSelected),
            attributes: {
              activityId: activity.id,
              name: activity.name,
              progressKilometers,
              activity,
              isProgressPosition: true,
            },
          });
          const labelGraphic = new Graphic({
            geometry,
            symbol: createProgressLabelSymbol(activity),
            attributes: {
              activityId: activity.id,
              name: activity.name,
              progressKilometers,
              activity,
              isProgressLabel: true,
            },
          });

          progressActivityGraphics.current.set(activity.id, markerGraphic);
          progressMarkerLayer.add(markerGraphic);
          progressLabelLayer.add(labelGraphic);

          if (isSelected) {
            selectedProgressGraphic.current = markerGraphic;
          }
        },
      );
    }

    function updateProgressLayerVisibility() {
      const view = viewRef.current;

      if (!view) {
        return;
      }

      const widthKilometers = getViewWidthKilometers(view);
      progressMarkerLayer.visible =
        widthKilometers <= progressMarkersVisibleWidthKilometers;
      progressLabelLayer.visible =
        widthKilometers <= progressLabelsVisibleWidthKilometers;
      setScaleBar(createScaleBarState(view));
    }

    function addProjectActivityGraphic(projectActivity: ProjectActivity) {
      const paths = createActivityPaths(projectActivity);

      if (!paths.length) {
        return null;
      }

      if (!importedActivitiesLayer) {
        importedActivitiesLayer = new GraphicsLayer({
          title: 'Imported activities',
          elevationInfo: {
            mode: 'on-the-ground',
          },
        });
        map.add(importedActivitiesLayer);
      }

      const activityGraphic = new Graphic({
        geometry: {
          type: 'polyline',
          paths,
          spatialReference: {
            wkid: 4326,
          },
        },
        symbol: createActivityLineSymbol(projectActivity),
        attributes: {
          activityId: projectActivity.id,
          name: projectActivity.name,
          sport_type: projectActivity.sport_type,
          activity: projectActivity,
        },
      });

      importedActivityGraphics.current.set(projectActivity.id, activityGraphic);
      importedActivitiesLayer.add(activityGraphic);
      projectActivities.set(projectActivity.id, projectActivity);
      directionOverlay?.refresh();

      return activityGraphic;
    }

    if (supabase) {
      async function loadProjectActivityGraphics() {
        if (!supabase) {
          return;
        }

        const projectActivityResult = await supabase
          .from('project_activities')
          .select(projectActivitySelectColumns)
          .or(
            'geometry_simplified_medium.not.is.null,geometry_geojson.not.is.null',
          );
        let data = projectActivityResult.data as ProjectActivity[] | null;
        let error: unknown = projectActivityResult.error;

        if (isMissingProgressStoryColumnError(error)) {
          const fallbackResult = await supabase
            .from('project_activities')
            .select(projectActivityBaseSelectColumns)
            .or(
              'geometry_simplified_medium.not.is.null,geometry_geojson.not.is.null',
            );

          data = fallbackResult.data as ProjectActivity[] | null;
          error = fallbackResult.error;
        }

        if (isDestroyed || error || !data?.length) {
          return;
        }

        importedActivitiesLayer = new GraphicsLayer({
          title: 'Imported activities',
          elevationInfo: {
            mode: 'on-the-ground',
          },
        });

        data.forEach((activity) =>
          addProjectActivityGraphic(activity as ProjectActivity),
        );

        map.add(importedActivitiesLayer);
        setActivityGraphicsRevision(revision => revision + 1);
        rebuildProgressGraphics();
        updateProgressLayerVisibility();
      }

      loadProjectActivityGraphics();
    }

    let view: SceneView;
    try {
      view = new SceneView({
        container: sceneNode.current,
        map,
        viewingMode: 'global',
        camera: {
          position: {
            longitude: -113.95,
            latitude: 51.05,
            z: 28000000,
          },
          heading: 0,
          tilt: 0,
        },
        environment: {
          background: {
            type: 'color',
            color: [2, 6, 17, 1],
          },
          starsEnabled: true,
          atmosphereEnabled: true,
        },
        ui: {
          components: ['compass'],
        },
      });
    } catch {
      isDestroyed = true;
      map.destroy(); onUnavailable('graphics'); return;
    }
    viewRef.current = view;
    const fatalErrorHandle = view.watch('fatalError', error => {
      if (error && !isDestroyed) onUnavailable('graphics');
    });
    if (view.fatalError) onUnavailable('graphics');
    directionOverlay = attachActivityDirectionOverlay(
      view, sceneNode.current.parentElement!,
      () => selectedActivityGraphic.current,
    );
    directionOverlayRef.current = directionOverlay;
    setBasemapLabelsVisible(map, true);
    const progressVisibilityHandle = view.watch(
      'extent',
      updateProgressLayerVisibility,
    );
    const imageryLayerHandles: ResourceHandle[] = [];
    let openingAnimationTimeout: number | null = null;
    let initialImageryStableTimeout: number | null = null;
    let initialImageryFallbackTimeout: number | null = null;
    let hasStartedOpeningAnimation = false;
    const startOpeningAnimation = () => {
      if (isDestroyed || openingAnimationCancelled.current || hasStartedOpeningAnimation) {
        return;
      }

      hasStartedOpeningAnimation = true;
      setIsGlobeReady(true);
      onGlobeReadyChange(true);

      openingAnimationTimeout = window.setTimeout(() => {
        if (isDestroyed || openingAnimationCancelled.current) {
          return;
        }

        playOpeningGlobeAnimation(view, () => isDestroyed || openingAnimationCancelled.current).catch(() => {
          // The animation may be interrupted if the user navigates away or moves the globe.
        });
      }, 280);
    };
    const waitForInitialImagery = async () => {
      const basemapLayers = [
        ...(map.basemap?.baseLayers?.toArray() ?? []),
        ...(map.basemap?.referenceLayers?.toArray() ?? []),
      ];

      if (basemapLayers.length === 0) {
        onUnavailable('loading');
        return;
      }

      const layerViews = (
        await Promise.all(
          basemapLayers.map((layer) =>
            view.whenLayerView(layer).catch(() => null),
          ),
        )
      ).filter((layerView): layerView is LayerView => Boolean(layerView));

      if (isDestroyed) return;
      if (layerViews.length === 0 || map.basemap?.baseLayers.some(layer => Boolean(layer.loadError))) {
        onUnavailable('loading');
        return;
      }

      const areInitialLayersReady = () =>
        layerViews.every((layerView) => !layerView.updating);
      const scheduleOpeningAfterStableImagery = () => {
        if (initialImageryStableTimeout) {
          window.clearTimeout(initialImageryStableTimeout);
        }

        initialImageryStableTimeout = window.setTimeout(
          startOpeningAnimation,
          2200,
        );
      };

      layerViews.forEach((layerView) => {
        imageryLayerHandles.push(
          layerView.watch('updating', () => {
            if (initialImageryStableTimeout) {
              window.clearTimeout(initialImageryStableTimeout);
              initialImageryStableTimeout = null;
            }

            if (areInitialLayersReady()) {
              scheduleOpeningAfterStableImagery();
            }
          }),
        );
      });

      if (areInitialLayersReady()) {
        scheduleOpeningAfterStableImagery();
      }
    };

    view.when(() => {
      if (isDestroyed) {
        return;
      }

      updateProgressLayerVisibility();
      waitForInitialImagery().catch(() => { if (!isDestroyed) onUnavailable('loading'); });
      initialImageryFallbackTimeout = window.setTimeout(
        () => { if (!isDestroyed && !hasStartedOpeningAnimation) onUnavailable('loading'); },
        30000,
      );
    }).catch(() => { if (!isDestroyed) onUnavailable('graphics'); });
    let clickSequence = 0;
    const clickHandle = view.on('click', async (event) => {
      const sequence = ++clickSequence;
      if (
        !importedActivitiesLayer &&
        progressMarkerLayer.graphics.length === 0
      ) {
        return;
      }

      const hitTest = await view.hitTest(event, {
        include: importedActivitiesLayer
          ? [progressMarkerLayer, importedActivitiesLayer]
          : progressMarkerLayer,
      });
      if (isDestroyed || sequence !== clickSequence) return;
      const activitiesAtPoint = (progress: boolean) => uniqueActivitiesAtPoint(
        hitTest.results.flatMap(result => {
          const graphic = 'graphic' in result ? result.graphic : null;
          const activity = graphic?.attributes?.activity as SelectedProjectActivity | undefined;
          return activity && Boolean(graphic?.attributes?.isProgressPosition) === progress ? [activity] : [];
        }),
      );
      const progressHits = activitiesAtPoint(true);
      const routeHits = activitiesAtPoint(false);
      const progressResult = hitTest.results.find((result) => {
        const graphic = 'graphic' in result ? result.graphic : null;

        return Boolean(graphic?.attributes?.isProgressPosition) && graphic?.attributes?.activityId === progressHits[0]?.id;
      });
      const progressGraphic =
        progressResult && 'graphic' in progressResult
          ? progressResult.graphic
          : null;
      const progressActivity = progressGraphic?.attributes?.activity as
        | SelectedProjectActivity
        | undefined;

      if (progressGraphic && progressActivity) {
        const progressGeometry = progressGraphic.geometry;

        if (!progressGeometry) {
          return;
        }

        focusedProgressLayer.removeAll();
        const previousProgressGraphic = selectedProgressGraphic.current;

        if (
          previousProgressGraphic &&
          previousProgressGraphic !== progressGraphic
        ) {
          previousProgressGraphic.symbol = createProgressMarkerSymbol(
            previousProgressGraphic.attributes.activity as ProjectActivity,
          );
        }

        progressGraphic.symbol = createProgressMarkerSymbol(
          progressGraphic.attributes.activity as ProjectActivity,
          true,
        );
        selectedProgressGraphic.current = progressGraphic;
        onMapActivitiesSelect(progressHits, 'progress');
        view
          .goTo(
            {
              target: progressGeometry,
              scale: 140000,
              tilt: 0,
            },
            {
              animate: true,
              duration: 900,
            },
          )
          .catch(() => {
            // The view may be interrupted by a user pan/zoom.
          });
        return;
      }

      const activityResult = hitTest.results.find((result) => {
        const graphic = 'graphic' in result ? result.graphic : null;

        return !graphic?.attributes?.isProgressPosition && graphic?.attributes?.activityId === routeHits[0]?.id;
      });
      const graphic =
        activityResult && 'graphic' in activityResult
          ? activityResult.graphic
          : null;
      const activity = graphic?.attributes?.activity as
        | SelectedProjectActivity
        | undefined;

      if (!graphic || !activity) {
        onMapActivitiesSelect([], 'story');
        return;
      }

      focusedProgressLayer.removeAll();
      const previousGraphic = selectedActivityGraphic.current;

      if (previousGraphic && previousGraphic !== graphic) {
        previousGraphic.symbol = createActivityLineSymbol(
          previousGraphic.attributes.activity as ProjectActivity,
        );
      }

      graphic.symbol = createActivityLineSymbol(
        graphic.attributes.activity as ProjectActivity,
        true,
      );
      selectedActivityGraphic.current = graphic;
      onMapActivitiesSelect(routeHits, 'story');
    });
    return () => {
      isDestroyed = true;
      importedActivityGraphics.current.clear();
      progressActivityGraphics.current.clear();
      voyagerProgressGraphic.current = null;
      farPointProgressGraphic.current = null;
      extraEarnedGraphic.current = null;
      extraUsedGraphic.current = null;
      focusedProgressLayer.removeAll();
      selectedActivityGraphic.current = null;
      selectedProgressGraphic.current = null;
      focusedProgressLayerRef.current = null;
      viewRef.current = null;
      onGlobeReadyChange(false);
      if (openingAnimationTimeout) {
        window.clearTimeout(openingAnimationTimeout);
      }
      if (initialImageryStableTimeout) {
        window.clearTimeout(initialImageryStableTimeout);
      }
      if (initialImageryFallbackTimeout) {
        window.clearTimeout(initialImageryFallbackTimeout);
      }
      imageryLayerHandles.forEach((handle) => handle.remove());
      clickHandle.remove();
      progressVisibilityHandle.remove();
      fatalErrorHandle.remove();
      directionOverlay?.remove();
      directionOverlayRef.current = null;
      view.destroy();
      farPointTrailUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [onGlobeReadyChange, onMapActivitiesSelect, onUnavailable]);

  return (
    <div
      className={`globe-view-shell${isGlobeReady ? ' globe-view-ready' : ' globe-view-loading'}`}
    >
      <div className='globe-view' ref={sceneNode} aria-label='3D globe' />
      {overlapStatus && <div className='voyager-overlap-legend' role='status'>{overlapStatus}</div>}
      {scaleBar && (
        <div
          className='globe-scale-bar'
          aria-label={`Map scale ${scaleBar.label}`}
        >
          <span
            className='globe-scale-bar-line'
            style={{ width: `${scaleBar.widthPixels}px` }}
            aria-hidden='true'
          />
          <span>{scaleBar.label}</span>
        </div>
      )}
      {!isGlobeReady && (
        <div className='globe-loading-scrim' aria-live='polite'>
          <img
            className='globe-loading-logo'
            src={loadingLogoUrl}
            alt='Project Far Point'
          />
          <p>
            <span>Loading globe imagery</span>
            <span className='globe-loading-dots' aria-hidden='true'>
              <span />
              <span />
              <span />
            </span>
          </p>
        </div>
      )}

    </div>
  );
}

type AuthMode = 'signIn' | 'signUp' | 'reset' | 'updatePassword';

const ownerEmail = 'rivermadsen23@gmail.com';

function getAuthRedirectUrl() {
  return `${window.location.origin}${window.location.pathname}`;
}

function isProjectOwner(session: Session | null) {
  return session?.user.email?.toLowerCase() === ownerEmail;
}

function useSupabaseSession() {
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });

    return () => {
      data.subscription.unsubscribe();
    };
  }, []);

  return session;
}

function MobileOwnerActions({ session }: { session: Session | null }) {
  if (!isProjectOwner(session)) return null;
  return (
    <nav className='mobile-owner-actions' aria-label='Owner tools'>
      <a href='?adminPage=addActivity' aria-label='Add Activity to Project Far Point'>
        Add Activity
      </a>
      <a href='?adminPage=importTrail'>Import Trail GPX</a>
    </nav>
  );
}

type AuthPanelProps = {
  session: Session | null;
};

function AuthPanel({ session }: AuthPanelProps) {
  const [mode, setMode] = useState<AuthMode>('signIn');
  const [isOpen, setIsOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setEmail(data.session.user.email ?? '');
      }
    });

    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsOpen(true);
        setMode('updatePassword');
        setStatus('Enter a new password to finish resetting your account.');
      }
    });

    return () => {
      data.subscription.unsubscribe();
    };
  }, []);

  if (!supabase) {
    return (
      <div className='auth-panel auth-panel-muted'>
        Add Supabase environment variables to enable login.
      </div>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setStatus('');
    setIsSubmitting(true);

    try {
      if (!supabase) {
        throw new Error('Supabase is not configured.');
      }

      if (mode === 'signIn') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email,
          password,
        });

        if (signInError) {
          throw signInError;
        }

        setStatus('Signed in.');
        setIsOpen(false);
      }

      if (mode === 'signUp') {
        const { error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: getAuthRedirectUrl(),
          },
        });

        if (signUpError) {
          throw signUpError;
        }

        setStatus('Check your email to verify your account.');
      }

      if (mode === 'reset') {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          email,
          {
            redirectTo: getAuthRedirectUrl(),
          },
        );

        if (resetError) {
          throw resetError;
        }

        setStatus('Check your email for a password reset link.');
      }

      if (mode === 'updatePassword') {
        const { error: updateError } = await supabase.auth.updateUser({
          password,
        });

        if (updateError) {
          throw updateError;
        }

        setPassword('');
        setMode('signIn');
        setStatus('Password updated.');
      }
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : 'Something went wrong.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSignOut() {
    if (!supabase) {
      return;
    }

    setError('');
    setStatus('');
    setIsSubmitting(true);

    const { error: signOutError } = await supabase.auth.signOut();

    if (signOutError) {
      setError(signOutError.message);
    } else {
      setIsOpen(false);
      setEmail('');
      setPassword('');
    }

    setIsSubmitting(false);
  }

  const buttonText = {
    signIn: 'Sign in',
    signUp: 'Create account',
    reset: 'Send reset link',
    updatePassword: 'Update password',
  }[mode];

  return (
    <div className='auth-panel'>
      <div className='auth-row'>
        <button
          className='auth-toggle'
          type='button'
          onClick={() => setIsOpen((wasOpen) => !wasOpen)}
          aria-label={session ? `Account: ${session.user.email}` : 'Log in'}
          aria-expanded={isOpen}
          title={session ? `Account: ${session.user.email}` : 'Log in'}
        >
          <svg
            className='auth-mobile-icon'
            viewBox='0 0 24 24'
            fill='none'
            stroke='currentColor'
            strokeWidth='1.8'
            aria-hidden='true'
          >
            <circle cx='12' cy='8' r='4' />
            <path d='M4 21v-2a8 8 0 0 1 16 0v2' />
          </svg>
          <span className='auth-label'>
            {session ? session.user.email : 'Log in'}
          </span>
        </button>
        {isProjectOwner(session) && (
          <a
            className='owner-action-link'
            href='?adminPage=addActivity'
            aria-label='Add Activity to Project Far Point'
            title='Add Activity to Project Far Point'
          >
            <svg
              className='auth-mobile-icon'
              viewBox='0 0 24 24'
              fill='none'
              stroke='currentColor'
              strokeWidth='2'
              aria-hidden='true'
            >
              <path d='M12 4v16M4 12h16' />
            </svg>
            <span className='auth-label'>
              Add Activity to Project Far Point
            </span>
          </a>
        )}
        {isProjectOwner(session) && (
          <a
            className='owner-action-link trail-import-header-link'
            href='?adminPage=importTrail'
          >
            Import Trail GPX
          </a>
        )}
      </div>

      {isOpen && (
        <div className='auth-popover'>
          {session && mode !== 'updatePassword' ? (
            <>
              <p className='auth-status'>Signed in as {session.user.email}</p>
              {isProjectOwner(session) && (
                <a className='owner-action-link owner-import-menu-link' href='?adminPage=addActivity'>
                  Add Activity to Project Far Point
                </a>
              )}
              {isProjectOwner(session) && (
                <a
                  className='owner-action-link owner-import-menu-link'
                  href='?adminPage=importTrail'
                >
                  Import Trail GPX
                </a>
              )}
              <button
                className='auth-submit'
                type='button'
                onClick={handleSignOut}
                disabled={isSubmitting}
              >
                Sign out
              </button>
            </>
          ) : (
            <form className='auth-form' onSubmit={handleSubmit}>
              <label>
                Email
                <input
                  type='email'
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required={mode !== 'updatePassword'}
                  autoComplete='email'
                />
              </label>

              {mode !== 'reset' && (
                <label>
                  Password
                  <input
                    type='password'
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    minLength={6}
                    autoComplete={
                      mode === 'signIn' ? 'current-password' : 'new-password'
                    }
                  />
                </label>
              )}

              <button
                className='auth-submit'
                type='submit'
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Working...' : buttonText}
              </button>

              <div className='auth-actions'>
                {mode !== 'signIn' && (
                  <button type='button' onClick={() => setMode('signIn')}>
                    Sign in
                  </button>
                )}
                {mode !== 'signUp' && mode !== 'updatePassword' && (
                  <button type='button' onClick={() => setMode('signUp')}>
                    Create account
                  </button>
                )}
                {mode !== 'reset' && mode !== 'updatePassword' && (
                  <button type='button' onClick={() => setMode('reset')}>
                    Forgot password
                  </button>
                )}
              </div>
            </form>
          )}

          {status && <p className='auth-status'>{status}</p>}
          {error && <p className='auth-error'>{error}</p>}
        </div>
      )}
    </div>
  );
}

function ActivityImagePreview({ file }: { file: File | null }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file) { setUrl(''); return; }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return url ? <img src={url} alt='Selected activity photo' style={{ width: 120, height: 90, objectFit: 'cover', borderRadius: 6 }} /> : null;
}

type AddActivityPageProps = {
  session: Session | null;
};

function AddActivityPage({ session }: AddActivityPageProps) {
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [importKind, setImportKind] = useState<StravaImportKind>('activity');
  const [activities, setActivities] = useState<StravaActivity[]>([]);
  const [routes, setRoutes] = useState<StravaRoute[]>([]);
  const [selectedActivityId, setSelectedActivityId] = useState<number | null>(
    null,
  );
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(null);
  const [manualRouteReference, setManualRouteReference] = useState('');
  const [activityMetadata, setActivityMetadata] = useState<ActivityMetadata>(
    createActivityMetadata(),
  );
  const [activityImages, setActivityImages] = useState<ActivityImageInput[]>(
    [],
  );
  const importLedger = useCreditLedger();
  const [creditChoice, setCreditChoice] = useState('');
  const [contentAttempt, setContentAttempt] = useState(0);
  const [isLoadingContent, setIsLoadingContent] = useState(false);
  const [contentMessage, setContentMessage] = useState('');
  const [isLoadingItems, setIsLoadingItems] = useState(false);
  const [isImportingActivity, setIsImportingActivity] = useState(false);
  const searchParams = new URLSearchParams(window.location.search);
  const stravaStatus = searchParams.get('strava');
  const selectedActivity = activities.find(
    (activity) => activity.id === selectedActivityId,
  );
  const selectedRoute = routes.find((route) => route.id === selectedRouteId);
  const selectedImportItem =
    importKind === 'activity' ? selectedActivity : selectedRoute;
  const importKindLabel = importKind === 'activity' ? 'activity' : 'route';
  const importKindLabelPlural =
    importKind === 'activity' ? 'activities' : 'routes';
  const manualRouteId = extractStravaRouteId(manualRouteReference);
  const routeIdToImport = manualRouteId || selectedRouteId;
  const canShowImportForm =
    (importKind === 'activity' && activities.length > 0) ||
    importKind === 'route';

  useEffect(() => {
    setActivityMetadata(createActivityMetadata(selectedImportItem));
    setCreditChoice('');
    setActivityImages([]);
    setContentMessage('');
    if (importKind !== 'activity' || !selectedActivity || !supabase) {
      setIsLoadingContent(false);
      return;
    }
    const client = supabase;
    const activityId = selectedActivity.id;
    let cancelled = false;
    setIsLoadingContent(true);
    setContentMessage('Loading Strava description and photosï¿½');
    void (async () => {
      try {
        const { data, error } = await client.functions.invoke('strava-activity-content', { body: { activityId } });
        if (error) throw new Error(await getFunctionErrorMessage(error, 'Could not load Strava content.'));
        if (cancelled) return;
        setActivityMetadata((current) => ({ ...current, textDescription: data.description ?? '' }));
        const images: ActivityImageInput[] = [];
        const failures: string[] = [];
        for (const photo of data.photos as { index: number; name: string; caption: string }[]) {
          if (cancelled) return;
          try {
            const { data: blob, error: photoError, response: photoResponse } = await client.functions.invoke('strava-activity-content', { body: { activityId, photoIndex: photo.index } });
            if (photoError) throw new Error(await getFunctionErrorMessage(photoError, 'Photo download failed.'));
            if (!(blob instanceof Blob)) throw new Error('Strava returned an invalid image.');
            const imageType = photoResponse?.headers.get('X-Image-Type') ?? 'image/jpeg';
            const extension = imageType === 'image/png' ? 'png' : imageType === 'image/webp' ? 'webp' : imageType === 'image/gif' ? 'gif' : 'jpg';
            images.push({ id: crypto.randomUUID(), name: photo.name, caption: photo.caption, file: new File([blob], `${photo.name}.${extension}`, { type: imageType }) });
          } catch (failure) {
            failures.push(`${photo.name}: ${failure instanceof Error ? failure.message : 'Download failed.'}`);
          }
        }
        if (cancelled) return;
        setActivityImages(images);
        setContentMessage([`Loaded description and ${images.length} Strava photo${images.length === 1 ? '' : 's'}.`, data.warning, ...failures].filter(Boolean).join(' '));
      } catch (failure) {
        if (!cancelled) setContentMessage(`Strava content could not be loaded: ${failure instanceof Error ? failure.message : 'Unexpected error.'} Retry loading, or add text and images manually.`);
      } finally {
        if (!cancelled) setIsLoadingContent(false);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedImportItem, importKind, contentAttempt]);

  function handleMetadataChange(
    event: ChangeEvent<
      HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    >,
  ) {
    const { name, value } = event.target;
    if (name === 'activityType') setCreditChoice('');

    setActivityMetadata((currentMetadata) => ({
      ...currentMetadata,
      [name]: value,
      ...(name === 'activityType' ? { applyExtraCredit: false } : {}),
    }));
  }

  function handleInsertImage(name: string) {
    try {
      const tag = imageTag(name);
      setActivityMetadata(current => ({ ...current, textDescription: insertMediaTag(current.textDescription, tag) }));
      setError('');
    } catch (failure) { setError((failure as Error).message); }
  }

  function handleAddImageInput() {
    setActivityImages((currentImages) =>
      currentImages.length >= 10
        ? currentImages
        : [...currentImages, createActivityImageInput()],
    );
  }

  function handleRemoveImageInput(imageId: string) {
    setActivityImages((currentImages) =>
      currentImages.filter((image) => image.id !== imageId),
    );
  }

  function handleImageInputChange(
    imageId: string,
    field: 'name' | 'caption',
    value: string,
  ) {
    setActivityImages((currentImages) =>
      currentImages.map((image) =>
        image.id === imageId ? { ...image, [field]: value } : image,
      ),
    );
  }

  function handleImageFileChange(imageId: string, file: File | null) {
    setActivityImages((currentImages) =>
      currentImages.map((image) =>
        image.id === imageId ? { ...image, file } : image,
      ),
    );
  }

  function validateActivityImages() {
    const names = new Set<string>();

    for (const image of activityImages) {
      const name = image.name.trim();

      if (!name && !image.file && !image.caption.trim()) {
        continue;
      }

      if (!name || !image.file) {
        throw new Error('Each image needs both a name and a file.');
      }

      if (!imageNamePattern.test(name)) {
        throw new Error(
          'Image names must start with a letter or number and can only use letters, numbers, hyphens, and underscores.',
        );
      }

      const normalizedName = name.toLowerCase();

      if (names.has(normalizedName)) {
        throw new Error(
          `Image name "${name}" is already used for this activity.`,
        );
      }

      names.add(normalizedName);
    }
  }

  async function uploadActivityImages(activityId: string) {
    const readyImages = activityImages.filter(
      (image) => image.name.trim() && image.file,
    );

    if (readyImages.length === 0) {
      return 0;
    }

    if (!supabase) {
      throw new Error('Supabase is not configured.');
    }

    for (const [index, image] of readyImages.entries()) {
      const file = image.file;

      if (!file) {
        continue;
      }

      const name = image.name.trim();
      const extension = getImageFileExtension(file);
      const storagePath = `${activityId}/${name}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from('project-activity-images')
        .upload(storagePath, file, {
          cacheControl: '31536000',
          contentType: file.type || undefined,
          upsert: true,
        });

      if (uploadError) {
        throw new Error(
          `Image upload failed for "${name}": ${uploadError.message}`,
        );
      }

      const { error: imageError } = await supabase
        .from('project_activity_images')
        .upsert(
          {
            activity_id: activityId,
            name,
            storage_bucket: 'project-activity-images',
            storage_path: storagePath,
            caption: image.caption.trim() || null,
            alt_text: image.caption.trim() || name,
            sort_order: index,
            content_type: file.type || null,
            size_bytes: file.size,
          },
          {
            onConflict: 'activity_id,name',
          },
        );

      if (imageError) {
        throw new Error(
          `Image metadata failed for "${name}": ${imageError.message}`,
        );
      }
    }

    return readyImages.length;
  }

  function handleImportKindChange(nextImportKind: StravaImportKind) {
    setStatus('');
    setError('');
    setImportKind(nextImportKind);
  }

  async function handleLoadStravaItems() {
    setStatus('');
    setError('');
    setIsLoadingItems(true);

    try {
      if (!supabase) {
        throw new Error('Supabase is not configured.');
      }

      const { data, error: functionError } = await supabase.functions.invoke(
        importKind === 'activity'
          ? 'strava-list-activities'
          : 'strava-list-routes',
        {
          body: {
            page: 1,
            perPage: 30,
          },
        },
      );

      if (functionError) {
        throw new Error(
          await getFunctionErrorMessage(
            functionError,
            `Could not load Strava ${importKindLabelPlural}.`,
          ),
        );
      }

      if (importKind === 'activity') {
        setActivities(data.activities ?? []);
        setSelectedActivityId(data.activities?.[0]?.id ?? null);
        setStatus(`Loaded ${data.activities?.length ?? 0} Strava activities.`);
      } else {
        setRoutes(data.routes ?? []);
        setSelectedRouteId(data.routes?.[0]?.id ?? null);
        setStatus(`Loaded ${data.routes?.length ?? 0} Strava routes.`);
      }
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : `Could not load Strava ${importKindLabelPlural}.`,
      );
    } finally {
      setIsLoadingItems(false);
    }
  }

  async function handleImportActivity() {
    setStatus('');
    setError('');

    if (
      (importKind === 'activity' && !selectedActivityId) ||
      (importKind === 'route' && !routeIdToImport)
    ) {
      setError(`Choose a ${importKindLabel} to import.`);
      return;
    }

    setIsImportingActivity(true);

    try {
      if (!supabase) {
        throw new Error('Supabase is not configured.');
      }

      if (!earnsDirectCredit(activityMetadata.activityType) && !creditChoice) throw new Error('Choose whether to apply Extra Credit to this activity.');
      validateActivityImages();

      const { data, error: functionError } = await supabase.functions.invoke(
        importKind === 'activity'
          ? 'strava-import-activity'
          : 'strava-import-route',
        {
          body: {
            ...(importKind === 'activity'
              ? { activityId: selectedActivityId }
              : { routeId: routeIdToImport }),
            metadata: prepareActivityMetadata(activityMetadata),
          },
        },
      );

      if (functionError) {
        throw new Error(
          await getFunctionErrorMessage(
            functionError,
            `Could not import Strava ${importKindLabel}.`,
          ),
        );
      }

      const importedActivityId = data.activity?.id;

      if (!importedActivityId) {
        throw new Error('The imported activity id was not returned.');
      }

      await importLedger.refresh();
      const uploadedImageCount = await uploadActivityImages(importedActivityId);

      const distanceMadeGood = formatKilometers(
        data.activity?.distance_made_good ?? null,
      );
      const allocationMessage = data.activity?.extra_credit_requested
        ? ` Applied ${formatKilometers(data.activity.corrected_distance)} from Extra Credit to ${data.activity.pfp_type}.` : '';
      const imageMessage =
        uploadedImageCount > 0
          ? ` Uploaded ${uploadedImageCount} image${uploadedImageCount === 1 ? '' : 's'}.`
          : '';
      const importMessage =
        data.activity?.pfp_type === 'Voyager' && distanceMadeGood
          ? `Imported ${data.activity?.name ?? importKindLabel} with ${distanceMadeGood} made good.${imageMessage}`
          : `Imported ${data.activity?.name ?? importKindLabel}.${imageMessage}`;

      setStatus(importMessage + allocationMessage);
    } catch (importError) {
      setError(
        importError instanceof Error
          ? importError.message
          : `Could not import Strava ${importKindLabel}.`,
      );
    } finally {
      setIsImportingActivity(false);
    }
  }

  async function handleConnectStrava() {
    setStatus('');
    setError('');
    setIsConnecting(true);

    try {
      if (!supabase) {
        throw new Error('Supabase is not configured.');
      }

      if (!isProjectOwner(session)) {
        throw new Error('Only the Project Far Point owner can connect Strava.');
      }

      const { data, error: functionError } = await supabase.functions.invoke(
        'strava-auth-start',
        {
          body: {
            returnTo: window.location.href,
          },
        },
      );

      if (functionError) {
        throw new Error(
          await getFunctionErrorMessage(
            functionError,
            'Could not start Strava authorization.',
          ),
        );
      }

      if (!data?.authorizationUrl) {
        throw new Error('The Strava authorization URL was not returned.');
      }

      window.location.assign(data.authorizationUrl);
    } catch (connectError) {
      setError(
        connectError instanceof Error
          ? connectError.message
          : 'Could not start Strava authorization.',
      );
      setIsConnecting(false);
    }
  }

  return (
    <main className='activity-admin-page'>
      <section className='activity-admin-shell'>
        <header className='activity-admin-header'>
          <a className='back-link' href='/'>
            Back to Project Far Point
          </a>
          <AuthPanel session={session} />
        </header>

        <div className='activity-admin-content'>
          <p className='eyebrow'>Project Far Point Admin</p>
          <h1>Add Activity to Project Far Point</h1>
          <p className='activity-admin-copy'>
            Connect Strava, choose one completed activity or planned route, and
            import its geometry for display on the globe.
          </p>

          {stravaStatus === 'connected' && (
            <p className='activity-success'>
              Strava is connected. The next step is listing your activities or
              routes for import.
            </p>
          )}

          <button
            className='strava-connect-button'
            type='button'
            onClick={handleConnectStrava}
            disabled={isConnecting || !isProjectOwner(session)}
          >
            {isConnecting ? 'Opening Strava...' : 'Connect Strava'}
          </button>

          <div className='activity-import-panel'>
            <div className='activity-import-kind' aria-label='Import source'>
              <button
                className={
                  importKind === 'activity'
                    ? 'activity-import-kind-option activity-import-kind-option-active'
                    : 'activity-import-kind-option'
                }
                type='button'
                onClick={() => handleImportKindChange('activity')}
              >
                Activities
              </button>
              <button
                className={
                  importKind === 'route'
                    ? 'activity-import-kind-option activity-import-kind-option-active'
                    : 'activity-import-kind-option'
                }
                type='button'
                onClick={() => handleImportKindChange('route')}
              >
                Routes
              </button>
            </div>

            <button
              className='activity-secondary-button'
              type='button'
              onClick={handleLoadStravaItems}
              disabled={isLoadingItems || !isProjectOwner(session)}
            >
              {isLoadingItems
                ? `Loading ${importKindLabelPlural}...`
                : `Load Strava ${importKindLabelPlural}`}
            </button>

            {importKind === 'route' && (
              <label className='manual-route-field'>
                <span>Route URL or ID</span>
                <input
                  value={manualRouteReference}
                  onChange={(event) =>
                    setManualRouteReference(event.target.value)
                  }
                  placeholder='https://www.strava.com/routes/3434650877561151628'
                />
              </label>
            )}

            {canShowImportForm && (
              <>
                {((importKind === 'activity' && activities.length > 0) ||
                  (importKind === 'route' && routes.length > 0)) && (
                  <div
                    className='activity-list'
                    role='listbox'
                    aria-label={`Strava ${importKindLabelPlural}`}
                  >
                    {importKind === 'activity'
                      ? activities.map((activity) => (
                          <button
                            className={
                              activity.id === selectedActivityId
                                ? 'activity-option activity-option-selected'
                                : 'activity-option'
                            }
                            type='button'
                            key={activity.id}
                            onClick={() => setSelectedActivityId(activity.id)}
                          >
                            <span>{activity.name}</span>
                            <small>
                              {new Date(
                                activity.start_date,
                              ).toLocaleDateString()}{' '}
                              · {(activity.distance / 1000).toFixed(2)} km ·{' '}
                              {activity.sport_type}
                            </small>
                          </button>
                        ))
                      : routes.map((route) => (
                          <button
                            className={
                              route.id === selectedRouteId && !manualRouteId
                                ? 'activity-option activity-option-selected'
                                : 'activity-option'
                            }
                            type='button'
                            key={route.id}
                            onClick={() => {
                              setManualRouteReference('');
                              setSelectedRouteId(route.id);
                            }}
                          >
                            <span>{route.name}</span>
                            <small>
                              {(route.distance / 1000).toFixed(2)} km
                              {route.elevation_gain !== null &&
                                ` · ${Math.round(route.elevation_gain).toLocaleString()} m gain`}
                              {route.updated_at &&
                                ` · Updated ${new Date(route.updated_at).toLocaleDateString()}`}
                            </small>
                          </button>
                        ))}
                  </div>
                )}

                <div className='activity-metadata-form'>
                  <label>
                    <span>Project path</span>
                    <select
                      name='pfpType'
                      value={activityMetadata.pfpType}
                      onChange={handleMetadataChange}
                    >
                      <option value='Voyager'>Voyager</option>
                      <option value='Far Point Trail'>Far Point Trail</option>
                    </select>
                  </label>

                  <label>
                    <span>Activity Type</span>
                    <select name='activityType' value={activityMetadata.activityType} onChange={handleMetadataChange}>
                      {activityTypes.map(type => <option key={type}>{type}</option>)}
                    </select>
                  </label>
                  {!earnsDirectCredit(activityMetadata.activityType) && <div className='activity-description-field'>
                    <p>{activityMetadata.activityType} receives zero direct distance credit. Apply its full distance to {activityMetadata.pfpType} using Extra Credit?</p>
                    <p>{importLedger.ready ? `Extra Credit balance: ${importLedger.summary.available.toLocaleString(undefined, { maximumFractionDigits: 3 })} km.` : importLedger.status} A negative balance is allowed; future treadmill miles will pay it back.</p>
                    <label><span>Apply Extra Credit?</span><select aria-label='Apply Extra Credit?' value={creditChoice} onChange={event => {
                      setCreditChoice(event.target.value);
                      setActivityMetadata(current => ({ ...current, applyExtraCredit: event.target.value === 'yes' }));
                    }}><option value=''>Choose…</option><option value='yes'>Yes — apply the full activity distance</option><option value='no'>No — import without distance credit</option></select></label>
                  </div>}

                  <label>
                    <span>Trail name</span>
                    <input
                      name='trailName'
                      value={activityMetadata.trailName}
                      onChange={handleMetadataChange}
                      placeholder='Optional'
                    />
                  </label>

                  <label>
                    <span>Started at</span>
                    <input
                      name='startedAt'
                      type='datetime-local'
                      value={activityMetadata.startedAt}
                      onChange={handleMetadataChange}
                    />
                  </label>

                  <label className='activity-description-field'>
                    <span>Text description</span>
                    <textarea
                      name='textDescription'
                      disabled={isLoadingContent}
                      value={activityMetadata.textDescription}
                      onChange={handleMetadataChange}
                      rows={10}
                      placeholder='Write the route notes, story, conditions, links, or other context here.'
                    />
                  </label>

                  <ActivityMediaTools
                    imageNames={activityImages.filter(image => image.file).map(image => image.name)}
                    description={activityMetadata.textDescription}
                    onChange={textDescription => setActivityMetadata(current => ({ ...current, textDescription }))}
                    disabled={isLoadingContent || isImportingActivity}
                    buttonClassName='activity-secondary-button'
                  />

                  {contentMessage && <p role='status'>{contentMessage}</p>}
                  {importKind === 'activity' && selectedActivity && !isLoadingContent && (
                    <button type='button' className='activity-secondary-button' onClick={() => setContentAttempt((attempt) => attempt + 1)}>Reload Strava text and photos</button>
                  )}
                  <div className='activity-image-upload-section'>
                    <div className='activity-image-upload-header'>
                      <span>Activity images</span>
                      <button
                        className='activity-secondary-button'
                        type='button'
                        onClick={handleAddImageInput}
                        disabled={isLoadingContent || activityImages.length >= 10}
                      >
                        Add image
                      </button>
                    </div>

                    {activityImages.length > 0 && (
                      <div className='activity-image-upload-list'>
                        {activityImages.map((image, index) => (
                          <div
                            className='activity-image-upload-row'
                            key={image.id}
                          >
                            <label>
                              <span>Name</span>
                              <input
                                value={image.name}
                                onChange={(event) =>
                                  handleImageInputChange(
                                    image.id,
                                    'name',
                                    event.target.value,
                                  )
                                }
                                placeholder={index === 0 ? 'dog' : 'butterfly'}
                              />
                            </label>

                            <label>
                              <span>Caption</span>
                              <input
                                value={image.caption}
                                onChange={(event) =>
                                  handleImageInputChange(
                                    image.id,
                                    'caption',
                                    event.target.value,
                                  )
                                }
                                placeholder={
                                  index === 0 ? 'my dog' : 'pretty butterfly'
                                }
                              />
                            </label>

                            <label className='activity-image-file-field'>
                              <ActivityImagePreview file={image.file} />
                              <span>File{image.file ? ` ï¿½ ${image.file.name}` : ''}</span>
                              <input
                                type='file'
                                accept='image/jpeg,image/png,image/webp,image/gif'
                                onChange={(event) =>
                                  handleImageFileChange(
                                    image.id,
                                    event.target.files?.[0] ?? null,
                                  )
                                }
                              />
                            </label>

                            <button
                              className='activity-secondary-button activity-insert-image'
                              type='button'
                              disabled={isLoadingContent || isImportingActivity || !image.file || !image.name.trim()}
                              onClick={() => handleInsertImage(image.name)}
                              aria-label={`Insert image ${image.name || index + 1}`}
                            >Insert image</button>

                            <button
                              className='activity-image-remove-button'
                              type='button'
                              onClick={() => handleRemoveImageInput(image.id)}
                              aria-label={`Remove image ${index + 1}`}
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <button
                  className='strava-connect-button'
                  type='button'
                  onClick={handleImportActivity}
                  disabled={
                    isLoadingContent ||
                    isImportingActivity ||
                    (importKind === 'activity' && !selectedActivityId) ||
                    (importKind === 'route' && !routeIdToImport)
                  }
                >
                  {isImportingActivity
                    ? 'Importing...'
                    : `Import selected ${importKindLabel}`}
                </button>
              </>
            )}
          </div>

          {!isProjectOwner(session) && (
            <p className='activity-error'>
              Sign in as the Project Far Point owner to import Strava activities
              or routes.
            </p>
          )}
          {status && <p className='activity-status'>{status}</p>}
          {error && <p className='activity-error'>{error}</p>}
        </div>
      </section>
    </main>
  );
}

function ImageLightbox({ label, onClose, children, className = '' }: {
  label: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog?.showModal();
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  // The browser's modal layer keeps the viewer above fixed mobile navigation,
  // traps keyboard focus, supports Escape, and restores focus when closed.
  return createPortal(
    <dialog
      ref={dialogRef}
      className={`route-story-lightbox ${className}`}
      aria-label={label}
      onClose={() => { if (!dialogRef.current?.open) onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <button className='route-story-lightbox-close' type='button' onClick={onClose}
        onTouchEnd={event => {
          // Cancel Safari's follow-up click before removing the modal, so it
          // cannot land on the account button revealed underneath Close.
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }} aria-label='Close image'>
        Close
      </button>
      <ImageZoomSurface>{children}</ImageZoomSurface>
    </dialog>,
    document.body,
  );
}

function ActivityActionContent({ icon, label }: { icon: 'zoom' | 'progress' | 'strava'; label: string }) {
  return <>
    <svg className={`activity-action-icon activity-action-${icon}`} viewBox='0 0 24 24' aria-hidden='true' focusable='false' fill='none' stroke='currentColor' strokeWidth='1.8' strokeLinecap='round' strokeLinejoin='round'>
      {icon === 'zoom' && <><circle cx='10' cy='10' r='7' /><path d='m15 15 6 6M6 12l3-5 3 4 2-3' /></>}
      {icon === 'progress' && <><path d='M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z' /><path d='M10 14V6l5 2-5 2' /></>}
      {icon === 'strava' && <g fill='currentColor' stroke='none'><path d='M8 2 1 14h4l3-5 3 5h4Z' /><path d='m16 22-6-10h4l2 4 2-4h4Z' /></g>}
    </svg>
    <span className='activity-action-label'>{label}</span>
  </>;
}

function VoyagerSeasonIcon({ activity }: { activity: SelectedProjectActivity }) {
  if (activity.pfp_type !== 'Voyager') return null;
  const geometry = activity.geometry_geojson ?? activity.geometry_simplified_medium;
  const season = getActivitySeason(activity.started_at, geometry?.coordinates[0]?.[1]);
  if (!season) return null;
  const label = season[0].toUpperCase() + season.slice(1);
  return (
    <span className={`activity-season-icon activity-season-${season}`} role='img' aria-label={label} title={label}>
      <svg viewBox='0 0 24 24' aria-hidden='true' focusable='false' fill='none' stroke='currentColor' strokeWidth='1.7' strokeLinecap='round' strokeLinejoin='round'>
        {season === 'winter' && <>
          <path d='M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M3.6 10.5l4.1-1.1-1.1-4.1M17.4 18.7l-1.1-4.1 4.1-1.1M6.6 18.7l1.1-4.1-4.1-1.1M20.4 10.5l-4.1-1.1 1.1-4.1' />
        </>}
        {season === 'summer' && <>
          <circle cx='12' cy='12' r='4' fill='currentColor' stroke='none' />
          <path d='M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2.1 2.1m9.8 9.8L19 19M5 19l2.1-2.1m9.8-9.8L19 5' />
        </>}
        {season === 'fall' && <>
          <path d='M20 3C8 2 2 8 5 15c3 7 15 5 15-12Z' fill='currentColor' fillOpacity='.75' />
          <path d='m3 22 13-14M8 17l-1-5m5 1 5 1' />
        </>}
        {season === 'spring' && <>
          <path d='M12 13v9m0-3c-4 0-5-3-5-3 4 0 5 3 5 3m0-2c4 0 5-3 5-3-4 0-5 3-5 3' stroke='#8fbc3b' />
          <g fill='currentColor' stroke='none'><circle cx='12' cy='4' r='3' /><circle cx='16' cy='7' r='3' /><circle cx='14.5' cy='11.5' r='3' /><circle cx='9.5' cy='11.5' r='3' /><circle cx='8' cy='7' r='3' /></g>
          <circle cx='12' cy='8' r='2.3' fill='#ffd447' stroke='none' />
        </>}
      </svg>
    </span>
  );
}

type ActivityStoryProps = {
  activity: SelectedProjectActivity;
  session: Session | null;
  onActivitySaved: (activity: SelectedProjectActivity) => void;
  onBack: () => void;
  onFocusActivity: (activityId: string) => void;
  onFocusProgressPosition: (activityId: string) => void;
  isArriving?: boolean;
  activityNavigation?: ReactNode;
};

const SHOW_FUNDRAISER = false;

type MobileMode = 'project' | 'progress' | 'search' | 'donate';
type DesktopContentTab = 'story' | 'search';

type ActivityImageCarouselProps = {
  images: ProjectActivityImage[];
  onOpenImage: (image: ProjectActivityImage) => void;
};

function ActivityImageCarousel({
  images,
  onOpenImage,
}: ActivityImageCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStartX = useRef<number | null>(null);
  const safeActiveIndex = images.length > 0 ? activeIndex % images.length : 0;
  const activeImage = images[safeActiveIndex];

  useEffect(() => {
    setActiveIndex(0);
  }, [images]);

  if (!activeImage) {
    return null;
  }

  function showPreviousImage() {
    setActiveIndex((currentIndex) =>
      images.length === 0
        ? 0
        : (currentIndex - 1 + images.length) % images.length,
    );
  }

  function showNextImage() {
    setActiveIndex((currentIndex) =>
      images.length === 0 ? 0 : (currentIndex + 1) % images.length,
    );
  }

  function handleTouchStart(event: TouchEvent<HTMLDivElement>) {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  }

  function handleTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const startX = touchStartX.current;
    const endX = event.changedTouches[0]?.clientX ?? null;

    touchStartX.current = null;

    if (startX === null || endX === null || Math.abs(startX - endX) < 44) {
      return;
    }

    if (endX < startX) {
      showNextImage();
    } else {
      showPreviousImage();
    }
  }

  return (
    <figure
      className='route-story-carousel'
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className='route-story-carousel-stage'>
        {images.length > 1 && (
          <button
            className='route-story-carousel-control route-story-carousel-previous'
            type='button'
            onClick={showPreviousImage}
            aria-label='Previous image'
          >
            <span aria-hidden='true'>‹</span>
          </button>
        )}

        <button
          className='route-story-carousel-button'
          type='button'
          onClick={() => onOpenImage(activeImage)}
        >
          <img
            key={activeImage.id}
            src={getActivityImagePublicUrl(activeImage)}
            alt={
              activeImage.alt_text || activeImage.caption || activeImage.name
            }
            loading='lazy'
          />
        </button>

        {images.length > 1 && (
          <button
            className='route-story-carousel-control route-story-carousel-next'
            type='button'
            onClick={showNextImage}
            aria-label='Next image'
          >
            <span aria-hidden='true'>›</span>
          </button>
        )}
      </div>

      <div className='route-story-carousel-footer'>
        {activeImage.caption && <figcaption>{activeImage.caption}</figcaption>}
        {images.length > 1 && (
          <span className='route-story-carousel-count'>
            {safeActiveIndex + 1} / {images.length}
          </span>
        )}
      </div>
    </figure>
  );
}

function renderActivityImageFigure(
  image: ProjectActivityImage,
  key: string,
  onOpenImage: (image: ProjectActivityImage) => void,
  captionOverride?: string,
) {
  const imageUrl = getActivityImagePublicUrl(image);
  const caption = captionOverride?.trim() || image.caption?.trim();

  return (
    <figure className='route-story-image' key={key}>
      <button
        className='route-story-image-button'
        type='button'
        onClick={() => onOpenImage(image)}
      >
        <img
          src={imageUrl}
          alt={image.alt_text || caption || image.name}
          loading='lazy'
        />
      </button>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

function renderExternalActivityImageFigure(
  url: string,
  key: string,
  caption?: string,
) {
  return (
    <figure className='route-story-image' key={key}>
      <img
        src={url}
        alt={caption || 'Generated test activity'}
        loading='lazy'
      />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

function renderActivityImageCarousel(
  images: ProjectActivityImage[],
  key: string,
  onOpenImage: (image: ProjectActivityImage) => void,
) {
  if (images.length === 0) {
    return null;
  }

  return (
    <ActivityImageCarousel
      images={images}
      key={key}
      onOpenImage={onOpenImage}
    />
  );
}

function renderActivityParagraph(
  paragraph: string,
  paragraphIndex: number,
  images: ProjectActivityImage[],
  onOpenImage: (image: ProjectActivityImage) => void,
) {
  const parts: ReactNode[] = [];
  let textStart = 0;
  const imagesByName = new globalThis.Map(
    images.map((image) => [image.name.toLowerCase(), image]),
  );

  for (const match of paragraph.matchAll(videoShortcodeOrYouTubeUrlPattern)) {
    const rawMatch = match[0];
    const matchIndex = match.index ?? 0;
    const shortcodeType = match[1] ?? 'Video';
    const shortcodeAttributes = match[2]
      ? parseQuotedAttributes(match[2])
      : null;
    let renderedShortcode: ReactNode = null;

    if (shortcodeType === 'Image' && shortcodeAttributes) {
      const imageName = shortcodeAttributes.name?.trim().toLowerCase();
      const image = imageName ? imagesByName.get(imageName) : null;

      if (!image) {
        continue;
      }

      renderedShortcode = renderActivityImageFigure(
        image,
        `image-${paragraphIndex}-${matchIndex}`,
        onOpenImage,
        shortcodeAttributes.caption,
      );
    } else if (shortcodeType === 'ImageCarousel' && shortcodeAttributes) {
      const carouselImages =
        shortcodeAttributes.images
          ?.split(',')
          .map((name) => imagesByName.get(name.trim().toLowerCase()))
          .filter((image): image is ProjectActivityImage => Boolean(image)) ??
        [];

      renderedShortcode = renderActivityImageCarousel(
        carouselImages,
        `carousel-${paragraphIndex}-${matchIndex}`,
        onOpenImage,
      );
    } else if (shortcodeType === 'ExternalImage' && shortcodeAttributes) {
      const imageUrl = shortcodeAttributes.url?.trim();

      if (!imageUrl) {
        continue;
      }

      renderedShortcode = renderExternalActivityImageFigure(
        imageUrl,
        `external-image-${paragraphIndex}-${matchIndex}`,
        shortcodeAttributes.caption,
      );
    } else {
      const rawUrl = shortcodeAttributes?.url ?? rawMatch;
      const { url } = shortcodeAttributes
        ? { url: rawUrl }
        : splitTrailingUrlPunctuation(rawUrl);
      const embedUrl = getYouTubeEmbedUrl(url);
      const caption = shortcodeAttributes?.caption?.trim();

      if (!embedUrl) {
        continue;
      }

      renderedShortcode = (
        <figure
          className='route-story-video'
          key={`video-${paragraphIndex}-${matchIndex}`}
        >
          <div className='route-story-video-frame'>
            <iframe
              src={embedUrl}
              referrerPolicy='strict-origin-when-cross-origin'
              title={caption || 'Activity video'}
              allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
              allowFullScreen
              loading='lazy'
            />
          </div>
          {caption && <figcaption>{caption}</figcaption>}
        </figure>
      );
    }

    if (!renderedShortcode) {
      continue;
    }

    if (matchIndex > textStart) {
      parts.push(
        <p key={`text-${paragraphIndex}-${textStart}`}>
          {paragraph.slice(textStart, matchIndex)}
        </p>,
      );
    }

    parts.push(renderedShortcode);

    textStart = matchIndex + rawMatch.length;
  }

  if (textStart < paragraph.length) {
    parts.push(
      <p key={`text-${paragraphIndex}-${textStart}`}>
        {paragraph.slice(textStart)}
      </p>,
    );
  }

  return parts.length > 0
    ? parts
    : [<p key={`text-${paragraphIndex}`}>{paragraph}</p>];
}

function useProjectActivityImages(activityId: string) {
  const [activityImages, setActivityImages] = useState<ProjectActivityImage[]>(
    [],
  );
  const [reloadKey, setReloadKey] = useState(0);

  const reloadActivityImages = useCallback(() => {
    setReloadKey((currentKey) => currentKey + 1);
  }, []);

  useEffect(() => {
    let isCancelled = false;

    if (!supabase) {
      setActivityImages([]);
      return;
    }

    supabase
      .from('project_activity_images')
      .select(
        'id,activity_id,name,storage_bucket,storage_path,caption,alt_text,sort_order',
      )
      .eq('activity_id', activityId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (isCancelled) {
          return;
        }

        if (error) {
          console.error('Could not load activity images.', error);
          setActivityImages([]);
          return;
        }

        setActivityImages(data ?? []);
      });

    return () => {
      isCancelled = true;
    };
  }, [activityId, reloadKey]);

  return {
    activityImages,
    reloadActivityImages,
  };
}

function ActivityStory({
  activity,
  session,
  onActivitySaved,
  onBack,
  onFocusActivity,
  onFocusProgressPosition,
  isArriving = false,
  activityNavigation,
}: ActivityStoryProps) {
  const { activityImages, reloadActivityImages } = useProjectActivityImages(activity.id);
  const [activeImage, setActiveImage] = useState<ProjectActivityImage | null>(
    null,
  );
  const openActivityImage = useCallback((image: ProjectActivityImage) => {
    setActiveImage(image);
  }, []);
  const description = activity.text_description?.trim();
  const paragraphs = description
    ? description.split(/\n{2,}/).map((paragraph) => paragraph.trim())
    : ['No route description has been added yet.'];
  const correctedDistance = formatKilometers(activity.corrected_distance);
  const distanceMadeGood = formatKilometers(activity.distance_made_good);
  const activityDateTime = formatActivityDateTime(activity.started_at);
  const stravaLinkLabel = activity.strava_type
    ? `Strava ${activity.strava_type}`
    : 'Strava';
  const activityRouteClass =
    activity.pfp_type === 'Far Point Trail'
      ? 'journey-far-point'
      : 'journey-voyager';
  const activeImageUrl = activeImage
    ? getActivityImagePublicUrl(activeImage)
    : '';

  return (
    <article
      className={`route-story${isArriving ? ' route-story-arriving' : ''}`}
    >
      <div className='activity-category-row'>
      <p className={`eyebrow route-story-category ${activityRouteClass}`}>
        {activity.pfp_type ?? 'Project Far Point Route'}
        <VoyagerSeasonIcon activity={activity} />
      </p>
      {activityNavigation}
      </div>
      <h2>{activity.trail_name || activity.name}</h2>
      <div className='route-story-meta' aria-label='Route details'>
        <button
          className='route-story-back'
          type='button'
          onClick={onBack}
          aria-label='Back to Project Far Point'
        >
          <svg aria-hidden='true' viewBox='0 0 24 24' focusable='false'>
            <path d='M3 10.8 12 3l9 7.8' />
            <path d='M5.5 9.2V21h13V9.2' />
            <path d='M9.5 21v-6.2h5V21' />
          </svg>
        </button>
        {activityDateTime && <span>{activityDateTime}</span>}
        {correctedDistance && <span>Distance: {correctedDistance}</span>}
        {distanceMadeGood && <span>Made good: {distanceMadeGood}</span>}
        <button
          className='route-story-map-link activity-compact-action'
          type='button'
          aria-label='Zoom to Activity'
          title='Zoom to Activity'
          onClick={() => onFocusActivity(activity.id)}
        >
          <ActivityActionContent icon='zoom' label='Zoom to Activity' />
        </button>
        {activity.pfp_type && (
          <button
            className='route-story-map-link route-story-progress-link activity-compact-action'
            type='button'
            aria-label='Progress Position'
            title='Progress Position'
            onClick={() => onFocusProgressPosition(activity.id)}
          >
            <ActivityActionContent icon='progress' label='Progress Position' />
          </button>
        )}
        {activity.strava_url && (
          <a
            className='route-story-strava-link activity-compact-action'
            aria-label={stravaLinkLabel}
            title={stravaLinkLabel}
            href={activity.strava_url}
            target='_blank'
            rel='noreferrer noopener'
          >
            <ActivityActionContent icon='strava' label={stravaLinkLabel} />
          </a>
        )}
      </div>
      {isProjectOwner(session) && <ActivityEditor activity={activity} images={activityImages} onSaved={updated => onActivitySaved({ ...activity, ...updated })} onImagesChanged={reloadActivityImages} />}
      <div className='route-story-copy'>
        {paragraphs.flatMap<ReactNode>((paragraph, index) =>
          renderActivityParagraph(
            paragraph,
            index,
            activityImages,
            openActivityImage,
          ),
        )}
      </div>
      {activeImage && (
        <ImageLightbox label={activeImage.caption || activeImage.name} onClose={() => setActiveImage(null)}>
          <figure
            className='route-story-lightbox-figure'
            onClick={(event) => event.stopPropagation()}
          >
            <img
              src={activeImageUrl}
              alt={
                activeImage.alt_text || activeImage.caption || activeImage.name
              }
            />
            {activeImage.caption && (
              <figcaption>{activeImage.caption}</figcaption>
            )}
          </figure>
        </ImageLightbox>
      )}
    </article>
  );
}

type ProgressStoryProps = {
  activity: SelectedProjectActivity;
  progressPosition: ProgressPosition | null;
  session: Session | null;
  onBack: () => void;
  onFocusActivity: (activityId: string) => void;
  onFocusProgressPosition: (activityId: string) => void;
  onProgressStorySaved: (activity: SelectedProjectActivity) => void;
  isArriving?: boolean;
  activityNavigation?: ReactNode;
};

function ProgressStory({
  activity,
  progressPosition,
  session,
  onBack,
  onFocusActivity,
  onFocusProgressPosition,
  onProgressStorySaved,
  isArriving = false,
  activityNavigation,
}: ProgressStoryProps) {
  const { activityImages, reloadActivityImages } = useProjectActivityImages(
    activity.id,
  );
  const [nearbyPlaceLookup, setNearbyPlaceLookup] = useState<NearbyPlaceLookup>(
    {
      status: 'idle',
    },
  );
  const [activeImage, setActiveImage] = useState<ProjectActivityImage | null>(
    null,
  );
  const [draftStory, setDraftStory] = useState(activity.progress_story ?? '');
  const [isEditingStory, setIsEditingStory] = useState(false);
  const [isGeneratingStory, setIsGeneratingStory] = useState(false);
  const [isSavingStory, setIsSavingStory] = useState(false);
  const [storyStatus, setStoryStatus] = useState('');
  const [storyError, setStoryError] = useState('');
  const [uploadName, setUploadName] = useState('');
  const [uploadCaption, setUploadCaption] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageUploadStatus, setImageUploadStatus] = useState('');
  const [imageUploadError, setImageUploadError] = useState('');
  const progressDistance = progressPosition?.progressKilometers ?? null;
  const position = progressPosition?.position ?? null;
  const isOwner = isProjectOwner(session);
  const savedStory = activity.progress_story?.trim() ?? '';
  const displayedStory = isEditingStory ? draftStory.trim() : savedStory;
  const storyParagraphs = displayedStory
    ? displayedStory.split(/\n{2,}/).map((paragraph) => paragraph.trim())
    : [];
  const activeImageUrl = activeImage
    ? getActivityImagePublicUrl(activeImage)
    : '';
  const openActivityImage = useCallback((image: ProjectActivityImage) => {
    setActiveImage(image);
  }, []);
  const progressDistanceLabel =
    progressDistance === null
      ? 'Calculating...'
      : formatKilometers(progressDistance);
  const percentCompleteLabel =
    progressDistance === null
      ? 'Calculating...'
      : formatPercent((progressDistance / halfJourneyKilometers) * 100);
  const correctedDistance = formatKilometers(activity.corrected_distance);
  const distanceMadeGood = formatKilometers(activity.distance_made_good);
  const activityDateTime = formatActivityDateTime(activity.started_at);
  const activityRouteClass =
    activity.pfp_type === 'Far Point Trail'
      ? 'journey-far-point'
      : 'journey-voyager';
  const nearbyPlaceLabel =
    nearbyPlaceLookup.status === 'ready'
      ? nearbyPlaceLookup.label
      : nearbyPlaceLookup.status === 'loading'
        ? 'looking up nearest city...'
        : nearbyPlaceLookup.status === 'error'
          ? 'nearest city unavailable'
          : 'nearest city pending';

  useEffect(() => {
    setDraftStory(activity.progress_story ?? '');
    setIsEditingStory(false);
    setStoryStatus('');
    setStoryError('');
  }, [activity.id, activity.progress_story]);

  useEffect(() => {
    if (!position) {
      setNearbyPlaceLookup({ status: 'idle' });
      return;
    }

    const abortController = new AbortController();

    setNearbyPlaceLookup({ status: 'loading' });
    lookupNearbyPlace(position, abortController.signal)
      .then((label) => {
        setNearbyPlaceLookup({ status: 'ready', label });
      })
      .catch((error) => {
        if (abortController.signal.aborted) {
          return;
        }

        console.error('Could not lookup nearby progress place.', error);
        setNearbyPlaceLookup({ status: 'error' });
      });

    return () => {
      abortController.abort();
    };
  }, [position?.latitude, position?.longitude]);

  async function handleGenerateProgressStory() {
    setStoryStatus('');
    setStoryError('');

    if (!isOwner) {
      setStoryError(
        'Only the Project Far Point owner can generate progress stories.',
      );
      return;
    }

    if (!supabase) {
      setStoryError('Supabase is not configured.');
      return;
    }

    if (!position || progressDistance === null) {
      setStoryError('The progress position is still being calculated.');
      return;
    }

    setIsGeneratingStory(true);

    try {
      const { data, error: functionError } = await supabase.functions.invoke(
        'generate-progress-story',
        {
          body: {
            activityId: activity.id,
            latitude: position.latitude,
            longitude: position.longitude,
            progressKilometers: progressDistance,
            percentComplete: (progressDistance / halfJourneyKilometers) * 100,
            nearbyPlace:
              nearbyPlaceLookup.status === 'ready'
                ? nearbyPlaceLookup.label
                : null,
          },
        },
      );

      if (functionError) {
        throw new Error(
          await getFunctionErrorMessage(
            functionError,
            'Could not generate progress story.',
          ),
        );
      }

      if (!data?.story || typeof data.story !== 'string') {
        throw new Error('The generated story was not returned.');
      }

      setDraftStory(data.story.trim());
      setIsEditingStory(true);
      setStoryStatus('Generated a draft. Review and save when it feels right.');
    } catch (generateError) {
      setStoryError(
        generateError instanceof Error
          ? generateError.message
          : 'Could not generate progress story.',
      );
    } finally {
      setIsGeneratingStory(false);
    }
  }

  async function handleSaveProgressStory() {
    setStoryStatus('');
    setStoryError('');

    if (!isOwner) {
      setStoryError(
        'Only the Project Far Point owner can save progress stories.',
      );
      return;
    }

    if (!supabase) {
      setStoryError('Supabase is not configured.');
      return;
    }

    setIsSavingStory(true);

    try {
      const nextStory = draftStory.trim() || null;
      const { data, error } = await supabase
        .from('project_activities')
        .update({
          progress_story: nextStory,
          updated_at: new Date().toISOString(),
        })
        .eq('id', activity.id)
        .select(projectActivitySelectColumns)
        .single();

      if (error) {
        throw error;
      }

      onProgressStorySaved(data as SelectedProjectActivity);
      setIsEditingStory(false);
      setStoryStatus(
        nextStory ? 'Progress story saved.' : 'Progress story cleared.',
      );
    } catch (saveError) {
      setStoryError(
        saveError instanceof Error
          ? saveError.message
          : 'Could not save progress story.',
      );
    } finally {
      setIsSavingStory(false);
    }
  }

  async function handleUploadProgressImage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setImageUploadStatus('');
    setImageUploadError('');

    if (!isOwner) {
      setImageUploadError(
        'Only the Project Far Point owner can upload images.',
      );
      return;
    }

    if (!supabase) {
      setImageUploadError('Supabase is not configured.');
      return;
    }

    const name = uploadName.trim();

    if (!name || !uploadFile) {
      setImageUploadError('Choose an image file and give it a shortcode name.');
      return;
    }

    if (!imageNamePattern.test(name)) {
      setImageUploadError(
        'Image names must start with a letter or number and can only use letters, numbers, hyphens, and underscores.',
      );
      return;
    }

    setIsUploadingImage(true);

    try {
      const extension = getImageFileExtension(uploadFile);
      const storagePath = `${activity.id}/${name}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from('project-activity-images')
        .upload(storagePath, uploadFile, {
          cacheControl: '31536000',
          contentType: uploadFile.type || undefined,
          upsert: true,
        });

      if (uploadError) {
        throw uploadError;
      }

      const caption = uploadCaption.trim();
      const { error: imageError } = await supabase
        .from('project_activity_images')
        .upsert(
          {
            activity_id: activity.id,
            name,
            storage_bucket: 'project-activity-images',
            storage_path: storagePath,
            caption: caption || null,
            alt_text: caption || name,
            sort_order: activityImages.length,
            content_type: uploadFile.type || null,
            size_bytes: uploadFile.size,
          },
          {
            onConflict: 'activity_id,name',
          },
        );

      if (imageError) {
        throw imageError;
      }

      setUploadName('');
      setUploadCaption('');
      setUploadFile(null);
      reloadActivityImages();
      setImageUploadStatus(
        `Uploaded ${name}. Use {Image name="${name}"} in the story.`,
      );
    } catch (uploadError) {
      setImageUploadError(
        uploadError instanceof Error
          ? uploadError.message
          : 'Could not upload image.',
      );
    } finally {
      setIsUploadingImage(false);
    }
  }

  return (
    <article
      className={`route-story progress-story${isArriving ? ' route-story-arriving' : ''}`}
    >
      <div className='activity-category-row'>
      <p className={`eyebrow route-story-category ${activityRouteClass}`}>
        {activity.pfp_type ?? 'Project Far Point Route'}<span className='activity-category-context'> Progress</span>
        <VoyagerSeasonIcon activity={activity} />
      </p>
      {activityNavigation}
      </div>
      <h2>{activity.trail_name || activity.name}</h2>
      <div className='route-story-meta' aria-label='Progress actions'>
        <button
          className='route-story-back'
          type='button'
          onClick={onBack}
          aria-label='Back to Project Far Point'
        >
          <svg aria-hidden='true' viewBox='0 0 24 24' focusable='false'>
            <path d='M3 10.8 12 3l9 7.8' />
            <path d='M5.5 9.2V21h13V9.2' />
            <path d='M9.5 21v-6.2h5V21' />
          </svg>
        </button>
        {activityDateTime && <span>{activityDateTime}</span>}
        {correctedDistance && <span>Distance: {correctedDistance}</span>}
        {distanceMadeGood && <span>Made good: {distanceMadeGood}</span>}
        <button
          className='route-story-map-link activity-compact-action'
          type='button'
          aria-label='Zoom to Activity'
          title='Zoom to Activity'
          onClick={() => onFocusActivity(activity.id)}
        >
          <ActivityActionContent icon='zoom' label='Zoom to Activity' />
        </button>
        <button
          className='route-story-map-link route-story-progress-link activity-compact-action'
          type='button'
          aria-label='Zoom to Progress'
          title='Zoom to Progress'
          onClick={() => onFocusProgressPosition(activity.id)}
        >
          <ActivityActionContent icon='progress' label='Zoom to Progress' />
        </button>
      </div>
      <dl className='progress-story-facts'>
        <div>
          <dt>Position</dt>
          <dd>
            {position ? formatLatLon(position) : 'Calculating...'} -{' '}
            {nearbyPlaceLabel}
          </dd>
        </div>
        <div>
          <dt>Distance from Start</dt>
          <dd>{progressDistanceLabel}</dd>
        </div>
        <div>
          <dt>Percent Complete</dt>
          <dd>{percentCompleteLabel}</dd>
        </div>
      </dl>
      <div className='progress-story-placeholder'>
        {storyParagraphs.length > 0 ? (
          <div className='route-story-copy'>
            {storyParagraphs.flatMap<ReactNode>((paragraph, index) =>
              renderActivityParagraph(
                paragraph,
                index,
                activityImages,
                openActivityImage,
              ),
            )}
          </div>
        ) : (
          <p>Progress reflections will appear here.</p>
        )}
      </div>
      {isOwner && (
        <section
          className='progress-story-editor'
          aria-label='Progress story editor'
        >
          <div className='progress-story-editor-actions'>
            <button
              className='route-story-map-link'
              type='button'
              onClick={handleGenerateProgressStory}
              disabled={isGeneratingStory || !position}
            >
              {isGeneratingStory ? 'Generating...' : 'Generate Story'}
            </button>
            <button
              className='route-story-map-link'
              type='button'
              onClick={() => setIsEditingStory((currentValue) => !currentValue)}
            >
              {isEditingStory ? 'Close Editor' : 'Edit Story'}
            </button>
            {isEditingStory && (
              <button
                className='route-story-map-link'
                type='button'
                onClick={handleSaveProgressStory}
                disabled={isSavingStory}
              >
                {isSavingStory ? 'Saving...' : 'Save Story'}
              </button>
            )}
          </div>
          {isEditingStory && (
            <textarea
              className='progress-story-draft'
              value={draftStory}
              onChange={(event) => setDraftStory(event.target.value)}
              aria-label='Progress story draft'
            />
          )}
          {storyStatus && <p className='activity-status'>{storyStatus}</p>}
          {storyError && <p className='activity-error'>{storyError}</p>}
          <form
            className='progress-image-upload'
            onSubmit={handleUploadProgressImage}
          >
            <label>
              Image name
              <input
                type='text'
                value={uploadName}
                onChange={(event) => setUploadName(event.target.value)}
                placeholder='e.g. ocean_current'
              />
            </label>
            <label>
              Caption
              <input
                type='text'
                value={uploadCaption}
                onChange={(event) => setUploadCaption(event.target.value)}
                placeholder='Optional caption'
              />
            </label>
            <label>
              Image file
              <input
                type='file'
                accept='image/jpeg,image/png,image/webp,image/gif'
                onChange={(event) =>
                  setUploadFile(event.target.files?.[0] ?? null)
                }
              />
            </label>
            <button
              className='route-story-map-link'
              type='submit'
              disabled={isUploadingImage}
            >
              {isUploadingImage ? 'Uploading...' : 'Upload Image'}
            </button>
          </form>
          {imageUploadStatus && (
            <p className='activity-status'>{imageUploadStatus}</p>
          )}
          {imageUploadError && (
            <p className='activity-error'>{imageUploadError}</p>
          )}
        </section>
      )}
      {activeImage && (
        <ImageLightbox label={activeImage.caption || activeImage.name} onClose={() => setActiveImage(null)}>
          <figure
            className='route-story-lightbox-figure'
            onClick={(event) => event.stopPropagation()}
          >
            <img
              src={activeImageUrl}
              alt={
                activeImage.alt_text || activeImage.caption || activeImage.name
              }
            />
            {activeImage.caption && (
              <figcaption>{activeImage.caption}</figcaption>
            )}
          </figure>
        </ImageLightbox>
      )}
    </article>
  );
}

type JourneySummaryProps = {
  progress: JourneyProgressSummary;
  creditLedger: CreditLedger;
  onCreditOpen: () => void;
};

function getJourneyProgressDetails(distanceKilometers: number) {
  const percentComplete = (distanceKilometers / halfJourneyKilometers) * 100;

  return {
    distanceLabel: formatKilometers(distanceKilometers) ?? '0 km',
    percentLabel: formatPercent(percentComplete),
    progressWidth: `${Math.min(100, Math.max(0, percentComplete))}%`,
  };
}

function JourneySummary({ progress, creditLedger, onCreditOpen }: JourneySummaryProps) {
  const voyagerProgress = getJourneyProgressDetails(progress.Voyager);
  const farPointProgress = getJourneyProgressDetails(
    progress['Far Point Trail'],
  );

  return (
    <aside className='journey-summary' aria-label='Project route summary'>
      <div className='summary-item summary-voyager'>
        <div className='journey-summary-heading'><span className='summary-kicker journey-voyager'>Voyager</span><ExtraCreditLink ledger={creditLedger} journey='Voyager' onOpen={onCreditOpen} /></div>
        <span className='summary-label'>New Zealand to Spain</span>
        <span className='summary-progress-text'>
          <strong>{voyagerProgress.distanceLabel}</strong> of 20,038 km
          completed <strong>({voyagerProgress.percentLabel})</strong>
        </span>
        <span className='summary-progress' aria-hidden='true'>
          <span
            className='summary-progress-fill summary-progress-voyager'
            style={{ width: voyagerProgress.progressWidth }}
          />
        </span>
      </div>
      <div className='summary-item summary-far-point'>
        <div className='journey-summary-heading'><span className='summary-kicker journey-far-point'>Far Point Trail</span><ExtraCreditLink ledger={creditLedger} journey='Far Point Trail' onOpen={onCreditOpen} /></div>
        <span className='summary-label'>New Zealand to Spain</span>
        <span className='summary-progress-text'>
          <strong>{farPointProgress.distanceLabel}</strong> of 20,038 km
          completed <strong>({farPointProgress.percentLabel})</strong>
        </span>
        <span className='summary-progress' aria-hidden='true'>
          <span
            className='summary-progress-fill summary-progress-far-point'
            style={{ width: farPointProgress.progressWidth }}
          />
        </span>
      </div>
      <div className='summary-route'>
        <span className='route-dot route-dot-start' />
        <span className='route-line route-line-voyager' />
        <span className='route-dot route-dot-middle' />
        <span className='route-line route-line-far-point' />
        <span className='route-dot route-dot-end' />
      </div>
    </aside>
  );
}

function CharityPanel() {
  return (
    <aside className='charity-panel' aria-label='Charity donations'>
      <p className='charity-kicker'>Future fundraiser</p>
      <p className='charity-copy'>
        Members will be able to support trail stewardship through a partner
        charity, likely the Great Divide Trail Association.
      </p>
      <div className='charity-stats' aria-label='Donation impact'>
        <span>
          <strong>0</strong> members
        </span>
        <span>
          <strong>$0</strong> donated
        </span>
      </div>
      <a className='donate-link' href='#donate' aria-disabled='true'>
        Donate
      </a>
    </aside>
  );
}

function getActivityDistanceValue(activity: ProjectActivity) {
  const value = Number(activity.corrected_distance);

  return Number.isFinite(value) ? value : 0;
}

function getActivityDateValue(activity: ProjectActivity) {
  if (!activity.started_at) {
    return 0;
  }

  const value = new Date(activity.started_at).getTime();

  return Number.isNaN(value) ? 0 : value;
}

function getActivityDisplayName(activity: ProjectActivity) {
  return activity.trail_name || activity.name;
}

function getActivityLocationLabel(activity: ProjectActivity) {
  return [
    activity.city,
    activity.province ?? activity.state,
    activity.country,
    activity.continent,
  ]
    .filter(Boolean)
    .join(', ');
}

function uniqueSorted(values: Array<string | null | undefined>) {
  return Array.from(
    new Set(values.filter((value): value is string => Boolean(value?.trim()))),
  ).sort((left, right) => left.localeCompare(right));
}

function ActivitiesPanel({ onActivitySelect, activityRevision, active }: SearchPanelProps & { active: boolean }) {
  const [activities, setActivities] = useState<ProjectActivity[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    setLoading(true); setError('');
    void (async () => {
      try {
        if (!supabase) throw new Error('Activities are unavailable.');
        const query = (columns: string) => supabase!.from('project_activities').select(columns)
          .in('pfp_type', ['Voyager', 'Far Point Trail']).is('superseded_by_activity_id', null)
          .order('started_at', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(20).returns<ProjectActivity[]>();
        let result = await query(projectActivitySelectColumns);
        if (isMissingProgressStoryColumnError(result.error)) result = await query(projectActivityBaseSelectColumns);
        if (result.error) throw result.error;
        if (!cancelled) setActivities((result.data ?? []) as ProjectActivity[]);
      } catch {
        if (!cancelled) { setActivities([]); setError('Could not load recent activities.'); }
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [active, activityRevision, attempt]);

  if (searchOpen) return <div className='activities-search'>
    <button className='search-clear-button activities-back' type='button' onClick={() => setSearchOpen(false)}>Back to Activities</button>
    <SearchPanel onActivitySelect={onActivitySelect} activityRevision={activityRevision} />
  </div>;
  return <section className='search-panel activities-panel' aria-label='Recent activities'>
    <div className='search-panel-header'>
      <div><p className='eyebrow'>Activities</p><h2>Latest Activities</h2></div>
      <button className='search-clear-button' type='button' onClick={() => setSearchOpen(true)}>Search</button>
    </div>
    <p className='activities-intro'>The 20 most recent activities across Voyager and Far Point Trail, newest first.</p>
    {loading ? <p role='status'>Loading activities…</p> : error ? <div role='alert'>
      <p className='search-error'>{error}</p><button className='search-clear-button' type='button' onClick={() => setAttempt(value => value + 1)}>Retry</button>
    </div> : activities.length === 0 ? <p>No activities yet.</p> : <div className='search-results'>
      {activities.map(activity => <button className={`search-result activities-result ${activity.pfp_type === 'Far Point Trail' ? 'activities-far-point' : 'activities-voyager'}`}
        type='button' key={activity.id} onClick={() => onActivitySelect(activity)}>
        <span className='activities-journey'>{activity.pfp_type}</span>
        <span className='search-result-name'>{getActivityDisplayName(activity)}</span>
        <span className='search-result-meta'>
          {activity.started_at && <span>{formatActivityDateTime(activity.started_at)}</span>}
          {formatKilometers(activity.corrected_distance) && <span>{formatKilometers(activity.corrected_distance)}</span>}
          {activity.sport_type && <span>{activity.sport_type}</span>}
          {getActivityLocationLabel(activity) && <span>{getActivityLocationLabel(activity)}</span>}
        </span>
      </button>)}
    </div>}
  </section>;
}

function SearchPanel({ onActivitySelect, activityRevision }: SearchPanelProps) {
  const [activities, setActivities] = useState<ProjectActivity[]>([]);
  const [projectPath, setProjectPath] = useState<ProjectPathFilter>('');
  const [nameQuery, setNameQuery] = useState('');
  const [continent, setContinent] = useState('');
  const [country, setCountry] = useState('');
  const [region, setRegion] = useState('');
  const [city, setCity] = useState('');
  const [keywordQuery, setKeywordQuery] = useState('');
  const [sortField, setSortField] = useState<SearchSortField>('date');
  const [sortDirection, setSortDirection] =
    useState<SearchSortDirection>('desc');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let isCancelled = false;

    if (!supabase) {
      return;
    }

    setIsLoading(true);
    setError('');

    async function loadSearchActivities() {
      try {
        if (!supabase) {
          return;
        }

        const searchResult = await supabase
          .from('project_activities')
          .select(projectActivitySelectColumns)
          .or(
            'geometry_simplified_medium.not.is.null,geometry_geojson.not.is.null',
          );
        let data = searchResult.data as ProjectActivity[] | null;
        let error: unknown = searchResult.error;

        if (isMissingProgressStoryColumnError(error)) {
          const fallbackResult = await supabase
            .from('project_activities')
            .select(projectActivityBaseSelectColumns)
            .or(
              'geometry_simplified_medium.not.is.null,geometry_geojson.not.is.null',
            );

          data = fallbackResult.data as ProjectActivity[] | null;
          error = fallbackResult.error;
        }

        if (isCancelled) {
          return;
        }

        if (error) {
          setError('Could not load activities for search.');
          setActivities([]);
          return;
        }

        setActivities((data ?? []) as ProjectActivity[]);
      } catch {
        if (!isCancelled) {
          setError('Could not load activities for search.');
          setActivities([]);
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    loadSearchActivities();

    return () => {
      isCancelled = true;
    };
  }, [activityRevision]);

  const pathActivities = useMemo(
    () =>
      projectPath
        ? activities.filter((activity) => activity.pfp_type === projectPath)
        : [],
    [activities, projectPath],
  );
  const availableNames = useMemo(
    () =>
      uniqueSorted(
        pathActivities.flatMap((activity) => [
          activity.name,
          activity.trail_name,
        ]),
      ),
    [pathActivities],
  );
  const availableContinents = useMemo(
    () => uniqueSorted(pathActivities.map((activity) => activity.continent)),
    [pathActivities],
  );
  const continentActivities = useMemo(
    () =>
      continent
        ? pathActivities.filter((activity) => activity.continent === continent)
        : pathActivities,
    [continent, pathActivities],
  );
  const availableCountries = useMemo(
    () => uniqueSorted(continentActivities.map((activity) => activity.country)),
    [continentActivities],
  );
  const countryActivities = useMemo(
    () =>
      country
        ? continentActivities.filter((activity) => activity.country === country)
        : continentActivities,
    [continentActivities, country],
  );
  const regionField = country === 'Canada' ? 'province' : 'state';
  const regionLabel = country === 'Canada' ? 'Province' : 'State';
  const canFilterRegion = country === 'Canada' || country === 'United States';
  const availableRegions = useMemo(
    () =>
      canFilterRegion
        ? uniqueSorted(
            countryActivities.map((activity) => activity[regionField]),
          )
        : [],
    [canFilterRegion, countryActivities, regionField],
  );
  const regionActivities = useMemo(
    () =>
      canFilterRegion && region
        ? countryActivities.filter(
            (activity) => activity[regionField] === region,
          )
        : countryActivities,
    [canFilterRegion, countryActivities, region, regionField],
  );
  const availableCities = useMemo(
    () => uniqueSorted(regionActivities.map((activity) => activity.city)),
    [regionActivities],
  );
  const keywordTerms = useMemo(
    () =>
      keywordQuery
        .split(',')
        .map((keyword) => keyword.trim().toLowerCase())
        .filter(Boolean),
    [keywordQuery],
  );
  const filteredActivities = useMemo(() => {
    if (!projectPath) {
      return [];
    }

    const cleanNameQuery = nameQuery.trim().toLowerCase();

    return pathActivities
      .filter((activity) => {
        if (cleanNameQuery) {
          const searchableName = [activity.name, activity.trail_name]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();

          if (!searchableName.includes(cleanNameQuery)) {
            return false;
          }
        }

        if (continent && activity.continent !== continent) {
          return false;
        }

        if (country && activity.country !== country) {
          return false;
        }

        if (canFilterRegion && region && activity[regionField] !== region) {
          return false;
        }

        if (city && activity.city !== city) {
          return false;
        }

        if (keywordTerms.length > 0) {
          const searchableText = [
            activity.name,
            activity.trail_name,
            activity.text_description,
            activity.city,
            activity.state,
            activity.province,
            activity.country,
            activity.continent,
            activity.sport_type,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();

          return keywordTerms.some((keyword) =>
            searchableText.includes(keyword),
          );
        }

        return true;
      })
      .sort((left, right) => {
        let comparison = 0;

        if (sortField === 'date') {
          comparison = getActivityDateValue(left) - getActivityDateValue(right);
        } else if (sortField === 'distance') {
          comparison =
            getActivityDistanceValue(left) - getActivityDistanceValue(right);
        } else if (sortField === 'name') {
          comparison = getActivityDisplayName(left).localeCompare(
            getActivityDisplayName(right),
          );
        } else {
          comparison = getActivityLocationLabel(left).localeCompare(
            getActivityLocationLabel(right),
          );
        }

        return sortDirection === 'asc' ? comparison : -comparison;
      });
  }, [
    canFilterRegion,
    city,
    continent,
    country,
    keywordTerms,
    nameQuery,
    pathActivities,
    projectPath,
    region,
    regionField,
    sortDirection,
    sortField,
  ]);

  function handleProjectPathChange(
    nextProjectPath: Exclude<ProjectPathFilter, ''>,
  ) {
    setProjectPath(nextProjectPath);
    setContinent('');
    setCountry('');
    setRegion('');
    setCity('');
  }

  function handleContinentChange(value: string) {
    setContinent(value);
    setCountry('');
    setRegion('');
    setCity('');
  }

  function handleCountryChange(value: string) {
    setCountry(value);
    setRegion('');
    setCity('');
  }

  function handleRegionChange(value: string) {
    setRegion(value);
    setCity('');
  }

  function handleClearFilters() {
    setNameQuery('');
    setContinent('');
    setCountry('');
    setRegion('');
    setCity('');
    setKeywordQuery('');
    setSortField('date');
    setSortDirection('desc');
  }

  return (
    <section className='search-panel' aria-label='Search activities'>
      <div className='search-panel-header'>
        <div>
          <p className='eyebrow'>Search</p>
          <h2>Find an Activity</h2>
        </div>
        <button
          className='search-clear-button'
          type='button'
          onClick={handleClearFilters}
        >
          Clear
        </button>
      </div>

      <div className='search-path-toggle' aria-label='Project path'>
        <button
          className={projectPath === 'Voyager' ? 'search-path-active' : ''}
          type='button'
          onClick={() => handleProjectPathChange('Voyager')}
        >
          Voyager
        </button>
        <button
          className={
            projectPath === 'Far Point Trail' ? 'search-path-active' : ''
          }
          type='button'
          onClick={() => handleProjectPathChange('Far Point Trail')}
        >
          Far Point Trail
        </button>
      </div>

      {!projectPath && (
        <p className='search-empty-state'>
          Choose Voyager or Far Point Trail to start searching.
        </p>
      )}

      {projectPath && (
        <>
          <div className='search-controls'>
            <label className='search-field search-field-wide'>
              <span>Activity name</span>
              <input
                value={nameQuery}
                onChange={(event) => setNameQuery(event.target.value)}
                list='activity-name-options'
                placeholder='Start typing an activity name'
              />
              <datalist id='activity-name-options'>
                {availableNames.slice(0, 250).map((name) => (
                  <option value={name} key={name} />
                ))}
              </datalist>
            </label>

            <label className='search-field'>
              <span>Continent</span>
              <select
                value={continent}
                onChange={(event) => handleContinentChange(event.target.value)}
              >
                <option value=''>Any continent</option>
                {availableContinents.map((value) => (
                  <option value={value} key={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>

            <label className='search-field'>
              <span>Country</span>
              <select
                value={country}
                onChange={(event) => handleCountryChange(event.target.value)}
              >
                <option value=''>Any country</option>
                {availableCountries.map((value) => (
                  <option value={value} key={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>

            {canFilterRegion && (
              <label className='search-field'>
                <span>{regionLabel}</span>
                <select
                  value={region}
                  onChange={(event) => handleRegionChange(event.target.value)}
                >
                  <option value=''>Any {regionLabel.toLowerCase()}</option>
                  {availableRegions.map((value) => (
                    <option value={value} key={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className='search-field'>
              <span>City</span>
              <select
                value={city}
                onChange={(event) => setCity(event.target.value)}
              >
                <option value=''>Any city</option>
                {availableCities.map((value) => (
                  <option value={value} key={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>

            <label className='search-field search-field-wide'>
              <span>Keywords</span>
              <input
                value={keywordQuery}
                onChange={(event) => setKeywordQuery(event.target.value)}
                placeholder='alpha, bravo, charlie'
              />
            </label>

            <label className='search-field'>
              <span>Sort by</span>
              <select
                value={sortField}
                onChange={(event) =>
                  setSortField(event.target.value as SearchSortField)
                }
              >
                <option value='date'>Date</option>
                <option value='distance'>Distance</option>
                <option value='name'>Name</option>
                <option value='location'>Location</option>
              </select>
            </label>

            <label className='search-field'>
              <span>Order</span>
              <select
                value={sortDirection}
                onChange={(event) =>
                  setSortDirection(event.target.value as SearchSortDirection)
                }
              >
                <option value='desc'>Descending</option>
                <option value='asc'>Ascending</option>
              </select>
            </label>
          </div>

          <div className='search-results-header'>
            <span>
              {isLoading
                ? 'Loading activities...'
                : `${filteredActivities.length.toLocaleString()} result${
                    filteredActivities.length === 1 ? '' : 's'
                  }`}
            </span>
            {error && <span className='search-error'>{error}</span>}
          </div>

          <div className='search-results' role='list'>
            {filteredActivities.slice(0, 150).map((activity) => {
              const distance = formatKilometers(activity.corrected_distance);
              const date = formatActivityDateTime(activity.started_at);
              const location = getActivityLocationLabel(activity);

              return (
                <button
                  className='search-result'
                  type='button'
                  role='listitem'
                  key={activity.id}
                  onClick={() => onActivitySelect(activity)}
                >
                  <span className='search-result-name'>
                    {getActivityDisplayName(activity)}
                  </span>
                  <span className='search-result-meta'>
                    {date && <span>{date}</span>}
                    {distance && <span>{distance}</span>}
                    {location && <span>{location}</span>}
                  </span>
                </button>
              );
            })}

            {!isLoading && filteredActivities.length === 0 && (
              <p className='search-empty-state'>
                No activities match those filters.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function App() {
  const session = useSupabaseSession();
  const creditLedger = useCreditLedger();
  const [activityRevision, setActivityRevision] = useState(0);
  const [activitiesAtClick, setActivitiesAtClick] = useState<{ activities: SelectedProjectActivity[]; mode: ActivityPanelMode } | null>(null);
  const cycleFocus = useRef<'previous' | 'next' | null>(null);
  const editedActivities = useRef(new globalThis.Map<string, SelectedProjectActivity>());
  const [creditOpen, setCreditOpen] = useState(false);
  const mobileShellRef = useRef<HTMLElement | null>(null);
  const isDraggingMapControl = useRef(false);
  const mapControlStart = useRef({ x: 0, y: 0 });
  const hasMovedMapControl = useRef(false);
  const mapDirectionHintTimer = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const [showMapDirectionHint, setShowMapDirectionHint] = useState(false);
  const [mapControlReleased, setMapControlReleased] = useState(false);

  useEffect(
    () => () => {
      if (mapDirectionHintTimer.current !== null) {
        clearTimeout(mapDirectionHintTimer.current);
      }
    },
    [],
  );
  const [selectedActivity, setSelectedActivity] =
    useState<SelectedProjectActivity | null>(null);
  const [activityPanelMode, setActivityPanelMode] =
    useState<ActivityPanelMode>('story');
  const [allProjectActivities, setAllProjectActivities] = useState<
    ProjectActivity[]
  >([]);
  const [selectedActivityAnimationKey, setSelectedActivityAnimationKey] =
    useState(0);
  const [mobileMode, setMobileMode] = useState<MobileMode>('project');
  const [showMapHandleHint, setShowMapHandleHint] = useState(true);
  const [mobileMapHeight, setMobileMapHeight] = useState(48);
  const [mobileMapControlX, setMobileMapControlX] = useState(94);
  const [mobileMapOpacity, setMobileMapOpacity] = useState(1);
  const [desktopContentTab, setDesktopContentTab] =
    useState<DesktopContentTab>('story');
  const [mapFocusActivityId, setMapFocusActivityId] = useState<string | null>(
    null,
  );
  const [mapFocusActivityKey, setMapFocusActivityKey] = useState(0);
  const [mapProgressFocusActivityId, setMapProgressFocusActivityId] = useState<
    string | null
  >(null);
  const [mapProgressFocusActivityKey, setMapProgressFocusActivityKey] =
    useState(0);
  const [showLogoLightbox, setShowLogoLightbox] = useState(false);
  const resetContentScroll = useCallback(() => {
    const shell = mobileShellRef.current;
    if (!shell) return;
    shell.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    shell
      .querySelectorAll<HTMLElement>('.intro, .desktop-search-content')
      .forEach((panel) => {
        panel.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      });
  }, []);

  // Reset after the new content commits, before it is painted. Activity keys
  // also cover selecting the same map activity again; auth updates do not reset it.
  useLayoutEffect(() => {
    resetContentScroll();
  }, [
    selectedActivity?.id,
    selectedActivityAnimationKey,
    activityPanelMode,
    mobileMode,
    desktopContentTab,
    resetContentScroll,
  ]);
  const [isGlobeReady, setIsGlobeReady] = useState(false);
  const recentActivity = useMemo(() => {
    return allProjectActivities.reduce<ProjectActivity | null>((latest, activity) => {
      if (createActivityPaths(activity).length === 0) return latest;
      const uploadedAt = Date.parse(activity.created_at ?? '') || 0;
      const latestUploadedAt = Date.parse(latest?.created_at ?? '') || 0;
      return !latest || uploadedAt > latestUploadedAt ? activity : latest;
    }, null);
  }, [allProjectActivities]);
  const logoUrl = `${import.meta.env.BASE_URL}ProjectFarPoint.png`;
  const progressPositionsByActivityId = useMemo(() => {
    return new globalThis.Map(
      createProgressPositions(allProjectActivities, creditLedger.entries).map((progressPosition) => [
        progressPosition.activity.id,
        progressPosition,
      ]),
    );
  }, [allProjectActivities, creditLedger.entries]);
  const journeyProgress = useMemo(
    () => {
      const summary = createJourneyProgressSummary(allProjectActivities);
      summary.Voyager += creditLedger.summary.destinations.Voyager;
      summary['Far Point Trail'] += creditLedger.summary.destinations['Far Point Trail'];
      return summary;
    },
    [allProjectActivities, creditLedger.summary.destinations.Voyager, creditLedger.summary.destinations['Far Point Trail']],
  );
  const animatedJourneyProgress = useAnimatedJourneyProgress(
    journeyProgress,
    allProjectActivities.length > 0 || creditLedger.entries.length > 0,
  );
  const selectedProgressPosition = selectedActivity
    ? (progressPositionsByActivityId.get(selectedActivity.id) ?? null)
    : null;

  useEffect(() => {
    let isCancelled = false;

    if (!supabase) {
      setAllProjectActivities([]);
      return;
    }

    async function loadProgressActivities() {
      if (!supabase) {
        return;
      }

      const progressActivitiesResult = await supabase
        .from('project_activities')
        .select(projectActivitySelectColumns);
      let data = progressActivitiesResult.data as ProjectActivity[] | null;
      let error: unknown = progressActivitiesResult.error;

      if (isMissingProgressStoryColumnError(error)) {
        const fallbackResult = await supabase
          .from('project_activities')
          .select(projectActivityBaseSelectColumns);

        data = fallbackResult.data as ProjectActivity[] | null;
        error = fallbackResult.error;
      }

      if (isCancelled) {
        return;
      }

      if (error) {
        console.error('Could not load progress activities.', error);
        setAllProjectActivities([]);
        return;
      }

      setAllProjectActivities((data ?? []) as ProjectActivity[]);
    }

    loadProgressActivities();

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedActivity) {
      return;
    }

    const refreshedActivity = allProjectActivities.find(
      (activity) => activity.id === selectedActivity.id,
    );

    if (
      refreshedActivity &&
      refreshedActivity.progress_story !== selectedActivity.progress_story
    ) {
      setSelectedActivity(refreshedActivity);
    }
  }, [allProjectActivities, selectedActivity]);

  const applyMobileMapPreset = useCallback(
    (preset: typeof mobileMapStoryPreset | typeof mobileMapFocusPreset) => {
      setMobileMapHeight(preset.height);
      setMobileMapControlX(preset.controlX);
      setMobileMapOpacity(preset.opacity);
    },
    [],
  );

  const toggleMobileMapPreset = useCallback(() => {
    const isFocusedMap = mobileMapHeight >= 58 && mobileMapOpacity > 0.85;

    applyMobileMapPreset(
      isFocusedMap ? mobileMapStoryPreset : mobileMapFocusPreset,
    );
  }, [applyMobileMapPreset, mobileMapHeight, mobileMapOpacity]);

  const updateMobileMapFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const viewportWidth = Math.max(window.innerWidth, 1);
      const viewportHeight = Math.max(window.innerHeight, 1);
      const nextControlX = Math.min(
        mobileMapControlMaxX,
        Math.max(mobileMapControlMinX, (clientX / viewportWidth) * 100),
      );
      const nextHeight = Math.min(
        76,
        Math.max(10, ((viewportHeight - clientY) / viewportHeight) * 100),
      );
      const opacityProgress =
        (nextControlX - mobileMapControlMinX) /
        (mobileMapControlMaxX - mobileMapControlMinX);
      const nextOpacity =
        mobileMapOpacityMin +
        opacityProgress * (mobileMapOpacityMax - mobileMapOpacityMin);

      setMobileMapHeight(nextHeight);
      setMobileMapControlX(nextControlX);
      setMobileMapOpacity(nextOpacity);
    },
    [],
  );

  function handleMobileMapControlPointerDown(
    event: React.PointerEvent<HTMLButtonElement>,
  ) {
    isDraggingMapControl.current = true;
    hasMovedMapControl.current = false;
    mapControlStart.current = {
      x: event.clientX,
      y: event.clientY,
    };
    setShowMapHandleHint(false);
    setShowMapDirectionHint(true);
    setMapControlReleased(false);
    if (mapDirectionHintTimer.current !== null) {
      clearTimeout(mapDirectionHintTimer.current);
      mapDirectionHintTimer.current = null;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    updateMobileMapFromPointer(event.clientX, event.clientY);
  }

  function handleMobileMapControlPointerMove(
    event: React.PointerEvent<HTMLButtonElement>,
  ) {
    if (!isDraggingMapControl.current) {
      return;
    }

    if (
      Math.hypot(
        event.clientX - mapControlStart.current.x,
        event.clientY - mapControlStart.current.y,
      ) > 7
    ) {
      hasMovedMapControl.current = true;
    }

    updateMobileMapFromPointer(event.clientX, event.clientY);
  }

  function handleMobileMapControlPointerUp(
    event: React.PointerEvent<HTMLButtonElement>,
  ) {
    isDraggingMapControl.current = false;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (!hasMovedMapControl.current) {
      toggleMobileMapPreset();
    }

    setMapControlReleased(true);
    if (mapDirectionHintTimer.current !== null) {
      clearTimeout(mapDirectionHintTimer.current);
    }
    mapDirectionHintTimer.current = setTimeout(() => {
      setShowMapDirectionHint(false);
      mapDirectionHintTimer.current = null;
    }, 2000);
  }

  const handleMobileModeChange = useCallback((nextMode: MobileMode) => {
    setMobileMode(nextMode);
    resetContentScroll();
  }, [resetContentScroll]);

  const handleActivitySelect = useCallback(
    (activity: SelectedProjectActivity) => {
      setActivitiesAtClick(null);
      cycleFocus.current = null;
      setSelectedActivity(editedActivities.current.get(activity.id) ?? activity);
      setActivityPanelMode('story');
      setSelectedActivityAnimationKey((currentKey) => currentKey + 1);
      setMobileMode('project');
      setDesktopContentTab('story');
    },
    [],
  );
  const handleProgressActivitySelect = useCallback(
    (activity: SelectedProjectActivity) => {
      setActivitiesAtClick(null);
      cycleFocus.current = null;
      setSelectedActivity(editedActivities.current.get(activity.id) ?? activity);
      setActivityPanelMode('progress');
      setSelectedActivityAnimationKey((currentKey) => currentKey + 1);
      setMobileMode('project');
      setDesktopContentTab('story');
    },
    [],
  );
  const handleMapActivitiesSelect = useCallback((activities: SelectedProjectActivity[], mode: ActivityPanelMode) => {
    if (!activities.length) { setActivitiesAtClick(null); cycleFocus.current = null; return; }
    if (mode === 'progress') handleProgressActivitySelect(activities[0]);
    else handleActivitySelect(activities[0]);
    setActivitiesAtClick(activities.length > 1 ? { activities, mode } : null);
  }, [handleActivitySelect, handleProgressActivitySelect]);
  const clickActivityIndex = activitiesAtClick?.activities.findIndex(activity => activity.id === selectedActivity?.id) ?? -1;
  const activityNavigation = activitiesAtClick && clickActivityIndex >= 0 ? <ActivityOverlapNavigator
    index={clickActivityIndex} count={activitiesAtClick.activities.length} restoreFocus={cycleFocus}
    onCycle={direction => {
      const index = cycleActivityIndex(clickActivityIndex, direction, activitiesAtClick.activities.length);
      const activity = activitiesAtClick.activities[index];
      setSelectedActivity(editedActivities.current.get(activity.id) ?? activity);
      setActivityPanelMode(activitiesAtClick.mode);
    }}
  /> : null;
  const handleSearchActivitySelect = useCallback(
    (activity: ProjectActivity) => {
      handleActivitySelect(activity);
      setMapFocusActivityId(activity.id);
      setMapFocusActivityKey((currentKey) => currentKey + 1);
    },
    [handleActivitySelect],
  );
  const handleRecentActivity = useCallback(() => {
    if (!recentActivity) return;
    handleActivitySelect(recentActivity);
    setMapFocusActivityId(recentActivity.id);
    setMapFocusActivityKey((currentKey) => currentKey + 1);
  }, [recentActivity, handleActivitySelect]);
  const handleActivityFocus = useCallback((activityId: string) => {
    setActivityPanelMode('story');
    setMapFocusActivityId(activityId);
    setMapFocusActivityKey((currentKey) => currentKey + 1);
  }, []);
  const handleProgressPositionFocus = useCallback((activityId: string) => {
    setActivityPanelMode('progress');
    setMapProgressFocusActivityId(activityId);
    setMapProgressFocusActivityKey((currentKey) => currentKey + 1);
  }, []);
  const handleBackToIntro = useCallback(() => {
    setSelectedActivity(null);
    setActivitiesAtClick(null);
    cycleFocus.current = null;
    setActivityPanelMode('story');
  }, []);
  const handleProgressStorySaved = useCallback(
    (activity: SelectedProjectActivity) => {
      editedActivities.current.set(activity.id, activity);
      setActivityRevision(value => value + 1);
      setSelectedActivity(activity);
      setAllProjectActivities((currentActivities) =>
        currentActivities.map((currentActivity) =>
          currentActivity.id === activity.id
            ? {
                ...currentActivity,
                ...activity,
              }
            : currentActivity,
        ),
      );
    },
    [],
  );
  const handleGlobeReadyChange = useCallback((isReady: boolean) => {
    setIsGlobeReady(isReady);
  }, []);
  const handleDesktopContentTabChange = useCallback(
    (nextTab: DesktopContentTab) => {
      setDesktopContentTab(nextTab);
      resetContentScroll();
    },
    [resetContentScroll],
  );
  const appStyle = {
    '--mobile-map-height': mobileMapHeight,
    '--mobile-map-control-x': mobileMapControlX,
    '--mobile-map-opacity': mobileMapOpacity,
  } as CSSProperties;
  const searchParams = new URLSearchParams(window.location.search);
  const adminPage = searchParams.get('adminPage');

  if (adminPage === 'addActivity') {
    return <AddActivityPage session={session} />;
  }
  if (adminPage === 'importTrail') {
    return (
      <ImportTrailPage
        authorized={isProjectOwner(session)}
        account={<AuthPanel session={session} />}
      />
    );
  }

  return (
    <main ref={mobileShellRef} className={`welcome-page mobile-mode-${mobileMode}`} style={appStyle}>
      <div className='mobile-shell-header'>
        <div className='mobile-brand-heading'>
          <button
            className='brand-mark brand-mark-button'
            type='button'
            onClick={() => setShowLogoLightbox(true)}
            aria-label='Open Project Far Point logo'
          >
            <img
              className='brand-art'
              src={logoUrl}
              alt='Project FarPoint logo with planet Earth in space'
            />
          </button>
          <div className='brand-title'>
            <p className='mobile-brand-title'>Project Far Point</p>
            <p className='brand-tagline'>New Zealand to Spain x 2</p>
          </div>
        </div>
        <div className='mobile-nav-account'>
          <AuthPanel session={session} />
          {SHOW_FUNDRAISER && (
            <button
              className={mobileMode === 'donate' ? 'mobile-mode-active' : ''}
              type='button'
              onClick={() => handleMobileModeChange('donate')}
            >
              Donate
            </button>
          )}
        </div>
      </div>
      <nav className='mobile-mode-nav' aria-label='Mobile view'>
        <button
          className={mobileMode === 'project' ? 'mobile-mode-active' : ''}
          type='button'
          onClick={() => handleMobileModeChange('project')}
        >
          Project Far Point
        </button>
        <button
          className={mobileMode === 'progress' ? 'mobile-mode-active' : ''}
          type='button'
          onClick={() => handleMobileModeChange('progress')}
        >
          Progress
        </button>
        <button
          className={mobileMode === 'search' ? 'mobile-mode-active' : ''}
          type='button'
          onClick={() => handleMobileModeChange('search')}
        >
          Activities
        </button>
      </nav>
      <section
        className='welcome-copy-panel'
        aria-labelledby='welcome-title'
      >
        <MobileOwnerActions session={session} />
        <header className='brand-header'>
          <div className='brand-heading'>
            <button
              className='brand-mark brand-mark-button'
              type='button'
              onClick={() => setShowLogoLightbox(true)}
              aria-label='Open Project Far Point logo'
            >
              <img
                className='brand-art'
                src={logoUrl}
                alt='Project FarPoint logo with planet Earth in space'
              />
            </button>
            <div className='brand-title'>
              <h1 id='welcome-title'>Project Far Point</h1>
              <p className='brand-tagline'>New Zealand to Spain x 2</p>
            </div>
          </div>
          <AuthPanel session={session} />
        </header>
        <div className='content-navigation'>
          <div
            className='desktop-content-tabs'
            role='tablist'
            aria-label='Project content'
          >
            <button
              className={
                desktopContentTab === 'story' ? 'desktop-content-tab-active' : ''
              }
              type='button'
              role='tab'
              aria-selected={desktopContentTab === 'story'}
              onClick={() => handleDesktopContentTabChange('story')}
            >
              Story
            </button>
            <button
              className={
                desktopContentTab === 'search' ? 'desktop-content-tab-active' : ''
              }
              type='button'
              role='tab'
              aria-selected={desktopContentTab === 'search'}
              onClick={() => handleDesktopContentTabChange('search')}
            >
              Activities
            </button>
          </div>
          <button
            className='recent-activity-button'
            type='button'
            onClick={handleRecentActivity}
            disabled={!recentActivity || !isGlobeReady}
            title='Select and zoom to the most recently uploaded activity'
          >
            Recent Activity
          </button>
        </div>
        <button
          className='recent-activity-button recent-activity-mobile-button'
          type='button'
          onClick={handleRecentActivity}
          disabled={!recentActivity || !isGlobeReady}
        >
          Recent Activity
        </button>
        <article
          className={`intro${desktopContentTab === 'search' ? ' intro-hidden-desktop' : ''}`}
        >
          {selectedActivity && activityPanelMode === 'progress' ? (
            <ProgressStory
              key={`${selectedActivity.id}-${selectedActivityAnimationKey}-progress`}
              activity={selectedActivity}
              activityNavigation={activityNavigation}
              progressPosition={selectedProgressPosition}
              session={session}
              onBack={handleBackToIntro}
              onFocusActivity={handleActivityFocus}
              onFocusProgressPosition={handleProgressPositionFocus}
              onProgressStorySaved={handleProgressStorySaved}
              isArriving
            />
          ) : selectedActivity ? (
            <ActivityStory
              key={`${selectedActivity.id}-${selectedActivityAnimationKey}-story`}
              activity={selectedActivity}
              activityNavigation={activityNavigation}
              session={session}
              onActivitySaved={handleProgressStorySaved}
              onBack={handleBackToIntro}
              onFocusActivity={handleActivityFocus}
              onFocusProgressPosition={handleProgressPositionFocus}
              isArriving
            />
          ) : (
            <div className='welcome-copy'>
              <h2>OVERVIEW</h2>
              <p>
                Project Far Point is a geo-blog documenting my multi-year
                retirement-dream of walking a cumulative
                distance equal to the circumference of the Earth: 40,076
                kilometers (24,902 miles). Over that time, thousands of
                excursions will become the real-world steps for two
                imagined journeys -{' '}
                <strong className='journey-voyager'>Voyager</strong> and the
                <strong className='journey-far-point'>
                  {' '}
                  Far Point Trail
                </strong>. The <i>virtual</i> paths for Voyager and the Far
                Point Trail start in the Southern Alps of New Zealand midway
                along the 3000 km Te Araroa Trail; from that point, two great
                semi-circles traveling in exact opposite directions wrap
                completely around Earth to the FAR POINT of the planet in Spain.
                The virtual paths reunite after 20,038 km each along the famed
                Camino de Santiago at the exact antipode of the Te Araroa
                Trail's starting point in New Zealand.
              </p>

              <p>
                <strong className='journey-voyager'>Voyager</strong> is named
                after the NASA space probes launched in 1977. Now over 26
                billion kilometers from Earth, Voyager 1 is the most distant
                human-made object and the first to explore interstellar space.
                The real-world goal for Project Far Point's Voyager is to live
                up to its namesake - to go far and boldly explore. Voyager will
                visit all 50 US states, 12 Canadian provinces and territories,
                24 countries, and 100 state and national parks located
                throughout the world. With each new adventure, Voyager's
                progress path will grow on the globe, bringing it closer to its
                destination and creating a tapestry of stories, photos, and
                videos along the way.
              </p>
              <p>
                The second part of the project, the{' '}
                <strong className='journey-far-point'> Far Point Trail</strong>,
                is Voyager's wild twin. The Far Point Trail is a wilderness trek
                linking some of North America's most iconic long-distance
                trails. In Canada the route connects the Great Divide Trail and
                the Trans Canada Trail, by following the legendary paddle
                strokes of David Thompson down the Columbia River. In the United
                States, the route connects sections of the Pacific Northwest
                Trail, the Continental Divide Trail, the Arizona Trail, the
                Pacific Crest Trail, and the Oregon and California Coast trails.
              </p>
              <p>
                With patience and endurance, Voyager and the Far Point Trail
                will one day combine to complete a full <i>virtual </i>{' '}
                circumnavigation of the Earth. You can explore the map and
                activities by clicking on the routes and markers and follow
                along as the progress paths grow with each new walk. You will
                find photos, videos, and stories from the adventures, as well as
                reflections on the experience of connecting with the world
                through travel and imagination.
              </p>
              <p>
                The destination may be years away, but the adventure begins with
                the next step. I invite you to follow along and share in my
                journey.
              </p>
              <p>
                <strong> River Madsen - November 2026</strong>
              </p>
              <div>
                <h2>RULES</h2>
                <ol>
                  <li>
                    <strong>Permitted Activities:</strong>{' '}
                    Only outdoor walking, hiking, running, and snowshoeing qualify
                    for direct distance credit on Voyager and the Far Point
                    Trail. Kayaking, rafting, and skiing do not qualify
                    for <i>direct distance credit</i> but may be shown on the map when backed by "extra credit" as described below.
                    
                  </li>
                  <li>
                    <strong>Direction of Travel:</strong>
                    {' '}The Far Point Trail must be traveled in the designated
                    direction, from the Great Divide Trail's starting point at
                    Waterton Lake to the summit of Mount Whitney. Individual
                    trail segments may be completed in any order, provided each
                    is traveled in the designated direction.
                  </li>
                  <li>
                    <strong>Out-and-Back Routes:</strong>
                    {' '}Out-and-back routes are permitted on Voyager, with distance
                    credited in both directions, subject to the rules governing
                    repeated segments.
                  </li>
                  <li>
                    <strong>Repeated Segments:</strong>
                    {' '}On the Far Point Trail, repeated travel over the same
                    segment or in reversed direction does not earn additional distance credit. On
                    Voyager, repeated segments qualify for additional credit
                    only when completed in a different season (winter, spring,
                    summer, or fall).
                  </li>
                  <li>
                    <strong>Extra Credit:</strong>
                    {' '}Distance traveled on repeated segments that does not qualify
                    for direct credit is accumulated as <em>extra credit</em>.
                    Indoor running or walking on a treadmill also qualifies as extra credit. These
                    credits may be applied to either Voyager or the Far Point
                    Trail to account for sections where walking was not the mode of travel,
                    such as kayaking, river rafting, or skiing routes. Allocations may temporarily exceed the reserve, with future treadmill miles repaying the deficit. In this way, all credited
                    distance is ultimately supported by an equivalent
                    distance walked, hiked, jogged, or run.
                  </li>
                  <li>
                    <strong>Activity Recording:</strong>
                    {' '}All activities must be recorded and documented in Strava.
                    When circumstances prevent a complete GPS recording, such as
                    a depleted phone battery or equipment failure, the activity
                    must still be documented as accurately as possible,
                    including an explanation of the missing or incomplete data.
                  </li>
                  <li>
                    <strong>Photographic Documentation:</strong>
                    {' '}Each activity must include at least one geotagged photograph
                    and a brief description of the route or activity completed.
                  </li>
                </ol>
                <h4>Voyager Goals</h4>
                <p>
                  <ol>
                    <li>
                      Visit all 50 US states and complete at least 100 km in
                      each.
                    </li>
                    <li>
                      Visit 12 provinces and terriorties in Canada and complete
                      at least 100 km in each.
                    </li>
                    <li>
                      Visit 24 countries and complete at least 100 km in each.
                    </li>
                    <li>
                      Visit 100+ state and national parks throughout the world.
                    </li>
                    <li>
                      Raft or kayak 50 km on 20 rivers (using extra-credit to
                      back the kilometers logged).
                    </li>
                    <li>
                      Kayak 10 km on 100 lakes (using extra-credit to back the
                      kilometers logged).
                    </li>
                  </ol>
                </p>
              </div>
            </div>
          )}
        </article>
        <div
          className={`desktop-search-content${desktopContentTab === 'story' ? ' desktop-search-content-hidden' : ''}`}
        >
          <ActivitiesPanel key={desktopContentTab} active={desktopContentTab === 'search'} onActivitySelect={handleSearchActivitySelect} activityRevision={activityRevision} />
        </div>
        <div className='mobile-mode-content mobile-progress-content'>
          <JourneySummary progress={animatedJourneyProgress} creditLedger={creditLedger} onCreditOpen={() => setCreditOpen(true)} />
        </div>
        {SHOW_FUNDRAISER && (
          <div className='mobile-mode-content mobile-donate-content'>
            <CharityPanel />
          </div>
        )}
        <div className='mobile-mode-content mobile-search-content'>
          <ActivitiesPanel key={mobileMode} active={mobileMode === 'search'} onActivitySelect={handleSearchActivitySelect} activityRevision={activityRevision} />
        </div>
      </section>
      <section
        className='experience-panel'
        aria-label='Project progress and map'
      >
        <div className='experience-top'>
          <JourneySummary progress={animatedJourneyProgress} creditLedger={creditLedger} onCreditOpen={() => setCreditOpen(true)} />
          {SHOW_FUNDRAISER && <CharityPanel />}
        </div>
        <div className='globe-panel' aria-label='Interactive 3D globe'>
          <button
            className={`mobile-map-control${showMapHandleHint ? ' mobile-map-control-with-hint' : ''}${showMapDirectionHint ? ' mobile-map-control-with-directions' : ''}${mapControlReleased ? ' mobile-map-control-released' : ''}`}
            type='button'
            aria-label='Drag to resize and fade the map'
            onPointerDown={handleMobileMapControlPointerDown}
            onPointerMove={handleMobileMapControlPointerMove}
            onPointerUp={handleMobileMapControlPointerUp}
            onPointerCancel={handleMobileMapControlPointerUp}
          >
            <span aria-hidden='true'>Drag Me!</span>
            {showMapDirectionHint && (
              <svg
                className='mobile-map-direction-icon'
                viewBox='0 0 24 24'
                fill='none'
                stroke='currentColor'
                strokeWidth='2'
                strokeLinecap='round'
                strokeLinejoin='round'
                aria-hidden='true'
              >
                <path d='M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4' />
              </svg>
            )}
          </button>
          <GlobeView
            activities={allProjectActivities}
            positions={[...progressPositionsByActivityId.values()]}
            selectedActivityId={selectedActivity?.id ?? null}
            focusActivityId={mapFocusActivityId}
            focusActivityKey={mapFocusActivityKey}
            focusProgressActivityId={mapProgressFocusActivityId}
            focusProgressActivityKey={mapProgressFocusActivityKey}
            journeyProgress={journeyProgress}
            extraCredit={creditLedger.summary}
            onMapActivitiesSelect={handleMapActivitiesSelect}
            onGlobeReadyChange={handleGlobeReadyChange}
          />
        </div>
      </section>
      {creditOpen && <ExtraCreditManager ledger={creditLedger} owner={isProjectOwner(session)} onClose={() => setCreditOpen(false)} />}
      {showLogoLightbox && (
        <ImageLightbox className='logo-lightbox' label='Project Far Point logo' onClose={() => setShowLogoLightbox(false)}>
          <figure
            className='route-story-lightbox-figure logo-lightbox-figure'
            onClick={(event) => event.stopPropagation()}
          >
            <img
              src={logoUrl}
              alt='Project FarPoint logo with planet Earth in space'
            />
            <figcaption className='logo-version' title='Version timestamp in Pacific time'>
              ver: {siteVersion}
            </figcaption>
          </figure>
        </ImageLightbox>
      )}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {window.location.pathname.replace(/\/$/, '') === '/offline' ? (
      <OfflinePreview />
    ) : (
      <App />
    )}
  </StrictMode>,
);
