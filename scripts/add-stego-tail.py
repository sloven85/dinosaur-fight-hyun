"""스테고가 몸을 돌려 꼬리를 앞으로 휘두르는 그림을 만든다. python scripts/add-stego-tail.py (Pillow)

원본은 앞을 본 채 꼬리가 배를 가로질러 턱 앞에 손처럼 붙어 있었다. 꼬리를 뒤로 뻗은 멀쩡한 그림을 좌우로 뒤집어 쓴다.
even-out-sizes.py를 돌린 뒤에 한 번 실행한다.
"""
import json
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent / 'dev-art/species/stego'
# 바꿀 그림: (뒤집을 그림, 꼬리 끝이 닿을 x)
TURN = {17: (55, 74), 18: (17, 86), 19: (15, 86), 56: (52, 86), 57: (59, 86), 64: (60, 86), 65: (67, 86)}


def main():
    path = ROOT / 'duel.json'
    data = json.loads(path.read_text(encoding='utf8'))
    if data.get('tailTurned'):
        print('이미 바꿨습니다.')
        return
    frames = data['frames']
    old = [dict(f) for f in frames]
    sheets = {n: Image.open(ROOT / n).convert('RGBA') for n in ('duel.png', 'duel_p2.png')}
    width, top = sheets['duel.png'].size
    x, y, row, spots = 0, top + 1, 0, {}
    for i, (src, reach) in TURN.items():
        f = old[src]
        if x + f['w'] > width:
            x, y, row = 0, y + row + 1, 0
        spots[i] = (x, y)
        frames[i] = {**f, 'x': x, 'y': y, 'anchor': {'x': f['w'] - 1 - reach, 'y': f['anchor']['y']}, 'source': f"{f['source']}#turned"}
        x, row = x + f['w'] + 1, max(row, f['h'])
    for name, sheet in sheets.items():
        out = Image.new('RGBA', (width, y + row), (0, 0, 0, 0))
        out.paste(sheet, (0, 0))
        for i, (src, _) in TURN.items():
            f = old[src]
            cell = sheet.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
            out.paste(cell.transpose(Image.Transpose.FLIP_LEFT_RIGHT), spots[i])
        out.save(ROOT / name, optimize=True)
    data['tailTurned'] = True
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf8')


main()
