import React, { useEffect, useMemo, useState } from 'react';
import { MarkazCrest, PrintSchoolFooter, PrintSchoolHeader } from './PwaControls.tsx';
import { QrAttendanceScannerModal } from './QrAttendanceScannerModal.tsx';
import { addDoc, collection, doc, setDoc, updateDoc } from 'firebase/firestore';
import QRCode from 'qrcode';
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  BookOpen,
  BookOpenCheck,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Lock,
  MessageSquare,
  Plus,
  Printer,
  QrCode,
  Search,
  ShieldAlert,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { detectThreeDayConsecutiveAbsences } from '../lib/attendanceMonitorService.ts';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { A4PhotoUploadPlaceholder } from './A4PhotoUploadPlaceholder.tsx';
import {
  compressProfileA4PhotoToDataUrl,
  DEFAULT_INSTITUTION_SETTINGS,
  downloadCsvClient,
  getNextSequentialCode,
  logAuditEvent,
  seedOfficialBranchesToFirestore,
} from '../lib/markazDb.ts';
import {
  exportFilteredStudentsListPdf,
  exportStudentAcademicReportPdf,
  exportStudentIdCardPdf,
  exportStudentReportCardPdf,
  exportStudentStatementPdf,
} from '../lib/pdfReports.ts';
import { syncHifzGoalToSql } from '../lib/sqlSync.ts';
import {
  dispatchAutomatedParentAbsenceWhatsApp,
  type WhatsAppAbsenceDispatchResult,
} from '../lib/whatsappService.ts';
import { t } from '../shared/i18n.ts';
import {
  buildHifzProgressTimeline,
  buildSessionQrToken,
  buildStudentFinancialStatement,
  buildStudentTranscriptSummary,
  computeDailyHifzGoalProgress,
  computeExamGrade,
  detectDuplicateStudent,
  detectTimetableConflict,
  filterAttendanceByMonth,
  generateKoodiiDameeFromSelections,
  JUZ_LIST,
  matchesBranchCode,
  OFFICIAL_DAMEE_BARNOOTAA,
  OFFICIAL_SAGANTAA_BARNOOTAA,
  QURAN_SURAHS,
  resolveStudentVisualAssets,
  todayISOEthiopia,
} from '../shared/quranData.ts';
import {
  AttendanceRecord,
  AttendanceSessionRecord,
  AttendanceStatus,
  BranchDepartment,
  ExamRecord,
  Halaqah,
  HifzGoal,
  HifzGrade,
  HifzLog,
  InstitutionSettings,
  Invoice,
  MarkazLanguage,
  Payment,
  StaffMember,
  Student,
  StudentDocument,
  StudentStatus,
  StudyTrack,
  SubjectCourse,
  TimetableSlot,
  UserProfile,
} from '../shared/types.ts';
import { BulkImportModal } from './BulkImportModal.tsx';
import { StudentA4DocumentVault } from './StudentA4DocumentVault.tsx';
import type { NavFocusState } from '../shared/navigationSchema.ts';

/* ============================================================================
 * 1. STUDENTS MODULE
 * ========================================================================== */
interface StudentsModuleProps {
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  halaqahs: Halaqah[];
  branches?: BranchDepartment[];
  hifzLogs: HifzLog[];
  attendance: AttendanceRecord[];
  exams: ExamRecord[];
  invoices: Invoice[];
  payments?: Payment[];
  studentDocuments?: StudentDocument[];
  settings?: InstitutionSettings;
  navFocus?: NavFocusState | null;
}

export const StudentsModule: React.FC<StudentsModuleProps> = ({
  lang,
  user,
  students,
  halaqahs,
  branches = [],
  hifzLogs,
  attendance,
  exams,
  invoices,
  payments = [],
  studentDocuments = [],
  settings = DEFAULT_INSTITUTION_SETTINGS,
  navFocus,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('active');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [showForm, setShowForm] = useState(navFocus?.subMode === 'register');
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [profileTab, setProfileTab] = useState<
    'overview' | 'hifz' | 'attendance' | 'exams' | 'finance' | 'documents'
  >('overview');
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);
  const [exportingFilteredPdf, setExportingFilteredPdf] = useState(false);

  const handleExportAcademicPdf = async (st: Student) => {
    setExportingPdfId(st.id);
    try {
      const visual = resolveStudentVisualAssets(st, studentDocuments);
      const transcript = buildStudentTranscriptSummary(
        st,
        hifzLogs,
        exams,
        attendance,
        settings.cancelledDates
      );
      await exportStudentAcademicReportPdf({
        lang,
        student: st,
        transcript,
        attendance,
        hifzLogs,
        exams,
        studentPhotoDataUrl: visual.portraitDataUrl,
        attachedDocs: visual.allDocs.slice(0, 4),
      });
    } finally {
      setExportingPdfId(null);
    }
  };

  const handleExportIdCardPdf = async (st: Student) => {
    setExportingPdfId(`${st.id}_id`);
    try {
      const visual = resolveStudentVisualAssets(st, studentDocuments);
      const qrDataUrl = await QRCode.toDataURL(`AFQ-STUDENT:${st.code}`, {
        width: 140,
        margin: 1,
      });
      await exportStudentIdCardPdf({
        student: st,
        studentPhotoDataUrl: visual.portraitDataUrl,
        academicYear: st.academicYear || settings.activeAcademicYear,
        qrDataUrl,
        attachedIdDoc: visual.latestByType.id_card || null,
      });
    } finally {
      setExportingPdfId(null);
    }
  };

  const handleExportStatementPdf = async (st: Student) => {
    setExportingPdfId(`${st.id}_stmt`);
    try {
      const visual = resolveStudentVisualAssets(st, studentDocuments);
      const statement = buildStudentFinancialStatement(
        st.id,
        invoices,
        payments,
        todayISOEthiopia()
      );
      await exportStudentStatementPdf({
        student: st,
        statement,
        invoices: invoices.filter((i) => i.studentId === st.id),
        payments: payments.filter((p) => p.studentId === st.id),
        lang,
        studentPhotoDataUrl: visual.portraitDataUrl,
      });
    } finally {
      setExportingPdfId(null);
    }
  };

  // Form states
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('12');
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [nationality, setNationality] = useState('Ethiopian');
  const [address, setAddress] = useState('Chiro, West Hararghe');
  const [halaqahId, setHalaqahId] = useState(halaqahs[0]?.id || '');
  const [selectedPrograms, setSelectedPrograms] = useState<string[]>(['HIFZII QURAANAA']);
  const [juzLevel, setJuzLevel] = useState('1');
  const [academicYear, setAcademicYear] = useState(settings.activeAcademicYear || '2026 / 1447H');
  const [expectedCompletionDate, setExpectedCompletionDate] = useState('');
  const [externalStudentId, setExternalStudentId] = useState('');
  const [selectedBranchCodes, setSelectedBranchCodes] = useState<string[]>(['D01']);
  const [studentPhone, setStudentPhone] = useState('');
  const [levelOrGrade, setLevelOrGrade] = useState('');
  const [semester, setSemester] = useState(settings.activeTerm || 'Semester 1');
  const [renewalDate, setRenewalDate] = useState('');
  const [sponsorshipEligible, setSponsorshipEligible] = useState(false);

  const availableBranchOptions = useMemo(() => {
    const byCode = new Map<string, { code: string; name: string; deliveryMode?: string }>();
    for (const d of OFFICIAL_DAMEE_BARNOOTAA) {
      byCode.set(d.code, { code: d.code, name: d.name, deliveryMode: d.deliveryMode });
    }
    for (const b of branches) {
      const c = b.code.trim().toUpperCase();
      if (c && !byCode.has(c)) {
        byCode.set(c, { code: c, name: b.name, deliveryMode: b.programType });
      }
    }
    return Array.from(byCode.values());
  }, [branches]);

  const computedBranchMeta = useMemo(
    () => generateKoodiiDameeFromSelections(selectedBranchCodes, availableBranchOptions),
    [selectedBranchCodes, availableBranchOptions]
  );

  const toggleStudentBranch = (code: string) => {
    setSelectedBranchCodes((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((c) => c !== code)
          : prev
        : [...prev, code]
    );
  };

  const toggleStudentProgram = (prog: string) => {
    setSelectedPrograms((prev) =>
      prev.includes(prog)
        ? prev.length > 1
          ? prev.filter((p) => p !== prog)
          : prev
        : [...prev, prog]
    );
  };
  const [notes, setNotes] = useState('');
  const [safeguardingNotes, setSafeguardingNotes] = useState('');
  const [medicalNotes, setMedicalNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const canWriteStudents = ['super_admin', 'director', 'registrar'].includes(user.role);
  const canViewSensitiveNotes = [
    'super_admin',
    'director',
    'registrar',
    'muallim',
    'auditor',
  ].includes(user.role);

  const handleStudentPhotoFile = async (file: File) => {
    setPhotoErr(null);
    setPhotoBusy(true);
    try {
      const result = await compressProfileA4PhotoToDataUrl(file);
      setPhotoUrl(result.dataUrl);
    } catch (err) {
      setPhotoErr(err instanceof Error ? err.message : 'Failed to process image');
    } finally {
      setPhotoBusy(false);
    }
  };

  const duplicateMatch = useMemo(() => {
    if (!fullName.trim() || !guardianPhone.trim()) return null;
    return detectDuplicateStudent({ fullName, guardianPhone, dob: '' }, students);
  }, [fullName, guardianPhone, students]);

  const duplicateNameSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of students) {
      const key = s.fullName.trim().toLowerCase();
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [k, count] of counts.entries()) {
      if (count > 1) dups.add(k);
    }
    return dups;
  }, [students]);

  const formNameMatchesExisting = useMemo(() => {
    const key = fullName.trim().toLowerCase();
    return Boolean(key && students.some((s) => s.fullName.trim().toLowerCase() === key));
  }, [fullName, students]);

  useEffect(() => {
    if (
      !navFocus ||
      (navFocus.subItemId !== 'stu_registration' &&
        navFocus.subItemId !== 'stu_list' &&
        navFocus.menuId !== 'menu_students')
    )
      return;
    const mode = navFocus.subMode;
    if (mode === 'register') {
      setShowForm(true);
    } else if (mode === 'list_active' || mode === 'promotion') {
      setShowForm(false);
      setStatusFilter('active');
    } else if (mode === 'withdrawn') {
      setShowForm(false);
      setStatusFilter('withdrawn');
    } else if (mode === 'graduated') {
      setShowForm(false);
      setStatusFilter('graduated');
    } else if (mode === 'alumni') {
      setShowForm(false);
      setStatusFilter('graduated_or_archived');
    } else if (mode === 'profile' || mode === 'documents' || mode === 'id_cards') {
      setShowForm(false);
      setStatusFilter('active');
      const target = students.find((s) => s.status === 'active') || students[0] || null;
      if (target) {
        setSelectedStudent(target);
        setProfileTab(mode === 'documents' ? 'documents' : 'overview');
      }
    }
  }, [navFocus, students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (statusFilter === 'graduated_or_archived') {
        if (s.status !== 'graduated' && s.status !== 'archived') return false;
      } else if (statusFilter !== 'all' && s.status !== statusFilter) {
        return false;
      }
      if (branchFilter !== 'all') {
        if (!matchesBranchCode(s.branchCode, s.branchCodes, branchFilter)) return false;
      }
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.externalStudentId || '').toLowerCase().includes(q) ||
        (s.branchCode || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        s.guardianPhone.toLowerCase().includes(q) ||
        s.guardianName.toLowerCase().includes(q)
      );
    });
  }, [students, search, statusFilter, branchFilter]);

  const handleExportFilteredStudentsPdf = async () => {
    setExportingFilteredPdf(true);
    try {
      const parts: string[] = [];
      parts.push(`Status: ${statusFilter === 'all' ? 'All' : statusFilter}`);
      if (branchFilter !== 'all') parts.push(`Damee: ${branchFilter}`);
      if (search.trim()) parts.push(`Search: "${search.trim()}"`);
      await exportFilteredStudentsListPdf({
        students: filtered,
        filterSummary: parts.join(' · '),
        institutionName:
          lang === 'en' ? settings.institutionNameEn : settings.institutionNameOm,
        preparedBy: user.displayName,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'EXPORT_FILTERED_STUDENTS_PDF',
        entity: 'students',
        entityId: 'filtered_directory',
        summary: `Exported filtered student list PDF (${filtered.length} students; ${parts.join(', ')})`,
      });
    } finally {
      setExportingFilteredPdf(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const code = await getNextSequentialCode('students', 'AFQ');
      const selectedH = halaqahs.find((h) => h.id === halaqahId);
      const now = new Date().toISOString();
      const todayDate = todayISOEthiopia();
      const programText = selectedPrograms.join(', ') || 'HIFZII QURAANAA';
      const docRef = await addDoc(collection(db, 'students'), {
        code,
        fullName: fullName.trim(),
        dob: '',
        age: Number(age) || 10,
        gender,
        guardianIds: [],
        guardianName: guardianName.trim(),
        guardianPhone: guardianPhone.trim(),
        ...(emergencyContact.trim() ? { emergencyContact: emergencyContact.trim() } : {}),
        ...(nationality.trim() ? { nationality: nationality.trim() } : {}),
        address: address.trim(),
        track: 'full_hifz' as StudyTrack,
        currentSurah: programText.slice(0, 80),
        sagantaaBarnootaa: selectedPrograms,
        program: programText,
        juzLevel: Math.min(30, Math.max(0, Number(juzLevel) || 0)),
        halaqahId: selectedH?.id || '',
        halaqahGroup: selectedH?.name || '',
        status: 'active',
        sponsorshipEligible,
        sponsorId: '',
        enrollmentDate: todayDate,
        academicYear: academicYear.trim() || settings.activeAcademicYear,
        ...(expectedCompletionDate ? { expectedCompletionDate } : {}),
        ...(externalStudentId.trim() ? { externalStudentId: externalStudentId.trim() } : {}),
        ...(computedBranchMeta.koodiiDamee
          ? {
              branchCode: computedBranchMeta.koodiiDamee,
              branchCodes: computedBranchMeta.branchCodes,
              branchNames: computedBranchMeta.branchNames,
            }
          : {}),
        ...(studentPhone.trim() ? { phone: studentPhone.trim() } : {}),
        ...(levelOrGrade.trim() ? { levelOrGrade: levelOrGrade.trim() } : {}),
        ...(semester.trim() ? { semester: semester.trim() } : {}),
        ...(renewalDate ? { renewalDate } : {}),
        admissionSource: 'direct_registration',
        notes: notes.trim(),
        ...(safeguardingNotes.trim() ? { safeguardingNotes: safeguardingNotes.trim() } : {}),
        ...(medicalNotes.trim() ? { medicalNotes: medicalNotes.trim() } : {}),
        enrollmentHistory: [
          {
            date: todayDate,
            action: 'enrolled',
            toHalaqah: selectedH?.name || 'Unassigned',
            note: 'Initial registration',
            actorUid: user.uid,
          },
        ],
        ...(photoUrl ? { photoUrl } : {}),
        institutionId: user.institutionId,
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
      });

      await logAuditEvent({
        actorRole: user.role,
        action: 'CREATE_STUDENT',
        entity: 'students',
        entityId: docRef.id,
        summary: `Registered student ${code} (${fullName.trim()}) [${computedBranchMeta.koodiiDamee || 'D01'}]`,
      });

      setShowForm(false);
      setFullName('');
      setGuardianName('');
      setGuardianPhone('');
      setEmergencyContact('');
      setExpectedCompletionDate('');
      setExternalStudentId('');
      setSelectedBranchCodes(['D01']);
      setSelectedPrograms(['HIFZII QURAANAA']);
      setStudentPhone('');
      setLevelOrGrade('');
      setRenewalDate('');
      setNotes('');
      setSafeguardingNotes('');
      setMedicalNotes('');
      setPhotoUrl('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'students');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (student: Student, newStatus: StudentStatus) => {
    try {
      const nextHistory = [
        ...(student.enrollmentHistory || []),
        {
          date: todayISOEthiopia(),
          action: 'status_change' as const,
          note: `Status ${student.status} -> ${newStatus}`,
          actorUid: user.uid,
        },
      ];
      await updateDoc(doc(db, 'students', student.id), {
        status: newStatus,
        enrollmentHistory: nextHistory,
        updatedAt: new Date().toISOString(),
        updatedBy: user.uid,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'UPDATE_STUDENT_STATUS',
        entity: 'students',
        entityId: student.id,
        summary: `Changed ${student.code} status from ${student.status} to ${newStatus}`,
      });
      if (selectedStudent?.id === student.id) {
        setSelectedStudent({ ...student, status: newStatus, enrollmentHistory: nextHistory });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${student.id}`);
    }
  };

  const handleUpdateStudentProfilePhoto = async (
    student: Student,
    file: File | undefined
  ) => {
    if (!file || !canWriteStudents) return;
    try {
      const result = await compressProfileA4PhotoToDataUrl(file);
      const nextPhotoUrl = result.dataUrl;
      await updateDoc(doc(db, 'students', student.id), {
        photoUrl: nextPhotoUrl,
        updatedAt: new Date().toISOString(),
        updatedBy: user.uid,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'UPDATE_STUDENT_REG_PHOTO',
        entity: 'students',
        entityId: student.id,
        summary: `Updated registration profile photo for ${student.code}`,
      });
      if (selectedStudent?.id === student.id) {
        setSelectedStudent({ ...student, photoUrl: nextPhotoUrl });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update registration photo';
      setPhotoErr(msg);
      if (!(err instanceof Error && msg.includes('compress'))) {
        handleFirestoreError(err, OperationType.UPDATE, `students/${student.id}`);
      }
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D6E3DA] bg-white p-4">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#4A6355]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'searchPlaceholder')}
              className="w-full rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] py-2 pr-3 pl-9 text-xs outline-none focus:border-[#145A32]"
            />
          </div>
          <select
            aria-label="Filter by Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 text-xs font-medium outline-none focus:border-[#145A32]"
          >
            <option value="all">{t(lang, 'filterAll')}</option>
            <option value="active">{t(lang, 'status_active')}</option>
            <option value="graduated">{t(lang, 'status_graduated')}</option>
            <option value="suspended">{t(lang, 'status_suspended')}</option>
            <option value="withdrawn">{t(lang, 'status_withdrawn')}</option>
            <option value="archived">{t(lang, 'status_archived')}</option>
          </select>
          <select
            aria-label="Filter by Damee"
            data-testid="students-branch-filter"
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 text-xs font-medium outline-none focus:border-[#145A32]"
          >
            <option value="all">Damee: {t(lang, 'filterAll')}</option>
            {availableBranchOptions.map((b) => (
              <option key={b.code} value={b.code}>
                {b.code} · {b.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canWriteStudents && (
            <button
              type="button"
              onClick={() => setShowBulkImport(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-3.5 py-2 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF] whitespace-nowrap"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>{t(lang, 'bulkImportBtn')}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="export-filtered-students-pdf-btn"
            disabled={exportingFilteredPdf}
            onClick={() => void handleExportFilteredStudentsPdf()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642] disabled:opacity-60 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>
              {exportingFilteredPdf
                ? t(lang, 'loading')
                : `Export Filtered PDF (${filtered.length})`}
            </span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3.5 py-2 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32] whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            <span>{t(lang, 'printReport')}</span>
          </button>

          {canWriteStudents && (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>{t(lang, 'registerStudent')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Registration Drawer/Card */}
      {showForm && canWriteStudents && (
        <form
          onSubmit={handleRegister}
          className="no-print rounded-xl border border-[#C49A45]/60 bg-white p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-[#EAF3ED] pb-3">
            <div className="flex items-center gap-3">
              <MarkazCrest size={42} />
              <div>
                <p className="text-[11px] font-semibold text-[#145A32]">{t(lang, 'brandMain')}</p>
                <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                  {t(lang, 'registerStudent')}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg p-1 text-[#4A6355] hover:bg-[#EAF3ED]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {(duplicateMatch || formNameMatchesExisting) && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                <strong className="mr-1 rounded bg-amber-200 px-1.5 py-0.5 text-[10px] uppercase">
                  {t(lang, 'duplicateNameWarning')}
                </strong>
                {duplicateMatch ? (
                  <>
                    {t(lang, 'duplicateWarning')}{' '}
                    <strong className="font-mono-tabular">{duplicateMatch.code}</strong> —{' '}
                    {duplicateMatch.fullName}
                  </>
                ) : (
                  <>A learner named &ldquo;{fullName.trim()}&rdquo; already exists in the registry.</>
                )}
              </span>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'fullName')} *</label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'age')} *</label>
              <input
                type="number"
                required
                min={3}
                max={90}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'gender')} *</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as 'male' | 'female')}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              >
                <option value="male">{t(lang, 'male')}</option>
                <option value="female">{t(lang, 'female')}</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'guardianName')} *</label>
              <input
                required
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'guardianPhone')} *</label>
              <input
                required
                dir="ltr"
                value={guardianPhone}
                onChange={(e) => setGuardianPhone(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'halaqah')}</label>
              <select
                value={halaqahId}
                onChange={(e) => setHalaqahId(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              >
                <option value="">— Unassigned —</option>
                {halaqahs.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="mb-1 block text-xs font-semibold">
                {t(lang, 'sagantaaBarnootaaLabel')} *
              </label>
              <div className="flex flex-wrap gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] p-2.5">
                {OFFICIAL_SAGANTAA_BARNOOTAA.map((prog) => {
                  const checked = selectedPrograms.includes(prog);
                  return (
                    <button
                      key={prog}
                      type="button"
                      onClick={() => toggleStudentProgram(prog)}
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-bold transition ${
                        checked
                          ? 'border-[#C49A45] bg-[#145A32] text-white'
                          : 'border-[#D6E3DA] bg-white text-[#334E3F] hover:border-[#145A32]'
                      }`}
                    >
                      {prog}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'juzLevel')}</label>
              <input
                type="number"
                min={0}
                max={30}
                value={juzLevel}
                onChange={(e) => setJuzLevel(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Nationality</label>
              <input
                value={nationality}
                onChange={(e) => setNationality(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Emergency Contact</label>
              <input
                dir="ltr"
                placeholder="+251..."
                value={emergencyContact}
                onChange={(e) => setEmergencyContact(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'academicYearLabel')}</label>
              <input
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'expectedCompletionDate')}</label>
              <input
                type="date"
                value={expectedCompletionDate}
                onChange={(e) => setExpectedCompletionDate(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'address')}</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'externalStudentIdLabel')}</label>
              <input
                placeholder="Optional (e.g., D01-001)"
                value={externalStudentId}
                onChange={(e) => setExternalStudentId(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'koodiiDameeAutoLabel')}</label>
              <input
                readOnly
                value={computedBranchMeta.koodiiDamee || '—'}
                className="w-full rounded-lg border border-[#D6E3DA] bg-[#F3F7F4] px-3 py-2 font-mono-tabular text-xs font-bold text-[#145A32] outline-none"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="mb-1 block text-xs font-semibold">
                {t(lang, 'multiBranchLabel')}
              </label>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] p-2.5">
                {availableBranchOptions.map((b) => {
                  const checked = selectedBranchCodes.includes(b.code);
                  return (
                    <label
                      key={b.code}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs transition ${
                        checked
                          ? 'border-[#145A32] bg-[#EAF3ED] font-semibold text-[#0B3D2E]'
                          : 'border-[#D6E3DA] bg-white text-[#334E3F] hover:border-[#145A32]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStudentBranch(b.code)}
                        className="h-4 w-4 accent-[#145A32]"
                      />
                      <span className="font-mono-tabular font-bold text-[#145A32]">{b.code}</span>
                      <span className="truncate">
                        {b.name}
                        {b.deliveryMode ? ` (${b.deliveryMode})` : ''}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Student Phone (Bilbila)</label>
              <input
                dir="ltr"
                placeholder="+251..."
                value={studentPhone}
                onChange={(e) => setStudentPhone(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'levelOrGradeLabel')}</label>
              <input
                placeholder="e.g., Kutaa 1 / Hifz"
                value={levelOrGrade}
                onChange={(e) => setLevelOrGrade(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'semesterLabel')}</label>
              <input
                placeholder="e.g., Semester 1"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'renewalDateLabel')}</label>
              <input
                type="date"
                value={renewalDate}
                onChange={(e) => setRenewalDate(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0B3D2E]">
                <input
                  type="checkbox"
                  checked={sponsorshipEligible}
                  onChange={(e) => setSponsorshipEligible(e.target.checked)}
                  className="h-4 w-4 accent-[#145A32]"
                />
                <span>{t(lang, 'sponsorshipEligible')}</span>
              </label>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'notes')}</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-amber-800">{t(lang, 'safeguardingNotesLabel')}</label>
              <input
                value={safeguardingNotes}
                onChange={(e) => setSafeguardingNotes(e.target.value)}
                placeholder="Role-restricted welfare / guardian note..."
                className="w-full rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-amber-800">{t(lang, 'medicalNotesLabel')}</label>
              <input
                value={medicalNotes}
                onChange={(e) => setMedicalNotes(e.target.value)}
                placeholder="Allergies / medical emergency note..."
                className="w-full rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>

            {/* Student A4 Profile Photo Upload Placeholder */}
            <div className="sm:col-span-2 lg:col-span-4">
              <A4PhotoUploadPlaceholder
                lang={lang}
                title={t(lang, 'studentPhoto')}
                photoUrl={photoUrl}
                error={photoErr}
                busy={photoBusy}
                testId="student-registration-a4-photo"
                onSelectFile={handleStudentPhotoFile}
                onRemove={() => {
                  setPhotoUrl('');
                  setPhotoErr(null);
                }}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-[#D6E3DA] px-4 py-2 text-xs font-semibold text-[#4A6355]"
            >
              {t(lang, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
            >
              {saving ? t(lang, 'loading') : t(lang, 'save')}
            </button>
          </div>
        </form>
      )}

      {/* Student Directory Table (Printable when Profile Modal is closed) */}
      <div
        className={`${
          selectedStudent ? 'no-print' : 'print-container'
        } overflow-hidden rounded-xl border border-[#D6E3DA] bg-white`}
      >
        <div className="p-4 pb-0">
          <PrintSchoolHeader
            lang={lang}
            documentTitle="Student Directory & Academic Registry"
            subtitle={`Filter: ${statusFilter} • Total: ${filtered.length}`}
          />
        </div>
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#4A6355]">{t(lang, 'noRecords')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4] text-[#334E3F]">
                <tr>
                  <th className="px-4 py-3 font-semibold">{t(lang, 'studentCode')}</th>
                  <th className="px-4 py-3 font-semibold">{t(lang, 'fullName')}</th>
                  <th className="px-4 py-3 font-semibold">{t(lang, 'halaqah')}</th>
                  <th className="px-4 py-3 font-semibold">{t(lang, 'currentSurah')}</th>
                  <th className="px-4 py-3 text-right font-semibold">{t(lang, 'juzLevel')}</th>
                  <th className="px-4 py-3 font-semibold">{t(lang, 'guardianPhone')}</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="no-print px-4 py-3 text-right font-semibold">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAF3ED]">
                {filtered.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => setSelectedStudent(s)}
                    className="cursor-pointer transition hover:bg-[#F9FBF9]"
                  >
                    <td className="px-4 py-3 font-mono-tabular font-semibold text-[#145A32]">
                      <div>{s.code}</div>
                      {(s.branchCode || s.externalStudentId) && (
                        <div className="text-[10px] font-normal text-[#4A6355]">
                          {s.branchCode ? `${s.branchCode}` : ''}
                          {s.branchCode && s.externalStudentId ? ' · ' : ''}
                          {s.externalStudentId || ''}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#0E2419]">
                      <div className="flex items-center gap-2.5">
                        {(() => {
                          const portrait = resolveStudentVisualAssets(s, studentDocuments).portraitDataUrl;
                          return portrait ? (
                            <img
                              src={portrait}
                              alt={s.fullName}
                              referrerPolicy="no-referrer"
                              className="h-10 w-7 rounded border border-[#C49A45]/70 object-cover shrink-0 bg-white"
                            />
                          ) : (
                            <MarkazCrest size={28} />
                          );
                        })()}
                        <span>
                          {s.fullName}
                          {s.sponsorshipEligible && (
                            <span className="ml-2 rounded border border-[#C49A45]/50 bg-[#F7F0DF] px-1.5 py-0.5 text-[10px] font-semibold text-[#7A5915]">
                              Sponsorship
                            </span>
                          )}
                          {duplicateNameSet.has(s.fullName.trim().toLowerCase()) && (
                            <span className="ml-2 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                              {t(lang, 'duplicateNameWarning')}
                            </span>
                          )}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#4A6355]">{s.halaqahGroup || '—'}</td>
                    <td className="px-4 py-3 text-[#4A6355]">
                      {s.program || s.sagantaaBarnootaa?.join(', ') || s.currentSurah}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-semibold">
                      {s.juzLevel}/30
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-[#4A6355]" dir="ltr">
                      {s.guardianPhone}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          s.status === 'active'
                            ? 'bg-[#EAF3ED] text-[#145A32]'
                            : s.status === 'graduated'
                            ? 'bg-[#F7F0DF] text-[#7A5915]'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {t(lang, `status_${s.status}`)}
                      </span>
                    </td>
                    <td
                      className="no-print px-4 py-3 text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={exportingPdfId === s.id}
                        onClick={() => void handleExportAcademicPdf(s)}
                        className="inline-flex items-center gap-1 rounded border border-[#145A32]/30 bg-[#EAF3ED] px-2 py-1 text-[11px] font-bold text-[#145A32] hover:bg-[#DCEBE1] disabled:opacity-60"
                      >
                        <FileText className="h-3 w-3" />
                        <span>PDF</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-4 pb-4">
          <PrintSchoolFooter lang={lang} />
        </div>
      </div>

      {/* Student Full Profile Modal */}
      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 print:static print:bg-white print:p-0">
          <div className="print-container max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#D6E3DA] bg-white p-6 print:max-h-none print:overflow-visible">
            <PrintSchoolHeader
              lang={lang}
              documentTitle={t(lang, 'printStudentRecord')}
              subtitle={selectedStudent.code}
            />
            <div className="flex items-start justify-between gap-4 border-b border-[#EAF3ED] pb-4">
              <div className="flex items-center gap-3">
                {(() => {
                  const portrait =
                    selectedStudent.photoUrl ||
                    resolveStudentVisualAssets(selectedStudent, studentDocuments).portraitDataUrl;
                  return portrait ? (
                    <img
                      src={portrait}
                      alt={selectedStudent.fullName}
                      referrerPolicy="no-referrer"
                      className="aspect-[210/297] w-20 rounded-lg border-2 border-[#C49A45] object-cover shrink-0 bg-white"
                    />
                  ) : (
                    <MarkazCrest size={48} />
                  );
                })()}
                <div>
                  <p className="font-mono-tabular text-xs font-bold text-[#145A32]">
                    {selectedStudent.code}
                  </p>
                  <h3 className="font-display text-lg font-bold text-[#0B3D2E]">
                    {selectedStudent.fullName}
                  </h3>
                  <p className="text-xs text-[#4A6355]">
                    {selectedStudent.branchCode || 'D01'} •{' '}
                    {selectedStudent.program ||
                      selectedStudent.sagantaaBarnootaa?.join(', ') ||
                      selectedStudent.currentSurah}{' '}
                    • {selectedStudent.halaqahGroup || 'Unassigned'}
                  </p>
                </div>
              </div>
              <div className="no-print flex flex-wrap items-center gap-2">
                {canWriteStudents && (
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C49A45]/70 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B3D2E] hover:bg-[#FAF8F5]">
                    <Camera className="h-3.5 w-3.5 text-[#C49A45]" />
                    <span>{t(lang, 'updateRegistrationPhoto')}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        void handleUpdateStudentProfilePhoto(selectedStudent, f);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>
                )}
                <button
                  type="button"
                  disabled={exportingPdfId === `${selectedStudent.id}_id`}
                  onClick={() => void handleExportIdCardPdf(selectedStudent)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-3 py-1.5 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF] disabled:opacity-60"
                >
                  <BadgeCheck className="h-3.5 w-3.5" />
                  <span>{t(lang, 'exportIdCardPdf')}</span>
                </button>
                <button
                  type="button"
                  disabled={exportingPdfId === selectedStudent.id}
                  onClick={() => void handleExportAcademicPdf(selectedStudent)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#DCEBE1] disabled:opacity-60"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>{t(lang, 'exportAcademicReportPdf')}</span>
                </button>
                {(invoices.some((i) => i.studentId === selectedStudent.id) ||
                  payments.some((p) => p.studentId === selectedStudent.id)) && (
                  <button
                    type="button"
                    disabled={exportingPdfId === `${selectedStudent.id}_stmt`}
                    onClick={() => void handleExportStatementPdf(selectedStudent)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-1.5 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32] disabled:opacity-60"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>{t(lang, 'studentStatementTitle')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t(lang, 'printReport')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedStudent(null)}
                  className="rounded-lg p-1.5 text-[#4A6355] hover:bg-[#EAF3ED]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="no-print mt-4 flex flex-wrap gap-2 border-b border-[#EAF3ED] pb-3">
              {(['overview', 'hifz', 'attendance', 'exams', 'finance', 'documents'] as const).map((tabKey) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setProfileTab(tabKey)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                    profileTab === tabKey
                      ? 'bg-[#145A32] text-white'
                      : 'bg-[#F3F7F4] text-[#334E3F]'
                  }`}
                >
                  {tabKey === 'documents' ? t(lang, 'a4DocumentVaultTitle') : tabKey}
                </button>
              ))}
            </div>

            <div className="mt-4 text-xs">
              {profileTab === 'overview' && (
                <div className="space-y-4">
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-[#4A6355]">{t(lang, 'guardianName')}</dt>
                      <dd className="font-semibold">{selectedStudent.guardianName}</dd>
                    </div>
                    <div>
                      <dt className="text-[#4A6355]">{t(lang, 'guardianPhone')}</dt>
                      <dd className="font-mono-tabular font-semibold" dir="ltr">
                        {selectedStudent.guardianPhone}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#4A6355]">{t(lang, 'sagantaaBarnootaaLabel')}</dt>
                      <dd className="font-semibold">
                        {selectedStudent.program ||
                          selectedStudent.sagantaaBarnootaa?.join(', ') ||
                          selectedStudent.currentSurah}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#4A6355]">{t(lang, 'juzLevel')}</dt>
                      <dd className="font-mono-tabular font-semibold">{selectedStudent.juzLevel} / 30</dd>
                    </div>
                    <div>
                      <dt className="text-[#4A6355]">Nationality / Emergency</dt>
                      <dd className="font-semibold">
                        {selectedStudent.nationality || 'Ethiopian'}
                        {selectedStudent.emergencyContact ? ` · ${selectedStudent.emergencyContact}` : ''}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#4A6355]">Academic Year / Target</dt>
                      <dd className="font-mono-tabular font-semibold">
                        {selectedStudent.academicYear || settings.activeAcademicYear}
                        {selectedStudent.expectedCompletionDate ? ` · Target ${selectedStudent.expectedCompletionDate}` : ''}
                      </dd>
                    </div>
                    {(selectedStudent.branchCode || selectedStudent.branchCodes?.length || selectedStudent.externalStudentId || selectedStudent.levelOrGrade || selectedStudent.semester) && (
                      <>
                        <div>
                          <dt className="text-[#4A6355]">{t(lang, 'branchCodeLabel')} / {t(lang, 'externalStudentIdLabel')}</dt>
                          <dd className="font-mono-tabular font-semibold">
                            {selectedStudent.branchCodes?.join(', ') || selectedStudent.branchCode || '—'} · {selectedStudent.externalStudentId || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-[#4A6355]">{t(lang, 'levelOrGradeLabel')} / {t(lang, 'semesterLabel')}</dt>
                          <dd className="font-semibold">
                            {selectedStudent.levelOrGrade || '—'} · {selectedStudent.semester || '—'}
                            {selectedStudent.renewalDate ? ` (Renewal: ${selectedStudent.renewalDate})` : ''}
                          </dd>
                        </div>
                      </>
                    )}
                    <div className="sm:col-span-2">
                      <dt className="text-[#4A6355]">{t(lang, 'notes')}</dt>
                      <dd className="mt-0.5 rounded-lg bg-[#F9FBF9] p-2.5 text-[#0E2419]">
                        {selectedStudent.notes || '—'}
                      </dd>
                    </div>
                    {canViewSensitiveNotes && (selectedStudent.safeguardingNotes || selectedStudent.medicalNotes) && (
                      <div className="sm:col-span-2 grid gap-2 rounded-lg border border-amber-200 bg-amber-50/50 p-3 sm:grid-cols-2">
                        <div>
                          <dt className="flex items-center gap-1 font-bold text-amber-900">
                            <ShieldAlert className="h-3.5 w-3.5" />
                            <span>{t(lang, 'safeguardingNotesLabel')}</span>
                          </dt>
                          <dd className="mt-0.5 text-amber-950">
                            {selectedStudent.safeguardingNotes || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-bold text-amber-900">{t(lang, 'medicalNotesLabel')}</dt>
                          <dd className="mt-0.5 text-amber-950">
                            {selectedStudent.medicalNotes || '—'}
                          </dd>
                        </div>
                      </div>
                    )}
                    {selectedStudent.enrollmentHistory && selectedStudent.enrollmentHistory.length > 0 && (
                      <div className="sm:col-span-2 space-y-1.5 border-t border-[#EAF3ED] pt-3">
                        <dt className="font-bold text-[#0B3D2E]">Enrollment & Transfer Timeline</dt>
                        <dd className="space-y-1">
                          {selectedStudent.enrollmentHistory.slice().reverse().map((ev, idx) => (
                            <div
                              key={`${ev.date}-${idx}`}
                              className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#EAF3ED] bg-[#F9FBF9] px-2.5 py-1.5 text-[11px]"
                            >
                              <span className="font-semibold capitalize text-[#145A32]">
                                {ev.action.replace('_', ' ')}
                                {ev.fromHalaqah ? ` (${ev.fromHalaqah} -> ${ev.toHalaqah || ''})` : ev.toHalaqah ? ` (${ev.toHalaqah})` : ''}
                              </span>
                              <span className="text-[#4A6355]">{ev.note || ''}</span>
                              <span className="font-mono-tabular text-[#4A6355]">{ev.date}</span>
                            </div>
                          ))}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {canWriteStudents && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#EAF3ED] pt-3">
                      <span className="font-semibold text-[#4A6355]">Lifecycle Status:</span>
                      {(['active', 'suspended', 'withdrawn', 'graduated', 'archived'] as StudentStatus[]).map(
                        (st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => handleStatusChange(selectedStudent, st)}
                            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                              selectedStudent.status === st
                                ? 'border-[#145A32] bg-[#145A32] text-white'
                                : 'border-[#D6E3DA] bg-white text-[#334E3F]'
                            }`}
                          >
                            {t(lang, `status_${st}`)}
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}

              {profileTab === 'hifz' && (
                <div className="space-y-2">
                  {hifzLogs
                    .filter((l) => l.studentId === selectedStudent.id)
                    .map((l) => (
                      <div key={l.id} className="flex justify-between rounded-lg border border-[#EAF3ED] p-3">
                        <div>
                          <p className="font-semibold">{l.sabaqRange} ({l.currentSurah})</p>
                          <p className="text-[#4A6355]">
                            Sabqi: {l.sabqiJuz} • Manzil: {l.manzilJuz}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="font-bold text-[#145A32]">{l.grade}</span>
                          <p className="font-mono-tabular text-[11px] text-[#4A6355]">{l.date}</p>
                        </div>
                      </div>
                    ))}
                </div>
              )}

              {profileTab === 'attendance' && (
                <div className="space-y-2">
                  {attendance
                    .filter((a) => a.targetId === selectedStudent.id)
                    .map((a) => (
                      <div key={a.id} className="flex justify-between rounded-lg border border-[#EAF3ED] p-2.5">
                        <span className="font-mono-tabular">{a.date} ({a.session})</span>
                        <span className="font-semibold">{a.status}</span>
                      </div>
                    ))}
                </div>
              )}

              {profileTab === 'exams' && (
                <div className="space-y-2">
                  {exams
                    .filter((ex) => ex.studentId === selectedStudent.id)
                    .map((ex) => (
                      <div key={ex.id} className="flex justify-between rounded-lg border border-[#EAF3ED] p-2.5">
                        <div>
                          <p className="font-semibold">{ex.examType} — Juz {ex.juzTested}</p>
                          <p className="text-[#4A6355]">{ex.approvalStatus}</p>
                        </div>
                        <span className="font-mono-tabular font-bold text-[#145A32]">
                          {ex.totalScore}/100 ({ex.grade})
                        </span>
                      </div>
                    ))}
                </div>
              )}

              {profileTab === 'finance' && (
                <div className="space-y-2">
                  {invoices
                    .filter((inv) => inv.studentId === selectedStudent.id)
                    .map((inv) => (
                      <div key={inv.id} className="flex justify-between rounded-lg border border-[#EAF3ED] p-2.5">
                        <div>
                          <p className="font-mono-tabular font-semibold">{inv.invoiceNo}</p>
                          <p className="text-[#4A6355]">{inv.period}</p>
                        </div>
                        <div className="text-right font-mono-tabular">
                          <p className="font-bold">{inv.amountPaid} / {inv.amountDue} ETB</p>
                          <p className="text-[11px] uppercase text-[#4A6355]">{inv.status}</p>
                        </div>
                      </div>
                    ))}
                </div>
              )}

              {profileTab === 'documents' && (
                <StudentA4DocumentVault
                  lang={lang}
                  user={user}
                  students={students}
                  hifzLogs={hifzLogs}
                  exams={exams}
                  attendance={attendance}
                  studentDocuments={studentDocuments}
                  lockedStudentId={selectedStudent.id}
                />
              )}
            </div>
            <PrintSchoolFooter lang={lang} />
          </div>
        </div>
      )}

      {showBulkImport && (
        <BulkImportModal
          lang={lang}
          user={user}
          defaultEntity="students"
          students={students}
          halaqahs={halaqahs}
          branches={branches}
          defaultAcademicYear={settings.activeAcademicYear}
          onClose={() => setShowBulkImport(false)}
        />
      )}
    </div>
  );
};

/* ============================================================================
 * 2. HALAQAHS & SCHEDULING MODULE
 * ========================================================================== */
export const HalaqahsModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  halaqahs: Halaqah[];
  students: Student[];
  staff: StaffMember[];
  branches?: BranchDepartment[];
  subjects?: SubjectCourse[];
  settings?: InstitutionSettings;
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  user,
  halaqahs,
  students,
  staff,
  branches = [],
  subjects = [],
  settings = DEFAULT_INSTITUTION_SETTINGS,
  navFocus,
}) => {
  const [academicsSection, setAcademicsSection] = useState<'halaqahs' | 'branches' | 'subjects'>('halaqahs');
  const [bulkEntity, setBulkEntity] = useState<'branches' | 'subjects' | null>(null);

  // Branch (Dameelee) form state
  const [branchCodeInput, setBranchCodeInput] = useState('');
  const [branchNameInput, setBranchNameInput] = useState('');
  const [branchProgramType, setBranchProgramType] = useState('Full Hifz');
  const [branchSemesterYear, setBranchSemesterYear] = useState(
    `${settings.activeAcademicYear} · ${settings.activeTerm || 'Semester 1'}`
  );
  const [branchStudentLimit, setBranchStudentLimit] = useState('150');
  const [branchTeacherLimit, setBranchTeacherLimit] = useState('12');
  const [branchNotes, setBranchNotes] = useState('');

  // Subject (Barnoota) form state
  const [subjCodeInput, setSubjCodeInput] = useState('');
  const [subjBranchCode, setSubjBranchCode] = useState(branches[0]?.code || 'D01');
  const [subjNameInput, setSubjNameInput] = useState('');
  const [subjSemester, setSubjSemester] = useState(settings.activeTerm || 'Semester 1');
  const [subjHoursPerWeek, setSubjHoursPerWeek] = useState('10');
  const [subjTeacherId, setSubjTeacherId] = useState('');
  const [subjAssessmentType, setSubjAssessmentType] = useState('Qormaata Afaanii & Barreeffamaa');
  const [subjScoreWeight, setSubjScoreWeight] = useState('100');
  const [subjGoal, setSubjGoal] = useState('');
  const [subjNotes, setSubjNotes] = useState('');

  const [name, setName] = useState('');
  const [level, setLevel] = useState('Hifz Intensive');
  const [track, setTrack] = useState<StudyTrack>('full_hifz');
  const [subject, setSubject] = useState("Qur'an Hifz & Tajweed");
  const [academicYear, setAcademicYear] = useState(settings.activeAcademicYear);
  const [term, setTerm] = useState(settings.activeTerm || 'Term 1');
  const [muallimId, setMuallimId] = useState('');
  const [schedule, setSchedule] = useState('Sabtii – Kamisa (06:00 – 08:30)');
  const [shift, setShift] = useState<'morning' | 'afternoon' | 'evening' | 'weekend'>('morning');
  const [classroom, setClassroom] = useState('Hall A');
  const [capacity, setCapacity] = useState('25');

  // Timetable Slot Builder (new Halaqah)
  const [draftSlots, setDraftSlots] = useState<TimetableSlot[]>([]);
  const [slotDay, setSlotDay] = useState<TimetableSlot['dayOfWeek']>('Sat');
  const [slotStart, setSlotStart] = useState('06:00');
  const [slotEnd, setSlotEnd] = useState('08:30');
  const [slotSubject, setSlotSubject] = useState("Qur'an Hifz");
  const [slotClassroom, setSlotClassroom] = useState('');
  const [conflictOverride, setConflictOverride] = useState(false);

  // Add slot to existing Halaqah
  const [slotTargetHalaqahId, setSlotTargetHalaqahId] = useState('');
  const [existingSlotDay, setExistingSlotDay] = useState<TimetableSlot['dayOfWeek']>('Sun');
  const [existingSlotStart, setExistingSlotStart] = useState('08:30');
  const [existingSlotEnd, setExistingSlotEnd] = useState('10:00');
  const [existingSlotSubject, setExistingSlotSubject] = useState('Tajweed');
  const [existingSlotClassroom, setExistingSlotClassroom] = useState('');
  const [existingOverride, setExistingOverride] = useState(false);

  const [transferStudentId, setTransferStudentId] = useState('');
  const [transferTargetId, setTransferTargetId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const canManage = ['super_admin', 'director', 'registrar'].includes(user.role);
  const canManageSubjects = ['super_admin', 'director', 'registrar', 'examiner'].includes(user.role);
  const canOverrideConflict = ['super_admin', 'director'].includes(user.role);

  useEffect(() => {
    if (!navFocus || navFocus.menuId !== 'menu_academics') return;
    if (navFocus.subMode === 'department' || navFocus.subMode === 'grade_section') {
      setAcademicsSection('branches');
    } else if (navFocus.subMode === 'subjects' || navFocus.subMode === 'curriculum') {
      setAcademicsSection('subjects');
    } else if (navFocus.subMode === 'halaqah' || navFocus.subMode === 'timetable') {
      setAcademicsSection('halaqahs');
    }
  }, [navFocus]);

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setErrMsg(null);
    const code = branchCodeInput.trim();
    const bName = branchNameInput.trim();
    if (!code || !bName) return;
    try {
      const now = new Date().toISOString();
      const ref = await addDoc(collection(db, 'branches'), {
        code,
        name: bName,
        programType: branchProgramType.trim() || 'Full Hifz',
        semesterOrYear: branchSemesterYear.trim() || settings.activeAcademicYear,
        studentLimit: Math.max(1, Number(branchStudentLimit) || 100),
        teacherLimit: Math.max(1, Number(branchTeacherLimit) || 10),
        status: 'active',
        ...(branchNotes.trim() ? { notes: branchNotes.trim() } : {}),
        createdAt: now,
        updatedAt: now,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'CREATE_BRANCH',
        entity: 'branches',
        entityId: ref.id,
        summary: `Created branch ${code} (${bName})`,
      });
      setBranchCodeInput('');
      setBranchNameInput('');
      setBranchNotes('');
      setMsg(`Branch ${code} — ${bName} saved.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'branches');
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageSubjects) return;
    setErrMsg(null);
    const sCode = subjCodeInput.trim();
    const sName = subjNameInput.trim();
    if (!sCode || !sName) return;
    const teacher = staff.find((st) => st.id === subjTeacherId || st.staffCode === subjTeacherId);
    try {
      const now = new Date().toISOString();
      const ref = await addDoc(collection(db, 'subjects'), {
        subjectCode: sCode,
        branchCode: subjBranchCode.trim() || 'ALL',
        name: sName,
        semester: subjSemester.trim() || 'Semester 1',
        hoursPerWeek: Math.max(0, Number(subjHoursPerWeek) || 4),
        ...(teacher ? { teacherId: teacher.staffCode || teacher.id, teacherName: teacher.fullName } : {}),
        assessmentType: subjAssessmentType.trim() || 'Oral & Written',
        scoreWeightPct: Math.min(100, Math.max(0, Number(subjScoreWeight) || 100)),
        ...(subjGoal.trim() ? { goal: subjGoal.trim() } : {}),
        ...(subjNotes.trim() ? { notes: subjNotes.trim() } : {}),
        createdAt: now,
        updatedAt: now,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'CREATE_SUBJECT',
        entity: 'subjects',
        entityId: ref.id,
        summary: `Created subject ${sCode} (${sName})`,
      });
      setSubjCodeInput('');
      setSubjNameInput('');
      setSubjGoal('');
      setSubjNotes('');
      setMsg(`Subject ${sCode} — ${sName} saved.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'subjects');
    }
  };

  const chosenStaffForCreate = staff.find((st) => st.id === muallimId);
  const createCandidateConflict = useMemo(
    () =>
      detectTimetableConflict(
        {
          halaqahId: '__new__',
          muallimName: chosenStaffForCreate?.fullName || user.displayName,
          classroom: slotClassroom.trim() || classroom.trim(),
          dayOfWeek: slotDay,
          startTime: slotStart,
          endTime: slotEnd,
        },
        halaqahs
      ),
    [chosenStaffForCreate, user.displayName, slotClassroom, classroom, slotDay, slotStart, slotEnd, halaqahs]
  );

  const existingTargetHalaqah = halaqahs.find((h) => h.id === slotTargetHalaqahId);
  const existingCandidateConflict = useMemo(() => {
    if (!existingTargetHalaqah) return null;
    return detectTimetableConflict(
      {
        halaqahId: existingTargetHalaqah.id,
        muallimName: existingTargetHalaqah.muallimName,
        classroom: existingSlotClassroom.trim() || existingTargetHalaqah.classroom,
        dayOfWeek: existingSlotDay,
        startTime: existingSlotStart,
        endTime: existingSlotEnd,
      },
      halaqahs
    );
  }, [
    existingTargetHalaqah,
    existingSlotClassroom,
    existingSlotDay,
    existingSlotStart,
    existingSlotEnd,
    halaqahs,
  ]);

  const handleAddDraftSlot = () => {
    setErrMsg(null);
    if (createCandidateConflict && !(canOverrideConflict && conflictOverride)) {
      setErrMsg(
        `${t(lang, 'conflictDetected')}: ${createCandidateConflict.conflictingHalaqahName} (${createCandidateConflict.dayOfWeek} ${createCandidateConflict.timeRange})`
      );
      return;
    }
    const slot: TimetableSlot = {
      id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dayOfWeek: slotDay,
      startTime: slotStart,
      endTime: slotEnd,
      subject: slotSubject.trim() || subject.trim() || level.trim(),
      classroom: slotClassroom.trim() || classroom.trim(),
    };
    setDraftSlots((prev) => [...prev, slot]);
    setConflictOverride(false);
  };

  const handleCreateHalaqah = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    const chosenStaff = staff.find((st) => st.id === muallimId);
    const now = new Date().toISOString();
    try {
      const ref = await addDoc(collection(db, 'halaqahs'), {
        name: name.trim(),
        level: level.trim(),
        track,
        ...(subject.trim() ? { subject: subject.trim() } : {}),
        academicYear: academicYear.trim() || settings.activeAcademicYear,
        term: term.trim() || settings.activeTerm || 'Term 1',
        muallimId: chosenStaff?.id || user.uid,
        muallimName: chosenStaff?.fullName || user.displayName,
        schedule: schedule.trim(),
        shift,
        classroom: classroom.trim(),
        capacity: Math.max(1, Number(capacity) || 20),
        timetableSlots: draftSlots,
        active: true,
        createdAt: now,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'CREATE_HALAQAH',
        entity: 'halaqahs',
        entityId: ref.id,
        summary: `Created Halaqah ${name.trim()} (${draftSlots.length} timetable slots)`,
      });
      setName('');
      setDraftSlots([]);
      setMsg('Halaqah group saved.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'halaqahs');
    }
  };

  const handleAddSlotToExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg(null);
    if (!existingTargetHalaqah) return;
    if (existingCandidateConflict && !(canOverrideConflict && existingOverride)) {
      setErrMsg(
        `${t(lang, 'conflictDetected')}: ${existingCandidateConflict.conflictingHalaqahName} (${existingCandidateConflict.dayOfWeek} ${existingCandidateConflict.timeRange})`
      );
      return;
    }
    const newSlot: TimetableSlot = {
      id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dayOfWeek: existingSlotDay,
      startTime: existingSlotStart,
      endTime: existingSlotEnd,
      subject: existingSlotSubject.trim() || existingTargetHalaqah.subject || existingTargetHalaqah.level,
      classroom: existingSlotClassroom.trim() || existingTargetHalaqah.classroom,
    };
    try {
      await updateDoc(doc(db, 'halaqahs', existingTargetHalaqah.id), {
        timetableSlots: [...(existingTargetHalaqah.timetableSlots || []), newSlot],
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'ADD_TIMETABLE_SLOT',
        entity: 'halaqahs',
        entityId: existingTargetHalaqah.id,
        summary: `Added ${newSlot.dayOfWeek} ${newSlot.startTime}-${newSlot.endTime} slot to ${existingTargetHalaqah.name}`,
      });
      setExistingOverride(false);
      setMsg(`Timetable slot added to ${existingTargetHalaqah.name}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `halaqahs/${existingTargetHalaqah.id}`);
    }
  };

  const handleRemoveSlot = async (halaqah: Halaqah, slotId: string) => {
    if (!canManage) return;
    const nextSlots = (halaqah.timetableSlots || []).filter((s) => s.id !== slotId);
    try {
      await updateDoc(doc(db, 'halaqahs', halaqah.id), {
        timetableSlots: nextSlots,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'REMOVE_TIMETABLE_SLOT',
        entity: 'halaqahs',
        entityId: halaqah.id,
        summary: `Removed timetable slot from ${halaqah.name}`,
      });
      setMsg(`Removed timetable slot from ${halaqah.name}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `halaqahs/${halaqah.id}`);
    }
  };

  const handleTransferStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const st = students.find((s) => s.id === transferStudentId);
    const target = halaqahs.find((h) => h.id === transferTargetId);
    if (!st || !target) return;
    const now = new Date().toISOString();
    const historyEntry = {
      date: todayISOEthiopia(),
      action: 'transferred' as const,
      fromHalaqah: st.halaqahGroup || 'Unassigned',
      toHalaqah: target.name,
      note: 'Halaqah transfer',
      actorUid: user.uid,
    };
    try {
      await updateDoc(doc(db, 'students', st.id), {
        halaqahId: target.id,
        halaqahGroup: target.name,
        enrollmentHistory: [...(st.enrollmentHistory || []), historyEntry],
        updatedAt: now,
        updatedBy: user.uid,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'TRANSFER_HALAQAH',
        entity: 'students',
        entityId: st.id,
        summary: `Moved ${st.code} to ${target.name}`,
      });
      setMsg(`Transferred ${st.fullName} to ${target.name}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${st.id}`);
    }
  };

  const weeklyTimetableRows = useMemo(() => {
    const dayOrder: Record<string, number> = {
      Sat: 1,
      Sun: 2,
      Mon: 3,
      Tue: 4,
      Wed: 5,
      Thu: 6,
      Fri: 7,
    };
    const rows: Array<{
      halaqah: Halaqah;
      slot: TimetableSlot;
    }> = [];
    for (const h of halaqahs) {
      for (const s of h.timetableSlots || []) {
        rows.push({ halaqah: h, slot: s });
      }
    }
    return rows.sort((a, b) => {
      const d = (dayOrder[a.slot.dayOfWeek] || 9) - (dayOrder[b.slot.dayOfWeek] || 9);
      if (d !== 0) return d;
      return a.slot.startTime.localeCompare(b.slot.startTime);
    });
  }, [halaqahs]);

  return (
    <div className="space-y-6">
      {/* Sub-Section Switcher: Halaqahs | Dameelee (Branches) | Barnoota (Subjects) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D6E3DA] bg-white p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAcademicsSection('halaqahs')}
            className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
              academicsSection === 'halaqahs'
                ? 'bg-[#145A32] text-white'
                : 'bg-[#F3F7F4] text-[#334E3F] hover:bg-[#EAF3ED]'
            }`}
          >
            {t(lang, 'nav_halaqahs')} ({halaqahs.length})
          </button>
          <button
            type="button"
            onClick={() => setAcademicsSection('branches')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
              academicsSection === 'branches'
                ? 'bg-[#145A32] text-white'
                : 'bg-[#F3F7F4] text-[#334E3F] hover:bg-[#EAF3ED]'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>{t(lang, 'branchesRegistryTitle')} ({branches.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setAcademicsSection('subjects')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition ${
              academicsSection === 'subjects'
                ? 'bg-[#145A32] text-white'
                : 'bg-[#F3F7F4] text-[#334E3F] hover:bg-[#EAF3ED]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>{t(lang, 'subjectsRegistryTitle')} ({subjects.length})</span>
          </button>
        </div>
        {academicsSection !== 'halaqahs' &&
          ((academicsSection === 'branches' && canManage) ||
            (academicsSection === 'subjects' && canManageSubjects)) && (
            <div className="flex flex-wrap items-center gap-2">
              {academicsSection === 'branches' && canManage && (
                <button
                  type="button"
                  onClick={async () => {
                    const count = await seedOfficialBranchesToFirestore(branches, user.uid);
                    setMsg(
                      count > 0
                        ? `Synced ${count} official Damee Barnootaa (D01–D06) to Firestore.`
                        : 'All 6 official Damee Barnootaa (D01–D06) are already synced.'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#DCECE2]"
                >
                  <Building2 className="h-3.5 w-3.5" />
                  <span>Sync 6 Official Dameelee (D01–D06)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setBulkEntity(academicsSection === 'branches' ? 'branches' : 'subjects')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-3 py-1.5 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>{t(lang, 'bulkImport')}</span>
              </button>
            </div>
          )}
      </div>

      {navFocus && navFocus.menuId === 'menu_academics' && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#C49A45]/50 bg-[#FBF8EE] px-4 py-2.5 text-xs text-[#7A5915]">
          <span className="font-bold">
            {settings.activeAcademicYear} · {settings.activeTerm || 'Term 1'} · {halaqahs.length} Halaqahs · {branches.length} Branches · {subjects.length} Subjects
          </span>
          <span className="font-mono-tabular text-[11px]">
            Tracks: Full Hifz / Part-Time Hifz / Nazirah & Tajweed / Islamic Studies
          </span>
        </div>
      )}
      {msg && (
        <div className="no-print rounded-xl border border-[#145A32]/30 bg-[#EAF3ED] px-4 py-2.5 text-xs font-medium text-[#0B3D2E]">
          {msg}
        </div>
      )}
      {errMsg && (
        <div className="no-print flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errMsg}</span>
        </div>
      )}

      {/* BRANCHES / DAMEELEE SECTION */}
      {academicsSection === 'branches' && (
        <div className="space-y-5">
          {canManage && (
            <form
              onSubmit={handleCreateBranch}
              className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#145A32]" />
                <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                  {t(lang, 'branchesRegistryTitle')}
                </h3>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <input
                  required
                  placeholder={`${t(lang, 'branchCodeLabel')} * (e.g., D01)`}
                  value={branchCodeInput}
                  onChange={(e) => setBranchCodeInput(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
                />
                <input
                  required
                  placeholder={`${t(lang, 'branchNameLabel')} *`}
                  value={branchNameInput}
                  onChange={(e) => setBranchNameInput(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                />
                <input
                  placeholder={t(lang, 'programTypeLabel')}
                  value={branchProgramType}
                  onChange={(e) => setBranchProgramType(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                />
                <input
                  placeholder="Semester / Waggaa"
                  value={branchSemesterYear}
                  onChange={(e) => setBranchSemesterYear(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  placeholder={t(lang, 'studentLimitLabel')}
                  value={branchStudentLimit}
                  onChange={(e) => setBranchStudentLimit(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
                />
                <input
                  type="number"
                  min={1}
                  placeholder={t(lang, 'teacherLimitLabel')}
                  value={branchTeacherLimit}
                  onChange={(e) => setBranchTeacherLimit(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
                />
                <input
                  placeholder={`${t(lang, 'notes')} (Yaada)`}
                  value={branchNotes}
                  onChange={(e) => setBranchNotes(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-2"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                {t(lang, 'save')}
              </button>
            </form>
          )}

          <div className="overflow-hidden rounded-xl border border-[#D6E3DA] bg-white">
            {branches.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#4A6355]">{t(lang, 'noRecords')}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">{t(lang, 'branchCodeLabel')}</th>
                      <th className="px-4 py-3 font-semibold">{t(lang, 'branchNameLabel')}</th>
                      <th className="px-4 py-3 font-semibold">{t(lang, 'programTypeLabel')}</th>
                      <th className="px-4 py-3 font-semibold">Semester/Waggaa</th>
                      <th className="px-4 py-3 text-right font-semibold">{t(lang, 'studentLimitLabel')}</th>
                      <th className="px-4 py-3 text-right font-semibold">{t(lang, 'teacherLimitLabel')}</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAF3ED]">
                    {branches.map((b) => {
                      const stuCount = students.filter(
                        (s) => s.status === 'active' && matchesBranchCode(s.branchCode, s.branchCodes, b.code)
                      ).length;
                      const staffCount = staff.filter(
                        (st) => st.employmentStatus === 'active' && matchesBranchCode(st.branchCode, st.branchCodes, b.code)
                      ).length;
                      return (
                        <tr key={b.id}>
                          <td className="px-4 py-3 font-mono-tabular font-bold text-[#145A32]">
                            {b.code}
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#0B3D2E]">
                            <div>{b.name}</div>
                            {b.notes && <div className="text-[11px] font-normal text-[#4A6355]">{b.notes}</div>}
                          </td>
                          <td className="px-4 py-3">{b.programType}</td>
                          <td className="px-4 py-3 text-[#4A6355]">{b.semesterOrYear}</td>
                          <td className="px-4 py-3 text-right font-mono-tabular font-semibold">
                            {stuCount} / {b.studentLimit}
                          </td>
                          <td className="px-4 py-3 text-right font-mono-tabular font-semibold">
                            {staffCount} / {b.teacherLimit}
                          </td>
                          <td className="px-4 py-3 uppercase text-[#145A32] font-semibold">
                            {b.status}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBJECTS / BARNOOTA SECTION */}
      {academicsSection === 'subjects' && (
        <div className="space-y-5">
          {canManageSubjects && (
            <form
              onSubmit={handleCreateSubject}
              className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-[#145A32]" />
                <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                  {t(lang, 'subjectsRegistryTitle')}
                </h3>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <input
                  required
                  placeholder={`${t(lang, 'subjectCodeLabel')} * (e.g., BRN-001)`}
                  value={subjCodeInput}
                  onChange={(e) => setSubjCodeInput(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
                />
                <input
                  list="alfurqaan-subject-branches"
                  placeholder={t(lang, 'branchCodeLabel')}
                  value={subjBranchCode}
                  onChange={(e) => setSubjBranchCode(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
                />
                <datalist id="alfurqaan-subject-branches">
                  {branches.map((b) => (
                    <option key={b.id} value={b.code}>
                      {b.name}
                    </option>
                  ))}
                </datalist>
                <input
                  required
                  placeholder={`${t(lang, 'subjectNameLabel')} *`}
                  value={subjNameInput}
                  onChange={(e) => setSubjNameInput(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                />
                <input
                  placeholder={t(lang, 'semesterLabel')}
                  value={subjSemester}
                  onChange={(e) => setSubjSemester(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  placeholder={t(lang, 'hoursPerWeekLabel')}
                  value={subjHoursPerWeek}
                  onChange={(e) => setSubjHoursPerWeek(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
                />
                <select
                  value={subjTeacherId}
                  onChange={(e) => setSubjTeacherId(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                >
                  <option value="">Barsiisaa ID (Optional)...</option>
                  {staff.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.staffCode} — {st.fullName}
                    </option>
                  ))}
                </select>
                <input
                  placeholder={t(lang, 'assessmentTypeLabel')}
                  value={subjAssessmentType}
                  onChange={(e) => setSubjAssessmentType(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder={t(lang, 'scoreWeightLabel')}
                  value={subjScoreWeight}
                  onChange={(e) => setSubjScoreWeight(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
                />
                <input
                  placeholder={t(lang, 'courseGoalLabel')}
                  value={subjGoal}
                  onChange={(e) => setSubjGoal(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-2"
                />
                <input
                  placeholder={`${t(lang, 'notes')} (Yaada)`}
                  value={subjNotes}
                  onChange={(e) => setSubjNotes(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-2"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                {t(lang, 'save')}
              </button>
            </form>
          )}

          <div className="overflow-hidden rounded-xl border border-[#D6E3DA] bg-white">
            {subjects.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#4A6355]">{t(lang, 'noRecords')}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">{t(lang, 'subjectCodeLabel')}</th>
                      <th className="px-4 py-3 font-semibold">{t(lang, 'branchCodeLabel')}</th>
                      <th className="px-4 py-3 font-semibold">{t(lang, 'subjectNameLabel')}</th>
                      <th className="px-4 py-3 font-semibold">{t(lang, 'semesterLabel')}</th>
                      <th className="px-4 py-3 text-right font-semibold">{t(lang, 'hoursPerWeekLabel')}</th>
                      <th className="px-4 py-3 font-semibold">{t(lang, 'assessmentTypeLabel')}</th>
                      <th className="px-4 py-3 text-right font-semibold">{t(lang, 'scoreWeightLabel')}</th>
                      <th className="px-4 py-3 font-semibold">{t(lang, 'courseGoalLabel')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAF3ED]">
                    {subjects.map((sub) => (
                      <tr key={sub.id}>
                        <td className="px-4 py-3 font-mono-tabular font-bold text-[#145A32]">
                          {sub.subjectCode}
                        </td>
                        <td className="px-4 py-3 font-mono-tabular">{sub.branchCode}</td>
                        <td className="px-4 py-3 font-semibold text-[#0B3D2E]">
                          <div>{sub.name}</div>
                          {sub.teacherName && (
                            <div className="text-[11px] font-normal text-[#4A6355]">
                              {sub.teacherId ? `${sub.teacherId} · ` : ''}{sub.teacherName}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">{sub.semester}</td>
                        <td className="px-4 py-3 text-right font-mono-tabular">{sub.hoursPerWeek}</td>
                        <td className="px-4 py-3 text-[#4A6355]">{sub.assessmentType}</td>
                        <td className="px-4 py-3 text-right font-mono-tabular font-bold text-[#145A32]">
                          {sub.scoreWeightPct}%
                        </td>
                        <td className="px-4 py-3 text-[#4A6355]">{sub.goal || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {academicsSection === 'halaqahs' && canManage && (
        <div className="no-print grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleCreateHalaqah}
            className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3"
          >
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              Create Halaqah Group
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                placeholder="Halaqah Name *"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
              <input
                required
                placeholder="Level *"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
              <select
                value={track}
                onChange={(e) => setTrack(e.target.value as StudyTrack)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              >
                <option value="full_hifz">{t(lang, 'track_full_hifz')}</option>
                <option value="part_time_hifz">{t(lang, 'track_part_time_hifz')}</option>
                <option value="nazirah_tajweed">{t(lang, 'track_nazirah_tajweed')}</option>
                <option value="islamic_studies">{t(lang, 'track_islamic_studies')}</option>
              </select>
              <input
                placeholder="Subject (e.g., Hifz / Tafsir / Fiqh)"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
              <select
                value={muallimId}
                onChange={(e) => setMuallimId(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              >
                <option value="">Assign Mu’allim (Default: Current User)</option>
                {staff.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.fullName}
                  </option>
                ))}
              </select>
              <select
                value={shift}
                onChange={(e) => setShift(e.target.value as 'morning' | 'afternoon' | 'evening' | 'weekend')}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              >
                <option value="morning">Morning</option>
                <option value="afternoon">Afternoon</option>
                <option value="evening">Evening</option>
                <option value="weekend">Weekend</option>
              </select>
              <input
                placeholder="Classroom / Hall"
                value={classroom}
                onChange={(e) => setClassroom(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
              <input
                type="number"
                min={1}
                placeholder="Capacity"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#145A32]"
              />
              <input
                placeholder="Academic Year"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
              />
              <input
                placeholder="Term (e.g., Term 1)"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
              <input
                placeholder="Schedule Summary"
                value={schedule}
                onChange={(e) => setSchedule(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32] sm:col-span-2"
              />
            </div>

            {/* Structured Weekly Timetable Slot Builder */}
            <div className="rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] p-3 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B3D2E]">
                <Clock className="h-3.5 w-3.5 text-[#145A32]" />
                <span>{t(lang, 'timetableSlots')}</span>
              </div>
              <div className="grid gap-2 sm:grid-cols-5">
                <select
                  value={slotDay}
                  onChange={(e) => setSlotDay(e.target.value as TimetableSlot['dayOfWeek'])}
                  className="rounded border border-[#D6E3DA] bg-white px-2 py-1.5 text-xs"
                >
                  {(['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as TimetableSlot['dayOfWeek'][]).map(
                    (d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    )
                  )}
                </select>
                <input
                  type="time"
                  value={slotStart}
                  onChange={(e) => setSlotStart(e.target.value)}
                  className="rounded border border-[#D6E3DA] bg-white px-2 py-1.5 font-mono-tabular text-xs"
                />
                <input
                  type="time"
                  value={slotEnd}
                  onChange={(e) => setSlotEnd(e.target.value)}
                  className="rounded border border-[#D6E3DA] bg-white px-2 py-1.5 font-mono-tabular text-xs"
                />
                <input
                  placeholder="Slot Subject"
                  value={slotSubject}
                  onChange={(e) => setSlotSubject(e.target.value)}
                  className="rounded border border-[#D6E3DA] bg-white px-2 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddDraftSlot}
                  className="inline-flex items-center justify-center gap-1 rounded bg-[#145A32] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t(lang, 'addTimetableSlot')}</span>
                </button>
              </div>
              <input
                placeholder={`Optional slot classroom (default: ${classroom || 'Hall A'})`}
                value={slotClassroom}
                onChange={(e) => setSlotClassroom(e.target.value)}
                className="w-full rounded border border-[#D6E3DA] bg-white px-2.5 py-1 text-[11px]"
              />
              {createCandidateConflict && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                  <span className="flex items-center gap-1 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                    {t(lang, 'conflictDetected')}: {createCandidateConflict.conflictingHalaqahName} (
                    {createCandidateConflict.conflictReason.replace(/_/g, ' ')})
                  </span>
                  {canOverrideConflict && (
                    <label className="flex items-center gap-1 font-bold">
                      <input
                        type="checkbox"
                        checked={conflictOverride}
                        onChange={(e) => setConflictOverride(e.target.checked)}
                      />
                      <span>Director Override</span>
                    </label>
                  )}
                </div>
              )}
              {draftSlots.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {draftSlots.map((sl) => (
                    <span
                      key={sl.id}
                      className="inline-flex items-center gap-1.5 rounded border border-[#145A32]/30 bg-white px-2 py-0.5 text-[11px] text-[#0B3D2E]"
                    >
                      <span className="font-mono-tabular font-semibold">
                        {sl.dayOfWeek} {sl.startTime}-{sl.endTime}
                      </span>
                      <span>· {sl.subject}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftSlots((prev) => prev.filter((item) => item.id !== sl.id))
                        }
                        className="text-red-600 hover:text-red-800"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
            >
              {t(lang, 'save')}
            </button>
          </form>

          <div className="space-y-4">
            <form
              id="halaqah-transfer"
              onSubmit={handleTransferStudent}
              className="scroll-mt-24 rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3"
            >
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                Transfer Student Between Halaqahs
              </h3>
              <div className="space-y-3">
                <select
                  required
                  value={transferStudentId}
                  onChange={(e) => setTransferStudentId(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                >
                  <option value="">Select Student...</option>
                  {students.filter((s) => s.status === 'active').map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.fullName} ({s.halaqahGroup || 'Unassigned'})
                    </option>
                  ))}
                </select>
                <select
                  required
                  value={transferTargetId}
                  onChange={(e) => setTransferTargetId(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                >
                  <option value="">Target Halaqah...</option>
                  {halaqahs.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.muallimName})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#C49A45] px-4 py-2 text-xs font-bold text-[#0B3D2E] hover:bg-[#D5AE5C]"
              >
                Execute Transfer
              </button>
            </form>

            {/* Add Timetable Slot to Existing Halaqah */}
            <form
              onSubmit={handleAddSlotToExisting}
              className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#145A32]" />
                <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                  {t(lang, 'addTimetableSlot')} (Existing Halaqah)
                </h3>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <select
                  required
                  value={slotTargetHalaqahId}
                  onChange={(e) => setSlotTargetHalaqahId(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-2"
                >
                  <option value="">Select Halaqah...</option>
                  {halaqahs.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} · {h.muallimName} ({h.classroom})
                    </option>
                  ))}
                </select>
                <select
                  value={existingSlotDay}
                  onChange={(e) => setExistingSlotDay(e.target.value as TimetableSlot['dayOfWeek'])}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                >
                  {(['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'] as TimetableSlot['dayOfWeek'][]).map(
                    (d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    )
                  )}
                </select>
                <input
                  placeholder="Subject"
                  value={existingSlotSubject}
                  onChange={(e) => setExistingSlotSubject(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                />
                <input
                  type="time"
                  value={existingSlotStart}
                  onChange={(e) => setExistingSlotStart(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
                />
                <input
                  type="time"
                  value={existingSlotEnd}
                  onChange={(e) => setExistingSlotEnd(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
                />
                <input
                  placeholder="Classroom (optional)"
                  value={existingSlotClassroom}
                  onChange={(e) => setExistingSlotClassroom(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-2"
                />
              </div>
              {existingCandidateConflict && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                  <span className="flex items-center gap-1 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                    {t(lang, 'conflictDetected')}: {existingCandidateConflict.conflictingHalaqahName} (
                    {existingCandidateConflict.dayOfWeek} {existingCandidateConflict.timeRange})
                  </span>
                  {canOverrideConflict && (
                    <label className="flex items-center gap-1 font-bold">
                      <input
                        type="checkbox"
                        checked={existingOverride}
                        onChange={(e) => setExistingOverride(e.target.checked)}
                      />
                      <span>Director Override</span>
                    </label>
                  )}
                </div>
              )}
              <button
                type="submit"
                disabled={!slotTargetHalaqahId}
                className="rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50"
              >
                {t(lang, 'addTimetableSlot')}
              </button>
            </form>
          </div>
        </div>
      )}

      {academicsSection === 'halaqahs' && (
        <>
          {/* Halaqah Cards Grid */}
          <div className="no-print grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {halaqahs.map((h) => {
              const count = students.filter((s) => s.status === 'active' && s.halaqahId === h.id).length;
              return (
                <div key={h.id} className="rounded-xl border border-[#D6E3DA] bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-display text-sm font-bold text-[#0B3D2E]">{h.name}</h4>
                      <p className="text-xs text-[#4A6355]">
                        {h.level}
                        {h.subject ? ` · ${h.subject}` : ''}
                      </p>
                    </div>
                    <span className="font-mono-tabular rounded bg-[#EAF3ED] px-2 py-0.5 text-xs font-bold text-[#145A32]">
                      {count}/{h.capacity}
                    </span>
                  </div>
                  <div className="mt-3 space-y-1 text-xs text-[#334E3F]">
                    <p>Mu’allim: <strong>{h.muallimName}</strong></p>
                    <p>Room: {h.classroom} • {h.shift}</p>
                    {(h.academicYear || h.term) && (
                      <p className="text-[11px] font-mono-tabular text-[#4A6355]">
                        {h.academicYear || settings.activeAcademicYear} · {h.term || settings.activeTerm || 'Term 1'}
                      </p>
                    )}
                    <p className="text-[11px] text-[#4A6355]">{h.schedule}</p>
                  </div>
                  {(h.timetableSlots || []).length > 0 && (
                    <div className="mt-3 space-y-1 border-t border-[#EAF3ED] pt-2">
                      {(h.timetableSlots || []).map((sl) => (
                        <div
                          key={sl.id}
                          className="flex items-center justify-between gap-2 rounded bg-[#F9FBF9] px-2 py-1 text-[11px]"
                        >
                          <span>
                            <strong className="font-mono-tabular text-[#145A32]">
                              {sl.dayOfWeek} {sl.startTime}-{sl.endTime}
                            </strong>{' '}
                            · {sl.subject} ({sl.classroom || h.classroom})
                          </span>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => void handleRemoveSlot(h, sl.id)}
                              className="text-red-600 hover:text-red-800"
                              title="Remove slot"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Printable Weekly Timetable Matrix */}
          <div id="halaqah-timetable" className="print-container scroll-mt-24 overflow-hidden rounded-xl border border-[#D6E3DA] bg-white p-4">
            <PrintSchoolHeader
              lang={lang}
              documentTitle={t(lang, 'printableTimetable')}
              subtitle={`${settings.activeAcademicYear} · ${settings.activeTerm || 'Term 1'} · Halaqahs: ${halaqahs.length}`}
            />
            <div className="no-print mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                {t(lang, 'printableTimetable')} ({weeklyTimetableRows.length} slots)
              </h3>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{t(lang, 'printReport')}</span>
              </button>
            </div>
            {weeklyTimetableRows.length === 0 ? (
              <p className="py-4 text-center text-xs text-[#4A6355]">
                No structured timetable slots configured yet. Use the Timetable Slot builder above to add periods.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Day</th>
                      <th className="px-3 py-2 font-semibold">Time</th>
                      <th className="px-3 py-2 font-semibold">Halaqah</th>
                      <th className="px-3 py-2 font-semibold">Subject / Track</th>
                      <th className="px-3 py-2 font-semibold">Mu’allim</th>
                      <th className="px-3 py-2 font-semibold">Classroom</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAF3ED]">
                    {weeklyTimetableRows.map(({ halaqah, slot }) => (
                      <tr key={`${halaqah.id}-${slot.id}`}>
                        <td className="px-3 py-2 font-bold text-[#145A32]">{slot.dayOfWeek}</td>
                        <td className="px-3 py-2 font-mono-tabular">
                          {slot.startTime} – {slot.endTime}
                        </td>
                        <td className="px-3 py-2 font-semibold text-[#0B3D2E]">{halaqah.name}</td>
                        <td className="px-3 py-2">{slot.subject}</td>
                        <td className="px-3 py-2 text-[#4A6355]">{halaqah.muallimName}</td>
                        <td className="px-3 py-2">{slot.classroom || halaqah.classroom}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <PrintSchoolFooter lang={lang} />
          </div>
        </>
      )}

      {bulkEntity && (
        <BulkImportModal
          lang={lang}
          user={user}
          defaultEntity={bulkEntity}
          allowEntitySwitch={true}
          students={students}
          halaqahs={halaqahs}
          staff={staff}
          branches={branches}
          subjects={subjects}
          defaultAcademicYear={settings.activeAcademicYear}
          onClose={() => setBulkEntity(null)}
        />
      )}
    </div>
  );
};

/* ============================================================================
 * 3. HIFZ PROGRESS (SABAQ, SABQI, MANZIL) MODULE
 * ========================================================================== */
export const HifzModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  hifzLogs: HifzLog[];
  hifzGoals: HifzGoal[];
  exams?: ExamRecord[];
  navFocus?: NavFocusState | null;
}> = ({ lang, user, students, hifzLogs, hifzGoals, exams = [] }) => {
  const [studentId, setStudentId] = useState(students[0]?.id || '');
  const [sabaqRange, setSabaqRange] = useState('Aayah 1–15');
  const [sabaqPages, setSabaqPages] = useState('1.5');
  const [currentSurah, setCurrentSurah] = useState('Al-Baqarah');
  const [sabqiJuz, setSabqiJuz] = useState('Juz 1');
  const [manzilJuz, setManzilJuz] = useState('Juz 30');
  const [grade, setGrade] = useState<HifzGrade>('Jayyid Jiddan');
  const [remarks, setRemarks] = useState('');
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [saving, setSaving] = useState(false);

  // Daily Surah/Ayah Goal state
  const [goalStudentId, setGoalStudentId] = useState(students[0]?.id || '');
  const [goalSurah, setGoalSurah] = useState('Al-Baqarah');
  const [goalAyahFrom, setGoalAyahFrom] = useState('1');
  const [goalAyahTo, setGoalAyahTo] = useState('15');
  const [goalPages, setGoalPages] = useState('1');
  const [goalSaving, setGoalSaving] = useState(false);

  // Hifz Progress Timeline state
  const [timelineStudentId, setTimelineStudentId] = useState(students[0]?.id || '');
  const [customTargetDate, setCustomTargetDate] = useState('');
  const [savingTargetDate, setSavingTargetDate] = useState(false);
  const [showBulkImport, setShowBulkImport] = useState(false);

  const canLog = ['super_admin', 'director', 'muallim'].includes(user.role);
  const todayStr = todayISOEthiopia();

  const timelineStudent = useMemo(
    () =>
      students.find((s) => s.id === timelineStudentId) ||
      students.find((s) => s.status === 'active') ||
      students[0] ||
      null,
    [students, timelineStudentId]
  );

  const hifzTimeline = useMemo(() => {
    if (!timelineStudent) return null;
    return buildHifzProgressTimeline(
      timelineStudent,
      hifzLogs,
      hifzGoals,
      exams,
      todayStr,
      customTargetDate || undefined
    );
  }, [timelineStudent, hifzLogs, hifzGoals, exams, todayStr, customTargetDate]);

  const handleSaveExpectedDate = async () => {
    if (!timelineStudent || !customTargetDate) return;
    setSavingTargetDate(true);
    try {
      await updateDoc(doc(db, 'students', timelineStudent.id), {
        expectedCompletionDate: customTargetDate,
        updatedAt: new Date().toISOString(),
        updatedBy: user.uid,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${timelineStudent.id}`);
    } finally {
      setSavingTargetDate(false);
    }
  };

  const todaysGoals = useMemo(
    () => hifzGoals.filter((g) => g.date === todayStr),
    [hifzGoals, todayStr]
  );

  const handleSetDailyGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const st = students.find((s) => s.id === goalStudentId);
    if (!st) return;
    setGoalSaving(true);
    try {
      const fromNum = Math.max(1, Number(goalAyahFrom) || 1);
      const toNum = Math.max(fromNum, Number(goalAyahTo) || fromNum);
      const ref = await addDoc(collection(db, 'hifzGoals'), {
        studentId: st.id,
        studentName: st.fullName,
        studentCode: st.code,
        halaqahId: st.halaqahId || '',
        date: todayStr,
        targetSurah: goalSurah,
        targetAyahFrom: fromNum,
        targetAyahTo: toNum,
        targetPages: Math.max(0, Number(goalPages) || 1),
        status: 'active',
        setBy: user.uid,
        setByName: user.displayName,
        createdAt: new Date().toISOString(),
      });
      void syncHifzGoalToSql({
        firestoreId: ref.id,
        studentFirestoreId: st.id,
        halaqahId: st.halaqahId || '',
        goalDate: todayStr,
        targetSurah: goalSurah,
        targetAyahFrom: fromNum,
        targetAyahTo: toNum,
        status: 'active',
        language: lang,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'SET_DAILY_HIFZ_GOAL',
        entity: 'hifzGoals',
        entityId: ref.id,
        summary: `Set daily goal (${goalSurah} ${fromNum}-${toNum}) for ${st.code}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'hifzGoals');
    } finally {
      setGoalSaving(false);
    }
  };

  const handleToggleGoalStatus = async (goal: HifzGoal) => {
    const nextStatus = goal.status === 'achieved' ? 'active' : 'achieved';
    try {
      await updateDoc(doc(db, 'hifzGoals', goal.id), {
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      });
      void syncHifzGoalToSql({
        firestoreId: goal.id,
        studentFirestoreId: goal.studentId,
        halaqahId: goal.halaqahId || '',
        goalDate: goal.date,
        targetSurah: goal.targetSurah,
        targetAyahFrom: goal.targetAyahFrom,
        targetAyahTo: goal.targetAyahTo,
        status: nextStatus,
        language: lang,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `hifzGoals/${goal.id}`);
    }
  };

  const handleLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const st = students.find((s) => s.id === studentId);
    if (!st) return;
    setSaving(true);
    try {
      const ref = await addDoc(collection(db, 'hifzLogs'), {
        studentId: st.id,
        studentName: st.fullName,
        studentCode: st.code,
        halaqahId: st.halaqahId || '',
        date: todayISOEthiopia(),
        sabaqRange: sabaqRange.trim(),
        sabaqPages: Number(sabaqPages) || 1,
        currentSurah,
        sabqiJuz: sabqiJuz.trim(),
        manzilJuz: manzilJuz.trim(),
        grade,
        muallimId: user.uid,
        muallimName: user.displayName,
        remarks: remarks.trim(),
        reviewStatus: 'submitted',
        createdAt: new Date().toISOString(),
      });
      await updateDoc(doc(db, 'students', st.id), {
        currentSurah,
        updatedAt: new Date().toISOString(),
        updatedBy: user.uid,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'LOG_HIFZ',
        entity: 'hifzLogs',
        entityId: ref.id,
        summary: `Logged Hifz (${grade}) for ${st.code}`,
      });
      setRemarks('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'hifzLogs');
    } finally {
      setSaving(false);
    }
  };

  const filteredLogs = useMemo(() => {
    return hifzLogs.filter((l) => gradeFilter === 'all' || l.grade === gradeFilter);
  }, [hifzLogs, gradeFilter]);

  return (
    <div className="space-y-6">
      {/* Daily Surah / Ayah Goal Setter & Progress Panel */}
      <div id="hifz-goals" className="scroll-mt-24 rounded-xl border border-[#C49A45]/70 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAF3ED] pb-3">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-[#C49A45]" />
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'dailyGoalTitle')} ({todayStr})
            </h3>
          </div>
          <span className="rounded-md bg-[#F7F0DF] px-2.5 py-1 font-mono-tabular text-[11px] font-bold text-[#7A5915]">
            {todaysGoals.filter((g) => g.status === 'achieved').length}/{todaysGoals.length}{' '}
            {t(lang, 'goalAchieved')}
          </span>
        </div>

        {canLog && (
          <form onSubmit={handleSetDailyGoal} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <label className="mb-1 block text-xs font-semibold">Student *</label>
              <select
                required
                value={goalStudentId}
                onChange={(e) => setGoalStudentId(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              >
                <option value="">Select Student...</option>
                {students.filter((s) => s.status === 'active').map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'targetSurah')}</label>
              <select
                value={goalSurah}
                onChange={(e) => setGoalSurah(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              >
                {QURAN_SURAHS.map((sr) => (
                  <option key={sr.number} value={sr.latin}>
                    {sr.number}. {sr.latin} ({sr.arabic})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'ayahFrom')}</label>
              <input
                type="number"
                min={1}
                max={286}
                required
                value={goalAyahFrom}
                onChange={(e) => setGoalAyahFrom(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'ayahTo')}</label>
              <input
                type="number"
                min={1}
                max={286}
                required
                value={goalAyahTo}
                onChange={(e) => setGoalAyahTo(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#145A32]"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={goalSaving || !goalStudentId}
                className="w-full min-h-[36px] rounded-lg bg-[#C49A45] px-4 py-2 text-xs font-bold text-[#0B3D2E] hover:bg-[#D5AE5C] disabled:opacity-50"
              >
                {goalSaving ? t(lang, 'loading') : t(lang, 'setDailyGoal')}
              </button>
            </div>
          </form>
        )}

        {todaysGoals.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#D6E3DA] px-4 py-3 text-xs text-[#4A6355]">
            {t(lang, 'noRecords')}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {todaysGoals.map((g) => {
              const progress = computeDailyHifzGoalProgress(g, hifzLogs);
              const isDone = g.status === 'achieved' || progress.percent >= 100;
              return (
                <div
                  key={g.id}
                  className={`flex flex-col justify-between gap-3 rounded-lg border p-3.5 text-xs ${
                    isDone
                      ? 'border-[#145A32]/40 bg-[#EAF3ED]/60'
                      : 'border-[#D6E3DA] bg-[#F9FBF9]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-[#0B3D2E]">
                        {g.studentCode} · {g.studentName}
                      </p>
                      <p className="mt-0.5 font-semibold text-[#145A32]">
                        {g.targetSurah} · Ayah {g.targetAyahFrom}–{g.targetAyahTo}
                      </p>
                    </div>
                    {canLog ? (
                      <button
                        type="button"
                        onClick={() => handleToggleGoalStatus(g)}
                        className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-bold transition whitespace-nowrap ${
                          g.status === 'achieved'
                            ? 'bg-[#145A32] text-white'
                            : 'border border-[#C49A45] bg-white text-[#7A5915] hover:bg-[#F7F0DF]'
                        }`}
                      >
                        {g.status === 'achieved' ? t(lang, 'goalAchieved') : t(lang, 'goalPending')}
                      </button>
                    ) : (
                      <span className="shrink-0 font-bold text-[#145A32]">
                        {g.status === 'achieved' ? t(lang, 'goalAchieved') : t(lang, 'goalPending')}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#4A6355]">
                      <span>{t(lang, 'goalProgressLabel')}</span>
                      <span className="font-mono-tabular font-semibold text-[#0B3D2E]">
                        {progress.currentAyahs} / {progress.targetAyahs} {t(lang, 'ayahsLabel')} ·{' '}
                        {progress.percent}%
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`${g.studentName} ${t(lang, 'goalProgressLabel')}`}
                      aria-valuenow={progress.percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-2 w-full overflow-hidden rounded-full bg-[#DCE9E0]"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          isDone ? 'bg-[#145A32]' : 'bg-[#C49A45]'
                        }`}
                        style={{ width: `${progress.percent}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {canLog && (
        <form
          onSubmit={handleLog}
          className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <BookOpenCheck className="h-4 w-4 text-[#145A32]" />
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">{t(lang, 'logHifz')}</h3>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold">Student *</label>
              <select
                required
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              >
                <option value="">Select Student...</option>
                {students.filter((s) => s.status === 'active').map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'surahOnlyLabel')}</label>
              <select
                value={currentSurah}
                onChange={(e) => setCurrentSurah(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              >
                {QURAN_SURAHS.map((sr) => (
                  <option key={sr.number} value={sr.latin}>
                    {sr.number}. {sr.latin} ({sr.arabic})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'sabaqRange')} *</label>
              <input
                required
                value={sabaqRange}
                onChange={(e) => setSabaqRange(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'sabaqPages')}</label>
              <input
                type="number"
                step="0.5"
                min={0}
                max={40}
                value={sabaqPages}
                onChange={(e) => setSabaqPages(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums outline-none focus:border-[#145A32]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'sabqiJuz')}</label>
              <select
                value={sabqiJuz}
                onChange={(e) => setSabqiJuz(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              >
                {JUZ_LIST.map((j) => (
                  <option key={j} value={`Juz ${j}`}>
                    Juz {j}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'manzilJuz')}</label>
              <select
                value={manzilJuz}
                onChange={(e) => setManzilJuz(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              >
                {JUZ_LIST.map((j) => (
                  <option key={j} value={`Juz ${j}`}>
                    Juz {j}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'grade')}</label>
              <select
                value={grade}
                onChange={(e) => setGrade(e.target.value as HifzGrade)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              >
                <option value="Mumtaz">Mumtaz</option>
                <option value="Jayyid Jiddan">Jayyid Jiddan</option>
                <option value="Jayyid">Jayyid</option>
                <option value="Maqbul">Maqbul</option>
                <option value="Needs Revision">Needs Revision</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">{t(lang, 'remarks')}</label>
              <input
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving || !studentId}
            className="rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50"
          >
            {saving ? t(lang, 'loading') : t(lang, 'save')}
          </button>
        </form>
      )}

      <div id="hifz-logs" className="print-container scroll-mt-24 rounded-xl border border-[#D6E3DA] bg-white p-5">
        <PrintSchoolHeader
          lang={lang}
          documentTitle={t(lang, 'nav_hifz')}
          subtitle={`Total Entries: ${filteredLogs.length} · ${todayStr}`}
        />
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
            Hifz Logs ({filteredLogs.length})
          </h3>
          <div className="no-print flex flex-wrap items-center gap-2">
            {canLog && (
              <button
                type="button"
                onClick={() => setShowBulkImport(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-3 py-1.5 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>{t(lang, 'bulkImport')}</span>
              </button>
            )}
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-1.5 text-xs"
            >
              <option value="all">{t(lang, 'filterAll')}</option>
              <option value="Mumtaz">Mumtaz</option>
              <option value="Jayyid Jiddan">Jayyid Jiddan</option>
              <option value="Jayyid">Jayyid</option>
              <option value="Needs Revision">Needs Revision</option>
            </select>
            {timelineStudent && (
              <button
                type="button"
                onClick={() => {
                  const transcript = buildStudentTranscriptSummary(
                    timelineStudent,
                    hifzLogs,
                    exams,
                    []
                  );
                  void exportStudentAcademicReportPdf({
                    lang,
                    student: timelineStudent,
                    transcript,
                    attendance: [],
                    hifzLogs,
                    exams,
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#DCEBE1]"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{t(lang, 'exportAcademicReportPdf')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{t(lang, 'printReport')}</span>
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Date</th>
                <th className="px-3 py-2.5 font-semibold">Student</th>
                <th className="px-3 py-2.5 font-semibold">Sabaq</th>
                <th className="px-3 py-2.5 font-semibold">Sabqi / Manzil</th>
                <th className="px-3 py-2.5 font-semibold">{t(lang, 'grade')}</th>
                <th className="px-3 py-2.5 font-semibold">Mu’allim</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAF3ED]">
              {filteredLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-3 py-2.5 font-mono-tabular">{l.date}</td>
                  <td className="px-3 py-2.5 font-medium">
                    <span className="font-mono-tabular text-[#145A32]">{l.studentCode}</span> —{' '}
                    {l.studentName}
                  </td>
                  <td className="px-3 py-2.5">
                    {l.currentSurah}: {l.sabaqRange} ({l.sabaqPages}p)
                  </td>
                  <td className="px-3 py-2.5 text-[#4A6355]">
                    {l.sabqiJuz} / {l.manzilJuz}
                  </td>
                  <td className="px-3 py-2.5 font-semibold">
                    <span
                      className={
                        l.grade === 'Needs Revision' ? 'text-amber-700' : 'text-[#145A32]'
                      }
                    >
                      {l.grade}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-[#4A6355]">{l.muallimName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PrintSchoolFooter lang={lang} />
      </div>

      {/* Hifz Progress Timeline Visualization */}
      <div id="hifz-timeline" className="scroll-mt-24 rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EAF3ED] pb-3">
          <div className="flex items-start gap-2.5">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#145A32]" />
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                {t(lang, 'hifzTimelineTitle')}
              </h3>
              <p className="text-xs text-[#4A6355]">{t(lang, 'hifzTimelineSub')}</p>
            </div>
          </div>

          {students.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Timeline Student"
                value={timelineStudent?.id || ''}
                onChange={(e) => {
                  setTimelineStudentId(e.target.value);
                  setCustomTargetDate('');
                }}
                className="rounded-lg border border-[#D6E3DA] px-3 py-1.5 text-xs outline-none focus:border-[#145A32]"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.fullName}
                  </option>
                ))}
              </select>
              <input
                type="date"
                aria-label={t(lang, 'expectedCompletionDate')}
                value={customTargetDate || hifzTimeline?.expectedCompletionDate || ''}
                onChange={(e) => setCustomTargetDate(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-2.5 py-1.5 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
              />
              {canLog && customTargetDate && (
                <button
                  type="button"
                  disabled={savingTargetDate}
                  onClick={handleSaveExpectedDate}
                  className="rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50 whitespace-nowrap"
                >
                  {savingTargetDate ? t(lang, 'loading') : t(lang, 'save')}
                </button>
              )}
            </div>
          )}
        </div>

        {!timelineStudent || !hifzTimeline ? (
          <p className="rounded-lg border border-dashed border-[#D6E3DA] px-4 py-3 text-xs text-[#4A6355]">
            {t(lang, 'noRecords')}
          </p>
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#4A6355]">
              <div className="flex flex-wrap items-center gap-5">
                <span>
                  Start:{' '}
                  <strong className="font-mono-tabular text-[#0B3D2E]">
                    {hifzTimeline.startDate}
                  </strong>
                </span>
                <span>
                  {t(lang, 'juzLevel')}:{' '}
                  <strong className="font-mono-tabular text-[#145A32]">
                    {timelineStudent.juzLevel} / 30 ({hifzTimeline.completionPercent}%)
                  </strong>
                </span>
                <span>
                  {t(lang, 'expectedCompletionDate')}:{' '}
                  <strong className="font-mono-tabular text-[#7A5915]">
                    {hifzTimeline.expectedCompletionDate}
                  </strong>
                </span>
              </div>
              <span
                className={`font-bold ${
                  hifzTimeline.paceStatus === 'ahead'
                    ? 'text-[#145A32]'
                    : hifzTimeline.paceStatus === 'behind'
                      ? 'text-amber-700'
                      : 'text-[#0B3D2E]'
                }`}
              >
                {hifzTimeline.paceStatus === 'ahead'
                  ? t(lang, 'paceAhead')
                  : hifzTimeline.paceStatus === 'behind'
                    ? t(lang, 'paceBehind')
                    : t(lang, 'paceOnTrack')}
              </span>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={hifzTimeline.chartPoints}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE8" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#334E3F' }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#334E3F' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Line
                    type="monotone"
                    dataKey="actualPct"
                    name="Actual Memorization %"
                    stroke="#145A32"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: '#145A32' }}
                    connectNulls={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="expectedPct"
                    name="Expected Trajectory %"
                    stroke="#C49A45"
                    strokeWidth={2}
                    strokeDasharray="5 5"
                    dot={{ r: 3, fill: '#C49A45' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {hifzTimeline.milestones.slice(-8).map((ms) => (
                <div
                  key={ms.id}
                  className={`rounded-lg border p-3 text-xs ${
                    ms.kind === 'expected_target'
                      ? 'border-[#C49A45] bg-[#FFFBEB]'
                      : ms.kind === 'current'
                        ? 'border-[#145A32]/50 bg-[#EAF3ED]/70'
                        : 'border-[#D6E3DA] bg-[#F9FBF9]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#4A6355]">
                    <span className="font-mono-tabular">{ms.date}</span>
                    <span className="font-mono-tabular font-semibold text-[#145A32]">
                      {ms.progressPct}%
                    </span>
                  </div>
                  <p className="mt-1 truncate font-bold text-[#0B3D2E]">{ms.title}</p>
                  <p className="mt-0.5 truncate text-[11px] text-[#4A6355]">{ms.subtitle}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {showBulkImport && (
        <BulkImportModal
          lang={lang}
          user={user}
          defaultEntity="hifzLogs"
          students={students}
          halaqahs={[]}
          onClose={() => setShowBulkImport(false)}
        />
      )}
    </div>
  );
};

/* ============================================================================
 * 4. ATTENDANCE MODULE (Students, Staff, & Secure QR Token Check-in)
 * ========================================================================== */
export const AttendanceModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  staff: StaffMember[];
  halaqahs: Halaqah[];
  branches?: BranchDepartment[];
  attendance: AttendanceRecord[];
  attendanceSessions?: AttendanceSessionRecord[];
  settings?: InstitutionSettings;
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  user,
  students,
  staff,
  halaqahs,
  branches = [],
  attendance,
  attendanceSessions = [],
  settings = DEFAULT_INSTITUTION_SETTINGS,
  navFocus,
}) => {
  const [mode, setMode] = useState<'student' | 'staff'>('student');
  const [date, setDate] = useState(todayISOEthiopia());
  const [session, setSession] = useState<'fajr' | 'morning' | 'afternoon' | 'maghrib' | 'full_day'>(
    'morning'
  );
  const [selectedHalaqah, setSelectedHalaqah] = useState<string>('all');
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [exportMonth, setExportMonth] = useState<string>(todayISOEthiopia().slice(0, 7));
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrToken, setQrToken] = useState<string>('');
  const [qrGenerating, setQrGenerating] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [scanSuccessMsg, setScanSuccessMsg] = useState<string | null>(null);
  const [whatsappDispatches, setWhatsappDispatches] = useState<WhatsAppAbsenceDispatchResult[]>([]);
  const [reasonNote, setReasonNote] = useState('');

  const canMark = ['super_admin', 'director', 'registrar', 'muallim'].includes(user.role);
  const isCancelledDay = Boolean(settings.cancelledDates?.includes(date));

  useEffect(() => {
    if (!navFocus) return;
    if (navFocus.subMode === 'staff') {
      setMode('staff');
    } else if (
      (navFocus.subItemId === 'att_daily' || navFocus.menuId === 'menu_attendance') &&
      ['student', 'daily', 'halaqah', 'absences', 'alerts', 'correction', 'monthly', 'qr'].includes(
        navFocus.subMode || ''
      )
    ) {
      setMode('student');
    }
    if (navFocus.subMode === 'qr') {
      setShowScanner(true);
    }
  }, [navFocus]);

  const monthlyRecords = useMemo(
    () => filterAttendanceByMonth(attendance, exportMonth, mode),
    [attendance, exportMonth, mode]
  );

  const handleExportMonthlyCsv = () => {
    const columns = [
      'Date',
      'Type',
      'Code',
      'Full Name',
      'Halaqah',
      'Session',
      'Status',
      'QR Verified',
      'Reason / Note',
    ];
    const rows = monthlyRecords.map((a) => [
      a.date,
      a.recordType,
      a.targetCode || '-',
      a.targetName,
      halaqahs.find((h) => h.id === a.halaqahId)?.name || a.halaqahId || '-',
      a.session,
      a.status,
      a.qrVerified ? 'Yes' : 'No',
      a.reason || '',
    ]);
    downloadCsvClient(`alfurqaan-attendance-${mode}-${exportMonth}.csv`, columns, rows);
  };

  const streakByStudentId = useMemo(() => {
    const map = new Map<string, number>();
    for (const alert of detectThreeDayConsecutiveAbsences(attendance, students)) {
      map.set(alert.studentId, alert.consecutiveDays);
    }
    return map;
  }, [attendance, students]);

  const targets = useMemo(() => {
    if (mode === 'staff') {
      return staff.filter((st) => {
        if (st.employmentStatus !== 'active') return false;
        if (selectedBranch !== 'all' && !matchesBranchCode(st.branchCode, st.branchCodes, selectedBranch)) return false;
        return true;
      });
    }
    return students.filter((s) => {
      if (s.status !== 'active') return false;
      if (selectedHalaqah !== 'all' && s.halaqahId !== selectedHalaqah) return false;
      if (selectedBranch !== 'all' && !matchesBranchCode(s.branchCode, s.branchCodes, selectedBranch)) return false;
      return true;
    });
  }, [mode, students, staff, selectedHalaqah, selectedBranch]);

  const sessionStats = useMemo(() => {
    const todays = attendance.filter(
      (a) => a.recordType === mode && a.date === date && a.session === session
    );
    return {
      argame: todays.filter((a) => a.status === 'Present' || a.status === 'Late').length,
      hafee: todays.filter((a) => a.status === 'Absent').length,
    };
  }, [attendance, mode, date, session]);

  const triggerWhatsAppAbsenceForStudent = async (student: Student, customReason?: string) => {
    const halaqahName =
      halaqahs.find((h) => h.id === student.halaqahId)?.name || student.halaqahGroup || '';
    const dispatch = await dispatchAutomatedParentAbsenceWhatsApp({
      student,
      halaqahName,
      date,
      session,
      reason: customReason ?? reasonNote,
      language: lang,
      attendance,
      actorRole: user.role,
    });
    setWhatsappDispatches((prev) => [dispatch, ...prev].slice(0, 6));
  };

  const markStatus = async (
    target: { id: string; fullName: string; code?: string; staffCode?: string; halaqahId?: string },
    status: AttendanceStatus,
    qrVerified = false
  ) => {
    const existing = attendance.find(
      (a) =>
        a.recordType === mode &&
        a.targetId === target.id &&
        a.date === date &&
        a.session === session
    );
    try {
      if (existing) {
        const now = new Date().toISOString();
        await updateDoc(doc(db, 'attendance', existing.id), {
          status,
          reason: reasonNote.trim() || existing.reason || '',
          qrVerified: qrVerified || Boolean(existing.qrVerified),
          originalStatus: existing.originalStatus || existing.status,
          correctionReason: reasonNote.trim() || 'Corrected status in Attendance register',
          correctedBy: user.uid,
          correctedAt: now,
          isCancelledDay,
        });
        await logAuditEvent({
          actorRole: user.role,
          action: 'CORRECT_ATTENDANCE',
          entity: 'attendance',
          entityId: existing.id,
          summary: `Corrected ${target.code || target.staffCode || target.fullName} from ${existing.status} to ${status} (${date} · ${session})`,
        });
      } else {
        await addDoc(collection(db, 'attendance'), {
          recordType: mode,
          targetId: target.id,
          targetName: target.fullName,
          targetCode: target.code || target.staffCode || '',
          halaqahId: target.halaqahId || '',
          date,
          session,
          status,
          reason: reasonNote.trim(),
          isCancelledDay,
          qrVerified,
          recordedBy: user.uid,
          createdAt: new Date().toISOString(),
        });
      }

      if (mode === 'student' && status === 'Absent' && !isCancelledDay) {
        const studentObj = students.find((s) => s.id === target.id);
        if (studentObj) {
          void triggerWhatsAppAbsenceForStudent(studentObj, reasonNote.trim());
        }
      }
    } catch (err) {
      handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, 'attendance');
    }
  };

  const generateSecureQrToken = async () => {
    setQrGenerating(true);
    try {
      const halaqahObj =
        mode === 'student' && selectedHalaqah !== 'all'
          ? halaqahs.find((h) => h.id === selectedHalaqah)
          : undefined;
      const rawToken = buildSessionQrToken({
        date,
        session,
        recordType: mode,
        halaqahId: mode === 'student' ? selectedHalaqah : 'ALL',
      });
      setQrToken(rawToken);
      const url = await QRCode.toDataURL(rawToken, { width: 240, margin: 2 });
      setQrDataUrl(url);

      if (canMark) {
        await setDoc(doc(db, 'attendanceSessions', rawToken), {
          token: rawToken,
          date,
          session,
          recordType: mode,
          halaqahId: halaqahObj?.id || '',
          halaqahName: halaqahObj?.name || 'All Halaqahs',
          active: true,
          expiresAt: `${date}T23:59:59.999Z`,
          createdBy: user.uid,
          createdByName: user.displayName,
          createdAt: new Date().toISOString(),
        });
        await logAuditEvent({
          actorRole: user.role,
          action: 'CREATE_QR_SESSION',
          entity: 'attendanceSessions',
          entityId: rawToken,
          summary: `Generated session QR code for ${mode} (${date} · ${session})`,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'attendanceSessions');
    } finally {
      setQrGenerating(false);
    }
  };

  const handleDownloadQrPng = () => {
    if (!qrDataUrl || !qrToken) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `alfurqaan-session-qr-${date}-${session}.png`;
    a.click();
  };

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D6E3DA] bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMode('student')}
            className={`rounded-lg px-3.5 py-2 text-xs font-bold ${
              mode === 'student' ? 'bg-[#145A32] text-white' : 'bg-[#F3F7F4] text-[#334E3F]'
            }`}
          >
            {t(lang, 'studentAttendance')}
          </button>
          <button
            type="button"
            onClick={() => setMode('staff')}
            className={`rounded-lg px-3.5 py-2 text-xs font-bold ${
              mode === 'staff' ? 'bg-[#145A32] text-white' : 'bg-[#F3F7F4] text-[#334E3F]'
            }`}
          >
            {t(lang, 'staffAttendance')}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-[#D6E3DA] px-3 py-1.5 text-xs"
          />
          <select
            value={session}
            onChange={(e) =>
              setSession(e.target.value as 'fajr' | 'morning' | 'afternoon' | 'maghrib' | 'full_day')
            }
            className="rounded-lg border border-[#D6E3DA] px-3 py-1.5 text-xs"
          >
            <option value="fajr">Fajr</option>
            <option value="morning">Morning</option>
            <option value="afternoon">Afternoon</option>
            <option value="maghrib">Maghrib</option>
            <option value="full_day">Full Day</option>
          </select>
          {mode === 'student' && (
            <select
              value={selectedHalaqah}
              onChange={(e) => setSelectedHalaqah(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-1.5 text-xs"
            >
              <option value="all">All Halaqahs</option>
              {halaqahs.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          )}
          {branches.length > 0 && (
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-1.5 text-xs"
            >
              <option value="all">All {t(lang, 'branchCodeLabel')}</option>
              {branches.map((b) => (
                <option key={b.id} value={b.code}>
                  {b.code} — {b.name}
                </option>
              ))}
            </select>
          )}
          {canMark && (
            <button
              type="button"
              disabled={qrGenerating}
              onClick={() => void generateSecureQrToken()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#C49A45] bg-[#FBF8EE] px-3 py-1.5 text-xs font-bold text-[#7A5915] hover:bg-[#F7EED6] whitespace-nowrap"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>{qrGenerating ? t(lang, 'loading') : t(lang, 'qrTokenCheckin')}</span>
            </button>
          )}
          {canMark && mode === 'student' && (
            <button
              type="button"
              onClick={() => setShowBulkImport(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-3 py-1.5 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF] whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>{t(lang, 'bulkImport')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setScanSuccessMsg(null);
              setShowScanner(true);
            }}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E] whitespace-nowrap"
          >
            <Camera className="h-3.5 w-3.5" />
            <span>{t(lang, 'scanQrCamera')}</span>
          </button>
        </div>
      </div>

      {isCancelledDay && (
        <div className="no-print flex items-center gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            {t(lang, 'cancelledDates')}: <strong>{date}</strong> is marked as a Cancelled / Holiday School Day. Attendance saved for this date will be flagged and excluded from absence metrics.
          </span>
        </div>
      )}

      {/* Monthly Attendance CSV Export & Print Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C49A45]/50 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="font-bold text-[#0B3D2E]">{t(lang, 'attendanceMonth')}:</span>
          <input
            type="month"
            value={exportMonth}
            onChange={(e) => setExportMonth(e.target.value)}
            className="rounded-lg border border-[#D6E3DA] px-3 py-1.5 font-mono-tabular text-xs"
          />
          <span className="font-mono-tabular font-semibold text-[#145A32]">
            {monthlyRecords.length} records
          </span>
          <span className="rounded bg-[#EAF3ED] px-2 py-0.5 font-mono-tabular font-bold text-[#145A32]">
            Argame: {sessionStats.argame}
          </span>
          <span className="rounded bg-amber-50 px-2 py-0.5 font-mono-tabular font-bold text-amber-800">
            Hafee: {sessionStats.hafee}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="export-attendance-logs-csv-btn"
            onClick={handleExportMonthlyCsv}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t(lang, 'monthlyCsvExport')}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3.5 py-1.5 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{t(lang, 'printAttendanceReport')}</span>
          </button>
        </div>
      </div>

      {scanSuccessMsg && (
        <div className="no-print flex items-center justify-between gap-3 rounded-xl border border-[#145A32]/40 bg-[#EAF3ED] px-4 py-3 text-xs font-semibold text-[#0B3D2E]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#145A32]" />
            <span>{scanSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setScanSuccessMsg(null)}
            className="rounded p-1 text-[#4A6355] hover:bg-white/60"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {qrDataUrl && (
        <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#C49A45]/60 bg-white p-4">
          <div className="flex flex-wrap items-center gap-4">
            <img src={qrDataUrl} alt="Secure QR Session Token" className="h-32 w-32 rounded border" />
            <div className="text-xs">
              <p className="font-bold text-[#0B3D2E]">
                Session QR Attendance Token · {date} ({session})
              </p>
              <p className="mt-1 font-mono-tabular text-[#145A32] break-all">{qrToken}</p>
              <p className="mt-1 text-[#4A6355]">
                Scan using the device camera button above to mark attendance automatically for this session.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadQrPng}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-1.5 text-xs font-semibold text-[#0B3D2E] hover:border-[#145A32]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Save QR PNG</span>
            </button>
            <button
              type="button"
              onClick={() => setShowScanner(true)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>{t(lang, 'scanQrCamera')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Automated WhatsApp Absence Summary Dispatch Feed */}
      {whatsappDispatches.length > 0 && (
        <div className="no-print rounded-xl border border-[#145A32]/35 bg-[#F9FBF9] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-[#D6E3DA] pb-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#145A32]" />
              <h3 className="font-display text-xs font-bold text-[#0B3D2E]">
                {t(lang, 'whatsappParentReport')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setWhatsappDispatches([])}
              className="text-[11px] font-semibold text-[#4A6355] hover:text-[#0B3D2E]"
            >
              Clear
            </button>
          </div>
          <div className="space-y-2">
            {whatsappDispatches.map((item, idx) => (
              <div
                key={`${item.studentId}-${item.dispatchedAt}-${idx}`}
                className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-[#D6E3DA] bg-white p-3 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[#0B3D2E]">
                      {item.studentCode} · {item.studentName}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#4A6355]">
                      {item.maskedPhone}
                    </span>
                    <span
                      className={`font-semibold ${
                        item.deliveryStatus === 'sent'
                          ? 'text-[#145A32]'
                          : item.deliveryStatus === 'failed' || item.deliveryStatus === 'no_phone'
                            ? 'text-red-700'
                            : 'text-[#7A5915]'
                      }`}
                    >
                      {item.deliveryStatus === 'sent'
                        ? t(lang, 'whatsappAutoSent')
                        : item.deliveryStatus === 'no_phone'
                          ? item.error
                          : t(lang, 'whatsappAutoQueued')}
                    </span>
                  </div>
                  <pre className="whitespace-pre-wrap rounded bg-[#F3F7F4] p-2 font-sans text-[11px] text-[#334E3F]">
                    {item.messageText}
                  </pre>
                </div>
                {item.waMeUrl && (
                  <a
                    href={item.waMeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{t(lang, 'whatsappOpenLink')}</span>
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {canMark && (
        <div className="no-print rounded-xl border border-[#D6E3DA] bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'recordAttendance')}
            </h3>
            <input
              placeholder="Optional absence/late note..."
              value={reasonNote}
              onChange={(e) => setReasonNote(e.target.value)}
              className="min-w-[220px] rounded-lg border border-[#D6E3DA] px-3 py-1.5 text-xs"
            />
          </div>
          <div className="divide-y divide-[#EAF3ED]">
            {targets.map((item) => {
              const existingToday = attendance.find(
                (a) =>
                  a.recordType === mode &&
                  a.targetId === item.id &&
                  a.date === date &&
                  a.session === session
              );
              const studentItem = mode === 'student' ? (item as Student) : null;
              return (
                <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="text-xs">
                    <span className="font-mono-tabular font-semibold text-[#145A32]">
                      {'code' in item ? item.code : item.staffCode}
                    </span>{' '}
                    — <span className="font-semibold">{item.fullName}</span>
                    {existingToday && (
                      <span className="ml-2 font-semibold text-[#145A32]">
                        · {existingToday.status}
                        {existingToday.qrVerified ? ' (QR)' : ''}
                      </span>
                    )}
                    {mode === 'student' && streakByStudentId.has(item.id) && (
                      <span className="ml-2 font-mono-tabular font-bold text-[#B45309]">
                        · {streakByStudentId.get(item.id)}d {t(lang, 'absent')}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['Present', 'Absent', 'Late', 'Excused', 'Left Early'] as AttendanceStatus[]).map(
                      (st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => void markStatus(item, st)}
                          className={`min-h-[34px] rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                            existingToday?.status === st
                              ? 'border-[#145A32] bg-[#145A32] text-white'
                              : 'border-[#D6E3DA] bg-[#F9FBF9] text-[#334E3F] hover:border-[#145A32]'
                          }`}
                        >
                          {st}
                        </button>
                      )
                    )}
                    {studentItem && existingToday?.status === 'Absent' && (
                      <button
                        type="button"
                        onClick={() => void triggerWhatsAppAbsenceForStudent(studentItem, existingToday.reason)}
                        title={t(lang, 'whatsappParentReport')}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] px-2.5 py-1 text-[11px] font-semibold text-[#145A32] hover:bg-[#DCECE2]"
                      >
                        <MessageSquare className="h-3 w-3" />
                        <span>WhatsApp</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showScanner && (
        <QrAttendanceScannerModal
          lang={lang}
          user={user}
          defaultMode={mode}
          students={students}
          staff={staff}
          attendance={attendance}
          attendanceSessions={attendanceSessions}
          onClose={() => setShowScanner(false)}
          onSuccess={(summary) => setScanSuccessMsg(summary)}
        />
      )}

      {showBulkImport && (
        <BulkImportModal
          lang={lang}
          user={user}
          defaultEntity="attendance"
          students={students}
          halaqahs={halaqahs}
          branches={branches}
          attendance={attendance}
          onClose={() => setShowBulkImport(false)}
        />
      )}

      {/* Printable Monthly Attendance Log Summary */}
      <div id="att-monthly-report" className="print-container scroll-mt-24 overflow-hidden rounded-xl border border-[#D6E3DA] bg-white p-4">
        <PrintSchoolHeader
          lang={lang}
          documentTitle={`${mode === 'student' ? t(lang, 'studentAttendance') : t(lang, 'staffAttendance')} Report`}
          subtitle={`Month: ${exportMonth} • Entries: ${monthlyRecords.length}`}
        />
        <h4 className="no-print mb-3 font-display text-sm font-bold text-[#0B3D2E]">
          Monthly Attendance Log ({exportMonth})
        </h4>
        {monthlyRecords.length === 0 ? (
          <p className="py-4 text-center text-xs text-[#4A6355]">{t(lang, 'noRecords')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
                <tr>
                  <th className="px-3 py-2 font-semibold">Date</th>
                  <th className="px-3 py-2 font-semibold">Code</th>
                  <th className="px-3 py-2 font-semibold">{t(lang, 'fullName')}</th>
                  <th className="px-3 py-2 font-semibold">Session</th>
                  <th className="px-3 py-2 font-semibold">Status</th>
                  <th className="px-3 py-2 font-semibold">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAF3ED]">
                {monthlyRecords.slice(0, 120).map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-mono-tabular">{r.date}</td>
                    <td className="px-3 py-2 font-mono-tabular text-[#145A32]">
                      {r.targetCode || '—'}
                    </td>
                    <td className="px-3 py-2 font-semibold">{r.targetName}</td>
                    <td className="px-3 py-2 capitalize">{r.session}</td>
                    <td className="px-3 py-2 font-semibold">{r.status}</td>
                    <td className="px-3 py-2 text-[#4A6355]">{r.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PrintSchoolFooter lang={lang} />
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. EXAMS & ASSESSMENT MODULE
 * ========================================================================== */
export const ExamsModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  exams: ExamRecord[];
  subjects?: SubjectCourse[];
  branches?: BranchDepartment[];
  settings: InstitutionSettings;
  studentDocuments?: StudentDocument[];
}> = ({
  lang,
  user,
  students,
  exams,
  subjects = [],
  branches = [],
  settings,
  studentDocuments = [],
}) => {
  const [studentId, setStudentId] = useState(students[0]?.id || '');
  const [examType, setExamType] = useState<'hifz_oral' | 'tajweed' | 'revision' | 'written'>(
    'hifz_oral'
  );
  const [subject, setSubject] = useState("Qur'an Memorization");
  const [subjectId, setSubjectId] = useState('');
  const [branchCode, setBranchCode] = useState('');
  const [academicYear, setAcademicYear] = useState(settings.activeAcademicYear);
  const [term, setTerm] = useState(settings.activeTerm || 'Term 1');
  const [juzTested, setJuzTested] = useState('Juz 1–5');
  const [oralScore, setOralScore] = useState('');
  const [tajweedScore, setTajweedScore] = useState('');
  const [writtenScore, setWrittenScore] = useState('');
  const [attendanceState, setAttendanceState] = useState<
    'present' | 'absent' | 'exempt' | 'incomplete'
  >('present');
  const [totalScore, setTotalScore] = useState('92');
  const [comments, setComments] = useState('');
  const [saving, setSaving] = useState(false);
  const [showBulkImport, setShowBulkImport] = useState(false);

  // Management Correction Drawer for Published/Locked Exam Records
  const [correctingExam, setCorrectingExam] = useState<ExamRecord | null>(null);
  const [correctionScore, setCorrectionScore] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const canMarkExam = ['super_admin', 'director', 'examiner'].includes(user.role);
  const canApprove = ['super_admin', 'director'].includes(user.role);

  const updateComponentTotal = (oral: string, tajweed: string, written: string) => {
    const nums = [oral, tajweed, written].filter((v) => v.trim() !== '').map((v) => Number(v) || 0);
    if (nums.length > 0) {
      const sum = Math.min(100, Math.max(0, Math.round(nums.reduce((a, b) => a + b, 0))));
      setTotalScore(String(sum));
    }
  };

  const handleRecordExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const st = students.find((s) => s.id === studentId);
    if (!st) return;
    const scoreNum =
      attendanceState === 'absent' ? 0 : Math.min(100, Math.max(0, Number(totalScore) || 0));
    const grade = computeExamGrade(scoreNum, settings.gradingScale);
    const resolvedBranch = branchCode.trim() || st.branchCode || '';
    setSaving(true);
    try {
      const ref = await addDoc(collection(db, 'exams'), {
        studentId: st.id,
        studentName: st.fullName,
        studentCode: st.code,
        halaqahId: st.halaqahId || '',
        examDate: todayISOEthiopia(),
        examType,
        ...(subject.trim() ? { subject: subject.trim() } : {}),
        ...(subjectId ? { subjectId } : {}),
        ...(resolvedBranch ? { branchCode: resolvedBranch } : {}),
        academicYear: academicYear.trim() || settings.activeAcademicYear,
        term: term.trim() || settings.activeTerm || 'Term 1',
        semester: term.trim() || settings.activeTerm || 'Semester 1',
        juzTested: juzTested.trim(),
        ...(oralScore.trim() !== '' ? { oralScore: Math.max(0, Number(oralScore) || 0) } : {}),
        ...(tajweedScore.trim() !== '' ? { tajweedScore: Math.max(0, Number(tajweedScore) || 0) } : {}),
        ...(writtenScore.trim() !== '' ? { writtenScore: Math.max(0, Number(writtenScore) || 0) } : {}),
        attendanceState,
        totalScore: scoreNum,
        maximumScore: 100,
        percentage: scoreNum,
        grade,
        examinerId: user.uid,
        examinerName: user.displayName,
        approvalStatus: 'marked',
        comments: comments.trim(),
        createdAt: new Date().toISOString(),
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'RECORD_EXAM',
        entity: 'exams',
        entityId: ref.id,
        summary: `Recorded ${examType} exam (${scoreNum}/100, ${grade}) for ${st.code}`,
      });
      setComments('');
      setOralScore('');
      setTajweedScore('');
      setWrittenScore('');
      setMsg(`Saved exam record for ${st.fullName} (${scoreNum}/100 · ${grade}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'exams');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async (ex: ExamRecord) => {
    try {
      await updateDoc(doc(db, 'exams', ex.id), {
        approvalStatus: 'published',
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'PUBLISH_EXAM',
        entity: 'exams',
        entityId: ex.id,
        summary: `Approved & published exam result for ${ex.studentCode}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `exams/${ex.id}`);
    }
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingExam || !canApprove || !correctionReason.trim()) return;
    const scoreNum = Math.min(100, Math.max(0, Number(correctionScore) || 0));
    const grade = computeExamGrade(scoreNum, settings.gradingScale);
    setSavingCorrection(true);
    try {
      await updateDoc(doc(db, 'exams', correctingExam.id), {
        totalScore: scoreNum,
        grade,
        correctionReason: correctionReason.trim(),
        correctedBy: user.uid,
        correctedAt: new Date().toISOString(),
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'CORRECT_EXAM',
        entity: 'exams',
        entityId: correctingExam.id,
        summary: `Corrected published exam for ${correctingExam.studentCode}: ${correctingExam.totalScore} -> ${scoreNum}`,
        reason: correctionReason.trim(),
      });
      setMsg(`Corrected published result for ${correctingExam.studentName}.`);
      setCorrectingExam(null);
      setCorrectionReason('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `exams/${correctingExam.id}`);
    } finally {
      setSavingCorrection(false);
    }
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div className="no-print rounded-xl border border-[#145A32]/30 bg-[#EAF3ED] px-4 py-2.5 text-xs font-medium text-[#0B3D2E]">
          {msg}
        </div>
      )}

      {canMarkExam && (
        <form
          onSubmit={handleRecordExam}
          className="no-print rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-[#145A32]" />
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                {t(lang, 'scheduleExam')}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowBulkImport(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-3 py-1.5 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>{t(lang, 'bulkImportExamDocBtn')}</span>
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              required
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            >
              <option value="">Select Student...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.fullName}
                </option>
              ))}
            </select>
            <select
              value={examType}
              onChange={(e) =>
                setExamType(e.target.value as 'hifz_oral' | 'tajweed' | 'revision' | 'written')
              }
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            >
              <option value="hifz_oral">Hifz Oral</option>
              <option value="tajweed">Tajweed</option>
              <option value="revision">Revision</option>
              <option value="written">Islamic Studies (Written)</option>
            </select>
            {subjects.length > 0 && (
              <select
                value={subjectId}
                onChange={(e) => {
                  const chosen = subjects.find((sb) => sb.subjectCode === e.target.value || sb.id === e.target.value);
                  setSubjectId(e.target.value);
                  if (chosen) {
                    setSubject(chosen.name);
                    if (chosen.branchCode && chosen.branchCode !== 'ALL') setBranchCode(chosen.branchCode);
                    if (chosen.semester) setTerm(chosen.semester);
                  }
                }}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              >
                <option value="">{t(lang, 'subjectsRegistryTitle')} (Optional)...</option>
                {subjects.map((sb) => (
                  <option key={sb.id} value={sb.subjectCode || sb.id}>
                    {sb.subjectCode} — {sb.name}
                  </option>
                ))}
              </select>
            )}
            <input
              placeholder="Subject (e.g., Qur'an Hifz)"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            />
            <input
              list="alfurqaan-exam-branches"
              placeholder={`${t(lang, 'branchCodeLabel')} (Optional)`}
              value={branchCode}
              onChange={(e) => setBranchCode(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
            />
            <datalist id="alfurqaan-exam-branches">
              {branches.map((b) => (
                <option key={b.id} value={b.code}>
                  {b.name}
                </option>
              ))}
            </datalist>
            <input
              required
              placeholder={t(lang, 'juzTested')}
              value={juzTested}
              onChange={(e) => setJuzTested(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            />
            <input
              placeholder="Academic Year"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
            />
            <input
              placeholder="Term"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            />
            <select
              value={attendanceState}
              onChange={(e) =>
                setAttendanceState(e.target.value as 'present' | 'absent' | 'exempt' | 'incomplete')
              }
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            >
              <option value="present">Attendance: Present</option>
              <option value="absent">Attendance: Absent</option>
              <option value="exempt">Attendance: Exempt</option>
              <option value="incomplete">Attendance: Incomplete</option>
            </select>
            <input
              type="number"
              min={0}
              max={100}
              required
              placeholder="Total Score /100"
              value={totalScore}
              onChange={(e) => setTotalScore(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs font-bold"
            />
            <input
              type="number"
              min={0}
              max={100}
              placeholder="Oral Score (optional)"
              value={oralScore}
              onChange={(e) => {
                setOralScore(e.target.value);
                updateComponentTotal(e.target.value, tajweedScore, writtenScore);
              }}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
            />
            <input
              type="number"
              min={0}
              max={100}
              placeholder="Tajweed Score (optional)"
              value={tajweedScore}
              onChange={(e) => {
                setTajweedScore(e.target.value);
                updateComponentTotal(oralScore, e.target.value, writtenScore);
              }}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
            />
            <input
              type="number"
              min={0}
              max={100}
              placeholder="Written Score (optional)"
              value={writtenScore}
              onChange={(e) => {
                setWrittenScore(e.target.value);
                updateComponentTotal(oralScore, tajweedScore, e.target.value);
              }}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
            />
            <input
              placeholder="Examiner comments..."
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            />
          </div>
          <button
            type="submit"
            disabled={saving || !studentId}
            className="rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50"
          >
            {saving ? t(lang, 'loading') : t(lang, 'save')}
          </button>
        </form>
      )}

      {/* Management-only Published Exam Correction Drawer */}
      {correctingExam && canApprove && (
        <form
          onSubmit={handleSaveCorrection}
          className="no-print rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="flex items-center gap-2 font-display text-xs font-bold text-amber-900">
              <Lock className="h-3.5 w-3.5" />
              <span>
                Correct Published Result: {correctingExam.studentCode} — {correctingExam.studentName}
              </span>
            </h4>
            <button
              type="button"
              onClick={() => setCorrectingExam(null)}
              className="rounded p-1 text-amber-800 hover:bg-amber-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="number"
              min={0}
              max={100}
              required
              value={correctionScore}
              onChange={(e) => setCorrectionScore(e.target.value)}
              placeholder="Revised Score (0–100)"
              className="rounded-lg border border-amber-300 bg-white px-3 py-2 font-mono-tabular text-xs"
            />
            <input
              required
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
              placeholder="Mandatory audit correction reason *"
              className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs sm:col-span-2"
            />
          </div>
          <button
            type="submit"
            disabled={savingCorrection}
            className="rounded-lg bg-amber-800 px-4 py-1.5 text-xs font-bold text-white hover:bg-amber-900 disabled:opacity-50"
          >
            {savingCorrection ? t(lang, 'loading') : 'Save Audited Correction'}
          </button>
        </form>
      )}

      <div className="print-container overflow-hidden rounded-xl border border-[#D6E3DA] bg-white">
        <div className="p-4 pb-0">
          <PrintSchoolHeader
            lang={lang}
            documentTitle={t(lang, 'nav_exams')}
            subtitle={`Total Assessments: ${exams.length} · ${todayISOEthiopia()}`}
          />
          <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3">
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'nav_exams')} ({exams.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {students.find((s) => s.id === studentId) && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const st = students.find((s) => s.id === studentId);
                      if (!st) return;
                      const stuExams = exams.filter((ex) => ex.studentId === st.id);
                      const transcript = buildStudentTranscriptSummary(st, [], exams, []);
                      const assets = resolveStudentVisualAssets(st, studentDocuments);
                      void exportStudentReportCardPdf({
                        student: st,
                        exams: stuExams,
                        transcript,
                        academicYear: academicYear || settings.activeAcademicYear,
                        term: term || settings.activeTerm,
                        studentPhotoDataUrl: assets.portraitDataUrl,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-3 py-1.5 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF]"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>{t(lang, 'reportCardPdf')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const st = students.find((s) => s.id === studentId);
                      if (!st) return;
                      const transcript = buildStudentTranscriptSummary(st, [], exams, []);
                      const assets = resolveStudentVisualAssets(st, studentDocuments);
                      void exportStudentAcademicReportPdf({
                        lang,
                        student: st,
                        transcript,
                        attendance: [],
                        hifzLogs: [],
                        exams,
                        studentPhotoDataUrl: assets.portraitDataUrl,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#DCEBE1]"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>{t(lang, 'exportAcademicReportPdf')}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{t(lang, 'printReport')}</span>
              </button>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
              <tr>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Student</th>
                <th className="px-4 py-3 font-semibold">Subject / {t(lang, 'examType')}</th>
                <th className="px-4 py-3 font-semibold">{t(lang, 'juzTested')}</th>
                <th className="px-4 py-3 text-right font-semibold">Score</th>
                <th className="px-4 py-3 font-semibold">{t(lang, 'grade')}</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="no-print px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAF3ED]">
              {exams.map((ex) => {
                const st = students.find((s) => s.id === ex.studentId);
                return (
                  <tr key={ex.id}>
                    <td className="px-4 py-3 font-mono-tabular">
                      <p>{ex.examDate}</p>
                      {(ex.academicYear || ex.term) && (
                        <p className="text-[10px] text-[#4A6355]">
                          {ex.academicYear || settings.activeAcademicYear} · {ex.term || 'Term 1'}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-medium">
                      <span className="font-mono-tabular text-[#145A32]">{ex.studentCode}</span> —{' '}
                      {ex.studentName}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#0B3D2E]">{ex.subject || ex.examType}</p>
                      <p className="text-[10px] text-[#4A6355]">
                        {ex.examType}
                        {ex.attendanceState ? ` · ${ex.attendanceState}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3">{ex.juzTested}</td>
                    <td className="px-4 py-3 text-right font-mono-tabular font-bold">
                      <p>
                        {ex.totalScore}/{ex.maximumScore}{' '}
                        <span className="text-[10px] font-semibold text-[#145A32]">
                          ({ex.percentage ?? Math.round((ex.totalScore / (ex.maximumScore || 100)) * 100)}%)
                        </span>
                      </p>
                      {(ex.oralScore !== undefined ||
                        ex.tajweedScore !== undefined ||
                        ex.writtenScore !== undefined) && (
                        <p className="text-[10px] font-normal text-[#4A6355]">
                          O:{ex.oralScore ?? '-'} T:{ex.tajweedScore ?? '-'} W:{ex.writtenScore ?? '-'}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#145A32]">{ex.grade}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold ${
                          ex.approvalStatus === 'published'
                            ? 'bg-[#EAF3ED] text-[#145A32]'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {ex.approvalStatus === 'published' && <Lock className="h-3 w-3" />}
                        <span>
                          {ex.approvalStatus === 'published' ? t(lang, 'publishedLocked') : ex.approvalStatus}
                        </span>
                      </span>
                    </td>
                    <td className="no-print px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                      {st && (
                        <button
                          type="button"
                          onClick={() => {
                            const stuExams = exams.filter((item) => item.studentId === st.id);
                            const transcript = buildStudentTranscriptSummary(st, [], exams, []);
                            const assets = resolveStudentVisualAssets(st, studentDocuments);
                            void exportStudentReportCardPdf({
                              student: st,
                              exams: stuExams,
                              transcript,
                              academicYear: ex.academicYear || settings.activeAcademicYear,
                              term: ex.term || settings.activeTerm,
                              studentPhotoDataUrl: assets.portraitDataUrl,
                            });
                          }}
                          className="rounded border border-[#C49A45]/50 bg-[#FBF8EE] px-2 py-1 text-[11px] font-bold text-[#7A5915]"
                        >
                          Report Card
                        </button>
                      )}
                      {canApprove && ex.approvalStatus !== 'published' && (
                        <button
                          type="button"
                          onClick={() => handlePublish(ex)}
                          className="rounded-lg bg-[#C49A45] px-2.5 py-1 text-[11px] font-bold text-[#0B3D2E] hover:bg-[#D5AE5C]"
                        >
                          {t(lang, 'approvePublish')}
                        </button>
                      )}
                      {canApprove && ex.approvalStatus === 'published' && (
                        <button
                          type="button"
                          onClick={() => {
                            setCorrectingExam(ex);
                            setCorrectionScore(String(ex.totalScore));
                            setCorrectionReason('');
                          }}
                          className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100"
                        >
                          Correct
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 pb-4">
          <PrintSchoolFooter lang={lang} />
        </div>
      </div>

      {showBulkImport && (
        <BulkImportModal
          lang={lang}
          user={user}
          defaultEntity="exams"
          students={students}
          halaqahs={[]}
          branches={branches}
          subjects={subjects}
          gradingScale={settings.gradingScale}
          defaultAcademicYear={settings.activeAcademicYear}
          onClose={() => setShowBulkImport(false)}
        />
      )}
    </div>
  );
};
