import { NextResponse } from "next/server";
import { apiError, requireAdmin } from "@/lib/api";
import { geocodeProperty } from "@/lib/geocoding";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(); if (auth.error) return auth.error;
  const { id } = await context.params;
  try {
    const result = await geocodeProperty(id);
    if (result.status === "disabled") return NextResponse.json({ error: "Geocoding is not configured." }, { status: 503 });
    if (result.status === "missing") return NextResponse.json({ error: "Property not found." }, { status: 404 });
    return NextResponse.json(result);
  } catch (error) { return apiError(error); }
}
