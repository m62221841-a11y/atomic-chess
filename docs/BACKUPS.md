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

## GitHub scheduled backups

This repository also includes a scheduled GitHub Actions workflow. To enable it:

1. In GitHub, open the repository **Settings → Secrets and variables → Actions**.
2. Add a repository secret named `DATABASE_URL` containing the production PostgreSQL connection string.
3. Keep the secret private; do not paste it into source files, issues, or chat.
4. In **Actions**, enable workflows if GitHub asks.

The workflow runs once per day and keeps each dump as a private workflow artifact for 14 days. It can also be started manually from the Actions tab. Without the `DATABASE_URL` secret, scheduled runs safely skip the dump. A workflow artifact is useful for short-term recovery, but keep a separate off-host backup too.
