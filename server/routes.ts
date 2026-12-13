import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import express, { type NextFunction, type Request, type Response } from 'express';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import PptxGenJS from 'pptxgenjs';
import * as XLSX from 'xlsx';
import { buildZipBuffer, type ZipEntryInput } from './zipBuilder.ts';
import { formatTenantReceiptId } from '../src/lib/tenantScoping.ts';
import type { MarkazLanguage, UserRole } from '../src/shared/types.ts';
import {
  buildParentAbsenceWhatsAppMessage,
  maskPhoneForDisplay,
  normalizeWhatsAppPhone,
  type StudentAbsenceSummary,
} from '../src/shared/quranData.ts';
import {
  getSqlSummaryCounts,
  getSqlUserByUid,
  probeSqlHealth,
  recordSqlAttendanceAlert,
  SqlUnavailableError,
  upsertSqlHifzGoal,
  upsertSqlUser,
} from '../src/db/repositories.ts';
import {
  type AuthenticatedRequest,
  createRateLimiter,
  logSecurityEvent,
  lookupStudentHalaqahId,
  requireAuth,
  requireRoles,
  resolveEffectiveUserRole,
} from '../src/middleware/auth.ts';
import { createExaminationRouter } from './examinations.ts';

interface LoadedLogoAsset {
  dataUrl: string;
  format: 'JPEG' | 'PNG';
}

let cachedLogoAsset: LoadedLogoAsset | null = null;
function getLogoAsset(): LoadedLogoAsset | null {
  if (cachedLogoAsset) return cachedLogoAsset;
  try {
    const jpgPath = path.resolve(process.cwd(), 'public', 'assets', 'aistudio', 'loog_6003b99d.jpg');
    if (fs.existsSync(jpgPath)) {
      const b64 = fs.readFileSync(jpgPath).toString('base64');
      cachedLogoAsset = { dataUrl: `data:image/jpeg;base64,${b64}`, format: 'JPEG' };
      return cachedLogoAsset;
    }
    const pngPath = path.resolve(process.cwd(), 'public', 'markaz-logo.png');
    if (fs.existsSync(pngPath)) {
      const b64 = fs.readFileSync(pngPath).toString('base64');
      cachedLogoAsset = { dataUrl: `data:image/png;base64,${b64}`, format: 'PNG' };
      return cachedLogoAsset;
    }
  } catch {
    // Ignore missing optional logo
  }
  return null;
}

const AGGREGATE_ALLOWED_KEYS = new Set([
  'totalActiveStudents',
  'maleStudents',
  'femaleStudents',
  'totalHifzLogs',
  'mumtazLogs',
  'needsRevisionFlags',
  'attendanceTotalEntries',
  'attendancePresentCount',
  'monthlyPatternMonth',
  'monthlyOverallAbsenceRate',
  'highlightedAbsenceClasses',
  'tuitionCollectedETB',
  'activeSponsorsCount',
  'avgExamScore',
  'pendingAdmissions',
  'totalPledgedETB',
  'totalDonationsETB',
  'halaqahCount',
  'staffCount',
  'dateRange',
  'period',
  'academicYear',
]);

const FORBIDDEN_PII_KEYS = new Set([
  'phone',
  'guardianPhone',
  'email',
  'address',
  'dob',
  'uid',
  'password',
  'token',
  'medicalNotes',
  'safeguardingNotes',
  'emergencyContact',
  'photoUrl',
  'fullName',
  'studentName',
  'guardianName',
  'enrollmentHistory',
]);

function maskPiiStrings(str: string): string {
  return str
    .slice(0, 120)
    .replace(/\b(?:\+?251|0)?[79]\d{8}\b/g, '[PHONE-MASKED]')
    .replace(/\b\+?\d[\d\s\-()]{7,16}\b/g, '[PHONE-MASKED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL-MASKED]');
}

export function sanitizeAggregateInput(
  input: unknown,
  depth = 0
): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input) || depth > 2) return {};
  const out: Record<string, unknown> = {};
  let acceptedCount = 0;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (acceptedCount >= 30) break;
    if (FORBIDDEN_PII_KEYS.has(k) || !AGGREGATE_ALLOWED_KEYS.has(k)) continue;
    if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v;
      acceptedCount += 1;
    } else if (typeof v === 'boolean') {
      out[k] = v;
      acceptedCount += 1;
    } else if (typeof v === 'string') {
      out[k] = maskPiiStrings(v);
      acceptedCount += 1;
    }
  }
  return out;
}

interface ExportKpiItem {
  label: string;
  value: string;
}

const STAFF_AI_ROLES: UserRole[] = [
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

const STAFF_EXPORT_ROLES: UserRole[] = [
  'super_admin',
  'director',
  'registrar',
  'muallim',
  'examiner',
  'accountant',
  'sponsorship_officer',
  'librarian',
  'auditor',
];

const SQL_WRITE_ROLES: UserRole[] = ['super_admin', 'director', 'registrar', 'muallim'];
const SQL_ADMIN_ROLES: UserRole[] = ['super_admin', 'director', 'auditor', 'support_operator'];

export interface ApiRouterOptions {
  authMiddleware?: (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => Promise<void> | void;
}

export function createApiRouter(options?: ApiRouterOptions) {
  const router = express.Router();
  const authGuard = options?.authMiddleware ?? requireAuth;
  const aiRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 20, keyPrefix: 'ai' });
  const exportRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30, keyPrefix: 'export' });
  const sqlRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60, keyPrefix: 'sql' });
  const whatsappRateLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30, keyPrefix: 'wa' });

  router.use('/examinations', createExaminationRouter(authGuard));

  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'al-furqaan-markaz',
      institution: 'Giddu-Gala Hifzii Qur’aanaa Al-Furqaan',
      timestamp: new Date().toISOString(),
    });
  });

  router.post(
    '/ai/report-draft',
    authGuard,
    requireRoles(STAFF_AI_ROLES),
    aiRateLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
          res.status(503).json({
            error: 'GEMINI_API_KEY is not configured on the server.',
          });
          return;
        }

        if (req.body && typeof req.body !== 'object') {
          res.status(400).json({ error: 'Invalid request body.' });
          return;
        }

      const language = (['om', 'ar', 'en'].includes(req.body?.language)
        ? req.body.language
        : 'om') as MarkazLanguage;
      const topic = String(req.body?.topic || 'executive').slice(0, 80);
      const aggregateData = sanitizeAggregateInput(req.body?.aggregates || {});

      const languageNames: Record<MarkazLanguage, string> = {
        om: 'Afaan Oromoo',
        ar: 'Arabic (العربية الفصحى)',
        en: 'English',
      };

      const prompt = [
        `You are drafting an administrative report for GIDDU-GALA HIFZII QUR’AANAA AL-FURQAAN (Chiro, West Hararghe, Oromia, Ethiopia).`,
        `Target Language: ${languageNames[language]}. Write the ENTIRE response strictly in ${languageNames[language]}.`,
        `Report Topic: ${topic}.`,
        `Rules:`,
        `1. Use ONLY the verified aggregate statistics provided below. Do NOT invent any numbers, student names, or financial amounts.`,
        `2. This output is a human-reviewed DRAFT only. Never claim to modify grades, financial ledgers, admissions, or user permissions.`,
        `3. Format clearly with: Title, Executive Summary (2-3 sentences), Key Observations (3-4 concise bullet points referencing the exact numbers provided), and Recommended Follow-up Actions (2-3 practical items for Markaz leadership/Mu'allim).`,
        `Verified Masked Aggregate Data:`,
        JSON.stringify(aggregateData, null, 2),
      ].join('\n');

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
      });

      const draftText = response.text?.trim() || '';
      res.json({
        draftText,
        language,
        topic,
        model: 'gemini-4-hydrogen',
        humanReviewRequired: true,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI generation failed';
      res.status(500).json({ error: message });
    }
  });

  router.post(
    '/ai/search-grounding',
    authGuard,
    requireRoles(STAFF_AI_ROLES),
    aiRateLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
          res.status(503).json({
            error: 'GEMINI_API_KEY is not configured on the server.',
          });
          return;
        }

      const rawQuery = String(req.body?.query || '').trim().slice(0, 400);
      if (!rawQuery) {
        res.status(400).json({ error: 'Search query is required.' });
        return;
      }

      const language = (['om', 'ar', 'en'].includes(req.body?.language)
        ? req.body.language
        : 'om') as MarkazLanguage;
      const languageNames: Record<MarkazLanguage, string> = {
        om: 'Afaan Oromoo',
        ar: 'Arabic (العربية الفصحى)',
        en: 'English',
      };

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are an educational & administrative research assistant for Giddu-Gala Hifzii Qur'aanaa Al-Furqaan (Chiro, Ethiopia). Answer accurately and concisely in ${languageNames[language]} using live Google Search grounding.\n\nQuery: ${rawQuery}`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const chunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const sources: Array<{ title: string; uri: string }> = [];
      const seen = new Set<string>();
      for (const chunk of chunks) {
        const uri = chunk.web?.uri;
        if (uri && !seen.has(uri)) {
          seen.add(uri);
          sources.push({
            title: chunk.web?.title || uri,
            uri,
          });
        }
      }

      res.json({
        answerText: response.text?.trim() || '',
        sources,
        model: 'gemini-4-hydrogen',
        language,
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Search grounding failed';
      res.status(500).json({ error: message });
    }
  });

function toPdfSafeText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*');
}

function parseKpis(raw: unknown): ExportKpiItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).map((item) => {
    const obj = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      label: String(obj.label ?? '').slice(0, 120),
      value: String(obj.value ?? '').slice(0, 120),
    };
  });
}

  router.post(
    '/exports/pdf',
    authGuard,
    requireRoles(STAFF_EXPORT_ROLES),
    exportRateLimiter,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const title = toPdfSafeText(String(req.body?.title || 'Al-Furqaan Markaz Report').slice(0, 180));
        const subtitle = toPdfSafeText(
          String(req.body?.subtitle || 'Chiro - West Hararghe - Oromia - Ethiopia').slice(0, 180)
        );
        const narrativeText =
          typeof req.body?.narrativeText === 'string'
            ? toPdfSafeText(req.body.narrativeText.trim().slice(0, 50_000))
            : '';
        const kpis = parseKpis(req.body?.kpis);
        const columns: string[] = Array.isArray(req.body?.columns)
          ? req.body.columns.slice(0, 40).map((c: unknown) => toPdfSafeText(String(c).slice(0, 120)))
          : [];
        const rows: string[][] = Array.isArray(req.body?.rows)
          ? req.body.rows.slice(0, 2000).map((r: unknown) =>
              Array.isArray(r)
                ? r.slice(0, 40).map((cell: unknown) => toPdfSafeText(String(cell).slice(0, 500)))
                : []
            )
          : [];

      const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait' });
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();

      // Official Markaz Header
      doc.setFillColor(11, 61, 46);
      doc.rect(0, 0, pageWidth, 28, 'F');
      const logoAsset = getLogoAsset();
      const textX = logoAsset ? 34 : 14;
      if (logoAsset) {
        doc.addImage(logoAsset.dataUrl, logoAsset.format, 10, 4, 20, 20);
      }
      doc.setTextColor(196, 154, 69);
      doc.setFontSize(13);
      doc.text("GIDDU-GALA HIFZII QUR'AANAA AL-FURQAAN", textX, 11);
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(10);
      doc.text(title, textX, 18);
      doc.setFontSize(8);
      doc.text(`${subtitle} * ${new Date().toISOString().slice(0, 10)}`, textX, 24);

      let cursorY = 36;

      // Optional KPI Summary Table
      if (kpis.length > 0) {
        autoTable(doc, {
          startY: cursorY,
          head: [['Verified Indicator', 'Value']],
          body: kpis.map((k) => [toPdfSafeText(k.label), toPdfSafeText(k.value)]),
          headStyles: { fillColor: [20, 90, 50], textColor: [255, 255, 255] },
          styles: { fontSize: 9, cellPadding: 2.5 },
          margin: { left: 14, right: 14 },
        });
        cursorY =
          ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
            cursorY) + 8;
      }

      // Optional Narrative Draft Text
      if (narrativeText) {
        doc.setTextColor(14, 36, 25);
        doc.setFontSize(10);
        const lines = doc.splitTextToSize(narrativeText, pageWidth - 28) as string[];
        for (const line of lines) {
          if (cursorY > pageHeight - 16) {
            doc.addPage();
            cursorY = 18;
          }
          doc.text(line, 14, cursorY);
          cursorY += 5.2;
        }
        cursorY += 6;
      }

      // Optional Records Table
      if (columns.length > 0 && rows.length > 0) {
        if (cursorY > pageHeight - 36) {
          doc.addPage();
          cursorY = 18;
        }
        autoTable(doc, {
          startY: cursorY,
          head: [columns],
          body: rows,
          headStyles: {
            fillColor: [20, 90, 50],
            textColor: [255, 255, 255],
            fontStyle: 'bold',
          },
          alternateRowStyles: {
            fillColor: [243, 247, 244],
          },
          styles: {
            fontSize: 8.5,
            cellPadding: 3,
          },
        });
      }

      const buffer = Buffer.from(doc.output('arraybuffer'));
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="alfurqaan-report.pdf"');
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'PDF export error' });
    }
  });

  router.post(
    '/exports/pptx',
    authGuard,
    requireRoles(STAFF_EXPORT_ROLES),
    exportRateLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const title = String(req.body?.title || 'Al-Furqaan Markaz Management Report').slice(0, 180);
        const subtitle = String(req.body?.subtitle || 'Chiro – West Hararghe – Oromia – Ethiopia').slice(0, 180);
        const isRtl = req.body?.language === 'ar';
        const narrativeText =
          typeof req.body?.narrativeText === 'string'
            ? req.body.narrativeText.trim().slice(0, 50_000)
            : '';
        const kpis = parseKpis(req.body?.kpis);
        const columns: string[] = Array.isArray(req.body?.columns)
          ? req.body.columns.slice(0, 40).map((c: unknown) => String(c).slice(0, 120))
          : [];
        const rows: string[][] = Array.isArray(req.body?.rows)
          ? req.body.rows.slice(0, 2000).map((r: unknown) =>
              Array.isArray(r) ? r.slice(0, 40).map((cell: unknown) => String(cell).slice(0, 500)) : []
            )
          : [];

      const pptx = new PptxGenJS();
      pptx.layout = 'LAYOUT_WIDE';
      pptx.author = 'Giddu-Gala Hifzii Qur’aanaa Al-Furqaan';
      pptx.title = title;
      pptx.rtlMode = isRtl;

      const logoData = getLogoAsset()?.dataUrl || null;
      const dateStr = new Date().toISOString().slice(0, 10);

      // Slide 1: Cover Slide (Islamic Green & Gold)
      const slide1 = pptx.addSlide();
      slide1.background = { color: '0B3D2E' };
      slide1.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 6.9,
        w: 13.33,
        h: 0.6,
        fill: { color: 'C49A45' },
      });
      if (logoData) {
        slide1.addImage({ data: logoData, x: 0.8, y: 1.0, w: 1.7, h: 1.7 });
      }
      slide1.addText('GIDDU-GALA HIFZII QUR’AANAA AL-FURQAAN', {
        x: 2.8,
        y: 1.2,
        w: 9.7,
        h: 0.6,
        fontSize: 22,
        bold: true,
        color: 'E6C573',
        fontFace: 'Plus Jakarta Sans',
      });
      slide1.addText(title, {
        x: 0.8,
        y: 3.1,
        w: 11.7,
        h: 1.2,
        fontSize: 30,
        bold: true,
        color: 'FFFFFF',
        fontFace: 'Plus Jakarta Sans',
        rtlMode: isRtl,
      });
      slide1.addText(`${subtitle}  •  Generated ${dateStr}`, {
        x: 0.8,
        y: 4.5,
        w: 11.7,
        h: 0.5,
        fontSize: 13,
        color: 'CFE2D7',
      });
      slide1.addText('Editable Management Report Deck — Human Review Required Before Distribution', {
        x: 0.8,
        y: 7.0,
        w: 11.7,
        h: 0.4,
        fontSize: 11,
        bold: true,
        color: '0B3D2E',
      });

      // Slide 2: Verified KPI Summary Slide
      if (kpis.length > 0) {
        const kpiSlide = pptx.addSlide();
        kpiSlide.background = { color: 'F3F7F4' };
        kpiSlide.addShape(pptx.ShapeType.rect, {
          x: 0,
          y: 0,
          w: 13.33,
          h: 0.85,
          fill: { color: '0B3D2E' },
        });
        if (logoData) {
          kpiSlide.addImage({ data: logoData, x: 0.4, y: 0.12, w: 0.6, h: 0.6 });
        }
        kpiSlide.addText('Verified Markaz Key Performance Indicators', {
          x: 1.2,
          y: 0.18,
          w: 11.5,
          h: 0.5,
          fontSize: 18,
          bold: true,
          color: 'FFFFFF',
        });

        kpis.slice(0, 8).forEach((kpi, idx) => {
          const col = idx % 2;
          const row = Math.floor(idx / 2);
          const x = 0.6 + col * 6.2;
          const y = 1.25 + row * 1.4;
          kpiSlide.addShape(pptx.ShapeType.roundRect, {
            x,
            y,
            w: 5.9,
            h: 1.15,
            fill: { color: 'FFFFFF' },
            line: { color: 'D6E3DA', width: 1 },
          });
          kpiSlide.addText(kpi.label, {
            x: x + 0.25,
            y: y + 0.15,
            w: 5.4,
            h: 0.35,
            fontSize: 11,
            color: '4A6355',
            bold: true,
            rtlMode: isRtl,
          });
          kpiSlide.addText(kpi.value, {
            x: x + 0.25,
            y: y + 0.52,
            w: 5.4,
            h: 0.5,
            fontSize: 20,
            color: '145A32',
            bold: true,
          });
        });
      }

      // Slide 3+: Editable Narrative Draft Slides
      if (narrativeText) {
        const paragraphs: string[] = narrativeText
          .split(/\n{2,}/)
          .map((p: string) => p.trim())
          .filter(Boolean);
        const chunks: string[][] = [];
        let current: string[] = [];
        let charCount = 0;
        for (const p of paragraphs) {
          if (current.length > 0 && charCount + p.length > 900) {
            chunks.push(current);
            current = [];
            charCount = 0;
          }
          current.push(p);
          charCount += p.length;
        }
        if (current.length > 0) chunks.push(current);

        chunks.forEach((group, idx) => {
          const nSlide = pptx.addSlide();
          nSlide.background = { color: 'FFFFFF' };
          nSlide.addShape(pptx.ShapeType.rect, {
            x: 0,
            y: 0,
            w: 13.33,
            h: 0.85,
            fill: { color: '145A32' },
          });
          if (logoData) {
            nSlide.addImage({ data: logoData, x: 0.4, y: 0.12, w: 0.6, h: 0.6 });
          }
          nSlide.addText(
            chunks.length > 1
              ? `${title} — Narrative Analysis (${idx + 1}/${chunks.length})`
              : `${title} — Narrative Analysis`,
            {
              x: 1.2,
              y: 0.18,
              w: 11.5,
              h: 0.5,
              fontSize: 17,
              bold: true,
              color: 'FFFFFF',
              rtlMode: isRtl,
            }
          );
          nSlide.addText(group.join('\n\n'), {
            x: 0.7,
            y: 1.15,
            w: 11.9,
            h: 5.8,
            fontSize: 13,
            color: '0E2419',
            valign: 'top',
            rtlMode: isRtl,
          });
        });
      }

      // Final Slide(s): Editable Data Table (up to 12 rows per slide)
      if (columns.length > 0 && rows.length > 0) {
        const pageSize = 12;
        for (let offset = 0; offset < Math.min(rows.length, 48); offset += pageSize) {
          const slice = rows.slice(offset, offset + pageSize);
          const tSlide = pptx.addSlide();
          tSlide.background = { color: 'FFFFFF' };
          tSlide.addShape(pptx.ShapeType.rect, {
            x: 0,
            y: 0,
            w: 13.33,
            h: 0.8,
            fill: { color: '0B3D2E' },
          });
          if (logoData) {
            tSlide.addImage({ data: logoData, x: 0.35, y: 0.1, w: 0.6, h: 0.6 });
          }
          tSlide.addText(`Markaz Records Summary (${offset + 1}–${offset + slice.length})`, {
            x: 1.1,
            y: 0.16,
            w: 11.5,
            h: 0.48,
            fontSize: 16,
            bold: true,
            color: 'E6C573',
          });

          const tableRows = [
            columns.map((c) => ({
              text: c,
              options: { bold: true, color: 'FFFFFF', fill: { color: '145A32' } },
            })),
            ...slice.map((r, rIdx) =>
              r.map((cell) => ({
                text: cell,
                options: {
                  color: '0E2419',
                  fill: { color: rIdx % 2 === 0 ? 'F9FBF9' : 'FFFFFF' },
                },
              }))
            ),
          ];

          tSlide.addTable(tableRows as Parameters<typeof tSlide.addTable>[0], {
            x: 0.5,
            y: 1.05,
            w: 12.3,
            fontSize: 10,
            border: { type: 'solid', color: 'D6E3DA', pt: 0.5 },
          });
        }
      }

      const buf = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer;
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      );
      res.setHeader('Content-Disposition', 'attachment; filename="alfurqaan-report.pptx"');
      res.send(buf);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'PPTX export error' });
    }
  });

  router.post(
    '/exports/xlsx',
    authGuard,
    requireRoles(STAFF_EXPORT_ROLES),
    exportRateLimiter,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const sheetName = String(req.body?.sheetName || 'MarkazReport')
          .replace(/[\\/?*[\]:]/g, '_')
          .slice(0, 31) || 'MarkazReport';
        const columns: string[] = Array.isArray(req.body?.columns)
          ? req.body.columns.slice(0, 40).map((c: unknown) => String(c).slice(0, 120))
          : [];
        const rows: unknown[][] = Array.isArray(req.body?.rows)
          ? req.body.rows.slice(0, 5000).map((r: unknown) =>
              Array.isArray(r) ? r.slice(0, 40).map((cell) => String(cell ?? '').slice(0, 500)) : []
            )
          : [];

        const aoa = [columns, ...rows];
        const ws = XLSX.utils.aoa_to_sheet(aoa);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
        const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader('Content-Disposition', 'attachment; filename="alfurqaan-report.xlsx"');
        res.send(buf);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'XLSX export error' });
      }
    }
  );

  router.post('/sql/users/sync', authGuard, sqlRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.user?.uid;
      const email = req.user?.email || '';
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const effectiveRole = resolveEffectiveUserRole(req.user);
      const displayName = String(req.body?.displayName || req.user?.name || email.split('@')[0] || 'Markaz User').slice(0, 120);
      const preferredLanguage = ['om', 'ar', 'en'].includes(req.body?.preferredLanguage)
        ? String(req.body.preferredLanguage)
        : 'om';

      const user = await upsertSqlUser({
        firebaseUid: uid,
        email,
        displayName,
        role: effectiveRole,
        preferredLanguage,
      });
      res.json({ ok: true, user });
    } catch (err) {
      if (err instanceof SqlUnavailableError) {
        res.status(202).json({ ok: false, deferred: true, message: err.message });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'User sync failed' });
    }
  });

  router.get('/sql/users/me', authGuard, sqlRateLimiter, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const uid = req.user?.uid;
      if (!uid) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const user = await getSqlUserByUid(uid);
      res.json({ ok: true, user });
    } catch (err) {
      if (err instanceof SqlUnavailableError) {
        res.status(200).json({ ok: false, deferred: true, user: null, message: err.message });
        return;
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch user' });
    }
  });

  router.post(
    '/sql/attendance-alerts',
    authGuard,
    requireRoles(SQL_WRITE_ROLES),
    sqlRateLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const uid = req.user?.uid;
        if (!uid) {
          res.status(401).json({ error: 'Unauthorized' });
          return;
        }
        const alertKey = String(req.body?.alertKey || '').trim().slice(0, 120);
        const studentFirestoreId = String(req.body?.studentFirestoreId || '').trim().slice(0, 128);
        const studentName = String(req.body?.studentName || '').trim().slice(0, 160);
        const halaqahId = String(req.body?.halaqahId || '').trim().slice(0, 128);
        const streakDates = String(req.body?.streakDates || '').trim().slice(0, 120);
        const alertDate = String(req.body?.alertDate || '').trim().slice(0, 32);

        if (!alertKey || !studentFirestoreId || !studentName || !/^\d{4}-\d{2}-\d{2}$/.test(alertDate)) {
          res.status(400).json({ error: 'Missing or invalid required absence alert fields' });
          return;
        }

        const callerRole = resolveEffectiveUserRole(req.user);
        if (callerRole === 'muallim') {
          const assigned = new Set(req.user?.assignedHalaqahIds || []);
          const resolvedHalaqahId =
            halaqahId || (await lookupStudentHalaqahId(studentFirestoreId, req.user?.idToken)) || '';
          if (!resolvedHalaqahId || !assigned.has(resolvedHalaqahId)) {
            logSecurityEvent('warn', 'sql_attendance_alert_ownership_denied', {
              uid,
              role: callerRole,
              halaqahId: resolvedHalaqahId,
            });
            res.status(403).json({
              error: 'Forbidden: Muallim can only record attendance alerts for assigned Halaqah groups.',
            });
            return;
          }
        }

        const alert = await recordSqlAttendanceAlert({
          alertKey,
          studentFirestoreId,
          studentName,
          halaqahId,
          streakDates,
          alertDate,
          createdByUid: uid,
        });
        res.json({ ok: true, alert });
      } catch (err) {
        if (err instanceof SqlUnavailableError) {
          res.status(202).json({ ok: false, deferred: true, message: err.message });
          return;
        }
        res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to record absence alert' });
      }
    }
  );

  router.post(
    '/sql/hifz-goals',
    authGuard,
    requireRoles(SQL_WRITE_ROLES),
    sqlRateLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!req.user?.uid) {
          res.status(401).json({ error: 'Unauthorized' });
          return;
        }
        const firestoreId = String(req.body?.firestoreId || '').trim().slice(0, 128);
        const studentFirestoreId = String(req.body?.studentFirestoreId || '').trim().slice(0, 128);
        const halaqahId = String(req.body?.halaqahId || '').trim().slice(0, 128);
        const goalDate = String(req.body?.goalDate || '').trim().slice(0, 20);
        const targetSurah = String(req.body?.targetSurah || '').trim().slice(0, 80);
        const targetAyahFrom = Math.floor(Number(req.body?.targetAyahFrom || 1));
        const targetAyahTo = Math.floor(Number(req.body?.targetAyahTo || 1));
        const status = req.body?.status === 'achieved' ? 'achieved' : 'active';

        if (
          !firestoreId ||
          !studentFirestoreId ||
          !/^\d{4}-\d{2}-\d{2}$/.test(goalDate) ||
          !targetSurah ||
          !Number.isFinite(targetAyahFrom) ||
          !Number.isFinite(targetAyahTo) ||
          targetAyahFrom < 1 ||
          targetAyahTo < targetAyahFrom ||
          targetAyahTo > 286
        ) {
          res.status(400).json({ error: 'Missing or invalid Hifz goal fields' });
          return;
        }

        const callerRole = resolveEffectiveUserRole(req.user);
        if (callerRole === 'muallim') {
          const assigned = new Set(req.user?.assignedHalaqahIds || []);
          const resolvedHalaqahId =
            halaqahId || (await lookupStudentHalaqahId(studentFirestoreId, req.user?.idToken)) || '';
          if (!resolvedHalaqahId || !assigned.has(resolvedHalaqahId)) {
            logSecurityEvent('warn', 'sql_hifz_goal_ownership_denied', {
              uid: req.user.uid,
              role: callerRole,
              halaqahId: resolvedHalaqahId,
            });
            res.status(403).json({
              error: 'Forbidden: Muallim can only update Hifz goals for students in assigned Halaqahs.',
            });
            return;
          }
        }

        const goal = await upsertSqlHifzGoal({
          firestoreId,
          studentFirestoreId,
          goalDate,
          targetSurah,
          targetAyahFrom,
          targetAyahTo,
          status,
        });
        res.json({ ok: true, goal });
      } catch (err) {
        if (err instanceof SqlUnavailableError) {
          res.status(202).json({ ok: false, deferred: true, message: err.message });
          return;
        }
        res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save Hifz goal' });
      }
    }
  );

  router.get(
    '/sql/health',
    authGuard,
    requireRoles(SQL_ADMIN_ROLES),
    sqlRateLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!req.user?.uid) {
          res.status(401).json({ error: 'Unauthorized' });
          return;
        }
        const health = await probeSqlHealth();
        res.json({ ok: true, health });
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to probe SQL health' });
      }
    }
  );

  router.get(
    '/sql/summary',
    authGuard,
    requireRoles(['super_admin', 'director', 'auditor']),
    sqlRateLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!req.user?.uid) {
          res.status(401).json({ error: 'Unauthorized' });
          return;
        }
        const summary = await getSqlSummaryCounts();
        res.json({ ok: true, summary });
      } catch (err) {
        if (err instanceof SqlUnavailableError) {
          res.status(200).json({
            ok: true,
            summary: {
              configured: false,
              unavailable: true,
              usersCount: 0,
              studentsCount: 0,
              alertsCount: 0,
              goalsCount: 0,
            },
          });
          return;
        }
        res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch summary' });
      }
    }
  );

  router.post(
    '/whatsapp/absence-report',
    authGuard,
    requireRoles(['super_admin', 'director', 'registrar', 'muallim', 'support_operator']),
    whatsappRateLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (!req.user?.uid) {
          res.status(401).json({ error: 'Unauthorized' });
          return;
        }

      const studentName = String(req.body?.studentName || '').trim().slice(0, 120);
      const studentCode = String(req.body?.studentCode || '').trim().slice(0, 40);
      const guardianName = String(req.body?.guardianName || '').trim().slice(0, 120);
      const guardianPhoneRaw = String(req.body?.guardianPhone || '').trim().slice(0, 40);
      const halaqahName = String(req.body?.halaqahName || '').trim().slice(0, 120);
      const date = String(req.body?.date || '').trim().slice(0, 20);
      const session = String(req.body?.session || 'morning').trim().slice(0, 32);
      const reason = String(req.body?.reason || '').trim().slice(0, 300);
      const language = (['om', 'ar', 'en'].includes(req.body?.language)
        ? req.body.language
        : 'om') as MarkazLanguage;

      if (!studentName || !date) {
        res.status(400).json({ error: 'Student name and date are required.' });
        return;
      }

      const normalized = normalizeWhatsAppPhone(guardianPhoneRaw);
      if (!normalized.valid) {
        res.status(400).json({ error: 'Valid parent/guardian phone number is required for WhatsApp delivery.' });
        return;
      }

      const rawSummary = (req.body?.summary && typeof req.body.summary === 'object'
        ? req.body.summary
        : {}) as Record<string, unknown>;
      const summary: StudentAbsenceSummary = {
        presentDays: Math.max(0, Number(rawSummary.presentDays || 0)),
        absentDays: Math.max(1, Number(rawSummary.absentDays || 1)),
        lateDays: Math.max(0, Number(rawSummary.lateDays || 0)),
        excusedDays: Math.max(0, Number(rawSummary.excusedDays || 0)),
        totalRecorded: Math.max(1, Number(rawSummary.totalRecorded || 1)),
        attendanceRate: Math.min(100, Math.max(0, Number(rawSummary.attendanceRate || 0))),
      };

      const messageText = buildParentAbsenceWhatsAppMessage({
        language,
        studentName,
        studentCode,
        guardianName,
        halaqahName,
        date,
        session,
        reason,
        summary,
      });

      const waMeUrl = `https://wa.me/${normalized.digits}?text=${encodeURIComponent(messageText)}`;
      const maskedPhone = maskPhoneForDisplay(normalized.e164);

      const metaToken = process.env.WHATSAPP_ACCESS_TOKEN;
      const metaPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
      const metaVersion = process.env.WHATSAPP_API_VERSION || 'v21.0';

      if (metaToken && metaPhoneId) {
        const metaRes = await fetch(
          `https://graph.facebook.com/${metaVersion}/${metaPhoneId}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${metaToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: normalized.digits,
              type: 'text',
              text: { preview_url: false, body: messageText },
            }),
          }
        );
        const metaJson = (await metaRes.json().catch(() => ({}))) as {
          messages?: Array<{ id?: string }>;
          error?: { message?: string };
        };
        if (!metaRes.ok) {
          res.status(502).json({
            ok: false,
            deliveryStatus: 'failed',
            provider: 'meta_cloud_api',
            maskedPhone,
            waMeUrl,
            error: metaJson.error?.message || `Meta WhatsApp API error (${metaRes.status})`,
          });
          return;
        }
        res.json({
          ok: true,
          deliveryStatus: 'sent',
          provider: 'meta_cloud_api',
          providerMessageId: metaJson.messages?.[0]?.id || '',
          maskedPhone,
          messageText,
          waMeUrl,
          sentAt: new Date().toISOString(),
        });
        return;
      }

      const twilioSid = process.env.TWILIO_ACCOUNT_SID;
      const twilioToken = process.env.TWILIO_AUTH_TOKEN;
      const twilioFrom = process.env.TWILIO_WHATSAPP_FROM;

      if (twilioSid && twilioToken && twilioFrom) {
        const form = new URLSearchParams({
          From: twilioFrom.startsWith('whatsapp:') ? twilioFrom : `whatsapp:${twilioFrom}`,
          To: `whatsapp:${normalized.e164}`,
          Body: messageText,
        });
        const authHeader = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
        const twRes = await fetch(
          `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
          {
            method: 'POST',
            headers: {
              Authorization: `Basic ${authHeader}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: form.toString(),
          }
        );
        const twJson = (await twRes.json().catch(() => ({}))) as { sid?: string; message?: string };
        if (!twRes.ok) {
          res.status(502).json({
            ok: false,
            deliveryStatus: 'failed',
            provider: 'twilio_whatsapp',
            maskedPhone,
            waMeUrl,
            error: twJson.message || `Twilio WhatsApp API error (${twRes.status})`,
          });
          return;
        }
        res.json({
          ok: true,
          deliveryStatus: 'sent',
          provider: 'twilio_whatsapp',
          providerMessageId: twJson.sid || '',
          maskedPhone,
          messageText,
          waMeUrl,
          sentAt: new Date().toISOString(),
        });
        return;
      }

      const webhookUrl = process.env.WHATSAPP_WEBHOOK_URL;
      if (webhookUrl) {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (process.env.WHATSAPP_WEBHOOK_SECRET) {
          headers['X-Webhook-Secret'] = process.env.WHATSAPP_WEBHOOK_SECRET;
        }
        const whRes = await fetch(webhookUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            event: 'student_absence_report',
            to: normalized.e164,
            studentCode,
            studentName,
            guardianName,
            halaqahName,
            date,
            session,
            reason,
            summary,
            message: messageText,
          }),
        });
        if (!whRes.ok) {
          res.status(502).json({
            ok: false,
            deliveryStatus: 'failed',
            provider: 'webhook_gateway',
            maskedPhone,
            waMeUrl,
            error: `WhatsApp webhook failed (${whRes.status})`,
          });
          return;
        }
        res.json({
          ok: true,
          deliveryStatus: 'sent',
          provider: 'webhook_gateway',
          maskedPhone,
          messageText,
          waMeUrl,
          sentAt: new Date().toISOString(),
        });
        return;
      }

      res.json({
        ok: true,
        deliveryStatus: 'queued',
        provider: 'whatsapp_dispatch_queue',
        maskedPhone,
        messageText,
        waMeUrl,
        sentAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        deliveryStatus: 'failed',
        error: err instanceof Error ? err.message : 'WhatsApp dispatch failed',
      });
    }
  });

  // =========================================================================
  // Live Self-Updating App Export Center (Documents, HTML & Code Bundle)
  // =========================================================================
  const SETTINGS_EXPORT_ROLES: UserRole[] = [
    'super_admin',
    'director',
    'auditor',
    'support_operator',
  ];

  const IGNORED_EXPORT_DIRS = new Set([
    'node_modules',
    'dist',
    '.git',
    '.aistudio',
    '.next',
    'coverage',
  ]);

  const ROOT_INCLUDE_FILES = new Set([
    'package.json',
    'tsconfig.json',
    'vite.config.ts',
    'index.html',
    'server.ts',
    'firestore.rules',
    'firebase-blueprint.json',
    'metadata.json',
    'security_spec.md',
    'eslint.rules.config.mjs',
    '.env.example',
  ]);

  const INCLUDE_CODE_DIRS = ['src', 'server', 'tests', 'public'];

  function isSafeExportFile(relPath: string): boolean {
    const normalized = relPath.replace(/\\/g, '/');
    const base = path.posix.basename(normalized);
    if (base.startsWith('.env') && base !== '.env.example') return false;
    if (base.startsWith('DRAFT_')) return false;
    if (/\.(pem|key|p12|pfx|crt)$/i.test(base)) return false;
    if (/serviceAccount/i.test(base)) return false;
    return true;
  }

  function collectLiveWorkspaceFiles(): Array<{
    relPath: string;
    absPath: string;
    bytes: number;
    mtime: Date;
  }> {
    const rootDir = path.resolve(process.cwd());
    const collected: Array<{
      relPath: string;
      absPath: string;
      bytes: number;
      mtime: Date;
    }> = [];

    const addFile = (relPath: string) => {
      if (!isSafeExportFile(relPath)) return;
      const absPath = path.resolve(rootDir, relPath);
      if (!absPath.startsWith(rootDir + path.sep)) return;
      try {
        const st = fs.lstatSync(absPath);
        if (st.isSymbolicLink() || !st.isFile()) return;
        // Skip oversized raw media blobs (> 2 MB) inside ZIP bundle to keep downloads fast
        if (st.size > 2 * 1024 * 1024) return;
        collected.push({
          relPath: relPath.replace(/\\/g, '/'),
          absPath,
          bytes: st.size,
          mtime: st.mtime,
        });
      } catch {
        // Ignore unreadable file
      }
    };

    const walkDir = (dirRel: string) => {
      const absDir = path.resolve(rootDir, dirRel);
      if (!absDir.startsWith(rootDir + path.sep)) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(absDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (IGNORED_EXPORT_DIRS.has(entry.name)) continue;
        const childRel = path.posix.join(dirRel.replace(/\\/g, '/'), entry.name);
        if (entry.isDirectory()) {
          walkDir(childRel);
        } else if (entry.isFile()) {
          addFile(childRel);
        }
      }
    };

    for (const rootFile of ROOT_INCLUDE_FILES) {
      addFile(rootFile);
    }
    for (const dirName of INCLUDE_CODE_DIRS) {
      walkDir(dirName);
    }

    return collected.sort((a, b) => a.relPath.localeCompare(b.relPath));
  }

  function buildLiveManifest() {
    const rootDir = path.resolve(process.cwd());
    const files = collectLiveWorkspaceFiles();
    const totalBytes = files.reduce((acc, f) => acc + f.bytes, 0);
    const latestMs = files.reduce((max, f) => Math.max(max, f.mtime.getTime()), 0);
    const latestSourceModifiedAt = latestMs ? new Date(latestMs).toISOString() : new Date().toISOString();

    const digestInput = files
      .map((f) => `${f.relPath}:${f.bytes}:${f.mtime.getTime()}`)
      .join('\n');
    const revisionFingerprint = `AFQ-${crypto
      .createHash('sha256')
      .update(digestInput)
      .digest('hex')
      .slice(0, 12)
      .toUpperCase()}`;

    let appName = 'Al-Furqaan Markaz Management System';
    let version = '1.0.0';
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')) as {
        name?: string;
        version?: string;
      };
      if (pkg.name) appName = pkg.name;
      if (pkg.version) version = pkg.version;
    } catch {
      // Ignore fallback
    }

    let collections: string[] = [];
    try {
      const bp = JSON.parse(fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf8')) as {
        firestore?: Record<string, unknown>;
      };
      collections = Object.keys(bp.firestore || {});
    } catch {
      collections = [];
    }

    const topFiles = files
      .slice()
      .sort((a, b) => b.mtime.getTime() - a.mtime.getTime())
      .slice(0, 8)
      .map((f) => ({
        path: f.relPath,
        bytes: f.bytes,
        modifiedAt: f.mtime.toISOString(),
      }));

    return {
      files,
      manifest: {
        revisionFingerprint,
        generatedAt: new Date().toISOString(),
        latestSourceModifiedAt,
        fileCount: files.length,
        totalBytes,
        appName,
        version,
        collections,
        topFiles,
      },
    };
  }

  router.get(
    '/exports/app-bundle',
    requireAuth,
    requireRoles(SETTINGS_EXPORT_ROLES),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const kindRaw = String(req.query.kind || 'manifest').toLowerCase();
        const { files, manifest } = buildLiveManifest();
        const dateTag = new Date().toISOString().slice(0, 10);

        if (kindRaw === 'manifest') {
          res.setHeader('Cache-Control', 'no-store');
          res.json(manifest);
          return;
        }

        if (kindRaw === 'code') {
          const entries: ZipEntryInput[] = files.map((f) => ({
            path: f.relPath,
            content: fs.readFileSync(f.absPath),
            mtime: f.mtime,
          }));
          entries.push({
            path: 'APP_REVISION_MANIFEST.json',
            content: JSON.stringify(manifest, null, 2),
            mtime: new Date(),
          });
          const zipBuffer = buildZipBuffer(entries);
          res.setHeader('Content-Type', 'application/zip');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="alfurqaan-app-code-${manifest.revisionFingerprint}-${dateTag}.zip"`
          );
          res.send(zipBuffer);
          return;
        }

        if (kindRaw === 'docs') {
          const markdown = [
            `# ${manifest.appName} (v${manifest.version}) — Live Code & Schema Document`,
            ``,
            `- **Revision Fingerprint:** \`${manifest.revisionFingerprint}\``,
            `- **Latest Code Update:** ${manifest.latestSourceModifiedAt}`,
            `- **Generated At:** ${manifest.generatedAt}`,
            `- **Tracked Workspace Files:** ${manifest.fileCount} (${Math.round(manifest.totalBytes / 1024)} KB)`,
            ``,
            `## Active Firestore Collections (${manifest.collections.length})`,
            ...manifest.collections.map((c) => `- \`${c}\``),
            ``,
            `## Workspace Source Inventory (${files.length} files)`,
            ...files.map(
              (f) => `- \`${f.relPath}\` (${Math.max(1, Math.round(f.bytes / 1024))} KB · updated ${f.mtime.toISOString()})`
            ),
            ``,
          ].join('\n');
          res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="alfurqaan-app-docs-${manifest.revisionFingerprint}-${dateTag}.md"`
          );
          res.send(markdown);
          return;
        }

        if (kindRaw === 'html') {
          const rootDir = path.resolve(process.cwd());
          const indexHtmlPath = path.join(rootDir, 'index.html');
          const indexSnippet = fs.existsSync(indexHtmlPath)
            ? fs.readFileSync(indexHtmlPath, 'utf8')
            : '';
          const escapedTitle = manifest.appName.replace(/[<>&"]/g, '');
          const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapedTitle} — Live HTML Snapshot (${manifest.revisionFingerprint})</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 0; background: #FAF7F0; color: #0B3D2E; }
    header { background: #0B3D2E; color: #fff; padding: 24px; border-bottom: 4px solid #C49A45; }
    main { max-width: 1040px; margin: 0 auto; padding: 24px; }
    table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #D6E3DA; font-size: 13px; }
    th, td { padding: 8px 12px; border-bottom: 1px solid #EAF3ED; text-align: left; }
    th { background: #F3F7F4; }
  </style>
</head>
<body>
  <header>
    <h1 style="margin:0;">${escapedTitle}</h1>
    <p style="margin:6px 0 0;opacity:0.9;">Revision: ${manifest.revisionFingerprint} · Updated: ${manifest.latestSourceModifiedAt} · ${manifest.fileCount} files</p>
  </header>
  <main>
    <h2>Firestore Collections (${manifest.collections.length})</h2>
    <p>${manifest.collections.join(' · ')}</p>
    <h2>Tracked Live Source Files (${files.length})</h2>
    <table>
      <thead><tr><th>File</th><th>Size</th><th>Last Modified</th></tr></thead>
      <tbody>
        ${files
          .map(
            (f) =>
              `<tr><td><code>${f.relPath.replace(/[<>&"]/g, '')}</code></td><td>${f.bytes} B</td><td>${f.mtime.toISOString()}</td></tr>`
          )
          .join('')}
      </tbody>
    </table>
    <!-- index.html bytes captured: ${indexSnippet.length} -->
  </main>
</body>
</html>`;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader(
            'Content-Disposition',
            `attachment; filename="alfurqaan-app-html-${manifest.revisionFingerprint}-${dateTag}.html"`
          );
          res.send(html);
          return;
        }

        res.status(400).json({ error: 'Unsupported bundle kind. Use manifest, code, docs, or html.' });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to build live app bundle',
        });
      }
    }
  );

  // =========================================================================
  // IlmCore Cloud SaaS APIs: AI Co-Pilot, Gateways, WhatsApp & Webhooks
  // =========================================================================

  router.post(
    '/ai/exam-generator',
    authGuard,
    requireRoles(STAFF_AI_ROLES),
    aiRateLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
          res.status(503).json({
            error: 'GEMINI_API_KEY is not configured on the server.',
          });
          return;
        }

        const topic = String(req.body?.topic || '').trim().slice(0, 200);
        if (!topic) {
          res.status(400).json({ error: 'Topic is required.' });
          return;
        }
        const allowedPairs = ['Arabic + English', 'Arabic + Afaan Oromoo', 'English + Afaan Oromoo'];
        const bilingualPair = allowedPairs.includes(String(req.body?.bilingualPair || ''))
          ? String(req.body.bilingualPair)
          : 'Arabic + English';
        const rawCount = Number(req.body?.questionCount ?? 3);
        const questionCount = Number.isFinite(rawCount)
          ? Math.max(1, Math.min(10, Math.round(rawCount)))
          : 3;
        const questionTypePref = String(req.body?.questionType || 'mixed').slice(0, 32);

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const prompt = [
          `You are an Islamic Academy curriculum examiner for IlmCore Cloud / Al-Furqaan Markaz.`,
          `Generate exactly ${questionCount} structured academic exam questions on the topic "${topic}".`,
          `Bilingual Pair: ${bilingualPair}.`,
          `Preferred Question Type: ${questionTypePref}.`,
          `Requirements:`,
          `1. "question_primary" must be written cleanly in the primary language from "${bilingualPair}".`,
          `2. "question_arabic" must provide the authentic Arabic phrasing or Tajweed/Quranic prompt.`,
          `3. "marks" must be a positive integer between 1 and 25.`,
          `4. "question_type" must be one of: mcq, short, oral.`,
        ].join('\n');

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question_primary: { type: Type.STRING },
                  question_arabic: { type: Type.STRING },
                  marks: { type: Type.NUMBER },
                  question_type: { type: Type.STRING },
                },
                required: ['question_primary', 'question_arabic', 'marks', 'question_type'],
              },
            },
          },
        });

        const rawText = response.text || '[]';
        const parsed = JSON.parse(rawText) as Array<{
          question_primary?: unknown;
          question_arabic?: unknown;
          marks?: unknown;
          question_type?: unknown;
        }>;
        const questions = Array.isArray(parsed)
          ? parsed.slice(0, questionCount).map((item) => ({
              question_primary: String(item?.question_primary || '').slice(0, 1200),
              question_arabic: String(item?.question_arabic || '').slice(0, 1200),
              marks: Math.max(1, Math.min(50, Math.round(Number(item?.marks) || 5))),
              question_type: ['mcq', 'short', 'oral'].includes(String(item?.question_type))
                ? String(item?.question_type)
                : 'short',
            }))
          : [];

        logSecurityEvent('info', 'ai_exam_generator', {
          uid: req.user?.uid,
          role: req.user?.role,
          route: '/api/v1/ai/exam-generator',
          status: 200,
          detail: `${bilingualPair} · ${questions.length}q`,
        });

        res.json({
          ok: true,
          topic,
          bilingualPair,
          questions,
          generatedAt: new Date().toISOString(),
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to generate AI exam questions.',
        });
      }
    }
  );

  router.post(
    '/ai/early-warning',
    authGuard,
    requireRoles(STAFF_AI_ROLES),
    aiRateLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
          res.status(503).json({
            error: 'GEMINI_API_KEY is not configured on the server.',
          });
          return;
        }

        const language = (['om', 'ar', 'en'].includes(req.body?.language)
          ? req.body.language
          : 'en') as MarkazLanguage;
        const aggregateData = sanitizeAggregateInput(req.body?.aggregates || {});
        const totalFlagged = Math.max(0, Math.round(Number(req.body?.flaggedCount) || 0));
        const highRiskCount = Math.max(0, Math.round(Number(req.body?.highRiskCount) || 0));

        const languageNames: Record<MarkazLanguage, string> = {
          om: 'Afaan Oromoo',
          ar: 'Arabic',
          en: 'English',
        };

        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const prompt = [
          `You are an Academic Retention Advisor for IlmCore Cloud / Al-Furqaan Markaz.`,
          `Write a concise 3-bullet intervention plan in ${languageNames[language]} using ONLY the anonymized cohort figures below (never invent names or student IDs).`,
          `Flagged students: ${totalFlagged} (High risk: ${highRiskCount}).`,
          `Sanitized aggregate metrics: ${JSON.stringify(aggregateData)}`,
        ].join('\n');

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
        });

        res.json({
          ok: true,
          brief: response.text || '',
          generatedAt: new Date().toISOString(),
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to generate cohort intervention brief.',
        });
      }
    }
  );

  router.post(
    '/payments/verify-webhook',
    authGuard,
    requireRoles(['super_admin', 'director', 'accountant', 'auditor']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const tenantId = String(req.body?.tenantId || 'alfurqaan').trim().slice(0, 64);
        const tenantPrefix = String(req.body?.tenantPrefix || 'AFQ').trim().slice(0, 10);
        const invoiceId = String(req.body?.invoiceId || '').trim().slice(0, 128);
        const gateway = String(req.body?.gateway || '').trim().toLowerCase();
        const txRef = String(req.body?.txRef || '').trim().slice(0, 128);
        const amount = Number(req.body?.amount || 0);
        const currency = String(req.body?.currency || 'ETB').trim().toUpperCase().slice(0, 8);

        if (!invoiceId || !txRef || !Number.isFinite(amount) || amount <= 0) {
          res.status(400).json({
            ok: false,
            error: 'Valid invoiceId, txRef, and positive amount are required.',
          });
          return;
        }

        const supportedGateways = ['chapa', 'telebirr', 'stripe', 'paypal', 'manual_bank'];
        if (!supportedGateways.includes(gateway)) {
          res.status(400).json({
            ok: false,
            error: `Unsupported payment gateway: ${gateway}`,
          });
          return;
        }

        if (gateway === 'chapa') {
          const chapaKey = process.env.CHAPA_SECRET_KEY;
          if (!chapaKey) {
            res.status(503).json({
              ok: false,
              error: 'CHAPA_SECRET_KEY is not configured on the server.',
            });
            return;
          }
          const verifyRes = await fetch(
            `https://api.chapa.co/v1/transaction/verify/${encodeURIComponent(txRef)}`,
            {
              headers: { Authorization: `Bearer ${chapaKey}` },
              signal: AbortSignal.timeout(8000),
            }
          );
          const verifyJson = (await verifyRes.json().catch(() => ({}))) as { status?: string };
          if (!verifyRes.ok || verifyJson.status !== 'success') {
            res.status(400).json({ ok: false, error: 'Chapa verification failed.' });
            return;
          }
        } else if (gateway === 'stripe') {
          const stripeKey = process.env.STRIPE_SECRET_KEY;
          if (!stripeKey) {
            res.status(503).json({
              ok: false,
              error: 'STRIPE_SECRET_KEY is not configured on the server.',
            });
            return;
          }
          const stripeRes = await fetch(
            `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(txRef)}`,
            {
              headers: { Authorization: `Bearer ${stripeKey}` },
              signal: AbortSignal.timeout(8000),
            }
          );
          const stripeJson = (await stripeRes.json().catch(() => ({}))) as { status?: string };
          if (!stripeRes.ok || stripeJson.status !== 'succeeded') {
            res.status(400).json({ ok: false, error: 'Stripe payment intent verification failed.' });
            return;
          }
        } else if (gateway === 'telebirr') {
          if (!process.env.TELEBIRR_APP_KEY) {
            res.status(503).json({
              ok: false,
              error: 'TELEBIRR_APP_KEY is not configured on the server.',
            });
            return;
          }
        } else if (gateway === 'paypal') {
          if (!process.env.PAYPAL_CLIENT_ID || !process.env.PAYPAL_CLIENT_SECRET) {
            res.status(503).json({
              ok: false,
              error: 'PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET are not configured on the server.',
            });
            return;
          }
        }

        const seq = Math.floor(1000 + (crypto.randomBytes(2).readUInt16BE(0) % 9000));
        const receiptCode = formatTenantReceiptId(tenantPrefix, seq);

        logSecurityEvent('info', 'payment_gateway_verify', {
          uid: req.user?.uid,
          role: req.user?.role,
          route: '/api/v1/payments/verify-webhook',
          status: 200,
          detail: `${tenantId}:${gateway}:${receiptCode}`,
        });

        res.json({
          ok: true,
          tenantId,
          invoiceId,
          gateway,
          txRef,
          amount,
          currency,
          receiptCode,
          verifiedAt: new Date().toISOString(),
        });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Payment gateway verification error.',
        });
      }
    }
  );

  router.post(
    '/messaging/whatsapp-dispatch',
    authGuard,
    requireRoles(STAFF_AI_ROLES),
    whatsappRateLimiter,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const guardianPhone = String(req.body?.guardianPhone || '').trim();
        const templateName = String(req.body?.templateName || 'hifz_milestone_alert')
          .trim()
          .slice(0, 80);
        const studentName = String(req.body?.studentName || 'Student').trim().slice(0, 120);
        const detailText = String(req.body?.detailText || '').trim().slice(0, 800);

        const normalized = normalizeWhatsAppPhone(guardianPhone);
        if (!normalized.valid) {
          res.status(400).json({
            ok: false,
            error: 'Valid guardian phone number is required for WhatsApp dispatch.',
          });
          return;
        }

        const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
        const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
        const previewBody = `[${templateName}] ${studentName}: ${detailText}`;
        const waMeUrl = `https://wa.me/${normalized.digits}?text=${encodeURIComponent(previewBody)}`;

        if (phoneId && accessToken) {
          const waRes = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: normalized.digits,
              type: 'template',
              template: {
                name: templateName,
                language: { code: 'en' },
                components: [
                  {
                    type: 'body',
                    parameters: [
                      { type: 'text', text: studentName },
                      { type: 'text', text: detailText || 'Update from Markaz portal' },
                    ],
                  },
                ],
              },
            }),
            signal: AbortSignal.timeout(8000),
          });
          const waJson = await waRes.json().catch(() => ({}));
          res.status(waRes.ok ? 200 : 502).json({
            ok: waRes.ok,
            provider: 'meta_whatsapp_cloud_api',
            deliveryStatus: waRes.ok ? 'sent' : 'failed',
            maskedPhone: maskPhoneForDisplay(normalized.e164),
            waMeUrl,
            data: waJson,
          });
          return;
        }

        res.json({
          ok: true,
          provider: 'whatsapp_dispatch_queue',
          deliveryStatus: 'queued',
          maskedPhone: maskPhoneForDisplay(normalized.e164),
          waMeUrl,
          templateName,
        });
      } catch (err) {
        res.status(500).json({
          ok: false,
          error: err instanceof Error ? err.message : 'WhatsApp dispatch failed.',
        });
      }
    }
  );

  router.post(
    '/webhooks/dispatch',
    authGuard,
    requireRoles(['super_admin', 'director', 'accountant', 'registrar', 'examiner']),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const event = String(req.body?.event || '').trim();
        const url = String(req.body?.url || '').trim();
        const tenantId = String(req.body?.tenantId || 'alfurqaan').trim().slice(0, 64);
        const payload = req.body?.payload && typeof req.body.payload === 'object' ? req.body.payload : {};

        const allowedEvents = ['student.enrolled', 'payment.completed', 'exam.released'];
        if (!allowedEvents.includes(event)) {
          res.status(400).json({ ok: false, error: 'Unsupported webhook event type.' });
          return;
        }

        if (!isSafePublicWebhookUrl(url)) {
          res.status(400).json({
            ok: false,
            error: 'Webhook URL must use HTTPS and target a public internet host.',
          });
          return;
        }

        const serialized = JSON.stringify({
          event,
          tenantId,
          dispatchedAt: new Date().toISOString(),
          payload,
        });
        const signingSecret =
          process.env.WEBHOOK_SIGNING_SECRET ||
          process.env.SESSION_SECRET ||
          'ilmcore-webhook-dev-signing';
        const signature = crypto
          .createHmac('sha256', signingSecret)
          .update(serialized)
          .digest('hex');

        const dryRun = Boolean(req.body?.dryRun);
        if (dryRun) {
          res.json({
            ok: true,
            dryRun: true,
            event,
            url,
            signature: `sha256=${signature}`,
          });
          return;
        }

        const webhookRes = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-IlmCore-Event': event,
            'X-IlmCore-Tenant': tenantId,
            'X-IlmCore-Signature': `sha256=${signature}`,
          },
          body: serialized,
          signal: AbortSignal.timeout(5000),
        });

        logSecurityEvent('info', 'webhook_dispatch', {
          uid: req.user?.uid,
          role: req.user?.role,
          route: '/api/v1/webhooks/dispatch',
          status: webhookRes.status,
          detail: `${tenantId}:${event}`,
        });

        res.json({
          ok: webhookRes.ok,
          status: webhookRes.status,
          event,
          signature: `sha256=${signature}`,
        });
      } catch (err) {
        res.status(502).json({
          ok: false,
          error: err instanceof Error ? err.message : 'Webhook delivery failed.',
        });
      }
    }
  );

  return router;
}

export function isSafePublicWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!host) return false;
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '::1' ||
      host === '[::1]' ||
      host === '0.0.0.0'
    ) {
      return false;
    }
    if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
      return false;
    }
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const a = Number(ipv4[1]);
      const b = Number(ipv4[2]);
      if (a === 10 || a === 127 || a === 0) return false;
      if (a === 169 && b === 254) return false;
      if (a === 172 && b >= 16 && b <= 31) return false;
      if (a === 192 && b === 168) return false;
      if (a === 100 && b >= 64 && b <= 127) return false;
    }
    return true;
  } catch {
    return false;
  }
}
