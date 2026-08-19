ALTER TABLE users ADD COLUMN preferred_locale varchar(5) NOT NULL DEFAULT 'en' CHECK (preferred_locale IN ('en','zh-CN'));

CREATE TYPE maintenance_priority AS ENUM ('LOW','NORMAL','HIGH','URGENT');
CREATE TYPE maintenance_status AS ENUM ('NEW','ASSIGNED','IN_PROGRESS','WAITING_PARTS','COMPLETED','CANCELLED');

CREATE TABLE maintenance_work_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  property_id uuid NOT NULL REFERENCES properties(id),
  unit_id uuid REFERENCES units(id),
  tenant_id uuid REFERENCES tenants(id),
  assigned_agent_id uuid REFERENCES agents(id),
  title text NOT NULL,
  description text NOT NULL,
  priority maintenance_priority NOT NULL DEFAULT 'NORMAL',
  status maintenance_status NOT NULL DEFAULT 'NEW',
  scheduled_for timestamptz,
  completed_at timestamptz,
  estimated_cost numeric(12,2) CHECK (estimated_cost IS NULL OR estimated_cost >= 0),
  actual_cost numeric(12,2) CHECK (actual_cost IS NULL OR actual_cost >= 0),
  currency char(3) NOT NULL DEFAULT 'CAD',
  internal_notes text,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  CONSTRAINT maintenance_unit_property_match CHECK (unit_id IS NULL OR property_id IS NOT NULL),
  CONSTRAINT maintenance_completion CHECK (status <> 'COMPLETED' OR completed_at IS NOT NULL)
);
CREATE INDEX maintenance_status_idx ON maintenance_work_orders(status,priority,created_at DESC) WHERE archived_at IS NULL;
CREATE INDEX maintenance_property_idx ON maintenance_work_orders(property_id,unit_id) WHERE archived_at IS NULL;
CREATE TRIGGER maintenance_set_updated_at BEFORE UPDATE ON maintenance_work_orders FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE maintenance_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id uuid NOT NULL REFERENCES maintenance_work_orders(id),
  media_file_id uuid NOT NULL REFERENCES media_files(id),
  document_type text NOT NULL CHECK (document_type IN ('PHOTO','INVOICE')),
  uploaded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE(work_order_id,media_file_id)
);

CREATE TABLE import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name text NOT NULL,
  file_type text NOT NULL CHECK (file_type IN ('CSV','XLSX')),
  status text NOT NULL CHECK (status IN ('PREVIEWED','COMPLETED','FAILED')),
  total_rows integer NOT NULL DEFAULT 0,
  imported_rows integer NOT NULL DEFAULT 0,
  skipped_rows integer NOT NULL DEFAULT 0,
  error_rows integer NOT NULL DEFAULT 0,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
