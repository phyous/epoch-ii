"""PNG screenshots -> small JPEGs (q60, max 1280 wide). Usage: python3 jpeg.py SRC_DIR DST_DIR"""
import sys, os
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
for f in sorted(os.listdir(src)):
    if not f.endswith('.png'):
        continue
    im = Image.open(os.path.join(src, f)).convert('RGB')
    if im.width > 1280:
        im = im.resize((1280, round(im.height * 1280 / im.width)), Image.LANCZOS)
    im.save(os.path.join(dst, f[:-4] + '.jpg'), 'JPEG', quality=60, optimize=True, progressive=True)
