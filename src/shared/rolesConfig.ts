import type { NavSectionId, UserRole } from './types.ts';

export type RoleId =
  | 'ADMIN'
  | 'TEACHER'
  | 'REGISTRAR'
  | 'EXAMINER'
  | 'FINANCE'
  | 'LIBRARIAN'
  | 'PARENT'
  | 'STUDENT';

export type ModuleId =
  | 'dashboard'
  | 'branches'
  | 'students'
  | 'teachers'
  | 'subjects'
  | 'attendance_hifz'
  | 'scores'
  | 'evaluations'
  | 'finance'
  | 'library'
  | 'reports';

export type Action = 'create' | 'read' | 'update' | 'delete';

export type Scope = 'all' | 'branch' | 'class' | 'own' | 'none';

export interface ModulePermission {
  actions: Action[];
  scope: Scope;
}

export interface RoleConfig {
  id: RoleId;
  userRole: UserRole;
  labelOr: string;
  labelEn: string;
  labelAr: string;
  subtitleEn: string;
  descriptionOr: string[];
  defaultRoute: string;
  permissions: Record<ModuleId, ModulePermission>;
}

export const ROLES_CONFIG: Record<RoleId, RoleConfig> = {
  ADMIN: {
    id: 'ADMIN',
    userRole: 'director',
    labelOr: 'Bulchiinsa / Daayirektara',
    labelEn: 'Administration / Director',
    labelAr: 'الإدارة / المدير',
    subtitleEn: 'Full center-wide management, branch oversight & staff audits.',
    descriptionOr: [
      'To’annoo Waliigalaa: Dashboard irratti odeeffannoo barattootaa, barsiisotaa fi dameelee hunda ni hordofa.',
      'Bulchiinsa Dameelee: Dameelee haaraa banuu, daangaa barattootaa murteessuu fi haala hojii to’achuu.',
      'Madaallii Barsiisotaa: Raawwii hojii barsiisotaa madaaluu fi tarkaanfii fooyya’insaa kennuu.',
      'Gabaasa Waliigalaa: Gabaasa qabxii, argama fi faayinaansii dameelee hunda PDF fi Excel-iin baasuu.',
    ],
    defaultRoute: '/dashboard',
    permissions: {
      dashboard: { actions: ['create', 'read', 'update', 'delete'], scope: 'all' },
      branches: { actions: ['create', 'read', 'update', 'delete'], scope: 'all' },
      students: { actions: ['create', 'read', 'update', 'delete'], scope: 'all' },
      teachers: { actions: ['create', 'read', 'update', 'delete'], scope: 'all' },
      subjects: { actions: ['create', 'read', 'update', 'delete'], scope: 'all' },
      attendance_hifz: { actions: ['create', 'read', 'update', 'delete'], scope: 'all' },
      scores: { actions: ['create', 'read', 'update', 'delete'], scope: 'all' },
      evaluations: { actions: ['create', 'read', 'update', 'delete'], scope: 'all' },
      finance: { actions: ['create', 'read', 'update', 'delete'], scope: 'all' },
      library: { actions: ['create', 'read', 'update', 'delete'], scope: 'all' },
      reports: { actions: ['create', 'read', 'update', 'delete'], scope: 'all' },
    },
  },
  TEACHER: {
    id: 'TEACHER',
    userRole: 'muallim',
    labelOr: 'Barsiisaa / Ustaaza (Mu’allim)',
    labelEn: 'Teacher / Mu’allim',
    labelAr: 'المعلم / الأستاذ',
    subtitleEn: 'Halaqah roster, daily Sabaq/Sabqi logs, attendance & marking.',
    descriptionOr: [
      'Hordoffii Halaqaa: Barattoota kutaa fi halaqaa isaatti ramadaman hordofuu fi galmeessuu.',
      'Galmee Sabaq fi Muraaja’aa: Sadarkaa Hifzii, Sabaq, Sabqii fi Manzil guyyaa guyyaan galchuu.',
      'Argama Guyyaa: Argama (Present/Absent/Late) barattoota kutaa isaa qofaa galmeessuu.',
      'Qabxii Barattootaa: Qormaata afaanii fi qabxii barattoota kutaa isaa galchuu fi madaaluu.',
    ],
    defaultRoute: '/academics/hifz',
    permissions: {
      dashboard: { actions: ['read'], scope: 'class' },
      branches: { actions: ['read'], scope: 'branch' },
      students: { actions: ['read'], scope: 'class' },
      teachers: { actions: ['read'], scope: 'own' },
      subjects: { actions: ['read'], scope: 'class' },
      attendance_hifz: { actions: ['create', 'read', 'update'], scope: 'class' },
      scores: { actions: ['create', 'read', 'update'], scope: 'class' },
      evaluations: { actions: ['read'], scope: 'own' },
      finance: { actions: [], scope: 'none' },
      library: { actions: ['read'], scope: 'all' },
      reports: { actions: ['read'], scope: 'class' },
    },
  },
  REGISTRAR: {
    id: 'REGISTRAR',
    userRole: 'registrar',
    labelOr: 'Galmeessaa (Registrar)',
    labelEn: 'Registrar',
    labelAr: 'مسجل الطلاب',
    subtitleEn: 'Student admissions, ID cards, Halaqah placement & staff attendance.',
    descriptionOr: [
      'Galmee Barattootaa: Iyyannoo galmee haaraa simachuu, koodii AFQ kennuu fi galmeessuu.',
      'Kaardii Eenyummaa: Kaardii barattootaa fi galmeewwan A4 qopheessuu fi maxxansuu.',
      'Ramaddii Halaqaa: Barattoota gara halaqaa fi sadarkaa isaaniitti ramaduu.',
      'Argama Hojjettootaa: Galmee seenaa fi bahaa (Sign-In/Sign-Out) barsiisotaa fi hojjettootaa hordofuu.',
    ],
    defaultRoute: '/academics/students',
    permissions: {
      dashboard: { actions: ['read'], scope: 'all' },
      branches: { actions: ['read'], scope: 'all' },
      students: { actions: ['create', 'read', 'update'], scope: 'all' },
      teachers: { actions: ['read', 'update'], scope: 'all' },
      subjects: { actions: ['read'], scope: 'all' },
      attendance_hifz: { actions: ['create', 'read', 'update'], scope: 'all' },
      scores: { actions: ['read'], scope: 'all' },
      evaluations: { actions: [], scope: 'none' },
      finance: { actions: ['read'], scope: 'all' },
      library: { actions: ['read'], scope: 'all' },
      reports: { actions: ['read'], scope: 'all' },
    },
  },
  EXAMINER: {
    id: 'EXAMINER',
    userRole: 'examiner',
    labelOr: 'Qoraa (Examiner)',
    labelEn: 'Examiner',
    labelAr: 'الممتحن',
    subtitleEn: 'Question bank, online/oral exams, anti-cheat proctoring & certificates.',
    descriptionOr: [
      'Kuusaa Gaaffilee: Gaaffilee qormaataa qopheessuu fi caasaa qormaataa (Blueprint) uumuu.',
      'To’annoo Qormaataa: Qormaata online/offline gaggeessuu fi haala Anti-Cheating to’achuu.',
      'Mirkaneessa Qabxii: Qabxii barattootaa madaaluu, mirkaneessuu fi ifa gochuu.',
      'Waraqaa Ragaa: Shahaadaa fi Transcript barattootaa QR code waliin baasuu.',
    ],
    defaultRoute: '/examinations/banks',
    permissions: {
      dashboard: { actions: ['read'], scope: 'all' },
      branches: { actions: ['read'], scope: 'all' },
      students: { actions: ['read'], scope: 'all' },
      teachers: { actions: ['read'], scope: 'all' },
      subjects: { actions: ['create', 'read', 'update'], scope: 'all' },
      attendance_hifz: { actions: ['read'], scope: 'all' },
      scores: { actions: ['create', 'read', 'update'], scope: 'all' },
      evaluations: { actions: ['create', 'read', 'update'], scope: 'all' },
      finance: { actions: [], scope: 'none' },
      library: { actions: ['read'], scope: 'all' },
      reports: { actions: ['create', 'read'], scope: 'all' },
    },
  },
  FINANCE: {
    id: 'FINANCE',
    userRole: 'accountant',
    labelOr: 'Herrega & Sponsorship',
    labelEn: 'Finance & Sponsorship',
    labelAr: 'المالية والرعاية',
    subtitleEn: 'Fee plans, invoices, receipts, Sponsorship donors & Waqf donations.',
    descriptionOr: [
      'Karoora Kaffaltii: Karoora kaffaltii ji’aa, invoice barattootaa fi ragaa kaffaltii (Receipt) qopheessuu.',
      'Deeggarsa Sponsorship: Deeggarsitoota fi barattoota deeggarsa argatan walitti hidhuu fi hordofuu.',
      'Waqf fi Kennaa: Duula deeggarsaa fi waadaa galii maallaqaa galmeessuu fi madaaluu.',
      'Gabaasa Faayinaansii: Gabaasa galii, baasii fi kaffaltii hafe PDF fi Excel-iin qopheessuu.',
    ],
    defaultRoute: '/finance/invoices',
    permissions: {
      dashboard: { actions: ['read'], scope: 'all' },
      branches: { actions: ['read'], scope: 'all' },
      students: { actions: ['read'], scope: 'all' },
      teachers: { actions: ['read'], scope: 'all' },
      subjects: { actions: [], scope: 'none' },
      attendance_hifz: { actions: [], scope: 'none' },
      scores: { actions: [], scope: 'none' },
      evaluations: { actions: [], scope: 'none' },
      finance: { actions: ['create', 'read', 'update'], scope: 'all' },
      library: { actions: [], scope: 'none' },
      reports: { actions: ['read'], scope: 'all' },
    },
  },
  LIBRARIAN: {
    id: 'LIBRARIAN',
    userRole: 'librarian',
    labelOr: 'Mana Kitaabaa',
    labelEn: 'Librarian',
    labelAr: 'أمين المكتبة',
    subtitleEn: 'Mushaf & Kitaab inventory, student/staff loans & campus assets.',
    descriptionOr: [
      'Galmee Kitaabotaa: Mus’hafa fi kitaabota islaamaa hunda koodiin galmeessuu fi qindeessuu.',
      'Liqii fi Deebisa: Kitaabota barattootaa fi barsiisotaaf ergisuu fi yeroon deebi’uu hordofuu.',
      'Qabeenya Markazaa: Meeshaalee barnootaa fi qabeenya mana kitaabaa to’achuu.',
    ],
    defaultRoute: '/library',
    permissions: {
      dashboard: { actions: ['read'], scope: 'all' },
      branches: { actions: ['read'], scope: 'all' },
      students: { actions: ['read'], scope: 'all' },
      teachers: { actions: ['read'], scope: 'all' },
      subjects: { actions: ['read'], scope: 'all' },
      attendance_hifz: { actions: [], scope: 'none' },
      scores: { actions: [], scope: 'none' },
      evaluations: { actions: [], scope: 'none' },
      finance: { actions: [], scope: 'none' },
      library: { actions: ['create', 'read', 'update'], scope: 'all' },
      reports: { actions: ['read'], scope: 'own' },
    },
  },
  PARENT: {
    id: 'PARENT',
    userRole: 'guardian',
    labelOr: 'Maatii / Guddistuu',
    labelEn: 'Parent / Guardian',
    labelAr: 'ولي الأمر',
    subtitleEn: 'Linked child Hifz progress, attendance, exam results & fee statements.',
    descriptionOr: [
      'Hordoffii Ilmaan Isaanii: Sadarkaa Hifzii fi Sabaq ijoollee isaanii yeroo hunda ilaaluu.',
      'Argama fi Qabxii: Argama guyyaa fi bu’aa qormaataa ijoollee isaaniitti hidhaman ilaaluu.',
      'Kaffaltii fi Beeksisa: Haala kaffaltii ji’aa fi ergaawwan Markazaa irraa dhufan hordofuu.',
    ],
    defaultRoute: '/guardian/portal',
    permissions: {
      dashboard: { actions: [], scope: 'none' },
      branches: { actions: ['read'], scope: 'all' },
      students: { actions: ['read'], scope: 'own' },
      teachers: { actions: ['read'], scope: 'all' },
      subjects: { actions: ['read'], scope: 'own' },
      attendance_hifz: { actions: ['read'], scope: 'own' },
      scores: { actions: ['read'], scope: 'own' },
      evaluations: { actions: [], scope: 'none' },
      finance: { actions: ['read'], scope: 'own' },
      library: { actions: ['read'], scope: 'own' },
      reports: { actions: [], scope: 'none' },
    },
  },
  STUDENT: {
    id: 'STUDENT',
    userRole: 'student',
    labelOr: 'Barataa (Student)',
    labelEn: 'Student',
    labelAr: 'الطالب',
    subtitleEn: 'Online/offline exams, released results & course learning materials.',
    descriptionOr: [
      'Qormaata Fudhachuu: Qormaata online fi offline kutaa isaatti kenname seenee hojjechuu.',
      'Bu’aa fi Transcript: Qabxii qormaataa mirkanaa’e fi ragaa barnootaa ofii ilaaluu.',
      'Kitaabota fi Barnoota: Meeshaalee barnootaa (PDF/PPT/Book) fi sagantaa barnootaa buufachuu.',
    ],
    defaultRoute: '/student/portal',
    permissions: {
      dashboard: { actions: [], scope: 'none' },
      branches: { actions: [], scope: 'none' },
      students: { actions: ['read'], scope: 'own' },
      teachers: { actions: ['read'], scope: 'all' },
      subjects: { actions: ['read'], scope: 'own' },
      attendance_hifz: { actions: ['read'], scope: 'own' },
      scores: { actions: ['read'], scope: 'own' },
      evaluations: { actions: [], scope: 'none' },
      finance: { actions: ['read'], scope: 'own' },
      library: { actions: ['read'], scope: 'own' },
      reports: { actions: [], scope: 'none' },
    },
  },
};

export const ORDERED_ROLE_IDS: RoleId[] = [
  'ADMIN',
  'TEACHER',
  'REGISTRAR',
  'EXAMINER',
  'FINANCE',
  'LIBRARIAN',
  'PARENT',
  'STUDENT',
];

export function mapUserRoleToRoleId(role: UserRole): RoleId {
  switch (role) {
    case 'super_admin':
    case 'director':
    case 'auditor':
      return 'ADMIN';
    case 'muallim':
      return 'TEACHER';
    case 'registrar':
      return 'REGISTRAR';
    case 'examiner':
    case 'support_operator':
      return 'EXAMINER';
    case 'accountant':
    case 'sponsorship_officer':
      return 'FINANCE';
    case 'librarian':
      return 'LIBRARIAN';
    case 'student':
      return 'STUDENT';
    case 'guardian':
    default:
      return 'PARENT';
  }
}

export function mapRoleIdToUserRole(roleId: RoleId): UserRole {
  return ROLES_CONFIG[roleId].userRole;
}

function normalizeRoleInput(role: UserRole | RoleId): RoleConfig {
  if (role in ROLES_CONFIG) {
    return ROLES_CONFIG[role as RoleId];
  }
  return ROLES_CONFIG[mapUserRoleToRoleId(role as UserRole)];
}

export function getModuleScope(role: UserRole | RoleId, moduleId: ModuleId): Scope {
  return normalizeRoleInput(role).permissions[moduleId]?.scope || 'none';
}

export function hasModulePermission(
  role: UserRole | RoleId,
  moduleId: ModuleId,
  action: Action
): boolean {
  if (role === 'auditor' && action !== 'read') return false;
  const perm = normalizeRoleInput(role).permissions[moduleId];
  if (!perm || perm.scope === 'none') return false;
  return perm.actions.includes(action);
}

export function getDefaultLandingForRole(role: UserRole): {
  hub: NavSectionId;
  subTab?: string;
} {
  if (role === 'support_operator') {
    return { hub: 'examinations', subTab: 'monitor' };
  }
  if (role === 'sponsorship_officer') {
    return { hub: 'finance_care', subTab: 'sponsorship' };
  }
  const roleId = mapUserRoleToRoleId(role);
  const route = ROLES_CONFIG[roleId].defaultRoute;
  switch (route) {
    case '/dashboard':
      return { hub: 'dashboard' };
    case '/academics/hifz':
      return { hub: 'academics', subTab: 'hifz' };
    case '/academics/students':
      return { hub: 'academics', subTab: 'students' };
    case '/examinations/banks':
      return { hub: 'examinations', subTab: 'banks' };
    case '/finance/invoices':
      return { hub: 'finance_care', subTab: 'finance' };
    case '/library':
      return { hub: 'management_hub', subTab: 'library' };
    case '/student/portal':
      return { hub: 'examinations', subTab: 'player' };
    case '/guardian/portal':
    default:
      return { hub: 'guardian_portal' };
  }
}
