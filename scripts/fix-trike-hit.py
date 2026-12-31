"""트리케라톱스가 맞는 그림 두 장(38·39)의 어두운 얼룩을 다른 그림과 같은 몸 색으로 맞춘다.

두 장만 몸통이 그늘색 점으로 덮여 있어 맞을 때마다 몸이 까매 보였다. 몸통·머리·앞쪽 다리의
그늘색을 몸 색으로 바꾸고, 뒤쪽 다리와 넓적다리 뒤의 그늘은 남긴다. 다시 돌려도 결과가 같다.
"""
import json
from PIL import Image

ROOT = 'dev-art/species/trike/'
# (그늘색, 몸 색), (두 장만 다른 윤곽선 색, 다른 그림의 윤곽선 색)
SWAPS = {
    'duel.png': {(131, 82, 28): (178, 147, 94), (38, 13, 33): (2, 1, 34)},
    'duel_p2.png': {(72, 142, 144): (95, 178, 191), (38, 13, 33): (2, 1, 34)},
}
# 그늘을 남길 곳: (왼쪽, 오른쪽, 바닥에서 위로 몇 칸까지)
SHADE = {38: [(36, 44, 30), (58, 79, 21), (101, 122, 29)], 39: [(36, 44, 30), (54, 77, 21), (98, 122, 29)]}

frames = json.load(open(ROOT + 'duel.json'))['frames']
for name, swap in SWAPS.items():
    sheet = Image.open(ROOT + name).convert('RGBA')
    outline = (38, 13, 33)
    for index, shade in SHADE.items():
        f = frames[index]
        for y in range(f['h']):
            for x in range(f['w']):
                at = (f['x'] + x, f['y'] + y)
                *rgb, alpha = sheet.getpixel(at)
                to = swap.get(tuple(rgb))
                if not alpha or not to:
                    continue
                if tuple(rgb) != outline and any(l <= x < r and f['h'] - y <= up for l, r, up in shade):
                    continue
                sheet.putpixel(at, (*to, alpha))
    sheet.save(ROOT + name, optimize=True)
