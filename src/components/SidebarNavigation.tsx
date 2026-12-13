import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookMarked,
  BookOpen,
  Building2,
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Coins,
  Globe,
  HandHeart,
  HelpCircle,
  LayoutDashboard,
  Lock,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import { t } from '../shared/i18n.ts';
import {
  filterMenuTreeForRole,
  formatMenuGroupLabel,
  formatSubMenuDescription,
  formatSubMenuLabel,
  type PrimaryMenuGroupSpec,
  type SubMenuItemSpec,
} from '../shared/navigationSchema.ts';
import type { MarkazLanguage, UserRole } from '../shared/types.ts';

const SUBMENU_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  dash_overview: LayoutDashboard,
  ai_early_warning: Sparkles,
  spn_buusii_ledger: HandHeart,
  fin_student_fees_ledger: Coins,
  acad_halaqah: BookOpen,
  acad_hifz: BookMarked,
  att_daily: CalendarCheck,
  exam_report_cards: ClipboardCheck,
  exam_online: ClipboardCheck,
  ai_exam_copilot: Sparkles,
  stu_registration: UserPlus,
  spn_dashboard: HandHeart,
  stu_list: Users,
  stu_applications: UserPlus,
  staff_dir: Users,
  fin_payments: Coins,
  spn_donations: HandHeart,
  int_webhooks_messaging: Webhook,
  rep_pdf_center: BarChart3,
  lib_inv: BookMarked,
  cert_qr_verify: Award,
  por_parent_dash: Users,
  web_home: Globe,
  sys_tenants_plugins: Building2,
  sys_privacy_2fa: ShieldCheck,
  sys_settings: Settings,
  sys_import_export: Settings,
};

interface SubMenuTooltipState {
  subId: string;
  groupLabel: string;
  title: string;
  description: string;
  top: number;
  left: number;
  isRtl: boolean;
}

const FloatingSubmenuTooltip: React.FC<{ tooltip: SubMenuTooltipState }> = ({ tooltip }) => (
  <div
    role="tooltip"
    style={{ top: `${tooltip.top}px`, left: `${tooltip.left}px` }}
    dir={tooltip.isRtl ? 'rtl' : 'ltr'}
    className="pointer-events-none fixed z-[75] w-68 rounded-xl border border-amber-400/55 bg-[#07111F] p-3.5 shadow-2xl ring-1 ring-black/30 transition-opacity duration-150"
  >
    <div className="flex items-start gap-2">
      <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-amber-400/20 text-amber-300">
        <HelpCircle className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
          {tooltip.groupLabel}
        </p>
        <p className="mt-0.5 text-xs font-bold text-amber-200 leading-snug">{tooltip.title}</p>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-200">{tooltip.description}</p>
      </div>
    </div>
  </div>
);

export const SidebarNavigation: React.FC<{
  lang: MarkazLanguage;
  role: UserRole;
  activeMenuId: string;
  activeSubMenuId: string;
  mobileDrawer?: boolean;
  navigationLocked?: boolean;
  onSelectMenuItem: (group: PrimaryMenuGroupSpec, subItem: SubMenuItemSpec) => void;
  onCloseMobile?: () => void;
}> = ({
  lang,
  role,
  activeMenuId,
  activeSubMenuId,
  mobileDrawer = false,
  navigationLocked = false,
  onSelectMenuItem,
  onCloseMobile,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [tooltip, setTooltip] = useState<SubMenuTooltipState | null>(null);

  useEffect(() => {
    if (activeMenuId) {
      setCollapsedGroups((prev) =>
        prev[activeMenuId] ? { ...prev, [activeMenuId]: false } : prev
      );
    }
  }, [activeMenuId]);

  useEffect(() => {
    setTooltip(null);
  }, [activeMenuId, activeSubMenuId, searchQuery]);

  const filteredGroups = useMemo(
    () => filterMenuTreeForRole(role, searchQuery),
    [role, searchQuery]
  );

  const isSearching = searchQuery.trim().length > 0;

  const openTooltipForElement = (
    el: HTMLElement,
    group: PrimaryMenuGroupSpec,
    sub: SubMenuItemSpec
  ) => {
    if (typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    const cardWidth = 256;
    const isRtl = lang === 'ar';
    const isNarrow = mobileDrawer || window.innerWidth < 1024;

    let left = isRtl ? rect.left - cardWidth - 10 : rect.right + 12;
    let top = rect.top - 10;

    if (isNarrow || left + cardWidth > window.innerWidth - 12 || left < 12) {
      left = Math.max(12, Math.min(rect.right - cardWidth, window.innerWidth - cardWidth - 12));
      top = rect.bottom + 8;
      if (top + 110 > window.innerHeight - 12) {
        top = Math.max(12, rect.top - 104);
      }
    } else {
      top = Math.max(12, Math.min(top, window.innerHeight - 120));
    }

    setTooltip({
      subId: sub.id,
      groupLabel: formatMenuGroupLabel(group, lang),
      title: formatSubMenuLabel(sub, lang),
      description: formatSubMenuDescription(group, sub, lang),
      top,
      left,
      isRtl,
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Compact Quick Filter */}
      <div className={mobileDrawer ? 'px-4 pt-2.5 pb-1.5' : 'px-3 pt-2.5 pb-1.5'}>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t(lang, 'filterMenusPlaceholder')}
            aria-label={t(lang, 'filterMenusPlaceholder')}
            className="w-full rounded-lg border border-white/12 bg-white/8 py-1.5 pr-7 pl-8 text-xs text-white placeholder-slate-400 outline-none transition focus:border-amber-400/70 focus:bg-white/12"
          />
          {isSearching && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={t(lang, 'close')}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Minimized 5-Category Sidebar Matching HTML Portal */}
      <nav
        aria-label="Primary Institutional Menu"
        onScroll={() => {
          if (tooltip) setTooltip(null);
        }}
        className={`flex-1 space-y-3.5 overflow-y-auto ${mobileDrawer ? 'px-4 py-2.5' : 'px-3 py-2.5'}`}
      >
        {filteredGroups.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-4 text-center text-xs text-slate-300">
            {t(lang, 'noRecords')}
          </div>
        ) : (
          filteredGroups.map((group) => {
            const isActiveGroup = activeMenuId === group.id;
            const isExpanded = isSearching || !collapsedGroups[group.id];
            const primaryLabel = formatMenuGroupLabel(group, lang);

            return (
              <div key={group.id} className="space-y-0.5">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => {
                    if (isSearching) return;
                    setCollapsedGroups((prev) => ({
                      ...prev,
                      [group.id]: !prev[group.id],
                    }));
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-start text-[10px] font-bold uppercase tracking-wider text-amber-400/90 transition hover:bg-white/5 hover:text-amber-300"
                >
                  <span className="truncate">{primaryLabel}</span>
                  {isExpanded ? (
                    <ChevronDown className="h-3 w-3 shrink-0 opacity-75" />
                  ) : (
                    <ChevronRight className="h-3 w-3 shrink-0 opacity-75" />
                  )}
                </button>

                {isExpanded && (
                  <div className="space-y-0.5">
                    {group.submenus.map((sub) => {
                      const isSubActive = activeSubMenuId === sub.id && isActiveGroup;
                      const isLockedOut = navigationLocked && !isSubActive;
                      const subLabel = formatSubMenuLabel(sub, lang);
                      const subDesc = formatSubMenuDescription(group, sub, lang);
                      const ItemIcon = SUBMENU_ICONS[sub.id] || LayoutDashboard;

                      return (
                        <div
                          key={sub.id}
                          className={`group/sub flex items-center gap-1 rounded-xl transition ${
                            isSubActive
                              ? 'bg-amber-400 text-[#0B192C] shadow-xs'
                              : isLockedOut
                                ? 'opacity-55'
                                : 'hover:bg-white/10'
                          }`}
                        >
                          <button
                            type="button"
                            aria-disabled={isLockedOut}
                            onClick={() => {
                              setTooltip(null);
                              onSelectMenuItem(group, sub);
                              if (!isLockedOut && mobileDrawer && onCloseMobile) {
                                onCloseMobile();
                              }
                            }}
                            className={`flex min-w-0 flex-1 items-center gap-2.5 px-2.5 text-start transition ${
                              mobileDrawer
                                ? 'min-h-[42px] py-2 text-[13px]'
                                : 'min-h-[34px] py-1.5 text-xs'
                            } ${
                              isSubActive
                                ? 'font-bold text-[#0B192C]'
                                : isLockedOut
                                  ? 'cursor-not-allowed font-medium text-slate-400'
                                  : 'font-semibold text-slate-300 group-hover/sub:text-white'
                            }`}
                          >
                            <ItemIcon
                              className={`h-4 w-4 shrink-0 ${
                                isSubActive ? 'text-[#0B192C]' : 'text-amber-400'
                              }`}
                            />
                            <span className="flex-1 truncate">{subLabel}</span>
                            {isLockedOut && (
                              <Lock className="h-3 w-3 shrink-0 text-amber-400/75" />
                            )}
                          </button>

                          <button
                            type="button"
                            aria-label={`${subLabel}: ${subDesc}`}
                            onMouseEnter={(e) => openTooltipForElement(e.currentTarget, group, sub)}
                            onMouseLeave={() => setTooltip((prev) => (prev?.subId === sub.id ? null : prev))}
                            onFocus={(e) => openTooltipForElement(e.currentTarget, group, sub)}
                            onBlur={() => setTooltip((prev) => (prev?.subId === sub.id ? null : prev))}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (tooltip?.subId === sub.id) {
                                setTooltip(null);
                              } else {
                                openTooltipForElement(e.currentTarget, group, sub);
                              }
                            }}
                            className={`mr-1 flex shrink-0 items-center justify-center rounded-md transition focus:outline-none ${
                              isSubActive
                                ? 'text-[#0B192C] hover:bg-[#0B192C]/10'
                                : 'text-slate-400 hover:bg-white/15 hover:text-amber-300 focus:bg-white/15 focus:text-amber-300'
                            } ${
                              mobileDrawer
                                ? 'h-8 w-8 opacity-85'
                                : 'h-6 w-6 opacity-55 group-hover/sub:opacity-100 focus:opacity-100'
                            }`}
                          >
                            <HelpCircle className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </nav>

      {/* Viewport-Safe Floating Submenu Purpose Tooltip */}
      {tooltip && <FloatingSubmenuTooltip tooltip={tooltip} />}
    </div>
  );
};
