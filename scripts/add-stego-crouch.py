"""스테고의 앉은 그림(68번)을 만든다. bake-duel-size.py로 다시 구웠다면 그 뒤에 한 번 실행한다.

착지 그림(13번)에서 다리 가운데 몇 줄을 덜어 몸을 낮춘다. 나머지 11종은 있는 그림을 쓴다.
"""
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'dev-art' / 'species' / 'stego'
SOURCE, INDEX = 13, 68
# 발바닥에서 KEEP줄은 발로 남기고, 그 위 CUT줄을 덜어낸다.
KEEP, CUT = 7, 10


def main():
    path = ROOT / 'duel.json'
    text = path.read_text()
    data = json.loads(text)
    if len(data['frames']) > INDEX:
        return
    f = data['frames'][SOURCE]
    x, y, w, h = f['x'], f['y'], f['w'], f['h']
    top = None
    for name in ('duel.png', 'duel_p2.png'):
        sheet = Image.open(ROOT / name)
        top = sheet.height
        out = Image.new('RGBA', (sheet.width, top + h - CUT))
        out.paste(sheet, (0, 0))
        out.paste(sheet.crop((x, y, x + w, y + h - KEEP - CUT)), (0, top))
        out.paste(sheet.crop((x, y + h - KEEP, x + w, y + h)), (0, top + h - KEEP - CUT))
        out.save(ROOT / name, optimize=True)
    data['frames'].append({'x': 0, 'y': top, 'w': w, 'h': h - CUT,
                           'anchor': {'x': f['anchor']['x'], 'y': h - CUT}, 'source': 'crouch.png'})
    seps = None if '": ' in text else (',', ':')
    indent = 2 if '\n  ' in text else None
    path.write_text(json.dumps(data, ensure_ascii=False, indent=indent, separators=seps) + ('\n' if text.endswith('\n') else ''))


main()
