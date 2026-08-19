-- Keeps existing installations compatible with the unit editor, which needs the
-- current deposit value alongside the other searchable unit fields.
DROP VIEW IF EXISTS rental_unit_search;

CREATE VIEW rental_unit_search AS
SELECT
  u.id AS unit_id,
  u.property_id,
  p.name AS property_name,
  p.property_type,
  p.street_address,
  p.city,
  p.province_code,
  p.postal_code,
  p.latitude,
  p.longitude,
  u.unit_number,
  u.bedrooms,
  u.bathrooms,
  u.area_sq_ft,
  u.parking_spaces,
  u.furnishing_status,
  u.pet_policy,
  u.asking_monthly_rent,
  u.default_deposit,
  u.currency,
  u.available_from,
  s.effective_status,
  a.agent_id
FROM units u
JOIN properties p ON p.id = u.property_id AND p.archived_at IS NULL
JOIN unit_effective_status s ON s.unit_id = u.id
LEFT JOIN unit_agent_assignments a
  ON a.unit_id = u.id AND a.assigned_until IS NULL AND a.archived_at IS NULL
WHERE u.archived_at IS NULL;
