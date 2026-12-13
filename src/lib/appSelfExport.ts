import { PRIMARY_MENU_TREE } from '../shared/navigationSchema.ts';
import {
  OFFICIAL_DAMEE_BARNOOTAA,
  OFFICIAL_SAGANTAA_BARNOOTAA,
  todayISOEthiopia,
} from '../shared/quranData.ts';
import { ROLES_CONFIG } from '../shared/rolesConfig.ts';
import type {
  BranchDepartment,
  Halaqah,
  InstitutionSettings,
  StaffMember,
  Student,
  SubjectCourse,
  UserProfile,
} from '../shared/types.ts';

export interface LiveAppManifestSummary {
  revisionFingerprint: string;
  generatedAt: string;
  latestSourceModifiedAt: string;
  fileCount: number;
  totalBytes: number;
  appName: string;
  version: string;
  collections: string[];
  topFiles: Array<{ path: string; bytes: number; modifiedAt: string }>;
}

export interface LiveAppExportContext {
  settings: InstitutionSettings;
  students: Student[];
  halaqahs: Halaqah[];
  staff: StaffMember[];
  branches: BranchDepartment[];
  subjects: SubjectCourse[];
  allUsers: UserProfile[];
  manifest?: LiveAppManifestSummary | null;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates an automatically synced Markdown specification document reflecting
 * live InstitutionSettings, Dameewwan, Sagantaa 13, RBAC roles, navigation tree,
 * live workspace counts, and disk revision manifest.
 */
export function buildSelfUpdatingAppMarkdownDoc(ctx: LiveAppExportContext): string {
  const { settings, students, halaqahs, staff, branches, subjects, allUsers, manifest } = ctx;
  const nowIso = new Date().toISOString();
  const branchRows =
    branches.length > 0
      ? branches.map((b) => `- **${b.code}** — ${b.name} (${b.status})`)
      : OFFICIAL_DAMEE_BARNOOTAA.map((b) => `- **${b.code}** — ${b.name}`);

  const roleLines = Object.values(ROLES_CONFIG).map(
    (r) =>
      `- **${r.labelEn}** (\`${r.id}\` / \`${r.userRole}\`) — ${Object.keys(r.permissions).length} module scopes`
  );

  const navLines = PRIMARY_MENU_TREE.map(
    (group) =>
      `- **${group.order}. ${group.labelEn}** (${group.labelOm}) — ${group.submenus
        .map((s) => s.labelEn)
        .join(', ')}`
  );

  const collectionLines = (manifest?.collections || []).map((c) => `- \`${c}\``);

  return [
    `# ${settings.institutionNameEn} — Live Application Specification & Operational Document`,
    ``,
    `> Auto-updated live export generated on **${nowIso}** (Ethiopian Date: **${todayISOEthiopia()}**)`,
    manifest
      ? `> Live Workspace Revision: \`${manifest.revisionFingerprint}\` · Files Tracked: **${manifest.fileCount}** · Latest Code Update: **${manifest.latestSourceModifiedAt}**`
      : `> Live Snapshot Mode: Synced directly from active client state`,
    ``,
    `## 1. Institutional Profile (Live Settings)`,
    `- **Name (Afaan Oromoo):** ${settings.institutionNameOm}`,
    `- **Name (Arabic):** ${settings.institutionNameAr}`,
    `- **Name (English):** ${settings.institutionNameEn}`,
    `- **Location:** ${settings.location}`,
    `- **Academic Year / Term:** ${settings.activeAcademicYear} · ${settings.activeTerm || 'Term 1'}`,
    `- **Director:** ${settings.directorName || 'Ustaaz Kadir Hamza Siyum'}`,
    `- **Supervisor:** ${settings.supervisorName || 'Sh/Muhammed Abdurehman'}`,
    `- **Contact:** ${settings.contactPhone || '+251935097339'} · ${settings.contactEmail || 'markazalfurqan19@gmail.com'} · ${settings.contactHandle || '@markazulfurqaan44'}`,
    `- **Grading Scale:** Mumtaz >= ${settings.gradingScale.mumtazMin}%, Jayyid Jiddan >= ${settings.gradingScale.jayyidJiddanMin}%, Jayyid >= ${settings.gradingScale.jayyidMin}%, Maqbul >= ${settings.gradingScale.maqbulMin}%`,
    ``,
    `## 2. Live Registry Counts`,
    `- **Students:** ${students.length} total (${students.filter((s) => s.status === 'active').length} active)`,
    `- **Halaqahs:** ${halaqahs.length} total (${halaqahs.filter((h) => h.active).length} active)`,
    `- **Teachers & Staff:** ${staff.length}`,
    `- **User Accounts:** ${allUsers.length}`,
    `- **Branches (Damee Barnootaa):** ${branches.length || OFFICIAL_DAMEE_BARNOOTAA.length}`,
    `- **Subjects / Courses:** ${subjects.length}`,
    ``,
    `## 3. Official Damee Barnootaa (Branches)`,
    ...branchRows,
    ``,
    `## 4. Official Sagantaa Barnootaa (13 Curricula)`,
    ...OFFICIAL_SAGANTAA_BARNOOTAA.map((prog, idx) => `${idx + 1}. ${prog}`),
    ``,
    `## 5. Role-Based Access Matrix (${Object.keys(ROLES_CONFIG).length} Roles)`,
    ...roleLines,
    ``,
    `## 6. Navigation Architecture (${PRIMARY_MENU_TREE.length} Primary Groups)`,
    ...navLines,
    ...(collectionLines.length > 0
      ? [``, `## 7. Active Firestore Collections (${collectionLines.length})`, ...collectionLines]
      : []),
    ``,
  ].join('\n');
}

/**
 * Generates a self-contained, single-file HTML5 live package of the application portal
 * and architecture reflecting the latest settings, branches, 13 curricula, roles,
 * navigation tree, and server revision manifest.
 */
export function buildSelfUpdatingAppHtmlDocument(ctx: LiveAppExportContext): string {
  const { settings, students, halaqahs, staff, branches, allUsers, manifest } = ctx;
  const nowIso = new Date().toISOString();
  const branchItems =
    branches.length > 0
      ? branches.map((b) => ({ code: b.code, name: b.name }))
      : OFFICIAL_DAMEE_BARNOOTAA;

  const activeStudents = students.filter((s) => s.status === 'active').length;
  const activeHalaqahs = halaqahs.filter((h) => h.active).length;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(settings.institutionNameEn)} — Self-Updating App Export (${todayISOEthiopia()})</title>
  <style>
    :root { --bg: #FAF7F0; --ink: #0B3D2E; --accent: #145A32; --gold: #C49A45; --border: #D6E3DA; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, sans-serif; background: var(--bg); color: #0E2419; line-height: 1.55; }
    header { background: var(--ink); color: #fff; padding: 28px 24px; border-bottom: 4px solid var(--gold); }
    .container { max-width: 1100px; margin: 0 auto; padding: 24px; }
    .grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); margin: 20px 0; }
    .card { background: #fff; border: 1px solid var(--border); border-radius: 12px; padding: 16px; }
    .kicker { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #4A6355; font-weight: 700; }
    .metric { font-size: 26px; font-weight: 800; color: var(--ink); font-variant-numeric: tabular-nums; margin-top: 4px; }
    h2 { color: var(--ink); font-size: 18px; border-bottom: 1px solid var(--border); padding-bottom: 8px; margin-top: 28px; }
    table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid var(--border); font-size: 13px; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #EAF3ED; }
    th { background: #F3F7F4; color: var(--ink); font-weight: 700; }
    ul { padding-left: 20px; }
    footer { text-align: center; font-size: 12px; color: #4A6355; padding: 24px; border-top: 1px solid var(--border); margin-top: 32px; }
    @media print { body { background: #fff; } header { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  </style>
</head>
<body>
  <header>
    <div style="max-width:1100px;margin:0 auto;">
      <div style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#F3DC99;font-weight:700;">
        ${escapeHtml(settings.institutionNameOm)} · ${escapeHtml(settings.activeAcademicYear)}
      </div>
      <h1 style="margin:6px 0 4px;font-size:26px;">${escapeHtml(settings.institutionNameEn)}</h1>
      <div style="font-size:14px;opacity:0.9;">${escapeHtml(settings.institutionNameAr)} — ${escapeHtml(settings.location)}</div>
      <div style="margin-top:10px;font-size:12px;opacity:0.85;">
        Live HTML Snapshot Generated: ${escapeHtml(nowIso)}${
          manifest
            ? ` · Revision ${escapeHtml(manifest.revisionFingerprint)} (${manifest.fileCount} source files)`
            : ''
        }
      </div>
    </div>
  </header>

  <main class="container">
    <section class="grid">
      <div class="card">
        <div class="kicker">Students Enrolled</div>
        <div class="metric">${students.length}</div>
        <div style="font-size:12px;color:#4A6355;">${activeStudents} active learners</div>
      </div>
      <div class="card">
        <div class="kicker">Halaqah Groups</div>
        <div class="metric">${activeHalaqahs} / ${halaqahs.length}</div>
        <div style="font-size:12px;color:#4A6355;">Active / Total circles</div>
      </div>
      <div class="card">
        <div class="kicker">Faculty & Staff</div>
        <div class="metric">${staff.length}</div>
        <div style="font-size:12px;color:#4A6355;">${allUsers.length} platform user accounts</div>
      </div>
      <div class="card">
        <div class="kicker">Academic Term</div>
        <div class="metric">${escapeHtml(settings.activeTerm || 'Term 1')}</div>
        <div style="font-size:12px;color:#4A6355;">Director: ${escapeHtml(settings.directorName || 'Ustaaz Kadir Hamza Siyum')}</div>
      </div>
    </section>

    <h2>Damee Barnootaa (Official Branches)</h2>
    <table>
      <thead><tr><th>Koodii Damee</th><th>Damee Name</th></tr></thead>
      <tbody>
        ${branchItems
          .map(
            (b) =>
              `<tr><td><strong>${escapeHtml(b.code)}</strong></td><td>${escapeHtml(b.name)}</td></tr>`
          )
          .join('')}
      </tbody>
    </table>

    <h2>Sagantaa Barnootaa (13 Curricula)</h2>
    <ul>
      ${OFFICIAL_SAGANTAA_BARNOOTAA.map((p) => `<li><strong>${escapeHtml(p)}</strong></li>`).join('')}
    </ul>

    <h2>Platform Modules & Navigation Tree</h2>
    <table>
      <thead><tr><th>Module Group</th><th>Sub-Menus</th></tr></thead>
      <tbody>
        ${PRIMARY_MENU_TREE.map(
          (g) =>
            `<tr><td><strong>${escapeHtml(g.labelEn)}</strong><br/><span style="color:#4A6355;font-size:11px;">${escapeHtml(g.labelOm)}</span></td><td>${escapeHtml(g.submenus.map((s) => s.labelEn).join(' · '))}</td></tr>`
        ).join('')}
      </tbody>
    </table>
  </main>

  <footer>
    ${escapeHtml(settings.institutionNameEn)} · Contact: ${escapeHtml(settings.contactPhone || '+251935097339')} · ${escapeHtml(settings.contactEmail || 'markazalfurqan19@gmail.com')}
  </footer>
</body>
</html>`;
}
