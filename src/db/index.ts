import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const TRANSIENT_POOL_ERROR_CODES = new Set([
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08003',
  '08006',
]);

function isTransientDisconnectError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: string; message?: string };
  if (record.code && TRANSIENT_POOL_ERROR_CODES.has(record.code)) return true;
  const msg = (record.message || '').toLowerCase();
  return (
    msg.includes('connection terminated unexpectedly') ||
    msg.includes('terminating connection') ||
    msg.includes('connection reset') ||
    msg.includes('server closed the connection unexpectedly')
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    const poolInstance = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      min: 0,
      max: 10,
      idleTimeoutMillis: 5000,
      connectionTimeoutMillis: 30000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: true,
    });

    poolInstance.on('error', (err) => {
      if (isTransientDisconnectError(err)) {
        // Cloud SQL scale-to-zero or proxy idle timeout closed an idle socket; pg.Pool evicts it automatically.
        console.warn('SQL pool idle client disconnected; pool will reconnect automatically on next query.');
        return;
      }
      console.error('SQL pool client error:', err instanceof Error ? err.message : err);
    });

    global._postgresPool = poolInstance;
  }
  return global._postgresPool;
};

export async function closePool(): Promise<void> {
  if (global._postgresPool) {
    const poolToClose = global._postgresPool;
    global._postgresPool = undefined;
    await poolToClose.end().catch(() => {});
  }
}

const pool = createPool();

export const db = drizzle(pool, { schema });
