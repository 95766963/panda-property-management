CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TYPE user_role AS ENUM ('ADMIN');
CREATE TYPE property_type AS ENUM (
  'DETACHED_HOUSE', 'APARTMENT_BUILDING', 'CONDO', 'TOWNHOUSE',
  'DUPLEX', 'MULTIPLEX', 'COMMERCIAL', 'OTHER'
);
CREATE TYPE furnishing_status AS ENUM ('UNFURNISHED', 'PARTIALLY_FURNISHED', 'FURNISHED');
CREATE TYPE pet_policy AS ENUM ('ALLOWED', 'CONDITIONAL', 'NOT_ALLOWED');
CREATE TYPE geocoding_status AS ENUM ('PENDING', 'SUCCESS', 'FAILED');
CREATE TYPE unit_status_override AS ENUM ('MAINTENANCE', 'PAUSED');
CREATE TYPE lease_status AS ENUM ('DRAFT', 'PENDING', 'ACTIVE', 'EXPIRED', 'TERMINATED', 'CANCELLED');

CREATE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  role user_role NOT NULL DEFAULT 'ADMIN',
  first_name text NOT NULL,
  last_name text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  password_changed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CONSTRAINT users_email_not_blank CHECK (btrim(email) <> '')
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));
CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL,
  last_name text NOT NULL,
  email text,
  phone text,
  licence_number text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX agents_active_name_idx ON agents (last_name, first_name) WHERE archived_at IS NULL;
CREATE TRIGGER agents_set_updated_at BEFORE UPDATE ON agents
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE properties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  property_type property_type NOT NULL,
  street_address text NOT NULL,
  city text NOT NULL,
  province_code varchar(2) NOT NULL,
  postal_code varchar(7) NOT NULL,
  country_code varchar(2) NOT NULL DEFAULT 'CA',
  timezone text NOT NULL DEFAULT 'America/Vancouver',
  latitude numeric(9,6),
  longitude numeric(9,6),
  geocoded_at timestamptz,
  geocoding_status geocoding_status NOT NULL DEFAULT 'PENDING',
  geocoding_provider text,
  formatted_address text,
  place_id text,
  description text,
  internal_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CONSTRAINT properties_province_uppercase CHECK (province_code = upper(province_code)),
  CONSTRAINT properties_country_uppercase CHECK (country_code = upper(country_code)),
  CONSTRAINT properties_latitude_range CHECK (latitude BETWEEN -90 AND 90),
  CONSTRAINT properties_longitude_range CHECK (longitude BETWEEN -180 AND 180),
  CONSTRAINT properties_coordinates_together CHECK ((latitude IS NULL) = (longitude IS NULL))
);
CREATE INDEX properties_location_idx ON properties (latitude, longitude) WHERE archived_at IS NULL;
CREATE INDEX properties_city_province_idx ON properties (province_code, city) WHERE archived_at IS NULL;
CREATE INDEX properties_type_idx ON properties (property_type) WHERE archived_at IS NULL;
CREATE TRIGGER properties_set_updated_at BEFORE UPDATE ON properties
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE units (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id),
  unit_number text NOT NULL,
  bedrooms numeric(3,1) NOT NULL DEFAULT 0 CHECK (bedrooms >= 0),
  bathrooms numeric(3,1) NOT NULL DEFAULT 0 CHECK (bathrooms >= 0),
  area_sq_ft integer CHECK (area_sq_ft > 0),
  parking_spaces integer NOT NULL DEFAULT 0 CHECK (parking_spaces >= 0),
  furnishing_status furnishing_status NOT NULL DEFAULT 'UNFURNISHED',
  pet_policy pet_policy NOT NULL DEFAULT 'NOT_ALLOWED',
  asking_monthly_rent numeric(12,2) NOT NULL CHECK (asking_monthly_rent >= 0),
  default_deposit numeric(12,2) NOT NULL DEFAULT 0 CHECK (default_deposit >= 0),
  currency char(3) NOT NULL DEFAULT 'CAD' CHECK (currency = upper(currency)),
  available_from date,
  status_override unit_status_override,
  status_override_reason text,
  description text,
  internal_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE UNIQUE INDEX units_property_number_unique
  ON units (property_id, lower(unit_number)) WHERE archived_at IS NULL;
CREATE INDEX units_rent_idx ON units (asking_monthly_rent) WHERE archived_at IS NULL;
CREATE INDEX units_available_from_idx ON units (available_from) WHERE archived_at IS NULL;
CREATE INDEX units_filter_idx ON units (furnishing_status, pet_policy, bedrooms, bathrooms)
  WHERE archived_at IS NULL;
CREATE TRIGGER units_set_updated_at BEFORE UPDATE ON units
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE unit_agent_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL REFERENCES units(id),
  agent_id uuid NOT NULL REFERENCES agents(id),
  assigned_from date NOT NULL DEFAULT current_date,
  assigned_until date,
  notes text,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CONSTRAINT assignment_date_order CHECK (assigned_until IS NULL OR assigned_until >= assigned_from)
);
CREATE UNIQUE INDEX unit_current_agent_unique ON unit_agent_assignments (unit_id)
  WHERE assigned_until IS NULL AND archived_at IS NULL;
CREATE INDEX unit_agent_current_filter_idx ON unit_agent_assignments (agent_id, unit_id)
  WHERE assigned_until IS NULL AND archived_at IS NULL;

CREATE TABLE tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name text NOT NULL,
  last_name text NOT NULL,
  email text,
  phone text,
  emergency_contact_name text,
  emergency_contact_phone text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);
CREATE INDEX tenants_active_name_idx ON tenants (last_name, first_name) WHERE archived_at IS NULL;
CREATE INDEX tenants_email_idx ON tenants (lower(email)) WHERE email IS NOT NULL AND archived_at IS NULL;
CREATE TRIGGER tenants_set_updated_at BEFORE UPDATE ON tenants
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE leases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL REFERENCES units(id),
  status lease_status NOT NULL DEFAULT 'DRAFT',
  signed_at timestamptz,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  actual_move_in_on date,
  actual_move_out_on date,
  monthly_rent numeric(12,2) NOT NULL CHECK (monthly_rent >= 0),
  deposit_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
  currency char(3) NOT NULL DEFAULT 'CAD' CHECK (currency = upper(currency)),
  terminated_on date,
  termination_reason text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CONSTRAINT lease_date_order CHECK (ends_on >= starts_on),
  CONSTRAINT lease_move_date_order CHECK (
    actual_move_out_on IS NULL OR actual_move_in_on IS NULL OR actual_move_out_on >= actual_move_in_on
  ),
  CONSTRAINT lease_termination_details CHECK (
    status <> 'TERMINATED' OR terminated_on IS NOT NULL
  ),
  EXCLUDE USING gist (
    unit_id WITH =,
    daterange(starts_on, ends_on, '[]') WITH &&
  ) WHERE (status IN ('PENDING', 'ACTIVE') AND archived_at IS NULL)
);
CREATE INDEX leases_unit_dates_idx ON leases (unit_id, starts_on, ends_on) WHERE archived_at IS NULL;
CREATE INDEX leases_expiry_idx ON leases (ends_on) WHERE status = 'ACTIVE' AND archived_at IS NULL;
CREATE TRIGGER leases_set_updated_at BEFORE UPDATE ON leases
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE lease_tenants (
  lease_id uuid NOT NULL REFERENCES leases(id),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  is_primary boolean NOT NULL DEFAULT false,
  joined_on date,
  left_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lease_id, tenant_id),
  CONSTRAINT lease_tenant_date_order CHECK (left_on IS NULL OR joined_on IS NULL OR left_on >= joined_on)
);
CREATE UNIQUE INDEX lease_primary_tenant_unique ON lease_tenants (lease_id) WHERE is_primary;

CREATE TABLE media_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_key text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  checksum text NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz
);

CREATE TABLE property_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES properties(id),
  media_file_id uuid NOT NULL REFERENCES media_files(id),
  caption text,
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  is_cover boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (property_id, media_file_id)
);
CREATE UNIQUE INDEX property_cover_image_unique ON property_images (property_id)
  WHERE is_cover AND archived_at IS NULL;
CREATE INDEX property_image_order_idx ON property_images (property_id, display_order)
  WHERE archived_at IS NULL;

CREATE TABLE unit_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL REFERENCES units(id),
  media_file_id uuid NOT NULL REFERENCES media_files(id),
  caption text,
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order >= 0),
  is_cover boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (unit_id, media_file_id)
);
CREATE UNIQUE INDEX unit_cover_image_unique ON unit_images (unit_id)
  WHERE is_cover AND archived_at IS NULL;
CREATE INDEX unit_image_order_idx ON unit_images (unit_id, display_order)
  WHERE archived_at IS NULL;

CREATE TABLE lease_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lease_id uuid NOT NULL REFERENCES leases(id),
  media_file_id uuid NOT NULL REFERENCES media_files(id),
  description text,
  uploaded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (lease_id, media_file_id)
);

CREATE TABLE system_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  description text,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO system_settings (key, value, description)
VALUES ('expiring_soon_days', '30', 'Days before lease end when a unit is expiring soon');

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES users(id),
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_entity_idx ON audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX audit_logs_user_idx ON audit_logs (user_id, created_at DESC);

CREATE FUNCTION prevent_audit_log_changes() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Audit logs are immutable';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER audit_logs_immutable BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_changes();

CREATE VIEW unit_effective_status AS
SELECT
  u.id AS unit_id,
  CASE
    WHEN u.status_override = 'MAINTENANCE' THEN 'MAINTENANCE'
    WHEN u.status_override = 'PAUSED' THEN 'PAUSED'
    WHEN EXISTS (
      SELECT 1 FROM leases l
      WHERE l.unit_id = u.id AND l.archived_at IS NULL AND l.status = 'ACTIVE'
        AND current_date BETWEEN l.starts_on AND l.ends_on
        AND l.ends_on <= current_date + COALESCE(
          (SELECT (value #>> '{}')::integer FROM system_settings WHERE key = 'expiring_soon_days'), 30
        )
    ) THEN 'EXPIRING_SOON'
    WHEN EXISTS (
      SELECT 1 FROM leases l
      WHERE l.unit_id = u.id AND l.archived_at IS NULL AND l.status = 'ACTIVE'
        AND current_date BETWEEN l.starts_on AND l.ends_on
    ) THEN 'OCCUPIED'
    WHEN EXISTS (
      SELECT 1 FROM leases l
      WHERE l.unit_id = u.id AND l.archived_at IS NULL AND l.status IN ('PENDING', 'ACTIVE')
        AND l.starts_on > current_date
    ) THEN 'PRE_LEASED'
    ELSE 'VACANT'
  END AS effective_status
FROM units u
WHERE u.archived_at IS NULL;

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
