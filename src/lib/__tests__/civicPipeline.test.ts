import { describe, expect, it } from 'vitest';
import type { CivicReport } from '../../types';
import { BMC_WARDS } from '../../data/bmcWardsMeta';
import { MARG_CATEGORIES } from '../../data/margCategories';
import { buildOfflineDraft, inferCategoryFromTextAndBoxes } from '../aiTriage';
import { buildDisputeAndRtiText } from '../evidencePack';
import { findNearbyExistingReport, resolveJurisdiction } from '../geoRouter';
import { matchProbableRoadTenders } from '../tenderMatcher';

describe('24 BMC Ward & 227 Prabhag GeoJSON Router', () => {
  it('resolves Colaba Fort coordinates accurately to Ward A via polygon', () => {
    const res = resolveJurisdiction(18.9255, 72.8315);
    expect(res.wardCode).toBe('A');
    expect(res.geoCode).toBe('A');
    expect(res.resolutionMethod).toBe('polygon_exact');
    expect(res.assistantCommissionerEmail).toBe('ac.a@mcgm.gov.in');
    expect(res.agency).toBe('BMC_WARD');
  });

  it('resolves Andheri East coordinates accurately to Ward KE with Prabhag number', () => {
    const res = resolveJurisdiction(19.118, 72.868);
    expect(res.wardCode).toBe('KE');
    expect(res.assistantCommissionerEmail).toBe('ac.ke@mcgm.gov.in');
    expect(res.resolutionMethod).toBe('polygon_exact');
    expect(res.prabhagNumber).toBeTypeOf('number');
  });

  it('flags Western Express Highway coordinates as MMRDA rather than ordinary BMC ward road', () => {
    const res = resolveJurisdiction(19.1188, 72.8548);
    expect(res.agency).toBe('MMRDA');
    expect(res.agencyName).toContain('MMRDA');
    expect(res.agencyName).toContain('Western Express Highway');
  });

  it('covers all 24 BMC Wards cleanly', () => {
    expect(BMC_WARDS).toHaveLength(24);
    for (const w of BMC_WARDS) {
      expect(w.acEmail).toMatch(/^ac\.[a-z]+@mcgm\.gov\.in$/);
      expect(w.xHandle).toMatch(/^@mybmcWard/);
    }
  });
});

describe('MARG Category Inference, Guardrails & Bilingual Draft', () => {
  it('enforces tree-basin guardrail -> SWM_TREE_BASIN instead of GARDEN_TREE', () => {
    const catId = inferCategoryFromTextAndBoxes('Plastic garbage dumped inside tree basin', []);
    expect(catId).toBe('SWM_TREE_BASIN');
  });

  it('maps YOLO26n D40 pothole boxes to RD_POTHOLE with 48h Bombay HC SLA', () => {
    const catId = inferCategoryFromTextAndBoxes('', [
      { label: 'Pothole (D40)', code: 'D40', box2d: [400, 300, 700, 650], confidence: 0.72, source: 'yolo26-onnx' }
    ]);
    expect(catId).toBe('RD_POTHOLE');
    const ward = resolveJurisdiction(19.118, 72.868);
    const draft = buildOfflineDraft({
      categoryId: catId,
      ward,
      landmark: 'MIDC Central Rd',
      gpsText: '19.118000, 72.868000',
      userNotes: '',
      yoloBoxes: [
        { label: 'Pothole (D40)', code: 'D40', box2d: [400, 300, 700, 650], confidence: 0.72, source: 'yolo26-onnx' }
      ],
      imuPeakG: 1.92
    });
    expect(draft.slaHours).toBe(48);
    expect(draft.draftReportEn).toContain('Bombay HC');
    expect(draft.draftReportEn).toContain('1.92G');
    expect(draft.draftReportMr).toContain('48 तासांच्या');
  });

  it('has valid legal basis and SLA hours for all 15 MARG categories', () => {
    expect(MARG_CATEGORIES.length).toBeGreaterThanOrEqual(15);
    for (const c of MARG_CATEGORIES) {
      expect(c.slaHours).toBeGreaterThan(0);
      expect(c.legalBasis.length).toBeGreaterThan(10);
    }
  });
});

describe('Road Tender Matcher & RTI/Dispute Generator', () => {
  it('matches probable MCGM road notices for Ward KW / Lokhandwala', () => {
    const matches = matchProbableRoadTenders('KW', 'Lokhandwala Cross Road', 'RD_POTHOLE');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0].url).toContain('mahatenders.gov.in');
  });

  it('generates both Re-open Dispute and Section 6(1) RTI drafts', () => {
    const ward = resolveJurisdiction(19.118, 72.868);
    const { reopenDraft, rtiDraft } = buildDisputeAndRtiText(
      {
        id: 'test-1',
        createdAtIso: '2026-12-23T08:00:00.000Z',
        updatedAtIso: '2026-12-23T08:00:00.000Z',
        capturedAtIso: '2026-12-23T08:00:00.000Z',
        captureSource: 'camera',
        lat: 19.118,
        lon: 72.868,
        landmark: 'MIDC Cross Rd',
        userNotes: '',
        categoryId: 'RD_POTHOLE',
        issueType: 'Roads — Pothole / Bad Road Surface',
        margLabel: 'Roads — Pothole / Bad Road Surface',
        department: 'Roads & Traffic',
        slaHours: 48,
        slaDeadlineIso: '2026-12-25T08:00:00.000Z',
        wardCode: 'KE',
        wardResolution: ward,
        boxes: [],
        confidence: 0.7,
        severity: 'high',
        severityNote: 'Test',
        twoDLimitNote: '2D note',
        privacyBlurred: true,
        title: 'Pothole near MIDC Cross Rd',
        draftReportEn: 'Draft',
        modelUsed: 'yolo26n-onnx-offline',
        originalSha256: 'abc123def456',
        quality: { blurVariance: 100, meanLuma: 120, glareRatio: 0.01, hasExifGps: true, warnings: [], score: 95 },
        tenderMatches: [],
        status: 'closed_by_bmc',
        margTicketId: 'MARG-2026-999',
        submittedChannels: ['email']
      },
      'Pothole still open despite closure'
    );
    expect(reopenDraft).toContain('MARG-2026-999');
    expect(reopenDraft).toContain('ac.ke@mcgm.gov.in');
    expect(rtiDraft).toContain('RIGHT TO INFORMATION ACT, 2005');
  });
});

describe('Duplicate Proximity Check & Polygon-to-Draft Consistency', () => {
  const sampleReport = (overrides: Partial<CivicReport>): CivicReport => ({
    id: 'dup-1',
    createdAtIso: new Date().toISOString(),
    updatedAtIso: new Date().toISOString(),
    capturedAtIso: new Date().toISOString(),
    captureSource: 'camera',
    lat: 19.118,
    lon: 72.868,
    landmark: 'MIDC Cross Rd',
    userNotes: '',
    categoryId: 'RD_POTHOLE',
    issueType: 'Roads — Pothole / Bad Road Surface',
    margLabel: 'Roads — Pothole / Bad Road Surface',
    department: 'Roads & Traffic',
    slaHours: 48,
    slaDeadlineIso: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
    wardCode: 'KE',
    wardResolution: resolveJurisdiction(19.118, 72.868),
    boxes: [],
    confidence: 0.75,
    severity: 'high',
    severityNote: 'Deep road depression',
    twoDLimitNote: '2D photo heuristic',
    privacyBlurred: true,
    title: 'Pothole near MIDC Cross Rd',
    draftReportEn: 'Draft EN',
    modelUsed: 'yolo26n-onnx-offline',
    originalSha256: 'hash123',
    quality: { blurVariance: 120, meanLuma: 125, glareRatio: 0.02, hasExifGps: true, warnings: [], score: 92 },
    tenderMatches: [],
    status: 'submitted',
    submittedChannels: ['email'],
    ...overrides
  });

  it('matches active reports within 15m of the same category', () => {
    const existing = sampleReport({ id: 'near-1', lat: 19.11805, lon: 72.86804, categoryId: 'RD_POTHOLE' });
    const found = findNearbyExistingReport([existing], 19.118, 72.868, 'RD_POTHOLE');
    expect(found?.id).toBe('near-1');
  });

  it('ignores reports beyond 15m, of different categories, or verified_resolved', () => {
    const far = sampleReport({ id: 'far-1', lat: 19.1185, lon: 72.8685, categoryId: 'RD_POTHOLE' });
    const diffCat = sampleReport({ id: 'cat-1', lat: 19.11801, lon: 72.86801, categoryId: 'SWM_GARBAGE' });
    const resolved = sampleReport({ id: 'res-1', lat: 19.11801, lon: 72.86801, status: 'verified_resolved' });
    expect(findNearbyExistingReport([far, diffCat, resolved], 19.118, 72.868, 'RD_POTHOLE')).toBeNull();
  });

  it('keeps Ward polygon routing consistent with regenerated bilingual offline drafts', () => {
    const ward = resolveJurisdiction(18.9255, 72.8315);
    const draft = buildOfflineDraft({
      categoryId: 'RD_POTHOLE',
      ward,
      landmark: 'Regal Circle, Colaba',
      gpsText: '18.925500, 72.831500',
      userNotes: 'Deep crater outside museum gate',
      yoloBoxes: [],
      imuPeakG: null
    });
    expect(ward.wardCode).toBe('A');
    expect(draft.slaHours).toBe(48);
    expect(draft.draftReportEn).toContain('Ward A');
    expect(draft.draftReportMr).toContain('Ward A');
  });
});
