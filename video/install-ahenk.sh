#!/usr/bin/env bash
# Ahenk Cep, an open Turkish voice that speaks on this computer: bash video/install-ahenk.sh
# About 150 MB in work/ahenk/, without PyTorch. See video/ahenk.py for the licences and the credit it needs.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
python="${PYTHON:-python3}"
venv="$root/work/ahenk/venv"
mkdir -p "$root/work/ahenk"

if command -v uv >/dev/null 2>&1; then
  uv venv --allow-existing --python "$python" "$venv"
  uv pip install --python "$venv/bin/python" numpy onnxruntime
else
  "$python" -m venv "$venv"
  "$venv/bin/python" -m pip install numpy onnxruntime
fi

"$venv/bin/python" "$root/video/ahenk.py" --get
