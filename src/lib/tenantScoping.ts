import { gregorianToEthiopian } from '../shared/ethiopianCalendar.ts';
import { formatHijriSupplemental, todayISOEthiopia } from '../shared/quranData.ts';
import type { MarkazLanguage } from '../shared/types.ts';

export type SupportedCurrency = 'ETB' | 'USD' | 'GBP' | 'SAR' | 'AED';
export type CalendarEngineType = 'Ethiopian + Hijri' | 'Gregorian + Hijri';

export interface TenantConfig {
  tenantId: string;
  slug: string; // e.g. "d01-masjiid-annuur" -> d01-masjiid-annuur.ilmcore.cloud
  name: string;
  nameOm?: string;
  nameAr?: string;
  idPrefix: string; // e.g. "D01" .. "D06"
  deliveryMode?: 'In person' | 'Online';
  currency: SupportedCurrency;
  calendarEngine: CalendarEngineType;
  primaryColor: string;
  paymentGateways: string[];
  location?: string;
  contactPhone?: string;
  contactEmail?: string;
  isPrimaryRootTenant?: boolean;
}

export const CURRENCY_METADATA: Record<
  SupportedCurrency,
  { symbol: string; decimals: number; locale: string; label: string }
> = {
  ETB: { symbol: 'ETB ', decimals: 0, locale: 'en-ET', label: 'Ethiopian Birr (ETB)' },
  USD: { symbol: '$', decimals: 2, locale: 'en-US', label: 'US Dollar (USD)' },
  GBP: { symbol: '£', decimals: 2, locale: 'en-GB', label: 'British Pound (GBP)' },
  SAR: { symbol: 'SAR ', decimals: 2, locale: 'ar-SA', label: 'Saudi Riyal (SAR)' },
  AED: { symbol: 'AED ', decimals: 2, locale: 'en-AE', label: 'UAE Dirham (AED)' },
};

export const SUPPORTED_CURRENCIES: SupportedCurrency[] = ['ETB', 'USD', 'GBP', 'SAR', 'AED'];
export const SUPPORTED_CALENDAR_ENGINES: CalendarEngineType[] = [
  'Ethiopian + Hijri',
  'Gregorian + Hijri',
];

export const DEFAULT_SAAS_TENANTS: TenantConfig[] = [
  {
    tenantId: 'd01',
    slug: 'd01-masjiid-annuur',
    name: 'D01. Damee Masjiid-Annuur (In person)',
    nameOm: 'D01. Damee Masjiid-Annuur (In person)',
    nameAr: 'D01. فرع مسجد النور (حضوري)',
    idPrefix: 'D01',
    deliveryMode: 'In person',
    currency: 'ETB',
    calendarEngine: 'Ethiopian + Hijri',
    primaryColor: '#0B192C',
    paymentGateways: ['Chapa', 'Telebirr', 'CBE / Bank Transfer'],
    location: 'Chiro · Masjiid-Annuur, West Hararghe, Ethiopia',
    contactPhone: '+251935097339',
    contactEmail: 'markazalfurqan19@gmail.com',
    isPrimaryRootTenant: true,
  },
  {
    tenantId: 'd02',
    slug: 'd02-tadriisul-quraan',
    name: "D02. Damee Tadriisul-Qur'aan (In person)",
    nameOm: "D02. Damee Tadriisul-Qur'aan (In person)",
    nameAr: 'D02. فرع تدريس القرآن (حضوري)',
    idPrefix: 'D02',
    deliveryMode: 'In person',
    currency: 'ETB',
    calendarEngine: 'Ethiopian + Hijri',
    primaryColor: '#0B192C',
    paymentGateways: ['Chapa', 'Telebirr', 'CBE / Bank Transfer'],
    location: "Chiro · Tadriisul-Qur'aan, West Hararghe, Ethiopia",
    contactPhone: '+251935097339',
    contactEmail: 'markazalfurqan19@gmail.com',
    isPrimaryRootTenant: false,
  },
  {
    tenantId: 'd03',
    slug: 'd03-masjiidul-hayaat',
    name: 'D03. Damee Masjiidul-Hayaat (In person)',
    nameOm: 'D03. Damee Masjiidul-Hayaat (In person)',
    nameAr: 'D03. فرع مسجد الحياة (حضوري)',
    idPrefix: 'D03',
    deliveryMode: 'In person',
    currency: 'ETB',
    calendarEngine: 'Ethiopian + Hijri',
    primaryColor: '#0B192C',
    paymentGateways: ['Chapa', 'Telebirr', 'CBE / Bank Transfer'],
    location: 'Chiro · Masjiidul-Hayaat, West Hararghe, Ethiopia',
    contactPhone: '+251935097339',
    contactEmail: 'markazalfurqan19@gmail.com',
    isPrimaryRootTenant: false,
  },
  {
    tenantId: 'd04',
    slug: 'd04-masjiid-assalaam',
    name: 'D04. Damee Masjiid-Assalaam (In person)',
    nameOm: 'D04. Damee Masjiid-Assalaam (In person)',
    nameAr: 'D04. فرع مسجد السلام (حضوري)',
    idPrefix: 'D04',
    deliveryMode: 'In person',
    currency: 'ETB',
    calendarEngine: 'Ethiopian + Hijri',
    primaryColor: '#0B192C',
    paymentGateways: ['Chapa', 'Telebirr', 'CBE / Bank Transfer'],
    location: 'Chiro · Masjiid-Assalaam, West Hararghe, Ethiopia',
    contactPhone: '+251935097339',
    contactEmail: 'markazalfurqan19@gmail.com',
    isPrimaryRootTenant: false,
  },
  {
    tenantId: 'd05',
    slug: 'd05-alfurqaan-academy',
    name: 'D05. Damee Al-Furqaan Academy (Online)',
    nameOm: 'D05. Damee Al-Furqaan Academy (Online)',
    nameAr: 'D05. فرع أكاديمية الفرقان (عن بُعد)',
    idPrefix: 'D05',
    deliveryMode: 'Online',
    currency: 'ETB',
    calendarEngine: 'Ethiopian + Hijri',
    primaryColor: '#0B192C',
    paymentGateways: ['Chapa', 'Telebirr', 'Stripe / Bank Transfer'],
    location: 'Online · Al-Furqaan Digital Academy',
    contactPhone: '+251935097339',
    contactEmail: 'markazalfurqan19@gmail.com',
    isPrimaryRootTenant: false,
  },
  {
    tenantId: 'd06',
    slug: 'd06-alfurqaan-halaqaa',
    name: 'D06. Damee Al-Furqaan Halaqaa (Online)',
    nameOm: 'D06. Damee Al-Furqaan Halaqaa (Online)',
    nameAr: 'D06. فرع حلقات الفرقان (عن بُعد)',
    idPrefix: 'D06',
    deliveryMode: 'Online',
    currency: 'ETB',
    calendarEngine: 'Ethiopian + Hijri',
    primaryColor: '#0B192C',
    paymentGateways: ['Chapa', 'Telebirr', 'Stripe / Bank Transfer'],
    location: 'Online · Al-Furqaan Remote Halaqaa',
    contactPhone: '+251935097339',
    contactEmail: 'markazalfurqan19@gmail.com',
    isPrimaryRootTenant: false,
  },
];

export function tenantCollectionPath(tenantId: string, collection: string): string {
  if (!tenantId || !tenantId.trim()) {
    throw new Error('SecurityViolation: tenantId is required for scoped access.');
  }
  const clean = collection.replace(/^\/+|\/+$/g, '');
  if (!clean) {
    throw new Error('SecurityViolation: collection path is required for scoped access.');
  }
  return `tenants/${tenantId.trim()}/${clean}`;
}

export function formatTenantStudentId(prefix: string, seq: number, year = 2026): string {
  const safe = (prefix || 'ILM').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `${safe}-${year}-${String(Math.max(1, Math.floor(seq))).padStart(4, '0')}`;
}

export function formatTenantReceiptId(prefix: string, seq: number): string {
  const safe = (prefix || 'ILM').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `${safe}-RCP-${String(Math.max(1, Math.floor(seq))).padStart(4, '0')}`;
}

export function formatTenantCurrency(
  amount: number,
  currency: SupportedCurrency = 'ETB'
): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const meta = CURRENCY_METADATA[currency] || CURRENCY_METADATA.USD;
  return `${meta.symbol}${safeAmount.toLocaleString(meta.locale, {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  })}`;
}

export function formatDualCalendarDate(
  isoDate?: string,
  engine: CalendarEngineType = 'Ethiopian + Hijri',
  lang: MarkazLanguage = 'en'
): {
  primaryLabel: string;
  hijriLabel: string;
  combined: string;
} {
  const safeIso = isoDate && /^\d{4}-\d{2}-\d{2}/.test(isoDate) ? isoDate.slice(0, 10) : todayISOEthiopia();
  const hijriLabel = formatHijriSupplemental(safeIso, lang) || '1448 AH';
  if (engine === 'Ethiopian + Hijri') {
    const eth = gregorianToEthiopian(safeIso);
    const primaryLabel = `${eth.day} ${eth.month} ${eth.year} E.C.`;
    return {
      primaryLabel,
      hijriLabel,
      combined: `${primaryLabel} · ${hijriLabel}`,
    };
  }
  const parsed = new Date(`${safeIso}T00:00:00Z`);
  const primaryLabel = Number.isNaN(parsed.getTime())
    ? safeIso
    : parsed.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      });
  return {
    primaryLabel,
    hijriLabel,
    combined: `${primaryLabel} · ${hijriLabel}`,
  };
}

export const ACTIVE_TENANT_STORAGE_KEY = 'ilmcore_active_tenant_id';

export function resolveTenantByIdOrSlug(
  idOrSlug?: string | null,
  tenants: TenantConfig[] = DEFAULT_SAAS_TENANTS
): TenantConfig {
  const q = (idOrSlug || '').trim().toLowerCase();
  if (q) {
    const found = tenants.find(
      (item) =>
        item.tenantId.toLowerCase() === q ||
        item.slug.toLowerCase() === q ||
        item.idPrefix.toLowerCase() === q
    );
    if (found) return found;
  }
  return tenants.find((item) => item.isPrimaryRootTenant) || tenants[0] || DEFAULT_SAAS_TENANTS[0];
}
