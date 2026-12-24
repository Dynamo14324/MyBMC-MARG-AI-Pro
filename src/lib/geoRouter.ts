import bmcWardsRaw from '../data/bmcWardsGeo.json';
import bmcPrabhagsRaw from '../data/bmcPrabhagsGeo.json';
import mhAuthoritiesRaw from '../data/maharashtraAuthorities.json';
import { BMC_WARDS, getWardByCode } from '../data/bmcWardsMeta';
import { MUMBAI_SPECIAL_CORRIDORS, type RoadCorridor } from '../data/mumbaiCorridors';
import type { CivicReport, WardResolution } from '../types';

type LonLat = [number, number];
type BBox = [number, number, number, number]; // [minLon, minLat, maxLon, maxLat]

interface GeoFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: LonLat[][] | LonLat[][][];
  };
}

interface IndexedFeature {
  feature: GeoFeature;
  bbox: BBox;
}

interface GeoCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

const wardsGeo = bmcWardsRaw as unknown as GeoCollection;
const prabhagsGeo = bmcPrabhagsRaw as unknown as GeoCollection;

function computeBBox(geom: GeoFeature['geometry']): BBox {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;

  const scanRing = (ring: LonLat[]) => {
    for (let i = 0; i < ring.length; i++) {
      const [lon, lat] = ring[i];
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  };

  if (geom.type === 'Polygon') {
    for (const r of geom.coordinates as LonLat[][]) scanRing(r);
  } else if (geom.type === 'MultiPolygon') {
    for (const p of geom.coordinates as LonLat[][][]) {
      for (const r of p) scanRing(r);
    }
  }
  return [minLon, minLat, maxLon, maxLat];
}

const indexedWards: IndexedFeature[] = wardsGeo.features.map((feature) => ({
  feature,
  bbox: computeBBox(feature.geometry)
}));

const indexedPrabhags: IndexedFeature[] = prabhagsGeo.features.map((feature) => ({
  feature,
  bbox: computeBBox(feature.geometry)
}));

export interface MhAuthority {
  id: string;
  name: string;
  aliases?: string[];
  handoff_name?: string;
  handoff_url?: string;
  handoff_package?: string;
  whatsapp_url?: string;
  helpline?: string;
  manhole_helpline?: string;
  officer_email?: string;
  x_handle?: string;
}

const mhAuthorities = mhAuthoritiesRaw as MhAuthority[];

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function pointToSegmentDistanceMeters(
  lat: number,
  lon: number,
  a: [number, number],
  b: [number, number]
): number {
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const mPerDegLat = 111132.95;
  const mPerDegLon = 111319.9 * cosLat;

  const px = (lon - a[1]) * mPerDegLon;
  const py = (lat - a[0]) * mPerDegLat;
  const bx = (b[1] - a[1]) * mPerDegLon;
  const by = (b[0] - a[0]) * mPerDegLat;
  const lenSq = bx * bx + by * by;
  if (lenSq <= 0) return Math.hypot(px, py);
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
  const projX = t * bx;
  const projY = t * by;
  return Math.hypot(px - projX, py - projY);
}

function pointInRing(lon: number, lat: number, ring: LonLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInIndexedFeature(lon: number, lat: number, item: IndexedFeature): boolean {
  const [minLon, minLat, maxLon, maxLat] = item.bbox;
  if (lon < minLon || lon > maxLon || lat < minLat || lat > maxLat) return false;
  const geom = item.feature.geometry;

  if (geom.type === 'Polygon') {
    const rings = geom.coordinates as LonLat[][];
    if (!rings.length || !pointInRing(lon, lat, rings[0])) return false;
    for (let i = 1; i < rings.length; i++) {
      if (pointInRing(lon, lat, rings[i])) return false;
    }
    return true;
  }
  if (geom.type === 'MultiPolygon') {
    const polys = geom.coordinates as LonLat[][][];
    for (const rings of polys) {
      if (!rings.length || !pointInRing(lon, lat, rings[0])) continue;
      let inHole = false;
      for (let i = 1; i < rings.length; i++) {
        if (pointInRing(lon, lat, rings[i])) {
          inHole = true;
          break;
        }
      }
      if (!inHole) return true;
    }
  }
  return false;
}

export function detectSpecialCorridor(lat: number, lon: number): { corridor: RoadCorridor; distanceM: number } | null {
  let best: { corridor: RoadCorridor; distanceM: number } | null = null;
  for (const corridor of MUMBAI_SPECIAL_CORRIDORS) {
    let minD = Infinity;
    for (let i = 0; i < corridor.points.length - 1; i++) {
      const d = pointToSegmentDistanceMeters(lat, lon, corridor.points[i], corridor.points[i + 1]);
      if (d < minD) minD = d;
    }
    if (minD <= corridor.bufferMeters && (!best || minD < best.distanceM)) {
      best = { corridor, distanceM: Math.round(minD) };
    }
  }
  return best;
}

export function findMaharashtraAuthorityByText(text: string): MhAuthority | null {
  const q = text.trim().toLowerCase();
  if (!q) return null;
  for (const auth of mhAuthorities) {
    if (auth.name.toLowerCase().includes(q)) return auth;
    if (auth.aliases?.some((a) => q.includes(a.toLowerCase()))) return auth;
  }
  return null;
}

export function listMaharashtraAuthorities(): MhAuthority[] {
  return mhAuthorities;
}

export function isInsideMumbaiBoundingBox(lat: number, lon: number): boolean {
  return lat >= 18.88 && lat <= 19.30 && lon >= 72.76 && lon <= 72.99;
}

export function findNearbyExistingReport(
  reports: CivicReport[],
  lat: number | null | undefined,
  lon: number | null | undefined,
  categoryId: string,
  radiusMeters = 15,
  windowHours = 72
): CivicReport | null {
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const cutoff = Date.now() - windowHours * 3600 * 1000;
  for (const r of reports) {
    if (r.status === 'verified_resolved') continue;
    if (r.categoryId !== categoryId) continue;
    if (r.lat == null || r.lon == null) continue;
    if (new Date(r.createdAtIso).getTime() < cutoff) continue;
    if (haversineMeters(lat, lon, r.lat, r.lon) <= radiusMeters) {
      return r;
    }
  }
  return null;
}

export function resolveJurisdiction(
  lat: number | null | undefined,
  lon: number | null | undefined,
  manualWardCode?: string,
  hintText?: string
): WardResolution {
  if (lat != null && lon != null && Number.isFinite(lat) && Number.isFinite(lon)) {
    let matchedWardCode: string | null = null;
    let method: WardResolution['resolutionMethod'] = 'centroid_fallback';

    for (const item of indexedWards) {
      if (pointInIndexedFeature(lon, lat, item)) {
        matchedWardCode = String(item.feature.properties.code ?? '');
        method = 'polygon_exact';
        break;
      }
    }

    let prabhagNumber: number | undefined;
    let prabhagAreas: string | undefined;
    let prabhagWard: string | undefined;
    for (const pItem of indexedPrabhags) {
      if (pointInIndexedFeature(lon, lat, pItem)) {
        const rawNum = Number(pItem.feature.properties.prabhag);
        if (Number.isFinite(rawNum) && rawNum > 0) prabhagNumber = rawNum;
        prabhagAreas = String(pItem.feature.properties.areas || '').trim() || undefined;
        prabhagWard = String(pItem.feature.properties.ward || '').trim() || undefined;
        break;
      }
    }

    if (!matchedWardCode && prabhagWard) {
      matchedWardCode = prabhagWard;
      method = 'polygon_exact';
    }

    if (matchedWardCode || isInsideMumbaiBoundingBox(lat, lon)) {
      let ward = matchedWardCode ? getWardByCode(matchedWardCode) : null;
      if (!ward) {
        let minD = Infinity;
        for (const w of BMC_WARDS) {
          const d = haversineMeters(lat, lon, w.lat, w.lon);
          if (d < minD) {
            minD = d;
            ward = w;
          }
        }
        ward = ward ?? getWardByCode(manualWardCode || 'KE');
      }

      const corridorHit = detectSpecialCorridor(lat, lon);
      if (corridorHit) {
        const c = corridorHit.corridor;
        return {
          wardCode: ward.code,
          geoCode: ward.geoCode,
          wardLabel: ward.label,
          zone: ward.zone,
          prabhagNumber,
          prabhagAreas,
          assistantCommissionerEmail: c.email || ward.acEmail,
          wardEngineerWhatsApp: ward.roadEngWhatsApp,
          xHandle: ward.xHandle,
          officeAddress: ward.officeAddress,
          resolutionMethod: method,
          agency: c.agency,
          agencyName: `${c.agencyName} (${c.name}, ~${corridorHit.distanceM}m)`,
          agencyNote: c.note,
          ulbName: c.agencyName,
          ulbPortalUrl: c.portalUrl,
          ulbPortalName: c.name
        };
      }

      return {
        wardCode: ward.code,
        geoCode: ward.geoCode,
        wardLabel: ward.label,
        zone: ward.zone,
        prabhagNumber,
        prabhagAreas,
        assistantCommissionerEmail: ward.acEmail,
        wardEngineerWhatsApp: ward.roadEngWhatsApp,
        xHandle: ward.xHandle,
        officeAddress: ward.officeAddress,
        resolutionMethod: method,
        agency: 'BMC_WARD',
        agencyName: `Brihanmumbai Municipal Corporation — ${ward.label}`,
        ulbName: 'Brihanmumbai Municipal Corporation (BMC)',
        ulbPortalUrl: 'https://marg.mcgm.gov.in',
        ulbPortalName: 'MyBMC MARG Portal'
      };
    }

    const mhFallback = hintText ? findMaharashtraAuthorityByText(hintText) : null;
    if (mhFallback) {
      const fallbackWard = getWardByCode(manualWardCode || 'KE');
      return {
        wardCode: 'MH',
        geoCode: 'MH',
        wardLabel: mhFallback.name,
        zone: 'Maharashtra ULB',
        assistantCommissionerEmail: mhFallback.officer_email || fallbackWard.acEmail,
        wardEngineerWhatsApp: '',
        xHandle: mhFallback.x_handle || '@CMOMaharashtra',
        officeAddress: mhFallback.name,
        resolutionMethod: 'manual',
        agency: 'MH_ULB',
        agencyName: mhFallback.name,
        agencyNote: 'Outside BMC limits — routed to Maharashtra Urban Local Body / Aaple Sarkar.',
        ulbName: mhFallback.name,
        ulbPortalUrl: mhFallback.handoff_url || 'https://grievances.maharashtra.gov.in/en',
        ulbPortalName: mhFallback.handoff_name || 'Aaple Sarkar'
      };
    }

    const mmrFallbackId =
      lat > 19.32 && lon < 72.90
        ? 'mh-vvcmc'
        : lat > 19.26 && lon < 72.92
          ? 'mh-mbmc'
          : lat > 19.15 && lon >= 72.94
            ? 'mh-tmc'
            : lon >= 72.98 && lat >= 18.96 && lat <= 19.18
              ? 'mh-nmmc'
              : null;
    const mmrAuth = mmrFallbackId ? mhAuthorities.find((a) => a.id === mmrFallbackId) : null;
    if (mmrAuth) {
      return {
        wardCode: mmrAuth.id.toUpperCase(),
        geoCode: mmrAuth.id.toUpperCase(),
        wardLabel: mmrAuth.name,
        zone: 'MMR Region',
        assistantCommissionerEmail: mmrAuth.officer_email || '',
        wardEngineerWhatsApp: '',
        xHandle: '@CMOMaharashtra',
        officeAddress: mmrAuth.name,
        resolutionMethod: 'polygon_exact',
        agency: 'MH_ULB',
        agencyName: mmrAuth.name,
        agencyNote: 'Location falls in neighboring MMR Municipal Corporation rather than BMC.',
        ulbName: mmrAuth.name,
        ulbPortalUrl: mmrAuth.handoff_url || 'https://grievances.maharashtra.gov.in/en',
        ulbPortalName: mmrAuth.handoff_name || mmrAuth.name
      };
    }
  }

  const ward = getWardByCode(manualWardCode || 'KE');
  return {
    wardCode: ward.code,
    geoCode: ward.geoCode,
    wardLabel: ward.label,
    zone: ward.zone,
    assistantCommissionerEmail: ward.acEmail,
    wardEngineerWhatsApp: ward.roadEngWhatsApp,
    xHandle: ward.xHandle,
    officeAddress: ward.officeAddress,
    resolutionMethod: 'manual',
    agency: 'BMC_WARD',
    agencyName: `Brihanmumbai Municipal Corporation — ${ward.label}`,
    ulbName: 'Brihanmumbai Municipal Corporation (BMC)',
    ulbPortalUrl: 'https://marg.mcgm.gov.in',
    ulbPortalName: 'MyBMC MARG Portal'
  };
}

export function getBmcWardsGeoJson(): GeoCollection {
  return wardsGeo;
}
