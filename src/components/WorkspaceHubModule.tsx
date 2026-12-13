import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FolderOpen,
  HardDrive,
  Inbox,
  Mail,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  connectGoogleWorkspacePopup,
  subscribeWorkspaceToken,
} from '../lib/firebase.ts';
import {
  appendRowsToSheet,
  createMarkazSpreadsheet,
  DriveFileSummary,
  getSpreadsheetMetadata,
  GmailMessageSummary,
  listDriveFiles,
  listRecentGmailMessages,
  readSheetRange,
  sendGmailMessage,
  SheetInfo,
  trashDriveFile,
  uploadFileToDrive,
  WorkspaceAuthError,
} from '../lib/googleWorkspace.ts';
import { logAuditEvent } from '../lib/markazDb.ts';
import { t } from '../shared/i18n.ts';
import { formatETB, todayISOEthiopia } from '../shared/quranData.ts';
import {
  AttendanceRecord,
  HifzLog,
  MarkazLanguage,
  Payment,
  Student,
  UserProfile,
} from '../shared/types.ts';
import { MarkazCrest } from './PwaControls.tsx';

interface WorkspaceHubModuleProps {
  lang: MarkazLanguage;
  user: UserProfile;
  students: Student[];
  attendance: AttendanceRecord[];
  hifzLogs: HifzLog[];
  payments: Payment[];
}

interface PendingConfirmation {
  title: string;
  description: string;
  details: Array<{ label: string; value: string }>;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void>;
}

function buildDataset(
  dataset: 'students' | 'attendance' | 'hifz' | 'finance',
  students: Student[],
  attendance: AttendanceRecord[],
  hifzLogs: HifzLog[],
  payments: Payment[]
): { title: string; tabTitle: string; headers: string[]; rows: (string | number)[][] } {
  if (dataset === 'attendance') {
    return {
      title: `Al-Furqaan Attendance Log (${todayISOEthiopia()})`,
      tabTitle: 'Attendance',
      headers: ['Date', 'Type', 'Code', 'Full Name', 'Session', 'Status', 'QR Verified', 'Note'],
      rows: attendance.slice(0, 200).map((a) => [
        a.date,
        a.recordType,
        a.targetCode || '-',
        a.targetName,
        a.session,
        a.status,
        a.qrVerified ? 'Yes' : 'No',
        a.reason || '',
      ]),
    };
  }
  if (dataset === 'hifz') {
    return {
      title: `Al-Furqaan Hifz Progress (${todayISOEthiopia()})`,
      tabTitle: 'HifzProgress',
      headers: ['Date', 'Code', 'Student', 'Current Surah', 'Sabaq Range', 'Pages', 'Sabqi', 'Manzil', 'Grade'],
      rows: hifzLogs.slice(0, 200).map((l) => [
        l.date,
        l.studentCode,
        l.studentName,
        l.currentSurah,
        l.sabaqRange,
        l.sabaqPages,
        l.sabqiJuz,
        l.manzilJuz,
        l.grade,
      ]),
    };
  }
  if (dataset === 'finance') {
    return {
      title: `Al-Furqaan Tuition Receipts (${todayISOEthiopia()})`,
      tabTitle: 'TuitionReceipts',
      headers: ['Receipt #', 'Date', 'Student', 'Payer', 'Channel', 'Amount (ETB)', 'Status'],
      rows: payments.slice(0, 200).map((p) => [
        p.receiptNo,
        p.transactionDate,
        p.studentName,
        p.payerName,
        p.method,
        p.amountETB,
        p.reversalStatus,
      ]),
    };
  }
  return {
    title: `Al-Furqaan Student Roster (${todayISOEthiopia()})`,
    tabTitle: 'Students',
    headers: ['Code', 'Full Name', 'Gender', 'Track', 'Halaqah', 'Sagantaa Barnootaa', 'Juz', 'Guardian', 'Phone', 'Status'],
    rows: students.slice(0, 200).map((s) => [
      s.code,
      s.fullName,
      s.gender,
      s.track,
      s.halaqahGroup || '-',
      s.program || (s.sagantaaBarnootaa?.length ? s.sagantaaBarnootaa.join(', ') : s.currentSurah),
      s.juzLevel,
      s.guardianName,
      s.guardianPhone,
      s.status,
    ]),
  };
}

function toCsvText(headers: string[], rows: (string | number)[][]): string {
  const esc = (v: string | number) => {
    const str = String(v ?? '');
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  return [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
}

export const WorkspaceHubModule: React.FC<WorkspaceHubModuleProps> = ({
  lang,
  user,
  students,
  attendance,
  hifzLogs,
  payments,
}) => {
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [activeTab, setActiveTab] = useState<'drive' | 'sheets' | 'gmail'>('drive');
  const [busy, setBusy] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);

  // Dataset selection for Drive & Sheets
  const [dataset, setDataset] = useState<'students' | 'attendance' | 'hifz' | 'finance'>('students');

  // Drive state
  const [driveSearch, setDriveSearch] = useState('');
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);

  // Sheets state
  const [sheetIdInput, setSheetIdInput] = useState('');
  const [sheetInfo, setSheetInfo] = useState<SheetInfo | null>(null);
  const [selectedSheetTab, setSelectedSheetTab] = useState('');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);

  // Gmail state
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [emailTo, setEmailTo] = useState('markazalfurqan19@gmail.com');
  const [emailSubject, setEmailSubject] = useState(
    `Al-Furqaan Markaz Summary (${todayISOEthiopia()})`
  );
  const [emailBody, setEmailBody] = useState('');

  useEffect(() => {
    return subscribeWorkspaceToken((tok) => setAccessToken(tok));
  }, []);

  const currentDataset = useMemo(
    () => buildDataset(dataset, students, attendance, hifzLogs, payments),
    [dataset, students, attendance, hifzLogs, payments]
  );

  useEffect(() => {
    if (!emailBody) {
      const totalRevenue = payments
        .filter((p) => p.reversalStatus === 'active')
        .reduce((acc, p) => acc + p.amountETB, 0);
      setEmailBody(
        [
          'Assalamu Alaykum Warahmatullahi Wabarakatuh,',
          '',
          `Please find the latest administrative update from ${t(lang, 'brandMain')} (${todayISOEthiopia()}):`,
          `- Enrolled Students: ${students.filter((s) => s.status === 'active').length}`,
          `- Total Attendance Records Logged: ${attendance.length}`,
          `- Total Hifz Logs Recorded: ${hifzLogs.length}`,
          `- Active Tuition Receipts Total: ${formatETB(totalRevenue, lang)}`,
          '',
          'Jazakumullahu Khayran,',
          user.displayName,
          t(lang, 'brandLocation'),
        ].join('\n')
      );
    }
  }, [students, attendance, hifzLogs, payments, lang, user.displayName, emailBody]);

  const handleConnectWorkspace = async () => {
    setConnecting(true);
    setStatusBanner(null);
    try {
      await connectGoogleWorkspacePopup();
      setStatusBanner({ type: 'ok', text: t(lang, 'workspaceConnected') });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to connect Google Workspace',
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleApiError = (err: unknown) => {
    if (err instanceof WorkspaceAuthError) {
      setAccessToken(null);
    }
    setStatusBanner({
      type: 'err',
      text: err instanceof Error ? err.message : 'Google Workspace request failed',
    });
  };

  /* ---------------- DRIVE READ & CONFIRMED WRITES ---------------- */
  const handleLoadDrive = async () => {
    if (!accessToken) return;
    setBusy(true);
    setStatusBanner(null);
    try {
      const files = await listDriveFiles(accessToken, driveSearch);
      setDriveFiles(files);
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusy(false);
    }
  };

  const requestDriveUpload = () => {
    if (!accessToken) return;
    const filename = `AlFurqaan_${currentDataset.tabTitle}_${todayISOEthiopia()}.csv`;
    const csvContent = toCsvText(currentDataset.headers, currentDataset.rows);
    setPendingConfirm({
      title: 'Confirm Upload to Google Drive',
      description: 'Upload this live Markaz CSV report directly to your Google Drive account?',
      details: [
        { label: 'File Name', value: filename },
        { label: 'Dataset', value: currentDataset.title },
        { label: 'Rows Included', value: String(currentDataset.rows.length) },
      ],
      confirmLabel: 'Upload to Google Drive',
      onConfirm: async () => {
        const created = await uploadFileToDrive(accessToken, {
          name: filename,
          content: csvContent,
          mimeType: 'text/csv',
        });
        await logAuditEvent({
          actorRole: user.role,
          action: 'DRIVE_UPLOAD_REPORT',
          entity: 'google_drive',
          entityId: created.id,
          summary: `Uploaded ${filename} to Google Drive`,
        });
        setStatusBanner({
          type: 'ok',
          text: `Uploaded "${created.name}" to Google Drive successfully.`,
        });
        await handleLoadDrive();
      },
    });
  };

  const requestDriveTrash = (file: DriveFileSummary) => {
    if (!accessToken) return;
    setPendingConfirm({
      title: 'Confirm Move File to Trash',
      description: 'Are you sure you want to move this Google Drive file to Trash?',
      details: [
        { label: 'File Name', value: file.name },
        { label: 'File ID', value: file.id },
      ],
      confirmLabel: 'Move to Trash',
      destructive: true,
      onConfirm: async () => {
        await trashDriveFile(accessToken, file.id);
        await logAuditEvent({
          actorRole: user.role,
          action: 'DRIVE_TRASH_FILE',
          entity: 'google_drive',
          entityId: file.id,
          summary: `Trashed Google Drive file ${file.name}`,
        });
        setStatusBanner({ type: 'ok', text: `Moved "${file.name}" to Google Drive Trash.` });
        await handleLoadDrive();
      },
    });
  };

  /* ---------------- SHEETS READ & CONFIRMED WRITES ---------------- */
  const handleInspectSheet = async (overrideId?: string) => {
    if (!accessToken) return;
    const id = (overrideId ?? sheetIdInput).trim();
    if (!id) return;
    setBusy(true);
    setStatusBanner(null);
    try {
      const meta = await getSpreadsheetMetadata(accessToken, id);
      setSheetInfo(meta);
      const firstTab = meta.sheetTitles[0] || '';
      setSelectedSheetTab(firstTab);
      if (firstTab) {
        const rangeData = await readSheetRange(accessToken, id, firstTab);
        setSheetRows(rangeData.rows);
      } else {
        setSheetRows([]);
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchSheetTab = async (tabName: string) => {
    if (!accessToken || !sheetInfo) return;
    setSelectedSheetTab(tabName);
    setBusy(true);
    try {
      const rangeData = await readSheetRange(accessToken, sheetInfo.spreadsheetId, tabName);
      setSheetRows(rangeData.rows);
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusy(false);
    }
  };

  const requestCreateSheet = () => {
    if (!accessToken) return;
    setPendingConfirm({
      title: 'Confirm Create Google Sheet',
      description: 'Create a new Google Spreadsheet populated with live Al-Furqaan Markaz records?',
      details: [
        { label: 'Spreadsheet Title', value: currentDataset.title },
        { label: 'Worksheet Tab', value: currentDataset.tabTitle },
        { label: 'Rows to Write', value: String(currentDataset.rows.length) },
      ],
      confirmLabel: 'Create Google Sheet',
      onConfirm: async () => {
        const created = await createMarkazSpreadsheet(accessToken, currentDataset);
        setSheetInfo(created);
        setSheetIdInput(created.spreadsheetId);
        setSelectedSheetTab(created.sheetTitles[0] || currentDataset.tabTitle);
        setSheetRows([
          currentDataset.headers,
          ...currentDataset.rows.slice(0, 20).map((r) => r.map(String)),
        ]);
        await logAuditEvent({
          actorRole: user.role,
          action: 'SHEETS_CREATE_EXPORT',
          entity: 'google_sheets',
          entityId: created.spreadsheetId,
          summary: `Created Google Sheet "${created.title}" (${currentDataset.rows.length} rows)`,
        });
        setStatusBanner({
          type: 'ok',
          text: `Created Google Sheet "${created.title}" successfully.`,
        });
      },
    });
  };

  const requestAppendSheet = () => {
    if (!accessToken || !sheetInfo || !selectedSheetTab) return;
    setPendingConfirm({
      title: 'Confirm Append Rows to Google Sheet',
      description: `Append ${currentDataset.rows.length} rows from "${currentDataset.tabTitle}" to the existing worksheet tab?`,
      details: [
        { label: 'Spreadsheet', value: sheetInfo.title },
        { label: 'Target Tab', value: selectedSheetTab },
        { label: 'Rows to Append', value: String(currentDataset.rows.length) },
      ],
      confirmLabel: 'Append Rows to Sheet',
      onConfirm: async () => {
        const updated = await appendRowsToSheet(
          accessToken,
          sheetInfo.spreadsheetId,
          selectedSheetTab,
          currentDataset.rows
        );
        await logAuditEvent({
          actorRole: user.role,
          action: 'SHEETS_APPEND_ROWS',
          entity: 'google_sheets',
          entityId: sheetInfo.spreadsheetId,
          summary: `Appended ${updated} rows to "${sheetInfo.title}" [${selectedSheetTab}]`,
        });
        setStatusBanner({
          type: 'ok',
          text: `Appended ${updated} rows into tab "${selectedSheetTab}".`,
        });
        await handleInspectSheet(sheetInfo.spreadsheetId);
      },
    });
  };

  /* ---------------- GMAIL READ & CONFIRMED SEND ---------------- */
  const handleLoadInbox = async () => {
    if (!accessToken) return;
    setBusy(true);
    setStatusBanner(null);
    try {
      const msgs = await listRecentGmailMessages(accessToken, 10);
      setGmailMessages(msgs);
    } catch (err) {
      handleApiError(err);
    } finally {
      setBusy(false);
    }
  };

  const requestSendGmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !emailTo.trim() || !emailSubject.trim()) return;
    setPendingConfirm({
      title: 'Confirm Sending Email via Gmail',
      description: 'Review recipient and message before sending from your connected Gmail account.',
      details: [
        { label: 'Recipient (To)', value: emailTo.trim() },
        { label: 'Subject', value: emailSubject.trim() },
        { label: 'Preview', value: emailBody.slice(0, 140) + (emailBody.length > 140 ? '…' : '') },
      ],
      confirmLabel: 'Send Email Now',
      onConfirm: async () => {
        const sent = await sendGmailMessage(accessToken, {
          to: emailTo,
          subject: emailSubject,
          body: emailBody,
        });
        await logAuditEvent({
          actorRole: user.role,
          action: 'GMAIL_SEND_MESSAGE',
          entity: 'gmail',
          entityId: sent.id,
          summary: `Sent Gmail notice to ${emailTo.trim()} (${emailSubject.trim()})`,
        });
        setStatusBanner({
          type: 'ok',
          text: `Email sent successfully to ${emailTo.trim()}.`,
        });
      },
    });
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    setBusy(true);
    setStatusBanner(null);
    try {
      await pendingConfirm.onConfirm();
      setPendingConfirm(null);
    } catch (err) {
      handleApiError(err);
      setPendingConfirm(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Workspace OAuth Connection Card */}
      <div className="rounded-xl border border-[#C49A45]/60 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <MarkazCrest size={48} />
            <div>
              <h2 className="font-display text-base font-bold text-[#0B3D2E]">
                {t(lang, 'workspaceTitle')}
              </h2>
              <p className="text-xs text-[#4A6355]">
                In-memory client OAuth for Google Drive backups, Google Sheets sync, and Gmail dispatches.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {accessToken ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#145A32]/30 bg-[#EAF3ED] px-3 py-2 text-xs font-bold text-[#145A32]">
                <CheckCircle2 className="h-4 w-4" />
                <span>{t(lang, 'workspaceConnected')}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                <ShieldCheck className="h-4 w-4" />
                <span>OAuth Token Needed</span>
              </span>
            )}
            <button
              type="button"
              disabled={connecting}
              onClick={handleConnectWorkspace}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#747775]/40 bg-white px-4 py-2 text-xs font-bold text-[#1F1F1F] shadow-sm transition hover:bg-[#F8FAFC] disabled:opacity-60"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>
                {connecting
                  ? t(lang, 'loading')
                  : accessToken
                  ? 'Reconnect Workspace Scopes'
                  : t(lang, 'connectWorkspace')}
              </span>
            </button>
          </div>
        </div>

        {statusBanner && (
          <div
            className={`mt-4 rounded-lg border px-4 py-2.5 text-xs font-medium ${
              statusBanner.type === 'ok'
                ? 'border-[#145A32]/30 bg-[#EAF3ED] text-[#0B3D2E]'
                : 'border-red-300 bg-red-50 text-red-900'
            }`}
          >
            {statusBanner.text}
          </div>
        )}
      </div>

      {/* Service Tabs & Dataset Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D6E3DA] bg-white p-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('drive')}
            className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
              activeTab === 'drive'
                ? 'bg-[#145A32] text-white'
                : 'bg-[#F3F7F4] text-[#334E3F] hover:bg-[#EAF3ED]'
            }`}
          >
            <HardDrive className="h-4 w-4" />
            <span>Google Drive</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sheets')}
            className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
              activeTab === 'sheets'
                ? 'bg-[#145A32] text-white'
                : 'bg-[#F3F7F4] text-[#334E3F] hover:bg-[#EAF3ED]'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Google Sheets</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('gmail')}
            className={`inline-flex min-h-[38px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
              activeTab === 'gmail'
                ? 'bg-[#145A32] text-white'
                : 'bg-[#F3F7F4] text-[#334E3F] hover:bg-[#EAF3ED]'
            }`}
          >
            <Mail className="h-4 w-4" />
            <span>Gmail</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-[#4A6355]">Markaz Dataset:</span>
          <select
            value={dataset}
            onChange={(e) =>
              setDataset(e.target.value as 'students' | 'attendance' | 'hifz' | 'finance')
            }
            className="rounded-lg border border-[#D6E3DA] bg-[#F9FBF9] px-3 py-1.5 text-xs font-semibold text-[#0B3D2E]"
          >
            <option value="students">Students ({students.length})</option>
            <option value="attendance">Attendance ({attendance.length})</option>
            <option value="hifz">Hifz Progress ({hifzLogs.length})</option>
            <option value="finance">Tuition Receipts ({payments.length})</option>
          </select>
        </div>
      </div>

      {!accessToken ? (
        <div className="rounded-xl border border-dashed border-[#C49A45] bg-white p-8 text-center">
          <MarkazCrest size={56} className="mx-auto mb-3" />
          <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
            Authorize Google Workspace Session
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-xs text-[#4A6355]">
            For your security, Google Drive, Sheets, and Gmail OAuth access tokens are stored strictly
            in memory during this session and cleared on sign-out. Click below to authorize Workspace APIs.
          </p>
          <button
            type="button"
            disabled={connecting}
            onClick={handleConnectWorkspace}
            className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>{connecting ? t(lang, 'loading') : t(lang, 'connectWorkspace')}</span>
          </button>
        </div>
      ) : (
        <>
          {/* GOOGLE DRIVE TAB */}
          {activeTab === 'drive' && (
            <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={driveSearch}
                    onChange={(e) => setDriveSearch(e.target.value)}
                    placeholder="Filter Drive files by name..."
                    className="min-w-[220px] rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleLoadDrive}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#D6E3DA] bg-[#F3F7F4] px-3.5 py-1.5 text-xs font-bold text-[#0B3D2E] hover:bg-[#EAF3ED]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Load Drive Files</span>
                  </button>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={requestDriveUpload}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
                >
                  <UploadCloud className="h-4 w-4" />
                  <span>Backup {currentDataset.tabTitle} CSV to Drive</span>
                </button>
              </div>

              {driveFiles.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#D6E3DA] p-6 text-center text-xs text-[#4A6355]">
                  Click <strong>Load Drive Files</strong> to browse your Google Drive or click{' '}
                  <strong>Backup CSV to Drive</strong> to archive live Markaz data.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#D6E3DA] bg-[#F3F7F4]">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">File Name</th>
                        <th className="px-3 py-2.5 font-semibold">Type</th>
                        <th className="px-3 py-2.5 font-semibold">Modified</th>
                        <th className="px-3 py-2.5 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAF3ED]">
                      {driveFiles.map((f) => (
                        <tr key={f.id}>
                          <td className="px-3 py-2.5 font-semibold text-[#0B3D2E]">{f.name}</td>
                          <td className="px-3 py-2.5 text-[#4A6355]">
                            {f.mimeType.replace('application/vnd.google-apps.', 'Google ')}
                          </td>
                          <td className="px-3 py-2.5 font-mono-tabular text-[#4A6355]">
                            {f.modifiedTime ? f.modifiedTime.slice(0, 10) : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-right space-x-2">
                            {f.webViewLink && (
                              <a
                                href={f.webViewLink}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded border border-[#145A32]/40 bg-[#EAF3ED] px-2.5 py-1 text-[11px] font-bold text-[#145A32]"
                              >
                                <FolderOpen className="h-3 w-3" />
                                <span>Open</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => requestDriveTrash(f)}
                              className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Trash</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* GOOGLE SHEETS TAB */}
          {activeTab === 'sheets' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                      Sync Markaz Records with Google Sheets
                    </h3>
                    <p className="text-xs text-[#4A6355]">
                      Create a new spreadsheet from live records or inspect an existing Spreadsheet ID.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={requestCreateSheet}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#C49A45] px-4 py-2 text-xs font-bold text-[#0B3D2E] hover:bg-[#D5AE5C]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Create New Sheet ({currentDataset.tabTitle})</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={sheetIdInput}
                    onChange={(e) => setSheetIdInput(e.target.value)}
                    placeholder="Paste existing Google Spreadsheet ID..."
                    dir="ltr"
                    className="min-w-[280px] flex-1 rounded-lg border border-[#D6E3DA] px-3 py-2 font-mono-tabular text-xs outline-none focus:border-[#145A32]"
                  />
                  <button
                    type="button"
                    disabled={busy || !sheetIdInput.trim()}
                    onClick={() => handleInspectSheet()}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#145A32] px-4 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E] disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Read Spreadsheet</span>
                  </button>
                </div>

                {sheetInfo && (
                  <div className="space-y-3 border-t border-[#EAF3ED] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-[#0B3D2E]">{sheetInfo.title}</h4>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {sheetInfo.sheetTitles.map((tab) => (
                            <button
                              key={tab}
                              type="button"
                              onClick={() => handleSwitchSheetTab(tab)}
                              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                                selectedSheetTab === tab
                                  ? 'bg-[#145A32] text-white'
                                  : 'bg-[#F3F7F4] text-[#334E3F]'
                              }`}
                            >
                              {tab}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={requestAppendSheet}
                          className="rounded-lg border border-[#145A32] bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#145A32]"
                        >
                          Append {currentDataset.tabTitle} Rows
                        </button>
                        <a
                          href={sheetInfo.spreadsheetUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#D6E3DA] px-3 py-1.5 text-xs font-semibold text-[#0B3D2E]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Open in Sheets</span>
                        </a>
                      </div>
                    </div>

                    {sheetRows.length > 0 && (
                      <div className="max-h-72 overflow-auto rounded-lg border border-[#D6E3DA]">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#F3F7F4]">
                            <tr>
                              {sheetRows[0].map((cell, idx) => (
                                <th key={idx} className="px-3 py-2 font-semibold">
                                  {cell}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EAF3ED]">
                            {sheetRows.slice(1, 26).map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-3 py-2 text-[#334E3F]">
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* GMAIL TAB */}
          {activeTab === 'gmail' && (
            <div className="grid gap-6 lg:grid-cols-12">
              <form
                onSubmit={requestSendGmail}
                className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3 lg:col-span-6"
              >
                <div className="flex items-center gap-2">
                  <Send className="h-4 w-4 text-[#145A32]" />
                  <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                    Compose & Send via Gmail
                  </h3>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">To *</label>
                  <input
                    type="email"
                    required
                    value={emailTo}
                    onChange={(e) => setEmailTo(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Subject *</label>
                  <input
                    required
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] px-3 py-2 text-xs outline-none focus:border-[#145A32]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Message Body *</label>
                  <textarea
                    required
                    rows={8}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    className="w-full rounded-lg border border-[#D6E3DA] p-3 text-xs leading-relaxed outline-none focus:border-[#145A32]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#145A32] px-5 py-2 text-xs font-bold text-white hover:bg-[#0B3D2E]"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Review & Send Gmail</span>
                </button>
              </form>

              <div className="rounded-xl border border-[#D6E3DA] bg-white p-5 space-y-3 lg:col-span-6">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Inbox className="h-4 w-4 text-[#145A32]" />
                    <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                      Recent Gmail Messages
                    </h3>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleLoadInbox}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#D6E3DA] bg-[#F3F7F4] px-3 py-1.5 text-xs font-bold text-[#0B3D2E]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Refresh Inbox</span>
                  </button>
                </div>

                {gmailMessages.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-[#D6E3DA] p-6 text-center text-xs text-[#4A6355]">
                    Click <strong>Refresh Inbox</strong> to view your recent Gmail messages.
                  </p>
                ) : (
                  <div className="max-h-96 space-y-2.5 overflow-y-auto">
                    {gmailMessages.map((m) => (
                      <div key={m.id} className="rounded-lg border border-[#EAF3ED] bg-[#F9FBF9] p-3 text-xs">
                        <div className="flex justify-between gap-2">
                          <p className="font-bold text-[#0B3D2E]">{m.subject}</p>
                          <span className="shrink-0 text-[10px] text-[#4A6355]">
                            {m.date.slice(0, 16)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] font-medium text-[#145A32]">{m.from}</p>
                        <p className="mt-1 line-clamp-2 text-[11px] text-[#4A6355]">{m.snippet}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Explicit Confirmation Modal for All Workspace Mutations */}
      {pendingConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#C49A45] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#EAF3ED] pb-3">
              <div className="flex items-center gap-2.5">
                <MarkazCrest size={34} />
                <h3 className="font-display text-sm font-bold text-[#0B3D2E]">
                  {pendingConfirm.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="rounded-lg p-1 text-[#4A6355] hover:bg-[#EAF3ED]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs text-[#334E3F]">{pendingConfirm.description}</p>

            <dl className="mt-4 space-y-2 rounded-xl border border-[#D6E3DA] bg-[#F9FBF9] p-3 text-xs">
              {pendingConfirm.details.map((d) => (
                <div key={d.label} className="flex justify-between gap-3">
                  <dt className="font-semibold text-[#4A6355]">{d.label}:</dt>
                  <dd className="text-right font-semibold text-[#0B3D2E] break-all">{d.value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingConfirm(null)}
                className="rounded-lg border border-[#D6E3DA] px-4 py-2 text-xs font-semibold text-[#4A6355]"
              >
                {t(lang, 'cancel')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={executeConfirmedAction}
                className={`rounded-lg px-4 py-2 text-xs font-bold text-white disabled:opacity-60 ${
                  pendingConfirm.destructive
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-[#145A32] hover:bg-[#0B3D2E]'
                }`}
              >
                {busy ? t(lang, 'loading') : pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
