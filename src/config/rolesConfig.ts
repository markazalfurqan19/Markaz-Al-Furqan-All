import type { UserRole as AppUserRole } from '../shared/types.ts';

export type SaaSRole = 'super_admin' | 'mudir' | 'accountant' | 'ustaz' | 'parent';
export type UserRole = SaaSRole;

export type AnyPlatformRole = SaaSRole | AppUserRole;

export interface RoleSecurityPolicy {
  label: string;
  requires2FA: boolean;
  defaultRoute: string;
  assuranceLevel: 'aal1' | 'aal2';
  description: string;
}

export const ROLE_SECURITY_POLICIES: Record<AnyPlatformRole, RoleSecurityPolicy> = {
  super_admin: {
    label: 'Super Admin',
    requires2FA: true,
    defaultRoute: 'dashboard',
    assuranceLevel: 'aal2',
    description: 'Platform tenant control, security policies, 2FA & GDPR governance.',
  },
  mudir: {
    label: 'Mudir / Principal',
    requires2FA: false,
    defaultRoute: 'dashboard',
    assuranceLevel: 'aal1',
    description: 'Institutional oversight, analytics, Halaqahs & staff management.',
  },
  director: {
    label: 'Mudir / Director',
    requires2FA: false,
    defaultRoute: 'dashboard',
    assuranceLevel: 'aal1',
    description: 'Institutional oversight, analytics, Halaqahs & staff management.',
  },
  registrar: {
    label: 'Registrar',
    requires2FA: false,
    defaultRoute: 'academics/students',
    assuranceLevel: 'aal1',
    description: 'Admissions, Damee enrollment, ID cards & roster management.',
  },
  examiner: {
    label: 'Examiner',
    requires2FA: true,
    defaultRoute: 'examinations/banks',
    assuranceLevel: 'aal2',
    description: 'Proctored exam blueprints, AI question bank & grade release.',
  },
  accountant: {
    label: 'Registrar & Accountant',
    requires2FA: true,
    defaultRoute: 'finance',
    assuranceLevel: 'aal2',
    description: 'Multi-gateway tuition settlement, Buusii ledger & financial audit.',
  },
  sponsorship_officer: {
    label: 'Sponsorship Officer',
    requires2FA: false,
    defaultRoute: 'finance/sponsorship',
    assuranceLevel: 'aal1',
    description: 'Buusii Miseensaa supporters, orphan sponsorship & endowment pledges.',
  },
  librarian: {
    label: 'Librarian',
    requires2FA: false,
    defaultRoute: 'library',
    assuranceLevel: 'aal1',
    description: 'Mushaf & Kitaab inventory, loans & campus asset custodian.',
  },
  ustaz: {
    label: "Mu'allim / Ustaz",
    requires2FA: false,
    defaultRoute: 'hifz',
    assuranceLevel: 'aal1',
    description: 'Halaqah attendance, Sabaq/Sabqi Hifz logging & parent messaging.',
  },
  muallim: {
    label: "Mu'allim / Ustaz",
    requires2FA: false,
    defaultRoute: 'hifz',
    assuranceLevel: 'aal1',
    description: 'Halaqah attendance, Sabaq/Sabqi Hifz logging & parent messaging.',
  },
  parent: {
    label: 'Guardian / Student App',
    requires2FA: false,
    defaultRoute: 'guardian',
    assuranceLevel: 'aal1',
    description: 'Two-way guardian engagement, excusals, PTC slots, QR gate & progress.',
  },
  guardian: {
    label: 'Guardian / Parent',
    requires2FA: false,
    defaultRoute: 'guardian',
    assuranceLevel: 'aal1',
    description: 'Two-way guardian engagement, excusals, PTC slots, QR gate & progress.',
  },
  student: {
    label: 'Student',
    requires2FA: false,
    defaultRoute: 'student/portal',
    assuranceLevel: 'aal1',
    description: 'Proctored online exams, Hifz progress & study resources.',
  },
  auditor: {
    label: 'Auditor',
    requires2FA: false,
    defaultRoute: 'dashboard',
    assuranceLevel: 'aal1',
    description: 'Read-only institutional compliance & immutable audit inspection.',
  },
  support_operator: {
    label: 'Support Operator',
    requires2FA: false,
    defaultRoute: 'examinations/monitor',
    assuranceLevel: 'aal1',
    description: 'Live exam session monitoring & operational diagnostics.',
  },
};

export const SIDEBAR_GROUPS = [
  { id: 'menu_overview', key: 'overview', title: '1. OVERVIEW & AI INSIGHTS' },
  { id: 'menu_academics', key: 'academics', title: '2. ACADEMICS & HIFZ' },
  { id: 'menu_people', key: 'people', title: '3. PEOPLE & ENGAGEMENT' },
  { id: 'menu_finance_pdf', key: 'admin_finance', title: '4. FINANCE & INTEGRATIONS' },
  { id: 'menu_system', key: 'system', title: '5. MULTI-TENANCY & PRIVACY' },
] as const;

export function toSaasRole(role: AnyPlatformRole): SaaSRole {
  switch (role) {
    case 'super_admin':
      return 'super_admin';
    case 'director':
    case 'mudir':
    case 'auditor':
      return 'mudir';
    case 'accountant':
    case 'sponsorship_officer':
      return 'accountant';
    case 'muallim':
    case 'ustaz':
    case 'examiner':
    case 'registrar':
    case 'librarian':
    case 'support_operator':
      return 'ustaz';
    case 'guardian':
    case 'parent':
    case 'student':
    default:
      return 'parent';
  }
}

export function requiresTwoFactorForRole(role: AnyPlatformRole): boolean {
  return ROLE_SECURITY_POLICIES[role]?.requires2FA ?? false;
}

export * from '../shared/rolesConfig.ts';
