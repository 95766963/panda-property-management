import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireAdmin } from "@/lib/api";
import { query } from "@/lib/db";
import { RENTAL_STATUSES } from "@/types/rentals";

const paramsSchema = z.object({
  minRent: z.coerce.number().nonnegative().optional(), maxRent: z.coerce.number().nonnegative().optional(),
  agentId: z.uuid().optional(), statuses: z.string().optional(), keyword: z.string().max(120).optional(),
  city: z.string().max(80).optional(), province: z.string().length(2).optional(),
  bedrooms: z.coerce.number().nonnegative().optional(), bathrooms: z.coerce.number().nonnegative().optional(),
  north: z.coerce.number().min(-90).max(90).optional(), south: z.coerce.number().min(-90).max(90).optional(),
  east: z.coerce.number().min(-180).max(180).optional(), west: z.coerce.number().min(-180).max(180).optional(),
  sort: z.enum(["rent_asc", "rent_desc", "available", "updated"]).default("updated"),
  page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

type RentalRow = Record<string, unknown> & { total_count: string };

export async function GET(request: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const raw = Object.fromEntries(request.nextUrl.searchParams);
  const parsed = paramsSchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Invalid filters", details: parsed.error.flatten() }, { status: 400 });

  const p = parsed.data;
  const values: unknown[] = [];
  const where: string[] = [];
  const add = (value: unknown) => { values.push(value); return `$${values.length}`; };
  if (p.minRent !== undefined) where.push(`r.asking_monthly_rent >= ${add(p.minRent)}`);
  if (p.maxRent !== undefined) where.push(`r.asking_monthly_rent <= ${add(p.maxRent)}`);
  if (p.agentId) where.push(`r.agent_id = ${add(p.agentId)}`);
  if (p.city) where.push(`r.city ILIKE ${add(`%${p.city}%`)}`);
  if (p.province) where.push(`r.province_code = ${add(p.province.toUpperCase())}`);
  if (p.bedrooms !== undefined) where.push(`r.bedrooms >= ${add(p.bedrooms)}`);
  if (p.bathrooms !== undefined) where.push(`r.bathrooms >= ${add(p.bathrooms)}`);
  if (p.keyword) {
    const slot = add(`%${p.keyword}%`);
    where.push(`(r.property_name ILIKE ${slot} OR r.street_address ILIKE ${slot} OR r.unit_number ILIKE ${slot})`);
  }
  if (p.statuses) {
    const statuses = p.statuses.split(",").filter((value) => RENTAL_STATUSES.includes(value as (typeof RENTAL_STATUSES)[number]));
    if (statuses.length) where.push(`r.effective_status = ANY(${add(statuses)}::text[])`);
  }
  if ([p.north, p.south, p.east, p.west].every((value) => value !== undefined)) {
    where.push(`r.latitude BETWEEN ${add(p.south)} AND ${add(p.north)}`);
    where.push(`r.longitude BETWEEN ${add(p.west)} AND ${add(p.east)}`);
  }

  const order = { rent_asc: "r.asking_monthly_rent ASC", rent_desc: "r.asking_monthly_rent DESC", available: "r.available_from ASC NULLS LAST", updated: "u.updated_at DESC" }[p.sort];
  const offset = (p.page - 1) * p.pageSize;
  const limitSlot = add(p.pageSize);
  const offsetSlot = add(offset);
  try {
    const result = await query<RentalRow>(
      `SELECT r.*, concat(a.first_name, ' ', a.last_name) AS agent_name,
              count(*) OVER() AS total_count
       FROM rental_unit_search r
       JOIN units u ON u.id = r.unit_id
       LEFT JOIN agents a ON a.id = r.agent_id
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY ${order} LIMIT ${limitSlot} OFFSET ${offsetSlot}`,
      values,
    );
    const rentals = result.rows.map((row) => {
      const rental: Partial<RentalRow> = { ...row };
      delete rental.total_count;
      return rental;
    });
    return NextResponse.json({ rentals, total: Number(result.rows[0]?.total_count || 0), page: p.page, pageSize: p.pageSize });
  } catch (error) {
    return apiError(error);
  }
}
