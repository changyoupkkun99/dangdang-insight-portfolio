#!/usr/bin/env bash
# 발표 자료를 다시 만든다: build.js → dangdang-insight.pptx, LibreOffice로 PDF, 확인용 slide-NN.png.
# 필요한 것: Node 22+, `npm ci`(pptxgenjs), LibreOffice, uv. PPTX_SKILL은 apply_theme.js가 든 pptx 스킬 폴더.
set -euo pipefail
cd "$(dirname "$0")"
: "${PPTX_SKILL:?PPTX_SKILL=<pptx 스킬 폴더> 로 실행}"
export PPTX_SKILL
NODE_PATH=$PWD/node_modules node build.js
rm -f dangdang-insight.pdf slide-*.png
FONTCONFIG_FILE=$PWD/fonts.conf /Applications/LibreOffice.app/Contents/MacOS/soffice \
  -env:UserInstallation=file://${TMPDIR:-/tmp}/lo-profile-dangdang-deck --headless --convert-to pdf --outdir . dangdang-insight.pptx >/dev/null 2>&1
uv run -q --with pymupdf python - <<'PY'
import pymupdf
d = pymupdf.open('dangdang-insight.pdf')
for i, p in enumerate(d):
    p.get_pixmap(dpi=100).save(f'slide-{i+1:02d}.png')
print(len(d), 'pages; fonts', sorted({f[3].split('+')[-1] for pg in d for f in pg.get_fonts()}))
PY
echo "다 되면 dangdang-insight.pptx·pdf를 docs/presentation/에 복사한다"
