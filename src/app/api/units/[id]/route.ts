import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireAdmin } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { unitInput } from "@/lib/validation";

type UnitRow = Record<string, unknown> & { id: string };
const patchSchema = unitInput.partial().extend({ agentId: z.uuid().nullable().optional() });

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  const parsed = patchSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Check the unit details.", details: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  try {
    const updated = await withTransaction(async (client) => {
      const before = await client.query<UnitRow>("SELECT * FROM units WHERE id = $1 AND archived_at IS NULL FOR UPDATE", [id]);
      if (!before.rows[0]) return null;
      const current = before.rows[0];
      const value = <T,>(key: string, next: T | undefined) => next === undefined ? current[key] : next;
      const result = await client.query<UnitRow>(
        `UPDATE units SET
          unit_number=$2, bedrooms=$3, bathrooms=$4, area_sq_ft=$5, parking_spaces=$6,
          furnishing_status=$7, pet_policy=$8, asking_monthly_rent=$9, default_deposit=$10,
          available_from=$11, status_override=$12, status_override_reason=$13,
          description=$14, internal_notes=$15
         WHERE id=$1 RETURNING *`,
        [id, value("unit_number", input.unitNumber), value("bedrooms", input.bedrooms), value("bathrooms", input.bathrooms), value("area_sq_ft", input.areaSqFt),
          value("parking_spaces", input.parkingSpaces), value("furnishing_status", input.furnishingStatus), value("pet_policy", input.petPolicy),
          value("asking_monthly_rent", input.askingMonthlyRent), value("default_deposit", input.defaultDeposit), value("available_from", input.availableFrom),
          value("status_override", input.statusOverride), value("status_override_reason", input.statusOverrideReason), value("description", input.description), value("internal_notes", input.internalNotes)],
      );
      if (input.agentId !== undefined) {
        await client.query(
          `UPDATE unit_agent_assignments SET assigned_until = current_date
           WHERE unit_id = $1 AND assigned_until IS NULL AND archived_at IS NULL AND agent_id IS DISTINCT FROM $2`,
          [id, input.agentId],
        );
        if (input.agentId) {
          await client.query(
            `INSERT INTO unit_agent_assignments (unit_id, agent_id, created_by)
             SELECT $1, $2, $3 WHERE NOT EXISTS (
               SELECT 1 FROM unit_agent_assignments WHERE unit_id=$1 AND agent_id=$2 AND assigned_until IS NULL AND archived_at IS NULL
             )`,
            [id, input.agentId, auth.session.userId],
          );
        }
      }
      await writeAudit(client, { userId: auth.session.userId, action: "UPDATE", entityType: "UNIT", entityId: id, before: current, after: result.rows[0] });
      return result.rows[0];
    });
    if (!updated) return NextResponse.json({ error: "Unit not found." }, { status: 404 });
    return NextResponse.json({ unit: updated });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const { id } = await context.params;
  try {
    const archived = await withTransaction(async (client) => {
      const before = await client.query<UnitRow>("SELECT * FROM units WHERE id=$1 AND archived_at IS NULL FOR UPDATE", [id]);
      if (!before.rows[0]) return null;
      await client.query("UPDATE units SET archived_at = now() WHERE id = $1", [id]);
      await writeAudit(client, { userId: auth.session.userId, action: "ARCHIVE", entityType: "UNIT", entityId: id, before: before.rows[0] });
      return before.rows[0];
    });
    if (!archived) return NextResponse.json({ error: "Unit not found." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
