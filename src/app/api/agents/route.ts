import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireAdmin } from "@/lib/api";
import { query, withTransaction } from "@/lib/db";
import { writeAudit } from "@/lib/audit";

type AgentRow = { id: string; name: string };

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  try {
    const result = await query<AgentRow>(
      `SELECT id, concat(first_name, ' ', last_name) AS name
       FROM agents WHERE archived_at IS NULL ORDER BY last_name, first_name`,
    );
    return NextResponse.json({ agents: result.rows });
  } catch (error) {
    return apiError(error);
  }
}

const agentInput = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: z.union([z.email(), z.literal("")]).optional(),
  phone: z.string().trim().max(40).optional(),
  licenceNumber: z.string().trim().max(80).optional(),
});

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const parsed = agentInput.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Check the agent details.", details: parsed.error.flatten() }, { status: 400 });
  try {
    const agent = await withTransaction(async (client) => {
      const result = await client.query<AgentRow>(
        `INSERT INTO agents (first_name, last_name, email, phone, licence_number)
         VALUES ($1, $2, NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, ''))
         RETURNING id, concat(first_name, ' ', last_name) AS name`,
        [parsed.data.firstName, parsed.data.lastName, parsed.data.email || "", parsed.data.phone || "", parsed.data.licenceNumber || ""],
      );
      await writeAudit(client, { userId: auth.session.userId, action: "CREATE", entityType: "AGENT", entityId: result.rows[0].id, after: result.rows[0] });
      return result.rows[0];
    });
    return NextResponse.json({ agent }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
