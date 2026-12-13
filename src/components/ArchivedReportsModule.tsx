import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Award,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { doc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { logAuditEvent } from '../lib/markazDb.ts';
import {
  exportDashboardSnapshotPdf,
  exportStudentCertificatePdf,
  exportStudentTranscriptPdf,
} from '../lib/pdfReports.ts';
import { buildVerificationUrl, generateQrDataUrl } from '../lib/reportArchiveService.ts';
import { t } from '../shared/i18n.ts';
import { buildStudentTranscriptSummary } from '../shared/quranData.ts';
import type {
  ArchivedReport,
  AttendanceRecord,
  Certificate,
  ExamRecord,
  HifzLog,
  MarkazLanguage,
  Student,
  UserProfile,
} from '../shared/types.ts';

interface ArchivedReportsModuleProps {
  lang: MarkazLanguage;
  profile: UserProfile;
  archivedReports: ArchivedReport[];
  students: Student[];
  hifzLogs?: HifzLog[];
  exams?: ExamRecord[];
  attendance?: AttendanceRecord[];
  onVerifyToken?: (token: string) => void;
}

export const ArchivedReportsModule: React.FC<ArchivedReportsModuleProps> = ({
  lang,
  profile,
  archivedReports,
  students,
  hifzLogs = [],
  exams = [],
  attendance = [],
  onVerifyToken,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'certificate' | 'transcript' | 'dashboard_snapshot'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'revoked'>('all');
  const [selectedReport, setSelectedReport] = useState<ArchivedReport | null>(null);
  const [modalQrUrl, setModalQrUrl] = useState('');
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState('');
  const [copiedId, setCopiedId] = useState('');

  const canRevoke = profile.role === 'super_admin' || profile.role === 'director';
  const studentMap = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);

  const sortedReports = useMemo(() => {
    return archivedReports
      .slice()
      .sort((a, b) => (b.generatedAt || b.issuedAt || '').localeCompare(a.generatedAt || a.issuedAt || ''));
  }, [archivedReports]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortedReports.filter((item) => {
      if (typeFilter !== 'all' && item.reportType !== typeFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.studentName.toLowerCase().includes(q) ||
        item.studentCode.toLowerCase().includes(q) ||
        item.archiveCode.toLowerCase().includes(q) ||
        item.verificationToken.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q)
      );
    });
  }, [sortedReports, search, typeFilter, statusFilter]);

  const stats = useMemo(() => {
    const certificates = archivedReports.filter((r) => r.reportType === 'certificate').length;
    const transcripts = archivedReports.filter((r) => r.reportType === 'transcript').length;
    const snapshots = archivedReports.filter((r) => r.reportType === 'dashboard_snapshot').length;
    const active = archivedReports.filter((r) => r.status === 'active').length;
    return { total: archivedReports.length, certificates, transcripts, snapshots, active };
  }, [archivedReports]);

  useEffect(() => {
    if (!selectedReport) {
      setModalQrUrl('');
      return;
    }
    let active = true;
    generateQrDataUrl(selectedReport.verificationToken, true)
      .then((url) => {
        if (active) setModalQrUrl(url);
      })
      .catch(() => {
        if (active) setModalQrUrl('');
      });
    return () => {
      active = false;
    };
  }, [selectedReport]);

  const handleCopyLink = async (report: ArchivedReport) => {
    const url = report.verificationUrl || buildVerificationUrl(report.verificationToken);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(report.id);
      setTimeout(() => setCopiedId((curr) => (curr === report.id ? '' : curr)), 2200);
    } catch {
      setNotice(`Verification link: ${url}`);
    }
  };

  const handleDownloadArchived = async (report: ArchivedReport) => {
    setBusyId(report.id);
    setNotice('');
    try {
      if (report.pdfDataUrl && report.pdfDataUrl.startsWith('data:application/pdf')) {
        const a = document.createElement('a');
        a.href = report.pdfDataUrl;
        a.download = report.fileName || `${report.archiveCode}.pdf`;
        a.click();
        setNotice(`Re-downloaded archived PDF: ${report.fileName}`);
        return;
      }

      const stu = studentMap.get(report.studentId);
      const qrDataUrl = await generateQrDataUrl(report.verificationToken, true);

      if (report.reportType === 'certificate') {
        const snap = report.summaryData;
        const certObj: Certificate = {
          id: report.id,
          certificateNo: snap?.certificateNo || report.archiveCode,
          studentId: report.studentId,
          studentName: report.studentName,
          studentCode: report.studentCode,
          graduationBatch: snap?.graduationBatch || report.issuedAt.slice(0, 4),
          track: snap?.track || stu?.track || 'full_hifz',
          totalJuzCompleted: snap?.totalJuzCompleted ?? stu?.juzLevel ?? 30,
          finalGrade: snap?.finalGrade || 'Mumtaz',
          issuedAt: report.issuedAt,
          verificationToken: report.verificationToken,
          status: report.status,
          approvedBy: snap?.approvedBy || report.generatedByName || 'Markaz Administration',
        };
        await exportStudentCertificatePdf({
          certificate: certObj,
          qrDataUrl,
          studentPhotoDataUrl: stu?.photoUrl || null,
        });
        setNotice(`Regenerated & downloaded watermarked Certificate PDF (${certObj.certificateNo}).`);
      } else if (report.reportType === 'dashboard_snapshot') {
        const snap = report.summaryData?.dashboardSummary;
        await exportDashboardSnapshotPdf({
          institutionName: report.studentName || 'Al-Furqaan Markaz',
          academicYear: snap?.academicYear || report.issuedAt.slice(0, 4),
          generatedByName: report.generatedByName || 'Markaz Administration',
          snapshotDate: report.issuedAt,
          kpis: snap
            ? [
                { label: 'Total Students Enrolled', value: `${snap.totalStudents} (${snap.activeStudents} active · ${snap.graduates} graduated)` },
                { label: 'Active Halaqahs', value: `${snap.activeHalaqahs} active / ${snap.totalHalaqahs} total (${snap.seatCapacity} seat capacity)` },
                { label: 'Attendance Today', value: `${snap.attendanceTodayRate}% (${snap.presentTodayCount} / ${snap.todayAttTotal} present)` },
                { label: 'Total Hifz Logs', value: String(snap.totalHifzLogs) },
                { label: 'Tuition Collected (ETB)', value: String(snap.tuitionCollectedETB) },
                { label: 'Total Donated (ETB)', value: String(snap.totalDonatedETB) },
              ]
            : [{ label: 'Archive Code', value: report.archiveCode }],
          sections: snap?.trackBreakdown?.length
            ? [
                {
                  title: 'Track Distribution',
                  columns: ['Track', 'Enrolled Students'],
                  rows: snap.trackBreakdown.map((item) => [item.track, item.count]),
                },
              ]
            : [],
        });
        setNotice(`Regenerated & downloaded Dashboard Snapshot PDF (${report.archiveCode}).`);
      } else {
        const fallbackStudent: Student = stu || {
          id: report.studentId,
          code: report.studentCode,
          fullName: report.studentName,
          gender: 'male',
          dob: '',
          age: 12,
          track: report.summaryData?.track || 'full_hifz',
          halaqahId: report.halaqahId || '',
          halaqahGroup: report.halaqahGroup || 'Al-Furqaan Halaqah',
          juzLevel: report.summaryData?.transcriptSummary?.juzCompleted ?? 0,
          currentSurah: 'Al-Baqarah',
          status: 'active',
          guardianIds: [],
          guardianName: 'Recorded Guardian',
          guardianPhone: '-',
          address: 'Chiro, Oromia',
          sponsorshipEligible: false,
          enrollmentDate: report.issuedAt,
          admissionSource: 'archived',
          notes: '',
          institutionId: 'al-furqaan-chiro',
          createdBy: report.generatedByUid,
          createdAt: report.generatedAt,
          updatedAt: report.generatedAt,
        };
        const transcriptSummary =
          report.summaryData?.transcriptSummary ||
          buildStudentTranscriptSummary(fallbackStudent, hifzLogs, exams, attendance, []);

        await exportStudentTranscriptPdf({
          student: fallbackStudent,
          transcript: transcriptSummary,
          studentPhotoDataUrl: fallbackStudent.photoUrl || null,
          verificationToken: report.verificationToken,
          qrDataUrl,
        });
        setNotice(`Regenerated & downloaded watermarked Transcript PDF (${report.archiveCode}).`);
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to re-download archived PDF.');
    } finally {
      setBusyId('');
    }
  };

  const handleToggleStatus = async (report: ArchivedReport) => {
    if (!canRevoke) return;
    const nextStatus = report.status === 'active' ? 'revoked' : 'active';
    setBusyId(report.id);
    try {
      await updateDoc(doc(db, 'archivedReports', report.id), { status: nextStatus });
      await updateDoc(doc(db, 'publicCertificates', report.verificationToken), { status: nextStatus }).catch(
        () => {}
      );
      await logAuditEvent({
        actorRole: profile.role,
        action: nextStatus === 'revoked' ? 'REVOKE_ARCHIVED_REPORT' : 'RESTORE_ARCHIVED_REPORT',
        entity: 'archivedReports',
        entityId: report.id,
        summary: `${nextStatus === 'revoked' ? 'Revoked' : 'Restored'} ${report.reportType} ${report.archiveCode}`,
      });
      setNotice(`Record ${report.archiveCode} updated to ${nextStatus.toUpperCase()}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `archivedReports/${report.id}`);
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-[#0B3D2E] flex items-center gap-2.5">
            <Archive className="w-6 h-6 text-[#C49A45]" />
            {t(lang, 'archivedReportsTitle')}
          </h2>
          <p className="text-sm text-[#4A6355] mt-1">{t(lang, 'archivedReportsSub')}</p>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{notice}</span>
          </div>
          <button
            onClick={() => setNotice('')}
            className="text-emerald-700 hover:text-emerald-950 p-1 rounded"
            aria-label="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#FFFDF9] border border-[#E7E2D8] rounded-xl p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4A6355]">
            Total Archived
          </p>
          <p className="text-2xl font-bold text-[#0B3D2E] font-mono-tabular mt-1">
            {stats.total}
          </p>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E7E2D8] rounded-xl p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4A6355]">
            Graduation Certificates
          </p>
          <p className="text-2xl font-bold text-[#15803D] font-mono-tabular mt-1">
            {stats.certificates}
          </p>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E7E2D8] rounded-xl p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4A6355]">
            Academic Transcripts
          </p>
          <p className="text-2xl font-bold text-[#145A32] font-mono-tabular mt-1">
            {stats.transcripts}
          </p>
        </div>
        <div className="bg-[#FFFDF9] border border-[#E7E2D8] rounded-xl p-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#4A6355]">
            Active QR Verified
          </p>
          <p className="text-2xl font-bold text-[#C49A45] font-mono-tabular mt-1">
            {stats.active}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-[#FFFDF9] border border-[#E7E2D8] rounded-xl p-4 shadow-sm flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-[#4A6355] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Student Name, AFQ Code, Archive Code, or Verify Token..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#D6E3DA] bg-white text-sm text-[#0E2419] focus:outline-none focus:ring-2 focus:ring-[#15803D]/30"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) =>
              setTypeFilter(e.target.value as 'all' | 'certificate' | 'transcript' | 'dashboard_snapshot')
            }
            className="px-3 py-2 rounded-lg border border-[#D6E3DA] bg-white text-xs font-semibold text-[#0B3D2E]"
          >
            <option value="all">All Document Types</option>
            <option value="certificate">Certificates Only</option>
            <option value="transcript">Transcripts Only</option>
            <option value="dashboard_snapshot">Dashboard Snapshots Only</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'revoked')}
            className="px-3 py-2 rounded-lg border border-[#D6E3DA] bg-white text-xs font-semibold text-[#0B3D2E]"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active & Valid</option>
            <option value="revoked">Revoked</option>
          </select>
        </div>
      </div>

      {/* Records List */}
      <div className="bg-[#FFFDF9] border border-[#E7E2D8] rounded-xl shadow-sm overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Archive className="w-9 h-9 text-[#C49A45] mx-auto opacity-80" />
            <p className="font-semibold text-[#0B3D2E]">No archived reports match your filter yet.</p>
            <p className="text-xs text-[#4A6355] max-w-md mx-auto">
              Whenever a student Certificate is issued or an Academic Transcript PDF is generated, it is
              automatically archived here with its verification QR token.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F2F7F4] text-[11px] uppercase tracking-wider text-[#4A6355] border-b border-[#E7E2D8]">
                <tr>
                  <th className="py-3 px-4">Type & Archive Code</th>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">QR Verify Token</th>
                  <th className="py-3 px-4">Issued / Archived</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E2D8]">
                {filtered.map((rep) => {
                  const isCert = rep.reportType === 'certificate';
                  return (
                    <tr key={rep.id} className="hover:bg-[#FAF8F5] transition">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${
                              isCert
                                ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            }`}
                          >
                            {isCert ? (
                              <Award className="w-3 h-3" />
                            ) : (
                              <FileText className="w-3 h-3" />
                            )}
                            {rep.reportType}
                          </span>
                          <span className="font-mono-tabular font-semibold text-xs text-[#0B3D2E]">
                            {rep.archiveCode}
                          </span>
                        </div>
                        <p className="text-xs text-[#4A6355] mt-1 line-clamp-1">{rep.title}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0E2419]">{rep.studentName}</p>
                        <p className="text-xs font-mono-tabular text-[#4A6355]">
                          {rep.studentCode}
                          {rep.halaqahGroup ? ` · ${rep.halaqahGroup}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <code className="text-xs font-mono-tabular bg-[#F5F7F5] px-2 py-0.5 rounded border border-[#D6E3DA] text-[#0B3D2E]">
                            {rep.verificationToken}
                          </code>
                          <button
                            onClick={() => void handleCopyLink(rep)}
                            title="Copy public verification link"
                            className="p-1 rounded hover:bg-[#EAF3ED] text-[#4A6355]"
                          >
                            {copiedId === rep.id ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4A6355]">
                        <p className="font-mono-tabular text-[#0E2419] font-medium">
                          {rep.issuedAt}
                        </p>
                        <p className="text-[11px]">by {rep.generatedByName}</p>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold ${
                            rep.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {rep.status === 'active' ? (
                            <ShieldCheck className="w-3.5 h-3.5" />
                          ) : (
                            <ShieldAlert className="w-3.5 h-3.5" />
                          )}
                          {rep.status === 'active' ? 'Verified' : 'Revoked'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => setSelectedReport(rep)}
                            className="px-2.5 py-1.5 rounded-lg border border-[#D6E3DA] bg-white hover:bg-[#F2F7F4] text-xs font-semibold text-[#0B3D2E] inline-flex items-center gap-1"
                            title="Inspect QR & Metadata"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Inspect
                          </button>
                          <button
                            disabled={busyId === rep.id}
                            onClick={() => void handleDownloadArchived(rep)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#0B3D2E] hover:bg-[#145A32] text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
                          </button>
                          {canRevoke && (
                            <button
                              disabled={busyId === rep.id}
                              onClick={() => void handleToggleStatus(rep)}
                              className={`px-2 py-1.5 rounded-lg text-xs font-semibold border ${
                                rep.status === 'active'
                                  ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                                  : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              {rep.status === 'active' ? 'Revoke' : 'Restore'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inspection & QR Modal */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FFFDF9] border border-[#E7E2D8] rounded-2xl max-w-xl w-full shadow-2xl overflow-hidden">
            <div className="bg-[#0B3D2E] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <QrCode className="w-5 h-5 text-[#E6C573]" />
                <div>
                  <h3 className="font-bold text-sm">{selectedReport.title}</h3>
                  <p className="text-[11px] text-emerald-100 font-mono-tabular">
                    {selectedReport.archiveCode} · {selectedReport.studentCode}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedReport(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row gap-4 items-center bg-[#FAF8F5] border border-[#E7E2D8] rounded-xl p-4">
                <div className="bg-white p-2 rounded-xl border border-[#C49A45]/40 shrink-0">
                  {modalQrUrl ? (
                    <img
                      src={modalQrUrl}
                      alt="Verification QR Code"
                      className="w-32 h-32 object-contain"
                    />
                  ) : (
                    <div className="w-32 h-32 flex items-center justify-center text-xs text-[#4A6355]">
                      Generating QR...
                    </div>
                  )}
                </div>
                <div className="space-y-1.5 text-xs flex-1">
                  <p className="font-bold text-sm text-[#0B3D2E]">{selectedReport.studentName}</p>
                  <p className="text-[#4A6355]">
                    Student Code: <strong className="font-mono-tabular">{selectedReport.studentCode}</strong>
                  </p>
                  <p className="text-[#4A6355]">
                    Verify Token:{' '}
                    <code className="font-mono-tabular bg-white px-1.5 py-0.5 rounded border border-[#D6E3DA] text-[#0B3D2E]">
                      {selectedReport.verificationToken}
                    </code>
                  </p>
                  <p className="text-[#4A6355]">
                    Issued On: <strong className="font-mono-tabular">{selectedReport.issuedAt}</strong>
                  </p>
                  <p className="text-[#4A6355]">
                    Archived By: <strong>{selectedReport.generatedByName}</strong>
                  </p>
                  <div className="pt-1 flex flex-wrap gap-2">
                    <button
                      onClick={() => void handleCopyLink(selectedReport)}
                      className="px-2.5 py-1 rounded-lg border border-[#D6E3DA] bg-white hover:bg-[#EAF3ED] font-semibold text-[#0B3D2E] inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      Copy Verify URL
                    </button>
                    {onVerifyToken && (
                      <button
                        onClick={() => onVerifyToken(selectedReport.verificationToken)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 font-semibold text-emerald-800 inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Verify Live
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {selectedReport.summaryData && (
                <div className="text-xs bg-white border border-[#E7E2D8] rounded-xl p-3.5 space-y-1">
                  <p className="font-bold text-[#0B3D2E] uppercase tracking-wider text-[11px]">
                    Archived Snapshot Summary
                  </p>
                  {selectedReport.summaryData.certificateNo && (
                    <p className="text-[#4A6355]">
                      Certificate No: <strong>{selectedReport.summaryData.certificateNo}</strong> · Grade:{' '}
                      <strong>{selectedReport.summaryData.finalGrade}</strong> · Juz:{' '}
                      <strong>{selectedReport.summaryData.totalJuzCompleted}</strong>
                    </p>
                  )}
                  {selectedReport.summaryData.transcriptSummary && (
                    <p className="text-[#4A6355]">
                      Juz Completed:{' '}
                      <strong>{selectedReport.summaryData.transcriptSummary.juzCompleted}/30</strong> · Exam Avg:{' '}
                      <strong>{selectedReport.summaryData.transcriptSummary.averageExamScore}/100</strong> ·
                      Attendance:{' '}
                      <strong>{selectedReport.summaryData.transcriptSummary.attendanceRate}%</strong>
                    </p>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => setSelectedReport(null)}
                  className="px-4 py-2 rounded-lg border border-[#D6E3DA] text-xs font-semibold text-[#4A6355]"
                >
                  Close
                </button>
                <button
                  onClick={() => void handleDownloadArchived(selectedReport)}
                  className="px-4 py-2 rounded-lg bg-[#0B3D2E] hover:bg-[#145A32] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  Download Official PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
