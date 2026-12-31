# Troubleshooting

## Check overall status

```bash
sudo ./scripts/verify.sh
systemctl status meshcentral --no-pager
journalctl -u meshcentral -n 150 --no-pager
docker ps --filter name=ntcd-guacd
docker logs ntcd-guacd --tail 100
```

## Web interface not loading

- Confirm DNS resolves to the VM and port 443 is reachable.
- Check `ss -lntp | grep -E ':443|:80'`.
- Check `journalctl -u meshcentral` for Node errors.
- If certificate warning appears: expected with the default self-signed certificate; install a trusted certificate for the hostname.
- Check that `/opt/meshcentral/meshcentral-data/config.json` is valid JSON and readable by `ntadmin`.

## Installer failed during MeshCentral initialisation

The installer prints the last 80 journal lines. Common causes:

- No internet access for npm/Node packages
- DNS/network changed during install
- Port 80/443 already used by another web server

Check:

```bash
ss -lntp | grep -E ':443|:80|:4822'
journalctl -u meshcentral -n 100 --no-pager
```

## guacd / RDP / streamed Web Application not connecting

```bash
docker ps -a --filter name=ntcd-guacd
curl -k -s -o /dev/null -w '%{http_code}\n' https://127.0.0.1/
cat /etc/ntcd/ntcd.env
cat /etc/ntcd/docker-net.env
```

- guacd must listen on `127.0.0.1:4822`.
- `/etc/ntcd/ntcd.env` must contain `NTBROWSER_VNC_HOST=<docker bridge gateway>` matching `/etc/ntcd/docker-net.env`.
- For Web Applications, the kiosk Firefox and x11vnc processes need ports `5960–5975` reachable from the guacd Docker subnet; `harden-ubuntu.sh` adds this UFW rule automatically.
- Ensure the target device is reachable from the NTCD VM (RDP 3389, SSH 22, etc.) and check the target's own concurrent-session/licensing limits.

## MFA enrollment did not appear at first login

The initial account must have no `otpsecret` and `config.json` must contain:

```json
"force2factor": true,
"lock2factor": true
```

The custom NTCD UI then forces the enrollment dialog on login. If needed, check the browser console and ensure `public/scripts/custom.js` is the latest deployed copy.

## Settings helper reports an error

```bash
sudo -u ntadmin -n /usr/local/sbin/ntcd-settings-helper network-status
sudo cat /etc/sudoers.d/ntcd-settings
```

- The helper needs the sudoers rule and `nmcli`/NetworkManager active.
- `configure-network.sh` moves the interface under NetworkManager during installation.
- If the NetworkManager connection name/interface changed, open **Settings → Network** or rerun the installer's `configure-network.sh` for `keep` mode.

## SSH login warning after hardening

If no non-root account had `~/.ssh/authorized_keys` at install time, password authentication remains enabled intentionally to avoid lockout. Add an SSH key for your admin account, verify key login works, then rerun:

```bash
sudo ./scripts/harden-ubuntu.sh
```

## Recording retention

Check `/opt/meshcentral/meshcentral-data/config.json`:

```json
"sessionrecording": {
  "maxrecordingdays": 90,
  "maxrecordingsizemegabytes": 102400
}
```

`maxrecordingsizemegabytes` is total storage quota in MB. MeshCentral removes oldest recordings when age or size is exceeded. The separate **Settings → Retention** page can also clean session audit history and vault audit entries if enabled.

## Cannot log in as administrator

- The login name is the **full administrator email address** entered during installation (for example `admin@customer.com`), not a short name like `admin`.
- Confirm the email shown in `/root/ntcd-install-summary.txt`.
- Passwords are case-sensitive. Type the password manually if browser autofill or a password manager may have filled an old value; check for trailing spaces in the email.
- If the password is accepted, MeshCentral advances to the 6-digit authenticator token screen. A **"Login failed, check username and password"** message means authentication failed before the MFA step.
- Check the server log for the failed login attempt:

```bash
journalctl -u meshcentral --since "30 min ago" --no-pager | grep -Ei "Failed password|Failed 2FA|Accepted password|login" | tail -40
```

- After repeated failed attempts, wait a few minutes before trying again in case IP rate limiting has been triggered.

## Reset / recover administrator

Use MeshCentral's CLI while the service is stopped (run as `ntadmin`). This resets the password and removes MFA, so the next login forces MFA enrollment again:

```bash
sudo systemctl stop meshcentral
sudo -u ntadmin -H /usr/bin/node /opt/meshcentral/node_modules/meshcentral \
  --resetaccount user//admin@customer.com --pass 'New-Strong-Password#2026'
sudo systemctl start meshcentral
```

Use the actual administrator user id (`user//<email>`). Reset removes MFA so next login forces enrollment again.
