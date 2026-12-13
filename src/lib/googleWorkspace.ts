/**
 * Client-side 1P Google Workspace integration (Drive, Sheets, Gmail)
 * Uses short-lived in-memory OAuth access token obtained from Firebase GoogleAuthProvider popup.
 * All mutating/destructive/email actions MUST be gated behind explicit React confirmation modals.
 */

export const WORKSPACE_SCOPES: string[] = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
];

export class WorkspaceAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

async function workspaceFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    throw new WorkspaceAuthError('Google Workspace session expired. Please reconnect Google Workspace.');
  }
  if (!res.ok) {
    let detail = `Google API error (${res.status})`;
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) detail = errJson.error.message;
    } catch {
      // Ignore parse error
    }
    throw new Error(detail);
  }
  if (res.status === 204) {
    return {} as T;
  }
  return (await res.json()) as T;
}

/* ============================================================================
 * GOOGLE DRIVE API (v3)
 * ========================================================================== */
export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  size?: string;
}

export async function listDriveFiles(
  accessToken: string,
  searchTerm = ''
): Promise<DriveFileSummary[]> {
  const escaped = searchTerm.trim().replace(/'/g, "\\'");
  const q = escaped
    ? `trashed = false and name contains '${escaped}'`
    : 'trashed = false';
  const params = new URLSearchParams({
    pageSize: '20',
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink,size)',
    orderBy: 'modifiedTime desc',
    q,
  });
  const data = await workspaceFetch<{ files?: DriveFileSummary[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  return data.files || [];
}

export async function uploadFileToDrive(
  accessToken: string,
  params: { name: string; content: string; mimeType: string }
): Promise<DriveFileSummary> {
  const boundary = `alfurqaan_${Date.now()}`;
  const metadata = JSON.stringify({
    name: params.name,
    mimeType: params.mimeType,
  });
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${params.mimeType}; charset=UTF-8\r\n\r\n` +
    `${params.content}\r\n` +
    `--${boundary}--`;

  return workspaceFetch<DriveFileSummary>(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink',
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
}

export async function trashDriveFile(accessToken: string, fileId: string): Promise<void> {
  await workspaceFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
}

/* ============================================================================
 * GOOGLE SHEETS API (v4)
 * ========================================================================== */
export interface SheetInfo {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheetTitles: string[];
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SheetInfo> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`;
  const data = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(url, accessToken);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${encodeURIComponent(data.spreadsheetId)}`,
    sheetTitles: (data.sheets || [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  };
}

export async function readSheetRange(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle?: string
): Promise<{ tabTitle: string; rows: string[][] }> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const targetTab = sheetTitle && meta.sheetTitles.includes(sheetTitle)
    ? sheetTitle
    : meta.sheetTitles[0];
  if (!targetTab) {
    throw new Error('Spreadsheet contains no worksheet tabs.');
  }
  const safeTab = `'${targetTab.replace(/'/g, "''")}'!A1:Z50`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(safeTab)}`;
  const res = await workspaceFetch<{ values?: string[][] }>(url, accessToken);
  return {
    tabTitle: targetTab,
    rows: res.values || [],
  };
}

export async function createMarkazSpreadsheet(
  accessToken: string,
  params: { title: string; tabTitle: string; headers: string[]; rows: (string | number)[][] }
): Promise<SheetInfo> {
  const createRes = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title: params.title },
      sheets: [{ properties: { title: params.tabTitle } }],
    }),
  });

  const safeRange = `'${params.tabTitle.replace(/'/g, "''")}'!A1`;
  await workspaceFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      createRes.spreadsheetId
    )}/values/${encodeURIComponent(safeRange)}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        values: [params.headers, ...params.rows],
      }),
    }
  );

  return {
    spreadsheetId: createRes.spreadsheetId,
    title: createRes.properties?.title || params.title,
    spreadsheetUrl: createRes.spreadsheetUrl,
    sheetTitles: [params.tabTitle],
  };
}

export async function appendRowsToSheet(
  accessToken: string,
  spreadsheetId: string,
  tabTitle: string,
  rows: (string | number)[][]
): Promise<number> {
  const safeRange = `'${tabTitle.replace(/'/g, "''")}'!A1`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values/${encodeURIComponent(safeRange)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await workspaceFetch<{ updates?: { updatedRows?: number } }>(url, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ values: rows }),
  });
  return res.updates?.updatedRows || rows.length;
}

/* ============================================================================
 * GMAIL API (v1)
 * ========================================================================== */
export interface GmailMessageSummary {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  date: string;
  snippet: string;
}

export async function listRecentGmailMessages(
  accessToken: string,
  maxResults = 10
): Promise<GmailMessageSummary[]> {
  const listRes = await workspaceFetch<{ messages?: Array<{ id: string; threadId: string }> }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}`,
    accessToken
  );
  const items = listRes.messages || [];
  if (items.length === 0) return [];

  const details = await Promise.all(
    items.slice(0, 10).map(async (m) => {
      const msg = await workspaceFetch<{
        id: string;
        threadId: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      }>(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
          m.id
        )}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        accessToken
      );
      const headers = msg.payload?.headers || [];
      const findH = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: msg.id,
        threadId: msg.threadId,
        subject: findH('Subject') || '(No Subject)',
        from: findH('From') || 'Unknown Sender',
        date: findH('Date') || '',
        snippet: msg.snippet || '',
      };
    })
  );

  return details;
}

function encodeBase64UrlUtf8(raw: string): string {
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sendGmailMessage(
  accessToken: string,
  params: { to: string; subject: string; body: string }
): Promise<{ id: string; threadId: string }> {
  const cleanTo = params.to.replace(/[\r\n]/g, '').trim();
  const cleanSubject = params.subject.replace(/[\r\n]/g, ' ').trim();
  const mimeLines = [
    `To: ${cleanTo}`,
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(cleanSubject)))}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    params.body,
  ];
  const raw = encodeBase64UrlUtf8(mimeLines.join('\r\n'));

  return workspaceFetch<{ id: string; threadId: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw }),
    }
  );
}
