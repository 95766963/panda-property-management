import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireAdmin } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { query, withTransaction } from "@/lib/db";

const tenantSchema = z.object({
  firstName: z.string().trim().min(1).max(100), lastName: z.string().trim().min(1).max(100),
  email: z.union([z.email(), z.literal("")]).optional(), phone: z.string().trim().max(40).optional(), isPrimary: z.boolean().optional(),
});
const leaseSchema = z.object({
  status: z.enum(["DRAFT", "PENDING", "ACTIVE", "EXPIRED", "TERMINATED", "CANCELLED"]).default("PENDING"),
  startsOn: z.iso.date(), endsOn: z.iso.date(), monthlyRent: z.coerce.number().min(0), depositAmount: z.coerce.number().min(0).default(0),
  signedAt: z.iso.datetime().nullable().optional(), notes: z.string().trim().max(5000).nullable().optional(),
  tenants: z.array(tenantSchema).min(1).max(12),
}).refine((value) => value.endsOn >= value.startsOn, { message: "Lease end date must be on or after its start date.", path: ["endsOn"] });

type LeaseRow = Record<string, unknown> & { id: string };

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(); if (auth.error) return auth.error;
  const { id } = await context.params;
  try {
    const result = await query<LeaseRow>(
      `SELECT l.*,
        COALESCE(jsonb_agg(jsonb_build_object(
          'id', t.id, 'firstName', t.first_name, 'lastName', t.last_name,
          'email', t.email, 'phone', t.phone, 'isPrimary', lt.is_primary
        ) ORDER BY lt.is_primary DESC, t.last_name) FILTER (WHERE t.id IS NOT NULL), '[]'::jsonb) AS tenants,
        (SELECT COALESCE(jsonb_agg(jsonb_build_object(
          'id', ld.id, 'name', mf.original_name, 'url', '/api/media/' || mf.id::text
        ) ORDER BY ld.created_at DESC), '[]'::jsonb)
         FROM lease_documents ld JOIN media_files mf ON mf.id=ld.media_file_id AND mf.archived_at IS NULL
         WHERE ld.lease_id=l.id AND ld.archived_at IS NULL) AS documents
       FROM leases l
       LEFT JOIN lease_tenants lt ON lt.lease_id=l.id
       LEFT JOIN tenants t ON t.id=lt.tenant_id
       WHERE l.unit_id=$1 AND l.archived_at IS NULL
       GROUP BY l.id ORDER BY l.starts_on DESC`, [id],
    );
    return NextResponse.json({ leases: result.rows });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(); if (auth.error) return auth.error;
  const { id: unitId } = await context.params; const parsed = leaseSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Check the lease details.", details: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  try {
    const leaseId = await withTransaction(async (client) => {
      const unit = await client.query("SELECT id FROM units WHERE id=$1 AND archived_at IS NULL", [unitId]);
      if (!unit.rows[0]) return null;
      const lease = await client.query<{ id: string }>(
        `INSERT INTO leases (unit_id,status,signed_at,starts_on,ends_on,monthly_rent,deposit_amount,notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [unitId, input.status, input.signedAt || null, input.startsOn, input.endsOn, input.monthlyRent, input.depositAmount, input.notes || null],
      );
      const linkedTenantIds = new Set<string>();
      for (let index = 0; index < input.tenants.length; index += 1) {
        const tenant = input.tenants[index];
        let tenantId: string | undefined;
        if (tenant.email) {
          const existing = await client.query<{ id: string }>("SELECT id FROM tenants WHERE lower(email)=lower($1) AND archived_at IS NULL ORDER BY created_at LIMIT 1", [tenant.email]);
          tenantId = existing.rows.find((row) => !linkedTenantIds.has(row.id))?.id;
        }
        if (!tenantId) {
          const created = await client.query<{ id: string }>(
            `INSERT INTO tenants (first_name,last_name,email,phone) VALUES ($1,$2,NULLIF($3,''),NULLIF($4,'')) RETURNING id`,
            [tenant.firstName, tenant.lastName, tenant.email || "", tenant.phone || ""],
          );
          tenantId = created.rows[0].id;
        }
        await client.query("INSERT INTO lease_tenants (lease_id,tenant_id,is_primary,joined_on) VALUES ($1,$2,$3,$4)", [lease.rows[0].id, tenantId, index === 0, input.startsOn]);
        linkedTenantIds.add(tenantId);
      }
      await writeAudit(client, { userId: auth.session.userId, action: "CREATE", entityType: "LEASE", entityId: lease.rows[0].id, after: input });
      return lease.rows[0].id;
    });
    if (!leaseId) return NextResponse.json({ error: "Unit not found." }, { status: 404 });
    return NextResponse.json({ leaseId }, { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === "23P01") return NextResponse.json({ error: "This lease overlaps another pending or active lease for the unit." }, { status: 409 });
    return apiError(error);
  }
}
