import type { MarkazLanguage, NavSectionId, UserRole } from './types.ts';

export type NavMenuIconKey =
  | 'dashboard'
  | 'students'
  | 'academics'
  | 'attendance'
  | 'examinations'
  | 'staff'
  | 'finance'
  | 'sponsorship'
  | 'library'
  | 'assets'
  | 'certificates'
  | 'reports'
  | 'communication'
  | 'elearning'
  | 'portals'
  | 'website'
  | 'system';

export interface SubMenuItemSpec {
  id: string;
  labelEn: string;
  labelOm: string;
  labelAr: string;
  descriptionEn?: string;
  descriptionOm?: string;
  descriptionAr?: string;
  hub: NavSectionId;
  subTab?: string;
  subMode?: string;
  anchorId?: string;
  action?: 'open_qr_verify' | 'open_bulk_import' | 'open_student_registration' | 'open_login_info';
  allowedRoles?: UserRole[];
}

export interface NavFocusState {
  menuId: string;
  subItemId: string;
  subMode?: string;
  anchorId?: string;
  action?: SubMenuItemSpec['action'];
  nonce: number;
}

export interface PrimaryMenuGroupSpec {
  id: string;
  order: number;
  icon: NavMenuIconKey;
  labelEn: string;
  labelOm: string;
  labelAr: string;
  defaultHub: NavSectionId;
  defaultSubTab?: string;
  allowedRoles: UserRole[];
  submenus: SubMenuItemSpec[];
}

const ALL_ROLES: UserRole[] = [
  'super_admin',
  'director',
  'registrar',
  'muallim',
  'examiner',
  'accountant',
  'sponsorship_officer',
  'librarian',
  'guardian',
  'auditor',
  'student',
  'support_operator',
];

const STAFF_ROLES: UserRole[] = [
  'super_admin',
  'director',
  'registrar',
  'muallim',
  'examiner',
  'accountant',
  'sponsorship_officer',
  'librarian',
  'auditor',
  'support_operator',
];

const ACADEMIC_ROLES: UserRole[] = ['super_admin', 'director', 'registrar', 'muallim', 'examiner', 'auditor'];
const ATTENDANCE_ROLES: UserRole[] = ['super_admin', 'director', 'registrar', 'muallim', 'auditor'];
const EXAM_ROLES: UserRole[] = [
  'super_admin',
  'director',
  'examiner',
  'muallim',
  'registrar',
  'auditor',
  'support_operator',
  'student',
  'guardian',
];
const FINANCE_ROLES: UserRole[] = ['super_admin', 'director', 'accountant', 'auditor'];
const SPONSORSHIP_ROLES: UserRole[] = ['super_admin', 'director', 'accountant', 'sponsorship_officer', 'auditor'];
const LIBRARY_ROLES: UserRole[] = ['super_admin', 'director', 'librarian', 'registrar', 'auditor'];
const CERT_ROLES: UserRole[] = [
  'super_admin',
  'director',
  'registrar',
  'examiner',
  'muallim',
  'auditor',
  'guardian',
  'student',
];
const REPORT_ROLES: UserRole[] = [
  'super_admin',
  'director',
  'registrar',
  'examiner',
  'accountant',
  'sponsorship_officer',
  'auditor',
];
const SYSTEM_ROLES: UserRole[] = ['super_admin', 'director', 'auditor', 'support_operator'];

/**
 * 5-Category Multi-Tenant SaaS Navigation Structure (IlmCore Cloud):
 * 1. Overview & AI Insights
 * 2. Academics & Hifz
 * 3. People & Engagement
 * 4. Finance & Integrations
 * 5. Multi-Tenancy & Privacy
 */
export const PRIMARY_MENU_TREE: PrimaryMenuGroupSpec[] = [
  {
    id: 'menu_overview',
    order: 1,
    icon: 'dashboard',
    labelEn: '1. Overview & AI Insights',
    labelOm: '1. Walii Galaa & AI',
    labelAr: '١. النظرة العامة ورؤى الذكاء',
    defaultHub: 'dashboard',
    allowedRoles: STAFF_ROLES,
    submenus: [
      {
        id: 'dash_overview',
        labelEn: 'Dashboard Overview',
        labelOm: 'Cuunfaa Walii Galaa',
        labelAr: 'ملخص لوحة التحكم',
        hub: 'dashboard',
        anchorId: 'dash-overview',
      },
      {
        id: 'ai_early_warning',
        labelEn: 'AI Early-Warning Insights',
        labelOm: 'Akeekkachiisa AI (Early-Warning)',
        labelAr: 'تنبيهات الذكاء المبكرة',
        hub: 'dashboard',
        subMode: 'early_warning',
        anchorId: 'dash-early-warning',
        allowedRoles: ['super_admin', 'director', 'registrar', 'muallim', 'examiner', 'auditor'],
      },
      {
        id: 'spn_buusii_ledger',
        labelEn: '1A. Buusii Miseensaa Ledger',
        labelOm: '1A. Galmee Buusii Miseensaa',
        labelAr: '1أ. سجل مساهمات الأعضاء',
        hub: 'finance_care',
        subTab: 'sponsorship',
        subMode: 'buusii_ledger',
        allowedRoles: SPONSORSHIP_ROLES,
      },
      {
        id: 'fin_student_fees_ledger',
        labelEn: '1B. Student Monthly Fees',
        labelOm: '1B. Kaffaltii Ji’aa Barattootaa',
        labelAr: '1ب. رسوم الطلاب الشهرية',
        hub: 'finance_care',
        subTab: 'finance',
        subMode: 'student_fees_ledger',
        allowedRoles: FINANCE_ROLES,
      },
    ],
  },
  {
    id: 'menu_academics',
    order: 2,
    icon: 'academics',
    labelEn: '2. Academics & Hifz',
    labelOm: '2. Barnoota & Hifzii',
    labelAr: '٢. الأكاديميات والتحفيظ',
    defaultHub: 'academics',
    defaultSubTab: 'halaqahs',
    allowedRoles: [...ACADEMIC_ROLES, 'student', 'guardian', 'support_operator'],
    submenus: [
      {
        id: 'acad_halaqah',
        labelEn: 'Halqaa Circles & Programs',
        labelOm: 'Halqaalee fi Sagantaalee',
        labelAr: 'الحلقات والبرامج',
        hub: 'academics',
        subTab: 'halaqahs',
        subMode: 'halaqah_list',
        allowedRoles: ACADEMIC_ROLES,
      },
      {
        id: 'acad_hifz',
        labelEn: 'Hifz Logger',
        labelOm: 'Hordoffii Hifzii (Sabaq)',
        labelAr: 'متابعة الحفظ',
        hub: 'academics',
        subTab: 'hifz',
        subMode: 'logs',
        allowedRoles: ACADEMIC_ROLES,
      },
      {
        id: 'att_daily',
        labelEn: 'Daily Attendance',
        labelOm: 'Argama Guyyaa',
        labelAr: 'الحضور اليومي',
        hub: 'academics',
        subTab: 'attendance',
        subMode: 'daily',
        allowedRoles: ATTENDANCE_ROLES,
      },
      {
        id: 'exam_report_cards',
        labelEn: 'Gradebook & Report Card',
        labelOm: 'Qabxii & PDF Report Card',
        labelAr: 'الاختبارات وبطاقات الدرجات',
        hub: 'examinations',
        subTab: 'assessments',
        subMode: 'report_cards',
        allowedRoles: EXAM_ROLES,
      },
      {
        id: 'exam_online',
        labelEn: 'Exam Player & Question Bank',
        labelOm: 'Qormaata Online & Kuusaa Gaaffii',
        labelAr: 'الاختبار الإلكتروني وبنك الأسئلة',
        hub: 'examinations',
        subTab: 'player',
        subMode: 'online',
        allowedRoles: ['super_admin', 'director', 'examiner', 'muallim', 'student', 'support_operator'],
      },
      {
        id: 'ai_exam_copilot',
        labelEn: 'AI Exam Co-Pilot Generator',
        labelOm: 'AI Qormaata Qopheessuu',
        labelAr: 'مساعد توليد أسئلة الاختبار بالذكاء',
        hub: 'examinations',
        subTab: 'banks',
        subMode: 'ai_copilot',
        anchorId: 'exam-ai-copilot',
        allowedRoles: ['super_admin', 'director', 'examiner', 'muallim'],
      },
    ],
  },
  {
    id: 'menu_people',
    order: 3,
    icon: 'students',
    labelEn: '3. People & Engagement',
    labelOm: '3. Miseensota & Hirmaannaa',
    labelAr: '٣. الأفراد والتواصل',
    defaultHub: 'academics',
    defaultSubTab: 'students',
    allowedRoles: [...ACADEMIC_ROLES, 'accountant', 'sponsorship_officer', 'librarian', 'guardian'],
    submenus: [
      {
        id: 'stu_registration',
        labelEn: 'Separated Registration Forms',
        labelOm: 'Unkaalee Galmee (2)',
        labelAr: 'نماذج التسجيل',
        hub: 'academics',
        subTab: 'students',
        subMode: 'register',
        action: 'open_student_registration',
        allowedRoles: ['super_admin', 'director', 'registrar'],
      },
      {
        id: 'spn_dashboard',
        labelEn: 'Support Members Directory',
        labelOm: 'Tarree Miseensota Deeggarsaa',
        labelAr: 'دليل الأعضاء الداعمين',
        hub: 'finance_care',
        subTab: 'sponsorship',
        subMode: 'dashboard',
        allowedRoles: SPONSORSHIP_ROLES,
      },
      {
        id: 'stu_list',
        labelEn: 'Academic Students Directory',
        labelOm: 'Tarree Barattoota Halqaa',
        labelAr: 'دليل طلاب الحلقات',
        hub: 'academics',
        subTab: 'students',
        subMode: 'list_active',
        allowedRoles: [...ACADEMIC_ROLES, 'accountant', 'sponsorship_officer', 'librarian'],
      },
      {
        id: 'stu_applications',
        labelEn: 'Admission Applications',
        labelOm: 'Iyyannoo Galmee',
        labelAr: 'طلبات القبول',
        hub: 'management_hub',
        subTab: 'admissions',
        allowedRoles: ['super_admin', 'director', 'registrar', 'auditor'],
      },
      {
        id: 'staff_dir',
        labelEn: 'Staff Directory & HR',
        labelOm: 'Tarree Barsiisotaa fi Hojjettootaa',
        labelAr: 'دليل الموظفين والموارد البشرية',
        hub: 'academics',
        subTab: 'staff',
        subMode: 'directory',
        allowedRoles: ['super_admin', 'director', 'registrar', 'auditor'],
      },
      {
        id: 'por_parent_dash',
        labelEn: 'Parent & Mobile Engagement',
        labelOm: 'Poortaalii Maatii & Appii',
        labelAr: 'بوابة ولي الأمر والتطبيق',
        hub: 'guardian_portal',
        subMode: 'overview',
        allowedRoles: ALL_ROLES,
      },
    ],
  },
  {
    id: 'menu_finance_pdf',
    order: 4,
    icon: 'finance',
    labelEn: '4. Finance & Integrations',
    labelOm: '4. Faayinaansii & Walitti Hidhinsa',
    labelAr: '٤. المالية والتكاملات',
    defaultHub: 'finance_care',
    defaultSubTab: 'finance',
    allowedRoles: ALL_ROLES,
    submenus: [
      {
        id: 'fin_payments',
        labelEn: 'Payments & Gateways',
        labelOm: 'Kaffaltii, Chapa, Telebirr & Stripe',
        labelAr: 'المدفوعات وبوابات الدفع',
        hub: 'finance_care',
        subTab: 'finance',
        subMode: 'payments',
        allowedRoles: FINANCE_ROLES,
      },
      {
        id: 'spn_donations',
        labelEn: 'Donations & Campaigns',
        labelOm: 'Kennaa fi Duula Deeggarsaa',
        labelAr: 'التبرعات والحملات',
        hub: 'finance_care',
        subTab: 'donations',
        subMode: 'donations',
        allowedRoles: SPONSORSHIP_ROLES,
      },
      {
        id: 'int_webhooks_messaging',
        labelEn: 'Webhooks & Omnichannel Dispatch',
        labelOm: 'Webhooks & Ergaa WhatsApp/SMS',
        labelAr: 'الربط البرمجي والرسائل المتعددة',
        hub: 'finance_care',
        subTab: 'integrations',
        subMode: 'webhooks',
        allowedRoles: ['super_admin', 'director', 'accountant', 'registrar', 'auditor'],
      },
      {
        id: 'rep_pdf_center',
        labelEn: 'Data PDF Generation Center',
        labelOm: 'Gabaasa PDF Guutuu',
        labelAr: 'مركز تقارير PDF',
        hub: 'management_hub',
        subTab: 'reports_ai',
        subMode: 'exports',
        anchorId: 'reports-official-exports',
        allowedRoles: REPORT_ROLES,
      },
      {
        id: 'lib_inv',
        labelEn: 'Library & Assets',
        labelOm: 'Mana Kitaabaa fi Qabeenya',
        labelAr: 'المكتبة والأصول',
        hub: 'management_hub',
        subTab: 'library',
        subMode: 'inventory',
        allowedRoles: LIBRARY_ROLES,
      },
      {
        id: 'cert_qr_verify',
        labelEn: 'Certificates & QR Verify',
        labelOm: 'Waraqaa Ragaa & Mirkaneessa QR',
        labelAr: 'الشهادات والتحقق عبر QR',
        hub: 'examinations',
        subTab: 'certificates',
        action: 'open_qr_verify',
        allowedRoles: CERT_ROLES,
      },
    ],
  },
  {
    id: 'menu_system',
    order: 5,
    icon: 'system',
    labelEn: '5. Multi-Tenancy & Privacy',
    labelOm: '5. Tenanti & Iccitii (Privacy)',
    labelAr: '٥. التعدد المؤسسي والخصوصية',
    defaultHub: 'settings_audit',
    allowedRoles: SYSTEM_ROLES,
    submenus: [
      {
        id: 'web_home',
        labelEn: 'Public Website & Marketing',
        labelOm: 'Marsariitii Uummataa & SaaS',
        labelAr: 'الموقع العام ومنصة السحابة',
        hub: 'management_hub',
        subTab: 'public_portal',
        subMode: 'home',
      },
      {
        id: 'sys_tenants_plugins',
        labelEn: 'Tenants, Currency & Calendar',
        labelOm: 'Tenanti, Maallaqa & Kalaandarii',
        labelAr: 'المستأجرون والعملات والتقويم',
        hub: 'settings_audit',
        subMode: 'tenancy',
        anchorId: 'settings-tenancy',
      },
      {
        id: 'sys_privacy_2fa',
        labelEn: '2FA (AAL2) & GDPR Privacy',
        labelOm: 'Nageenya 2FA & GDPR/FERPA',
        labelAr: 'التحقق الثنائي والخصوصية GDPR',
        hub: 'settings_audit',
        subMode: 'privacy',
        anchorId: 'settings-privacy',
      },
      {
        id: 'sys_settings',
        labelEn: 'System Settings',
        labelOm: 'Qindaa’ina Sirnaa',
        labelAr: 'إعدادات النظام',
        hub: 'settings_audit',
        subMode: 'institution',
        anchorId: 'settings-institution',
      },
      {
        id: 'sys_import_export',
        labelEn: 'Import, Backup & Audit',
        labelOm: 'Ragaa Galchuu, Backup & Audit',
        labelAr: 'الاستيراد والنسخ الاحتياطي والتدقيق',
        hub: 'settings_audit',
        subMode: 'import_export',
        action: 'open_bulk_import',
        anchorId: 'settings-bulk-import',
      },
    ],
  },
];

export function formatMenuGroupLabel(group: PrimaryMenuGroupSpec, lang: MarkazLanguage): string {
  if (lang === 'ar') return group.labelAr;
  if (lang === 'en') return group.labelEn;
  return group.labelOm;
}

export function formatMenuGroupSubtitle(group: PrimaryMenuGroupSpec, lang: MarkazLanguage): string {
  if (lang === 'ar') return group.labelEn;
  if (lang === 'en') return group.labelOm;
  return group.labelEn;
}

export function formatSubMenuLabel(item: SubMenuItemSpec, lang: MarkazLanguage): string {
  if (lang === 'ar') return item.labelAr;
  if (lang === 'en') return item.labelEn;
  return item.labelOm;
}

export function filterMenuTreeForRole(
  role: UserRole,
  searchQuery = ''
): PrimaryMenuGroupSpec[] {
  const q = searchQuery.trim().toLowerCase();
  return PRIMARY_MENU_TREE.filter((group) => group.allowedRoles.includes(role))
    .map((group) => {
      const roleSubmenus = group.submenus.filter(
        (sub) => !sub.allowedRoles || sub.allowedRoles.includes(role)
      );
      if (!q) {
        return { ...group, submenus: roleSubmenus };
      }
      const groupMatches =
        group.labelEn.toLowerCase().includes(q) ||
        group.labelOm.toLowerCase().includes(q) ||
        group.labelAr.toLowerCase().includes(q);
      const matchingSubs = groupMatches
        ? roleSubmenus
        : roleSubmenus.filter(
            (sub) =>
              sub.labelEn.toLowerCase().includes(q) ||
              sub.labelOm.toLowerCase().includes(q) ||
              sub.labelAr.toLowerCase().includes(q)
          );
      return { ...group, submenus: matchingSubs };
    })
    .filter((group) => group.submenus.length > 0);
}

const SUBMENU_PURPOSE_MAP: Record<string, { en: string; om: string; ar: string }> = {
  // 1. Overview
  dash_overview: {
    en: 'View live enrollment, active Halaqahs, daily attendance, and financial summaries.',
    om: 'Cuunfaa galmee barattootaa, Halqaalee, argamaa fi faayinaansii kallattiin ilaali.',
    ar: 'عرض إحصائيات التسجيل والحلقات النشطة والحضور اليومي والملخص المالي.',
  },
  ai_early_warning: {
    en: 'Monitor AI predictive early-warning flags for attendance drops and Hifz revision needs.',
    om: 'Akeekkachiisa AI kan hafuu walitti aanuu fi irra-deebii Hifzii hordofi.',
    ar: 'متابعة تنبيهات الذكاء المبكرة لانخفاض الحضور أو الحاجة إلى المراجعة.',
  },
  spn_buusii_ledger: {
    en: 'Track Ethiopian-month Track 1A Buusii Miseensaa Sponsorship contributions and PDFs.',
    om: 'Galmee Buusii Miseensaa (Track 1A) ji’a Itoophiyaatiin hordofi fi PDF baasi.',
    ar: 'متابعة مساهمات الأعضاء الداعمين الشهرية بالتقويم الإثيوبي وإصدار تقارير PDF.',
  },
  fin_student_fees_ledger: {
    en: 'Track Ethiopian-month Track 1B Student Monthly Fees vs verified payments and PDFs.',
    om: 'Galmee kaffaltii ji’aa barattootaa (Track 1B) kalaandarii Itoophiyaatiin hordofi.',
    ar: 'متابعة رسوم الطلاب الشهرية بالتقويم الإثيوبي والمدفوعات المعتمدة وتقارير PDF.',
  },

  // 2. Academics
  acad_halaqah: {
    en: 'Manage Damee branches, 13 Sagantaalee programs, Halaqah circles, and timetables.',
    om: 'Dameewwan, Sagantaalee 13, Halqaalee fi sagantaa torbanii bulchi.',
    ar: 'إدارة الفروع والبرامج الـ 13 والحلقات الدراسية والجدول الأسبوعي.',
  },
  acad_hifz: {
    en: 'Log daily Qur’an Sabaq, Sabqi, and Manzil revision with daily Ayah targets.',
    om: 'Sabaq haaraa, Sabqi fi irra-deebii Manzil kaayyoo guyyaa waliin galmeessi.',
    ar: 'تسجيل السبق الجديد والسبقي والمراجعة اليومية مع أهداف الحفظ.',
  },
  att_daily: {
    en: 'Record daily student and staff session attendance, QR check-in, and absence alerts.',
    om: 'Argama guyyaa barattootaa fi hojjettootaa, QR check-in fi beeksisa hafuu bulchi.',
    ar: 'تسجيل الحضور اليومي للطلاب والموظفين والمسح عبر QR وتنبيهات الغياب.',
  },
  exam_report_cards: {
    en: 'Manage exam schedules, grading, published results, and PDF report cards.',
    om: 'Sagantaa qormaataa, galmee qabxii fi kaardii bu’aa PDF qopheessi.',
    ar: 'إدارة جداول الاختبارات ورصد الدرجات وإصدار بطاقات الدرجات PDF.',
  },
  exam_online: {
    en: 'Launch Proctor Mode online exams, question banks, and live integrity monitoring.',
    om: 'Qormaata online Proctor Mode, kuusaa gaaffilee fi to’annoo gaggeessi.',
    ar: 'إجراء الاختبارات الإلكترونية بنظام المراقبة وإدارة بنوك الأسئلة.',
  },
  ai_exam_copilot: {
    en: 'Generate bilingual curriculum-aligned exam questions and import directly to question banks.',
    om: 'Gaaffilee qormaataa afaan lamaan AI’n qopheessi gara kuusaa gaaffiitti dabali.',
    ar: 'توليد أسئلة اختبار ثنائية اللغة بالذكاء الاصطناعي واستيرادها لبنك الأسئلة.',
  },

  // 3. Registrations & People
  stu_registration: {
    en: 'Register new students with multi-Damee Koodii generation and Sponsorship supporters.',
    om: 'Barattoota haaraa Damee fi Sagantaa filachuun akkasumas miseensota galmeessi.',
    ar: 'تسجيل الطلاب الجدد مع تحديد الفروع المتعددة وتسجيل الأعضاء الداعمين.',
  },
  spn_dashboard: {
    en: 'Manage Sponsorship supporters directory (BM-ID), pledges, and sponsored students.',
    om: 'Tarree miseensota Sponsorship (BM-ID), waadaa fi barattoota deeggaraman bulchi.',
    ar: 'إدارة دليل الداعمين والتعهدات والطلاب المستفيدين من الكفالة.',
  },
  stu_list: {
    en: 'Search, filter, update, and print ID cards or profiles for enrolled Halaqah students.',
    om: 'Tarree barattoota Halqaa barbaadi, fooyyessi fi kaardii eenyummaa maxxansi.',
    ar: 'البحث والتصفية والتحديث وطباعة بطاقات الهوية لطلاب الحلقات.',
  },
  stu_applications: {
    en: 'Review, approve, or waitlist incoming online student admission applications.',
    om: 'Iyyannoowwan galmee haaraa ilaali, mirkaneessi ykn eegsisi.',
    ar: 'مراجعة واعتماد طلبات القبول الواردة.',
  },
  staff_dir: {
    en: 'Search teachers/Ustaazoota, log staff attendance, evaluations, and PDF trend reports.',
    om: 'Tarree Barsiisotaa fi Ustaazootaa barbaadi, argamaa fi madaallii galmeessi.',
    ar: 'البحث في دليل المعلمين والموظفين وتسجيل الحضور وتقييمات الأداء.',
  },

  // 4. Finance & Integrations
  fin_payments: {
    en: 'Record tuition payments across Chapa, Telebirr, Stripe, PayPal, Cash, and Bank.',
    om: 'Kaffaltii Chapa, Telebirr, Stripe, PayPal, Cash fi Baankiitiin galmeessi.',
    ar: 'تسجيل المدفوعات عبر Chapa وTelebirr وStripe وPayPal والنقد والبنك.',
  },
  spn_donations: {
    en: 'Log donations, endowment campaigns, and Sponsorship pledge collections.',
    om: 'Kennaa adda addaa, duula deeggarsaa fi sassaabbii waadaa galmeessi.',
    ar: 'تسجيل التبرعات وحملات الدعم وتحصيل التعهدات.',
  },
  int_webhooks_messaging: {
    en: 'Dispatch WhatsApp/SMS/Email templates, manage REST event webhooks, and bulk import.',
    om: 'Ergaa WhatsApp/SMS/Email, REST webhooks fi ragaa galchuu bulchi.',
    ar: 'إرسال رسائل واتساب والرسائل النصية وإدارة الويب هوك والاستيراد.',
  },
  rep_pdf_center: {
    en: 'Generate PDF statements, academic/staff reports, and archived exports.',
    om: 'Gabaasa PDF kaffaltii, argamaa, Hifzii fi hojjettootaa qopheessi.',
    ar: 'إصدار تقارير PDF المالية والأكاديمية وتقارير الموظفين والأرشيف.',
  },
  lib_inv: {
    en: 'Manage library book inventory, overdue loans, and institutional assets.',
    om: 'Kuusaa kitaabotaa, liqeeffannaa fi qabeenya Markazaa bulchi.',
    ar: 'إدارة مخزون المكتبة والإعارات المتأخرة وأصول المركز.',
  },
  cert_qr_verify: {
    en: 'Issue student/Hifz certificates, manage document vaults, and verify QR codes.',
    om: 'Waraqaa ragaa Hifzii qopheessi, galmee kuusi fi QR mirkaneessi.',
    ar: 'إصدار شهادات الحفظ وإدارة الوثائق والتحقق عبر رمز QR.',
  },
  por_parent_dash: {
    en: 'Parent portal for excusal notes, conference booking, Mu’allim chat, and QR gate pass.',
    om: 'Fuula maatii eeyyama hafuu, marii, chat Ustaazaa fi kaardii QR.',
    ar: 'بوابة ولي الأمر لأعذار الغياب وحجز اللقاءات والمحادثة وبطاقة الدخول.',
  },

  // 5. Multi-Tenancy & Privacy
  web_home: {
    en: 'Switch between IlmCore Cloud SaaS marketing portal and white-label school website.',
    om: 'Marsariitii SaaS IlmCore fi poortaalii mana barumsaa white-label bulchi.',
    ar: 'التنقل بين بوابة التسويق السحابية وموقع المدرسة العام.',
  },
  sys_tenants_plugins: {
    en: 'Manage isolated tenants (*.ilmcore.cloud), currencies (ETB–AED), and dual-calendar plugins.',
    om: 'Tenanti (*.ilmcore.cloud), maallaqaa fi kalaandarii lachuu qindeessi.',
    ar: 'إدارة المستأجرين والعملات المتعددة ومحرك التقويم المزدوج.',
  },
  sys_privacy_2fa: {
    en: 'Configure mandatory 2FA (AAL2) policies, GDPR portable JSON export, and erasure tools.',
    om: 'Imaammata 2FA (AAL2), GDPR JSON export fi Right-to-be-Forgotten bulchi.',
    ar: 'إدارة سياسات التحقق الثنائي وتصدير بيانات GDPR والحق في النسيان.',
  },
  sys_settings: {
    en: 'Configure institution identity, roles & permissions, active calendar, and portal security.',
    om: 'Odeeffannoo Markazaa, gaheewwan, kalaandarii fi nageenya sirnaa qindeessi.',
    ar: 'إعداد هوية المركز والأدوار والصلاحيات والتقويم وأمان النظام.',
  },
  sys_import_export: {
    en: 'Run CSV bulk imports, inspect system audit logs, and download backups.',
    om: 'Ragaa CSV galchi, seenaa hojii (Audit) sakatta’i fi backup buufadhu.',
    ar: 'استيراد البيانات عبر CSV ومراجعة سجلات التدقيق والنسخ الاحتياطي.',
  },
};

export function formatSubMenuDescription(
  group: PrimaryMenuGroupSpec,
  item: SubMenuItemSpec,
  lang: MarkazLanguage
): string {
  const custom = lang === 'ar' ? item.descriptionAr : lang === 'en' ? item.descriptionEn : item.descriptionOm;
  if (custom) return custom;

  const mapped = SUBMENU_PURPOSE_MAP[item.id];
  if (mapped) {
    return mapped[lang];
  }

  const groupLabel = formatMenuGroupLabel(group, lang);
  const subLabel = formatSubMenuLabel(item, lang);
  if (lang === 'ar') {
    return `إدارة والوصول إلى ${subLabel} ضمن قسم ${groupLabel}.`;
  }
  if (lang === 'en') {
    return `Manage and access ${subLabel} within ${groupLabel}.`;
  }
  return `${groupLabel} jalatti ${subLabel} bulchuu fi fayyadamuuf.`;
}

export interface BreadcrumbSegment {
  id: string;
  label: string;
  menuId?: string;
  subItemId?: string;
  hub?: NavSectionId;
  subTab?: string;
  clearDetail?: boolean;
  isCurrent?: boolean;
}

export function resolveMenuForSubTab(
  hub: NavSectionId,
  subTab?: string,
  role?: UserRole
): { menuId: string; subItemId: string } | null {
  const groups = role ? filterMenuTreeForRole(role) : PRIMARY_MENU_TREE;
  const preferredSubMap: Record<string, string> = {
    'dashboard': 'dash_overview',
    'academics:halaqahs': 'acad_halaqah',
    'academics:hifz': 'acad_hifz',
    'academics:attendance': 'att_daily',
    'academics:students': 'stu_list',
    'academics:staff': 'staff_dir',
    'examinations:analytics': 'exam_report_cards',
    'examinations:assessments': 'exam_report_cards',
    'examinations:marking': 'exam_report_cards',
    'examinations:banks': 'exam_online',
    'examinations:player': 'exam_online',
    'examinations:monitor': 'exam_online',
    'examinations:certificates': 'cert_qr_verify',
    'finance_care:finance': 'fin_payments',
    'finance_care:sponsorship': 'spn_dashboard',
    'finance_care:donations': 'spn_donations',
    'finance_care:integrations': 'int_webhooks_messaging',
    'management_hub:admissions': 'stu_applications',
    'management_hub:staff_directory': 'staff_dir',
    'management_hub:staff_attendance': 'att_daily',
    'management_hub:library': 'lib_inv',
    'management_hub:assets': 'lib_inv',
    'management_hub:reports_ai': 'rep_pdf_center',
    'management_hub:archived_reports': 'rep_pdf_center',
    'management_hub:public_portal': 'web_home',
    'management_hub:notifications': 'web_home',
    'management_hub:workspace': 'sys_settings',
    'guardian_portal': 'por_parent_dash',
    'settings_audit': 'sys_settings',
  };

  const preferredId = subTab ? preferredSubMap[`${hub}:${subTab}`] : preferredSubMap[hub];
  if (preferredId) {
    for (const g of groups) {
      const found = g.submenus.find((s) => s.id === preferredId);
      if (found) return { menuId: g.id, subItemId: found.id };
    }
  }
  for (const g of groups) {
    const exact = g.submenus.find((s) => s.hub === hub && (!subTab || s.subTab === subTab));
    if (exact) return { menuId: g.id, subItemId: exact.id };
  }
  const byGroup =
    groups.find((g) => g.defaultHub === hub && (!subTab || g.defaultSubTab === subTab)) ||
    groups.find((g) => g.defaultHub === hub);
  if (byGroup && byGroup.submenus[0]) {
    return { menuId: byGroup.id, subItemId: byGroup.submenus[0].id };
  }
  return null;
}

export function buildBreadcrumbTrail(params: {
  activeMenuId: string;
  activeSubMenuId: string;
  activeNav: NavSectionId;
  activeSubTab?: string;
  detailLabel?: string;
  detailId?: string;
  lang: MarkazLanguage;
  role: UserRole;
  fallbackNavLabel?: string;
}): BreadcrumbSegment[] {
  const {
    activeMenuId,
    activeSubMenuId,
    activeNav,
    activeSubTab,
    detailLabel,
    detailId,
    lang,
    role,
    fallbackNavLabel,
  } = params;
  const accessibleTree = filterMenuTreeForRole(role);
  const overviewGroup = accessibleTree.find((g) => g.id === 'menu_overview');
  const activeGroup =
    accessibleTree.find((g) => g.id === activeMenuId) ||
    PRIMARY_MENU_TREE.find((g) => g.id === activeMenuId);
  const activeSub = activeGroup?.submenus.find((s) => s.id === activeSubMenuId);

  const segments: BreadcrumbSegment[] = [];

  if (overviewGroup && overviewGroup.submenus[0]) {
    const overviewFirst = overviewGroup.submenus[0];
    const overviewLabel = formatMenuGroupLabel(overviewGroup, lang);
    const inOverview = activeGroup?.id === 'menu_overview';
    segments.push({
      id: 'crumb-overview',
      label: overviewLabel,
      menuId: overviewGroup.id,
      subItemId: overviewFirst.id,
      hub: 'dashboard',
      clearDetail: true,
      isCurrent: inOverview && !activeSub && !detailLabel,
    });
  }

  if (activeGroup && activeGroup.id !== 'menu_overview') {
    const firstSub = activeGroup.submenus[0];
    segments.push({
      id: `crumb-group-${activeGroup.id}`,
      label: formatMenuGroupLabel(activeGroup, lang),
      menuId: activeGroup.id,
      subItemId: firstSub?.id,
      hub: activeGroup.defaultHub,
      subTab: activeGroup.defaultSubTab,
      clearDetail: true,
      isCurrent: !activeSub && !detailLabel,
    });
  }

  if (activeSub) {
    const subLabel = formatSubMenuLabel(activeSub, lang);
    const hasDistinctDetail =
      Boolean(detailLabel && detailLabel.trim() && detailLabel.trim() !== subLabel);
    segments.push({
      id: `crumb-sub-${activeSub.id}`,
      label: subLabel,
      menuId: activeGroup?.id,
      subItemId: activeSub.id,
      hub: activeSub.hub,
      subTab: activeSub.subTab,
      clearDetail: hasDistinctDetail,
      isCurrent: !hasDistinctDetail,
    });
  } else if (segments.length === 0 && fallbackNavLabel) {
    segments.push({
      id: 'crumb-fallback',
      label: fallbackNavLabel,
      hub: activeNav,
      isCurrent: !detailLabel,
    });
  }

  if (detailLabel && detailLabel.trim()) {
    const normalizedDetail = detailLabel.trim();
    const lastSeg = segments[segments.length - 1];
    if (!lastSeg || lastSeg.label !== normalizedDetail) {
      segments.push({
        id: detailId || 'crumb-detail',
        label: normalizedDetail,
        menuId: activeGroup?.id,
        subItemId: activeSub?.id,
        hub: activeNav,
        subTab: activeSubTab,
        isCurrent: true,
      });
    }
  }

  // Ensure strictly the final segment carries isCurrent=true
  return segments.map((seg, idx) => ({
    ...seg,
    isCurrent: idx === segments.length - 1,
  }));
}
