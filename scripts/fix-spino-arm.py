"""스피노의 늘어난 팔을 고친다. bake-duel-size.py로 다시 구웠다면 그 뒤에 한 번 실행한다.

- 스피노 18·19번: 고무처럼 늘어난 팔뚝을 덜어내고 손을 당겨 붙인다. 손끝이 주둥이를 넘지 않는다(1P·2P).
"""
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'dev-art' / 'species'
# 프레임: (손목 열, 당길 칸 수, 목 끝 열, 팔 윗줄 행, 고치기 전 너비)
ARMS = {18: (156, 48, 115, 42, 185), 19: (149, 36, 119, 42, 178)}
HAND_ROWS = (33, 62)


def save(path, text_before, data):
    indent = 2 if '\n  ' in text_before else None
    seps = None if indent or '": ' in text_before else (',', ':')
    path.write_text(json.dumps(data, ensure_ascii=False, indent=indent, separators=seps) + ('\n' if text_before.endswith('\n') else ''))


def main():
    path = ROOT / 'spino' / 'duel.json'
    text = path.read_text()
    data = json.loads(text)
    todo = {k: a for k, a in ARMS.items() if data['frames'][k]['w'] == a[4]}
    for name in ('duel.png', 'duel_p2.png'):
        sheet = Image.open(ROOT / 'spino' / name)
        for k, (wrist, cut, neck, arm, w) in todo.items():
            f = data['frames'][k]
            x, y = f['x'], f['y']
            top, end = HAND_ROWS
            hand = sheet.crop((x + wrist, y + top, x + w, y + end))
            # 턱(33행 위)과 목은 남기고 팔만 지운다.
            sheet.paste((0, 0, 0, 0), (x + neck, y + top, x + w, y + end))
            sheet.paste((0, 0, 0, 0), (x + wrist - cut, y + arm, x + w, y + end))
            sheet.paste(hand, (x + wrist - cut, y + top), hand)
        if todo:
            sheet.save(ROOT / 'spino' / name, optimize=True)
    for k in todo:
        # 손이 주둥이 뒤로 들어왔으니 남은 그림의 오른쪽 끝에 맞춘다.
        f = data['frames'][k]
        f['w'] = sheet.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])).getbbox()[2]
    if todo:
        save(path, text, data)


main()
