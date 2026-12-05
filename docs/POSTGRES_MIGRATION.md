# PostgreSQL migration notes

The runtime database is PostgreSQL. SQLite files are not application data and must not be committed.

- Migrations live in `database/migrations` and are applied in filename order.
- The API uses a bounded `pg.Pool` and parameterized queries.
- Multi-step writes use explicit transactions.
- Event join/leave operations lock the parent event row to serialize capacity changes and waitlist promotion.
- Configure `DATABASE_URL` and `JWT_SECRET` before starting the API.
- Existing SQLite demo rows are intentionally not imported by the migration. The repository database file was a development artifact, not a portable production backup. Create fresh PostgreSQL data or run a reviewed, explicit import if those records are needed.
