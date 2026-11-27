#!/usr/bin/env bash
# Stores the NIF.pt API key on altair, where only root and the web server can read it.
# The key is typed at a prompt, so it stays out of shell histories and process lists.
set -euo pipefail

read -rsp 'NIF.pt API key: ' key
echo
[ -n "$key" ] || { echo 'No key given.' >&2; exit 1; }

printf '%s\n' "$key" | ssh altair "sh -c 'umask 027 && mkdir -p /etc/actud-verifier && cat > /etc/actud-verifier/nifpt.key && chgrp -R www-data /etc/actud-verifier && chmod 750 /etc/actud-verifier && chmod 640 /etc/actud-verifier/nifpt.key'"

# Forgets earlier failures, so that names are looked up again at once.
ssh altair "su postgres -c 'psql -q -d actud -c \"DELETE FROM sellers WHERE name IS NULL; UPDATE nifpt_throttle SET next_at = now()\"'"
echo 'Key stored.'
