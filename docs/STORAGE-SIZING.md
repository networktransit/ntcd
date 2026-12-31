# Recording Storage and VM Sizing

## Measured production reference

A real NTCD production sample:

- 26 `.mcrec` files
- 305.8 MB total
- ~0.67 recorded hours (40 minutes) across sessions
- Average ~455 MB per recorded session-hour
- Heavy graphical RDP session: up to ~1.5 GB per hour
- Light SSH / simple Web app sessions: much smaller (tens to hundreds of MB per hour)

Because heavy RDP sessions can grow quickly, planning should use a conservative figure.

## Planning formula

Use **1 GB per active session-hour** for conservative sizing:

```text
Recording storage (GB) ≈ concurrent active sessions
                          × active hours per day
                          × retention days
                          × 1 GB
```

Add 20–30% headroom for temporary files, growth and snapshots.

### 3-month retention (90 days), 8 active hours/day

| Active concurrent sessions | Raw estimate | Recommended volume (+25%) |
|---:|---:|---:|
| 1 | 720 GB | ~1 TB |
| 2 | 1.44 TB | ~2 TB |
| 4 | 2.88 TB | ~3.6–4 TB |
| 5 | 3.6 TB | ~4.5–5 TB |
| 10 | 7.2 TB | ~9–10 TB |
| 20 | 14.4 TB | ~18–20 TB |

### 2-month retention (60 days), 8 active hours/day

| Active concurrent sessions | Raw estimate | Recommended volume (+25%) |
|---:|---:|---:|
| 1 | 480 GB | ~600 GB |
| 2 | 960 GB | ~1.2 TB |
| 4 | 1.92 TB | ~2.4 TB |
| 5 | 2.4 TB | ~3 TB |
| 10 | 4.8 TB | ~6 TB |

### Customer profile: 4 max concurrent, mostly 20–30 minutes, up to 2 hours/day

For 90-day retention, **1 TB** is the minimum comfortable recording volume; **2 TB** is recommended for headroom and future growth. If heavy graphical RDP is used every day, 2 TB gives good margin.

## Retention behavior

The installer sets in MeshCentral `config.json`:

- `maxrecordingdays` = configured retention (default **90**)
- `maxrecordingsizemegabytes` = configured quota in MB (total recording quota, not per file)

MeshCentral deletes the oldest `.mcrec` files when either limit is exceeded. The recording quota is a safety cap: if the disk fills before the retention age, oldest recordings are removed first.

Separately, the NTCD **Settings → Retention** page can enable automatic cleanup of recordings, session audit history and vault audit entries. It is disabled by default; configure it according to the customer's audit retention policy.

## VM sizing

### Minimum / small site (up to ~4–8 concurrent light sessions)

- 4 vCPU
- 8 GB RAM
- 60 GB OS disk
- Separate 1–2 TB recording disk

### Recommended production (up to ~15–25 sessions)

- 8 vCPU
- 16 GB RAM
- 80 GB OS disk
- Separate recording disk sized from the table above

### Larger site / heavy Web Applications

- 12–16 vCPU
- 32 GB RAM
- 100 GB OS disk
- Separate recording disk

Each streamed Web Application runs a kiosk Firefox process, which can add roughly 0.5–1 GB RAM per active session. NTCD limits streamed browser sessions to 8 concurrently.

## Mounting the recording disk

Example (adjust device name to the customer VM):

```bash
sudo mkfs.ext4 /dev/sdb
sudo mkdir -p /opt/meshcentral/meshcentral-recordings
echo '/dev/sdb /opt/meshcentral/meshcentral-recordings ext4 defaults,noatime 0 2' | sudo tee -a /etc/fstab
sudo mount -a
```

Mount before running `install.sh`. If the disk is added later, stop `meshcentral`, copy existing recordings, mount the new volume at the same path and start `meshcentral`.

## Backups vs recordings

`scripts/backup.sh` backs up config, databases, vault and audit history, but **not** recordings (too large). Use disk snapshots/customer backup tooling for the recordings volume if retention/archival copies are required.
