#!/usr/bin/env bash
# Crée la clé de signature de l'APK et l'enregistre dans les secrets GitHub du dépôt.
# À lancer UNE fois, depuis un poste où `gh` est connecté :  ./scripts/setup-signing.sh
# Sans cette clé, chaque nouvelle version de l'APK oblige à désinstaller la précédente.
set -euo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash (Windows) : ne pas transformer "/CN=..." en chemin
REPO="${1:-DK-Comm/Ali-Baby}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
PASS="$(openssl rand -hex 24)"

if command -v keytool >/dev/null; then
  keytool -genkeypair -keystore "$TMP/k.jks" -storetype PKCS12 -alias alibaby -keyalg RSA -keysize 2048 \
    -validity 10000 -storepass "$PASS" -keypass "$PASS" -dname "CN=Ali-Baby" >/dev/null 2>&1
else
  openssl req -x509 -newkey rsa:2048 -nodes -keyout "$TMP/k.pem" -out "$TMP/c.pem" -days 10000 -subj "/CN=Ali-Baby" 2>/dev/null
  openssl pkcs12 -export -inkey "$TMP/k.pem" -in "$TMP/c.pem" -name alibaby -out "$TMP/k.jks" -passout "pass:$PASS"
fi

base64 < "$TMP/k.jks" | tr -d '\n' | gh secret set KEYSTORE_B64 --repo "$REPO"
printf '%s' "$PASS" | gh secret set KEYSTORE_PASSWORD --repo "$REPO"
echo "Clé enregistrée dans les secrets de $REPO. Relance le build : gh workflow run 'APK Android' --repo $REPO"
