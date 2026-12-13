import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import {
  Camera,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  Printer,
  QrCode,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import {
  compressProfileA4PhotoToDataUrl,
  downloadCsvClient,
  generateVerificationToken,
  logAuditEvent,
} from '../lib/markazDb.ts';
import {
  exportStudentAcademicReportPdf,
  exportStudentIdCardPdf,
  exportStudentTranscriptPdf,
} from '../lib/pdfReports.ts';
import {
  archiveGeneratedReportInBackground,
  buildVerificationUrl,
  generateQrDataUrl,
} from '../lib/reportArchiveService.ts';
import { t } from '../shared/i18n.ts';
import { buildStudentTranscriptSummary, todayISOEthiopia } from '../shared/quranData.ts';
import type {
  AttendanceRecord,
  ExamRecord,
  HifzLog,
  MarkazLanguage,
  Student,
  StudentDocument,
  UserProfile,
} from '../shared/types.ts';
import { MarkazCrest, PrintSchoolFooter, PrintSchoolHeader } from './PwaControls.tsx';

export const StudentA4DocumentVault: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  hifzLogs: HifzLog[];
  exams: ExamRecord[];
  attendance: AttendanceRecord[];
  studentDocuments?: StudentDocument[];
  lockedStudentId?: string;
}> = ({
  lang,
  user,
  students,
  hifzLogs,
  exams,
  attendance,
  lockedStudentId,
}) => {
  const [selectedStudentId, setSelectedStudentId] = useState(
    lockedStudentId || students[0]?.id || ''
  );
  const effectiveStudentId = lockedStudentId || selectedStudentId || students[0]?.id || '';
  const selectedStudent = useMemo(
    () => students.find((s) => s.id === effectiveStudentId) || null,
    [students, effectiveStudentId]
  );

  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  const [archiveBanner, setArchiveBanner] = useState<string | null>(null);
  const [idQrDataUrl, setIdQrDataUrl] = useState<string>('');
  const [transcriptToken, setTranscriptToken] = useState<string>(() => generateVerificationToken());
  const [transcriptQrDataUrl, setTranscriptQrDataUrl] = useState<string>('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const canManageDocs = ['super_admin', 'director', 'registrar', 'examiner'].includes(user.role);
  const canUpdatePhoto = ['super_admin', 'director', 'registrar'].includes(user.role);

  const transcript = useMemo(() => {
    if (!selectedStudent) return null;
    return buildStudentTranscriptSummary(selectedStudent, hifzLogs, exams, attendance);
  }, [selectedStudent, hifzLogs, exams, attendance]);

  // Registration Profile Photo is the single source of truth across ID Card, Transcript, and Certificate
  const registrationPhoto = selectedStudent?.photoUrl?.trim() || null;

  useEffect(() => {
    let cancelled = false;
    if (!selectedStudent) {
      setIdQrDataUrl('');
      setTranscriptQrDataUrl('');
      return;
    }

    const freshToken = generateVerificationToken();
    setTranscriptToken(freshToken);
    setArchiveBanner(null);

    Promise.all([
      generateQrDataUrl(`AFQ-ID:${selectedStudent.code}:${selectedStudent.id}`, false),
      generateQrDataUrl(freshToken, true),
    ])
      .then(([idQr, transQr]) => {
        if (!cancelled) {
          setIdQrDataUrl(idQr);
          setTranscriptQrDataUrl(transQr);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIdQrDataUrl('');
          setTranscriptQrDataUrl('');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedStudent?.id, selectedStudent?.code]);

  const handleUpdateRegistrationPhoto = async (file: File | undefined) => {
    if (!file || !selectedStudent || !canUpdatePhoto) return;
    setPhotoBusy(true);
    setPhotoErr(null);
    try {
      const result = await compressProfileA4PhotoToDataUrl(file);
      const dataUrl = result.dataUrl;
      await updateDoc(doc(db, 'students', selectedStudent.id), {
        photoUrl: dataUrl,
        updatedAt: new Date().toISOString(),
        updatedBy: user.uid,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'UPDATE_STUDENT_REG_PHOTO',
        entity: 'students',
        entityId: selectedStudent.id,
        summary: `Updated registration profile photo for ${selectedStudent.code}`,
      });
      setArchiveBanner(
        `Registration photo updated for ${selectedStudent.fullName} — now active on ID Card, Transcript, and Certificate.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update registration photo.';
      setPhotoErr(msg);
      if (!(err instanceof Error && msg.includes('compress'))) {
        handleFirestoreError(err, OperationType.UPDATE, `students/${selectedStudent.id}`);
      }
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleExportTranscriptWithArchive = async () => {
    if (!selectedStudent || !transcript) return;
    setPdfBusy('transcript');
    setArchiveBanner(null);
    try {
      const activeToken =
        transcriptToken.length >= 12 ? transcriptToken : generateVerificationToken();
      const qr = transcriptQrDataUrl || (await generateQrDataUrl(activeToken, true));
      const { fileName, pdfDataUrl, verificationToken } = await exportStudentTranscriptPdf({
        student: selectedStudent,
        transcript,
        studentPhotoDataUrl: registrationPhoto,
        verificationToken: activeToken,
        qrDataUrl: qr,
      });

      if (canManageDocs) {
        const res = await archiveGeneratedReportInBackground({
          profile: user,
          reportType: 'transcript',
          title: `Academic Transcript — ${selectedStudent.fullName}`,
          studentId: selectedStudent.id,
          studentCode: selectedStudent.code,
          studentName: selectedStudent.fullName,
          track: selectedStudent.track,
          halaqahId: selectedStudent.halaqahId,
          halaqahGroup: selectedStudent.halaqahGroup,
          verificationToken,
          issuedAt: todayISOEthiopia(),
          fileName,
          totalJuzCompleted: transcript.juzCompleted,
          scoreSummary: `${transcript.averageExamScore}/100 (${transcript.overallGrade})`,
          summaryData: {
            track: selectedStudent.track,
            totalJuzCompleted: transcript.juzCompleted,
            finalGrade: transcript.overallGrade,
            transcriptSummary: transcript,
          },
          pdfDataUrl,
        });
        setArchiveBanner(
          res.archived
            ? `Transcript PDF exported & archived (${res.archiveCode}) · QR Verify Token: ${res.verificationToken}`
            : `Transcript PDF exported with QR Verify Token: ${res.verificationToken}`
        );
      }

      // Rotate token for any subsequent independent issue
      const nextToken = generateVerificationToken();
      setTranscriptToken(nextToken);
      generateQrDataUrl(nextToken, true)
        .then(setTranscriptQrDataUrl)
        .catch(() => {});
    } finally {
      setPdfBusy(null);
    }
  };

  const handleExportTranscriptCsv = () => {
    if (!selectedStudent || !transcript) return;
    downloadCsvClient(
      `alfurqaan-transcript-${selectedStudent.code}.csv`,
      [
        'Student Code',
        'Student Name',
        'Record Type',
        'Date',
        'Subject / Surah',
        'Detail / Score',
        'Grade',
        'Standing',
      ],
      [
        [
          selectedStudent.code,
          selectedStudent.fullName,
          'SUMMARY',
          todayISOEthiopia(),
          `Juz ${transcript.juzCompleted}/30 (${transcript.juzCompletionPct}%)`,
          `Attendance ${transcript.attendanceRate}% · Exam Avg ${transcript.averageExamScore}/100`,
          transcript.overallGrade,
          selectedStudent.status,
        ],
        ...transcript.examRows.map((ex) => [
          selectedStudent.code,
          selectedStudent.fullName,
          'EXAM',
          ex.date,
          `${ex.examType} (${ex.juzTested})`,
          `${ex.score}/${ex.maxScore}`,
          ex.grade,
          ex.status,
        ]),
        ...transcript.recentHifzRows.map((h) => [
          selectedStudent.code,
          selectedStudent.fullName,
          'HIFZ_LOG',
          h.date,
          h.surah,
          `${h.sabaqRange} (${h.pages} pages)`,
          h.grade,
          `Sabqi: ${h.sabqiJuz} / Manzil: ${h.manzilJuz}`,
        ]),
      ]
    );
  };

  return (
    <div className="space-y-6">
      {/* Transcript & Official Student ID Card Module */}
      <div className="print-container rounded-2xl border border-[#E7E2D8] bg-[#FFFDF9] p-5 sm:p-6 space-y-5 shadow-xs">
        <PrintSchoolHeader
          lang={lang}
          documentTitle={t(lang, 'transcriptTitle')}
          subtitle={
            selectedStudent
              ? `${selectedStudent.code} · ${selectedStudent.fullName} · Verify: ${transcriptToken}`
              : ''
          }
        />

        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2D8] pb-4">
          <div className="flex items-center gap-3">
            <MarkazCrest size={42} />
            <div>
              <h3 className="font-display text-base font-bold text-[#0B3D2E]">
                {t(lang, 'a4DocumentVaultTitle')}
              </h3>
              <p className="text-xs text-[#4A6355]">
                QR-authenticated Transcript & Official ID Card using each student’s registration profile photo
              </p>
            </div>
          </div>

          {!lockedStudentId && (
            <select
              value={effectiveStudentId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="min-w-[240px] rounded-xl border border-[#D6E3DA] bg-white px-3.5 py-2 text-xs font-semibold text-[#0B3D2E] focus:outline-none focus:ring-2 focus:ring-[#15803D]/30"
            >
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.fullName}
                </option>
              ))}
            </select>
          )}
        </div>

        {archiveBanner && (
          <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
            <span>{archiveBanner}</span>
          </div>
        )}

        {photoErr && (
          <div className="no-print rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
            {photoErr}
          </div>
        )}

        {selectedStudent && transcript ? (
          <>
            {/* Action Bar */}
            <div className="no-print flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={pdfBusy !== null}
                  onClick={() => void handleExportTranscriptWithArchive()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#0B3D2E] px-4 py-2 text-xs font-bold text-white hover:bg-[#145A32] disabled:opacity-60 whitespace-nowrap shadow-xs"
                >
                  <FileText className="h-3.5 w-3.5 text-[#E6C573]" />
                  <span>
                    {pdfBusy === 'transcript' ? t(lang, 'loading') : t(lang, 'exportTranscriptPdf')}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={pdfBusy !== null}
                  onClick={async () => {
                    setPdfBusy('academic');
                    try {
                      await exportStudentAcademicReportPdf({
                        lang,
                        student: selectedStudent,
                        transcript,
                        attendance,
                        hifzLogs,
                        exams,
                        studentPhotoDataUrl: registrationPhoto,
                      });
                    } finally {
                      setPdfBusy(null);
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#C49A45]/70 bg-[#FBF8EE] px-3.5 py-2 text-xs font-bold text-[#7A5915] hover:bg-[#F4E9CA] disabled:opacity-60 whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>
                    {pdfBusy === 'academic' ? t(lang, 'loading') : t(lang, 'exportAcademicReportPdf')}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={pdfBusy !== null}
                  onClick={async () => {
                    setPdfBusy('id_card');
                    try {
                      await exportStudentIdCardPdf({
                        student: selectedStudent,
                        studentPhotoDataUrl: registrationPhoto,
                        qrDataUrl: idQrDataUrl,
                      });
                    } finally {
                      setPdfBusy(null);
                    }
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#145A32]/35 bg-[#EAF3ED] px-3.5 py-2 text-xs font-bold text-[#0B3D2E] hover:bg-[#DCECE2] disabled:opacity-60 whitespace-nowrap"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  <span>{pdfBusy === 'id_card' ? t(lang, 'loading') : t(lang, 'exportIdCardPdf')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportTranscriptCsv}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D6E3DA] bg-white px-3.5 py-2 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32] whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t(lang, 'exportTranscriptCsv')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D6E3DA] bg-white px-3.5 py-2 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32] whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t(lang, 'printReport')}</span>
                </button>
              </div>

              {canUpdatePhoto && (
                <div>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      void handleUpdateRegistrationPhoto(f);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={photoBusy}
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#C49A45]/70 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B3D2E] hover:bg-[#FAF8F5] disabled:opacity-50"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#C49A45]" />
                    <span>
                      {photoBusy ? 'Uploading...' : t(lang, 'updateRegistrationPhoto')}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Transcript Summary Grid + Registration Photo + Verification QR */}
            <div className="grid gap-3 rounded-xl border border-[#E7E2D8] bg-[#FAF8F5] p-4 sm:grid-cols-6 text-xs items-center">
              <div className="flex items-center gap-3 sm:col-span-2">
                {registrationPhoto ? (
                  <img
                    src={registrationPhoto}
                    alt={selectedStudent.fullName}
                    className="h-18 w-14 shrink-0 rounded-lg border-2 border-[#C49A45]/70 bg-white object-cover shadow-xs"
                  />
                ) : (
                  <div className="flex h-18 w-14 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-[#C49A45] bg-white text-[9px] font-bold text-[#4A6355] text-center px-1">
                    <UserCheck className="w-4 h-4 text-[#C49A45] mb-0.5" />
                    <span>REG PHOTO</span>
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wider text-[#4A6355]">
                    Student & Code
                  </p>
                  <p className="mt-0.5 truncate font-bold text-sm text-[#0B3D2E]">
                    {selectedStudent.fullName}
                  </p>
                  <p className="font-mono-tabular text-[11px] font-semibold text-[#145A32]">
                    {selectedStudent.code}
                  </p>
                  <p className="text-[10px] text-[#4A6355]">
                    {registrationPhoto
                      ? 'Registration Profile Photo Active'
                      : 'No registration photo uploaded yet'}
                  </p>
                </div>
              </div>

              <div>
                <p className="text-[11px] text-[#4A6355]">Juz &amp; Sagantaa Barnootaa</p>
                <p className="mt-0.5 font-mono-tabular font-bold text-[#145A32]">
                  {transcript.juzCompleted} / 30 ({transcript.juzCompletionPct}%)
                </p>
                <p className="text-[11px] text-[#4A6355]">
                  {selectedStudent.program ||
                    (selectedStudent.sagantaaBarnootaa?.length
                      ? selectedStudent.sagantaaBarnootaa.join(', ')
                      : selectedStudent.currentSurah)}
                </p>
              </div>

              <div>
                <p className="text-[11px] text-[#4A6355]">Exam Standing</p>
                <p className="mt-0.5 font-mono-tabular font-bold text-[#0B3D2E]">
                  {transcript.averageExamScore} / 100 · {transcript.overallGrade}
                </p>
                <p className="text-[11px] text-[#4A6355]">{transcript.examCount} assessments</p>
              </div>

              <div>
                <p className="text-[11px] text-[#4A6355]">Attendance & Hifz</p>
                <p className="mt-0.5 font-mono-tabular font-bold text-[#145A32]">
                  {transcript.attendanceRate}% Attendance
                </p>
                <p className="text-[11px] text-[#4A6355]">
                  {transcript.totalHifzSessions} logs · {transcript.totalSabaqPages}p
                </p>
              </div>

              <div className="flex sm:justify-end items-center gap-2">
                {transcriptQrDataUrl && (
                  <div className="flex items-center gap-2 rounded-lg border border-[#C49A45]/50 bg-white p-1.5">
                    <img
                      src={transcriptQrDataUrl}
                      alt="Transcript Verification QR"
                      className="h-14 w-14 object-contain"
                    />
                    <div className="text-[10px] leading-tight">
                      <p className="font-bold text-[#0B3D2E] flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3 text-[#15803D]" />
                        QR Verify
                      </p>
                      <p className="font-mono-tabular text-[#4A6355]">
                        {transcriptToken.slice(0, 10)}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Official Student ID Card Live Preview */}
            <div className="grid gap-4 rounded-xl border border-[#E7E2D8] bg-[#FAF8F5] p-4 lg:grid-cols-2">
              <div className="overflow-hidden rounded-xl border-2 border-[#0B3D2E] bg-white shadow-xs">
                <div className="flex items-center justify-between border-b-2 border-[#C49A45] bg-[#0B3D2E] px-4 py-2.5 text-white">
                  <div className="flex items-center gap-2">
                    <MarkazCrest size={26} />
                    <div>
                      <p className="text-[11px] font-bold tracking-wide text-[#E6C573]">
                        AL-FURQAAN QUR’AAN MARKAZ
                      </p>
                      <p className="text-[10px] text-emerald-100">Official Student Identity Card</p>
                    </div>
                  </div>
                  <span className="font-mono-tabular text-[10px] font-bold text-[#E6C573]">
                    {selectedStudent.status.toUpperCase()}
                  </span>
                </div>
                <div className="flex items-center gap-4 p-4">
                  {registrationPhoto ? (
                    <img
                      src={registrationPhoto}
                      alt={selectedStudent.fullName}
                      className="h-24 w-20 shrink-0 rounded-lg border border-[#C49A45] object-cover bg-white"
                    />
                  ) : (
                    <div className="flex h-24 w-20 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-[#C49A45] bg-[#FAF8F5] text-[10px] font-semibold text-[#4A6355] text-center px-1">
                      <span>Profile</span>
                      <span>Photo</span>
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1 text-xs">
                    <p className="truncate font-display text-sm font-bold text-[#0B3D2E]">
                      {selectedStudent.fullName}
                    </p>
                    <p className="font-mono-tabular font-bold text-[#145A32]">
                      {selectedStudent.code}
                    </p>
                    <p className="text-[#4A6355]">
                      Track:{' '}
                      <strong className="text-[#0B3D2E]">
                        {selectedStudent.track.replace(/_/g, ' ')}
                      </strong>
                    </p>
                    <p className="truncate text-[#4A6355]">
                      Halaqah:{' '}
                      <strong className="text-[#0B3D2E]">
                        {selectedStudent.halaqahGroup || 'Unassigned'}
                      </strong>
                    </p>
                    <p className="font-mono-tabular text-[#4A6355]">
                      Guardian: {selectedStudent.guardianName} ({selectedStudent.guardianPhone})
                    </p>
                  </div>
                  {idQrDataUrl && (
                    <img
                      src={idQrDataUrl}
                      alt="Student ID QR"
                      className="h-16 w-16 shrink-0 rounded border border-[#D6E3DA] bg-white p-0.5"
                    />
                  )}
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-[#E7E2D8] bg-white p-4 text-xs">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-[#0B3D2E] flex items-center gap-1.5">
                      <QrCode className="w-4 h-4 text-[#C49A45]" />
                      {t(lang, 'studentIdCardTitle')} & Verification
                    </p>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold text-[11px] border border-emerald-200">
                      Unified Photo Active
                    </span>
                  </div>
                  <p className="text-[#4A6355] leading-relaxed">
                    All student identity cards, academic transcripts, and graduation certificates share
                    the official portrait captured during student registration, eliminating duplicate
                    photo placeholders.
                  </p>
                  <div className="rounded-lg border border-[#E7E2D8] bg-[#FAF8F5] px-3 py-2 text-[11px] text-[#4A6355]">
                    <span className="font-semibold text-[#0B3D2E]">Verification URL:</span>{' '}
                    <span className="font-mono-tabular break-all">
                      {buildVerificationUrl(transcriptToken)}
                    </span>
                  </div>
                </div>
                <div className="no-print mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={pdfBusy !== null}
                    onClick={async () => {
                      setPdfBusy('id_card');
                      try {
                        await exportStudentIdCardPdf({
                          student: selectedStudent,
                          studentPhotoDataUrl: registrationPhoto,
                          qrDataUrl: idQrDataUrl,
                        });
                      } finally {
                        setPdfBusy(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#145A32] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60"
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    <span>{t(lang, 'exportIdCardPdf')}</span>
                  </button>
                  {canUpdatePhoto && (
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={() => photoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-2 text-xs font-semibold text-[#0B3D2E]"
                    >
                      <Camera className="h-3.5 w-3.5 text-[#C49A45]" />
                      <span>{registrationPhoto ? 'Replace Reg Photo' : 'Upload Reg Photo'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Transcript Exam Rows */}
            <div className="overflow-x-auto rounded-xl border border-[#E7E2D8]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E7E2D8] bg-[#F3F7F4] text-[#4A6355]">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Exam Date</th>
                    <th className="px-3.5 py-2.5 font-semibold">Assessment Type</th>
                    <th className="px-3.5 py-2.5 font-semibold">Juz Tested</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">Score</th>
                    <th className="px-3.5 py-2.5 font-semibold">Grade</th>
                    <th className="px-3.5 py-2.5 font-semibold">Approval</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E2D8] bg-white">
                  {transcript.examRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3.5 py-4 text-center text-[#4A6355]">
                        No exams recorded yet for this student.
                      </td>
                    </tr>
                  ) : (
                    transcript.examRows.map((ex, idx) => (
                      <tr key={`${ex.date}-${idx}`} className="hover:bg-[#FAF8F5]">
                        <td className="px-3.5 py-2.5 font-mono-tabular">{ex.date}</td>
                        <td className="px-3.5 py-2.5 uppercase">{ex.examType.replace('_', ' ')}</td>
                        <td className="px-3.5 py-2.5">{ex.juzTested}</td>
                        <td className="px-3.5 py-2.5 text-right font-mono-tabular font-bold">
                          {ex.score}/{ex.maxScore}
                        </td>
                        <td className="px-3.5 py-2.5 font-semibold text-[#145A32]">{ex.grade}</td>
                        <td className="px-3.5 py-2.5 uppercase text-[#4A6355]">{ex.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="text-xs text-[#4A6355]">{t(lang, 'noRecords')}</p>
        )}

        <PrintSchoolFooter lang={lang} />
      </div>
    </div>
  );
};
