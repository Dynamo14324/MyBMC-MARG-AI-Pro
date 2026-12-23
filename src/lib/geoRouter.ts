import bmcWardsRaw from '../data/bmcWardsGeo.json';
import bmcPrabhagsRaw from '../data/bmcPrabhagsGeo.json';
import mhAuthoritiesRaw from '../data/maharashtraAuthorities.json';
import { BMC_WARDS, getWardByCode } from '../data/bmcWardsMeta';
import { MUMBAI_SPECIAL_CORRIDORS, type RoadCorridor } from '../data/mumbaiCorridors';
import type { WardResolution } from '../types';

type LonLat = [number, number];

interface GeoFeature {
  type: 'Feature';
  properties: Record<string, unknown>;
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: LonLat[][] | LonLat[][][];
  };
}

interface GeoCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

const wardsGeo = bmcWardsRaw as unknown as GeoCollection;
const prabhagsGeo = bmcPrabhagsRaw as unknown as GeoCollection;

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
  // Equirectangular local projection around Mumbai (~19N)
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

function pointInGeometry(lon: number, lat: number, geom: GeoFeature['geometry']): boolean {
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

export function resolveJurisdiction(
  lat: number | null | undefined,
  lon: number | null | undefined,
  manualWardCode?: string,
  hintText?: string
): WardResolution {
  // 1. Exact Polygon Point-in-Polygon across all 24 BMC Wards & 227 Electoral Prabhags
  if (lat != null && lon != null && Number.isFinite(lat) && Number.isFinite(lon)) {
    let matchedWardCode: string | null = null;
    let method: WardResolution['resolutionMethod'] = 'centroid_fallback';

    for (const feature of wardsGeo.features) {
      if (pointInGeometry(lon, lat, feature.geometry)) {
        matchedWardCode = String(feature.properties.code ?? '');
        method = 'polygon_exact';
        break;
      }
    }

    let prabhagNumber: number | undefined;
    let prabhagAreas: string | undefined;
    let prabhagWard: string | undefined;
    for (const pFeature of prabhagsGeo.features) {
      if (pointInGeometry(lon, lat, pFeature.geometry)) {
        const rawNum = Number(pFeature.properties.prabhag);
        if (Number.isFinite(rawNum) && rawNum > 0) prabhagNumber = rawNum;
        prabhagAreas = String(pFeature.properties.areas || '').trim() || undefined;
        prabhagWard = String(pFeature.properties.ward || '').trim() || undefined;
        break;
      }
    }

    if (!matchedWardCode && prabhagWard) {
      matchedWardCode = prabhagWard;
      method = 'polygon_exact';
    }

    // Inside Greater Mumbai if polygon matched or inside Mumbai bounds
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

    // Outside Mumbai — check Maharashtra ULB by hint text or bounding MMR region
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

    // Rough MMR coordinates (Thane / Navi Mumbai / Vasai-Virar / Mira-Bhayandar)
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

  // Manual ward fallback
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
