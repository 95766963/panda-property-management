ALTER TABLE agents ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE properties ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE units ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE tenants ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE leases ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE maintenance_work_orders ADD COLUMN is_demo boolean NOT NULL DEFAULT false;

CREATE INDEX agents_demo_idx ON agents(is_demo) WHERE is_demo;
CREATE INDEX properties_demo_idx ON properties(is_demo) WHERE is_demo;
CREATE INDEX units_demo_idx ON units(is_demo) WHERE is_demo;
CREATE INDEX tenants_demo_idx ON tenants(is_demo) WHERE is_demo;
CREATE INDEX leases_demo_idx ON leases(is_demo) WHERE is_demo;
CREATE INDEX maintenance_demo_idx ON maintenance_work_orders(is_demo) WHERE is_demo;
