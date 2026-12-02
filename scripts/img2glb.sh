#!/usr/bin/env bash
# Turn a photo into a textured .glb with the self-hosted TRELLIS server, for
# pre-generating demo models into app/assets/samples/.
#
#   TRELLIS_KEY=sk-... scripts/img2glb.sh photo.jpg app/assets/samples/friend.glb
#
# Never commit the key: the repo is public.
set -euo pipefail
[ $# -eq 2 ] || { echo "usage: TRELLIS_KEY=... $0 <image> <out.glb>" >&2; exit 1; }
: "${TRELLIS_KEY:?set TRELLIS_KEY}"
BASE="${TRELLIS_BASE:-https://ollama.madebypranav.dev}"

curl -fsS -m 900 -H "Authorization: Bearer $TRELLIS_KEY" \
  -F "image=@$1" \
  "$BASE/upstream/trellis/generate?seed=42&simplify=0.95&texture_size=1024" \
  -o "$2"
echo "wrote $2 ($(du -h "$2" | cut -f1))"
