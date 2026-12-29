"""python pack.py <renders> <out>: clear the wall haze, trim, save webp and write layout.json."""
import sys, os, json
import numpy as np
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]; os.makedirs(dst, exist_ok=True)
smooth = lambda x: (lambda c: c * c * (3 - 2 * c))(np.clip(x, 0, 1))
def save(a, name): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype('uint8'), 'RGBA').save(f'{dst}/{name}.webp', quality=86, method=6, alpha_quality=90)
load = lambda f: np.asarray(Image.open(f).convert('RGBA')).astype(np.float32) / 255
layout = {'size': [4.6, 3.6], 'books': {}}
for key in ('lr', 'rc', 'sr'):
    info = json.load(open(f'{src}/{key}.json')); layout['vanish'] = [round(v, 3) for v in info['vanish']]; out = []
    for n in range(6):
        p = load(f'{src}/{key}-s{n}.png').copy(); h, w = p.shape[:2]; a0 = p[..., 3]
        X = np.minimum(np.arange(w), np.arange(w)[::-1]) / w; Y = np.arange(h) / h; lo = .34
        a = np.where(a0 > .985, a0, np.clip((a0 - lo) / (1 - lo), 0, 1) * .8); m = smooth(X / .05)[None, :] * smooth(Y / .07)[:, None] * smooth((1 - Y) / .07)[:, None]
        p[..., 3] = a * np.where(a0 > .985, 1, m); save(p, f'{key}-s{n}')
    for i, b in enumerate(info['books']):
        crops = []
        for v in 'br':
            p = load(f'{src}/{key}-{v}{i}.png'); x0, x1, y0, y1 = json.load(open(f'{src}/{key}-{v}{i}.json')); save(p, f'{key}-{v}{i}')
            # Blender rounds the crop to whole pixels, so read the true edges back from the picture's size.
            l, t = round(x0 * w), h - round(y1 * h); crops.append([100 * l / w, 100 * t / h, 100 * (l + p.shape[1]) / w, 100 * (t + p.shape[0]) / h])
        assert crops[0] == crops[1], (key, i, crops)
        r = lambda q: [round(v, 3) for v in q]
        out.append({'crop': r(crops[0]), 'title': r(b['title']), 'marked': r(b['marked'])})
    layout['books'][key] = out
json.dump(layout, open(f'{dst}/layout.json', 'w'), separators=(',', ':'))
print(len(os.listdir(dst)), sum(os.path.getsize(f'{dst}/{f}') for f in os.listdir(dst)) // 1024, 'KB')
