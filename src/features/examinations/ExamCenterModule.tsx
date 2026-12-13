import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import QRCode from 'qrcode';
import { ExamIntegrityGuard } from './ExamIntegrityGuard.tsx';
import { ExamTimerOverlay } from './ExamTimerOverlay.tsx';
import { ExamAnalyticsTab } from './ExamAnalyticsTab.tsx';
import { ExamAuditPlaybackModal } from './ExamAuditPlaybackModal.tsx';
import {
  Award,
  BookOpenCheck,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Flag,
  History,
  LayoutGrid,
  Link2,
  Lock,
  Maximize2,
  MessageCircle,
  Play,
  Plus,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { ExamsModule } from '../../components/AcademicModules.tsx';
import { BulkImportModal } from '../../components/BulkImportModal.tsx';
import { CertificatesModule } from '../../components/OperationsAndGovernanceModules.tsx';
import { db, firebaseAuth, handleFirestoreError, OperationType } from '../../lib/firebase.ts';
import { logAuditEvent } from '../../lib/markazDb.ts';
import { exportStudentExamPerformancePdf } from '../../lib/pdfReports.ts';
import {
  buildDefaultHifziTajwiidRubric,
  buildStudentExamProjection,
  buildVerificationCode,
  canonicalJson,
  computeAnswerEventHash,
  computeRubricCriterionMarks,
  deterministicHashHex,
  gradeObjectiveQuestions,
  mergeQuestionsIntoBlueprint,
  removeQuestionsFromBlueprint,
  summarizeRecitationRubricAssessment,
} from '../../shared/examEngine.ts';
import {
  buildActiveExamRecoveryKey,
  buildExamDraftStorageKey,
  computeExamNavigatorSummary,
  FOCUS_VIOLATION_AUTO_SUBMIT_THRESHOLD,
  formatBilingualOption,
  formatQuestionOrdinal,
  getOptionBadgeLetter,
  isProctorNavigationLocked,
  isQuestionAnsweredValue,
  splitBilingualPrompt,
  validateStudentExamTokenDoc,
} from '../../shared/examPlayerUtils.ts';
import { t } from '../../shared/i18n.ts';
import type { NavFocusState } from '../../shared/navigationSchema.ts';
import { normalizeWhatsAppPhone, todayISOEthiopia } from '../../shared/quranData.ts';
import type {
  AiGeneratedExamQuestionItem,
  AiRubricSuggestion,
  AnswerEvent,
  AttendanceRecord,
  Certificate,
  DifficultyLevel,
  ExamAttempt,
  ExamBlueprint,
  ExamExportJob,
  ExamMarkRevision,
  ExamProjection,
  ExamQuestion,
  ExamQuestionKey,
  ExamRecord,
  ExamRubric,
  ExamShareToken,
  ExamStatus,
  FocusViolationLog,
  Halaqah,
  HifzLog,
  InstitutionSettings,
  MarkazLanguage,
  QuestionBank,
  QuestionChoice,
  QuestionStatus,
  QuestionType,
  RecitationRubricAssessment,
  ReleasedExamReport,
  RubricCriterionScore,
  RubricProficiencyLevel,
  Student,
  StudentDocument,
  UserProfile,
} from '../../shared/types.ts';

type ExamSubTab = 'player' | 'banks' | 'marking' | 'analytics' | 'assessments' | 'certificates' | 'monitor';

async function getBearerHeaders(): Promise<Record<string, string>> {
  const token = await firebaseAuth.currentUser?.getIdToken().catch(() => '');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export const ExamCenterModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  halaqahs?: Halaqah[];
  exams: ExamRecord[];
  certificates: Certificate[];
  hifzLogs: HifzLog[];
  attendance: AttendanceRecord[];
  studentDocuments: StudentDocument[];
  settings: InstitutionSettings;
  questionBanks: QuestionBank[];
  examQuestions: ExamQuestion[];
  examQuestionKeys: ExamQuestionKey[];
  examBlueprints: ExamBlueprint[];
  examProjections: ExamProjection[];
  examAttempts: ExamAttempt[];
  examRubrics: ExamRubric[];
  examMarkRevisions: ExamMarkRevision[];
  releasedExamReports: ReleasedExamReport[];
  examExportJobs: ExamExportJob[];
  initialTab?: string;
  initialExamId?: string;
  initialExamToken?: string;
  onSubTabChange?: (tabId: string, tabLabel?: string) => void;
  onProctorLockChange?: (locked: boolean, examTitle?: string) => void;
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  user,
  students,
  halaqahs = [],
  exams,
  certificates,
  hifzLogs,
  attendance,
  studentDocuments,
  settings,
  questionBanks,
  examQuestions,
  examQuestionKeys,
  examBlueprints,
  examProjections,
  examAttempts,
  examRubrics,
  examMarkRevisions,
  releasedExamReports,
  examExportJobs,
  initialTab,
  initialExamId,
  initialExamToken,
  onSubTabChange,
  onProctorLockChange,
  navFocus,
}) => {
  const isStaffMarker = ['super_admin', 'director', 'examiner', 'muallim'].includes(user.role);
  const isExaminerRole = ['super_admin', 'director', 'examiner'].includes(user.role);
  const isManagement = ['super_admin', 'director'].includes(user.role);
  const isRegistrar = ['super_admin', 'director', 'registrar'].includes(user.role);
  const isSupportOrAdmin = ['super_admin', 'director', 'examiner', 'support_operator', 'auditor'].includes(
    user.role
  );
  const isLearnerOrGuardian = ['student', 'guardian'].includes(user.role);

  const visibleTabs = useMemo<Array<{ id: ExamSubTab; label: string }>>(() => {
    const tabs: Array<{ id: ExamSubTab; label: string }> = [
      { id: 'player', label: t(lang, 'examPlayerTab') },
    ];
    if (isStaffMarker) {
      tabs.push({ id: 'banks', label: t(lang, 'questionBankTab') });
      tabs.push({ id: 'marking', label: t(lang, 'markingQueueTab') });
    }
    if (isStaffMarker || user.role === 'auditor') {
      tabs.push({ id: 'analytics', label: t(lang, 'examAnalyticsTab') });
    }
    if (!isLearnerOrGuardian && user.role !== 'support_operator') {
      tabs.push({ id: 'assessments', label: t(lang, 'assessmentsTab') });
    }
    if (isRegistrar || isStaffMarker || user.role === 'auditor') {
      tabs.push({ id: 'certificates', label: t(lang, 'certificatesTab') });
    }
    if (isSupportOrAdmin) {
      tabs.push({ id: 'monitor', label: t(lang, 'examMonitorTab') });
    }
    return tabs;
  }, [lang, isStaffMarker, isLearnerOrGuardian, isRegistrar, isSupportOrAdmin, user.role]);

  const [activeTab, setActiveTab] = useState<ExamSubTab>(() => {
    if (initialExamId) return 'player';
    if (
      initialTab &&
      ['player', 'banks', 'marking', 'analytics', 'assessments', 'certificates', 'monitor'].includes(initialTab)
    ) {
      return initialTab as ExamSubTab;
    }
    return isLearnerOrGuardian ? 'player' : isStaffMarker ? 'banks' : 'assessments';
  });

  const [activeProjection, setActiveProjection] = useState<ExamProjection | null>(null);
  const [examSessionStarted, setExamSessionStarted] = useState<boolean>(false);
  const [lastReceipt, setLastReceipt] = useState<{
    receiptCode: string;
    status: string;
    autoMarks: number;
    maxMarks: number;
    manualPending: boolean;
  } | null>(null);
  const [proctorModeSessionEnabled, setProctorModeSessionEnabled] = useState<boolean>(true);

  const effectiveProctorMode = activeProjection
    ? activeProjection.antiCheatingEnabled !== false || proctorModeSessionEnabled
    : proctorModeSessionEnabled;

  const proctorNavLocked = isProctorNavigationLocked({
    examActive: Boolean(activeProjection && examSessionStarted),
    submitted: Boolean(lastReceipt),
    proctorModeEnabled: effectiveProctorMode,
  });

  useEffect(() => {
    if (proctorNavLocked) {
      setActiveTab('player');
      return;
    }
    if (initialExamId) {
      setActiveTab('player');
      return;
    }
    if (initialTab && visibleTabs.some((tb) => tb.id === initialTab)) {
      setActiveTab(initialTab as ExamSubTab);
    } else if (!visibleTabs.some((tb) => tb.id === activeTab)) {
      setActiveTab(visibleTabs[0]?.id || 'player');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTab, initialExamId, visibleTabs, navFocus?.nonce, proctorNavLocked]);

  useEffect(() => {
    onProctorLockChange?.(proctorNavLocked, activeProjection?.titleEn);
  }, [proctorNavLocked, activeProjection?.titleEn, onProctorLockChange]);

  useEffect(() => {
    return () => {
      onProctorLockChange?.(false);
    };
  }, [onProctorLockChange]);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const keysByQuestionId = useMemo(() => {
    const map = new Map<string, ExamQuestionKey>();
    for (const k of examQuestionKeys) {
      map.set(k.questionId || k.id, k);
    }
    return map;
  }, [examQuestionKeys]);

  const questionsById = useMemo(() => {
    const map = new Map<string, ExamQuestion>();
    for (const q of examQuestions) {
      map.set(q.id, q);
    }
    return map;
  }, [examQuestions]);

  const defaultRubric = useMemo(
    () => examRubrics[0] || buildDefaultHifziTajwiidRubric(user.uid),
    [examRubrics, user.uid]
  );

  // =========================================================================
  // 1. EXAM PLAYER & OFFLINE PACKAGE / SYNC STATE
  // =========================================================================
  const selectableStudents = useMemo(() => {
    if (user.role === 'guardian' && user.linkedStudentIds?.length) {
      return students.filter((s) => user.linkedStudentIds.includes(s.id));
    }
    return students.filter((s) => s.status === 'active');
  }, [students, user.role, user.linkedStudentIds]);

  const [playerStudentId, setPlayerStudentId] = useState<string>(
    () => selectableStudents[0]?.id || ''
  );
  useEffect(() => {
    if (!playerStudentId && selectableStudents[0]?.id) {
      setPlayerStudentId(selectableStudents[0].id);
    }
  }, [playerStudentId, selectableStudents]);

  const [playerLangMode, setPlayerLangMode] = useState<'om' | 'en' | 'both'>('both');
  const [playerAnswers, setPlayerAnswers] = useState<Record<string, string | string[] | number>>({});
  const [flaggedQuestionIds, setFlaggedQuestionIds] = useState<string[]>([]);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);
  const [studentFullNameInput, setStudentFullNameInput] = useState<string>('');
  const [studentIdNumberInput, setStudentIdNumberInput] = useState<string>('');
  const [activeTokenId, setActiveTokenId] = useState<string | null>(null);
  const [answerEvents, setAnswerEvents] = useState<AnswerEvent[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [submittingExam, setSubmittingExam] = useState(false);

  // Anti-cheating & Exam Navigator states
  const [focusEventsCount, setFocusEventsCount] = useState<number>(0);
  const [focusViolationLogs, setFocusViolationLogs] = useState<FocusViolationLog[]>([]);
  const [fullscreenActivated, setFullscreenActivated] = useState<boolean>(false);
  const [sessionNonce, setSessionNonce] = useState<number>(0);
  const [showReviewModal, setShowReviewModal] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);
  const [pendingDeleteExam, setPendingDeleteExam] = useState<{ id: string; title: string } | null>(null);
  const [deletingExamBusy, setDeletingExamBusy] = useState<boolean>(false);
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(null);
  const [auditPlaybackAttempt, setAuditPlaybackAttempt] = useState<ExamAttempt | null>(null);

  const focusCountRef = useRef<number>(0);
  const focusLogsRef = useRef<FocusViolationLog[]>([]);

  // Sync Student Full Name & ID Number defaults when selected student changes (unless token-locked)
  useEffect(() => {
    if (activeTokenId) return;
    const stu = students.find((s) => s.id === playerStudentId);
    if (stu) {
      setStudentFullNameInput((prev) => prev || stu.fullName || '');
      setStudentIdNumberInput((prev) => prev || stu.code || '');
    } else if (!studentFullNameInput && user.displayName) {
      setStudentFullNameInput(user.displayName);
    }
  }, [playerStudentId, students, activeTokenId, user.displayName, studentFullNameInput]);

  // Leave warning when an exam attempt is active
  useEffect(() => {
    if (!activeProjection || !examSessionStarted || lastReceipt) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [activeProjection, examSessionStarted, lastReceipt]);

  // Countdown timer runs once exam session starts
  useEffect(() => {
    if (!activeProjection || !examSessionStarted || lastReceipt || secondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeProjection, examSessionStarted, lastReceipt, secondsLeft]);

  const draftStorageKey = activeProjection
    ? buildExamDraftStorageKey(
        activeProjection.examId,
        activeProjection.examVersion,
        playerStudentId || user.uid
      )
    : '';
  const activeRecoveryKey = buildActiveExamRecoveryKey(user.uid);
  const autoRestoredSessionRef = useRef<boolean>(false);

  const startOnlineSitting = (
    proj: ExamProjection,
    overrideStudent?: { id?: string; name?: string; code?: string; resumeSession?: boolean }
  ) => {
    const stuId = overrideStudent?.id || playerStudentId || user.uid;
    const stuRecord = students.find((s) => s.id === stuId);
    const resolvedName = overrideStudent?.name || stuRecord?.fullName || studentFullNameInput || user.displayName || '';
    const resolvedCode = overrideStudent?.code || stuRecord?.code || studentIdNumberInput || '';
    const key = buildExamDraftStorageKey(proj.examId, proj.examVersion, stuId);
    let restoredAnswers: Record<string, string | string[] | number> = {};
    let restoredEvents: AnswerEvent[] = [];
    let restoredFlags: string[] = [];
    let restoredName = resolvedName;
    let restoredCode = resolvedCode;
    let restoredSecondsLeft = Math.max(5, proj.timeLimitMinutes) * 60;
    let restoredStarted = Boolean(overrideStudent?.resumeSession);
    let restoredStartedAt: string | null = null;
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.answers) restoredAnswers = parsed.answers;
        if (Array.isArray(parsed.events)) restoredEvents = parsed.events;
        if (Array.isArray(parsed.flaggedQuestionIds)) restoredFlags = parsed.flaggedQuestionIds;
        if (typeof parsed.studentFullName === 'string' && parsed.studentFullName.trim()) {
          restoredName = parsed.studentFullName;
        }
        if (typeof parsed.studentIdNumber === 'string' && parsed.studentIdNumber.trim()) {
          restoredCode = parsed.studentIdNumber;
        }
        if (
          typeof parsed.secondsLeft === 'number' &&
          Number.isFinite(parsed.secondsLeft) &&
          parsed.secondsLeft > 0
        ) {
          restoredSecondsLeft = Math.min(
            Math.max(5, proj.timeLimitMinutes) * 60,
            Math.max(10, Math.floor(parsed.secondsLeft))
          );
        }
        if (overrideStudent?.resumeSession && typeof parsed.examSessionStarted === 'boolean') {
          restoredStarted = parsed.examSessionStarted;
        }
        if (typeof parsed.startedAt === 'string' && parsed.startedAt.trim()) {
          restoredStartedAt = parsed.startedAt;
        }
      }
    } catch {
      // ignore corrupted draft
    }

    if (restoredStarted && !restoredStartedAt) {
      restoredStartedAt = new Date().toISOString();
    }

    const orderedQuestions = proj.randomizeOrder
      ? proj.questions.slice().sort((a, b) =>
          deterministicHashHex(`${stuId}|${a.id}`).localeCompare(
            deterministicHashHex(`${stuId}|${b.id}`)
          )
        )
      : proj.questions;

    setStudentFullNameInput(restoredName);
    setStudentIdNumberInput(restoredCode);
    setActiveProjection({ ...proj, questions: orderedQuestions });
    setProctorModeSessionEnabled(proj.antiCheatingEnabled !== false);
    setExamSessionStarted(restoredStarted);
    setSessionStartedAt(restoredStartedAt);
    setPlayerAnswers(restoredAnswers);
    setFlaggedQuestionIds(restoredFlags);
    setCurrentQuestionIndex(0);
    setAnswerEvents(restoredEvents);
    setSecondsLeft(restoredSecondsLeft);
    setFocusEventsCount(0);
    setFocusViolationLogs([]);
    focusCountRef.current = 0;
    focusLogsRef.current = [];
    setFullscreenActivated(false);
    setSessionNonce((n) => n + 1);
    setShowReviewModal(false);
    setMobileNavOpen(false);
    setLastReceipt(null);
    setErrorMsg(null);
  };

  // Auto-restore active exam sitting from localStorage if the browser reloaded mid-exam
  useEffect(() => {
    if (autoRestoredSessionRef.current || activeProjection || initialExamId || examProjections.length === 0) {
      return;
    }
    try {
      const rawRecovery = localStorage.getItem(activeRecoveryKey);
      if (!rawRecovery) return;
      const recovery = JSON.parse(rawRecovery) as {
        examId?: string;
        examVersion?: number;
        studentId?: string;
        examSessionStarted?: boolean;
        playerLangMode?: 'om' | 'en' | 'both';
      };
      if (!recovery.examId) return;
      const matchProj = examProjections.find(
        (p) => (p.examId === recovery.examId || p.id === recovery.examId) && p.status !== 'closed'
      );
      if (!matchProj) return;
      autoRestoredSessionRef.current = true;
      if (recovery.studentId) setPlayerStudentId(recovery.studentId);
      if (recovery.playerLangMode) setPlayerLangMode(recovery.playerLangMode);
      startOnlineSitting(matchProj, {
        id: recovery.studentId,
        resumeSession: Boolean(recovery.examSessionStarted),
      });
      setNotice(`Auto-saved exam progress restored for "${matchProj.titleEn}".`);
    } catch {
      // ignore invalid recovery payload
    }
  }, [activeProjection, initialExamId, examProjections, activeRecoveryKey]);

  // Auto-open deep-linked Student Exam from ?examId=...&examToken=... URL
  const autoOpenedExamRef = useRef<string | null>(null);
  useEffect(() => {
    if (!initialExamId || autoOpenedExamRef.current === initialExamId) return;
    const matchProj = examProjections.find(
      (p) => p.examId === initialExamId || p.id === initialExamId
    );
    if (!matchProj) return;
    autoOpenedExamRef.current = initialExamId;

    const initializeDeepLinkedExam = async () => {
      if (matchProj.status === 'closed') {
        setErrorMsg(`Exam "${matchProj.titleEn}" is currently closed.`);
        return;
      }

      if (initialExamToken) {
        try {
          const tokenSnap = await getDoc(doc(db, 'examShareTokens', initialExamToken));
          if (tokenSnap.exists()) {
            const check = validateStudentExamTokenDoc(
              tokenSnap.data() as Partial<ExamShareToken>,
              matchProj.examId
            );
            if (!check.valid || !check.tokenDoc) {
              setErrorMsg(check.reason || 'Exam token is invalid or expired.');
              return;
            }
            setActiveTokenId(check.tokenDoc.token);
            setPlayerStudentId(check.tokenDoc.studentId);
            startOnlineSitting(matchProj, {
              id: check.tokenDoc.studentId,
              name: check.tokenDoc.studentName,
              code: check.tokenDoc.studentCode,
              resumeSession: true,
            });
            setNotice(
              `Verified student token for ${check.tokenDoc.studentName} (${check.tokenDoc.studentCode}). Click "Qormaat Eegali/Start Exam" when ready.`
            );
            return;
          }
        } catch {
          // If Firestore get fails or token is exam-level shareToken, fall through to projection check
        }

        if (matchProj.shareToken && matchProj.shareToken !== initialExamToken) {
          setErrorMsg('Exam share link token is invalid, expired, or has been revoked.');
          return;
        }
      }

      startOnlineSitting(matchProj, { resumeSession: true });
      setNotice(`Opened shared student exam: ${matchProj.titleEn}`);
    };

    void initializeDeepLinkedExam();
  }, [initialExamId, initialExamToken, examProjections]);

  const persistLocalDraft = useCallback(
    (
      nextAnswers: Record<string, string | string[] | number>,
      nextEvents: AnswerEvent[],
      nextFlags: string[],
      fullName = studentFullNameInput,
      idNum = studentIdNumberInput,
      remainingSec = secondsLeft,
      sessionStarted = examSessionStarted,
      startedAtIso: string | null = sessionStartedAt
    ) => {
      if (!draftStorageKey || !activeProjection) return;
      try {
        localStorage.setItem(
          draftStorageKey,
          JSON.stringify({
            answers: nextAnswers,
            events: nextEvents,
            flaggedQuestionIds: nextFlags,
            studentFullName: fullName,
            studentIdNumber: idNum,
            secondsLeft: remainingSec,
            examSessionStarted: sessionStarted,
            startedAt: startedAtIso,
            updatedAt: new Date().toISOString(),
          })
        );
        localStorage.setItem(
          activeRecoveryKey,
          JSON.stringify({
            examId: activeProjection.examId,
            examVersion: activeProjection.examVersion,
            studentId: playerStudentId || user.uid,
            examSessionStarted: sessionStarted,
            playerLangMode,
            updatedAt: new Date().toISOString(),
          })
        );
      } catch {
        // ignore storage quota errors
      }
    },
    [
      draftStorageKey,
      activeRecoveryKey,
      activeProjection,
      playerStudentId,
      user.uid,
      studentFullNameInput,
      studentIdNumberInput,
      secondsLeft,
      examSessionStarted,
      sessionStartedAt,
      playerLangMode,
    ]
  );

  // Continuous localStorage auto-save across state changes and reload/pagehide
  useEffect(() => {
    if (!activeProjection || lastReceipt) return;
    persistLocalDraft(
      playerAnswers,
      answerEvents,
      flaggedQuestionIds,
      studentFullNameInput,
      studentIdNumberInput,
      secondsLeft,
      examSessionStarted
    );
  }, [
    activeProjection,
    lastReceipt,
    playerAnswers,
    answerEvents,
    flaggedQuestionIds,
    studentFullNameInput,
    studentIdNumberInput,
    examSessionStarted,
    playerLangMode,
    persistLocalDraft,
  ]);

  useEffect(() => {
    if (!activeProjection || !examSessionStarted || lastReceipt) return;
    if (secondsLeft % 5 === 0) {
      persistLocalDraft(playerAnswers, answerEvents, flaggedQuestionIds);
    }
  }, [secondsLeft, activeProjection, examSessionStarted, lastReceipt]);

  useEffect(() => {
    if (!activeProjection || lastReceipt) return;
    const handlePageHide = () => {
      persistLocalDraft(
        playerAnswers,
        answerEvents,
        flaggedQuestionIds,
        studentFullNameInput,
        studentIdNumberInput,
        secondsLeft,
        examSessionStarted
      );
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => window.removeEventListener('pagehide', handlePageHide);
  }, [
    activeProjection,
    lastReceipt,
    playerAnswers,
    answerEvents,
    flaggedQuestionIds,
    studentFullNameInput,
    studentIdNumberInput,
    secondsLeft,
    examSessionStarted,
    persistLocalDraft,
  ]);

  const toggleFlagQuestion = (questionId: string) => {
    const nextFlags = flaggedQuestionIds.includes(questionId)
      ? flaggedQuestionIds.filter((id) => id !== questionId)
      : [...flaggedQuestionIds, questionId];
    setFlaggedQuestionIds(nextFlags);
    persistLocalDraft(playerAnswers, answerEvents, nextFlags);
  };

  const recordAnswerChange = (questionId: string, value: string | string[] | number) => {
    const nextAnswers = { ...playerAnswers, [questionId]: value };
    setPlayerAnswers(nextAnswers);

    const prevHash =
      answerEvents.length > 0 ? answerEvents[answerEvents.length - 1].hash : 'GENESIS';
    const seq = answerEvents.length + 1;
    const timestamp = new Date().toISOString();
    const eventId = `ev_${seq}_${Math.random().toString(36).slice(2, 8)}`;
    const hash = computeAnswerEventHash({
      prevHash,
      eventId,
      seq,
      timestamp,
      questionId,
      response: value,
    });
    const nextEvents: AnswerEvent[] = [
      ...answerEvents,
      { eventId, seq, timestamp, questionId, response: value, prevHash, hash },
    ];
    setAnswerEvents(nextEvents);
    persistLocalDraft(nextAnswers, nextEvents, flaggedQuestionIds);
  };

  const handleSaveCloudDraft = async () => {
    if (!activeProjection) return;
    const stu = students.find((s) => s.id === playerStudentId);
    const resolvedFullName = studentFullNameInput.trim() || stu?.fullName || user.displayName;
    const resolvedIdNumber = studentIdNumberInput.trim() || stu?.code || 'AFQ-STU';
    const attemptId = `att_${activeProjection.examId}_v${activeProjection.examVersion}_${stu?.id || user.uid}`;
    const now = new Date().toISOString();
    try {
      await setDoc(
        doc(db, 'examAttempts', attemptId),
        {
          id: attemptId,
          examId: activeProjection.examId,
          examVersion: activeProjection.examVersion,
          examTitle: activeProjection.titleEn,
          studentId: stu?.id || user.uid,
          studentCode: resolvedIdNumber,
          studentName: resolvedFullName,
          studentFullName: resolvedFullName,
          studentIdNumber: resolvedIdNumber,
          flaggedQuestionIds,
          focusEventsCount: focusCountRef.current,
          focusViolationLogs: focusLogsRef.current,
          actorUid: user.uid,
          mode: 'online',
          status: 'in_progress',
          answers: playerAnswers,
          autoMarks: 0,
          manualMarks: 0,
          totalMarks: 0,
          maximumMarks: activeProjection.totalMarks,
          percentage: 0,
          gradeBand: 'Pending',
          idempotencyKey: attemptId,
          eventChainHeadHash:
            answerEvents.length > 0 ? answerEvents[answerEvents.length - 1].hash : 'GENESIS',
          eventCount: answerEvents.length,
          answerEvents,
          integrityFlags:
            focusCountRef.current > 0 ? [`focus_events_${focusCountRef.current}`] : [],
          startedAt: sessionStartedAt || now,
          updatedAt: now,
        },
        { merge: true }
      );
      setNotice('Autosaved exam progress to localStorage and Firestore.');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Saved locally (cloud draft sync paused offline).'
      );
    }
  };

  const handleSubmitAttempt = useCallback(
    async (opts?: { autoSubmittedByViolation?: boolean }) => {
      if (!activeProjection) return;
      const stu = students.find((s) => s.id === playerStudentId);
      const trimmedName =
        studentFullNameInput.trim() ||
        (opts?.autoSubmittedByViolation ? stu?.fullName || user.displayName : '');
      const trimmedIdNumber =
        studentIdNumberInput.trim() ||
        (opts?.autoSubmittedByViolation ? stu?.code || user.uid.slice(0, 10).toUpperCase() : '');

      if (!trimmedName || !trimmedIdNumber) {
        setShowReviewModal(false);
        setErrorMsg(
          'Student Full Name and Student ID Number are mandatory before submitting your exam.'
        );
        return;
      }

      const stuId = stu?.id || user.uid;
      const attemptId = `att_${activeProjection.examId}_v${activeProjection.examVersion}_${stuId}`;
      const existingSubmitted = examAttempts.find(
        (a) => a.id === attemptId && a.status !== 'in_progress'
      );
      if (existingSubmitted) {
        setLastReceipt({
          receiptCode: existingSubmitted.receiptCode || existingSubmitted.idempotencyKey,
          status: existingSubmitted.status,
          autoMarks: existingSubmitted.autoMarks,
          maxMarks: existingSubmitted.maximumMarks,
          manualPending: Boolean(existingSubmitted.gradingResult?.manualPending),
        });
        setShowReviewModal(false);
        setNotice(
          `Idempotent receipt returned for existing submission (${existingSubmitted.receiptCode || attemptId}).`
        );
        return;
      }

      setSubmittingExam(true);
      setErrorMsg(null);
      try {
        const headers = await getBearerHeaders();
        const now = new Date().toISOString();

        const res = await fetch('/api/v1/examinations/grade', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            questions: activeProjection.questions.map((q) => ({
              id: q.id,
              type: q.type,
              maxMarks: q.maxMarks,
            })),
            questionKeys: isStaffMarker ? examQuestionKeys : [],
            answers: playerAnswers,
            gradingScale: settings.gradingScale,
            language: lang,
            idempotencyKey: attemptId,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Submission failed');
        const grading = json.gradingResult;
        const status = grading.manualPending ? 'submitted' : 'marked';

        const recordedFocusCount = focusCountRef.current;
        const recordedLogs = focusLogsRef.current;
        const integrityFlags = [
          ...(recordedFocusCount > 0 ? [`focus_events:${recordedFocusCount}`] : []),
          ...(opts?.autoSubmittedByViolation ? ['auto_submitted_tab_switch_limit'] : []),
        ];

        await setDoc(
          doc(db, 'examAttempts', attemptId),
          {
            id: attemptId,
            examId: activeProjection.examId,
            examVersion: activeProjection.examVersion,
            examTitle: activeProjection.titleEn,
            studentId: stuId,
            studentCode: trimmedIdNumber,
            studentName: trimmedName,
            studentFullName: trimmedName,
            studentIdNumber: trimmedIdNumber,
            flaggedQuestionIds,
            focusEventsCount: recordedFocusCount,
            focusViolationLogs: recordedLogs,
            actorUid: user.uid,
            mode: 'online',
            status,
            answers: playerAnswers,
            gradingResult: grading,
            autoMarks: grading.rawMarks,
            manualMarks: 0,
            totalMarks: grading.rawMarks,
            maximumMarks: grading.maximumMarks || activeProjection.totalMarks,
            percentage: grading.percentage,
            gradeBand: grading.gradeBand,
            idempotencyKey: attemptId,
            receiptCode: json.receiptCode,
            eventChainHeadHash:
              answerEvents.length > 0 ? answerEvents[answerEvents.length - 1].hash : 'GENESIS',
            eventCount: answerEvents.length,
            answerEvents,
            integrityFlags,
            startedAt: sessionStartedAt || now,
            submittedAt: now,
            updatedAt: now,
          },
          { merge: true }
        );

        if (activeTokenId) {
          await updateDoc(doc(db, 'examShareTokens', activeTokenId), {
            used: true,
            usedAt: now,
            usedByUid: user.uid,
          }).catch(() => undefined);
        }

        if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen().catch(() => undefined);
        }

        setShowReviewModal(false);
        setLastReceipt({
          receiptCode: json.receiptCode,
          status,
          autoMarks: grading.rawMarks,
          maxMarks: grading.maximumMarks || activeProjection.totalMarks,
          manualPending: Boolean(grading.manualPending),
        });
        if (draftStorageKey) localStorage.removeItem(draftStorageKey);
        localStorage.removeItem(activeRecoveryKey);
        setNotice(
          opts?.autoSubmittedByViolation
            ? `Exam auto-submitted after reaching ${FOCUS_VIOLATION_AUTO_SUBMIT_THRESHOLD} focus violations. Receipt: ${json.receiptCode}`
            : `Exam submitted cleanly! Receipt: ${json.receiptCode}`
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Exam submission failed');
      } finally {
        setSubmittingExam(false);
      }
    },
    [
      activeProjection,
      students,
      playerStudentId,
      studentFullNameInput,
      studentIdNumberInput,
      user.displayName,
      user.uid,
      examAttempts,
      isStaffMarker,
      examQuestionKeys,
      playerAnswers,
      settings.gradingScale,
      lang,
      flaggedQuestionIds,
      answerEvents,
      sessionStartedAt,
      activeTokenId,
      draftStorageKey,
      activeRecoveryKey,
    ]
  );

  // Trigger Full-Screen & unlock active exam paper from the Intro Gate
  const handleStartExamSession = async () => {
    if (!activeProjection) return;
    if (!studentFullNameInput.trim() || !studentIdNumberInput.trim()) {
      setErrorMsg(
        'Please fill in Student Full Name and Student ID Number before starting the exam.'
      );
      return;
    }
    setErrorMsg(null);
    const antiCheatingOn = effectiveProctorMode;
    if (
      antiCheatingOn &&
      typeof document !== 'undefined' &&
      document.documentElement?.requestFullscreen
    ) {
      try {
        await document.documentElement.requestFullscreen();
        setFullscreenActivated(Boolean(document.fullscreenElement));
      } catch {
        // Mobile / restricted iFrames may decline requestFullscreen — continue gracefully
        setFullscreenActivated(false);
      }
    } else {
      setFullscreenActivated(false);
    }
    const startedIso = sessionStartedAt || new Date().toISOString();
    setSessionStartedAt(startedIso);
    setExamSessionStarted(true);
    persistLocalDraft(
      playerAnswers,
      answerEvents,
      flaggedQuestionIds,
      studentFullNameInput,
      studentIdNumberInput,
      secondsLeft,
      true,
      startedIso
    );
  };

  // Remove Exam completely from Website (Projection + Blueprint + Share Tokens)
  const handleConfirmRemoveExam = async () => {
    if (!pendingDeleteExam) return;
    const examId = pendingDeleteExam.id;
    setDeletingExamBusy(true);
    setErrorMsg(null);
    try {
      await deleteDoc(doc(db, 'examProjections', examId)).catch(() => undefined);
      await deleteDoc(doc(db, 'examBlueprints', examId)).catch(() => undefined);
      const tokenSnap = await getDocs(
        query(collection(db, 'examShareTokens'), where('examId', '==', examId))
      ).catch(() => null);
      if (tokenSnap) {
        for (const tkDoc of tokenSnap.docs) {
          await deleteDoc(doc(db, 'examShareTokens', tkDoc.id)).catch(() => undefined);
        }
      }
      if (activeProjection?.examId === examId || activeProjection?.id === examId) {
        localStorage.removeItem(activeRecoveryKey);
        setActiveProjection(null);
        setExamSessionStarted(false);
      }
      if (sharePanelExamId === examId) {
        setSharePanelExamId(null);
      }
      await logAuditEvent({
        actorRole: user.role,
        action: 'DELETE_EXAM',
        entity: 'examProjections',
        entityId: examId,
        summary: `Removed exam "${pendingDeleteExam.title}" from website and active projections.`,
      });
      setNotice(`Removed exam "${pendingDeleteExam.title}" from the website.`);
      setPendingDeleteExam(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `examProjections/${examId}`);
    } finally {
      setDeletingExamBusy(false);
    }
  };

  // Track visible question card in scrollable feed for active outline indicator
  useEffect(() => {
    if (!activeProjection || !examSessionStarted) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idxAttr = entry.target.getAttribute('data-question-idx');
            if (idxAttr !== null) {
              const parsedIdx = Number(idxAttr);
              if (Number.isFinite(parsedIdx)) {
                setCurrentQuestionIndex(parsedIdx);
              }
            }
          }
        }
      },
      { rootMargin: '-25% 0px -55% 0px', threshold: 0.1 }
    );
    for (const q of activeProjection.questions) {
      const el = document.getElementById(`exam-q-card-${q.id}`);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [activeProjection, examSessionStarted]);

  const scrollToQuestionCard = (questionId: string, idx: number) => {
    setCurrentQuestionIndex(idx);
    setMobileNavOpen(false);
    const el = document.getElementById(`exam-q-card-${questionId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // =========================================================================
  // 2. QUESTION BANKS, SEPARATED KEYS & EXAM BLUEPRINTS STATE
  // =========================================================================
  const [bankTitleEn, setBankTitleEn] = useState('');
  const [bankTitleOm, setBankTitleOm] = useState('');
  const [bankSubject, setBankSubject] = useState("Qur'an & Tajwiid");
  const [selectedBankId, setSelectedBankId] = useState(() => questionBanks[0]?.id || '');

  useEffect(() => {
    if (!selectedBankId && questionBanks[0]?.id) setSelectedBankId(questionBanks[0].id);
  }, [selectedBankId, questionBanks]);

  const [qType, setQType] = useState<QuestionType>('mcq');
  const [qDifficulty, setQDifficulty] = useState<DifficultyLevel>('intermediate');
  const [qStatus, setQStatus] = useState<QuestionStatus>('approved');
  const [qPromptEn, setQPromptEn] = useState('');
  const [qPromptOm, setQPromptOm] = useState('');
  const [qMaxMarks, setQMaxMarks] = useState('10');
  const [qOptAEn, setQOptAEn] = useState('');
  const [qOptAOm, setQOptAOm] = useState('');
  const [qOptBEn, setQOptBEn] = useState('');
  const [qOptBOm, setQOptBOm] = useState('');
  const [qOptCEn, setQOptCEn] = useState('');
  const [qOptCOm, setQOptCOm] = useState('');
  const [qOptDEn, setQOptDEn] = useState('');
  const [qOptDOm, setQOptDOm] = useState('');
  const [qOptEEn, setQOptEEn] = useState('');
  const [qOptEOm, setQOptEOm] = useState('');
  const [qCorrectOpt, setQCorrectOpt] = useState('opt_a');
  const [qNumericTarget, setQNumericTarget] = useState('6');
  const [qMarkerNotes, setQMarkerNotes] = useState('');

  const [bpTitleEn, setBpTitleEn] = useState('');
  const [bpTitleOm, setBpTitleOm] = useState('');
  const [bpSubject, setBpSubject] = useState("Qur'an & Tajwiid");
  const [bpTimeLimit, setBpTimeLimit] = useState('45');
  const [bpOfflineEnabled, setBpOfflineEnabled] = useState(true);
  const [bpRandomize, setBpRandomize] = useState(false);
  const [bpAntiCheatingEnabled, setBpAntiCheatingEnabled] = useState(true);
  const [bpSelectedQIds, setBpSelectedQIds] = useState<string[]>([]);
  const [bpQuestionFilter, setBpQuestionFilter] = useState<'approved' | 'all'>('approved');
  const [bpTargetBlueprintId, setBpTargetBlueprintId] = useState<string>('');
  const [bpBatchBusy, setBpBatchBusy] = useState(false);

  // AI Academic Co-Pilot Bilingual Exam Generator
  const [aiTopic, setAiTopic] = useState("Ahkaam An-Noon As-Saakinah & Tanween");
  const [aiBilingualPair, setAiBilingualPair] = useState<
    'Arabic + English' | 'Arabic + Afaan Oromoo' | 'English + Afaan Oromoo'
  >('Arabic + English');
  const [aiQuestionCount, setAiQuestionCount] = useState(3);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiGeneratedList, setAiGeneratedList] = useState<AiGeneratedExamQuestionItem[]>([]);
  const [aiGenError, setAiGenError] = useState<string | null>(null);
  const [aiImporting, setAiImporting] = useState(false);

  const handleGenerateAiQuestions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiTopic.trim()) return;
    setAiGenerating(true);
    setAiGenError(null);
    try {
      const headers = await getBearerHeaders();
      const res = await fetch('/api/v1/ai/exam-generator', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          topic: aiTopic.trim(),
          bilingualPair: aiBilingualPair,
          questionCount: aiQuestionCount,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        questions?: AiGeneratedExamQuestionItem[];
        error?: string;
      };
      if (!res.ok) {
        setAiGenError(`${res.status}: ${json.error || 'AI Exam Co-Pilot generation failed.'}`);
        return;
      }
      setAiGeneratedList(Array.isArray(json.questions) ? json.questions : []);
    } catch (err) {
      setAiGenError(err instanceof Error ? err.message : 'AI Exam Co-Pilot request failed.');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleImportAiQuestions = async () => {
    if (aiGeneratedList.length === 0) return;
    setAiImporting(true);
    setAiGenError(null);
    const now = new Date().toISOString();
    const bankId = selectedBankId || 'default-bank';
    try {
      let imported = 0;
      for (const item of aiGeneratedList) {
        const qTypeVal: QuestionType =
          item.question_type && ['mcq', 'short', 'oral'].includes(item.question_type)
            ? item.question_type
            : 'short';
        const qRef = await addDoc(collection(db, 'examQuestions'), {
          bankId,
          type: qTypeVal,
          version: 1,
          status: 'approved',
          difficulty: 'intermediate',
          promptEn: item.question_primary.trim(),
          promptOm:
            aiBilingualPair.includes('Afaan Oromoo')
              ? item.question_primary.trim()
              : item.question_primary.trim(),
          promptAr: item.question_arabic.trim(),
          ...(qTypeVal === 'mcq'
            ? {
                options: [
                  { id: 'opt_a', textEn: 'Option A', textOm: 'Filannoo A' },
                  { id: 'opt_b', textEn: 'Option B', textOm: 'Filannoo B' },
                  { id: 'opt_c', textEn: 'Option C', textOm: 'Filannoo C' },
                ],
              }
            : {}),
          maxMarks: Math.max(1, Math.min(50, Math.round(Number(item.marks) || 5))),
          tags: ['ai_copilot', aiBilingualPair],
          createdBy: user.uid,
          createdAt: now,
          updatedAt: now,
        });
        await setDoc(doc(db, 'examQuestionKeys', qRef.id), {
          questionId: qRef.id,
          ...(qTypeVal === 'mcq' ? { correctOptionId: 'opt_a' } : {}),
          markerGuidanceEn: `AI Co-Pilot (${aiBilingualPair}) prompt: ${item.question_arabic.slice(0, 140)}`,
          updatedBy: user.uid,
          updatedAt: now,
        });
        imported += 1;
      }
      setAiGeneratedList([]);
      setNotice(`Imported ${imported} bilingual AI Co-Pilot question(s) into Question Bank.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'examQuestions');
    } finally {
      setAiImporting(false);
    }
  };

  const bpVisibleQuestions = useMemo(
    () =>
      bpQuestionFilter === 'all'
        ? examQuestions
        : examQuestions.filter((q) => q.status === 'approved'),
    [examQuestions, bpQuestionFilter]
  );

  useEffect(() => {
    if (examBlueprints.length > 0 && !examBlueprints.some((b) => b.id === bpTargetBlueprintId)) {
      setBpTargetBlueprintId(examBlueprints[0].id);
    } else if (examBlueprints.length === 0 && bpTargetBlueprintId) {
      setBpTargetBlueprintId('');
    }
  }, [examBlueprints, bpTargetBlueprintId]);

  const handleCreateBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bankTitleEn.trim()) return;
    const now = new Date().toISOString();
    try {
      const ref = await addDoc(collection(db, 'questionBanks'), {
        titleEn: bankTitleEn.trim(),
        titleOm: bankTitleOm.trim() || bankTitleEn.trim(),
        subject: bankSubject.trim() || "Qur'an",
        track: 'full_hifz',
        defaultLanguage: lang,
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      setSelectedBankId(ref.id);
      setBankTitleEn('');
      setBankTitleOm('');
      setNotice('Question bank created.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'questionBanks');
    }
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qPromptEn.trim()) return;
    const now = new Date().toISOString();
    const bankId = selectedBankId || 'default-bank';
    const maxMarks = Math.max(0.5, Number(qMaxMarks) || 10);

    let options: QuestionChoice[] | undefined;
    if (qType === 'mcq' || qType === 'multi_select') {
      options = [
        { id: 'opt_a', textEn: qOptAEn.trim() || 'Option A', textOm: qOptAOm.trim() || qOptAEn.trim() || 'Filannoo A' },
        { id: 'opt_b', textEn: qOptBEn.trim() || 'Option B', textOm: qOptBOm.trim() || qOptBEn.trim() || 'Filannoo B' },
        ...(qOptCEn.trim()
          ? [{ id: 'opt_c', textEn: qOptCEn.trim(), textOm: qOptCOm.trim() || qOptCEn.trim() }]
          : []),
        ...(qOptDEn.trim()
          ? [{ id: 'opt_d', textEn: qOptDEn.trim(), textOm: qOptDOm.trim() || qOptDEn.trim() }]
          : []),
        ...(qOptEEn.trim()
          ? [{ id: 'opt_e', textEn: qOptEEn.trim(), textOm: qOptEOm.trim() || qOptEEn.trim() }]
          : []),
      ];
    } else if (qType === 'true_false') {
      options = [
        { id: 'true', textEn: 'True', textOm: 'Dhugaa' },
        { id: 'false', textEn: 'False', textOm: 'Soba' },
      ];
    }

    try {
      // 1. Client-safe stem & choices ONLY — zero answer keys inside examQuestions!
      const qRef = await addDoc(collection(db, 'examQuestions'), {
        bankId,
        type: qType,
        version: 1,
        status: qStatus,
        difficulty: qDifficulty,
        promptEn: qPromptEn.trim(),
        promptOm: qPromptOm.trim() || qPromptEn.trim(),
        ...(options ? { options } : {}),
        maxMarks,
        tags: [qType, qDifficulty],
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
      });

      // 2. Private answer key stored separately in examQuestionKeys (staff-only)
      await setDoc(doc(db, 'examQuestionKeys', qRef.id), {
        questionId: qRef.id,
        ...(qType === 'mcq' || qType === 'true_false' ? { correctOptionId: qCorrectOpt } : {}),
        ...(qType === 'multi_select' ? { correctOptionIds: [qCorrectOpt] } : {}),
        ...(qType === 'numeric'
          ? { numericTarget: Number(qNumericTarget) || 0, numericTolerance: 0 }
          : {}),
        markerGuidanceEn: qMarkerNotes.trim(),
        updatedBy: user.uid,
        updatedAt: now,
      });

      setQPromptEn('');
      setQPromptOm('');
      setQOptAEn('');
      setQOptAOm('');
      setQOptBEn('');
      setQOptBOm('');
      setQOptCEn('');
      setQOptCOm('');
      setQOptDEn('');
      setQOptDOm('');
      setQOptEEn('');
      setQOptEOm('');
      setQMarkerNotes('');
      setNotice('Question (up to Option E) saved with separated private Answer Key.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'examQuestions');
    }
  };

  const handleCreateBlueprint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bpTitleEn.trim() || bpSelectedQIds.length === 0) {
      setErrorMsg('Provide an exam title and select at least 1 question.');
      return;
    }
    const now = new Date().toISOString();
    const refs = bpSelectedQIds.map((qId, idx) => ({
      questionId: qId,
      order: idx + 1,
      maxMarks: questionsById.get(qId)?.maxMarks || 10,
    }));
    const totalMarks = refs.reduce((a, b) => a + b.maxMarks, 0);

    try {
      const ref = await addDoc(collection(db, 'examBlueprints'), {
        titleEn: bpTitleEn.trim(),
        titleOm: bpTitleOm.trim() || bpTitleEn.trim(),
        subject: bpSubject.trim() || "Qur'an",
        track: 'full_hifz',
        academicYear: settings.activeAcademicYear,
        term: settings.activeTerm || 'Term 1',
        status: 'draft' as ExamStatus,
        version: 1,
        timeLimitMinutes: Math.max(5, Number(bpTimeLimit) || 45),
        offlineEnabled: bpOfflineEnabled,
        randomizeOrder: bpRandomize,
        antiCheatingEnabled: bpAntiCheatingEnabled,
        showInstantExplanationAfterSubmit: false,
        rubricId: defaultRubric.id,
        questionRefs: refs,
        totalMarks,
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'CREATE_EXAM_BLUEPRINT',
        entity: 'examBlueprints',
        entityId: ref.id,
        summary: `Created exam blueprint ${bpTitleEn.trim()} (${refs.length} questions, ${totalMarks} marks, Anti-Cheating: ${bpAntiCheatingEnabled ? 'ON' : 'OFF'})`,
      });
      setBpTitleEn('');
      setBpTitleOm('');
      setBpSelectedQIds([]);
      setNotice('Exam blueprint saved as Draft.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'examBlueprints');
    }
  };

  const handleSelectAllBpQuestions = () => {
    setBpSelectedQIds(bpVisibleQuestions.map((q) => q.id));
  };

  const handleClearBpSelection = () => {
    setBpSelectedQIds([]);
  };

  const handleBulkToggleQuestionStatus = async (nextStatus: QuestionStatus) => {
    if (bpSelectedQIds.length === 0) return;
    setBpBatchBusy(true);
    setErrorMsg(null);
    const now = new Date().toISOString();
    try {
      const uniqueIds = Array.from(new Set(bpSelectedQIds));
      for (let i = 0; i < uniqueIds.length; i += 400) {
        const chunk = uniqueIds.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const qId of chunk) {
          batch.update(doc(db, 'examQuestions', qId), {
            status: nextStatus,
            updatedAt: now,
          });
        }
        await batch.commit();
      }
      await logAuditEvent({
        actorRole: user.role,
        action: 'BULK_UPDATE_QUESTION_STATUS',
        entity: 'examQuestions',
        entityId: uniqueIds[0],
        summary: `Updated ${uniqueIds.length} exam question(s) status to "${nextStatus}"`,
      });
      setNotice(`Updated ${uniqueIds.length} selected question(s) to ${nextStatus.toUpperCase()}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'examQuestions');
    } finally {
      setBpBatchBusy(false);
    }
  };

  const handleBulkAssignToBlueprint = async () => {
    const targetBp = examBlueprints.find((b) => b.id === bpTargetBlueprintId);
    if (!targetBp || bpSelectedQIds.length === 0) return;
    setBpBatchBusy(true);
    setErrorMsg(null);
    const now = new Date().toISOString();
    try {
      const merged = mergeQuestionsIntoBlueprint(targetBp, bpSelectedQIds, questionsById);
      await updateDoc(doc(db, 'examBlueprints', targetBp.id), {
        questionRefs: merged.questionRefs,
        totalMarks: merged.totalMarks,
        updatedAt: now,
      });
      if (targetBp.status === 'open' || targetBp.status === 'scheduled') {
        const projection = buildStudentExamProjection({
          blueprint: {
            ...targetBp,
            questionRefs: merged.questionRefs,
            totalMarks: merged.totalMarks,
          },
          questionsById,
          rubric: defaultRubric,
        });
        await setDoc(doc(db, 'examProjections', targetBp.id), projection);
      }
      await logAuditEvent({
        actorRole: user.role,
        action: 'BULK_ASSIGN_BLUEPRINT_QUESTIONS',
        entity: 'examBlueprints',
        entityId: targetBp.id,
        summary: `Bulk-assigned ${merged.addedCount} new question(s) to "${targetBp.titleEn}" (${merged.questionRefs.length} total Qs, ${merged.totalMarks} marks)`,
      });
      setNotice(
        merged.addedCount > 0
          ? `Assigned ${merged.addedCount} question(s) to "${targetBp.titleEn}" (${merged.totalMarks} total marks).`
          : `All ${bpSelectedQIds.length} selected question(s) are already in "${targetBp.titleEn}".`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `examBlueprints/${targetBp.id}`);
    } finally {
      setBpBatchBusy(false);
    }
  };

  const handleBulkRemoveFromBlueprint = async () => {
    const targetBp = examBlueprints.find((b) => b.id === bpTargetBlueprintId);
    if (!targetBp || bpSelectedQIds.length === 0) return;
    setBpBatchBusy(true);
    setErrorMsg(null);
    const now = new Date().toISOString();
    try {
      const stripped = removeQuestionsFromBlueprint(targetBp, bpSelectedQIds);
      await updateDoc(doc(db, 'examBlueprints', targetBp.id), {
        questionRefs: stripped.questionRefs,
        totalMarks: stripped.totalMarks,
        updatedAt: now,
      });
      if (targetBp.status === 'open' || targetBp.status === 'scheduled') {
        const projection = buildStudentExamProjection({
          blueprint: {
            ...targetBp,
            questionRefs: stripped.questionRefs,
            totalMarks: stripped.totalMarks,
          },
          questionsById,
          rubric: defaultRubric,
        });
        await setDoc(doc(db, 'examProjections', targetBp.id), projection);
      }
      await logAuditEvent({
        actorRole: user.role,
        action: 'BULK_REMOVE_BLUEPRINT_QUESTIONS',
        entity: 'examBlueprints',
        entityId: targetBp.id,
        summary: `Removed ${stripped.removedCount} question(s) from "${targetBp.titleEn}" (${stripped.questionRefs.length} remaining)`,
      });
      setNotice(
        stripped.removedCount > 0
          ? `Removed ${stripped.removedCount} question(s) from "${targetBp.titleEn}".`
          : `None of the selected questions were in "${targetBp.titleEn}".`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `examBlueprints/${targetBp.id}`);
    } finally {
      setBpBatchBusy(false);
    }
  };

  const handleToggleExamAntiCheating = async (examId: string, nextEnabled: boolean, title: string) => {
    const now = new Date().toISOString();
    setProctorModeSessionEnabled(nextEnabled);
    try {
      await updateDoc(doc(db, 'examBlueprints', examId), {
        antiCheatingEnabled: nextEnabled,
        updatedAt: now,
      }).catch(() => undefined);
      await updateDoc(doc(db, 'examProjections', examId), {
        antiCheatingEnabled: nextEnabled,
      }).catch(() => undefined);
      if (activeProjection && (activeProjection.examId === examId || activeProjection.id === examId)) {
        setActiveProjection((prev) =>
          prev ? { ...prev, antiCheatingEnabled: nextEnabled } : prev
        );
        if (!nextEnabled && document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen().catch(() => undefined);
          setFullscreenActivated(false);
        }
      }
      await logAuditEvent({
        actorRole: user.role,
        action: 'TOGGLE_EXAM_ANTI_CHEATING',
        entity: 'examBlueprints',
        entityId: examId,
        summary: `Turned Proctor Mode ${nextEnabled ? 'ON' : 'OFF'} for "${title}"`,
      });
      setNotice(`Proctor Mode turned ${nextEnabled ? 'ON' : 'OFF'} for "${title}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update Proctor Mode setting.');
    }
  };

  const handlePublishBlueprintProjection = async (bp: ExamBlueprint, nextStatus: ExamStatus) => {
    try {
      const now = new Date().toISOString();
      await updateDoc(doc(db, 'examBlueprints', bp.id), {
        status: nextStatus,
        updatedAt: now,
      });
      if (nextStatus === 'open' || nextStatus === 'scheduled') {
        const projection = buildStudentExamProjection({
          blueprint: { ...bp, status: nextStatus },
          questionsById,
          rubric: defaultRubric,
        });
        await setDoc(doc(db, 'examProjections', bp.id), projection);
      }
      await logAuditEvent({
        actorRole: user.role,
        action: 'PUBLISH_EXAM_PROJECTION',
        entity: 'examBlueprints',
        entityId: bp.id,
        summary: `Updated exam blueprint ${bp.titleEn} (v${bp.version}) to ${nextStatus}`,
      });
      setNotice(`Blueprint "${bp.titleEn}" moved to ${nextStatus} (student projection updated without answer keys).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `examBlueprints/${bp.id}`);
    }
  };

  const [showBulkImportModal, setShowBulkImportModal] = useState(false);
  const [sharePanelExamId, setSharePanelExamId] = useState<string | null>(null);
  const [shareTargetStudentId, setShareTargetStudentId] = useState<string>('');
  const [shareTtlHours, setShareTtlHours] = useState<number>(4);
  const [activeGeneratedStudentToken, setActiveGeneratedStudentToken] = useState<ExamShareToken | null>(null);
  const [examShareTokens, setExamShareTokens] = useState<ExamShareToken[]>([]);
  const [shareQrDataUrl, setShareQrDataUrl] = useState<string>('');
  const [copiedExamLinkId, setCopiedExamLinkId] = useState<string | null>(null);

  // Staff subscription to short-lived student exam tokens
  useEffect(() => {
    if (!isStaffMarker) return;
    const unsub = onSnapshot(
      collection(db, 'examShareTokens'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as ExamShareToken)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setExamShareTokens(list);
      },
      () => undefined
    );
    return unsub;
  }, [isStaffMarker]);

  const buildStudentExamShareUrl = (examId: string, token: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/?examId=${encodeURIComponent(examId)}&examToken=${encodeURIComponent(token)}`;
  };

  /**
   * Generates a secure, short-lived Firestore document in `examShareTokens/{token}`
   * for a specific student and returns the deep-link URL `/?examId=X&examToken=Y`.
   */
  const handleGenerateStudentExamToken = async (
    bp: ExamBlueprint,
    studentId: string,
    ttlHours = shareTtlHours
  ) => {
    const stu = students.find((s) => s.id === studentId);
    if (!stu) {
      setErrorMsg('Please select a student first to issue a short-lived student exam token.');
      return;
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + Math.max(1, ttlHours) * 3600 * 1000).toISOString();
    const entropy =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()
        : Math.random().toString(36).slice(2, 12).toUpperCase();
    const token = `AFQ-STK-${deterministicHashHex(`${bp.id}|${stu.id}|${now}|${entropy}`).slice(0, 8).toUpperCase()}-${entropy.slice(0, 4)}`;
    const nextStatus: ExamStatus = bp.status === 'draft' ? 'open' : bp.status;

    try {
      if (bp.status === 'draft') {
        await updateDoc(doc(db, 'examBlueprints', bp.id), {
          status: nextStatus,
          updatedAt: now,
        });
      }

      const projection = buildStudentExamProjection({
        blueprint: { ...bp, status: nextStatus },
        questionsById,
        rubric: defaultRubric,
      });
      await setDoc(doc(db, 'examProjections', bp.id), projection, { merge: true });

      const tokenDoc: ExamShareToken = {
        id: token,
        token,
        examId: bp.id,
        examVersion: bp.version,
        examTitle: bp.titleEn,
        studentId: stu.id,
        studentCode: stu.code,
        studentName: stu.fullName,
        expiresAt,
        used: false,
        revoked: false,
        createdBy: user.uid,
        createdAt: now,
      };
      await setDoc(doc(db, 'examShareTokens', token), tokenDoc);

      await logAuditEvent({
        actorRole: user.role,
        action: 'ISSUE_STUDENT_EXAM_TOKEN',
        entity: 'examShareTokens',
        entityId: token,
        summary: `Issued ${ttlHours}h exam token for ${stu.code} (${stu.fullName}) on ${bp.titleEn}`,
      });

      const shareUrl = buildStudentExamShareUrl(bp.id, token);
      try {
        const qrUrl = await QRCode.toDataURL(shareUrl, {
          width: 220,
          margin: 2,
          color: { dark: '#15803D', light: '#FFFFFF' },
        });
        setShareQrDataUrl(qrUrl);
      } catch {
        setShareQrDataUrl('');
      }
      setActiveGeneratedStudentToken(tokenDoc);
      setShareTargetStudentId(stu.id);
      setSharePanelExamId(bp.id);
      setNotice(`Issued ${ttlHours}h student token link for ${stu.fullName} (${stu.code}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `examShareTokens/${token}`);
    }
  };

  const handleRevokeStudentToken = async (tokenId: string) => {
    try {
      await updateDoc(doc(db, 'examShareTokens', tokenId), { revoked: true });
      setNotice(`Revoked student exam token ${tokenId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `examShareTokens/${tokenId}`);
    }
  };

  const handleGenerateExamShareLink = async (bp: ExamBlueprint, forceNewToken = false) => {
    const now = new Date().toISOString();
    const token =
      !forceNewToken && bp.shareToken
        ? bp.shareToken
        : `${buildVerificationCode('AFQ-EXL')}-${deterministicHashHex(`${bp.id}|${now}`).slice(0, 6).toUpperCase()}`;
    const nextStatus: ExamStatus = bp.status === 'draft' ? 'open' : bp.status;

    try {
      await updateDoc(doc(db, 'examBlueprints', bp.id), {
        status: nextStatus,
        shareToken: token,
        shareEnabled: true,
        shareGeneratedAt: now,
        shareGeneratedBy: user.uid,
        updatedAt: now,
      });

      const projection = buildStudentExamProjection({
        blueprint: { ...bp, status: nextStatus },
        questionsById,
        rubric: defaultRubric,
      });
      await setDoc(
        doc(db, 'examProjections', bp.id),
        {
          ...projection,
          shareToken: token,
          shareEnabled: true,
          shareGeneratedAt: now,
        },
        { merge: true }
      );

      await logAuditEvent({
        actorRole: user.role,
        action: 'GENERATE_STUDENT_EXAM_LINK',
        entity: 'examBlueprints',
        entityId: bp.id,
        summary: `Generated shareable student exam link for ${bp.titleEn} (v${bp.version})`,
      });

      const shareUrl = buildStudentExamShareUrl(bp.id, token);
      try {
        const qrUrl = await QRCode.toDataURL(shareUrl, {
          width: 220,
          margin: 2,
          color: { dark: '#0B3D2E', light: '#FFFFFF' },
        });
        setShareQrDataUrl(qrUrl);
      } catch {
        setShareQrDataUrl('');
      }
      setActiveGeneratedStudentToken(null);
      setSharePanelExamId(bp.id);
      setNotice(`Student exam link active & published for "${bp.titleEn}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `examBlueprints/${bp.id}`);
    }
  };

  const handleOpenExistingSharePanel = async (examId: string, token: string) => {
    const shareUrl = buildStudentExamShareUrl(examId, token);
    try {
      const qrUrl = await QRCode.toDataURL(shareUrl, {
        width: 220,
        margin: 2,
        color: { dark: '#0B3D2E', light: '#FFFFFF' },
      });
      setShareQrDataUrl(qrUrl);
    } catch {
      setShareQrDataUrl('');
    }
    setActiveGeneratedStudentToken(null);
    setSharePanelExamId(examId);
  };

  const handleCopyExamLink = async (examId: string, token: string) => {
    const url = buildStudentExamShareUrl(examId, token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedExamLinkId(`${examId}:${token}`);
      setTimeout(
        () => setCopiedExamLinkId((cur) => (cur === `${examId}:${token}` ? null : cur)),
        2500
      );
    } catch {
      setNotice(`Student Exam Link: ${url}`);
    }
  };

  const handleCloneBlueprintVersion = async (bp: ExamBlueprint) => {
    const now = new Date().toISOString();
    try {
      await addDoc(collection(db, 'examBlueprints'), {
        ...bp,
        titleEn: `${bp.titleEn} (v${bp.version + 1})`,
        version: bp.version + 1,
        status: 'draft',
        shareToken: '',
        shareEnabled: false,
        createdBy: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      setNotice(`Cloned ${bp.titleEn} into editable Draft v${bp.version + 1}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'examBlueprints');
    }
  };

  // =========================================================================
  // 3. MARKING QUEUE, HIFZI/TAJWIID RUBRIC & GEMINI ASSIST STATE
  // =========================================================================
  const [selectedAttemptId, setSelectedAttemptId] = useState<string>('');
  const selectedAttempt = useMemo(
    () => examAttempts.find((a) => a.id === selectedAttemptId) || examAttempts[0] || null,
    [examAttempts, selectedAttemptId]
  );

  const [manualMarksInput, setManualMarksInput] = useState<Record<string, string>>({});
  const [rubricScores, setRubricScores] = useState<Record<string, RubricCriterionScore>>({});
  const [teacherConfidence, setTeacherConfidence] =
    useState<RecitationRubricAssessment['teacherConfidence']>('high');
  const [revisionReason, setRevisionReason] = useState('');
  const [aiSuggestion, setAiSuggestion] = useState<AiRubricSuggestion | null>(null);
  const [aiSuggestLoading, setAiSuggestLoading] = useState(false);

  useEffect(() => {
    if (!selectedAttempt) return;
    const initManual: Record<string, string> = {};
    for (const [k, v] of Object.entries(selectedAttempt.manualQuestionMarks || {})) {
      initManual[k] = String(v);
    }
    setManualMarksInput(initManual);

    const initRubric: Record<string, RubricCriterionScore> = {};
    for (const cr of defaultRubric.criteria) {
      const existing = selectedAttempt.rubricAssessment?.criterionScores?.find(
        (c) => c.criterionId === cr.id
      );
      initRubric[cr.id] = existing || {
        criterionId: cr.id,
        level: 'independent',
        marksAwarded: cr.maxMarks,
        majorErrors: 0,
        minorErrors: 0,
        evidenceNote: '',
      };
    }
    setRubricScores(initRubric);
    setTeacherConfidence(selectedAttempt.rubricAssessment?.teacherConfidence || 'high');
    setAiSuggestion(null);
  }, [selectedAttempt, defaultRubric]);

  const handleRequestAiRubricSuggestion = async (criterionId: string, criterionTitle: string) => {
    if (!selectedAttempt) return;
    setAiSuggestLoading(true);
    setErrorMsg(null);
    try {
      const headers = await getBearerHeaders();
      const firstWrittenAns = Object.values(selectedAttempt.answers || {})
        .map((v) => String(v))
        .join(' | ');
      const obsNote = rubricScores[criterionId]?.evidenceNote || '';
      const res = await fetch('/api/v1/examinations/ai-suggest', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          criterionId,
          criterionTitle,
          studentResponseText: firstWrittenAns || `Attempt ${selectedAttempt.id} recitation evaluation`,
          teacherObservationNotes: obsNote || `Major errors: ${rubricScores[criterionId]?.majorErrors || 0}, Minor errors: ${rubricScores[criterionId]?.minorErrors || 0}`,
          validCriterionIds: defaultRubric.criteria.map((c) => c.id),
          language: lang,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'AI suggestion failed');
      setAiSuggestion(json.suggestion);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI draft suggestion error');
    } finally {
      setAiSuggestLoading(false);
    }
  };

  const handleAcceptAiSuggestion = () => {
    if (!aiSuggestion) return;
    const criterion = defaultRubric.criteria.find((c) => c.id === aiSuggestion.criterionId);
    if (!criterion) return;
    const levelMap: Record<AiRubricSuggestion['level'], RubricProficiencyLevel> = {
      '4': 'independent',
      '3': 'with_prompt',
      '2': 'inconsistent',
      '1': 'inconsistent',
      '0': 'not_demonstrated',
    };
    const mappedLevel = levelMap[aiSuggestion.level];
    const current = rubricScores[criterion.id];
    const marksAwarded = computeRubricCriterionMarks({
      criterion,
      level: mappedLevel,
      majorErrors: current?.majorErrors || 0,
      minorErrors: current?.minorErrors || 0,
    });
    setRubricScores((prev) => ({
      ...prev,
      [criterion.id]: {
        criterionId: criterion.id,
        level: mappedLevel,
        marksAwarded,
        majorErrors: current?.majorErrors || 0,
        minorErrors: current?.minorErrors || 0,
        evidenceNote: `[Teacher-Accepted AI Draft ${aiSuggestion.responseHash.slice(0, 8)}] ${aiSuggestion.evidence}`,
      },
    }));
    setAiSuggestion(null);
    setNotice('AI draft applied to rubric editor — review and save to confirm teacher sign-off.');
  };

  const handleSaveMarking = async (includeRubric: boolean) => {
    if (!selectedAttempt) return;
    const now = new Date().toISOString();
    const bp = examBlueprints.find((b) => b.id === selectedAttempt.examId);
    const proj = examProjections.find((p) => p.examId === selectedAttempt.examId);
    const qs =
      proj?.questions.map((q) => ({ id: q.id, type: q.type, maxMarks: q.maxMarks })) ||
      bp?.questionRefs.map((r) => ({
        id: r.questionId,
        type: questionsById.get(r.questionId)?.type || ('short' as QuestionType),
        maxMarks: r.maxMarks,
      })) ||
      [];

    const parsedManual: Record<string, number> = {};
    for (const [k, v] of Object.entries(manualMarksInput)) {
      if (v.trim() !== '') parsedManual[k] = Math.max(0, Number(v) || 0);
    }

    const grading = gradeObjectiveQuestions({
      questions: qs,
      keysByQuestionId,
      answers: selectedAttempt.answers || {},
      manualMarksByQuestionId: parsedManual,
      gradingScale: settings.gradingScale,
      language: lang,
    });

    const rubricAssessment = includeRubric
      ? summarizeRecitationRubricAssessment({
          rubric: defaultRubric,
          scores: defaultRubric.criteria.map((c) => rubricScores[c.id]).filter(Boolean),
          teacherConfidence,
          examinerUid: user.uid,
          examinerName: user.displayName,
        })
      : selectedAttempt.rubricAssessment;

    const manualSum = Object.values(parsedManual).reduce((a, b) => a + b, 0);
    const rubricSum = rubricAssessment?.totalRubricMarks || 0;
    const combinedTotal = Math.round((grading.rawMarks + rubricSum) * 100) / 100;
    const combinedMax = grading.maximumMarks + (rubricAssessment?.maxRubricMarks || 0);
    const pct = combinedMax > 0 ? Math.round((combinedTotal / combinedMax) * 1000) / 10 : 0;

    if (selectedAttempt.status === 'marked' && !revisionReason.trim()) {
      setErrorMsg('Please enter an audit reason before modifying an already-marked score.');
      return;
    }

    try {
      await updateDoc(doc(db, 'examAttempts', selectedAttempt.id), {
        manualQuestionMarks: parsedManual,
        ...(rubricAssessment ? { rubricAssessment } : {}),
        gradingResult: grading,
        autoMarks: grading.rawMarks,
        manualMarks: Math.round((manualSum + rubricSum) * 100) / 100,
        totalMarks: combinedTotal,
        maximumMarks: combinedMax,
        percentage: pct,
        gradeBand: grading.gradeBand,
        status: 'marked',
        markedAt: now,
        markedBy: user.uid,
        updatedAt: now,
      });

      if (selectedAttempt.status === 'marked' || selectedAttempt.totalMarks !== combinedTotal) {
        await addDoc(collection(db, 'examMarkRevisions'), {
          attemptId: selectedAttempt.id,
          examId: selectedAttempt.examId,
          studentId: selectedAttempt.studentId,
          studentCode: selectedAttempt.studentCode,
          previousTotalMarks: selectedAttempt.totalMarks,
          newTotalMarks: combinedTotal,
          reason: revisionReason.trim() || 'Initial examiner marking & rubric sign-off',
          actorUid: user.uid,
          actorName: user.displayName,
          actorRole: user.role,
          timestamp: now,
        });
      }

      await logAuditEvent({
        actorRole: user.role,
        action: 'MARK_EXAM_ATTEMPT',
        entity: 'examAttempts',
        entityId: selectedAttempt.id,
        summary: `Marked ${selectedAttempt.studentCode} (${combinedTotal}/${combinedMax} · ${pct}%)`,
        reason: revisionReason.trim() || undefined,
      });
      setRevisionReason('');
      setNotice(`Saved marked attempt for ${selectedAttempt.studentName} (${combinedTotal}/${combinedMax}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `examAttempts/${selectedAttempt.id}`);
    }
  };

  const handleResolveNeedsReview = async (att: ExamAttempt, approve: boolean) => {
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'examAttempts', att.id), {
        status: approve ? 'synced' : 'needs_review',
        integrityFlags: approve
          ? [...(att.integrityFlags || []), 'teacher_recovery_verified']
          : att.integrityFlags,
        updatedAt: now,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'RECOVER_OFFLINE_ATTEMPT',
        entity: 'examAttempts',
        entityId: att.id,
        summary: `Verified offline needs_review attempt for ${att.studentCode}`,
      });
      setNotice(`Resolved needs_review state for ${att.studentName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `examAttempts/${att.id}`);
    }
  };

  const handleReleaseAttemptReport = async (att: ExamAttempt) => {
    const now = new Date().toISOString();
    const verificationCode = buildVerificationCode('AFQ-REL');
    const snapshotHash = deterministicHashHex(
      canonicalJson({
        attemptId: att.id,
        totalMarks: att.totalMarks,
        maximumMarks: att.maximumMarks,
        percentage: att.percentage,
        verificationCode,
      })
    );
    try {
      await addDoc(collection(db, 'releasedExamReports'), {
        examId: att.examId,
        examVersion: att.examVersion,
        examTitle: att.examTitle,
        attemptId: att.id,
        studentId: att.studentId,
        studentCode: att.studentCode,
        studentName: att.studentName,
        academicYear: settings.activeAcademicYear,
        term: settings.activeTerm || 'Term 1',
        autoMarks: att.autoMarks,
        manualMarks: att.manualMarks,
        totalMarks: att.totalMarks,
        maximumMarks: att.maximumMarks,
        percentage: att.percentage,
        gradeBand: att.gradeBand,
        rubricSummary: att.rubricAssessment
          ? `${att.rubricAssessment.totalRubricMarks}/${att.rubricAssessment.maxRubricMarks} (Major: ${att.rubricAssessment.overallMajorErrors}, Minor: ${att.rubricAssessment.overallMinorErrors})`
          : '',
        verificationCode,
        snapshotHash,
        released: true,
        releasedAt: now,
        releasedBy: user.uid,
        releasedByName: user.displayName,
      });
      await updateDoc(doc(db, 'examAttempts', att.id), {
        releasedToLearner: true,
        updatedAt: now,
      });
      await logAuditEvent({
        actorRole: user.role,
        action: 'RELEASE_EXAM_RESULT',
        entity: 'releasedExamReports',
        entityId: att.id,
        summary: `Released official exam report for ${att.studentCode} (${verificationCode})`,
      });
      setNotice(`Released immutable report snapshot (${verificationCode}) to student & guardian.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'releasedExamReports');
    }
  };

  // =========================================================================
  // 4. SCOPED SERVER EXPORT (PDF & MULTI-SHEET XLSX)
  // =========================================================================
  const [exportExamId, setExportExamId] = useState('all');
  const [exportBusy, setExportBusy] = useState(false);

  const handleScopedExport = async (format: 'pdf' | 'xlsx') => {
    setExportBusy(true);
    setErrorMsg(null);
    try {
      const targetAttempts =
        exportExamId === 'all'
          ? examAttempts
          : examAttempts.filter((a) => a.examId === exportExamId);
      const bp =
        exportExamId === 'all'
          ? { titleEn: 'All Examinations Cohort', academicYear: settings.activeAcademicYear }
          : examBlueprints.find((b) => b.id === exportExamId) || { titleEn: exportExamId };

      const headers = await getBearerHeaders();
      const res = await fetch('/api/v1/examinations/reports/export', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          format,
          blueprint: bp,
          attempts: targetAttempts,
          requestedByName: user.displayName,
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Scoped export failed');
      }
      const verCode = res.headers.get('X-Verification-Code') || buildVerificationCode('AFQ-EXM');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download =
        format === 'xlsx'
          ? `alfurqaan-exam-report-${verCode}.xlsx`
          : `alfurqaan-exam-snapshot-${verCode}.pdf`;
      a.click();
      URL.revokeObjectURL(url);

      await addDoc(collection(db, 'examExportJobs'), {
        examId: exportExamId,
        scope: exportExamId === 'all' ? 'class_cohort' : 'exam_summary',
        format,
        filtersSummary: `exam=${exportExamId}`,
        rowCount: targetAttempts.length,
        verificationCode: verCode,
        requestedByUid: user.uid,
        requestedByName: user.displayName,
        requestedByRole: user.role,
        status: 'completed',
        createdAt: new Date().toISOString(),
      });
      setNotice(`Generated scoped ${format.toUpperCase()} export (${verCode}).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export error');
    } finally {
      setExportBusy(false);
    }
  };

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar inside consolidated Examinations hub */}
      <div className="no-print flex flex-col gap-3 rounded-xl border border-[#D6E3DA] bg-white p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {visibleTabs.map((tab) => {
            const isTabLocked = proctorNavLocked && tab.id !== 'player';
            return (
              <button
                key={tab.id}
                type="button"
                aria-disabled={isTabLocked}
                title={
                  isTabLocked
                    ? 'Locked while Proctor Mode is active on your exam sitting'
                    : undefined
                }
                onClick={() => {
                  if (isTabLocked) {
                    setErrorMsg(
                      'Proctor Mode is active: navigation away from the current exam tab is locked until you submit the exam.'
                    );
                    return;
                  }
                  setActiveTab(tab.id);
                  onSubTabChange?.(tab.id, tab.label);
                }}
                className={`inline-flex items-center gap-1.5 min-h-[46px] sm:min-h-[40px] shrink-0 rounded-xl px-4 py-2.5 sm:py-2 text-sm sm:text-xs font-bold transition whitespace-nowrap ${
                  activeTab === tab.id
                    ? 'bg-[#145A32] text-white shadow-xs'
                    : isTabLocked
                      ? 'bg-[#F3F7F4] text-[#789082] opacity-55 cursor-not-allowed'
                      : 'bg-[#F3F7F4] text-[#334E3F] hover:bg-[#E4EFE8]'
                }`}
              >
                {isTabLocked && <Lock className="h-3.5 w-3.5 shrink-0" />}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
          {(isStaffMarker || activeProjection?.antiCheatingEnabled === false) && (
            <button
              type="button"
              role="switch"
              aria-checked={effectiveProctorMode}
              onClick={() => {
                const nextEnabled = !effectiveProctorMode;
                if (activeProjection && isStaffMarker) {
                  void handleToggleExamAntiCheating(
                    activeProjection.examId || activeProjection.id,
                    nextEnabled,
                    activeProjection.titleEn
                  );
                } else {
                  setProctorModeSessionEnabled(nextEnabled);
                  setNotice(
                    `Proctor Mode turned ${nextEnabled ? 'ON' : 'OFF'} for your exam session.`
                  );
                }
              }}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition whitespace-nowrap ${
                effectiveProctorMode
                  ? 'border-paper-green bg-paper-green text-white hover:bg-paper-green-hover'
                  : 'border-[#D6E3DA] bg-[#F3F7F4] text-[#334E3F] hover:bg-[#E4EFE8]'
              }`}
            >
              {effectiveProctorMode ? (
                <Lock className="h-3.5 w-3.5" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5" />
              )}
              <span>Proctor Mode: {effectiveProctorMode ? 'ON' : 'OFF'}</span>
            </button>
          )}
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-semibold ${
              isOnline
                ? 'border-[#145A32]/30 bg-[#EAF3ED] text-[#145A32]'
                : 'border-amber-300 bg-amber-50 text-amber-900'
            }`}
          >
            {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>{isOnline ? 'Online Sync Ready' : 'Offline Mode Active'}</span>
          </span>
        </div>
      </div>

      {notice && (
        <div className="no-print flex items-center justify-between gap-2 rounded-xl border border-[#145A32]/35 bg-[#EAF3ED] px-4 py-2.5 text-xs font-semibold text-[#0B3D2E]">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-[#145A32] underline">
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="no-print flex items-center justify-between gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-900">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* TAB 1: EXAM PLAYER & RELEASED RESULTS */}
      {activeTab === 'player' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAF3ED] pb-3">
              <div>
                <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                  {t(lang, 'examCenterTitle')} — {t(lang, 'examPlayerTab')}
                </h3>
                <p className="text-xs text-[#4A6355]">
                  Published student-safe exams (answer keys stripped). Supports bilingual EN/OM, autosave, and anti-cheating exam integrity controls.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectableStudents.length > 0 && (
                  <select
                    value={playerStudentId}
                    onChange={(e) => setPlayerStudentId(e.target.value)}
                    className="min-h-[38px] rounded-lg border border-[#D6E3DA] px-3 py-1.5 text-xs"
                  >
                    {selectableStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.fullName}
                      </option>
                    ))}
                  </select>
                )}
                {(playerStudentId || studentFullNameInput.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      const stu = students.find((s) => s.id === playerStudentId) || {
                        id: playerStudentId || user.uid,
                        code: studentIdNumberInput.trim() || user.uid.slice(0, 8),
                        fullName: studentFullNameInput.trim() || user.displayName,
                      };
                      void exportStudentExamPerformancePdf({
                        student: stu,
                        examAttempts,
                        examBlueprints,
                        exams,
                        studentDocuments,
                        passingPercentage: settings.gradingScale?.maqbulMin || 50,
                      }).then((res) => {
                        setNotice(
                          `Downloaded exam performance PDF (${res.fileName} · Ref: ${res.verificationCode}).`
                        );
                      });
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#DCECE1]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Download Exam Report PDF</span>
                  </button>
                )}
              </div>
            </div>

            {examProjections.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D6E3DA] p-6 text-center text-xs text-[#4A6355]">
                No open exam projections yet. Examiners can assemble and publish one under "{t(lang, 'questionBankTab')}".
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {examProjections.map((proj) => (
                  <div
                    key={proj.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-[#D6E3DA] bg-[#F9FBF9] p-4"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-tabular font-bold text-[#145A32]">
                          v{proj.examVersion} · {proj.questions.length} Qs · {proj.totalMarks} Marks
                        </span>
                        <span className="uppercase font-bold text-[#0B3D2E]">{proj.status}</span>
                      </div>
                      <h4 className="font-display text-sm font-bold text-[#0B3D2E]">{proj.titleEn}</h4>
                      {proj.titleOm &&
                        proj.titleOm.trim().toLowerCase() !== proj.titleEn.trim().toLowerCase() && (
                          <p className="text-[#4A6355]">{proj.titleOm}</p>
                        )}
                      <p className="font-mono-tabular text-[11px] text-[#4A6355]">
                        Time Limit: {proj.timeLimitMinutes} min · Proctor Mode:{' '}
                        <strong
                          className={
                            proj.antiCheatingEnabled !== false ? 'text-paper-green' : 'text-paper-amber'
                          }
                        >
                          {proj.antiCheatingEnabled !== false ? 'ON' : 'OFF'}
                        </strong>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startOnlineSitting(proj)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-paper-green px-4 py-1.5 text-xs font-bold text-white hover:bg-paper-green-hover"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>{t(lang, 'startExamGateBtn')}</span>
                      </button>
                      {isStaffMarker && (
                        <div
                          role="group"
                          aria-label={`Proctor Mode toggle for ${proj.titleEn}`}
                          className="inline-flex items-center overflow-hidden rounded-lg border border-paper-border bg-white text-[11px] font-bold"
                        >
                          <span className="px-2 py-1.5 text-paper-muted border-r border-paper-border">
                            Proctor Mode
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleExamAntiCheating(
                                proj.examId || proj.id,
                                true,
                                proj.titleEn
                              )
                            }
                            className={`px-2.5 py-1.5 transition ${
                              proj.antiCheatingEnabled !== false
                                ? 'bg-paper-green text-white'
                                : 'text-paper-muted hover:bg-paper-bg'
                            }`}
                          >
                            ON
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleExamAntiCheating(
                                proj.examId || proj.id,
                                false,
                                proj.titleEn
                              )
                            }
                            className={`px-2.5 py-1.5 transition ${
                              proj.antiCheatingEnabled === false
                                ? 'bg-paper-amber text-white'
                                : 'text-paper-muted hover:bg-paper-bg'
                            }`}
                          >
                            OFF
                          </button>
                        </div>
                      )}
                      {isStaffMarker && proj.shareToken && (
                        <button
                          type="button"
                          onClick={() => void handleCopyExamLink(proj.examId, proj.shareToken!)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-white px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#EAF3ED]"
                        >
                          {copiedExamLinkId === `${proj.examId}:${proj.shareToken}` ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Link2 className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {copiedExamLinkId === `${proj.examId}:${proj.shareToken}`
                              ? t(lang, 'examLinkCopied')
                              : t(lang, 'copyExamLink')}
                          </span>
                        </button>
                      )}
                      {isExaminerRole && (
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDeleteExam({ id: proj.examId || proj.id, title: proj.titleEn })
                          }
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>{t(lang, 'removeExamBtn')}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Exam Sitting Workspace — Warm Academic Paper Theme */}
          {activeProjection && activeProjection.questions.length > 0 && (() => {
            const summary = computeExamNavigatorSummary({
              questionIds: activeProjection.questions.map((q) => q.id),
              answers: playerAnswers,
              flaggedQuestionIds,
              focusEventsCount,
            });
            const displayExamTitle =
              playerLangMode === 'om'
                ? activeProjection.titleOm || activeProjection.titleEn
                : activeProjection.titleEn;
            const identityReady =
              studentFullNameInput.trim().length > 0 && studentIdNumberInput.trim().length > 0;
            const antiCheatingActive = effectiveProctorMode;
            const focusBadgeClass =
              !antiCheatingActive
                ? 'border-paper-border bg-paper-card text-paper-muted'
                : focusEventsCount >= FOCUS_VIOLATION_AUTO_SUBMIT_THRESHOLD
                  ? 'border-red-400 bg-red-100 text-red-800'
                  : focusEventsCount > 0
                    ? 'border-paper-amber/50 bg-paper-amber-soft text-paper-amber-ink'
                    : 'border-paper-green/25 bg-paper-mint text-paper-green';

            // Pre-Exam Start & Full-Screen Lock Gate
            if (!examSessionStarted && !lastReceipt) {
              return (
                <div className="rounded-2xl border border-paper-border bg-paper-bg p-6 sm:p-8 shadow-sm">
                  <div className="mx-auto max-w-2xl rounded-2xl border border-paper-border bg-paper-card p-6 sm:p-8 space-y-6 shadow-xs">
                    <div className="space-y-2 border-b border-paper-border pb-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-paper-green/30 bg-paper-mint px-3 py-1 text-[11px] font-bold text-paper-green">
                          <Lock className="h-3.5 w-3.5" />
                          <span>
                            {antiCheatingActive
                              ? 'Proctor Mode: Full-Screen & Tab Lock Active'
                              : 'Standard Online Examination Gate'}
                          </span>
                        </span>
                        {(isStaffMarker || activeProjection.antiCheatingEnabled === false) && (
                          <div className="inline-flex items-center overflow-hidden rounded-lg border border-paper-border bg-white text-[11px] font-bold">
                            <span className="px-2.5 py-1 text-paper-muted border-r border-paper-border">
                              Proctor Mode
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (isStaffMarker) {
                                  void handleToggleExamAntiCheating(
                                    activeProjection.examId || activeProjection.id,
                                    true,
                                    activeProjection.titleEn
                                  );
                                } else {
                                  setProctorModeSessionEnabled(true);
                                }
                              }}
                              className={`px-3 py-1 transition ${
                                antiCheatingActive
                                  ? 'bg-paper-green text-white'
                                  : 'text-paper-muted hover:bg-paper-bg'
                              }`}
                            >
                              ON
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (isStaffMarker) {
                                  void handleToggleExamAntiCheating(
                                    activeProjection.examId || activeProjection.id,
                                    false,
                                    activeProjection.titleEn
                                  );
                                } else {
                                  setProctorModeSessionEnabled(false);
                                }
                              }}
                              className={`px-3 py-1 transition ${
                                !antiCheatingActive
                                  ? 'bg-paper-amber text-white'
                                  : 'text-paper-muted hover:bg-paper-bg'
                              }`}
                            >
                              OFF
                            </button>
                          </div>
                        )}
                      </div>
                      <h3 className="font-display text-xl font-bold text-paper-ink">
                        {activeProjection.titleEn}
                      </h3>
                      <p className="font-mono-tabular text-xs text-paper-muted">
                        {summary.totalQuestions} Questions · {activeProjection.totalMarks} Total Marks ·{' '}
                        {activeProjection.timeLimitMinutes} Minutes
                      </p>
                    </div>

                    {/* Mandatory Examinee Identification */}
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-paper-ink">
                          <UserCheck className="h-4 w-4 text-paper-green" />
                          <span>Examinee Identification (Mandatory)</span>
                        </span>
                        {!identityReady && (
                          <span className="text-[11px] font-semibold text-paper-amber">
                            Required to unlock exam
                          </span>
                        )}
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] font-bold text-paper-muted mb-1">
                            {t(lang, 'studentFullNameReq')} <span className="text-paper-amber">*</span>
                          </label>
                          <input
                            required
                            type="text"
                            value={studentFullNameInput}
                            onChange={(e) => {
                              const val = e.target.value;
                              setStudentFullNameInput(val);
                              persistLocalDraft(
                                playerAnswers,
                                answerEvents,
                                flaggedQuestionIds,
                                val,
                                studentIdNumberInput
                              );
                            }}
                            placeholder="e.g., Abdurahman Yusuf Hassan"
                            className="w-full rounded-lg border border-paper-border bg-white px-3 py-2.5 text-xs font-medium text-paper-ink focus:border-paper-green focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-paper-muted mb-1">
                            {t(lang, 'studentIdNumberReq')} <span className="text-paper-amber">*</span>
                          </label>
                          <input
                            required
                            type="text"
                            value={studentIdNumberInput}
                            onChange={(e) => {
                              const val = e.target.value;
                              setStudentIdNumberInput(val);
                              persistLocalDraft(
                                playerAnswers,
                                answerEvents,
                                flaggedQuestionIds,
                                studentFullNameInput,
                                val
                              );
                            }}
                            placeholder="e.g., AFQ-2026-000001"
                            className="w-full rounded-lg border border-paper-border bg-white px-3 py-2.5 font-mono-tabular text-xs font-medium text-paper-ink focus:border-paper-green focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Integrity Rules Notice */}
                    {antiCheatingActive ? (
                      <div className="rounded-xl border border-paper-amber/35 bg-paper-amber-soft/60 p-4 text-xs text-paper-amber-ink space-y-1.5">
                        <p className="flex items-center gap-1.5 font-bold">
                          <ShieldAlert className="h-4 w-4 text-paper-amber" />
                          <span>Anti-Cheating & Exam Integrity: ON</span>
                        </p>
                        <ul className="list-disc pl-5 space-y-1 text-[11px]">
                          <li>Full-Screen Lock will activate on supported desktop browsers.</li>
                          <li>
                            Tab switching and focus losses are logged; reaching{' '}
                            <strong>{FOCUS_VIOLATION_AUTO_SUBMIT_THRESHOLD} violations</strong> triggers
                            automatic submission.
                          </li>
                          <li>Copy, cut, paste, and right-click are disabled during the sitting.</li>
                        </ul>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-paper-green/30 bg-paper-mint p-4 text-xs text-paper-ink space-y-1">
                        <p className="flex items-center gap-1.5 font-bold text-paper-green">
                          <ShieldCheck className="h-4 w-4" />
                          <span>Anti-Cheating Mode: OFF</span>
                        </p>
                        <p className="text-[11px] text-paper-muted">
                          Full-screen lock and tab-switch auto-submission are turned off for this sitting. Your answers still auto-save locally.
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          localStorage.removeItem(activeRecoveryKey);
                          setActiveProjection(null);
                        }}
                        className="min-h-[44px] rounded-xl border border-paper-border bg-white px-4 py-2 text-xs font-semibold text-paper-muted hover:bg-paper-bg"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleStartExamSession()}
                        className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-paper-green px-6 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-paper-green-hover"
                      >
                        <Maximize2 className="h-4 w-4" />
                        <span>{t(lang, 'startExamGateBtn')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <ExamIntegrityGuard
                key={`${activeProjection.examId}_v${activeProjection.examVersion}_${sessionNonce}`}
                active={Boolean(activeProjection && examSessionStarted && antiCheatingActive)}
                submitted={Boolean(lastReceipt)}
                fullscreenActivated={fullscreenActivated}
                onFullscreenActivatedChange={setFullscreenActivated}
                maxViolations={FOCUS_VIOLATION_AUTO_SUBMIT_THRESHOLD}
                onViolation={(count, logs) => {
                  focusCountRef.current = count;
                  focusLogsRef.current = logs;
                  setFocusEventsCount(count);
                  setFocusViolationLogs(logs);
                }}
                onAutoSubmit={() => {
                  void handleSubmitAttempt({ autoSubmittedByViolation: true });
                }}
                returnToFullscreenLabel={t(lang, 'returnToFullscreen')}
                className="relative rounded-2xl border border-paper-border bg-paper-bg shadow-sm overflow-clip"
                header={
                  /* 1. Sticky Top Header Bar */
                  <div className="sticky top-0 z-30 border-b border-paper-border bg-paper-bg/95 backdrop-blur">
                    <div className="px-4 py-3.5 sm:px-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      {/* Left: Single Title + Autosave Active Pill + Live Focus Events Counter */}
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h4 className="font-display text-base sm:text-lg font-bold text-paper-ink tracking-tight">
                          {displayExamTitle}
                        </h4>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-paper-green/25 bg-paper-mint px-2.5 py-0.5 text-[11px] font-bold text-paper-green">
                          <Check className="h-3 w-3 stroke-[2.5]" />
                          <span>{t(lang, 'autosaveActive')}</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold ${focusBadgeClass}`}
                        >
                          <ShieldAlert className="h-3 w-3" />
                          <span>
                            {antiCheatingActive
                              ? `${t(lang, 'focusEventsLabel')}: ${focusEventsCount}`
                              : 'Proctor Mode: OFF'}
                          </span>
                        </span>
                      </div>

                      {/* Right: Proctor Mode Toggle + Language Dropdown + Warm-Amber Countdown Timer Pill */}
                      <div className="flex flex-wrap items-center gap-2">
                        {(isStaffMarker || activeProjection.antiCheatingEnabled === false) && (
                          <div className="inline-flex min-h-[38px] items-center overflow-hidden rounded-lg border border-paper-border bg-paper-card text-[11px] font-bold">
                            <span className="px-2 text-paper-muted border-r border-paper-border">
                              Proctor Mode
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (isStaffMarker) {
                                  void handleToggleExamAntiCheating(
                                    activeProjection.examId || activeProjection.id,
                                    true,
                                    activeProjection.titleEn
                                  );
                                } else {
                                  setProctorModeSessionEnabled(true);
                                }
                              }}
                              className={`h-full px-2.5 py-1.5 transition ${
                                antiCheatingActive
                                  ? 'bg-paper-green text-white'
                                  : 'text-paper-muted hover:bg-paper-bg'
                              }`}
                            >
                              ON
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (isStaffMarker) {
                                  void handleToggleExamAntiCheating(
                                    activeProjection.examId || activeProjection.id,
                                    false,
                                    activeProjection.titleEn
                                  );
                                } else {
                                  setProctorModeSessionEnabled(false);
                                }
                              }}
                              className={`h-full px-2.5 py-1.5 transition ${
                                !antiCheatingActive
                                  ? 'bg-paper-amber text-white'
                                  : 'text-paper-muted hover:bg-paper-bg'
                              }`}
                            >
                              OFF
                            </button>
                          </div>
                        )}
                        <select
                          aria-label="Exam display language"
                          value={playerLangMode}
                          onChange={(e) => setPlayerLangMode(e.target.value as 'om' | 'en' | 'both')}
                          className="min-h-[38px] rounded-lg border border-paper-border bg-paper-card px-3 py-1.5 text-xs font-semibold text-paper-ink focus:border-paper-green focus:outline-none"
                        >
                          <option value="both">Bilingual (OM + EN)</option>
                          <option value="om">Afaan Oromoo</option>
                          <option value="en">English</option>
                        </select>
                        <span className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-paper-amber/45 bg-paper-amber-soft px-3.5 py-1.5 font-mono-tabular text-xs font-bold text-paper-amber-ink">
                          <Clock className="h-3.5 w-3.5 text-paper-amber" />
                          <span>{formatTimer(secondsLeft)}</span>
                        </span>
                      </div>
                    </div>

                    {/* Thin Full-Width Bottom Horizontal Progress Bar */}
                    <div className="h-1.5 w-full bg-paper-border">
                      <div
                        className="h-full bg-paper-green transition-all duration-300"
                        style={{ width: `${summary.completionPct}%` }}
                      />
                    </div>
                  </div>
                }
              >
                <ExamTimerOverlay
                  active={Boolean(activeProjection && examSessionStarted && !lastReceipt)}
                  secondsLeft={secondsLeft}
                  onReviewSubmitClick={() => setShowReviewModal(true)}
                />
                {/* 2. Main Two-Column Desktop Split (~68% Left / ~32% Right) + Mobile Stacked */}
                <div className="p-4 sm:p-6 pb-24 lg:pb-8 grid gap-6 lg:grid-cols-12 items-start">
                  {/* LEFT COLUMN (~68% = lg:col-span-8): Scrollable Feed of All Question Cards */}
                  <div className="lg:col-span-8 space-y-5">
                    {/* Examinee Identity Card */}
                    <div className="rounded-xl border border-paper-border bg-paper-card p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-paper-ink">
                          <UserCheck className="h-4 w-4 text-paper-green" />
                          <span>Examinee Identification (Mandatory)</span>
                        </span>
                        {!identityReady && (
                          <span className="text-[11px] font-semibold text-paper-amber">
                            Required before submission
                          </span>
                        )}
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] font-bold text-paper-muted mb-1">
                            {t(lang, 'studentFullNameReq')} <span className="text-paper-amber">*</span>
                          </label>
                          <input
                            required
                            type="text"
                            value={studentFullNameInput}
                            onChange={(e) => {
                              const val = e.target.value;
                              setStudentFullNameInput(val);
                              persistLocalDraft(
                                playerAnswers,
                                answerEvents,
                                flaggedQuestionIds,
                                val,
                                studentIdNumberInput
                              );
                            }}
                            placeholder="e.g., Abdurahman Yusuf Hassan"
                            className={`w-full rounded-lg border bg-white px-3 py-2 text-xs font-medium text-paper-ink focus:outline-none ${
                              studentFullNameInput.trim()
                                ? 'border-paper-border focus:border-paper-green'
                                : 'border-paper-amber/70 focus:border-paper-amber'
                            }`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-paper-muted mb-1">
                            {t(lang, 'studentIdNumberReq')} <span className="text-paper-amber">*</span>
                          </label>
                          <input
                            required
                            type="text"
                            value={studentIdNumberInput}
                            onChange={(e) => {
                              const val = e.target.value;
                              setStudentIdNumberInput(val);
                              persistLocalDraft(
                                playerAnswers,
                                answerEvents,
                                flaggedQuestionIds,
                                studentFullNameInput,
                                val
                              );
                            }}
                            placeholder="e.g., AFQ-2026-000001"
                            className={`w-full rounded-lg border bg-white px-3 py-2 font-mono-tabular text-xs font-medium text-paper-ink focus:outline-none ${
                              studentIdNumberInput.trim()
                                ? 'border-paper-border focus:border-paper-green'
                                : 'border-paper-amber/70 focus:border-paper-amber'
                            }`}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Vertical Scrollable Feed of All Question Cards */}
                    {activeProjection.questions.map((q, qIdx) => {
                      const isFlagged = flaggedQuestionIds.includes(q.id);
                      const qAnswer = playerAnswers[q.id];
                      const prompt = splitBilingualPrompt({
                        promptEn: q.promptEn,
                        promptOm: q.promptOm,
                        playerLangMode,
                        primaryLang: 'en',
                        uiLang: lang,
                      });
                      const qTypeLabel = q.type.toUpperCase().replace('_', '-');

                      return (
                        <article
                          key={q.id}
                          id={`exam-q-card-${q.id}`}
                          data-question-idx={qIdx}
                          onClick={() => setCurrentQuestionIndex(qIdx)}
                          className={`rounded-2xl border bg-paper-card p-5 sm:p-6 space-y-5 shadow-xs transition ${
                            isFlagged
                              ? 'border-paper-amber ring-1 ring-paper-amber/40'
                              : 'border-paper-border'
                          }`}
                        >
                          {/* 3. Question Card Header */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-paper-sand pb-3.5">
                            <span className="font-mono-tabular text-xs font-bold text-paper-muted">
                              <span className="text-paper-ink">{formatQuestionOrdinal(qIdx)}</span> • {qTypeLabel} •{' '}
                              <span className="text-paper-ink">{q.maxMarks} marks</span>
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFlagQuestion(q.id);
                              }}
                              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1 text-xs font-bold transition ${
                                isFlagged
                                  ? 'border-paper-amber bg-paper-amber text-white'
                                  : 'border-paper-border bg-paper-bg text-paper-muted hover:border-paper-amber/70 hover:text-paper-amber-ink'
                              }`}
                            >
                              <Flag
                                className={`h-3.5 w-3.5 ${isFlagged ? 'fill-white text-white' : ''}`}
                              />
                              <span>
                                {isFlagged ? t(lang, 'flagged') : t(lang, 'flagForReview')}
                              </span>
                            </button>
                          </div>

                          {/* Bilingual Question Prompt: Dark Serif EN Primary + Muted Sans OM Below */}
                          <div className="select-none">
                            <p className="font-serif-academic text-base sm:text-[17px] font-bold text-paper-ink leading-relaxed">
                              {prompt.primary}
                            </p>
                            {prompt.secondary && (
                              <p className="mt-1.5 font-sans text-sm font-normal text-paper-muted leading-relaxed">
                                {prompt.secondary}
                              </p>
                            )}
                          </div>

                          {/* Single-Column Answer Options (MCQ & True/False) */}
                          {(q.type === 'mcq' || q.type === 'true_false') && q.options && (
                            <div className="flex flex-col gap-2.5">
                              {q.options.map((opt, optIdx) => {
                                const selected = qAnswer === opt.id;
                                const badgeLetter = getOptionBadgeLetter(opt.id, optIdx);
                                const optFormatted = formatBilingualOption({
                                  choice: opt,
                                  playerLangMode,
                                  primaryLang: 'en',
                                  uiLang: lang,
                                });
                                return (
                                  <label
                                    key={opt.id}
                                    className={`flex min-h-[48px] w-full cursor-pointer items-center gap-3.5 rounded-xl border px-4 py-3 text-sm transition select-none ${
                                      selected
                                        ? 'border-paper-green bg-paper-mint text-paper-ink ring-1 ring-paper-green'
                                        : 'border-paper-border bg-white text-paper-ink hover:border-paper-green/50 hover:bg-paper-bg'
                                    }`}
                                  >
                                    <input
                                      type="radio"
                                      name={`q_${q.id}`}
                                      checked={selected}
                                      onChange={() => {
                                        setCurrentQuestionIndex(qIdx);
                                        recordAnswerChange(q.id, opt.id);
                                      }}
                                      className="sr-only"
                                    />
                                    <span
                                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono-tabular text-xs font-bold transition ${
                                        selected
                                          ? 'bg-paper-green text-white'
                                          : 'bg-paper-sand text-paper-muted'
                                      }`}
                                    >
                                      {badgeLetter}
                                    </span>
                                    <span className="flex-1 min-w-0">
                                      <span className="block font-semibold text-paper-ink">
                                        {optFormatted.primary}
                                      </span>
                                      {optFormatted.secondary && (
                                        <span className="mt-0.5 block text-xs text-paper-muted">
                                          {optFormatted.secondary}
                                        </span>
                                      )}
                                    </span>
                                    {selected && (
                                      <Check
                                        aria-hidden="true"
                                        className="h-5 w-5 shrink-0 text-paper-green stroke-[2.5]"
                                      />
                                    )}
                                  </label>
                                );
                              })}
                            </div>
                          )}

                          {/* Multi-Select A-E Single-Column Options */}
                          {q.type === 'multi_select' && q.options && (
                            <div className="flex flex-col gap-2.5">
                              {q.options.map((opt, optIdx) => {
                                const selectedArr = Array.isArray(qAnswer) ? qAnswer : [];
                                const checked = selectedArr.includes(opt.id);
                                const badgeLetter = getOptionBadgeLetter(opt.id, optIdx);
                                const optFormatted = formatBilingualOption({
                                  choice: opt,
                                  playerLangMode,
                                  primaryLang: 'en',
                                  uiLang: lang,
                                });
                                return (
                                  <label
                                    key={opt.id}
                                    className={`flex min-h-[48px] w-full cursor-pointer items-center gap-3.5 rounded-xl border px-4 py-3 text-sm transition select-none ${
                                      checked
                                        ? 'border-paper-green bg-paper-mint text-paper-ink ring-1 ring-paper-green'
                                        : 'border-paper-border bg-white text-paper-ink hover:border-paper-green/50 hover:bg-paper-bg'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => {
                                        setCurrentQuestionIndex(qIdx);
                                        const next = checked
                                          ? selectedArr.filter((v) => v !== opt.id)
                                          : [...selectedArr, opt.id];
                                        recordAnswerChange(q.id, next);
                                      }}
                                      className="sr-only"
                                    />
                                    <span
                                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono-tabular text-xs font-bold transition ${
                                        checked
                                          ? 'bg-paper-green text-white'
                                          : 'bg-paper-sand text-paper-muted'
                                      }`}
                                    >
                                      {badgeLetter}
                                    </span>
                                    <span className="flex-1 min-w-0">
                                      <span className="block font-semibold text-paper-ink">
                                        {optFormatted.primary}
                                      </span>
                                      {optFormatted.secondary && (
                                        <span className="mt-0.5 block text-xs text-paper-muted">
                                          {optFormatted.secondary}
                                        </span>
                                      )}
                                    </span>
                                    {checked && (
                                      <Check
                                        aria-hidden="true"
                                        className="h-5 w-5 shrink-0 text-paper-green stroke-[2.5]"
                                      />
                                    )}
                                  </label>
                                );
                              })}
                            </div>
                          )}

                          {/* Numeric Input */}
                          {q.type === 'numeric' && (
                            <input
                              type="number"
                              value={qAnswer !== undefined ? String(qAnswer) : ''}
                              onChange={(e) => recordAnswerChange(q.id, Number(e.target.value))}
                              placeholder="Enter numeric value..."
                              className="w-full sm:w-64 rounded-xl border border-paper-border bg-white px-4 py-2.5 font-mono-tabular text-sm text-paper-ink focus:border-paper-green focus:outline-none"
                            />
                          )}

                          {/* Written / Oral / File Input */}
                          {(q.type === 'short' ||
                            q.type === 'long' ||
                            q.type === 'oral' ||
                            q.type === 'file') && (
                            <textarea
                              rows={q.type === 'long' ? 5 : 3}
                              value={typeof qAnswer === 'string' ? qAnswer : ''}
                              onChange={(e) => recordAnswerChange(q.id, e.target.value)}
                              placeholder={
                                q.type === 'oral'
                                  ? 'Oral recitation cue note / Surah-Ayah confirmed with examiner...'
                                  : q.type === 'file'
                                    ? 'Paste submission reference URL or note...'
                                    : 'Write your response...'
                              }
                              className="w-full rounded-xl border border-paper-border bg-white px-4 py-3 text-sm text-paper-ink focus:border-paper-green focus:outline-none"
                            />
                          )}
                        </article>
                      );
                    })}

                    {/* Secondary Footer Utilities (Save Cloud Draft & Receipt) */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveCloudDraft()}
                          className="min-h-[40px] rounded-lg border border-paper-border bg-paper-card px-4 py-2 text-xs font-bold text-paper-ink hover:border-paper-green"
                        >
                          Save Progress Draft
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (document.fullscreenElement && document.exitFullscreen) {
                              void document.exitFullscreen().catch(() => undefined);
                            }
                            localStorage.removeItem(activeRecoveryKey);
                            setFullscreenActivated(false);
                            setActiveProjection(null);
                            setExamSessionStarted(false);
                          }}
                          className="min-h-[40px] rounded-lg border border-paper-border bg-white px-4 py-2 text-xs font-semibold text-paper-muted"
                        >
                          Exit Sitting
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowReviewModal(true)}
                        className="lg:hidden inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-paper-ink px-5 py-2.5 text-xs font-bold text-white"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>{t(lang, 'reviewAndSubmitExam')}</span>
                      </button>
                    </div>

                    {lastReceipt && (
                      <div className="rounded-xl border border-paper-green/35 bg-paper-mint p-4 text-xs">
                        <p className="font-bold text-paper-ink">
                          Submission Receipt:{' '}
                          <span className="font-mono-tabular">{lastReceipt.receiptCode}</span> ·
                          Status: <span className="uppercase">{lastReceipt.status}</span>
                        </p>
                        <p className="mt-1 font-mono-tabular font-semibold text-paper-green">
                          Objective Auto-Mark: {lastReceipt.autoMarks} / {lastReceipt.maxMarks}{' '}
                          {lastReceipt.manualPending
                            ? '(Manual / Oral Rubric items pending teacher review & official release)'
                            : ''}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* RIGHT COLUMN (~32% = lg:col-span-4): Sticky Question Navigator Sidebar (Desktop) */}
                  <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-24">
                    <div className="rounded-2xl border border-paper-border bg-paper-card p-5 space-y-4 shadow-xs">
                      <div className="flex items-center justify-between gap-2">
                        <h5 className="font-display text-sm font-bold text-paper-ink">
                          {t(lang, 'questionNavigatorTitle')}
                        </h5>
                        <span className="font-mono-tabular text-xs font-bold text-paper-green">
                          {summary.answeredCount} / {summary.totalQuestions} Answered
                        </span>
                      </div>

                      {/* Mini Horizontal Green Progress Bar */}
                      <div className="h-2 w-full overflow-hidden rounded-full bg-paper-sand">
                        <div
                          className="h-full rounded-full bg-paper-green transition-all duration-300"
                          style={{ width: `${summary.completionPct}%` }}
                        />
                      </div>

                      {/* 4-Column Numbered Grid */}
                      <div className="grid grid-cols-4 gap-2 max-h-64 overflow-y-auto p-0.5">
                        {activeProjection.questions.map((q, idx) => {
                          const qAnswered = isQuestionAnsweredValue(playerAnswers[q.id]);
                          const qFlagged = flaggedQuestionIds.includes(q.id);
                          const isCurrent = idx === currentQuestionIndex;

                          const boxTone = qAnswered
                            ? 'bg-paper-green text-white border-paper-green'
                            : qFlagged
                              ? 'bg-paper-card text-paper-ink border-paper-amber/70'
                              : 'bg-paper-bg text-paper-ink border-paper-border hover:border-paper-green/50';

                          return (
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => scrollToQuestionCard(q.id, idx)}
                              aria-label={`${formatQuestionOrdinal(idx)}${qFlagged ? ' flagged' : qAnswered ? ' answered' : ' unanswered'}`}
                              className={`relative flex h-10 w-full items-center justify-center rounded-lg border font-mono-tabular text-xs font-bold transition ${boxTone} ${
                                isCurrent
                                  ? 'ring-2 ring-paper-ink ring-offset-1 ring-offset-paper-card'
                                  : ''
                              }`}
                            >
                              <span>{idx + 1}</span>
                              {qFlagged && (
                                <span
                                  aria-hidden="true"
                                  className="absolute top-1 right-1 h-2 w-2 rounded-full bg-paper-amber ring-1 ring-white"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {/* Vertical Status Legend */}
                      <div className="space-y-2 border-t border-paper-sand pt-3 text-xs text-paper-muted">
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-2">
                            <span className="h-3 w-3 rounded bg-paper-green" />
                            <span>{t(lang, 'answeredLabel')}</span>
                          </span>
                          <span className="font-mono-tabular font-semibold text-paper-ink">
                            {summary.answeredCount}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-2">
                            <span className="relative h-3 w-3 rounded border border-paper-amber bg-paper-card">
                              <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-paper-amber" />
                            </span>
                            <span>{t(lang, 'flagged')}</span>
                          </span>
                          <span className="font-mono-tabular font-semibold text-paper-ink">
                            {summary.flaggedCount}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="inline-flex items-center gap-2">
                            <span className="h-3 w-3 rounded border border-paper-border bg-paper-bg" />
                            <span>{t(lang, 'unansweredLabel')}</span>
                          </span>
                          <span className="font-mono-tabular font-semibold text-paper-ink">
                            {summary.unansweredCount}
                          </span>
                        </div>
                      </div>

                      {/* Full-Width Charcoal Review & Submit CTA */}
                      <button
                        type="button"
                        disabled={submittingExam || Boolean(lastReceipt)}
                        onClick={() => setShowReviewModal(true)}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-paper-ink px-4 py-2.5 text-xs font-bold text-white transition hover:bg-paper-ink/90 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          {submittingExam ? t(lang, 'loading') : t(lang, 'reviewAndSubmitExam')}
                        </span>
                      </button>
                    </div>
                  </aside>
                </div>

                {/* Mobile Floating Bottom Bar + Slide-Up Question Navigator Drawer */}
                {!lastReceipt && (
                  <div className="lg:hidden sticky bottom-0 z-30 border-t border-paper-border bg-paper-card/95 backdrop-blur px-4 py-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setMobileNavOpen((prev) => !prev)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-paper-border bg-paper-bg px-3 py-2 text-xs font-bold text-paper-ink"
                    >
                      <LayoutGrid className="h-4 w-4 text-paper-green" />
                      <span>
                        {summary.answeredCount}/{summary.totalQuestions}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={submittingExam}
                      onClick={() => setShowReviewModal(true)}
                      className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl bg-paper-ink px-4 py-2 text-xs font-bold text-white"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{t(lang, 'reviewAndSubmitExam')}</span>
                    </button>
                  </div>
                )}

                {mobileNavOpen && (
                  <div className="lg:hidden fixed inset-0 z-40 flex flex-col justify-end bg-paper-ink/50 backdrop-blur-xs">
                    <div className="rounded-t-2xl border-t border-paper-border bg-paper-card p-5 space-y-4 max-h-[75vh] overflow-y-auto">
                      <div className="flex items-center justify-between">
                        <h5 className="font-display text-sm font-bold text-paper-ink">
                          {t(lang, 'questionNavigatorTitle')} ({summary.answeredCount}/
                          {summary.totalQuestions})
                        </h5>
                        <button
                          type="button"
                          onClick={() => setMobileNavOpen(false)}
                          className="rounded-lg border border-paper-border p-1.5 text-paper-muted"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-5 gap-2">
                        {activeProjection.questions.map((q, idx) => {
                          const qAnswered = isQuestionAnsweredValue(playerAnswers[q.id]);
                          const qFlagged = flaggedQuestionIds.includes(q.id);
                          const isCurrent = idx === currentQuestionIndex;
                          const boxTone = qAnswered
                            ? 'bg-paper-green text-white border-paper-green'
                            : qFlagged
                              ? 'bg-paper-card text-paper-ink border-paper-amber'
                              : 'bg-paper-bg text-paper-ink border-paper-border';
                          return (
                            <button
                              key={q.id}
                              type="button"
                              onClick={() => scrollToQuestionCard(q.id, idx)}
                              className={`relative flex h-11 items-center justify-center rounded-lg border font-mono-tabular text-xs font-bold ${boxTone} ${
                                isCurrent ? 'ring-2 ring-paper-ink' : ''
                              }`}
                            >
                              <span>{idx + 1}</span>
                              {qFlagged && (
                                <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-paper-amber" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {/* Review & Submit Summary Modal */}
                {showReviewModal && (
                  <div className="fixed inset-0 z-50 flex items-center justify-center bg-paper-ink/60 backdrop-blur-xs p-4">
                    <div className="w-full max-w-md rounded-2xl border border-paper-border bg-paper-card p-6 space-y-4 shadow-xl">
                      <div className="flex items-center justify-between border-b border-paper-sand pb-3">
                        <h4 className="font-display text-base font-bold text-paper-ink">
                          {t(lang, 'reviewAndSubmitExam')}
                        </h4>
                        <button
                          type="button"
                          onClick={() => setShowReviewModal(false)}
                          className="rounded-lg p-1 text-paper-muted hover:bg-paper-bg"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 text-xs">
                        <div className="rounded-xl border border-paper-green/30 bg-paper-mint p-3">
                          <p className="text-paper-muted">{t(lang, 'answeredLabel')}</p>
                          <p className="mt-1 font-mono-tabular text-lg font-bold text-paper-green">
                            {summary.answeredCount} / {summary.totalQuestions}
                          </p>
                        </div>
                        <div className="rounded-xl border border-paper-border bg-paper-bg p-3">
                          <p className="text-paper-muted">{t(lang, 'unansweredLabel')}</p>
                          <p className="mt-1 font-mono-tabular text-lg font-bold text-paper-ink">
                            {summary.unansweredCount}
                          </p>
                        </div>
                        <div className="rounded-xl border border-paper-amber/40 bg-paper-amber-soft/60 p-3">
                          <p className="text-paper-amber-ink">{t(lang, 'flagged')}</p>
                          <p className="mt-1 font-mono-tabular text-lg font-bold text-paper-amber">
                            {summary.flaggedCount}
                          </p>
                        </div>
                        <div
                          className={`rounded-xl border p-3 ${
                            focusEventsCount > 0
                              ? 'border-red-300 bg-red-50 text-red-900'
                              : 'border-paper-border bg-paper-bg text-paper-ink'
                          }`}
                        >
                          <p className="text-xs">{t(lang, 'focusEventsLabel')}</p>
                          <p className="mt-1 font-mono-tabular text-lg font-bold">
                            {summary.focusEventsCount}
                          </p>
                        </div>
                      </div>

                      {focusViolationLogs.length > 0 && (
                        <div className="max-h-24 overflow-y-auto rounded-xl border border-paper-amber/40 bg-paper-amber-soft/40 p-2.5 text-[11px] text-paper-amber-ink space-y-1">
                          <p className="font-bold">Recorded Focus Events ({focusViolationLogs.length}):</p>
                          {focusViolationLogs.map((log, i) => (
                            <p key={`${log.timestamp}_${i}`} className="font-mono-tabular">
                              {new Date(log.timestamp).toLocaleTimeString()} · {log.detail}
                            </p>
                          ))}
                        </div>
                      )}

                      {!identityReady && (
                        <div className="rounded-xl border border-paper-amber bg-paper-amber-soft p-3 text-xs font-semibold text-paper-amber-ink">
                          Mandatory: Please enter Student Full Name and Student ID Number before submitting.
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setShowReviewModal(false)}
                          className="min-h-[42px] rounded-xl border border-paper-border bg-white px-4 py-2 text-xs font-bold text-paper-muted"
                        >
                          Back to Exam
                        </button>
                        <button
                          type="button"
                          disabled={submittingExam || !identityReady}
                          onClick={() => void handleSubmitAttempt()}
                          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-paper-green px-5 py-2 text-xs font-bold text-white hover:bg-paper-green-hover disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>
                            {submittingExam ? t(lang, 'loading') : t(lang, 'confirmAndSubmitExam')}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </ExamIntegrityGuard>
            );
          })()}

          {/* Released Results Ledger (Student / Guardian / Staff View) */}
          <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3">
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              Released Official Examination Results ({releasedExamReports.length})
            </h3>
            {releasedExamReports.length === 0 ? (
              <p className="text-xs text-[#4A6355]">
                No released examination snapshots yet. Results appear here only after explicit teacher/management release.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Exam</th>
                      <th className="px-3 py-2 font-semibold">Student</th>
                      <th className="px-3 py-2 font-semibold">Score</th>
                      <th className="px-3 py-2 font-semibold">Grade</th>
                      <th className="px-3 py-2 font-semibold">Verification Code</th>
                      <th className="px-3 py-2 font-semibold">Released By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAF3ED]">
                    {releasedExamReports.map((rep) => (
                      <tr key={rep.id}>
                        <td className="px-3 py-2 font-semibold text-[#0B3D2E]">{rep.examTitle}</td>
                        <td className="px-3 py-2 font-mono-tabular">
                          {rep.studentCode} · {rep.studentName}
                        </td>
                        <td className="px-3 py-2 font-mono-tabular font-bold text-[#145A32]">
                          {rep.totalMarks}/{rep.maximumMarks} ({rep.percentage}%)
                        </td>
                        <td className="px-3 py-2 font-semibold">{rep.gradeBand}</td>
                        <td className="px-3 py-2 font-mono-tabular text-[11px]">{rep.verificationCode}</td>
                        <td className="px-3 py-2 text-[#4A6355]">{rep.releasedByName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: QUESTION BANKS & BLUEPRINTS (EXAMINER / MUALLIM / ADMIN) */}
      {activeTab === 'banks' && isStaffMarker && (
        <div className="space-y-6">
          {/* AI Academic Co-Pilot Bilingual Exam Generator */}
          <div
            id="exam-ai-copilot"
            data-testid="exam-ai-copilot-panel"
            className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-600" />
                <h3 className="font-display text-sm font-bold text-[#0B192C]">
                  AI Academic Co-Pilot · Bilingual Exam Question Generator
                </h3>
              </div>
              <span className="font-mono-tabular text-[11px] font-semibold text-slate-500">
                Server Gemini API · Zero Key-Leak Separation
              </span>
            </div>

            <form onSubmit={handleGenerateAiQuestions} className="grid gap-3 sm:grid-cols-4 text-xs">
              <input
                required
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                placeholder="Curriculum topic (e.g. Madd Lazim, Surah Al-Mulk)"
                className="sm:col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
              />
              <select
                value={aiBilingualPair}
                onChange={(e) =>
                  setAiBilingualPair(
                    e.target.value as
                      | 'Arabic + English'
                      | 'Arabic + Afaan Oromoo'
                      | 'English + Afaan Oromoo'
                  )
                }
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <option value="Arabic + English">Arabic + English</option>
                <option value="Arabic + Afaan Oromoo">Arabic + Afaan Oromoo</option>
                <option value="English + Afaan Oromoo">English + Afaan Oromoo</option>
              </select>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={aiQuestionCount}
                  onChange={(e) =>
                    setAiQuestionCount(Math.max(1, Math.min(10, Number(e.target.value) || 3)))
                  }
                  className="w-20 rounded-lg border border-slate-200 px-2.5 py-2 font-mono-tabular text-xs"
                />
                <button
                  type="submit"
                  disabled={aiGenerating}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0B192C] px-3 py-2 text-xs font-bold text-amber-300 hover:bg-[#122642] disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{aiGenerating ? 'Generating...' : 'Generate'}</span>
                </button>
              </div>
            </form>

            {aiGenError && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                {aiGenError}
              </div>
            )}

            {aiGeneratedList.length > 0 && (
              <div className="space-y-3 border-t border-slate-100 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0B192C]">
                    Preview ({aiGeneratedList.length} generated questions)
                  </span>
                  <button
                    type="button"
                    disabled={aiImporting}
                    onClick={() => void handleImportAiQuestions()}
                    className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    {aiImporting ? 'Importing...' : 'Import to Question Bank'}
                  </button>
                </div>
                <div className="grid gap-2.5 md:grid-cols-2 text-xs">
                  {aiGeneratedList.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1"
                    >
                      <div className="flex justify-between font-mono-tabular text-[11px] font-bold text-slate-600">
                        <span>Q{idx + 1} · {item.question_type || 'short'}</span>
                        <span>{item.marks} marks</span>
                      </div>
                      <p className="font-semibold text-[#0B192C]">{item.question_primary}</p>
                      <p className="font-arabic text-right text-emerald-800" dir="rtl">
                        {item.question_arabic}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Create Question Bank */}
            <form
              onSubmit={handleCreateBank}
              className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3"
            >
              <h3 className="flex items-center gap-2 font-display text-sm font-bold text-[#0B3D2E]">
                <BookOpenCheck className="h-4 w-4 text-[#145A32]" />
                <span>Create Question Bank ({questionBanks.length})</span>
              </h3>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  required
                  placeholder="Bank Title (English)"
                  value={bankTitleEn}
                  onChange={(e) => setBankTitleEn(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                />
                <input
                  placeholder="Maqaa Kuusaa (Afaan Oromoo)"
                  value={bankTitleOm}
                  onChange={(e) => setBankTitleOm(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                />
                <input
                  placeholder="Subject (e.g. Tajwiid / Fiq'hii)"
                  value={bankSubject}
                  onChange={(e) => setBankSubject(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-2"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Question Bank</span>
              </button>
            </form>

            {/* Create Bilingual Question with Separated Private Key */}
            <form
              onSubmit={handleCreateQuestion}
              className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                  Add Bilingual Question (Private Key Separated)
                </h3>
                <div className="flex items-center gap-2">
                  <span className="font-mono-tabular text-[11px] font-semibold text-[#145A32]">
                    {examQuestions.length} stored
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowBulkImportModal(true)}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[#145A32]/50 bg-[#EAF3ED] px-3 py-1 text-[11px] font-bold text-[#145A32] hover:bg-[#DCECE1] whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    <span>{t(lang, 'bulkImportExamDocBtn')}</span>
                  </button>
                </div>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-3">
                <select
                  value={selectedBankId}
                  onChange={(e) => setSelectedBankId(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-2 text-xs"
                >
                  <option value="default-bank">Default Bank</option>
                  {questionBanks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.titleEn}
                    </option>
                  ))}
                </select>
                <select
                  value={qType}
                  onChange={(e) => setQType(e.target.value as QuestionType)}
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-2 text-xs"
                >
                  <option value="mcq">MCQ</option>
                  <option value="true_false">True / False</option>
                  <option value="multi_select">Multi-Select</option>
                  <option value="numeric">Numeric</option>
                  <option value="short">Short Answer</option>
                  <option value="long">Long Answer</option>
                  <option value="oral">Hifzi / Tajwiid Oral</option>
                  <option value="file">File Upload</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={qMaxMarks}
                  onChange={(e) => setQMaxMarks(e.target.value)}
                  placeholder="Max Marks"
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-2 font-mono-tabular text-xs"
                />
                <input
                  required
                  placeholder="Question Prompt (English)"
                  value={qPromptEn}
                  onChange={(e) => setQPromptEn(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-3"
                />
                <input
                  placeholder="Gaaffii (Afaan Oromoo)"
                  value={qPromptOm}
                  onChange={(e) => setQPromptOm(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-3"
                />
                {(qType === 'mcq' || qType === 'multi_select') && (
                  <>
                    <input
                      placeholder="Option A (EN)"
                      value={qOptAEn}
                      onChange={(e) => setQOptAEn(e.target.value)}
                      className="rounded-lg border border-[#D6E3DA] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      placeholder="Option B (EN)"
                      value={qOptBEn}
                      onChange={(e) => setQOptBEn(e.target.value)}
                      className="rounded-lg border border-[#D6E3DA] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      placeholder="Option C (EN optional)"
                      value={qOptCEn}
                      onChange={(e) => setQOptCEn(e.target.value)}
                      className="rounded-lg border border-[#D6E3DA] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      placeholder="Option D (EN optional)"
                      value={qOptDEn}
                      onChange={(e) => setQOptDEn(e.target.value)}
                      className="rounded-lg border border-[#D6E3DA] px-2.5 py-1.5 text-xs"
                    />
                    <input
                      placeholder={`${t(lang, 'optionELabel')} (optional)`}
                      value={qOptEEn}
                      onChange={(e) => setQOptEEn(e.target.value)}
                      className="rounded-lg border border-[#D6E3DA] px-2.5 py-1.5 text-xs"
                    />
                    <select
                      value={qCorrectOpt}
                      onChange={(e) => setQCorrectOpt(e.target.value)}
                      className="rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-2.5 py-1.5 text-xs font-semibold"
                    >
                      <option value="opt_a">Key: Option A</option>
                      <option value="opt_b">Key: Option B</option>
                      <option value="opt_c">Key: Option C</option>
                      <option value="opt_d">Key: Option D</option>
                      <option value="opt_e">Key: Option E</option>
                    </select>
                  </>
                )}
                {qType === 'true_false' && (
                  <select
                    value={qCorrectOpt}
                    onChange={(e) => setQCorrectOpt(e.target.value)}
                    className="rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="true">Key: True</option>
                    <option value="false">Key: False</option>
                  </select>
                )}
                {qType === 'numeric' && (
                  <input
                    type="number"
                    placeholder="Exact Numeric Key"
                    value={qNumericTarget}
                    onChange={(e) => setQNumericTarget(e.target.value)}
                    className="rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-2.5 py-1.5 font-mono-tabular text-xs"
                  />
                )}
                <select
                  value={qDifficulty}
                  onChange={(e) => setQDifficulty(e.target.value as DifficultyLevel)}
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-1.5 text-xs"
                >
                  <option value="foundation">Foundation</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
                <select
                  value={qStatus}
                  onChange={(e) => setQStatus(e.target.value as QuestionStatus)}
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-1.5 text-xs"
                >
                  <option value="approved">Approved</option>
                  <option value="draft">Draft</option>
                  <option value="retired">Retired</option>
                </select>
                <input
                  placeholder="Private Marker Guidance (staff only)..."
                  value={qMarkerNotes}
                  onChange={(e) => setQMarkerNotes(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-1.5 text-xs sm:col-span-3"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                Save Question & Private Key
              </button>
            </form>
          </div>

          {/* Exam Blueprint Builder */}
          <form
            onSubmit={handleCreateBlueprint}
            className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4"
          >
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              Assemble Exam Blueprint (Select Approved Questions)
            </h3>
            <div className="grid gap-3 sm:grid-cols-4">
              <input
                required
                placeholder="Exam Title (English)"
                value={bpTitleEn}
                onChange={(e) => setBpTitleEn(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <input
                placeholder="Maqaa Qormaataa (OM)"
                value={bpTitleOm}
                onChange={(e) => setBpTitleOm(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <input
                placeholder="Subject"
                value={bpSubject}
                onChange={(e) => setBpSubject(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={5}
                max={240}
                value={bpTimeLimit}
                onChange={(e) => setBpTimeLimit(e.target.value)}
                placeholder="Time Limit (min)"
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={bpOfflineEnabled}
                  onChange={(e) => setBpOfflineEnabled(e.target.checked)}
                  className="accent-[#145A32]"
                />
                <span>Allow Signed Offline Exam Packages</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={bpRandomize}
                  onChange={(e) => setBpRandomize(e.target.checked)}
                  className="accent-[#145A32]"
                />
                <span>Deterministic Per-Student Question Order</span>
              </label>
              <div className="inline-flex items-center gap-2">
                <span className="font-semibold text-[#0B3D2E]">Proctor Mode Lock:</span>
                <div
                  role="group"
                  aria-label="Blueprint Proctor Mode On or Off"
                  className="inline-flex overflow-hidden rounded-lg border border-[#D6E3DA] bg-white font-bold"
                >
                  <button
                    type="button"
                    onClick={() => setBpAntiCheatingEnabled(true)}
                    className={`px-3 py-1 text-xs transition ${
                      bpAntiCheatingEnabled
                        ? 'bg-paper-green text-white'
                        : 'text-[#4A6355] hover:bg-[#F3F7F4]'
                    }`}
                  >
                    ON
                  </button>
                  <button
                    type="button"
                    onClick={() => setBpAntiCheatingEnabled(false)}
                    className={`px-3 py-1 text-xs transition ${
                      !bpAntiCheatingEnabled
                        ? 'bg-paper-amber text-white'
                        : 'text-[#4A6355] hover:bg-[#F3F7F4]'
                    }`}
                  >
                    OFF
                  </button>
                </div>
              </div>
            </div>
            {/* Question Selection Toolbar: Select All / Clear Selection & Status View Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Bulk Question Selection Controls"
                  className="inline-flex overflow-hidden rounded-lg border border-[#D6E3DA] bg-white"
                >
                  <button
                    type="button"
                    data-testid="bp-select-all-btn"
                    disabled={bpVisibleQuestions.length === 0}
                    onClick={handleSelectAllBpQuestions}
                    className="min-h-[36px] border-r border-[#D6E3DA] px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#EAF3ED] disabled:opacity-40 whitespace-nowrap"
                  >
                    Select All ({bpVisibleQuestions.length})
                  </button>
                  <button
                    type="button"
                    data-testid="bp-clear-selection-btn"
                    disabled={bpSelectedQIds.length === 0}
                    onClick={handleClearBpSelection}
                    className="min-h-[36px] px-3 py-1.5 text-xs font-bold text-[#4A6355] hover:bg-[#F3F7F4] disabled:opacity-40 whitespace-nowrap"
                  >
                    Clear Selection
                  </button>
                </div>

                <div
                  role="group"
                  aria-label="Filter Question Status Scope"
                  className="inline-flex rounded-lg border border-[#D6E3DA] bg-[#F3F7F4] p-0.5 text-[11px] font-semibold"
                >
                  <button
                    type="button"
                    onClick={() => setBpQuestionFilter('approved')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      bpQuestionFilter === 'approved'
                        ? 'bg-white text-[#0B3D2E] shadow-xs'
                        : 'text-[#4A6355] hover:text-[#0B3D2E]'
                    }`}
                  >
                    Approved Only ({examQuestions.filter((q) => q.status === 'approved').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBpQuestionFilter('all')}
                    className={`rounded-md px-2.5 py-1 transition ${
                      bpQuestionFilter === 'all'
                        ? 'bg-white text-[#0B3D2E] shadow-xs'
                        : 'text-[#4A6355] hover:text-[#0B3D2E]'
                    }`}
                  >
                    All Statuses ({examQuestions.length})
                  </button>
                </div>
              </div>

              <span className="font-mono-tabular text-xs font-semibold text-[#4A6355]">
                {bpSelectedQIds.length} / {bpVisibleQuestions.length} selected
              </span>
            </div>

            {/* Batch Action Bar (Visible when >= 1 question is selected) */}
            {bpSelectedQIds.length > 0 && (
              <div
                data-testid="exam-blueprint-batch-bar"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#145A32]/35 bg-[#EAF3ED]/80 px-3.5 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-tabular font-bold text-[#0B3D2E]">
                    {bpSelectedQIds.length} selected
                  </span>
                  <span aria-hidden="true" className="text-[#4A6355]">·</span>
                  <span className="text-[#334E3F] font-semibold">Set Status:</span>
                  <button
                    type="button"
                    disabled={bpBatchBusy}
                    onClick={() => void handleBulkToggleQuestionStatus('approved')}
                    className="min-h-[34px] rounded-lg border border-[#145A32] bg-white px-2.5 py-1 text-[11px] font-bold text-[#145A32] hover:bg-[#145A32] hover:text-white disabled:opacity-50 whitespace-nowrap"
                  >
                    Approve Selected
                  </button>
                  <button
                    type="button"
                    disabled={bpBatchBusy}
                    onClick={() => void handleBulkToggleQuestionStatus('draft')}
                    className="min-h-[34px] rounded-lg border border-amber-400 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    Set Draft
                  </button>
                  <button
                    type="button"
                    disabled={bpBatchBusy}
                    onClick={() => void handleBulkToggleQuestionStatus('retired')}
                    className="min-h-[34px] rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                  >
                    Retire
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {examBlueprints.length > 0 && (
                    <>
                      <select
                        aria-label="Target Exam Blueprint for Batch Action"
                        value={bpTargetBlueprintId}
                        onChange={(e) => setBpTargetBlueprintId(e.target.value)}
                        className="min-h-[34px] max-w-[220px] rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0B3D2E]"
                      >
                        {examBlueprints.map((bp) => (
                          <option key={bp.id} value={bp.id}>
                            {bp.titleEn} ({bp.questionRefs.length} Qs)
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={bpBatchBusy || !bpTargetBlueprintId}
                        onClick={() => void handleBulkAssignToBlueprint()}
                        className="min-h-[34px] rounded-lg bg-[#145A32] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50 whitespace-nowrap"
                      >
                        Assign to Blueprint
                      </button>
                      <button
                        type="button"
                        disabled={bpBatchBusy || !bpTargetBlueprintId}
                        onClick={() => void handleBulkRemoveFromBlueprint()}
                        className="min-h-[34px] rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-bold text-rose-800 hover:bg-rose-50 disabled:opacity-50 whitespace-nowrap"
                      >
                        Remove from Blueprint
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleClearBpSelection}
                    className="min-h-[34px] rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-1 text-[11px] font-bold text-[#4A6355] hover:bg-[#F3F7F4] whitespace-nowrap"
                  >
                    Remove from Selection
                  </button>
                </div>
              </div>
            )}

            <div className="max-h-44 overflow-y-auto rounded-lg border border-[#D6E3DA] divide-y divide-[#EAF3ED]">
              {bpVisibleQuestions.map((q) => {
                const checked = bpSelectedQIds.includes(q.id);
                return (
                  <label
                    key={q.id}
                    className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-[#F3F7F4]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setBpSelectedQIds((prev) =>
                            checked ? prev.filter((id) => id !== q.id) : [...prev, q.id]
                          )
                        }
                        className="accent-[#145A32]"
                      />
                      <span className="font-mono-tabular font-bold uppercase text-[#145A32]">
                        [{q.type}]
                      </span>
                      <span className="truncate font-medium text-[#0B3D2E]">{q.promptEn}</span>
                    </span>
                    <span className="font-mono-tabular shrink-0 text-[#4A6355]">
                      {q.status.toUpperCase()} · {q.maxMarks}m
                    </span>
                  </label>
                );
              })}
              {bpVisibleQuestions.length === 0 && (
                <p className="p-3 text-center text-xs text-[#4A6355]">
                  No questions match the current filter. Add a question above or switch to All Statuses.
                </p>
              )}
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
            >
              Create Blueprint ({bpSelectedQIds.length} Qs)
            </button>
          </form>

          {/* Existing Blueprints Lifecycle Table */}
          <div className="overflow-hidden rounded-xl border border-[#D6E3DA] bg-white">
            <div className="border-b border-[#EAF3ED] px-4 py-3">
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                Exam Blueprints & Published Projections ({examBlueprints.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Title</th>
                    <th className="px-4 py-2.5 font-semibold">Ver</th>
                    <th className="px-4 py-2.5 font-semibold">Policy</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Lifecycle Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAF3ED]">
                  {examBlueprints.map((bp) => (
                    <tr key={bp.id}>
                      <td className="px-4 py-2.5">
                        <p className="font-bold text-[#0B3D2E]">{bp.titleEn}</p>
                        <p className="text-[11px] text-[#4A6355]">
                          {bp.questionRefs.length} Qs · {bp.totalMarks} marks · {bp.timeLimitMinutes} min
                        </p>
                      </td>
                      <td className="px-4 py-2.5 font-mono-tabular">v{bp.version}</td>
                      <td className="px-4 py-2.5 text-[11px] space-y-1">
                        <div>{bp.offlineEnabled ? 'Offline Allowed' : 'Online Only'}</div>
                        <div className="inline-flex items-center overflow-hidden rounded border border-[#D6E3DA] bg-white font-bold">
                          <span className="px-1.5 py-0.5 text-[10px] text-[#4A6355] border-r border-[#D6E3DA]">
                            Proctor Mode
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleExamAntiCheating(bp.id, true, bp.titleEn)
                            }
                            className={`px-2 py-0.5 text-[10px] transition ${
                              bp.antiCheatingEnabled !== false
                                ? 'bg-paper-green text-white'
                                : 'text-[#4A6355] hover:bg-[#F3F7F4]'
                            }`}
                          >
                            ON
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleExamAntiCheating(bp.id, false, bp.titleEn)
                            }
                            className={`px-2 py-0.5 text-[10px] transition ${
                              bp.antiCheatingEnabled === false
                                ? 'bg-paper-amber text-white'
                                : 'text-[#4A6355] hover:bg-[#F3F7F4]'
                            }`}
                          >
                            OFF
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-semibold uppercase text-[#145A32]">
                        {bp.status}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {bp.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => void handlePublishBlueprintProjection(bp, 'open')}
                              className="rounded bg-[#145A32] px-2.5 py-1 text-[11px] font-bold text-white"
                            >
                              Open & Publish
                            </button>
                          )}
                          {bp.status === 'open' && (
                            <button
                              type="button"
                              onClick={() => void handlePublishBlueprintProjection(bp, 'closed')}
                              className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900"
                            >
                              Close Window
                            </button>
                          )}
                          {bp.shareToken ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleCopyExamLink(bp.id, bp.shareToken!)}
                                className="inline-flex items-center gap-1 rounded border border-[#145A32]/40 bg-[#EAF3ED] px-2.5 py-1 text-[11px] font-bold text-[#145A32]"
                              >
                                {copiedExamLinkId === `${bp.id}:${bp.shareToken}` ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                <span>
                                  {copiedExamLinkId === `${bp.id}:${bp.shareToken}`
                                    ? t(lang, 'examLinkCopied')
                                    : t(lang, 'copyExamLink')}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleOpenExistingSharePanel(bp.id, bp.shareToken!)}
                                className="inline-flex items-center gap-1 rounded border border-[#C49A45]/70 bg-[#FBF8EE] px-2.5 py-1 text-[11px] font-bold text-[#7A5915]"
                              >
                                <QrCode className="h-3 w-3" />
                                <span>Student Tokens / QR</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleGenerateExamShareLink(bp)}
                              className="inline-flex items-center gap-1 rounded border border-[#145A32] bg-white px-2.5 py-1 text-[11px] font-bold text-[#145A32] hover:bg-[#EAF3ED]"
                            >
                              <Link2 className="h-3 w-3" />
                              <span>{t(lang, 'generateExamLink')}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleCloneBlueprintVersion(bp)}
                            className="inline-flex items-center gap-1 rounded border border-[#D6E3DA] px-2 py-1 text-[11px] font-semibold"
                          >
                            <Copy className="h-3 w-3" /> New Version
                          </button>
                          {isExaminerRole && (
                            <button
                              type="button"
                              onClick={() => setPendingDeleteExam({ id: bp.id, title: bp.titleEn })}
                              className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-1 text-[11px] font-bold text-red-700 hover:bg-red-100"
                            >
                              <Trash2 className="h-3 w-3" /> {t(lang, 'removeExamFromWebsite')}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Shareable Student Exam Link, Short-Lived Student Token Generator & WhatsApp / QR Panel */}
          {sharePanelExamId && (() => {
            const shareBp = examBlueprints.find((b) => b.id === sharePanelExamId);
            if (!shareBp) return null;
            const displayedToken =
              activeGeneratedStudentToken?.examId === shareBp.id
                ? activeGeneratedStudentToken.token
                : shareBp.shareToken || '';
            if (!displayedToken) return null;

            const shareUrl = buildStudentExamShareUrl(shareBp.id, displayedToken);
            const targetStu = students.find((s) => s.id === shareTargetStudentId);
            const phoneNorm = targetStu
              ? normalizeWhatsAppPhone(targetStu.guardianPhone || '')
              : { valid: false, digits: '', e164: '' };
            const waText = [
              `Assalamu Alaikum${targetStu ? ` (${targetStu.fullName})` : ''},`,
              `Al-Furqaan Markaz Examination Link: ${shareBp.titleEn}`,
              `Time Limit: ${shareBp.timeLimitMinutes} min · Total Marks: ${shareBp.totalMarks}`,
              activeGeneratedStudentToken
                ? `Valid Until: ${new Date(activeGeneratedStudentToken.expiresAt).toLocaleString()}`
                : '',
              `Open Exam Link: ${shareUrl}`,
            ]
              .filter(Boolean)
              .join('\n');
            const waHref = phoneNorm.valid
              ? `https://wa.me/${phoneNorm.digits}?text=${encodeURIComponent(waText)}`
              : `https://wa.me/?text=${encodeURIComponent(waText)}`;
            const bpTokens = examShareTokens.filter((tk) => tk.examId === shareBp.id);

            return (
              <div className="rounded-xl border border-[#145A32]/50 bg-[#F9FBF9] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#D6E3DA] pb-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#145A32]">
                      {activeGeneratedStudentToken
                        ? `Short-Lived Token for ${activeGeneratedStudentToken.studentName} (${activeGeneratedStudentToken.studentCode})`
                        : t(lang, 'studentExamLinkLabel')}
                    </p>
                    <h4 className="font-display text-sm font-bold text-[#0B3D2E]">
                      {shareBp.titleEn} (v{shareBp.version}) · {shareBp.totalMarks} Marks
                    </h4>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleGenerateExamShareLink(shareBp, true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#334E3F] hover:border-[#145A32]"
                    >
                      <RefreshCw className="h-3 w-3" />
                      <span>Rotate Exam Link</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSharePanelExamId(null)}
                      className="rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#4A6355]"
                    >
                      Close
                    </button>
                  </div>
                </div>

                {/* Specific Student Short-Lived Firestore Token Generator */}
                <div className="rounded-xl border border-[#D6E3DA] bg-white p-3.5 space-y-2.5">
                  <p className="text-xs font-bold text-[#0B3D2E]">
                    {t(lang, 'generateStudentExamToken')}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={shareTargetStudentId}
                      onChange={(e) => setShareTargetStudentId(e.target.value)}
                      className="min-w-[220px] flex-1 rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 text-xs"
                    >
                      <option value="">Select Student for Dedicated Token...</option>
                      {students
                        .filter((s) => s.status === 'active')
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.code} · {s.fullName} ({s.guardianPhone || 'No phone'})
                          </option>
                        ))}
                    </select>
                    <select
                      aria-label={t(lang, 'tokenExpiresIn')}
                      value={shareTtlHours}
                      onChange={(e) => setShareTtlHours(Number(e.target.value))}
                      className="rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-2 text-xs font-semibold"
                    >
                      <option value={2}>2 hours</option>
                      <option value={4}>4 hours</option>
                      <option value={12}>12 hours</option>
                      <option value={24}>24 hours</option>
                    </select>
                    <button
                      type="button"
                      disabled={!shareTargetStudentId}
                      onClick={() =>
                        void handleGenerateStudentExamToken(shareBp, shareTargetStudentId, shareTtlHours)
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-paper-green px-3.5 py-2 text-xs font-bold text-white hover:bg-paper-green-hover disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>Issue Student Token</span>
                    </button>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-12">
                  <div className="space-y-3 md:col-span-8">
                    <div className="flex flex-wrap gap-2">
                      <input
                        readOnly
                        value={shareUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        className="min-w-[240px] flex-1 rounded-lg border border-[#D6E3DA] bg-white px-3 py-2 font-mono-tabular text-xs text-[#0B3D2E]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopyExamLink(shareBp.id, displayedToken)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] whitespace-nowrap shrink-0"
                      >
                        {copiedExamLinkId === `${shareBp.id}:${displayedToken}` ? (
                          <Check className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {copiedExamLinkId === `${shareBp.id}:${displayedToken}`
                            ? t(lang, 'examLinkCopied')
                            : t(lang, 'copyExamLink')}
                        </span>
                      </button>
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#145A32]/50 bg-[#EAF3ED] px-4 py-2 text-xs font-bold text-[#145A32] hover:bg-[#DCECE1] whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                        <span>{t(lang, 'sendExamLinkWhatsApp')}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {bpTokens.length > 0 && (
                      <div className="max-h-40 overflow-y-auto rounded-lg border border-[#D6E3DA] bg-white divide-y divide-[#EAF3ED]">
                        <div className="bg-[#F3F7F4] px-3 py-1.5 text-[11px] font-bold text-[#334E3F]">
                          {t(lang, 'studentTokensListTitle')} ({bpTokens.length})
                        </div>
                        {bpTokens.slice(0, 12).map((tk) => {
                          const expired = Date.parse(tk.expiresAt) <= Date.now();
                          return (
                            <div
                              key={tk.id}
                              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]"
                            >
                              <div className="min-w-0">
                                <p className="font-bold text-[#0B3D2E] truncate">
                                  {tk.studentCode} · {tk.studentName}
                                </p>
                                <p className="font-mono-tabular text-[#4A6355]">
                                  {tk.token} · Exp: {new Date(tk.expiresAt).toLocaleString()}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`rounded px-1.5 py-0.5 font-bold uppercase ${
                                    tk.revoked
                                      ? 'bg-red-100 text-red-800'
                                      : tk.used
                                        ? 'bg-blue-100 text-blue-800'
                                        : expired
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-paper-mint text-paper-green'
                                  }`}
                                >
                                  {tk.revoked ? 'Revoked' : tk.used ? 'Used' : expired ? 'Expired' : 'Active'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyExamLink(shareBp.id, tk.token)}
                                  className="rounded border border-[#D6E3DA] px-2 py-0.5 font-semibold text-[#145A32] hover:bg-[#EAF3ED]"
                                >
                                  {copiedExamLinkId === `${shareBp.id}:${tk.token}` ? 'Copied!' : 'Copy URL'}
                                </button>
                                {!tk.revoked && (
                                  <button
                                    type="button"
                                    onClick={() => void handleRevokeStudentToken(tk.id)}
                                    className="rounded border border-red-200 px-2 py-0.5 font-semibold text-red-700 hover:bg-red-50"
                                  >
                                    Revoke
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-center justify-center rounded-xl border border-[#D6E3DA] bg-white p-3 md:col-span-4">
                    {shareQrDataUrl ? (
                      <img
                        src={shareQrDataUrl}
                        alt={t(lang, 'examLinkQrTitle')}
                        className="h-32 w-32 rounded border border-[#EAF3ED]"
                      />
                    ) : (
                      <QrCode className="h-16 w-16 text-[#145A32]" />
                    )}
                    <p className="mt-1.5 text-center text-[11px] font-semibold text-[#4A6355]">
                      {t(lang, 'examLinkQrTitle')}
                    </p>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 3: MARKING QUEUE, HIFZI/TAJWIID RUBRICS & REVISIONS */}
      {activeTab === 'marking' && isStaffMarker && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-[#D6E3DA] bg-white p-4 space-y-3 lg:col-span-5">
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              Attempts & Marking Queue ({examAttempts.length})
            </h3>
            {examAttempts.length === 0 ? (
              <p className="text-xs text-[#4A6355]">No exam attempts submitted yet.</p>
            ) : (
              <div className="divide-y divide-[#EAF3ED]">
                {examAttempts.map((att) => (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() => setSelectedAttemptId(att.id)}
                    className={`w-full py-2.5 px-2 text-start text-xs rounded-lg transition ${
                      selectedAttempt?.id === att.id ? 'bg-[#EAF3ED]' : 'hover:bg-[#F9FBF9]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0B3D2E]">
                        {att.studentCode} · {att.studentName}
                      </span>
                      <span
                        className={`font-mono-tabular uppercase font-bold ${
                          att.status === 'needs_review'
                            ? 'text-red-700'
                            : att.status === 'marked'
                              ? 'text-[#145A32]'
                              : 'text-[#B45309]'
                        }`}
                      >
                        {att.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#4A6355]">
                      {att.examTitle} · {att.mode} · {att.totalMarks}/{att.maximumMarks} ({att.percentage}%)
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-5 lg:col-span-7">
            {!selectedAttempt ? (
              <p className="text-xs text-[#4A6355]">Select an attempt on the left to mark or sign off rubric criteria.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EAF3ED] pb-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                      {selectedAttempt.studentName} ({selectedAttempt.studentCode})
                    </h3>
                    <p className="font-mono-tabular text-xs text-[#4A6355]">
                      {selectedAttempt.examTitle} · Receipt: {selectedAttempt.receiptCode || 'DRAFT'} · Score:{' '}
                      <strong className="text-[#145A32]">
                        {selectedAttempt.totalMarks}/{selectedAttempt.maximumMarks} ({selectedAttempt.percentage}%)
                      </strong>
                      {(selectedAttempt.focusEventsCount || 0) > 0 && (
                        <span className="ml-2 inline-flex items-center rounded-full border border-amber-400 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          Focus Events: {selectedAttempt.focusEventsCount}
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setAuditPlaybackAttempt(selectedAttempt)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#145A32]/40 bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#145A32] hover:bg-[#DCECE1]"
                    >
                      <History className="h-3.5 w-3.5" />
                      <span>{t(lang, 'auditPlaybackBtn')}</span>
                    </button>
                    {selectedAttempt.status === 'needs_review' && (
                      <button
                        type="button"
                        onClick={() => void handleResolveNeedsReview(selectedAttempt, true)}
                        className="rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900"
                      >
                        Teacher Verify & Recover Offline Sync
                      </button>
                    )}
                    {(isManagement || isStaffMarker) &&
                      selectedAttempt.status === 'marked' &&
                      !selectedAttempt.releasedToLearner && (
                        <button
                          type="button"
                          onClick={() => void handleReleaseAttemptReport(selectedAttempt)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#145A32] px-3.5 py-1.5 text-xs font-bold text-white"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          <span>Release to Student/Guardian</span>
                        </button>
                      )}
                  </div>
                </div>

                {/* Learner Submitted Answers & Manual Question Scoring */}
                <div className="space-y-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wide text-[#4A6355]">
                    Submitted Responses & Manual Scoring
                  </h4>
                  {Object.entries(selectedAttempt.answers || {}).map(([qId, ansVal], respIdx) => {
                    const q = questionsById.get(qId);
                    return (
                      <div
                        key={qId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] p-3 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#0B3D2E]">
                            {formatQuestionOrdinal(respIdx)} · {q ? q.promptEn : qId} ({q?.type || 'item'})
                          </p>
                          <p className="mt-0.5 text-[#334E3F]">
                            Response: <strong>{Array.isArray(ansVal) ? ansVal.join(', ') : String(ansVal)}</strong>
                          </p>
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={q?.maxMarks || 100}
                          placeholder={`Marks /${q?.maxMarks || 10}`}
                          value={manualMarksInput[qId] ?? ''}
                          onChange={(e) =>
                            setManualMarksInput((prev) => ({ ...prev, [qId]: e.target.value }))
                          }
                          className="w-28 rounded-lg border border-[#D6E3DA] bg-white px-2.5 py-1.5 font-mono-tabular text-xs"
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Bilingual Hifzi & Tajwiid Rubric Scoring Matrix */}
                <div className="space-y-3 border-t border-[#EAF3ED] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-display text-xs font-bold text-[#0B3D2E]">
                      Hifzi & Tajwiid Oral Recitation Rubric (Teacher Sign-Off Required)
                    </h4>
                    <select
                      value={teacherConfidence}
                      onChange={(e) =>
                        setTeacherConfidence(
                          e.target.value as RecitationRubricAssessment['teacherConfidence']
                        )
                      }
                      className="rounded-lg border border-[#D6E3DA] px-2.5 py-1 text-xs"
                    >
                      <option value="high">Confidence: High</option>
                      <option value="moderate">Confidence: Moderate</option>
                      <option value="needs_followup">Needs Second Examiner Review</option>
                    </select>
                  </div>

                  {defaultRubric.criteria.map((cr) => {
                    const sc = rubricScores[cr.id] || {
                      criterionId: cr.id,
                      level: 'independent' as RubricProficiencyLevel,
                      marksAwarded: cr.maxMarks,
                      majorErrors: 0,
                      minorErrors: 0,
                      evidenceNote: '',
                    };
                    return (
                      <div
                        key={cr.id}
                        className="rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] p-3 space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-bold text-[#0B3D2E]">
                              [{cr.category.toUpperCase()}] {lang === 'om' ? cr.titleOm : cr.titleEn}
                            </span>
                            <p className="text-[11px] text-[#4A6355]">
                              {cr.descriptors[sc.level][lang === 'om' ? 'om' : 'en']}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={aiSuggestLoading}
                            onClick={() => void handleRequestAiRubricSuggestion(cr.id, cr.titleEn)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-2.5 py-1 text-[11px] font-bold text-[#7A5915]"
                          >
                            <Sparkles className="h-3 w-3" />
                            <span>{t(lang, 'aiDraftSuggestBtn')}</span>
                          </button>
                        </div>

                        <div className="grid gap-2 sm:grid-cols-4">
                          <select
                            value={sc.level}
                            onChange={(e) => {
                              const nextLevel = e.target.value as RubricProficiencyLevel;
                              const marks = computeRubricCriterionMarks({
                                criterion: cr,
                                level: nextLevel,
                                majorErrors: sc.majorErrors,
                                minorErrors: sc.minorErrors,
                              });
                              setRubricScores((prev) => ({
                                ...prev,
                                [cr.id]: { ...sc, level: nextLevel, marksAwarded: marks },
                              }));
                            }}
                            className="rounded border border-[#D6E3DA] bg-white px-2 py-1 text-xs"
                          >
                            <option value="independent">Independent</option>
                            <option value="with_prompt">With Prompt</option>
                            <option value="inconsistent">Inconsistent</option>
                            <option value="not_demonstrated">Not Demonstrated</option>
                          </select>
                          <input
                            type="number"
                            min={0}
                            value={sc.majorErrors}
                            onChange={(e) => {
                              const major = Math.max(0, Number(e.target.value) || 0);
                              const marks = computeRubricCriterionMarks({
                                criterion: cr,
                                level: sc.level,
                                majorErrors: major,
                                minorErrors: sc.minorErrors,
                              });
                              setRubricScores((prev) => ({
                                ...prev,
                                [cr.id]: { ...sc, majorErrors: major, marksAwarded: marks },
                              }));
                            }}
                            placeholder="Major Errors"
                            className="rounded border border-[#D6E3DA] bg-white px-2 py-1 font-mono-tabular text-xs"
                          />
                          <input
                            type="number"
                            min={0}
                            value={sc.minorErrors}
                            onChange={(e) => {
                              const minor = Math.max(0, Number(e.target.value) || 0);
                              const marks = computeRubricCriterionMarks({
                                criterion: cr,
                                level: sc.level,
                                majorErrors: sc.majorErrors,
                                minorErrors: minor,
                              });
                              setRubricScores((prev) => ({
                                ...prev,
                                [cr.id]: { ...sc, minorErrors: minor, marksAwarded: marks },
                              }));
                            }}
                            placeholder="Minor Errors"
                            className="rounded border border-[#D6E3DA] bg-white px-2 py-1 font-mono-tabular text-xs"
                          />
                          <div className="flex items-center justify-end font-mono-tabular font-bold text-[#145A32]">
                            {sc.marksAwarded} / {cr.maxMarks}
                          </div>
                        </div>
                        <input
                          placeholder="Evidence / Tajwiid observation note..."
                          value={sc.evidenceNote}
                          onChange={(e) =>
                            setRubricScores((prev) => ({
                              ...prev,
                              [cr.id]: { ...sc, evidenceNote: e.target.value },
                            }))
                          }
                          className="w-full rounded border border-[#D6E3DA] bg-white px-2.5 py-1 text-xs"
                        />
                      </div>
                    );
                  })}

                  {aiSuggestion && (
                    <div className="rounded-xl border border-[#C49A45] bg-[#FFFBEB] p-3.5 text-xs space-y-2">
                      <p className="font-bold text-[#7A5915]">
                        Gemini Bounded Draft Suggestion (Level {aiSuggestion.level} · Confidence{' '}
                        {Math.round(aiSuggestion.confidence * 100)}%)
                      </p>
                      <p className="text-[#334E3F]">{aiSuggestion.evidence}</p>
                      <p className="font-mono-tabular text-[10px] text-[#7A5915]">
                        Model: {aiSuggestion.modelVersion} · Schema: {aiSuggestion.schemaVersion} · Hash:{' '}
                        {aiSuggestion.responseHash.slice(0, 12)} (AI never publishes marks or verifies Qur'an recitation independently)
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleAcceptAiSuggestion}
                          className="rounded bg-[#145A32] px-3 py-1 font-bold text-white"
                        >
                          Accept Draft into Rubric
                        </button>
                        <button
                          type="button"
                          onClick={() => setAiSuggestion(null)}
                          className="rounded border border-[#D6E3DA] bg-white px-3 py-1"
                        >
                          Reject / Override Manually
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <input
                      placeholder="Revision / Sign-off note (mandatory when revising marked scores)..."
                      value={revisionReason}
                      onChange={(e) => setRevisionReason(e.target.value)}
                      className="min-w-[260px] flex-1 rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveMarking(false)}
                      className="rounded-lg border border-[#145A32] bg-[#EAF3ED] px-4 py-2 text-xs font-bold text-[#145A32]"
                    >
                      Save Written Marks Only
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveMarking(true)}
                      className="rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
                    >
                      Sign Off Hifzi/Tajwiid Rubric & Save
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3B: EXAM ANALYTICS & SESSION AUDIT PLAYBACK */}
      {activeTab === 'analytics' && (isStaffMarker || user.role === 'auditor') && (
        <ExamAnalyticsTab
          examAttempts={examAttempts}
          examBlueprints={examBlueprints}
          exams={exams}
          students={students}
          halaqahs={halaqahs}
          studentDocuments={studentDocuments}
          defaultPassingPct={settings.gradingScale?.maqbulMin || 50}
          onOpenAuditPlayback={(att) => setAuditPlaybackAttempt(att)}
        />
      )}

      {/* TAB 4: EXISTING TERM ASSESSMENTS & REPORT CARDS (REUSED — ZERO DUPLICATION) */}
      {activeTab === 'assessments' && (
        <ExamsModule
          lang={lang}
          user={user}
          students={students}
          exams={exams}
          settings={settings}
          studentDocuments={studentDocuments}
        />
      )}

      {/* TAB 5: EXISTING CERTIFICATES, TRANSCRIPTS & A4 VAULT (REUSED — ZERO DUPLICATION) */}
      {activeTab === 'certificates' && (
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

      {/* TAB 6: SYNC HEALTH, MARK REVISIONS & SCOPED SERVER EXPORTS */}
      {activeTab === 'monitor' && isSupportOrAdmin && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
              <p className="text-xs font-semibold text-[#4A6355]">Total Attempts</p>
              <p className="mt-1 font-mono-tabular text-xl font-bold text-[#0B3D2E]">
                {examAttempts.length}
              </p>
            </div>
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4">
              <p className="text-xs font-semibold text-amber-900">Needs Review / Sync Failures</p>
              <p className="mt-1 font-mono-tabular text-xl font-bold text-amber-900">
                {examAttempts.filter((a) => a.status === 'needs_review').length}
              </p>
            </div>
            <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
              <p className="text-xs font-semibold text-[#4A6355]">Released Snapshot Reports</p>
              <p className="mt-1 font-mono-tabular text-xl font-bold text-[#145A32]">
                {releasedExamReports.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#D6E3DA] bg-white p-4">
              <p className="text-xs font-semibold text-[#4A6355]">Mark Revisions Logged</p>
              <p className="mt-1 font-mono-tabular text-xl font-bold text-[#0B3D2E]">
                {examMarkRevisions.length}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#C49A45]/60 bg-white p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                  Scoped Examination Exports (Formula-Escaped Multi-Sheet XLSX & Signed PDF)
                </h3>
                <p className="text-xs text-[#4A6355]">
                  Includes Summary, Learner, Question Analysis, Hifzi/Tajwiid Rubric, and Metadata sheets with Verification Code.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={exportExamId}
                  onChange={(e) => setExportExamId(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-1.5 text-xs"
                >
                  <option value="all">All Blueprints / Cohort</option>
                  {examBlueprints.map((bp) => (
                    <option key={bp.id} value={bp.id}>
                      {bp.titleEn} (v{bp.version})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={exportBusy}
                  onClick={() => void handleScopedExport('xlsx')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#145A32] px-3.5 py-1.5 text-xs font-bold text-white"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Export Multi-Sheet XLSX</span>
                </button>
                <button
                  type="button"
                  disabled={exportBusy}
                  onClick={() => void handleScopedExport('pdf')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#C49A45] bg-[#FBF8EE] px-3.5 py-1.5 text-xs font-bold text-[#7A5915]"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Export PDF Snapshot</span>
                </button>
              </div>
            </div>
          </div>

          {/* Mark Revisions & Export Jobs Audit Tables */}
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="overflow-hidden rounded-xl border border-[#D6E3DA] bg-white p-4 space-y-2">
              <h4 className="font-display text-xs font-bold text-[#0B3D2E]">
                Append-Only Mark Revision Trail ({examMarkRevisions.length})
              </h4>
              {examMarkRevisions.length === 0 ? (
                <p className="text-xs text-[#4A6355]">No mark revisions recorded yet.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {examMarkRevisions.slice(0, 20).map((rev) => (
                    <div key={rev.id} className="rounded border border-[#EAF3ED] bg-[#F9FBF9] p-2.5">
                      <p className="font-semibold text-[#0B3D2E]">
                        {rev.studentCode}: {rev.previousTotalMarks} → {rev.newTotalMarks}
                      </p>
                      <p className="text-[11px] text-[#4A6355]">
                        By {rev.actorName} ({rev.actorRole}) · {rev.reason}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="overflow-hidden rounded-xl border border-[#D6E3DA] bg-white p-4 space-y-2">
              <h4 className="font-display text-xs font-bold text-[#0B3D2E]">
                Export Job History ({examExportJobs.length})
              </h4>
              {examExportJobs.length === 0 ? (
                <p className="text-xs text-[#4A6355]">No scoped examination export jobs yet.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {examExportJobs.slice(0, 20).map((job) => (
                    <div key={job.id} className="rounded border border-[#EAF3ED] bg-[#F9FBF9] p-2.5">
                      <p className="font-mono-tabular font-bold text-[#145A32]">
                        {job.format.toUpperCase()} · {job.verificationCode || 'EXP'} · {job.rowCount} rows
                      </p>
                      <p className="text-[11px] text-[#4A6355]">
                        Requested by {job.requestedByName} ({job.requestedByRole})
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {showBulkImportModal && (
        <BulkImportModal
          lang={lang}
          user={user}
          defaultEntity="examQuestions"
          students={students}
          halaqahs={halaqahs}
          gradingScale={settings.gradingScale}
          defaultAcademicYear={settings.activeAcademicYear}
          defaultBankId={selectedBankId || 'default-bank'}
          allowEntitySwitch
          onClose={() => setShowBulkImportModal(false)}
        />
      )}

      {/* Confirm Remove Exam Modal (No window.confirm) */}
      {pendingDeleteExam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-paper-ink/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl border border-red-200 bg-paper-card p-6 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h4 className="font-display text-base font-bold text-paper-ink">
                  {t(lang, 'removeExamFromWebsite')}
                </h4>
                <p className="text-xs text-paper-muted">
                  Are you sure you want to remove <strong>{pendingDeleteExam.title}</strong>? This
                  deletes the published exam projection, blueprint, and any share tokens from the
                  website.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingExamBusy}
                onClick={() => setPendingDeleteExam(null)}
                className="min-h-[40px] rounded-xl border border-paper-border bg-white px-4 py-2 text-xs font-bold text-paper-muted"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                disabled={deletingExamBusy}
                onClick={() => void handleConfirmRemoveExam()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deletingExamBusy ? t(lang, 'loading') : t(lang, 'removeExamBtn')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {auditPlaybackAttempt && (
        <ExamAuditPlaybackModal
          attempt={auditPlaybackAttempt}
          questionsById={questionsById}
          onClose={() => setAuditPlaybackAttempt(null)}
        />
      )}
    </div>
  );
};
