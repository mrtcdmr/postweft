#!/usr/bin/env bash
# Render an account-free, narrated and captioned example into its own work folder.
set -euo pipefail
cd "$(dirname "$0")/.."
language="${1:-tr}"
case "$language" in
  tr) model=tr_TR-dfki-medium ;;
  en) model=en_US-lessac-medium ;;
  *) echo "Usage: bash video/demo.sh [tr|en]" >&2; exit 1 ;;
esac
if [[ ! -x work/piper/venv/bin/piper || ! -s work/piper/voices/$model.onnx || ! -s work/piper/voices/$model.onnx.json ]]; then
  bash video/install-piper.sh "$model"
fi
mkdir -p work
dir=$(mktemp -d "work/demo-$language-XXXXXX")
cp video/templates/first-video/{video.html,no-captions} "$dir/"
sed "s/^export const LANG = .*/export const LANG = \"$language\";/" video/templates/first-video/timeline.mjs > "$dir/timeline.mjs"
POSTWEFT_HOME="$PWD/$dir/settings" bash video/build.sh "$dir"
if [[ ${2:-} == "--review" ]]; then
  export POSTWEFT_HOME="$PWD/$dir/settings"
  mkdir -p "$POSTWEFT_HOME"
  node --input-type=module -e '
    import {writeFileSync} from "node:fs";
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    writeFileSync(process.env.POSTWEFT_HOME + "/config.json", JSON.stringify({ timezone, demo: true }));
  '
  at=$(node --input-type=module -e 'import {toLocal} from "./lib/time.mjs"; const d=toLocal(new Date(Date.now()+86400e3)); console.log(d.date+"T"+d.time)')
  caption="Her video bir fikirle başlar."
  [[ $language == tr ]] || caption="Every video starts with an idea."
  node bin/queue-add.mjs --review demo --platform instagram --video "$dir.mp4" --caption "$caption" --at "$at"
  node bin/queue-add.mjs --review demo --platform threads --caption "$caption" --at "$at"
  exec node bin/review.mjs demo "${3:-127.0.0.1}"
fi
