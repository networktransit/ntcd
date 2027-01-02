# NTCD Control Center

Deployable NTCD Control Center installer for **Ubuntu 24.04 LTS minimal**.

For the target Connect interface, role-specific workflows, and implementation acceptance criteria, see [DESIGN.md](DESIGN.md).

It installs a clean customer instance of NTCD — no production database, secrets, certificates, vault keys or recordings are shipped in this repository.

## Running the automated tests

The repository-root package is **test-only**; it is separate from the installed
MeshCentral runtime in `templates/package.json`. With Node.js 22 LTS and npm:

```bash
npm ci --include=dev
npx playwright install chromium
node --test tests/*.test.js
```

On Linux, Chromium may also need system libraries; `npx playwright install
--with-deps chromium` installs them where supported and may require administrator
access. The browser tests are required: missing dependencies or a browser are
errors, not skips. They use the locked Playwright version and Bootstrap 5.3.3
asset installed by `npm ci --include=dev`; the shared-modal ownership test runs against both
the normal and minified templates. `npm test` runs the same test command.

For checking a particular already-installed Chrome/Chromium binary, set `CHROME`
to its absolute path. To compare against an authorized local Bootstrap asset,
set `BOOTSTRAP_JS` to that file's absolute path; otherwise the pinned npm asset
is used. Neither override is needed for the commands above. These tests use
local fixtures and do not deploy or modify a staging server.

## What the installer deploys

- **MeshCentral 1.2.1** with the NTCD modules and UI
- **Node.js 22 LTS**
- **guacd 1.5.5** in Docker (localhost `127.0.0.1:4822`) for agentless RDP and streamed Web Applications
- **Xvfb**, **x11vnc**, **Firefox**, **Tesseract OCR** for streamed browser sessions and policy OCR
- **NTCD Settings helper** for network/NTP/retention/syslog settings
- `meshcentral.service` running as the dedicated `ntadmin` service account
- Optional Ubuntu OS hardening (UFW, fail2ban, automatic security updates, sysctl, SSH hardening)
- First full administrator account with **forced MFA enrollment at first login**

## Recommended VM specification

| Component | Minimum | Recommended |
|---|---|---|
| vCPU | 4 | 8 |
| RAM | 8 GB | 16 GB |
| OS disk | 60 GB | 80 GB |
| Recording disk | Separate volume, sized per table below | Separate volume, sized per table below |

For 4 concurrent sessions used roughly 2 hours/day with 90-day retention, **~1–2 TB** of recording storage gives comfortable headroom. See [docs/STORAGE-SIZING.md](docs/STORAGE-SIZING.md) for the formula and larger site sizing.

## Requirements

- Fresh **Ubuntu 24.04 LTS minimal** VM with internet access for package installation
- Root/sudo access
- A DNS hostname for the VM (for example `ntcd.customer.com`) that resolves to the VM's IP
- Inbound firewall/NAT allowed to the VM on **80/tcp** and **443/tcp** from approved users
- Optional separate disk mounted at `/opt/meshcentral/meshcentral-recordings` **before** running the installer

## Quick start

Copy or clone this repository onto the VM, then run:

```bash
sudo ./installer
```

(`./install.sh` is the same script and works too.)

The installer prompts for:

1. **Hostname / FQDN** (for example `ntcd.customer.com`)
2. **Network setup** — keep current addressing, or configure static IPv4/interface/gateway/DNS
3. **Administrator email** — this is also the initial login name
4. **Strong administrator password** — at least 13 characters with uppercase, lowercase, number and symbol
5. **Recording retention** — default `90` days
6. **Recording storage quota** — default approximately 80% of free space on `/opt`
7. **OS hardening** — default yes

When finished, the installer prints and saves `/root/ntcd-install-summary.txt` with the URL and administrator login.

> Network changes are applied near the end of installation. If you enter a different static IP over SSH, the connection may drop — reconnect using the new IP, or run the installer from the VM console.

### First login and MFA

1. Open `https://<hostname>/`.
2. Login with the administrator email and password chosen during installation.
3. MeshCentral immediately forces **Multi-Factor Authentication** enrollment. Scan the QR code with an authenticator app, enter the 6-digit code, and let the console sign you out.
4. Login again with the password and authenticator code.
5. Continue configuring **Access Groups, users, devices and Web Applications** in the web console.

The initial TLS certificate is self-signed for the configured hostname; replace it with a trusted customer/CA certificate if browsers should not show a warning.

## Non-interactive examples

```bash
sudo ./install.sh \
  --hostname ntcd.customer.com \
  --network-mode keep \
  --admin-email admin@customer.com \
  --retention-days 90 \
  --harden \
  --yes
```

For automation, set the password through the environment (do not pass secrets as command-line arguments):

```bash
export NTCD_ADMIN_PASSWORD='Use-A-Strong-Password#2026'
sudo -E ./install.sh --hostname ntcd.customer.com --network-mode keep \
  --admin-email admin@customer.com --yes
```

Run `./install.sh --help` for all options.

## Daily operations

```bash
# Service status and logs
systemctl status meshcentral
journalctl -u meshcentral -f

# Verify installation
sudo ./scripts/verify.sh

# Backup config, databases, vault and audit history
sudo ./scripts/backup.sh

# Restore a backup
sudo ./scripts/restore.sh /var/backups/ntcd/ntcd-backup-YYYYMMDD-HHMMSS.tar.gz

# Upgrade application files from an updated checkout
sudo ./scripts/upgrade.sh
```

## Important paths

| Path | Purpose |
|---|---|
| `/opt/meshcentral/node_modules/meshcentral` | MeshCentral + NTCD application files |
| `/opt/meshcentral/meshcentral-data` | Database, config, certificates, vault, audit history |
| `/opt/meshcentral/meshcentral-recordings` | Session recordings (mount dedicated disk here) |
| `/opt/meshcentral/meshcentral-files/ntdrive` | Shared session file transfer directory |
| `/opt/guacamole/docker-compose.yml` | guacd container definition |
| `/etc/ntcd/ntcd.env` | MeshCentral service environment (`NTBROWSER_VNC_HOST`) |
| `/usr/local/sbin/ntcd-settings-helper` | Root helper used by NTCD Settings |
| `/etc/systemd/system/meshcentral.service` | MeshCentral systemd unit |

## Documentation

- [Customer deployment guide](docs/CUSTOMER-DEPLOYMENT.md)
- [OS hardening](docs/HARDENING.md)
- [Recording storage sizing](docs/STORAGE-SIZING.md)
- [Backup and restore](docs/BACKUP-RESTORE.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)

## Repository layout

```text
install.sh                 Main Ubuntu 24 minimal installer
scripts/                   Install, harden, network, verify, backup, restore, upgrade, settings helper
modules/meshcentral/       Clean NTCD application files (overlay over MeshCentral 1.2.1)
templates/                 Config, service, guacd compose, sudoers, package.json
branding/                  NTCD login/dashboard branding images
docs/                      Deployment and operations documentation
```

## Security notes

- Production secrets, databases, certificates, vault keys, recordings and customer data are **not** in this repository.
- `meshcentral-data/config.json` is generated on the target VM with a random session key and restricted permissions.
- The administrator account is created without an MFA secret so that the first interactive login is forced through enrollment.
- OS hardening does not restrict SSH to a single IP by default; UFW allows SSH, HTTP (80) and HTTPS (443).
- Password SSH authentication is only disabled when at least one non-root account already has a valid `authorized_keys` file, preventing lockout.
