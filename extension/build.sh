#!/bin/bash
# Builds the extension zip served by the web app.
set -e
cd "$(dirname "$0")"
API=$(grep '^REACT_APP_BACKEND_URL=' ../frontend/.env | cut -d '=' -f2-)
echo "export const DEFAULT_API = \"${API}\";" > config.js
mkdir -p icons
python3 - <<'EOF'
from PIL import Image, ImageDraw
for s in (16, 48, 128):
    im = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s // 4, fill=(79, 70, 229, 255))
    m = s // 5
    d.rectangle([m, m + s // 10, s - m, s - m - s // 10], outline=(255, 255, 255, 255), width=max(1, s // 14))
    d.line([m + s // 8, s // 2, s // 2, s // 2], fill=(52, 211, 153, 255), width=max(1, s // 12))
    im.save(f"icons/icon{s}.png")
EOF
rm -f ../frontend/public/lecturesnap-extension.zip
zip -qr ../frontend/public/lecturesnap-extension.zip manifest.json background.js content.js offscreen.html offscreen.js popup.html popup.css popup.js config.js icons vendor
echo "built"
