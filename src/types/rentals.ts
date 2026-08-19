export const RENTAL_STATUSES = [
  "VACANT", "OCCUPIED", "EXPIRING_SOON", "PRE_LEASED", "MAINTENANCE", "PAUSED",
] as const;

export type RentalStatus = (typeof RENTAL_STATUSES)[number];

export type RentalUnit = {
  unitId: string;
  propertyId: string;
  propertyName: string;
  propertyType: string;
  streetAddress: string;
  city: string;
  provinceCode: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
  unitNumber: string;
  bedrooms: number;
  bathrooms: number;
  areaSqFt: number | null;
  parkingSpaces: number;
  furnishingStatus: string;
  petPolicy: string;
  askingMonthlyRent: number;
  defaultDeposit: number;
  currency: string;
  availableFrom: string | null;
  effectiveStatus: RentalStatus;
  agentId: string | null;
  agentName: string | null;
};

export type AgentOption = { id: string; name: string };
export type MapBounds = { north: number; south: number; east: number; west: number };
