"""스피노의 늘어난 팔을 고친다. bake-duel-size.py로 다시 구웠다면 그 뒤에 한 번 실행한다.

- 스피노 18·19번: 고무처럼 늘어난 팔을 어깨부터 손목까지 고르게 줄여, 굵기는 원래대로 가늘어지게 둔다. 손끝이 주둥이를 넘지 않는다(1P·2P).
"""
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'dev-art' / 'species'
# 프레임: (팔을 줄이기 시작하는 열, 손목 혹이 시작되는 열, 손이 시작되는 열, 당길 칸 수, 목 끝 열, 팔 윗줄 행, 고치기 전 너비)
ARMS = {18: (98, 155, 163, 46, 115, 41, 185), 19: (103, 148, 155, 34, 119, 41, 178)}
HAND_ROWS = (33, 62)
ARM_END = 57


def save(path, text_before, data):
    indent = 2 if '\n  ' in text_before else None
    seps = None if indent or '": ' in text_before else (',', ':')
    path.write_text(json.dumps(data, ensure_ascii=False, indent=indent, separators=seps) + ('\n' if text_before.endswith('\n') else ''))


def main():
    path = ROOT / 'spino' / 'duel.json'
    text = path.read_text()
    data = json.loads(text)
    todo = {k: a for k, a in ARMS.items() if data['frames'][k]['w'] == a[-1]}
    for name in ('duel.png', 'duel_p2.png'):
        sheet = Image.open(ROOT / 'spino' / name)
        for k, (root, bump, wrist, cut, neck, arm, w) in todo.items():
            f = data['frames'][k]
            x, y = f['x'], f['y']
            top, end = HAND_ROWS
            hand = sheet.crop((x + wrist, y + top, x + w, y + end))
            size = wrist - cut - root
            columns = [root + i * (bump - root) // size for i in range(size)]
            forearm = [sheet.crop((x + c, y + arm, x + c + 1, y + ARM_END)) for c in columns]
            # 턱과 목은 남기고 팔만 지운다.
            sheet.paste((0, 0, 0, 0), (x + neck, y + top, x + w, y + end))
            sheet.paste((0, 0, 0, 0), (x + root, y + arm + 1, x + w, y + ARM_END))
            # 배 외곽선이 팔 밑으로 삐져나온 점.
            sheet.paste((0, 0, 0, 0), (x + root + 2, y + ARM_END - 1, x + w, y + ARM_END + 3))
            # 줄이면서 뭉친 얼룩을 살색 하나로 편다. 외곽선과 맨 아래 그늘 한 칸은 둔다.
            skin = sheet.getpixel((x + root - 4, y + arm + 5))
            for i, column in enumerate(forearm):
                inside = [r for r in range(column.height) if column.getpixel((0, r))[3] and column.getpixel((0, r))[1] > 55]
                for r in inside[:-1]:
                    column.putpixel((0, r), skin)
                sheet.paste(column, (x + root + i, y + arm), column)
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
