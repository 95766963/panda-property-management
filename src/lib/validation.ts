import { z } from "zod";

export const propertyTypes = ["DETACHED_HOUSE", "APARTMENT_BUILDING", "CONDO", "TOWNHOUSE", "DUPLEX", "MULTIPLEX", "COMMERCIAL", "OTHER"] as const;
export const furnishingStatuses = ["UNFURNISHED", "PARTIALLY_FURNISHED", "FURNISHED"] as const;
export const petPolicies = ["ALLOWED", "CONDITIONAL", "NOT_ALLOWED"] as const;
export const statusOverrides = ["MAINTENANCE", "PAUSED"] as const;

export const unitInput = z.object({
  unitNumber: z.string().trim().min(1).max(40),
  bedrooms: z.coerce.number().min(0).max(99),
  bathrooms: z.coerce.number().min(0).max(99),
  areaSqFt: z.coerce.number().int().positive().nullable().optional(),
  parkingSpaces: z.coerce.number().int().min(0).max(99).default(0),
  furnishingStatus: z.enum(furnishingStatuses).default("UNFURNISHED"),
  petPolicy: z.enum(petPolicies).default("NOT_ALLOWED"),
  askingMonthlyRent: z.coerce.number().min(0).max(9999999999),
  defaultDeposit: z.coerce.number().min(0).max(9999999999).default(0),
  availableFrom: z.iso.date().nullable().optional(),
  statusOverride: z.enum(statusOverrides).nullable().optional(),
  statusOverrideReason: z.string().trim().max(1000).nullable().optional(),
  description: z.string().trim().max(5000).nullable().optional(),
  internalNotes: z.string().trim().max(5000).nullable().optional(),
});

export const propertyInput = z.object({
  name: z.string().trim().min(1).max(160),
  propertyType: z.enum(propertyTypes),
  streetAddress: z.string().trim().min(1).max(240),
  city: z.string().trim().min(1).max(100),
  provinceCode: z.string().trim().length(2).transform((value) => value.toUpperCase()),
  postalCode: z.string().trim().min(3).max(7).transform((value) => value.toUpperCase()),
  description: z.string().trim().max(5000).nullable().optional(),
  internalNotes: z.string().trim().max(5000).nullable().optional(),
  agentId: z.uuid().nullable().optional(),
  unit: unitInput,
});
