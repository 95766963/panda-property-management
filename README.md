# Panda Property Management

Internal rental property management system built with Next.js and PostgreSQL.

## Included

- Properties with Canadian addresses and map coordinates
- Multiple rentable units per property
- Agent assignment history per unit
- Tenant and complete lease history
- Property/unit images and PDF lease documents
- Archived records instead of destructive deletion
- Immutable audit logs
- Automatic effective unit statuses
- A search view for rent, agent, status, and map-bound filtering
- Admin email/password authentication with protected API routes
- Responsive rental list and interactive map views
- Admin workflows to create properties, add multiple units, create agents, edit units, and archive units
- Unit image uploads with signature validation, cover selection, ordering, and archival
- Complete lease history with multiple tenants and overlap protection
- Property-level images, authenticated lease PDF storage, lease updates, and early termination
- Optional provider-based Canadian address geocoding
- Dedicated agent and tenant directories with search and editing
- Read-only Admin audit log viewer
- Property address editing with coordinate invalidation and re-geocoding
- Portfolio dashboard with vacancy counts, lease-expiry reminders, and available-unit summaries
- Formal lease edit and termination dialogs

## Local database setup

1. Install Node.js and Docker Desktop (or provide another PostgreSQL 17-compatible server).
2. Copy `.env.example` to `.env` and replace the example Admin credentials.
3. Start PostgreSQL:

   ```sh
   docker compose up -d
   ```

4. Install dependencies and initialize the database:

   ```sh
   npm install
   npm run db:setup
   ```

5. Start the application:

   ```sh
   npm run dev
   ```

   Then open `http://localhost:3000`.

The migration runner records applied files in `schema_migrations`, so rerunning it is safe.

## Important application rules

- Image uploads: JPEG, PNG, or WebP; maximum 10 MB each and 30 active images per property/unit.
- Lease documents: PDF only; maximum 20 MB each.
- File type, size, image count, and the presence of a primary tenant are validated by the API layer.
- Passwords never belong in source control. The Admin seed hashes the password with bcrypt and does not overwrite an existing account.
- All timestamps are stored with time zone; the product displays them in `America/Vancouver`.
- Monetary values use exact decimals and default to CAD.
- Development uploads are stored under `uploads/` and served only through authenticated API routes. Configure durable object storage before production deployment.

## Optional geocoding

Geocoding is disabled by default. To deliberately enable the public Nominatim provider, set `GEOCODING_PROVIDER=nominatim` and provide an identifying `GEOCODING_USER_AGENT` containing valid contact details. The integration serializes requests and caches successful coordinates in PostgreSQL. Review and comply with the current policy before enabling it: https://operations.osmfoundation.org/policies/nominatim/

For a commercial or higher-volume deployment, configure a commercial provider or self-hosted service instead of relying on the public endpoint.

## Status precedence

`MAINTENANCE` / `PAUSED` manual overrides take priority. Otherwise the database view reports `EXPIRING_SOON`, `OCCUPIED`, `PRE_LEASED`, or `VACANT` from lease dates. The expiration window defaults to 30 days in `system_settings`.
