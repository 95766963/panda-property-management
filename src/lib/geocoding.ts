import { query } from "@/lib/db";

type GeocodeResult = { lat: string; lon: string; display_name: string; place_id: number };
let geocodeQueue = Promise.resolve();

async function respectPublicRateLimit() {
  const previous = geocodeQueue;
  let release!: () => void;
  geocodeQueue = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  await new Promise((resolve) => setTimeout(resolve, 1_050));
  release();
}

export async function geocodeProperty(propertyId: string) {
  if (process.env.GEOCODING_PROVIDER !== "nominatim") return { status: "disabled" as const };
  const baseUrl = process.env.GEOCODING_BASE_URL;
  const userAgent = process.env.GEOCODING_USER_AGENT;
  if (!baseUrl || !userAgent || !userAgent.includes("contact:")) throw new Error("Nominatim requires GEOCODING_BASE_URL and an identifying GEOCODING_USER_AGENT with contact details");
  const property = await query<{ street_address: string; city: string; province_code: string; postal_code: string }>(
    "SELECT street_address, city, province_code, postal_code FROM properties WHERE id=$1 AND archived_at IS NULL", [propertyId],
  );
  if (!property.rows[0]) return { status: "missing" as const };
  const address = property.rows[0];
  const url = new URL("/search", baseUrl);
  url.searchParams.set("format", "jsonv2"); url.searchParams.set("limit", "1"); url.searchParams.set("countrycodes", "ca");
  url.searchParams.set("q", `${address.street_address}, ${address.city}, ${address.province_code} ${address.postal_code}, Canada`);
  try {
    await respectPublicRateLimit();
    const response = await fetch(url, { headers: { "user-agent": userAgent, accept: "application/json" }, signal: AbortSignal.timeout(8_000), cache: "no-store" });
    if (!response.ok) throw new Error(`Geocoder returned ${response.status}`);
    const results = await response.json() as GeocodeResult[];
    const match = results[0];
    if (!match) { await query("UPDATE properties SET geocoding_status='FAILED', geocoded_at=now() WHERE id=$1", [propertyId]); return { status: "not-found" as const }; }
    await query(
      `UPDATE properties SET latitude=$2, longitude=$3, formatted_address=$4, place_id=$5,
       geocoding_provider='nominatim', geocoding_status='SUCCESS', geocoded_at=now() WHERE id=$1`,
      [propertyId, Number(match.lat), Number(match.lon), match.display_name, String(match.place_id)],
    );
    return { status: "success" as const, latitude: Number(match.lat), longitude: Number(match.lon) };
  } catch (error) {
    await query("UPDATE properties SET geocoding_status='FAILED', geocoded_at=now() WHERE id=$1", [propertyId]);
    throw error;
  }
}
