"""딜로포가 앞발을 뻗는 그림(56·57번)의 팔과 손을 평소 크기로 줄인다. python scripts/shorten-dilo-arms.py (Pillow)

even-out-sizes.py를 돌린 뒤에 한 번 실행한다.
"""
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'dev-art/species/dilo'
SCALE = 0.68
# 그림 번호: (어깨, 팔이 시작되는 x, y). 턱 아래, 어깨 앞쪽만 다시 그린다.
ARMS = {56: ((76, 25), 78, 25), 57: ((77, 25), 79, 25)}
BOTTOM = 46


def shorten(sheet, frame, shoulder, left, top):
    cell = sheet.crop((frame['x'], frame['y'], frame['x'] + frame['w'], frame['y'] + frame['h']))
    out, (sx, sy) = cell.copy(), shoulder
    clear = (0, 0, 0, 0)
    ink = min((c for _, c in cell.getcolors(1 << 16) if c[3] > 200), key=lambda c: sum(c[:3]))
    for y in range(top, BOTTOM):
        for x in range(left, frame['w']):
            u, v = round(sx + (x - sx) / SCALE), round(sy + (y - sy) / SCALE)
            inside = u < frame['w'] and v < BOTTOM
            out.putpixel((x, y), cell.getpixel((u, v)) if inside else clear)
    # 줄이면서 끊긴 외곽선을 잇는다.
    look = out.copy()
    solid = lambda p: look.getpixel(p)[3] > 40
    for y in range(top, BOTTOM):
        for x in range(left - 2, frame['w']):
            if solid((x, y)):
                continue
            near = [(x + a, y + b) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1)) if 0 <= x + a < frame['w']]
            if any(solid(p) and sum(look.getpixel(p)[:3]) > 120 for p in near):
                out.putpixel((x, y), ink)
    sheet.paste(out, (frame['x'], frame['y']))


def main():
    path = ROOT / 'duel.json'
    data = json.loads(path.read_text(encoding='utf8'))
    if data.get('armsShortened'):
        print('이미 줄였습니다.')
        return
    for name in ('duel.png', 'duel_p2.png'):
        sheet = Image.open(ROOT / name).convert('RGBA')
        for i, (shoulder, left, top) in ARMS.items():
            shorten(sheet, data['frames'][i], shoulder, left, top)
        sheet.save(ROOT / name, optimize=True)
    data['armsShortened'] = True
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf8')


main()
