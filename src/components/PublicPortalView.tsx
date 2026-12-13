import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { addDoc, collection, doc, getDoc } from 'firebase/firestore';
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  FileCheck2,
  Globe,
  GraduationCap,
  HandHeart,
  Landmark,
  Lock,
  LogIn,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Webhook,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import {
  DEFAULT_SAAS_TENANTS,
  formatDualCalendarDate,
  formatTenantCurrency,
  formatTenantStudentId,
  type TenantConfig,
} from '../lib/tenantScoping.ts';
import {
  compressProfileA4PhotoToDataUrl,
  DEFAULT_GENERAL_PROFILE,
  generatePublicAdmissionRef,
  OFFICIAL_STAFF_DIRECTORY,
} from '../lib/markazDb.ts';
import {
  AL_FURQAAN_BANK_ACCOUNTS,
  ETHIOPIAN_MONTHS,
  gregorianToEthiopian,
} from '../shared/ethiopianCalendar.ts';
import { t } from '../shared/i18n.ts';
import {
  formatETB,
  OFFICIAL_DAMEE_BARNOOTAA,
  OFFICIAL_SAGANTAA_BARNOOTAA,
  todayISOEthiopia,
} from '../shared/quranData.ts';
import { ORDERED_ROLE_IDS, ROLES_CONFIG, type RoleConfig } from '../shared/rolesConfig.ts';
import {
  CourseMaterial,
  GeneralProfileData,
  MarkazLanguage,
  PortalPhoto,
  PublicCertificateSummary,
  StudyTrack,
  UserRole,
} from '../shared/types.ts';
import { A4PhotoUploadPlaceholder } from './A4PhotoUploadPlaceholder.tsx';
import { AlFurqaanGeneralProfileShowcase } from './GeneralProfileModule.tsx';
import { MarkazCrest, PWAInstallButton } from './PwaControls.tsx';

const PORTAL_SIGNIN_ROLES: RoleConfig[] = ORDERED_ROLE_IDS.map((id) => ROLES_CONFIG[id]);

interface PublicProgramCardSpec {
  id: string;
  code: string;
  track: 'Hifz' | 'Qiraat' | 'Tarbiyah' | 'Buusii';
  duration: string;
  level: string;
  titleOm: string;
  titleEn: string;
  titleAr: string;
  summaryOm: string;
  summaryEn: string;
  summaryAr: string;
  syllabus: string[];
}

const PUBLIC_PROGRAM_CARDS: PublicProgramCardSpec[] = [
  {
    id: 'prog-hifz-30',
    code: 'AFQ-HIFZ-30',
    track: 'Hifz',
    duration: '24–36 Months',
    level: 'Full-Time & Part-Time Halqaa',
    titleOm: 'Hifzii Qur’aanaa Guutuu (30 Juz)',
    titleEn: 'Full Qur’an Memorization (30 Juz)',
    titleAr: 'تحفيظ القرآن الكريم كاملاً (30 جزءاً)',
    summaryOm:
      'Sagantaa Sabaq haaraa, Sabqi fi irra-deebii Manzil guyyaa guyyaan Dameelee Al-Furqaan keessatti.',
    summaryEn:
      'Structured daily Sabaq, Sabqi, and Manzil revision cycles led by certified Qurra across our Damee campuses.',
    summaryAr:
      'برنامج يومي متكامل للسبق والسبقي ومراجعة المنزل بإشراف معلمين مجازين عبر فروع المركز.',
    syllabus: [
      'HIFZII QURAANAA (Daily Sabaq & Ijazah Preparation)',
      'MURAAJA’AA (Structured Juz Revision Rotations)',
      'TAJWIIDA / TALQIINA (Makharij & Ahkam Mastery)',
      'Periodic Panel Assessments & Certificate Issuance',
    ],
  },
  {
    id: 'prog-qiraat-tajweed',
    code: 'AFQ-TAJW-02',
    track: 'Qiraat',
    duration: '12 Months',
    level: 'Beginner to Ijazah Track',
    titleOm: 'Qiraat, Tajwiida, Jazarii fi Tuhfaa',
    titleEn: 'Nazirah, Tajweed, Jazariyyah & Tuhfah',
    titleAr: 'التجويد والقراءة والجزرية وتحفة الأطفال',
    summaryOm:
      'Qaraatii Qur’aanaa sirreessuu (Qur’aana Ijaan), Kitaaba Tuhfatul-Atfaal fi Al-Muqaddimah Al-Jazariyyah.',
    summaryEn:
      'Correct recitation from Nazirah (Qur’aana Ijaan) through Tuhfat al-Atfal and Al-Jazariyyah mastery.',
    summaryAr:
      'تصحيح التلاوة من النظر في المصحف إلى حفظ وشرح تحفة الأطفال والمقدمة الجزرية.',
    syllabus: [
      'QUR’AANA IJAAN (Fluency & Mushaf Reading)',
      'TAJWIIDA / TALQIINA (Practical Phonetics & Rules)',
      'TUHFAA (Tuhfat al-Atfal Memorization & Commentary)',
      'JAZARII (Al-Muqaddimah Al-Jazariyyah)',
    ],
  },
  {
    id: 'prog-tarbiyah-shariah',
    code: 'AFQ-SHAR-03',
    track: 'Tarbiyah',
    duration: 'Ongoing Semesters',
    level: 'Youth & Adult Study Circles',
    titleOm: 'Fiqhii, Aqiidaa, Siiraa, Tafsiira fi Riyaada',
    titleEn: 'Fiqh, Creed, Seerah, Tafsir & Hadith Ethics',
    titleAr: 'الفقه والعقيدة والسيرة والتفسير والآداب',
    summaryOm:
      'Barnoota Shari’aa bu’uuraa: Fiqhii, Aqiidaa, Siiraa Nabiyyii, Usuula, Buluuga fi Riyaadus-Saalihiin.',
    summaryEn:
      'Foundational Islamic sciences covering Aqeedah, Fiqh, Prophetic Seerah, Tafsir, Usul, Bulugh & Riyad al-Salihin.',
    summaryAr:
      'دروس العلوم الشرعية والتربية الإسلامية في العقيدة والفقه والسيرة والتفسير والأخلاق.',
    syllabus: [
      'AQIIDAA & TAFSIIRA (Sound Belief & Qur’anic Meaning)',
      'FIQHII & USUULA (Practical Worship & Jurisprudence)',
      'SIIRAA & BULUUGA (Prophetic Biography & Hadith)',
      'RIYAADA (Riyad al-Salihin Character Tarbiyah)',
    ],
  },
  {
    id: 'prog-buusii-support',
    code: 'AFQ-BM-01',
    track: 'Buusii',
    duration: 'Monthly Ethiopian Billing',
    level: 'Track 1A Community Sponsorship',
    titleOm: 'Buusii Miseensaa & Sponsorship Yatiimotaa',
    titleEn: 'Monthly Member Support (Buusii Miseensaa)',
    titleAr: 'نظام دعم الأعضاء الشهري وكفالة الأيتام',
    summaryOm:
      'Deeggarsa waadaa ji’aa qulqulluu Kalaandarii Itoophiyaatiin (BM-ID) kan barattoota rakkatoo fi Markaza deeggaru.',
    summaryEn:
      'Transparent separated monthly supporter pledges (BM-ID) tracked on the Ethiopian Calendar to sponsor Hifz students.',
    summaryAr:
      'نظام شفاف لتعهدات الداعمين الشهرية (BM-ID) وفق التقويم الإثيوبي لدعم المركز وكفالة الطلاب.',
    syllabus: [
      'Track 1A Separated Member Pledge Ledger (BM-ID)',
      'Official CBE, Hijraa, Awash, CBO, Siinqee & Rammis Channels',
      'Ethiopian Month Billing Reconciliation (Fulbaana–Hagayya)',
      'Verified Receipting & A4 PDF Contribution Statements',
    ],
  },
];

interface PublicPortalViewProps {
  lang: MarkazLanguage;
  onChangeLang: (lang: MarkazLanguage) => void;
  onSignInGoogle: (intendedRole?: UserRole) => Promise<void>;
  signingIn: boolean;
  authError: string | null;
  generalProfile?: GeneralProfileData;
  portalPhotos?: PortalPhoto[];
  courseMaterials?: CourseMaterial[];
  invitedExamId?: string;
  initialVerifyToken?: string;
  initialRegistrationTab?: 'member_buusii' | 'student_admission';
  activeTenant?: TenantConfig;
  tenants?: TenantConfig[];
  onSelectTenant?: (tenantId: string) => void;
}

export const PublicPortalView: React.FC<PublicPortalViewProps> = ({
  lang,
  onChangeLang,
  onSignInGoogle,
  signingIn,
  authError,
  generalProfile = DEFAULT_GENERAL_PROFILE,
  portalPhotos = [],
  courseMaterials = [],
  invitedExamId,
  initialVerifyToken,
  initialRegistrationTab = 'member_buusii',
  activeTenant,
  tenants = DEFAULT_SAAS_TENANTS,
  onSelectTenant,
}) => {
  const om = lang === 'om';
  const ar = lang === 'ar';

  const [portalMode, setPortalMode] = useState<'school' | 'marketing'>('school');
  const [tourTab, setTourTab] = useState<'tenancy' | 'calendar' | 'ai' | 'billing'>('tenancy');
  const [fallbackTenantId, setFallbackTenantId] = useState<string>(
    activeTenant?.tenantId || tenants[0]?.tenantId || 'alfurqaan'
  );
  const currentTenant = useMemo(
    () =>
      activeTenant ||
      tenants.find((item) => item.tenantId === fallbackTenantId) ||
      DEFAULT_SAAS_TENANTS[0],
    [activeTenant, tenants, fallbackTenantId]
  );

  const handleSandboxTenantChange = (nextId: string) => {
    setFallbackTenantId(nextId);
    onSelectTenant?.(nextId);
  };

  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<UserRole>(
    invitedExamId ? 'student' : 'guardian'
  );
  const [syllabusModal, setSyllabusModal] = useState<PublicProgramCardSpec | null>(null);
  const [showCampusShowcase, setShowCampusShowcase] = useState(Boolean(invitedExamId));

  // Hero search & track filter + Ethiopian date converter
  const [heroSearch, setHeroSearch] = useState('');
  const [selectedTrackFilter, setSelectedTrackFilter] = useState<
    'All' | 'Hifz' | 'Qiraat' | 'Tarbiyah' | 'Buusii'
  >('All');
  const [converterDate, setConverterDate] = useState<string>(() => todayISOEthiopia());

  // Separated Registration Tabs ('member_buusii' vs 'student_admission')
  const [registrationTab, setRegistrationTab] = useState<'member_buusii' | 'student_admission'>(
    initialRegistrationTab
  );

  // Toast notice for Copy Bank Account & Submissions
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const ethNow = useMemo(() => gregorianToEthiopian(todayISOEthiopia()), []);
  const convEth = useMemo(() => gregorianToEthiopian(converterDate), [converterDate]);

  // Track A: Public Buusii Miseensaa form state -> Firestore 'pledges'
  const [donorName, setDonorName] = useState('');
  const [donorPhone, setDonorPhone] = useState('');
  const [donorEmail, setDonorEmail] = useState('');
  const [memberTier, setMemberTier] = useState('Supporter (Deeggaraa)');
  const [billingCycle, setBillingCycle] = useState('monthly');
  const [pledgeAmount, setPledgeAmount] = useState('1000');
  const [preferredBank, setPreferredBank] = useState(AL_FURQAAN_BANK_ACCOUNTS[0].bankShortName);
  const [donorCity, setDonorCity] = useState('Chiro / Finfinnee');
  const [donorSubCity, setDonorSubCity] = useState('');
  const [pledgeSubmitted, setPledgeSubmitted] = useState<string | null>(null);
  const [pledgeSubmitting, setPledgeSubmitting] = useState(false);

  // Track B: Public Academic Student Admission state -> Firestore 'admissions'
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('12');
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [phone, setPhone] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [address, setAddress] = useState('Chiro, West Hararghe');
  const [track, setTrack] = useState<StudyTrack>('full_hifz');
  const [selectedBranches, setSelectedBranches] = useState<string[]>(['D01']);
  const [selectedSagantaa, setSelectedSagantaa] = useState<string[]>(['HIFZII QURAANAA']);
  const [shift, setShift] = useState('Subhii (Morning)');
  const [monthlyFeeETB, setMonthlyFeeETB] = useState('500');
  const [priorHifzJuz, setPriorHifzJuz] = useState('0');
  const [admPhotoUrl, setAdmPhotoUrl] = useState('');
  const [admPhotoErr, setAdmPhotoErr] = useState<string | null>(null);
  const [admPhotoBusy, setAdmPhotoBusy] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [admissionSubmitting, setAdmissionSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [admissionErr, setAdmissionErr] = useState<string | null>(null);

  const handlePublicStudentPhotoFile = async (file: File) => {
    setAdmPhotoErr(null);
    setAdmPhotoBusy(true);
    try {
      const result = await compressProfileA4PhotoToDataUrl(file);
      setAdmPhotoUrl(result.dataUrl);
    } catch (err) {
      setAdmPhotoErr(err instanceof Error ? err.message : 'Failed to process image');
    } finally {
      setAdmPhotoBusy(false);
    }
  };

  // Public QR Certificate & Transcript verification
  const [verifyToken, setVerifyToken] = useState(initialVerifyToken || '');
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState<PublicCertificateSummary | 'not_found' | null>(
    null
  );

  const activeRoleOption =
    PORTAL_SIGNIN_ROLES.find((r) => r.userRole === selectedRole) || ROLES_CONFIG.PARENT;

  const autoGeneratedKoodiiDamee = useMemo(() => {
    const clean = selectedBranches.filter(Boolean);
    return clean.length > 0 ? clean.join('-') : 'D01';
  }, [selectedBranches]);

  const toggleBranchSelection = (code: string) => {
    setSelectedBranches((prev) => {
      if (prev.includes(code)) {
        return prev.length > 1 ? prev.filter((c) => c !== code) : prev;
      }
      return [...prev, code].sort();
    });
  };

  const toggleSagantaaSelection = (prog: string) => {
    setSelectedSagantaa((prev) => {
      if (prev.includes(prog)) {
        return prev.length > 1 ? prev.filter((p) => p !== prog) : prev;
      }
      return [...prev, prog];
    });
  };

  const filteredPrograms = useMemo(() => {
    const q = heroSearch.trim().toLowerCase();
    return PUBLIC_PROGRAM_CARDS.filter((p) => {
      const trackOk = selectedTrackFilter === 'All' || p.track === selectedTrackFilter;
      if (!trackOk) return false;
      if (!q) return true;
      return (
        p.titleOm.toLowerCase().includes(q) ||
        p.titleEn.toLowerCase().includes(q) ||
        p.titleAr.toLowerCase().includes(q) ||
        p.summaryOm.toLowerCase().includes(q) ||
        p.summaryEn.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.syllabus.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [heroSearch, selectedTrackFilter]);

  const handlePledgeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!donorName.trim()) return;
    setPledgeSubmitting(true);
    try {
      const amt = Math.max(50, Number(pledgeAmount) || 500);
      await addDoc(collection(db, 'pledges'), {
        donorName: donorName.trim(),
        donorPhone: donorPhone.trim(),
        email: donorEmail.trim(),
        memberTier,
        billingCycle,
        preferredBank,
        city: donorCity.trim() || 'Chiro',
        subCityOrKebele: donorSubCity.trim(),
        ethiopianMonth: ethNow.billingMonth,
        ethiopianYear: ethNow.year,
        sourceTrack: 'buusii_public',
        campaignId: 'camp-ramadan-sponsorship',
        campaignTitle: 'Al-Furqaan Buusii Miseensaa & Hifz Sponsorship Endowment',
        amountETB: amt,
        tier: `${memberTier} (${billingCycle})`,
        status: 'pledged',
        pledgedAt: todayISOEthiopia(),
      });
      const summary = `${donorName.trim()} • ${formatETB(amt, lang)} (${ethNow.billingMonth} ${ethNow.year})`;
      setPledgeSubmitted(summary);
      showToast(
        om
          ? `Galatoomaa! Waadaan Buusii Miseensaa ${donorName.trim()} galmaa’eera.`
          : `Submitted Monthly Supporter (Buusii) pledge for ${donorName.trim()}.`
      );
      setDonorName('');
      setDonorPhone('');
      setDonorEmail('');
      setDonorSubCity('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'pledges');
    } finally {
      setPledgeSubmitting(false);
    }
  };

  const handleAdmissionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdmissionErr(null);
    if (!consentAccepted) {
      setAdmissionErr(t(lang, 'consentText'));
      return;
    }
    setAdmissionSubmitting(true);
    try {
      const referenceNo = generatePublicAdmissionRef();
      const branchNames = selectedBranches
        .map((c) => OFFICIAL_DAMEE_BARNOOTAA.find((b) => b.code === c)?.name || c);
      await addDoc(collection(db, 'admissions'), {
        referenceNo,
        fullName: fullName.trim(),
        dob: '',
        age: Math.max(4, Number(age) || 12),
        gender,
        phone: phone.trim() || guardianPhone.trim(),
        guardianName: guardianName.trim(),
        guardianPhone: guardianPhone.trim(),
        address: address.trim(),
        city: address.trim(),
        track,
        branchCodes: selectedBranches,
        branchNames,
        koodiiDamee: autoGeneratedKoodiiDamee,
        sagantaaBarnootaa: selectedSagantaa,
        shift,
        monthlyFeeETB: Math.max(0, Number(monthlyFeeETB) || 0),
        priorHifzJuz: Math.min(30, Math.max(0, Number(priorHifzJuz) || 0)),
        ...(admPhotoUrl ? { photoUrl: admPhotoUrl } : {}),
        consentAccepted: true,
        status: 'submitted',
        submittedAt: new Date().toISOString(),
      });
      setSubmittedRef(referenceNo);
      showToast(
        om
          ? `Galmeen Barataa ${referenceNo} milkaa’inaan ergameera.`
          : `Student Registration ${referenceNo} submitted.`
      );
      setFullName('');
      setPhone('');
      setGuardianName('');
      setGuardianPhone('');
      setAdmPhotoUrl('');
      setAdmPhotoErr(null);
      setConsentAccepted(false);
    } catch (err) {
      setAdmissionErr(err instanceof Error ? err.message : 'Submission error');
    } finally {
      setAdmissionSubmitting(false);
    }
  };

  const lookupVerifyToken = useCallback(async (rawToken: string) => {
    const cleaned = rawToken.trim();
    if (cleaned.length < 12) {
      setVerifyResult('not_found');
      return;
    }
    setVerifyLoading(true);
    try {
      let snap = await getDoc(doc(db, 'publicCertificates', cleaned));
      if (!snap.exists() && cleaned !== cleaned.toUpperCase()) {
        snap = await getDoc(doc(db, 'publicCertificates', cleaned.toUpperCase()));
      }
      if (!snap.exists()) {
        setVerifyResult('not_found');
      } else {
        setVerifyResult(snap.data() as PublicCertificateSummary);
      }
    } catch {
      setVerifyResult('not_found');
    } finally {
      setVerifyLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialVerifyToken && initialVerifyToken.trim().length >= 12) {
      void lookupVerifyToken(initialVerifyToken);
    }
  }, [initialVerifyToken, lookupVerifyToken]);

  const handleCopyAccount = async (bankShort: string, accountNumber: string) => {
    try {
      await navigator.clipboard.writeText(accountNumber);
      showToast(`${bankShort} (${accountNumber}) copied!`);
    } catch {
      showToast(`${bankShort}: ${accountNumber}`);
    }
  };

  const cycleLang = () => {
    const order: MarkazLanguage[] = ['om', 'en', 'ar'];
    const idx = order.indexOf(lang);
    onChangeLang(order[(idx + 1) % order.length]);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* 1. Top Notice & Live Ethiopian Calendar Bar */}
      <div className="bg-[#0B192C] text-slate-200 border-b border-amber-400/25 px-4 py-2 text-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-amber-400 text-[#0B192C] font-bold uppercase text-[10px]">
              {om ? 'Beeksisa' : ar ? 'تنويه' : 'Notice'}
            </span>
            <span className="font-medium">
              {om
                ? `Har’a: ${ethNow.month} ${ethNow.day}, ${ethNow.year} A.L.I — Galmeen Miseensa Deeggarsa Ji’aa fi Barattootaa addaan bahee banaadha.`
                : ar
                  ? `اليوم: ${ethNow.month} ${ethNow.day}, ${ethNow.year} بالتقويم الإثيوبي — بوابة تسجيل الأعضاء والطلاب مفتوحة.`
                  : `Today: ${ethNow.month} ${ethNow.day}, ${ethNow.year} E.C. — Separate Monthly Supporter & Student Registrations Open.`}
            </span>
          </div>
          <div className="flex items-center gap-3 text-amber-300 font-semibold font-mono-tabular">
            <span>
              {OFFICIAL_DAMEE_BARNOOTAA.length} Damee (D01–D06)
            </span>
            <span aria-hidden="true">·</span>
            <span>{OFFICIAL_SAGANTAA_BARNOOTAA.length} Sagantaa</span>
            <span aria-hidden="true">·</span>
            <span>{OFFICIAL_STAFF_DIRECTORY.length} Ustaazoota</span>
          </div>
        </div>
      </div>

      {/* 2. Sticky 3-Zone Navigation Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Brand Title */}
          <a href="#top" className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
            <MarkazCrest size={38} />
            <span className="text-sm sm:text-base font-extrabold tracking-tight text-[#0B192C] whitespace-nowrap">
              {portalMode === 'marketing'
                ? 'ILMCORE CLOUD'
                : currentTenant.isPrimaryRootTenant || currentTenant.tenantId === 'alfurqaan'
                  ? 'MARKAZUL FURQAAN'
                  : currentTenant.name.toUpperCase()}
            </span>
          </a>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-semibold text-slate-700">
            <a
              href="#programs"
              className="hover:text-[#0B192C] hover:underline underline-offset-4 transition whitespace-nowrap shrink-0"
            >
              {t(lang, 'programsNav')}
            </a>
            <a
              href="#registrations"
              className="hover:text-[#0B192C] hover:underline underline-offset-4 transition whitespace-nowrap shrink-0"
            >
              {t(lang, 'registrationFormsNav')}
            </a>
            <a
              href="#buusii-accounts"
              className="hover:text-[#0B192C] hover:underline underline-offset-4 transition whitespace-nowrap shrink-0"
            >
              {t(lang, 'bankAccountsNav')}
            </a>
            <a
              href="#updates"
              className="hover:text-[#0B192C] hover:underline underline-offset-4 transition whitespace-nowrap shrink-0"
            >
              {t(lang, 'updatesNav')}
            </a>
            <a
              href="#verify"
              className="hover:text-[#0B192C] hover:underline underline-offset-4 transition whitespace-nowrap shrink-0"
            >
              {t(lang, 'qrVerifyLookupTitle')}
            </a>
          </nav>

          {/* Zone 3: Language Switcher + PWA Install + Portal Login Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={cycleLang}
              title="Switch Language (OM / EN / AR)"
              className="inline-flex min-h-[38px] items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
            >
              <Globe className="w-3.5 h-3.5 text-[#0B192C]" />
              <span>{lang.toUpperCase()}</span>
            </button>
            <div className="hidden sm:block">
              <PWAInstallButton lang={lang} />
            </div>
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B192C] text-amber-400 hover:bg-[#122642] text-xs font-bold shadow-xs whitespace-nowrap shrink-0 transition"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{om ? 'Portal Seeni' : ar ? 'دخول البوابة' : 'Portal Login'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* IlmCore Cloud SaaS Mode & Live Multi-Tenant Sandbox Strip */}
      <div
        data-testid="ilmcore-portal-mode-switcher"
        className="border-b border-slate-200 bg-slate-100/90 px-4 py-2.5 text-xs"
      >
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPortalMode('school')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition ${
                portalMode === 'school'
                  ? 'bg-[#0B192C] text-amber-300 shadow-xs'
                  : 'border border-slate-300 bg-white text-slate-700 hover:border-[#0B192C]'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>
                {currentTenant.name} Portal ({currentTenant.slug}.ilmcore.cloud)
              </span>
            </button>
            <button
              type="button"
              onClick={() => setPortalMode('marketing')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-bold transition ${
                portalMode === 'marketing'
                  ? 'bg-[#0B192C] text-amber-300 shadow-xs'
                  : 'border border-slate-300 bg-white text-slate-700 hover:border-[#0B192C]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>IlmCore Cloud SaaS Platform (www.ilmcore.io)</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="public-tenant-sandbox-select"
              className="text-[11px] font-bold uppercase tracking-wide text-slate-600"
            >
              Live Sandbox Tenant:
            </label>
            <select
              id="public-tenant-sandbox-select"
              value={currentTenant.tenantId}
              onChange={(e) => handleSandboxTenantChange(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-[#0B192C]"
            >
              {tenants.map((ten) => (
                <option key={ten.tenantId} value={ten.tenantId}>
                  {ten.name} ({ten.idPrefix}- · {ten.currency} · {ten.calendarEngine})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Invited Exam Direct Sign-In Banner */}
      {invitedExamId && (
        <div className="bg-amber-50 border-b border-amber-300 px-4 py-3 text-xs text-[#0B192C]">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Award className="h-4 w-4 text-amber-600 shrink-0" />
              <div>
                <p className="font-bold">
                  {t(lang, 'examLinkActive')} ({invitedExamId})
                </p>
                <p className="text-slate-600">
                  Sign in as a Student with your Google account to launch the online exam player.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void onSignInGoogle('student')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B192C] px-4 py-2 text-xs font-bold text-amber-400 hover:bg-[#122642] disabled:opacity-60 whitespace-nowrap"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>{signingIn ? t(lang, 'loading') : t(lang, 'startExamGateBtn')}</span>
            </button>
          </div>
        </div>
      )}

      {portalMode === 'marketing' && (
        <section
          data-testid="ilmcore-saas-marketing-site"
          className="bg-[#F8FAFC] text-[#0F172A] border-b border-slate-200"
        >
          {/* SaaS Hero */}
          <div className="bg-[#0B192C] text-white py-14 border-b-4 border-amber-400">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-4">
                <div className="inline-flex items-center gap-2 border border-amber-400/40 bg-amber-400/10 px-3 py-1 rounded-md text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <Globe className="h-3.5 w-3.5" />
                  <span>www.ilmcore.io · Global Multi-Tenant Islamic EdTech SaaS</span>
                </div>
                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
                  One Cloud Platform for Tahfeez Academies, Masjids &amp; Islamic Schools Worldwide
                </h1>
                <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
                  Launch white-label portals (<span className="font-mono-tabular text-amber-300">{currentTenant.slug}.ilmcore.cloud</span>) with tenant-isolated data, modular currencies (ETB, USD, GBP, SAR, AED), Ethiopian/Gregorian + Hijri dual calendars, AI Exam Co-Pilot, and GDPR/FERPA governance.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setPortalMode('school')}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-[#0B192C] hover:bg-amber-300"
                  >
                    <Building2 className="h-4 w-4" />
                    <span>Preview {currentTenant.name} Portal</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLoginModalOpen(true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-bold text-white hover:bg-white/20"
                  >
                    <Lock className="h-4 w-4 text-amber-300" />
                    <span>Enter SaaS Console</span>
                  </button>
                </div>
              </div>
              <div className="lg:col-span-5 rounded-2xl border border-white/15 bg-white/5 p-6 space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <span className="font-bold uppercase text-amber-300">Active Sandbox Tenant</span>
                  <span className="font-mono-tabular text-slate-300">{currentTenant.slug}.ilmcore.cloud</span>
                </div>
                <dl className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-[#122642] p-3 border border-white/10">
                    <dt className="text-slate-400">Student Prefix</dt>
                    <dd className="font-mono-tabular text-sm font-extrabold text-amber-300 mt-1">
                      {formatTenantStudentId(currentTenant.idPrefix, 1)}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-[#122642] p-3 border border-white/10">
                    <dt className="text-slate-400">Currency Engine</dt>
                    <dd className="font-mono-tabular text-sm font-extrabold text-white mt-1">
                      {currentTenant.currency} · {formatTenantCurrency(1250, currentTenant.currency)}
                    </dd>
                  </div>
                  <div className="col-span-2 rounded-xl bg-[#122642] p-3 border border-white/10">
                    <dt className="text-slate-400">Calendar Plugin</dt>
                    <dd className="font-mono-tabular text-xs font-bold text-emerald-300 mt-1">
                      {currentTenant.calendarEngine} · {formatDualCalendarDate(todayISOEthiopia(), currentTenant.calendarEngine, lang).combined}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>

          {/* Product Tour Tabs + Compliance + Pricing + Case Studies */}
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-2xl font-extrabold text-[#0B192C]">Interactive SaaS Product Tour</h2>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'tenancy', label: 'Multi-Tenant Isolation' },
                    { id: 'calendar', label: 'Dual-Calendar & Currencies' },
                    { id: 'ai', label: 'AI Exam Co-Pilot & Risk' },
                    { id: 'billing', label: 'Gateways, Webhooks & Mobile' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTourTab(tab.id as typeof tourTab)}
                      className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                        tourTab === tab.id
                          ? 'bg-[#0B192C] text-amber-300'
                          : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
                {tourTab === 'tenancy' && (
                  <>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B192C]">Scoped Firestore Sub-Collections</h3>
                      <p className="mt-1.5 text-slate-600">
                        Every institution operates under <span className="font-mono-tabular">/tenants/{'{tenantId}'}/...</span> with strict RBAC and dynamic branch prefixes (<span className="font-mono-tabular">D01-</span> through <span className="font-mono-tabular">D06-</span>).
                      </p>
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B192C]">5-Category Role-Filtered Workspace</h3>
                      <p className="mt-1.5 text-slate-600">
                        Streamlined groups across Overview &amp; AI Insights, Academics &amp; Hifz, People &amp; Engagement, Finance &amp; Integrations, and Multi-Tenancy &amp; Privacy.
                      </p>
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B192C]">Mandatory 2FA (AAL2) Policies</h3>
                      <p className="mt-1.5 text-slate-600">
                        Enforces Authenticator Assurance Level 2 step-up verification for Super Admin, Accountant, and Examiner accounts before sensitive mutations.
                      </p>
                    </div>
                  </>
                )}
                {tourTab === 'calendar' && (
                  <>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B192C]">Ethiopian + Hijri Engine</h3>
                      <p className="mt-1.5 text-slate-600">
                        Native Fulbaana–Hagayya monthly billing, Qaammee handling, and Hijri alignment for East African Markazes.
                      </p>
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B192C]">Gregorian + Hijri Engine</h3>
                      <p className="mt-1.5 text-slate-600">
                        Switch any international campus to ISO Gregorian + Hijri term billing without altering student records.
                      </p>
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B192C]">5 Global Currencies</h3>
                      <p className="mt-1.5 text-slate-600">
                        Live switching across ETB, USD, GBP, SAR, and AED with localized decimals and {currentTenant.idPrefix}-RCP-* receipts.
                      </p>
                    </div>
                  </>
                )}
                {tourTab === 'ai' && (
                  <>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B192C]">Bilingual Exam Co-Pilot</h3>
                      <p className="mt-1.5 text-slate-600">
                        Server-side Gemini curriculum generator outputs Arabic + English or Arabic + Afaan Oromoo exam questions ready for 1-click bank import.
                      </p>
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B192C]">Predictive Early-Warning Engine</h3>
                      <p className="mt-1.5 text-slate-600">
                        Detects attendance drops below 80%, consecutive absences, and repeated Needs Revision Hifz entries before retention suffers.
                      </p>
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B192C]">Proctor Mode &amp; QR Verification</h3>
                      <p className="mt-1.5 text-slate-600">
                        Hash-chained offline/online exams with strictly separated private answer keys and public QR transcript verification.
                      </p>
                    </div>
                  </>
                )}
                {tourTab === 'billing' && (
                  <>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B192C] inline-flex items-center gap-1.5">
                        <CreditCard className="h-4 w-4 text-amber-600 shrink-0" />
                        <span>Chapa, Telebirr, Stripe &amp; PayPal</span>
                      </h3>
                      <p className="mt-1.5 text-slate-600">
                        One-click gateway verification and instant <span className="font-mono-tabular">{currentTenant.idPrefix}-RCP-*</span> receipt issuance alongside Cash and Bank ledgering.
                      </p>
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B192C] inline-flex items-center gap-1.5">
                        <Webhook className="h-4 w-4 text-amber-600 shrink-0" />
                        <span>WhatsApp API &amp; REST Webhooks</span>
                      </h3>
                      <p className="mt-1.5 text-slate-600">
                        Send guardian Hifz/fee templates via WhatsApp Cloud API and dispatch HMAC-SHA256 webhooks for student.enrolled, payment.completed, and exam.released.
                      </p>
                    </div>
                    <div>
                      <h3 className="text-sm font-extrabold text-[#0B192C]">Parent Engagement &amp; Mobile QR</h3>
                      <p className="mt-1.5 text-slate-600">
                        Absence excusal notes, Parent-Teacher Conference slot booking, real-time Mu’allim chat, and Capacitor iOS/Android QR gate check-in pass.
                      </p>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Pricing Tiers */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-2xl font-extrabold text-[#0B192C]">Transparent Global SaaS Pricing</h2>
                <span className="font-mono-tabular text-xs font-bold text-slate-600">
                  Displayed in {currentTenant.currency}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {[
                  {
                    tier: 'Starter Markaz',
                    priceUsd: 49,
                    priceEtb: 4900,
                    cap: 'Up to 250 Students · 1 Campus',
                    perks: ['Hifz & Attendance Tracking', 'Separated Buusii 1A / Tuition 1B', 'Ethiopian or Gregorian + Hijri'],
                  },
                  {
                    tier: 'Growth Academy',
                    priceUsd: 129,
                    priceEtb: 12900,
                    cap: 'Up to 1,200 Students · Multi-Damee',
                    perks: ['Chapa / Telebirr / Stripe / PayPal', 'WhatsApp Alerts & REST Webhooks', 'AI Exam Co-Pilot & Early Warning'],
                    featured: true,
                  },
                  {
                    tier: 'Enterprise Network',
                    priceUsd: 299,
                    priceEtb: 29900,
                    cap: 'Unlimited Campuses & Tenants',
                    perks: ['Custom *.ilmcore.cloud Subdomains', 'Mandatory 2FA (AAL2) & GDPR Vault', 'Capacitor iOS/Android Branded App'],
                  },
                ].map((plan) => {
                  const displayPrice =
                    currentTenant.currency === 'ETB'
                      ? formatTenantCurrency(plan.priceEtb, 'ETB')
                      : formatTenantCurrency(plan.priceUsd, currentTenant.currency);
                  return (
                    <div
                      key={plan.tier}
                      className={`rounded-2xl border p-6 flex flex-col justify-between ${
                        plan.featured
                          ? 'border-amber-400 bg-[#0B192C] text-white shadow-lg'
                          : 'border-slate-200 bg-white text-[#0F172A]'
                      }`}
                    >
                      <div>
                        <p className={`text-xs font-bold uppercase ${plan.featured ? 'text-amber-300' : 'text-amber-700'}`}>
                          {plan.tier}
                        </p>
                        <p className="font-mono-tabular text-2xl font-extrabold mt-2">
                          {displayPrice} <span className="text-xs font-normal opacity-75">/ month</span>
                        </p>
                        <p className={`text-xs mt-1 ${plan.featured ? 'text-slate-300' : 'text-slate-600'}`}>{plan.cap}</p>
                        <ul className="mt-4 space-y-2 text-xs">
                          {plan.perks.map((perk) => (
                            <li key={perk} className="flex items-center gap-2">
                              <Check className={`h-3.5 w-3.5 shrink-0 ${plan.featured ? 'text-amber-400' : 'text-emerald-700'}`} />
                              <span>{perk}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPortalMode('school')}
                        className={`mt-6 w-full rounded-xl px-4 py-2.5 text-xs font-bold ${
                          plan.featured
                            ? 'bg-amber-400 text-[#0B192C] hover:bg-amber-300'
                            : 'bg-[#0B192C] text-amber-300 hover:bg-[#122642]'
                        }`}
                      >
                        Launch Sandbox
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Case Studies & Compliance Badges */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                {[
                  { school: 'Al-Furqaan Markaz (Ethiopia)', metric: '6 Damee · 30+ Ustaazoota', detail: 'Automated Fulbaana–Hagayya Buusii & student tuition reconciliation.' },
                  { school: 'Darussalam Academy (UK)', metric: '100% Online Assessments', detail: 'Adopted GBP billing, Gregorian + Hijri calendar, and Stripe receipts.' },
                  { school: 'Noor Institute (USA)', metric: '42% Faster Parent Replies', detail: 'Enabled two-way Mu’allim chat, excusal notes, and QR gate check-ins.' },
                ].map((cs) => (
                  <div key={cs.school} className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="font-bold text-[#0B192C]">{cs.school}</p>
                    <p className="font-mono-tabular text-[11px] font-bold text-amber-700 mt-1">{cs.metric}</p>
                    <p className="text-slate-600 mt-2">{cs.detail}</p>
                  </div>
                ))}
              </div>
              <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-3 text-xs">
                <div className="flex items-center gap-2 font-extrabold text-[#0B192C]">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  <span>Global Privacy, Compliance &amp; Security Posture</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    'GDPR Portable JSON Export',
                    'FERPA Right-to-be-Forgotten',
                    '2FA (AAL2) Enforced Roles',
                    'HTTPS HMAC-SHA256 Webhooks',
                    'Zero Key-Leak Exam Projections',
                  ].map((badge) => (
                    <span
                      key={badge}
                      className="rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-[#0B192C]"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 3. Deep Navy Hero Section (White-Label School Portal) */}
      <section id="top" className="bg-[#0B192C] text-white py-12 lg:py-18 border-b-4 border-amber-400">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 text-amber-300 text-xs font-semibold">
              <GraduationCap className="w-4 h-4 shrink-0" />
              <span>
                {om
                  ? 'Sadarkaa Olaanaa Hifzii & Sirna Buusii Qulqulluu'
                  : ar
                    ? 'التميز القرآني والشفافية المالية وفق التقويم الإثيوبي'
                    : 'Academic Excellence in Hifz & Separated Buusii Governance'}
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight [text-wrap:balance]">
              {om
                ? 'Galmee Miseensa Deeggarsa Ji’aa fi Barattootaa Addaan Bahee Hoogganamu'
                : ar
                  ? 'نظام متكامل لمتابعة تحفيظ القرآن الكريم ودعم الأعضاء بالتقويم الإثيوبي'
                  : 'Dedicated Member Buusii & Student Academic Tracking'}
            </h1>

            <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
              {om
                ? 'Sirni keenya galmee fi kaffaltii Miseensota Deeggarsa Ji’aa (Buusii Miseensaa) fi Barattoota Hifzii (Monthly Student Fee) guutummaatti addaan baasuun kalaandarii Itoophiyaatiin hordofa.'
                : ar
                  ? 'يفصل نظام مركز الفرقان بوضوح بين مساهمات الأعضاء الداعمين (بوسي) ورسوم الطلاب الأكاديمية، مع نماذج تسجيل مستقلة وتقارير مالية رسمية.'
                  : 'Our platform strictly separates Monthly Support Members (Buusii Miseensaa) from Academic Students (Monthly Student Tuition), complete with dedicated registration forms and PDF financial statements.'}
            </p>

            {/* Hero Search */}
            <div className="max-w-xl pt-1">
              <div className="relative flex items-center bg-white rounded-xl p-1.5 shadow-lg">
                <Search className="w-5 h-5 text-slate-400 ml-3 shrink-0" />
                <input
                  type="text"
                  value={heroSearch}
                  onChange={(e) => setHeroSearch(e.target.value)}
                  placeholder={
                    om
                      ? 'Sagantaa Hifzii, Tajwiidii, Ustaaza ykn Buusii barbaadi...'
                      : 'Search Hifz, Tajweed, Tarbiyah, or Buusii programs...'
                  }
                  className="w-full px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                {heroSearch && (
                  <button
                    type="button"
                    onClick={() => setHeroSearch('')}
                    className="px-2.5 text-xs font-semibold text-slate-500 hover:text-slate-800 whitespace-nowrap"
                  >
                    {om ? 'Haqi' : 'Clear'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#registrations"
                onClick={() => setRegistrationTab('member_buusii')}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-extrabold text-[#0B192C] hover:bg-amber-300 transition whitespace-nowrap"
              >
                <HandHeart className="w-4 h-4" />
                <span>{om ? '1. Galmee Buusii Miseensaa' : 'Register as Monthly Supporter'}</span>
              </a>
              <a
                href="#registrations"
                onClick={() => setRegistrationTab('student_admission')}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-900/50 px-5 py-2.5 text-xs font-bold text-emerald-100 hover:bg-emerald-800/70 transition whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                <span>{om ? '2. Galmee Barataa Haaraa' : 'Apply for Student Admission'}</span>
              </a>
            </div>
          </div>

          {/* Right Column: Separated Track Overview & Ethiopian Date Converter */}
          <div className="lg:col-span-5 bg-white/5 border border-white/15 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-xs uppercase tracking-wider font-bold text-amber-400">
                {om ? 'Cuunfaa Sirna Addaan Bahee' : 'Separated Portal Tracks'}
              </span>
              <span className="text-xs text-slate-300 font-mono-tabular">
                {ethNow.billingMonth} · {ethNow.year} A.L.I
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="bg-[#122642] p-4 rounded-xl border border-amber-400/30">
                <div className="text-[11px] font-bold uppercase text-amber-300">
                  1A · Buusii Miseensaa
                </div>
                <div className="font-mono-tabular text-lg font-extrabold text-white mt-1">
                  BM-ID · Monthly
                </div>
                <div className="text-[11px] text-slate-300 mt-1">
                  {AL_FURQAAN_BANK_ACCOUNTS.length} {om ? 'Baankiiwwan Al-Furqaan' : 'Official Bank Channels'}
                </div>
              </div>
              <div className="bg-[#122642] p-4 rounded-xl border border-emerald-400/30">
                <div className="text-[11px] font-bold uppercase text-emerald-300">
                  1B · Academic Tuition
                </div>
                <div className="font-mono-tabular text-lg font-extrabold text-white mt-1">
                  {OFFICIAL_SAGANTAA_BARNOOTAA.length} Sagantaa
                </div>
                <div className="text-[11px] text-slate-300 mt-1">
                  {OFFICIAL_DAMEE_BARNOOTAA.length} Damee · {OFFICIAL_STAFF_DIRECTORY.length} Ustaazoota
                </div>
              </div>
            </div>

            {/* Live Ethiopian Calendar Converter */}
            <div className="bg-[#122642] p-3.5 rounded-xl border border-white/10 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-amber-300 font-bold inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{t(lang, 'ethiopianCalendarLabel')}</span>
                </span>
                <input
                  type="date"
                  value={converterDate}
                  onChange={(e) => setConverterDate(e.target.value)}
                  className="bg-[#0B192C] text-white border border-white/20 rounded px-2 py-0.5 text-[11px] font-mono-tabular"
                />
              </div>
              <div className="text-xs text-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-tabular font-bold">
                  {convEth.month} {convEth.day}, {convEth.year} A.L.I
                </span>
                <span className="text-[11px] font-mono-tabular text-amber-400">
                  Billing: {convEth.billingMonth}
                  {convEth.isQaammee ? ' (Qaammee→Hagayya)' : ''}
                </span>
              </div>
              <div className="pt-1.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                <span className="font-mono-tabular">
                  {currentTenant.slug}.ilmcore.cloud · {currentTenant.currency}
                </span>
                <span className="font-mono-tabular text-emerald-300">
                  {currentTenant.calendarEngine} · {formatDualCalendarDate(converterDate, currentTenant.calendarEngine, lang).combined}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Programs & Curriculum Tracks */}
      <section id="programs" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 w-full space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
              {om ? 'Koolleejjii & Sagantaalee' : 'Academic & Support Tracks'}
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B192C] mt-1">
              {om ? 'Sagantaalee Barnootaa fi Buusii' : 'Programs & Curriculum Tracks'}
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['All', 'Hifz', 'Qiraat', 'Tarbiyah', 'Buusii'] as const).map((trackKey) => (
              <button
                key={trackKey}
                type="button"
                onClick={() => setSelectedTrackFilter(trackKey)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                  selectedTrackFilter === trackKey
                    ? 'bg-[#0B192C] text-amber-400'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {trackKey}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredPrograms.map((prog) => (
            <div
              key={prog.id}
              className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs hover:border-amber-400 transition flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono-tabular font-bold text-[#0B192C]">{prog.code}</span>
                  <span className="font-semibold text-amber-700">
                    {prog.track} · {prog.duration}
                  </span>
                </div>
                <h3 className="text-xl font-bold text-[#0B192C]">
                  {om ? prog.titleOm : ar ? prog.titleAr : prog.titleEn}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {om ? prog.summaryOm : ar ? prog.summaryAr : prog.summaryEn}
                </p>
              </div>
              <div className="pt-5 mt-5 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 font-medium">{prog.level}</span>
                <button
                  type="button"
                  onClick={() => setSyllabusModal(prog)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0B192C] hover:text-amber-600 whitespace-nowrap"
                >
                  <BookOpen className="w-4 h-4" />
                  <span>{om ? 'Silabasii Ilaali' : 'View Syllabus'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Toggleable Live Al-Furqaan Campus Showcase (13 Sagantaa, D01-D06, 25 Ustaazoota, Gallery, Materials) */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-[#0B192C]">
                {om
                  ? 'Tarree Guutuu Dameelee (D01–D06), Ustaazoota 25, Suuraalee fi Meeshaalee Barnootaa'
                  : 'Complete Markaz Branches (D01–D06), 25 Ustaazoota Directory, Gallery & Course Materials'}
              </h3>
              <p className="text-xs text-slate-500">
                {OFFICIAL_DAMEE_BARNOOTAA.map((b) => `${b.code}: ${b.name}`).join(' · ')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCampusShowcase((v) => !v)}
              className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-bold text-[#0B192C] hover:bg-slate-100 whitespace-nowrap"
            >
              {showCampusShowcase
                ? om
                  ? 'Tarree Cufi'
                  : 'Hide Campus Directory'
                : om
                  ? 'Dameelee, Ustaazoota & PDF Ilaali'
                  : 'Browse Branches, Ustaazoota & PDFs'}
            </button>
          </div>
          {showCampusShowcase && (
            <AlFurqaanGeneralProfileShowcase
              lang={lang}
              profile={generalProfile}
              photos={portalPhotos}
              materials={courseMaterials}
            />
          )}
        </div>
      </section>

      {/* 5. TWO SEPARATED REGISTRATION FORMS SECTION */}
      <section id="registrations" className="bg-white border-y border-slate-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-amber-600">
                {om ? 'Unkaalee Galmee Addaan Bahan Lamaan' : 'Two Dedicated Registration Forms'}
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B192C] mt-1">
                {om
                  ? 'Galmee Miseensa Deeggarsa Ji’aa & Galmee Barattootaa'
                  : 'Monthly Support Member vs. Student Registration'}
              </h2>
            </div>
            <div className="inline-flex flex-wrap p-1.5 rounded-2xl bg-slate-100 border border-slate-200 gap-1.5">
              <button
                type="button"
                onClick={() => setRegistrationTab('member_buusii')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold transition whitespace-nowrap ${
                  registrationTab === 'member_buusii'
                    ? 'bg-[#0B192C] text-amber-400 shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <HandHeart className="w-4 h-4" />
                <span>
                  {om
                    ? '1. Unka Miseensa Deeggarsa Ji’aa'
                    : '1. Monthly Supporter (Buusii) Form'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setRegistrationTab('student_admission')}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold transition whitespace-nowrap ${
                  registrationTab === 'student_admission'
                    ? 'bg-emerald-800 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white'
                }`}
              >
                <GraduationCap className="w-4 h-4" />
                <span>
                  {om
                    ? '2. Unka Galmee Barattootaa'
                    : '2. Academic Student Registration Form'}
                </span>
              </button>
            </div>
          </div>

          {registrationTab === 'member_buusii' ? (
            /* FORM 1: MISEENSA DEEGGARSA JI'AA (BUUSII PLEDGES -> Firestore 'pledges') */
            <form
              onSubmit={handlePledgeSubmit}
              className="rounded-2xl border-2 border-[#0B192C]/15 bg-amber-50/30 p-6 sm:p-8 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-200/80 pb-4">
                <div>
                  <span className="text-[11px] font-mono-tabular font-bold uppercase text-[#0B192C]">
                    Track A · Buusii Miseensaa (BM-ID)
                  </span>
                  <h3 className="text-lg font-extrabold text-[#0B192C] mt-0.5">
                    {om
                      ? 'Unka Galmee Miseensa Deeggarsa Ji’aa (Monthly Support Member)'
                      : 'Monthly Support Member Registration Form (Buusii Miseensaa)'}
                  </h3>
                </div>
                <span className="text-xs text-slate-600">
                  {om
                    ? 'Galmee deeggartootaa fi waadaa buusii ji’aa qofaaf'
                    : 'Exclusively for recurring monthly center supporters'}
                </span>
              </div>

              {pledgeSubmitted && (
                <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                  <span>
                    {om
                      ? `Galatoomaa! Waadaan keessan galmaa’eera: ${pledgeSubmitted}`
                      : `Jazakumullahu Khairan! Supporter pledge saved: ${pledgeSubmitted}`}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Maqaa Guutuu Miseensaa *' : 'Supporter Full Name *'}
                  </label>
                  <input
                    required
                    minLength={2}
                    placeholder="Fkn: Obbo Abdurahman Ahmed"
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Lakkoofsa Bilbilaa *' : 'Mobile Phone Number *'}
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="+251 9..."
                    value={donorPhone}
                    onChange={(e) => setDonorPhone(e.target.value)}
                    dir="ltr"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Imeelii (Yoo Jiraate)' : 'Email Address (Optional)'}
                  </label>
                  <input
                    type="email"
                    placeholder="member@example.com"
                    value={donorEmail}
                    onChange={(e) => setDonorEmail(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Hojii / Sadarkaa Miseensaa' : 'Supporter Category / Occupation'}
                  </label>
                  <select
                    value={memberTier}
                    onChange={(e) => setMemberTier(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    <option value="Supporter (Deeggaraa)">Supporter (Deeggaraa)</option>
                    <option value="Merchant (Daldalaa)">Merchant (Daldalaa)</option>
                    <option value="Gov Employee (Hojjetaa Mootummaa)">
                      Gov Employee (Hojjetaa Mootummaa)
                    </option>
                    <option value="Self Employed (Hojii Dhuunfaa)">
                      Self Employed (Hojii Dhuunfaa)
                    </option>
                    <option value="Teacher (Barsiisaa)">Teacher (Barsiisaa)</option>
                    <option value="NGO / Diaspora">NGO / Diaspora</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Marsaa Buusii (Billing Cycle)' : 'Contribution Cycle'}
                  </label>
                  <select
                    value={billingCycle}
                    onChange={(e) => setBillingCycle(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    <option value="monthly">Monthly (Ji’a Ji’aan)</option>
                    <option value="semi_annual">Semi-Annual (Ji’a 6)</option>
                    <option value="annual">Annual (Waggaan)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Waadaa Buusii Ji’aa (ETB) *' : 'Monthly Buusii Pledge (ETB) *'}
                  </label>
                  <input
                    type="number"
                    min={50}
                    required
                    value={pledgeAmount}
                    onChange={(e) => setPledgeAmount(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono-tabular font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Baankii Filatamaa' : 'Preferred Bank Channel'}
                  </label>
                  <select
                    value={preferredBank}
                    onChange={(e) => setPreferredBank(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    {AL_FURQAAN_BANK_ACCOUNTS.map((b) => (
                      <option key={b.id} value={b.bankShortName}>
                        {b.bankShortName} ({b.accountNumber})
                      </option>
                    ))}
                    <option value="Telebirr">Telebirr</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Magaalaa' : 'City'}
                  </label>
                  <input
                    value={donorCity}
                    onChange={(e) => setDonorCity(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Kutaa Magaalaa / Gandaa' : 'Sub-City / Kebele'}
                  </label>
                  <input
                    placeholder="Fkn: Chiro 02"
                    value={donorSubCity}
                    onChange={(e) => setDonorSubCity(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <p className="text-xs text-slate-600">{t(lang, 'pledgeNotice')}</p>
                <button
                  type="submit"
                  disabled={pledgeSubmitting}
                  className="px-6 py-3 rounded-xl bg-[#0B192C] text-amber-400 hover:bg-[#122642] text-sm font-bold shadow-xs disabled:opacity-60 whitespace-nowrap"
                >
                  {pledgeSubmitting
                    ? t(lang, 'loading')
                    : om
                      ? 'Galmee Miseensa Deeggarsaa Ergi'
                      : 'Submit Monthly Support Member Form'}
                </button>
              </div>
            </form>
          ) : (
            /* FORM 2: ACADEMIC STUDENT REGISTRATION (-> Firestore 'admissions') */
            <form
              onSubmit={handleAdmissionSubmit}
              className="rounded-2xl border-2 border-emerald-700/20 bg-emerald-50/25 p-6 sm:p-8 space-y-5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-200 pb-4">
                <div>
                  <span className="text-[11px] font-mono-tabular font-bold uppercase text-emerald-800">
                    Track B · Student Academic &amp; Monthly Fee (ST-ID)
                  </span>
                  <h3 className="text-lg font-extrabold text-[#0B192C] mt-0.5">
                    {om
                      ? 'Unka Galmee Barattootaa (Hifzii, Tajwiidii & Kaffaltii Ji’aa)'
                      : 'Student Academic Admission & Monthly Fee Registration Form'}
                  </h3>
                </div>
                <span className="text-xs font-mono-tabular font-bold text-emerald-900">
                  Koodii Damee: {autoGeneratedKoodiiDamee}
                </span>
              </div>

              {submittedRef && (
                <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
                  <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
                  <div>
                    <p className="font-bold">{t(lang, 'admissionSuccess')}</p>
                    <p className="font-mono-tabular text-sm font-bold text-emerald-800">
                      Reference: {submittedRef}
                    </p>
                  </div>
                </div>
              )}

              {admissionErr && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                  {admissionErr}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Maqaa Guutuu Barataa *' : 'Student Full Name *'}
                  </label>
                  <input
                    required
                    minLength={2}
                    placeholder="Fkn: Bilal Tadesse"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Saala (Gender)' : 'Gender'}
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'male' | 'female')}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    <option value="male">{t(lang, 'male')}</option>
                    <option value="female">{t(lang, 'female')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Umurii (Age)' : 'Age'}
                  </label>
                  <input
                    type="number"
                    min={4}
                    max={80}
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Gosa Sagantaa' : 'Academic Program Track'}
                  </label>
                  <select
                    value={track}
                    onChange={(e) => setTrack(e.target.value as StudyTrack)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    <option value="full_hifz">{t(lang, 'track_full_hifz')}</option>
                    <option value="part_time_hifz">{t(lang, 'track_part_time_hifz')}</option>
                    <option value="nazirah_tajweed">{t(lang, 'track_nazirah_tajweed')}</option>
                    <option value="islamic_studies">{t(lang, 'track_islamic_studies')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Yeroo Barnootaa (Shift)' : 'Study Shift'}
                  </label>
                  <select
                    value={shift}
                    onChange={(e) => setShift(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  >
                    <option value="Subhii (Morning)">Subhii (Morning)</option>
                    <option value="Galgala (Afternoon)">Galgala (Afternoon)</option>
                    <option value="Weekend (Sanbata)">Weekend (Sanbata)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Juzii Amma Qabate (0–30)' : 'Current Memorized Juz (0–30)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={priorHifzJuz}
                    onChange={(e) => setPriorHifzJuz(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Kaffaltii Ji’aa Filatamu (ETB)' : 'Monthly Student Fee Tier (ETB)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={monthlyFeeETB}
                    onChange={(e) => setMonthlyFeeETB(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono-tabular font-bold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Maqaa Maatii / Waliyyii *' : 'Parent / Guardian Full Name *'}
                  </label>
                  <input
                    required
                    minLength={2}
                    placeholder="Maqaa Abbaa / Haadhaa"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Bilbila Maatii *' : 'Parent / Guardian Phone *'}
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="+251 9..."
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(e.target.value)}
                    dir="ltr"
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {om ? 'Teessoo / Magaalaa' : 'City / Address'}
                  </label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                  />
                </div>
              </div>

              {/* Multiple Dameelee Barnootaa Selection (Auto-generates Koodii Damee) */}
              <div className="rounded-xl border border-emerald-200 bg-white p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0B192C]">
                    {t(lang, 'multiBranchLabel')}
                  </span>
                  <span className="font-mono-tabular text-xs font-bold text-emerald-800">
                    Koodii Damee: {autoGeneratedKoodiiDamee}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {OFFICIAL_DAMEE_BARNOOTAA.map((b) => {
                    const active = selectedBranches.includes(b.code);
                    return (
                      <button
                        key={b.code}
                        type="button"
                        onClick={() => toggleBranchSelection(b.code)}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${
                          active
                            ? 'border-emerald-700 bg-emerald-50 font-bold text-emerald-950'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <span className="truncate">
                          <span className="font-mono-tabular font-bold mr-1.5">{b.code}</span>
                          {b.name} ({b.deliveryMode})
                        </span>
                        {active && <Check className="h-3.5 w-3.5 text-emerald-700 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 13 Sagantaa Barnootaa Selection */}
              <div className="rounded-xl border border-emerald-200 bg-white p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0B192C]">
                    Sagantaa Barnootaa ({selectedSagantaa.length} selected)
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {OFFICIAL_SAGANTAA_BARNOOTAA.map((prog) => {
                    const active = selectedSagantaa.includes(prog);
                    return (
                      <button
                        key={prog}
                        type="button"
                        onClick={() => toggleSagantaaSelection(prog)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition whitespace-nowrap ${
                          active
                            ? 'border-emerald-700 bg-emerald-800 text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {prog}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Student A4 Profile Photo Upload Placeholder */}
              <A4PhotoUploadPlaceholder
                lang={lang}
                title={t(lang, 'studentPhoto')}
                photoUrl={admPhotoUrl}
                error={admPhotoErr}
                busy={admPhotoBusy}
                compact
                testId="public-student-registration-a4-photo"
                onSelectFile={handlePublicStudentPhotoFile}
                onRemove={() => {
                  setAdmPhotoUrl('');
                  setAdmPhotoErr(null);
                }}
              />

              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(e) => setConsentAccepted(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-800"
                />
                <span>{t(lang, 'consentText')}</span>
              </label>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={admissionSubmitting}
                  className="px-6 py-3 rounded-xl bg-emerald-800 text-white hover:bg-emerald-900 text-sm font-bold shadow-xs disabled:opacity-60 whitespace-nowrap"
                >
                  {admissionSubmitting
                    ? t(lang, 'loading')
                    : om
                      ? 'Iyyata Galmee Barataa Ergi'
                      : 'Submit Student Registration Form'}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* 6. Announcements, Official Bank Accounts & QR Verification */}
      <section id="updates" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 w-full space-y-12">
        {/* Announcements Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {(generalProfile.announcements && generalProfile.announcements.length > 0
            ? generalProfile.announcements.slice(0, 3)
            : []
          ).map((a) => (
            <div key={a.id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-amber-700">
                <span>{a.pinned ? 'Pinned Update' : 'Announcement'}</span>
                <span className="text-slate-400 font-mono-tabular">{a.publishedAt}</span>
              </div>
              <h3 className="text-base font-bold text-[#0B192C]">
                {a.title}
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                {a.body}
              </p>
            </div>
          ))}
        </div>

        {/* Official Al-Furqaan Bank Accounts */}
        <div id="buusii-accounts" className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Landmark className="w-5 h-5 text-[#0B192C]" />
              <h3 className="text-lg font-extrabold text-[#0B192C]">
                {t(lang, 'officialBankAccountsTitle')}
              </h3>
            </div>
            <span className="text-xs text-slate-500 font-mono-tabular">
              {ETHIOPIAN_MONTHS.slice(0, 6).join(' · ')}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {AL_FURQAAN_BANK_ACCOUNTS.map((acc) => (
              <div
                key={acc.id}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex items-start justify-between gap-2"
              >
                <div>
                  <div className="text-sm font-extrabold text-[#0B192C]">
                    {acc.bankShortName} — {acc.bankFullName}
                  </div>
                  <div className="text-sm font-mono-tabular font-bold text-amber-700 mt-1" dir="ltr">
                    {acc.accountNumber}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">{acc.accountName}</div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyAccount(acc.bankShortName, acc.accountNumber)}
                  className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 shrink-0"
                  title="Copy account number"
                >
                  <Copy className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Public QR Certificate & Transcript Verification */}
        <div id="verify" className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <FileCheck2 className="h-5 w-5 text-[#0B192C]" />
            <h3 className="text-lg font-extrabold text-[#0B192C]">
              {t(lang, 'verifyCert')}
            </h3>
          </div>
          <p className="text-xs text-slate-600">
            Enter an official Markazul Furqaan verification token (e.g.,{' '}
            <span className="font-mono-tabular">AFQ-CERT-...</span> or{' '}
            <span className="font-mono-tabular">AFQ-TRN-...</span>) printed on issued certificates and transcripts.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 max-w-xl">
            <input
              value={verifyToken}
              onChange={(e) => setVerifyToken(e.target.value)}
              placeholder="Paste QR token..."
              dir="ltr"
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 font-mono-tabular text-xs"
            />
            <button
              type="button"
              disabled={verifyLoading}
              onClick={() => void lookupVerifyToken(verifyToken)}
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#0B192C] px-5 py-2.5 text-xs font-bold text-amber-400 hover:bg-[#122642] whitespace-nowrap"
            >
              {verifyLoading ? t(lang, 'loading') : t(lang, 'verifyBtn')}
            </button>
          </div>
          {verifyResult === 'not_found' && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800 max-w-xl">
              No matching public certificate record was found for that token.
            </div>
          )}
          {verifyResult && verifyResult !== 'not_found' && (
            <div className="max-w-xl rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs space-y-1">
              <div className="flex items-center justify-between font-bold text-[#0B192C]">
                <span className="font-mono-tabular">{verifyResult.certificateNo}</span>
                <span
                  className={`font-mono-tabular uppercase ${
                    verifyResult.status === 'active' ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {verifyResult.status}
                </span>
              </div>
              <p>
                Student Initials: <strong>{verifyResult.studentInitials}</strong> · Track:{' '}
                <strong>{t(lang, `track_${verifyResult.track}`)}</strong>
              </p>
              <p className="font-mono-tabular text-slate-600">
                Juz Completed: {verifyResult.totalJuzCompleted}/30 · Issued: {verifyResult.issuedAt}
              </p>
              {verifyResult.scoreSummary && (
                <p className="font-semibold text-emerald-800">{verifyResult.scoreSummary}</p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 7. Deep Navy Footer */}
      <footer className="mt-auto bg-[#0B192C] text-slate-300 py-8 px-4 border-t border-amber-400/30">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-white">MARKAZUL FURQAAN HIFZ CENTER</span>
            <span aria-hidden="true">·</span>
            <span>
              {om
                ? 'Buusii Miseensaa & Sirna Barnootaa Addaan Bahe'
                : 'Separated Member Buusii & Student Academic OS'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5 text-amber-400" />
              <span>{generalProfile.primaryContactPhone}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MessageCircle className="h-3.5 w-3.5 text-amber-400" />
              <span>markazalfurqan19@gmail.com</span>
            </span>
            <button
              type="button"
              onClick={() => setLoginModalOpen(true)}
              className="font-bold text-amber-400 hover:underline whitespace-nowrap"
            >
              {om ? 'Portal Seeni' : 'Portal Sign-In'} →
            </button>
          </div>
        </div>
      </footer>

      {/* Syllabus Modal */}
      {syllabusModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B192C]/75 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSyllabusModal(null);
          }}
        >
          <div className="bg-white rounded-2xl max-w-lg w-full border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-[#0B192C] text-white px-6 py-4 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-mono-tabular text-amber-400">
                  {syllabusModal.code}
                </span>
                <h3 className="text-base font-bold">
                  {om ? syllabusModal.titleOm : ar ? syllabusModal.titleAr : syllabusModal.titleEn}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSyllabusModal(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
                aria-label="Close syllabus"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-sm text-slate-600">
                {om
                  ? syllabusModal.summaryOm
                  : ar
                    ? syllabusModal.summaryAr
                    : syllabusModal.summaryEn}
              </p>
              <div className="space-y-2">
                {syllabusModal.syllabus.map((item) => (
                  <div
                    key={item}
                    className="flex items-center gap-2.5 text-sm text-slate-800 bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200"
                  >
                    <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <a
                  href="#registrations"
                  onClick={() => {
                    setRegistrationTab(
                      syllabusModal.track === 'Buusii' ? 'member_buusii' : 'student_admission'
                    );
                    setSyllabusModal(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-[#0B192C] hover:bg-slate-100"
                >
                  {syllabusModal.track === 'Buusii' ? 'Open Buusii Form' : 'Apply Now'}
                </a>
                <button
                  type="button"
                  onClick={() => setSyllabusModal(null)}
                  className="px-4 py-2 rounded-xl bg-[#0B192C] text-amber-400 text-xs font-bold"
                >
                  {t(lang, 'close')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Portal Role Sign-In Modal */}
      {loginModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B192C]/75 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setLoginModalOpen(false);
          }}
        >
          <div className="w-full max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="bg-[#0B192C] px-6 py-5 text-white flex items-center justify-between border-b border-amber-400/30">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-400/15 border border-amber-400/40 flex items-center justify-center text-amber-400">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold">{t(lang, 'portalLoginTitle')}</h2>
                  <p className="text-xs text-slate-300">
                    {om
                      ? 'Seensa Gahee Barnootaa, Herregaa & Buusii Miseensaa'
                      : 'Role-Based Academic, Finance & Member Buusii Access'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLoginModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
                aria-label="Close sign-in modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  {om
                    ? 'Gahee Keessan Filadhaa (Seensa Kallattii — 8 Roles)'
                    : 'Choose Your Role for Immediate Portal Access'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {PORTAL_SIGNIN_ROLES.map((r) => {
                  const selected = selectedRole === r.userRole;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedRole(r.userRole)}
                      className={`flex items-center justify-between px-3 py-2.5 rounded-xl border text-left transition ${
                        selected
                          ? 'border-amber-400 bg-amber-50/70'
                          : 'border-slate-200 bg-slate-50 hover:border-amber-300'
                      }`}
                    >
                      <span className="text-xs font-semibold text-[#0B192C] truncate pr-2">
                        {lang === 'om' ? r.labelOr : r.labelEn}
                      </span>
                      <span className="text-[10px] font-mono-tabular uppercase px-2 py-0.5 rounded bg-[#0B192C] text-amber-400 shrink-0">
                        {r.id}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1">
                <p className="font-bold text-[#0B192C]">
                  {lang === 'om' ? activeRoleOption.labelOr : activeRoleOption.labelEn}
                </p>
                <p className="text-slate-600">{activeRoleOption.subtitleEn}</p>
                <p className="text-[11px] font-medium text-emerald-800 pt-0.5">
                  {om
                    ? 'Namni liinkii Al-Furqaan qabu hundi yeroo ammaa gahee filateen kallattiin seenuu ni danda’a; booda Qindaa’ina (Settings) keessatti sirreessuun ni danda’ama.'
                    : 'Anyone opening this Al-Furqan App Link gets immediate access to the selected role; roles can be updated or locked anytime in System Settings.'}
                </p>
              </div>

              {authError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {authError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setLoginModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  {t(lang, 'cancel')}
                </button>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void onSignInGoogle(selectedRole)}
                  className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold bg-[#0B192C] text-amber-400 hover:bg-[#122642] rounded-xl disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{signingIn ? t(lang, 'loading') : t(lang, 'signInGoogle')}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Toast */}
      {toastMessage && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2.5 bg-[#0B192C] text-white border border-amber-400/60 px-4 py-3 rounded-xl shadow-2xl text-xs font-semibold max-w-sm">
          <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
