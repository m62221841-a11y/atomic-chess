# PostgreSQL backups for Atomic Chess

The backup script creates a PostgreSQL custom-format dump and keeps backup files outside the application source. It does not reset or modify the live database.

## Run a backup manually

Set `DATABASE_URL` to the production database connection string in a secure environment, then run:

```sh
sh scripts/backup-postgres.sh
```

Optional environment variables:

- `BACKUP_DIR` (default: `./backups`)
- `RETENTION_DAYS` (default: `14`, allowed range: 1–365)

The script requires `pg_dump` on the machine that runs it. Keep the output folder on storage separate from the application deployment and restrict access to it.

## Scheduling on the hosting provider

A script alone is not an automatic schedule. Configure a daily scheduled task/cron job in the hosting control panel or run it from a trusted backup host. Set `DATABASE_URL` as a secret environment variable there. Do not commit the database URL or dump files to GitHub.

For a separate restore test, use a temporary database and `pg_restore`; never test restoration against the production database.

## Important

A backup is only useful if it can be restored. Periodically verify a recent dump in a separate temporary database and keep at least one off-host copy.
