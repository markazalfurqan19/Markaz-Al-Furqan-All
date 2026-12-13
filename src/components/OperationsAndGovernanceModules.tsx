import React, { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, doc, increment, setDoc, updateDoc } from 'firebase/firestore';
import QRCode from 'qrcode';
import {
  Activity,
  AlertTriangle,
  BellRing,
  CalendarDays,
  Camera,
  CheckCircle2,
  Code,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Globe,
  KeyRound,
  Lock,
  MessageSquare,
  Presentation,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { ROLE_SECURITY_POLICIES } from '../config/rolesConfig.ts';
import { BrowserPushPermission } from '../lib/attendanceMonitorService.ts';
import {
  db,
  firebaseAuth,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase.ts';
import { A4PhotoUploadPlaceholder } from './A4PhotoUploadPlaceholder.tsx';
import {
  buildSelfUpdatingAppHtmlDocument,
  buildSelfUpdatingAppMarkdownDoc,
  type LiveAppManifestSummary,
} from '../lib/appSelfExport.ts';
import {
  compressProfileA4PhotoToDataUrl,
  countOfficialStaffPendingSync,
  DEFAULT_INSTITUTION_SETTINGS,
  downloadCsvClient,
  downloadLiveServerAppBundle,
  downloadServerPdf,
  downloadServerPptx,
  downloadServerXlsx,
  fetchLiveAppBundleManifest,
  generateVerificationToken,
  getNextSequentialCode,
  logAuditEvent,
  seedMissingUstaazootaToStaff,
  updateInstitutionSettings,
} from '../lib/markazDb.ts';
import {
  exportDashboardSnapshotPdf,
  exportMonthlyGuardianSummaryPdf,
  exportStaffPerformanceAttendancePdf,
  exportStudentCertificatePdf,
  exportSummaryReportPdf,
} from '../lib/pdfReports.ts';
import {
  archiveGeneratedReportInBackground,
  buildVerificationUrl,
  generateQrDataUrl,
} from '../lib/reportArchiveService.ts';
import {
  clearFailedSqlSyncs,
  fetchSqlHealthStatus,
  getSqlSyncSnapshot,
  retryPendingSqlSyncs,
  subscribeSqlSyncSnapshot,
  type SqlHealthResponse,
  type SqlSyncSnapshot,
} from '../lib/sqlSync.ts';
import {
  DEFAULT_SAAS_TENANTS,
  SUPPORTED_CALENDAR_ENGINES,
  SUPPORTED_CURRENCIES,
  type CalendarEngineType,
  type SupportedCurrency,
  type TenantConfig,
} from '../lib/tenantScoping.ts';
import { t } from '../shared/i18n.ts';
import type { NavFocusState } from '../shared/navigationSchema.ts';
import {
  analyzeMonthlyAttendancePatterns,
  buildMonthlyGuardianSummary,
  buildStudentFinancialStatement,
  buildStudentTranscriptSummary,
  computeExamGrade,
  formatETB,
  generateKoodiiDameeFromSelections,
  getInitials,
  OFFICIAL_DAMEE_BARNOOTAA,
  resolveStudentVisualAssets,
  roundETB,
  todayISOEthiopia,
} from '../shared/quranData.ts';
import {
  buildBuusiiLedgerRows,
  ETHIOPIAN_MONTHS,
  gregorianToEthiopian,
} from '../shared/ethiopianCalendar.ts';
import {
  AbsenceExcusalNote,
  AttendanceRecord,
  AuditLog,
  Book,
  BookLoan,
  BranchDepartment,
  Certificate,
  Donation,
  ExamRecord,
  GdprPrivacyActionLog,
  GuardianTeacherMessage,
  Halaqah,
  HifzLog,
  InstitutionSettings,
  Invoice,
  MarkazLanguage,
  NotificationRecord,
  ParentConferenceBooking,
  Payment,
  Sponsor,
  StaffMember,
  Student,
  StudentDocument,
  SubjectCourse,
  TeacherEvaluation,
  TenantRecord,
  UserProfile,
  UserRole,
} from '../shared/types.ts';
import { BulkImportModal } from './BulkImportModal.tsx';
import { StudentA4DocumentVault } from './StudentA4DocumentVault.tsx';
import { MarkazCrest, PrintSchoolFooter, PrintSchoolHeader } from './PwaControls.tsx';

/* ============================================================================
 * 1. STAFF & MU'ALLIM MODULE
 * ========================================================================== */
export const StaffModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  staff: StaffMember[];
  halaqahs?: Halaqah[];
  branches?: BranchDepartment[];
  attendance?: AttendanceRecord[];
  teacherEvaluations?: TeacherEvaluation[];
  allUsers?: UserProfile[];
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  user,
  staff,
  halaqahs = [],
  branches = [],
  attendance = [],
  teacherEvaluations = [],
  allUsers = [],
  navFocus,
}) => {
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('muallim');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [qualification, setQualification] = useState('Haafizul Qur’aan & Ijaazah');
  const [contractType, setContractType] = useState<'full_time' | 'part_time' | 'volunteer'>(
    'full_time'
  );
  const [selectedBranchCodes, setSelectedBranchCodes] = useState<string[]>(['D01']);
  const [jobTitle, setJobTitle] = useState("Barsiisaa Qur'aanaa");
  const [teachingSubjects, setTeachingSubjects] = useState('');
  const [levelOrRank, setLevelOrRank] = useState('');
  const [assignmentDate, setAssignmentDate] = useState(todayISOEthiopia());
  const [notes, setNotes] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string>('');
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [seedingOfficialStaff, setSeedingOfficialStaff] = useState(false);
  const [seedStaffMsg, setSeedStaffMsg] = useState<string | null>(null);
  const [bulkEntity, setBulkEntity] = useState<'staff' | 'teacherEvaluations' | null>(null);
  const [staffSubView, setStaffSubView] = useState<
    'directory' | 'assignments' | 'roles' | 'leave' | 'payroll' | 'performance' | 'documents'
  >('directory');

  // Teacher Evaluation (Madaallii Barsiisaa) state
  const [evalStaffId, setEvalStaffId] = useState(staff[0]?.id || '');
  const [evalBranchCode, setEvalBranchCode] = useState('');
  const [evalDate, setEvalDate] = useState(todayISOEthiopia());
  const [lessonPrepScore, setLessonPrepScore] = useState('22');
  const [teachingMethodScore, setTeachingMethodScore] = useState('23');
  const [studentTrackingScore, setStudentTrackingScore] = useState('22');
  const [punctualityScore, setPunctualityScore] = useState('24');
  const [evaluatorName, setEvaluatorName] = useState(user.displayName || 'Director Office');
  const [improvementAction, setImprovementAction] = useState('');
  const [evalNotes, setEvalNotes] = useState('');
  const [evalMsg, setEvalMsg] = useState<string | null>(null);
  const [savingEval, setSavingEval] = useState(false);

  const branchSelectionMeta = useMemo(
    () => generateKoodiiDameeFromSelections(selectedBranchCodes, branches.length ? branches : OFFICIAL_DAMEE_BARNOOTAA),
    [selectedBranchCodes, branches]
  );

  const pendingOfficialStaffCount = useMemo(
    () => countOfficialStaffPendingSync(staff),
    [staff]
  );

  const toggleStaffBranchCode = (code: string) => {
    setSelectedBranchCodes((prev) =>
      prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]
    );
  };

  useEffect(() => {
    if (!navFocus || (navFocus.subItemId !== 'staff_dir' && navFocus.menuId !== 'menu_staff')) return;
    if (
      navFocus.subMode &&
      ['assignments', 'roles', 'leave', 'payroll', 'performance', 'documents'].includes(
        navFocus.subMode
      )
    ) {
      setStaffSubView(
        navFocus.subMode as 'assignments' | 'roles' | 'leave' | 'payroll' | 'performance' | 'documents'
      );
    } else {
      setStaffSubView('directory');
    }
  }, [navFocus]);

  const canManage = ['super_admin', 'director'].includes(user.role);
  const canEvaluate = ['super_admin', 'director', 'examiner'].includes(user.role);

  const duplicateNameSet = useMemo(() => {
    const counts = new Map<string, number>();
    for (const st of staff) {
      const k = st.fullName.trim().toLowerCase();
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
    }
    const dups = new Set<string>();
    for (const [k, count] of counts.entries()) {
      if (count > 1) dups.add(k);
    }
    return dups;
  }, [staff]);

  const formNameMatchesExisting = useMemo(() => {
    const k = fullName.trim().toLowerCase();
    return Boolean(k && staff.some((st) => st.fullName.trim().toLowerCase() === k));
  }, [fullName, staff]);

  const computedEvalTotal = useMemo(() => {
    const a = Math.max(0, Number(lessonPrepScore) || 0);
    const b = Math.max(0, Number(teachingMethodScore) || 0);
    const c = Math.max(0, Number(studentTrackingScore) || 0);
    const d = Math.max(0, Number(punctualityScore) || 0);
    return Math.round((a + b + c + d) * 100) / 100;
  }, [lessonPrepScore, teachingMethodScore, studentTrackingScore, punctualityScore]);

  const handleStaffPhotoFile = async (file: File) => {
    setPhotoErr(null);
    setPhotoBusy(true);
    try {
      const result = await compressProfileA4PhotoToDataUrl(file);
      setPhotoUrl(result.dataUrl);
    } catch (err) {
      setPhotoErr(err instanceof Error ? err.message : 'Failed to process photo');
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleUpdateExistingStaffPhoto = async (st: StaffMember, file: File | undefined) => {
    if (!file || !canManage) return;
    setPhotoErr(null);
    setPhotoBusy(true);
    try {
      const result = await compressProfileA4PhotoToDataUrl(file);
      await updateDoc(doc(db, 'staff', st.id), {
        photoUrl: result.dataUrl,
        updatedAt: new Date().toISOString(),
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'UPDATE_STAFF_PHOTO',
        entity: 'staff',
        entityId: st.id,
        summary: `Updated A4 profile photo for ${st.staffCode} (${st.fullName})`,
      });
      setSeedStaffMsg(`Updated A4 profile photo for ${st.fullName} (${result.sizeKB} KB).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update teacher photo';
      setPhotoErr(msg);
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleSyncOfficialTeachers = async () => {
    if (!canManage) return;
    setSeedingOfficialStaff(true);
    setSeedStaffMsg(null);
    try {
      const synced = await seedMissingUstaazootaToStaff(staff, user.uid);
      setSeedStaffMsg(
        synced > 0
          ? `Synced ${synced} official Al-Furqaan teachers (25 consolidated profiles).`
          : 'All 25 official teachers are already up to date.'
      );
    } catch (err) {
      setSeedStaffMsg(err instanceof Error ? err.message : 'Failed to sync official teachers');
    } finally {
      setSeedingOfficialStaff(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const staffCode = `TC-${String(staff.length + 1).padStart(3, '0')}`;
      const normalizedBranches = selectedBranchCodes.length > 0 ? [...selectedBranchCodes].sort() : ['D01'];
      const branchMeta = generateKoodiiDameeFromSelections(
        normalizedBranches,
        branches.length ? branches : OFFICIAL_DAMEE_BARNOOTAA
      );
      const ref = await addDoc(collection(db, 'staff'), {
        staffCode,
        mergedStaffCodes: staffCode,
        fullName: fullName.trim(),
        role,
        phone: phone.trim() || '(Hin ibsamne)',
        email: email.trim(),
        qualification: qualification.trim(),
        employmentStatus: 'active',
        contractType,
        assignedHalaqahIds: [],
        joinDate: todayISOEthiopia(),
        branchCode: branchMeta.koodiiDamee,
        branchCodes: branchMeta.branchCodes,
        ...(jobTitle.trim() ? { jobTitle: jobTitle.trim() } : {}),
        ...(teachingSubjects.trim() ? { teachingSubjects: teachingSubjects.trim() } : {}),
        ...(levelOrRank.trim() ? { levelOrRank: levelOrRank.trim() } : {}),
        ...(assignmentDate ? { assignmentDate } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(photoUrl ? { photoUrl } : {}),
        active: true,
        createdAt: new Date().toISOString(),
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'CREATE_STAFF',
        entity: 'staff',
        entityId: ref.id,
        summary: `Added staff ${staffCode} (${fullName.trim()}, ${role})`,
      });
      setFullName('');
      setPhone('');
      setEmail('');
      setSelectedBranchCodes(['D01']);
      setJobTitle("Barsiisaa Qur'aanaa");
      setTeachingSubjects('');
      setLevelOrRank('');
      setNotes('');
      setPhotoUrl('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'staff');
    }
  };

  const handleAddEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEvaluate) return;
    const targetStaff = staff.find((s) => s.id === evalStaffId) || staff[0];
    if (!targetStaff) return;
    setSavingEval(true);
    setEvalMsg(null);
    try {
      const evalCode = `EVL-${String(teacherEvaluations.length + 1).padStart(4, '0')}`;
      const ref = await addDoc(collection(db, 'teacherEvaluations'), {
        evaluationCode: evalCode,
        branchCode: evalBranchCode.trim() || targetStaff.branchCode || '',
        staffId: targetStaff.id,
        staffCode: targetStaff.staffCode,
        staffName: targetStaff.fullName,
        date: evalDate || todayISOEthiopia(),
        lessonPrepScore: Math.max(0, Number(lessonPrepScore) || 0),
        teachingMethodScore: Math.max(0, Number(teachingMethodScore) || 0),
        studentTrackingScore: Math.max(0, Number(studentTrackingScore) || 0),
        punctualityScore: Math.max(0, Number(punctualityScore) || 0),
        totalScore: computedEvalTotal,
        evaluatorName: evaluatorName.trim() || user.displayName,
        ...(improvementAction.trim() ? { improvementAction: improvementAction.trim() } : {}),
        ...(evalNotes.trim() ? { notes: evalNotes.trim() } : {}),
        recordedBy: user.uid,
        createdAt: new Date().toISOString(),
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'CREATE_TEACHER_EVALUATION',
        entity: 'teacherEvaluations',
        entityId: ref.id,
        summary: `Evaluated ${targetStaff.staffCode} (${targetStaff.fullName}): ${computedEvalTotal}`,
      });
      setImprovementAction('');
      setEvalNotes('');
      setEvalMsg(`Saved ${evalCode} for ${targetStaff.fullName} (${computedEvalTotal} pts).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'teacherEvaluations');
    } finally {
      setSavingEval(false);
    }
  };

  return (
    <div className="space-y-6">
      {canManage && (
        <form
          onSubmit={handleAddStaff}
          className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAF3ED] pb-3">
            <div className="flex items-center gap-3">
              <MarkazCrest size={38} />
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                Add Mu’allim / Staff Profile
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {pendingOfficialStaffCount > 0 && (
                <button
                  type="button"
                  disabled={seedingOfficialStaff}
                  onClick={() => void handleSyncOfficialTeachers()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${seedingOfficialStaff ? 'animate-spin' : ''}`} />
                  <span>Sync 25 Official Teachers ({pendingOfficialStaffCount})</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setBulkEntity('staff')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-3 py-1.5 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>{t(lang, 'bulkImportBtn')}</span>
              </button>
            </div>
          </div>
          {seedStaffMsg && (
            <div className="rounded-lg border border-[#145A32]/30 bg-[#EAF3ED] px-3 py-2 text-xs font-semibold text-[#145A32]">
              {seedStaffMsg}
            </div>
          )}
          {formNameMatchesExisting && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                <strong className="mr-1 uppercase">{t(lang, 'duplicateNameWarning')}:</strong>
                &ldquo;{fullName.trim()}&rdquo; is already registered in Staff Directory.
              </span>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <input
              required
              placeholder={t(lang, 'fullName')}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            >
              <option value="muallim">Mu’allim</option>
              <option value="examiner">Examiner</option>
              <option value="registrar">Registrar</option>
              <option value="accountant">Accountant</option>
              <option value="sponsorship_officer">Sponsorship Officer</option>
              <option value="librarian">Librarian</option>
              <option value="director">Director</option>
            </select>
            <input
              required
              placeholder="Phone (e.g., 935097339)"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums"
            />
            <input
              type="email"
              placeholder="Email (optional)"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            />
            <input
              placeholder="Qualification / Sadarkaa Barnootaa"
              value={qualification}
              onChange={(e) => setQualification(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            />
            <select
              value={contractType}
              onChange={(e) =>
                setContractType(e.target.value as 'full_time' | 'part_time' | 'volunteer')
              }
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            >
              <option value="full_time">Full Time</option>
              <option value="part_time">Part Time</option>
              <option value="volunteer">Volunteer</option>
            </select>
            <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-[#0B3D2E]">
                  {t(lang, 'multiBranchLabel')}
                </label>
                <span className="font-mono-tabular rounded border border-[#C49A45]/60 bg-[#FAF6EB] px-2 py-0.5 text-[11px] font-bold text-[#7A5915]">
                  {t(lang, 'koodiiDameeAutoLabel')}: {branchSelectionMeta.koodiiDamee || '—'}
                </span>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {OFFICIAL_DAMEE_BARNOOTAA.map((damee) => {
                  const active = selectedBranchCodes.includes(damee.code);
                  return (
                    <label
                      key={damee.code}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
                        active
                          ? 'border-[#145A32] bg-[#EAF3ED] text-[#0B3D2E] font-bold'
                          : 'border-[#D6E3DA] bg-white text-[#4A6355]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleStaffBranchCode(damee.code)}
                        className="accent-[#145A32]"
                      />
                      <span className="font-mono-tabular text-[#145A32]">{damee.code}</span>
                      <span className="truncate">{damee.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <input
              placeholder={`${t(lang, 'jobTitleLabel')} (e.g., Barsiisaa Qur'aanaa)`}
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            />
            <input
              placeholder={`${t(lang, 'teachingSubjectsLabel')} (e.g., Hifzii, Tajwiidaa, Siiraa)`}
              value={teachingSubjects}
              onChange={(e) => setTeachingSubjects(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            />
            <input
              placeholder={`${t(lang, 'teacherRankLabel')} (e.g., Leenjii Barsiisummaa)`}
              value={levelOrRank}
              onChange={(e) => setLevelOrRank(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            />
            <input
              type="date"
              title={t(lang, 'assignmentDateLabel')}
              value={assignmentDate}
              onChange={(e) => setAssignmentDate(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            />
            <input
              placeholder={`${t(lang, 'notes')} (Yaada)`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-2"
            />

            {/* Staff / Mu'allim A4 Profile Photo Upload Placeholder */}
            <div className="sm:col-span-2 lg:col-span-3">
              <A4PhotoUploadPlaceholder
                lang={lang}
                title={t(lang, 'staffPhoto')}
                photoUrl={photoUrl}
                error={photoErr}
                busy={photoBusy}
                testId="teacher-registration-a4-photo"
                onSelectFile={handleStaffPhotoFile}
                onRemove={() => {
                  setPhotoUrl('');
                  setPhotoErr(null);
                }}
              />
            </div>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white"
          >
            {t(lang, 'save')}
          </button>
        </form>
      )}

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#D6E3DA] bg-[#F9FBF9] p-2">
        {(
          [
            ['directory', 'Directory'],
            ['assignments', 'Teacher Assignments'],
            ['roles', 'Roles & Scope'],
            ['leave', 'Leave Status'],
            ['payroll', 'Payroll Standing'],
            ['performance', 'Performance'],
            ['documents', 'Staff Documents'],
          ] as const
        ).map(([viewId, label]) => (
          <button
            key={viewId}
            type="button"
            onClick={() => setStaffSubView(viewId)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              staffSubView === viewId
                ? 'bg-[#145A32] text-white'
                : 'bg-white text-[#334E3F] border border-[#D6E3DA] hover:bg-[#EAF3ED]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {staffSubView !== 'directory' && (
        <div className="rounded-xl border border-[#C49A45]/60 bg-[#FAF6EB] p-4 text-xs text-[#0B3D2E] space-y-2">
          <p className="font-bold uppercase tracking-wide text-[#7A5915]">
            {staffSubView === 'assignments'
              ? `Halaqah & Teacher Assignments (${halaqahs.length} Halaqahs)`
              : staffSubView === 'roles'
                ? `Staff Roles & Account Access (${allUsers.length} Accounts)`
                : staffSubView === 'leave'
                  ? 'Active vs On-Leave Staff Registry'
                  : staffSubView === 'payroll'
                    ? 'Contract & Payroll Classification Summary'
                    : staffSubView === 'performance'
                      ? 'Qualification & Faculty Teaching Standing'
                      : 'Staff Identity & Credential Records'}
          </p>
          {staffSubView === 'assignments' && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {halaqahs.map((h) => (
                <div key={h.id} className="rounded-lg border border-[#E7E2D8] bg-white p-2.5">
                  <p className="font-bold text-[#0B3D2E]">{h.name}</p>
                  <p className="text-[#4A6355]">
                    Mu’allim: {h.muallimName || 'Unassigned'} · {h.schedule || h.shift}
                  </p>
                </div>
              ))}
            </div>
          )}
          {staffSubView === 'payroll' && (
            <p className="text-[#4A6355]">
              Full-Time: {staff.filter((s) => s.contractType === 'full_time').length} · Part-Time:{' '}
              {staff.filter((s) => s.contractType === 'part_time').length} · Volunteer:{' '}
              {staff.filter((s) => s.contractType === 'volunteer').length}
            </p>
          )}
          {staffSubView === 'leave' && (
            <p className="text-[#4A6355]">
              Active Staff: {staff.filter((s) => s.employmentStatus === 'active').length} · On Leave:{' '}
              {staff.filter((s) => s.employmentStatus === 'on_leave').length}
            </p>
          )}
          {staffSubView === 'performance' && (
            <div className="space-y-4 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display text-sm font-bold text-[#0B3D2E]">
                  {t(lang, 'teacherEvaluationsTitle')} ({teacherEvaluations.length})
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportStaffPerformanceAttendancePdf({
                        staff,
                        attendance,
                        teacherEvaluations,
                        generatedByName: user.displayName || user.email || 'Administration',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-white px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#EAF3ED]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Performance &amp; Attendance PDF</span>
                  </button>
                  {canEvaluate && (
                    <button
                      type="button"
                      onClick={() => setBulkEntity('teacherEvaluations')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-white px-3 py-1.5 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF]"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      <span>{t(lang, 'bulkImport')}</span>
                    </button>
                  )}
                </div>
              </div>
              {evalMsg && (
                <div className="rounded-lg border border-[#145A32]/30 bg-[#EAF3ED] px-3 py-2 text-xs font-semibold text-[#145A32]">
                  {evalMsg}
                </div>
              )}
              {canEvaluate && staff.length > 0 && (
                <form
                  onSubmit={handleAddEvaluation}
                  className="rounded-xl border border-[#D6E3DA] bg-white p-4 space-y-3"
                >
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    <select
                      required
                      value={evalStaffId}
                      onChange={(e) => setEvalStaffId(e.target.value)}
                      className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                    >
                      {staff.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.staffCode} — {st.fullName}
                        </option>
                      ))}
                    </select>
                    <input
                      list="alfurqaan-staff-branches"
                      placeholder={t(lang, 'branchCodeLabel')}
                      value={evalBranchCode}
                      onChange={(e) => setEvalBranchCode(e.target.value)}
                      className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
                    />
                    <input
                      type="date"
                      value={evalDate}
                      onChange={(e) => setEvalDate(e.target.value)}
                      className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                    />
                    <input
                      required
                      placeholder={t(lang, 'evaluatorNameLabel')}
                      value={evaluatorName}
                      onChange={(e) => setEvaluatorName(e.target.value)}
                      className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                    />
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-[#4A6355]">
                        {t(lang, 'lessonPrepScoreLabel')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={lessonPrepScore}
                        onChange={(e) => setLessonPrepScore(e.target.value)}
                        className="w-full rounded-lg border border-[#D6E3DA] px-3 py-1.5 font-mono-tabular text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-[#4A6355]">
                        {t(lang, 'teachingMethodScoreLabel')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={teachingMethodScore}
                        onChange={(e) => setTeachingMethodScore(e.target.value)}
                        className="w-full rounded-lg border border-[#D6E3DA] px-3 py-1.5 font-mono-tabular text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-[#4A6355]">
                        {t(lang, 'studentTrackingScoreLabel')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={studentTrackingScore}
                        onChange={(e) => setStudentTrackingScore(e.target.value)}
                        className="w-full rounded-lg border border-[#D6E3DA] px-3 py-1.5 font-mono-tabular text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block text-[10px] font-semibold text-[#4A6355]">
                        {t(lang, 'punctualityScoreLabel')}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={punctualityScore}
                        onChange={(e) => setPunctualityScore(e.target.value)}
                        className="w-full rounded-lg border border-[#D6E3DA] px-3 py-1.5 font-mono-tabular text-xs"
                      />
                    </div>
                    <input
                      placeholder={t(lang, 'improvementActionLabel')}
                      value={improvementAction}
                      onChange={(e) => setImprovementAction(e.target.value)}
                      className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-2"
                    />
                    <input
                      placeholder={`${t(lang, 'notes')} (Yaada)`}
                      value={evalNotes}
                      onChange={(e) => setEvalNotes(e.target.value)}
                      className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular font-bold text-[#145A32]">
                        {t(lang, 'totalEvalScoreLabel')}: {computedEvalTotal}
                      </span>
                      <button
                        type="submit"
                        disabled={savingEval}
                        className="rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50"
                      >
                        {savingEval ? t(lang, 'loading') : t(lang, 'save')}
                      </button>
                    </div>
                  </div>
                </form>
              )}
              {teacherEvaluations.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-[#D6E3DA] bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
                      <tr>
                        <th className="px-3 py-2 font-semibold">Code</th>
                        <th className="px-3 py-2 font-semibold">Teacher</th>
                        <th className="px-3 py-2 font-semibold">Date</th>
                        <th className="px-3 py-2 text-right font-semibold">{t(lang, 'lessonPrepScoreLabel')}</th>
                        <th className="px-3 py-2 text-right font-semibold">{t(lang, 'teachingMethodScoreLabel')}</th>
                        <th className="px-3 py-2 text-right font-semibold">{t(lang, 'studentTrackingScoreLabel')}</th>
                        <th className="px-3 py-2 text-right font-semibold">{t(lang, 'punctualityScoreLabel')}</th>
                        <th className="px-3 py-2 text-right font-semibold">{t(lang, 'totalEvalScoreLabel')}</th>
                        <th className="px-3 py-2 font-semibold">{t(lang, 'evaluatorNameLabel')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAF3ED]">
                      {teacherEvaluations.map((ev) => (
                        <tr key={ev.id}>
                          <td className="px-3 py-2 font-mono-tabular font-bold text-[#145A32]">
                            {ev.evaluationCode}
                          </td>
                          <td className="px-3 py-2 font-semibold">
                            {ev.staffName}{' '}
                            <span className="font-mono-tabular text-[10px] text-[#4A6355]">
                              ({ev.staffCode})
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono-tabular">{ev.date}</td>
                          <td className="px-3 py-2 text-right font-mono-tabular">{ev.lessonPrepScore}</td>
                          <td className="px-3 py-2 text-right font-mono-tabular">{ev.teachingMethodScore}</td>
                          <td className="px-3 py-2 text-right font-mono-tabular">{ev.studentTrackingScore}</td>
                          <td className="px-3 py-2 text-right font-mono-tabular">{ev.punctualityScore}</td>
                          <td className="px-3 py-2 text-right font-mono-tabular font-bold text-[#145A32]">
                            {ev.totalScore}
                          </td>
                          <td className="px-3 py-2 text-[#4A6355]">{ev.evaluatorName}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-[#D6E3DA] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
            <tr>
              <th className="px-4 py-3 font-semibold">Code</th>
              <th className="px-4 py-3 font-semibold">{t(lang, 'fullName')}</th>
              <th className="px-4 py-3 font-semibold">{t(lang, 'roleLabel')}</th>
              <th className="px-4 py-3 font-semibold">Qualification / Subjects</th>
              <th className="px-4 py-3 font-semibold">Phone</th>
              <th className="px-4 py-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EAF3ED]">
            {staff.map((st) => (
              <tr key={st.id}>
                <td className="px-4 py-3 font-mono-tabular font-bold text-[#145A32]">
                  <div>{st.mergedStaffCodes || st.staffCode}</div>
                  {st.branchCode && (
                    <div className="text-[10px] font-normal text-[#4A6355]">{st.branchCode}</div>
                  )}
                </td>
                <td className="px-4 py-3 font-semibold">
                  <div className="flex items-center gap-2.5">
                    {st.photoUrl ? (
                      <img
                        src={st.photoUrl}
                        alt={st.fullName}
                        referrerPolicy="no-referrer"
                        className="h-10 w-7 rounded border border-[#C49A45]/70 object-cover shrink-0 bg-white"
                      />
                    ) : (
                      <MarkazCrest size={28} />
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{st.fullName}</span>
                        {canManage && (
                          <label
                            title={t(lang, 'uploadPhoto')}
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#D6E3DA] bg-[#F9FBF9] px-1.5 py-0.5 text-[10px] font-semibold text-[#145A32] hover:border-[#145A32]"
                          >
                            <Camera className="h-3 w-3" />
                            <span>A4</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                void handleUpdateExistingStaffPhoto(st, f);
                                e.target.value = '';
                              }}
                              className="hidden"
                            />
                          </label>
                        )}
                      </div>
                      {duplicateNameSet.has(st.fullName.trim().toLowerCase()) && (
                        <span className="ml-2 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          {t(lang, 'duplicateNameWarning')}
                        </span>
                      )}
                      {st.levelOrRank && (
                        <div className="text-[10px] font-normal text-[#4A6355]">{st.levelOrRank}</div>
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="capitalize">{st.role.replace('_', ' ')}</div>
                  {st.jobTitle && (
                    <div className="text-[10px] text-[#7A5915]">{st.jobTitle}</div>
                  )}
                </td>
                <td className="px-4 py-3 text-[#4A6355]">
                  <div>{st.qualification}</div>
                  {st.teachingSubjects && (
                    <div className="text-[10px] text-[#145A32]">{st.teachingSubjects}</div>
                  )}
                </td>
                <td className="px-4 py-3 font-mono-tabular" dir="ltr">
                  {st.phone}
                </td>
                <td className="px-4 py-3 uppercase">
                  <div>{st.employmentStatus}</div>
                  {(st.attendancePct !== undefined || st.evaluationScore !== undefined) && (
                    <div className="text-[10px] font-mono-tabular text-[#4A6355]">
                      {st.attendancePct !== undefined ? `Att ${st.attendancePct}%` : ''}
                      {st.attendancePct !== undefined && st.evaluationScore !== undefined ? ' · ' : ''}
                      {st.evaluationScore !== undefined ? `Eval ${st.evaluationScore}` : ''}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {bulkEntity && (
        <BulkImportModal
          lang={lang}
          user={user}
          defaultEntity={bulkEntity}
          allowEntitySwitch={true}
          students={[]}
          halaqahs={halaqahs}
          staff={staff}
          branches={branches}
          onClose={() => setBulkEntity(null)}
        />
      )}
    </div>
  );
};

/* ============================================================================
 * 2. GUARDIAN PORTAL MODULE (Linked Children Only)
 * ========================================================================== */
export const GuardianPortalModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  hifzLogs: HifzLog[];
  attendance: AttendanceRecord[];
  exams: ExamRecord[];
  invoices: Invoice[];
  sponsors?: Sponsor[];
  donations?: Donation[];
  absenceExcusals?: AbsenceExcusalNote[];
  ptcBookings?: ParentConferenceBooking[];
  parentMessages?: GuardianTeacherMessage[];
  activeTenant?: TenantConfig;
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  user,
  students,
  hifzLogs,
  attendance,
  exams,
  invoices,
  sponsors = [],
  donations = [],
  absenceExcusals = [],
  ptcBookings = [],
  parentMessages = [],
  activeTenant = DEFAULT_SAAS_TENANTS[0],
  navFocus,
}) => {
  const isStaffPreviewer = [
    'super_admin',
    'director',
    'registrar',
    'auditor',
    'muallim',
    'examiner',
  ].includes(user.role);
  const [portalMode, setPortalMode] = useState<'student_guardian' | 'buusii_supporter'>('student_guardian');
  const [guardianSubTab, setGuardianSubTab] = useState<
    'overview' | 'excusals' | 'ptc' | 'chat' | 'mobile'
  >('overview');
  const [previewStudentId, setPreviewStudentId] = useState<string>(() => students[0]?.id || '');
  const [supporterLookup, setSupporterLookup] = useState('');

  // Two-Way Parent-Teacher Engagement state
  const [excusalDate, setExcusalDate] = useState(todayISOEthiopia());
  const [excusalSession, setExcusalSession] = useState<
    'fajr' | 'morning' | 'afternoon' | 'maghrib' | 'full_day'
  >('morning');
  const [excusalCategory, setExcusalCategory] = useState<
    'illness' | 'family_travel' | 'medical_appointment' | 'other'
  >('illness');
  const [excusalReason, setExcusalReason] = useState('');
  const [ptcMuallimName, setPtcMuallimName] = useState('Ustaaz Kadir Hamza Siyum');
  const [ptcSlotDate, setPtcSlotDate] = useState(todayISOEthiopia());
  const [ptcSlotTime, setPtcSlotTime] = useState('16:00 EAT');
  const [ptcMode, setPtcMode] = useState<'in_person' | 'video_call' | 'phone'>('in_person');
  const [ptcTopic, setPtcTopic] = useState('Hifz Sabaq & Tajweed review');
  const [chatText, setChatText] = useState('');
  const [engagementFeedback, setEngagementFeedback] = useState<string | null>(null);
  const [qrGateUrl, setQrGateUrl] = useState<string | null>(null);
  const [mobilePushReady, setMobilePushReady] = useState<boolean>(false);
  const [reportMonth, setReportMonth] = useState<string>(() => todayISOEthiopia().slice(0, 7));
  const [monthlyPdfBusy, setMonthlyPdfBusy] = useState<string | null>(null);

  const ethNow = useMemo(() => gregorianToEthiopian(todayISOEthiopia()), []);
  const [ethMonth, setEthMonth] = useState<string>(ethNow.billingMonth);
  const [ethYear, setEthYear] = useState<number>(ethNow.year);

  useEffect(() => {
    if (!previewStudentId && students.length > 0) {
      setPreviewStudentId(students[0].id);
    }
  }, [students, previewStudentId]);

  const linkedChildren = useMemo(
    () => students.filter((s) => user.linkedStudentIds?.includes(s.id)),
    [students, user.linkedStudentIds]
  );

  const displayChildren = useMemo(() => {
    if (linkedChildren.length > 0) return linkedChildren;
    if (isStaffPreviewer && students.length > 0) {
      const picked = students.find((s) => s.id === previewStudentId) || students[0];
      return picked ? [picked] : [];
    }
    return [];
  }, [linkedChildren, isStaffPreviewer, students, previewStudentId]);

  const buusiiRows = useMemo(
    () =>
      buildBuusiiLedgerRows({
        sponsors,
        donations,
        ethiopianMonth: ethMonth,
        ethiopianYear: ethYear,
      }),
    [sponsors, donations, ethMonth, ethYear]
  );

  const visibleSupporterRows = useMemo(() => {
    const q = supporterLookup.trim().toLowerCase();
    if (q) {
      return buusiiRows.filter(
        (r) =>
          r.memberCode.toLowerCase().includes(q) ||
          r.fullName.toLowerCase().includes(q) ||
          r.phone.toLowerCase().includes(q)
      );
    }
    if (isStaffPreviewer) return buusiiRows.slice(0, 12);
    const userEmail = (user.email || '').toLowerCase();
    const userPhone = (user.phone || '').toLowerCase();
    return buusiiRows.filter(
      (r) =>
        (userPhone && r.phone.toLowerCase() === userPhone) ||
        (userEmail && r.fullName.toLowerCase().includes(user.displayName.toLowerCase()))
    );
  }, [buusiiRows, supporterLookup, isStaffPreviewer, user.email, user.phone, user.displayName]);

  return (
    <div className="space-y-6">
      {/* Mode Switcher Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div>
          <h3 className="font-display text-sm font-bold text-[#0B192C]">
            {t(lang, 'nav_guardian_portal')}
          </h3>
          <p className="text-[11px] text-slate-500">
            Student Progress &amp; Invoices or Buusii Sponsorship Standing ({ethMonth} {ethYear} E.C.)
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setPortalMode('student_guardian')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              portalMode === 'student_guardian'
                ? 'bg-[#0B192C] text-amber-300 shadow-xs'
                : 'text-slate-600 hover:text-[#0B192C]'
            }`}
          >
            Student / Guardian
          </button>
          <button
            type="button"
            onClick={() => setPortalMode('buusii_supporter')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              portalMode === 'buusii_supporter'
                ? 'bg-[#0B192C] text-amber-300 shadow-xs'
                : 'text-slate-600 hover:text-[#0B192C]'
            }`}
          >
            Buusii Supporter
          </button>
        </div>
      </div>

      {portalMode === 'buusii_supporter' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={supporterLookup}
                  onChange={(e) => setSupporterLookup(e.target.value)}
                  placeholder="Member Code (BM-...) or Name"
                  className="w-60 rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs outline-none focus:border-[#0B192C]"
                />
              </div>
              <select
                value={ethMonth}
                onChange={(e) => setEthMonth(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B192C]"
              >
                {ETHIOPIAN_MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={ethYear}
                onChange={(e) => setEthYear(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono-tabular text-xs font-semibold text-[#0B192C]"
              >
                {[ethNow.year - 1, ethNow.year, ethNow.year + 1].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr} E.C.
                  </option>
                ))}
              </select>
            </div>
            <span className="font-mono-tabular text-xs font-semibold text-emerald-700">
              {visibleSupporterRows.length} supporter record(s)
            </span>
          </div>

          {visibleSupporterRows.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
              <MarkazCrest size={50} className="mx-auto mb-3" />
              <h4 className="font-display text-sm font-bold text-[#0B192C]">
                Buusii Sponsorship Verification
              </h4>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                Enter your Buusii Member Code (e.g. BM-001) or registered phone number above to check your monthly Sponsorship contributions.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {visibleSupporterRows.map((row) => (
                <div
                  key={row.sponsorId}
                  className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <span className="font-mono-tabular text-xs font-bold text-amber-700">
                        {row.memberCode}
                      </span>
                      <h4 className="font-display text-base font-bold text-[#0B192C]">
                        {row.fullName}
                      </h4>
                      <p className="text-xs text-slate-500">
                        {row.preferredBank} · {row.billingCycle}
                      </p>
                    </div>
                    <span
                      className={`rounded px-2.5 py-1 text-[11px] font-bold uppercase ${
                        row.status === 'Paid'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : row.status === 'Partial'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-red-50 text-red-700 border border-red-200'
                      }`}
                    >
                      {row.status}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg bg-slate-50 p-2.5">
                      <p className="text-slate-500">Commitment</p>
                      <p className="mt-0.5 font-mono-tabular font-bold text-[#0B192C]">
                        {formatETB(row.expectedETB, lang)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-emerald-50/70 p-2.5">
                      <p className="text-slate-500">Paid ({ethMonth})</p>
                      <p className="mt-0.5 font-mono-tabular font-bold text-emerald-700">
                        {formatETB(row.verifiedPaidETB, lang)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : displayChildren.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
          <MarkazCrest size={56} className="mx-auto mb-3" />
          <h3 className="font-display text-base font-bold text-[#0B192C]">
            {t(lang, 'nav_guardian_portal')}
          </h3>
          <p className="mx-auto mt-2 max-w-md text-xs text-slate-500">
            Your Google account ({user.email}) is signed in as Parent/Guardian. Ask the Markaz
            Registrar to link your student ID(s) in User Access Settings to view verified Hifz logs,
            attendance, published exams, and tuition statements.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {linkedChildren.length === 0 && isStaffPreviewer && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/60 px-4 py-3 text-xs">
              <span className="font-bold text-[#0B192C]">{t(lang, 'previewStudentLabel')}</span>
              <select
                value={previewStudentId}
                onChange={(e) => setPreviewStudentId(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B192C]"
              >
                {students.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.code} — {st.fullName}
                  </option>
                ))}
              </select>
            </div>
          )}
          {/* Two-Way Parent-Teacher Engagement & Mobile Sub-Tabs */}
          <div
            data-testid="guardian-engagement-tabs"
            className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-xs"
          >
            {(
              [
                { id: 'overview', label: '1. Overview & Invoices' },
                { id: 'excusals', label: '2. Absence Excusals' },
                { id: 'ptc', label: '3. Conference Slots' },
                { id: 'chat', label: "4. Mu'allim Chat" },
                { id: 'mobile', label: '5. Mobile & QR Gate Pass' },
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => {
                  setGuardianSubTab(sub.id);
                  setEngagementFeedback(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  guardianSubTab === sub.id
                    ? 'bg-[#0B192C] text-amber-300 shadow-xs'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-[#0B192C]'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>

          {engagementFeedback && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
              {engagementFeedback}
            </div>
          )}

          {displayChildren.map((child) => {
            const childHifz = hifzLogs.filter((l) => l.studentId === child.id).slice(0, 5);
            const childExams = exams.filter(
              (ex) => ex.studentId === child.id && ex.approvalStatus === 'published'
            );
            const childAtt = attendance.filter((a) => a.targetId === child.id);
            const presentPct =
              childAtt.length > 0
                ? Math.round(
                    (childAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length /
                      childAtt.length) *
                      100
                  )
                : 100;
            const childInvoices = invoices.filter((i) => i.studentId === child.id);
            const childExcusals = absenceExcusals.filter((ex) => ex.studentId === child.id);
            const childPtc = ptcBookings.filter((bk) => bk.studentId === child.id);
            const childMessages = parentMessages.filter((msg) => msg.studentId === child.id);

            return (
              <div
                key={child.id}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-3">
                    <MarkazCrest size={42} />
                    <div>
                      <p className="font-mono-tabular text-xs font-bold text-emerald-700">
                        {child.code}
                      </p>
                      <h3 className="font-display text-base font-bold text-[#0B192C]">
                        {child.fullName}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {child.halaqahGroup} •{' '}
                        {child.program ||
                          (child.sagantaaBarnootaa?.length
                            ? child.sagantaaBarnootaa.join(', ')
                            : child.currentSurah)}{' '}
                        (Juz {child.juzLevel}/30)
                      </p>
                    </div>
                  </div>
                  <div
                    className={`text-right font-mono-tabular rounded-lg px-3 py-1.5 ${
                      navFocus?.subMode === 'attendance' ? 'ring-2 ring-amber-400 bg-amber-50' : ''
                    }`}
                  >
                    <p className="text-xs text-slate-500">Attendance Rate</p>
                    <p className="text-lg font-bold text-emerald-700">{presentPct}%</p>
                  </div>
                </div>

                {guardianSubTab === 'overview' && (() => {
                  const monthlySummary = buildMonthlyGuardianSummary({
                    student: child,
                    monthYYYYMM: reportMonth,
                    attendance,
                    hifzLogs,
                    exams,
                  });
                  return (
                    <div className="space-y-4 text-xs">
                      {/* Automated Monthly Progress & Attendance Summary Card */}
                      <div
                        data-testid="guardian-monthly-progress-summary"
                        className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                          <div>
                            <h4 className="font-display text-xs font-bold text-[#0B192C]">
                              Automated Monthly Progress &amp; Attendance Summary
                            </h4>
                            <p className="text-[11px] text-slate-600">
                              Compiled automatically from Hifz logs, attendance sessions &amp; published exams.
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="month"
                              aria-label="Guardian report month"
                              value={reportMonth}
                              onChange={(e) => setReportMonth(e.target.value)}
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono-tabular text-xs font-semibold text-[#0B192C]"
                            />
                            <button
                              type="button"
                              data-testid="guardian-download-monthly-pdf-btn"
                              disabled={monthlyPdfBusy === child.id}
                              onClick={async () => {
                                setMonthlyPdfBusy(child.id);
                                try {
                                  await exportMonthlyGuardianSummaryPdf({
                                    lang,
                                    report: monthlySummary,
                                    tenantName: activeTenant.name,
                                    preparedBy: user.displayName,
                                  });
                                } finally {
                                  setMonthlyPdfBusy(null);
                                }
                              }}
                              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-[#0B192C] px-3 py-1 text-xs font-bold text-amber-300 hover:bg-[#122642] disabled:opacity-60 whitespace-nowrap"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>
                                {monthlyPdfBusy === child.id ? t(lang, 'loading') : 'Download Monthly PDF'}
                              </span>
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                            <p className="text-[11px] text-slate-500">Monthly Attendance</p>
                            <p className="mt-0.5 font-mono-tabular text-sm font-bold text-emerald-700">
                              {monthlySummary.attendanceRatePct}% ({monthlySummary.presentCount + monthlySummary.lateCount}/{monthlySummary.totalSessions})
                            </p>
                          </div>
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                            <p className="text-[11px] text-slate-500">Absent / Excused</p>
                            <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#0B192C]">
                              {monthlySummary.absentCount} / {monthlySummary.excusedCount}
                            </p>
                          </div>
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                            <p className="text-[11px] text-slate-500">Monthly Hifz Pages</p>
                            <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#0B192C]">
                              {monthlySummary.totalSabaqPages} pages ({monthlySummary.hifzEntriesCount} logs)
                            </p>
                          </div>
                          <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                            <p className="text-[11px] text-slate-500">Juz &amp; Exam Average</p>
                            <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#0B192C]">
                              Juz {monthlySummary.juzCompleted}/30 ·{' '}
                              {monthlySummary.averageExamScore !== null
                                ? `${monthlySummary.averageExamScore}/100`
                                : 'Pending'}
                            </p>
                          </div>
                        </div>

                        <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-700">
                          {lang === 'om' ? monthlySummary.summaryTextOm : monthlySummary.summaryTextEn}
                        </p>
                      </div>

                      <div className="grid gap-4 lg:grid-cols-3 text-xs">
                        <div
                          className={`rounded-xl p-2 ${
                            navFocus?.subMode === 'hifz' ? 'ring-2 ring-amber-400 bg-amber-50' : ''
                          }`}
                        >
                          <h4 className="mb-2 font-bold text-[#0B192C]">Recent Hifz Logs</h4>
                          {childHifz.map((l) => (
                            <div key={l.id} className="mb-1.5 rounded border border-slate-200 bg-slate-50 p-2">
                              <p className="font-semibold">
                                {l.date}: {l.currentSurah} — {l.sabaqRange}
                              </p>
                              <p className="text-emerald-700 font-semibold">{l.grade}</p>
                            </div>
                          ))}
                        </div>
                        <div
                          className={`rounded-xl p-2 ${
                            navFocus?.subMode === 'exams' ? 'ring-2 ring-amber-400 bg-amber-50' : ''
                          }`}
                        >
                          <h4 className="mb-2 font-bold text-[#0B192C]">Published Exam Results</h4>
                          {childExams.map((ex) => (
                            <div key={ex.id} className="mb-1.5 rounded border border-slate-200 bg-slate-50 p-2">
                              <p className="font-semibold">
                                {ex.examType} (Juz {ex.juzTested})
                              </p>
                              <p className="font-mono-tabular text-emerald-700 font-semibold">
                                {ex.totalScore}/100 ({ex.grade})
                              </p>
                            </div>
                          ))}
                        </div>
                        <div
                          className={`rounded-xl p-2 ${
                            navFocus?.subMode === 'finance' ? 'ring-2 ring-amber-400 bg-amber-50' : ''
                          }`}
                        >
                          <h4 className="mb-2 font-bold text-[#0B192C]">Tuition Statements</h4>
                          {childInvoices.map((inv) => (
                            <div key={inv.id} className="mb-1.5 rounded border border-slate-200 bg-slate-50 p-2">
                              <p className="font-mono-tabular font-semibold">{inv.period}</p>
                              <p className="font-mono-tabular">
                                Balance: {formatETB(inv.balance, lang)} ({inv.status})
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {guardianSubTab === 'excusals' && (
                  <div className="space-y-4 text-xs">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (excusalReason.trim().length < 3) return;
                        try {
                          await addDoc(collection(db, 'absenceExcusals'), {
                            tenantId: activeTenant.tenantId,
                            studentId: child.id,
                            studentCode: child.code,
                            studentName: child.fullName,
                            submittedByUid: user.uid,
                            guardianUid: user.uid,
                            guardianName: user.displayName,
                            date: excusalDate,
                            absenceDate: excusalDate,
                            session: excusalSession,
                            reasonCategory: excusalCategory,
                            reason: excusalReason.trim(),
                            reasonDetail: excusalReason.trim(),
                            status: 'submitted',
                            createdAt: new Date().toISOString(),
                          });
                          setExcusalReason('');
                          setEngagementFeedback(
                            `Submitted absence excusal note for ${child.fullName} (${excusalDate}).`
                          );
                        } catch (err) {
                          handleFirestoreError(err, OperationType.CREATE, 'absenceExcusals');
                        }
                      }}
                      className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4"
                    >
                      <input
                        type="date"
                        required
                        value={excusalDate}
                        onChange={(e) => setExcusalDate(e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono-tabular"
                      />
                      <select
                        value={excusalSession}
                        onChange={(e) =>
                          setExcusalSession(
                            e.target.value as
                              | 'fajr'
                              | 'morning'
                              | 'afternoon'
                              | 'maghrib'
                              | 'full_day'
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <option value="morning">Morning Halaqah</option>
                        <option value="afternoon">Afternoon Session</option>
                        <option value="fajr">Fajr Session</option>
                        <option value="maghrib">Maghrib Session</option>
                        <option value="full_day">Full Day</option>
                      </select>
                      <select
                        value={excusalCategory}
                        onChange={(e) =>
                          setExcusalCategory(
                            e.target.value as
                              | 'illness'
                              | 'family_travel'
                              | 'medical_appointment'
                              | 'other'
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <option value="illness">Illness / Fever</option>
                        <option value="medical_appointment">Medical Appointment</option>
                        <option value="family_travel">Family Travel</option>
                        <option value="other">Other Reason</option>
                      </select>
                      <button
                        type="submit"
                        className="rounded-lg bg-[#0B192C] px-4 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642]"
                      >
                        Submit Excusal Note
                      </button>
                      <input
                        required
                        minLength={3}
                        placeholder="Provide brief explanation for Mu'allim review..."
                        value={excusalReason}
                        onChange={(e) => setExcusalReason(e.target.value)}
                        className="sm:col-span-4 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      />
                    </form>
                    <div className="space-y-2">
                      {childExcusals.map((ex) => {
                        const rawEx = ex as AbsenceExcusalNote & { date?: string; reason?: string };
                        return (
                          <div
                            key={ex.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3"
                          >
                            <div>
                              <p className="font-mono-tabular font-bold text-[#0B192C]">
                                {ex.absenceDate || rawEx.date} · {ex.session || 'morning'}
                              </p>
                              <p className="text-slate-600">{ex.reasonDetail || rawEx.reason}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px] font-bold uppercase">
                                {ex.status}
                              </span>
                              {['super_admin', 'director', 'registrar', 'muallim'].includes(user.role) &&
                                ex.status === 'submitted' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void updateDoc(doc(db, 'absenceExcusals', ex.id), {
                                          status: 'approved',
                                          reviewedBy: user.uid,
                                          reviewedAt: new Date().toISOString(),
                                        })
                                      }
                                      className="rounded bg-emerald-700 px-2 py-1 text-[11px] font-bold text-white"
                                    >
                                      Approve
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void updateDoc(doc(db, 'absenceExcusals', ex.id), {
                                          status: 'declined',
                                          reviewedBy: user.uid,
                                          reviewedAt: new Date().toISOString(),
                                        })
                                      }
                                      className="rounded border border-red-300 px-2 py-1 text-[11px] font-semibold text-red-700"
                                    >
                                      Decline
                                    </button>
                                  </>
                                )}
                            </div>
                          </div>
                        );
                      })}
                      {childExcusals.length === 0 && (
                        <p className="text-slate-500">No absence excusal notes submitted yet.</p>
                      )}
                    </div>
                  </div>
                )}

                {guardianSubTab === 'ptc' && (
                  <div className="space-y-4 text-xs">
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const slotLabel = `${ptcSlotDate} · ${ptcSlotTime} (${ptcMode})`;
                        try {
                          await addDoc(collection(db, 'ptcBookings'), {
                            tenantId: activeTenant.tenantId,
                            studentId: child.id,
                            studentName: child.fullName,
                            bookedByUid: user.uid,
                            guardianUid: user.uid,
                            guardianName: user.displayName,
                            muallimId: child.halaqahId || 'staff-lead',
                            muallimName: ptcMuallimName.trim(),
                            slotDate: ptcSlotDate,
                            slotTime: ptcSlotTime,
                            slotLabel,
                            mode: ptcMode,
                            topic: ptcTopic.trim() || 'Hifz review',
                            status: 'requested',
                            createdAt: new Date().toISOString(),
                          });
                          setEngagementFeedback(
                            `Requested Parent-Teacher Conference slot (${slotLabel}) with ${ptcMuallimName}.`
                          );
                        } catch (err) {
                          handleFirestoreError(err, OperationType.CREATE, 'ptcBookings');
                        }
                      }}
                      className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4"
                    >
                      <input
                        required
                        value={ptcMuallimName}
                        onChange={(e) => setPtcMuallimName(e.target.value)}
                        placeholder="Mu'allim Name"
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        type="date"
                        required
                        value={ptcSlotDate}
                        onChange={(e) => setPtcSlotDate(e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-mono-tabular"
                      />
                      <select
                        value={ptcSlotTime}
                        onChange={(e) => setPtcSlotTime(e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <option value="09:00 EAT">09:00 EAT</option>
                        <option value="11:30 EAT">11:30 EAT</option>
                        <option value="16:00 EAT">16:00 EAT</option>
                        <option value="18:30 EAT">18:30 EAT</option>
                      </select>
                      <select
                        value={ptcMode}
                        onChange={(e) =>
                          setPtcMode(e.target.value as 'in_person' | 'video_call' | 'phone')
                        }
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <option value="in_person">In-Person Campus</option>
                        <option value="video_call">Video Call</option>
                        <option value="phone">Phone Call</option>
                      </select>
                      <input
                        required
                        value={ptcTopic}
                        onChange={(e) => setPtcTopic(e.target.value)}
                        placeholder="Discussion agenda..."
                        className="sm:col-span-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-[#0B192C] px-4 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642]"
                      >
                        Book Conference Slot
                      </button>
                    </form>
                    <div className="space-y-2">
                      {childPtc.map((bk) => (
                        <div
                          key={bk.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3"
                        >
                          <div>
                            <p className="font-bold text-[#0B192C]">
                              {bk.muallimName} · <span className="font-mono-tabular">{bk.slotDate} {bk.slotTime}</span>
                            </p>
                            <p className="text-slate-600">{bk.topic}</p>
                          </div>
                          <span className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px] font-bold uppercase">
                            {bk.status}
                          </span>
                        </div>
                      ))}
                      {childPtc.length === 0 && (
                        <p className="text-slate-500">No conference slots booked yet.</p>
                      )}
                    </div>
                  </div>
                )}

                {guardianSubTab === 'chat' && (
                  <div className="space-y-4 text-xs">
                    <div className="max-h-60 overflow-y-auto space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      {childMessages.map((msg) => {
                        const rawMsg = msg as GuardianTeacherMessage & { message?: string };
                        return (
                          <div key={msg.id} className="rounded-lg border border-slate-200 bg-white p-2.5">
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span className="font-bold text-[#0B192C]">
                                {msg.senderName} ({msg.senderRole})
                              </span>
                              <span className="font-mono-tabular">
                                {msg.createdAt.slice(0, 16).replace('T', ' ')}
                              </span>
                            </div>
                            <p className="mt-1 text-slate-700">{msg.body || rawMsg.message}</p>
                          </div>
                        );
                      })}
                      {childMessages.length === 0 && (
                        <p className="text-slate-500">
                          Start a real-time message thread with {child.halaqahGroup} Mu’allim.
                        </p>
                      )}
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!chatText.trim()) return;
                        try {
                          await addDoc(collection(db, 'parentTeacherMessages'), {
                            tenantId: activeTenant.tenantId,
                            studentId: child.id,
                            studentName: child.fullName,
                            senderUid: user.uid,
                            senderName: user.displayName,
                            senderRole: user.role,
                            message: chatText.trim(),
                            body: chatText.trim(),
                            channel: 'in_app',
                            createdAt: new Date().toISOString(),
                          });
                          setChatText('');
                        } catch (err) {
                          handleFirestoreError(err, OperationType.CREATE, 'parentTeacherMessages');
                        }
                      }}
                      className="flex gap-2"
                    >
                      <input
                        required
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        placeholder={`Message ${child.halaqahGroup} Mu'allim...`}
                        className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                      />
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-4 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642]"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span>Send</span>
                      </button>
                    </form>
                  </div>
                )}

                {guardianSubTab === 'mobile' && (
                  <div className="grid gap-4 md:grid-cols-2 text-xs">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                      <div className="flex items-center gap-2 font-bold text-[#0B192C]">
                        <Smartphone className="h-4 w-4 text-emerald-700" />
                        <span>Capacitor iOS / Android &amp; Biometric Readiness</span>
                      </div>
                      <p className="text-slate-600">
                        Guardian app bundle configured for <span className="font-mono-tabular">{activeTenant.slug}.ilmcore.cloud</span> with WebAuthn biometric passkeys and push milestone alerts.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            if (typeof Notification !== 'undefined' && Notification.requestPermission) {
                              const perm = await Notification.requestPermission();
                              setMobilePushReady(perm === 'granted');
                            } else {
                              setMobilePushReady(true);
                            }
                          }}
                          className="rounded-lg bg-[#0B192C] px-3 py-1.5 text-xs font-bold text-amber-300"
                        >
                          {mobilePushReady ? 'Push Alerts Enabled' : 'Enable Push Alerts'}
                        </button>
                        <span className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono-tabular text-[11px] font-semibold">
                          Biometrics: {typeof window !== 'undefined' && 'PublicKeyCredential' in window ? 'WebAuthn Ready' : 'PIN Fallback'}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-bold text-[#0B192C]">
                          <QrCode className="h-4 w-4 text-[#0B192C]" />
                          <span>Campus QR Gate Check-In Pass</span>
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            const payload = JSON.stringify({
                              tenant: activeTenant.tenantId,
                              studentCode: child.code,
                              studentName: child.fullName,
                              issuedAt: new Date().toISOString().slice(0, 10),
                            });
                            const dataUrl = await QRCode.toDataURL(payload, { width: 160, margin: 1 });
                            setQrGateUrl(dataUrl);
                          }}
                          className="rounded-lg border border-[#0B192C] bg-white px-3 py-1 text-[11px] font-bold text-[#0B192C]"
                        >
                          Generate Gate QR
                        </button>
                      </div>
                      {qrGateUrl ? (
                        <div className="flex items-center gap-3">
                          <img
                            src={qrGateUrl}
                            alt={`Gate QR for ${child.code}`}
                            className="h-24 w-24 rounded border border-slate-300 bg-white p-1"
                          />
                          <div className="text-[11px] text-slate-600">
                            <p className="font-mono-tabular font-bold text-[#0B192C]">{child.code}</p>
                            <p>Present at {activeTenant.name} campus gate scanner.</p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-slate-500">
                          Click &ldquo;Generate Gate QR&rdquo; to mint a live scannable check-in QR code.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 3. LIBRARY & LEARNING RESOURCES MODULE
 * ========================================================================== */
export const LibraryModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  books: Book[];
  bookLoans: BookLoan[];
  students: Student[];
  navFocus?: NavFocusState | null;
}> = ({ lang, user, books, bookLoans, students, navFocus }) => {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [category, setCategory] = useState('Tafsir & Tajweed');
  const [accessionCode, setAccessionCode] = useState('');
  const [copies, setCopies] = useState('5');
  const [loanBookId, setLoanBookId] = useState('');
  const [borrowerId, setBorrowerId] = useState('');
  const [loanFilter, setLoanFilter] = useState<'all' | 'borrowed' | 'overdue'>('all');

  useEffect(() => {
    if (!navFocus || (navFocus.subItemId !== 'lib_inv' && navFocus.menuId !== 'menu_library')) return;
    if (navFocus.subMode === 'overdue') {
      setLoanFilter('overdue');
    } else if (navFocus.subMode === 'borrowed') {
      setLoanFilter('borrowed');
    } else {
      setLoanFilter('all');
    }
  }, [navFocus]);

  const todayStr = todayISOEthiopia();
  const canManage = ['super_admin', 'director', 'librarian'].includes(user.role);

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Math.max(1, Number(copies) || 1);
    try {
      await addDoc(collection(db, 'books'), {
        title: title.trim(),
        author: author.trim(),
        category,
        language: lang,
        accessionCode: accessionCode.trim().toUpperCase(),
        totalCopies: num,
        availableCopies: num,
      });
      setTitle('');
      setAuthor('');
      setAccessionCode('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'books');
    }
  };

  const handleIssueLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const bk = books.find((b) => b.id === loanBookId);
    const st = students.find((s) => s.id === borrowerId);
    if (!bk || !st || bk.availableCopies <= 0) return;
    try {
      const due = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
      await addDoc(collection(db, 'bookLoans'), {
        bookId: bk.id,
        bookTitle: bk.title,
        accessionCode: bk.accessionCode,
        borrowerId: st.id,
        borrowerName: st.fullName,
        borrowerType: 'student',
        issuedAt: todayISOEthiopia(),
        dueAt: due,
        status: 'borrowed',
        issuedBy: user.uid,
      });
      await updateDoc(doc(db, 'books', bk.id), {
        availableCopies: increment(-1),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'bookLoans');
    }
  };

  const handleReturnLoan = async (loan: BookLoan) => {
    try {
      await updateDoc(doc(db, 'bookLoans', loan.id), {
        status: 'returned',
        returnedAt: todayISOEthiopia(),
      });
      await updateDoc(doc(db, 'books', loan.bookId), {
        availableCopies: increment(1),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `bookLoans/${loan.id}`);
    }
  };

  return (
    <div className="space-y-6">
      {canManage && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleAddBook}
            className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3"
          >
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">Add Library Book</h3>
            <div className="grid gap-2.5 sm:grid-cols-2">
              <input
                required
                placeholder="Book Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <input
                placeholder="Author"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="Accession Code (e.g. LIB-001)"
                value={accessionCode}
                onChange={(e) => setAccessionCode(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs uppercase"
              />
              <input
                type="number"
                min={1}
                value={copies}
                onChange={(e) => setCopies(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white"
            >
              Add to Catalogue
            </button>
          </form>

          <form
            onSubmit={handleIssueLoan}
            className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3"
          >
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">Issue Book Loan</h3>
            <select
              required
              value={loanBookId}
              onChange={(e) => setLoanBookId(e.target.value)}
              className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            >
              <option value="">Select Available Book...</option>
              {books
                .filter((b) => b.availableCopies > 0)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.accessionCode} — {b.title} ({b.availableCopies} avail)
                  </option>
                ))}
            </select>
            <select
              required
              value={borrowerId}
              onChange={(e) => setBorrowerId(e.target.value)}
              className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            >
              <option value="">Select Student Borrower...</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.fullName}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-lg bg-[#C49A45] px-4 py-2 text-xs font-bold text-[#0B3D2E]"
            >
              Issue 14-Day Loan
            </button>
          </form>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
          <h4 className="mb-3 font-display text-sm font-bold text-[#0B3D2E]">
            Catalogue ({books.length})
          </h4>
          <div className="divide-y divide-[#EAF3ED] text-xs">
            {books.map((b) => (
              <div key={b.id} className="flex justify-between py-2.5">
                <div>
                  <p className="font-semibold">{b.title}</p>
                  <p className="text-[#4A6355]">
                    {b.accessionCode} • {b.author}
                  </p>
                </div>
                <span className="font-mono-tabular font-bold text-[#145A32]">
                  {b.availableCopies}/{b.totalCopies}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-sm font-bold text-[#0B3D2E]">
              {loanFilter === 'overdue'
                ? 'Overdue Books'
                : loanFilter === 'borrowed'
                  ? 'Active Borrowed Loans'
                  : 'Active & Returned Loans'}{' '}
              (
              {
                bookLoans.filter((ln) => {
                  if (loanFilter === 'borrowed') return ln.status === 'borrowed';
                  if (loanFilter === 'overdue') return ln.status === 'borrowed' && ln.dueAt < todayStr;
                  return true;
                }).length
              }
              )
            </h4>
            <div className="flex gap-1">
              {(['all', 'borrowed', 'overdue'] as const).map((lf) => (
                <button
                  key={lf}
                  type="button"
                  onClick={() => setLoanFilter(lf)}
                  className={`rounded-md px-2 py-1 text-[11px] font-bold capitalize ${
                    loanFilter === lf
                      ? 'bg-[#145A32] text-white'
                      : 'border border-[#D6E3DA] bg-[#F9FBF9] text-[#334E3F]'
                  }`}
                >
                  {lf}
                </button>
              ))}
            </div>
          </div>
          <div className="divide-y divide-[#EAF3ED] text-xs">
            {bookLoans
              .filter((ln) => {
                if (loanFilter === 'borrowed') return ln.status === 'borrowed';
                if (loanFilter === 'overdue') return ln.status === 'borrowed' && ln.dueAt < todayStr;
                return true;
              })
              .map((ln) => {
                const isOverdue = ln.status === 'borrowed' && ln.dueAt < todayStr;
                return (
              <div key={ln.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-semibold">{ln.bookTitle}</p>
                  <p className={`text-xs ${isOverdue ? 'font-bold text-red-700' : 'text-[#4A6355]'}`}>
                    {ln.borrowerName} • Due {ln.dueAt} {isOverdue ? '(OVERDUE)' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="uppercase font-semibold">{ln.status}</span>
                  {canManage && ln.status === 'borrowed' && (
                    <button
                      type="button"
                      onClick={() => handleReturnLoan(ln)}
                      className="rounded bg-[#EAF3ED] px-2 py-1 text-[11px] font-bold text-[#145A32]"
                    >
                      Return
                    </button>
                  )}
                </div>
              </div>
                );
              })}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. CERTIFICATES & GRADUATION MODULE (Official Template + Auto-Fill + QR + Archive)
 * ========================================================================== */
function mapGradeToArabicCertificateLabel(grade: string): string {
  const g = (grade || '').toLowerCase();
  if (g.includes('mumtaz') || g.includes('excellent')) return 'ممتاز';
  if (g.includes('jayyid jiddan') || g.includes('very good')) return 'جيد جداً';
  if (g.includes('jayyid') || g.includes('good')) return 'جيد';
  if (g.includes('maqbul') || g.includes('pass')) return 'مقبول';
  return grade || 'ممتاز';
}

export const CertificatesModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  certificates: Certificate[];
  hifzLogs?: HifzLog[];
  exams?: ExamRecord[];
  attendance?: AttendanceRecord[];
  studentDocuments?: StudentDocument[];
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  user,
  students,
  certificates,
  hifzLogs = [],
  exams = [],
  attendance = [],
  studentDocuments = [],
  navFocus,
}) => {
  const [studentQuery, setStudentQuery] = useState('');
  const [studentId, setStudentId] = useState(students[0]?.id || '');
  const [graduationBatch, setGraduationBatch] = useState('BATCH1447');
  const [totalJuzCompleted, setTotalJuzCompleted] = useState('30');
  const [finalGrade, setFinalGrade] = useState('Mumtaz');
  const [completionDate, setCompletionDate] = useState(todayISOEthiopia());
  const [previewCert, setPreviewCert] = useState<Certificate | null>(null);
  const [qrUrl, setQrUrl] = useState<string>('');
  const [statusNotice, setStatusNotice] = useState<string>('');
  const [busyPdfId, setBusyPdfId] = useState<string>('');

  const canIssue = ['super_admin', 'director', 'registrar', 'examiner'].includes(user.role);

  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) => s.fullName.toLowerCase().includes(q) || s.code.toLowerCase().includes(q)
    );
  }, [students, studentQuery]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === studentId) || null,
    [students, studentId]
  );

  // Automatic field derivation whenever a student is selected by Name or AFQ ID
  useEffect(() => {
    if (!selectedStudent) return;
    const stuExams = exams
      .filter((ex) => ex.studentId === selectedStudent.id)
      .slice()
      .sort((a, b) => (b.examDate || '').localeCompare(a.examDate || ''));
    const scored = stuExams.filter(
      (ex) => ex.attendanceState !== 'absent' && ex.attendanceState !== 'exempt'
    );
    const derivedJuz = selectedStudent.juzLevel > 0 ? selectedStudent.juzLevel : 30;
    setTotalJuzCompleted(String(Math.min(30, Math.max(1, derivedJuz))));

    if (scored.length > 0) {
      const avg = Math.round(
        scored.reduce((sum, ex) => sum + (Number(ex.totalScore) || 0), 0) / scored.length
      );
      setFinalGrade(computeExamGrade(avg));
      setCompletionDate(scored[0].examDate || todayISOEthiopia());
    } else {
      const stuLogs = hifzLogs.filter((l) => l.studentId === selectedStudent.id);
      const mumtazLogs = stuLogs.filter((l) => l.grade === 'Mumtaz').length;
      setFinalGrade(
        stuLogs.length > 0 && mumtazLogs / stuLogs.length >= 0.5 ? 'Mumtaz' : 'Jayyid Jiddan'
      );
      setCompletionDate(todayISOEthiopia());
    }
  }, [selectedStudent?.id, exams, hifzLogs]);

  const handleIssueCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    const st = selectedStudent;
    if (!st) return;
    const cleanBatch = graduationBatch.replace(/[^A-Z0-9]/gi, '').toUpperCase() || '2026';
    const issuedAt = completionDate || todayISOEthiopia();
    setStatusNotice('');
    try {
      const certificateNo = await getNextSequentialCode('certificates', 'AFQ-CERT', cleanBatch);
      const token = generateVerificationToken();
      const juzNum = Math.min(30, Math.max(1, Number(totalJuzCompleted) || 30));

      const certPayload: Omit<Certificate, 'id'> = {
        certificateNo,
        studentId: st.id,
        studentName: st.fullName,
        studentCode: st.code,
        graduationBatch: cleanBatch,
        track: st.track,
        totalJuzCompleted: juzNum,
        finalGrade,
        issuedAt,
        verificationToken: token,
        status: 'active',
        approvedBy: user.uid,
      };

      const ref = await addDoc(collection(db, 'certificates'), certPayload);

      const qrDataUrl = await generateQrDataUrl(token, true);
      const createdCert: Certificate = { id: ref.id, ...certPayload };

      // Build PDF bytes/DataURL cleanly for permanent background archival
      const { fileName, pdfDataUrl } = await exportStudentCertificatePdf({
        certificate: createdCert,
        qrDataUrl,
        studentPhotoDataUrl: st.photoUrl || null,
      });

      const archived = await archiveGeneratedReportInBackground({
        profile: user,
        reportType: 'certificate',
        title: `Graduation Certificate (${certificateNo}) — ${st.fullName}`,
        studentId: st.id,
        studentCode: st.code,
        studentName: st.fullName,
        track: st.track,
        halaqahId: st.halaqahId,
        halaqahGroup: st.halaqahGroup,
        verificationToken: token,
        issuedAt,
        fileName,
        certificateNo,
        graduationBatch: cleanBatch,
        totalJuzCompleted: juzNum,
        scoreSummary: `${finalGrade} · ${juzNum}/30 Juz`,
        summaryData: {
          certificateNo,
          finalGrade,
          graduationBatch: cleanBatch,
          totalJuzCompleted: juzNum,
          track: st.track,
          approvedBy: user.displayName || user.email || user.uid,
        },
        pdfDataUrl,
      });

      await logAuditEvent({
        actorRole: user.role,
        action: 'ISSUE_CERTIFICATE',
        entity: 'certificates',
        entityId: ref.id,
        summary: `Issued certificate ${certificateNo} for ${st.code} (Verify: ${token})`,
      });

      setQrUrl(qrDataUrl);
      setPreviewCert(createdCert);
      setStatusNotice(
        archived.archived
          ? `Certificate ${certificateNo} issued, downloaded & permanently archived (${archived.archiveCode}) with QR Verification.`
          : `Certificate ${certificateNo} issued with QR Verification Token ${token}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'certificates');
    }
  };

  const openCertPreview = async (cert: Certificate) => {
    const dataUrl = await generateQrDataUrl(cert.verificationToken, true);
    setQrUrl(dataUrl);
    setPreviewCert(cert);
  };

  const handleDownloadCertificatePdf = async (cert: Certificate) => {
    setBusyPdfId(cert.id);
    setStatusNotice('');
    try {
      const qrDataUrl = await generateQrDataUrl(cert.verificationToken, true);
      const st = students.find((s) => s.id === cert.studentId);
      const { fileName, pdfDataUrl } = await exportStudentCertificatePdf({
        certificate: cert,
        qrDataUrl,
        studentPhotoDataUrl: st?.photoUrl || null,
      });

      if (canIssue) {
        const archived = await archiveGeneratedReportInBackground({
          profile: user,
          reportType: 'certificate',
          title: `Graduation Certificate (${cert.certificateNo}) — ${cert.studentName}`,
          studentId: cert.studentId,
          studentCode: cert.studentCode,
          studentName: cert.studentName,
          track: cert.track,
          halaqahId: st?.halaqahId,
          halaqahGroup: st?.halaqahGroup,
          verificationToken: cert.verificationToken,
          issuedAt: cert.issuedAt,
          fileName,
          certificateNo: cert.certificateNo,
          graduationBatch: cert.graduationBatch,
          totalJuzCompleted: cert.totalJuzCompleted,
          scoreSummary: `${cert.finalGrade} · ${cert.totalJuzCompleted}/30 Juz`,
          summaryData: {
            certificateNo: cert.certificateNo,
            finalGrade: cert.finalGrade,
            graduationBatch: cert.graduationBatch,
            totalJuzCompleted: cert.totalJuzCompleted,
            track: cert.track,
            approvedBy: cert.approvedBy,
          },
          pdfDataUrl,
        });
        setStatusNotice(
          archived.archived
            ? `Certificate PDF exported & synced to Archived Reports (${archived.archiveCode}).`
            : `Certificate PDF exported (${cert.certificateNo}).`
        );
      }
    } finally {
      setBusyPdfId('');
    }
  };

  const handleExportCertificatesCsv = () => {
    downloadCsvClient(
      `alfurqaan-certificates-${todayISOEthiopia()}.csv`,
      [
        'Certificate No',
        'Student Code',
        'Student Name',
        'Track',
        'Juz',
        'Final Grade',
        'Batch',
        'Issued At',
        'Verification Token',
        'Verification URL',
        'Status',
      ],
      certificates.map((c) => [
        c.certificateNo,
        c.studentCode,
        c.studentName,
        c.track,
        c.totalJuzCompleted,
        c.finalGrade,
        c.graduationBatch,
        c.issuedAt,
        c.verificationToken,
        buildVerificationUrl(c.verificationToken),
        c.status,
      ])
    );
  };

  const handleRevoke = async (cert: Certificate) => {
    try {
      await updateDoc(doc(db, 'certificates', cert.id), {
        status: 'revoked',
        revocationReason: 'Administrative revocation',
      });
      await setDoc(
        doc(db, 'publicCertificates', cert.verificationToken),
        { status: 'revoked' },
        { merge: true }
      );
      await logAuditEvent({
        actorRole: user.role,
        action: 'REVOKE_CERTIFICATE',
        entity: 'certificates',
        entityId: cert.id,
        summary: `Revoked certificate ${cert.certificateNo}`,
        reason: 'Administrative revocation',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `certificates/${cert.id}`);
    }
  };

  return (
    <div className="space-y-6">
      {statusNotice && (
        <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      {canIssue && (
        <form
          onSubmit={handleIssueCertificate}
          className="rounded-2xl border border-[#E7E2D8] bg-[#FFFDF9] p-5 sm:p-6 space-y-4 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2D8] pb-3.5">
            <div className="flex items-center gap-3">
              <MarkazCrest size={42} />
              <div>
                <h3 className="font-display text-base font-bold text-[#0B3D2E]">
                  {t(lang, 'issueCertificate')} — Automatic Template Builder
                </h3>
                <p className="text-xs text-[#4A6355]">
                  Select student by Name or AFQ ID to auto-populate photo, Juz, exam grade, completion date & QR
                </p>
              </div>
            </div>
            {selectedStudent && (
              <div className="flex items-center gap-2.5 rounded-xl border border-[#E7E2D8] bg-[#FAF8F5] px-3 py-1.5">
                {selectedStudent.photoUrl ? (
                  <img
                    src={selectedStudent.photoUrl}
                    alt={selectedStudent.fullName}
                    className="h-9 w-8 rounded border border-[#C49A45] object-cover bg-white"
                  />
                ) : (
                  <div className="h-9 w-8 rounded border border-dashed border-[#C49A45] bg-white flex items-center justify-center text-[9px] font-bold text-[#0B3D2E]">
                    {getInitials(selectedStudent.fullName)}
                  </div>
                )}
                <div className="text-[11px]">
                  <p className="font-bold text-[#0B3D2E]">{selectedStudent.fullName}</p>
                  <p className="font-mono-tabular text-[#4A6355]">
                    {selectedStudent.code} · {selectedStudent.photoUrl ? 'Reg Photo Ready' : 'No Reg Photo'}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#4A6355]">
                Search Name or Student ID
              </label>
              <input
                type="text"
                value={studentQuery}
                onChange={(e) => setStudentQuery(e.target.value)}
                placeholder="Type Name or AFQ-..."
                className="w-full rounded-xl border border-[#D6E3DA] bg-white px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#4A6355]">
                Selected Student *
              </label>
              <select
                required
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full rounded-xl border border-[#D6E3DA] bg-white px-3 py-2 text-xs font-semibold text-[#0B3D2E]"
              >
                <option value="">Select Eligible Student...</option>
                {filteredStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#4A6355]">
                Graduation Batch
              </label>
              <input
                required
                placeholder="BATCH1447"
                value={graduationBatch}
                onChange={(e) => setGraduationBatch(e.target.value)}
                className="w-full rounded-xl border border-[#D6E3DA] bg-white px-3 py-2 text-xs uppercase font-mono-tabular"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#4A6355]">
                Juz Completed (1–30)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={totalJuzCompleted}
                onChange={(e) => setTotalJuzCompleted(e.target.value)}
                className="w-full rounded-xl border border-[#D6E3DA] bg-white px-3 py-2 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-[#4A6355]">
                Grade & Completion Date
              </label>
              <div className="flex gap-1.5">
                <input
                  value={finalGrade}
                  onChange={(e) => setFinalGrade(e.target.value)}
                  className="w-1/2 rounded-xl border border-[#D6E3DA] bg-white px-2.5 py-2 text-xs font-semibold"
                />
                <input
                  type="date"
                  value={completionDate}
                  onChange={(e) => setCompletionDate(e.target.value)}
                  className="w-1/2 rounded-xl border border-[#D6E3DA] bg-white px-2 py-2 text-[11px] font-mono-tabular"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-[#4A6355]">
              Uses the official signed Al-Furqaan A4 graduation template and registration profile photo automatically.
            </p>
            <button
              type="submit"
              disabled={!studentId}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0B3D2E] hover:bg-[#145A32] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50 shadow-xs"
            >
              <CheckCircle2 className="h-4 w-4 text-[#E6C573]" />
              <span>Approve, Generate PDF & Archive Certificate</span>
            </button>
          </div>
        </form>
      )}

      {/* Official Template Graduation Certificate Preview */}
      {previewCert &&
        (() => {
          const certStudent = students.find((s) => s.id === previewCert.studentId);
          const regPhoto = certStudent?.photoUrl?.trim() || null;
          return (
            <div className="print-container rounded-2xl border border-[#E7E2D8] bg-[#FFFDF9] p-4 sm:p-6 space-y-4 shadow-md">
              <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#E7E2D8] pb-3">
                <div>
                  <h4 className="font-display text-sm font-bold text-[#0B3D2E]">
                    Official Graduation Certificate — {previewCert.studentName}
                  </h4>
                  <p className="text-xs font-mono-tabular text-[#4A6355]">
                    {previewCert.certificateNo} · Verify Token: {previewCert.verificationToken}
                  </p>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    disabled={busyPdfId === previewCert.id}
                    onClick={() => void handleDownloadCertificatePdf(previewCert)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B3D2E] hover:bg-[#145A32] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-60"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#E6C573]" />
                    <span>{t(lang, 'exportCertificatePdf')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#145A32]/40 bg-[#EAF3ED] px-3.5 py-2 text-xs font-bold text-[#145A32]"
                  >
                    <Printer className="h-3.5 w-3.5" /> {t(lang, 'printReport')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewCert(null)}
                    className="rounded-xl border border-[#D6E3DA] bg-white px-3 py-2 text-xs font-semibold text-[#4A6355]"
                  >
                    Close
                  </button>
                </div>
              </div>

              {/* Official A4 Landscape Certificate Surface matching exact template geometry */}
              <div className="relative mx-auto w-full max-w-[1000px] aspect-[1280/904] overflow-hidden rounded-xl border border-[#C49A45]/60 bg-[#FAF7F0] shadow-lg select-none">
                <img
                  src="/assets/aistudio/certificate_with_signatures__1__1337942d.png"
                  alt="Official Al-Furqaan Graduation Certificate Template"
                  className="h-full w-full object-cover"
                />

                {/* 1. Registration Profile Photo inside top-left STUDENT PHOTO gold border */}
                <div
                  className="absolute overflow-hidden rounded bg-white flex flex-col items-center justify-center"
                  style={{ left: '5.6%', top: '7.9%', width: '11.6%', height: '18.3%' }}
                >
                  {regPhoto ? (
                    <img
                      src={regPhoto}
                      alt={previewCert.studentName}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-[#F4F8F5] text-center p-1">
                      <span className="font-display text-lg sm:text-2xl font-bold text-[#0B3D2E]">
                        {getInitials(previewCert.studentName)}
                      </span>
                      <span className="font-mono-tabular text-[8px] sm:text-[10px] font-semibold text-[#C49A45] mt-0.5">
                        {previewCert.studentCode}
                      </span>
                    </div>
                  )}
                </div>

                {/* 2. Auto-filled [ STUDENT FULL NAME ] banner */}
                <div
                  className="absolute flex items-center justify-center bg-[#FCFBF7] px-2"
                  style={{ left: '22.5%', top: '39.0%', width: '55%', height: '4.4%' }}
                >
                  <span className="font-display text-xs sm:text-lg md:text-2xl font-extrabold tracking-wide text-[#0B3D2E] uppercase truncate">
                    {previewCert.studentName}
                  </span>
                </div>

                {/* 3. Auto-filled English Grade & Completion Date sentence */}
                <div
                  className="absolute flex items-center justify-center bg-[#FAF7F0] px-2 text-center"
                  style={{ left: '3.6%', top: '57.1%', width: '45.0%', height: '5.7%' }}
                >
                  <p className="font-serif text-[8px] sm:text-[11px] md:text-[13px] leading-snug text-[#182430]">
                    The student has been awarded the grade of{' '}
                    <strong className="text-[#0B3D2E]">{previewCert.finalGrade}</strong> (
                    {previewCert.totalJuzCompleted} Juz) on{' '}
                    <strong className="font-mono-tabular text-[#0B3D2E]">{previewCert.issuedAt}</strong>.
                  </p>
                </div>

                {/* 4. Auto-filled Arabic Grade & Completion Date patch */}
                <div
                  dir="rtl"
                  className="font-arabic absolute flex items-center justify-center bg-[#FAF7F0] px-2 text-center"
                  style={{ left: '51.4%', top: '51.8%', width: '42.4%', height: '3.9%' }}
                >
                  <p className="text-[9px] sm:text-[12px] md:text-[14px] font-bold text-[#182430] truncate">
                    وقد مُنِحَ تقديراً بالدرجة ({mapGradeToArabicCertificateLabel(previewCert.finalGrade)}) بتاريخ{' '}
                    {previewCert.issuedAt}.
                  </p>
                </div>

                {/* 5. Certificate No. & Issue Date over dotted bottom-left lines */}
                <div
                  className="absolute flex items-center bg-[#F6F9FC] px-1"
                  style={{ left: '15.3%', top: '79.5%', width: '9.8%', height: '2.6%' }}
                >
                  <span className="font-mono-tabular text-[7px] sm:text-[9.5px] font-bold text-[#0B3D2E] truncate">
                    {previewCert.certificateNo}
                  </span>
                </div>
                <div
                  className="absolute flex items-center bg-[#F6F9FC] px-1"
                  style={{ left: '36.0%', top: '79.5%', width: '9.2%', height: '2.6%' }}
                >
                  <span className="font-mono-tabular text-[7px] sm:text-[9.5px] font-bold text-[#0B3D2E] truncate">
                    {previewCert.issuedAt}
                  </span>
                </div>

                {/* 6. Unique Verification QR Code in clear parchment space above bottom center crest */}
                {qrUrl && (
                  <div
                    className="absolute rounded border border-[#C49A45] bg-white p-1 flex flex-col items-center justify-center shadow-xs"
                    style={{ left: '45.8%', top: '61.3%', width: '8.4%' }}
                  >
                    <img src={qrUrl} alt="Verify Certificate QR" className="w-full aspect-square object-contain" />
                    <span className="font-mono-tabular text-[5px] sm:text-[6.5px] font-bold text-[#0B3D2E] leading-none mt-0.5 truncate max-w-full">
                      {previewCert.verificationToken.slice(0, 12)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

      {/* Certificates Ledger Table */}
      <div className="print-container overflow-hidden rounded-2xl border border-[#E7E2D8] bg-[#FFFDF9] shadow-xs">
        <div className="p-4 sm:p-5 pb-0">
          <PrintSchoolHeader
            lang={lang}
            documentTitle={t(lang, 'certificateTitle')}
            subtitle={`Issued Certificates: ${certificates.length}`}
          />
          <div className="no-print flex flex-wrap items-center justify-between gap-2 pb-3.5">
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'certificateTitle')} ({certificates.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCertificatesCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6E3DA] bg-white px-3 py-1.5 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{t(lang, 'exportCertificateCsv')}</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{t(lang, 'printReport')}</span>
              </button>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E7E2D8] bg-[#F3F7F4] text-[#4A6355]">
              <tr>
                <th className="px-4 py-3 font-semibold">Certificate #</th>
                <th className="px-4 py-3 font-semibold">Student</th>
                <th className="px-4 py-3 font-semibold">QR Verify Token</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="no-print px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E2D8] bg-white">
              {certificates.map((cert) => (
                <tr key={cert.id} className="hover:bg-[#FAF8F5]">
                  <td className="px-4 py-3 font-mono-tabular font-bold text-[#145A32]">
                    {cert.certificateNo}
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#0E2419]">
                    {cert.studentName} ({cert.totalJuzCompleted} Juz · {cert.finalGrade})
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-[#4A6355]">
                    {cert.verificationToken}
                  </td>
                  <td className="px-4 py-3 uppercase font-semibold">{cert.status}</td>
                  <td className="no-print px-4 py-3 text-right space-x-2">
                    <button
                      type="button"
                      disabled={busyPdfId === cert.id}
                      onClick={() => void handleDownloadCertificatePdf(cert)}
                      className="rounded-lg border border-[#C49A45]/60 bg-[#FBF8EE] px-2.5 py-1 text-[11px] font-bold text-[#7A5915] hover:bg-[#F5E9C9] disabled:opacity-50"
                    >
                      {busyPdfId === cert.id ? 'Generating...' : t(lang, 'exportCertificatePdf')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void openCertPreview(cert)}
                      className="rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] px-2.5 py-1 text-[11px] font-bold text-[#145A32] hover:bg-[#DCECE2]"
                    >
                      View & Print
                    </button>
                    {(user.role === 'super_admin' || user.role === 'director') &&
                      cert.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => void handleRevoke(cert)}
                          className="rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                        >
                          Revoke
                        </button>
                      )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 pb-4">
          <PrintSchoolFooter lang={lang} />
        </div>
      </div>

      {/* Unified Academic Transcript & Official Student ID Card */}
      <div
        id="student-a4-vault"
        className={`scroll-mt-24 rounded-xl ${
          navFocus?.anchorId === 'student-a4-vault' ? 'ring-2 ring-[#C49A45]/70' : ''
        }`}
      >
        <StudentA4DocumentVault
          lang={lang}
          user={user}
          students={students}
          hifzLogs={hifzLogs}
          exams={exams}
          attendance={attendance}
          studentDocuments={studentDocuments}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. NOTIFICATIONS MODULE
 * ========================================================================== */
export const NotificationsModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  notifications: NotificationRecord[];
  pushPermission?: BrowserPushPermission;
  onEnablePush?: () => void;
  navFocus?: NavFocusState | null;
}> = ({ lang, user, notifications, pushPermission = 'default', onEnablePush, navFocus }) => {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [channel, setChannel] = useState<'in_app' | 'sms' | 'email' | 'whatsapp'>('in_app');
  const [recipientRole, setRecipientRole] = useState('guardian');
  const [consentVerified, setConsentVerified] = useState(true);

  useEffect(() => {
    if (!navFocus || navFocus.menuId !== 'menu_comm') return;
    if (navFocus.subMode === 'sms') setChannel('sms');
    else if (navFocus.subMode === 'email') setChannel('email');
    else if (navFocus.subMode === 'whatsapp') setChannel('whatsapp');
    else if (navFocus.subMode === 'in_app') setChannel('in_app');
    if (navFocus.subMode === 'parents') setRecipientRole('guardian');
    else if (navFocus.subMode === 'students') setRecipientRole('student');
    else if (navFocus.subMode === 'staff') setRecipientRole('muallim');
  }, [navFocus]);

  const canSend = !['guardian', 'auditor'].includes(user.role);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await addDoc(collection(db, 'notifications'), {
        recipientRole,
        title: title.trim(),
        message: message.trim(),
        channel,
        language: lang,
        deliveryStatus: channel === 'in_app' ? 'sent' : 'queued',
        consentVerified,
        createdAt: new Date().toISOString(),
      });
      setTitle('');
      setMessage('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'notifications');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D6E3DA] bg-white px-4 py-3 text-xs">
        <div className="flex items-center gap-2.5">
          <BellRing className="h-4 w-4 text-[#145A32]" />
          <span className="font-semibold text-[#0B3D2E]">
            {pushPermission === 'granted'
              ? t(lang, 'pushAlertsActive')
              : pushPermission === 'denied'
                ? t(lang, 'pushAlertsBlocked')
                : t(lang, 'absenceStreakAlertTitle')}
          </span>
        </div>
        {pushPermission === 'default' && onEnablePush && (
          <button
            type="button"
            onClick={onEnablePush}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
          >
            <BellRing className="h-3.5 w-3.5" />
            <span>{t(lang, 'enablePushAlerts')}</span>
          </button>
        )}
      </div>

      {canSend && (
        <form
          onSubmit={handleSend}
          className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3"
        >
          <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
            Send Trilingual Notice (No Sensitive Financial/PII Leaks)
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              required
              placeholder="Notice Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-2"
            />
            <select
              value={channel}
              onChange={(e) =>
                setChannel(e.target.value as 'in_app' | 'sms' | 'email' | 'whatsapp')
              }
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
            >
              <option value="in_app">In-App Notice</option>
              <option value="sms">SMS Queue</option>
              <option value="email">Email Queue</option>
              <option value="whatsapp">WhatsApp Queue</option>
            </select>
            <textarea
              required
              rows={2}
              placeholder="Message body..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-3"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={consentVerified}
                onChange={(e) => setConsentVerified(e.target.checked)}
                className="accent-[#145A32]"
              />
              <span>Recipient communication consent verified</span>
            </label>
            <button
              type="submit"
              className="rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white"
            >
              Dispatch Notice
            </button>
          </div>
        </form>
      )}

      <div id="notifications-history" className="scroll-mt-24 space-y-2.5">
        {notifications.map((n) => {
          const isAbsenceStreak = n.id.startsWith('abs3_');
          return (
            <div
              key={n.id}
              className={`rounded-xl border p-4 text-xs ${
                isAbsenceStreak
                  ? 'border-[#C49A45] bg-[#FFFBEB]'
                  : 'border-[#D6E3DA] bg-white'
              }`}
            >
              <div className="flex justify-between gap-2">
                <h4 className="flex items-center gap-1.5 font-bold text-[#0B3D2E]">
                  {isAbsenceStreak && <AlertTriangle className="h-3.5 w-3.5 text-[#B45309]" />}
                  <span>{n.title}</span>
                </h4>
                <span className="font-mono-tabular uppercase text-[#145A32]">
                  {n.channel} • {n.deliveryStatus}
                </span>
              </div>
              <p className="mt-1 text-[#334E3F]">{n.message}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ============================================================================
 * 6. REPORTS, EXPORTS & SERVER-SIDE GEMINI AI ASSISTANT
 * ========================================================================== */
export const ReportsAndAiModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  halaqahs?: Halaqah[];
  attendance: AttendanceRecord[];
  hifzLogs: HifzLog[];
  exams?: ExamRecord[];
  invoices?: Invoice[];
  payments: Payment[];
  sponsors: Sponsor[];
  settings?: InstitutionSettings;
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  user,
  students,
  halaqahs = [],
  attendance,
  hifzLogs,
  exams = [],
  invoices = [],
  payments,
  sponsors,
  settings = DEFAULT_INSTITUTION_SETTINGS,
  navFocus,
}) => {
  const [topic, setTopic] = useState('executive');
  const [selectedPatternMonth, setSelectedPatternMonth] = useState(() =>
    todayISOEthiopia().slice(0, 7)
  );
  const [draftText, setDraftText] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [exportingType, setExportingType] = useState<'pdf' | 'pptx' | 'xlsx' | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [printScope, setPrintScope] = useState<'summary' | 'draft'>('summary');
  const [summaryPdfBusy, setSummaryPdfBusy] = useState(false);

  // Authorized printable summary report scopes
  const canViewPerformance = [
    'super_admin',
    'director',
    'registrar',
    'examiner',
    'muallim',
    'auditor',
  ].includes(user.role);
  const canViewAttendance = [
    'super_admin',
    'director',
    'registrar',
    'muallim',
    'auditor',
  ].includes(user.role);
  const canViewFinancial = [
    'super_admin',
    'director',
    'accountant',
    'sponsorship_officer',
    'auditor',
  ].includes(user.role);

  const authorizedSummaryTabs = useMemo<Array<'performance' | 'attendance' | 'financial'>>(() => {
    const tabs: Array<'performance' | 'attendance' | 'financial'> = [];
    if (canViewPerformance) tabs.push('performance');
    if (canViewAttendance) tabs.push('attendance');
    if (canViewFinancial) tabs.push('financial');
    return tabs;
  }, [canViewPerformance, canViewAttendance, canViewFinancial]);

  const [summaryType, setSummaryType] = useState<'performance' | 'attendance' | 'financial'>(
    authorizedSummaryTabs[0] || 'performance'
  );

  useEffect(() => {
    if (!navFocus || navFocus.menuId !== 'menu_reports') return;
    if (navFocus.subMode === 'attendance') {
      if (canViewAttendance) setSummaryType('attendance');
      setTopic('attendance_followup');
    } else if (navFocus.subMode === 'financial' || navFocus.subMode === 'sponsorship') {
      if (canViewFinancial) setSummaryType('financial');
      setTopic('finance_summary');
    } else if (navFocus.subMode === 'performance' || navFocus.subMode === 'hifz_academic') {
      if (canViewPerformance) setSummaryType('performance');
      setTopic('hifz_academic');
    } else {
      setTopic('executive');
    }
  }, [navFocus, canViewAttendance, canViewFinancial, canViewPerformance]);
  const [summaryTrackFilter, setSummaryTrackFilter] = useState<string>('all');

  useEffect(() => {
    if (authorizedSummaryTabs.length > 0 && !authorizedSummaryTabs.includes(summaryType)) {
      setSummaryType(authorizedSummaryTabs[0]);
    }
  }, [authorizedSummaryTabs, summaryType]);

  // Google Search Grounding (Gemini 4 Hydrogen) state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchAnswer, setSearchAnswer] = useState<string | null>(null);
  const [searchSources, setSearchSources] = useState<Array<{ title: string; uri: string }>>([]);
  const [searchError, setSearchError] = useState<string | null>(null);

  const cancelledSet = useMemo(
    () => new Set(settings.cancelledDates || []),
    [settings.cancelledDates]
  );

  const [guardianDispatchBusy, setGuardianDispatchBusy] = useState(false);
  const [guardianDispatchMsg, setGuardianDispatchMsg] = useState<string | null>(null);
  const [guardianPdfBusyId, setGuardianPdfBusyId] = useState<string | null>(null);

  const monthlyPatterns = useMemo(
    () =>
      analyzeMonthlyAttendancePatterns(
        attendance,
        students,
        halaqahs,
        selectedPatternMonth,
        settings.cancelledDates || []
      ),
    [attendance, students, halaqahs, selectedPatternMonth, settings.cancelledDates]
  );

  const monthlyGuardianSummaries = useMemo(
    () =>
      students
        .filter((s) => s.status === 'active')
        .map((st) =>
          buildMonthlyGuardianSummary({
            student: st,
            monthYYYYMM: selectedPatternMonth,
            attendance,
            hifzLogs,
            exams,
          })
        ),
    [students, selectedPatternMonth, attendance, hifzLogs, exams]
  );

  const printableSummaryData = useMemo(() => {
    const targetStudents = students.filter(
      (s) =>
        s.status === 'active' &&
        (summaryTrackFilter === 'all' || s.track === summaryTrackFilter)
    );

    if (summaryType === 'performance') {
      const rows = targetStudents.map((st) => {
        const tr = buildStudentTranscriptSummary(
          st,
          hifzLogs,
          exams,
          attendance,
          settings.cancelledDates || []
        );
        return [
          st.code,
          st.fullName,
          st.halaqahGroup || 'Unassigned',
          st.program || (st.sagantaaBarnootaa?.length ? st.sagantaaBarnootaa.join(', ') : st.currentSurah),
          `${tr.juzCompleted}/30 (${tr.juzCompletionPct}%)`,
          tr.totalHifzSessions,
          `${tr.averageExamScore}/100`,
          tr.overallGrade,
          `${tr.attendanceRate}%`,
        ];
      });
      const avgJuz =
        targetStudents.length > 0
          ? (
              targetStudents.reduce((acc, s) => acc + (s.juzLevel || 0), 0) /
              targetStudents.length
            ).toFixed(1)
          : '0';
      const mumtazCount = hifzLogs.filter((l) => l.grade === 'Mumtaz').length;
      const examAvg =
        exams.length > 0
          ? Math.round(exams.reduce((a, e) => a + (e.totalScore || 0), 0) / exams.length)
          : 0;
      return {
        title: t(lang, 'studentPerformanceSummary'),
        subtitle: `Track: ${summaryTrackFilter === 'all' ? 'All Tracks' : summaryTrackFilter} · Active Learners: ${targetStudents.length} · ${todayISOEthiopia()}`,
        kpis: [
          { label: t(lang, 'kpiActiveStudents'), value: String(targetStudents.length) },
          { label: 'Avg Juz Completed', value: `${avgJuz} / 30` },
          { label: t(lang, 'kpiAvgExamScore'), value: `${examAvg}/100` },
          { label: 'Mumtaz Logs', value: String(mumtazCount) },
        ],
        columns: [
          'Code',
          'Student Name',
          'Halaqah',
          'Sagantaa Barnootaa',
          'Juz',
          'Hifz Logs',
          'Exam Avg',
          'Grade',
          'Attendance',
        ],
        rows,
      };
    }

    if (summaryType === 'attendance') {
      const monthRecs = attendance.filter(
        (a) =>
          a.recordType === 'student' &&
          a.date.startsWith(selectedPatternMonth) &&
          !a.isCancelledDay &&
          !cancelledSet.has(a.date)
      );
      const presentCnt = monthRecs.filter(
        (a) => a.status === 'Present' || a.status === 'Late' || a.status === 'Left Early'
      ).length;
      const absentCnt = monthRecs.filter((a) => a.status === 'Absent').length;
      const excusedCnt = monthRecs.filter((a) => a.status === 'Excused').length;
      const ratePct = monthRecs.length > 0 ? Math.round((presentCnt / monthRecs.length) * 100) : 0;

      const rows = monthlyPatterns.classPatterns.map((cp) => [
        cp.className,
        cp.muallimName,
        cp.totalRecords,
        cp.presentCount,
        cp.absentCount,
        `${cp.absenceRate}%`,
        `${cp.peakAbsenceWeekday} · ${cp.peakAbsenceSession}`,
        cp.severity.toUpperCase(),
      ]);

      return {
        title: t(lang, 'attendanceSummaryReport'),
        subtitle: `Month: ${selectedPatternMonth} · Cancelled Days Excluded: ${cancelledSet.size} · Generated ${todayISOEthiopia()}`,
        kpis: [
          { label: 'Monthly Records', value: String(monthRecs.length) },
          { label: 'Present / Late / Early', value: String(presentCnt) },
          { label: 'Absent / Excused', value: `${absentCnt} / ${excusedCnt}` },
          { label: 'Attendance Rate', value: `${ratePct}%` },
        ],
        columns: [
          'Halaqah Class',
          'Mu’allim',
          'Total',
          'Present',
          'Absent',
          'Absence %',
          'Peak Window',
          'Flag',
        ],
        rows,
      };
    }

    // financial
    const activePays = payments.filter((p) => p.reversalStatus === 'active');
    const collected = roundETB(activePays.reduce((a, p) => a + (p.amountETB || 0), 0));
    const totalBilled = roundETB(invoices.reduce((a, inv) => a + (inv.amountDue || 0), 0));
    const totalWaived = roundETB(invoices.reduce((a, inv) => a + (inv.waiverAmount || 0), 0));
    const outstanding = roundETB(invoices.reduce((a, inv) => a + (inv.balance || 0), 0));

    const rows = targetStudents.map((st) => {
      const stmt = buildStudentFinancialStatement(st.id, invoices, payments, todayISOEthiopia());
      return [
        st.code,
        st.fullName,
        st.halaqahGroup || '-',
        stmt.totalOriginalBilledETB.toLocaleString(),
        stmt.totalWaivedETB.toLocaleString(),
        stmt.totalNetDueETB.toLocaleString(),
        stmt.totalPaidETB.toLocaleString(),
        stmt.outstandingBalanceETB.toLocaleString(),
        stmt.overdueInvoicesCount,
      ];
    });

    return {
      title: t(lang, 'financialSummaryReport'),
      subtitle: `Academic Year: ${settings.activeAcademicYear} · Active Sponsorship Donors: ${sponsors.filter((sp) => sp.status === 'active').length} · ${todayISOEthiopia()}`,
      kpis: [
        { label: 'Collected Tuition', value: formatETB(collected, lang) },
        { label: 'Total Net Billed', value: formatETB(totalBilled, lang) },
        { label: 'Waivers Granted', value: formatETB(totalWaived, lang) },
        { label: 'Outstanding Balance', value: formatETB(outstanding, lang) },
      ],
      columns: [
        'Code',
        'Student',
        'Halaqah',
        'Billed (ETB)',
        'Waived (ETB)',
        'Net Due (ETB)',
        'Paid (ETB)',
        'Balance (ETB)',
        'Overdue',
      ],
      rows,
    };
  }, [
    summaryType,
    summaryTrackFilter,
    students,
    hifzLogs,
    exams,
    attendance,
    invoices,
    payments,
    sponsors,
    settings,
    selectedPatternMonth,
    monthlyPatterns,
    cancelledSet,
    lang,
  ]);

  const handlePrintFriendlySummaryPdf = () => {
    setPrintScope('summary');
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const handleDirectSummaryPdfDownload = async () => {
    if (authorizedSummaryTabs.length === 0) return;
    setSummaryPdfBusy(true);
    try {
      await exportSummaryReportPdf({
        summaryType,
        title: printableSummaryData.title,
        subtitle: printableSummaryData.subtitle,
        kpis: printableSummaryData.kpis,
        columns: printableSummaryData.columns,
        rows: printableSummaryData.rows,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'EXPORT_SUMMARY_PDF',
        entity: 'reports',
        entityId: summaryType,
        summary: `Exported ${summaryType} summary PDF (${printableSummaryData.rows.length} rows)`,
      });
    } finally {
      setSummaryPdfBusy(false);
    }
  };

  const reportMeta = useMemo(() => {
    const activeStudents = students.filter((s) => s.status === 'active');
    const activePayments = payments.filter((p) => p.reversalStatus === 'active');
    const validAttendance = attendance.filter(
      (a) => !a.isCancelledDay && !cancelledSet.has(a.date)
    );
    const presentCount = validAttendance.filter(
      (a) => a.status === 'Present' || a.status === 'Late' || a.status === 'Left Early'
    ).length;
    const attendanceRate =
      validAttendance.length > 0 ? Math.round((presentCount / validAttendance.length) * 100) : 0;
    const tuitionTotal = roundETB(activePayments.reduce((a, b) => a + b.amountETB, 0));

    const kpis = [
      { label: t(lang, 'kpiActiveStudents'), value: String(activeStudents.length) },
      { label: t(lang, 'kpiAttendanceRate'), value: `${attendanceRate}%` },
      { label: t(lang, 'kpiMonthlyRevenue'), value: formatETB(tuitionTotal, lang) },
      {
        label: t(lang, 'kpiActiveSponsors'),
        value: String(sponsors.filter((sp) => sp.status === 'active').length),
      },
      { label: 'Total Hifz Logs', value: String(hifzLogs.length) },
      {
        label: 'Mumtaz Evaluations',
        value: String(hifzLogs.filter((l) => l.grade === 'Mumtaz').length),
      },
    ];

    let columns: string[] = ['Code', 'Full Name', 'Track', 'Halaqah', 'Sagantaa Barnootaa', 'Juz', 'Status'];
    let rows: (string | number)[][] = students.map((s) => [
      s.code,
      s.fullName,
      s.track,
      s.halaqahGroup || '-',
      s.program || (s.sagantaaBarnootaa?.length ? s.sagantaaBarnootaa.join(', ') : s.currentSurah),
      s.juzLevel,
      s.status,
    ]);
    let sheetName = 'AlFurqaanStudents';

    if (topic === 'hifz_academic') {
      columns = ['Date', 'Student', 'Halaqah', 'Surah', 'Sabaq', 'Pages', 'Grade'];
      rows = hifzLogs.slice(0, 80).map((l) => [
        l.date,
        l.studentName,
        l.halaqahId || '-',
        l.currentSurah,
        l.sabaqRange,
        l.sabaqPages,
        l.grade,
      ]);
      sheetName = 'HifzProgress';
    } else if (topic === 'attendance_followup') {
      columns = ['Date', 'Type', 'Code', 'Name', 'Status', 'Verification', 'Session'];
      rows = attendance.slice(0, 80).map((a) => [
        a.date,
        a.recordType,
        a.targetCode || '-',
        a.targetName,
        a.status,
        a.qrVerified ? 'QR Verified' : 'Manual',
        a.session,
      ]);
      sheetName = 'AttendanceLog';
    } else if (topic === 'monthly_attendance_patterns') {
      columns = [
        'Class / Halaqah',
        'Mu’allim',
        'Records',
        'Absences',
        'Absence %',
        'Peak Session / Day',
        'Flag Level',
        'Proactive Communication Strategy',
      ];
      rows = monthlyPatterns.classPatterns.map((c) => [
        c.className,
        c.muallimName,
        c.totalRecords,
        c.absentCount,
        `${c.absenceRate}%`,
        `${c.peakAbsenceWeekday} · ${c.peakAbsenceSession}`,
        c.severity.toUpperCase(),
        c.communicationStrategy,
      ]);
      sheetName = 'AttendancePatterns';
    } else if (topic === 'finance_summary') {
      columns = ['Receipt #', 'Date', 'Student', 'Payer', 'Channel', 'Amount ETB', 'Status'];
      rows = payments.slice(0, 80).map((p) => [
        p.receiptNo,
        p.transactionDate,
        p.studentName,
        p.payerName,
        p.method,
        p.amountETB,
        p.reversalStatus,
      ]);
      sheetName = 'FinanceReceipts';
    }

    const topicLabels: Record<string, string> = {
      executive: 'Executive Markaz Overview Report',
      hifz_academic: 'Hifz & Academic Progress Report',
      attendance_followup: 'Attendance & At-Risk Follow-up Report',
      monthly_attendance_patterns: `Monthly Attendance Patterns (${selectedPatternMonth})`,
      finance_summary: 'Tuition & Sponsorship Summary Report',
    };

    return {
      title: topicLabels[topic] || 'Al-Furqaan Markaz Report',
      sheetName,
      kpis,
      columns,
      rows,
      aggregates: {
        totalActiveStudents: activeStudents.length,
        maleStudents: activeStudents.filter((s) => s.gender === 'male').length,
        femaleStudents: activeStudents.filter((s) => s.gender === 'female').length,
        totalHifzLogs: hifzLogs.length,
        mumtazLogs: hifzLogs.filter((l) => l.grade === 'Mumtaz').length,
        needsRevisionFlags: hifzLogs.filter((l) => l.grade === 'Needs Revision').length,
        attendanceTotalEntries: attendance.length,
        attendancePresentCount: presentCount,
        monthlyPatternMonth: selectedPatternMonth,
        monthlyOverallAbsenceRate: monthlyPatterns.overallAbsenceRate,
        highlightedAbsenceClasses: monthlyPatterns.highlightedClassesCount,
        tuitionCollectedETB: tuitionTotal,
        activeSponsorsCount: sponsors.filter((sp) => sp.status === 'active').length,
      },
    };
  }, [students, attendance, hifzLogs, payments, sponsors, topic, lang, monthlyPatterns, selectedPatternMonth]);

  const handleGenerateAiDraft = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const token = await firebaseAuth.currentUser?.getIdToken().catch(() => '');
      const res = await fetch('/api/v1/ai/report-draft', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ language: lang, topic, aggregates: reportMeta.aggregates }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'AI generation failed');
      setDraftText(json.draftText);
      await logAuditEvent({
        actorRole: user.role,
        action: 'AI_DRAFT_REPORT',
        entity: 'reports',
        entityId: topic,
        summary: `Generated masked AI report draft (${topic}, lang=${lang})`,
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleBuildStructuredDraft = () => {
    setAiError(null);
    const agg = reportMeta.aggregates;
    const summaryLines = [
      reportMeta.title,
      `Institution: ${t(lang, 'brandMain')} (${t(lang, 'brandLocation')})`,
      `Date: ${todayISOEthiopia()}`,
      '',
      'Executive Summary',
      `As of ${todayISOEthiopia()}, Al-Furqaan Markaz records ${agg.totalActiveStudents} active learners (${agg.maleStudents} male, ${agg.femaleStudents} female), an attendance rate of ${reportMeta.kpis[1]?.value || '0%'}, and ${formatETB(agg.tuitionCollectedETB, lang)} in active tuition receipts.`,
      '',
      'Key Verified Observations',
      `- Total daily Hifz evaluations recorded: ${agg.totalHifzLogs} (${agg.mumtazLogs} Mumtaz, ${agg.needsRevisionFlags} Needs Revision flags).`,
      `- Active sponsorships linked: ${agg.activeSponsorsCount}.`,
      `- Attendance entries audited: ${agg.attendancePresentCount} present/late out of ${agg.attendanceTotalEntries} total entries.`,
      '',
      'Recommended Follow-Up Actions',
      '- Review learners marked Needs Revision with their assigned Mu’allim for Sabqi & Manzil reinforcement.',
      '- Reconcile daily tuition receipts and follow up on pending admissions in the Registrar queue.',
    ];
    setDraftText(summaryLines.join('\n'));
  };

  const handleDownloadPdf = async (includeDraft: boolean) => {
    setExportingType('pdf');
    setAiError(null);
    try {
      await downloadServerPdf({
        title: reportMeta.title,
        subtitle: t(lang, 'brandLocation'),
        language: lang,
        narrativeText: includeDraft ? draftText || undefined : undefined,
        kpis: reportMeta.kpis,
        columns: reportMeta.columns,
        rows: reportMeta.rows,
        filename: `alfurqaan-${topic}-report.pdf`,
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setExportingType(null);
    }
  };

  const handleDownloadPptx = async (includeDraft: boolean) => {
    setExportingType('pptx');
    setAiError(null);
    try {
      await downloadServerPptx({
        title: reportMeta.title,
        subtitle: t(lang, 'brandLocation'),
        language: lang,
        narrativeText: includeDraft ? draftText || undefined : undefined,
        kpis: reportMeta.kpis,
        columns: reportMeta.columns,
        rows: reportMeta.rows,
        filename: `alfurqaan-${topic}-deck.pptx`,
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'PowerPoint export failed');
    } finally {
      setExportingType(null);
    }
  };

  const handleDownloadXlsx = async () => {
    setExportingType('xlsx');
    setAiError(null);
    try {
      await downloadServerXlsx({
        sheetName: reportMeta.sheetName,
        columns: reportMeta.columns,
        rows: reportMeta.rows,
        filename: `alfurqaan-${topic}.xlsx`,
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'XLSX export failed');
    } finally {
      setExportingType(null);
    }
  };

  const handleSearchGrounding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchLoading(true);
    setSearchError(null);
    try {
      const token = await firebaseAuth.currentUser?.getIdToken().catch(() => '');
      const res = await fetch('/api/v1/ai/search-grounding', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ query: searchQuery.trim(), language: lang }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Search grounding failed');
      setSearchAnswer(json.answerText || '');
      setSearchSources(Array.isArray(json.sources) ? json.sources : []);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search grounding error');
    } finally {
      setSearchLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Authorized Printable Summary PDF Reports (Student Performance, Attendance, Financial) */}
      {authorizedSummaryTabs.length > 0 && (
        <div
          className={`${
            printScope === 'summary' ? 'print-container' : 'no-print'
          } rounded-xl border border-[#C49A45]/70 bg-white p-5 space-y-4`}
        >
          <PrintSchoolHeader
            lang={lang}
            documentTitle={printableSummaryData.title}
            subtitle={printableSummaryData.subtitle}
          />
          <div className="no-print flex flex-wrap items-start justify-between gap-3 border-b border-[#EAF3ED] pb-3">
            <div className="flex items-center gap-3">
              <MarkazCrest size={40} />
              <div>
                <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                  {t(lang, 'printableSummaryReportsTitle')}
                </h3>
                <p className="text-xs text-[#4A6355]">
                  Role-authorized A4 print-friendly PDF summaries for student performance, attendance, and finance.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {summaryType !== 'attendance' && (
                <select
                  value={summaryTrackFilter}
                  onChange={(e) => setSummaryTrackFilter(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-1.5 text-xs"
                >
                  <option value="all">{t(lang, 'filterAll')} Tracks</option>
                  <option value="full_hifz">{t(lang, 'track_full_hifz')}</option>
                  <option value="part_time_hifz">{t(lang, 'track_part_time_hifz')}</option>
                  <option value="nazirah_tajweed">{t(lang, 'track_nazirah_tajweed')}</option>
                  <option value="islamic_studies">{t(lang, 'track_islamic_studies')}</option>
                </select>
              )}
              <button
                type="button"
                disabled={summaryPdfBusy}
                onClick={() => void handleDirectSummaryPdfDownload()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#DCEBE1] disabled:opacity-60"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{summaryPdfBusy ? t(lang, 'loading') : t(lang, 'exportPdf')}</span>
              </button>
              <button
                type="button"
                onClick={handlePrintFriendlySummaryPdf}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{t(lang, 'printFriendlyPdfBtn')}</span>
              </button>
            </div>
          </div>

          {/* Summary Type Switcher */}
          <div className="no-print flex flex-wrap gap-2">
            {authorizedSummaryTabs.map((tabKey) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setSummaryType(tabKey)}
                className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                  summaryType === tabKey
                    ? 'bg-[#145A32] text-white'
                    : 'border border-[#D6E3DA] bg-[#F9FBF9] text-[#334E3F] hover:border-[#145A32]'
                }`}
              >
                {tabKey === 'performance'
                  ? t(lang, 'studentPerformanceSummary')
                  : tabKey === 'attendance'
                    ? t(lang, 'attendanceSummaryReport')
                    : t(lang, 'financialSummaryReport')}
              </button>
            ))}
          </div>

          {/* Summary KPIs */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {printableSummaryData.kpis.map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] p-3"
              >
                <p className="text-[11px] font-semibold text-[#4A6355]">{kpi.label}</p>
                <p className="mt-1 font-mono-tabular text-base font-bold text-[#0B3D2E]">
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          {/* Printable Table */}
          <div className="overflow-x-auto rounded-lg border border-[#D6E3DA]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4] text-[#334E3F]">
                <tr>
                  {printableSummaryData.columns.map((col) => (
                    <th key={col} className="px-3 py-2 font-semibold">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAF3ED]">
                {printableSummaryData.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={printableSummaryData.columns.length}
                      className="px-3 py-4 text-center text-[#4A6355]"
                    >
                      {t(lang, 'noRecords')}
                    </td>
                  </tr>
                ) : (
                  printableSummaryData.rows.slice(0, 150).map((row, idx) => (
                    <tr key={idx} className="hover:bg-[#F9FBF9]">
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-3 py-2 ${cIdx === 0 ? 'font-mono-tabular font-semibold text-[#145A32]' : ''}`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <PrintSchoolFooter lang={lang} />
        </div>
      )}

      {/* Official Exports Card */}
      <div
        id="reports-official-exports"
        className="scroll-mt-24 no-print rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4"
      >
        <div className="flex items-center gap-3 border-b border-[#EAF3ED] pb-3">
          <MarkazCrest size={42} />
          <div>
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              Official Markaz Exports (CSV / XLSX / PDF / Editable PPTX)
            </h3>
            <p className="text-xs text-[#4A6355]">
              Exported figures match live Firestore aggregate records with official Al-Furqaan
              header.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() =>
              downloadCsvClient(`alfurqaan-${topic}.csv`, reportMeta.columns, reportMeta.rows)
            }
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-4 py-2 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32]"
          >
            <Download className="h-4 w-4" /> {t(lang, 'exportCsv')}
          </button>
          <button
            type="button"
            disabled={exportingType !== null}
            onClick={handleDownloadXlsx}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-4 py-2 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32] disabled:opacity-60"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#145A32]" /> {t(lang, 'exportXlsx')}
          </button>
          <button
            type="button"
            disabled={exportingType !== null}
            onClick={() => handleDownloadPdf(Boolean(draftText))}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60"
          >
            <FileText className="h-4 w-4" />
            <span>{exportingType === 'pdf' ? t(lang, 'loading') : t(lang, 'exportPdf')}</span>
          </button>
          <button
            type="button"
            disabled={exportingType !== null}
            onClick={() => handleDownloadPptx(Boolean(draftText))}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#C49A45] px-4 py-2 text-xs font-bold text-[#0B3D2E] hover:bg-[#D5AE5C] disabled:opacity-60"
          >
            <Presentation className="h-4 w-4" />
            <span>{exportingType === 'pptx' ? t(lang, 'loading') : 'Export PPTX (.pptx)'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="no-print inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] px-4 py-2 text-xs font-bold text-[#145A32] hover:bg-[#DCEBE1]"
          >
            <Printer className="h-4 w-4" />
            <span>{t(lang, 'printReport')}</span>
          </button>
        </div>
      </div>

      {/* Monthly Attendance Patterns Report Card */}
      <div className="no-print rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EAF3ED] pb-3">
          <div className="flex items-start gap-2.5">
            <CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-[#145A32]" />
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                {t(lang, 'monthlyPatternsTitle')}
              </h3>
              <p className="text-xs text-[#4A6355]">{t(lang, 'monthlyPatternsSub')}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              aria-label={t(lang, 'attendanceMonth')}
              value={selectedPatternMonth}
              onChange={(e) => setSelectedPatternMonth(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] px-3 py-1.5 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
            />
            <button
              type="button"
              onClick={() => {
                setTopic('monthly_attendance_patterns');
                setDraftText(monthlyPatterns.draftNarrative);
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E] whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{t(lang, 'generateMonthlyPatternsReport')}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs text-[#4A6355]">
          <span>
            Records:{' '}
            <strong className="font-mono-tabular text-[#0B3D2E]">
              {monthlyPatterns.totalRecords}
            </strong>
          </span>
          <span>
            Absences:{' '}
            <strong className="font-mono-tabular text-[#B45309]">
              {monthlyPatterns.totalAbsences} ({monthlyPatterns.overallAbsenceRate}%)
            </strong>
          </span>
          <span>
            Highlighted Classes:{' '}
            <strong className="font-mono-tabular text-[#0B3D2E]">
              {monthlyPatterns.highlightedClassesCount}
            </strong>
          </span>
        </div>

        {monthlyPatterns.classPatterns.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#D6E3DA] px-4 py-3 text-xs text-[#4A6355]">
            {t(lang, 'noRecords')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4] text-[#4A6355]">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">{t(lang, 'halaqah')}</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Records</th>
                  <th className="px-3 py-2.5 font-semibold text-right">{t(lang, 'absent')}</th>
                  <th className="px-3 py-2.5 font-semibold">Peak Pattern</th>
                  <th className="px-3 py-2.5 font-semibold">Flag</th>
                  <th className="px-3 py-2.5 font-semibold">
                    {t(lang, 'proactiveStrategiesTitle')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAF3ED]">
                {monthlyPatterns.classPatterns.map((cp) => (
                  <tr
                    key={cp.halaqahId}
                    className={cp.severity === 'high' ? 'bg-[#FFFBEB]' : 'hover:bg-[#F9FBF9]'}
                  >
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-[#0B3D2E]">{cp.className}</p>
                      <p className="text-[11px] text-[#4A6355]">{cp.muallimName}</p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {cp.totalRecords}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold text-[#B45309]">
                      {cp.absentCount} ({cp.absenceRate}%)
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular text-[#334E3F]">
                      {cp.peakAbsenceWeekday} · {cp.peakAbsenceSession}
                    </td>
                    <td className="px-3 py-2.5 font-semibold">
                      <span
                        className={
                          cp.severity === 'high'
                            ? 'text-red-700'
                            : cp.severity === 'moderate'
                              ? 'text-amber-700'
                              : 'text-[#145A32]'
                        }
                      >
                        {cp.severity === 'high'
                          ? 'High Absence'
                          : cp.severity === 'moderate'
                            ? 'Moderate'
                            : 'Normal'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-[#334E3F]">{cp.communicationStrategy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] p-3.5 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B3D2E]">
            <MessageSquare className="h-3.5 w-3.5 text-[#145A32]" />
            <span>{t(lang, 'proactiveStrategiesTitle')}</span>
          </div>
          <ul className="space-y-1 text-xs text-[#334E3F]">
            {monthlyPatterns.proactiveStrategies.map((strategy, idx) => (
              <li key={idx}>• {strategy}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Automated Monthly Guardian Progress & Attendance Summary Generator */}
      <div
        data-testid="automated-guardian-monthly-reports-card"
        className="no-print rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#0B192C]">
              Automated Monthly Guardian Progress &amp; Attendance Summary Reports
            </h3>
            <p className="text-xs text-slate-600">
              Generate monthly student attendance, Hifz Sabaq/Sabqi/Manzil &amp; exam summaries for guardians ({selectedPatternMonth}).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="export-guardian-summaries-csv-btn"
              onClick={() => {
                const columns = [
                  'Month',
                  'Student Code',
                  'Student Name',
                  'Guardian Name',
                  'Guardian Phone',
                  'Halaqah',
                  'Attendance Rate %',
                  'Present / Late',
                  'Absent',
                  'Excused',
                  'Hifz Logs',
                  'Sabaq Pages',
                  'Juz Level',
                  'Exam Avg',
                ];
                const rows = monthlyGuardianSummaries.map((rep) => [
                  rep.monthYYYYMM,
                  rep.studentCode,
                  rep.studentName,
                  rep.guardianName,
                  rep.guardianPhone,
                  rep.halaqahGroup,
                  rep.attendanceRatePct,
                  rep.presentCount + rep.lateCount,
                  rep.absentCount,
                  rep.excusedCount,
                  rep.hifzEntriesCount,
                  rep.totalSabaqPages,
                  rep.juzCompleted,
                  rep.averageExamScore !== null ? rep.averageExamScore : 'Pending',
                ]);
                downloadCsvClient(
                  `alfurqaan-guardian-monthly-summaries-${selectedPatternMonth}.csv`,
                  columns,
                  rows
                );
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#0B192C] hover:border-[#0B192C] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Summaries CSV</span>
            </button>
            <button
              type="button"
              data-testid="dispatch-guardian-monthly-reports-btn"
              disabled={guardianDispatchBusy || monthlyGuardianSummaries.length === 0}
              onClick={async () => {
                setGuardianDispatchBusy(true);
                setGuardianDispatchMsg(null);
                try {
                  const targets = monthlyGuardianSummaries.slice(0, 30);
                  const now = new Date().toISOString();
                  for (const rep of targets) {
                    await addDoc(collection(db, 'notifications'), {
                      recipientRole: 'guardian',
                      recipientPhone: rep.guardianPhone,
                      studentId: rep.studentId,
                      title: `Monthly Progress & Attendance Report (${rep.monthYYYYMM}) — ${rep.studentName}`,
                      body: lang === 'om' ? rep.summaryTextOm : rep.summaryTextEn,
                      channel: 'in_app',
                      status: 'sent',
                      sentBy: user.uid,
                      sentAt: now,
                    });
                  }
                  await logAuditEvent({
                    actorRole: user.role,
                    action: 'DISPATCH_GUARDIAN_MONTHLY_REPORTS',
                    entity: 'notifications',
                    entityId: selectedPatternMonth,
                    summary: `Dispatched ${targets.length} automated monthly guardian progress & attendance reports for ${selectedPatternMonth}`,
                  });
                  setGuardianDispatchMsg(
                    `Dispatched ${targets.length} monthly progress & attendance summaries to guardians for ${selectedPatternMonth}.`
                  );
                } catch (err) {
                  handleFirestoreError(err, OperationType.CREATE, 'notifications');
                } finally {
                  setGuardianDispatchBusy(false);
                }
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-[#122642] disabled:opacity-60 whitespace-nowrap"
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>
                {guardianDispatchBusy
                  ? t(lang, 'loading')
                  : `Send Monthly Summaries (${monthlyGuardianSummaries.length})`}
              </span>
            </button>
          </div>
        </div>

        {guardianDispatchMsg && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>{guardianDispatchMsg}</span>
          </div>
        )}

        {monthlyGuardianSummaries.length === 0 ? (
          <p className="rounded-lg border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-500">
            {t(lang, 'noRecords')}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Student</th>
                  <th className="px-3 py-2.5 font-semibold">Guardian</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Attendance</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Hifz / Pages</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Exam Avg</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Report PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyGuardianSummaries.slice(0, 12).map((rep) => (
                  <tr key={rep.studentId} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-[#0B192C]">{rep.studentName}</p>
                      <p className="font-mono-tabular text-[11px] text-slate-500">
                        {rep.studentCode} · {rep.halaqahGroup}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-medium text-slate-700">{rep.guardianName}</p>
                      <p className="font-mono-tabular text-[11px] text-slate-500" dir="ltr">
                        {rep.guardianPhone}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold text-emerald-700">
                      {rep.attendanceRatePct}% ({rep.presentCount + rep.lateCount}/{rep.totalSessions})
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular">
                      {rep.totalSabaqPages}p ({rep.hifzEntriesCount} logs)
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold">
                      {rep.averageExamScore !== null ? `${rep.averageExamScore}/100` : 'Pending'}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        data-testid="reports-guardian-monthly-pdf-btn"
                        disabled={guardianPdfBusyId === rep.studentId}
                        onClick={async () => {
                          setGuardianPdfBusyId(rep.studentId);
                          try {
                            await exportMonthlyGuardianSummaryPdf({
                              lang,
                              report: rep,
                              preparedBy: user.displayName,
                            });
                          } finally {
                            setGuardianPdfBusyId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#0B192C]/30 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-[#0B192C] hover:bg-slate-100 disabled:opacity-60"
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
      </div>

      {/* Report Composer & Server-Side Gemini AI Assistant */}
      <div
        id="reports-ai-composer"
        className="scroll-mt-24 rounded-xl border border-[#C49A45]/60 bg-white p-5 space-y-4"
      >
        <div className="flex items-center gap-3">
          <MarkazCrest size={42} />
          <div>
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'aiTitle')}
            </h3>
            <p className="text-xs text-[#7A5915]">{t(lang, 'aiDisclaimer')}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
          >
            <option value="executive">Executive Summary</option>
            <option value="hifz_academic">Hifz & Academic Progress</option>
            <option value="attendance_followup">Attendance & At-Risk Follow-up</option>
            <option value="monthly_attendance_patterns">Monthly Attendance Patterns</option>
            <option value="finance_summary">Tuition & Sponsorship Summary</option>
          </select>
          <button
            type="button"
            disabled={aiLoading}
            onClick={handleGenerateAiDraft}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#C49A45] px-5 py-2 text-xs font-bold text-[#0B3D2E] hover:bg-[#D5AE5C] disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            <span>{aiLoading ? t(lang, 'loading') : t(lang, 'generateAiDraft')}</span>
          </button>
          <button
            type="button"
            onClick={handleBuildStructuredDraft}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] px-4 py-2 text-xs font-bold text-[#145A32] hover:bg-[#DCEBE1]"
          >
            <FileText className="h-4 w-4" />
            <span>Build Live Stats Summary</span>
          </button>
        </div>

        {aiError && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {aiError}
          </div>
        )}

        {draftText !== null && (
          <div
            className={`${
              printScope === 'draft' ? 'print-container' : 'no-print'
            } rounded-xl border border-[#D6E3DA] bg-[#FBFDFB] p-5 space-y-3`}
          >
            <PrintSchoolHeader lang={lang} documentTitle={reportMeta.title} />
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAF3ED] pb-3">
              <div className="flex items-center gap-2.5">
                <MarkazCrest size={32} />
                <span className="text-xs font-bold text-[#0B3D2E]">
                  Editable Report Draft (Human Review Required)
                </span>
              </div>
              <div className="no-print flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={exportingType !== null}
                  onClick={() => handleDownloadPptx(true)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#C49A45] px-3 py-1.5 text-[11px] font-bold text-[#0B3D2E] hover:bg-[#D5AE5C] disabled:opacity-60"
                >
                  <Presentation className="h-3.5 w-3.5" />
                  <span>{exportingType === 'pptx' ? t(lang, 'loading') : 'Download .pptx'}</span>
                </button>
                <button
                  type="button"
                  disabled={exportingType !== null}
                  onClick={() => handleDownloadPdf(true)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>{exportingType === 'pdf' ? t(lang, 'loading') : 'Download .pdf'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPrintScope('draft');
                    setTimeout(() => window.print(), 60);
                  }}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-1.5 text-[11px] font-semibold"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t(lang, 'print')}</span>
                </button>
              </div>
            </div>
            <textarea
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              rows={12}
              className="w-full rounded-lg border border-[#D6E3DA] bg-white p-3 font-sans text-xs leading-relaxed text-[#0E2419] outline-none focus:border-[#145A32]"
            />
            <PrintSchoolFooter lang={lang} />
          </div>
        )}
      </div>

      {/* Gemini Search Grounding Assistant */}
      <div className="no-print rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4">
        <div className="flex items-center gap-3">
          <Globe className="h-5 w-5 text-[#145A32]" />
          <div>
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'searchGroundingTitle')}
            </h3>
            <p className="text-xs text-[#4A6355]">
              Powered by server-side Gemini (gemini-4-hydrogen) with live Google Search verification links.
            </p>
          </div>
        </div>

        <form onSubmit={handleSearchGrounding} className="flex flex-wrap gap-2.5">
          <div className="relative min-w-[260px] flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#4A6355]" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(lang, 'searchGroundingPlaceholder')}
              className="w-full rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] py-2 pr-3 pl-9 text-xs outline-none focus:border-[#145A32]"
            />
          </div>
          <button
            type="submit"
            disabled={searchLoading || !searchQuery.trim()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50"
          >
            <Globe className="h-4 w-4" />
            <span>{searchLoading ? t(lang, 'loading') : t(lang, 'searchGroundingBtn')}</span>
          </button>
        </form>

        {searchError && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {searchError}
          </div>
        )}

        {searchAnswer && (
          <div className="rounded-xl border border-[#D6E3DA] bg-[#F9FBF9] p-4 space-y-3 text-xs">
            <div className="whitespace-pre-wrap leading-relaxed text-[#0E2419]">{searchAnswer}</div>
            {searchSources.length > 0 && (
              <div className="border-t border-[#D6E3DA] pt-3">
                <p className="mb-1.5 font-bold text-[#145A32]">Verified Google Search Sources:</p>
                <ul className="flex flex-wrap gap-2">
                  {searchSources.map((src) => (
                    <li key={src.uri}>
                      <a
                        href={src.uri}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-[#145A32]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#145A32] hover:bg-[#EAF3ED]"
                      >
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        <span className="max-w-[220px] truncate">{src.title}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 7. SETTINGS, RBAC USER MANAGER & AUDIT LOGS
 * ========================================================================== */
export const SettingsAndAuditModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  settings: InstitutionSettings;
  allUsers: UserProfile[];
  halaqahs: Halaqah[];
  students: Student[];
  staff?: StaffMember[];
  branches?: BranchDepartment[];
  subjects?: SubjectCourse[];
  auditLogs: AuditLog[];
  tenants?: TenantRecord[];
  activeTenant?: TenantConfig;
  onSelectTenant?: (tenantId: string) => void;
  gdprPrivacyActions?: GdprPrivacyActionLog[];
  mfaVerified?: boolean;
  requires2FA?: boolean;
  onVerifyTwoFactor?: (code: string) => boolean;
  onClearTwoFactor?: () => void;
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  user,
  settings,
  allUsers,
  halaqahs,
  students,
  staff = [],
  branches = [],
  subjects = [],
  auditLogs,
  tenants = [],
  activeTenant = DEFAULT_SAAS_TENANTS[0],
  onSelectTenant,
  gdprPrivacyActions = [],
  mfaVerified = false,
  requires2FA = false,
  onVerifyTwoFactor,
  onClearTwoFactor,
  navFocus,
}) => {
  const [institutionNameOm, setInstitutionNameOm] = useState(settings.institutionNameOm);
  const [institutionNameAr, setInstitutionNameAr] = useState(settings.institutionNameAr);
  const [institutionNameEn, setInstitutionNameEn] = useState(settings.institutionNameEn);
  const [location, setLocation] = useState(settings.location);
  const [contactPhone, setContactPhone] = useState(settings.contactPhone || '+251935097339');
  const [contactEmail, setContactEmail] = useState(settings.contactEmail || 'markazalfurqan19@gmail.com');
  const [contactHandle, setContactHandle] = useState(settings.contactHandle || '@markazulfurqaan44');
  const [directorName, setDirectorName] = useState(settings.directorName || 'Ustaaz Kadir Hamza Siyum');
  const [supervisorName, setSupervisorName] = useState(settings.supervisorName || 'Sh/Muhammed Abdurehman');
  const [mottoOm, setMottoOm] = useState(settings.mottoOm || 'Sirna Bulchiinsa Markazaa Idil-Addunyaa');
  const [mottoEn, setMottoEn] = useState(settings.mottoEn || 'International Qur’an & Islamic Studies Centre');
  const [defaultLang, setDefaultLang] = useState<MarkazLanguage>(settings.defaultLanguage);
  const [hijriDisplayEnabled, setHijriDisplayEnabled] = useState<boolean>(settings.hijriDisplayEnabled);
  const [academicYear, setAcademicYear] = useState(settings.activeAcademicYear);
  const [activeTerm, setActiveTerm] = useState(settings.activeTerm || 'Term 1');
  const [dashboardNotice, setDashboardNotice] = useState(settings.dashboardNotice || '');
  const [mumtazMin, setMumtazMin] = useState(String(settings.gradingScale.mumtazMin));
  const [jayyidJiddanMin, setJayyidJiddanMin] = useState(String(settings.gradingScale.jayyidJiddanMin));
  const [jayyidMin, setJayyidMin] = useState(String(settings.gradingScale.jayyidMin));
  const [maqbulMin, setMaqbulMin] = useState(String(settings.gradingScale.maqbulMin));
  const [cancelledDates, setCancelledDates] = useState<string[]>(settings.cancelledDates || []);
  const [newCancelledDate, setNewCancelledDate] = useState(todayISOEthiopia());
  const [savingSettings, setSavingSettings] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [approvingUid, setApprovingUid] = useState<string | null>(null);

  useEffect(() => {
    setInstitutionNameOm(settings.institutionNameOm);
    setInstitutionNameAr(settings.institutionNameAr);
    setInstitutionNameEn(settings.institutionNameEn);
    setLocation(settings.location);
    setContactPhone(settings.contactPhone || '+251935097339');
    setContactEmail(settings.contactEmail || 'markazalfurqan19@gmail.com');
    setContactHandle(settings.contactHandle || '@markazulfurqaan44');
    setDirectorName(settings.directorName || 'Ustaaz Kadir Hamza Siyum');
    setSupervisorName(settings.supervisorName || 'Sh/Muhammed Abdurehman');
    setMottoOm(settings.mottoOm || 'Sirna Bulchiinsa Markazaa Idil-Addunyaa');
    setMottoEn(settings.mottoEn || 'International Qur’an & Islamic Studies Centre');
    setDefaultLang(settings.defaultLanguage);
    setHijriDisplayEnabled(Boolean(settings.hijriDisplayEnabled));
    setAcademicYear(settings.activeAcademicYear);
    setActiveTerm(settings.activeTerm || 'Term 1');
    setDashboardNotice(settings.dashboardNotice || '');
    setMumtazMin(String(settings.gradingScale.mumtazMin));
    setJayyidJiddanMin(String(settings.gradingScale.jayyidJiddanMin));
    setJayyidMin(String(settings.gradingScale.jayyidMin));
    setMaqbulMin(String(settings.gradingScale.maqbulMin));
    setCancelledDates(settings.cancelledDates || []);
  }, [settings]);

  // Database Health & SQL Auto-Retry State
  const [firestoreOk, setFirestoreOk] = useState<boolean | null>(null);
  const [firestoreLatencyMs, setFirestoreLatencyMs] = useState<number | null>(null);
  const [sqlHealth, setSqlHealth] = useState<SqlHealthResponse | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [syncSnapshot, setSyncSnapshot] = useState<SqlSyncSnapshot>(() => getSqlSyncSnapshot());
  const [retryingSync, setRetryingSync] = useState(false);
  const failedSyncCount = syncSnapshot.pendingItems.filter((j) => j.status === 'failed').length;

  // Bulk Excel/CSV Modal & Audit Log Filters
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditEntityFilter, setAuditEntityFilter] = useState<string>('all');

  // Self-Updating App Export Center (Documents, HTML & Code)
  const [liveManifest, setLiveManifest] = useState<LiveAppManifestSummary | null>(null);
  const [refreshingManifest, setRefreshingManifest] = useState(false);
  const [exportBundleBusy, setExportBundleBusy] = useState<'docs' | 'html' | 'code' | 'pdf' | null>(
    null
  );
  const [exportBundleMsg, setExportBundleMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const canEdit = ['super_admin', 'director'].includes(user.role);
  const canBulkImport = ['super_admin', 'director', 'registrar', 'examiner', 'accountant'].includes(
    user.role
  );

  // Multi-Tenant & Currency/Calendar Plugin Manager State
  const [newTenantName, setNewTenantName] = useState('');
  const [newTenantSlug, setNewTenantSlug] = useState('');
  const [newTenantPrefix, setNewTenantPrefix] = useState('ILM');
  const [newTenantCurrency, setNewTenantCurrency] = useState<SupportedCurrency>(
    activeTenant.currency
  );
  const [newTenantCalendar, setNewTenantCalendar] = useState<CalendarEngineType>(
    activeTenant.calendarEngine
  );
  const [tenantStatusMsg, setTenantStatusMsg] = useState<string | null>(null);

  // 2FA (AAL2) & GDPR / FERPA Privacy State
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [twoFactorFeedback, setTwoFactorFeedback] = useState<string | null>(null);
  const [gdprStudentId, setGdprStudentId] = useState(students[0]?.id || '');
  const [gdprReason, setGdprReason] = useState('Guardian verified portability / erasure request');
  const [gdprStatus, setGdprStatus] = useState<string | null>(null);

  const mergedTenants = useMemo(() => {
    const map = new Map<string, TenantConfig>();
    for (const def of DEFAULT_SAAS_TENANTS) {
      map.set(def.tenantId, def);
    }
    for (const rec of tenants) {
      const existingDefault = map.get(rec.tenantId);
      map.set(rec.tenantId, {
        tenantId: rec.tenantId,
        slug: rec.slug,
        name: rec.name,
        nameOm: rec.nameOm,
        nameAr: rec.nameAr,
        deliveryMode: rec.deliveryMode || existingDefault?.deliveryMode,
        idPrefix: rec.idPrefix,
        currency: rec.currency,
        calendarEngine: rec.calendarEngine,
        primaryColor: rec.primaryColor,
        paymentGateways: rec.paymentGateways || [],
        isPrimaryRootTenant: rec.isPrimaryRootTenant,
      });
    }
    return Array.from(map.values());
  }, [tenants]);

  const loadLiveManifest = async () => {
    setRefreshingManifest(true);
    try {
      const m = await fetchLiveAppBundleManifest();
      setLiveManifest(m);
    } catch {
      // Keep client live export functional even if manifest endpoint is unreachable
    } finally {
      setRefreshingManifest(false);
    }
  };

  const runDatabaseHealthCheck = async () => {
    setCheckingHealth(true);
    const fsStart = Date.now();
    try {
      const ok = await testFirestoreConnection();
      setFirestoreOk(ok);
      setFirestoreLatencyMs(Date.now() - fsStart);
    } catch {
      setFirestoreOk(false);
      setFirestoreLatencyMs(Date.now() - fsStart);
    }
    const sqlReport = await fetchSqlHealthStatus();
    setSqlHealth(sqlReport);
    setCheckingHealth(false);
  };

  useEffect(() => {
    void runDatabaseHealthCheck();
    void loadLiveManifest();
    const unsub = subscribeSqlSyncSnapshot(setSyncSnapshot);
    return unsub;
  }, []);

  useEffect(() => {
    if (navFocus?.action === 'open_bulk_import' && canBulkImport) {
      setShowBulkImport(true);
    }
  }, [navFocus, canBulkImport]);

  const triggerTextFileDownload = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportLiveDocuments = async (format: 'md' | 'doc' | 'pdf') => {
    setExportBundleBusy(format === 'pdf' ? 'pdf' : 'docs');
    setExportBundleMsg(null);
    try {
      let latestManifest = liveManifest;
      try {
        latestManifest = await fetchLiveAppBundleManifest();
        setLiveManifest(latestManifest);
      } catch {
        // Fallback to cached manifest or live client state
      }
      const ctx = {
        settings,
        students,
        halaqahs,
        staff,
        branches,
        subjects,
        allUsers,
        manifest: latestManifest,
      };
      const dateTag = todayISOEthiopia();
      if (format === 'md') {
        const md = buildSelfUpdatingAppMarkdownDoc(ctx);
        const filename = `alfurqaan-live-docs-${dateTag}.md`;
        triggerTextFileDownload(md, filename, 'text/markdown;charset=utf-8');
        setExportBundleMsg({ type: 'success', text: `Downloaded updated system document (${filename}).` });
      } else if (format === 'doc') {
        const htmlDoc = buildSelfUpdatingAppHtmlDocument(ctx);
        const filename = `alfurqaan-live-docs-${dateTag}.doc.html`;
        triggerTextFileDownload(htmlDoc, filename, 'application/msword;charset=utf-8');
        setExportBundleMsg({ type: 'success', text: `Downloaded updated Word-ready document (${filename}).` });
      } else {
        const { fileName } = await exportDashboardSnapshotPdf({
          institutionName: settings.institutionNameEn,
          academicYear: settings.activeAcademicYear,
          generatedByName: user.displayName || user.email || 'Markaz Admin',
          snapshotDate: dateTag,
          kpis: [
            { label: 'App Version / Revision', value: latestManifest?.revisionFingerprint || 'LIVE-CLIENT-SYNC' },
            { label: 'Source Files Tracked', value: String(latestManifest?.fileCount ?? 0) },
            { label: 'Enrolled Students', value: String(students.length) },
            { label: 'Active Halaqahs', value: String(halaqahs.filter((h) => h.active).length) },
            { label: 'Faculty & Staff', value: String(staff.length) },
            { label: 'Branches (Dameewwan)', value: String(branches.length || OFFICIAL_DAMEE_BARNOOTAA.length) },
          ],
          sections: [
            {
              title: 'Official Damee Barnootaa',
              columns: ['Koodii', 'Damee Name'],
              rows: (branches.length > 0 ? branches : OFFICIAL_DAMEE_BARNOOTAA).map((b) => [b.code, b.name]),
            },
            {
              title: 'Firestore Collections',
              columns: ['Collection'],
              rows: (latestManifest?.collections || []).map((c) => [c]),
            },
          ],
        });
        setExportBundleMsg({ type: 'success', text: `Downloaded live PDF specification (${fileName}).` });
      }
    } catch (err) {
      setExportBundleMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to generate live app documentation.',
      });
    } finally {
      setExportBundleBusy(null);
    }
  };

  const handleExportLiveHtmlApp = async () => {
    setExportBundleBusy('html');
    setExportBundleMsg(null);
    try {
      let latestManifest = liveManifest;
      try {
        latestManifest = await fetchLiveAppBundleManifest();
        setLiveManifest(latestManifest);
      } catch {
        // Fallback to cached manifest or live client state
      }
      const html = buildSelfUpdatingAppHtmlDocument({
        settings,
        students,
        halaqahs,
        staff,
        branches,
        subjects,
        allUsers,
        manifest: latestManifest,
      });
      const filename = `alfurqaan-live-app-${todayISOEthiopia()}.html`;
      triggerTextFileDownload(html, filename, 'text/html;charset=utf-8');
      setExportBundleMsg({
        type: 'success',
        text: `Downloaded self-updating standalone HTML bundle (${filename}).`,
      });
    } catch (err) {
      setExportBundleMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to export live HTML bundle.',
      });
    } finally {
      setExportBundleBusy(null);
    }
  };

  const handleExportLiveSourceCodeZip = async () => {
    setExportBundleBusy('code');
    setExportBundleMsg(null);
    try {
      const filename = await downloadLiveServerAppBundle(
        'code',
        `alfurqaan-app-code-${todayISOEthiopia()}.zip`
      );
      await loadLiveManifest();
      setExportBundleMsg({
        type: 'success',
        text: `Downloaded latest live source code archive (${filename}).`,
      });
    } catch (err) {
      setExportBundleMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to download live source code archive.',
      });
    } finally {
      setExportBundleBusy(null);
    }
  };

  const handleDownloadWorkspaceBackup = () => {
    const snapshot = {
      exportedAt: new Date().toISOString(),
      institution: settings,
      summaryCounts: {
        users: allUsers.length,
        students: students.length,
        halaqahs: halaqahs.length,
        auditLogs: auditLogs.length,
      },
      students,
      halaqahs,
      users: allUsers.map((u) => ({
        uid: u.uid,
        displayName: u.displayName,
        email: u.email,
        role: u.role,
        assignedHalaqahIds: u.assignedHalaqahIds || [],
      })),
      recentAuditLogs: auditLogs.slice(0, 200),
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `alfurqaan-backup-${todayISOEthiopia()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleManualRetrySyncs = async () => {
    setRetryingSync(true);
    try {
      await retryPendingSqlSyncs();
      await runDatabaseHealthCheck();
    } finally {
      setRetryingSync(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSavedMsg(null);
    try {
      const mMin = Math.min(100, Math.max(70, Number(mumtazMin) || 90));
      const jjMin = Math.min(mMin - 1, Math.max(50, Number(jayyidJiddanMin) || 80));
      const jMin = Math.min(jjMin - 1, Math.max(40, Number(jayyidMin) || 70));
      const mqMin = Math.min(jMin - 1, Math.max(30, Number(maqbulMin) || 60));

      await updateInstitutionSettings(
        {
          institutionNameOm: institutionNameOm.trim().slice(0, 160) || settings.institutionNameOm,
          institutionNameAr: institutionNameAr.trim().slice(0, 160) || settings.institutionNameAr,
          institutionNameEn: institutionNameEn.trim().slice(0, 160) || settings.institutionNameEn,
          location: location.trim().slice(0, 180) || settings.location,
          contactPhone: contactPhone.trim().slice(0, 40),
          contactEmail: contactEmail.trim().slice(0, 120),
          contactHandle: contactHandle.trim().slice(0, 80),
          directorName: directorName.trim().slice(0, 120),
          supervisorName: supervisorName.trim().slice(0, 120),
          mottoOm: mottoOm.trim().slice(0, 160),
          mottoEn: mottoEn.trim().slice(0, 160),
          defaultLanguage: defaultLang,
          hijriDisplayEnabled,
          activeAcademicYear: academicYear.trim().slice(0, 40) || settings.activeAcademicYear,
          activeTerm: activeTerm.trim().slice(0, 40) || 'Term 1',
          dashboardNotice: dashboardNotice.trim().slice(0, 500),
          cancelledDates,
          gradingScale: {
            mumtazMin: mMin,
            jayyidJiddanMin: jjMin,
            jayyidMin: jMin,
            maqbulMin: mqMin,
          },
        },
        user.uid
      );
      await logAuditEvent({
        actorRole: user.role,
        action: 'UPDATE_SETTINGS',
        entity: 'settings',
        entityId: 'institution',
        summary: `Updated basic institution profile & settings (name="${institutionNameEn.trim()}", year=${academicYear}, term=${activeTerm}, defaultLanguage=${defaultLang})`,
      });
      setSavedMsg('Basic institution information & settings updated.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'settings/institution');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAddCancelledDate = () => {
    if (!newCancelledDate) return;
    if (!cancelledDates.includes(newCancelledDate)) {
      setCancelledDates((prev) => [...prev, newCancelledDate].sort());
    }
  };

  const handleRemoveCancelledDate = (dateStr: string) => {
    setCancelledDates((prev) => prev.filter((d) => d !== dateStr));
  };

  const handleUpdateUserRole = async (target: UserProfile, newRole: UserRole) => {
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        role: newRole,
        roleAssignedByAdmin: true,
        roleRequestStatus: 'approved',
        updatedAt: new Date().toISOString(),
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'CHANGE_USER_ROLE',
        entity: 'users',
        entityId: target.uid,
        summary: `Assigned ${target.email} role to ${newRole} via System Settings`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    }
  };

  const handleUnlockUserLinkRole = async (target: UserProfile) => {
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        roleAssignedByAdmin: false,
        updatedAt: new Date().toISOString(),
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'UNLOCK_USER_LINK_ROLE',
        entity: 'users',
        entityId: target.uid,
        summary: `Re-enabled open Al-Furqan App Link role switching for ${target.email}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    }
  };

  const handleApproveRequestedRole = async (target: UserProfile, decision: 'approved' | 'rejected') => {
    if (!target.requestedRole) return;
    setApprovingUid(target.uid);
    try {
      const nextRole = decision === 'approved' ? target.requestedRole : target.role;
      await updateDoc(doc(db, 'users', target.uid), {
        role: nextRole,
        roleAssignedByAdmin: true,
        roleRequestStatus: decision,
        updatedAt: new Date().toISOString(),
      });
      await logAuditEvent({
        actorRole: user.role,
        action: decision === 'approved' ? 'APPROVE_USER_ROLE' : 'REJECT_USER_ROLE',
        entity: 'users',
        entityId: target.uid,
        summary: `${decision === 'approved' ? 'Approved' : 'Declined'} ${target.email} requested role (${target.requestedRole})`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
    } finally {
      setApprovingUid(null);
    }
  };

  const handleToggleHalaqahAssign = async (target: UserProfile, halaqahId: string) => {
    const current = new Set(target.assignedHalaqahIds || []);
    if (current.has(halaqahId)) current.delete(halaqahId);
    else current.add(halaqahId);
    await updateDoc(doc(db, 'users', target.uid), {
      assignedHalaqahIds: Array.from(current),
      updatedAt: new Date().toISOString(),
    });
  };

  const auditEntities = useMemo(
    () => Array.from(new Set(auditLogs.map((l) => l.entity).filter(Boolean))).sort(),
    [auditLogs]
  );

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditEntityFilter !== 'all' && log.entity !== auditEntityFilter) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.entity.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q) ||
        log.actorEmail.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSearch, auditEntityFilter]);

  return (
    <div className="space-y-6">
      {/* Live Database Health & SQL Auto-Retry Monitor */}
      <div
        id="settings-db-health"
        className="scroll-mt-24 rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAF3ED] pb-3">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-[#145A32]" />
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                {t(lang, 'databaseHealthTitle')}
              </h3>
              <p className="text-xs text-[#4A6355]">
                Real-time Firestore connectivity, Cloud SQL proxy sync diagnostics, and exponential backoff auto-retry queue.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={checkingHealth}
              onClick={() => void runDatabaseHealthCheck()}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-1.5 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
              <span>{checkingHealth ? t(lang, 'loading') : 'Refresh Health'}</span>
            </button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3 text-xs">
          {/* 1. Cloud Firestore Card */}
          <div className="rounded-xl border border-[#D6E3DA] bg-[#F9FBF9] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#0B3D2E]">Cloud Firestore</span>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${
                  firestoreOk === true
                    ? 'bg-[#EAF3ED] text-[#145A32]'
                    : firestoreOk === false
                      ? 'bg-red-100 text-red-800'
                      : 'bg-slate-100 text-slate-700'
                }`}
              >
                {firestoreOk === true
                  ? 'Connected'
                  : firestoreOk === false
                    ? 'Offline / Error'
                    : 'Checking'}
              </span>
            </div>
            <p className="font-mono-tabular text-[11px] text-[#4A6355]">
              Latency: {firestoreLatencyMs !== null ? `${firestoreLatencyMs} ms` : '—'}
            </p>
            <p className="text-[11px] text-[#334E3F]">
              Primary real-time store for students, attendance, Hifz, finance & certificates.
            </p>
          </div>

          {/* 2. SQL Sync Service Card */}
          <div className="rounded-xl border border-[#D6E3DA] bg-[#F9FBF9] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#0B3D2E]">SQL Sync Service</span>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${
                  sqlHealth?.status === 'connected'
                    ? 'bg-[#EAF3ED] text-[#145A32]'
                    : sqlHealth?.status === 'unconfigured'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-red-100 text-red-800'
                }`}
              >
                {sqlHealth?.status || 'Checking'}
              </span>
            </div>
            <p className="font-mono-tabular text-[11px] text-[#4A6355]">
              Port: {sqlHealth?.meta?.resolvedPort ?? '—'}
              {sqlHealth?.meta?.portAdjusted
                ? ` (auto-resolved from ${sqlHealth.meta.configuredPort})`
                : ''}{' '}
              · Latency: {sqlHealth?.latencyMs !== null && sqlHealth?.latencyMs !== undefined ? `${sqlHealth.latencyMs} ms` : '—'}
            </p>
            {sqlHealth?.counts && sqlHealth.status === 'connected' ? (
              <p className="font-mono-tabular text-[11px] text-[#334E3F]">
                Rows: {sqlHealth.counts.usersCount} users · {sqlHealth.counts.studentsCount} students ·{' '}
                {sqlHealth.counts.goalsCount} goals
              </p>
            ) : (
              <p className="text-[11px] text-amber-800">
                {sqlHealth?.notice || 'Probing Cloud SQL proxy endpoint...'}
              </p>
            )}
          </div>

          {/* 3. Pending Sync Errors & Auto-Retry Queue */}
          <div className="rounded-xl border border-[#D6E3DA] bg-[#F9FBF9] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#0B3D2E]">Auto-Retry Queue</span>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-bold uppercase ${
                  failedSyncCount > 0
                    ? 'bg-red-100 text-red-800'
                    : syncSnapshot.pendingCount > 0
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-[#EAF3ED] text-[#145A32]'
                }`}
              >
                {syncSnapshot.pendingCount} pending · {failedSyncCount} failed
              </span>
            </div>
            <p className="font-mono-tabular text-[11px] text-[#4A6355]">
              Completed Syncs: {syncSnapshot.totalSucceeded}
              {syncSnapshot.lastSyncAt
                ? ` · Last OK ${syncSnapshot.lastSyncAt.slice(11, 19)}`
                : ''}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={retryingSync || (syncSnapshot.pendingCount === 0 && failedSyncCount === 0)}
                onClick={() => void handleManualRetrySyncs()}
                className="inline-flex items-center gap-1 rounded border border-[#145A32]/40 bg-white px-2.5 py-1 text-[11px] font-bold text-[#145A32] hover:bg-[#EAF3ED] disabled:opacity-50"
              >
                <Activity className="h-3 w-3" />
                <span>Retry Now</span>
              </button>
              {failedSyncCount > 0 && (
                <button
                  type="button"
                  onClick={() => clearFailedSqlSyncs()}
                  className="rounded border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                >
                  Clear Failed
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Active / Failed Sync Queue Items */}
        {syncSnapshot.pendingItems.length > 0 && (
          <div className="rounded-lg border border-[#EAF3ED] bg-[#FFFEFA] p-3 space-y-2 text-xs">
            <p className="font-bold text-[#0B3D2E]">Queued & Retrying Sync Jobs</p>
            <div className="divide-y divide-[#EAF3ED]">
              {syncSnapshot.pendingItems.map((job) => (
                <div key={job.jobKey} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <div>
                    <span className="font-mono-tabular font-bold text-[#145A32]">{job.label || job.jobKey}</span>
                    <span className="ml-2 text-[#4A6355]">
                      Attempt {job.attempt}/{job.maxAttempts}
                    </span>
                    {job.lastError && (
                      <p className="text-[11px] text-red-700">{job.lastError}</p>
                    )}
                  </div>
                  <div className="text-right font-mono-tabular text-[11px]">
                    <span
                      className={`font-bold uppercase ${
                        job.status === 'failed' ? 'text-red-700' : 'text-amber-800'
                      }`}
                    >
                      {job.status}
                    </span>
                    {job.nextRetryAt && (
                      <p className="text-[#4A6355]">Next: {job.nextRetryAt.slice(11, 19)}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bulk Excel / CSV Import Launcher */}
      {canBulkImport && (
        <div
          id="settings-bulk-import"
          className="scroll-mt-24 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C49A45]/70 bg-[#FFFEFA] p-5"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#145A32]">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                {t(lang, 'bulkImportTitle')}
              </h3>
              <p className="text-xs text-[#4A6355]">{t(lang, 'bulkImportSub')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowBulkImport(true)}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
          >
            <Upload className="h-4 w-4" />
            <span>{t(lang, 'bulkImportBtn')}</span>
          </button>
        </div>
      )}

      {showBulkImport && (
        <BulkImportModal
          lang={lang}
          user={user}
          defaultEntity="students"
          allowEntitySwitch={true}
          students={students}
          halaqahs={halaqahs}
          staff={staff}
          branches={branches}
          subjects={subjects}
          gradingScale={settings.gradingScale}
          defaultAcademicYear={settings.activeAcademicYear}
          onClose={() => setShowBulkImport(false)}
        />
      )}

      {canEdit && (
        <form
          id="settings-institution"
          onSubmit={handleSaveSettings}
          className="scroll-mt-24 rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAF3ED] pb-3">
            <div className="flex items-center gap-3">
              <MarkazCrest size={40} />
              <div>
                <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                  {t(lang, 'institutionSettings')}
                </h3>
                <p className="text-[11px] text-[#4A6355]">
                  Edit Markaz identity, contact details, leadership signatures, academic term, and grading scale.
                </p>
              </div>
            </div>
            <button
              type="submit"
              disabled={savingSettings}
              className="rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60"
            >
              {savingSettings ? t(lang, 'loading') : t(lang, 'save')}
            </button>
          </div>

          {savedMsg && (
            <div className="flex items-center gap-2 rounded-lg bg-[#EAF3ED] px-3 py-2 text-xs font-semibold text-[#145A32]">
              <CheckCircle2 className="h-4 w-4" />
              <span>{savedMsg}</span>
            </div>
          )}

          {/* 1. Basic Institution Identity & Contact */}
          <div className="rounded-xl border border-[#EAF3ED] bg-[#F9FBF9] p-4 space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[#145A32]">
              Basic Institution Identity & Contact
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B3D2E]">
                  Institution Name (Afaan Oromoo)
                </label>
                <input
                  required
                  value={institutionNameOm}
                  onChange={(e) => setInstitutionNameOm(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B3D2E]">
                  Institution Name (Arabic)
                </label>
                <input
                  required
                  dir="rtl"
                  value={institutionNameAr}
                  onChange={(e) => setInstitutionNameAr(e.target.value)}
                  className="font-arabic w-full rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B3D2E]">
                  Institution Name (English)
                </label>
                <input
                  required
                  value={institutionNameEn}
                  onChange={(e) => setInstitutionNameEn(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B3D2E]">
                  Location / Campus Address
                </label>
                <input
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B3D2E]">
                  Primary Phone / WhatsApp
                </label>
                <input
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+251935097339"
                  className="w-full rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B3D2E]">
                  Official Email
                </label>
                <input
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="markazalfurqan19@gmail.com"
                  className="w-full rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B3D2E]">
                  Social / Telegram Handle
                </label>
                <input
                  value={contactHandle}
                  onChange={(e) => setContactHandle(e.target.value)}
                  placeholder="@markazulfurqaan44"
                  className="w-full rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B3D2E]">
                  Director Name (Certificates / Reports)
                </label>
                <input
                  value={directorName}
                  onChange={(e) => setDirectorName(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B3D2E]">
                  Supervisor Name (Certificates / Reports)
                </label>
                <input
                  value={supervisorName}
                  onChange={(e) => setSupervisorName(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B3D2E]">
                  Tagline / Motto (Afaan Oromoo)
                </label>
                <input
                  value={mottoOm}
                  onChange={(e) => setMottoOm(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B3D2E]">
                  Tagline / Motto (English)
                </label>
                <input
                  value={mottoEn}
                  onChange={(e) => setMottoEn(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#0B3D2E]">
                  Dashboard Banner Notice
                </label>
                <input
                  value={dashboardNotice}
                  onChange={(e) => setDashboardNotice(e.target.value)}
                  placeholder="Optional notice displayed at top of Dashboard..."
                  className="w-full rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
            </div>
          </div>

          {/* 2. Academic Term, Language & Grading Scale */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold">Default Language</label>
              <select
                value={defaultLang}
                onChange={(e) => setDefaultLang(e.target.value as MarkazLanguage)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              >
                <option value="om">Afaan Oromoo</option>
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Academic Year</label>
              <input
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Active Term</label>
              <input
                value={activeTerm}
                onChange={(e) => setActiveTerm(e.target.value)}
                placeholder="Term 1"
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
            </div>
            <div className="flex items-end pb-1.5">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-2 text-xs font-semibold text-[#0B3D2E] w-full">
                <input
                  type="checkbox"
                  checked={hijriDisplayEnabled}
                  onChange={(e) => setHijriDisplayEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[#145A32]"
                />
                <span>Display Hijri Calendar</span>
              </label>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Mumtaz Min Score (%)</label>
              <input
                type="number"
                value={mumtazMin}
                onChange={(e) => setMumtazMin(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Jayyid Jiddan Min (%)</label>
              <input
                type="number"
                value={jayyidJiddanMin}
                onChange={(e) => setJayyidJiddanMin(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Jayyid Min (%)</label>
              <input
                type="number"
                value={jayyidMin}
                onChange={(e) => setJayyidMin(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Maqbul Min (%)</label>
              <input
                type="number"
                value={maqbulMin}
                onChange={(e) => setMaqbulMin(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
              />
            </div>
          </div>

          {/* Cancelled School Days Manager */}
          <div className="rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#0B3D2E]">{t(lang, 'cancelledDayLabel')}</p>
                <p className="text-[11px] text-[#4A6355]">
                  Dates marked here are excluded from absence rates and attendance reports.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={newCancelledDate}
                  onChange={(e) => setNewCancelledDate(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-1 font-mono-tabular text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddCancelledDate}
                  className="rounded-lg border border-[#145A32] bg-white px-3 py-1 text-xs font-bold text-[#145A32] hover:bg-[#EAF3ED]"
                >
                  Add Closure Date
                </button>
              </div>
            </div>
            {cancelledDates.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {cancelledDates.map((d) => (
                  <span
                    key={d}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#C49A45]/60 bg-[#FFFBEB] px-2.5 py-1 font-mono-tabular text-[11px] font-semibold text-[#7A5915]"
                  >
                    <span>{d}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveCancelledDate(d)}
                      className="text-red-700 hover:text-red-900"
                      aria-label={`Remove ${d}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60"
          >
            {savingSettings ? t(lang, 'loading') : t(lang, 'save')}
          </button>
        </form>
      )}

      {/* RBAC Role Management & Role Request Approvals */}
      {canEdit && (
        <div
          id="settings-users"
          className="scroll-mt-24 rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              User Roles & Halaqah Scope ({allUsers.length})
            </h3>
            {allUsers.some((u) => u.roleRequestStatus === 'pending' && u.requestedRole) && (
              <span className="rounded-md border border-[#C49A45]/60 bg-[#FFFBEB] px-2.5 py-1 text-[11px] font-bold text-[#7A5915]">
                {allUsers.filter((u) => u.roleRequestStatus === 'pending' && u.requestedRole).length} Pending Role Request(s)
              </span>
            )}
          </div>
          <div className="divide-y divide-[#EAF3ED] text-xs">
            {allUsers
              .slice()
              .sort((a, b) => {
                const aPend = a.roleRequestStatus === 'pending' && a.requestedRole ? 0 : 1;
                const bPend = b.roleRequestStatus === 'pending' && b.requestedRole ? 0 : 1;
                return aPend - bPend || (a.displayName || '').localeCompare(b.displayName || '');
              })
              .map((u) => (
                <div key={u.uid} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold text-[#0E2419]">{u.displayName}</p>
                      {u.role !== 'super_admin' && (
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-bold ${
                            u.roleAssignedByAdmin
                              ? 'border-[#145A32]/40 bg-[#EAF3ED] text-[#145A32]'
                              : 'border-sky-300 bg-sky-50 text-sky-800'
                          }`}
                        >
                          {u.roleAssignedByAdmin ? 'Assigned in Settings' : 'Open Link Access'}
                        </span>
                      )}
                      {u.roleRequestStatus === 'pending' && u.requestedRole && (
                        <span className="rounded border border-[#C49A45] bg-[#FFFBEB] px-2 py-0.5 text-[10px] font-bold text-[#92400E]">
                          Requested: {t(lang, `role_${u.requestedRole}`)}
                        </span>
                      )}
                    </div>
                    <p className="text-[#4A6355]">{u.email}</p>
                    {u.role === 'muallim' && halaqahs.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {halaqahs.map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => handleToggleHalaqahAssign(u, h.id)}
                            className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                              u.assignedHalaqahIds?.includes(h.id)
                                ? 'border-[#145A32] bg-[#EAF3ED] text-[#145A32]'
                                : 'border-[#D6E3DA] text-[#4A6355]'
                            }`}
                          >
                            {h.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {u.roleRequestStatus === 'pending' && u.requestedRole && (
                      <>
                        <button
                          type="button"
                          disabled={approvingUid === u.uid}
                          onClick={() => void handleApproveRequestedRole(u, 'approved')}
                          className="rounded-lg bg-[#145A32] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60"
                        >
                          Approve Role
                        </button>
                        <button
                          type="button"
                          disabled={approvingUid === u.uid}
                          onClick={() => void handleApproveRequestedRole(u, 'rejected')}
                          className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                        >
                          Decline
                        </button>
                      </>
                    )}
                    {u.roleAssignedByAdmin && u.role !== 'super_admin' && u.uid !== user.uid && (
                      <button
                        type="button"
                        onClick={() => void handleUnlockUserLinkRole(u)}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                        title="Allow this user to pick roles again with the app link"
                      >
                        Reset to Link Role
                      </button>
                    )}
                    <select
                      disabled={
                        (u.uid === user.uid && user.role === 'super_admin') ||
                        (u.role === 'super_admin' && user.role !== 'super_admin')
                      }
                      value={u.role}
                      onChange={(e) => handleUpdateUserRole(u, e.target.value as UserRole)}
                      className="rounded-lg border border-[#D6E3DA] px-2.5 py-1.5 text-xs font-semibold"
                    >
                      {(
                        [
                          ...(user.role === 'super_admin' ? (['super_admin'] as UserRole[]) : []),
                          'director',
                          'registrar',
                          'muallim',
                          'examiner',
                          'accountant',
                          'sponsorship_officer',
                          'librarian',
                          'guardian',
                          'student',
                          'support_operator',
                          'auditor',
                        ] as UserRole[]
                      ).map((r) => (
                        <option key={r} value={r}>
                          {t(lang, `role_${r}`)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Self-Updating App Export Center (Documents, HTML & Code) */}
      <div
        id="settings-app-export"
        data-testid="settings-app-export-center"
        className="scroll-mt-24 rounded-xl border border-[#C49A45]/60 bg-[#FFFDF9] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2D8] pb-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-5 w-5 text-[#145A32]" />
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                Live App Export Center (Documents, HTML &amp; Code)
              </h3>
              <p className="text-xs text-[#4A6355]">
                Automatically reflects every update to your app code, schema, curriculum, branches, and settings.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono-tabular text-[#4A6355]">
              {liveManifest
                ? `Rev ${liveManifest.revisionFingerprint} · ${liveManifest.fileCount} files`
                : `Live Sync · ${students.length} students · ${staff.length} staff`}
            </span>
            <button
              type="button"
              onClick={() => void loadLiveManifest()}
              disabled={refreshingManifest}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-white px-3 py-1 text-xs font-bold text-[#0B3D2E] hover:bg-[#EAF3ED] disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshingManifest ? 'animate-spin' : ''}`} />
              <span>Refresh Sync</span>
            </button>
          </div>
        </div>

        {exportBundleMsg && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
              exportBundleMsg.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            {exportBundleMsg.text}
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-3">
          {/* Documents */}
          <div className="flex flex-col justify-between rounded-xl border border-[#D6E3DA] bg-white p-4 space-y-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D2E]">
                <FileText className="h-4 w-4 text-[#145A32]" />
                <span>Documents (Auto-Updated Spec)</span>
              </div>
              <p className="text-[11px] text-[#4A6355]">
                Live system &amp; operational guide synced with current branches, 13 programs, RBAC roles, and settings.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                data-testid="export-app-docs-md-btn"
                disabled={exportBundleBusy !== null}
                onClick={() => void handleExportLiveDocuments('md')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exportBundleBusy === 'docs' ? t(lang, 'loading') : 'Markdown (.md)'}</span>
              </button>
              <button
                type="button"
                data-testid="export-app-docs-pdf-btn"
                disabled={exportBundleBusy !== null}
                onClick={() => void handleExportLiveDocuments('pdf')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#145A32] bg-white px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#EAF3ED] disabled:opacity-50 whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{exportBundleBusy === 'pdf' ? t(lang, 'loading') : 'PDF Spec'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportLiveDocuments('doc')}
                disabled={exportBundleBusy !== null}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-1.5 text-xs font-semibold text-[#0B3D2E] hover:bg-[#EAF3ED] disabled:opacity-50 whitespace-nowrap"
              >
                <span>Word (.doc)</span>
              </button>
            </div>
          </div>

          {/* HTML */}
          <div className="flex flex-col justify-between rounded-xl border border-[#D6E3DA] bg-white p-4 space-y-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D2E]">
                <Globe className="h-4 w-4 text-[#145A32]" />
                <span>HTML (Standalone App Snapshot)</span>
              </div>
              <p className="text-[11px] text-[#4A6355]">
                Single-file responsive HTML portal reflecting current settings, enrollment counts, and module tree.
              </p>
            </div>
            <div>
              <button
                type="button"
                data-testid="export-app-html-btn"
                disabled={exportBundleBusy !== null}
                onClick={() => void handleExportLiveHtmlApp()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B3D2E] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#145A32] disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exportBundleBusy === 'html' ? t(lang, 'loading') : 'Download Live HTML (.html)'}</span>
              </button>
            </div>
          </div>

          {/* Code */}
          <div className="flex flex-col justify-between rounded-xl border border-[#D6E3DA] bg-white p-4 space-y-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D2E]">
                <Code className="h-4 w-4 text-[#145A32]" />
                <span>Code (Live Source ZIP Bundle)</span>
              </div>
              <p className="text-[11px] text-[#4A6355]">
                Complete TypeScript, React, Express &amp; Firestore Rules codebase packaged fresh on every update (secrets excluded).
              </p>
            </div>
            <div>
              <button
                type="button"
                data-testid="export-app-code-btn"
                disabled={exportBundleBusy !== null}
                onClick={() => void handleExportLiveSourceCodeZip()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#C49A45] bg-[#FBF8EE] px-3.5 py-1.5 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF] disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{exportBundleBusy === 'code' ? t(lang, 'loading') : 'Download Source Code (.zip)'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Tenancy & Currency / Calendar Plugin Manager */}
      <div
        id="settings-tenancy"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <Globe className="h-5 w-5 text-[#0B192C]" />
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B192C]">
                Multi-Tenant Isolation, Currency &amp; Dual-Calendar Plugins
              </h3>
              <p className="text-xs text-slate-500">
                Active workspace: <span className="font-mono-tabular font-bold text-[#0B192C]">{activeTenant.slug}.ilmcore.cloud</span> · Currency <span className="font-mono-tabular">{activeTenant.currency}</span> · {activeTenant.calendarEngine}
              </p>
            </div>
          </div>
          <select
            aria-label="Active SaaS Tenant"
            value={activeTenant.tenantId}
            onChange={(e) => onSelectTenant?.(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-[#0B192C]"
          >
            {mergedTenants.map((ten) => (
              <option key={ten.tenantId} value={ten.tenantId}>
                {ten.name} ({ten.idPrefix}- · {ten.currency} · {ten.calendarEngine})
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 text-xs">
          {mergedTenants.map((ten) => (
            <div
              key={ten.tenantId}
              className={`rounded-xl border p-3 ${
                ten.tenantId === activeTenant.tenantId
                  ? 'border-[#0B192C] bg-slate-50'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#0B192C]">{ten.name}</span>
                <span className="font-mono-tabular text-[11px] font-bold text-amber-700 shrink-0">
                  {ten.idPrefix}-
                </span>
              </div>
              <p className="mt-1 font-mono-tabular text-[11px] text-slate-500">
                {ten.slug}.ilmcore.cloud
              </p>
              <p className="mt-1 text-[11px] text-slate-600">
                {ten.currency} · {ten.calendarEngine}
              </p>
            </div>
          ))}
        </div>

        {canEdit && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const slugClean = (newTenantSlug || newTenantName)
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9-]+/g, '-')
                .replace(/^-|-$/g, '')
                .slice(0, 48);
              const prefixClean = (newTenantPrefix || 'ILM')
                .trim()
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, '')
                .slice(0, 6);
              if (!slugClean || slugClean.length < 2 || !newTenantName.trim()) return;
              try {
                const now = new Date().toISOString();
                await setDoc(doc(db, 'tenants', slugClean), {
                  id: slugClean,
                  tenantId: slugClean,
                  slug: slugClean,
                  name: newTenantName.trim().slice(0, 140),
                  idPrefix: prefixClean || 'ILM',
                  currency: newTenantCurrency,
                  calendarEngine: newTenantCalendar,
                  primaryColor: '#0B192C',
                  paymentGateways:
                    newTenantCurrency === 'ETB'
                      ? ['chapa', 'telebirr', 'cash', 'bank']
                      : ['stripe', 'paypal', 'bank'],
                  createdBy: user.uid,
                  createdAt: now,
                  updatedAt: now,
                });
                onSelectTenant?.(slugClean);
                setNewTenantName('');
                setNewTenantSlug('');
                setTenantStatusMsg(
                  `Saved tenant ${slugClean}.ilmcore.cloud (${prefixClean}- · ${newTenantCurrency} · ${newTenantCalendar}).`
                );
              } catch (err) {
                handleFirestoreError(err, OperationType.WRITE, `tenants/${slugClean}`);
              }
            }}
            className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-6 text-xs"
          >
            <input
              required
              placeholder="New School Name"
              value={newTenantName}
              onChange={(e) => setNewTenantName(e.target.value)}
              className="lg:col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              placeholder="Subdomain slug (e.g. madinah)"
              value={newTenantSlug}
              onChange={(e) => setNewTenantSlug(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs"
            />
            <input
              required
              maxLength={6}
              placeholder="Prefix (MAD)"
              value={newTenantPrefix}
              onChange={(e) => setNewTenantPrefix(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 font-mono-tabular text-xs uppercase"
            />
            <select
              value={newTenantCurrency}
              onChange={(e) => setNewTenantCurrency(e.target.value as SupportedCurrency)}
              className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs"
            >
              {SUPPORTED_CURRENCIES.map((cur) => (
                <option key={cur} value={cur}>
                  {cur}
                </option>
              ))}
            </select>
            <div className="flex gap-2">
              <select
                value={newTenantCalendar}
                onChange={(e) => setNewTenantCalendar(e.target.value as CalendarEngineType)}
                className="flex-1 rounded-lg border border-slate-200 px-2 py-2 text-xs"
              >
                {SUPPORTED_CALENDAR_ENGINES.map((cal) => (
                  <option key={cal} value={cal}>
                    {cal}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="rounded-lg bg-[#0B192C] px-3 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642]"
              >
                Save
              </button>
            </div>
          </form>
        )}
        {tenantStatusMsg && (
          <p className="text-xs font-semibold text-emerald-700">{tenantStatusMsg}</p>
        )}
      </div>

      {/* 2FA (AAL2) Security Policies & GDPR / FERPA Privacy Governance */}
      <div
        id="settings-privacy"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <Lock className="h-5 w-5 text-[#0B192C]" />
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B192C]">
                2FA (AAL2) Enforcement Policies &amp; GDPR / FERPA Privacy Hub
              </h3>
              <p className="text-xs text-slate-500">
                Mandatory step-up verification for high-privilege roles plus portable JSON export &amp; student anonymization.
              </p>
            </div>
          </div>
          <span
            className={`rounded border px-2.5 py-1 font-mono-tabular text-[11px] font-bold uppercase ${
              mfaVerified || !requires2FA
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-amber-300 bg-amber-50 text-amber-900'
            }`}
          >
            Session: {mfaVerified ? 'AAL2 Verified' : requires2FA ? 'AAL1 (2FA Required)' : 'AAL1 Standard'}
          </span>
        </div>

        {/* Role Security Policy Matrix + Live Session Step-Up */}
        <div className="grid gap-4 lg:grid-cols-12 text-xs">
          <div className="lg:col-span-7 grid gap-2 sm:grid-cols-2">
            {Object.entries(ROLE_SECURITY_POLICIES).map(([roleKey, pol]) => (
              <div
                key={roleKey}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <div>
                  <p className="font-bold text-[#0B192C]">{pol.label}</p>
                  <p className="font-mono-tabular text-[10px] text-slate-500">{roleKey}</p>
                </div>
                <span
                  className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                    pol.requires2FA
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-slate-300 bg-white text-slate-600'
                  }`}
                >
                  {pol.requires2FA ? '2FA Mandatory' : 'Standard'}
                </span>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
            <div className="flex items-center gap-2 font-bold text-[#0B192C]">
              <KeyRound className="h-4 w-4 text-amber-600" />
              <span>Verify Session AAL2 Challenge</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="6-digit OTP (e.g. 482910)"
                value={twoFactorCode}
                onChange={(e) => setTwoFactorCode(e.target.value.replace(/[^0-9]/g, ''))}
                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono-tabular text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const ok = onVerifyTwoFactor ? onVerifyTwoFactor(twoFactorCode) : twoFactorCode.length === 6;
                  setTwoFactorFeedback(
                    ok
                      ? 'AAL2 verification recorded for current session.'
                      : 'Enter a valid 6-digit authenticator code.'
                  );
                }}
                className="rounded-lg bg-[#0B192C] px-3 py-1.5 text-xs font-bold text-amber-300"
              >
                Verify AAL2
              </button>
              {mfaVerified && onClearTwoFactor && (
                <button
                  type="button"
                  onClick={() => {
                    onClearTwoFactor();
                    setTwoFactorFeedback('AAL2 session elevation cleared.');
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                >
                  Lock
                </button>
              )}
            </div>
            {twoFactorFeedback && (
              <p className="text-[11px] font-semibold text-emerald-800">{twoFactorFeedback}</p>
            )}
          </div>
        </div>

        {/* GDPR / FERPA Portable JSON Export & Right-to-be-Forgotten */}
        <div className="border-t border-slate-100 pt-4 space-y-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              value={gdprStudentId}
              onChange={(e) => setGdprStudentId(e.target.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
            >
              <option value="">Select Student Record...</option>
              {students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.code} — {st.fullName}
                </option>
              ))}
            </select>
            <input
              value={gdprReason}
              onChange={(e) => setGdprReason(e.target.value)}
              placeholder="Compliance reference / reason..."
              className="lg:col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!gdprStudentId}
                onClick={async () => {
                  const st = students.find((s) => s.id === gdprStudentId);
                  if (!st) return;
                  const payload = {
                    exportedAt: new Date().toISOString(),
                    standard: 'GDPR_Art20_FERPA',
                    tenantId: activeTenant.tenantId,
                    student: st,
                  };
                  triggerTextFileDownload(
                    JSON.stringify(payload, null, 2),
                    `gdpr-export-${st.code}.json`,
                    'application/json'
                  );
                  if (['super_admin', 'director', 'registrar'].includes(user.role)) {
                    await addDoc(collection(db, 'gdprPrivacyActions'), {
                      tenantId: activeTenant.tenantId,
                      studentId: st.id,
                      studentCode: st.code,
                      actionType: 'gdpr_export_json',
                      actorUid: user.uid,
                      actorEmail: user.email,
                      reason: gdprReason.trim(),
                      createdAt: new Date().toISOString(),
                    });
                    await logAuditEvent({
                      actorRole: user.role,
                      action: 'GDPR_PORTABLE_EXPORT',
                      entity: 'students',
                      entityId: st.id,
                      summary: `Exported portable GDPR JSON for ${st.code}`,
                    });
                  }
                  setGdprStatus(`Downloaded portable JSON export for ${st.code}.`);
                }}
                className="flex-1 rounded-lg border border-[#0B192C] bg-white px-3 py-2 text-xs font-bold text-[#0B192C] disabled:opacity-50"
              >
                Export JSON
              </button>
              {['super_admin', 'director', 'registrar'].includes(user.role) && (
                <button
                  type="button"
                  disabled={!gdprStudentId}
                  onClick={async () => {
                    const st = students.find((s) => s.id === gdprStudentId);
                    if (!st) return;
                    const now = new Date().toISOString();
                    try {
                      await updateDoc(doc(db, 'students', st.id), {
                        fullName: `Anonymized Student (${st.code})`,
                        guardianName: 'Anonymized Guardian',
                        guardianPhone: 'REDACTED',
                        phone: '',
                        address: '',
                        dob: '',
                        photoUrl: '',
                        status: 'archived',
                        updatedAt: now,
                      });
                      await addDoc(collection(db, 'gdprPrivacyActions'), {
                        tenantId: activeTenant.tenantId,
                        studentId: st.id,
                        studentCode: st.code,
                        actionType: 'gdpr_right_to_be_forgotten',
                        actorUid: user.uid,
                        actorEmail: user.email,
                        reason: gdprReason.trim() || 'Right-to-be-Forgotten erasure',
                        createdAt: now,
                      });
                      await logAuditEvent({
                        actorRole: user.role,
                        action: 'GDPR_SOFT_ANONYMIZE',
                        entity: 'students',
                        entityId: st.id,
                        summary: `Executed GDPR Right-to-be-Forgotten anonymization on ${st.code}`,
                        reason: gdprReason.trim(),
                      });
                      setGdprStatus(`Soft-anonymized personal fields for ${st.code} while retaining aggregate audit.`);
                    } catch (err) {
                      handleFirestoreError(err, OperationType.UPDATE, `students/${st.id}`);
                    }
                  }}
                  className="flex-1 rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-white hover:bg-red-800 disabled:opacity-50"
                >
                  Anonymize (RTBF)
                </button>
              )}
            </div>
          </div>
          {gdprStatus && (
            <p className="font-semibold text-emerald-700">{gdprStatus}</p>
          )}
          {gdprPrivacyActions.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] space-y-1">
              <p className="font-bold text-[#0B192C]">
                Recent Privacy Compliance Log ({gdprPrivacyActions.length})
              </p>
              {gdprPrivacyActions.slice(0, 4).map((act) => (
                <div key={act.id} className="flex justify-between font-mono-tabular text-slate-600">
                  <span>
                    {act.actionType} · {act.studentCode}
                  </span>
                  <span>{act.createdAt.slice(0, 16).replace('T', ' ')}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Backup & Recovery Snapshot (Read-Only Client Export) */}
      <div
        id="settings-backup"
        className="scroll-mt-24 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D6E3DA] bg-[#F9FBF9] p-5"
      >
        <div className="flex items-center gap-3">
          <Database className="h-5 w-5 text-[#145A32]" />
          <div>
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'backupWorkspaceJson')}
            </h3>
            <p className="text-xs text-[#4A6355]">
              Export live settings, students, halaqahs, user roles & audit snapshot without altering Firestore records.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDownloadWorkspaceBackup}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[#145A32] bg-white px-4 py-2 text-xs font-bold text-[#145A32] hover:bg-[#EAF3ED]"
        >
          <Download className="h-4 w-4" />
          <span>{t(lang, 'backupWorkspaceJson')}</span>
        </button>
      </div>

      {/* Immutable Audit Trail */}
      <div
        id="settings-audit"
        className="scroll-mt-24 rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#145A32]" />
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'auditLogsTitle')} ({filteredAuditLogs.length})
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#4A6355]" />
              <input
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter action, actor, summary..."
                className="rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] py-1.5 pr-3 pl-8 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <select
              value={auditEntityFilter}
              onChange={(e) => setAuditEntityFilter(e.target.value)}
              className="rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-2.5 py-1.5 text-xs"
            >
              <option value="all">{t(lang, 'filterAll')} Entities</option>
              {auditEntities.map((ent) => (
                <option key={ent} value={ent}>
                  {ent}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="max-h-96 overflow-y-auto divide-y divide-[#EAF3ED] text-xs">
          {filteredAuditLogs.map((log) => (
            <div key={log.id} className="py-2.5">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-mono-tabular font-bold text-[#145A32]">
                  {log.action} ({log.entity})
                </span>
                <span className="font-mono-tabular text-[11px] text-[#4A6355]">
                  {log.timestamp.slice(0, 19).replace('T', ' ')}
                </span>
              </div>
              <p className="mt-0.5 text-[#0E2419]">{log.summary}</p>
              <p className="text-[11px] text-[#4A6355]">
                Actor: {log.actorEmail} ({log.actorRole}) {log.reason ? `• Reason: ${log.reason}` : ''}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
