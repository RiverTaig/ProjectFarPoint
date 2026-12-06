import { importActivityType, earnsDirectCredit } from '../_shared/activityTypes.ts';
import { corsHeaders } from '../_shared/cors.ts';
import { importErrorMessage } from '../_shared/importError.ts';
import {
  getAuthorizedUser,
  getFreshStravaConnection,
} from '../_shared/strava.ts';
import { reverseGeocodeStartLocation } from '../_shared/geocode.ts';
import { simplifyCoordinates, geometryTolerances, type Coordinate } from '../_shared/simplifyCoordinates.ts';

const maxWalkingSpeedMetersPerSecond = 4.5;

type ActivityMetadata = {
  startedAt?: string;
  trailName?: string;
  pfpType?: string;
  textDescription?: string;
  activityType?: string;
  applyExtraCredit?: boolean;
};

function cleanText(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function cleanNumber(value: unknown) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const numberValue = Number(value);

  return Number.isFinite(numberValue) ? numberValue : null;
}

function cleanPfpType(value: unknown) {
  if (value === 'Voyager' || value === 'Far Point Trail') {
    return value;
  }

  return null;
}

function cleanTimestamp(value: unknown) {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function distanceMeters(start: Coordinate, end: Coordinate) {
  const [lon1, lat1] = start;
  const [lon2, lat2] = end;
  const latDifference = (Math.PI / 180) * (lat2 - lat1);
  const lonDifference = (Math.PI / 180) * (lon2 - lon1);
  const lat1Radians = (Math.PI / 180) * lat1;
  const lat2Radians = (Math.PI / 180) * lat2;
  const haversine =
    Math.sin(latDifference / 2) ** 2 +
    Math.cos(lat1Radians) *
      Math.cos(lat2Radians) *
      Math.sin(lonDifference / 2) ** 2;

  return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(haversine)));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function removeImpossibleSpeedSpikes(
  coordinates: Coordinate[],
  timeData: number[] | undefined,
) {
  if (!timeData || coordinates.length < 3 || timeData.length !== coordinates.length) {
    return coordinates;
  }

  const cleanedCoordinates: Coordinate[] = [];

  for (let index = 0; index < coordinates.length; index += 1) {
    const previous = cleanedCoordinates[cleanedCoordinates.length - 1];
    const current = coordinates[index];
    const next = coordinates[index + 1];
    const previousTime = timeData[index - 1];
    const currentTime = timeData[index];
    const nextTime = timeData[index + 1];

    if (
      previous &&
      next &&
      isFiniteNumber(previousTime) &&
      isFiniteNumber(currentTime) &&
      isFiniteNumber(nextTime)
    ) {
      const previousSeconds = currentTime - previousTime;
      const nextSeconds = nextTime - currentTime;
      const skipSeconds = nextTime - previousTime;
      const previousDistance = distanceMeters(previous, current);
      const nextDistance = distanceMeters(current, next);
      const skipDistance = distanceMeters(previous, next);
      const previousSpeed = previousSeconds > 0 ? previousDistance / previousSeconds : 0;
      const nextSpeed = nextSeconds > 0 ? nextDistance / nextSeconds : 0;
      const skipSpeed = skipSeconds > 0 ? skipDistance / skipSeconds : 0;

      if (
        previousSpeed > maxWalkingSpeedMetersPerSecond &&
        nextSpeed > maxWalkingSpeedMetersPerSecond &&
        skipSpeed <= maxWalkingSpeedMetersPerSecond
      ) {
        continue;
      }
    }

    cleanedCoordinates.push(current);
  }

  return cleanedCoordinates;
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin');
  const headers = corsHeaders(origin);

  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers });
  }

  try {
    if (request.method !== 'POST') {
      return Response.json(
        { error: 'Method not allowed.' },
        { status: 405, headers },
      );
    }

    const user = await getAuthorizedUser(request);
    const { activityId, metadata = {} } = (await request.json()) as {
      activityId?: number | string;
      metadata?: ActivityMetadata;
    };

    if (!activityId) {
      return Response.json(
        { error: 'Activity ID is required.' },
        { status: 400, headers },
      );
    }

    const { connection, serviceClient } = await getFreshStravaConnection(user.id);
    const activityResponse = await fetch(
      `https://www.strava.com/api/v3/activities/${activityId}`,
      {
        headers: {
          Authorization: `Bearer ${connection.access_token}`,
        },
      },
    );

    if (!activityResponse.ok) {
      throw new Error('Could not load Strava activity details.');
    }

    const activity = await activityResponse.json();
    const pfpType = cleanPfpType(metadata.pfpType);
    const startedAt = cleanTimestamp(metadata.startedAt) ?? activity.start_date;
    const streamsUrl = new URL(
      `https://www.strava.com/api/v3/activities/${activityId}/streams`,
    );

    streamsUrl.searchParams.set('keys', 'latlng,altitude,time');
    streamsUrl.searchParams.set('key_by_type', 'true');

    const streamsResponse = await fetch(streamsUrl, {
      headers: {
        Authorization: `Bearer ${connection.access_token}`,
      },
    });

    if (!streamsResponse.ok) {
      throw new Error('Could not load Strava activity geometry.');
    }

    const streams = await streamsResponse.json();
    const latLngData = streams.latlng?.data as [number, number][] | undefined;
    const altitudeData = streams.altitude?.data as number[] | undefined;
    const timeData = streams.time?.data as number[] | undefined;

    if (!latLngData?.length) {
      throw new Error('This activity does not include route geometry.');
    }

    const rawCoordinates: Coordinate[] = latLngData.map(([latitude, longitude], index) => {
      const altitude = altitudeData?.[index];

      return typeof altitude === 'number'
        ? [longitude, latitude, altitude]
        : [longitude, latitude];
    });
    const coordinates = removeImpossibleSpeedSpikes(rawCoordinates, timeData);

    if (coordinates.length < 2) {
      throw new Error('This activity does not include enough usable route geometry.');
    }
    const geometry = {
      type: 'LineString',
      coordinates,
    };
    const startLocation = await reverseGeocodeStartLocation(coordinates[0]);
    const activityType = importActivityType(metadata.activityType);
    if (metadata.applyExtraCredit !== undefined && typeof metadata.applyExtraCredit !== 'boolean') throw new Error('Invalid Extra Credit choice.');
    let distanceMadeGood: number | null = null;

    if (!earnsDirectCredit(activityType)) {
      distanceMadeGood = 0;
    } else if (pfpType === 'Voyager') {
      const { data: calculatedDistanceMadeGood, error: distanceMadeGoodError } =
        await serviceClient.rpc('pfp_distance_made_good_km', {
          new_geometry_geojson: geometry,
          new_started_at: startedAt,
          new_source: 'strava',
          new_source_activity_id: Number(activity.id),
          threshold_meters: 15,
          new_distance_meters: activity.distance,
        });

      if (distanceMadeGoodError) {
        throw distanceMadeGoodError;
      }

      distanceMadeGood = cleanNumber(calculatedDistanceMadeGood);
    } else if (pfpType === 'Far Point Trail') {
      const { data: calculatedDistanceMadeGood, error: distanceMadeGoodError } =
        await serviceClient.rpc('pfp_offline_far_point_credit_km', {
          p_owner: user.id,
          p_geometry: geometry,
          p_started: startedAt,
          p_source: 'strava',
          p_source_id: Number(activity.id),
          p_distance: activity.distance,
        });

      if (distanceMadeGoodError) {
        throw distanceMadeGoodError;
      }

      distanceMadeGood = cleanNumber(calculatedDistanceMadeGood);
    }

    const { data: importedActivity, error: upsertError } = await serviceClient
      .from('project_activities')
      .upsert(
        {
          owner_user_id: user.id,
          source: 'strava',
          source_activity_id: Number(activity.id),
          strava_type: 'Activity',
          strava_url: `https://www.strava.com/activities/${activity.id}`,
          name: activity.name,
          sport_type: activityType,
          extra_credit_requested: !earnsDirectCredit(activityType) && metadata.applyExtraCredit === true,
          started_at: startedAt,
          distance_meters: activity.distance,
          moving_time_seconds: activity.moving_time,
          elapsed_time_seconds: activity.elapsed_time,
          total_elevation_gain_meters: activity.total_elevation_gain,
          city: startLocation.city,
          state: startLocation.state,
          province: startLocation.province,
          country: startLocation.country,
          continent: startLocation.continent,
          corrected_distance: cleanNumber(Number(activity.distance) / 1000),
          distance_made_good: distanceMadeGood,
          trail_name: cleanText(metadata.trailName),
          pfp_type: pfpType,
          text_description: cleanText(metadata.textDescription),
          geometry_geojson: geometry,
          geometry_simplified_low: {
            type: 'LineString',
            coordinates: simplifyCoordinates(coordinates, geometryTolerances.low),
          },
          geometry_simplified_medium: {
            type: 'LineString',
            coordinates: simplifyCoordinates(coordinates, geometryTolerances.medium),
          },
          geometry_simplified_high: {
            type: 'LineString',
            coordinates: simplifyCoordinates(coordinates, geometryTolerances.high),
          },
          raw_activity: activity,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: 'source,source_activity_id',
        },
      )
      .select('id,name,pfp_type,sport_type,corrected_distance,distance_made_good,extra_credit_requested')
      .single();

    if (upsertError) {
      throw upsertError;
    }

    return Response.json({ activity: importedActivity }, { headers });
  } catch (error) {
    return Response.json(
      { error: importErrorMessage(error) },
      { status: 500, headers },
    );
  }
});
