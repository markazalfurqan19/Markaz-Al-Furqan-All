import React, { useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Award,
  BellRing,
  BookOpen,
  CalendarCheck,
  Check,
  Coins,
  Download,
  Edit3,
  HandHeart,
  Printer,
  Search,
  Send,
  Sparkles,
  Target,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { A4PhotoUploadPlaceholder } from './A4PhotoUploadPlaceholder.tsx';
import { PrintSchoolFooter, PrintSchoolHeader } from './PwaControls.tsx';
import {
  BrowserPushPermission,
  ConsecutiveAbsenceAlert,
} from '../lib/attendanceMonitorService.ts';
import { db, firebaseAuth, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import {
  compressProfileA4PhotoToDataUrl,
  DEFAULT_INSTITUTION_SETTINGS,
  getNextSequentialCode,
  initializeStarterMarkazWorkspace,
  logAuditEvent,
  updateInstitutionSettings,
} from '../lib/markazDb.ts';
import {
  exportBuusiiStatementPdf,
  exportDashboardSnapshotPdf,
  exportStudentMonthlyFeeStatementPdf,
  exportSummaryReportPdf,
} from '../lib/pdfReports.ts';
import { archiveGeneratedReportInBackground } from '../lib/reportArchiveService.ts';
import { syncHifzGoalToSql } from '../lib/sqlSync.ts';
import { DEFAULT_SAAS_TENANTS, type TenantConfig } from '../lib/tenantScoping.ts';
import { dispatchAutomatedParentAbsenceWhatsApp } from '../lib/whatsappService.ts';
import {
  buildBuusiiLedgerRows,
  buildStudentFeeLedgerRows,
  computeSeparatedFinanceMetrics,
  ETHIOPIAN_MONTHS,
  gregorianToEthiopian,
} from '../shared/ethiopianCalendar.ts';
import { t } from '../shared/i18n.ts';
import {
  aggregateDonationDistribution,
  type AttendancePeriodWindow,
  buildAcademicPeriodAttendanceTrends,
  buildMonthlyConsolidatedDashboardSummary,
  buildStudentHifzMilestones,
  buildWeeklyTrends,
  computeAtRiskPredictions,
  computeDailyHifzGoalProgress,
  computeDashboardSummaryCards,
  detectDuplicateStudent,
  formatETB,
  generateKoodiiDameeFromSelections,
  JUZ_LIST,
  OFFICIAL_DAMEE_BARNOOTAA,
  OFFICIAL_SAGANTAA_BARNOOTAA,
  QURAN_SURAHS,
  todayISOEthiopia,
} from '../shared/quranData.ts';
import {
  AdmissionApplication,
  ArchivedReport,
  AttendanceRecord,
  AttendanceStatus,
  Campaign,
  Donation,
  ExamRecord,
  FeePlan,
  Halaqah,
  HifzGoal,
  HifzGrade,
  HifzLog,
  InstitutionSettings,
  Invoice,
  type LegacyNavSectionId,
  MarkazLanguage,
  NotificationRecord,
  Payment,
  Pledge,
  Sponsor,
  StaffMember,
  Student,
  StudentStatus,
  StudyTrack,
  UserProfile,
} from '../shared/types.ts';
import type { NavFocusState } from '../shared/navigationSchema.ts';

interface DashboardViewProps {
  lang: MarkazLanguage;
  user: UserProfile;
  settings?: InstitutionSettings;
  students?: Student[];
  halaqahs?: Halaqah[];
  attendance?: AttendanceRecord[];
  hifzLogs: HifzLog[];
  hifzGoals?: HifzGoal[];
  exams: ExamRecord[];
  invoices?: Invoice[];
  payments: Payment[];
  feePlans?: FeePlan[];
  sponsors: Sponsor[];
  campaigns: Campaign[];
  pledges: Pledge[];
  donations: Donation[];
  admissions: AdmissionApplication[];
  staff: StaffMember[];
  archivedReports?: ArchivedReport[];
  notifications?: NotificationRecord[];
  consecutiveAlerts?: ConsecutiveAbsenceAlert[];
  pushPermission?: BrowserPushPermission;
  onEnablePush?: () => void;
  activeTenant?: TenantConfig;
  onNavigate: (tab: LegacyNavSectionId) => void;
  navFocus?: NavFocusState | null;
}

type QuickEntryTab = 'attendance' | 'hifz' | 'goal' | 'student' | 'notice';

export const DashboardView: React.FC<DashboardViewProps> = ({
  lang,
  user,
  settings = DEFAULT_INSTITUTION_SETTINGS,
  students = [],
  halaqahs = [],
  attendance = [],
  hifzLogs,
  hifzGoals = [],
  exams,
  invoices = [],
  payments,
  feePlans = [],
  sponsors,
  campaigns = [],
  pledges,
  donations,
  admissions,
  staff,
  archivedReports = [],
  notifications = [],
  consecutiveAlerts = [],
  pushPermission = 'default',
  onEnablePush,
  activeTenant = DEFAULT_SAAS_TENANTS[0],
  onNavigate,
  navFocus,
}) => {

  const [initializing, setInitializing] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [aiBriefLoading, setAiBriefLoading] = useState(false);
  const [aiBriefText, setAiBriefText] = useState<string | null>(null);
  const [aiBriefError, setAiBriefError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const earlyWarningFlags = useMemo(
    () => computeAtRiskPredictions(students, attendance, hifzLogs),
    [students, attendance, hifzLogs]
  );

  const handleGenerateCohortBrief = async () => {
    setAiBriefLoading(true);
    setAiBriefError(null);
    try {
      const idToken = await firebaseAuth.currentUser?.getIdToken();
      const highRiskCount = earlyWarningFlags.filter((f) => f.riskLevel === 'high').length;
      const avgAtt =
        earlyWarningFlags.length > 0
          ? Math.round(
              earlyWarningFlags.reduce((acc, f) => acc + f.attendanceRate, 0) /
                earlyWarningFlags.length
            )
          : 100;
      const res = await fetch('/api/v1/ai/early-warning', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({
          language: lang,
          flaggedCount: earlyWarningFlags.length,
          highRiskCount,
          aggregates: {
            tenantSlug: activeTenant.slug,
            activeStudents: students.filter((s) => s.status === 'active').length,
            flaggedStudents: earlyWarningFlags.length,
            highRiskStudents: highRiskCount,
            averageFlaggedAttendancePct: avgAtt,
            totalRevisionFlags: earlyWarningFlags.reduce(
              (acc, f) => acc + f.revisionFlagsCount,
              0
            ),
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { brief?: string; error?: string };
      if (!res.ok) {
        setAiBriefError(`${res.status}: ${json.error || 'AI intervention brief unavailable.'}`);
        return;
      }
      setAiBriefText(json.brief || 'No intervention summary returned.');
    } catch (err) {
      setAiBriefError(err instanceof Error ? err.message : 'Failed to request AI cohort brief.');
    } finally {
      setAiBriefLoading(false);
    }
  };

  const today = todayISOEthiopia();
  const ethNow = useMemo(() => gregorianToEthiopian(today), [today]);
  const [ethMonth, setEthMonth] = useState<string>(ethNow.billingMonth);
  const [ethYear, setEthYear] = useState<number>(ethNow.year);
  const [consolidatedMonth, setConsolidatedMonth] = useState<string>(today.slice(0, 7));
  const [consolidatedView, setConsolidatedView] = useState<'daily' | 'halaqah'>('daily');
  const [exportingMonthlyPdf, setExportingMonthlyPdf] = useState(false);

  // Role capability flags (strictly synced with firestore.rules)
  const isManagement = ['super_admin', 'director'].includes(user.role);
  const canEditFullStudent = ['super_admin', 'director', 'registrar'].includes(user.role);
  const canMarkAttendance = ['super_admin', 'director', 'registrar', 'muallim'].includes(user.role);
  const canLogHifz = ['super_admin', 'director', 'muallim'].includes(user.role);
  const canEditRosterAcademic = canEditFullStudent || user.role === 'muallim';
  const canSendNotice = user.role !== 'guardian' && user.role !== 'auditor';

  // Editable Institution Banner & Dashboard Notice
  const [editingBanner, setEditingBanner] = useState(false);
  const [bannerNameOm, setBannerNameOm] = useState(settings.institutionNameOm);
  const [bannerNameEn, setBannerNameEn] = useState(settings.institutionNameEn);
  const [bannerYear, setBannerYear] = useState(settings.activeAcademicYear);
  const [bannerLocation, setBannerLocation] = useState(settings.location);
  const [bannerNotice, setBannerNotice] = useState(settings.dashboardNotice || '');
  const [savingBanner, setSavingBanner] = useState(false);

  useEffect(() => {
    if (!editingBanner) {
      setBannerNameOm(settings.institutionNameOm);
      setBannerNameEn(settings.institutionNameEn);
      setBannerYear(settings.activeAcademicYear);
      setBannerLocation(settings.location);
      setBannerNotice(settings.dashboardNotice || '');
    }
  }, [settings, editingBanner]);

  const availableTabs = useMemo<QuickEntryTab[]>(() => {
    const tabs: QuickEntryTab[] = [];
    if (canMarkAttendance) tabs.push('attendance');
    if (canLogHifz) tabs.push('hifz', 'goal');
    if (canEditFullStudent) tabs.push('student');
    if (canSendNotice) tabs.push('notice');
    return tabs;
  }, [canMarkAttendance, canLogHifz, canEditFullStudent, canSendNotice]);

  const [quickTab, setQuickTab] = useState<QuickEntryTab>(availableTabs[0] || 'attendance');

  useEffect(() => {
    if (availableTabs.length > 0 && !availableTabs.includes(quickTab)) {
      setQuickTab(availableTabs[0]);
    }
  }, [availableTabs, quickTab]);

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'active'),
    [students]
  );

  // Quick Attendance state
  const [attStudentId, setAttStudentId] = useState('');
  const [attDate, setAttDate] = useState(today);
  const [attSession, setAttSession] = useState<AttendanceRecord['session']>('morning');
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('Present');
  const [attReason, setAttReason] = useState('');
  const [savingAtt, setSavingAtt] = useState(false);

  // Quick Hifz Log state
  const [hifzStudentId, setHifzStudentId] = useState('');
  const [hifzSurah, setHifzSurah] = useState('Al-Baqarah');
  const [hifzRange, setHifzRange] = useState('Aayah 1–15');
  const [hifzPages, setHifzPages] = useState('1.5');
  const [hifzSabqi, setHifzSabqi] = useState('Juz 1');
  const [hifzManzil, setHifzManzil] = useState('Juz 30');
  const [hifzGrade, setHifzGrade] = useState<HifzGrade>('Jayyid Jiddan');
  const [hifzRemarks, setHifzRemarks] = useState('');
  const [savingHifz, setSavingHifz] = useState(false);

  // Quick Daily Goal state
  const [goalStudentId, setGoalStudentId] = useState('');
  const [goalSurah, setGoalSurah] = useState('Al-Baqarah');
  const [goalAyahFrom, setGoalAyahFrom] = useState('1');
  const [goalAyahTo, setGoalAyahTo] = useState('15');
  const [goalPages, setGoalPages] = useState('1');
  const [savingGoal, setSavingGoal] = useState(false);

  // Quick Register Student state
  const [stuName, setStuName] = useState('');
  const [stuGender, setStuGender] = useState<'male' | 'female'>('male');
  const [stuGuardianName, setStuGuardianName] = useState('');
  const [stuGuardianPhone, setStuGuardianPhone] = useState('');
  const [stuHalaqahId, setStuHalaqahId] = useState('');
  const [stuBranchCodes, setStuBranchCodes] = useState<string[]>(['D01']);
  const [stuPrograms, setStuPrograms] = useState<string[]>(['HIFZII QURAANAA']);
  const [stuExpectedDate, setStuExpectedDate] = useState('');
  const [stuPhotoUrl, setStuPhotoUrl] = useState('');
  const [stuPhotoErr, setStuPhotoErr] = useState<string | null>(null);
  const [stuPhotoBusy, setStuPhotoBusy] = useState(false);
  const [savingStudent, setSavingStudent] = useState(false);

  const handleQuickStudentPhotoFile = async (file: File) => {
    setStuPhotoErr(null);
    setStuPhotoBusy(true);
    try {
      const result = await compressProfileA4PhotoToDataUrl(file);
      setStuPhotoUrl(result.dataUrl);
    } catch (err) {
      setStuPhotoErr(err instanceof Error ? err.message : 'Failed to process photo');
    } finally {
      setStuPhotoBusy(false);
    }
  };

  const stuBranchMeta = useMemo(
    () => generateKoodiiDameeFromSelections(stuBranchCodes, OFFICIAL_DAMEE_BARNOOTAA),
    [stuBranchCodes]
  );

  const toggleQuickStudentBranch = (code: string) => {
    setStuBranchCodes((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((c) => c !== code)
          : prev
        : [...prev, code]
    );
  };

  const toggleQuickStudentProgram = (prog: string) => {
    setStuPrograms((prev) =>
      prev.includes(prog)
        ? prev.length > 1
          ? prev.filter((p) => p !== prog)
          : prev
        : [...prev, prog]
    );
  };

  // Quick Notice state
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeChannel, setNoticeChannel] = useState<'in_app' | 'sms' | 'email' | 'whatsapp'>('in_app');
  const [noticeRole, setNoticeRole] = useState<'all' | 'guardian' | 'muallim'>('guardian');
  const [noticeBody, setNoticeBody] = useState('');
  const [savingNotice, setSavingNotice] = useState(false);

  useEffect(() => {
    const firstId = activeStudents[0]?.id || '';
    if (!attStudentId && firstId) setAttStudentId(firstId);
    if (!hifzStudentId && firstId) setHifzStudentId(firstId);
    if (!goalStudentId && firstId) setGoalStudentId(firstId);
  }, [activeStudents, attStudentId, hifzStudentId, goalStudentId]);

  useEffect(() => {
    if (!stuHalaqahId && halaqahs[0]?.id) {
      setStuHalaqahId(halaqahs[0].id);
    }
  }, [halaqahs, stuHalaqahId]);

  // Inline-Editable Student Roster state
  const [rosterFilter, setRosterFilter] = useState<'all_active' | 'at_risk'>('all_active');
  const [rosterSearch, setRosterSearch] = useState('');
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    fullName: string;
    halaqahId: string;
    currentSurah: string;
    juzLevel: string;
    guardianPhone: string;
    expectedCompletionDate: string;
    status: StudentStatus;
    notes: string;
  }>({
    fullName: '',
    halaqahId: '',
    currentSurah: 'Al-Fatihah',
    juzLevel: '0',
    guardianPhone: '',
    expectedCompletionDate: '',
    status: 'active',
    notes: '',
  });
  const [savingEditRow, setSavingEditRow] = useState(false);
  const [attPeriodWindow, setAttPeriodWindow] = useState<AttendancePeriodWindow>('30d');
  const [milestoneChartView, setMilestoneChartView] = useState<'juz_buckets' | 'track_averages'>(
    'juz_buckets'
  );

  const notifySaved = (text: string) => {
    setStatusMessage({ type: 'success', text });
  };
  const notifyError = (text: string) => {
    setStatusMessage({ type: 'error', text });
  };

  const metrics = useMemo(() => {
    const maleCount = activeStudents.filter((s) => s.gender === 'male').length;
    const femaleCount = activeStudents.filter((s) => s.gender === 'female').length;
    const graduates = students.filter((s) => s.status === 'graduated').length;

    const cancelledSet = new Set(settings.cancelledDates || []);
    const todayStudentAtt = attendance.filter(
      (a) =>
        a.recordType === 'student' &&
        a.date === today &&
        !a.isCancelledDay &&
        !cancelledSet.has(a.date)
    );
    const presentToday = todayStudentAtt.filter(
      (a) => a.status === 'Present' || a.status === 'Late' || a.status === 'Left Early'
    ).length;
    const attendanceRate =
      todayStudentAtt.length > 0
        ? Math.round((presentToday / todayStudentAtt.length) * 100)
        : 0;

    const activePayments = payments.filter((p) => p.reversalStatus === 'active');
    const tuitionCollected = activePayments.reduce((acc, p) => acc + (p.amountETB || 0), 0);

    const activeSponsors = sponsors.filter((s) => s.status === 'active').length;
    const pendingAdmissions = admissions.filter(
      (a) => a.status === 'submitted' || a.status === 'under_review'
    ).length;

    const avgExamScore =
      exams.length > 0
        ? Math.round(exams.reduce((acc, e) => acc + (e.totalScore || 0), 0) / exams.length)
        : 0;

    const totalPledged = pledges
      .filter((p) => p.status !== 'cancelled')
      .reduce((acc, p) => acc + (p.amountETB || 0), 0);
    const totalDonated = donations.reduce((acc, d) => acc + (d.amountETB || 0), 0);

    // At-risk learners: Needs Revision or >= 2 absences
    const absenceByStudent = new Map<string, number>();
    for (const rec of attendance) {
      if (rec.recordType === 'student' && rec.status === 'Absent') {
        absenceByStudent.set(rec.targetId, (absenceByStudent.get(rec.targetId) || 0) + 1);
      }
    }
    const revisionFlags = new Set(
      hifzLogs.filter((l) => l.grade === 'Needs Revision').map((l) => l.studentId)
    );
    const atRisk = activeStudents.filter(
      (s) => (absenceByStudent.get(s.id) || 0) >= 2 || revisionFlags.has(s.id)
    );

    return {
      activeCount: activeStudents.length,
      maleCount,
      femaleCount,
      graduates,
      attendanceRate,
      todayAttTotal: todayStudentAtt.length,
      tuitionCollected,
      activeSponsors,
      pendingAdmissions,
      avgExamScore,
      totalPledged,
      totalDonated,
      atRisk,
      activeStaff: staff.filter((st) => st.employmentStatus === 'active').length,
    };
  }, [activeStudents, students, attendance, payments, sponsors, admissions, exams, pledges, donations, hifzLogs, staff, today, settings.cancelledDates]);

  const summaryCards = useMemo(
    () =>
      computeDashboardSummaryCards(
        students,
        halaqahs,
        attendance,
        today,
        settings.cancelledDates || []
      ),
    [students, halaqahs, attendance, today, settings.cancelledDates]
  );

  const handleDownloadDashboardReport = async () => {
    setDownloadingReport(true);
    try {
      const institutionName =
        lang === 'en'
          ? settings.institutionNameEn
          : lang === 'ar'
            ? settings.institutionNameAr
            : settings.institutionNameOm;

      const trackCounts = [
        { track: 'Full Hifz', count: students.filter((s) => s.track === 'full_hifz').length },
        { track: 'Part-Time Hifz', count: students.filter((s) => s.track === 'part_time_hifz').length },
        { track: 'Nazirah & Tajwiid', count: students.filter((s) => s.track === 'nazirah_tajweed').length },
        { track: 'Islamic Studies', count: students.filter((s) => s.track === 'islamic_studies').length },
      ];

      const kpis = [
        {
          label: 'Total Students Enrolled',
          value: `${summaryCards.totalStudentsEnrolled} (${summaryCards.activeStudentsCount} active · ${summaryCards.graduatedStudentsCount} graduated)`,
        },
        {
          label: 'Active Halaqahs',
          value: `${summaryCards.activeHalaqahs} active / ${summaryCards.totalHalaqahs} total (${summaryCards.totalHalaqahCapacity} seats)`,
        },
        {
          label: 'Attendance Today',
          value: `${summaryCards.attendanceTodayRate}% (${summaryCards.attendanceTodayPresent} / ${summaryCards.attendanceTodayTotal} present)`,
        },
        {
          label: 'Active Staff & Mu’allims',
          value: String(metrics.activeStaff),
        },
        {
          label: 'Total Hifz Logs Recorded',
          value: String(hifzLogs.length),
        },
        {
          label: 'Tuition Collected',
          value: formatETB(metrics.tuitionCollected, lang),
        },
        {
          label: 'Donations & Sponsorship Gifts',
          value: `${formatETB(metrics.totalDonated, lang)} (${metrics.activeSponsors} active sponsors)`,
        },
        {
          label: 'Average Assessment Score',
          value: `${metrics.avgExamScore}% (${exams.length} exams)`,
        },
      ];

      const { fileName, pdfDataUrl } = await exportDashboardSnapshotPdf({
        institutionName,
        academicYear: settings.activeAcademicYear,
        generatedByName: user.displayName || user.email || 'Markaz Staff',
        snapshotDate: today,
        kpis,
        sections: [
          {
            title: 'Track Distribution',
            columns: ['Study Track', 'Enrolled Students'],
            rows: trackCounts.map((item) => [item.track, item.count]),
          },
          {
            title: 'Halaqah Enrollment Summary',
            columns: ['Halaqah', 'Enrolled', 'Hifz Entries'],
            rows: halaqahs.slice(0, 20).map((h) => [
              h.name,
              activeStudents.filter((s) => s.halaqahId === h.id).length,
              hifzLogs.filter((l) => l.halaqahId === h.id).length,
            ]),
          },
        ],
      });

      const archived = await archiveGeneratedReportInBackground({
        reportType: 'dashboard_snapshot',
        title: `Dashboard Executive Snapshot (${today})`,
        studentId: 'MARKAZ-DASHBOARD',
        studentCode: 'AFQ-DASH',
        studentName: institutionName,
        track: 'full_hifz',
        issuedAt: today,
        fileName,
        pdfDataUrl,
        profile: user,
        summaryData: {
          dashboardSummary: {
            totalStudents: summaryCards.totalStudentsEnrolled,
            activeStudents: summaryCards.activeStudentsCount,
            graduates: summaryCards.graduatedStudentsCount,
            activeHalaqahs: summaryCards.activeHalaqahs,
            totalHalaqahs: summaryCards.totalHalaqahs,
            seatCapacity: summaryCards.totalHalaqahCapacity,
            attendanceTodayRate: summaryCards.attendanceTodayRate,
            presentTodayCount: summaryCards.attendanceTodayPresent,
            todayAttTotal: summaryCards.attendanceTodayTotal,
            totalHifzLogs: hifzLogs.length,
            tuitionCollectedETB: metrics.tuitionCollected,
            totalDonatedETB: metrics.totalDonated,
            activeSponsors: metrics.activeSponsors,
            avgExamScore: metrics.avgExamScore,
            academicYear: settings.activeAcademicYear,
            trackBreakdown: trackCounts,
          },
        },
      });

      notifySaved(
        archived.archived
          ? `Downloaded ${fileName} and archived snapshot (${archived.archiveCode}).`
          : `Downloaded ${fileName}.`
      );
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Unable to generate dashboard PDF snapshot.');
    } finally {
      setDownloadingReport(false);
    }
  };

  const separatedFinance = useMemo(
    () =>
      computeSeparatedFinanceMetrics({
        sponsors,
        donations,
        pledges,
        students,
        invoices,
        payments,
        feePlans,
        ethiopianMonth: ethMonth,
        ethiopianYear: ethYear,
      }),
    [sponsors, donations, pledges, students, invoices, payments, feePlans, ethMonth, ethYear]
  );

  const paidSponsorsCount = useMemo(
    () =>
      buildBuusiiLedgerRows({
        sponsors,
        donations,
        ethiopianMonth: ethMonth,
        ethiopianYear: ethYear,
      }).filter((r) => r.status === 'Paid').length,
    [sponsors, donations, ethMonth, ethYear]
  );

  const paidStudentsCount = useMemo(
    () =>
      buildStudentFeeLedgerRows({
        students,
        invoices,
        payments,
        feePlans,
        ethiopianMonth: ethMonth,
        ethiopianYear: ethYear,
      }).filter((r) => r.status === 'Paid' || r.status === 'Waived').length,
    [students, invoices, payments, feePlans, ethMonth, ethYear]
  );

  const todaysGoals = useMemo(
    () => hifzGoals.filter((g) => g.date === today),
    [hifzGoals, today]
  );

  const visibleRoster = useMemo(() => {
    const base = rosterFilter === 'at_risk' ? metrics.atRisk : activeStudents;
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q) ||
        (s.halaqahGroup || '').toLowerCase().includes(q) ||
        s.currentSurah.toLowerCase().includes(q)
    );
  }, [rosterFilter, metrics.atRisk, activeStudents, rosterSearch]);

  const halaqahChartData = useMemo(() => {
    return halaqahs.map((h) => {
      const enrolled = activeStudents.filter((s) => s.halaqahId === h.id).length;
      const logs = hifzLogs.filter((l) => l.halaqahId === h.id).length;
      return {
        name: h.name.replace('Halaqah ', '').slice(0, 16),
        students: enrolled,
        hifzEntries: logs,
      };
    });
  }, [halaqahs, activeStudents, hifzLogs]);

  const weeklyTrends = useMemo(
    () => buildWeeklyTrends(attendance, hifzLogs, today, 7, settings.cancelledDates),
    [attendance, hifzLogs, today, settings.cancelledDates]
  );

  const academicAttendanceTrends = useMemo(
    () =>
      buildAcademicPeriodAttendanceTrends({
        attendance,
        referenceDateISO: today,
        windowMode: attPeriodWindow,
        cancelledDates: settings.cancelledDates || [],
      }),
    [attendance, today, attPeriodWindow, settings.cancelledDates]
  );

  const hifzMilestones = useMemo(
    () =>
      buildStudentHifzMilestones({
        students,
        hifzLogs,
        hifzGoals,
        academicYear: settings.activeAcademicYear,
      }),
    [students, hifzLogs, hifzGoals, settings.activeAcademicYear]
  );

  const monthlyConsolidated = useMemo(
    () =>
      buildMonthlyConsolidatedDashboardSummary({
        monthYYYYMM: consolidatedMonth,
        students,
        halaqahs,
        attendance,
        hifzLogs,
        hifzGoals,
        cancelledDates: settings.cancelledDates || [],
      }),
    [consolidatedMonth, students, halaqahs, attendance, hifzLogs, hifzGoals, settings.cancelledDates]
  );

  const handleExportMonthlyConsolidatedPdf = async () => {
    setExportingMonthlyPdf(true);
    try {
      await exportSummaryReportPdf({
        summaryType: 'performance',
        title: `Monthly Consolidated Attendance & Hifz Progress (${monthlyConsolidated.monthYYYYMM})`,
        subtitle: `${lang === 'en' ? settings.institutionNameEn : settings.institutionNameOm} · ${activeTenant.name}`,
        kpis: [
          {
            label: 'Attendance Rate',
            value: `${monthlyConsolidated.attendanceRatePct}% (${monthlyConsolidated.presentCount + monthlyConsolidated.lateCount}/${monthlyConsolidated.attendanceTotal})`,
          },
          {
            label: 'Total Sabaq Pages',
            value: `${monthlyConsolidated.totalSabaqPages} pages`,
          },
          {
            label: 'Hifz Sessions',
            value: `${monthlyConsolidated.hifzLogsCount} (${monthlyConsolidated.uniqueHifzLearners} learners)`,
          },
          {
            label: 'Mumtaz Mastery Rate',
            value: `${monthlyConsolidated.mumtazRatePct}%`,
          },
          {
            label: 'Goals Achieved',
            value: `${monthlyConsolidated.goalsAchieved}/${monthlyConsolidated.goalsTotal} (${monthlyConsolidated.goalCompletionPct}%)`,
          },
        ],
        columns: ['Halaqah', 'Active Students', 'Attendance Logged', 'Attendance Rate %', 'Hifz Sessions', 'Sabaq Pages'],
        rows: monthlyConsolidated.byHalaqah.map((row) => [
          row.halaqahName,
          row.studentCount,
          row.attendanceTotal,
          `${row.attendanceRatePct}%`,
          row.hifzLogsCount,
          row.sabaqPages,
        ]),
      });
      notifySaved(`Downloaded monthly consolidated summary PDF for ${monthlyConsolidated.monthYYYYMM}.`);
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Unable to export monthly summary PDF.');
    } finally {
      setExportingMonthlyPdf(false);
    }
  };

  const donationDistribution = useMemo(
    () => aggregateDonationDistribution(donations, campaigns, pledges),
    [donations, campaigns, pledges]
  );

  const trackBreakdown = useMemo(() => {
    const counts: Record<string, number> = {
      full_hifz: 0,
      part_time_hifz: 0,
      nazirah_tajweed: 0,
      islamic_studies: 0,
    };
    for (const s of activeStudents) {
      counts[s.track] = (counts[s.track] || 0) + 1;
    }
    return [
      { track: t(lang, 'track_full_hifz'), count: counts.full_hifz },
      { track: t(lang, 'track_part_time_hifz'), count: counts.part_time_hifz },
      { track: t(lang, 'track_nazirah_tajweed'), count: counts.nazirah_tajweed },
      { track: t(lang, 'track_islamic_studies'), count: counts.islamic_studies },
    ];
  }, [activeStudents, lang]);

  const handleInitWorkspace = async () => {
    setInitializing(true);
    setStatusMessage(null);
    try {
      await initializeStarterMarkazWorkspace(user);
      notifySaved('Markaz starter halaqahs, fee plans, and endowment campaign initialized.');
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Initialization failed');
    } finally {
      setInitializing(false);
    }
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isManagement) return;
    setSavingBanner(true);
    try {
      await updateInstitutionSettings(
        {
          institutionNameOm: bannerNameOm.trim().slice(0, 160) || settings.institutionNameOm,
          institutionNameEn: bannerNameEn.trim().slice(0, 160) || settings.institutionNameEn,
          activeAcademicYear: bannerYear.trim().slice(0, 32) || settings.activeAcademicYear,
          location: bannerLocation.trim().slice(0, 160) || settings.location,
          dashboardNotice: bannerNotice.trim().slice(0, 500),
          defaultLanguage: settings.defaultLanguage || lang,
        },
        user.uid
      );
      await logAuditEvent({
        actorRole: user.role,
        action: 'EDIT_DASHBOARD_INSTITUTION_INFO',
        entity: 'settings',
        entityId: 'institution',
        summary: `Updated institution banner & dashboard notice (${bannerYear.trim()})`,
      });
      setEditingBanner(false);
      notifySaved(t(lang, 'dashboardSavedNotice'));
    } catch (err) {
      notifyError(err instanceof Error ? err.message : 'Failed to update institution info');
    } finally {
      setSavingBanner(false);
    }
  };

  const handleQuickAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    const st = students.find((s) => s.id === attStudentId);
    if (!st || !canMarkAttendance) return;
    const targetDate = attDate || today;
    const isCancelledDay = Boolean(settings.cancelledDates?.includes(targetDate));
    const existing = attendance.find(
      (a) =>
        a.recordType === 'student' &&
        a.targetId === st.id &&
        a.date === targetDate &&
        a.session === attSession
    );
    setSavingAtt(true);
    try {
      let recordId = existing?.id || '';
      if (existing) {
        await updateDoc(doc(db, 'attendance', existing.id), {
          status: attStatus,
          reason: attReason.trim().slice(0, 300) || existing.reason || '',
          originalStatus: existing.originalStatus || existing.status,
          correctionReason: attReason.trim().slice(0, 300) || 'Updated from Dashboard Quick Attendance',
          correctedBy: user.uid,
          correctedAt: new Date().toISOString(),
          isCancelledDay,
        });
      } else {
        const ref = await addDoc(collection(db, 'attendance'), {
          recordType: 'student',
          targetId: st.id,
          targetName: st.fullName,
          targetCode: st.code,
          halaqahId: st.halaqahId || '',
          date: targetDate,
          session: attSession,
          status: attStatus,
          reason: attReason.trim().slice(0, 300),
          isCancelledDay,
          qrVerified: false,
          recordedBy: user.uid,
          createdAt: new Date().toISOString(),
        });
        recordId = ref.id;
      }

      if (attStatus === 'Absent' && !isCancelledDay) {
        const halaqahName =
          halaqahs.find((h) => h.id === st.halaqahId)?.name || st.halaqahGroup || '';
        void dispatchAutomatedParentAbsenceWhatsApp({
          student: st,
          halaqahName,
          date: targetDate,
          session: attSession,
          reason: attReason.trim(),
          language: lang,
          attendance,
          actorRole: user.role,
        });
      }

      await logAuditEvent({
        actorRole: user.role,
        action: existing ? 'CORRECT_ATTENDANCE' : 'DASHBOARD_QUICK_ATTENDANCE',
        entity: 'attendance',
        entityId: recordId,
        summary: `${existing ? 'Corrected' : 'Marked'} ${st.code} as ${attStatus} (${targetDate} · ${attSession})`,
      });
      setAttReason('');
      notifySaved(`${st.fullName} marked ${attStatus} (${targetDate} · ${attSession}).`);
    } catch (err) {
      handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, 'attendance');
    } finally {
      setSavingAtt(false);
    }
  };

  const handleQuickHifz = async (e: React.FormEvent) => {
    e.preventDefault();
    const st = students.find((s) => s.id === hifzStudentId);
    if (!st || !canLogHifz) return;
    setSavingHifz(true);
    try {
      const ref = await addDoc(collection(db, 'hifzLogs'), {
        studentId: st.id,
        studentName: st.fullName,
        studentCode: st.code,
        halaqahId: st.halaqahId || '',
        date: today,
        sabaqRange: hifzRange.trim().slice(0, 120) || 'Aayah 1–10',
        sabaqPages: Math.min(40, Math.max(0, Number(hifzPages) || 1)),
        currentSurah: hifzSurah,
        sabqiJuz: hifzSabqi.trim().slice(0, 60),
        manzilJuz: hifzManzil.trim().slice(0, 60),
        grade: hifzGrade,
        muallimId: user.uid,
        muallimName: user.displayName,
        remarks: hifzRemarks.trim().slice(0, 400),
        reviewStatus: 'submitted',
        createdAt: new Date().toISOString(),
      });
      await updateDoc(doc(db, 'students', st.id), {
        currentSurah: hifzSurah,
        updatedAt: new Date().toISOString(),
        updatedBy: user.uid,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'DASHBOARD_QUICK_HIFZ',
        entity: 'hifzLogs',
        entityId: ref.id,
        summary: `Logged dashboard Hifz (${hifzSurah} · ${hifzGrade}) for ${st.code}`,
      });
      setHifzRemarks('');
      notifySaved(`Saved Hifz log (${hifzSurah} · ${hifzGrade}) for ${st.fullName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'hifzLogs');
    } finally {
      setSavingHifz(false);
    }
  };

  const handleQuickGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const st = students.find((s) => s.id === goalStudentId);
    if (!st || !canLogHifz) return;
    setSavingGoal(true);
    try {
      const fromNum = Math.min(300, Math.max(1, Number(goalAyahFrom) || 1));
      const toNum = Math.min(300, Math.max(fromNum, Number(goalAyahTo) || fromNum));
      const pagesNum = Math.min(40, Math.max(0, Number(goalPages) || 1));
      const ref = await addDoc(collection(db, 'hifzGoals'), {
        studentId: st.id,
        studentName: st.fullName,
        studentCode: st.code,
        halaqahId: st.halaqahId || '',
        date: today,
        targetSurah: goalSurah,
        targetAyahFrom: fromNum,
        targetAyahTo: toNum,
        targetPages: pagesNum,
        status: 'active',
        setBy: user.uid,
        setByName: user.displayName,
        createdAt: new Date().toISOString(),
      });
      void syncHifzGoalToSql({
        firestoreId: ref.id,
        studentFirestoreId: st.id,
        halaqahId: st.halaqahId || '',
        goalDate: today,
        targetSurah: goalSurah,
        targetAyahFrom: fromNum,
        targetAyahTo: toNum,
        status: 'active',
        language: lang,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'DASHBOARD_QUICK_GOAL',
        entity: 'hifzGoals',
        entityId: ref.id,
        summary: `Set daily goal (${goalSurah} ${fromNum}-${toNum}) for ${st.code}`,
      });
      notifySaved(`Daily goal set for ${st.fullName}: ${goalSurah} Ayah ${fromNum}–${toNum}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'hifzGoals');
    } finally {
      setSavingGoal(false);
    }
  };

  const handleToggleGoalStatus = async (goal: HifzGoal) => {
    if (!canLogHifz) return;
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

  const handleQuickStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditFullStudent) return;
    const dup = detectDuplicateStudent(
      { fullName: stuName, guardianPhone: stuGuardianPhone, dob: '' },
      students
    );
    if (dup) {
      notifyError(`${t(lang, 'duplicateWarning')} ${dup.code} (${dup.fullName})`);
      return;
    }
    setSavingStudent(true);
    try {
      const code = await getNextSequentialCode('students', 'AFQ', String(new Date().getFullYear()));
      const hlq = halaqahs.find((h) => h.id === stuHalaqahId);
      const now = new Date().toISOString();
      const programText = stuPrograms.join(', ') || 'HIFZII QURAANAA';
      const ref = await addDoc(collection(db, 'students'), {
        code,
        fullName: stuName.trim().slice(0, 120),
        dob: '',
        age: 10,
        gender: stuGender,
        guardianIds: [],
        guardianName: stuGuardianName.trim().slice(0, 120),
        guardianPhone: stuGuardianPhone.trim().slice(0, 32),
        address: 'Chiro, Oromia',
        track: 'full_hifz' as StudyTrack,
        currentSurah: programText.slice(0, 80),
        sagantaaBarnootaa: stuPrograms,
        program: programText,
        ...(stuBranchMeta.koodiiDamee
          ? {
              branchCode: stuBranchMeta.koodiiDamee,
              branchCodes: stuBranchMeta.branchCodes,
              branchNames: stuBranchMeta.branchNames,
            }
          : {}),
        juzLevel: 0,
        halaqahId: stuHalaqahId,
        halaqahGroup: hlq?.name || '',
        status: 'active',
        sponsorshipEligible: false,
        enrollmentDate: today,
        ...(stuExpectedDate ? { expectedCompletionDate: stuExpectedDate } : {}),
        ...(stuPhotoUrl ? { photoUrl: stuPhotoUrl } : {}),
        admissionSource: 'dashboard_quick_entry',
        notes: '',
        institutionId: 'al-furqaan-chiro',
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'DASHBOARD_REGISTER_STUDENT',
        entity: 'students',
        entityId: ref.id,
        summary: `Registered student ${code} (${stuName.trim()}) [${stuBranchMeta.koodiiDamee || 'D01'}]`,
      });
      const createdName = stuName.trim();
      setStuName('');
      setStuGuardianName('');
      setStuGuardianPhone('');
      setStuExpectedDate('');
      setStuPhotoUrl('');
      setStuPhotoErr(null);
      notifySaved(`Registered ${createdName} (${code}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'students');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleQuickNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSendNotice || !noticeTitle.trim() || !noticeBody.trim()) return;
    setSavingNotice(true);
    try {
      const ref = await addDoc(collection(db, 'notifications'), {
        recipientRole: noticeRole,
        recipientUid: '',
        title: noticeTitle.trim().slice(0, 160),
        message: noticeBody.trim().slice(0, 1000),
        channel: noticeChannel,
        language: lang,
        deliveryStatus: 'sent',
        consentVerified: true,
        createdAt: new Date().toISOString(),
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'DASHBOARD_SEND_NOTICE',
        entity: 'notifications',
        entityId: ref.id,
        summary: `Sent ${noticeChannel} notice "${noticeTitle.trim()}" to ${noticeRole}`,
      });
      setNoticeTitle('');
      setNoticeBody('');
      notifySaved(t(lang, 'dashboardSavedNotice'));
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'notifications');
    } finally {
      setSavingNotice(false);
    }
  };

  const startInlineEdit = (student: Student) => {
    setEditingStudentId(student.id);
    setEditDraft({
      fullName: student.fullName,
      halaqahId: student.halaqahId || '',
      currentSurah: student.currentSurah,
      juzLevel: String(student.juzLevel ?? 0),
      guardianPhone: student.guardianPhone,
      expectedCompletionDate: student.expectedCompletionDate || '',
      status: student.status,
      notes: student.notes || '',
    });
  };

  const handleSaveInlineStudent = async (student: Student) => {
    if (!canEditRosterAcademic) return;
    setSavingEditRow(true);
    try {
      const parsedJuz = Math.min(30, Math.max(0, Number(editDraft.juzLevel) || 0));
      const now = new Date().toISOString();

      if (canEditFullStudent) {
        const hlq = halaqahs.find((h) => h.id === editDraft.halaqahId);
        await updateDoc(doc(db, 'students', student.id), {
          fullName: editDraft.fullName.trim().slice(0, 120) || student.fullName,
          halaqahId: editDraft.halaqahId,
          halaqahGroup: hlq?.name || student.halaqahGroup || '',
          currentSurah: editDraft.currentSurah,
          juzLevel: parsedJuz,
          guardianPhone: editDraft.guardianPhone.trim().slice(0, 32) || student.guardianPhone,
          expectedCompletionDate: editDraft.expectedCompletionDate.slice(0, 20),
          status: editDraft.status,
          notes: editDraft.notes.trim().slice(0, 1000),
          updatedAt: now,
          updatedBy: user.uid,
        });
      } else {
        // Mu'allim scope matches firestore.rules strictly
        await updateDoc(doc(db, 'students', student.id), {
          currentSurah: editDraft.currentSurah,
          juzLevel: parsedJuz,
          expectedCompletionDate: editDraft.expectedCompletionDate.slice(0, 20),
          updatedAt: now,
          updatedBy: user.uid,
        });
      }

      await logAuditEvent({
        actorRole: user.role,
        action: 'DASHBOARD_INLINE_EDIT_STUDENT',
        entity: 'students',
        entityId: student.id,
        summary: `Inline edited ${student.code} (${editDraft.currentSurah}, Juz ${parsedJuz}) on Dashboard`,
      });
      setEditingStudentId(null);
      notifySaved(`Updated ${student.code} (${editDraft.fullName || student.fullName}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${student.id}`);
    } finally {
      setSavingEditRow(false);
    }
  };

  const handleInlineQuickAttendance = async (student: Student, status: AttendanceStatus) => {
    if (!canMarkAttendance) return;
    const isCancelledDay = Boolean(settings.cancelledDates?.includes(today));
    const existing = attendance.find(
      (a) =>
        a.recordType === 'student' &&
        a.targetId === student.id &&
        a.date === today &&
        a.session === 'morning'
    );
    try {
      if (existing) {
        await updateDoc(doc(db, 'attendance', existing.id), {
          status,
          reason: 'Inline check-in updated from Dashboard',
          originalStatus: existing.originalStatus || existing.status,
          correctionReason: 'Updated inline on Dashboard',
          correctedBy: user.uid,
          correctedAt: new Date().toISOString(),
          isCancelledDay,
        });
        await logAuditEvent({
          actorRole: user.role,
          action: 'CORRECT_ATTENDANCE',
          entity: 'attendance',
          entityId: existing.id,
          summary: `Corrected ${student.code} from ${existing.status} to ${status} (${today} · morning)`,
        });
      } else {
        await addDoc(collection(db, 'attendance'), {
          recordType: 'student',
          targetId: student.id,
          targetName: student.fullName,
          targetCode: student.code,
          halaqahId: student.halaqahId || '',
          date: today,
          session: 'morning',
          status,
          reason: 'Inline check-in from Dashboard',
          isCancelledDay,
          qrVerified: false,
          recordedBy: user.uid,
          createdAt: new Date().toISOString(),
        });
      }
      if (status === 'Absent' && !isCancelledDay) {
        const halaqahName =
          halaqahs.find((h) => h.id === student.halaqahId)?.name || student.halaqahGroup || '';
        void dispatchAutomatedParentAbsenceWhatsApp({
          student,
          halaqahName,
          date: today,
          session: 'morning',
          reason: 'Marked absent on Dashboard',
          language: lang,
          attendance,
          actorRole: user.role,
        });
      }
      notifySaved(`${student.fullName} marked ${status} for ${today}.`);
    } catch (err) {
      handleFirestoreError(err, existing ? OperationType.UPDATE : OperationType.CREATE, 'attendance');
    }
  };

  return (
    <div className="print-container space-y-6">
      <PrintSchoolHeader
        lang={lang}
        documentTitle={t(lang, 'nav_dashboard')}
        subtitle={`${settings.activeAcademicYear} · ${settings.location}`}
      />
      {/* Editable Institution Banner & Daily Announcement */}
      <div id="dash-overview" className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        {!editingBanner ? (
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-mono-tabular font-semibold text-emerald-700">
                  {settings.activeAcademicYear}
                </span>
                <span aria-hidden="true">·</span>
                <span>{settings.location}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular font-semibold text-[#0B192C]">
                  {ethNow.month} {ethNow.day}, {ethNow.year} E.C.
                </span>
              </div>
              <h2 className="font-display text-lg font-bold text-[#0B192C] [text-wrap:balance]">
                {lang === 'ar'
                  ? settings.institutionNameAr
                  : lang === 'en'
                    ? settings.institutionNameEn
                    : settings.institutionNameOm}
              </h2>
              {settings.dashboardNotice && (
                <p className="pt-1 text-xs text-slate-600">{settings.dashboardNotice}</p>
              )}
            </div>

            <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="dashboard-download-report-btn"
                disabled={downloadingReport}
                onClick={() => void handleDownloadDashboardReport()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>
                  {downloadingReport
                    ? t(lang, 'loading')
                    : archivedReports.some((r) => r.reportType === 'dashboard_snapshot')
                      ? `Download Report (${archivedReports.filter((r) => r.reportType === 'dashboard_snapshot').length})`
                      : 'Download Report'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-[#0B192C] hover:border-[#0B192C] whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{t(lang, 'printReport')}</span>
              </button>
              {isManagement && (
                <button
                  type="button"
                  onClick={() => setEditingBanner(true)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-semibold text-amber-300 hover:bg-[#122642] whitespace-nowrap"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>{t(lang, 'dashboardEditBanner')}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveBanner} className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#EAF3ED] pb-2">
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                {t(lang, 'dashboardEditBanner')}
              </h3>
              <button
                type="button"
                onClick={() => setEditingBanner(false)}
                className="rounded-lg p-1 text-[#4A6355] hover:bg-[#EAF3ED]"
                aria-label={t(lang, 'cancel')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  Name (Afaan Oromoo)
                </label>
                <input
                  required
                  value={bannerNameOm}
                  onChange={(e) => setBannerNameOm(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  Name (English)
                </label>
                <input
                  required
                  value={bannerNameEn}
                  onChange={(e) => setBannerNameEn(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'academicYearLabel')}
                </label>
                <input
                  required
                  value={bannerYear}
                  onChange={(e) => setBannerYear(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'address')}
                </label>
                <input
                  required
                  value={bannerLocation}
                  onChange={(e) => setBannerLocation(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'dashboardNoticeLabel')}
                </label>
                <input
                  value={bannerNotice}
                  onChange={(e) => setBannerNotice(e.target.value)}
                  placeholder="Enter a daily announcement or reminder visible on the dashboard..."
                  maxLength={500}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingBanner(false)}
                className="min-h-[36px] rounded-lg border border-[#D6E3DA] px-4 py-1.5 text-xs font-semibold text-[#4A6355]"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="submit"
                disabled={savingBanner}
                className="min-h-[36px] rounded-lg bg-[#145A32] px-5 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60"
              >
                {savingBanner ? t(lang, 'loading') : t(lang, 'save')}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Starter Setup Banner if Empty Workspace for Management */}
      {isManagement && halaqahs.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#C49A45]/60 bg-[#FBF8EE] p-4">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#C49A45]" />
            <div>
              <h3 className="text-sm font-bold text-[#0B3D2E]">
                Initialize Al-Furqaan Starter Workspace
              </h3>
              <p className="text-xs text-[#4A6355]">
                Create default Chiro Halaqah groups, ETB tuition fee plans, and Sponsorship endowment
                campaign in Cloud Firestore.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={initializing}
            onClick={handleInitWorkspace}
            className="min-h-[40px] rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60 whitespace-nowrap"
          >
            {initializing ? t(lang, 'loading') : 'Initialize Markaz Defaults'}
          </button>
        </div>
      )}

      {statusMessage && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
            statusMessage.type === 'success'
              ? 'border-[#145A32]/30 bg-[#EAF3ED] text-[#0B3D2E]'
              : 'border-red-300 bg-red-50 text-red-800'
          }`}
        >
          <span>{statusMessage.text}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="rounded p-1 hover:bg-black/5"
            aria-label="Dismiss message"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 3-Day Consecutive Absence Alert Banner */}
      {consecutiveAlerts.length > 0 && (
        <div
          role="region"
          aria-label={t(lang, 'absenceStreakAlertTitle')}
          className="rounded-xl border-2 border-[#C49A45] bg-[#FFFBEB] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FEF3C7] text-[#B45309]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-sm font-bold text-[#78350F]">
                  {t(lang, 'absenceStreakAlertTitle')} ({consecutiveAlerts.length})
                </h3>
                <p className="mt-0.5 text-xs text-[#92400E]">
                  {t(lang, 'absenceStreakBannerSubtitle')}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {pushPermission === 'default' && onEnablePush && (
                <button
                  type="button"
                  onClick={onEnablePush}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#C49A45] bg-white px-3 py-1.5 text-xs font-semibold text-[#78350F] hover:bg-[#FEF3C7]"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  <span>{t(lang, 'enablePushAlerts')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                <CalendarCheck className="h-3.5 w-3.5" />
                <span>{t(lang, 'reviewAttendance')}</span>
              </button>
            </div>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {consecutiveAlerts.slice(0, 6).map((alert) => (
              <div
                key={alert.alertKey}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#F59E0B]/40 bg-white px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-[#0B3D2E]">
                    {alert.studentName}
                  </p>
                  <p className="font-mono-tabular text-[11px] text-[#4A6355]">
                    {alert.studentCode || alert.studentId}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <span className="font-mono-tabular text-[11px] font-bold text-[#B45309]">
                    {alert.consecutiveDays}d
                  </span>
                  <p className="mt-0.5 font-mono-tabular text-[10px] text-[#78350F]">
                    {alert.dates[0]} → {alert.dates[2]}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Enrollment, Halaqah & Daily Attendance Interactive Summary Cards */}
      <section
        id="dash-enrollment-summary"
        aria-label="Enrollment and Daily Attendance Summary"
        className="scroll-mt-24 grid gap-4 sm:grid-cols-3"
      >
        <button
          id="dash-stats-students"
          type="button"
          onClick={() => onNavigate('students')}
          className="scroll-mt-24 group w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-[#0B192C] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B192C]"
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#0B192C]">
            <span>Total Students Enrolled</span>
            <Users className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-2 font-mono-tabular text-3xl font-bold text-[#0B192C]">
            {summaryCards.totalStudentsEnrolled}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 font-mono-tabular text-[11px] text-slate-500">
            <span>
              {summaryCards.activeStudentsCount} active · {summaryCards.graduatedStudentsCount} graduated · {t(lang, 'male')}: {metrics.maleCount} / {t(lang, 'female')}: {metrics.femaleCount}
            </span>
            <span className="font-sans text-[10px] font-bold text-[#0B192C] opacity-80 group-hover:opacity-100 shrink-0">
              View →
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('halaqahs')}
          className="group w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-[#0B192C] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B192C]"
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#0B192C]">
            <span>Active Halaqahs</span>
            <BookOpen className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 font-mono-tabular text-3xl font-bold text-[#0B192C]">
            {summaryCards.activeHalaqahs}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 font-mono-tabular text-[11px] text-slate-500">
            <span>
              {summaryCards.totalHalaqahs} total groups · {summaryCards.totalHalaqahCapacity} seat capacity
            </span>
            <span className="font-sans text-[10px] font-bold text-[#0B192C] opacity-80 group-hover:opacity-100 shrink-0">
              View →
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="group w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-[#0B192C] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B192C]"
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[#0B192C]">
            <span>Attendance Today</span>
            <CalendarCheck className="h-4 w-4 text-emerald-700" />
          </div>
          <div className="mt-2 font-mono-tabular text-3xl font-bold text-[#0B192C]">
            {summaryCards.attendanceTodayRate}%
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 font-mono-tabular text-[11px] text-slate-500">
            <span>
              {summaryCards.attendanceTodayPresent} / {summaryCards.attendanceTodayTotal} logged ({today})
            </span>
            <span className="font-sans text-[10px] font-bold text-[#0B192C] opacity-80 group-hover:opacity-100 shrink-0">
              View →
            </span>
          </div>
        </button>
      </section>

      {/* Secondary Operations & Finance KPI Strip (Non-Duplicated) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div id="dash-financial-summary" className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t(lang, 'kpiMonthlyRevenue')}</span>
            <Coins className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-1.5 font-mono-tabular text-lg font-bold text-[#0B192C]">
            {formatETB(metrics.tuitionCollected, lang)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums truncate">
            Donations: {formatETB(metrics.totalDonated, lang)}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('sponsorship')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-start shadow-xs transition hover:border-[#0B192C]"
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{t(lang, 'kpiActiveSponsors')}</span>
            <HandHeart className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-1.5 font-mono-tabular text-lg font-bold text-[#0B192C]">
            {metrics.activeSponsors}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums truncate">
            Pledged: {formatETB(metrics.totalPledged, lang)}
          </div>
        </button>

        <button
          id="dash-stats-staff"
          type="button"
          onClick={() => onNavigate('staff')}
          className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-4 text-start shadow-xs transition hover:border-[#0B192C]"
        >
          <p className="text-xs font-semibold text-slate-500">{t(lang, 'nav_staff')}</p>
          <p className="mt-1.5 font-mono-tabular text-lg font-bold text-[#0B192C]">
            {metrics.activeStaff}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('admissions')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-start shadow-xs transition hover:border-[#0B192C]"
        >
          <p className="text-xs font-semibold text-slate-500">{t(lang, 'kpiPendingAdmissions')}</p>
          <p className="mt-1.5 font-mono-tabular text-lg font-bold text-[#0B192C]">
            {metrics.pendingAdmissions}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('exams')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-start shadow-xs transition hover:border-[#0B192C]"
        >
          <p className="text-xs font-semibold text-slate-500">{t(lang, 'kpiAvgExamScore')}</p>
          <p className="mt-1.5 font-mono-tabular text-lg font-bold text-[#0B192C]">
            {metrics.avgExamScore} / 100
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('hifz')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-start shadow-xs transition hover:border-[#0B192C]"
        >
          <p className="text-xs font-semibold text-slate-500">{t(lang, 'kpiAtRiskLearners')}</p>
          <p className="mt-1.5 font-mono-tabular text-lg font-bold text-[#B45309]">
            {metrics.atRisk.length}
          </p>
        </button>
      </div>

      {/* Separated Financial Tracks (Track 1A Buusii vs Track 1B Student Fees) + PDF Export */}
      <section className="no-print rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
              {t(lang, 'ethiopianCalendarLabel')}
            </span>
            <h3 className="font-display text-base font-bold text-[#0B192C]">
              {t(lang, 'separatedFinanceTitle')} ({ethMonth} {ethYear} E.C.)
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={ethMonth}
              onChange={(e) => setEthMonth(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#0B192C]"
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
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono-tabular text-xs font-semibold text-[#0B192C]"
            >
              {[ethNow.year - 1, ethNow.year, ethNow.year + 1].map((yr) => (
                <option key={yr} value={yr}>
                  {yr} E.C.
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                void exportBuusiiStatementPdf({
                  lang,
                  sponsors,
                  donations,
                  pledges,
                  ethiopianMonth: ethMonth,
                  ethiopianYear: ethYear,
                  preparedBy: user.displayName,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-[#122642]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t(lang, 'buusiiPdfBtn')}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                void exportStudentMonthlyFeeStatementPdf({
                  lang,
                  students,
                  invoices,
                  payments,
                  feePlans,
                  ethiopianMonth: ethMonth,
                  ethiopianYear: ethYear,
                  preparedBy: user.displayName,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t(lang, 'studentFeePdfBtn')}</span>
            </button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0B192C]">{t(lang, 'buusiiLedgerTitle')}</span>
              <span className="font-mono-tabular text-[11px] font-bold text-amber-800">
                {paidSponsorsCount} / {separatedFinance.buusiiMembersCount} Paid ({separatedFinance.buusiiCollectionRate}%)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-slate-500">Expected ({ethMonth})</p>
                <p className="font-mono-tabular text-base font-bold text-[#0B192C]">
                  {formatETB(separatedFinance.buusiiExpectedETB, lang)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Verified Collected</p>
                <p className="font-mono-tabular text-base font-bold text-emerald-700">
                  {formatETB(separatedFinance.buusiiCollectedETB, lang)}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#0B192C]">{t(lang, 'studentFeeLedgerTitle')}</span>
              <span className="font-mono-tabular text-[11px] font-bold text-emerald-800">
                {paidStudentsCount} / {separatedFinance.studentCount} Paid ({separatedFinance.studentCollectionRate}%)
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <p className="text-slate-500">Expected</p>
                <p className="font-mono-tabular text-sm font-bold text-[#0B192C]">
                  {formatETB(separatedFinance.studentExpectedETB, lang)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Collected</p>
                <p className="font-mono-tabular text-sm font-bold text-emerald-700">
                  {formatETB(separatedFinance.studentCollectedETB, lang)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Remaining</p>
                <p className="font-mono-tabular text-sm font-bold text-amber-700">
                  {formatETB(separatedFinance.studentOutstandingETB, lang)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Fillable & Editable Quick Entry Workspace directly on the Dashboard */}
      {availableTabs.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <h3 className="font-display text-sm font-bold text-[#0B192C]">
              {t(lang, 'dashboardQuickEntryTitle')}
            </h3>
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 border border-slate-200 p-1">
              {canMarkAttendance && (
                <button
                  type="button"
                  onClick={() => setQuickTab('attendance')}
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    quickTab === 'attendance'
                      ? 'bg-[#0B192C] text-amber-300'
                      : 'text-slate-600 hover:text-[#0B192C]'
                  }`}
                >
                  <CalendarCheck className="h-3.5 w-3.5" />
                  <span>{t(lang, 'dashboardQuickAttendance')}</span>
                </button>
              )}
              {canLogHifz && (
                <button
                  type="button"
                  onClick={() => setQuickTab('hifz')}
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    quickTab === 'hifz'
                      ? 'bg-[#0B192C] text-amber-300'
                      : 'text-slate-600 hover:text-[#0B192C]'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>{t(lang, 'dashboardQuickHifz')}</span>
                </button>
              )}
              {canLogHifz && (
                <button
                  type="button"
                  onClick={() => setQuickTab('goal')}
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    quickTab === 'goal'
                      ? 'bg-[#0B192C] text-amber-300'
                      : 'text-slate-600 hover:text-[#0B192C]'
                  }`}
                >
                  <Target className="h-3.5 w-3.5" />
                  <span>{t(lang, 'dashboardQuickGoal')}</span>
                </button>
              )}
              {canEditFullStudent && (
                <button
                  type="button"
                  onClick={() => setQuickTab('student')}
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    quickTab === 'student'
                      ? 'bg-[#0B192C] text-amber-300'
                      : 'text-slate-600 hover:text-[#0B192C]'
                  }`}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>{t(lang, 'dashboardQuickStudent')}</span>
                </button>
              )}
              {canSendNotice && (
                <button
                  type="button"
                  onClick={() => setQuickTab('notice')}
                  className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition whitespace-nowrap shrink-0 ${
                    quickTab === 'notice'
                      ? 'bg-[#0B192C] text-amber-300'
                      : 'text-slate-600 hover:text-[#0B192C]'
                  }`}
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{t(lang, 'dashboardQuickNotice')}</span>
                </button>
              )}
            </div>
          </div>

          {quickTab === 'attendance' && canMarkAttendance && (
            <form onSubmit={handleQuickAttendance} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="lg:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">Student *</label>
                <select
                  required
                  value={attStudentId}
                  onChange={(e) => setAttStudentId(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                >
                  <option value="">Select Student...</option>
                  {activeStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">Date</label>
                <input
                  type="date"
                  required
                  value={attDate}
                  onChange={(e) => setAttDate(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">Session</label>
                <select
                  value={attSession}
                  onChange={(e) => setAttSession(e.target.value as AttendanceRecord['session'])}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                >
                  <option value="fajr">Fajr</option>
                  <option value="morning">Morning</option>
                  <option value="afternoon">Afternoon</option>
                  <option value="maghrib">Maghrib</option>
                  <option value="full_day">Full Day</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">Status</label>
                <select
                  value={attStatus}
                  onChange={(e) => setAttStatus(e.target.value as AttendanceStatus)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                >
                  <option value="Present">Present</option>
                  <option value="Absent">Absent (Auto WhatsApp)</option>
                  <option value="Late">Late</option>
                  <option value="Excused">Excused</option>
                  <option value="Left Early">Left Early</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingAtt || !attStudentId}
                  className="min-h-[36px] w-full rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50 whitespace-nowrap"
                >
                  {savingAtt ? t(lang, 'loading') : t(lang, 'save')}
                </button>
              </div>
              <div className="sm:col-span-2 lg:col-span-6">
                <input
                  value={attReason}
                  onChange={(e) => setAttReason(e.target.value)}
                  placeholder="Optional attendance or absence note..."
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
            </form>
          )}

          {quickTab === 'hifz' && canLogHifz && (
            <form onSubmit={handleQuickHifz} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">Student *</label>
                <select
                  required
                  value={hifzStudentId}
                  onChange={(e) => setHifzStudentId(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                >
                  <option value="">Select Student...</option>
                  {activeStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.fullName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'surahOnlyLabel')}
                </label>
                <select
                  value={hifzSurah}
                  onChange={(e) => setHifzSurah(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                >
                  {QURAN_SURAHS.map((sr) => (
                    <option key={sr.number} value={sr.latin}>
                      {sr.number}. {sr.latin}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'sabaqRange')} *
                </label>
                <input
                  required
                  value={hifzRange}
                  onChange={(e) => setHifzRange(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'sabaqPages')}
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={40}
                  value={hifzPages}
                  onChange={(e) => setHifzPages(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'sabqiJuz')}
                </label>
                <select
                  value={hifzSabqi}
                  onChange={(e) => setHifzSabqi(e.target.value)}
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
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'manzilJuz')}
                </label>
                <select
                  value={hifzManzil}
                  onChange={(e) => setHifzManzil(e.target.value)}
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
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'grade')}
                </label>
                <select
                  value={hifzGrade}
                  onChange={(e) => setHifzGrade(e.target.value as HifzGrade)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                >
                  <option value="Mumtaz">Mumtaz</option>
                  <option value="Jayyid Jiddan">Jayyid Jiddan</option>
                  <option value="Jayyid">Jayyid</option>
                  <option value="Maqbul">Maqbul</option>
                  <option value="Needs Revision">Needs Revision</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingHifz || !hifzStudentId}
                  className="min-h-[36px] w-full rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50 whitespace-nowrap"
                >
                  {savingHifz ? t(lang, 'loading') : t(lang, 'save')}
                </button>
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <input
                  value={hifzRemarks}
                  onChange={(e) => setHifzRemarks(e.target.value)}
                  placeholder={`${t(lang, 'remarks')}...`}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
            </form>
          )}

          {quickTab === 'goal' && canLogHifz && (
            <div className="space-y-4">
              <form onSubmit={handleQuickGoal} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <div className="lg:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-[#334E3F]">Student *</label>
                  <select
                    required
                    value={goalStudentId}
                    onChange={(e) => setGoalStudentId(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                  >
                    <option value="">Select Student...</option>
                    {activeStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                    {t(lang, 'targetSurah')}
                  </label>
                  <select
                    value={goalSurah}
                    onChange={(e) => setGoalSurah(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                  >
                    {QURAN_SURAHS.map((sr) => (
                      <option key={sr.number} value={sr.latin}>
                        {sr.number}. {sr.latin}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                    {t(lang, 'ayahFrom')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={286}
                    required
                    value={goalAyahFrom}
                    onChange={(e) => setGoalAyahFrom(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                    {t(lang, 'ayahTo')}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={286}
                    required
                    value={goalAyahTo}
                    onChange={(e) => setGoalAyahTo(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={savingGoal || !goalStudentId}
                    className="min-h-[36px] w-full rounded-lg bg-[#C49A45] px-4 py-2 text-xs font-bold text-[#0B3D2E] hover:bg-[#D5AE5C] disabled:opacity-50 whitespace-nowrap"
                  >
                    {savingGoal ? t(lang, 'loading') : t(lang, 'setDailyGoal')}
                  </button>
                </div>
              </form>

              {todaysGoals.length > 0 && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {todaysGoals.slice(0, 6).map((g) => {
                    const progress = computeDailyHifzGoalProgress(g, hifzLogs);
                    const done = g.status === 'achieved' || progress.percent >= 100;
                    return (
                      <div
                        key={g.id}
                        className="flex flex-col justify-between gap-2 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] p-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-bold text-[#0B3D2E]">
                              {g.studentCode} · {g.studentName}
                            </p>
                            <p className="text-[#145A32]">
                              {g.targetSurah} · Ayah {g.targetAyahFrom}–{g.targetAyahTo}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleToggleGoalStatus(g)}
                            className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-bold whitespace-nowrap ${
                              g.status === 'achieved'
                                ? 'bg-[#145A32] text-white'
                                : 'border border-[#C49A45] bg-white text-[#7A5915]'
                            }`}
                          >
                            {g.status === 'achieved' ? t(lang, 'goalAchieved') : t(lang, 'goalPending')}
                          </button>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DCE9E0]">
                          <div
                            className={`h-full rounded-full ${done ? 'bg-[#145A32]' : 'bg-[#C49A45]'}`}
                            style={{ width: `${progress.percent}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {quickTab === 'student' && canEditFullStudent && (
            <form onSubmit={handleQuickStudent} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'fullName')} *
                </label>
                <input
                  required
                  value={stuName}
                  onChange={(e) => setStuName(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'gender')}
                </label>
                <select
                  value={stuGender}
                  onChange={(e) => setStuGender(e.target.value as 'male' | 'female')}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                >
                  <option value="male">{t(lang, 'male')}</option>
                  <option value="female">{t(lang, 'female')}</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'guardianName')} *
                </label>
                <input
                  required
                  value={stuGuardianName}
                  onChange={(e) => setStuGuardianName(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'guardianPhone')} *
                </label>
                <input
                  required
                  placeholder="+2519..."
                  value={stuGuardianPhone}
                  onChange={(e) => setStuGuardianPhone(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'halaqah')}
                </label>
                <select
                  value={stuHalaqahId}
                  onChange={(e) => setStuHalaqahId(e.target.value)}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                >
                  <option value="">Unassigned</option>
                  {halaqahs.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'koodiiDameeAutoLabel')}
                </label>
                <input
                  readOnly
                  value={stuBranchMeta.koodiiDamee || '—'}
                  className="w-full rounded-lg border border-[#D6E3DA] bg-[#F3F7F4] px-3 py-2 font-mono-tabular text-xs font-bold text-[#145A32] outline-none"
                />
              </div>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                    {t(lang, 'expectedCompletionDate')}
                  </label>
                  <input
                    type="date"
                    value={stuExpectedDate}
                    onChange={(e) => setStuExpectedDate(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-2.5 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingStudent}
                  className="min-h-[36px] rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {savingStudent ? t(lang, 'loading') : t(lang, 'save')}
                </button>
              </div>
              <div className="sm:col-span-2 lg:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'multiBranchLabel')}
                </label>
                <div className="flex flex-wrap gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] p-2">
                  {OFFICIAL_DAMEE_BARNOOTAA.map((b) => {
                    const checked = stuBranchCodes.includes(b.code);
                    return (
                      <button
                        key={b.code}
                        type="button"
                        onClick={() => toggleQuickStudentBranch(b.code)}
                        className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition ${
                          checked
                            ? 'border-[#145A32] bg-[#145A32] text-white'
                            : 'border-[#D6E3DA] bg-white text-[#334E3F] hover:border-[#145A32]'
                        }`}
                      >
                        <span className="font-mono-tabular">{b.code}</span> · {b.name.replace(/^Damee\s+/, '')} ({b.deliveryMode})
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="sm:col-span-2 lg:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">
                  {t(lang, 'sagantaaBarnootaaLabel')}
                </label>
                <div className="flex flex-wrap gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] p-2">
                  {OFFICIAL_SAGANTAA_BARNOOTAA.map((prog) => {
                    const checked = stuPrograms.includes(prog);
                    return (
                      <button
                        key={prog}
                        type="button"
                        onClick={() => toggleQuickStudentProgram(prog)}
                        className={`rounded-md border px-2 py-1 text-[10px] font-bold transition ${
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
              <div className="sm:col-span-2 lg:col-span-4">
                <A4PhotoUploadPlaceholder
                  lang={lang}
                  title={t(lang, 'studentPhoto')}
                  photoUrl={stuPhotoUrl}
                  error={stuPhotoErr}
                  busy={stuPhotoBusy}
                  compact
                  testId="dashboard-student-registration-a4-photo"
                  onSelectFile={handleQuickStudentPhotoFile}
                  onRemove={() => {
                    setStuPhotoUrl('');
                    setStuPhotoErr(null);
                  }}
                />
              </div>
            </form>
          )}

          {quickTab === 'notice' && canSendNotice && (
            <form onSubmit={handleQuickNotice} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="lg:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">Title *</label>
                <input
                  required
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  placeholder="e.g., Ramadan Revision Schedule Update"
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">Recipient</label>
                <select
                  value={noticeRole}
                  onChange={(e) => setNoticeRole(e.target.value as 'all' | 'guardian' | 'muallim')}
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                >
                  <option value="guardian">Parents / Guardians</option>
                  <option value="muallim">Mu’allim & Staff</option>
                  <option value="all">All Users</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#334E3F]">Channel</label>
                <select
                  value={noticeChannel}
                  onChange={(e) =>
                    setNoticeChannel(e.target.value as 'in_app' | 'sms' | 'email' | 'whatsapp')
                  }
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                >
                  <option value="in_app">In-App Notification</option>
                  <option value="whatsapp">WhatsApp Log</option>
                  <option value="sms">SMS Log</option>
                  <option value="email">Email Log</option>
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <input
                  required
                  value={noticeBody}
                  onChange={(e) => setNoticeBody(e.target.value)}
                  placeholder="Write announcement message..."
                  className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingNotice}
                  className="min-h-[36px] w-full rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50 whitespace-nowrap"
                >
                  {savingNotice ? t(lang, 'loading') : t(lang, 'save')}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* End Quick Entry */}

      {/* Monthly Consolidated Attendance & Hifz Progress Summary Widget */}
      <section
        id="dash-monthly-consolidated-summary"
        data-testid="dash-monthly-consolidated-widget"
        className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <p className="text-[11px] font-semibold text-amber-700">
              {activeTenant.name} · {monthlyConsolidated.activeDaysLogged} active days logged
            </p>
            <h3 className="font-display text-base font-bold text-[#0B192C]">
              Monthly Consolidated Attendance &amp; Hifz Progress Summary
            </h3>
          </div>
          <div className="no-print flex flex-wrap items-center gap-2">
            <input
              type="month"
              aria-label="Consolidated report month"
              data-testid="dash-monthly-consolidated-picker"
              value={consolidatedMonth}
              onChange={(e) => setConsolidatedMonth(e.target.value || today.slice(0, 7))}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono-tabular text-xs font-semibold text-[#0B192C] outline-none focus:border-[#0B192C]"
            />
            <div
              role="group"
              aria-label="Monthly consolidated view"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold"
            >
              <button
                type="button"
                onClick={() => setConsolidatedView('daily')}
                className={`rounded-md px-2.5 py-1 transition whitespace-nowrap ${
                  consolidatedView === 'daily'
                    ? 'bg-[#0B192C] text-amber-300'
                    : 'text-slate-600 hover:text-[#0B192C]'
                }`}
              >
                Daily Trend
              </button>
              <button
                type="button"
                onClick={() => setConsolidatedView('halaqah')}
                className={`rounded-md px-2.5 py-1 transition whitespace-nowrap ${
                  consolidatedView === 'halaqah'
                    ? 'bg-[#0B192C] text-amber-300'
                    : 'text-slate-600 hover:text-[#0B192C]'
                }`}
              >
                By Halaqah ({monthlyConsolidated.byHalaqah.length})
              </button>
            </div>
            <button
              type="button"
              data-testid="dash-monthly-consolidated-pdf-btn"
              disabled={exportingMonthlyPdf}
              onClick={() => void handleExportMonthlyConsolidatedPdf()}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#0B192C] px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-[#122642] disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exportingMonthlyPdf ? t(lang, 'loading') : 'Export Summary PDF'}</span>
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-semibold text-slate-500">Monthly Attendance Rate</p>
            <p className="mt-1 font-mono-tabular text-xl font-bold text-[#0B192C]">
              {monthlyConsolidated.attendanceRatePct}%
            </p>
            <p className="mt-0.5 font-mono-tabular text-[11px] text-slate-500">
              {monthlyConsolidated.presentCount + monthlyConsolidated.lateCount}/{monthlyConsolidated.attendanceTotal} present/late · {monthlyConsolidated.absentCount} absent
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-semibold text-slate-500">Total Sabaq Pages</p>
            <p className="mt-1 font-mono-tabular text-xl font-bold text-emerald-700">
              {monthlyConsolidated.totalSabaqPages}
            </p>
            <p className="mt-0.5 font-mono-tabular text-[11px] text-slate-500">
              {monthlyConsolidated.hifzLogsCount} Hifz recitations logged
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-semibold text-slate-500">Active Hifz Learners</p>
            <p className="mt-1 font-mono-tabular text-xl font-bold text-[#0B192C]">
              {monthlyConsolidated.uniqueHifzLearners} / {monthlyConsolidated.totalStudents}
            </p>
            <p className="mt-0.5 font-mono-tabular text-[11px] text-slate-500">
              Avg standing: Juz {monthlyConsolidated.averageJuzLevel}/30
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-semibold text-slate-500">Mumtaz Grade Share</p>
            <p className="mt-1 font-mono-tabular text-xl font-bold text-amber-700">
              {monthlyConsolidated.mumtazRatePct}%
            </p>
            <p className="mt-0.5 font-mono-tabular text-[11px] text-slate-500">
              {monthlyConsolidated.mumtazCount} top-grade evaluations
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <p className="text-[11px] font-semibold text-slate-500">Monthly Goals Achieved</p>
            <p className="mt-1 font-mono-tabular text-xl font-bold text-[#0B192C]">
              {monthlyConsolidated.goalsAchieved} / {monthlyConsolidated.goalsTotal}
            </p>
            <p className="mt-0.5 font-mono-tabular text-[11px] text-slate-500">
              {monthlyConsolidated.goalCompletionPct}% target completion
            </p>
          </div>
        </div>

        {monthlyConsolidated.attendanceTotal === 0 && monthlyConsolidated.hifzLogsCount === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-200 py-8 px-4 text-center text-xs text-slate-500">
            <p>
              No student attendance or Hifz recitations recorded for{' '}
              <span className="font-mono-tabular font-semibold text-[#0B192C]">
                {monthlyConsolidated.monthYYYYMM}
              </span>
              .
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="rounded-lg bg-[#0B192C] px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-[#122642]"
              >
                {t(lang, 'nav_attendance')}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('hifz')}
                className="rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                {t(lang, 'nav_hifz')}
              </button>
            </div>
          </div>
        ) : consolidatedView === 'daily' ? (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthlyConsolidated.dailySeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="dayLabel" tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis yAxisId="left" allowDecimals={false} tick={{ fontSize: 10, fill: '#475569' }} />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  unit="%"
                  tick={{ fontSize: 10, fill: '#0B192C' }}
                />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar
                  yAxisId="left"
                  dataKey="sabaqPages"
                  name="Sabaq Pages"
                  fill="#059669"
                  radius={[3, 3, 0, 0]}
                />
                <Bar
                  yAxisId="left"
                  dataKey="present"
                  name={t(lang, 'present')}
                  fill="#0B192C"
                  radius={[3, 3, 0, 0]}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="attendanceRatePct"
                  name="Attendance Rate %"
                  stroke="#F59E0B"
                  strokeWidth={2.25}
                  dot={{ r: 2 }}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold text-[#0B192C]">
                <tr>
                  <th className="px-3 py-2.5">Halaqah</th>
                  <th className="px-3 py-2.5 text-right">Students</th>
                  <th className="px-3 py-2.5 text-right">Attendance Rate</th>
                  <th className="px-3 py-2.5 text-right">Hifz Sessions</th>
                  <th className="px-3 py-2.5 text-right">Sabaq Pages</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyConsolidated.byHalaqah.map((row) => (
                  <tr key={row.halaqahId} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-semibold text-[#0B192C]">{row.halaqahName}</td>
                    <td className="px-3 py-2 text-right font-mono-tabular">{row.studentCount}</td>
                    <td className="px-3 py-2 text-right font-mono-tabular font-semibold text-[#0B192C]">
                      {row.attendanceRatePct}% ({row.attendanceTotal})
                    </td>
                    <td className="px-3 py-2 text-right font-mono-tabular">{row.hifzLogsCount}</td>
                    <td className="px-3 py-2 text-right font-mono-tabular font-bold text-emerald-700">
                      {row.sabaqPages}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Academic Period Attendance Trends & Student Hifz Progress Milestones (Recharts) */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div
          id="dash-academic-attendance-trends"
          className="scroll-mt-24 rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                Real-Time Attendance Trends ({settings.activeAcademicYear})
              </h3>
              <p className="text-xs text-[#4A6355]">
                Daily turnout &amp; live attendance rate ·{' '}
                <span className="font-mono-tabular font-semibold text-[#145A32]">
                  {academicAttendanceTrends.overallAttendanceRate}% avg (
                  {academicAttendanceTrends.totalRecords} logs)
                </span>
              </p>
            </div>
            <div
              role="group"
              aria-label="Attendance trend timeframe"
              className="inline-flex items-center rounded-lg border border-[#D6E3DA] bg-[#F3F7F4] p-0.5 text-[11px] font-bold"
            >
              {(
                [
                  { id: '14d', label: '14D' },
                  { id: '30d', label: '30D' },
                  { id: 'academic_period', label: 'Period' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAttPeriodWindow(opt.id)}
                  className={`rounded-md px-2.5 py-1 transition whitespace-nowrap ${
                    attPeriodWindow === opt.id
                      ? 'bg-[#145A32] text-white'
                      : 'text-[#334E3F] hover:text-[#0B3D2E]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] px-2 py-1.5">
              <p className="text-[10px] font-semibold text-[#4A6355]">Present</p>
              <p className="font-mono-tabular text-sm font-bold text-[#145A32]">
                {academicAttendanceTrends.totalPresent}
              </p>
            </div>
            <div className="rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] px-2 py-1.5">
              <p className="text-[10px] font-semibold text-[#4A6355]">Late</p>
              <p className="font-mono-tabular text-sm font-bold text-[#0F766E]">
                {academicAttendanceTrends.totalLate}
              </p>
            </div>
            <div className="rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] px-2 py-1.5">
              <p className="text-[10px] font-semibold text-[#4A6355]">Excused</p>
              <p className="font-mono-tabular text-sm font-bold text-[#9A7422]">
                {academicAttendanceTrends.totalExcused}
              </p>
            </div>
            <div className="rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] px-2 py-1.5">
              <p className="text-[10px] font-semibold text-[#4A6355]">Absent</p>
              <p className="font-mono-tabular text-sm font-bold text-[#B45309]">
                {academicAttendanceTrends.totalAbsent}
              </p>
            </div>
          </div>

          {academicAttendanceTrends.totalRecords === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[#D6E3DA] p-4 text-center text-xs text-[#4A6355]">
              <p>No student attendance entries logged in this timeframe yet.</p>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="rounded-lg bg-[#145A32] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                {t(lang, 'nav_attendance')}
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={academicAttendanceTrends.series}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE8" />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#334E3F' }} minTickGap={16} />
                  <YAxis
                    yAxisId="counts"
                    allowDecimals={false}
                    tick={{ fontSize: 10, fill: '#334E3F' }}
                  />
                  <YAxis
                    yAxisId="rate"
                    orientation="right"
                    domain={[0, 100]}
                    unit="%"
                    tick={{ fontSize: 10, fill: '#0B3D2E' }}
                  />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    yAxisId="counts"
                    dataKey="present"
                    name={t(lang, 'present')}
                    stackId="periodAtt"
                    fill="#059669"
                  />
                  <Bar
                    yAxisId="counts"
                    dataKey="late"
                    name="Late"
                    stackId="periodAtt"
                    fill="#0D9488"
                  />
                  <Bar
                    yAxisId="counts"
                    dataKey="excused"
                    name={t(lang, 'excused')}
                    stackId="periodAtt"
                    fill="#FBBF24"
                  />
                  <Bar
                    yAxisId="counts"
                    dataKey="absent"
                    name={t(lang, 'absent')}
                    stackId="periodAtt"
                    fill="#D97706"
                    radius={[3, 3, 0, 0]}
                  />
                  <Line
                    yAxisId="rate"
                    type="monotone"
                    dataKey="attendanceRatePlot"
                    name="Attendance Rate %"
                    stroke="#0B192C"
                    strokeWidth={2.25}
                    dot={{ r: 2.5 }}
                    connectNulls
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div
          id="dash-hifz-milestones"
          className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B192C]">
                Student Hifz Progress Milestones ({hifzMilestones.academicYear})
              </h3>
              <p className="text-xs text-slate-500">
                Juz mastery cohorts &amp; achieved goals ·{' '}
                <span className="font-mono-tabular font-semibold text-emerald-700">
                  {hifzMilestones.totalPeriodSabaqPages} pages logged
                </span>
              </p>
            </div>
            <div
              role="group"
              aria-label="Hifz milestone chart view"
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold"
            >
              <button
                type="button"
                onClick={() => setMilestoneChartView('juz_buckets')}
                className={`rounded-md px-2.5 py-1 transition whitespace-nowrap ${
                  milestoneChartView === 'juz_buckets'
                    ? 'bg-[#0B192C] text-amber-300'
                    : 'text-slate-600 hover:text-[#0B192C]'
                }`}
              >
                Juz Cohorts
              </button>
              <button
                type="button"
                onClick={() => setMilestoneChartView('track_averages')}
                className={`rounded-md px-2.5 py-1 transition whitespace-nowrap ${
                  milestoneChartView === 'track_averages'
                    ? 'bg-[#0B192C] text-amber-300'
                    : 'text-slate-600 hover:text-[#0B192C]'
                }`}
              >
                By Track
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
              <p className="text-[10px] font-semibold text-slate-500">Avg Juz Level</p>
              <p className="font-mono-tabular text-sm font-bold text-[#0B192C]">
                {hifzMilestones.averageJuzLevel} / 30
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
              <p className="text-[10px] font-semibold text-slate-500">30-Juz Haafiz</p>
              <p className="font-mono-tabular text-sm font-bold text-emerald-700">
                {hifzMilestones.haafizCount}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
              <p className="text-[10px] font-semibold text-slate-500">Goals Achieved</p>
              <p className="font-mono-tabular text-sm font-bold text-amber-700">
                {hifzMilestones.achievedGoalsCount} ({hifzMilestones.goalCompletionRate}%)
              </p>
            </div>
          </div>

          {hifzMilestones.totalMonitoredStudents === 0 ? (
            <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
              <p>Enroll students or log Hifz sessions to visualize Juz milestones.</p>
              <button
                type="button"
                onClick={() => onNavigate('hifz')}
                className="rounded-lg bg-[#0B192C] px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-[#122642]"
              >
                {t(lang, 'nav_hifz')}
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {milestoneChartView === 'juz_buckets' ? (
                  <BarChart data={hifzMilestones.juzBuckets}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#475569' }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      dataKey="studentsCount"
                      name="Students"
                      fill="#0B192C"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="achievedGoalsCount"
                      name="Achieved Goals"
                      fill="#F59E0B"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                ) : (
                  <BarChart data={hifzMilestones.trackMilestones}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#475569' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#475569' }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar
                      dataKey="studentsCount"
                      name="Students"
                      fill="#0B192C"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="avgJuz"
                      name="Avg Juz"
                      fill="#F59E0B"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                )}
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Weekly Trends Charts Section (Recharts) */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div id="dash-attendance-summary" className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B192C]">
                {t(lang, 'weeklyAttendanceTrendTitle')}
              </h3>
              <p className="text-xs text-slate-500">
                {t(lang, 'weeklyAttendanceTrendSub')} ·{' '}
                <span className="font-mono-tabular font-semibold text-emerald-700">
                  {t(lang, 'weeklyAvgLabel')}: {weeklyTrends.weeklyAttendanceAvg}%
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="text-xs font-semibold text-[#0B192C] hover:underline whitespace-nowrap"
            >
              {t(lang, 'nav_attendance')} →
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyTrends.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar
                  dataKey="present"
                  name={t(lang, 'present')}
                  stackId="att"
                  fill="#059669"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="excused"
                  name={t(lang, 'excused')}
                  stackId="att"
                  fill="#FBBF24"
                  radius={[0, 0, 0, 0]}
                />
                <Bar
                  dataKey="absent"
                  name={t(lang, 'absent')}
                  stackId="att"
                  fill="#D97706"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div id="dash-academic-perf" className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B192C]">
                {t(lang, 'weeklyHifzTrendTitle')}
              </h3>
              <p className="text-xs text-slate-500">
                {t(lang, 'weeklyHifzTrendSub')} ·{' '}
                <span className="font-mono-tabular font-semibold text-emerald-700">
                  {weeklyTrends.totalWeeklyHifzLogs} {t(lang, 'nav_hifz')} ·{' '}
                  {weeklyTrends.totalWeeklyPages} {t(lang, 'weeklyPagesLabel')}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('hifz')}
              className="text-xs font-semibold text-[#0B192C] hover:underline whitespace-nowrap"
            >
              {t(lang, 'nav_hifz')} →
            </button>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weeklyTrends.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Area
                  type="monotone"
                  dataKey="hifzLogs"
                  name={t(lang, 'nav_hifz')}
                  stroke="#0B192C"
                  fill="#0B192C"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="sabaqPages"
                  name={t(lang, 'weeklyPagesLabel')}
                  stroke="#F59E0B"
                  fill="#F59E0B"
                  fillOpacity={0.22}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Financial Donation Distribution Charts Section (Recharts) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B192C]">
                {t(lang, 'donationDistributionTitle')}
              </h3>
              <p className="text-xs text-slate-500">
                Cash / Bank / Mobile ·{' '}
                <span className="font-mono-tabular font-semibold text-emerald-700">
                  {formatETB(donationDistribution.totalReceivedETB, lang)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('donations')}
              className="no-print text-xs font-semibold text-[#0B192C] hover:underline whitespace-nowrap"
            >
              {t(lang, 'nav_donations')} →
            </button>
          </div>
          {donationDistribution.byMethod.length === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-500">
              {t(lang, 'noRecords')}
            </div>
          ) : (
            <div className="grid items-center gap-4 sm:grid-cols-2">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donationDistribution.byMethod}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={42}
                      outerRadius={72}
                      paddingAngle={3}
                    >
                      {donationDistribution.byMethod.map((entry, idx) => {
                        const colors = ['#059669', '#F59E0B', '#0B192C'];
                        return <Cell key={entry.name} fill={colors[idx % colors.length]} />;
                      })}
                    </Pie>
                    <Tooltip
                      formatter={(value) => formatETB(Number(value) || 0, lang)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2.5 text-xs">
                {donationDistribution.byMethod.map((entry, idx) => {
                  const colors = ['#145A32', '#C49A45', '#0B3D2E'];
                  return (
                    <div
                      key={entry.name}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] px-3 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-sm"
                          style={{ backgroundColor: colors[idx % colors.length] }}
                        />
                        <span className="truncate font-semibold text-[#0B3D2E]">{entry.name}</span>
                      </div>
                      <span className="font-mono-tabular font-bold text-[#145A32] shrink-0">
                        {formatETB(entry.value, lang)}
                      </span>
                    </div>
                  );
                })}
                <div className="flex items-center justify-between rounded-lg border border-[#C49A45]/40 bg-[#FBF8EE] px-3 py-2 text-[11px] font-semibold text-[#7A5915]">
                  <span>{t(lang, 'kpiPledges')}</span>
                  <span className="font-mono-tabular">
                    {formatETB(donationDistribution.totalPledgedETB, lang)}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                Campaign Received vs. Pledged (ETB)
              </h3>
              <p className="text-xs text-[#4A6355]">
                Received endowments vs. pending community pledges
              </p>
            </div>
            <HandHeart className="h-4 w-4 text-[#C49A45]" />
          </div>
          {donationDistribution.byCampaign.length === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-[#D6E3DA] text-xs text-[#4A6355]">
              {t(lang, 'noRecords')}
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={donationDistribution.byCampaign}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE8" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#334E3F' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#334E3F' }} />
                  <Tooltip
                    formatter={(value) => formatETB(Number(value) || 0, lang)}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="receivedETB"
                    name="Received (ETB)"
                    fill="#145A32"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="pledgedETB"
                    name="Pledged (ETB)"
                    fill="#C49A45"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                Halaqah Enrollment & Hifz Log Activity
              </h3>
              <p className="text-xs text-[#4A6355]">Live Firestore counts per study circle</p>
            </div>
            <BookOpen className="h-4 w-4 text-[#145A32]" />
          </div>
          {halaqahChartData.length === 0 ? (
            <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-[#D6E3DA] text-xs text-[#4A6355]">
              {t(lang, 'noRecords')}
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={halaqahChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE8" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#334E3F' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#334E3F' }} />
                  <Tooltip />
                  <Bar dataKey="students" name="Students" fill="#145A32" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="hifzEntries" name="Hifz Logs" fill="#C49A45" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                {t(lang, 'track')} Breakdown
              </h3>
              <p className="text-xs text-[#4A6355]">Active student enrollment distribution</p>
            </div>
            <Award className="h-4 w-4 text-[#C49A45]" />
          </div>
          <div className="space-y-3">
            {trackBreakdown.map((item) => {
              const pct =
                metrics.activeCount > 0 ? Math.round((item.count / metrics.activeCount) * 100) : 0;
              return (
                <div key={item.track}>
                  <div className="mb-1 flex justify-between text-xs font-medium">
                    <span className="text-[#0E2419]">{item.track}</span>
                    <span className="font-mono-tabular text-[#145A32]">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#EAF3ED]">
                    <div
                      className="h-full rounded-full bg-[#145A32]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Inline Editable Student & At-Risk Roster */}
      <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#145A32]" />
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'dashboardRosterTitle')} ({visibleRoster.length})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#4A6355]" />
              <input
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder={t(lang, 'searchPlaceholder')}
                className="w-52 rounded-lg border border-[#D6E3DA] py-1.5 pr-3 pl-8 text-xs outline-none focus:border-[#145A32]"
              />
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-[#F3F7F4] p-1">
              <button
                type="button"
                onClick={() => setRosterFilter('all_active')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                  rosterFilter === 'all_active'
                    ? 'bg-[#145A32] text-white'
                    : 'text-[#334E3F]'
                }`}
              >
                {t(lang, 'dashboardFilterActiveAll')}
              </button>
              <button
                type="button"
                onClick={() => setRosterFilter('at_risk')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                  rosterFilter === 'at_risk'
                    ? 'bg-[#B45309] text-white'
                    : 'text-[#334E3F]'
                }`}
              >
                {t(lang, 'dashboardFilterAtRisk')} ({metrics.atRisk.length})
              </button>
            </div>
          </div>
        </div>

        {visibleRoster.length === 0 ? (
          <p className="py-4 text-xs text-[#4A6355]">{t(lang, 'noRecords')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#D6E3DA] text-[#4A6355]">
                <tr>
                  <th className="py-2 pr-3 font-semibold">{t(lang, 'studentCode')}</th>
                  <th className="py-2 pr-3 font-semibold">{t(lang, 'fullName')}</th>
                  <th className="py-2 pr-3 font-semibold">{t(lang, 'halaqah')}</th>
                  <th className="py-2 pr-3 font-semibold">{t(lang, 'currentSurah')}</th>
                  <th className="py-2 pr-3 text-right font-semibold">{t(lang, 'juzLevel')}</th>
                  <th className="py-2 pr-3 font-semibold">{t(lang, 'expectedCompletionDate')}</th>
                  {canMarkAttendance && (
                    <th className="py-2 pr-3 font-semibold">{today}</th>
                  )}
                  {canEditRosterAcademic && (
                    <th className="py-2 text-right font-semibold">{t(lang, 'edit')}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAF3ED]">
                {visibleRoster.slice(0, 15).map((s) => {
                  const isEditing = editingStudentId === s.id;
                  const todayRec = attendance.find(
                    (a) =>
                      a.recordType === 'student' &&
                      a.targetId === s.id &&
                      a.date === today
                  );
                  return (
                    <tr key={s.id} className="hover:bg-[#F9FBF9]">
                      <td className="py-2.5 pr-3 font-mono-tabular font-semibold text-[#145A32]">
                        {s.code}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-[#0E2419]">
                        {isEditing && canEditFullStudent ? (
                          <input
                            value={editDraft.fullName}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, fullName: e.target.value }))
                            }
                            className="w-40 rounded border border-[#145A32] px-2 py-1 text-xs"
                          />
                        ) : (
                          s.fullName
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-[#4A6355]">
                        {isEditing && canEditFullStudent ? (
                          <select
                            value={editDraft.halaqahId}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, halaqahId: e.target.value }))
                            }
                            className="w-36 rounded border border-[#145A32] px-2 py-1 text-xs"
                          >
                            <option value="">Unassigned</option>
                            {halaqahs.map((h) => (
                              <option key={h.id} value={h.id}>
                                {h.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          s.halaqahGroup || '—'
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-[#4A6355]">
                        {isEditing ? (
                          <select
                            value={editDraft.currentSurah}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, currentSurah: e.target.value }))
                            }
                            className="w-40 rounded border border-[#145A32] px-2 py-1 text-xs"
                          >
                            {!OFFICIAL_SAGANTAA_BARNOOTAA.includes(editDraft.currentSurah) &&
                              editDraft.currentSurah && (
                                <option value={editDraft.currentSurah}>{editDraft.currentSurah}</option>
                              )}
                            {OFFICIAL_SAGANTAA_BARNOOTAA.map((prog) => (
                              <option key={prog} value={prog}>
                                {prog}
                              </option>
                            ))}
                          </select>
                        ) : (
                          s.program || s.sagantaaBarnootaa?.join(', ') || s.currentSurah
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono-tabular">
                        {isEditing ? (
                          <input
                            type="number"
                            min={0}
                            max={30}
                            value={editDraft.juzLevel}
                            onChange={(e) =>
                              setEditDraft((prev) => ({ ...prev, juzLevel: e.target.value }))
                            }
                            className="w-16 rounded border border-[#145A32] px-2 py-1 text-right font-mono-tabular text-xs"
                          />
                        ) : (
                          `${s.juzLevel}/30`
                        )}
                      </td>
                      <td className="py-2.5 pr-3 font-mono-tabular text-[#4A6355]">
                        {isEditing ? (
                          <input
                            type="date"
                            value={editDraft.expectedCompletionDate}
                            onChange={(e) =>
                              setEditDraft((prev) => ({
                                ...prev,
                                expectedCompletionDate: e.target.value,
                              }))
                            }
                            className="rounded border border-[#145A32] px-2 py-1 font-mono-tabular text-xs"
                          />
                        ) : (
                          s.expectedCompletionDate || '—'
                        )}
                      </td>
                      {canMarkAttendance && (
                        <td className="py-2.5 pr-3">
                          <div className="flex items-center gap-1">
                            {(['Present', 'Absent', 'Late', 'Left Early'] as AttendanceStatus[]).map(
                              (st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => void handleInlineQuickAttendance(s, st)}
                                  className={`rounded border px-2 py-0.5 text-[10px] font-semibold transition whitespace-nowrap ${
                                    todayRec?.status === st
                                      ? st === 'Absent'
                                        ? 'border-[#B45309] bg-[#B45309] text-white'
                                        : 'border-[#145A32] bg-[#145A32] text-white'
                                      : 'border-[#D6E3DA] bg-[#F9FBF9] text-[#334E3F] hover:border-[#145A32]'
                                  }`}
                                >
                                  {st}
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      )}
                      {canEditRosterAcademic && (
                        <td className="py-2.5 text-right">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={savingEditRow}
                                onClick={() => void handleSaveInlineStudent(s)}
                                className="inline-flex items-center gap-1 rounded bg-[#145A32] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50"
                              >
                                <Check className="h-3 w-3" />
                                <span>{t(lang, 'save')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingStudentId(null)}
                                className="inline-flex items-center gap-1 rounded border border-[#D6E3DA] bg-white px-2 py-1 text-[11px] font-semibold text-[#4A6355]"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startInlineEdit(s)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-2.5 py-1 text-[11px] font-semibold text-[#0B3D2E] hover:border-[#145A32]"
                            >
                              <Edit3 className="h-3 w-3 text-[#145A32]" />
                              <span>{t(lang, 'edit')}</span>
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* AI Predictive Early-Warning Flags Panel */}
      <div
        id="dash-early-warning"
        data-testid="dash-early-warning-panel"
        className="no-print scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B192C]">
                AI Predictive Early-Warning Flags ({earlyWarningFlags.length})
              </h3>
              <p className="text-xs text-slate-500">
                Flags learners with attendance drops, consecutive absences, or repeated Hifz Needs Revision entries ({activeTenant.name}).
              </p>
            </div>
          </div>
          {['super_admin', 'director', 'registrar', 'muallim', 'examiner', 'auditor'].includes(
            user.role
          ) && (
            <button
              type="button"
              disabled={aiBriefLoading}
              onClick={() => void handleGenerateCohortBrief()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B192C] px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{aiBriefLoading ? 'Synthesizing...' : 'AI Cohort Intervention Brief'}</span>
            </button>
          )}
        </div>

        {aiBriefError && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
            {aiBriefError}
          </div>
        )}

        {aiBriefText && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-[#0B192C] whitespace-pre-line">
            <p className="font-bold text-emerald-800 mb-1">Anonymized AI Retention Plan</p>
            {aiBriefText}
          </div>
        )}

        {earlyWarningFlags.length === 0 ? (
          <p className="text-xs text-slate-500">
            No students currently meet early-warning thresholds for attendance or Hifz revision flags.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 text-xs">
            {earlyWarningFlags.slice(0, 6).map((item) => (
              <div
                key={item.studentId}
                className={`rounded-xl border p-3.5 space-y-1.5 ${
                  item.riskLevel === 'high'
                    ? 'border-red-300 bg-red-50/60'
                    : 'border-amber-300 bg-amber-50/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tabular font-bold text-[#0B192C]">
                    {item.studentCode} · {item.studentName}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                      item.riskLevel === 'high'
                        ? 'border-red-300 bg-red-100 text-red-800'
                        : 'border-amber-300 bg-amber-100 text-amber-900'
                    }`}
                  >
                    {item.riskLevel} ({item.riskScore})
                  </span>
                </div>
                <p className="font-mono-tabular text-[11px] text-slate-600">
                  Att: {item.attendanceRate}% · Absences: {item.absenceCount} · Needs Revision: {item.revisionFlagsCount}
                </p>
                <p className="text-[11px] text-slate-700">{item.reasons.join(' • ')}</p>
                <p className="text-[11px] font-semibold text-[#0B192C]">
                  Action: {item.recommendedAction}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Read-Only Recent Activities & Alerts Stream */}
      <div className="no-print grid gap-6 lg:grid-cols-2">
        <div
          id="dash-recent-activities"
          className={`scroll-mt-24 rounded-xl border bg-white p-5 space-y-3 ${
            navFocus?.anchorId === 'dash-recent-activities'
              ? 'border-[#C49A45] ring-2 ring-[#C49A45]/30'
              : 'border-[#D6E3DA]'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#EAF3ED] pb-2.5">
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'recentActivitiesTitle')}
            </h3>
            <span className="font-mono-tabular text-[11px] font-semibold text-[#145A32]">
              {hifzLogs.length} Hifz · {attendance.length} Att · {payments.length} Pay
            </span>
          </div>
          <div className="divide-y divide-[#EAF3ED] text-xs">
            {[
              ...hifzLogs.slice(0, 4).map((l) => ({
                id: `h-${l.id}`,
                date: l.date,
                title: `${l.studentName} · ${l.currentSurah} (${l.sabaqRange})`,
                meta: `Hifz (${l.grade})`,
              })),
              ...payments.slice(0, 3).map((p) => ({
                id: `p-${p.id}`,
                date: p.transactionDate || today,
                title: `${p.studentName} · ${p.receiptNo}`,
                meta: formatETB(p.amountETB, lang),
              })),
              ...attendance.slice(0, 3).map((a) => ({
                id: `a-${a.id}`,
                date: a.date,
                title: `${a.targetName} (${a.session})`,
                meta: a.status,
              })),
            ]
              .slice(0, 6)
              .map((act) => (
                <div key={act.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#0B3D2E]">{act.title}</p>
                    <p className="font-mono-tabular text-[11px] text-[#4A6355]">{act.date}</p>
                  </div>
                  <span className="shrink-0 font-mono-tabular text-[11px] font-bold text-[#145A32]">
                    {act.meta}
                  </span>
                </div>
              ))}
            {hifzLogs.length === 0 && payments.length === 0 && attendance.length === 0 && (
              <p className="py-3 text-[#4A6355]">{t(lang, 'noRecords')}</p>
            )}
          </div>
        </div>

        <div
          id="dash-alerts"
          className={`scroll-mt-24 rounded-xl border bg-white p-5 space-y-3 ${
            navFocus?.anchorId === 'dash-alerts'
              ? 'border-[#C49A45] ring-2 ring-[#C49A45]/30'
              : 'border-[#D6E3DA]'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#EAF3ED] pb-2.5">
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'alertsNotificationsTitle')}
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('notifications')}
              className="text-xs font-semibold text-[#145A32] hover:underline"
            >
              {t(lang, 'nav_notifications')} →
            </button>
          </div>
          <div className="divide-y divide-[#EAF3ED] text-xs">
            {consecutiveAlerts.slice(0, 3).map((al) => (
              <div key={al.alertKey} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="truncate font-bold text-[#B45309]">{al.studentName}</p>
                  <p className="font-mono-tabular text-[11px] text-[#78350F]">
                    {al.consecutiveDays}d absent ({al.dates[0]} → {al.dates[al.dates.length - 1]})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('attendance')}
                  className="shrink-0 rounded border border-[#C49A45] bg-[#FFFBEB] px-2 py-1 text-[11px] font-bold text-[#78350F]"
                >
                  {t(lang, 'reviewAttendance')}
                </button>
              </div>
            ))}
            {notifications.slice(0, 4).map((nt) => (
              <div key={nt.id} className="py-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate font-semibold text-[#0B3D2E]">{nt.title}</p>
                  <span className="font-mono-tabular text-[10px] uppercase text-[#145A32]">
                    {nt.channel}
                  </span>
                </div>
                <p className="truncate text-[11px] text-[#4A6355]">{nt.message}</p>
              </div>
            ))}
            {consecutiveAlerts.length === 0 && notifications.length === 0 && (
              <p className="py-3 text-[#4A6355]">{t(lang, 'noRecords')}</p>
            )}
          </div>
        </div>
      </div>

      <PrintSchoolFooter lang={lang} />
    </div>
  );
};
