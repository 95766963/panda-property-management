import { Pool, type PoolClient, type QueryResultRow } from "pg";

const globalForDatabase = globalThis as unknown as { pandaPool?: Pool };

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not configured");
  return new Pool({ connectionString, max: 10, idleTimeoutMillis: 30_000 });
}

function getPool() {
  const pool = globalForDatabase.pandaPool ?? createPool();
  if (process.env.NODE_ENV !== "production") globalForDatabase.pandaPool = pool;
  return pool;
}

export async function query<T extends QueryResultRow>(text: string, values: unknown[] = []) {
  return getPool().query<T>(text, values);
}

export async function withTransaction<T>(work: (client: PoolClient) => Promise<T>) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
