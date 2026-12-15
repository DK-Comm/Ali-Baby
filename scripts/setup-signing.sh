#!/usr/bin/env bash
# Crée la clé de signature de l'APK et l'enregistre dans les secrets GitHub du dépôt.
# À lancer UNE fois, depuis un poste où `gh` est connecté (Git Bash sous Windows, Terminal sous macOS/Linux).
# Sans cette clé, chaque nouvelle version de l'APK oblige à désinstaller la précédente.
set -uo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash (Windows) : ne pas transformer "/CN=..." en chemin
REPO="${1:-DK-Comm/Ali-Baby}"
fail() { echo; echo "ÉCHEC : $*"; echo "Copie tout ce qui est affiché ci-dessus et envoie-le à Claude."; exit 1; }
step() { echo "→ $*"; }

step "Vérification des outils"
command -v openssl >/dev/null || fail "openssl introuvable (lance ce script dans Git Bash)."
GH="$(command -v gh || true)"
[ -z "$GH" ] && [ -x "/c/Program Files/GitHub CLI/gh.exe" ] && GH="/c/Program Files/GitHub CLI/gh.exe"
[ -z "$GH" ] && fail "gh introuvable. Ferme puis rouvre Git Bash après l'installation de GitHub CLI."
"$GH" auth status >/dev/null 2>&1 || fail "gh n'est pas connecté : lance d'abord « gh auth login »."
"$GH" api "repos/$REPO" --jq .full_name >/dev/null 2>&1 || fail "le compte connecté n'a pas accès au dépôt $REPO."
echo "  OK (gh : $GH)"

TMP="$(mktemp -d)" || fail "impossible de créer un dossier temporaire."
trap 'cd / && rm -rf "$TMP"' EXIT
# On travaille dans le dossier temporaire avec des noms relatifs : sous Git Bash, openssl ne comprend pas les chemins « /tmp/... ».
cd "$TMP" || fail "impossible d'ouvrir le dossier temporaire."
PASS="$(openssl rand -hex 24)" || fail "openssl rand."

step "Création de la clé de signature"
openssl req -x509 -newkey rsa:2048 -nodes -keyout k.pem -out c.pem -days 10000 -subj "/CN=Ali-Baby" 2>err \
  || { cat err; fail "openssl req (création du certificat)."; }
openssl pkcs12 -export -inkey k.pem -in c.pem -name alibaby -out k.p12 -passout "pass:$PASS" 2>err \
  || { cat err; fail "openssl pkcs12 (création du fichier de clé)."; }
echo "  OK"

step "Enregistrement dans les secrets GitHub de $REPO"
base64 < k.p12 | tr -d '\r\n' | "$GH" secret set KEYSTORE_B64 --repo "$REPO" || fail "gh secret set KEYSTORE_B64."
printf '%s' "$PASS" | "$GH" secret set KEYSTORE_PASSWORD --repo "$REPO" || fail "gh secret set KEYSTORE_PASSWORD."
"$GH" secret list --repo "$REPO"

echo
echo "TERMINÉ : clé enregistrée dans les secrets de $REPO."
echo "Dis à Claude « c'est fait » pour qu'il relance la compilation."
