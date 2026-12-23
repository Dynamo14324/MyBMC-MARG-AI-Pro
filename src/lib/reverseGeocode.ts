import type { WardResolution } from '../types';

const cache = new Map<string, string>();

/**
 * Automatically resolves a human-readable street/landmark name from GPS coordinates
 * using Nominatim OSM when online, falling back cleanly to exact Prabhag/Ward area
 * strings offline so the citizen NEVER has to type a landmark manually.
 */
export async function autoResolveLandmark(
  lat: number | null | undefined,
  lon: number | null | undefined,
  ward: WardResolution
): Promise<string> {
  const offlineFallback = ward.prabhagAreas
    ? `${ward.prabhagAreas.split(',')[0].trim()}, ${ward.wardLabel}`
    : ward.wardLabel;

  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return offlineFallback;
  }

  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = cache.get(key);
  if (cached) return cached;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3200);
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });
    window.clearTimeout(timer);
    if (!res.ok) return offlineFallback;
    const data = await res.json();
    const addr = data?.address || {};
    const parts = [
      addr.road || addr.pedestrian || addr.footway || addr.neighbourhood,
      addr.suburb || addr.quarter || addr.city_district
    ].filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
    const resolved = parts.length > 0 ? parts.join(', ') : (data?.display_name?.split(',').slice(0, 2).join(', ') || offlineFallback);
    cache.set(key, resolved);
    return resolved;
  } catch {
    return offlineFallback;
  }
}
