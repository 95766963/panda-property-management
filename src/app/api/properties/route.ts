import { NextResponse } from "next/server";
import { apiError, requireAdmin } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { propertyInput } from "@/lib/validation";
import { geocodeProperty } from "@/lib/geocoding";

type IdRow = { id: string };

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const parsed = propertyInput.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Check the property and unit details.", details: parsed.error.flatten() }, { status: 400 });
  const input = parsed.data;
  try {
    const created = await withTransaction(async (client) => {
      const propertyResult = await client.query<IdRow>(
        `INSERT INTO properties
          (name, property_type, street_address, city, province_code, postal_code, description, internal_notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [input.name, input.propertyType, input.streetAddress, input.city, input.provinceCode, input.postalCode, input.description || null, input.internalNotes || null],
      );
      const propertyId = propertyResult.rows[0].id;
      const unit = input.unit;
      const unitResult = await client.query<IdRow>(
        `INSERT INTO units
          (property_id, unit_number, bedrooms, bathrooms, area_sq_ft, parking_spaces,
           furnishing_status, pet_policy, asking_monthly_rent, default_deposit,
           available_from, status_override, status_override_reason, description, internal_notes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
        [propertyId, unit.unitNumber, unit.bedrooms, unit.bathrooms, unit.areaSqFt || null, unit.parkingSpaces,
          unit.furnishingStatus, unit.petPolicy, unit.askingMonthlyRent, unit.defaultDeposit,
          unit.availableFrom || null, unit.statusOverride || null, unit.statusOverrideReason || null, unit.description || null, unit.internalNotes || null],
      );
      const unitId = unitResult.rows[0].id;
      if (input.agentId) {
        await client.query(
          `INSERT INTO unit_agent_assignments (unit_id, agent_id, created_by) VALUES ($1, $2, $3)`,
          [unitId, input.agentId, auth.session.userId],
        );
      }
      await writeAudit(client, { userId: auth.session.userId, action: "CREATE", entityType: "PROPERTY", entityId: propertyId, after: { ...input, unitId } });
      await writeAudit(client, { userId: auth.session.userId, action: "CREATE", entityType: "UNIT", entityId: unitId, after: unit });
      return { propertyId, unitId };
    });
    const geocoding = await geocodeProperty(created.propertyId).catch((error) => {
      console.error("Property geocoding failed", error);
      return { status: "failed" as const };
    });
    return NextResponse.json({ ...created, geocoding }, { status: 201 });
  } catch (error) {
    const pgError = error as { code?: string };
    if (pgError.code === "23505") return NextResponse.json({ error: "That unit number already exists at this property." }, { status: 409 });
    return apiError(error);
  }
}
