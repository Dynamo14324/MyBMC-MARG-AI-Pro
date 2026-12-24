import { MARG_CATEGORIES, getMargCategory } from '../data/margCategories';
import type { AppSettings, CivicReport, DetectionBox, WardResolution } from '../types';

export interface TriageResult {
  categoryId: string;
  issueType: string;
  margLabel: string;
  department: string;
  slaHours: number;
  boxes: DetectionBox[];
  confidence: number;
  severity: CivicReport['severity'];
  severityNote: string;
  twoDLimitNote: string;
  departmentGuardrail?: string;
  title: string;
  draftReportEn: string;
  draftReportMr: string;
  modelUsed: string;
}

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const API_TIMEOUT_MS = 18000;

/**
 * Downscales oversized 12MP-48MP camera JPEGs whole-frame (preserving 100% FOV)
 * so VLM triage completes in ~1-2s instead of stalling on mobile data.
 */
async function prepareBoundedVlmPayload(blob: Blob): Promise<{ base64: string; mimeType: string }> {
  try {
    if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
      const bmp = await createImageBitmap(blob);
      try {
        const maxDim = 1280;
        const longest = Math.max(bmp.width, bmp.height);
        if (longest > maxDim || blob.size > 450_000) {
          const scale = Math.min(1, maxDim / longest);
          const w = Math.max(1, Math.round(bmp.width * scale));
          const h = Math.max(1, Math.round(bmp.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
          const scaledBlob = await new Promise<Blob | null>((res) =>
            canvas.toBlob((b) => res(b), 'image/jpeg', 0.82)
          );
          if (scaledBlob) {
            return { base64: await blobToBase64(scaledBlob), mimeType: 'image/jpeg' };
          }
        }
      } finally {
        bmp.close();
      }
    }
  } catch {
    // Fall through to direct encode
  }
  return { base64: await blobToBase64(blob), mimeType: blob.type || 'image/jpeg' };
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = API_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export function inferCategoryFromTextAndBoxes(
  textHint: string,
  yoloBoxes: DetectionBox[]
): string {
  const lower = textHint.toLowerCase();
  if (/(tree basin|tree pit|around tree|झाडाच्या आळ्यात)/i.test(lower)) return 'SWM_TREE_BASIN';
  if (/(manhole|cover missing|choked drain|open gutter|मॅनहोल)/i.test(lower)) return 'SWD_MANHOLE';
  if (/(sewer|sewage|saandpani|overflow)/i.test(lower)) return 'SEW_OVERFLOW';
  if (/(garbage|kachra|trash|waste|litter|कचरा)/i.test(lower)) return 'SWM_GARBAGE';
  if (/(malba|debris|rubble|construction waste)/i.test(lower)) return 'SWM_DEBRIS';
  if (/(hawker|stall|encroach|feriwala|footpath block)/i.test(lower)) return 'ENC_HAWKING';
  if (/(footpath|paver|sidewalk|पदपथ)/i.test(lower)) return 'RD_FOOTPATH';
  if (/(patch|cold mix|incomplete|shoddy)/i.test(lower)) return 'RD_PATCH_DEFECT';
  if (/(water leak|pipe burst|पाणी गळती)/i.test(lower)) return 'HE_LEAKAGE';
  if (/(dirty water|muddy water|contaminated)/i.test(lower)) return 'HE_CONTAMINATION';
  if (/(streetlight|lamp|pole|dark|wire|दिवा)/i.test(lower)) return 'SL_LIGHT';
  if (/(fallen tree|branch|झाड)/i.test(lower)) return 'GARDEN_TREE';
  if (/(mosquito|stagnant|dengue|डास)/i.test(lower)) return 'PEST_MOSQUITO';

  if (yoloBoxes.some((b) => b.code === 'D40')) return 'RD_POTHOLE';
  if (yoloBoxes.some((b) => b.code === 'D20' || b.code === 'D00' || b.code === 'D10')) {
    return 'RD_ALLIGATOR_CRACK';
  }
  return 'RD_POTHOLE';
}

export function buildOfflineDraft(params: {
  categoryId: string;
  ward: WardResolution;
  landmark: string;
  gpsText: string;
  userNotes: string;
  yoloBoxes: DetectionBox[];
  imuPeakG?: number | null;
}): TriageResult {
  const cat = getMargCategory(params.categoryId);
  const loc = params.landmark.trim() || `${params.ward.wardLabel} (${params.gpsText})`;
  const prabhagInfo = params.ward.prabhagNumber ? ` (Prabhag ${params.ward.prabhagNumber})` : '';
  const hasPothole = params.yoloBoxes.some((b) => b.code === 'D40');
  const maxConf = params.yoloBoxes.reduce((m, b) => Math.max(m, b.confidence), 0);

  const severity: CivicReport['severity'] =
    cat.id === 'SWD_MANHOLE' || (hasPothole && maxConf >= 0.55) || (params.imuPeakG && params.imuPeakG >= 1.8)
      ? 'critical'
      : params.yoloBoxes.length > 0 || cat.slaHours <= 48
        ? 'high'
        : 'medium';

  const imuNote = params.imuPeakG
    ? `Vehicle IMU sensor recorded a ${params.imuPeakG.toFixed(2)}G vertical jolt at this coordinate. `
    : '';

  const draftReportEn = [
    `Subject: Urgent Civic Grievance [${cat.margLabel}] — ${params.ward.wardLabel}${prabhagInfo}`,
    `Location: ${loc} | GPS: ${params.gpsText}`,
    `Responsible Agency: ${params.ward.agencyName} (${cat.department})`,
    params.userNotes.trim() ? `Field Observation: ${params.userNotes.trim()}` : '',
    `${imuNote}${cat.guardrailHint ? cat.guardrailHint + ' ' : ''}`,
    `Legal & SLA Mandate: Under ${cat.legalBasis}, please ensure repair within ${cat.slaHours} hours and attach a geo-tagged completion photograph before closing this ticket.`
  ]
    .filter(Boolean)
    .join('\n\n');

  const draftReportMr = [
    `विषय: तातडीची नागरी तक्रार [${cat.margMarathi}] — ${params.ward.wardLabel}${prabhagInfo}`,
    `ठिकाण: ${loc} | GPS: ${params.gpsText}`,
    `विभाग: ${cat.department} (${params.ward.agencyName})`,
    `कृपया ${cat.slaHours} तासांच्या आत दुरुस्ती करून जिओ-टॅग केलेल्या फोटोसह तक्रार निकाली काढावी ही विनंती.`
  ].join('\n');

  return {
    categoryId: cat.id,
    issueType: cat.margLabel,
    margLabel: cat.margLabel,
    department: cat.department,
    slaHours: cat.slaHours,
    boxes: params.yoloBoxes,
    confidence: maxConf > 0 ? maxConf : 0.48,
    severity,
    severityNote:
      params.yoloBoxes.length > 0
        ? `YOLO26n detected ${params.yoloBoxes.length} road-damage region(s) (${params.yoloBoxes.map((b) => b.code).join(', ')}).`
        : `Offline MARG template prepared for ${params.ward.wardLabel}.`,
    twoDLimitNote:
      cat.guardrailHint ||
      'Single 2D image establishes surface condition and GPS location; subsurface depth requires site inspection.',
    departmentGuardrail: cat.guardrailHint,
    title: `${cat.margLabel.split('—')[1]?.trim() || cat.department} near ${loc}`.slice(0, 96),
    draftReportEn,
    draftReportMr,
    modelUsed: params.yoloBoxes.length > 0 ? 'yolo26n-onnx-offline' : 'marg-template-offline'
  };
}

export async function runAiTriage(params: {
  imageBlob: Blob;
  ward: WardResolution;
  landmark: string;
  gpsText: string;
  userNotes: string;
  yoloBoxes: DetectionBox[];
  imuPeakG?: number | null;
  settings: AppSettings;
}): Promise<TriageResult> {
  const inferredCat = inferCategoryFromTextAndBoxes(params.userNotes, params.yoloBoxes);
  const offlineFallback = buildOfflineDraft({
    categoryId: inferredCat,
    ward: params.ward,
    landmark: params.landmark,
    gpsText: params.gpsText,
    userNotes: params.userNotes,
    yoloBoxes: params.yoloBoxes,
    imuPeakG: params.imuPeakG
  });

  if (params.settings.aiProvider === 'offline_yolo_only' || !navigator.onLine) {
    return offlineFallback;
  }

  const tryGemini =
    (params.settings.aiProvider === 'gemini_byo' || params.settings.aiProvider === 'hybrid_auto') &&
    Boolean(params.settings.geminiApiKey.trim() || params.settings.proxyUrl.trim());
  const tryOpenAi =
    (params.settings.aiProvider === 'openai_compatible' || params.settings.aiProvider === 'hybrid_auto') &&
    Boolean(params.settings.openaiApiKey.trim());

  if (!tryGemini && !tryOpenAi) {
    return offlineFallback;
  }

  const categoryCatalog = MARG_CATEGORIES.map((c) => `${c.id}: ${c.margLabel} (${c.department})`).join('\n');
  const systemPrompt = [
    'You are an expert Mumbai BMC MARG & Maharashtra Civic Infrastructure Triage AI.',
    'Analyze the FULL camera frame from edge to edge. Never invent unseen damage.',
    'Choose the single best category_id from this exact MARG list:',
    categoryCatalog,
    'Department guardrail: if garbage/plastic is inside a tree basin/pit, ALWAYS pick SWM_TREE_BASIN (Solid Waste Management), NOT GARDEN_TREE.',
    'Detect up to 6 civic defects with normalized [ymin, xmin, ymax, xmax] bounding boxes in 0..1000.',
    `Jurisdiction context: ${params.ward.agencyName}, Ward ${params.ward.geoCode}, Prabhag ${params.ward.prabhagNumber || 'N/A'}, GPS ${params.gpsText}, Landmark: ${params.landmark || 'Not provided'}, User voice/note: ${params.userNotes || 'None'}.`,
    'Write a crisp, factual English complaint citing the 48-hour Bombay High Court pothole mandate (if road/manhole) and requesting geo-tagged photo proof before closure, plus a concise Marathi summary.'
  ].join('\n');

  const payload = await prepareBoundedVlmPayload(params.imageBlob);

  if (tryGemini) {
    try {
      const model = params.settings.geminiModel || 'gemini-3.5-flash-lite';
      const endpoint = params.settings.proxyUrl.trim()
        ? params.settings.proxyUrl.trim()
        : `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(params.settings.geminiApiKey.trim())}`;

      const body = {
        contents: [
          {
            role: 'user',
            parts: [
              { text: systemPrompt },
              { inlineData: { mimeType: payload.mimeType, data: payload.base64 } }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.15,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              category_id: { type: 'STRING' },
              severity: { type: 'STRING' },
              confidence: { type: 'NUMBER' },
              severity_note: { type: 'STRING' },
              two_d_limit_note: { type: 'STRING' },
              title: { type: 'STRING' },
              draft_report_en: { type: 'STRING' },
              draft_report_mr: { type: 'STRING' },
              boxes: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    label: { type: 'STRING' },
                    box_2d: { type: 'ARRAY', items: { type: 'INTEGER' } },
                    confidence: { type: 'NUMBER' }
                  },
                  required: ['label', 'box_2d', 'confidence']
                }
              }
            },
            required: ['category_id', 'severity', 'confidence', 'severity_note', 'two_d_limit_note', 'title', 'draft_report_en', 'draft_report_mr', 'boxes']
          }
        }
      };

      const res = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (res.ok) {
        const json = await res.json();
        const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText);
          const cat = getMargCategory(String(parsed.category_id || inferredCat));
          const vlmBoxes: DetectionBox[] = Array.isArray(parsed.boxes)
            ? parsed.boxes
                .filter((b: { box_2d?: number[] }) => Array.isArray(b.box_2d) && b.box_2d.length === 4)
                .map((b: { label?: string; box_2d: [number, number, number, number]; confidence?: number }) => ({
                  label: String(b.label || cat.margLabel),
                  code: 'VLM',
                  box2d: b.box_2d,
                  confidence: Number(b.confidence ?? 0.78),
                  source: 'gemini-vlm' as const
                }))
            : [];
          const mergedBoxes = [...params.yoloBoxes, ...vlmBoxes].slice(0, 8);
          const sev = (['critical', 'high', 'medium', 'low'].includes(parsed.severity)
            ? parsed.severity
            : offlineFallback.severity) as CivicReport['severity'];

          return {
            categoryId: cat.id,
            issueType: cat.margLabel,
            margLabel: cat.margLabel,
            department: cat.department,
            slaHours: cat.slaHours,
            boxes: mergedBoxes,
            confidence: Number(parsed.confidence ?? 0.8),
            severity: sev,
            severityNote: String(parsed.severity_note || offlineFallback.severityNote),
            twoDLimitNote: String(parsed.two_d_limit_note || offlineFallback.twoDLimitNote),
            departmentGuardrail: cat.guardrailHint,
            title: String(parsed.title || offlineFallback.title).slice(0, 96),
            draftReportEn: String(parsed.draft_report_en || offlineFallback.draftReportEn),
            draftReportMr: String(parsed.draft_report_mr || offlineFallback.draftReportMr),
            modelUsed: `${model}+yolo26n`
          };
        }
      }
    } catch {
      // Fallback cleanly to OpenAI-compatible or offline YOLO26
    }
  }

  if (tryOpenAi) {
    try {
      const base = (params.settings.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/$/, '');
      const model = params.settings.openaiModel || 'gpt-5-mini';
      const res = await fetchWithTimeout(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.settings.openaiApiKey.trim()}`
        },
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                systemPrompt +
                '\nReturn pure JSON with keys: category_id, severity, confidence, severity_note, two_d_limit_note, title, draft_report_en, draft_report_mr.'
            },
            {
              role: 'user',
              content: [
                { type: 'text', text: 'Classify this full-frame civic road/waste/drainage photo.' },
                {
                  type: 'image_url',
                  image_url: { url: `data:${payload.mimeType};base64,${payload.base64}` }
                }
              ]
            }
          ]
        })
      });
      if (res.ok) {
        const json = await res.json();
        const txt = json?.choices?.[0]?.message?.content;
        if (txt) {
          const parsed = JSON.parse(txt);
          const cat = getMargCategory(String(parsed.category_id || inferredCat));
          return {
            ...offlineFallback,
            categoryId: cat.id,
            issueType: cat.margLabel,
            margLabel: cat.margLabel,
            department: cat.department,
            slaHours: cat.slaHours,
            confidence: Number(parsed.confidence ?? 0.8),
            severityNote: String(parsed.severity_note || offlineFallback.severityNote),
            twoDLimitNote: String(parsed.two_d_limit_note || offlineFallback.twoDLimitNote),
            title: String(parsed.title || offlineFallback.title).slice(0, 96),
            draftReportEn: String(parsed.draft_report_en || offlineFallback.draftReportEn),
            draftReportMr: String(parsed.draft_report_mr || offlineFallback.draftReportMr),
            modelUsed: `${model}+yolo26n`
          };
        }
      }
    } catch {
      // Fallback safely
    }
  }

  return offlineFallback;
}
