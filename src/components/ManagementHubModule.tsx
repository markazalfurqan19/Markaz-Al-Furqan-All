import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Award,
  BellRing,
  BookMarked,
  BookOpen,
  Boxes,
  CalendarCheck,
  Clock,
  ClipboardCheck,
  Coins,
  Download,
  FileSpreadsheet,
  Globe,
  HandHeart,
  HeartHandshake,
  LayoutGrid,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { ArchivedReportsModule } from './ArchivedReportsModule.tsx';
import {
  AttendanceModule,
  ExamsModule,
  HalaqahsModule,
  HifzModule,
  StudentsModule,
} from './AcademicModules.tsx';
import { AssetsModule } from './AssetsModule.tsx';
import {
  AdmissionsModule,
  DonationsModule,
  FinanceModule,
  SponsorshipModule,
} from './FinanceAndCareModules.tsx';
import { GeneralProfileModule } from './GeneralProfileModule.tsx';
import {
  CertificatesModule,
  LibraryModule,
  NotificationsModule,
  ReportsAndAiModule,
  SettingsAndAuditModule,
  StaffModule,
} from './OperationsAndGovernanceModules.tsx';
import { WorkspaceHubModule } from './WorkspaceHubModule.tsx';
import { StaffAttendanceModule } from './StaffAttendanceModule.tsx';
import type { BrowserPushPermission } from '../lib/attendanceMonitorService.ts';
import {
  countOfficialStaffPendingSync,
  downloadCsvClient,
  seedMissingUstaazootaToStaff,
} from '../lib/markazDb.ts';
import { exportStaffPerformanceAttendancePdf } from '../lib/pdfReports.ts';
import { DEFAULT_SAAS_TENANTS, type TenantConfig } from '../lib/tenantScoping.ts';
import { t } from '../shared/i18n.ts';
import type { NavFocusState } from '../shared/navigationSchema.ts';
import { filterStaffDirectory, todayISOEthiopia } from '../shared/quranData.ts';
import type {
  AdmissionApplication,
  ArchivedReport,
  AssetItem,
  AttendanceRecord,
  AttendanceSessionRecord,
  AuditLog,
  Book,
  BookLoan,
  BranchDepartment,
  Campaign,
  Certificate,
  CourseMaterial,
  Donation,
  ExamRecord,
  FeePlan,
  GdprPrivacyActionLog,
  GeneralProfileData,
  Halaqah,
  HifzGoal,
  HifzLog,
  InstitutionSettings,
  Invoice,
  MarkazLanguage,
  NotificationRecord,
  Payment,
  Pledge,
  PortalPhoto,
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

type TileCategory =
  | 'all'
  | 'academics'
  | 'examinations'
  | 'finance_care'
  | 'campus_ops'
  | 'reports_portal'
  | 'governance';

interface ManagementTile {
  id: string;
  category: Exclude<TileCategory, 'all'>;
  kicker: string;
  title: string;
  description: string;
  countLabel: string;
  allowedRoles: UserRole[];
  icon: React.ComponentType<{ className?: string }>;
}

const ALL_STAFF_AND_ADMIN: UserRole[] = [
  'super_admin',
  'director',
  'registrar',
  'muallim',
  'examiner',
  'accountant',
  'sponsorship_officer',
  'librarian',
  'auditor',
];

export { StaffAttendanceModule };

export const StaffDirectory: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  staff: StaffMember[];
  halaqahs: Halaqah[];
  attendance?: AttendanceRecord[];
  teacherEvaluations?: TeacherEvaluation[];
  onOpenManageStaff?: () => void;
  onOpenStaffAttendance?: () => void;
}> = ({
  lang,
  user,
  staff,
  halaqahs,
  attendance = [],
  teacherEvaluations = [],
  onOpenManageStaff,
  onOpenStaffAttendance,
}) => {
  const [nameQuery, setNameQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [seedingStaff, setSeedingStaff] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);

  const canManageFaculty = ['super_admin', 'director', 'registrar'].includes(user.role);
  const canExportStaffPdf = ['super_admin', 'director', 'registrar', 'auditor', 'examiner'].includes(
    user.role
  );

  const halaqahNameMap = useMemo(() => {
    const map = new Map<string, string>();
    halaqahs.forEach((h) => map.set(h.id, h.name));
    return map;
  }, [halaqahs]);

  const roleOptions = useMemo(() => {
    const set = new Set<string>();
    staff.forEach((s) => {
      if (s.role) set.add(s.role);
    });
    return Array.from(set).sort();
  }, [staff]);

  const missingOfficialCount = useMemo(
    () => countOfficialStaffPendingSync(staff),
    [staff]
  );

  const filteredStaff = useMemo(
    () => filterStaffDirectory(staff, nameQuery, roleFilter),
    [staff, nameQuery, roleFilter]
  );

  const handleSyncOfficialTeachers = async () => {
    if (!canManageFaculty) return;
    setSeedingStaff(true);
    setSeedNotice(null);
    try {
      const added = await seedMissingUstaazootaToStaff(staff, user.uid);
      setSeedNotice(
        added > 0
          ? `Synced ${added} official Al-Furqaan Ustaaz(oota) to Staff Directory.`
          : 'All 25 official Al-Furqaan Ustaazoota are already synced.'
      );
    } catch (err) {
      setSeedNotice(err instanceof Error ? err.message : 'Unable to sync staff records.');
    } finally {
      setSeedingStaff(false);
    }
  };

  return (
    <section
      id="management-staff-directory"
      className="scroll-mt-24 rounded-xl border border-[#E7E2D8] bg-[#FFFDF9] p-5 shadow-xs space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E2D8] pb-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#145A32]">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-[#0B3D2E]">
              Staff Directory
            </h3>
            <p className="text-xs text-[#57534E]">
              Search Ustaazoota and staff members by name, role, subject, and contact details.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono-tabular rounded-lg border border-[#E7E2D8] bg-[#FAF8F5] px-2.5 py-1 text-xs font-bold text-[#0B3D2E]">
            {filteredStaff.length} / {staff.length} Staff
          </span>
          {canManageFaculty && missingOfficialCount > 0 && (
            <button
              type="button"
              disabled={seedingStaff}
              onClick={() => void handleSyncOfficialTeachers()}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${seedingStaff ? 'animate-spin' : ''}`} />
              <span>Sync 25 Official Ustaazoota ({missingOfficialCount})</span>
            </button>
          )}
          {canExportStaffPdf && (
            <button
              type="button"
              disabled={exportingPdf}
              onClick={async () => {
                setExportingPdf(true);
                setSeedNotice(null);
                try {
                  const res = await exportStaffPerformanceAttendancePdf({
                    staff,
                    attendance,
                    teacherEvaluations,
                    generatedByName: user.displayName,
                  });
                  setSeedNotice(`Exported ${res.fileName} (Ref: ${res.verificationCode})`);
                } catch (err) {
                  setSeedNotice(
                    err instanceof Error ? err.message : 'Unable to export staff PDF report.'
                  );
                } finally {
                  setExportingPdf(false);
                }
              }}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-[#FAF6EB] px-3 py-1.5 text-xs font-bold text-[#7A5915] hover:bg-[#F5ECCF] disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Performance & Attendance PDF</span>
            </button>
          )}
          {onOpenStaffAttendance && ['super_admin', 'director', 'registrar', 'auditor'].includes(user.role) && (
            <button
              type="button"
              onClick={onOpenStaffAttendance}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-white px-3 py-1.5 text-xs font-bold text-[#145A32] hover:border-[#145A32]"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Staff Attendance</span>
            </button>
          )}
          {onOpenManageStaff && canManageFaculty && (
            <button
              type="button"
              onClick={onOpenManageStaff}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-white px-3 py-1.5 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32]"
            >
              <span>Manage Records</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {seedNotice && (
        <div className="rounded-lg border border-[#145A32]/30 bg-[#EAF3ED] px-3 py-2 text-xs font-semibold text-[#0B3D2E]">
          {seedNotice}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#57534E]" />
          <input
            type="search"
            aria-label="Search staff directory by name"
            value={nameQuery}
            onChange={(e) => setNameQuery(e.target.value)}
            placeholder="Search staff by name, code, phone, or subject..."
            className="w-full rounded-lg border border-[#E7E2D8] bg-white py-2 pr-3 pl-9 text-xs text-[#0B3D2E] outline-none focus:border-[#145A32]"
          />
        </div>
        <select
          aria-label="Filter staff by role"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="rounded-lg border border-[#E7E2D8] bg-white px-3 py-2 text-xs font-semibold text-[#0B3D2E] outline-none focus:border-[#145A32]"
        >
          <option value="all">{t(lang, 'filterAll')} Roles ({staff.length})</option>
          {roleOptions.map((r) => (
            <option key={r} value={r}>
              {t(lang, `role_${r}`)}
            </option>
          ))}
        </select>
      </div>

      {filteredStaff.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E7E2D8] bg-[#FAF8F5] p-6 text-center text-xs text-[#57534E]">
          {t(lang, 'noRecords')}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredStaff.map((member) => {
            const assignedHalaqahNames = (member.assignedHalaqahIds || [])
              .map((id) => halaqahNameMap.get(id))
              .filter(Boolean) as string[];
            return (
              <article
                key={member.id}
                className="flex flex-col justify-between rounded-xl border border-[#E7E2D8] bg-white p-4 space-y-3 hover:border-[#145A32]/50 transition-colors"
              >
                <div className="space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono-tabular text-[11px] font-bold text-[#145A32]">
                        {member.mergedStaffCodes || member.staffCode}
                        {member.branchCode ? ` · ${member.branchCode}` : ''}
                      </p>
                      <h4 className="font-display truncate text-sm font-bold text-[#0B3D2E]">
                        {member.fullName}
                      </h4>
                    </div>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                        member.employmentStatus === 'active'
                          ? 'bg-[#EAF3ED] text-[#145A32]'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {member.employmentStatus.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-[#7A5915]">
                    {member.jobTitle || t(lang, `role_${member.role}`)}
                  </p>
                  {member.qualification && (
                    <p className="text-[11px] text-[#57534E]">{member.qualification}</p>
                  )}
                  {member.teachingSubjects && (
                    <p className="text-[11px] font-medium text-[#334E3F]">
                      Subjects: {member.teachingSubjects}
                    </p>
                  )}
                  {assignedHalaqahNames.length > 0 && (
                    <p className="text-[11px] text-[#4A6355]">
                      Halaqah: {assignedHalaqahNames.join(', ')}
                    </p>
                  )}
                </div>

                <div className="space-y-1 border-t border-[#EAF3ED] pt-2.5 text-xs">
                  {member.phone && (
                    <a
                      href={`tel:${member.phone}`}
                      className="flex items-center gap-1.5 font-mono-tabular font-semibold text-[#145A32] hover:underline"
                    >
                      <Phone className="h-3.5 w-3.5 shrink-0" />
                      <span>{member.phone}</span>
                    </a>
                  )}
                  {member.email && (
                    <a
                      href={`mailto:${member.email}`}
                      className="flex items-center gap-1.5 truncate text-[#4A6355] hover:text-[#145A32] hover:underline"
                    >
                      <Mail className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{member.email}</span>
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};

export const ManagementHubModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  settings: InstitutionSettings;
  allUsers: UserProfile[];
  students: Student[];
  halaqahs: Halaqah[];
  branches?: BranchDepartment[];
  subjects?: SubjectCourse[];
  staff: StaffMember[];
  teacherEvaluations?: TeacherEvaluation[];
  attendance: AttendanceRecord[];
  attendanceSessions: AttendanceSessionRecord[];
  hifzLogs: HifzLog[];
  hifzGoals: HifzGoal[];
  exams: ExamRecord[];
  feePlans: FeePlan[];
  invoices: Invoice[];
  payments: Payment[];
  sponsors: Sponsor[];
  campaigns: Campaign[];
  pledges: Pledge[];
  donations: Donation[];
  admissions: AdmissionApplication[];
  books: Book[];
  bookLoans: BookLoan[];
  certificates: Certificate[];
  notifications: NotificationRecord[];
  auditLogs: AuditLog[];
  assets: AssetItem[];
  studentDocuments: StudentDocument[];
  generalProfile: GeneralProfileData;
  portalPhotos: PortalPhoto[];
  courseMaterials: CourseMaterial[];
  pushPermission: BrowserPushPermission;
  onEnablePush: () => void;
  archivedReports?: ArchivedReport[];
  onVerifyToken?: (token: string) => void;
  tenants?: TenantRecord[];
  activeTenant?: TenantConfig;
  onSelectTenant?: (tenantId: string) => void;
  gdprPrivacyActions?: GdprPrivacyActionLog[];
  mfaVerified?: boolean;
  requires2FA?: boolean;
  onVerifyTwoFactor?: (code: string) => boolean;
  onClearTwoFactor?: () => void;
  initialTile?: string;
  onTileChange?: (tileId: string | null, tileTitle?: string) => void;
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  user,
  settings,
  allUsers,
  students,
  halaqahs,
  branches = [],
  subjects = [],
  staff,
  teacherEvaluations = [],
  attendance,
  attendanceSessions,
  hifzLogs,
  hifzGoals,
  exams,
  feePlans,
  invoices,
  payments,
  sponsors,
  campaigns,
  pledges,
  donations,
  admissions,
  books,
  bookLoans,
  certificates,
  notifications,
  auditLogs,
  assets,
  studentDocuments,
  generalProfile,
  portalPhotos,
  courseMaterials,
  pushPermission,
  onEnablePush,
  archivedReports = [],
  onVerifyToken,
  tenants = [],
  activeTenant = DEFAULT_SAAS_TENANTS[0],
  onSelectTenant,
  gdprPrivacyActions = [],
  mfaVerified = false,
  requires2FA = false,
  onVerifyTwoFactor,
  onClearTwoFactor,
  initialTile,
  onTileChange,
  navFocus,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<TileCategory>('all');
  const [activeTileId, setActiveTileId] = useState<string | null>(initialTile || null);
  const [quickNavFocus, setQuickNavFocus] = useState<NavFocusState | null>(null);

  const tiles = useMemo<ManagementTile[]>(() => {
    const rawTiles: ManagementTile[] = [
      // Campus Ops
      {
        id: 'admissions',
        category: 'campus_ops',
        kicker: 'Campus Ops · Intake',
        title: t(lang, 'nav_admissions'),
        description: 'Review public enrollment applications, interview status, and convert to student records.',
        countLabel: `${admissions.filter((a) => a.status === 'submitted').length} Pending / ${admissions.length} Total`,
        allowedRoles: ['super_admin', 'director', 'registrar', 'auditor'],
        icon: UserPlus,
      },
      {
        id: 'library',
        category: 'campus_ops',
        kicker: 'Campus Ops · Resources',
        title: t(lang, 'nav_library'),
        description: 'Catalog Mushafs, Islamic reference books, and active student borrowing ledger.',
        countLabel: `${books.length} Titles · ${bookLoans.filter((l) => l.status === 'borrowed').length} Out`,
        allowedRoles: ['super_admin', 'director', 'librarian', 'registrar', 'auditor'],
        icon: BookMarked,
      },
      {
        id: 'assets',
        category: 'campus_ops',
        kicker: 'Campus Ops · Inventory',
        title: t(lang, 'nav_assets'),
        description: 'Register school furniture, audio-visual equipment, Mushaf sets, and valuations.',
        countLabel: `${assets.length} Registered Assets`,
        allowedRoles: ['super_admin', 'director', 'registrar', 'accountant', 'librarian', 'auditor'],
        icon: Boxes,
      },
      // Reports, Portal & Workspace
      {
        id: 'reports_ai',
        category: 'reports_portal',
        kicker: 'Reports · Analytics',
        title: t(lang, 'nav_reports_ai'),
        description: 'Printable A4 performance, attendance & finance PDFs plus server-side AI report drafts.',
        countLabel: `${students.length} Learners · ${payments.length} Receipts`,
        allowedRoles: ['super_admin', 'director', 'registrar', 'examiner', 'accountant', 'sponsorship_officer', 'auditor'],
        icon: Sparkles,
      },
      {
        id: 'public_portal',
        category: 'reports_portal',
        kicker: 'Portal · Content',
        title: t(lang, 'nav_public_portal'),
        description: 'Edit general profile info, announcements, social links, gallery & course files (PPT/Word/PDF).',
        countLabel: `${courseMaterials.length} Files · ${portalPhotos.length} Photos`,
        allowedRoles: [...ALL_STAFF_AND_ADMIN, 'guardian', 'student'],
        icon: Globe,
      },
      {
        id: 'notifications',
        category: 'reports_portal',
        kicker: 'Communication · Alerts',
        title: t(lang, 'nav_notifications'),
        description: 'Broadcast guardian WhatsApp/SMS/in-app notices and monitor 3-day absence alerts.',
        countLabel: `${notifications.length} Dispatched`,
        allowedRoles: ['super_admin', 'director', 'registrar', 'muallim', 'examiner', 'librarian', 'auditor', 'guardian', 'support_operator'],
        icon: BellRing,
      },
      {
        id: 'archived_reports',
        category: 'reports_portal',
        kicker: 'Archive · QR Verified',
        title: t(lang, 'archivedReportsTitle'),
        description: t(lang, 'archivedReportsSub'),
        countLabel: `${archivedReports.length} Archived`,
        allowedRoles: ['super_admin', 'director', 'registrar', 'examiner', 'auditor', 'muallim', 'guardian', 'student'],
        icon: Archive,
      },
      {
        id: 'workspace',
        category: 'reports_portal',
        kicker: 'Integration · Google',
        title: t(lang, 'nav_workspace'),
        description: 'Sync rosters and reports with Google Sheets, Drive, and Gmail via OAuth.',
        countLabel: 'Drive · Sheets · Gmail',
        allowedRoles: ['super_admin', 'director', 'registrar', 'muallim', 'examiner', 'accountant', 'sponsorship_officer', 'librarian'],
        icon: FileSpreadsheet,
      },
      // Academics
      {
        id: 'students',
        category: 'academics',
        kicker: 'Academics · Registry',
        title: t(lang, 'nav_students'),
        description: 'Full student directory, AFQ codes, photos, bulk Excel/CSV import & A4 ID cards.',
        countLabel: `${students.filter((s) => s.status === 'active').length} Active Students`,
        allowedRoles: ['super_admin', 'director', 'registrar', 'muallim', 'examiner', 'accountant', 'sponsorship_officer', 'librarian', 'auditor'],
        icon: Users,
      },
      {
        id: 'halaqahs',
        category: 'academics',
        kicker: 'Academics · Classes',
        title: t(lang, 'nav_halaqahs'),
        description: 'Halaqah cohorts, Muallim assignments, classroom capacity, and conflict-checked timetables.',
        countLabel: `${halaqahs.length} Halaqah Groups`,
        allowedRoles: ['super_admin', 'director', 'registrar', 'muallim', 'auditor'],
        icon: BookOpen,
      },
      {
        id: 'hifz',
        category: 'academics',
        kicker: 'Academics · Qur’an',
        title: t(lang, 'nav_hifz'),
        description: 'Daily Sabaq, Sabqi, Manzil evaluations, daily goals & completion pace timeline.',
        countLabel: `${hifzLogs.length} Hifz Logs`,
        allowedRoles: ['super_admin', 'director', 'muallim', 'examiner', 'auditor'],
        icon: BookOpen,
      },
      {
        id: 'attendance',
        category: 'academics',
        kicker: 'Academics · Roll Call',
        title: t(lang, 'nav_attendance'),
        description: 'Daily session QR check-in, camera scanner, absent WhatsApp alerts & monthly CSV.',
        countLabel: `${attendance.length} Check-ins`,
        allowedRoles: ['super_admin', 'director', 'registrar', 'muallim', 'auditor'],
        icon: CalendarCheck,
      },
      {
        id: 'staff',
        category: 'academics',
        kicker: 'Academics · Faculty',
        title: t(lang, 'nav_staff'),
        description: 'Manage Muallims, academy scholars, schedules, and role assignments.',
        countLabel: `${staff.length} Staff & Mu’allims`,
        allowedRoles: ['super_admin', 'director', 'registrar', 'auditor'],
        icon: UserCheck,
      },
      {
        id: 'staff_directory',
        category: 'academics',
        kicker: 'Faculty · Directory',
        title: 'Staff Directory',
        description: 'Search all Ustaazoota and staff members by name, role, and contact details.',
        countLabel: `${staff.length} Listed Contacts`,
        allowedRoles: ALL_STAFF_AND_ADMIN,
        icon: Users,
      },
      {
        id: 'staff_attendance',
        category: 'academics',
        kicker: 'Faculty · Attendance',
        title: 'Staff Attendance',
        description: 'Log daily sign-in & sign-out times for teachers and staff and export performance & attendance trends.',
        countLabel: `${attendance.filter((a) => a.recordType === 'staff').length} Staff Logs`,
        allowedRoles: ['super_admin', 'director', 'registrar', 'auditor'],
        icon: Clock,
      },
      // Examinations
      {
        id: 'exams',
        category: 'examinations',
        kicker: 'Examinations · Grading',
        title: t(lang, 'nav_exams'),
        description: 'Term assessments, Excel/PDF/CSV/Word score imports & printable report cards.',
        countLabel: `${exams.length} Assessments`,
        allowedRoles: ['super_admin', 'director', 'examiner', 'muallim', 'registrar', 'auditor'],
        icon: ClipboardCheck,
      },
      {
        id: 'certificates',
        category: 'examinations',
        kicker: 'Examinations · Credentials',
        title: t(lang, 'nav_certificates'),
        description: 'Issue verifiable QR graduation certificates, PDF/CSV transcripts & A4 document vault.',
        countLabel: `${certificates.length} Certificates`,
        allowedRoles: ['super_admin', 'director', 'registrar', 'examiner', 'muallim', 'auditor'],
        icon: Award,
      },
      // Finance & Care
      {
        id: 'finance',
        category: 'finance_care',
        kicker: 'Finance · Tuition',
        title: t(lang, 'nav_finance'),
        description: 'Fee plans, invoices, discounts/waivers, immutable receipts & PDF statements.',
        countLabel: `${invoices.length} Invoices · ${payments.length} Payments`,
        allowedRoles: ['super_admin', 'director', 'accountant', 'auditor'],
        icon: Coins,
      },
      {
        id: 'sponsorship',
        category: 'finance_care',
        kicker: 'Care · Sponsorship',
        title: t(lang, 'nav_sponsorship'),
        description: 'Manage orphan & Hifz Sponsorship donors with strict double-allocation protection.',
        countLabel: `${sponsors.filter((s) => s.status === 'active').length} Active Sponsors`,
        allowedRoles: ['super_admin', 'director', 'accountant', 'sponsorship_officer', 'auditor'],
        icon: HeartHandshake,
      },
      {
        id: 'donations',
        category: 'finance_care',
        kicker: 'Care · Waqf & Charity',
        title: t(lang, 'nav_donations'),
        description: 'Fundraising campaigns, donor pledges vs actual cash receipts & campaign tracking.',
        countLabel: `${campaigns.length} Campaigns · ${donations.length} Gifts`,
        allowedRoles: ['super_admin', 'director', 'accountant', 'sponsorship_officer', 'auditor'],
        icon: HandHeart,
      },
      // Governance
      {
        id: 'settings_audit',
        category: 'governance',
        kicker: 'Governance · System',
        title: t(lang, 'nav_settings_audit'),
        description: 'Institution settings, Database Health & SQL sync queue, user RBAC & immutable audit trail.',
        countLabel: `${allUsers.length} Accounts · ${auditLogs.length} Logs`,
        allowedRoles: ['super_admin', 'director', 'auditor', 'support_operator'],
        icon: Settings,
      },
    ];

    return rawTiles.filter((tile) => tile.allowedRoles.includes(user.role));
  }, [
    lang,
    user.role,
    admissions.length,
    admissions,
    books.length,
    bookLoans,
    assets.length,
    students,
    payments.length,
    courseMaterials.length,
    portalPhotos.length,
    notifications.length,
    halaqahs.length,
    hifzLogs.length,
    attendance.length,
    staff.length,
    exams.length,
    certificates.length,
    invoices.length,
    sponsors,
    campaigns.length,
    donations.length,
    allUsers.length,
    auditLogs.length,
    archivedReports.length,
  ]);

  useEffect(() => {
    if (initialTile && tiles.some((tile) => tile.id === initialTile)) {
      setActiveTileId(initialTile);
    } else if (initialTile === undefined) {
      setActiveTileId(null);
    }
  }, [initialTile, tiles, navFocus?.nonce]);

  const activeTile = useMemo(
    () => tiles.find((tile) => tile.id === activeTileId) || null,
    [tiles, activeTileId]
  );

  useEffect(() => {
    onTileChange?.(activeTile?.id || null, activeTile?.title);
  }, [activeTile, onTileChange]);

  const availableCategories = useMemo<Array<{ id: TileCategory; label: string }>>(() => {
    const present = new Set(tiles.map((tItem) => tItem.category));
    const list: Array<{ id: TileCategory; label: string }> = [{ id: 'all', label: t(lang, 'filterAll') }];
    if (present.has('campus_ops')) list.push({ id: 'campus_ops', label: 'Campus Ops' });
    if (present.has('reports_portal')) list.push({ id: 'reports_portal', label: 'Reports & Portal' });
    if (present.has('academics')) list.push({ id: 'academics', label: 'Academics' });
    if (present.has('examinations')) list.push({ id: 'examinations', label: 'Examinations' });
    if (present.has('finance_care')) list.push({ id: 'finance_care', label: 'Finance & Care' });
    if (present.has('governance')) list.push({ id: 'governance', label: 'Governance' });
    return list;
  }, [tiles, lang]);

  const filteredTiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tiles.filter((tile) => {
      if (categoryFilter !== 'all' && tile.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        tile.title.toLowerCase().includes(q) ||
        tile.description.toLowerCase().includes(q) ||
        tile.kicker.toLowerCase().includes(q)
      );
    });
  }, [tiles, categoryFilter, searchQuery]);

  if (activeTile) {
    return (
      <div className="space-y-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E7E2D8] bg-[#FFFDF9] px-4 py-3 shadow-xs">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setActiveTileId(null)}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F3F7F4] px-3 py-1.5 font-bold text-[#0B3D2E] hover:border-[#145A32] hover:bg-[#EAF3ED] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t(lang, 'backToManagementHub')}</span>
            </button>
            <span className="text-[#4A6355]">/</span>
            <span className="font-semibold text-[#145A32]">{activeTile.kicker}</span>
            <span className="text-[#4A6355]">/</span>
            <span className="font-display font-bold text-[#0B3D2E]">{activeTile.title}</span>
          </div>
          <span className="font-mono-tabular text-xs font-semibold text-[#4A6355]">
            {activeTile.countLabel}
          </span>
        </div>

        {activeTile.id === 'admissions' && (
          <AdmissionsModule lang={lang} user={user} admissions={admissions} halaqahs={halaqahs} />
        )}
        {activeTile.id === 'library' && (
          <LibraryModule
            lang={lang}
            user={user}
            books={books}
            bookLoans={bookLoans}
            students={students}
            navFocus={navFocus}
          />
        )}
        {activeTile.id === 'assets' && (
          <AssetsModule lang={lang} user={user} assets={assets} navFocus={navFocus} />
        )}
        {activeTile.id === 'reports_ai' && (
          <ReportsAndAiModule
            lang={lang}
            user={user}
            students={students}
            halaqahs={halaqahs}
            attendance={attendance}
            hifzLogs={hifzLogs}
            payments={payments}
            sponsors={sponsors}
            exams={exams}
            invoices={invoices}
            settings={settings}
            navFocus={navFocus}
          />
        )}
        {activeTile.id === 'public_portal' && (
          <GeneralProfileModule
            lang={lang}
            user={user}
            generalProfile={generalProfile}
            portalPhotos={portalPhotos}
            courseMaterials={courseMaterials}
            navFocus={navFocus}
          />
        )}
        {activeTile.id === 'notifications' && (
          <NotificationsModule
            lang={lang}
            user={user}
            notifications={notifications}
            pushPermission={pushPermission}
            onEnablePush={onEnablePush}
            navFocus={navFocus}
          />
        )}
        {activeTile.id === 'archived_reports' && (
          <ArchivedReportsModule
            lang={lang}
            profile={user}
            archivedReports={archivedReports}
            students={students}
            hifzLogs={hifzLogs}
            exams={exams}
            attendance={attendance}
            onVerifyToken={onVerifyToken}
          />
        )}
        {activeTile.id === 'workspace' && (
          <WorkspaceHubModule
            lang={lang}
            user={user}
            students={students}
            attendance={attendance}
            hifzLogs={hifzLogs}
            payments={payments}
          />
        )}
        {activeTile.id === 'students' && (
          <StudentsModule
            lang={lang}
            user={user}
            students={students}
            halaqahs={halaqahs}
            branches={branches}
            hifzLogs={hifzLogs}
            attendance={attendance}
            exams={exams}
            invoices={invoices}
            payments={payments}
            studentDocuments={studentDocuments}
            settings={settings}
            navFocus={quickNavFocus || navFocus}
          />
        )}
        {activeTile.id === 'halaqahs' && (
          <HalaqahsModule
            lang={lang}
            user={user}
            halaqahs={halaqahs}
            students={students}
            staff={staff}
            branches={branches}
            subjects={subjects}
            settings={settings}
            navFocus={navFocus}
          />
        )}
        {activeTile.id === 'hifz' && (
          <HifzModule
            lang={lang}
            user={user}
            students={students}
            hifzLogs={hifzLogs}
            hifzGoals={hifzGoals}
            exams={exams}
            navFocus={navFocus}
          />
        )}
        {activeTile.id === 'attendance' && (
          <AttendanceModule
            lang={lang}
            user={user}
            students={students}
            staff={staff}
            halaqahs={halaqahs}
            branches={branches}
            attendance={attendance}
            attendanceSessions={attendanceSessions}
            settings={settings}
            navFocus={navFocus}
          />
        )}
        {activeTile.id === 'staff' && (
          <StaffModule
            lang={lang}
            user={user}
            staff={staff}
            halaqahs={halaqahs}
            branches={branches}
            attendance={attendance}
            teacherEvaluations={teacherEvaluations}
            allUsers={allUsers}
            navFocus={navFocus}
          />
        )}
        {activeTile.id === 'staff_directory' && (
          <StaffDirectory
            lang={lang}
            user={user}
            staff={staff}
            halaqahs={halaqahs}
            attendance={attendance}
            teacherEvaluations={teacherEvaluations}
            onOpenManageStaff={
              ['super_admin', 'director', 'registrar', 'auditor'].includes(user.role)
                ? () => setActiveTileId('staff')
                : undefined
            }
            onOpenStaffAttendance={
              ['super_admin', 'director', 'registrar', 'auditor'].includes(user.role)
                ? () => setActiveTileId('staff_attendance')
                : undefined
            }
          />
        )}
        {activeTile.id === 'staff_attendance' && (
          <StaffAttendanceModule
            lang={lang}
            user={user}
            staff={staff}
            attendance={attendance}
            teacherEvaluations={teacherEvaluations}
          />
        )}
        {activeTile.id === 'exams' && (
          <ExamsModule
            lang={lang}
            user={user}
            students={students}
            exams={exams}
            subjects={subjects}
            branches={branches}
            settings={settings}
            studentDocuments={studentDocuments}
          />
        )}
        {activeTile.id === 'certificates' && (
          <CertificatesModule
            lang={lang}
            user={user}
            students={students}
            certificates={certificates}
            hifzLogs={hifzLogs}
            exams={exams}
            attendance={attendance}
            studentDocuments={studentDocuments}
            navFocus={navFocus}
          />
        )}
        {activeTile.id === 'finance' && (
          <FinanceModule
            lang={lang}
            user={user}
            students={students}
            feePlans={feePlans}
            invoices={invoices}
            payments={payments}
            tenant={activeTenant}
            navFocus={navFocus}
          />
        )}
        {activeTile.id === 'sponsorship' && (
          <SponsorshipModule
            lang={lang}
            user={user}
            students={students}
            sponsors={sponsors}
            navFocus={navFocus}
          />
        )}
        {activeTile.id === 'donations' && (
          <DonationsModule
            lang={lang}
            user={user}
            campaigns={campaigns}
            pledges={pledges}
            donations={donations}
            navFocus={navFocus}
          />
        )}
        {activeTile.id === 'settings_audit' && (
          <SettingsAndAuditModule
            lang={lang}
            user={user}
            settings={settings}
            allUsers={allUsers}
            halaqahs={halaqahs}
            students={students}
            staff={staff}
            branches={branches}
            subjects={subjects}
            auditLogs={auditLogs}
            tenants={tenants}
            activeTenant={activeTenant}
            onSelectTenant={onSelectTenant}
            gdprPrivacyActions={gdprPrivacyActions}
            mfaVerified={mfaVerified}
            requires2FA={requires2FA}
            onVerifyTwoFactor={onVerifyTwoFactor}
            onClearTwoFactor={onClearTwoFactor}
            navFocus={navFocus}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Unified Header + Search + Category Filter */}
      <section className="rounded-xl border border-[#E7E2D8] bg-[#FFFDF9] p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E7E2D8] pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#145A32]">
              <LayoutGrid className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-[#0B3D2E]">
                {t(lang, 'managementHubTitle')}
              </h2>
              <p className="text-xs text-[#57534E]">{t(lang, 'managementHubSub')}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {['super_admin', 'director', 'registrar'].includes(user.role) && (
              <>
                <button
                  type="button"
                  data-testid="hub-quick-register-student"
                  onClick={() => {
                    setQuickNavFocus({
                      menuId: 'menu_students',
                      subItemId: 'stu_registration',
                      subMode: 'register',
                      action: 'open_student_registration',
                      nonce: Date.now(),
                    });
                    setActiveTileId('students');
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E] whitespace-nowrap"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>{t(lang, 'registerStudent')} (A4)</span>
                </button>
                <button
                  type="button"
                  data-testid="hub-quick-register-teacher"
                  onClick={() => setActiveTileId('staff')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#145A32] bg-white px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#EAF3ED] whitespace-nowrap"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  <span>Register Teacher (A4)</span>
                </button>
              </>
            )}
            {['super_admin', 'director', 'registrar', 'muallim', 'auditor'].includes(user.role) && (
              <button
                type="button"
                data-testid="hub-export-attendance-csv-btn"
                onClick={() => {
                  const todayTag = todayISOEthiopia();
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
                  const rows = attendance.map((a) => [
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
                  downloadCsvClient(`alfurqaan-attendance-logs-${todayTag}.csv`, columns, rows);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#0B192C] hover:border-[#0B192C] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Attendance Logs CSV</span>
              </button>
            )}
            {['super_admin', 'director', 'accountant', 'auditor'].includes(user.role) && (
              <button
                type="button"
                data-testid="hub-export-fee-payments-csv-btn"
                onClick={() => {
                  const todayTag = todayISOEthiopia();
                  const columns = [
                    'Receipt No',
                    'Transaction Date',
                    'Ethiopian Month',
                    'Ethiopian Year',
                    'Student Code',
                    'Student Name',
                    'Payer Name',
                    'Payment Method',
                    'Reference',
                    'Amount',
                    'Currency',
                    'Reversal Status',
                  ];
                  const rows = payments.map((p) => {
                    const st = students.find((s) => s.id === p.studentId);
                    return [
                      p.receiptNo,
                      p.transactionDate,
                      p.ethiopianMonth || '-',
                      p.ethiopianYear || '-',
                      st?.code || p.studentId,
                      p.studentName,
                      p.payerName,
                      p.method,
                      p.transactionRef || '-',
                      p.amountETB,
                      activeTenant.currency,
                      p.reversalStatus,
                    ];
                  });
                  downloadCsvClient(`alfurqaan-fee-payments-${todayTag}.csv`, columns, rows);
                }}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0B192C] px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-[#122642] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Fee Payments CSV</span>
              </button>
            )}
            <div className="text-right font-mono-tabular text-xs font-bold text-[#145A32]">
              {tiles.length} {t(lang, 'modulesAvailable')} · {t(lang, `role_${user.role}`)}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {availableCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-bold transition whitespace-nowrap shrink-0 ${
                  categoryFilter === cat.id
                    ? 'bg-[#145A32] text-white'
                    : 'bg-[#FAF8F5] text-[#334E3F] border border-[#E7E2D8] hover:bg-[#EAF3ED]'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[240px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#57534E]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(lang, 'managementHubSearchPlaceholder')}
              className="w-full rounded-lg border border-[#E7E2D8] bg-white py-2 pr-3 pl-8 text-xs outline-none focus:border-[#145A32]"
            />
          </div>
        </div>
      </section>

      {/* Role-Dynamic Module Tiles */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredTiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.id}
              type="button"
              onClick={() => setActiveTileId(tile.id)}
              className="group flex flex-col justify-between rounded-xl border border-[#E7E2D8] bg-[#FFFDF9] p-5 text-start shadow-xs transition hover:border-[#145A32] hover:shadow-md"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#145A32]">
                      {tile.kicker}
                    </p>
                    <h3 className="font-display mt-0.5 text-sm font-bold text-[#0B3D2E] group-hover:text-[#145A32]">
                      {tile.title}
                    </h3>
                  </div>
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EAF3ED] text-[#145A32] group-hover:bg-[#145A32] group-hover:text-white transition-colors">
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-[#57534E]">{tile.description}</p>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E7E2D8] pt-3 text-xs">
                <span className="font-mono-tabular font-semibold text-[#0B3D2E]">
                  {tile.countLabel}
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-[#145A32] whitespace-nowrap shrink-0">
                  <span>{t(lang, 'openModule')}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {filteredTiles.length === 0 && (
        <div className="rounded-xl border border-dashed border-[#E7E2D8] bg-[#FFFDF9] p-8 text-center text-xs text-[#57534E]">
          {t(lang, 'noRecords')}
        </div>
      )}

      {/* Embedded Live Staff Directory Section */}
      <StaffDirectory
        lang={lang}
        user={user}
        staff={staff}
        halaqahs={halaqahs}
        attendance={attendance}
        teacherEvaluations={teacherEvaluations}
        onOpenManageStaff={
          ['super_admin', 'director', 'registrar', 'auditor'].includes(user.role)
            ? () => setActiveTileId('staff')
            : undefined
        }
        onOpenStaffAttendance={
          ['super_admin', 'director', 'registrar', 'auditor'].includes(user.role)
            ? () => setActiveTileId('staff_attendance')
            : undefined
        }
      />
    </div>
  );
};
