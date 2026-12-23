import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { CivicReport, ImuBumpEvent } from '../types';

export interface DriveStatusResult {
  running: boolean;
  paused: boolean;
  sessionId?: string;
  capturedCount: number;
  analyzedCount: number;
  detectedCount: number;
  skippedQualityCount: number;
  lastLat?: number;
  lastLon?: number;
  lastSpeedMs?: number;
  lastError?: string;
}

export interface DriveCapturedFrame {
  id: string;
  filePath: string;
  base64Jpeg: string;
  lat: number;
  lon: number;
  accuracyM: number;
  speedMs: number;
  headingDeg: number;
  capturedAtMs: number;
  imuPeakG?: number;
}

interface DriveModePluginInterface {
  startDriveMode(opts: { spacingMeters: number; imuTriggerEnabled: boolean; imuThresholdG: number }): Promise<DriveStatusResult>;
  stopDriveMode(): Promise<DriveStatusResult>;
  pauseDriveMode(): Promise<DriveStatusResult>;
  resumeDriveMode(): Promise<DriveStatusResult>;
  getStatus(): Promise<DriveStatusResult>;
  drainCapturedFrames(): Promise<{ frames: DriveCapturedFrame[] }>;
}

interface ImuBumpPluginInterface {
  startMonitoring(opts: { thresholdG: number }): Promise<{ active: boolean }>;
  stopMonitoring(): Promise<{ active: boolean }>;
  drainEvents(): Promise<{ events: ImuBumpEvent[] }>;
}

interface CivicDispatchPluginInterface {
  sendEmailWithAttachment(opts: {
    to: string;
    cc?: string;
    subject: string;
    body: string;
    imageBase64?: string;
    fileName?: string;
  }): Promise<{ launched: boolean }>;
  shareToAppWithImage(opts: {
    targetPackage?: string;
    phoneNumber?: string;
    text: string;
    imageBase64?: string;
    fileName?: string;
  }): Promise<{ launched: boolean; copiedToClipboard: boolean }>;
  saveAndShareZip(opts: {
    zipBase64: string;
    fileName: string;
    title: string;
  }): Promise<{ savedPath: string }>;
  getSystemInsets(): Promise<{ topPx: number; bottomPx: number }>;
}

interface VideoImportPluginInterface {
  pickAndSampleVideo(opts: { maxFrames: number; intervalMs: number }): Promise<{
    frames: Array<{ base64Jpeg: string; timestampMs: number }>;
    videoName: string;
  }>;
  consumePendingSharedMedia(): Promise<{
    items: Array<{ mimeType: string; base64Data: string; name: string }>;
  }>;
}

const DriveModeNative = registerPlugin<DriveModePluginInterface>('DriveMode');
const ImuBumpNative = registerPlugin<ImuBumpPluginInterface>('ImuBump');
const CivicDispatchNative = registerPlugin<CivicDispatchPluginInterface>('CivicDispatch');
const VideoImportNative = registerPlugin<VideoImportPluginInterface>('VideoImport');

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function getNativeSafeInsets(): Promise<{ topPx: number; bottomPx: number }> {
  if (!isNativeAndroid()) return { topPx: 0, bottomPx: 0 };
  try {
    return await CivicDispatchNative.getSystemInsets();
  } catch {
    return { topPx: 28, bottomPx: 16 };
  }
}

export async function startNativeDriveMode(opts: {
  spacingMeters: number;
  imuTriggerEnabled: boolean;
  imuThresholdG: number;
}): Promise<DriveStatusResult> {
  if (!isNativeAndroid()) {
    return {
      running: true,
      paused: false,
      sessionId: `web-${Date.now()}`,
      capturedCount: 0,
      analyzedCount: 0,
      detectedCount: 0,
      skippedQualityCount: 0
    };
  }
  return DriveModeNative.startDriveMode(opts);
}

export async function stopNativeDriveMode(): Promise<DriveStatusResult> {
  if (!isNativeAndroid()) {
    return {
      running: false,
      paused: false,
      capturedCount: 0,
      analyzedCount: 0,
      detectedCount: 0,
      skippedQualityCount: 0
    };
  }
  return DriveModeNative.stopDriveMode();
}

export async function getNativeDriveStatus(): Promise<DriveStatusResult | null> {
  if (!isNativeAndroid()) return null;
  try {
    return await DriveModeNative.getStatus();
  } catch {
    return null;
  }
}

export async function drainNativeDriveFrames(): Promise<DriveCapturedFrame[]> {
  if (!isNativeAndroid()) return [];
  try {
    const res = await DriveModeNative.drainCapturedFrames();
    return res.frames || [];
  } catch {
    return [];
  }
}

export async function startImuMonitoring(thresholdG: number): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const r = await ImuBumpNative.startMonitoring({ thresholdG });
    return r.active;
  } catch {
    return false;
  }
}

export async function stopImuMonitoring(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await ImuBumpNative.stopMonitoring();
  } catch {
    // ignore
  }
}

export async function drainImuEvents(): Promise<ImuBumpEvent[]> {
  if (!isNativeAndroid()) return [];
  try {
    const r = await ImuBumpNative.drainEvents();
    return r.events || [];
  } catch {
    return [];
  }
}

export async function pickAndSampleDashcamVideo(
  maxFrames = 8,
  intervalMs = 2000
): Promise<{ frames: Array<{ base64Jpeg: string; timestampMs: number }>; videoName: string } | null> {
  if (!isNativeAndroid()) return null;
  return VideoImportNative.pickAndSampleVideo({ maxFrames, intervalMs });
}

export async function consumePendingSharedMedia(): Promise<
  Array<{ mimeType: string; base64Data: string; name: string }>
> {
  if (!isNativeAndroid()) return [];
  try {
    const res = await VideoImportNative.consumePendingSharedMedia();
    return res.items || [];
  } catch {
    return [];
  }
}

export async function blobToBase64Clean(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export async function dispatchComplaintEmail(params: {
  report: CivicReport;
  imageBlob?: Blob;
}): Promise<void> {
  const { report, imageBlob } = params;
  const to = report.wardResolution.assistantCommissionerEmail || 'mcgm24x7@gmail.com';
  const subject = `[MARG Civic Grievance] ${report.title}`;
  const body = report.draftReportEn + (report.draftReportMr ? `\n\n${report.draftReportMr}` : '');

  if (isNativeAndroid()) {
    const imageBase64 = imageBlob ? await blobToBase64Clean(imageBlob) : undefined;
    await CivicDispatchNative.sendEmailWithAttachment({
      to,
      subject,
      body,
      imageBase64,
      fileName: `MARG_${report.wardCode}_${report.id.slice(0, 6)}.jpg`
    });
    return;
  }

  window.open(
    `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
    '_blank'
  );
}

export async function dispatchWhatsApp(params: {
  report: CivicReport;
  phoneNumber: string;
  imageBlob?: Blob;
}): Promise<void> {
  const { report, phoneNumber, imageBlob } = params;
  const gpsStr =
    report.lat != null && report.lon != null
      ? `https://maps.google.com/?q=${report.lat.toFixed(6)},${report.lon.toFixed(6)}`
      : '';
  const msg = `${report.title}\nWard: ${report.wardResolution.wardLabel}${report.wardResolution.prabhagNumber ? ` (Prabhag ${report.wardResolution.prabhagNumber})` : ''}\nCategory: ${report.margLabel}\nLocation: ${report.landmark}\n${gpsStr}\n\n${report.draftReportEn.slice(0, 500)}`;

  try {
    await navigator.clipboard.writeText(msg);
  } catch {
    // ignore
  }

  if (isNativeAndroid()) {
    const imageBase64 = imageBlob ? await blobToBase64Clean(imageBlob) : undefined;
    await CivicDispatchNative.shareToAppWithImage({
      targetPackage: 'com.whatsapp',
      phoneNumber,
      text: msg,
      imageBase64,
      fileName: `MARG_${report.wardCode}_${report.id.slice(0, 6)}.jpg`
    });
    return;
  }

  window.open(`https://wa.me/${phoneNumber}?text=${encodeURIComponent(msg)}`, '_blank');
}

export async function dispatchXEscalation(params: {
  report: CivicReport;
  imageBlob?: Blob;
}): Promise<void> {
  const { report, imageBlob } = params;
  const gpsStr =
    report.lat != null && report.lon != null
      ? `https://maps.google.com/?q=${report.lat.toFixed(5)},${report.lon.toFixed(5)}`
      : '';
  const post = `@mybmc ${report.wardResolution.xHandle} Civic hazard in ${report.wardResolution.wardLabel}${report.wardResolution.prabhagNumber ? ` (Prabhag ${report.wardResolution.prabhagNumber})` : ''}: ${report.margLabel} near ${report.landmark}. ${gpsStr} (${report.slaHours}h Bombay HC SLA applies). #MumbaiCivic #MyBMCMARG`;

  try {
    await navigator.clipboard.writeText(post);
  } catch {
    // ignore
  }

  if (isNativeAndroid() && imageBlob) {
    const imageBase64 = await blobToBase64Clean(imageBlob);
    await CivicDispatchNative.shareToAppWithImage({
      targetPackage: 'com.twitter.android',
      text: post,
      imageBase64,
      fileName: `MARG_X_${report.wardCode}_${report.id.slice(0, 6)}.jpg`
    });
    return;
  }

  window.open(`https://x.com/intent/tweet?text=${encodeURIComponent(post)}`, '_blank');
}

export async function exportZipCrossPlatform(bytes: Uint8Array, fileName: string, title: string): Promise<void> {
  if (isNativeAndroid()) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    await CivicDispatchNative.saveAndShareZip({
      zipBase64: btoa(bin),
      fileName,
      title
    });
    return;
  }
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([ab], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function scheduleSlaReminder(report: CivicReport): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') return;
    const deadlineMs = new Date(report.slaDeadlineIso).getTime();
    const now = Date.now();
    if (deadlineMs <= now) return;

    const notifId = Math.abs(
      report.id.split('').reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0)
    ) % 100000;

    await LocalNotifications.schedule({
      notifications: [
        {
          id: notifId,
          title: `48h Bombay HC SLA Check — Ward ${report.wardCode}`,
          body: `Verify if "${report.title}" was actually fixed or needs Closure Dispute / RTI escalation.`,
          schedule: { at: new Date(deadlineMs) }
        }
      ]
    });
  } catch {
    // non-fatal
  }
}
