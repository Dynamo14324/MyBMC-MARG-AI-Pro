import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { AlertTriangle, Award, Building2, Copy, Crosshair, ExternalLink, MapPin, ShieldAlert } from 'lucide-react';
import { BMC_WARDS } from '../data/bmcWardsMeta';
import { getBmcWardsGeoJson, listMaharashtraAuthorities } from '../lib/geoRouter';
import type { CivicReport } from '../types';

interface Props {
  reports: CivicReport[];
  onSelectReport: (id: string) => void;
  onToast?: (msg: string) => void;
}

export function WardMapTab({ reports, onSelectReport, onToast }: Props) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayLayerRef = useRef<L.LayerGroup | null>(null);
  const [subView, setSubView] = useState<'map' | 'leaderboard' | 'maharashtra'>('map');
  const [ulbSearch, setUlbSearch] = useState('');

  const wardStats = useMemo(() => {
    const map = new Map<
      string,
      { total: number; open: number; disputed: number; resolved: number; breached: number }
    >();
    const now = Date.now();
    for (const w of BMC_WARDS) {
      map.set(w.code, { total: 0, open: 0, disputed: 0, resolved: 0, breached: 0 });
    }
    for (const r of reports) {
      const s = map.get(r.wardCode) || { total: 0, open: 0, disputed: 0, resolved: 0, breached: 0 };
      s.total++;
      if (r.status === 'verified_resolved') s.resolved++;
      else if (r.status === 'disputed_reopened') s.disputed++;
      else s.open++;
      if (
        r.status !== 'verified_resolved' &&
        new Date(r.slaDeadlineIso).getTime() < now
      ) {
        s.breached++;
      }
      map.set(r.wardCode, s);
    }
    return map;
  }, [reports]);

  const rankedWards = useMemo(() => {
    return BMC_WARDS.map((w) => {
      const s = wardStats.get(w.code) || { total: 0, open: 0, disputed: 0, resolved: 0, breached: 0 };
      return { ward: w, ...s };
    }).sort((a, b) => b.breached + b.disputed - (a.breached + a.disputed) || b.total - a.total);
  }, [wardStats]);

  const mhAuthorities = useMemo(() => {
    const all = listMaharashtraAuthorities();
    const q = ulbSearch.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.aliases?.some((al) => al.toLowerCase().includes(q))
    );
  }, [ulbSearch]);

  // Initialize Leaflet map once per map sub-tab mount
  useEffect(() => {
    if (subView !== 'map' || !mapElRef.current) return;

    const map = L.map(mapElRef.current, {
      center: [19.076, 72.8777],
      zoom: 11,
      zoomControl: false
    });
    mapRef.current = map;

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);

    overlayLayerRef.current = L.layerGroup().addTo(map);

    return () => {
      overlayLayerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [subView]);

  // Update polygons & markers in place without recreating the Leaflet tile map
  useEffect(() => {
    if (subView !== 'map' || !overlayLayerRef.current) return;
    const layerGroup = overlayLayerRef.current;
    layerGroup.clearLayers();

    const geo = getBmcWardsGeoJson();
    L.geoJSON(geo as unknown as GeoJSON.GeoJsonObject, {
      style: (feat) => {
        const rawCode = String(feat?.properties?.code || '');
        const norm = rawCode.replace('/', '').toUpperCase();
        const s = wardStats.get(norm);
        const hasBreach = (s?.breached || 0) > 0 || (s?.disputed || 0) > 0;
        const hasReports = (s?.total || 0) > 0;
        return {
          color: hasBreach ? '#EF4444' : hasReports ? '#38BDF8' : '#475569',
          weight: 1.5,
          fillColor: hasBreach ? '#EF4444' : hasReports ? '#0EA5E9' : '#1E293B',
          fillOpacity: hasBreach ? 0.35 : hasReports ? 0.25 : 0.12
        };
      },
      onEachFeature: (feat, layer) => {
        const code = String(feat?.properties?.code || '');
        const norm = code.replace('/', '').toUpperCase();
        const s = wardStats.get(norm);
        layer.bindTooltip(
          `Ward ${code} · Total: ${s?.total || 0} | Breached: ${s?.breached || 0}`,
          { sticky: true }
        );
      }
    }).addTo(layerGroup);

    const now = Date.now();
    for (const r of reports) {
      if (r.lat == null || r.lon == null) continue;
      const color =
        r.status === 'verified_resolved'
          ? '#10B981'
          : r.status === 'disputed_reopened' || new Date(r.slaDeadlineIso).getTime() < now
            ? '#EF4444'
            : '#F59E0B';
      const marker = L.circleMarker([r.lat, r.lon], {
        radius: 8,
        color: '#0F172A',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95
      }).addTo(layerGroup);
      marker.bindTooltip(`${r.title} (${r.wardResolution.geoCode})`, { direction: 'top' });
      marker.on('click', () => onSelectReport(r.id));
    }
  }, [subView, reports, wardStats, onSelectReport]);

  function handleRecenter() {
    if (!mapRef.current) return;
    const pts = reports
      .filter((r): r is CivicReport & { lat: number; lon: number } => r.lat != null && r.lon != null)
      .map((r) => [r.lat, r.lon] as [number, number]);
    if (pts.length > 0) {
      mapRef.current.fitBounds(L.latLngBounds(pts).pad(0.25), { maxZoom: 15 });
    } else {
      mapRef.current.setView([19.076, 72.8777], 11);
    }
  }

  function handleCopyScorecard() {
    const lines = rankedWards
      .filter((x) => x.total > 0)
      .map(
        (x) =>
          `Ward ${x.ward.geoCode}: ${x.total} total | ${x.breached + x.disputed} SLA breached/disputed | ${x.resolved} verified fixed`
      );
    const summary =
      lines.length > 0
        ? `MyBMC MARG Ward Scorecard:\n${lines.join('\n')}`
        : 'MyBMC MARG Ward Scorecard: No complaints logged yet.';
    navigator.clipboard.writeText(summary).catch(() => undefined);
    onToast?.('Ward scorecard copied!');
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-900/90 p-1 border border-slate-800">
        {[
          { id: 'map', label: '24-Ward Map' },
          { id: 'leaderboard', label: 'Accountability' },
          { id: 'maharashtra', label: 'MH / MMR' }
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubView(t.id as typeof subView)}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              subView === t.id
                ? 'bg-cyan-500 text-slate-950 shadow'
                : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subView === 'map' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400 px-1">
            <span className="flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-cyan-400" />
              24 BMC Administrative Wards (Exact GeoJSON)
            </span>
            <span>{reports.filter((r) => r.lat != null).length} pinned</span>
          </div>
          <div className="relative">
            <div
              ref={mapElRef}
              className="w-full h-[380px] rounded-2xl border border-slate-800 overflow-hidden shadow-lg"
            />
            <button
              onClick={handleRecenter}
              className="absolute bottom-3 right-3 z-[400] rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 px-2.5 py-1.5 text-[11px] font-bold text-cyan-300 flex items-center gap-1 shadow-lg"
            >
              <Crosshair className="w-3.5 h-3.5" /> Fit Pins
            </button>
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] text-slate-400 px-1">
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" /> SLA Breached / Disputed
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" /> Active / Queued
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> Verified Fixed
            </span>
          </div>
        </div>
      )}

      {subView === 'leaderboard' && (
        <div className="space-y-2">
          <div className="rounded-xl bg-slate-900 border border-slate-800 p-3 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <Award className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-300 leading-relaxed">
                <strong className="text-white">Ward &amp; SLA Accountability Board</strong> — Tracks reported hazards, Bombay HC 48h SLA breaches, and disputed closures per Ward.
              </div>
            </div>
            <button
              onClick={handleCopyScorecard}
              className="shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 px-2 py-1 text-[11px] font-semibold text-cyan-300 flex items-center gap-1"
            >
              <Copy className="w-3 h-3" /> Share
            </button>
          </div>
          <div className="space-y-2">
            {rankedWards.map(({ ward, total, breached, disputed, resolved }) => (
              <div
                key={ward.code}
                className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">{ward.label}</div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {ward.acEmail} · {ward.xHandle}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-semibold">
                  <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-200">{total} total</span>
                  {breached + disputed > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-red-500/20 text-red-300 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> {breached + disputed}
                    </span>
                  )}
                  {resolved > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300">
                      {resolved} fixed
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subView === 'maharashtra' && (
        <div className="space-y-2.5">
          <div className="rounded-xl bg-amber-950/40 border border-amber-800/50 p-3 flex gap-2 text-xs text-amber-200">
            <ShieldAlert className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
            <span>
              App auto-detects MMRDA (WEH/EEH/Atal Setu), MSRDC (Sea Link), BMC Coastal Road, and neighboring Maharashtra Municipal Corporations.
            </span>
          </div>
          <input
            type="search"
            value={ulbSearch}
            onChange={(e) => setUlbSearch(e.target.value)}
            placeholder="Search Maharashtra city / ULB (Thane, Navi Mumbai, Pune...)"
            className="w-full rounded-xl bg-slate-900 border border-slate-700 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />
          <div className="space-y-2">
            {mhAuthorities.map((a) => (
              <div
                key={a.id}
                className="rounded-xl bg-slate-900 border border-slate-800 p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Building2 className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span className="truncate">{a.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {a.handoff_name || 'Official Grievance Portal'} {a.helpline ? `· Helpline ${a.helpline}` : ''}
                  </div>
                </div>
                {a.handoff_url && (
                  <a
                    href={a.handoff_url}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 text-xs font-semibold text-cyan-300 flex items-center gap-1"
                  >
                    Open <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
