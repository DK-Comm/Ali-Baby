#!/usr/bin/env bash
# Empreinte de la partie native (Android + plugins Capacitor) : une mise à jour à chaud
# n'est appliquée que si l'APK installé a la même empreinte que le paquet web publié.
set -euo pipefail
cd "$(dirname "$0")/.."
{
  git ls-files android capacitor.config.ts | grep -v '^android/app/src/main/assets/' | grep -v 'capacitor.build.gradle\|capacitor.settings.gradle\|capacitor.config.json\|capacitor.plugins.json' | sort | xargs sha256sum
  node -e 'const p=require("./package.json");const d={...p.dependencies};console.log(Object.keys(d).filter(k=>/^@capacitor|^@capgo|capacitor/.test(k)).sort().map(k=>k+"@"+d[k]).join("\n"))'
} | sha256sum | cut -c1-16
