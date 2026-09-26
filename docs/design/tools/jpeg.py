"""PNG screenshots -> small JPEGs (q60, longest side 1280). Usage: python3 jpeg.py SRC_DIR DST_DIR"""
import sys, os
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
for f in sorted(os.listdir(src)):
    if not f.endswith('.png'):
        continue
    im = Image.open(os.path.join(src, f)).convert('RGB')
    k = min(1.0, 1280 / max(im.width, im.height))
    if k < 1:
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    im.save(os.path.join(dst, f[:-4] + '.jpg'), 'JPEG', quality=60, optimize=True, progressive=True)
