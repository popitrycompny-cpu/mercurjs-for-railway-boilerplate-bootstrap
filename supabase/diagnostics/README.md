# Popitry database diagnostics

`popitry-legacy-inventory.sql` is a read-only inspection script for the current legacy Popitry Supabase schema.

- Run it in the Supabase SQL editor against the intended project, or through a read-only database role.
- It reports table/column inventory, aggregate counts, role/status totals, reference-integrity counts, finance totals and legacy-admin session/token readiness.
- It never selects raw customer records, email addresses, password hashes, token hashes, API keys or encrypted secret values.
- It contains no DDL or data-changing statements. Do not add `INSERT`, `UPDATE`, `DELETE`, `ALTER` or `DROP` operations.
- Save the output with the audit date before planning the legacy-to-Medusa import. Re-run on staging after Medusa migrations are applied to compare both schemas.

This diagnostic does not perform the data migration and does not mark the migration-state row as verified.
