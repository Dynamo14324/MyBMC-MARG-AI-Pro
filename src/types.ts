export type IssueStatus =
  | 'draft'
  | 'queued_offline'
  | 'submitted'
  | 'sla_breached'
  | 'closed_by_bmc'
  | 'disputed_reopened'
  | 'verified_resolved';

export type AgencyType =
  | 'BMC_WARD'
  | 'BMC_COASTAL'
  | 'MMRDA'
  | 'MSRDC'
  | 'NHAI'
  | 'MAHA_METRO'
  | 'MH_ULB'
  | 'UNKNOWN';

export interface DetectionBox {
  label: string;
  code?: string; // D00, D10, D20, D40, VLM, MANUAL
  box2d: [number, number, number, number]; // normalized [ymin, xmin, ymax, xmax] 0..1000
  confidence: number;
  source: 'yolo26-onnx' | 'gemini-vlm' | 'openai-vlm' | 'imu-camera' | 'manual';
}

export interface QualityMetrics {
  blurVariance: number;
  meanLuma: number;
  glareRatio: number;
  hasExifGps: boolean;
  exifLat?: number;
  exifLon?: number;
  exifTimestampIso?: string;
  warnings: string[];
  score: number; // 0..100
}

export interface WardResolution {
  wardCode: string; // e.g. 'KE', 'FN', 'A'
  geoCode: string; // e.g. 'K/E', 'F/N', 'A'
  wardLabel: string;
  zone: string;
  prabhagNumber?: number;
  prabhagAreas?: string;
  assistantCommissionerEmail: string;
  wardEngineerWhatsApp: string;
  xHandle: string;
  officeAddress: string;
  resolutionMethod: 'polygon_exact' | 'centroid_fallback' | 'manual';
  agency: AgencyType;
  agencyName: string;
  agencyNote?: string;
  ulbName?: string;
  ulbPortalUrl?: string;
  ulbPortalName?: string;
}

export interface ClosureForensics {
  closureSha256: string;
  closureCapturedAtIso?: string;
  closureLat?: number;
  closureLon?: number;
  distanceFromOriginalMeters?: number;
  visualChangeScore?: number; // 0..1 pixel-diff / histogram change
  exifMismatchWarning?: string;
  suspectFakeClosure: boolean;
  aiComparisonSummary?: string;
  disputeReason?: string;
  reopenDraft?: string;
  rtiDraft?: string;
  comparedAtIso: string;
}

export interface CivicTenderMatch {
  id: string;
  ref: string;
  title: string;
  org: string;
  url: string;
  confidence: 'probable_ward_match' | 'corridor_keyword_match';
}

export interface CivicReport {
  id: string;
  createdAtIso: string;
  updatedAtIso: string;
  capturedAtIso: string;
  captureSource: 'camera' | 'drive_mode' | 'imu_bump' | 'video_import' | 'gallery_upload';
  lat: number | null;
  lon: number | null;
  gpsAccuracyM?: number | null;
  headingDeg?: number | null;
  speedMs?: number | null;
  imuPeakG?: number | null;
  landmark: string;
  userNotes: string;
  categoryId: string;
  issueType: string;
  margLabel: string;
  department: string;
  slaHours: number;
  slaDeadlineIso: string;
  wardCode: string;
  prabhagNumber?: number;
  wardResolution: WardResolution;
  boxes: DetectionBox[];
  confidence: number;
  severity: 'critical' | 'high' | 'medium' | 'low';
  severityNote: string;
  twoDLimitNote: string;
  departmentGuardrail?: string;
  privacyBlurred: boolean;
  title: string;
  draftReportEn: string;
  draftReportMr?: string;
  modelUsed: string;
  originalSha256: string;
  annotatedSha256?: string;
  quality: QualityMetrics;
  tenderMatches: CivicTenderMatch[];
  status: IssueStatus;
  margTicketId?: string;
  submittedChannels: Array<'email' | 'whatsapp' | 'x' | 'marg_web' | 'helpline_1916'>;
  closureForensics?: ClosureForensics;
}

export interface AppSettings {
  aiProvider: 'hybrid_auto' | 'gemini_byo' | 'openai_compatible' | 'offline_yolo_only';
  geminiApiKey: string;
  geminiModel: string;
  openaiBaseUrl: string;
  openaiApiKey: string;
  openaiModel: string;
  proxyUrl: string;
  enableLocalYolo: boolean;
  enablePrivacyBlur: boolean;
  enableImuBumpAssist: boolean;
  imuThresholdG: number;
  defaultWardCode: string;
  citizenName: string;
  citizenPhoneMasked: string;
  citizenEmail: string;
  dailyQuotaLimit: number;
  rpmLimit: number;
  languageMode: 'en' | 'en_mr';
}

export interface ImuBumpEvent {
  id: string;
  timestampMs: number;
  peakG: number;
  jerkGPerSec: number;
  lat?: number;
  lon?: number;
  speedMs?: number;
  capturedPhoto?: boolean;
}
