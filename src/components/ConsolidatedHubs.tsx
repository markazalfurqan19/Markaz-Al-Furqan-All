import React, { useEffect, useMemo, useState } from 'react';
import {
  AttendanceModule,
  HalaqahsModule,
  HifzModule,
  StudentsModule,
} from './AcademicModules.tsx';
import { AssetsModule } from './AssetsModule.tsx';
import {
  AdmissionsModule,
  DonationsModule,
  FinanceModule,
  IntegrationsHubModule,
  SponsorshipModule,
} from './FinanceAndCareModules.tsx';
import { GeneralProfileModule } from './GeneralProfileModule.tsx';
import {
  LibraryModule,
  NotificationsModule,
  ReportsAndAiModule,
  StaffModule,
} from './OperationsAndGovernanceModules.tsx';
import { WorkspaceHubModule } from './WorkspaceHubModule.tsx';
import type { BrowserPushPermission } from '../lib/attendanceMonitorService.ts';
import type { TenantConfig } from '../lib/tenantScoping.ts';
import { t } from '../shared/i18n.ts';
import type { NavFocusState } from '../shared/navigationSchema.ts';
import type {
  AdmissionApplication,
  AssetItem,
  AttendanceRecord,
  AttendanceSessionRecord,
  Book,
  BookLoan,
  BranchDepartment,
  Campaign,
  CourseMaterial,
  Donation,
  ExamRecord,
  FeePlan,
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
  UserProfile,
  WebhookEndpointConfig,
} from '../shared/types.ts';

function SubTabBar({
  tabs,
  active,
  onChange,
}: {
  tabs: Array<{ id: string; label: string }>;
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div className="no-print flex items-center gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white p-3 shadow-xs sm:flex-wrap sm:overflow-visible">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => onChange(tab.id)}
          className={`min-h-[46px] sm:min-h-[40px] shrink-0 rounded-xl px-4 py-2.5 sm:py-2 text-sm sm:text-xs font-bold transition whitespace-nowrap ${
            active === tab.id
              ? 'bg-[#0B192C] text-amber-400 shadow-xs'
              : 'bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/* 1. ACADEMICS & STUDENTS HUB (Students, Halaqahs, Hifz, Attendance, Staff) */
export const AcademicsHubModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  halaqahs: Halaqah[];
  branches?: BranchDepartment[];
  subjects?: SubjectCourse[];
  hifzLogs: HifzLog[];
  hifzGoals: HifzGoal[];
  attendance: AttendanceRecord[];
  attendanceSessions: AttendanceSessionRecord[];
  exams: ExamRecord[];
  invoices: Invoice[];
  payments: Payment[];
  staff: StaffMember[];
  teacherEvaluations?: TeacherEvaluation[];
  studentDocuments: StudentDocument[];
  settings: InstitutionSettings;
  initialTab?: string;
  onSubTabChange?: (tabId: string, tabLabel?: string) => void;
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  user,
  students,
  halaqahs,
  branches = [],
  subjects = [],
  hifzLogs,
  hifzGoals,
  attendance,
  attendanceSessions,
  exams,
  invoices,
  payments,
  staff,
  teacherEvaluations = [],
  studentDocuments,
  settings,
  initialTab,
  onSubTabChange,
  navFocus,
}) => {
  const tabs = useMemo(() => {
    const out: Array<{ id: string; label: string }> = [
      { id: 'students', label: t(lang, 'nav_students') },
    ];
    if (['super_admin', 'director', 'registrar', 'muallim', 'auditor'].includes(user.role)) {
      out.push({ id: 'halaqahs', label: t(lang, 'nav_halaqahs') });
    }
    if (['super_admin', 'director', 'muallim', 'examiner', 'auditor'].includes(user.role)) {
      out.push({ id: 'hifz', label: t(lang, 'nav_hifz') });
    }
    if (['super_admin', 'director', 'registrar', 'muallim', 'auditor'].includes(user.role)) {
      out.push({ id: 'attendance', label: t(lang, 'nav_attendance') });
    }
    if (['super_admin', 'director', 'registrar', 'auditor'].includes(user.role)) {
      out.push({ id: 'staff', label: t(lang, 'nav_staff') });
    }
    return out;
  }, [lang, user.role]);

  const [subTab, setSubTab] = useState<string>(() =>
    initialTab && tabs.some((tb) => tb.id === initialTab) ? initialTab : tabs[0]?.id || 'students'
  );

  useEffect(() => {
    if (initialTab && tabs.some((tb) => tb.id === initialTab)) {
      setSubTab(initialTab);
    } else if (!tabs.some((tb) => tb.id === subTab)) {
      setSubTab(tabs[0]?.id || 'students');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTab, tabs, navFocus?.nonce]);

  return (
    <div className="space-y-5">
      <SubTabBar
        tabs={tabs}
        active={subTab}
        onChange={(nextId) => {
          setSubTab(nextId);
          const found = tabs.find((tb) => tb.id === nextId);
          onSubTabChange?.(nextId, found?.label);
        }}
      />
      {subTab === 'students' && (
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
          navFocus={navFocus}
        />
      )}
      {subTab === 'halaqahs' && (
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
      {subTab === 'hifz' && (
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
      {subTab === 'attendance' && (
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
      {subTab === 'staff' && (
        <StaffModule
          lang={lang}
          user={user}
          staff={staff}
          halaqahs={halaqahs}
          branches={branches}
          attendance={attendance}
          teacherEvaluations={teacherEvaluations}
          navFocus={navFocus}
        />
      )}
    </div>
  );
};

/* 2. FINANCE, SPONSORSHIP & DONATIONS HUB */
export const FinanceCareHubModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  halaqahs?: Halaqah[];
  feePlans: FeePlan[];
  invoices: Invoice[];
  payments: Payment[];
  sponsors: Sponsor[];
  campaigns: Campaign[];
  pledges: Pledge[];
  donations: Donation[];
  activeTenant?: TenantConfig;
  webhookConfigs?: WebhookEndpointConfig[];
  initialTab?: string;
  onSubTabChange?: (tabId: string, tabLabel?: string) => void;
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  user,
  students,
  halaqahs = [],
  feePlans,
  invoices,
  payments,
  sponsors,
  campaigns,
  pledges,
  donations,
  activeTenant,
  webhookConfigs = [],
  initialTab,
  onSubTabChange,
  navFocus,
}) => {
  const tabs = useMemo(() => {
    const out: Array<{ id: string; label: string }> = [];
    if (['super_admin', 'director', 'accountant', 'auditor'].includes(user.role)) {
      out.push({ id: 'finance', label: t(lang, 'nav_finance') });
    }
    if (['super_admin', 'director', 'accountant', 'sponsorship_officer', 'auditor'].includes(user.role)) {
      out.push({ id: 'sponsorship', label: t(lang, 'nav_sponsorship') });
      out.push({ id: 'donations', label: t(lang, 'nav_donations') });
    }
    if (['super_admin', 'director', 'accountant', 'registrar', 'auditor'].includes(user.role)) {
      out.push({ id: 'integrations', label: 'WhatsApp & Webhooks' });
    }
    return out;
  }, [lang, user.role]);

  const [subTab, setSubTab] = useState<string>(() =>
    initialTab && tabs.some((tb) => tb.id === initialTab) ? initialTab : tabs[0]?.id || 'finance'
  );

  useEffect(() => {
    if (initialTab && tabs.some((tb) => tb.id === initialTab)) {
      setSubTab(initialTab);
    } else if (!tabs.some((tb) => tb.id === subTab)) {
      setSubTab(tabs[0]?.id || 'sponsorship');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTab, tabs, navFocus?.nonce]);

  return (
    <div className="space-y-5">
      <SubTabBar
        tabs={tabs}
        active={subTab}
        onChange={(nextId) => {
          setSubTab(nextId);
          const found = tabs.find((tb) => tb.id === nextId);
          onSubTabChange?.(nextId, found?.label);
        }}
      />
      {subTab === 'finance' && (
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
      {subTab === 'sponsorship' && (
        <SponsorshipModule
          lang={lang}
          user={user}
          students={students}
          sponsors={sponsors}
          donations={donations}
          pledges={pledges}
          campaigns={campaigns}
          navFocus={navFocus}
        />
      )}
      {subTab === 'donations' && (
        <DonationsModule
          lang={lang}
          user={user}
          campaigns={campaigns}
          pledges={pledges}
          donations={donations}
          navFocus={navFocus}
        />
      )}
      {subTab === 'integrations' && (
        <IntegrationsHubModule
          lang={lang}
          user={user}
          activeTenant={activeTenant}
          students={students}
          halaqahs={halaqahs}
          webhookConfigs={webhookConfigs}
        />
      )}
    </div>
  );
};

/* 3. CAMPUS OPS HUB (Admissions, Library, Assets) */
export const CampusOpsHubModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  admissions: AdmissionApplication[];
  halaqahs: Halaqah[];
  books: Book[];
  bookLoans: BookLoan[];
  students: Student[];
  assets: AssetItem[];
  initialTab?: string;
}> = ({
  lang,
  user,
  admissions,
  halaqahs,
  books,
  bookLoans,
  students,
  assets,
  initialTab,
}) => {
  const tabs = useMemo(() => {
    const out: Array<{ id: string; label: string }> = [];
    if (['super_admin', 'director', 'registrar', 'auditor'].includes(user.role)) {
      out.push({ id: 'admissions', label: t(lang, 'nav_admissions') });
    }
    if (['super_admin', 'director', 'librarian', 'auditor'].includes(user.role)) {
      out.push({ id: 'library', label: t(lang, 'nav_library') });
    }
    if (
      ['super_admin', 'director', 'registrar', 'accountant', 'librarian', 'auditor'].includes(
        user.role
      )
    ) {
      out.push({ id: 'assets', label: t(lang, 'nav_assets') });
    }
    return out;
  }, [lang, user.role]);

  const [subTab, setSubTab] = useState<string>(() =>
    initialTab && tabs.some((tb) => tb.id === initialTab)
      ? initialTab
      : tabs[0]?.id || 'admissions'
  );

  useEffect(() => {
    if (initialTab && tabs.some((tb) => tb.id === initialTab)) {
      setSubTab(initialTab);
    } else if (!tabs.some((tb) => tb.id === subTab)) {
      setSubTab(tabs[0]?.id || 'assets');
    }
  }, [initialTab, tabs, subTab]);

  return (
    <div className="space-y-5">
      <SubTabBar tabs={tabs} active={subTab} onChange={setSubTab} />
      {subTab === 'admissions' && (
        <AdmissionsModule
          lang={lang}
          user={user}
          admissions={admissions}
          halaqahs={halaqahs}
        />
      )}
      {subTab === 'library' && (
        <LibraryModule
          lang={lang}
          user={user}
          books={books}
          bookLoans={bookLoans}
          students={students}
        />
      )}
      {subTab === 'assets' && <AssetsModule lang={lang} user={user} assets={assets} />}
    </div>
  );
};

/* 4. REPORTS, PORTAL & WORKSPACE HUB (Reports & AI, General Profile & Courses, Notifications, Google Workspace) */
export const ReportsCommHubModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  halaqahs: Halaqah[];
  attendance: AttendanceRecord[];
  hifzLogs: HifzLog[];
  payments: Payment[];
  sponsors: Sponsor[];
  exams: ExamRecord[];
  invoices: Invoice[];
  settings: InstitutionSettings;
  generalProfile: GeneralProfileData;
  portalPhotos: PortalPhoto[];
  courseMaterials: CourseMaterial[];
  notifications: NotificationRecord[];
  pushPermission: BrowserPushPermission;
  onEnablePush: () => void;
  initialTab?: string;
}> = ({
  lang,
  user,
  students,
  halaqahs,
  attendance,
  hifzLogs,
  payments,
  sponsors,
  exams,
  invoices,
  settings,
  generalProfile,
  portalPhotos,
  courseMaterials,
  notifications,
  pushPermission,
  onEnablePush,
  initialTab,
}) => {
  const tabs = useMemo(() => {
    const out: Array<{ id: string; label: string }> = [];
    if (
      [
        'super_admin',
        'director',
        'registrar',
        'examiner',
        'accountant',
        'sponsorship_officer',
        'auditor',
      ].includes(user.role)
    ) {
      out.push({ id: 'reports_ai', label: t(lang, 'nav_reports_ai') });
    }
    out.push({ id: 'public_portal', label: t(lang, 'nav_public_portal') });
    if (user.role !== 'accountant' && user.role !== 'sponsorship_officer') {
      out.push({ id: 'notifications', label: t(lang, 'nav_notifications') });
    }
    if (
      [
        'super_admin',
        'director',
        'registrar',
        'muallim',
        'examiner',
        'accountant',
        'sponsorship_officer',
        'librarian',
      ].includes(user.role)
    ) {
      out.push({ id: 'workspace', label: t(lang, 'nav_workspace') });
    }
    return out;
  }, [lang, user.role]);

  const [subTab, setSubTab] = useState<string>(() =>
    initialTab && tabs.some((tb) => tb.id === initialTab)
      ? initialTab
      : tabs[0]?.id || 'public_portal'
  );

  useEffect(() => {
    if (initialTab && tabs.some((tb) => tb.id === initialTab)) {
      setSubTab(initialTab);
    } else if (!tabs.some((tb) => tb.id === subTab)) {
      setSubTab(tabs[0]?.id || 'public_portal');
    }
  }, [initialTab, tabs, subTab]);

  return (
    <div className="space-y-5">
      <SubTabBar tabs={tabs} active={subTab} onChange={setSubTab} />
      {subTab === 'reports_ai' && (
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
        />
      )}
      {subTab === 'public_portal' && (
        <GeneralProfileModule
          lang={lang}
          user={user}
          generalProfile={generalProfile}
          portalPhotos={portalPhotos}
          courseMaterials={courseMaterials}
        />
      )}
      {subTab === 'notifications' && (
        <NotificationsModule
          lang={lang}
          user={user}
          notifications={notifications}
          pushPermission={pushPermission}
          onEnablePush={onEnablePush}
        />
      )}
      {subTab === 'workspace' && (
        <WorkspaceHubModule
          lang={lang}
          user={user}
          students={students}
          attendance={attendance}
          hifzLogs={hifzLogs}
          payments={payments}
        />
      )}
    </div>
  );
};
