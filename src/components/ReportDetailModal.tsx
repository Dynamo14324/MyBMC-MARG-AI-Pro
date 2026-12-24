import { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  FileWarning,
  Globe,
  Mail,
  MessageCircle,
  Phone,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { MARG_CATEGORIES, getMargCategory } from '../data/margCategories';
import { BMC_WARDS } from '../data/bmcWardsMeta';
import { buildOfflineDraft } from '../lib/aiTriage';
import { buildDisputeAndRtiText, buildEvidenceZip } from '../lib/evidencePack';
import { computeClosureVisualDiff } from '../lib/imageForensics';
import {
  dispatchComplaintEmail,
  dispatchWhatsApp,
  dispatchXEscalation,
  exportZipCrossPlatform
} from '../lib/nativeBridge';
import { matchProbableRoadTenders } from '../lib/tenderMatcher';
import { getReportWithBlobs, saveReport, type ReportBlobs } from '../lib/vaultDb';
import type { CivicReport } from '../types';

interface Props {
  reportId: string;
  onClose: () => void;
  onUpdated: () => void;
  onDeleted: () => void;
  onToast: (msg: string) => void;
}

export function ReportDetailModal({ reportId, onClose, onUpdated, onDeleted, onToast }: Props) {
  const [report, setReport] = useState<CivicReport | null>(null);
  const [blobs, setBlobs] = useState<ReportBlobs | null>(null);
  const [showAnnotated, setShowAnnotated] = useState(true);
  const [draftLang, setDraftLang] = useState<'en' | 'mr'>('en');
  const [showEditFields, setShowEditFields] = useState(false);
  const [disputeReason, setDisputeReason] = useState('Defect still present on site — closed only on paper.');
  const [ticketInput, setTicketInput] = useState('');
  const [compareMode, setCompareMode] = useState<'split' | 'slider'>('slider');
  const [sliderPct, setSliderPct] = useState(50);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getReportWithBlobs(reportId).then((res) => {
      if (!cancelled && res) {
        setReport(res.report);
        setBlobs(res.blobs);
        setTicketInput(res.report.margTicketId || '');
        if (res.report.closureForensics?.disputeReason) {
          setDisputeReason(res.report.closureForensics.disputeReason);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [reportId]);

  const urls = useMemo(() => {
    if (!blobs) return null;
    return {
      orig: URL.createObjectURL(blobs.originalBlob),
      annotated: blobs.annotatedBlob ? URL.createObjectURL(blobs.annotatedBlob) : null,
      closure: blobs.closureBlob ? URL.createObjectURL(blobs.closureBlob) : null
    };
  }, [blobs]);

  useEffect(() => {
    return () => {
      if (urls) {
        URL.revokeObjectURL(urls.orig);
        if (urls.annotated) URL.revokeObjectURL(urls.annotated);
        if (urls.closure) URL.revokeObjectURL(urls.closure);
      }
    };
  }, [urls]);

  if (!report || !blobs) return null;

  const activePhotoBlob = (showAnnotated && blobs.annotatedBlob) || blobs.originalBlob;
  const activePhotoUrl = (showAnnotated && urls?.annotated) || urls?.orig || '';
  const cat = getMargCategory(report.categoryId);

  const deadlineMs = new Date(report.slaDeadlineIso).getTime();
  const msLeft = deadlineMs - Date.now();
  const hoursLeft = Math.round(msLeft / 3600000);
  const isBreached = report.status !== 'verified_resolved' && msLeft <= 0;

  const imageWarnings = report.quality.warnings.filter((w) => !w.startsWith('No EXIF GPS'));

  async function persist(next: CivicReport, nextBlobs: ReportBlobs = blobs!) {
    setReport(next);
    setBlobs(nextBlobs);
    await saveReport(next, nextBlobs);
    onUpdated();
  }

  async function markChannelSent(channel: CivicReport['submittedChannels'][number]) {
    const channels = Array.from(new Set([...report!.submittedChannels, channel]));
    const nextStatus = report!.status === 'draft' || report!.status === 'queued_offline' ? 'submitted' : report!.status;
    await persist({
      ...report!,
      submittedChannels: channels,
      status: nextStatus,
      updatedAtIso: new Date().toISOString()
    });
  }

  function applyMetadataOverride(patch: Partial<CivicReport>) {
    const nextWard = patch.wardResolution ?? report!.wardResolution;
    const nextCatId = patch.categoryId ?? report!.categoryId;
    const nextLandmark = patch.landmark ?? report!.landmark;
    const gpsText =
      report!.lat != null && report!.lon != null
        ? `${report!.lat.toFixed(6)}, ${report!.lon.toFixed(6)}`
        : 'Manual / No GPS';

    const rebuilt = buildOfflineDraft({
      categoryId: nextCatId,
      ward: nextWard,
      landmark: nextLandmark,
      gpsText,
      userNotes: report!.userNotes,
      yoloBoxes: report!.boxes,
      imuPeakG: report!.imuPeakG
    });
    const nextSlaIso = new Date(
      new Date(report!.capturedAtIso).getTime() + rebuilt.slaHours * 3600 * 1000
    ).toISOString();
    const tenders = matchProbableRoadTenders(nextWard.wardCode, nextLandmark, nextCatId);

    persist({
      ...report!,
      ...patch,
      issueType: rebuilt.issueType,
      margLabel: rebuilt.margLabel,
      department: rebuilt.department,
      slaHours: rebuilt.slaHours,
      slaDeadlineIso: nextSlaIso,
      title: rebuilt.title,
      draftReportEn: rebuilt.draftReportEn,
      draftReportMr: rebuilt.draftReportMr,
      tenderMatches: tenders,
      updatedAtIso: new Date().toISOString()
    });
  }

  async function handleEmail() {
    await dispatchComplaintEmail({ report: report!, imageBlob: activePhotoBlob });
    await markChannelSent('email');
    onToast('Email draft opened with watermarked evidence attached!');
  }

  async function handleWhatsApp(target: 'assist' | 'engineer') {
    const phone =
      target === 'engineer' && report!.wardResolution.wardEngineerWhatsApp
        ? report!.wardResolution.wardEngineerWhatsApp
        : '918999228999';
    await dispatchWhatsApp({ report: report!, phoneNumber: phone, imageBlob: activePhotoBlob });
    await markChannelSent('whatsapp');
    onToast(
      target === 'engineer'
        ? `Sharing to Ward ${report!.wardCode} Road Engineer WhatsApp`
        : 'Sharing to MyBMC Assist (89992 28999) — details copied!'
    );
  }

  async function handleXPost() {
    await dispatchXEscalation({ report: report!, imageBlob: activePhotoBlob });
    await markChannelSent('x');
    onToast('X post prepared with Ward handle & photo!');
  }

  async function handleMargPortalBridge() {
    const gps = report!.lat != null && report!.lon != null ? `${report!.lat.toFixed(6)}, ${report!.lon.toFixed(6)}` : 'N/A';
    const payload = [
      `Ward: ${report!.wardResolution.wardLabel}${report!.wardResolution.prabhagNumber ? ` (Prabhag ${report!.wardResolution.prabhagNumber})` : ''}`,
      `Category: ${report!.margLabel}`,
      `Department: ${report!.department}`,
      `Landmark: ${report!.landmark}`,
      `GPS: ${gps}`,
      '',
      report!.draftReportEn
    ].join('\n');
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      // ignore
    }
    await markChannelSent('marg_web');
    window.open(report!.wardResolution.ulbPortalUrl || 'https://marg.mcgm.gov.in', '_blank');
    onToast('Full MARG complaint copied! Paste directly into portal.');
  }

  async function handleClosureUpload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const diff = await computeClosureVisualDiff(
        blobs!.originalBlob,
        file,
        report!.lat,
        report!.lon,
        report!.originalSha256
      );
      const { reopenDraft, rtiDraft } = buildDisputeAndRtiText(report!, disputeReason);
      const next: CivicReport = {
        ...report!,
        status: diff.suspectFakeClosure ? 'disputed_reopened' : 'closed_by_bmc',
        updatedAtIso: new Date().toISOString(),
        closureForensics: {
          ...diff,
          disputeReason,
          reopenDraft,
          rtiDraft,
          comparedAtIso: new Date().toISOString()
        }
      };
      await persist(next, { ...blobs!, closureBlob: file });
      onToast(
        diff.suspectFakeClosure
          ? 'Forensic mismatch flagged! Re-open & RTI drafts ready.'
          : 'Closure photo saved — inspect slider below.'
      );
    } catch {
      onToast('Could not read closure photo — please choose a valid JPEG/PNG.');
    } finally {
      setBusy(false);
    }
  }

  async function handleExportZip() {
    setBusy(true);
    try {
      const { bytes, filename } = await buildEvidenceZip(report!, blobs!);
      await exportZipCrossPlatform(bytes, filename, `Evidence ZIP (${report!.wardCode})`);
      onToast(`Exported ${filename}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleFireReopenEmail() {
    const { reopenDraft } = buildDisputeAndRtiText(report!, disputeReason);
    const updated: CivicReport = {
      ...report!,
      status: 'disputed_reopened',
      draftReportEn: reopenDraft,
      title: `DISPUTE RE-OPEN: ${report!.title}`.slice(0, 96)
    };
    await dispatchComplaintEmail({ report: updated, imageBlob: activePhotoBlob });
    await persist(updated);
    onToast('Dispute re-open email drafted to Assistant Commissioner!');
  }

  const activeDraftText = draftLang === 'mr' ? (report.draftReportMr || report.draftReportEn) : report.draftReportEn;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex flex-col">
      <div className="pt-safe px-4 pb-3 border-b border-slate-800 flex items-center justify-between bg-slate-900/95">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 text-cyan-300 text-[11px] font-bold">
              Ward {report.wardResolution.geoCode}
              {report.wardResolution.prabhagNumber ? ` · Prabhag ${report.wardResolution.prabhagNumber}` : ''}
            </span>
            <span
              className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                isBreached
                  ? 'bg-red-500/25 text-red-300'
                  : report.status === 'verified_resolved'
                    ? 'bg-emerald-500/25 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {report.status === 'verified_resolved'
                ? 'Verified Fixed'
                : isBreached
                  ? `SLA Breached (${Math.abs(hoursLeft)}h overdue)`
                  : `Bombay HC SLA: ${Math.max(1, hoursLeft)}h left`}
            </span>
          </div>
          <h2 className="text-sm font-bold text-white truncate mt-1">{report.title}</h2>
        </div>
        <button
          onClick={onClose}
          className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
          aria-label="Close detail"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 pb-safe">
        {/* Annotated vs Original Switcher */}
        <div className="rounded-2xl overflow-hidden border border-slate-800 bg-slate-900">
          <div className="relative">
            <img src={activePhotoUrl} alt="Civic evidence" className="w-full max-h-72 object-contain bg-black" />
            <div className="absolute top-2.5 right-2.5 flex gap-1.5">
              <button
                onClick={() => setShowAnnotated(true)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold backdrop-blur ${
                  showAnnotated ? 'bg-cyan-500 text-slate-950' : 'bg-slate-900/80 text-slate-300'
                }`}
              >
                AI + Watermark
              </button>
              <button
                onClick={() => setShowAnnotated(false)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold backdrop-blur ${
                  !showAnnotated ? 'bg-cyan-500 text-slate-950' : 'bg-slate-900/80 text-slate-300'
                }`}
              >
                Raw Original
              </button>
            </div>
          </div>
          <div className="p-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 border-t border-slate-800">
            <span>Model: <strong className="text-slate-200">{report.modelUsed}</strong></span>
            <span>SHA-256: <code className="text-cyan-300">{report.originalSha256.slice(0, 12)}</code></span>
            <span>Detections: <strong className="text-amber-300">{report.boxes.length}</strong></span>
          </div>
        </div>

        {/* Quality Pre-Check Warning (only if blur/low-light/glare) */}
        {imageWarnings.length > 0 && (
          <div className="rounded-2xl bg-amber-950/40 border border-amber-700/50 p-3 flex items-start gap-2 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <strong className="text-amber-300">Photo Quality Note ({report.quality.score}/100):</strong>{' '}
              {imageWarnings[0]}
            </div>
          </div>
        )}

        {/* Agency Jurisdiction Guardrail */}
        {report.wardResolution.agency !== 'BMC_WARD' && (
          <div className="rounded-2xl bg-amber-950/50 border border-amber-700/60 p-3 text-xs text-amber-200 space-y-1">
            <div className="font-bold flex items-center gap-1.5 text-amber-300">
              <AlertOctagon className="w-4 h-4" /> Special Road Agency Detected: {report.wardResolution.agencyName}
            </div>
            <p>{report.wardResolution.agencyNote}</p>
          </div>
        )}

        {/* 1-Tap Zero-Jhunzat Complaint Blaster */}
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> 1-Tap Multi-Channel Complaint Dispatch
            </h3>
            <span className="text-[11px] text-slate-400">
              Sent: {report.submittedChannels.length > 0 ? report.submittedChannels.join(', ') : 'Not yet'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleEmail}
              className="flex items-center justify-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold py-3 px-3 text-xs shadow-lg shadow-cyan-500/20"
            >
              <Mail className="w-4 h-4" /> Email Ward AC
            </button>
            <button
              onClick={() => handleWhatsApp('assist')}
              className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-3 px-3 text-xs"
            >
              <MessageCircle className="w-4 h-4" /> MyBMC WhatsApp
            </button>
            <button
              onClick={() => handleWhatsApp('engineer')}
              className="flex items-center justify-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 font-semibold py-2.5 px-3 text-xs border border-slate-700"
            >
              <MessageCircle className="w-4 h-4" /> Ward Road Eng
            </button>
            <button
              onClick={handleXPost}
              className="flex items-center justify-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 font-semibold py-2.5 px-3 text-xs border border-slate-700"
            >
              <Share2 className="w-4 h-4" /> Post {report.wardResolution.xHandle}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleMargPortalBridge}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-indigo-200 font-semibold py-2.5 px-3 text-xs"
            >
              <Globe className="w-4 h-4" /> Copy + Open MARG
            </button>
            <a
              href={cat.emergencyPhone ? `tel:${cat.emergencyPhone}` : 'tel:1916'}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 font-semibold py-2.5 px-3 text-xs"
            >
              <Phone className="w-4 h-4" /> {cat.emergencyPhone ? `Call ${cat.emergencyPhone}` : 'Helpline 1916'}
            </a>
          </div>
        </div>

        {/* Probable Tender Match */}
        {report.tenderMatches.length > 0 && (
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Probable MCGM / MMR Road Tender Notices (Verify on MahaTenders)
            </h3>
            {report.tenderMatches.map((t) => (
              <div key={t.id} className="text-xs bg-slate-950/70 rounded-xl p-2.5 border border-slate-800 space-y-1">
                <div className="font-semibold text-white">{t.title}</div>
                <div className="text-[11px] text-slate-400 flex items-center justify-between">
                  <span>Ref: {t.ref || t.id}</span>
                  <a href={t.url} target="_blank" rel="noreferrer" className="text-cyan-400 flex items-center gap-1">
                    Notice <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Auto-Generated Bilingual Draft + Optional Edit Accordion */}
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-200">Legal Draft</span>
              <div className="flex rounded-lg bg-slate-950 p-0.5 border border-slate-800 text-[10px] font-bold">
                <button
                  onClick={() => setDraftLang('en')}
                  className={`px-2 py-0.5 rounded-md ${draftLang === 'en' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'}`}
                >
                  EN
                </button>
                <button
                  onClick={() => setDraftLang('mr')}
                  className={`px-2 py-0.5 rounded-md ${draftLang === 'mr' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'}`}
                >
                  मराठी
                </button>
              </div>
            </div>
            <button
              onClick={() => {
                navigator.clipboard.writeText(activeDraftText);
                onToast(draftLang === 'mr' ? 'Marathi complaint copied!' : 'English complaint copied!');
              }}
              className="text-xs text-cyan-400 flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5" /> Copy
            </button>
          </div>
          <pre className="text-xs text-slate-300 whitespace-pre-wrap font-sans bg-slate-950/70 rounded-xl p-3 border border-slate-800 leading-relaxed">
            {activeDraftText}
          </pre>

          <button
            onClick={() => setShowEditFields(!showEditFields)}
            className="w-full flex items-center justify-between text-xs font-semibold text-slate-400 pt-1"
          >
            <span>Optional: Override Ward, Category, Landmark, or Ticket ID</span>
            <ChevronDown className={`w-4 h-4 transition ${showEditFields ? 'rotate-180' : ''}`} />
          </button>

          {showEditFields && (
            <div className="space-y-2.5 pt-2 border-t border-slate-800">
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">MARG Ticket ID (if logged on portal)</label>
                <div className="flex gap-2">
                  <input
                    value={ticketInput}
                    onChange={(e) => setTicketInput(e.target.value)}
                    placeholder="e.g. MARG-2026-88412"
                    className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
                  />
                  <button
                    onClick={() => {
                      persist({ ...report, margTicketId: ticketInput.trim() || undefined });
                      onToast('Ticket ID saved');
                    }}
                    className="rounded-xl bg-cyan-500 text-slate-950 px-3 text-xs font-bold"
                  >
                    Save ID
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">MARG Category (auto-updates draft &amp; SLA)</label>
                <select
                  value={report.categoryId}
                  onChange={(e) => applyMetadataOverride({ categoryId: e.target.value })}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
                >
                  {MARG_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.margLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">BMC Ward Override (auto-updates AC &amp; draft)</label>
                <select
                  value={report.wardCode}
                  onChange={(e) => {
                    const w = BMC_WARDS.find((x) => x.code === e.target.value)!;
                    applyMetadataOverride({
                      wardCode: w.code,
                      wardResolution: {
                        ...report.wardResolution,
                        wardCode: w.code,
                        geoCode: w.geoCode,
                        wardLabel: w.label,
                        assistantCommissionerEmail: w.acEmail,
                        wardEngineerWhatsApp: w.roadEngWhatsApp,
                        xHandle: w.xHandle,
                        officeAddress: w.officeAddress,
                        resolutionMethod: 'manual'
                      }
                    });
                  }}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
                >
                  {BMC_WARDS.map((w) => (
                    <option key={w.code} value={w.code}>
                      {w.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Landmark</label>
                <input
                  value={report.landmark}
                  onChange={(e) => applyMetadataOverride({ landmark: e.target.value })}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
                />
              </div>
            </div>
          )}
        </div>

        {/* Closure Forensics & RTI Escalation */}
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
              <FileWarning className="w-4 h-4" /> Fake-Closure Forensics &amp; RTI Pack
            </h3>
            <button
              onClick={() => persist({ ...report, status: 'verified_resolved', updatedAtIso: new Date().toISOString() })}
              className="text-[11px] font-semibold text-emerald-400 flex items-center gap-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Mark Fixed
            </button>
          </div>

          <p className="text-xs text-slate-400">
            Did BMC mark this &ldquo;Closed&rdquo; without fixing it? Upload their closure photo to verify GPS EXIF distance &amp; hash match.
          </p>

          <label className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 py-2.5 px-3 text-xs font-semibold text-slate-200 cursor-pointer hover:border-cyan-500">
            <Upload className="w-4 h-4 text-cyan-400" />
            {busy ? 'Analyzing closure photo...' : 'Upload BMC Closure Photo to Verify'}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                handleClosureUpload(file);
              }}
            />
          </label>

          {report.closureForensics && (
            <div className="space-y-2.5">
              {urls?.closure && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      Visual Pixel Delta:{' '}
                      <strong className="text-cyan-300">
                        {Math.round((report.closureForensics.visualChangeScore ?? 0) * 100)}%
                      </strong>
                    </span>
                    <div className="flex rounded-lg bg-slate-950 p-0.5 border border-slate-800 text-[10px] font-bold">
                      <button
                        onClick={() => setCompareMode('slider')}
                        className={`px-2 py-0.5 rounded ${compareMode === 'slider' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'}`}
                      >
                        Wipe Slider
                      </button>
                      <button
                        onClick={() => setCompareMode('split')}
                        className={`px-2 py-0.5 rounded ${compareMode === 'split' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'}`}
                      >
                        Side-by-Side
                      </button>
                    </div>
                  </div>

                  {compareMode === 'slider' ? (
                    <div className="space-y-1.5">
                      <div className="relative h-48 rounded-xl overflow-hidden border border-slate-800 bg-black select-none">
                        <img src={urls.closure} alt="Closure" className="w-full h-full object-contain" />
                        <div
                          className="absolute inset-0 overflow-hidden"
                          style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                        >
                          <img src={urls.orig} alt="Original" className="w-full h-full object-contain" />
                        </div>
                        <div
                          className="absolute inset-y-0 w-0.5 bg-cyan-400 shadow"
                          style={{ left: `${sliderPct}%` }}
                        />
                        <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-black/70 text-[10px] text-white">
                          Original
                        </span>
                        <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-[10px] text-amber-300">
                          Closure
                        </span>
                      </div>
                      <input
                        type="range"
                        min={5}
                        max={95}
                        value={sliderPct}
                        onChange={(e) => setSliderPct(Number(e.target.value))}
                        className="w-full accent-cyan-400"
                        aria-label="Compare before and closure photo"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <div className="text-[10px] text-slate-400 mb-1">Original Evidence</div>
                        <img src={urls.orig} alt="Before" className="w-full h-28 object-cover rounded-lg border border-slate-800" />
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400 mb-1">BMC Closure Photo</div>
                        <img src={urls.closure} alt="Closure" className="w-full h-28 object-cover rounded-lg border border-slate-800" />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {report.closureForensics.exifMismatchWarning && (
                <div className="rounded-xl bg-red-950/60 border border-red-700/60 p-2.5 text-xs text-red-200">
                  <strong>Forensic Alert:</strong> {report.closureForensics.exifMismatchWarning}
                </div>
              )}

              <input
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-white"
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={handleFireReopenEmail}
                  className="rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold py-2.5 px-3 text-xs"
                >
                  Send Dispute Email
                </button>
                <button
                  onClick={() => {
                    const { rtiDraft } = buildDisputeAndRtiText(report, disputeReason);
                    navigator.clipboard.writeText(rtiDraft);
                    onToast('RTI Section 6(1) draft copied!');
                  }}
                  className="rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold py-2.5 px-3 text-xs border border-slate-700"
                >
                  Copy RTI Sec 6(1)
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              onClick={handleExportZip}
              disabled={busy}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-semibold py-2.5 px-3 text-xs border border-slate-700"
            >
              <Archive className="w-4 h-4 text-cyan-400" /> Export Evidence ZIP
            </button>
            <button
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  window.setTimeout(() => setConfirmDelete(false), 3500);
                  return;
                }
                onDeleted();
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl font-semibold py-2.5 px-3 text-xs border ${
                confirmDelete
                  ? 'bg-red-600 text-white border-red-400'
                  : 'bg-slate-900 hover:bg-red-950/50 text-red-400 border-red-900/50'
              }`}
            >
              <Trash2 className="w-4 h-4" /> {confirmDelete ? 'Confirm Delete?' : 'Delete Record'}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 justify-center pb-4">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          All evidence &amp; API keys stay strictly on your device.
        </div>
      </div>
    </div>
  );
}
