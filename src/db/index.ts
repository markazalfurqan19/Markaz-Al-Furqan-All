import fs from 'node:fs';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

export interface SqlConnectionMeta {
  configured: boolean;
  hostType: 'unix_socket' | 'tcp' | 'unconfigured';
  socketReady: boolean;
  configuredPort: number;
  resolvedPort: number;
  portAdjusted: boolean;
  databaseName: string;
}

export function getConfiguredSqlPort(): number {
  const parsed = Number(process.env.SQL_PORT);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5432;
}

export function detectAvailableSqlSocketPort(
  host: string | undefined,
  preferredPort: number
): number | null {
  if (!host || !host.startsWith('/')) return preferredPort;
  try {
    const preferredSocket = path.join(host, `.s.PGSQL.${preferredPort}`);
    if (fs.existsSync(preferredSocket)) {
      return preferredPort;
    }
    if (!fs.existsSync(host)) {
      return null;
    }
    const entries = fs.readdirSync(host);
    const ports: number[] = [];
    for (const entry of entries) {
      const m = /^\.s\.PGSQL\.(\d+)$/.exec(entry);
      if (m) {
        const portNum = Number(m[1]);
        if (Number.isFinite(portNum) && portNum > 0) {
          ports.push(portNum);
        }
      }
    }
    if (ports.length === 0) return null;
    if (ports.includes(5432)) return 5432;
    return ports[0];
  } catch {
    return null;
  }
}

export function resolveSqlPort(): number {
  const configuredPort = getConfiguredSqlPort();
  const host = process.env.SQL_HOST;
  if (!host || !host.startsWith('/')) return configuredPort;
  const detected = detectAvailableSqlSocketPort(host, configuredPort);
  return detected ?? configuredPort;
}

export function isSqlConfigured(): boolean {
  return Boolean(
    process.env.SQL_HOST &&
      process.env.SQL_USER &&
      process.env.SQL_DB_NAME
  );
}

export function isSqlSocketReady(): boolean {
  const host = process.env.SQL_HOST || '';
  if (!host.startsWith('/')) return Boolean(host);
  return detectAvailableSqlSocketPort(host, getConfiguredSqlPort()) !== null;
}

export function getSqlConnectionMeta(): SqlConnectionMeta {
  const configured = isSqlConfigured();
  const host = process.env.SQL_HOST || '';
  const configuredPort = getConfiguredSqlPort();
  const hostType: SqlConnectionMeta['hostType'] = !configured
    ? 'unconfigured'
    : host.startsWith('/')
      ? 'unix_socket'
      : 'tcp';

  const detected = configured ? detectAvailableSqlSocketPort(host, configuredPort) : null;
  const socketReady = hostType === 'unix_socket' ? detected !== null : configured;
  const resolvedPort = detected ?? configuredPort;

  return {
    configured,
    hostType,
    socketReady,
    configuredPort,
    resolvedPort,
    portAdjusted: hostType === 'unix_socket' && detected !== null && detected !== configuredPort,
    databaseName: process.env.SQL_DB_NAME || '',
  };
}

function buildPool(port: number): Pool {
  const nextPool = new Pool({
    host: process.env.SQL_HOST,
    port,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
    ssl: false,
  });
  nextPool.on('error', (err) => {
    console.warn('PostgreSQL pool idle client notice:', err.message);
  });
  return nextPool;
}

let activePort = resolveSqlPort();
export let pool = buildPool(activePort);
export let sqlDb = drizzle(pool, { schema });

export function ensureActiveSqlDb() {
  const resolved = resolveSqlPort();
  if (resolved !== activePort) {
    const previousPool = pool;
    activePort = resolved;
    pool = buildPool(activePort);
    sqlDb = drizzle(pool, { schema });
    void previousPool.end().catch(() => {});
  }
  return sqlDb;
}

