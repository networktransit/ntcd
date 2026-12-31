# Customer Site Deployment Guide

## 1. Prepare the customer VM

Create a new VM at the customer site with:

- **Ubuntu 24.04 LTS minimal** (server, headless)
- **4 vCPU / 8 GB RAM** minimum, **8 vCPU / 16 GB RAM** recommended
- **60–80 GB** OS disk
- A separate disk/volume for recordings, mounted at `/opt/meshcentral/meshcentral-recordings`
- Internet access during installation
- A DNS record for the chosen hostname, for example `ntcd.customer.com`, pointing to the VM IP

### Optional: attach and mount a recording disk first

Example for a new empty disk `/dev/sdb` at `/opt/meshcentral/meshcentral-recordings`:

```bash
sudo mkfs.ext4 /dev/sdb
sudo mkdir -p /opt/meshcentral/meshcentral-recordings
echo '/dev/sdb /opt/meshcentral/meshcentral-recordings ext4 defaults,noatime 0 2' | sudo tee -a /etc/fstab
sudo mount -a
```

The installer will create the directory if it does not exist, but mounting the dedicated volume first ensures recordings land on the right disk.

## 2. Get the installer onto the VM

```bash
# Example: clone or copy the repository to the VM
sudo apt-get update && sudo apt-get install -y git
git clone <your-repository-url> /opt/ntcd-installer
cd /opt/ntcd-installer
```

Or transfer this repository as a tarball and extract it on the VM.

## 3. Run the installer

Run from the VM console if possible, especially if you plan to change the IP address:

```bash
sudo ./installer
```

Prompts:

1. **Hostname / FQDN** — enter the DNS name the customer will use.
2. **Network setup**
   - Keep current addressing (recommended default) — preserves current DHCP/static IP and puts the interface under NetworkManager so NTCD Settings can manage it later.
   - Static IPv4 — enter interface, address/prefix, gateway and DNS.
3. **Administrator email** — this is the first full administrator's login name.
4. **Strong administrator password** — more than 12 characters, with uppercase, lowercase, number and symbol.
5. **Recording retention days** — default `90`.
6. **Recording quota in GB** — defaults to ~80% of free space on `/opt`; set this to fit the recording disk/volume.
7. **OS hardening** — default yes.

The installer automatically:

- installs Node.js 22, MeshCentral 1.2.1, Docker + guacd 1.5.5, Firefox, Xvfb, x11vnc and Tesseract
- deploys the NTCD custom modules, branding and Settings helper
- writes `/opt/meshcentral/meshcentral-data/config.json`
- creates `meshcentral.service` and starts the server
- creates the first full administrator (without MFA secret, so first login forces MFA enrollment)
- applies optional OS hardening and firewall rules
- configures hostname and network settings
- runs verification checks

## 4. First login

Open:

```text
https://<hostname>/
```

Log in with the administrator email and password. The web console immediately enters the forced MFA enrollment flow:

1. Open the authenticator dialog.
2. Scan the QR code with Microsoft Authenticator, Google Authenticator or another TOTP app.
3. Enter the current 6-digit code to activate MFA.
4. Confirm the success dialog; the console logs out.
5. Log in again with the password and the new authenticator code.

Then configure the customer environment from the console:

- **Access Control / Access Groups** — create customer groups and assign devices/users/web apps
- **Add Devices** — add Windows (RDP), Linux (RDP or SSH) and network devices (SSH)
- **Web Applications** — add web apps and assign them to groups
- **Session Policy** — set global/group/device policy and precedence
- **Users Account** — add regular users and roles (Administrator, Auditor, user)
- **Settings** — network, retention, syslog and audit settings

## 5. DNS and TLS certificate

The installer sets MeshCentral's certificate name to the configured hostname and generates a self-signed certificate on first start.

For production, install a trusted certificate issued by the customer's internal CA or a public CA so browsers do not show warnings. Coordinate with the customer's DNS team so the hostname resolves to the VM IP inside their network/VPN.

## 6. Verify

Run:

```bash
sudo ./scripts/verify.sh
```

It checks:

- `meshcentral.service` active and enabled
- `ntcd-guacd` container and `127.0.0.1:4822`
- ports 80 and 443 and HTTPS response
- NTCD application files, config JSON, settings helper and sudoers rule

## 7. Post-install operational tasks

- Configure the customer's backup/offsite copy policy for `/var/backups/ntcd` and, if required, the recordings volume.
- Confirm outbound network access from the NTCD VM to customer devices (RDP 3389, SSH 22, WinRM 5985/5986 as required).
- Confirm inbound 443 access is allowed only from approved customer networks/VPN.
- Review **Settings → Retention** if automatic audit/history cleanup is required; recordings follow MeshCentral retention settings from the installer.
- Set a maintenance window for upgrades and use `sudo ./scripts/upgrade.sh`.
