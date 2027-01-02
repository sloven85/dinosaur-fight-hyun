"""확장팩 공룡의 동작 그림을 모아 게임이 읽는 그림 묶음(dev-art/species/<이름>/)으로 만든다.

    python3 expansion/build.py para

Pillow, numpy, opencv가 필요하다. 그림은 새로 그리지 않는다: 오리고, 줄이고, 다리 쪽 몇 줄을 덜어 살짝 낮추기만 한다.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
import shrink as sh

HERE = Path(__file__).parent
ART = HERE.parent / 'dev-art/species'
SHARED = 112

# 이름: (그림 파일, 줄이는 배율). 한 장에 네 자세(왼쪽 위, 오른쪽 위, 왼쪽 아래, 오른쪽 아래)나 두 자세(왼쪽, 오른쪽)가 들어 있다.
# 배율은 어느 동작에서나 몸 넓이가 서 있을 때와 비슷하도록 맞춘 값이다.
SHEETS = {
    'para': {
        'S': ('special', .27), 'L': ('light', .2635), 'H': ('heavy', .27), 'X': ('extra', .27),
        'J': ('jump', .285), 'U': ('hurt', .27), 'E': ('end', .235), 'V': ('victory', .184),
    },
}
# 게임의 칸 순서. 글자와 숫자는 위의 자세, 뒤에 붙은 -n은 다리에서 n줄을 덜어 몸을 낮춘 것이다.
SLOTS = {
    'para': {
        'idle': 'I0 I0-2', 'walk': 'W0-1 W1 W2 W3 W4 W5 W6 W7', 'jump': 'J0 J1 J2 J3',
        # 준비 넷 · 닿음 · 뻗음 · 거두기 둘
        'light': 'L3 L0 L0-2 L1 L2 L2 L1 L3',
        'strong': 'S0 H0 H0-2 H1 H2 H2 H3 L3',
        'special': 'S0 S1 S1-2 S2 S3 S3 S2 S0',
        'hit': 'U0 U1', 'flail': 'U2 U2 U3 U3', 'down': 'U1 E0 E1 E1r',
        'victory': 'V0 V0-2 V1 V1-2',
        # 52번부터는 여러 기술이 같이 쓴다.
        'extra': 'X0 X1 X2 X3 L2-5 X2-2 X0-3 S3-4 X3-2 X1-3 H1-3 J0-2 E0 H3-2 H0-3 S1-3',
    },
}
TICKS = {
    'idle': [22, 20], 'walk': [8] * 8, 'jump': [3, 10, 14, 18], 'light': [2, 1, 1, 1, 2, 2, 9, 9], 'strong': [3, 2, 2, 2, 2, 2, 11, 11],
    'special': [4, 4, 3, 3, 3, 3, 10, 10], 'hit': [6, 7], 'flail': [7] * 4, 'down': [9, 10, 10, 30], 'victory': [12] * 4,
}
ART_NAMES = {'light': 'light_attack', 'strong': 'heavy_slam'}
LOOPS = {'idle', 'walk', 'flail', 'victory'}
INFO = {'para': ('parasaurolophus', '파라사우롤로푸스', 172, (76, 108))}


def lab(rgb):
    return cv2.cvtColor((rgb / 255).astype('float32'), cv2.COLOR_RGB2LAB)


def match(im, ref):
    """그림마다 조금씩 다른 색을 기준 그림에 맞춘다. 윤곽선과 흰 배는 그대로 둔다."""
    a = np.asarray(im).copy()
    tone = lab(a[..., :3])
    weight = np.clip(tone[..., :1] / 40, 0, 1) * np.clip((92 - tone[..., :1]) / 25, 0, 1)
    tone += ((ref - tone[a[..., 3] > 200].mean(0)) * weight).astype('float32')
    a[..., :3] = (cv2.cvtColor(tone, cv2.COLOR_LAB2RGB).clip(0, 1) * 255).round()
    return Image.fromarray(a, 'RGBA')


def split(path, ref, n):
    """한 장에서 n개의 자세를 떼어 (그림, 원래 자리)로 돌려준다."""
    src = Image.open(path).convert('RGB')
    c = Image.new('RGB', (src.width + 2, src.height + 2), 'white')
    c.paste(src, (1, 1))
    ImageDraw.floodfill(c, (0, 0), sh.KEY, thresh=70)
    body = (np.asarray(c) != sh.KEY).any(2) & ~sh.holes(c)
    _, label, stats, _ = cv2.connectedComponentsWithStats(body.astype('uint8'))
    big = sorted(1 + np.argsort(-stats[1:, 4])[:n], key=lambda i: (n > 2 and stats[i, 1] + stats[i, 3] > c.height * .6, stats[i, 0]))
    a = np.asarray(c).copy()
    a[(a == sh.KEY).all(2)] = sh.OUTLINE
    for i in big:
        one = Image.fromarray(a)
        one.putalpha(Image.fromarray(((label == i) * 255).astype('uint8')).filter(ImageFilter.MedianFilter(5)))
        x, y, w, h = (int(v) for v in stats[i, :4])
        yield match(one.crop((x, y, x + w, y + h)), ref), (x - 1, y - 1)


def trim(im, ax, ay):
    box = im.getbbox()
    return im.crop(box), ax - box[0], ay - box[1]


def sink(pose, rows):
    """발과 무릎 사이에서 몇 줄을 덜어 몸을 낮춘다."""
    im, ax, ay = pose
    a = np.asarray(im)
    drop = {ay - round(v) for v in np.linspace(10, 30, rows)}
    return Image.fromarray(a[[y for y in range(a.shape[0]) if y not in drop]], 'RGBA'), ax, ay - rows


def collect(name):
    home = HERE / name
    _, _, width, foot = INFO[name]
    spots = json.loads((home / 'poses.json').read_text())['poses']
    cut = sh.cut(home / 'base.webp')
    a = np.asarray(cut)
    ref = lab(a[..., :3])[a[..., 3] > 200].mean(0)
    poses = {'I0': trim(sh.shrink(cut, width), *foot)}
    for key, (file, scale) in SHEETS[name].items():
        found = list(split(home / f'{file}.webp', ref, len(spots[f'{file}.webp'])))
        # 한 장의 자세를 한꺼번에 줄여야 색이 같다.
        w, h, pad = 960, 800, 20
        sheet = Image.new('RGBA', (w * 4, h))
        for i, (im, _) in enumerate(found):
            sheet.paste(im, (w * i + pad, h - pad - im.height))
        small, step = sh.shrink(sheet, round(w * 4 * scale)), round(w * scale)
        for i, ((im, (x, y)), (fx, fy)) in enumerate(zip(found, spots[f'{file}.webp'])):
            at = (round((fx - x + pad) * scale), round((fy - y + h - pad - im.height) * scale))
            poses[f'{key}{i}'] = trim(small.crop((step * i, 0, step * (i + 1), small.height)), *at)
    # 쓰러진 그림은 빙빙 도는 눈을 찍어 둔 것을 쓴다.
    lie = Image.open(home / 'ko_done.png').convert('RGBA')
    im, ax, ay = poses['E1']
    poses['E1'] = (lie.crop(lie.getbbox()), ax, ay)
    turned = poses['E1'][0].copy()
    eye = spiral(turned)
    turned.paste(turned.crop(eye).transpose(Image.ROTATE_180), eye)
    poses['E1r'] = (turned, ax, ay)
    walk = Image.open(home / 'walk_done.png').convert('RGBA')
    for i in range(8):
        poses[f'W{i}'] = trim(walk.crop((189 * i, 0, 189 * (i + 1), 135)), 85, 129)
    return poses


def spiral(im):
    """찍어 둔 눈(11×11)의 자리. 흰 점이 가장 많이 모인 곳이다."""
    a = np.asarray(im).astype(int)
    white = ((a[..., :3] == (248, 244, 228)).all(2) & (a[..., 3] > 0)).astype('float32')
    y, x = np.unravel_index(cv2.boxFilter(white, -1, (11, 11), normalize=False).argmax(), white.shape)
    return int(x) - 5, int(y) - 5, int(x) + 6, int(y) + 6


def other(rgb):
    """2P 색: 몸과 줄무늬만 청록으로 돌린다. 배와 눈, 윤곽선은 그대로 둔다."""
    h, s, v = cv2.cvtColor(np.uint8([[rgb]]), cv2.COLOR_RGB2HSV)[0, 0].astype(int)
    if v < 46 or s < 128 or not 6 <= h <= 32:
        return rgb
    return tuple(int(c) for c in cv2.cvtColor(np.uint8([[[(h + 75) % 180, int(s * .7), min(255, int(v * 1.08))]]]), cv2.COLOR_HSV2RGB)[0, 0])


def build(name):
    character, title, _, _ = INFO[name]
    poses = collect(name)
    for word in ' '.join(SLOTS[name].values()).split():
        if word not in poses:
            base, rows = word.split('-')
            poses[word] = sink(poses[base], int(rows))
    used = sorted({w for row in SLOTS[name].values() for w in row.split()})
    # 모든 자세가 같은 색표를 쓰게 한다. 윤곽선은 따로 둔다.
    px = np.concatenate([np.asarray(poses[k][0])[np.asarray(poses[k][0])[..., 3] > 0][:, :3] for k in used])
    colors, counts = np.unique(px, axis=0, return_counts=True)
    ink = (colors == sh.OUTLINE).all(1)
    data = colors[~ink].astype('float32')
    _, label, centers = cv2.kmeans(np.repeat(data, np.minimum(counts[~ink], 4), 0), SHARED, None,
                                   (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 40, .5), 2, cv2.KMEANS_PP_CENTERS)
    centers = centers.round().astype('uint8')
    table = np.concatenate([centers, np.uint8([sh.OUTLINE])])

    def paint(im, change=None):
        a = np.asarray(im).copy()
        on = a[..., 3] > 0
        rgb = a[on][:, :3].astype(int)
        near = ((rgb[:, None] - table[None].astype(int)) ** 2).sum(2).argmin(1)
        a[on, :3] = (table if change is None else change)[near]
        a[~on] = 0
        return Image.fromarray(a, 'RGBA')

    second = np.uint8([other(tuple(int(v) for v in c)) for c in table])
    cols = 8
    cell = [max(poses[k][0].size[i] for k in used) + 1 for i in (0, 1)]
    size = (cell[0] * cols, cell[1] * -(-len(used) // cols))
    one, two, rects = Image.new('RGBA', size), Image.new('RGBA', size), {}
    for i, key in enumerate(used):
        im, ax, ay = poses[key]
        x, y = cell[0] * (i % cols), cell[1] * (i // cols)
        one.paste(paint(im), (x, y))
        two.paste(paint(im, second), (x, y))
        rects[key] = {'x': x, 'y': y, 'w': im.width, 'h': im.height, 'anchor': {'x': int(ax), 'y': int(ay)}, 'source': key}
    frames, clips = [], {}
    for state, row in SLOTS[name].items():
        at = len(frames)
        frames += [rects[k] for k in row.split()]
        if state in TICKS:
            clips[state] = {
                'frames': list(range(at, len(frames))), 'ticks': TICKS[state], 'artMs': [round(t * 1000 / 60) for t in TICKS[state]],
                'loop': state in LOOPS, 'art': ART_NAMES.get(state, state), 'artLabel': state,
            }
    out = ART / name
    out.mkdir(exist_ok=True)
    one.save(out / 'duel.png', optimize=True)
    two.save(out / 'duel_p2.png', optimize=True)
    (out / 'duel.json').write_text(json.dumps({
        'version': 1, 'character': character, 'folder': name, 'name': title, 'image': 'duel.png', 'facing': 'right', 'scale': 4,
        'cell': [502, 304], 'footY': 298, 'anchorX': 251, 'frames': frames, 'clips': clips, 'p2Image': 'duel_p2.png',
    }, ensure_ascii=False, separators=(',', ':')) + '\n')
    for state, row in SLOTS[name].items():
        print(state, clips.get(state, {}).get('frames', f'{len(frames) - len(row.split())}~'), row)
    idle = (np.asarray(poses['I0'][0])[..., 3] > 0).sum()
    print('몸 넓이', {k: round(float((np.asarray(poses[k][0])[..., 3] > 0).sum() / idle), 2) for k in used})
    print('서 있는 키', poses['I0'][0].height, '앞끝', poses['I0'][0].width - poses['I0'][1], '그림 크기', size)


if __name__ == '__main__':
    build(sys.argv[1])
