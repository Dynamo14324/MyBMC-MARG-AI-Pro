import { zipSync, strToU8 } from 'fflate';
import type { CivicReport } from '../types';
import type { ReportBlobs } from './vaultDb';

export function buildDisputeAndRtiText(report: CivicReport, disputeReason: string): {
  reopenDraft: string;
  rtiDraft: string;
} {
  const ticketRef = report.margTicketId || `LOCAL-${report.id.slice(0, 8).toUpperCase()}`;
  const gpsStr = report.lat != null && report.lon != null ? `${report.lat.toFixed(6)}, ${report.lon.toFixed(6)}` : 'GPS unavailable';

  const reopenDraft = [
    `RE-OPEN / CLOSURE DISPUTE — Ref Ticket: ${ticketRef}`,
    `To: Assistant Commissioner (${report.wardResolution.wardLabel}) <${report.wardResolution.assistantCommissionerEmail}>`,
    `Agency / Dept: ${report.wardResolution.agencyName} · ${report.department}`,
    `Prabhag / Areas: ${report.wardResolution.prabhagNumber || 'N/A'} (${report.wardResolution.prabhagAreas || ''})`,
    `GPS Coordinates: ${gpsStr} (https://maps.google.com/?q=${gpsStr.replace(/\s+/g, '')})`,
    `Original Evidence SHA-256: ${report.originalSha256}`,
    report.closureForensics?.closureSha256
      ? `BMC Closure Photo SHA-256: ${report.closureForensics.closureSha256}`
      : '',
    report.closureForensics?.exifMismatchWarning
      ? `Forensic Discrepancy: ${report.closureForensics.exifMismatchWarning}`
      : '',
    '',
    `Dispute Grounds: ${disputeReason}`,
    '',
    `Under the Hon'ble Bombay High Court order (13 Oct 2025) mandating 48-hour pothole repair and personal officer accountability, and the Aug 2026 observation against on-paper-only closures, kindly re-open this ticket immediately, inspect the exact GPS coordinates above, and upload a genuine geo-tagged repair photograph.`
  ]
    .filter(Boolean)
    .join('\n');

  const rtiDraft = [
    'APPLICATION UNDER RIGHT TO INFORMATION ACT, 2005 (SECTION 6(1))',
    `To: Public Information Officer (PIO), Office of the Assistant Commissioner, ${report.wardResolution.wardLabel}`,
    `Address: ${report.wardResolution.officeAddress}`,
    '',
    `Subject: Action Taken Report (ATR), Contractor Details & Geo-Tagged Closure Verification for Civic Grievance ${ticketRef}`,
    '',
    '1. Particulars of Location & Grievance:',
    `   - Issue: ${report.margLabel}`,
    `   - Location / Landmark: ${report.landmark || gpsStr}`,
    `   - GPS Coordinates: ${gpsStr}`,
    `   - Original Evidence Captured: ${report.capturedAtIso} (SHA-256: ${report.originalSha256})`,
    '',
    '2. Information Sought:',
    '   a) Certified copy of the Action Taken Report (ATR) and geo-tagged pre/post-repair photographs recorded for this grievance.',
    '   b) Name of the road maintenance contractor, work order / tender number, and Defect Liability Period (DLP) validity covering this stretch.',
    '   c) Name & designation of the Sub-Engineer / Junior Engineer who inspected and marked this grievance closed/resolved.',
    '   d) Reasons for closure despite unresolved ground conditions / forensic EXIF mismatch.',
    '',
    'Application Fee: Rs. 10/- (Maharashtra RTI Rules, 2026). Requested in digital PDF/certified copy format.'
  ].join('\n');

  return { reopenDraft, rtiDraft };
}

export async function buildEvidenceZip(
  report: CivicReport,
  blobs: ReportBlobs
): Promise<{ bytes: Uint8Array; filename: string }> {
  const ticketRef = (report.margTicketId || report.id.slice(0, 8)).replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `MyBMC_MARG_${report.wardCode}_${ticketRef}_Evidence.zip`;

  const origBytes = new Uint8Array(await blobs.originalBlob.arrayBuffer());
  const files: Record<string, Uint8Array> = {
    '01_original_evidence.jpg': origBytes,
    '03_forensic_manifest.json': strToU8(JSON.stringify(report, null, 2)),
    '04_complaint_en_mr.txt': strToU8(`${report.draftReportEn}\n\n--- MARATHI ---\n${report.draftReportMr || ''}`)
  };

  if (blobs.annotatedBlob) {
    files['02_annotated_watermarked.jpg'] = new Uint8Array(await blobs.annotatedBlob.arrayBuffer());
  }
  if (blobs.closureBlob) {
    files['05_closure_disputed_photo.jpg'] = new Uint8Array(await blobs.closureBlob.arrayBuffer());
  }

  const dispute = buildDisputeAndRtiText(
    report,
    report.closureForensics?.disputeReason || 'Ground hazard persists despite ticket closure / SLA breach.'
  );
  files['06_reopen_and_rti_draft.txt'] = strToU8(`${dispute.reopenDraft}\n\n====================\n\n${dispute.rtiDraft}`);

  return { bytes: zipSync(files, { level: 6 }), filename };
}
