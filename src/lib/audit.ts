import type { PoolClient } from "pg";

export async function writeAudit(
  client: PoolClient,
  input: { userId: string; action: string; entityType: string; entityId?: string; before?: unknown; after?: unknown },
) {
  await client.query(
    `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, before_data, after_data)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [input.userId, input.action, input.entityType, input.entityId || null, input.before ? JSON.stringify(input.before) : null, input.after ? JSON.stringify(input.after) : null],
  );
}
