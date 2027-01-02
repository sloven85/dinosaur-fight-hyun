"""기준 그림(흰 바탕의 큰 그림)을 게임 도트 크기로 줄인다.

    python3 expansion/shrink.py expansion/para/base.webp 172 para.png

Pillow와 numpy가 필요하다. 숫자는 줄인 뒤의 가로 칸 수이고, 공룡별 값은 README.md에 있다.
"""
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

COLORS = 96
OUTLINE = (16, 12, 20)
KEY = (255, 0, 255)


def holes(im, smallest=200):
    """다리 사이처럼 몸에 둘러싸인 흰 바탕. 눈의 흰 점처럼 작은 것은 남긴다."""
    white = Image.fromarray(((np.asarray(im.convert('RGB')) >= 245).all(2) * 255).astype('uint8'))
    found = np.zeros((im.height, im.width), bool)
    while (spot := np.argwhere(np.asarray(white) == 255)).size:
        ImageDraw.floodfill(white, (int(spot[0][1]), int(spot[0][0])), 128)
        part = np.asarray(white) == 128
        if part.sum() >= smallest:
            found |= part
        white = Image.fromarray(np.where(part, 0, np.asarray(white)).astype('uint8'))
    return found


def cut(path):
    """흰 바탕을 지우고 몸에 딱 맞게 자른다."""
    src = Image.open(path).convert('RGB')
    im = Image.new('RGB', (src.width + 2, src.height + 2), 'white')
    im.paste(src, (1, 1))
    ImageDraw.floodfill(im, (0, 0), KEY, thresh=70)
    body = (np.asarray(im) != KEY).any(2) & ~holes(im)
    alpha = Image.fromarray((body * 255).astype('uint8')).filter(ImageFilter.MedianFilter(5))
    im.putalpha(alpha)
    return im.crop(alpha.getbbox())


def palette(px, n):
    """면적이 작은 색(눈, 볏 줄무늬)도 남도록 서로 먼 색부터 고른 뒤 평균으로 다듬는다."""
    rng = np.random.RandomState(1)
    picks = [px[0]]
    far = ((px - px[0]) ** 2).sum(1)
    for i in range(n - 1):
        j = far.argmax() if i % 2 else rng.choice(len(px), p=far / far.sum())
        picks.append(px[j])
        far = np.minimum(far, ((px - px[j]) ** 2).sum(1))
    picks = np.array(picks)
    for _ in range(12):
        near = ((px[:, None] - picks[None]) ** 2).sum(2).argmin(1)
        picks = np.array([px[near == i].mean(0) if (near == i).any() else picks[i] for i in range(n)])
    return picks[((px[:, None] - picks[None]) ** 2).sum(2).argmin(1)]


def shrink(im, width, sharp=0.55):
    height = round(im.height * width / im.width)
    a = np.asarray(im).astype('float32')
    a = np.dstack([a[..., :3] * a[..., 3:] / 255, a[..., 3]])

    def scale(how):
        return np.dstack([np.asarray(Image.fromarray(a[..., i], 'F').resize((width, height), how)) for i in range(4)])

    soft = scale(Image.BOX)
    mix = (1 - sharp) * soft + sharp * scale(Image.LANCZOS)
    rgb = (mix[..., :3] / np.maximum(mix[..., 3:] / 255, 1e-2)).clip(0, 255)
    solid = soft[..., 3] > 127
    pad = np.pad(solid, 1)
    inner = solid & pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:]
    out = np.zeros((height, width, 4), 'uint8')
    out[inner, :3] = palette(rgb[inner], COLORS).round()
    out[solid & ~inner, :3] = OUTLINE
    out[solid, 3] = 255
    return Image.fromarray(out, 'RGBA')


if __name__ == '__main__':
    shrink(cut(sys.argv[1]), int(sys.argv[2])).save(sys.argv[3])
