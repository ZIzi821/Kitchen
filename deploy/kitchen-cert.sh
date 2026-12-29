#!/bin/bash
# Independent Let's Encrypt shortlived IP certificate for Kitchen (never touches /var/lib/lego or portal files).
set -euo pipefail
IP=8.210.189.79
LEGO=/opt/lego/lego
DIR=/var/lib/lego-kitchen

install -d -m 0700 "$DIR"

ok=0
for attempt in 1 2 3; do
  if "$LEGO" run --path "$DIR" --accept-tos --http --http.address :80 --domains "$IP" --profile shortlived; then
    ok=1
    break
  fi
  echo "lego attempt $attempt failed, retrying after 45s" >&2
  sleep 45
done
[ "$ok" = "1" ] || exit 1

CRT=$(ls "$DIR"/certificates/"$IP".crt 2>/dev/null || ls "$DIR"/certificates/*.crt | head -1)
KEY=${CRT%.crt}.key

install -d -m 0750 -o root -g kitchen /etc/kitchen/tls
install -m 0640 -o root -g kitchen "$CRT" /etc/kitchen/tls/cert.pem.new
install -m 0640 -o root -g kitchen "$KEY" /etc/kitchen/tls/key.pem.new
mv /etc/kitchen/tls/key.pem.new /etc/kitchen/tls/key.pem
mv /etc/kitchen/tls/cert.pem.new /etc/kitchen/tls/cert.pem
openssl x509 -in /etc/kitchen/tls/cert.pem -noout -enddate
