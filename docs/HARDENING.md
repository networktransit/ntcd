# OS Hardening

The installer offers recommended hardening (default: yes). You can also run it later:

```bash
sudo ./scripts/harden-ubuntu.sh
```

## What is applied

- Automatic security updates via Ubuntu `unattended-upgrades`
- **UFW** firewall:
  - default deny incoming / allow outgoing
  - allow SSH on the actual sshd port (default 22; **not restricted by source IP**)
  - allow 80/tcp and 443/tcp
  - allow Web Application kiosk VNC traffic from the isolated guacd Docker subnet to host ports `5960:5975` only
- **fail2ban** SSH jail
- SSH daemon hardening:
  - `PermitRootLogin no`
  - `X11Forwarding no`
  - `MaxAuthTries 5`
  - login grace/keepalive limits
  - password authentication is disabled **only when** an existing non-root account already has a non-empty `~/.ssh/authorized_keys`; otherwise it remains enabled with a warning to avoid locking the administrator out
- Kernel/network sysctl hardening (SYN cookies, ICMP redirects disabled, dmesg restricted, no setuid core dumps)
- journald retention/size limits
- core dumps disabled
- AppArmor enabled
- systemd-timesyncd enabled

## What is intentionally not changed

- SSH is **not** limited to a specific admin IP or bastion (per deployment requirement).
- The OS firewall does not expose RDP/SSH for managed devices; only the NTCD web ports and SSH are opened inbound.
- Docker's guacd port is bound to `127.0.0.1:4822` only and is not exposed externally.

## Additional recommendations for customers

- Restrict inbound 443 at the customer perimeter/firewall to office/VPN ranges if the server is not meant for public internet.
- Install a trusted TLS certificate for the NTCD hostname.
- Keep the Ubuntu OS updated and reboot during a maintenance window when kernel updates require it.
- Place `/var/backups/ntcd` on encrypted storage or copy backups to the customer's protected backup repository.
- If the customer requires SSH key-only access, add the administrator's public key first and then rerun `sudo ./scripts/harden-ubuntu.sh` (or set `PasswordAuthentication no` in `/etc/ssh/sshd_config.d/99-ntcd-hardening.conf`).

## Firewall ports summary

| Port | Purpose | Exposure |
|---|---|---|
| 22/tcp | SSH administration | Customer admin network / as allowed |
| 80/tcp | HTTP redirect to HTTPS | Customer approved networks |
| 443/tcp | NTCD Control Center (HTTPS) | Customer approved networks |
| 127.0.0.1:4822 | guacd | Localhost only |
| 5960–5975/tcp | Kiosk Firefox VNC displays | guacd Docker subnet only |
| 8080 | Not used in clean install | Not opened |
