import exifr from 'exifr';
import type { DetectionBox, QualityMetrics, WardResolution } from '../types';
import type { WorkerRequest, WorkerResponse } from '../workers/visionPrecheck.worker';
import { haversineMeters } from './geoRouter';

let workerInstance: Worker | null = null;

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(
      new URL('../workers/visionPrecheck.worker.ts', import.meta.url),
      { type: 'module' }
    );
  }
  return workerInstance;
}

export async function sha256Hex(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function extractExifMetadata(blob: Blob): Promise<{
  hasExifGps: boolean;
  exifLat?: number;
  exifLon?: number;
  exifTimestampIso?: string;
}> {
  try {
    const parsed = await exifr.parse(blob, {
      gps: true,
      exif: true,
      tiff: true,
      pick: ['latitude', 'longitude', 'DateTimeOriginal', 'CreateDate', 'ModifyDate']
    });
    if (!parsed) return { hasExifGps: false };
    const lat = typeof parsed.latitude === 'number' && Number.isFinite(parsed.latitude) ? parsed.latitude : undefined;
    const lon = typeof parsed.longitude === 'number' && Number.isFinite(parsed.longitude) ? parsed.longitude : undefined;
    const rawDate = parsed.DateTimeOriginal || parsed.CreateDate || parsed.ModifyDate;
    let exifTimestampIso: string | undefined;
    if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
      exifTimestampIso = rawDate.toISOString();
    } else if (typeof rawDate === 'string' && rawDate.trim()) {
      const parsedDt = new Date(rawDate);
      if (!Number.isNaN(parsedDt.getTime())) exifTimestampIso = parsedDt.toISOString();
    }
    return {
      hasExifGps: lat !== undefined && lon !== undefined,
      exifLat: lat,
      exifLon: lon,
      exifTimestampIso
    };
  } catch {
    return { hasExifGps: false };
  }
}

/**
 * Decodes and whole-frame constrains huge phone camera photos (12MP-48MP)
 * down to <= 1280px longest side while preserving 100% of field of view.
 */
async function createBoundedFullFrameBitmap(blob: Blob, maxDim = 1280): Promise<ImageBitmap> {
  const raw = await createImageBitmap(blob);
  const longest = Math.max(raw.width, raw.height);
  if (longest <= maxDim) return raw;
  const scale = maxDim / longest;
  const targetW = Math.max(1, Math.round(raw.width * scale));
  const targetH = Math.max(1, Math.round(raw.height * scale));
  try {
    const scaled = await createImageBitmap(raw, {
      resizeWidth: targetW,
      resizeHeight: targetH,
      resizeQuality: 'medium'
    });
    raw.close();
    return scaled;
  } catch {
    return raw;
  }
}

export async function analyzeImageInWorker(
  blob: Blob,
  runYolo: boolean,
  confidenceThreshold = 0.25
): Promise<{
  quality: QualityMetrics;
  boxes: DetectionBox[];
  yoloLatencyMs: number;
  yoloReady: boolean;
  yoloError?: string;
}> {
  const [exif, bitmap] = await Promise.all([
    extractExifMetadata(blob),
    createBoundedFullFrameBitmap(blob, 1280)
  ]);

  const worker = getWorker();
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const workerResult = await new Promise<WorkerResponse>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      worker.removeEventListener('message', onMessage);
      reject(new Error('Vision worker timed out'));
    }, 25000);

    const onMessage = (ev: MessageEvent<WorkerResponse>) => {
      if (ev.data.id !== id) return;
      window.clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      resolve(ev.data);
    };
    worker.addEventListener('message', onMessage);
    const req: WorkerRequest = { id, imageBitmap: bitmap, runYolo, confidenceThreshold };
    try {
      worker.postMessage(req, [bitmap]);
    } catch (err) {
      window.clearTimeout(timer);
      worker.removeEventListener('message', onMessage);
      bitmap.close();
      reject(err);
    }
  });

  const warnings: string[] = [];
  let score = 100;
  if (workerResult.blurVariance < 55) {
    warnings.push('Image looks blurry — hold steady for sharper road texture.');
    score -= 25;
  }
  if (workerResult.meanLuma < 42) {
    warnings.push('Low-light / night frame — streetlamp or flash helps detection.');
    score -= 20;
  }
  if (workerResult.glareRatio > 0.28) {
    warnings.push('Strong glare / sun reflection detected.');
    score -= 10;
  }
  if (!exif.hasExifGps) {
    warnings.push('No EXIF GPS in file — using device fused GPS coordinates.');
  }

  return {
    quality: {
      blurVariance: workerResult.blurVariance,
      meanLuma: workerResult.meanLuma,
      glareRatio: workerResult.glareRatio,
      hasExifGps: exif.hasExifGps,
      exifLat: exif.exifLat,
      exifLon: exif.exifLon,
      exifTimestampIso: exif.exifTimestampIso,
      warnings,
      score: Math.max(20, score)
    },
    boxes: workerResult.boxes,
    yoloLatencyMs: workerResult.yoloLatencyMs,
    yoloReady: workerResult.yoloReady,
    yoloError: workerResult.yoloError
  };
}

export async function renderAnnotatedEvidenceImage(params: {
  sourceBlob: Blob;
  boxes: DetectionBox[];
  ward: WardResolution;
  issueType: string;
  gpsText: string;
  timestampIso: string;
  sha256: string;
  applyPrivacyBlur: boolean;
}): Promise<Blob> {
  const bitmap = await createBoundedFullFrameBitmap(params.sourceBlob, 1440);
  try {
    const w = bitmap.width;
    const h = bitmap.height;
    const stripH = Math.max(76, Math.round(h * 0.1));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h + stripH;
    const ctx = canvas.getContext('2d')!;

    ctx.drawImage(bitmap, 0, 0, w, h);

    // Optional privacy blur on upper horizon band while preserving sharp evidence inside any detection box
    if (params.applyPrivacyBlur) {
      const blurBandH = Math.round(h * 0.22);
      ctx.save();
      if ('filter' in ctx) {
        ctx.filter = 'blur(8px)';
        ctx.globalAlpha = 0.78;
        ctx.drawImage(bitmap, 0, 0, w, blurBandH, 0, 0, w, blurBandH);
      }
      ctx.restore();

      for (const box of params.boxes) {
        const [ymin, xmin, ymax, xmax] = box.box2d;
        const bx = Math.max(0, Math.round((xmin / 1000) * w));
        const by = Math.max(0, Math.round((ymin / 1000) * h));
        const bw = Math.min(w - bx, Math.max(12, Math.round(((xmax - xmin) / 1000) * w)));
        const bh = Math.min(h - by, Math.max(12, Math.round(((ymax - ymin) / 1000) * h)));
        if (by < blurBandH && bw > 0 && bh > 0) {
          ctx.drawImage(bitmap, bx, by, bw, bh, bx, by, bw, bh);
        }
      }
    }

    // Draw full-frame preserved detection bounding boxes
    for (const box of params.boxes) {
      const [ymin, xmin, ymax, xmax] = box.box2d;
      const bx = Math.round((xmin / 1000) * w);
      const by = Math.round((ymin / 1000) * h);
      const bw = Math.max(12, Math.round(((xmax - xmin) / 1000) * w));
      const bh = Math.max(12, Math.round(((ymax - ymin) / 1000) * h));

      const color = box.source === 'yolo26-onnx' ? '#F97316' : '#22D3EE';
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(3, Math.round(w * 0.004));
      ctx.strokeRect(bx, by, bw, bh);

      const tag = `${box.label} ${(box.confidence * 100).toFixed(0)}%`;
      ctx.font = `700 ${Math.max(12, Math.round(w * 0.018))}px system-ui, sans-serif`;
      const tw = ctx.measureText(tag).width + 14;
      const th = Math.max(22, Math.round(w * 0.028));
      const tagY = Math.max(0, by - th);
      ctx.fillStyle = color;
      ctx.fillRect(bx, tagY, tw, th);
      ctx.fillStyle = '#0F172A';
      ctx.fillText(tag, bx + 7, tagY + th * 0.72);
    }

    // Forensic Audit Footer Strip
    ctx.fillStyle = '#0B1D36';
    ctx.fillRect(0, h, w, stripH);
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(0, h, w, 3);

    const pad = Math.max(14, Math.round(w * 0.022));
    const titlePx = Math.max(14, Math.round(stripH * 0.27));
    const metaPx = Math.max(11, Math.round(stripH * 0.2));
    const prabhagTxt = params.ward.prabhagNumber ? ` · Prabhag ${params.ward.prabhagNumber}` : '';
    const istStr = new Date(params.timestampIso).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short'
    });

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 ${titlePx}px system-ui, sans-serif`;
    ctx.fillText(
      `MyBMC MARG AI · Ward ${params.ward.geoCode}${prabhagTxt} — ${params.issueType}`,
      pad,
      h + Math.round(stripH * 0.43),
      w - pad * 2
    );

    ctx.fillStyle = '#CBD5E1';
    ctx.font = `500 ${metaPx}px ui-monospace, monospace`;
    ctx.fillText(
      `${istStr} IST · GPS: ${params.gpsText} · SHA256:${params.sha256.slice(0, 12)}`,
      pad,
      h + Math.round(stripH * 0.78),
      w - pad * 2
    );

    return await new Promise<Blob>((resolve) => {
      canvas.toBlob((b) => resolve(b ?? params.sourceBlob), 'image/jpeg', 0.88);
    });
  } finally {
    bitmap.close();
  }
}

export async function computeClosureVisualDiff(
  originalBlob: Blob,
  closureBlob: Blob,
  origLat: number | null,
  origLon: number | null,
  knownOriginalSha256?: string
): Promise<{
  closureSha256: string;
  closureCapturedAtIso?: string;
  closureLat?: number;
  closureLon?: number;
  distanceFromOriginalMeters?: number;
  visualChangeScore: number;
  exifMismatchWarning?: string;
  suspectFakeClosure: boolean;
}> {
  const [closureSha256, origHash, exif, b1, b2] = await Promise.all([
    sha256Hex(closureBlob),
    knownOriginalSha256 ? Promise.resolve(knownOriginalSha256) : sha256Hex(originalBlob),
    extractExifMetadata(closureBlob),
    createBoundedFullFrameBitmap(originalBlob, 256),
    createBoundedFullFrameBitmap(closureBlob, 256)
  ]);

  let visualChangeScore = 0.5;
  try {
    const S = 64;
    const c1 = document.createElement('canvas');
    const c2 = document.createElement('canvas');
    c1.width = c2.width = S;
    c1.height = c2.height = S;
    const ctx1 = c1.getContext('2d')!;
    const ctx2 = c2.getContext('2d')!;
    ctx1.drawImage(b1, 0, 0, S, S);
    ctx2.drawImage(b2, 0, 0, S, S);
    const d1 = ctx1.getImageData(0, 0, S, S).data;
    const d2 = ctx2.getImageData(0, 0, S, S).data;
    let diffSum = 0;
    for (let i = 0; i < d1.length; i += 4) {
      diffSum +=
        Math.abs(d1[i] - d2[i]) +
        Math.abs(d1[i + 1] - d2[i + 1]) +
        Math.abs(d1[i + 2] - d2[i + 2]);
    }
    visualChangeScore = Math.round((diffSum / (S * S * 3 * 255)) * 1000) / 1000;
  } finally {
    b1.close();
    b2.close();
  }

  let distanceFromOriginalMeters: number | undefined;
  let exifMismatchWarning: string | undefined;
  let suspectFakeClosure = false;

  if (
    origLat != null &&
    origLon != null &&
    exif.exifLat !== undefined &&
    exif.exifLon !== undefined
  ) {
    distanceFromOriginalMeters = Math.round(
      haversineMeters(origLat, origLon, exif.exifLat, exif.exifLon)
    );
    if (distanceFromOriginalMeters > 60) {
      suspectFakeClosure = true;
      exifMismatchWarning = `Closure photo GPS is ~${distanceFromOriginalMeters}m away from reported defect coordinates.`;
    }
  } else if (!exif.hasExifGps) {
    suspectFakeClosure = true;
    exifMismatchWarning = 'Closure photo contains no EXIF GPS tag — verify landmarks against original evidence.';
  }

  if (closureSha256 === origHash) {
    suspectFakeClosure = true;
    exifMismatchWarning = 'Closure image hash is identical to original evidence photo (recycled photo).';
  }

  return {
    closureSha256,
    closureCapturedAtIso: exif.exifTimestampIso,
    closureLat: exif.exifLat,
    closureLon: exif.exifLon,
    distanceFromOriginalMeters,
    visualChangeScore,
    exifMismatchWarning,
    suspectFakeClosure
  };
}
