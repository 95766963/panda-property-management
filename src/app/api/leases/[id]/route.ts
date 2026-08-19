import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireAdmin } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";

const patchSchema = z.object({
  status: z.enum(["DRAFT","PENDING","ACTIVE","EXPIRED","TERMINATED","CANCELLED"]).optional(),
  startsOn: z.iso.date().optional(), endsOn: z.iso.date().optional(), monthlyRent: z.number().min(0).optional(),
  depositAmount: z.number().min(0).optional(), terminatedOn: z.iso.date().nullable().optional(),
  terminationReason: z.string().trim().max(2000).nullable().optional(), notes: z.string().trim().max(5000).nullable().optional(),
});
type LeaseRow = Record<string, unknown> & { id: string };

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(); if (auth.error) return auth.error;
  const { id } = await context.params; const parsed = patchSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Check the lease update." }, { status: 400 });
  try {
    const lease = await withTransaction(async (client) => {
      const before = await client.query<LeaseRow>("SELECT * FROM leases WHERE id=$1 AND archived_at IS NULL FOR UPDATE", [id]);
      if (!before.rows[0]) return null; const current = before.rows[0]; const input = parsed.data;
      const nextStatus = input.status ?? current.status;
      const terminatedOn = input.terminatedOn !== undefined ? input.terminatedOn : current.terminated_on;
      if (nextStatus === "TERMINATED" && !terminatedOn) throw Object.assign(new Error("Termination date required"), { code: "TERMINATION_DATE" });
      const updated = await client.query<LeaseRow>(
        `UPDATE leases SET status=$2, starts_on=$3, ends_on=$4, monthly_rent=$5, deposit_amount=$6,
         terminated_on=$7, termination_reason=$8, notes=$9 WHERE id=$1 RETURNING *`,
        [id, nextStatus, input.startsOn ?? current.starts_on, input.endsOn ?? current.ends_on,
          input.monthlyRent ?? current.monthly_rent, input.depositAmount ?? current.deposit_amount,
          terminatedOn, input.terminationReason !== undefined ? input.terminationReason : current.termination_reason,
          input.notes !== undefined ? input.notes : current.notes],
      );
      await writeAudit(client, { userId: auth.session.userId, action: nextStatus === "TERMINATED" ? "TERMINATE" : "UPDATE", entityType: "LEASE", entityId: id, before: current, after: updated.rows[0] });
      return updated.rows[0];
    });
    if (!lease) return NextResponse.json({ error: "Lease not found." }, { status: 404 });
    return NextResponse.json({ lease });
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "TERMINATION_DATE") return NextResponse.json({ error: "A termination date is required." }, { status: 400 });
    if (code === "23P01") return NextResponse.json({ error: "These dates overlap another pending or active lease." }, { status: 409 });
    return apiError(error);
  }
}
