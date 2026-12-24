import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Camera as CapCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import {
  Activity,
  AlertTriangle,
  Camera,
  Car,
  CheckCircle2,
  Clock,
  Film,
  FolderOpen,
  Map as MapIcon,
  Mic,
  Navigation,
  Play,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sparkles,
  Square,
  WifiOff,
  Zap
} from 'lucide-react';
import { getMargCategory } from './data/margCategories';
import { runAiTriage } from './lib/aiTriage';
import { findNearbyExistingReport, resolveJurisdiction } from './lib/geoRouter';
import {
  analyzeImageInWorker,
  renderAnnotatedEvidenceImage,
  sha256Hex
} from './lib/imageForensics';
import {
  consumePendingSharedMedia,
  drainImuEvents,
  drainNativeDriveFrames,
  getNativeDriveStatus,
  getNativeSafeInsets,
  isNativeAndroid,
  pickAndSampleDashcamVideo,
  scheduleSlaReminder,
  startImuMonitoring,
  startNativeDriveMode,
  stopImuMonitoring,
  stopNativeDriveMode,
  type DriveStatusResult
} from './lib/nativeBridge';
import { autoResolveLandmark } from './lib/reverseGeocode';
import { matchProbableRoadTenders } from './lib/tenderMatcher';
import {
  clearAllVaultData,
  DEFAULT_SETTINGS,
  deleteReport,
  getAllReports,
  listImuEvents,
  loadSettings,
  saveImuEvent,
  saveReport,
  saveSettings
} from './lib/vaultDb';
import type { AppSettings, CivicReport, ImuBumpEvent } from './types';

const WardMapTab = lazy(() => import('./components/WardMapTab').then((m) => ({ default: m.WardMapTab })));
const ReportDetailModal = lazy(() =>
  import('./components/ReportDetailModal').then((m) => ({ default: m.ReportDetailModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);

function base64ToBlob(b64: string, mime = 'image/jpeg'): Blob {
  const clean = b64.includes(',') ? b64.split(',')[1] : b64;
  const bin = atob(clean);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export default function App() {
  const [tab, setTab] = useState<'home' | 'drive' | 'map'>('home');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [reports, setReports] = useState<CivicReport[]>([]);
  const [imuEvents, setImuEvents] = useState<ImuBumpEvent[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);

  const [gps, setGps] = useState<{ lat: number; lon: number; acc?: number } | null>(null);
  const gpsRef = useRef<{ lat: number; lon: number; acc?: number } | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [voiceHint, setVoiceHint] = useState('');
  const [listening, setListening] = useState(false);
  const [processingStage, setProcessingStage] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'breached' | 'disputed'>('all');

  const [driveStatus, setDriveStatus] = useState<DriveStatusResult>({
    running: false,
    paused: false,
    capturedCount: 0,
    analyzedCount: 0,
    detectedCount: 0,
    skippedQualityCount: 0
  });
  const [imuActive, setImuActive] = useState(false);
  const [webImuPeakG, setWebImuPeakG] = useState<number>(0);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const reportsRef = useRef<CivicReport[]>([]);
  reportsRef.current = reports;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3600);
  }, []);

  const refreshData = useCallback(async () => {
    const [allReports, allImu] = await Promise.all([getAllReports(), listImuEvents()]);
    setReports(allReports);
    setImuEvents(allImu);
  }, []);

  const refreshGps = useCallback(async (): Promise<{ lat: number; lon: number; acc?: number } | null> => {
    setGpsBusy(true);
    try {
      if (isNativeAndroid()) {
        await Geolocation.requestPermissions().catch(() => undefined);
        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 8000
        });
        const next = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          acc: pos.coords.accuracy
        };
        gpsRef.current = next;
        setGps(next);
        return next;
      }
      if ('geolocation' in navigator) {
        const pos = await new Promise<GeolocationPosition>((res, rej) =>
          navigator.geolocation.getCurrentPosition(res, rej, {
            enableHighAccuracy: true,
            timeout: 7000
          })
        );
        const next = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          acc: pos.coords.accuracy
        };
        gpsRef.current = next;
        setGps(next);
        return next;
      }
      return null;
    } catch {
      return gpsRef.current;
    } finally {
      setGpsBusy(false);
    }
  }, []);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    (async () => {
      const insets = await getNativeSafeInsets();
      if (insets.topPx > 0) {
        document.documentElement.style.setProperty('--native-safe-top', `${insets.topPx}px`);
      }
      if (insets.bottomPx > 0) {
        document.documentElement.style.setProperty('--native-safe-bottom', `${insets.bottomPx}px`);
      }
      const s = await loadSettings();
      setSettings(s);
      await refreshData();
      if (isNativeAndroid()) {
        const st = await getNativeDriveStatus();
        if (st) setDriveStatus(st);
      }
      refreshGps();
    })();

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshData, refreshGps]);

  const currentJurisdiction = useMemo(() => {
    return resolveJurisdiction(gps?.lat, gps?.lon, settings.defaultWardCode, voiceHint);
  }, [gps, settings.defaultWardCode, voiceHint]);

  const processEvidenceBlob = useCallback(
    async (params: {
      blob: Blob;
      source: CivicReport['captureSource'];
      overrideLat?: number;
      overrideLon?: number;
      imuPeakG?: number | null;
      noteOverride?: string;
      openAfter?: boolean;
    }): Promise<CivicReport | null> => {
      const { blob, source, overrideLat, overrideLon, imuPeakG, noteOverride, openAfter = true } = params;
      try {
        setProcessingStage('1/4 Extracting EXIF GPS & running YOLO26n Edge AI...');
        const [origHash, workerRes] = await Promise.all([
          sha256Hex(blob),
          analyzeImageInWorker(blob, settings.enableLocalYolo, imuPeakG ? 0.18 : 0.25)
        ]);

        const liveGps =
          overrideLat != null && overrideLon != null
            ? { lat: overrideLat, lon: overrideLon, acc: 10 }
            : workerRes.quality.hasExifGps &&
                workerRes.quality.exifLat != null &&
                workerRes.quality.exifLon != null
              ? { lat: workerRes.quality.exifLat, lon: workerRes.quality.exifLon, acc: 12 }
              : gpsRef.current ?? (await refreshGps());

        const lat = liveGps?.lat ?? null;
        const lon = liveGps?.lon ?? null;

        setProcessingStage('2/4 Resolving 24-Ward / 227-Prabhag GeoJSON & Street...');
        const hint = noteOverride ?? voiceHint;
        const ward = resolveJurisdiction(lat, lon, settings.defaultWardCode, hint);
        const landmark = await autoResolveLandmark(lat, lon, ward);
        const gpsText = lat != null && lon != null ? `${lat.toFixed(6)}, ${lon.toFixed(6)}` : 'Manual / No GPS';

        setProcessingStage('3/4 Generating Bilingual MARG Grievance & Matching Tenders...');
        const triage = await runAiTriage({
          imageBlob: blob,
          ward,
          landmark,
          gpsText,
          userNotes: hint,
          yoloBoxes: workerRes.boxes,
          imuPeakG,
          settings
        });

        const nearbyDup = findNearbyExistingReport(reportsRef.current, lat, lon, triage.categoryId, 15, 72);
        const tenders = matchProbableRoadTenders(ward.wardCode, landmark, triage.categoryId);
        const cat = getMargCategory(triage.categoryId);
        const nowIso = new Date().toISOString();
        const capturedIso = workerRes.quality.exifTimestampIso || nowIso;
        const slaDeadlineIso = new Date(Date.now() + cat.slaHours * 3600 * 1000).toISOString();

        setProcessingStage('4/4 Watermarking Forensic Audit Strip & Saving Vault...');
        const annotatedBlob = await renderAnnotatedEvidenceImage({
          sourceBlob: blob,
          boxes: triage.boxes,
          ward,
          issueType: triage.margLabel,
          gpsText,
          timestampIso: capturedIso,
          sha256: origHash,
          applyPrivacyBlur: settings.enablePrivacyBlur
        });
        const annotatedSha = await sha256Hex(annotatedBlob);

        const report: CivicReport = {
          id: `marg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
          capturedAtIso: capturedIso,
          captureSource: source,
          lat,
          lon,
          gpsAccuracyM: liveGps?.acc ?? null,
          imuPeakG: imuPeakG ?? null,
          landmark,
          userNotes: hint,
          categoryId: triage.categoryId,
          issueType: triage.issueType,
          margLabel: triage.margLabel,
          department: triage.department,
          slaHours: triage.slaHours,
          slaDeadlineIso,
          wardCode: ward.wardCode,
          prabhagNumber: ward.prabhagNumber,
          wardResolution: ward,
          boxes: triage.boxes,
          confidence: triage.confidence,
          severity: triage.severity,
          severityNote: triage.severityNote,
          twoDLimitNote: triage.twoDLimitNote,
          departmentGuardrail: triage.departmentGuardrail,
          privacyBlurred: settings.enablePrivacyBlur,
          title: triage.title,
          draftReportEn: triage.draftReportEn,
          draftReportMr: triage.draftReportMr,
          modelUsed: triage.modelUsed,
          originalSha256: origHash,
          annotatedSha256: annotatedSha,
          quality: workerRes.quality,
          tenderMatches: tenders,
          status: navigator.onLine ? 'draft' : 'queued_offline',
          submittedChannels: []
        };

        await saveReport(report, {
          id: report.id,
          originalBlob: blob,
          annotatedBlob
        });
        await scheduleSlaReminder(report);
        await refreshData();
        setVoiceHint('');
        if (openAfter) setSelectedId(report.id);

        if (nearbyDup) {
          showToast(`Saved! Note: similar open ticket exists within 15m (Ward ${ward.geoCode}).`);
        } else {
          showToast(`Ready to fire in 1 tap! (${triage.boxes.length} YOLO boxes · Ward ${ward.geoCode})`);
        }
        return report;
      } catch (err) {
        showToast(err instanceof Error ? `Analysis failed: ${err.message}` : 'Could not analyze image.');
        return null;
      } finally {
        setProcessingStage(null);
      }
    },
    [refreshData, refreshGps, settings, showToast, voiceHint]
  );

  const drainSharedMediaQueue = useCallback(async () => {
    if (!isNativeAndroid()) return;
    const items = await consumePendingSharedMedia();
    if (items.length === 0) return;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.mimeType.startsWith('image/')) {
        const blob = base64ToBlob(item.base64Data, item.mimeType);
        await processEvidenceBlob({
          blob,
          source: 'video_import',
          noteOverride: `Shared via Android (${item.name})`,
          openAfter: i === items.length - 1
        });
      }
    }
  }, [processEvidenceBlob]);

  // Drain Android Share intake on startup AND whenever resuming from background
  useEffect(() => {
    if (!isNativeAndroid()) return;
    drainSharedMediaQueue();
    const subPromise = CapApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) return;
      drainSharedMediaQueue();
      getNativeDriveStatus().then((st) => {
        if (st) setDriveStatus(st);
      });
    });
    return () => {
      subPromise.then((h) => h.remove()).catch(() => undefined);
    };
  }, [drainSharedMediaQueue]);

  async function handleOneTapCamera() {
    try {
      if (isNativeAndroid()) {
        const photo = await CapCamera.getPhoto({
          quality: 88,
          allowEditing: false,
          resultType: CameraResultType.Base64,
          source: CameraSource.Camera
        });
        if (photo.base64String) {
          const blob = base64ToBlob(photo.base64String, `image/${photo.format || 'jpeg'}`);
          await processEvidenceBlob({ blob, source: 'camera' });
          return;
        }
      }
      galleryInputRef.current?.click();
    } catch {
      // User cancelled camera
    }
  }

  async function handleDashcamVideoImport() {
    if (isNativeAndroid()) {
      setProcessingStage('Sampling dashcam / Meta glasses video keyframes...');
      try {
        const res = await pickAndSampleDashcamVideo(6, 2500);
        if (res && res.frames.length > 0) {
          for (let i = 0; i < res.frames.length; i++) {
            const f = res.frames[i];
            const blob = base64ToBlob(f.base64Jpeg, 'image/jpeg');
            await processEvidenceBlob({
              blob,
              source: 'video_import',
              noteOverride: `Dashcam/Clip ${res.videoName} @ ${Math.round(f.timestampMs / 1000)}s`,
              openAfter: i === res.frames.length - 1
            });
          }
          return;
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Video import cancelled');
      } finally {
        setProcessingStage(null);
      }
      return;
    }
    videoInputRef.current?.click();
  }

  async function handleWebVideoFile(file: File | undefined) {
    if (!file) return;
    setProcessingStage('Extracting full-frame keyframes from video...');
    const url = URL.createObjectURL(file);
    try {
      const video = document.createElement('video');
      video.src = url;
      video.muted = true;
      await new Promise<void>((res, rej) => {
        video.onloadedmetadata = () => res();
        video.onerror = () => rej(new Error('Unsupported video codec in browser'));
      });
      const dur = Math.max(1, video.duration || 3);
      const count = Math.min(4, Math.max(1, Math.floor(dur / 2)));
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d')!;

      for (let i = 0; i < count; i++) {
        video.currentTime = Math.min(dur - 0.1, (i + 0.5) * (dur / count));
        await new Promise<void>((res) => {
          video.onseeked = () => res();
        });
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob>((res) =>
          canvas.toBlob((b) => res(b!), 'image/jpeg', 0.86)
        );
        await processEvidenceBlob({
          blob,
          source: 'video_import',
          noteOverride: `Video frame ${i + 1}/${count} from ${file.name}`,
          openAfter: i === count - 1
        });
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not decode video');
    } finally {
      URL.revokeObjectURL(url);
      setProcessingStage(null);
    }
  }

  function handleVoiceHint() {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      showToast('Voice recognition unavailable on this WebView — type quick Hinglish/English note.');
      return;
    }
    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    rec.lang = 'en-IN';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (ev) => {
      const txt = ev.results?.[0]?.[0]?.transcript || '';
      if (txt) setVoiceHint((prev) => (prev ? `${prev} ${txt}` : txt));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  }

  useEffect(() => {
    if (!isNativeAndroid() || (!driveStatus.running && !imuActive)) return;
    const timer = window.setInterval(async () => {
      const st = await getNativeDriveStatus();
      if (st) setDriveStatus(st);
      const bumps = await drainImuEvents();
      if (bumps.length > 0) {
        for (const b of bumps) await saveImuEvent(b);
        await refreshData();
        showToast(`IMU recorded ${bumps.length} pothole bump(s)!`);
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [driveStatus.running, imuActive, refreshData, showToast]);

  useEffect(() => {
    if (isNativeAndroid() || !imuActive) return;
    const onMotion = (ev: DeviceMotionEvent) => {
      const az = Math.abs(ev.acceleration?.z ?? 0) / 9.81;
      setWebImuPeakG((prev) => Math.max(prev * 0.9, az));
      if (az >= settings.imuThresholdG) {
        const bump: ImuBumpEvent = {
          id: `imu-${Date.now()}`,
          timestampMs: Date.now(),
          peakG: Math.round(az * 100) / 100,
          jerkGPerSec: Math.round(az * 12) / 10,
          lat: gpsRef.current?.lat,
          lon: gpsRef.current?.lon
        };
        saveImuEvent(bump).then(refreshData);
      }
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [imuActive, refreshData, settings.imuThresholdG]);

  async function toggleDriveMode() {
    try {
      if (driveStatus.running) {
        const st = await stopNativeDriveMode();
        setDriveStatus(st);
        showToast('Drive Mode stopped. Tap AI-Triage Batch to process frames!');
        return;
      }
      const st = await startNativeDriveMode({
        spacingMeters: 6,
        imuTriggerEnabled: settings.enableImuBumpAssist,
        imuThresholdG: settings.imuThresholdG
      });
      setDriveStatus(st);
      showToast('Background Drive Mode + IMU active!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Drive Mode permissions required.');
    }
  }

  async function handleImportDriveBatch() {
    const frames = await drainNativeDriveFrames();
    if (frames.length === 0) {
      showToast('No pending Drive Mode frames to import.');
      return;
    }
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      const blob = base64ToBlob(f.base64Jpeg, 'image/jpeg');
      await processEvidenceBlob({
        blob,
        source: f.imuPeakG ? 'imu_bump' : 'drive_mode',
        overrideLat: f.lat,
        overrideLon: f.lon,
        imuPeakG: f.imuPeakG,
        openAfter: i === frames.length - 1
      });
    }
  }

  async function toggleImuRadar() {
    if (imuActive) {
      await stopImuMonitoring();
      setImuActive(false);
      return;
    }
    await startImuMonitoring(settings.imuThresholdG);
    setImuActive(true);
    showToast(`IMU Bump Radar active (> ${settings.imuThresholdG.toFixed(2)}G)`);
  }

  const queuedOfflineCount = useMemo(
    () => reports.filter((r) => r.status === 'queued_offline').length,
    [reports]
  );

  const filteredReports = useMemo(() => {
    const now = Date.now();
    const q = searchQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusFilter === 'breached') {
        if (r.status === 'verified_resolved' || new Date(r.slaDeadlineIso).getTime() >= now) return false;
      } else if (statusFilter === 'disputed') {
        if (r.status !== 'disputed_reopened') return false;
      } else if (statusFilter === 'open') {
        if (r.status === 'verified_resolved') return false;
      }
      if (!q) return true;
      return `${r.wardCode} ${r.wardResolution.wardLabel} ${r.landmark} ${r.margLabel} ${r.margTicketId || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [reports, searchQuery, statusFilter]);

  return (
    <div className="min-h-full flex flex-col bg-slate-950 text-slate-100">
      {/* Top App Bar with Android 15/16 Safe-Area Insets */}
      <header className="pt-safe px-4 pb-3 bg-gradient-to-b from-slate-900 to-slate-950 border-b border-slate-800/80 flex items-center justify-between gap-2 sticky top-0 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20 shrink-0">
            <Shield className="w-5 h-5 text-slate-950 stroke-[2.4]" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold tracking-tight text-white truncate">
              MyBMC MARG AI <span className="text-cyan-400">Pro</span>
            </h1>
            <p className="text-[11px] text-slate-400 truncate">
              Zero-Friction Civic AI · YOLO26 + 24-Ward GeoJSON
            </p>
          </div>
        </div>
        <button
          onClick={() => setShowSettings(true)}
          className="p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-300 hover:text-white shrink-0"
          aria-label="Settings"
        >
          <Settings className="w-4 h-4" />
        </button>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto px-4 py-4 pb-28 space-y-4">
        {!online && (
          <div className="rounded-xl bg-amber-950/60 border border-amber-700/50 px-3 py-2 flex items-center gap-2 text-xs text-amber-200">
            <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Offline Mode — YOLO26n &amp; 24-Ward GeoJSON stay 100% active.</span>
          </div>
        )}

        {online && queuedOfflineCount > 0 && (
          <button
            onClick={() => {
              const first = reports.find((r) => r.status === 'queued_offline');
              if (first) setSelectedId(first.id);
            }}
            className="w-full rounded-xl bg-cyan-950/60 border border-cyan-600/40 px-3 py-2 flex items-center justify-between text-xs text-cyan-200"
          >
            <span>{queuedOfflineCount} offline report(s) queued — tap to dispatch now</span>
            <span className="font-bold text-cyan-300">Open →</span>
          </button>
        )}

        {processingStage && (
          <div className="rounded-2xl bg-cyan-950/70 border border-cyan-500/40 p-3.5 flex items-center gap-3 animate-pulse">
            <Sparkles className="w-5 h-5 text-cyan-400 shrink-0" />
            <div className="text-xs font-semibold text-cyan-100">{processingStage}</div>
          </div>
        )}

        {tab === 'home' && (
          <>
            {/* Live Auto-Resolved Jurisdiction Pill */}
            <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
                  <Navigation className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {currentJurisdiction.wardLabel}
                    {currentJurisdiction.prabhagNumber ? ` · Prabhag ${currentJurisdiction.prabhagNumber}` : ''}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                  {currentJurisdiction.agency === 'BMC_WARD'
                    ? `${currentJurisdiction.assistantCommissionerEmail} · ${currentJurisdiction.resolutionMethod === 'polygon_exact' ? 'Exact Polygon' : 'Default Fallback'}`
                    : `${currentJurisdiction.agencyName}`}
                </div>
              </div>
              <button
                onClick={() => refreshGps()}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0"
                title="Refresh GPS"
              >
                <RefreshCw className={`w-4 h-4 ${gpsBusy ? 'animate-spin text-cyan-400' : ''}`} />
              </button>
            </div>

            {/* Zero-Form Hero Action Card */}
            <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950/50 border border-cyan-500/30 p-4 space-y-3.5 shadow-xl">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 text-[10px] font-bold uppercase tracking-wider">
                    <Zap className="w-3 h-3" /> No Forms · No Typing
                  </span>
                  <h2 className="text-base font-extrabold text-white mt-1.5">
                    1-Tap Snap, AI Detects &amp; Fires Complaint
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Auto-fills Ward, Prabhag, Street, MARG Category, Marathi/English Legal Draft &amp; 48h SLA.
                  </p>
                </div>
              </div>

              {/* Optional Voice / Hinglish Hint */}
              <div className="flex items-center gap-2">
                <input
                  value={voiceHint}
                  onChange={(e) => setVoiceHint(e.target.value)}
                  placeholder="Optional voice/Hinglish note (e.g. 'MIDC open manhole')..."
                  className="flex-1 rounded-xl bg-slate-950/80 border border-slate-800 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                />
                <button
                  onClick={handleVoiceHint}
                  className={`p-2.5 rounded-xl border shrink-0 ${
                    listening
                      ? 'bg-rose-500 text-white border-rose-400 animate-pulse'
                      : 'bg-slate-800 text-cyan-300 border-slate-700'
                  }`}
                  title="Speak Hinglish / English / Marathi"
                >
                  <Mic className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={handleOneTapCamera}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-cyan-500 hover:bg-cyan-400 active:scale-[0.99] text-slate-950 font-extrabold py-3.5 px-4 text-sm shadow-lg shadow-cyan-500/25 transition"
                >
                  <Camera className="w-5 h-5" /> Snap Photo
                </button>
                <button
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold py-3.5 px-4 text-sm border border-slate-700 transition"
                >
                  <FolderOpen className="w-5 h-5 text-cyan-300" /> Gallery
                </button>
              </div>

              <button
                onClick={handleDashcamVideoImport}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-slate-950/80 hover:bg-slate-800 text-slate-200 font-semibold py-2.5 px-3 text-xs border border-slate-800 transition"
              >
                <Film className="w-4 h-4 text-amber-400" /> Import Dashcam / Meta Ray-Ban / WhatsApp Video
              </button>

              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) processEvidenceBlob({ blob: file, source: 'gallery_upload' });
                }}
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  handleWebVideoFile(file);
                }}
              />
            </div>

            {/* Evidence Vault & Live 48h Bombay HC SLA Tracker */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Evidence Vault &amp; SLA Tracker ({reports.length})
                </h3>
                <div className="flex gap-1">
                  {(['all', 'open', 'breached', 'disputed'] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setStatusFilter(f)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold capitalize ${
                        statusFilter === f
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                          : 'text-slate-400 bg-slate-900'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {reports.length > 0 && (
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by Ward, Landmark, or MARG Ticket ID..."
                    className="w-full rounded-xl bg-slate-900 border border-slate-800 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500"
                  />
                </div>
              )}

              {filteredReports.length === 0 ? (
                <div className="rounded-2xl bg-slate-900/50 border border-slate-800/80 p-6 text-center text-xs text-slate-400 space-y-1">
                  <p className="font-semibold text-slate-300">No complaints logged yet</p>
                  <p>Tap Snap Photo or start Drive Mode — zero forms needed.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredReports.map((r) => {
                    const msLeft = new Date(r.slaDeadlineIso).getTime() - Date.now();
                    const hrsLeft = Math.round(msLeft / 3600000);
                    const breached = r.status !== 'verified_resolved' && msLeft <= 0;
                    return (
                      <button
                        key={r.id}
                        onClick={() => setSelectedId(r.id)}
                        className="w-full text-left rounded-2xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 p-3.5 space-y-2 transition"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2 py-0.5 rounded-md bg-slate-800 text-cyan-300 text-[10px] font-bold">
                              Ward {r.wardResolution.geoCode}
                              {r.prabhagNumber ? ` · P${r.prabhagNumber}` : ''}
                            </span>
                            {r.boxes.length > 0 && (
                              <span className="px-2 py-0.5 rounded-md bg-orange-500/20 text-orange-300 text-[10px] font-bold">
                                YOLO {r.boxes.length}x
                              </span>
                            )}
                            {r.submittedChannels.length > 0 ? (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">
                                Sent ({r.submittedChannels.length})
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 text-[10px] font-bold">
                                Ready to Send
                              </span>
                            )}
                          </div>
                          <span
                            className={`text-[10px] font-bold flex items-center gap-1 ${
                              r.status === 'verified_resolved'
                                ? 'text-emerald-400'
                                : breached
                                  ? 'text-red-400'
                                  : 'text-amber-300'
                            }`}
                          >
                            {r.status === 'verified_resolved' ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" /> Fixed
                              </>
                            ) : breached ? (
                              <>
                                <AlertTriangle className="w-3 h-3" /> {Math.abs(hrsLeft)}h overdue
                              </>
                            ) : (
                              <>
                                <Clock className="w-3 h-3" /> {Math.max(1, hrsLeft)}h SLA
                              </>
                            )}
                          </span>
                        </div>
                        <div className="text-sm font-bold text-white line-clamp-1">{r.title}</div>
                        <div className="text-[11px] text-slate-400 flex items-center justify-between">
                          <span className="truncate">{r.margLabel}</span>
                          <span className="shrink-0 ml-2">
                            {new Date(r.capturedAtIso).toLocaleDateString('en-IN')}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'drive' && (
          <div className="space-y-4">
            {/* Background Drive Mode HUD */}
            <div className="rounded-3xl bg-gradient-to-br from-slate-900 to-indigo-950/50 border border-indigo-500/30 p-4 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                    CameraX + Fused GPS + IMU Fusion
                  </span>
                  <h2 className="text-base font-extrabold text-white mt-0.5">
                    Background Drive Mode HUD
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Mount on dashboard — samples road every 6m or instantly on pothole jolt (&gt;{settings.imuThresholdG.toFixed(2)}G) even in background.
                  </p>
                </div>
                <Car className={`w-6 h-6 shrink-0 ${driveStatus.running ? 'text-emerald-400 animate-pulse' : 'text-slate-500'}`} />
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-2.5">
                  <div className="text-lg font-extrabold text-cyan-400">{driveStatus.capturedCount}</div>
                  <div className="text-[10px] text-slate-400">Frames Grabbed</div>
                </div>
                <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-2.5">
                  <div className="text-lg font-extrabold text-amber-400">{imuEvents.length}</div>
                  <div className="text-[10px] text-slate-400">IMU Bumps</div>
                </div>
                <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-2.5">
                  <div className="text-lg font-extrabold text-emerald-400">
                    {driveStatus.lastSpeedMs ? Math.round(driveStatus.lastSpeedMs * 3.6) : 0}
                  </div>
                  <div className="text-[10px] text-slate-400">km/h</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={toggleDriveMode}
                  className={`flex items-center justify-center gap-2 rounded-2xl font-extrabold py-3.5 px-4 text-sm transition ${
                    driveStatus.running
                      ? 'bg-rose-500 hover:bg-rose-400 text-white'
                      : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  }`}
                >
                  {driveStatus.running ? (
                    <>
                      <Square className="w-4 h-4" /> Stop Drive
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" /> Start Drive
                    </>
                  )}
                </button>
                <button
                  onClick={handleImportDriveBatch}
                  className="flex items-center justify-center gap-2 rounded-2xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-bold py-3.5 px-3 text-xs"
                >
                  <Sparkles className="w-4 h-4" /> AI-Triage Batch
                </button>
              </div>
            </div>

            {/* Standalone Pocket IMU Bump Radar */}
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Activity className={`w-5 h-5 ${imuActive ? 'text-amber-400 animate-pulse' : 'text-slate-400'}`} />
                  <div>
                    <div className="text-sm font-bold text-white">Pocket IMU Pothole Radar</div>
                    <div className="text-[11px] text-slate-400">
                      Zero camera battery drain — logs GPS when vehicle jolts &gt;{settings.imuThresholdG.toFixed(2)}G
                    </div>
                  </div>
                </div>
                <button
                  onClick={toggleImuRadar}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                    imuActive ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  {imuActive ? 'Active' : 'Enable'}
                </button>
              </div>

              {!isNativeAndroid() && imuActive && (
                <div className="text-[11px] text-cyan-300">
                  Live Web Z-force: {webImuPeakG.toFixed(2)} G
                </div>
              )}

              {imuEvents.length > 0 && (
                <div className="space-y-1.5 max-h-48 overflow-y-auto pt-1">
                  {imuEvents.slice(0, 10).map((ev) => (
                    <div
                      key={ev.id}
                      className="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2 flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold text-amber-300">{ev.peakG.toFixed(2)} G Jolt</span>
                      <span className="text-slate-400 font-mono text-[11px]">
                        {ev.lat != null && ev.lon != null
                          ? `${ev.lat.toFixed(5)}, ${ev.lon.toFixed(5)}`
                          : 'No GPS'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'map' && (
          <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading 24-Ward Map...</div>}>
            <WardMapTab
              reports={reports}
              onSelectReport={(id) => setSelectedId(id)}
              onToast={showToast}
            />
          </Suspense>
        )}
      </main>

      {/* Bottom Tab Navigation with Safe Area */}
      <nav className="fixed bottom-0 inset-x-0 z-30 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 pb-safe px-4 pt-2 grid grid-cols-3 gap-2">
        {[
          { id: 'home', label: 'Snap & Fire', icon: Camera },
          { id: 'drive', label: 'Drive + IMU', icon: Car },
          { id: 'map', label: 'Map & Wards', icon: MapIcon }
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as typeof tab)}
              className={`flex flex-col items-center justify-center py-1.5 rounded-xl transition ${
                active ? 'text-cyan-400 bg-cyan-500/10' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-bold mt-0.5">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-24 inset-x-4 z-50 flex justify-center pointer-events-none">
          <div className="rounded-2xl bg-slate-800 border border-cyan-500/40 text-white text-xs font-semibold px-4 py-2.5 shadow-2xl">
            {toast}
          </div>
        </div>
      )}

      {/* Detail & Forensics Modal */}
      {selectedId && (
        <Suspense fallback={null}>
          <ReportDetailModal
            reportId={selectedId}
            onClose={() => setSelectedId(null)}
            onUpdated={refreshData}
            onDeleted={async () => {
              await deleteReport(selectedId);
              setSelectedId(null);
              await refreshData();
              showToast('Record deleted from vault.');
            }}
            onToast={showToast}
          />
        </Suspense>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <Suspense fallback={null}>
          <SettingsModal
            settings={settings}
            onSave={async (next) => {
              setSettings(next);
              await saveSettings(next);
              showToast('Settings saved locally.');
            }}
            onWipeVault={async () => {
              await clearAllVaultData();
              await refreshData();
              showToast('All local reports and IMU logs cleared.');
            }}
            onClose={() => setShowSettings(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
