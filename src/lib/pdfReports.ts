import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  computeStudentExamPerformanceReport,
  type StudentExamPerformanceReportData,
} from '../shared/examAnalytics.ts';
import { buildVerificationCode } from '../shared/examEngine.ts';
import {
  buildBuusiiLedgerRows,
  buildStudentFeeLedgerRows,
  computeSeparatedFinanceMetrics,
  gregorianToEthiopian,
} from '../shared/ethiopianCalendar.ts';
import {
  computeStaffAttendanceAndPerformanceTrends,
  formatETB,
  resolveStudentVisualAssets,
  todayISOEthiopia,
  type MonthlyGuardianProgressReport,
  type StaffAttendancePerformanceAnalytics,
} from '../shared/quranData.ts';
import type {
  StudentFinancialStatement,
  StudentTranscriptSummary,
} from '../shared/quranData.ts';
import type {
  AssetItem,
  AttendanceRecord,
  Certificate,
  Donation,
  ExamAttempt,
  ExamBlueprint,
  ExamRecord,
  FeePlan,
  HifzLog,
  Invoice,
  MarkazLanguage,
  Payment,
  Pledge,
  Sponsor,
  StaffMember,
  Student,
  StudentDocument,
  TeacherEvaluation,
} from '../shared/types.ts';

import { generateQrDataUrl } from './reportArchiveService.ts';

let cachedCrestDataUrl: string | null = null;
let cachedCertTemplateDataUrl: string | null = null;

async function fetchAssetAsDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Failed to read asset ${url}`));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function getCrestDataUrl(): Promise<string | null> {
  if (cachedCrestDataUrl) return cachedCrestDataUrl;
  const loaded = await fetchAssetAsDataUrl('/assets/aistudio/loog_6003b99d.jpg');
  if (loaded) cachedCrestDataUrl = loaded;
  return loaded;
}

async function getCertificateTemplateDataUrl(): Promise<string | null> {
  if (cachedCertTemplateDataUrl) return cachedCertTemplateDataUrl;
  const loaded = await fetchAssetAsDataUrl(
    '/assets/aistudio/certificate_with_signatures__1__1337942d.png'
  );
  if (loaded) cachedCertTemplateDataUrl = loaded;
  return loaded;
}

function renderArabicTextCanvasDataUrl(text: string): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 76;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#FAF7F0';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#182430';
    ctx.font = 'bold 31px "Noto Naskh Arabic", "Amiri", "Tahoma", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function mapGradeToArabicLabel(grade: string): string {
  const g = (grade || '').toLowerCase();
  if (g.includes('mumtaz') || g.includes('excellent')) return 'ممتاز';
  if (g.includes('jayyid jiddan') || g.includes('very good')) return 'جيد جداً';
  if (g.includes('jayyid') || g.includes('good')) return 'جيد';
  if (g.includes('maqbul') || g.includes('pass')) return 'مقبول';
  return grade || 'ممتاز';
}

export function pdfSafe(input: unknown): string {
  const str = String(input ?? '')
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u00A0/g, ' ');
  // Keep standard WinAnsi / Latin characters readable for built-in jsPDF Helvetica
  return str.replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '').trim() || '-';
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  const lower = dataUrl.slice(0, 40).toLowerCase();
  if (lower.includes('image/png')) return 'PNG';
  if (lower.includes('image/webp')) return 'WEBP';
  return 'JPEG';
}

function tryAddImage(
  doc: jsPDF,
  dataUrl: string | null | undefined,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return false;
  try {
    doc.addImage(dataUrl, detectImageFormat(dataUrl), x, y, w, h, undefined, 'FAST');
    return true;
  } catch {
    return false;
  }
}

async function appendAttachedA4DocumentPages(
  doc: jsPDF,
  attachedDocs: StudentDocument[] | undefined
): Promise<void> {
  if (!attachedDocs || attachedDocs.length === 0) return;
  for (const item of attachedDocs) {
    if (!item.imageDataUrl) continue;
    doc.addPage('a4', 'portrait');
    const y = await addAlFurqaanHeader(
      doc,
      `ATTACHED STUDENT A4 DOCUMENT — ${item.documentType.toUpperCase()}`,
      `${item.studentCode} · ${item.studentName} · ${item.title}`
    );
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const maxW = pageWidth - 28;
    const maxH = pageHeight - y - 22;
    const ok = tryAddImage(doc, item.imageDataUrl, 14, y, maxW, maxH);
    if (!ok) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.text('Unable to embed image format into PDF.', 14, y + 10);
    }
  }
}

async function addAlFurqaanHeader(
  doc: jsPDF,
  title: string,
  subtitle: string
): Promise<number> {
  const pageWidth = doc.internal.pageSize.getWidth();
  const ethNow = gregorianToEthiopian(todayISOEthiopia());
  doc.setFillColor(11, 25, 44); // #0B192C Deep Navy
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setDrawColor(251, 191, 36); // #FBBF24 Amber Gold
  doc.setLineWidth(0.9);
  doc.line(0, 28, pageWidth, 28);

  const crest = await getCrestDataUrl();
  if (crest) {
    try {
      doc.addImage(crest, 'JPEG', 12, 4, 20, 20);
    } catch {
      // Ignore crest rendering fallback
    }
  }

  const textX = crest ? 37 : 14;
  doc.setTextColor(251, 191, 36);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(
    `MARKAZUL FURQAAN HIFZ CENTER — CHIRO, OROMIA (${ethNow.month} ${ethNow.day}, ${ethNow.year} A.L.I)`,
    textX,
    10
  );

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.text(pdfSafe(title), textX, 17.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  doc.text(pdfSafe(subtitle), textX, 23.5);

  doc.setTextColor(11, 25, 44);
  return 36;
}

export async function applyCrestWatermarkToAllPages(doc: jsPDF): Promise<void> {
  const crest = await getCrestDataUrl();
  const pageCount = doc.getNumberOfPages();
  const GStateCtor = (doc as unknown as { GState?: new (opts: { opacity: number }) => unknown }).GState;

  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const wmSize = Math.min(pageWidth, pageHeight) * 0.44;
    const wmX = (pageWidth - wmSize) / 2;
    const wmY = (pageHeight - wmSize) / 2 + 4;

    if (crest) {
      try {
        if (typeof GStateCtor === 'function' && typeof doc.setGState === 'function') {
          doc.saveGraphicsState();
          doc.setGState(new GStateCtor({ opacity: 0.055 }) as never);
          doc.addImage(crest, 'JPEG', wmX, wmY, wmSize, wmSize, undefined, 'FAST');
          doc.restoreGraphicsState();
        } else {
          // Subtle vector ring security watermark when GState is unavailable (e.g. headless runtime)
          doc.setDrawColor(236, 242, 238);
          doc.setLineWidth(0.5);
          doc.circle(pageWidth / 2, pageHeight / 2, wmSize / 2, 'S');
        }
      } catch {
        // Non-fatal in headless PDF runtimes
      }
    } else {
      try {
        doc.setDrawColor(238, 244, 240);
        doc.setLineWidth(0.4);
        doc.circle(pageWidth / 2, pageHeight / 2, wmSize / 2, 'S');
      } catch {
        // Ignore
      }
    }
  }
}

async function addAlFurqaanFooter(doc: jsPDF, referenceText: string): Promise<void> {
  await applyCrestWatermarkToAllPages(doc);
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(214, 227, 218);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 14, pageWidth - 14, pageHeight - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(74, 99, 85);
    doc.text(
      pdfSafe(`Al-Furqaan Markaz · Chiro, West Hararghe · ${referenceText}`),
      14,
      pageHeight - 9
    );
    doc.text(`Page ${i} / ${pageCount}`, pageWidth - 14, pageHeight - 9, {
      align: 'right',
    });
  }
}

function drawStudentIdentityBadge(
  doc: jsPDF,
  student: Student,
  portraitDataUrl: string | null | undefined,
  startY: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const boxH = 30;
  doc.setFillColor(249, 251, 249);
  doc.setDrawColor(214, 227, 218);
  doc.setLineWidth(0.4);
  doc.roundedRect(14, startY, pageWidth - 28, boxH, 2, 2, 'FD');

  // Registration Profile Photo box (left side)
  doc.setDrawColor(196, 154, 69);
  doc.setFillColor(255, 255, 255);
  doc.rect(17, startY + 2.5, 22, 25, 'FD');
  const hasPhoto = tryAddImage(doc, student.photoUrl || portraitDataUrl, 17.5, startY + 3, 21, 24);
  if (!hasPhoto) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(74, 99, 85);
    doc.text('PROFILE', 28, startY + 14, { align: 'center' });
    doc.text('PHOTO', 28, startY + 18, { align: 'center' });
  }

  const infoX = 44;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(11, 61, 46);
  doc.text(pdfSafe(student.fullName), infoX, startY + 8.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 78, 63);
  doc.text(
    pdfSafe(
      `Code: ${student.code}  |  Track: ${student.track.replace(/_/g, ' ').toUpperCase()}  |  Halaqah: ${student.halaqahGroup || 'Unassigned'}`
    ),
    infoX,
    startY + 15
  );
  doc.text(
    pdfSafe(
      `Guardian: ${student.guardianName} (${student.guardianPhone})  |  Status: ${student.status.toUpperCase()}  |  Year: ${student.academicYear || 'Active'}`
    ),
    infoX,
    startY + 21.5
  );

  return startY + boxH + 5;
}

export async function exportStudentAcademicReportPdf(params: {
  lang: MarkazLanguage;
  student: Student;
  transcript: StudentTranscriptSummary;
  attendance: AttendanceRecord[];
  hifzLogs: HifzLog[];
  exams: ExamRecord[];
  studentPhotoDataUrl?: string | null;
  attachedDocs?: StudentDocument[];
}): Promise<void> {
  const { student, transcript, studentPhotoDataUrl, attachedDocs } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = await addAlFurqaanHeader(
    doc,
    'Student Academic & Hifz Progress Report',
    `${student.code} · ${student.fullName} · Generated ${todayISOEthiopia()}`
  );

  y = drawStudentIdentityBadge(doc, student, studentPhotoDataUrl, y);

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [14, 36, 25] },
    head: [['Student Profile Field', 'Value', 'Academic Metric', 'Standing']],
    body: [
      ['Student Code', pdfSafe(student.code), 'Juz Completed', `${transcript.juzCompleted} / 30 (${transcript.juzCompletionPct}%)`],
      ['Full Name', pdfSafe(student.fullName), 'Sagantaa Barnootaa', pdfSafe(student.program || (student.sagantaaBarnootaa?.length ? student.sagantaaBarnootaa.join(', ') : student.currentSurah))],
      ['Halaqah Group', pdfSafe(student.halaqahGroup || 'Unassigned'), 'Attendance Rate', `${transcript.attendanceRate}% (${transcript.presentDays} present / ${transcript.absentDays} absent)`],
      ['Guardian', pdfSafe(`${student.guardianName} (${student.guardianPhone})`), 'Exam Average', `${transcript.averageExamScore}/100 (${pdfSafe(transcript.overallGrade)})`],
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 36) + 8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 61, 46);
  doc.text('Examination & Assessment History', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['Date', 'Assessment Type', 'Juz Tested', 'Score', 'Grade', 'Status']],
    body:
      transcript.examRows.length > 0
        ? transcript.examRows.map((r) => [
            r.date,
            pdfSafe(r.examType),
            pdfSafe(r.juzTested),
            `${r.score}/${r.maxScore}`,
            pdfSafe(r.grade),
            pdfSafe(r.status),
          ])
        : [['-', 'No assessments recorded yet', '-', '-', '-', '-']],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 30) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 61, 46);
  doc.text('Recent Hifz Logs (Sabaq, Sabqi, Manzil)', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['Date', 'Surah', 'Sabaq Range', 'Pages', 'Sabqi', 'Manzil', 'Grade']],
    body:
      transcript.recentHifzRows.length > 0
        ? transcript.recentHifzRows.map((r) => [
            r.date,
            pdfSafe(r.surah),
            pdfSafe(r.sabaqRange),
            String(r.pages),
            pdfSafe(r.sabqiJuz),
            pdfSafe(r.manzilJuz),
            pdfSafe(r.grade),
          ])
        : [['-', 'No Hifz entries recorded yet', '-', '-', '-', '-', '-']],
  });

  await appendAttachedA4DocumentPages(doc, attachedDocs);
  await addAlFurqaanFooter(doc, `Academic Report · ${student.code}`);
  doc.save(`alfurqaan-academic-report-${student.code}.pdf`);
}

export async function exportInvoicePdf(params: {
  lang: MarkazLanguage;
  invoice: Invoice;
  student?: Student;
}): Promise<void> {
  const { invoice, student, lang } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = await addAlFurqaanHeader(
    doc,
    'OFFICIAL TUITION INVOICE',
    `Invoice ${invoice.invoiceNo} · Period ${invoice.period} · Issued ${todayISOEthiopia()}`
  );

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    head: [['Invoice Reference', 'Details']],
    body: [
      ['Invoice Number', pdfSafe(invoice.invoiceNo)],
      ['Fee Category', pdfSafe((invoice.feeType || 'tuition').toUpperCase())],
      ['Student Name', pdfSafe(invoice.studentName)],
      ['Student Code', pdfSafe(invoice.studentCode || student?.code || '-')],
      ['Guardian / Contact', pdfSafe(student ? `${student.guardianName} (${student.guardianPhone})` : '-')],
      ['Billing Period', pdfSafe(invoice.period)],
      ['Due Date', pdfSafe(invoice.dueDate)],
      ['Status', pdfSafe(invoice.status.toUpperCase())],
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 55) + 10;

  const hasWaiver = (invoice.waiverAmount || 0) > 0;
  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [196, 154, 69], textColor: [11, 61, 46], fontSize: 9 },
    bodyStyles: { fontSize: 9.5, fontStyle: 'bold' },
    head: [
      hasWaiver
        ? ['Description', 'Original', 'Waiver', 'Net Due', 'Paid', 'Balance']
        : ['Description', 'Amount Due', 'Amount Paid', 'Remaining Balance'],
    ],
    body: [
      hasWaiver
        ? [
            pdfSafe(`Al-Furqaan ${(invoice.feeType || 'tuition').toUpperCase()} (${invoice.period})`),
            pdfSafe(formatETB(invoice.originalAmount || invoice.amountDue + (invoice.waiverAmount || 0), lang === 'ar' ? 'en' : lang)),
            pdfSafe(formatETB(invoice.waiverAmount || 0, lang === 'ar' ? 'en' : lang)),
            pdfSafe(formatETB(invoice.amountDue, lang === 'ar' ? 'en' : lang)),
            pdfSafe(formatETB(invoice.amountPaid, lang === 'ar' ? 'en' : lang)),
            pdfSafe(formatETB(invoice.balance, lang === 'ar' ? 'en' : lang)),
          ]
        : [
            pdfSafe(`Al-Furqaan Markaz ${(invoice.feeType || 'tuition').toUpperCase()} (${invoice.period})`),
            pdfSafe(formatETB(invoice.amountDue, lang === 'ar' ? 'en' : lang)),
            pdfSafe(formatETB(invoice.amountPaid, lang === 'ar' ? 'en' : lang)),
            pdfSafe(formatETB(invoice.balance, lang === 'ar' ? 'en' : lang)),
          ],
    ],
  });

  if (invoice.waiverReason) {
    y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 25) + 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(74, 99, 85);
    doc.text(pdfSafe(`Discount / Waiver Approval Note: ${invoice.waiverReason}`), 14, y);
  }

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 25) + 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(74, 99, 85);
  doc.text('Finance Office Signature: ___________________________', 14, y);
  doc.text('Markaz Official Stamp', 145, y);

  await addAlFurqaanFooter(doc, `Invoice ${invoice.invoiceNo}`);
  doc.save(`alfurqaan-invoice-${invoice.invoiceNo}.pdf`);
}

export async function exportReceiptPdf(params: {
  lang: MarkazLanguage;
  payment: Payment;
  student?: Student;
  invoice?: Invoice;
}): Promise<void> {
  const { payment, student, invoice, lang } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = await addAlFurqaanHeader(
    doc,
    payment.reversalStatus === 'reversed' ? 'VOIDED PAYMENT RECEIPT' : 'OFFICIAL PAYMENT RECEIPT',
    `Receipt ${payment.receiptNo} · Date ${payment.transactionDate}`
  );

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    head: [['Receipt Field', 'Value']],
    body: [
      ['Receipt Number', pdfSafe(payment.receiptNo)],
      ['Student', pdfSafe(`${payment.studentName}${student ? ` (${student.code})` : ''}`)],
      ['Payer Name', pdfSafe(payment.payerName || '-')],
      ['Linked Invoice', pdfSafe(invoice ? `${invoice.invoiceNo} (${invoice.period})` : 'General Account')],
      ['Payment Method', pdfSafe(payment.method.toUpperCase())],
      ['Amount Paid', pdfSafe(formatETB(payment.amountETB, lang === 'ar' ? 'en' : lang))],
      ['Receipt Status', pdfSafe(payment.reversalStatus.toUpperCase())],
      ...(payment.reversalReason ? [['Reversal Reason', pdfSafe(payment.reversalReason)]] : []),
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 60) + 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(74, 99, 85);
  doc.text('Cashier / Accountant Signature: _______________________', 14, y);
  doc.text('Markaz Official Stamp', 145, y);

  await addAlFurqaanFooter(doc, `Receipt ${payment.receiptNo}`);
  doc.save(`alfurqaan-receipt-${payment.receiptNo}.pdf`);
}

export async function buildStudentCertificatePdfDoc(params: {
  certificate: Certificate;
  qrDataUrl?: string;
  studentPhotoDataUrl?: string | null;
}): Promise<{ doc: jsPDF; fileName: string; pdfDataUrl: string }> {
  const { certificate, studentPhotoDataUrl } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const h = doc.internal.pageSize.getHeight();

  const resolvedQrDataUrl =
    params.qrDataUrl ||
    (await generateQrDataUrl(certificate.verificationToken, true).catch(() => ''));

  const templateDataUrl = await getCertificateTemplateDataUrl();

  if (templateDataUrl && tryAddImage(doc, templateDataUrl, 0, 0, w, h)) {
    // 1. Registration Photo overlay inside the top-left gold frame (covers generic placeholder)
    doc.setFillColor(255, 255, 255);
    doc.rect(16.6, 16.5, 34.2, 38.4, 'F');
    const photoOk = tryAddImage(doc, studentPhotoDataUrl, 17.2, 17.0, 33.0, 37.4);
    if (!photoOk) {
      doc.setFillColor(244, 248, 245);
      doc.rect(17.2, 17.0, 33.0, 37.4, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(11, 61, 46);
      const initials = (certificate.studentName || 'AF')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('');
      doc.text(initials || 'AF', 33.7, 35.5, { align: 'center' });
      doc.setFontSize(6.5);
      doc.setTextColor(196, 154, 69);
      doc.text(pdfSafe(certificate.studentCode), 33.7, 43, { align: 'center' });
    }

    // 2. Patch [ STUDENT FULL NAME ] banner with auto-filled student full name
    doc.setFillColor(252, 251, 247);
    doc.rect(68, 82.0, 161, 8.8, 'F');
    doc.setFont('times', 'bold');
    doc.setFontSize(17.5);
    doc.setTextColor(11, 61, 46);
    doc.text(pdfSafe(certificate.studentName).toUpperCase(), w / 2, 88.2, { align: 'center' });

    // 3. Patch left-column English grade & completion date line
    doc.setFillColor(250, 247, 240);
    doc.rect(10.5, 119.5, 134, 12.2, 'F');
    doc.setFont('times', 'normal');
    doc.setFontSize(10.2);
    doc.setTextColor(24, 36, 48);
    const gradeSentence = pdfSafe(
      `The student has been awarded the grade of ${certificate.finalGrade} (${certificate.totalJuzCompleted} Juz) on ${certificate.issuedAt}.`
    );
    const wrappedGrade = doc.splitTextToSize(gradeSentence, 128);
    doc.text(wrappedGrade, 77.5, 124.2, { align: 'center' });

    // 4. Patch right-column Arabic placeholder [ التاريخ/الدرجة أو الامتحان. cleanly
    const arabicGradeText = `وقد مُنِحَ تقديراً بالدرجة (${mapGradeToArabicLabel(certificate.finalGrade)}) بتاريخ ${certificate.issuedAt}.`;
    const arabicPatchUrl = renderArabicTextCanvasDataUrl(arabicGradeText);
    doc.setFillColor(250, 247, 240);
    doc.rect(152.5, 108.8, 124, 8.0, 'F');
    if (arabicPatchUrl) {
      tryAddImage(doc, arabicPatchUrl, 153, 109.0, 123, 7.6);
    }

    // 5. Fill Certificate No. & Issue Date over dotted bottom-left lines (keeping Director signature untouched)
    doc.setFillColor(246, 249, 252);
    doc.rect(45.5, 167.2, 28.5, 5.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(11, 61, 46);
    doc.text(pdfSafe(certificate.certificateNo), 46.2, 170.8);

    doc.setFillColor(246, 249, 252);
    doc.rect(106.8, 167.2, 26.5, 5.2, 'F');
    doc.text(pdfSafe(certificate.issuedAt), 107.5, 170.8);

    // 6. Embed Verification QR Code in open clear space above bottom crest (clear of both signatures)
    if (resolvedQrDataUrl) {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(196, 154, 69);
      doc.setLineWidth(0.5);
      doc.roundedRect(136.0, 129.0, 25.0, 29.5, 1.5, 1.5, 'FD');
      tryAddImage(doc, resolvedQrDataUrl, 138.0, 130.5, 21.0, 21.0);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.4);
      doc.setTextColor(11, 61, 46);
      doc.text('SCAN TO VERIFY', 148.5, 154.0, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.0);
      doc.text(pdfSafe(certificate.verificationToken), 148.5, 157.0, { align: 'center' });
    }
  } else {
    // Headless / fallback ornate institutional gold & emerald certificate border
    doc.setDrawColor(11, 61, 46);
    doc.setLineWidth(2.4);
    doc.rect(10, 10, w - 20, h - 20);
    doc.setDrawColor(196, 154, 69);
    doc.setLineWidth(0.9);
    doc.rect(14, 14, w - 28, h - 28);

    const crest = await getCrestDataUrl();
    if (crest) {
      tryAddImage(doc, crest, w / 2 - 14, 20, 28, 28);
    }

    if (studentPhotoDataUrl) {
      doc.setDrawColor(196, 154, 69);
      doc.setLineWidth(0.7);
      doc.setFillColor(255, 255, 255);
      doc.rect(22, 22, 26, 32, 'FD');
      tryAddImage(doc, studentPhotoDataUrl, 22.5, 22.5, 25, 31);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(11, 61, 46);
    doc.text("GIDDU-GALA HIFZII QUR'AANAA AL-FURQAAN", w / 2, 56, { align: 'center' });

    doc.setFontSize(9.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(74, 99, 85);
    doc.text('Chiro - West Hararghe - Oromia - Ethiopia', w / 2, 62, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(196, 154, 69);
    doc.text('SHAHADAH / CERTIFICATE OF QUR\'AN MEMORIZATION', w / 2, 76, {
      align: 'center',
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(14, 36, 25);
    doc.text('This is to officially certify that', w / 2, 90, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.setTextColor(11, 61, 46);
    doc.text(pdfSafe(certificate.studentName), w / 2, 103, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11.5);
    doc.setTextColor(14, 36, 25);
    doc.text(
      pdfSafe(
        `Student Code: ${certificate.studentCode}  |  Track: ${certificate.track.replace(/_/g, ' ').toUpperCase()}`
      ),
      w / 2,
      114,
      { align: 'center' }
    );

    doc.setFontSize(12);
    doc.text(
      pdfSafe(
        `Has successfully completed ${certificate.totalJuzCompleted} Juz of the Holy Qur'an with Final Standing: ${certificate.finalGrade}`
      ),
      w / 2,
      125,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(20, 90, 50);
    doc.text(
      pdfSafe(
        `Certificate No: ${certificate.certificateNo}   |   Batch: ${certificate.graduationBatch}   |   Issued: ${certificate.issuedAt}`
      ),
      w / 2,
      138,
      { align: 'center' }
    );

    if (resolvedQrDataUrl) {
      tryAddImage(doc, resolvedQrDataUrl, w / 2 - 15, 146, 30, 30);
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(74, 99, 85);
    doc.text(`Verification Token: ${certificate.verificationToken}`, w / 2, 181, {
      align: 'center',
    });

    doc.line(28, 174, 88, 174);
    doc.text('Ustaz Khedir Hamza / Director', 58, 180, { align: 'center' });

    doc.line(w - 88, 174, w - 28, 174);
    doc.text('Sh/Muhammed Abdurehman / Supervisor', w - 58, 180, { align: 'center' });
  }

  await applyCrestWatermarkToAllPages(doc);

  const fileName = `alfurqaan-certificate-${certificate.certificateNo}.pdf`;
  const pdfDataUrl = doc.output('datauristring');
  return { doc, fileName, pdfDataUrl };
}

export async function exportStudentCertificatePdf(params: {
  certificate: Certificate;
  qrDataUrl?: string;
  studentPhotoDataUrl?: string | null;
  attachedCertificateDoc?: StudentDocument | null;
}): Promise<{ fileName: string; pdfDataUrl: string }> {
  const { doc, fileName, pdfDataUrl } = await buildStudentCertificatePdfDoc({
    certificate: params.certificate,
    qrDataUrl: params.qrDataUrl,
    studentPhotoDataUrl: params.studentPhotoDataUrl,
  });
  doc.save(fileName);
  return { fileName, pdfDataUrl };
}

export async function buildStudentTranscriptPdfDoc(params: {
  student: Student;
  transcript: StudentTranscriptSummary;
  studentPhotoDataUrl?: string | null;
  verificationToken?: string;
  qrDataUrl?: string;
}): Promise<{
  doc: jsPDF;
  fileName: string;
  pdfDataUrl: string;
  verificationToken: string;
}> {
  const { student, transcript, studentPhotoDataUrl } = params;
  const verificationToken =
    (params.verificationToken || '').trim().length >= 12
      ? params.verificationToken!.trim()
      : buildVerificationCode('AFQVT').replace(/-/g, '').slice(0, 18);

  const resolvedQrDataUrl =
    params.qrDataUrl || (await generateQrDataUrl(verificationToken, true).catch(() => ''));

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = await addAlFurqaanHeader(
    doc,
    'OFFICIAL ACADEMIC TRANSCRIPT',
    `${student.code} · ${student.fullName} · Track: ${student.track.replace(/_/g, ' ').toUpperCase()}`
  );

  y = drawStudentIdentityBadge(doc, student, studentPhotoDataUrl, y);

  // Verification QR Card aligned cleanly on top-right of the identity section / above academic table
  if (resolvedQrDataUrl) {
    const pageWidth = doc.internal.pageSize.getWidth();
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(196, 154, 69);
    doc.setLineWidth(0.45);
    doc.roundedRect(pageWidth - 40, y - 34, 24, 28, 1.5, 1.5, 'FD');
    tryAddImage(doc, resolvedQrDataUrl, pageWidth - 38.5, y - 32.5, 21, 21);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.2);
    doc.setTextColor(11, 61, 46);
    doc.text('VERIFY QR', pageWidth - 28, y - 9.2, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4.8);
    doc.text(pdfSafe(verificationToken.slice(0, 14)), pageWidth - 28, y - 6.8, { align: 'center' });
  }

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    head: [['Learner Identification', 'Record', 'Cumulative Standing', 'Score / Value']],
    body: [
      ['Full Name', pdfSafe(student.fullName), 'Juz Memorized', `${transcript.juzCompleted} / 30 (${transcript.juzCompletionPct}%)`],
      ['Student Code', pdfSafe(student.code), 'Sagantaa Barnootaa', pdfSafe(student.program || (student.sagantaaBarnootaa?.length ? student.sagantaaBarnootaa.join(', ') : student.currentSurah))],
      ['Halaqah Group', pdfSafe(student.halaqahGroup || 'Unassigned'), 'Average Exam Score', `${transcript.averageExamScore} / 100 (${pdfSafe(transcript.overallGrade)})`],
      ['Enrollment Date', pdfSafe(student.enrollmentDate || '-'), 'Attendance Rate', `${transcript.attendanceRate}% (${transcript.presentDays} present, ${transcript.absentDays} absent)`],
      ['Guardian Name', pdfSafe(student.guardianName), 'Hifz Sessions / Pages', `${transcript.totalHifzSessions} sessions (${transcript.totalSabaqPages} pages)`],
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 40) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 61, 46);
  doc.text('Official Examination Transcript Table', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['Exam Date', 'Subject / Type', 'Juz / Unit', 'Score', 'Grade', 'Approval']],
    body:
      transcript.examRows.length > 0
        ? transcript.examRows.map((ex) => [
            ex.date,
            pdfSafe(ex.examType),
            pdfSafe(ex.juzTested),
            `${ex.score}/${ex.maxScore}`,
            pdfSafe(ex.grade),
            pdfSafe(ex.status),
          ])
        : [['-', 'No examinations recorded yet', '-', '-', '-', '-']],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 30) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 61, 46);
  doc.text('Daily Hifz & Revision Log Summary (Latest 20)', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['Date', 'Surah', 'Sabaq Range', 'Pages', 'Sabqi', 'Manzil', 'Grade']],
    body:
      transcript.recentHifzRows.length > 0
        ? transcript.recentHifzRows.map((h) => [
            h.date,
            pdfSafe(h.surah),
            pdfSafe(h.sabaqRange),
            String(h.pages),
            pdfSafe(h.sabqiJuz),
            pdfSafe(h.manzilJuz),
            pdfSafe(h.grade),
          ])
        : [['-', 'No Hifz logs recorded yet', '-', '-', '-', '-', '-']],
  });

  await addAlFurqaanFooter(
    doc,
    `Official Transcript · ${student.code} · Verify Token: ${verificationToken}`
  );
  const fileName = `alfurqaan-transcript-${student.code}.pdf`;
  const pdfDataUrl = doc.output('datauristring');
  return { doc, fileName, pdfDataUrl, verificationToken };
}

export async function exportStudentTranscriptPdf(params: {
  student: Student;
  transcript: StudentTranscriptSummary;
  studentPhotoDataUrl?: string | null;
  verificationToken?: string;
  qrDataUrl?: string;
  attachedDocs?: StudentDocument[];
}): Promise<{ fileName: string; pdfDataUrl: string; verificationToken: string }> {
  const { doc, fileName, pdfDataUrl, verificationToken } = await buildStudentTranscriptPdfDoc({
    student: params.student,
    transcript: params.transcript,
    studentPhotoDataUrl: params.studentPhotoDataUrl,
    verificationToken: params.verificationToken,
    qrDataUrl: params.qrDataUrl,
  });
  doc.save(fileName);
  return { fileName, pdfDataUrl, verificationToken };
}

export async function exportStudentIdCardPdf(params: {
  student: Student;
  studentPhotoDataUrl?: string | null;
  academicYear?: string;
  qrDataUrl?: string;
  attachedIdDoc?: StudentDocument | null;
}): Promise<void> {
  const { student, studentPhotoDataUrl, academicYear, qrDataUrl, attachedIdDoc } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = await addAlFurqaanHeader(
    doc,
    'OFFICIAL STUDENT IDENTITY CARD (A4 PRINTABLE)',
    `${student.code} · ${student.fullName} · Academic Year ${academicYear || student.academicYear || 'Active'}`
  );

  // Render Front & Back Official ID Card centered on A4 sheet (92mm x 58mm cards)
  const cardW = 96;
  const cardH = 60;
  const cardX = (doc.internal.pageSize.getWidth() - cardW) / 2;

  // Front Card
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(11, 61, 46);
  doc.setLineWidth(0.9);
  doc.roundedRect(cardX, y + 6, cardW, cardH, 3, 3, 'FD');

  doc.setFillColor(11, 61, 46);
  doc.rect(cardX, y + 6, cardW, 13, 'F');
  doc.setDrawColor(196, 154, 69);
  doc.setLineWidth(0.6);
  doc.line(cardX, y + 19, cardX + cardW, y + 19);

  const crest = await getCrestDataUrl();
  if (crest) {
    tryAddImage(doc, crest, cardX + 3, y + 7.5, 9.5, 9.5);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(230, 197, 115);
  doc.text('AL-FURQAAN QUR\'AAN MARKAZ', cardX + 15, y + 11.5);
  doc.setFontSize(6.5);
  doc.setTextColor(255, 255, 255);
  doc.text('OFFICIAL STUDENT IDENTITY CARD', cardX + 15, y + 16);

  // Portrait Box
  doc.setDrawColor(196, 154, 69);
  doc.setFillColor(249, 251, 249);
  doc.rect(cardX + 4, y + 22, 23, 29, 'FD');
  const photoAdded = tryAddImage(
    doc,
    studentPhotoDataUrl || student.photoUrl || attachedIdDoc?.imageDataUrl,
    cardX + 4.5,
    y + 22.5,
    22,
    28
  );
  if (!photoAdded) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(74, 99, 85);
    doc.text('STUDENT', cardX + 15.5, y + 35, { align: 'center' });
    doc.text('PHOTO', cardX + 15.5, y + 39, { align: 'center' });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 61, 46);
  doc.text(pdfSafe(student.fullName), cardX + 31, y + 26);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(35, 55, 45);
  doc.text(pdfSafe(`ID Code: ${student.code}`), cardX + 31, y + 31.5);
  doc.text(pdfSafe(`Track: ${student.track.replace(/_/g, ' ').toUpperCase()}`), cardX + 31, y + 36);
  doc.text(pdfSafe(`Halaqah: ${student.halaqahGroup || 'Assigned'}`), cardX + 31, y + 40.5);
  doc.text(pdfSafe(`Guardian: ${student.guardianPhone}`), cardX + 31, y + 45);
  doc.text(pdfSafe(`Year: ${academicYear || student.academicYear || '2026 / 1447H'}`), cardX + 31, y + 49.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(20, 90, 50);
  doc.text(`STATUS: ${pdfSafe(student.status.toUpperCase())}`, cardX + 4, y + 62);
  doc.text('Chiro, West Hararghe', cardX + cardW - 4, y + 62, { align: 'right' });

  // Back Card (Verification & Emergency)
  const backY = y + cardH + 16;
  doc.setFillColor(249, 251, 249);
  doc.setDrawColor(214, 227, 218);
  doc.setLineWidth(0.7);
  doc.roundedRect(cardX, backY, cardW, cardH, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 61, 46);
  doc.text('VERIFICATION & EMERGENCY INFORMATION', cardX + 5, backY + 9);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 78, 63);
  doc.text(pdfSafe(`Guardian: ${student.guardianName}`), cardX + 5, backY + 17);
  doc.text(pdfSafe(`Phone: ${student.guardianPhone}`), cardX + 5, backY + 22);
  if (student.emergencyContact) {
    doc.text(pdfSafe(`Emergency: ${student.emergencyContact}`), cardX + 5, backY + 27);
  }
  doc.text(pdfSafe(`Address: ${student.address || 'Chiro'}`), cardX + 5, backY + 32);
  doc.text(pdfSafe(`Juz Standing: ${student.juzLevel} / 30 (${student.program || student.sagantaaBarnootaa?.[0] || student.currentSurah})`), cardX + 5, backY + 37);

  if (qrDataUrl) {
    tryAddImage(doc, qrDataUrl, cardX + cardW - 28, backY + 14, 23, 23);
  }

  doc.setFontSize(7);
  doc.text('Registrar / Director Signature: __________________', cardX + 5, backY + 52);

  if (attachedIdDoc?.imageDataUrl) {
    await appendAttachedA4DocumentPages(doc, [attachedIdDoc]);
  }

  await addAlFurqaanFooter(doc, `Official Student ID Card · ${student.code}`);
  doc.save(`alfurqaan-student-id-${student.code}.pdf`);
}

export async function exportStudentReportCardPdf(params: {
  student: Student;
  exams: ExamRecord[];
  transcript: StudentTranscriptSummary;
  academicYear: string;
  term?: string;
  studentPhotoDataUrl?: string | null;
}): Promise<void> {
  const { student, exams, transcript, academicYear, term, studentPhotoDataUrl } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = await addAlFurqaanHeader(
    doc,
    'OFFICIAL TERM REPORT CARD',
    `${student.code} · ${student.fullName} · ${academicYear}${term ? ` · ${term}` : ''}`
  );

  y = drawStudentIdentityBadge(doc, student, studentPhotoDataUrl, y);

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    head: [['Date', 'Subject / Exam Type', 'Juz', 'Oral / Tajweed / Written', 'Score', 'Grade', 'State']],
    body:
      exams.length > 0
        ? exams.map((e) => [
            e.examDate,
            pdfSafe(e.subject || e.examType.replace(/_/g, ' ').toUpperCase()),
            pdfSafe(e.juzTested),
            e.oralScore !== undefined || e.tajweedScore !== undefined || e.writtenScore !== undefined
              ? `${e.oralScore ?? '-'} / ${e.tajweedScore ?? '-'} / ${e.writtenScore ?? '-'}`
              : 'Combined',
            `${e.totalScore}/${e.maximumScore || 100}`,
            pdfSafe(e.grade),
            pdfSafe((e.attendanceState || 'present').toUpperCase()),
          ])
        : [['-', 'No assessments recorded for this period', '-', '-', '-', '-', '-']],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 40) + 10;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    head: [['Cumulative Hifz', 'Exam Average', 'Overall Standing', 'Attendance Summary']],
    body: [
      [
        `${transcript.juzCompleted}/30 Juz (${transcript.juzCompletionPct}%)`,
        `${transcript.averageExamScore}/100`,
        pdfSafe(transcript.overallGrade),
        `${transcript.attendanceRate}% (${transcript.presentDays} present / ${transcript.absentDays} absent)`,
      ],
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 25) + 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(74, 99, 85);
  doc.text('Examiner / Mu\'allim Signature: _______________________', 14, y);
  doc.text('Director Approval & Stamp: _______________________', 112, y);

  await addAlFurqaanFooter(doc, `Report Card · ${student.code} · ${academicYear}`);
  doc.save(`alfurqaan-report-card-${student.code}.pdf`);
}

export async function exportStudentStatementPdf(params: {
  student: Student;
  statement: StudentFinancialStatement;
  invoices: Invoice[];
  payments: Payment[];
  lang: MarkazLanguage;
  studentPhotoDataUrl?: string | null;
}): Promise<void> {
  const { student, statement, invoices, payments, lang, studentPhotoDataUrl } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = await addAlFurqaanHeader(
    doc,
    'STUDENT PROFILE & FINANCIAL STATEMENT',
    `${student.code} · ${student.fullName} · As of ${todayISOEthiopia()}`
  );

  y = drawStudentIdentityBadge(doc, student, studentPhotoDataUrl, y);

  const fmtLang = lang === 'ar' ? 'en' : lang;
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    head: [['Original Billed', 'Waivers / Discounts', 'Net Due', 'Total Paid', 'Outstanding Balance', 'Overdue']],
    body: [
      [
        pdfSafe(formatETB(statement.totalOriginalBilledETB, fmtLang)),
        pdfSafe(formatETB(statement.totalWaivedETB, fmtLang)),
        pdfSafe(formatETB(statement.totalNetDueETB, fmtLang)),
        pdfSafe(formatETB(statement.totalPaidETB, fmtLang)),
        pdfSafe(formatETB(statement.outstandingBalanceETB, fmtLang)),
        String(statement.overdueInvoicesCount),
      ],
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 25) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 61, 46);
  doc.text('Invoices & Fee Ledger', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['Invoice No', 'Category', 'Period', 'Net Due', 'Paid', 'Balance', 'Due Date', 'Status']],
    body:
      invoices.length > 0
        ? invoices.map((inv) => [
            pdfSafe(inv.invoiceNo),
            pdfSafe((inv.feeType || 'tuition').toUpperCase()),
            pdfSafe(inv.period),
            pdfSafe(formatETB(inv.amountDue, fmtLang)),
            pdfSafe(formatETB(inv.amountPaid, fmtLang)),
            pdfSafe(formatETB(inv.balance, fmtLang)),
            inv.dueDate,
            pdfSafe(inv.status.toUpperCase()),
          ])
        : [['-', 'No invoices issued', '-', '-', '-', '-', '-', '-']],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 25) + 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 61, 46);
  doc.text('Payments & Receipts', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['Receipt No', 'Date', 'Channel', 'Amount', 'Status']],
    body:
      payments.length > 0
        ? payments.map((p) => [
            pdfSafe(p.receiptNo),
            p.transactionDate,
            pdfSafe(p.method.toUpperCase()),
            pdfSafe(formatETB(p.amountETB, fmtLang)),
            pdfSafe(p.reversalStatus.toUpperCase()),
          ])
        : [['-', 'No payments recorded', '-', '-', '-']],
  });

  await addAlFurqaanFooter(doc, `Student Financial Statement · ${student.code}`);
  doc.save(`alfurqaan-statement-${student.code}.pdf`);
}

export async function exportAssetInventoryPdf(params: {
  assets: AssetItem[];
  totalUnits: number;
  totalValuationETB: number;
}): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const y = await addAlFurqaanHeader(
    doc,
    'ASSET REGISTRATION & INVENTORY REGISTER',
    `Total Items: ${params.assets.length} · Total Units: ${params.totalUnits} · Valuation: ${params.totalValuationETB.toLocaleString()} ETB · ${todayISOEthiopia()}`
  );

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [
      [
        'Asset Code',
        'Item Name',
        'Category',
        'Branch / Location',
        'Custodian',
        'Qty',
        'Unit (ETB)',
        'Total (ETB)',
        'Condition',
        'Status',
      ],
    ],
    body:
      params.assets.length > 0
        ? params.assets.map((a) => [
            a.assetCode,
            pdfSafe(a.name),
            pdfSafe(a.category),
            pdfSafe(a.branchOrLocation),
            pdfSafe(a.custodianName),
            String(a.quantity),
            a.unitValueETB.toLocaleString(),
            a.totalValueETB.toLocaleString(),
            pdfSafe(a.condition),
            pdfSafe(a.status),
          ])
        : [['-', 'No assets registered', '-', '-', '-', '0', '0', '0', '-', '-']],
  });

  await addAlFurqaanFooter(doc, `Asset Inventory Register · ${todayISOEthiopia()}`);
  doc.save(`alfurqaan-asset-inventory-${todayISOEthiopia()}.pdf`);
}

export async function exportA4DocumentImagePdf(docRecord: StudentDocument): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const y = await addAlFurqaanHeader(
    doc,
    `STUDENT A4 DOCUMENT ARCHIVE — ${docRecord.documentType.toUpperCase()}`,
    `${docRecord.studentCode} · ${docRecord.studentName} · ${docRecord.title}`
  );

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const maxW = pageWidth - 28;
  const maxH = pageHeight - y - 22;

  const ok = tryAddImage(doc, docRecord.imageDataUrl, 14, y, maxW, maxH);
  if (!ok) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text('Unable to embed image format into PDF. Print directly from the A4 viewer.', 14, y + 10);
  }

  await addAlFurqaanFooter(doc, `${docRecord.studentCode} · ${docRecord.documentType}`);
  doc.save(`alfurqaan-${docRecord.documentType}-${docRecord.studentCode}.pdf`);
}

export async function exportSummaryReportPdf(params: {
  summaryType: 'performance' | 'attendance' | 'financial';
  title: string;
  subtitle: string;
  kpis: Array<{ label: string; value: string }>;
  columns: string[];
  rows: Array<Array<string | number>>;
}): Promise<void> {
  const { summaryType, title, subtitle, kpis, columns, rows } = params;
  const doc = new jsPDF({
    orientation: columns.length > 6 ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });
  let y = await addAlFurqaanHeader(doc, title, subtitle);

  if (kpis.length > 0) {
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, fontStyle: 'bold' },
      head: [kpis.map((k) => pdfSafe(k.label))],
      body: [kpis.map((k) => pdfSafe(k.value))],
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 20) + 6;
  }

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [columns.map((c) => pdfSafe(c))],
    body:
      rows.length > 0
        ? rows.map((r) => r.map((cell) => pdfSafe(cell)))
        : [columns.map((_, idx) => (idx === 0 ? 'No records available' : '-'))],
  });

  await addAlFurqaanFooter(doc, `${title} · ${todayISOEthiopia()}`);
  doc.save(`alfurqaan-${summaryType}-summary-${todayISOEthiopia()}.pdf`);
}

export async function exportDashboardSnapshotPdf(params: {
  institutionName: string;
  academicYear: string;
  generatedByName: string;
  snapshotDate?: string;
  kpis: Array<{ label: string; value: string }>;
  sections: Array<{ title: string; columns: string[]; rows: Array<Array<string | number>> }>;
  saveDownload?: boolean;
}): Promise<{ fileName: string; pdfDataUrl: string }> {
  const dateTag = params.snapshotDate || todayISOEthiopia();
  const fileName = `alfurqaan-dashboard-report-${dateTag}.pdf`;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = await addAlFurqaanHeader(
    doc,
    'Executive Dashboard Snapshot Report',
    `${params.institutionName} · Academic Year ${params.academicYear} · Date ${dateTag}`
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(74, 99, 85);
  doc.text(
    pdfSafe(`Generated by: ${params.generatedByName} · Snapshot ISO: ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`),
    14,
    y
  );
  y += 5;

  if (params.kpis.length > 0) {
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8.5, fontStyle: 'bold', textColor: [11, 25, 44] },
      head: [['Metric', 'Value']],
      body: params.kpis.map((k) => [pdfSafe(k.label), pdfSafe(k.value)]),
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 20) + 6;
  }

  for (const section of params.sections) {
    if (y > 250) {
      doc.addPage();
      y = 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(11, 61, 46);
    doc.text(pdfSafe(section.title), 14, y);
    y += 4;

    autoTable(doc, {
      startY: y,
      theme: 'striped',
      headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      head: [section.columns.map((c) => pdfSafe(c))],
      body:
        section.rows.length > 0
          ? section.rows.map((r) => r.map((cell) => pdfSafe(cell)))
          : [section.columns.map((_, idx) => (idx === 0 ? 'No records available' : '-'))],
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 18) + 6;
  }

  await addAlFurqaanFooter(doc, `${params.institutionName} · Dashboard Snapshot ${dateTag}`);
  const pdfDataUrl = doc.output('datauristring');
  if (params.saveDownload !== false) {
    doc.save(fileName);
  }
  return { fileName, pdfDataUrl };
}

export interface StudentExamPerformancePdfParams {
  student: Pick<Student, 'id' | 'code' | 'fullName'> & Partial<Student>;
  examAttempts: ExamAttempt[];
  examBlueprints: ExamBlueprint[];
  exams?: ExamRecord[];
  studentDocuments?: StudentDocument[];
  passingPercentage?: number;
}

function renderStudentExamPerformanceBody(
  doc: jsPDF,
  params: StudentExamPerformancePdfParams,
  report: StudentExamPerformanceReportData,
  initialY: number
): void {
  let y = initialY;

  // Full identity box when complete student metadata is present
  if (params.student.track && params.student.guardianName) {
    const resolvedAssets = params.studentDocuments
      ? resolveStudentVisualAssets(params.student, params.studentDocuments)
      : { portraitDataUrl: params.student.photoUrl || null };
    y = drawStudentIdentityBadge(
      doc,
      params.student as Student,
      params.student.photoUrl || resolvedAssets.portraitDataUrl,
      y
    );
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(11, 61, 46);
    doc.text(pdfSafe(`${report.studentName} (${report.studentCode || report.studentId})`), 14, y + 3);
    y += 9;
  }

  // 1. Performance & Integrity KPI Strip
  const trendLabel =
    report.summary.trendDirection === 'improving'
      ? `Improving (+${report.summary.trendDeltaPct}%)`
      : report.summary.trendDirection === 'declining'
        ? `Declining (${report.summary.trendDeltaPct}%)`
        : `Steady (${report.summary.trendDeltaPct >= 0 ? '+' : ''}${report.summary.trendDeltaPct}%)`;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8.5, fontStyle: 'bold', textColor: [14, 36, 25] },
    head: [
      [
        'Exams Sat',
        'Average %',
        'High / Low',
        `Pass Rate (>=${report.passingPercentage}%)`,
        'Trend',
        'Focus Alerts',
      ],
    ],
    body: [
      [
        String(report.summary.totalExams),
        `${report.summary.averagePercentage}%`,
        `${report.summary.highestPercentage}% / ${report.summary.lowestPercentage}%`,
        `${report.summary.passRatePct}% (${report.summary.passedCount}/${report.summary.totalExams})`,
        pdfSafe(trendLabel),
        String(report.summary.totalFocusEvents),
      ],
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 20) + 7;

  // 2. Subject-by-Subject Analytics Visual Bar Chart + Table
  const subjects = report.analytics.subjectAverageSeries;
  if (subjects.length > 0) {
    const barChartHeight = Math.min(60, 14 + subjects.length * 9);
    if (y + barChartHeight > 270) {
      doc.addPage('a4', 'portrait');
      y = 18;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(11, 61, 46);
    doc.text('Subject Performance Overview', 14, y);
    y += 4;

    const chartLeft = 58;
    const chartWidth = 112;
    const barH = 5.5;
    const rowStep = 8.5;
    const displaySubjects = subjects.slice(0, 6);

    const passLineX = chartLeft + (chartWidth * report.passingPercentage) / 100;
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.35);
    doc.line(passLineX, y - 1, passLineX, y + displaySubjects.length * rowStep);

    displaySubjects.forEach((item, idx) => {
      const rowY = y + idx * rowStep;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(51, 78, 63);
      doc.text(pdfSafe(item.subject).slice(0, 24), 14, rowY + 4.2);

      doc.setFillColor(234, 243, 237);
      doc.rect(chartLeft, rowY, chartWidth, barH, 'F');

      const fillW = Math.max(1.5, (chartWidth * Math.min(100, item.avgPercentage)) / 100);
      if (item.avgPercentage >= report.passingPercentage) {
        doc.setFillColor(21, 128, 61);
      } else {
        doc.setFillColor(217, 119, 6);
      }
      doc.rect(chartLeft, rowY, fillW, barH, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(11, 61, 46);
      doc.text(
        `${item.avgPercentage}% (${item.submissions})`,
        chartLeft + chartWidth + 3,
        rowY + 4.2
      );
    });

    y += displaySubjects.length * rowStep + 5;

    autoTable(doc, {
      startY: y,
      theme: 'striped',
      headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      head: [['Subject', 'Sittings', 'Avg Marks', 'Avg Score (%)', 'Pass Rate (%)']],
      body: subjects.map((s) => [
        pdfSafe(s.subject),
        String(s.submissions),
        String(s.avgMarks),
        `${s.avgPercentage}%`,
        `${s.passRatePct}%`,
      ]),
    });

    y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 25) + 7;
  }

  // 3. Performance Trend & Pass/Fail Over Time Table
  const trendRows = report.analytics.performanceTrendSeries;
  if (trendRows.length > 0) {
    if (y > 240) {
      doc.addPage('a4', 'portrait');
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(11, 61, 46);
    doc.text('Performance Trends & Pass/Fail Distribution Over Time', 14, y);
    y += 3;

    const passFailMap = new Map(
      report.analytics.passFailOverTimeSeries.map((pf) => [pf.dateKey, pf])
    );

    autoTable(doc, {
      startY: y,
      theme: 'striped',
      headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      head: [['Date', 'Sittings', 'Avg Score (%)', 'Top Score (%)', 'Passed', 'Failed']],
      body: trendRows.map((pt) => {
        const pf = passFailMap.get(pt.dateKey);
        return [
          pt.dateKey,
          String(pt.submissions),
          `${pt.avgPercentage}%`,
          `${pt.topPercentage}%`,
          String(pf?.passed ?? 0),
          String(pf?.failed ?? 0),
        ];
      }),
    });

    y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 25) + 7;
  }

  // 4. Complete Exam Sitting & Integrity History
  if (y > 240) {
    doc.addPage('a4', 'portrait');
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 61, 46);
  doc.text(`Exam Sitting History (${report.attemptHistory.length})`, 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5 },
    head: [
      ['Date', 'Exam / Assessment', 'Subject', 'Score', '%', 'Grade', 'Result', 'Duration', 'Alerts'],
    ],
    body:
      report.attemptHistory.length > 0
        ? report.attemptHistory.map((row) => [
            row.dateKey,
            pdfSafe(row.examTitle),
            pdfSafe(row.subject),
            `${row.marks}/${row.maxMarks}`,
            `${row.percentage}%`,
            pdfSafe(row.gradeBand),
            row.passed ? 'PASS' : 'NEEDS WORK',
            pdfSafe(row.durationLabel),
            String(row.focusEventsCount),
          ])
        : [['-', 'No completed exams or assessments recorded yet', '-', '-', '-', '-', '-', '-', '0']],
  });
}

export async function buildStudentExamPerformancePdfDoc(
  params: StudentExamPerformancePdfParams
): Promise<{
  doc: jsPDF;
  fileName: string;
  verificationCode: string;
  report: StudentExamPerformanceReportData;
}> {
  const passMin = params.passingPercentage ?? 50;
  const report = computeStudentExamPerformanceReport({
    student: {
      id: params.student.id,
      code: params.student.code,
      fullName: params.student.fullName,
    },
    examAttempts: params.examAttempts,
    examBlueprints: params.examBlueprints,
    exams: params.exams,
    passingPercentage: passMin,
  });

  const verificationCode = buildVerificationCode('AFQ-EXM');
  const safeCode = (report.studentCode || report.studentId || 'student')
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 32);
  const fileName = `alfurqaan-exam-analytics-${safeCode}-${todayISOEthiopia()}.pdf`;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const y = await addAlFurqaanHeader(
    doc,
    'STUDENT EXAM PERFORMANCE & ANALYTICS REPORT',
    `${report.studentName} (${report.studentCode || report.studentId}) · Verification: ${verificationCode} · ${todayISOEthiopia()}`
  );

  renderStudentExamPerformanceBody(doc, params, report, y);

  await addAlFurqaanFooter(
    doc,
    `Student Exam Performance & Analytics · ${report.studentCode || report.studentId} · ${verificationCode}`
  );

  return { doc, fileName, verificationCode, report };
}

export async function exportStudentExamPerformancePdf(
  params: StudentExamPerformancePdfParams
): Promise<{
  fileName: string;
  verificationCode: string;
  report: StudentExamPerformanceReportData;
}> {
  const { doc, fileName, verificationCode, report } =
    await buildStudentExamPerformancePdfDoc(params);
  doc.save(fileName);
  return { fileName, verificationCode, report };
}

export interface HalaqahBulkExamReportsPdfParams {
  halaqahName: string;
  muallimName?: string;
  students: Array<Pick<Student, 'id' | 'code' | 'fullName'> & Partial<Student>>;
  examAttempts: ExamAttempt[];
  examBlueprints: ExamBlueprint[];
  exams?: ExamRecord[];
  passingPercentage?: number;
}

export async function buildHalaqahBulkExamReportsPdfDoc(
  params: HalaqahBulkExamReportsPdfParams
): Promise<{
  doc: jsPDF;
  fileName: string;
  verificationCode: string;
  studentReports: StudentExamPerformanceReportData[];
}> {
  const passMin = params.passingPercentage ?? 50;
  const verificationCode = buildVerificationCode('AFQ-HLQ');
  const safeHalaqah = (params.halaqahName || 'halaqah')
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 32);
  const fileName = `alfurqaan-halaqah-bulk-reports-${safeHalaqah}-${todayISOEthiopia()}.pdf`;

  const studentReports = params.students.map((stu) =>
    computeStudentExamPerformanceReport({
      student: {
        id: stu.id,
        code: stu.code,
        fullName: stu.fullName,
      },
      examAttempts: params.examAttempts,
      examBlueprints: params.examBlueprints,
      exams: params.exams,
      passingPercentage: passMin,
    })
  );

  const ranked = studentReports
    .map((rep, idx) => ({ stu: params.students[idx], rep }))
    .sort((a, b) => b.rep.summary.averagePercentage - a.rep.summary.averagePercentage);

  const activeLearners = ranked.filter((r) => r.rep.summary.totalExams > 0);
  const cohortAvg =
    activeLearners.length > 0
      ? Math.round(
          activeLearners.reduce((sum, r) => sum + r.rep.summary.averagePercentage, 0) /
            activeLearners.length
        )
      : 0;
  const totalSittings = ranked.reduce((sum, r) => sum + r.rep.summary.totalExams, 0);
  const totalPassed = ranked.reduce((sum, r) => sum + r.rep.summary.passedCount, 0);
  const cohortPassRate = totalSittings > 0 ? Math.round((totalPassed / totalSittings) * 100) : 0;
  const totalFocusAlerts = ranked.reduce((sum, r) => sum + r.rep.summary.totalFocusEvents, 0);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = await addAlFurqaanHeader(
    doc,
    'HALAQAH BULK EXAM PERFORMANCE & ANALYTICS',
    `${params.halaqahName}${params.muallimName ? ` · Mu'allim: ${params.muallimName}` : ''} · ${params.students.length} Student(s) · ${verificationCode}`
  );

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 9, fontStyle: 'bold', textColor: [14, 36, 25] },
    head: [['Students Exported', 'Cohort Avg %', `Cohort Pass (>=${passMin}%)`, 'Total Sittings', 'Focus Alerts']],
    body: [
      [
        String(params.students.length),
        `${cohortAvg}%`,
        `${cohortPassRate}% (${totalPassed}/${totalSittings})`,
        String(totalSittings),
        String(totalFocusAlerts),
      ],
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 20) + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 61, 46);
  doc.text(`Ranked Cohort Summary — ${pdfSafe(params.halaqahName)}`, 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['Rank', 'Student Code', 'Full Name', 'Exams', 'Avg %', 'Pass Rate', 'Focus Alerts', 'Standing']],
    body:
      ranked.length > 0
        ? ranked.map((item, idx) => [
            `#${idx + 1}`,
            pdfSafe(item.rep.studentCode || item.rep.studentId),
            pdfSafe(item.rep.studentName),
            String(item.rep.summary.totalExams),
            `${item.rep.summary.averagePercentage}%`,
            `${item.rep.summary.passRatePct}%`,
            String(item.rep.summary.totalFocusEvents),
            item.rep.summary.totalExams === 0
              ? 'NO DATA'
              : item.rep.summary.averagePercentage >= passMin
                ? 'PASSING'
                : 'NEEDS SUPPORT',
          ])
        : [['-', '-', 'No students selected in this Halaqah', '0', '0%', '0%', '0', '-']],
  });

  // Render individual student performance report sections on clean subsequent pages
  for (const item of ranked) {
    doc.addPage('a4', 'portrait');
    const studentStartY = await addAlFurqaanHeader(
      doc,
      'STUDENT EXAM PERFORMANCE & ANALYTICS',
      `${item.rep.studentName} (${item.rep.studentCode || item.rep.studentId}) · Halaqah: ${params.halaqahName}`
    );
    renderStudentExamPerformanceBody(
      doc,
      {
        student: item.stu,
        examAttempts: params.examAttempts,
        examBlueprints: params.examBlueprints,
        exams: params.exams,
        passingPercentage: passMin,
      },
      item.rep,
      studentStartY
    );
  }

  await addAlFurqaanFooter(
    doc,
    `Halaqah Bulk Reports · ${params.halaqahName} · ${verificationCode}`
  );

  return { doc, fileName, verificationCode, studentReports };
}

export async function exportHalaqahBulkExamReportsPdf(
  params: HalaqahBulkExamReportsPdfParams
): Promise<{
  fileName: string;
  verificationCode: string;
  studentCount: number;
}> {
  const { doc, fileName, verificationCode, studentReports } =
    await buildHalaqahBulkExamReportsPdfDoc(params);
  doc.save(fileName);
  return {
    fileName,
    verificationCode,
    studentCount: studentReports.length,
  };
}

export interface StaffPerformanceAttendancePdfParams {
  staff: StaffMember[];
  attendance: AttendanceRecord[];
  teacherEvaluations: TeacherEvaluation[];
  dateFrom?: string;
  dateTo?: string;
  generatedByName?: string;
}

export async function buildStaffPerformanceAttendancePdfDoc(
  params: StaffPerformanceAttendancePdfParams
): Promise<{
  doc: jsPDF;
  fileName: string;
  verificationCode: string;
  analytics: StaffAttendancePerformanceAnalytics;
}> {
  const analytics = computeStaffAttendanceAndPerformanceTrends({
    staff: params.staff,
    attendance: params.attendance,
    teacherEvaluations: params.teacherEvaluations,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
  });

  const verificationCode = buildVerificationCode('AFQ-STF');
  const fileName = `alfurqaan-staff-performance-attendance-${todayISOEthiopia()}.pdf`;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const periodLabel =
    params.dateFrom || params.dateTo
      ? `Period: ${params.dateFrom || 'Start'} to ${params.dateTo || todayISOEthiopia()}`
      : `All Recorded Logs · Generated ${todayISOEthiopia()}`;

  let y = await addAlFurqaanHeader(
    doc,
    'STAFF PERFORMANCE & ATTENDANCE TRENDS REPORT',
    `${periodLabel} · ${analytics.summary.totalStaff} Staff Members · Ref: ${verificationCode}`
  );

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 9, fontStyle: 'bold', textColor: [14, 36, 25] },
    head: [
      [
        'Active / Total Staff',
        'Attendance Rate',
        'Attendance Logs (P / L / A)',
        'Evaluations Logged',
        'Avg Evaluation Score',
      ],
    ],
    body: [
      [
        `${analytics.summary.activeStaff} / ${analytics.summary.totalStaff}`,
        `${analytics.summary.overallAttendanceRate}%`,
        `${analytics.summary.totalAttendanceLogs} (${analytics.summary.presentCount}P / ${analytics.summary.lateCount}L / ${analytics.summary.absentCount}A)`,
        String(analytics.summary.totalEvaluations),
        `${analytics.summary.averageEvaluationScore} / 100`,
      ],
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 20) + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 61, 46);
  doc.text('Staff Performance & Attendance Breakdown', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 7.5 },
    bodyStyles: { fontSize: 7.5 },
    head: [
      [
        'Code',
        'Full Name',
        'Role',
        'Att. Rate',
        'P / L / A',
        'Latest Sign-In / Out',
        'Evals',
        'Prep / Method / Track / Punct.',
        'Avg Score',
      ],
    ],
    body:
      analytics.staffRows.length > 0
        ? analytics.staffRows.map((row) => [
            pdfSafe(row.staffCode),
            pdfSafe(row.fullName),
            pdfSafe(row.role.replace(/_/g, ' ').toUpperCase()),
            row.totalLogs > 0 ? `${row.attendanceRate}%` : '-',
            `${row.presentCount} / ${row.lateCount} / ${row.absentCount}`,
            row.latestDate !== '-'
              ? `${row.latestDate} (${row.latestSignInTime}–${row.latestSignOutTime})`
              : '-',
            String(row.evaluationCount),
            row.evaluationCount > 0
              ? `${row.avgLessonPrep} / ${row.avgTeachingMethod} / ${row.avgStudentTracking} / ${row.avgPunctuality}`
              : '-',
            row.evaluationCount > 0 ? `${row.avgTotalScore}/100` : '-',
          ])
        : [['-', 'No staff records available', '-', '-', '-', '-', '0', '-', '-']],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 30) + 8;
  if (y > 165) {
    doc.addPage('a4', 'landscape');
    y = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 61, 46);
  doc.text('Daily Staff Attendance Trends Over Time', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['Date', 'Logged Staff', 'Present', 'Late', 'Left Early', 'Excused', 'Absent', 'Attendance Rate']],
    body:
      analytics.dailyTrends.length > 0
        ? analytics.dailyTrends.slice(0, 31).map((tr) => [
            tr.date,
            String(tr.totalLogs),
            String(tr.presentCount),
            String(tr.lateCount),
            String(tr.leftEarlyCount),
            String(tr.excusedCount),
            String(tr.absentCount),
            `${tr.attendanceRate}%`,
          ])
        : [['-', '0', '0', '0', '0', '0', '0', '0%']],
  });

  if (analytics.recentEvaluations.length > 0) {
    y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 25) + 8;
    if (y > 165) {
      doc.addPage('a4', 'landscape');
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(11, 61, 46);
    doc.text('Recent Teacher Performance Evaluations & Improvement Actions', 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      theme: 'striped',
      headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      head: [['Date', 'Code', 'Staff Name', 'Evaluator', 'Total Score', 'Improvement Action', 'Notes']],
      body: analytics.recentEvaluations.map((ev) => [
        ev.date,
        pdfSafe(ev.staffCode),
        pdfSafe(ev.staffName),
        pdfSafe(ev.evaluatorName),
        `${ev.totalScore}/100`,
        pdfSafe(ev.improvementAction),
        pdfSafe(ev.notes),
      ]),
    });
  }

  await addAlFurqaanFooter(
    doc,
    `Staff Performance & Attendance · ${verificationCode}${params.generatedByName ? ` · By ${params.generatedByName}` : ''}`
  );

  return { doc, fileName, verificationCode, analytics };
}

export async function exportStaffPerformanceAttendancePdf(
  params: StaffPerformanceAttendancePdfParams
): Promise<{
  fileName: string;
  verificationCode: string;
  analytics: StaffAttendancePerformanceAnalytics;
}> {
  const { doc, fileName, verificationCode, analytics } =
    await buildStaffPerformanceAttendancePdfDoc(params);
  doc.save(fileName);
  return { fileName, verificationCode, analytics };
}

export async function exportBuusiiStatementPdf(params: {
  lang: MarkazLanguage;
  sponsors: Sponsor[];
  donations: Donation[];
  pledges: Pledge[];
  ethiopianMonth: string;
  ethiopianYear: number;
  preparedBy?: string;
}): Promise<{ fileName: string; verificationCode: string }> {
  const { lang, sponsors, donations, pledges, ethiopianMonth, ethiopianYear, preparedBy } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const verificationCode = `PDF-BM-${ethiopianYear}-${ethiopianMonth.toUpperCase().slice(0, 6)}`;
  const rows = buildBuusiiLedgerRows({
    sponsors,
    donations,
    ethiopianMonth,
    ethiopianYear,
  });
  const sep = computeSeparatedFinanceMetrics({
    sponsors,
    donations,
    pledges,
    students: [],
    invoices: [],
    payments: [],
    ethiopianMonth,
    ethiopianYear,
  });

  const y = await addAlFurqaanHeader(
    doc,
    'GABAASA BUUSII MISEENSAA (MONTHLY SUPPORT MEMBER STATEMENT)',
    `Separated Member Contribution & Sponsorship Reconciliation · ${ethiopianMonth} ${ethiopianYear} A.L.I · ${verificationCode}`
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(11, 25, 44);
  doc.text(
    pdfSafe(
      `Supporters: ${sep.buusiiMembersCount} · Expected: ${formatETB(sep.buusiiExpectedETB, lang)} · Verified Collected: ${formatETB(sep.buusiiCollectedETB, lang)} · Remaining: ${formatETB(sep.buusiiOutstandingETB, lang)} · Pending Pledges: ${sep.buusiiPendingPledgesCount}`
    ),
    14,
    y + 2
  );

  autoTable(doc, {
    startY: y + 7,
    theme: 'striped',
    headStyles: { fillColor: [11, 25, 44], textColor: [253, 230, 138], fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [
      [
        'BM-ID',
        'Supporter Name',
        'Category',
        'Cycle',
        'Bank',
        'Phone',
        'Expected',
        'Verified Paid',
        'Remaining',
        'Status',
      ],
    ],
    body:
      rows.length > 0
        ? rows.map((r) => [
            pdfSafe(r.memberCode),
            pdfSafe(r.fullName),
            pdfSafe(r.memberTier),
            pdfSafe(r.billingCycle),
            pdfSafe(r.preferredBank),
            pdfSafe(r.phone),
            formatETB(r.expectedETB, lang),
            formatETB(r.verifiedPaidETB, lang),
            formatETB(r.remainingETB, lang),
            r.status,
          ])
        : [['-', 'No supporter records in period', '-', '-', '-', '-', '0 ETB', '0 ETB', '0 ETB', '-']],
  });

  await addAlFurqaanFooter(
    doc,
    `Buusii Miseensaa Track 1A · ${ethiopianMonth} ${ethiopianYear} A.L.I${preparedBy ? ` · By ${preparedBy}` : ''}`
  );

  const fileName = `AlFurqaan_Buusii_Statement_${ethiopianMonth}_${ethiopianYear}.pdf`;
  doc.save(fileName);
  return { fileName, verificationCode };
}

export async function exportStudentMonthlyFeeStatementPdf(params: {
  lang: MarkazLanguage;
  students: Student[];
  invoices: Invoice[];
  payments: Payment[];
  feePlans?: FeePlan[];
  ethiopianMonth: string;
  ethiopianYear: number;
  preparedBy?: string;
}): Promise<{ fileName: string; verificationCode: string }> {
  const {
    lang,
    students,
    invoices,
    payments,
    feePlans = [],
    ethiopianMonth,
    ethiopianYear,
    preparedBy,
  } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const verificationCode = `PDF-SF-${ethiopianYear}-${ethiopianMonth.toUpperCase().slice(0, 6)}`;
  const rows = buildStudentFeeLedgerRows({
    students,
    invoices,
    payments,
    feePlans,
    ethiopianMonth,
    ethiopianYear,
  });
  const sep = computeSeparatedFinanceMetrics({
    sponsors: [],
    donations: [],
    pledges: [],
    students,
    invoices,
    payments,
    feePlans,
    ethiopianMonth,
    ethiopianYear,
  });

  const y = await addAlFurqaanHeader(
    doc,
    "GABAASA KAFFALTII JI'AA BARATTOOTAA (STUDENT MONTHLY FEES STATEMENT)",
    `Separated Academic Student Tuition Ledger · ${ethiopianMonth} ${ethiopianYear} A.L.I · ${verificationCode}`
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(6, 95, 70);
  doc.text(
    pdfSafe(
      `Students: ${sep.studentCount} · Expected Tuition: ${formatETB(sep.studentExpectedETB, lang)} · Verified Collected: ${formatETB(sep.studentCollectedETB, lang)} · Remaining: ${formatETB(sep.studentOutstandingETB, lang)} (${sep.studentCollectionRate}%)`
    ),
    14,
    y + 2
  );

  autoTable(doc, {
    startY: y + 7,
    theme: 'striped',
    headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [
      [
        'ST-ID',
        'Student Name',
        'Halaqah',
        'Damee',
        'Monthly Fee',
        'Verified Paid',
        'Remaining',
        'Status',
      ],
    ],
    body:
      rows.length > 0
        ? rows.map((r) => [
            pdfSafe(r.studentCode),
            pdfSafe(r.fullName),
            pdfSafe(r.halaqahGroup),
            pdfSafe(r.branchDisplay),
            formatETB(r.expectedFeeETB, lang),
            formatETB(r.verifiedPaidETB, lang),
            formatETB(r.remainingETB, lang),
            r.status,
          ])
        : [['-', 'No student fee records in period', '-', '-', '0 ETB', '0 ETB', '0 ETB', '-']],
  });

  await addAlFurqaanFooter(
    doc,
    `Student Monthly Fees Track 1B · ${ethiopianMonth} ${ethiopianYear} A.L.I${preparedBy ? ` · By ${preparedBy}` : ''}`
  );

  const fileName = `AlFurqaan_Student_Fees_${ethiopianMonth}_${ethiopianYear}.pdf`;
  doc.save(fileName);
  return { fileName, verificationCode };
}

export async function exportMonthlyGuardianSummaryPdf(params: {
  lang: MarkazLanguage;
  report: MonthlyGuardianProgressReport;
  tenantName?: string;
  preparedBy?: string;
}): Promise<{ fileName: string; verificationCode: string }> {
  const { lang, report, tenantName, preparedBy } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const verificationCode = buildVerificationCode('AFQ-MR');

  let y = await addAlFurqaanHeader(
    doc,
    'Monthly Student Progress & Attendance Summary (Guardian Report)',
    `${tenantName || 'Al-Furqaan Markaz'} · Month ${report.monthYYYYMM} · ${report.studentCode}`
  );

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [11, 25, 44], textColor: [251, 191, 36], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    head: [['Learner & Guardian Field', 'Details', 'Monthly Metric', 'Value']],
    body: [
      ['Student Code & Name', pdfSafe(`${report.studentCode} - ${report.studentName}`), 'Attendance Rate', `${report.attendanceRatePct}% (${report.presentCount + report.lateCount}/${report.totalSessions})`],
      ['Guardian', pdfSafe(`${report.guardianName} (${report.guardianPhone})`), 'Absent / Excused', `${report.absentCount} absent / ${report.excusedCount} excused`],
      ['Halaqah & Damee', pdfSafe(`${report.halaqahGroup} · ${report.branchDisplay}`), 'Hifz Sessions / Pages', `${report.hifzEntriesCount} logs · ${report.totalSabaqPages} pages`],
      ['Program & Juz', pdfSafe(`${report.programDisplay} (Juz ${report.juzCompleted}/30)`), 'Published Exam Avg', report.averageExamScore !== null ? `${report.averageExamScore}/100` : 'Pending'],
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 36) + 7;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, y, 182, 22, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 25, 44);
  doc.text('Automated Guardian Summary:', 18, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const summaryBody = pdfSafe(lang === 'om' ? report.summaryTextOm : report.summaryTextEn);
  const wrapped = doc.splitTextToSize(summaryBody, 174);
  doc.text(wrapped.slice(0, 3), 18, y + 11.5);
  y += 28;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 25, 44);
  doc.text(`Monthly Hifz Logs (${report.monthYYYYMM})`, 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['Date', 'Surah', 'Sabaq Range', 'Pages', 'Grade']],
    body:
      report.recentLogs.length > 0
        ? report.recentLogs.map((l) => [
            l.date,
            pdfSafe(l.currentSurah),
            pdfSafe(l.sabaqRange),
            String(l.sabaqPages),
            pdfSafe(l.grade),
          ])
        : [['-', 'No Hifz logs recorded for this month', '-', '-', '-']],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 28) + 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 25, 44);
  doc.text('Published Examination Results', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [11, 25, 44], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    head: [['Date', 'Assessment', 'Juz Tested', 'Score', 'Grade']],
    body:
      report.recentExams.length > 0
        ? report.recentExams.map((ex) => [
            ex.date,
            pdfSafe(ex.examType),
            pdfSafe(ex.juzTested),
            `${ex.totalScore}/100`,
            pdfSafe(ex.grade),
          ])
        : [['-', 'No published exam scores in this period', '-', '-', '-']],
  });

  await addAlFurqaanFooter(
    doc,
    `Guardian Monthly Report ${report.monthYYYYMM} · ${report.studentCode} · Ref ${verificationCode}${preparedBy ? ` · By ${preparedBy}` : ''}`
  );

  const fileName = `AlFurqaan_Guardian_Report_${report.studentCode}_${report.monthYYYYMM}.pdf`;
  doc.save(fileName);
  return { fileName, verificationCode };
}

export async function exportFilteredStudentsListPdf(params: {
  students: Student[];
  filterSummary?: string;
  institutionName?: string;
  preparedBy?: string;
  saveDownload?: boolean;
}): Promise<{ fileName: string; verificationCode: string; rowCount: number }> {
  const {
    students,
    filterSummary = 'All Filtered Students',
    institutionName = 'Markazul-Furqaan',
    preparedBy,
    saveDownload = true,
  } = params;
  const dateTag = todayISOEthiopia();
  const verificationCode = buildVerificationCode('AFQ-STU');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  let y = await addAlFurqaanHeader(
    doc,
    'Filtered Student Directory Report',
    `${institutionName} · Filter: ${filterSummary} · Total Listed: ${students.length}`
  );

  const activeCount = students.filter((s) => s.status === 'active').length;
  const graduatedCount = students.filter((s) => s.status === 'graduated').length;
  const avgJuz =
    students.length > 0
      ? Number(
          (
            students.reduce((sum, s) => sum + (Number(s.juzLevel) || 0), 0) / students.length
          ).toFixed(1)
        )
      : 0;
  const sponsorshipCount = students.filter((s) => s.sponsorshipEligible).length;

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    headStyles: { fillColor: [11, 25, 44], textColor: [251, 191, 36], fontSize: 8 },
    bodyStyles: { fontSize: 8.5, fontStyle: 'bold', textColor: [11, 25, 44] },
    head: [['Filtered Total', 'Active', 'Graduated', 'Avg Juz Level', 'Sponsorship Eligible', 'Report Date']],
    body: [
      [
        String(students.length),
        String(activeCount),
        String(graduatedCount),
        `${avgJuz} / 30`,
        String(sponsorshipCount),
        dateTag,
      ],
    ],
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 18) + 6;

  autoTable(doc, {
    startY: y,
    theme: 'striped',
    headStyles: { fillColor: [11, 61, 46], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 7.5, textColor: [15, 23, 42] },
    head: [['#', 'Student ID', 'Damee', 'Full Name', 'Halaqah', 'Program / Surah', 'Juz', 'Guardian & Phone', 'Status']],
    body:
      students.length > 0
        ? students.map((s, idx) => [
            String(idx + 1),
            pdfSafe(s.code),
            pdfSafe(s.branchCodes?.join(', ') || s.branchCode || 'D01'),
            pdfSafe(s.fullName),
            pdfSafe(s.halaqahGroup || 'Unassigned'),
            pdfSafe(s.program || s.sagantaaBarnootaa?.join(', ') || s.currentSurah || '-'),
            `${Number(s.juzLevel) || 0}/30`,
            pdfSafe(`${s.guardianName || '-'} (${s.guardianPhone || '-'})`),
            pdfSafe(s.status),
          ])
        : [['-', '-', '-', 'No students match current filter', '-', '-', '-', '-', '-']],
  });

  await addAlFurqaanFooter(
    doc,
    `${institutionName} · Filtered Directory (${students.length}) · Ref ${verificationCode}${preparedBy ? ` · By ${preparedBy}` : ''}`
  );

  const fileName = `AlFurqaan_Filtered_Students_${dateTag}.pdf`;
  if (saveDownload) {
    doc.save(fileName);
  }
  return { fileName, verificationCode, rowCount: students.length };
}





