"""서기·걷기·공격·승리 그림의 몸 크기를 서 있을 때와 맞춘다(Pillow, numpy, scipy).

python scripts/even-out-sizes.py [--dry]

- 몸 크기는 가장 큰 덩어리의 넓이로 잰다. 한 장씩 재서 dev-art/species/*/duel.{json,png}을 다시 쓴다.
- 서서 하는 동작(걷기·약공격)은 서 있을 때 넓이에 그대로 맞춘다.
- 뛰기·강공격처럼 자세가 크게 바뀌는 그림은 넓이가 조금 달라도 자연스러우므로 차이의 일부만 남긴다.
- 웅크리거나 날개를 접어 작아 보이는 뛰기·공격 그림은 키우지 않는다.
- 한 번 맞춘 시트는 다시 건드리지 않는다(evened).
- 프레임의 size 는 지금까지 바꾼 배율이다. 그림 위의 때리는 끝점(아트 px)에 곱해 쓴다.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import label

DRY = '--dry' in sys.argv
KEEP = {'idle': 1, 'walk': 0, 'light': 0, 'jump': .5, 'down': .5}


def mass(rgba):
    parts, n = label(rgba[:, :, 3] > 40, np.ones((3, 3)))
    return np.bincount(parts.ravel())[1:].max() if n else 0


def pick(rgba, w, h):
    """줄인 칸마다 덮는 원래 픽셀 가운데 가장 넓은 색을 고른다. 외곽선은 끊기지 않게 조금 더 쳐 준다. 고른 픽셀 번호를 돌려준다."""
    H, W = rgba.shape[:2]
    key = (rgba.astype(np.int64) * [1, 256, 65536, 16777216]).sum(2)
    dark = rgba[:, :, :3].max(2) < 72
    out = np.zeros((h, w), dtype=int)
    for y in range(h):
        y0, y1 = y * H / h, (y + 1) * H / h
        rows = [(r, min(r + 1, y1) - max(r, y0)) for r in range(int(y0), min(H, int(np.ceil(y1 - 1e-9))))]
        for x in range(w):
            x0, x1 = x * W / w, (x + 1) * W / w
            votes = {}
            for r, a in rows:
                for c in range(int(x0), min(W, int(np.ceil(x1 - 1e-9)))):
                    part = a * (min(c + 1, x1) - max(c, x0))
                    if dark[r, c] and rgba[r, c, 3]:
                        part *= 1.35
                    v = votes.setdefault(key[r, c], [0, 0, 0])
                    v[0] += part
                    if part > v[1]:
                        v[1], v[2] = part, r * W + c
            out[y, x] = max(votes.values(), key=lambda v: v[0])[2]
    return out


def even(root):
    m = json.loads((root / 'duel.json').read_text())
    if m.get('evened'):
        print(root.name, '이미 맞췄다')
        return
    sheets = [np.array(Image.open(root / m[k]).convert('RGBA')) for k in ('image', 'p2Image')]
    frames = m['frames']
    state = {i: k for k, clip in m['clips'].items() for i in clip['frames']}
    cut = lambda sheet, f: sheet[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']]
    size = [mass(cut(sheets[0], f)) for f in frames]
    base = np.mean([size[i] for i in m['clips']['idle']['frames']])
    light = {cut(sheets[0], frames[i]).tobytes() for i in m['clips']['light']['frames']}
    arts, changed = [], []
    for i, f in enumerate(frames):
        a = size[i] / base
        kind = state.get(i, 'light' if cut(sheets[0], f).tobytes() in light else 'command')
        keep = KEEP.get(kind, .2)
        if a < 1 and kind in ('jump', 'strong', 'special', 'command'):
            keep = 1
        k = ((1 + keep * (a - 1)) / a) ** .5
        art = [cut(s, f) for s in sheets]
        # 날아가거나 쓰러지는 그림은 조금 어긋나도 티가 안 난다. 눈에 띄게 다를 때만 고친다.
        if abs(k - 1) >= (.025 if kind in ('flail', 'down', 'jump') else .012):
            w, h = round(f['w'] * k), round(f['h'] * k)
            take = pick(art[0], w, h).ravel()
            gap = f['anchor']['y'] - f['h']
            art = [x.reshape(-1, 4)[take].reshape(h, w, 4) for x in art]
            f.update(w=w, h=h, anchor={'x': round(f['anchor']['x'] * k), 'y': h + round(gap * k)})
            f['size'] = round(f.get('size', 1) * k, 4)
            changed.append(f'{kind}#{i} {k:.2f}')
        arts.append(art)
    print(root.name, len(changed), ' '.join(changed))
    if DRY or not changed:
        return
    m['evened'] = True
    x = y = line = 0
    for f in frames:
        if x + f['w'] > 1024:
            x, y, line = 0, y + line, 0
        f.update(x=x, y=y)
        x += f['w'] + 1
        line = max(line, f['h'] + 1)
    for player, key in enumerate(('image', 'p2Image')):
        sheet = np.zeros((y + line, 1024, 4), dtype=np.uint8)
        for f, art in zip(frames, arts):
            sheet[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']] = art[player]
        Image.fromarray(sheet).save(root / m[key], optimize=True)
    (root / 'duel.json').write_text(json.dumps(m, ensure_ascii=False, separators=(',', ':')) + '\n')


only = [a for a in sys.argv[1:] if not a.startswith('-')]
for manifest in sorted(Path('dev-art/species').glob('*/duel.json')):
    if not only or manifest.parent.name in only:
        even(manifest.parent)
