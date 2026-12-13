import React, { Component, ErrorInfo, ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  DocumentData,
  FirestoreError,
  getDoc,
  onSnapshot,
  orderBy,
  Query,
  query,
  QueryDocumentSnapshot,
  QuerySnapshot,
  where,
} from 'firebase/firestore';
import {
  Award,
  BellRing,
  Building2,
  ChevronRight,
  Globe,
  Lock,
  LogOut,
  Menu,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  AcademicsHubModule,
  FinanceCareHubModule,
} from './components/ConsolidatedHubs.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { ManagementHubModule } from './components/ManagementHubModule.tsx';
import {
  GuardianPortalModule,
  SettingsAndAuditModule,
} from './components/OperationsAndGovernanceModules.tsx';
import { AbsenceAlertOverlay } from './components/AbsenceAlertOverlay.tsx';
import { PublicPortalView } from './components/PublicPortalView.tsx';
import { MarkazCrest, OfflineIndicator, PWAInstallButton } from './components/PwaControls.tsx';
import { SidebarNavigation } from './components/SidebarNavigation.tsx';
import { ExamCenterModule } from './features/examinations/ExamCenterModule.tsx';
import { useAbsenceAlertBackgroundService } from './lib/attendanceMonitorService.ts';
import {
  db,
  firebaseAuth,
  signInWithGooglePopup,
  signOutFirebase,
  testFirestoreConnection,
} from './lib/firebase.ts';
import {
  DEFAULT_GENERAL_PROFILE,
  DEFAULT_INSTITUTION_SETTINGS,
  ensureUserProfile,
  normalizeGeneralProfileWithOfficialLists,
  OPEN_LINK_ACCESS_ROLES,
  switchSelfRoleWithLinkAccess,
  updateUserLanguagePreference,
} from './lib/markazDb.ts';
import { useUserRole } from './hooks/useUserRole.ts';
import { extractVerifyTokenFromUrl } from './lib/reportArchiveService.ts';
import { syncProfileToSql } from './lib/sqlSync.ts';
import {
  ACTIVE_TENANT_STORAGE_KEY,
  DEFAULT_SAAS_TENANTS,
  formatDualCalendarDate,
  resolveTenantByIdOrSlug,
  type TenantConfig,
} from './lib/tenantScoping.ts';
import { t } from './shared/i18n.ts';
import {
  type BreadcrumbSegment,
  buildBreadcrumbTrail,
  type NavFocusState,
  PRIMARY_MENU_TREE,
  type PrimaryMenuGroupSpec,
  resolveMenuForSubTab,
  type SubMenuItemSpec,
} from './shared/navigationSchema.ts';
import { gregorianToEthiopian } from './shared/ethiopianCalendar.ts';
import { formatHijriSupplemental, todayISOEthiopia } from './shared/quranData.ts';
import { getDefaultLandingForRole } from './shared/rolesConfig.ts';
import {
  type AbsenceExcusalNote,
  type AdmissionApplication,
  type ArchivedReport,
  type AssetItem,
  type AttendanceRecord,
  type AttendanceSessionRecord,
  type AuditLog,
  type Book,
  type BookLoan,
  type BranchDepartment,
  type Campaign,
  type Certificate,
  type CourseMaterial,
  type Donation,
  type ExamAttempt,
  type ExamBlueprint,
  type ExamExportJob,
  type ExamMarkRevision,
  type ExamProjection,
  type ExamQuestion,
  type ExamQuestionKey,
  type ExamRecord,
  type ExamRubric,
  type FeePlan,
  type GdprPrivacyActionLog,
  type GeneralProfileData,
  type GuardianTeacherMessage,
  type Halaqah,
  type HifzGoal,
  type HifzLog,
  type InstitutionSettings,
  type Invoice,
  type LegacyNavSectionId,
  type MarkazLanguage,
  type NavSectionId,
  type NotificationRecord,
  type ParentConferenceBooking,
  type Payment,
  type Pledge,
  type PortalPhoto,
  type PublicCertificateSummary,
  type QuestionBank,
  type ReleasedExamReport,
  resolveNavTarget,
  ROLE_NAV_ACCESS,
  type Sponsor,
  type StaffMember,
  type Student,
  type StudentDocument,
  type SubjectCourse,
  type TeacherEvaluation,
  type TenantRecord,
  type UserProfile,
  type UserRole,
  type WebhookEndpointConfig,
} from './shared/types.ts';

const INTENDED_ROLE_STORAGE_KEY = 'alfurqaan_intended_role';

function getLandingTargetForRole(role: UserRole): { hub: NavSectionId; subTab?: string } {
  return getDefaultLandingForRole(role);
}

class MarkazErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Markaz UI ErrorBoundary:', error, info);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-6">
          <div className="max-w-lg rounded-2xl border border-red-200 bg-white p-6 text-center shadow-sm">
            <MarkazCrest size={56} className="mx-auto mb-3" />
            <h2 className="font-display text-lg font-bold text-[#0B192C]">
              Application Recovery Notice
            </h2>
            <p className="mt-2 break-words text-xs text-red-700">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-[#0B192C] px-5 py-2 text-xs font-bold text-white hover:bg-[#122642]"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function readInitialDeepLinks(): { examId?: string; examToken?: string; verifyToken?: string } {
  if (typeof window === 'undefined') return {};
  try {
    const params = new URLSearchParams(window.location.search);
    const examId = params.get('examId')?.trim() || undefined;
    const examToken = params.get('examToken')?.trim() || undefined;
    const verifyToken = extractVerifyTokenFromUrl(window.location.search) || undefined;
    return { examId, examToken, verifyToken };
  } catch {
    return {};
  }
}

function MarkazWorkspace() {
  const [lang, setLang] = useState<MarkazLanguage>(() => {
    const saved = localStorage.getItem('alfurqaan_lang');
    return saved === 'ar' || saved === 'en' || saved === 'om' ? saved : 'om';
  });
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [initialDeepLink] = useState(() => readInitialDeepLinks());
  const [verifyModalToken, setVerifyModalToken] = useState<string>(
    () => initialDeepLink.verifyToken || ''
  );
  const [verifyModalLoading, setVerifyModalLoading] = useState(false);
  const [verifyModalResult, setVerifyModalResult] = useState<
    PublicCertificateSummary | 'not_found' | null
  >(null);
  const [activeNav, setActiveNav] = useState<NavSectionId>('dashboard');
  const [activeSubTab, setActiveSubTab] = useState<string | undefined>(undefined);
  const [activeDetailLabel, setActiveDetailLabel] = useState<string | undefined>(undefined);
  const [activeMenuId, setActiveMenuId] = useState<string>('menu_overview');
  const [activeSubMenuId, setActiveSubMenuId] = useState<string>('dash_overview');
  const [navFocus, setNavFocus] = useState<NavFocusState | null>(null);
  const [verifyPromptOpen, setVerifyPromptOpen] = useState(false);
  const [verifyInputDraft, setVerifyInputDraft] = useState('');
  const [loginInfoOpen, setLoginInfoOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [proctorExamLock, setProctorExamLock] = useState<{ locked: boolean; examTitle?: string }>({
    locked: false,
  });
  const [proctorLockBanner, setProctorLockBanner] = useState<string | null>(null);

  const isGlobalProctorLocked = proctorExamLock.locked && activeNav === 'examinations';

  useEffect(() => {
    if (activeNav !== 'examinations' && proctorExamLock.locked) {
      setProctorExamLock({ locked: false });
      setProctorLockBanner(null);
    }
  }, [activeNav, proctorExamLock.locked]);

  const handleProctorLockChange = useCallback((locked: boolean, examTitle?: string) => {
    setProctorExamLock({ locked, examTitle });
    if (!locked) {
      setProctorLockBanner(null);
    }
  }, []);

  const syncMenuFromHub = useCallback(
    (hub: NavSectionId, subTab?: string, detailLabel?: string) => {
      setActiveNav(hub);
      setActiveSubTab(subTab);
      setActiveDetailLabel(detailLabel);
      const resolvedMenu = resolveMenuForSubTab(hub, subTab, userProfile?.role);
      if (resolvedMenu) {
        setActiveMenuId(resolvedMenu.menuId);
        setActiveSubMenuId(resolvedMenu.subItemId);
      }
    },
    [userProfile?.role]
  );

  const navigateToSection = (target: LegacyNavSectionId) => {
    const resolved = resolveNavTarget(target, userProfile?.role);
    if (isGlobalProctorLocked && (resolved.hub !== 'examinations' || (resolved.subTab && resolved.subTab !== 'player'))) {
      setProctorLockBanner(
        `Navigation locked while Proctor Mode is active on "${proctorExamLock.examTitle || 'Exam'}". Submit the exam or disable Proctor Mode to leave this tab.`
      );
      return;
    }
    const resolvedMenu = resolveMenuForSubTab(resolved.hub, resolved.subTab, userProfile?.role);
    syncMenuFromHub(resolved.hub, resolved.subTab);
    setNavFocus((prev) => ({
      menuId: resolvedMenu?.menuId || activeMenuId,
      subItemId: resolvedMenu?.subItemId || activeSubMenuId,
      nonce: (prev?.nonce || 0) + 1,
    }));
  };

  const handleSelectMenuItem = (group: PrimaryMenuGroupSpec, subItem: SubMenuItemSpec) => {
    if (
      isGlobalProctorLocked &&
      (subItem.hub !== 'examinations' || (subItem.subTab && subItem.subTab !== 'player'))
    ) {
      setProctorLockBanner(
        `Navigation locked while Proctor Mode is active on "${proctorExamLock.examTitle || 'Exam'}". Submit the exam or disable Proctor Mode to leave this tab.`
      );
      return;
    }
    setActiveMenuId(group.id);
    setActiveSubMenuId(subItem.id);
    setActiveNav(subItem.hub);
    setActiveSubTab(subItem.subTab);
    setActiveDetailLabel(undefined);
    setNavFocus((prev) => ({
      menuId: group.id,
      subItemId: subItem.id,
      subMode: subItem.subMode,
      anchorId: subItem.anchorId,
      action: subItem.action,
      nonce: (prev?.nonce || 0) + 1,
    }));
    if (subItem.action === 'open_qr_verify') {
      setVerifyInputDraft('');
      setVerifyPromptOpen(true);
    } else if (subItem.action === 'open_login_info') {
      setLoginInfoOpen(true);
    }
    if (subItem.anchorId && typeof document !== 'undefined') {
      const targetAnchor = subItem.anchorId;
      window.setTimeout(() => {
        document.getElementById(targetAnchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 90);
    }
  };

  const handleBreadcrumbNavigate = (segment: BreadcrumbSegment) => {
    if (segment.isCurrent) return;
    if (isGlobalProctorLocked) {
      setProctorLockBanner(
        `Navigation locked while Proctor Mode is active on "${proctorExamLock.examTitle || 'Exam'}". Submit the exam or disable Proctor Mode to leave this tab.`
      );
      return;
    }
    if (segment.clearDetail) {
      setActiveDetailLabel(undefined);
    }
    if (segment.menuId) {
      const group = PRIMARY_MENU_TREE.find((g) => g.id === segment.menuId);
      if (group) {
        const subItem =
          (segment.subItemId ? group.submenus.find((s) => s.id === segment.subItemId) : undefined) ||
          group.submenus[0];
        if (subItem) {
          handleSelectMenuItem(group, subItem);
          return;
        }
      }
    }
    if (segment.hub) {
      syncMenuFromHub(segment.hub, segment.subTab, segment.clearDetail ? undefined : activeDetailLabel);
      setNavFocus((prev) => ({
        menuId: segment.menuId || activeMenuId,
        subItemId: segment.subItemId || activeSubMenuId,
        nonce: (prev?.nonce || 0) + 1,
      }));
    }
  };

  const handleManagementTileChange = useCallback(
    (tileId: string | null, tileTitle?: string) => {
      if (activeNav !== 'management_hub') return;
      if (tileId && tileTitle) {
        setActiveDetailLabel(tileTitle);
        const mapped = resolveMenuForSubTab('management_hub', tileId, userProfile?.role);
        if (mapped) {
          setActiveMenuId(mapped.menuId);
          setActiveSubMenuId(mapped.subItemId);
        }
      } else {
        setActiveDetailLabel(undefined);
      }
    },
    [activeNav, userProfile?.role]
  );

  const handleHubSubTabChange = useCallback(
    (hub: NavSectionId, tabId: string) => {
      syncMenuFromHub(hub, tabId);
    },
    [syncMenuFromHub]
  );

  // Firestore synced collections
  const [settings, setSettings] = useState<InstitutionSettings>(DEFAULT_INSTITUTION_SETTINGS);
  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [halaqahs, setHalaqahs] = useState<Halaqah[]>([]);
  const [branches, setBranches] = useState<BranchDepartment[]>([]);
  const [subjects, setSubjects] = useState<SubjectCourse[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [teacherEvaluations, setTeacherEvaluations] = useState<TeacherEvaluation[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [attendanceSessions, setAttendanceSessions] = useState<AttendanceSessionRecord[]>([]);
  const [hifzLogs, setHifzLogs] = useState<HifzLog[]>([]);
  const [hifzGoals, setHifzGoals] = useState<HifzGoal[]>([]);
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [feePlans, setFeePlans] = useState<FeePlan[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [sponsors, setSponsors] = useState<Sponsor[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [pledges, setPledges] = useState<Pledge[]>([]);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [admissions, setAdmissions] = useState<AdmissionApplication[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [bookLoans, setBookLoans] = useState<BookLoan[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [archivedReports, setArchivedReports] = useState<ArchivedReport[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [studentDocuments, setStudentDocuments] = useState<StudentDocument[]>([]);
  const [generalProfile, setGeneralProfile] = useState<GeneralProfileData>(DEFAULT_GENERAL_PROFILE);
  const [portalPhotos, setPortalPhotos] = useState<PortalPhoto[]>([]);
  const [courseMaterials, setCourseMaterials] = useState<CourseMaterial[]>([]);

  // Full Examination System collections
  const [questionBanks, setQuestionBanks] = useState<QuestionBank[]>([]);
  const [examQuestions, setExamQuestions] = useState<ExamQuestion[]>([]);
  const [examQuestionKeys, setExamQuestionKeys] = useState<ExamQuestionKey[]>([]);
  const [examBlueprints, setExamBlueprints] = useState<ExamBlueprint[]>([]);
  const [examProjections, setExamProjections] = useState<ExamProjection[]>([]);
  const [examAttempts, setExamAttempts] = useState<ExamAttempt[]>([]);
  const [examRubrics, setExamRubrics] = useState<ExamRubric[]>([]);
  const [examMarkRevisions, setExamMarkRevisions] = useState<ExamMarkRevision[]>([]);
  const [releasedExamReports, setReleasedExamReports] = useState<ReleasedExamReport[]>([]);
  const [examExportJobs, setExamExportJobs] = useState<ExamExportJob[]>([]);

  // IlmCore Cloud Multi-Tenancy, Engagement, Webhooks & GDPR state
  const [activeTenantId, setActiveTenantId] = useState<string>(() => {
    try {
      return localStorage.getItem(ACTIVE_TENANT_STORAGE_KEY) || 'd01';
    } catch {
      return 'd01';
    }
  });
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [absenceExcusals, setAbsenceExcusals] = useState<AbsenceExcusalNote[]>([]);
  const [ptcBookings, setPtcBookings] = useState<ParentConferenceBooking[]>([]);
  const [parentMessages, setParentMessages] = useState<GuardianTeacherMessage[]>([]);
  const [webhookConfigs, setWebhookConfigs] = useState<WebhookEndpointConfig[]>([]);
  const [gdprPrivacyActions, setGdprPrivacyActions] = useState<GdprPrivacyActionLog[]>([]);

  const handleSelectTenant = useCallback((nextTenantId: string) => {
    const clean = nextTenantId.trim() || 'd01';
    setActiveTenantId(clean);
    try {
      localStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, clean);
    } catch {
      // Ignore storage restriction
    }
  }, []);

  const mergedTenantConfigs = useMemo<TenantConfig[]>(() => {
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
        location: rec.location,
        contactPhone: rec.contactPhone,
        contactEmail: rec.contactEmail,
        isPrimaryRootTenant: rec.isPrimaryRootTenant,
      });
    }
    return Array.from(map.values());
  }, [tenants]);

  const activeTenant = useMemo(
    () => resolveTenantByIdOrSlug(activeTenantId, mergedTenantConfigs),
    [activeTenantId, mergedTenantConfigs]
  );

  const saasRoleState = useUserRole(userProfile, activeTenant.tenantId);

  // Apply HTML direction & language attribute cleanly
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('alfurqaan_lang', lang);
  }, [lang]);

  // Verify deep-linked or modal-inspected QR verification token
  useEffect(() => {
    const cleaned = verifyModalToken.trim();
    if (!cleaned || cleaned.length < 12) {
      setVerifyModalResult(null);
      return;
    }
    let active = true;
    setVerifyModalLoading(true);
    (async () => {
      try {
        let snap = await getDoc(doc(db, 'publicCertificates', cleaned));
        if (!snap.exists() && cleaned !== cleaned.toUpperCase()) {
          snap = await getDoc(doc(db, 'publicCertificates', cleaned.toUpperCase()));
        }
        if (!active) return;
        setVerifyModalResult(snap.exists() ? (snap.data() as PublicCertificateSummary) : 'not_found');
      } catch {
        if (active) setVerifyModalResult('not_found');
      } finally {
        if (active) setVerifyModalLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [verifyModalToken]);

  // Public General Profile, Photos, and Course Materials subscriptions (available pre-auth and post-auth)
  useEffect(() => {
    const unsubs: Array<() => void> = [];
    unsubs.push(
      onSnapshot(
        doc(db, 'portalContent', 'generalProfile'),
        (snap) => {
          if (snap.exists()) {
            setGeneralProfile(
              normalizeGeneralProfileWithOfficialLists(snap.data() as Partial<GeneralProfileData>)
            );
          }
        },
        (err) => {
          console.warn('Public portalContent sync notice:', err.message);
        }
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'portalPhotos'), orderBy('createdAt', 'desc')),
        (snap) => {
          setPortalPhotos(
            snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PortalPhoto)
          );
        },
        (err) => {
          console.warn('Public portalPhotos sync notice:', err.message);
        }
      )
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'courseMaterials'), orderBy('createdAt', 'desc')),
        (snap) => {
          setCourseMaterials(
            snap.docs.map((d) => ({ id: d.id, ...d.data() }) as CourseMaterial)
          );
        },
        (err) => {
          console.warn('Public courseMaterials sync notice:', err.message);
        }
      )
    );
    return () => unsubs.forEach((fn) => fn());
  }, []);

  // Boot Firestore connection probe & auth listener
  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(firebaseAuth, async (fbUser) => {
      if (!fbUser) {
        setUserProfile(null);
        setAuthReady(true);
        return;
      }
      try {
        const storedRole = (sessionStorage.getItem(INTENDED_ROLE_STORAGE_KEY) || undefined) as
          | UserRole
          | undefined;
        if (storedRole) {
          sessionStorage.removeItem(INTENDED_ROLE_STORAGE_KEY);
        }
        const profile = await ensureUserProfile(fbUser, storedRole);
        setUserProfile(profile);
        void syncProfileToSql(profile);
        if (profile.preferredLanguage) {
          setLang(profile.preferredLanguage);
        }
        const allowed = ROLE_NAV_ACCESS[profile.role] || ['dashboard'];
        let nextHub: NavSectionId = allowed[0];
        let nextSubTab: string | undefined;

        if (initialDeepLink.examId && allowed.includes('examinations')) {
          nextHub = 'examinations';
          nextSubTab = 'player';
        } else {
          const roleLanding = getLandingTargetForRole(profile.role);
          if (allowed.includes(roleLanding.hub)) {
            nextHub = roleLanding.hub;
            nextSubTab = roleLanding.subTab;
          }
        }
        setActiveNav(nextHub);
        setActiveSubTab(nextSubTab);
        setActiveDetailLabel(undefined);
        const mappedMenu = resolveMenuForSubTab(nextHub, nextSubTab, profile.role);
        if (mappedMenu) {
          setActiveMenuId(mappedMenu.menuId);
          setActiveSubMenuId(mappedMenu.subItemId);
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Failed to load user profile');
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [initialDeepLink.examId]);

  // Live role-scoped Firestore subscriptions
  useEffect(() => {
    if (!userProfile) return;
    const role = userProfile.role;
    const unsubs: Array<() => void> = [];

    const safeSub = <T,>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      qOverride?: Query<DocumentData>
    ) => {
      const ref = qOverride || collection(db, colName);
      unsubs.push(
        onSnapshot(
          ref,
          (snap: QuerySnapshot<DocumentData>) => {
            setter(snap.docs.map((d: QueryDocumentSnapshot<DocumentData>) => ({ id: d.id, ...d.data() }) as T));
          },
          (err: FirestoreError) => {
            console.warn(`Snapshot permission/sync notice on ${colName}:`, err.message);
          }
        )
      );
    };

    // Institution settings & user's own doc
    unsubs.push(
      onSnapshot(doc(db, 'settings', 'institution'), (snap) => {
        if (snap.exists()) setSettings(snap.data() as InstitutionSettings);
      })
    );
    unsubs.push(
      onSnapshot(doc(db, 'users', userProfile.uid), (snap) => {
        if (snap.exists()) setUserProfile(snap.data() as UserProfile);
      })
    );

    const isMgmt = ['super_admin', 'director', 'auditor'].includes(role);
    const isStaff = role !== 'guardian';

    if (isMgmt || role === 'registrar') {
      safeSub('users', setAllUsers);
    }
    if (isMgmt || ['registrar', 'examiner', 'accountant', 'sponsorship_officer', 'librarian'].includes(role)) {
      safeSub('students', setStudents);
    } else if (role === 'muallim' && userProfile.assignedHalaqahIds?.length) {
      safeSub(
        'students',
        setStudents,
        query(collection(db, 'students'), where('halaqahId', 'in', userProfile.assignedHalaqahIds.slice(0, 10)))
      );
    } else if ((role === 'guardian' || role === 'student') && userProfile.linkedStudentIds?.length) {
      userProfile.linkedStudentIds.slice(0, 10).forEach((sid) => {
        unsubs.push(
          onSnapshot(doc(db, 'students', sid), (snap) => {
            if (snap.exists()) {
              setStudents((prev) => {
                const next = prev.filter((p) => p.id !== sid);
                return [...next, { id: snap.id, ...snap.data() } as Student];
              });
            }
          })
        );
      });
    }

    safeSub('halaqahs', setHalaqahs);
    safeSub('branches', setBranches);
    safeSub('subjects', setSubjects);
    safeSub('feePlans', setFeePlans);
    safeSub('books', setBooks);
    safeSub('notifications', setNotifications);
    safeSub('campaigns', setCampaigns);

    if (isStaff) {
      safeSub('staff', setStaff);
      safeSub('teacherEvaluations', setTeacherEvaluations);
      safeSub('attendanceSessions', setAttendanceSessions);
      safeSub('assets', setAssets);
    }

    if (isMgmt || ['registrar', 'examiner'].includes(role)) {
      safeSub('attendance', setAttendance);
      safeSub('hifzLogs', setHifzLogs);
      safeSub('hifzGoals', setHifzGoals);
      safeSub('exams', setExams);
    } else if (role === 'muallim' && userProfile.assignedHalaqahIds?.length) {
      safeSub(
        'attendance',
        setAttendance,
        query(collection(db, 'attendance'), where('halaqahId', 'in', userProfile.assignedHalaqahIds.slice(0, 10)))
      );
      safeSub(
        'hifzLogs',
        setHifzLogs,
        query(collection(db, 'hifzLogs'), where('halaqahId', 'in', userProfile.assignedHalaqahIds.slice(0, 10)))
      );
      safeSub(
        'hifzGoals',
        setHifzGoals,
        query(collection(db, 'hifzGoals'), where('halaqahId', 'in', userProfile.assignedHalaqahIds.slice(0, 10)))
      );
    }

    if (isMgmt || ['registrar', 'examiner', 'muallim'].includes(role)) {
      safeSub('studentDocuments', setStudentDocuments);
    } else if (role === 'guardian' && userProfile.linkedStudentIds?.length) {
      safeSub(
        'studentDocuments',
        setStudentDocuments,
        query(collection(db, 'studentDocuments'), where('studentId', 'in', userProfile.linkedStudentIds.slice(0, 10)))
      );
    }

    if (isMgmt || ['accountant', 'registrar'].includes(role)) {
      safeSub('invoices', setInvoices);
    }
    if (isMgmt || role === 'accountant') {
      safeSub('payments', setPayments);
      safeSub('pledges', setPledges);
      safeSub('donations', setDonations);
    }
    if (isMgmt || ['sponsorship_officer', 'accountant'].includes(role)) {
      safeSub('sponsors', setSponsors);
    }
    if (isMgmt || role === 'registrar') {
      safeSub('admissions', setAdmissions);
      safeSub('certificates', setCertificates);
    }
    if (isMgmt || ['registrar', 'examiner'].includes(role)) {
      safeSub(
        'archivedReports',
        setArchivedReports,
        query(collection(db, 'archivedReports'), orderBy('generatedAt', 'desc'))
      );
    } else if (role === 'muallim' && userProfile.assignedHalaqahIds?.length) {
      safeSub(
        'archivedReports',
        setArchivedReports,
        query(
          collection(db, 'archivedReports'),
          where('halaqahId', 'in', userProfile.assignedHalaqahIds.slice(0, 10))
        )
      );
    } else if ((role === 'guardian' || role === 'student') && userProfile.linkedStudentIds?.length) {
      safeSub(
        'archivedReports',
        setArchivedReports,
        query(
          collection(db, 'archivedReports'),
          where('studentId', 'in', userProfile.linkedStudentIds.slice(0, 10))
        )
      );
    }
    if (isMgmt || ['librarian', 'registrar'].includes(role)) {
      safeSub('bookLoans', setBookLoans);
    }
    if (isMgmt) {
      safeSub('auditLogs', setAuditLogs, query(collection(db, 'auditLogs'), orderBy('timestamp', 'desc')));
    }

    // Full Examination System Subscriptions (Role-Scoped — answer keys never subscribed by students/guardians!)
    safeSub('examProjections', setExamProjections);
    safeSub('examRubrics', setExamRubrics);

    if (isMgmt || ['examiner', 'muallim', 'registrar', 'support_operator'].includes(role)) {
      safeSub('questionBanks', setQuestionBanks);
      safeSub('examQuestions', setExamQuestions);
      safeSub('examBlueprints', setExamBlueprints);
      safeSub('examAttempts', setExamAttempts);
      safeSub('releasedExamReports', setReleasedExamReports);
    } else if (role === 'student') {
      safeSub(
        'examAttempts',
        setExamAttempts,
        query(collection(db, 'examAttempts'), where('actorUid', '==', userProfile.uid))
      );
      safeSub(
        'releasedExamReports',
        setReleasedExamReports,
        query(collection(db, 'releasedExamReports'), where('released', '==', true))
      );
    } else if (role === 'guardian' && userProfile.linkedStudentIds?.length) {
      safeSub(
        'releasedExamReports',
        setReleasedExamReports,
        query(
          collection(db, 'releasedExamReports'),
          where('studentId', 'in', userProfile.linkedStudentIds.slice(0, 10))
        )
      );
    }

    if (isMgmt || ['examiner', 'muallim'].includes(role)) {
      // Separated private answer keys readable strictly by marking/examining staff
      safeSub('examQuestionKeys', setExamQuestionKeys);
    }
    if (isMgmt || ['examiner', 'muallim', 'support_operator'].includes(role)) {
      safeSub('examMarkRevisions', setExamMarkRevisions);
      safeSub('examExportJobs', setExamExportJobs);
    }

    // IlmCore SaaS Multi-Tenancy, Engagement, Webhooks & GDPR Subscriptions (Authenticated Only)
    safeSub('tenants', setTenants);

    if (isStaff && role !== 'student') {
      safeSub('absenceExcusals', setAbsenceExcusals);
      safeSub('ptcBookings', setPtcBookings);
      safeSub('parentTeacherMessages', setParentMessages);
    } else if ((role === 'guardian' || role === 'student') && userProfile.linkedStudentIds?.length) {
      const linkedSlice = userProfile.linkedStudentIds.slice(0, 10);
      safeSub(
        'absenceExcusals',
        setAbsenceExcusals,
        query(collection(db, 'absenceExcusals'), where('studentId', 'in', linkedSlice))
      );
      safeSub(
        'ptcBookings',
        setPtcBookings,
        query(collection(db, 'ptcBookings'), where('studentId', 'in', linkedSlice))
      );
      safeSub(
        'parentTeacherMessages',
        setParentMessages,
        query(collection(db, 'parentTeacherMessages'), where('studentId', 'in', linkedSlice))
      );
    } else if (role === 'guardian') {
      safeSub(
        'absenceExcusals',
        setAbsenceExcusals,
        query(collection(db, 'absenceExcusals'), where('submittedByUid', '==', userProfile.uid))
      );
      safeSub(
        'ptcBookings',
        setPtcBookings,
        query(collection(db, 'ptcBookings'), where('bookedByUid', '==', userProfile.uid))
      );
      safeSub(
        'parentTeacherMessages',
        setParentMessages,
        query(collection(db, 'parentTeacherMessages'), where('senderUid', '==', userProfile.uid))
      );
    }

    if (isMgmt || ['accountant', 'registrar'].includes(role)) {
      safeSub('webhookConfigs', setWebhookConfigs);
    }
    if (isMgmt) {
      safeSub('gdprPrivacyActions', setGdprPrivacyActions);
    }

    return () => unsubs.forEach((fn) => fn());
  }, [userProfile?.uid, userProfile?.role]);

  const handleLanguageChange = (newLang: MarkazLanguage) => {
    setLang(newLang);
    if (userProfile) {
      void updateUserLanguagePreference(userProfile.uid, newLang);
    }
  };

  const handleGoogleSignIn = async (intendedRole?: UserRole) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      if (intendedRole) {
        sessionStorage.setItem(INTENDED_ROLE_STORAGE_KEY, intendedRole);
      } else {
        sessionStorage.removeItem(INTENDED_ROLE_STORAGE_KEY);
      }
      await signInWithGooglePopup();
    } catch (err) {
      sessionStorage.removeItem(INTENDED_ROLE_STORAGE_KEY);
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSwitchOpenLinkRole = async (nextRole: UserRole) => {
    if (!userProfile || userProfile.role === 'super_admin' || userProfile.roleAssignedByAdmin) {
      return;
    }
    if (isGlobalProctorLocked) {
      setProctorLockBanner(
        `Role switching is locked while Proctor Mode is active on "${proctorExamLock.examTitle || 'Exam'}".`
      );
      return;
    }
    setSwitchingRole(true);
    try {
      const safeRole = await switchSelfRoleWithLinkAccess(userProfile.uid, nextRole);
      setUserProfile((prev) =>
        prev
          ? {
              ...prev,
              role: safeRole,
              requestedRole: safeRole,
              roleRequestStatus: 'approved',
            }
          : prev
      );
      const allowed = ROLE_NAV_ACCESS[safeRole] || ['dashboard'];
      const roleLanding = getLandingTargetForRole(safeRole);
      const nextHub = allowed.includes(roleLanding.hub) ? roleLanding.hub : allowed[0];
      const nextSubTab = allowed.includes(roleLanding.hub) ? roleLanding.subTab : undefined;
      setActiveNav(nextHub);
      setActiveSubTab(nextSubTab);
      setActiveDetailLabel(undefined);
      const mappedMenu = resolveMenuForSubTab(nextHub, nextSubTab, safeRole);
      if (mappedMenu) {
        setActiveMenuId(mappedMenu.menuId);
        setActiveSubMenuId(mappedMenu.subItemId);
      }
      setNavFocus((prev) => ({
        menuId: mappedMenu?.menuId || activeMenuId,
        subItemId: mappedMenu?.subItemId || activeSubMenuId,
        nonce: (prev?.nonce || 0) + 1,
      }));
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to switch role');
    } finally {
      setSwitchingRole(false);
    }
  };

  const {
    consecutiveAlerts,
    toasts: absenceToasts,
    dismissToast,
    clearAllToasts,
    pushPermission,
    requestPushPermission,
  } = useAbsenceAlertBackgroundService({
    userProfile,
    lang,
    students,
    attendance,
    notifications,
  });

  const allowedNavs = useMemo(
    () => (userProfile ? ROLE_NAV_ACCESS[userProfile.role] || ['dashboard'] : []),
    [userProfile]
  );

  if (!authReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] text-[#0B192C]">
        <MarkazCrest size={64} className="mb-3" />
        <p className="text-sm font-semibold">{t(lang, 'loading')}</p>
      </div>
    );
  }

  if (!userProfile) {
    return (
      <>
        <OfflineIndicator lang={lang} />
        <PublicPortalView
          lang={lang}
          onChangeLang={handleLanguageChange}
          onSignInGoogle={handleGoogleSignIn}
          signingIn={signingIn}
          authError={authError}
          generalProfile={generalProfile}
          portalPhotos={portalPhotos}
          courseMaterials={courseMaterials}
          invitedExamId={initialDeepLink.examId}
          initialVerifyToken={initialDeepLink.verifyToken}
          activeTenant={activeTenant}
          tenants={mergedTenantConfigs}
          onSelectTenant={handleSelectTenant}
        />
      </>
    );
  }

  const todayIso = todayISOEthiopia();
  const ethToday = gregorianToEthiopian(todayIso);
  const hijriToday = settings.hijriDisplayEnabled
    ? formatHijriSupplemental(todayIso, lang)
    : '';

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-[#0F172A]">
      <OfflineIndicator lang={lang} />

      <div className="flex flex-1">
        {/* Desktop Sidebar */}
        <aside className="no-print hidden w-64 xl:w-68 shrink-0 flex-col border-r border-amber-400/20 bg-[#0B192C] text-white lg:flex">
          <div className="flex items-center gap-3 border-b border-white/10 px-4 py-4">
            <MarkazCrest size={44} />
            <div className="min-w-0">
              <p className="font-arabic truncate text-xs font-bold text-amber-300" dir="rtl">
                {t(lang, 'brandArabic')}
              </p>
              <h1 className="font-display truncate text-sm font-bold text-white">
                AL-FURQAAN MARKAZ
              </h1>
              <p className="truncate text-[11px] text-slate-300">Chiro • Oromia</p>
            </div>
          </div>

          <SidebarNavigation
            lang={lang}
            role={userProfile.role}
            activeMenuId={activeMenuId}
            activeSubMenuId={activeSubMenuId}
            navigationLocked={isGlobalProctorLocked}
            onSelectMenuItem={handleSelectMenuItem}
          />

          {/* Profile Card */}
          <div className="border-t border-white/10 p-3">
            <div className="flex items-center gap-2.5 rounded-xl bg-white/5 p-2.5">
              <MarkazCrest size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-white">{userProfile.displayName}</p>
                {userProfile.role !== 'super_admin' && !userProfile.roleAssignedByAdmin ? (
                  <select
                    aria-label="Switch Role"
                    disabled={switchingRole || isGlobalProctorLocked}
                    value={userProfile.role}
                    onChange={(e) => void handleSwitchOpenLinkRole(e.target.value as UserRole)}
                    className="mt-1 w-full rounded border border-amber-400/30 bg-[#0B192C] px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 focus:border-amber-400 focus:outline-none disabled:opacity-60"
                  >
                    {Array.from(OPEN_LINK_ACCESS_ROLES).map((r) => (
                      <option key={r} value={r}>
                        {t(lang, `role_${r}`)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="truncate text-[10px] text-amber-300">
                    {t(lang, `role_${userProfile.role}`)}
                  </p>
                )}
              </div>
              <button
                type="button"
                title={t(lang, 'signOut')}
                onClick={() => signOutFirebase()}
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 flex w-[86vw] max-w-sm flex-col bg-[#0B192C] text-white shadow-2xl">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div className="flex items-center gap-3">
                  <MarkazCrest size={40} />
                  <div>
                    <p className="font-arabic text-xs font-bold text-amber-300" dir="rtl">
                      {t(lang, 'brandArabic')}
                    </p>
                    <span className="font-display text-sm font-bold text-white">
                      AL-FURQAAN MARKAZ
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={t(lang, 'close')}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-h-[46px] min-w-[46px] items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20"
                >
                  <X className="h-6 w-6" />
                </button>
              </div>
              <SidebarNavigation
                lang={lang}
                role={userProfile.role}
                activeMenuId={activeMenuId}
                activeSubMenuId={activeSubMenuId}
                navigationLocked={isGlobalProctorLocked}
                onSelectMenuItem={handleSelectMenuItem}
                mobileDrawer={true}
                onCloseMobile={() => setMobileMenuOpen(false)}
              />
              <div className="border-t border-white/10 p-4">
                <div className="flex items-center justify-between gap-3 rounded-xl bg-white/5 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-white">{userProfile.displayName}</p>
                    {userProfile.role !== 'super_admin' && !userProfile.roleAssignedByAdmin ? (
                      <select
                        aria-label="Switch Role"
                        disabled={switchingRole || isGlobalProctorLocked}
                        value={userProfile.role}
                        onChange={(e) => void handleSwitchOpenLinkRole(e.target.value as UserRole)}
                        className="mt-1 w-full rounded border border-amber-400/30 bg-[#0B192C] px-2 py-1 text-xs font-semibold text-amber-300 focus:border-amber-400 focus:outline-none disabled:opacity-60"
                      >
                        {Array.from(OPEN_LINK_ACCESS_ROLES).map((r) => (
                          <option key={r} value={r}>
                            {t(lang, `role_${r}`)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="truncate text-xs text-amber-300">
                        {t(lang, `role_${userProfile.role}`)}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => signOutFirebase()}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{t(lang, 'signOut')}</span>
                  </button>
                </div>
              </div>
            </aside>
          </div>
        )}

        {/* Main Viewport */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* 3-Zone Top Bar */}
          <header className="no-print sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3.5 backdrop-blur-md shadow-[0_1px_3px_rgba(11,25,44,0.05)] sm:px-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="flex min-h-[46px] min-w-[46px] shrink-0 items-center justify-center rounded-xl border border-slate-300 bg-slate-100 text-[#0B192C] hover:bg-slate-200 lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-6 w-6" />
              </button>
              <MarkazCrest size={38} className="shrink-0 lg:hidden" />
              <div className="min-w-0">
                <nav aria-label="Breadcrumb">
                  <ol className="flex items-center gap-1 overflow-x-auto whitespace-nowrap text-xs sm:text-sm">
                    {buildBreadcrumbTrail({
                      activeMenuId,
                      activeSubMenuId,
                      activeNav,
                      activeSubTab,
                      detailLabel: activeDetailLabel,
                      lang,
                      role: userProfile.role,
                      fallbackNavLabel: t(lang, `nav_${activeNav}`),
                    }).map((segment, index) => (
                      <li key={segment.id} className="flex items-center gap-1">
                        {index > 0 && (
                          <ChevronRight
                            aria-hidden="true"
                            className="h-3.5 w-3.5 shrink-0 text-slate-400 rtl:rotate-180"
                          />
                        )}
                        {segment.isCurrent || (!segment.menuId && !segment.hub) ? (
                          <span
                            aria-current={segment.isCurrent ? 'page' : undefined}
                            className="font-bold text-[#0B192C]"
                          >
                            {segment.label}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleBreadcrumbNavigate(segment)}
                            className="rounded px-1 py-0.5 font-medium text-slate-600 transition hover:bg-amber-50 hover:text-[#0B192C] focus:text-[#0B192C] focus:outline-none"
                          >
                            {segment.label}
                          </button>
                        )}
                      </li>
                    ))}
                  </ol>
                </nav>
                <p className="font-mono-tabular truncate text-[11px] text-slate-500">
                  {ethToday.month} {ethToday.day}, {ethToday.year} E.C. ({todayIso}) {hijriToday ? `• ${hijriToday}` : ''}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-100 p-1">
                {(['om', 'ar', 'en'] as MarkazLanguage[]).map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => handleLanguageChange(code)}
                    className={`min-h-[38px] sm:min-h-[34px] rounded-lg px-3 sm:px-2.5 text-xs font-bold transition ${
                      lang === code
                        ? 'bg-[#0B192C] text-amber-300 shadow-xs'
                        : 'text-slate-600 hover:text-[#0B192C]'
                    }`}
                  >
                    {code === 'om' ? 'OM' : code === 'ar' ? 'AR' : 'EN'}
                  </button>
                ))}
              </div>
              {pushPermission === 'default' && (
                <button
                  type="button"
                  onClick={() => void requestPushPermission()}
                  className="inline-flex min-h-[42px] sm:min-h-[36px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                >
                  <BellRing className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                  <span className="hidden sm:inline">{t(lang, 'enablePushAlerts')}</span>
                </button>
              )}
              {pushPermission === 'granted' && (
                <span
                  title={t(lang, 'pushAlertsActive')}
                  className="hidden items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 md:inline-flex"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  <span>{t(lang, 'pushAlertsActive')}</span>
                </span>
              )}
              <PWAInstallButton lang={lang} />
              <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 sm:flex">
                <MarkazCrest size={26} />
                <span className="max-w-[140px] truncate text-xs font-semibold text-[#0B192C]">
                  {userProfile.displayName}
                </span>
              </div>
            </div>
          </header>

          {/* Module Content */}
          <main className="flex-1 p-4 sm:p-6 space-y-4">
            {/* Slim SaaS Workspace Plugin Strip */}
            <div
              data-testid="saas-workspace-plugin-strip"
              className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-[#0B192C] px-3.5 py-2 text-xs text-white shadow-xs"
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
                  <Building2 className="h-3.5 w-3.5" />
                  <span className="sr-only">Active Tenant</span>
                </span>
                <select
                  aria-label="Active Tenant"
                  value={activeTenant.tenantId}
                  onChange={(e) => handleSelectTenant(e.target.value)}
                  className="rounded-lg border border-amber-400/30 bg-[#122642] px-2.5 py-1 text-xs font-bold text-white outline-none focus:border-amber-400"
                >
                  {mergedTenantConfigs.map((tn) => (
                    <option key={tn.tenantId} value={tn.tenantId}>
                      {tn.name} ({tn.idPrefix})
                    </option>
                  ))}
                </select>
                <span className="font-mono-tabular hidden text-[11px] text-slate-300 sm:inline">
                  {activeTenant.slug}.ilmcore.cloud
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2 py-0.5 font-mono-tabular text-[11px] font-bold text-amber-300">
                  {activeTenant.currency} · {activeTenant.paymentGateways.slice(0, 2).join(' / ')}
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/10 px-2 py-0.5 font-mono-tabular text-[11px] text-slate-200">
                  <Globe className="h-3 w-3 text-amber-300" />
                  <span>{formatDualCalendarDate(todayIso, activeTenant.calendarEngine, lang).combined}</span>
                </span>
                {saasRoleState.requires2FA &&
                  (saasRoleState.mfaVerified ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                      <ShieldCheck className="h-3 w-3" />
                      <span>2FA AAL2 Verified</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        syncMenuFromHub('settings_audit', undefined);
                        window.setTimeout(() => {
                          document
                            .getElementById('settings-privacy')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }, 100);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-amber-400/50 bg-amber-400/20 px-2 py-0.5 text-[11px] font-bold text-amber-200 hover:bg-amber-400/30"
                    >
                      <ShieldAlert className="h-3 w-3" />
                      <span>Verify 2FA (AAL2)</span>
                    </button>
                  ))}
              </div>
            </div>

            {proctorLockBanner && isGlobalProctorLocked && (
              <div
                role="alert"
                className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-950"
              >
                <span className="flex items-center gap-2">
                  <Lock className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>{proctorLockBanner}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setProctorLockBanner(null)}
                  className="text-[11px] underline shrink-0"
                >
                  Dismiss
                </button>
              </div>
            )}

            {activeNav === 'dashboard' && (
              <DashboardView
                lang={lang}
                user={userProfile}
                settings={settings}
                students={students}
                halaqahs={halaqahs}
                attendance={attendance}
                hifzLogs={hifzLogs}
                hifzGoals={hifzGoals}
                exams={exams}
                invoices={invoices}
                payments={payments}
                feePlans={feePlans}
                sponsors={sponsors}
                campaigns={campaigns}
                pledges={pledges}
                donations={donations}
                admissions={admissions}
                staff={staff}
                archivedReports={archivedReports}
                consecutiveAlerts={consecutiveAlerts}
                notifications={notifications}
                pushPermission={pushPermission}
                onEnablePush={() => void requestPushPermission()}
                activeTenant={activeTenant}
                onNavigate={navigateToSection}
                navFocus={navFocus}
              />
            )}

            {activeNav === 'academics' && (
              <AcademicsHubModule
                lang={lang}
                user={userProfile}
                students={students}
                halaqahs={halaqahs}
                branches={branches}
                subjects={subjects}
                hifzLogs={hifzLogs}
                hifzGoals={hifzGoals}
                attendance={attendance}
                attendanceSessions={attendanceSessions}
                exams={exams}
                invoices={invoices}
                payments={payments}
                staff={staff}
                teacherEvaluations={teacherEvaluations}
                studentDocuments={studentDocuments}
                settings={settings}
                initialTab={activeSubTab}
                onSubTabChange={(tabId) => handleHubSubTabChange('academics', tabId)}
                navFocus={navFocus}
              />
            )}

            {activeNav === 'examinations' && (
              <ExamCenterModule
                lang={lang}
                user={userProfile}
                students={students}
                halaqahs={halaqahs}
                exams={exams}
                certificates={certificates}
                hifzLogs={hifzLogs}
                attendance={attendance}
                studentDocuments={studentDocuments}
                settings={settings}
                questionBanks={questionBanks}
                examQuestions={examQuestions}
                examQuestionKeys={examQuestionKeys}
                examBlueprints={examBlueprints}
                examProjections={examProjections}
                examAttempts={examAttempts}
                examRubrics={examRubrics}
                examMarkRevisions={examMarkRevisions}
                releasedExamReports={releasedExamReports}
                examExportJobs={examExportJobs}
                initialTab={activeSubTab}
                initialExamId={initialDeepLink.examId}
                initialExamToken={initialDeepLink.examToken}
                onSubTabChange={(tabId) => handleHubSubTabChange('examinations', tabId)}
                onProctorLockChange={handleProctorLockChange}
                navFocus={navFocus}
              />
            )}

            {activeNav === 'finance_care' && (
              <FinanceCareHubModule
                lang={lang}
                user={userProfile}
                students={students}
                halaqahs={halaqahs}
                feePlans={feePlans}
                invoices={invoices}
                payments={payments}
                sponsors={sponsors}
                campaigns={campaigns}
                pledges={pledges}
                donations={donations}
                activeTenant={activeTenant}
                webhookConfigs={webhookConfigs}
                initialTab={activeSubTab}
                onSubTabChange={(tabId) => handleHubSubTabChange('finance_care', tabId)}
                navFocus={navFocus}
              />
            )}

            {activeNav === 'management_hub' && (
              <ManagementHubModule
                lang={lang}
                user={userProfile}
                settings={settings}
                allUsers={allUsers}
                students={students}
                halaqahs={halaqahs}
                branches={branches}
                subjects={subjects}
                staff={staff}
                teacherEvaluations={teacherEvaluations}
                attendance={attendance}
                attendanceSessions={attendanceSessions}
                hifzLogs={hifzLogs}
                hifzGoals={hifzGoals}
                exams={exams}
                certificates={certificates}
                feePlans={feePlans}
                invoices={invoices}
                payments={payments}
                sponsors={sponsors}
                campaigns={campaigns}
                pledges={pledges}
                donations={donations}
                admissions={admissions}
                books={books}
                bookLoans={bookLoans}
                assets={assets}
                studentDocuments={studentDocuments}
                generalProfile={generalProfile}
                portalPhotos={portalPhotos}
                courseMaterials={courseMaterials}
                notifications={notifications}
                auditLogs={auditLogs}
                pushPermission={pushPermission}
                onEnablePush={() => void requestPushPermission()}
                archivedReports={archivedReports}
                onVerifyToken={(token) => setVerifyModalToken(token)}
                tenants={tenants}
                activeTenant={activeTenant}
                onSelectTenant={handleSelectTenant}
                gdprPrivacyActions={gdprPrivacyActions}
                mfaVerified={saasRoleState.mfaVerified}
                requires2FA={saasRoleState.requires2FA}
                onVerifyTwoFactor={saasRoleState.verifyTwoFactorSession}
                onClearTwoFactor={saasRoleState.clearTwoFactorSession}
                initialTile={activeSubTab}
                onTileChange={handleManagementTileChange}
                navFocus={navFocus}
              />
            )}

            {activeNav === 'guardian_portal' && (
              <GuardianPortalModule
                lang={lang}
                user={userProfile}
                students={students}
                hifzLogs={hifzLogs}
                attendance={attendance}
                exams={exams}
                invoices={invoices}
                sponsors={sponsors}
                donations={donations}
                absenceExcusals={absenceExcusals}
                ptcBookings={ptcBookings}
                parentMessages={parentMessages}
                activeTenant={activeTenant}
                navFocus={navFocus}
              />
            )}

            {activeNav === 'settings_audit' && (
              <SettingsAndAuditModule
                lang={lang}
                user={userProfile}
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
                onSelectTenant={handleSelectTenant}
                gdprPrivacyActions={gdprPrivacyActions}
                mfaVerified={saasRoleState.mfaVerified}
                requires2FA={saasRoleState.requires2FA}
                onVerifyTwoFactor={saasRoleState.verifyTwoFactorSession}
                onClearTwoFactor={saasRoleState.clearTwoFactorSession}
                navFocus={navFocus}
              />
            )}
          </main>
        </div>
      </div>

      {/* QR Document Verification Deep-Link / Live Check Modal */}
      {verifyModalToken && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#0B192C] px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <Award className="h-5 w-5 text-amber-400" />
                <div>
                  <h3 className="font-display text-sm font-bold">
                    {t(lang, 'verifyCertificateTitle')}
                  </h3>
                  <p className="font-mono-tabular text-[11px] text-slate-300">
                    Token: {verifyModalToken}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVerifyModalToken('')}
                className="rounded-lg p-1.5 text-white hover:bg-white/10"
                aria-label={t(lang, 'close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5">
              {verifyModalLoading ? (
                <p className="text-xs font-semibold text-slate-600">{t(lang, 'loading')}</p>
              ) : verifyModalResult === 'not_found' ? (
                <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    No verified certificate or transcript record matched token{' '}
                    <strong className="font-mono-tabular">{verifyModalToken}</strong>.
                  </span>
                </div>
              ) : verifyModalResult ? (
                <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/40 p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/70 pb-2.5">
                    <div>
                      <span className="font-mono-tabular text-sm font-bold text-[#0B192C]">
                        {verifyModalResult.certificateNo}
                      </span>
                      <span className="ml-2 rounded border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-800">
                        {verifyModalResult.documentType === 'transcript'
                          ? 'Academic Transcript'
                          : 'Graduation Certificate'}
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold uppercase ${
                        verifyModalResult.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {verifyModalResult.status === 'active' ? (
                        <ShieldCheck className="h-3.5 w-3.5" />
                      ) : (
                        <ShieldAlert className="h-3.5 w-3.5" />
                      )}
                      {verifyModalResult.status === 'active' ? 'Authentic' : 'Revoked'}
                    </span>
                  </div>
                  <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div>
                      <dt className="text-slate-500">Student Initials</dt>
                      <dd className="mt-0.5 font-bold text-[#0F172A]">
                        {verifyModalResult.studentInitials}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">{t(lang, 'track')}</dt>
                      <dd className="mt-0.5 font-bold text-[#0F172A]">
                        {t(lang, `track_${verifyModalResult.track}`)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Juz Standing</dt>
                      <dd className="mt-0.5 font-mono-tabular font-bold text-[#0F172A]">
                        {verifyModalResult.totalJuzCompleted} / 30
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Batch / Standing</dt>
                      <dd className="mt-0.5 font-mono-tabular font-bold text-[#0F172A]">
                        {verifyModalResult.scoreSummary || verifyModalResult.graduationBatch}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Issued Date</dt>
                      <dd className="mt-0.5 font-mono-tabular font-bold text-[#0F172A]">
                        {verifyModalResult.issuedAt.slice(0, 10)}
                      </dd>
                    </div>
                  </dl>
                </div>
              ) : null}
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => setVerifyModalToken('')}
                  className="rounded-xl bg-[#0B192C] px-4 py-2 text-xs font-bold text-white hover:bg-[#122642]"
                >
                  {t(lang, 'close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* QR Verification Lookup Prompt (Menu 11 / 16) */}
      {verifyPromptOpen && !verifyModalToken && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = verifyInputDraft.trim();
              if (!clean) return;
              setVerifyPromptOpen(false);
              setVerifyModalToken(clean);
            }}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between bg-[#0B192C] px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <Award className="h-5 w-5 text-amber-400" />
                <h3 className="font-display text-sm font-bold">{t(lang, 'qrVerifyLookupTitle')}</h3>
              </div>
              <button
                type="button"
                onClick={() => setVerifyPromptOpen(false)}
                className="rounded-lg p-1.5 text-white hover:bg-white/10"
                aria-label={t(lang, 'close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <p className="text-slate-600">{t(lang, 'qrVerifyInputHint')}</p>
              <input
                required
                value={verifyInputDraft}
                onChange={(e) => setVerifyInputDraft(e.target.value)}
                placeholder="AFQ-CERT-..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono-tabular text-sm text-[#0B192C] outline-none focus:border-[#0B192C]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setVerifyPromptOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 font-semibold text-slate-700"
                >
                  {t(lang, 'close')}
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#0B192C] px-4 py-2 font-bold text-amber-300 hover:bg-[#122642]"
                >
                  Verify
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Session & Account Info Modal (Menu 16) */}
      {loginInfoOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between bg-[#0B192C] px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <MarkazCrest size={28} />
                <h3 className="font-display text-sm font-bold">{t(lang, 'sessionAccountTitle')}</h3>
              </div>
              <button
                type="button"
                onClick={() => setLoginInfoOpen(false)}
                className="rounded-lg p-1.5 text-white hover:bg-white/10"
                aria-label={t(lang, 'close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <dl className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">{t(lang, 'fullName')}</dt>
                  <dd className="font-bold text-[#0B192C]">{userProfile.displayName}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">Email</dt>
                  <dd className="font-mono-tabular text-[#0B192C]">{userProfile.email}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-500">{t(lang, 'roleLabel')}</dt>
                  <dd className="font-bold text-emerald-700">{t(lang, `role_${userProfile.role}`)}</dd>
                </div>
              </dl>
              <div className="flex justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setLoginInfoOpen(false);
                    void signOutFirebase();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 font-bold text-red-700 hover:bg-red-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t(lang, 'signOut')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLoginInfoOpen(false)}
                  className="rounded-xl bg-[#0B192C] px-4 py-2 font-bold text-white hover:bg-[#122642]"
                >
                  {t(lang, 'close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Dashboard / Workspace Absence Alert Toast Stack */}
      <AbsenceAlertOverlay
        lang={lang}
        toasts={absenceToasts}
        pushPermission={pushPermission}
        canViewAttendance={allowedNavs.includes('academics') || allowedNavs.includes('management_hub')}
        onDismiss={dismissToast}
        onClearAll={clearAllToasts}
        onNavigate={navigateToSection}
        onEnablePush={() => void requestPushPermission()}
      />
    </div>
  );
}

export default function App() {
  return (
    <MarkazErrorBoundary>
      <MarkazWorkspace />
    </MarkazErrorBoundary>
  );
}
