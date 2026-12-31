# Backup and Restore

## Backup

```bash
sudo ./scripts/backup.sh
```

The script:

- stops `meshcentral` briefly for a consistent snapshot of the NDJSON/SQLite databases
- archives `/opt/meshcentral/meshcentral-data` (config, DBs, certificates, vault DB/key, settings, live audit history, branding)
- archives `/etc/ntcd`, `meshcentral.service`, guacd compose file and Settings helper/sudoers rule
- writes the archive to `/var/backups/ntcd/ntcd-backup-YYYYMMDD-HHMMSS.tar.gz` (mode `0600`)
- restarts `meshcentral`
- rotates backups older than 14 days

Recordings (`/opt/meshcentral/meshcentral-recordings`) are **not** included because of size.

### Encrypted backups

Set a passphrase before running:

```bash
sudo NTCD_BACKUP_PASSPHRASE='choose-a-strong-passphrase' ./scripts/backup.sh
```

The archive is written with AES-256-CBC (`*.tar.gz.enc`). Keep the passphrase in a secure password manager.

## Restore

```bash
sudo ./scripts/restore.sh /var/backups/ntcd/ntcd-backup-YYYYMMDD-HHMMSS.tar.gz
```

For encrypted archives:

```bash
sudo NTCD_BACKUP_PASSPHRASE='your-passphrase' \
  ./scripts/restore.sh /var/backups/ntcd/ntcd-backup-YYYYMMDD-HHMMSS.tar.gz.enc
```

The restore script:

- validates the archive paths
- creates a safety copy of the current data under `/var/backups/ntcd/pre-restore-*`
- stops `meshcentral`
- restores config, databases, vault and system files
- restarts `meshcentral` and checks HTTPS

## Upgrade

```bash
sudo ./scripts/upgrade.sh
```

Backs up first, deploys updated files from the current repository checkout, restarts `meshcentral`, and waits for HTTPS.

## Off-site copies

Copy `/var/backups/ntcd` to the customer's approved backup repository or encrypted storage on a schedule. For recordings, use the customer's VM/disk snapshot or backup product against `/opt/meshcentral/meshcentral-recordings`.
