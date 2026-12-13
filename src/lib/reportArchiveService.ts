import { doc, setDoc } from 'firebase/firestore';
import QRCode from 'qrcode';
import { getInitials, todayISOEthiopia } from '../shared/quranData.ts';
import type {
  ArchivedReport,
  ArchivedReportSnapshot,
  ArchivedReportType,
  PublicCertificateSummary,
  StudyTrack,
  UserProfile,
} from '../shared/types.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { generateVerificationToken, logAuditEvent } from './markazDb.ts';

export const ARCHIVE_PDF_DATA_URL_MAX_CHARS = 450_000;

export function buildVerificationUrl(token: string, originOverride?: string): string {
  const cleanToken = (token || '').trim();
  const baseOrigin =
    originOverride?.trim() ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://alfurqaan.markaz');
  const cleanOrigin = baseOrigin.replace(/\/+$/, '');
  return `${cleanOrigin}/?verifyToken=${encodeURIComponent(cleanToken)}`;
}

export function extractVerifyTokenFromUrl(search: string): string {
  try {
    const params = new URLSearchParams(search || '');
    return (params.get('verifyToken') || '').trim();
  } catch {
    return '';
  }
}

export async function generateQrDataUrl(
  tokenOrUrl: string,
  isToken = true
): Promise<string> {
  const payload = isToken ? buildVerificationUrl(tokenOrUrl) : tokenOrUrl;
  return await QRCode.toDataURL(payload, {
    width: 240,
    margin: 1,
    color: {
      dark: '#0B3D2E',
      light: '#FFFFFF',
    },
  });
}

export function buildArchiveCode(reportType: ArchivedReportType, seed?: string): string {
  const year = todayISOEthiopia().slice(0, 4);
  const tag =
    reportType === 'certificate'
      ? 'CERT'
      : reportType === 'dashboard_snapshot'
        ? 'DASH'
        : 'TRNS';
  const suffix = (seed || generateVerificationToken())
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 6)
    .padEnd(6, 'X');
  return `AFQ-ARC-${year}-${tag}-${suffix}`;
}

export interface BuildArchivedReportInput {
  id?: string;
  archiveCode?: string;
  reportType: ArchivedReportType;
  title: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  track: StudyTrack;
  halaqahId?: string;
  halaqahGroup?: string;
  verificationToken?: string;
  issuedAt?: string;
  generatedAt?: string;
  generatedByUid: string;
  generatedByName: string;
  generatedByRole: string;
  fileName: string;
  summaryData?: ArchivedReportSnapshot;
  pdfDataUrl?: string;
  originOverride?: string;
  graduationBatch?: string;
  totalJuzCompleted?: number;
  certificateNo?: string;
  scoreSummary?: string;
}

export function buildArchivedReportPayload(input: BuildArchivedReportInput): {
  reportId: string;
  archiveCode: string;
  verificationToken: string;
  verificationUrl: string;
  archiveDocPayload: ArchivedReport;
  publicSummaryPayload: PublicCertificateSummary | null;
} {
  const verificationToken =
    (input.verificationToken || '').trim().length >= 12
      ? input.verificationToken!.trim()
      : generateVerificationToken();
  const verificationUrl = buildVerificationUrl(verificationToken, input.originOverride);
  const issuedAt = input.issuedAt || todayISOEthiopia();
  const generatedAt = input.generatedAt || new Date().toISOString();
  const archiveCode = input.archiveCode || buildArchiveCode(input.reportType, verificationToken);
  const reportId = input.id || `${input.reportType}-${verificationToken}`;

  const safePdfDataUrl =
    input.pdfDataUrl &&
    input.pdfDataUrl.startsWith('data:application/pdf') &&
    input.pdfDataUrl.length <= ARCHIVE_PDF_DATA_URL_MAX_CHARS
      ? input.pdfDataUrl
      : undefined;

  const archiveDocPayload: ArchivedReport = {
    id: reportId,
    archiveCode,
    reportType: input.reportType,
    title: input.title.slice(0, 200),
    studentId: input.studentId,
    studentCode: input.studentCode,
    studentName: input.studentName.slice(0, 140),
    ...(input.halaqahId ? { halaqahId: input.halaqahId } : {}),
    ...(input.halaqahGroup ? { halaqahGroup: input.halaqahGroup } : {}),
    verificationToken,
    verificationUrl,
    issuedAt,
    generatedAt,
    generatedByUid: input.generatedByUid,
    generatedByName: input.generatedByName.slice(0, 140),
    generatedByRole: input.generatedByRole,
    status: 'active',
    fileName: input.fileName.slice(0, 200),
    ...(input.summaryData ? { summaryData: input.summaryData } : {}),
    ...(safePdfDataUrl ? { pdfDataUrl: safePdfDataUrl } : {}),
  };

  const referenceCode =
    input.certificateNo ||
    input.summaryData?.certificateNo ||
    archiveCode;

  const publicSummaryPayload: PublicCertificateSummary | null =
    input.reportType === 'dashboard_snapshot'
      ? null
      : {
          certificateNo: referenceCode.slice(0, 64),
          documentType: input.reportType,
          studentInitials: getInitials(input.studentName) || 'A. F.',
          track: input.track,
          graduationBatch:
            input.graduationBatch ||
            input.summaryData?.graduationBatch ||
            issuedAt.slice(0, 4),
          totalJuzCompleted: Number(
            input.totalJuzCompleted ??
              input.summaryData?.totalJuzCompleted ??
              input.summaryData?.transcriptSummary?.juzCompleted ??
              0
          ),
          issuedAt,
          status: 'active',
          ...(input.scoreSummary ? { scoreSummary: input.scoreSummary } : {}),
        };

  return {
    reportId,
    archiveCode,
    verificationToken,
    verificationUrl,
    archiveDocPayload,
    publicSummaryPayload,
  };
}

export async function archiveGeneratedReportInBackground(
  params: Omit<BuildArchivedReportInput, 'generatedByUid' | 'generatedByName' | 'generatedByRole'> & {
    profile: Pick<UserProfile, 'uid' | 'displayName' | 'email' | 'role'>;
  }
): Promise<{
  archived: boolean;
  reportId: string;
  archiveCode: string;
  verificationToken: string;
  verificationUrl: string;
}> {
  const built = buildArchivedReportPayload({
    ...params,
    generatedByUid: params.profile.uid,
    generatedByName: params.profile.displayName || params.profile.email || 'Markaz Staff',
    generatedByRole: params.profile.role,
  });

  try {
    if (built.publicSummaryPayload) {
      await setDoc(doc(db, 'publicCertificates', built.verificationToken), built.publicSummaryPayload);
    }
    await setDoc(doc(db, 'archivedReports', built.reportId), built.archiveDocPayload);
    await logAuditEvent({
      actorRole: params.profile.role,
      action: `ARCHIVE_${params.reportType.toUpperCase()}`,
      entity: 'archivedReports',
      entityId: built.reportId,
      summary: `Archived ${params.reportType} (${built.archiveCode}) for ${params.studentCode} · Verify Token: ${built.verificationToken}`,
    });
    return {
      archived: true,
      reportId: built.reportId,
      archiveCode: built.archiveCode,
      verificationToken: built.verificationToken,
      verificationUrl: built.verificationUrl,
    };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `archivedReports/${built.reportId}`);
    } catch {
      // Keep non-fatal when triggered automatically after PDF download
    }
    return {
      archived: false,
      reportId: built.reportId,
      archiveCode: built.archiveCode,
      verificationToken: built.verificationToken,
      verificationUrl: built.verificationUrl,
    };
  }
}
