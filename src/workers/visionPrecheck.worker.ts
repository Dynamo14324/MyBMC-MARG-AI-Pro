import * as ort from 'onnxruntime-web/wasm';
import type { DetectionBox } from '../types';

export interface WorkerRequest {
  id: string;
  imageBitmap: ImageBitmap;
  runYolo: boolean;
  confidenceThreshold?: number;
}

export interface WorkerResponse {
  id: string;
  blurVariance: number;
  meanLuma: number;
  glareRatio: number;
  boxes: DetectionBox[];
  yoloLatencyMs: number;
  yoloReady: boolean;
  yoloError?: string;
}

const MODEL_INPUT_SIZE = 640;
const CLASS_MAP: Record<number, { code: string; label: string }> = {
  0: { code: 'D00', label: 'Longitudinal Crack (D00)' },
  1: { code: 'D10', label: 'Transverse Crack (D10)' },
  2: { code: 'D20', label: 'Alligator Crack (D20)' },
  3: { code: 'D40', label: 'Pothole (D40)' }
};

let sessionPromise: Promise<ort.InferenceSession> | null = null;

async function getSession(): Promise<ort.InferenceSession> {
  if (!sessionPromise) {
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.simd = true;
    sessionPromise = ort.InferenceSession.create('/models/yolo26n_640.onnx', {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all'
    });
  }
  return sessionPromise;
}

function computeQualityStats(img: ImageData): {
  blurVariance: number;
  meanLuma: number;
  glareRatio: number;
} {
  const { width, height, data } = img;
  const n = width * height;
  const luma = new Float32Array(n);
  let sumLuma = 0;
  let glareCount = 0;

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const y = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    luma[p] = y;
    sumLuma += y;
    if (y > 246) glareCount++;
  }

  let lapSum = 0;
  let lapSqSum = 0;
  let lapN = 0;
  for (let r = 1; r < height - 1; r++) {
    const rowOff = r * width;
    for (let c = 1; c < width - 1; c++) {
      const idx = rowOff + c;
      const lap =
        luma[idx - width] +
        luma[idx + width] +
        luma[idx - 1] +
        luma[idx + 1] -
        4 * luma[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapN++;
    }
  }
  const meanLap = lapN > 0 ? lapSum / lapN : 0;
  const blurVariance = lapN > 0 ? lapSqSum / lapN - meanLap * meanLap : 0;

  return {
    blurVariance: Math.round(blurVariance * 10) / 10,
    meanLuma: Math.round((sumLuma / Math.max(1, n)) * 10) / 10,
    glareRatio: Math.round((glareCount / Math.max(1, n)) * 1000) / 1000
  };
}

function letterboxFullFrame(bitmap: ImageBitmap): {
  tensorData: Float32Array;
  scale: number;
  padX: number;
  padY: number;
  origW: number;
  origH: number;
} {
  const origW = bitmap.width;
  const origH = bitmap.height;
  // Preserve 100% of full-frame field of view (no spatial crop)
  const scale = Math.min(MODEL_INPUT_SIZE / origW, MODEL_INPUT_SIZE / origH);
  const newW = Math.round(origW * scale);
  const newH = Math.round(origH * scale);
  const padX = Math.floor((MODEL_INPUT_SIZE - newW) / 2);
  const padY = Math.floor((MODEL_INPUT_SIZE - newH) / 2);

  const canvas = new OffscreenCanvas(MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);
  const ctx = canvas.getContext('2d')!;
  // Gray 114 padding matching Ultralytics export
  ctx.fillStyle = 'rgb(114,114,114)';
  ctx.fillRect(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);
  ctx.drawImage(bitmap, 0, 0, origW, origH, padX, padY, newW, newH);

  const { data } = ctx.getImageData(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);
  const area = MODEL_INPUT_SIZE * MODEL_INPUT_SIZE;
  const tensorData = new Float32Array(3 * area);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    tensorData[p] = data[i] / 255.0;
    tensorData[area + p] = data[i + 1] / 255.0;
    tensorData[2 * area + p] = data[i + 2] / 255.0;
  }

  return { tensorData, scale, padX, padY, origW, origH };
}

self.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const { id, imageBitmap, runYolo, confidenceThreshold = 0.25 } = ev.data;
  try {
    // 1. Fast quality check at 256px max side
    const qScale = Math.min(1, 256 / Math.max(imageBitmap.width, imageBitmap.height));
    const qW = Math.max(32, Math.round(imageBitmap.width * qScale));
    const qH = Math.max(32, Math.round(imageBitmap.height * qScale));
    const qCanvas = new OffscreenCanvas(qW, qH);
    const qCtx = qCanvas.getContext('2d')!;
    qCtx.drawImage(imageBitmap, 0, 0, qW, qH);
    const qStats = computeQualityStats(qCtx.getImageData(0, 0, qW, qH));

    const boxes: DetectionBox[] = [];
    let yoloLatencyMs = 0;
    let yoloReady = false;
    let yoloError: string | undefined;

    if (runYolo) {
      const t0 = performance.now();
      try {
        const session = await getSession();
        yoloReady = true;
        const { tensorData, scale, padX, padY, origW, origH } = letterboxFullFrame(imageBitmap);
        const inputName = session.inputNames[0] || 'images';
        const tensor = new ort.Tensor('float32', tensorData, [1, 3, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE]);
        const outputs = await session.run({ [inputName]: tensor });
        const outputName = session.outputNames[0] || 'output0';
        const outTensor = outputs[outputName];
        const raw = outTensor.data as Float32Array;
        const dims = outTensor.dims; // [1, N, 6] -> x1, y1, x2, y2, score, class
        const numDet = dims.length === 3 ? dims[1] : Math.floor(raw.length / 6);

        for (let i = 0; i < numDet; i++) {
          const base = i * 6;
          const x1p = raw[base];
          const y1p = raw[base + 1];
          const x2p = raw[base + 2];
          const y2p = raw[base + 3];
          const score = raw[base + 4];
          const clsId = Math.round(raw[base + 5]);

          if (!Number.isFinite(score) || score < confidenceThreshold) continue;
          if (x2p <= x1p || y2p <= y1p) continue;

          // Map letterboxed pixels back to full original image [0..1000]
          const ox1 = Math.max(0, Math.min(origW, (x1p - padX) / scale));
          const oy1 = Math.max(0, Math.min(origH, (y1p - padY) / scale));
          const ox2 = Math.max(0, Math.min(origW, (x2p - padX) / scale));
          const oy2 = Math.max(0, Math.min(origH, (y2p - padY) / scale));

          const ymin = Math.round((oy1 / origH) * 1000);
          const xmin = Math.round((ox1 / origW) * 1000);
          const ymax = Math.round((oy2 / origH) * 1000);
          const xmax = Math.round((ox2 / origW) * 1000);
          if (xmax - xmin < 10 || ymax - ymin < 10) continue;

          const clsMeta = CLASS_MAP[clsId] ?? { code: `C${clsId}`, label: 'Road Damage' };
          boxes.push({
            label: clsMeta.label,
            code: clsMeta.code,
            box2d: [ymin, xmin, ymax, xmax],
            confidence: Math.round(score * 100) / 100,
            source: 'yolo26-onnx'
          });
        }
        boxes.sort((a, b) => b.confidence - a.confidence);
      } catch (err) {
        yoloError = err instanceof Error ? err.message : String(err);
      }
      yoloLatencyMs = Math.round(performance.now() - t0);
    }

    const resp: WorkerResponse = {
      id,
      ...qStats,
      boxes: boxes.slice(0, 10),
      yoloLatencyMs,
      yoloReady,
      yoloError
    };
    self.postMessage(resp);
  } catch (err) {
    self.postMessage({
      id,
      blurVariance: 0,
      meanLuma: 0,
      glareRatio: 0,
      boxes: [],
      yoloLatencyMs: 0,
      yoloReady: false,
      yoloError: err instanceof Error ? err.message : String(err)
    } satisfies WorkerResponse);
  } finally {
    imageBitmap.close();
  }
};
