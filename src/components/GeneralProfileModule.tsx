import React, { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc } from 'firebase/firestore';
import {
  BookOpen,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  MapPin,
  Megaphone,
  MessageCircle,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Share2,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import {
  compressImageToDataUrl,
  DEFAULT_GENERAL_PROFILE,
  logAuditEvent,
  readSmallFileAsDataUrl,
  updateGeneralProfile,
} from '../lib/markazDb.ts';
import { t } from '../shared/i18n.ts';
import type { NavFocusState } from '../shared/navigationSchema.ts';
import { todayISOEthiopia } from '../shared/quranData.ts';
import type {
  CourseMaterial,
  CourseMaterialType,
  GeneralProfileData,
  MarkazLanguage,
  PortalAnnouncement,
  PortalBranch,
  PortalPhoto,
  PortalProgram,
  PortalSocialLink,
  PortalTeacherSchedule,
  UserProfile,
} from '../shared/types.ts';
import { MarkazCrest, PrintSchoolFooter, PrintSchoolHeader } from './PwaControls.tsx';

function formatMaterialBadge(type: CourseMaterialType): string {
  if (type === 'ppt') return 'PPT';
  if (type === 'word') return 'WORD';
  if (type === 'pdf') return 'PDF';
  return 'BOOK';
}

/* ============================================================================
 * SHARED PUBLIC & STAFF SHOWCASE COMPONENT
 * Renders Announcements, Social Links, Photos, Delivery Modes, Programs,
 * Branches, Teachers, and Course Materials (PPT, Word, PDF, Book).
 * ========================================================================== */
export const AlFurqaanGeneralProfileShowcase: React.FC<{
  lang: MarkazLanguage;
  profile: GeneralProfileData;
  photos: PortalPhoto[];
  materials: CourseMaterial[];
  canDeleteItems?: boolean;
  onDeletePhoto?: (photo: PortalPhoto) => Promise<void>;
  onDeleteMaterial?: (mat: CourseMaterial) => Promise<void>;
  navFocus?: NavFocusState | null;
}> = ({
  lang,
  profile,
  photos,
  materials,
  canDeleteItems = false,
  onDeletePhoto,
  onDeleteMaterial,
  navFocus,
}) => {
  const [materialFilter, setMaterialFilter] = useState<'all' | CourseMaterialType>('all');
  const [materialSearch, setMaterialSearch] = useState('');
  const [teacherSearch, setTeacherSearch] = useState('');
  const [lightboxPhoto, setLightboxPhoto] = useState<PortalPhoto | null>(null);

  useEffect(() => {
    if (!navFocus) return;
    if (navFocus.subMode === 'materials_pdf') {
      setMaterialFilter('pdf');
    } else if (navFocus.subMode === 'materials_all') {
      setMaterialFilter('all');
    }
  }, [navFocus]);

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    if (!q) return profile.teachers;
    return profile.teachers.filter(
      (tch) =>
        tch.teacherName.toLowerCase().includes(q) ||
        tch.subjectAndSchedule.toLowerCase().includes(q)
    );
  }, [profile.teachers, teacherSearch]);

  const academyTeachers = useMemo(
    () => filteredTeachers.filter((tch) => tch.group === 'academy'),
    [filteredTeachers]
  );
  const halaqahTeachers = useMemo(
    () => filteredTeachers.filter((tch) => tch.group === 'halaqah'),
    [filteredTeachers]
  );

  const filteredMaterials = useMemo(() => {
    const q = materialSearch.trim().toLowerCase();
    return materials
      .filter((m) => {
        if (materialFilter !== 'all' && m.materialType !== materialFilter) return false;
        if (!q) return true;
        return (
          m.title.toLowerCase().includes(q) ||
          m.courseName.toLowerCase().includes(q) ||
          m.teacherName.toLowerCase().includes(q) ||
          m.programCategory.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [materials, materialFilter, materialSearch]);

  const sortedAnnouncements = useMemo(
    () =>
      [...profile.announcements].sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.publishedAt.localeCompare(a.publishedAt);
      }),
    [profile.announcements]
  );

  return (
    <div className="space-y-6">
      {/* Top Information Hero & Written Announcements */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#D6E3DA] bg-white p-6 lg:col-span-7 space-y-4">
          <div className="flex items-start gap-3.5 border-b border-[#EAF3ED] pb-4">
            <MarkazCrest size={52} />
            <div className="min-w-0">
              <p className="font-arabic text-base font-bold text-[#145A32]" dir="rtl">
                {profile.headlineAr}
              </p>
              <h2 className="font-display text-lg font-extrabold text-[#0B3D2E] sm:text-xl [text-wrap:balance]">
                {lang === 'en' ? profile.headlineEn : profile.headlineOm}
              </h2>
              <p className="mt-1 text-xs text-[#4A6355]">
                {profile.primaryContactPhone} · {profile.primaryHandle}
              </p>
            </div>
          </div>

          <p className="text-sm leading-relaxed text-[#243D2F] whitespace-pre-line">
            {profile.overviewMessage}
          </p>

          {/* Written Announcements (Ergaalee Barreeffamaa) */}
          <div className="space-y-2.5 pt-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0B3D2E]">
              <Megaphone className="h-4 w-4 text-[#C49A45]" />
              <span>{t(lang, 'announcementsTitle')}</span>
            </div>
            {sortedAnnouncements.length === 0 ? (
              <p className="text-xs text-[#4A6355]">{t(lang, 'noRecords')}</p>
            ) : (
              sortedAnnouncements.map((ann) => (
                <article
                  key={ann.id}
                  className={`rounded-xl border p-3.5 text-xs ${
                    ann.pinned
                      ? 'border-[#C49A45]/70 bg-[#FBF8EE]'
                      : 'border-[#D6E3DA] bg-[#F9FBF9]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-[#0B3D2E]">{ann.title}</h4>
                    <span className="font-mono-tabular text-[11px] text-[#4A6355]">
                      {ann.pinned ? 'Pinned · ' : ''}
                      {ann.publishedAt}
                    </span>
                  </div>
                  <p className="mt-1.5 leading-relaxed text-[#243D2F] whitespace-pre-line">
                    {ann.body}
                  </p>
                </article>
              ))
            )}
          </div>
        </div>

        {/* Social Media & Direct Contact Card */}
        <aside className="rounded-2xl border border-[#D6E3DA] bg-white p-6 lg:col-span-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#EAF3ED] pb-3">
            <Share2 className="h-4 w-4 text-[#145A32]" />
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'socialLinksTitle')}
            </h3>
          </div>

          <div className="space-y-2.5">
            {profile.socialLinks.map((soc) => (
              <a
                key={soc.id}
                href={soc.url}
                target={soc.url.startsWith('http') ? '_blank' : undefined}
                rel={soc.url.startsWith('http') ? 'noopener noreferrer' : undefined}
                className="flex items-center justify-between gap-3 rounded-xl border border-[#D6E3DA] bg-[#F9FBF9] px-3.5 py-2.5 text-xs transition hover:border-[#145A32] hover:bg-[#EAF3ED]/50"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {soc.platform === 'phone' ? (
                    <Phone className="h-4 w-4 shrink-0 text-[#145A32]" />
                  ) : soc.platform === 'whatsapp' || soc.platform === 'telegram' ? (
                    <MessageCircle className="h-4 w-4 shrink-0 text-[#145A32]" />
                  ) : (
                    <Globe className="h-4 w-4 shrink-0 text-[#C49A45]" />
                  )}
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#0B3D2E]">{soc.label}</p>
                    <p className="truncate font-mono-tabular text-[11px] text-[#4A6355]" dir="ltr">
                      {soc.handleOrNumber}
                    </p>
                  </div>
                </div>
                <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#145A32]" />
              </a>
            ))}
          </div>
        </aside>
      </section>

      {/* Delivery Modes, Programs & Branches Grid */}
      <section className="grid gap-6 lg:grid-cols-12">
        {/* Study Programs (1. Qur’aanaa Ijaan, 2. Hifziidhaan, 3. Barnoota Shari’aa A–G) */}
        <div className="rounded-2xl border border-[#D6E3DA] bg-white p-6 lg:col-span-7 space-y-5">
          <div>
            <p className="text-xs font-bold text-[#145A32]">{t(lang, 'deliveryModesTitle')}</p>
            <div className="mt-2 flex flex-wrap gap-3 text-xs font-bold text-[#0B3D2E]">
              {profile.deliveryModes.map((mode, idx) => (
                <span
                  key={`${mode}-${idx}`}
                  className="rounded-lg border border-[#D6E3DA] bg-[#F3F7F4] px-3 py-1.5"
                >
                  {mode}
                </span>
              ))}
            </div>
          </div>

          <div id="portal-programs" className="scroll-mt-24 border-t border-[#EAF3ED] pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                {t(lang, 'programsTitle')}
              </h3>
              <span className="font-mono-tabular text-[11px] font-bold text-[#145A32]">
                {profile.programs.length} Programs
              </span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {profile.programs.map((prog) => (
                <div
                  key={prog.id}
                  className="rounded-xl border border-[#EAF3ED] bg-[#F9FBF9] p-3.5 text-xs"
                >
                  <p className="font-display text-xs font-bold tracking-wide text-[#0B3D2E]">
                    <span className="font-mono-tabular text-[#145A32]">{prog.numberLabel}.</span>{' '}
                    {prog.title}
                  </p>
                  {prog.description && (
                    <p className="mt-1 text-[11px] leading-relaxed text-[#4A6355]">
                      {prog.description}
                    </p>
                  )}
                  {prog.subItems && prog.subItems.length > 0 && (
                    <div className="mt-2 grid gap-1 sm:grid-cols-2 text-[#145A32] font-semibold">
                      {prog.subItems.map((sub, i) => (
                        <span key={`${sub}-${i}`}>{sub}</span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Branches (A–E) */}
        <div className="rounded-2xl border border-[#D6E3DA] bg-white p-6 lg:col-span-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#EAF3ED] pb-3">
            <MapPin className="h-4 w-4 text-[#145A32]" />
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              {t(lang, 'branchesTitle')}
            </h3>
          </div>
          <div className="divide-y divide-[#EAF3ED] text-xs">
            {profile.branches.map((br) => (
              <div key={br.id} className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="font-bold text-[#0B3D2E]">
                    {br.code}. {br.name} ({br.deliveryMode})
                  </p>
                  {br.locationNote && (
                    <p className="text-[11px] text-[#4A6355]">{br.locationNote}</p>
                  )}
                </div>
                <span className="font-mono-tabular text-[11px] font-semibold text-[#145A32]">
                  {br.deliveryMode}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Barsiisoota / Ustaazoota Directory */}
      <section className="rounded-2xl border border-[#D6E3DA] bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAF3ED] pb-3">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#145A32]" />
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                Barsiisoota / Ustaazoota Al-Furqaan ({filteredTeachers.length})
              </h3>
              <p className="text-[11px] text-[#4A6355]">
                {t(lang, 'academyTeachersTitle')} & {t(lang, 'halaqahTeachersTitle')}
              </p>
            </div>
          </div>
          <input
            type="search"
            value={teacherSearch}
            onChange={(e) => setTeacherSearch(e.target.value)}
            placeholder="Ustaaza maqaa ykn barnootaan barbaadi..."
            className="w-full rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-1.5 text-xs outline-none focus:border-[#145A32] sm:w-64"
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center gap-2 border-b border-[#EAF3ED] pb-2">
              <Users className="h-4 w-4 text-[#145A32]" />
              <h4 className="font-display text-xs font-bold text-[#0B3D2E]">
                {t(lang, 'academyTeachersTitle')} ({academyTeachers.length})
              </h4>
            </div>
            <div className="divide-y divide-[#EAF3ED] text-xs">
              {academyTeachers.map((tch) => (
                <div key={tch.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="font-bold text-[#0B3D2E]">
                    <span className="font-mono-tabular text-[#145A32]">{tch.numberLabel}.</span>{' '}
                    {tch.teacherName}
                  </span>
                  <span className="text-[11px] font-semibold text-[#145A32] text-right">
                    {tch.subjectAndSchedule}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 border-b border-[#EAF3ED] pb-2">
              <BookOpen className="h-4 w-4 text-[#C49A45]" />
              <h4 className="font-display text-xs font-bold text-[#0B3D2E]">
                {t(lang, 'halaqahTeachersTitle')} ({halaqahTeachers.length})
              </h4>
            </div>
            <div className="divide-y divide-[#EAF3ED] text-xs">
              {halaqahTeachers.map((tch) => (
                <div key={tch.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="font-bold text-[#0B3D2E]">
                    <span className="font-mono-tabular text-[#145A32]">{tch.numberLabel}.</span>{' '}
                    {tch.teacherName}
                  </span>
                  <span className="text-[11px] font-semibold text-[#145A32] text-right">
                    {tch.subjectAndSchedule}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Course Materials Repository (PPT, Word, PDF, Book) */}
      <section
        id="portal-course-materials"
        className="scroll-mt-24 rounded-2xl border border-[#D6E3DA] bg-white p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAF3ED] pb-3">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-[#145A32]" />
            <div>
              <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                {t(lang, 'courseMaterialsTitle')}
              </h3>
              <p className="text-xs text-[#4A6355]">
                Kuusaa meeshaalee barnootaa PPT, Word, PDF fi Kitaabota (Downloads & Study Guides)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              value={materialSearch}
              onChange={(e) => setMaterialSearch(e.target.value)}
              placeholder="Search course, Ustaaz, title..."
              className="rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-1.5 text-xs outline-none focus:border-[#145A32]"
            />
            <div className="flex items-center gap-1 rounded-lg bg-[#F3F7F4] p-1">
              {(['all', 'ppt', 'word', 'pdf', 'book'] as const).map((typeKey) => (
                <button
                  key={typeKey}
                  type="button"
                  onClick={() => setMaterialFilter(typeKey)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-bold uppercase transition ${
                    materialFilter === typeKey
                      ? 'bg-[#145A32] text-white'
                      : 'text-[#334E3F] hover:text-[#0B3D2E]'
                  }`}
                >
                  {typeKey}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredMaterials.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D6E3DA] bg-[#F9FBF9] p-6 text-center text-xs text-[#4A6355]">
            {t(lang, 'noRecords')}
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredMaterials.map((mat) => {
              const downloadHref = mat.fileDataUrl || mat.fileUrl || '#';
              return (
                <div
                  key={mat.id}
                  className="flex flex-col justify-between rounded-xl border border-[#D6E3DA] bg-[#F9FBF9] p-4 text-xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono-tabular text-[#4A6355]">
                      <span className="font-bold text-[#145A32]">
                        {formatMaterialBadge(mat.materialType)}
                        {mat.fileSizeLabel ? ` · ${mat.fileSizeLabel}` : ''}
                      </span>
                      <span>{mat.createdAt.slice(0, 10)}</span>
                    </div>
                    <h4 className="mt-1.5 font-display text-sm font-bold text-[#0B3D2E]">
                      {mat.title}
                    </h4>
                    <p className="mt-0.5 text-[#334E3F]">
                      {mat.courseName} · {mat.teacherName}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#4A6355]">
                      {mat.programCategory} · {mat.deliveryMode}
                    </p>
                    {mat.description && (
                      <p className="mt-2 text-[11px] text-[#4A6355]">{mat.description}</p>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#EAF3ED] pt-2.5">
                    {mat.fileDataUrl ? (
                      <a
                        href={mat.fileDataUrl}
                        download={mat.fileName || `${mat.title}.${mat.materialType}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0B3D2E]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download {formatMaterialBadge(mat.materialType)}</span>
                      </a>
                    ) : mat.fileUrl ? (
                      <a
                        href={downloadHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#145A32] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#0B3D2E]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open Resource</span>
                      </a>
                    ) : (
                      <span className="text-[11px] text-[#4A6355]">{mat.fileName}</span>
                    )}

                    {canDeleteItems && onDeleteMaterial && (
                      <button
                        type="button"
                        onClick={() => void onDeleteMaterial(mat)}
                        className="rounded border border-red-200 bg-white p-1.5 text-red-700 hover:bg-red-50"
                        title="Delete course material"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Photo Gallery (Suuraalee garaagaraa) */}
      <section
        id="portal-gallery"
        className="scroll-mt-24 rounded-2xl border border-[#D6E3DA] bg-white p-6 space-y-4"
      >
        <div className="flex items-center gap-2 border-b border-[#EAF3ED] pb-3">
          <ImageIcon className="h-4 w-4 text-[#145A32]" />
          <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
            {t(lang, 'galleryTitle')} ({photos.length})
          </h3>
        </div>

        {photos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#D6E3DA] bg-[#F9FBF9] p-6 text-center text-xs text-[#4A6355]">
            No gallery photos uploaded yet. Staff can publish photos on the General Profile page.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {photos.map((ph) => (
              <div
                key={ph.id}
                className="overflow-hidden rounded-xl border border-[#D6E3DA] bg-[#F9FBF9]"
              >
                <button
                  type="button"
                  onClick={() => setLightboxPhoto(ph)}
                  className="block aspect-[4/3] w-full overflow-hidden bg-white"
                >
                  <img
                    src={ph.photoUrl}
                    alt={ph.title}
                    className="h-full w-full object-cover transition hover:scale-[1.02]"
                  />
                </button>
                <div className="flex items-start justify-between gap-2 p-3 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#0B3D2E]">{ph.title}</p>
                    {ph.caption && <p className="mt-0.5 text-[#4A6355]">{ph.caption}</p>}
                  </div>
                  {canDeleteItems && onDeletePhoto && (
                    <button
                      type="button"
                      onClick={() => void onDeletePhoto(ph)}
                      className="rounded border border-red-200 bg-white p-1 text-red-700 hover:bg-red-50 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {lightboxPhoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-w-3xl w-full rounded-2xl bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-bold text-[#0B3D2E]">
                {lightboxPhoto.title}
              </h4>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="rounded-lg p-1 text-[#4A6355] hover:bg-[#EAF3ED]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={lightboxPhoto.photoUrl}
              alt={lightboxPhoto.title}
              className="max-h-[75vh] w-full rounded-xl object-contain bg-[#F3F7F4]"
            />
            {lightboxPhoto.caption && (
              <p className="text-xs text-[#334E3F]">{lightboxPhoto.caption}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * AUTHENTICATED GENERAL PROFILE & COURSE REPOSITORY EDITOR MODULE
 * Makes every section completely editable & persisted in Firestore.
 * ========================================================================== */
export const GeneralProfileModule: React.FC<{
  lang: MarkazLanguage;
  user: UserProfile;
  generalProfile: GeneralProfileData;
  portalPhotos: PortalPhoto[];
  courseMaterials: CourseMaterial[];
  navFocus?: NavFocusState | null;
}> = ({ lang, user, generalProfile, portalPhotos, courseMaterials, navFocus }) => {
  const canEditProfile = ['super_admin', 'director', 'registrar'].includes(user.role);
  const canUploadMaterial = user.role !== 'guardian' && user.role !== 'auditor';

  const [editMode, setEditMode] = useState(false);
  const [draft, setDraft] = useState<GeneralProfileData>(generalProfile);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);

  // Add Announcement state
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annPinned, setAnnPinned] = useState(true);

  // Add Social Link state
  const [socPlatform, setSocPlatform] = useState<PortalSocialLink['platform']>('telegram');
  const [socLabel, setSocLabel] = useState('');
  const [socHandle, setSocHandle] = useState('');
  const [socUrl, setSocUrl] = useState('');

  // Add Branch state
  const [brCode, setBrCode] = useState('');
  const [brName, setBrName] = useState('');
  const [brMode, setBrMode] = useState('Idilee');
  const [brNote, setBrNote] = useState('');

  // Add Teacher state
  const [tchGroup, setTchGroup] = useState<'academy' | 'halaqah'>('academy');
  const [tchName, setTchName] = useState('');
  const [tchSubject, setTchSubject] = useState('');

  // Add Program state
  const [progTitle, setProgTitle] = useState('');
  const [progSubText, setProgSubText] = useState('');
  const [progDesc, setProgDesc] = useState('');

  // Add Delivery mode state
  const [newModeText, setNewModeText] = useState('');

  // Photo Upload state
  const [photoTitle, setPhotoTitle] = useState('');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoErr, setPhotoErr] = useState<string | null>(null);

  // Course Material Upload state
  const [matTitle, setMatTitle] = useState('');
  const [matCourseName, setMatCourseName] = useState('Fiq’hii');
  const [matCategory, setMatCategory] = useState('Barnoota Shari’aa');
  const [matTeacher, setMatTeacher] = useState('Ustaaz Khadiir Hamzaa');
  const [matMode, setMatMode] = useState('Idilee (Qaamaan)');
  const [matType, setMatType] = useState<CourseMaterialType>('pdf');
  const [matUrl, setMatUrl] = useState('');
  const [matDesc, setMatDesc] = useState('');
  const [matFile, setMatFile] = useState<File | null>(null);
  const [matSaving, setMatSaving] = useState(false);
  const [matErr, setMatErr] = useState<string | null>(null);

  const openEditor = () => {
    setDraft(generalProfile);
    setEditMode(true);
    setSaveMsg(null);
  };

  const handleSaveProfile = async (nextData: GeneralProfileData, toastText: string) => {
    setSaving(true);
    setSaveMsg(null);
    try {
      await updateGeneralProfile(nextData, user.uid);
      await logAuditEvent({
        actorRole: user.role,
        action: 'UPDATE_GENERAL_PROFILE',
        entity: 'portalContent',
        entityId: 'generalProfile',
        summary: toastText,
      });
      setSaveMsg(toastText);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'portalContent/generalProfile');
    } finally {
      setSaving(false);
    }
  };

  const handleAddAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    const item: PortalAnnouncement = {
      id: `ann-${Date.now()}`,
      title: annTitle.trim(),
      body: annBody.trim(),
      pinned: annPinned,
      publishedAt: todayISOEthiopia(),
    };
    const next = { ...draft, announcements: [item, ...draft.announcements] };
    setDraft(next);
    await handleSaveProfile(next, `Published announcement "${item.title}"`);
    setAnnTitle('');
    setAnnBody('');
  };

  const handleAddSocial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!socLabel.trim() || !socUrl.trim()) return;
    const item: PortalSocialLink = {
      id: `soc-${Date.now()}`,
      platform: socPlatform,
      label: socLabel.trim(),
      handleOrNumber: socHandle.trim() || socUrl.trim(),
      url: socUrl.trim(),
    };
    const next = { ...draft, socialLinks: [...draft.socialLinks, item] };
    setDraft(next);
    await handleSaveProfile(next, `Added social/contact link "${item.label}"`);
    setSocLabel('');
    setSocHandle('');
    setSocUrl('');
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brName.trim()) return;
    const item: PortalBranch = {
      id: `br-${Date.now()}`,
      code: (brCode.trim() || String.fromCharCode(65 + draft.branches.length)).toUpperCase(),
      name: brName.trim(),
      deliveryMode: brMode.trim() || 'Idilee',
      locationNote: brNote.trim(),
    };
    const next = { ...draft, branches: [...draft.branches, item] };
    setDraft(next);
    await handleSaveProfile(next, `Added branch "${item.code}. ${item.name}"`);
    setBrCode('');
    setBrName('');
    setBrNote('');
  };

  const handleAddTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tchName.trim() || !tchSubject.trim()) return;
    const groupCount = draft.teachers.filter((x) => x.group === tchGroup).length;
    const item: PortalTeacherSchedule = {
      id: `tch-${Date.now()}`,
      group: tchGroup,
      numberLabel: String(groupCount + 1),
      teacherName: tchName.trim(),
      subjectAndSchedule: tchSubject.trim(),
    };
    const next = { ...draft, teachers: [...draft.teachers, item] };
    setDraft(next);
    await handleSaveProfile(next, `Added ${tchGroup} teacher "${item.teacherName}"`);
    setTchName('');
    setTchSubject('');
  };

  const handleAddProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!progTitle.trim()) return;
    const item: PortalProgram = {
      id: `prog-${Date.now()}`,
      numberLabel: String(draft.programs.length + 1),
      title: progTitle.trim(),
      subItems: progSubText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      description: progDesc.trim(),
    };
    const next = { ...draft, programs: [...draft.programs, item] };
    setDraft(next);
    await handleSaveProfile(next, `Added study program "${item.title}"`);
    setProgTitle('');
    setProgSubText('');
    setProgDesc('');
  };

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file || !canEditProfile) return;
    setPhotoUploading(true);
    setPhotoErr(null);
    try {
      const photoUrl = await compressImageToDataUrl(file, 900);
      await addDoc(collection(db, 'portalPhotos'), {
        title: photoTitle.trim() || file.name.replace(/\.[^.]+$/, ''),
        caption: photoCaption.trim(),
        category: 'markaz',
        photoUrl,
        uploadedBy: user.uid,
        uploadedAt: new Date().toISOString(),
      });
      setPhotoTitle('');
      setPhotoCaption('');
      setSaveMsg('Uploaded photo to General Profile Gallery.');
    } catch (err) {
      setPhotoErr(err instanceof Error ? err.message : 'Failed to upload photo');
    } finally {
      setPhotoUploading(false);
    }
  };

  const handleMaterialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canUploadMaterial) return;
    setMatSaving(true);
    setMatErr(null);
    try {
      let fileDataUrl = '';
      let fileName = matTitle.trim();
      let fileSizeLabel = 'Link';

      if (matFile) {
        fileDataUrl = await readSmallFileAsDataUrl(matFile, 460_000);
        fileName = matFile.name;
        fileSizeLabel = `${Math.max(1, Math.round(matFile.size / 1024))} KB`;
      } else if (!matUrl.trim()) {
        throw new Error('Please upload a PPT/Word/PDF/Book file (<= 460 KB) or paste a cloud share URL.');
      }

      await addDoc(collection(db, 'courseMaterials'), {
        title: matTitle.trim(),
        courseName: matCourseName.trim(),
        programCategory: matCategory.trim(),
        teacherName: matTeacher.trim(),
        deliveryMode: matMode.trim(),
        materialType: matType,
        fileName,
        fileUrl: matUrl.trim(),
        fileDataUrl,
        fileSizeLabel,
        description: matDesc.trim(),
        uploadedBy: user.uid,
        uploadedByName: user.displayName,
        createdAt: new Date().toISOString(),
      });

      setMatTitle('');
      setMatUrl('');
      setMatDesc('');
      setMatFile(null);
      setSaveMsg('Course material published to repository.');
    } catch (err) {
      setMatErr(err instanceof Error ? err.message : 'Failed to publish course material');
    } finally {
      setMatSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PrintSchoolHeader
        lang={lang}
        documentTitle={t(lang, 'generalProfileTitle')}
        subtitle={`${generalProfile.primaryContactPhone} · ${generalProfile.primaryHandle}`}
      />

      {/* Top Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D6E3DA] bg-white p-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#0B3D2E]">
            {t(lang, 'generalProfileTitle')}
          </h2>
          <p className="text-xs text-[#4A6355]">
            All announcements, social links, programs, branches, teachers, photos & course files are editable here and visible on the Public Portal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3.5 py-2 text-xs font-bold text-[#0B3D2E] hover:border-[#145A32]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>{t(lang, 'printReport')}</span>
          </button>

          {canEditProfile && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setDraft(DEFAULT_GENERAL_PROFILE);
                  void handleSaveProfile(
                    DEFAULT_GENERAL_PROFILE,
                    'Synced official Al-Furqaan General Profile defaults to Firestore.'
                  );
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#C49A45]/70 bg-[#FBF8EE] px-3.5 py-2 text-xs font-bold text-[#7A5915] hover:bg-[#F4E9CA]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Sync Official Defaults</span>
              </button>

              <button
                type="button"
                onClick={() => (editMode ? setEditMode(false) : openEditor())}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>{editMode ? 'Close Editor' : 'Edit All Profile Sections'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {saveMsg && (
        <div className="no-print flex items-center gap-2 rounded-xl border border-[#145A32]/30 bg-[#EAF3ED] px-4 py-3 text-xs font-semibold text-[#0B3D2E]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#145A32]" />
          <span>{saveMsg}</span>
        </div>
      )}

      {/* Full General Profile Editor Workspace */}
      {editMode && canEditProfile && (
        <div className="no-print space-y-6 rounded-2xl border border-[#C49A45]/70 bg-white p-6">
          <div className="flex items-center justify-between border-b border-[#EAF3ED] pb-3">
            <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
              General Profile Master Editor
            </h3>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveProfile(draft, 'Saved complete General Profile edits.')}
              className="rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60"
            >
              {saving ? t(lang, 'loading') : 'Save All Changes'}
            </button>
          </div>

          {/* 1. Headlines & Overview */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold">Headline (Afaan Oromoo)</label>
              <input
                value={draft.headlineOm}
                onChange={(e) => setDraft({ ...draft, headlineOm: e.target.value })}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Headline (Arabic)</label>
              <input
                dir="rtl"
                value={draft.headlineAr}
                onChange={(e) => setDraft({ ...draft, headlineAr: e.target.value })}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs font-arabic"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Headline (English)</label>
              <input
                value={draft.headlineEn}
                onChange={(e) => setDraft({ ...draft, headlineEn: e.target.value })}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Primary Contact Phone</label>
              <input
                dir="ltr"
                value={draft.primaryContactPhone}
                onChange={(e) => setDraft({ ...draft, primaryContactPhone: e.target.value })}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Primary Handle</label>
              <input
                dir="ltr"
                value={draft.primaryHandle}
                onChange={(e) => setDraft({ ...draft, primaryHandle: e.target.value })}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block text-xs font-semibold">Overview Message</label>
              <textarea
                rows={3}
                value={draft.overviewMessage}
                onChange={(e) => setDraft({ ...draft, overviewMessage: e.target.value })}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
            </div>
          </div>

          {/* 2. Announcements Editor */}
          <div className="border-t border-[#EAF3ED] pt-4 space-y-3">
            <h4 className="text-xs font-bold text-[#0B3D2E]">{t(lang, 'announcementsTitle')}</h4>
            <form onSubmit={handleAddAnnouncement} className="grid gap-2 sm:grid-cols-4">
              <input
                required
                placeholder="Announcement Title"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-2"
              />
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={annPinned}
                  onChange={(e) => setAnnPinned(e.target.checked)}
                  className="accent-[#145A32]"
                />
                <span>Pin to top</span>
              </label>
              <button
                type="submit"
                className="rounded-lg bg-[#145A32] px-3 py-2 text-xs font-bold text-white"
              >
                Post Announcement
              </button>
              <textarea
                required
                rows={2}
                placeholder="Ergaa barreeffamaa guutuu..."
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-4"
              />
            </form>
            <div className="space-y-1.5">
              {draft.announcements.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] px-3 py-2 text-xs"
                >
                  <span className="truncate font-semibold">{a.title}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = {
                        ...draft,
                        announcements: draft.announcements.filter((x) => x.id !== a.id),
                      };
                      setDraft(next);
                      void handleSaveProfile(next, 'Removed announcement.');
                    }}
                    className="text-red-700 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* 3. Social Media Links Editor */}
          <div className="border-t border-[#EAF3ED] pt-4 space-y-3">
            <h4 className="text-xs font-bold text-[#0B3D2E]">{t(lang, 'socialLinksTitle')}</h4>
            <form onSubmit={handleAddSocial} className="grid gap-2 sm:grid-cols-5">
              <select
                value={socPlatform}
                onChange={(e) => setSocPlatform(e.target.value as PortalSocialLink['platform'])}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              >
                <option value="phone">Phone</option>
                <option value="telegram">Telegram</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="tiktok">TikTok</option>
                <option value="youtube">YouTube</option>
                <option value="website">Website</option>
              </select>
              <input
                required
                placeholder="Label (e.g., Telegram)"
                value={socLabel}
                onChange={(e) => setSocLabel(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <input
                placeholder="Handle / Number"
                value={socHandle}
                onChange={(e) => setSocHandle(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <input
                required
                placeholder="https://... or tel:+251..."
                value={socUrl}
                onChange={(e) => setSocUrl(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#145A32] px-3 py-2 text-xs font-bold text-white"
              >
                Add Link
              </button>
            </form>
            <div className="grid gap-2 sm:grid-cols-2">
              {draft.socialLinks.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] px-3 py-2 text-xs"
                >
                  <span className="truncate font-semibold">
                    {s.label} ({s.handleOrNumber})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = {
                        ...draft,
                        socialLinks: draft.socialLinks.filter((x) => x.id !== s.id),
                      };
                      setDraft(next);
                      void handleSaveProfile(next, 'Removed social link.');
                    }}
                    className="text-red-700 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* 4. Delivery Modes & Programs Editor */}
          <div className="border-t border-[#EAF3ED] pt-4 space-y-3">
            <h4 className="text-xs font-bold text-[#0B3D2E]">
              {t(lang, 'deliveryModesTitle')} & {t(lang, 'programsTitle')}
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              {draft.deliveryModes.map((dm, idx) => (
                <span
                  key={`${dm}-${idx}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F3F7F4] px-2.5 py-1 text-xs font-semibold"
                >
                  {dm}
                  <button
                    type="button"
                    onClick={() => {
                      const next = {
                        ...draft,
                        deliveryModes: draft.deliveryModes.filter((_, i) => i !== idx),
                      };
                      setDraft(next);
                      void handleSaveProfile(next, 'Updated delivery modes.');
                    }}
                    className="text-red-700"
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                placeholder="Add mode (e.g., C. Weekend)"
                value={newModeText}
                onChange={(e) => setNewModeText(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newModeText.trim()) return;
                  const next = {
                    ...draft,
                    deliveryModes: [...draft.deliveryModes, newModeText.trim()],
                  };
                  setDraft(next);
                  setNewModeText('');
                  void handleSaveProfile(next, 'Added delivery mode.');
                }}
                className="rounded-lg border border-[#145A32] px-3 py-1.5 text-xs font-bold text-[#145A32]"
              >
                Add Mode
              </button>
            </div>

            <form onSubmit={handleAddProgram} className="grid gap-2 sm:grid-cols-4">
              <input
                required
                placeholder="Program Title"
                value={progTitle}
                onChange={(e) => setProgTitle(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <input
                placeholder="Sub-subjects (comma separated)"
                value={progSubText}
                onChange={(e) => setProgSubText(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <input
                placeholder="Short description"
                value={progDesc}
                onChange={(e) => setProgDesc(e.target.value)}
                className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-[#145A32] px-3 py-2 text-xs font-bold text-white"
              >
                Add Program
              </button>
            </form>
            <div className="space-y-1.5">
              {draft.programs.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] px-3 py-2 text-xs"
                >
                  <span>
                    <strong>
                      {p.numberLabel}. {p.title}
                    </strong>
                    {p.subItems?.length ? ` (${p.subItems.join(', ')})` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = {
                        ...draft,
                        programs: draft.programs.filter((x) => x.id !== p.id),
                      };
                      setDraft(next);
                      void handleSaveProfile(next, 'Removed study program.');
                    }}
                    className="text-red-700 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* 5. Branches & Teachers Editor */}
          <div className="grid gap-6 border-t border-[#EAF3ED] pt-4 lg:grid-cols-2">
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-[#0B3D2E]">{t(lang, 'branchesTitle')}</h4>
              <form onSubmit={handleAddBranch} className="grid gap-2 sm:grid-cols-4">
                <input
                  placeholder="Code (F)"
                  value={brCode}
                  onChange={(e) => setBrCode(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-2 text-xs uppercase"
                />
                <input
                  required
                  placeholder="Branch Name"
                  value={brName}
                  onChange={(e) => setBrName(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-2 text-xs"
                />
                <input
                  placeholder="Mode (Idilee / Online)"
                  value={brMode}
                  onChange={(e) => setBrMode(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#145A32] px-3 py-2 text-xs font-bold text-white"
                >
                  Add Branch
                </button>
              </form>
              <div className="space-y-1.5">
                {draft.branches.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] px-3 py-2 text-xs"
                  >
                    <span>
                      {b.code}. {b.name} ({b.deliveryMode})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = {
                          ...draft,
                          branches: draft.branches.filter((x) => x.id !== b.id),
                        };
                        setDraft(next);
                        void handleSaveProfile(next, 'Removed branch.');
                      }}
                      className="text-red-700 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-bold text-[#0B3D2E]">
                Academy & Halaqah Teachers
              </h4>
              <form onSubmit={handleAddTeacher} className="grid gap-2 sm:grid-cols-4">
                <select
                  value={tchGroup}
                  onChange={(e) => setTchGroup(e.target.value as 'academy' | 'halaqah')}
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-2 text-xs"
                >
                  <option value="academy">Academy</option>
                  <option value="halaqah">Halaqah</option>
                </select>
                <input
                  required
                  placeholder="Ustaaz Name"
                  value={tchName}
                  onChange={(e) => setTchName(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Subject / Schedule"
                  value={tchSubject}
                  onChange={(e) => setTchSubject(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-2.5 py-2 text-xs"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#145A32] px-3 py-2 text-xs font-bold text-white"
                >
                  Add Ustaaz
                </button>
              </form>
              <div className="space-y-1.5">
                {draft.teachers.map((tch) => (
                  <div
                    key={tch.id}
                    className="flex items-center justify-between rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] px-3 py-2 text-xs"
                  >
                    <span>
                      [{tch.group}] {tch.teacherName} — {tch.subjectAndSchedule}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = {
                          ...draft,
                          teachers: draft.teachers.filter((x) => x.id !== tch.id),
                        };
                        setDraft(next);
                        void handleSaveProfile(next, 'Removed teacher entry.');
                      }}
                      className="text-red-700 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upload Course Material & Gallery Photo Workspace */}
      {(canUploadMaterial || canEditProfile) && (
        <div className="no-print grid gap-6 lg:grid-cols-12">
          {/* Course Materials Uploader */}
          {canUploadMaterial && (
            <form
              onSubmit={handleMaterialSubmit}
              className="rounded-2xl border border-[#D6E3DA] bg-white p-5 lg:col-span-7 space-y-3"
            >
              <div className="flex items-center gap-2 border-b border-[#EAF3ED] pb-2">
                <FileText className="h-4 w-4 text-[#145A32]" />
                <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                  Publish Course Material (PPT, Word, PDF, Book)
                </h3>
              </div>
              {matErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {matErr}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <input
                  required
                  placeholder="Material Title *"
                  value={matTitle}
                  onChange={(e) => setMatTitle(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-2"
                />
                <select
                  value={matType}
                  onChange={(e) => setMatType(e.target.value as CourseMaterialType)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs font-semibold"
                >
                  <option value="ppt">PowerPoint (PPT / PPTX)</option>
                  <option value="word">Word (DOC / DOCX)</option>
                  <option value="pdf">PDF Document</option>
                  <option value="book">Kitaab / Book</option>
                </select>
                <input
                  required
                  placeholder="Course (e.g., Fiq’hii, Tafsiira)"
                  value={matCourseName}
                  onChange={(e) => setMatCourseName(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                />
                <input
                  placeholder="Program Category"
                  value={matCategory}
                  onChange={(e) => setMatCategory(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                />
                <input
                  placeholder="Ustaaz / Teacher"
                  value={matTeacher}
                  onChange={(e) => setMatTeacher(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                />
                <select
                  value={matMode}
                  onChange={(e) => setMatMode(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
                >
                  <option value="Idilee (Qaamaan)">Idilee (Qaamaan)</option>
                  <option value="Online">Online</option>
                  <option value="Idilee & Online">Idilee & Online</option>
                </select>
                <input
                  placeholder="Optional Drive / URL Link"
                  value={matUrl}
                  onChange={(e) => setMatUrl(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-2"
                />
                <label className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#145A32] bg-[#EAF3ED] px-3 py-2 text-xs font-bold text-[#145A32] sm:col-span-3">
                  <Upload className="h-3.5 w-3.5" />
                  <span>
                    {matFile
                      ? `Selected: ${matFile.name} (${Math.round(matFile.size / 1024)} KB)`
                      : 'Choose PPT / Word / PDF / Book file (<= 460 KB direct upload)'}
                  </span>
                  <input
                    type="file"
                    accept=".ppt,.pptx,.doc,.docx,.pdf,.txt,.epub,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                    onChange={(e) => setMatFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                <input
                  placeholder="Short description / Chapter note"
                  value={matDesc}
                  onChange={(e) => setMatDesc(e.target.value)}
                  className="rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs sm:col-span-3"
                />
              </div>
              <button
                type="submit"
                disabled={matSaving}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                <span>{matSaving ? t(lang, 'loading') : 'Publish Course Material'}</span>
              </button>
            </form>
          )}

          {/* Photo Gallery Uploader */}
          {canEditProfile && (
            <div className="rounded-2xl border border-[#D6E3DA] bg-white p-5 lg:col-span-5 space-y-3">
              <div className="flex items-center gap-2 border-b border-[#EAF3ED] pb-2">
                <ImageIcon className="h-4 w-4 text-[#C49A45]" />
                <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                  Publish Gallery Photo (Suuraalee)
                </h3>
              </div>
              {photoErr && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {photoErr}
                </div>
              )}
              <input
                placeholder="Photo Title"
                value={photoTitle}
                onChange={(e) => setPhotoTitle(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <input
                placeholder="Caption / Event details"
                value={photoCaption}
                onChange={(e) => setPhotoCaption(e.target.value)}
                className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs"
              />
              <label className="inline-flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#C49A45] px-4 py-2 text-xs font-bold text-[#0B3D2E] hover:bg-[#D5AE5C]">
                <Upload className="h-4 w-4" />
                <span>{photoUploading ? t(lang, 'loading') : 'Upload & Publish Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={photoUploading}
                  onChange={(e) => {
                    void handlePhotoUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
            </div>
          )}
        </div>
      )}

      {/* Live Showcase Preview */}
      <AlFurqaanGeneralProfileShowcase
        lang={lang}
        profile={editMode ? draft : generalProfile}
        photos={portalPhotos}
        materials={courseMaterials}
        canDeleteItems={canEditProfile}
        navFocus={navFocus}
        onDeletePhoto={async (ph) => {
          try {
            await deleteDoc(doc(db, 'portalPhotos', ph.id));
          } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, `portalPhotos/${ph.id}`);
          }
        }}
        onDeleteMaterial={async (mat) => {
          try {
            await deleteDoc(doc(db, 'courseMaterials', mat.id));
          } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, `courseMaterials/${mat.id}`);
          }
        }}
      />

      <PrintSchoolFooter lang={lang} />
    </div>
  );
};
