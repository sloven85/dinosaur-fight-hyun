"""진짜 크기 차례가 게임에서도 느껴지게 공룡 그림을 줄인다. python scripts/resize-species.py (Pillow, numpy)

- duel 시트를 고치는 다른 스크립트를 모두 돌린 뒤, 맨 마지막에 실행한다. 이미 줄인 공룡(shrink)은 건너뛰므로, 배율을 바꾸려면 줄이기 전 duel 시트를 git에서 되살린다.
- 점이 뭉개지지 않게 줄이기만 하고 키우지는 않는다.
- 프레임의 size에도 배율을 곱해 둔다. 때리는 끝점은 게임이 이 값으로 옮겨 쓴다.
- 끝나면 characters.json의 키와 src/combat/duel.ts의 FRONT·BODY_SCALE까지 같이 고친다.
"""
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image

SCALES = {'velo': 0.76, 'trike': 0.95, 'anky': 0.88, 'stego': 0.87, 'carno': 0.92, 'pachy': 0.88}
REPO = Path(__file__).resolve().parent.parent
ART = REPO / 'dev-art' / 'species'
SCALE = 4


def load_pick():
    source = Path(__file__).with_name('even-out-sizes.py').read_text()
    scope = {}
    exec(source[source.index('def pick('):source.index('def even(')], {'np': np}, scope)
    return scope['pick']


def shrink(root, scale, pick):
    data = json.loads((root / 'duel.json').read_text())
    if data.get('shrink'):
        return None
    sheets = [np.array(Image.open(root / data[k]).convert('RGBA')) for k in ('image', 'p2Image')]
    arts = []
    for f in data['frames']:
        art = [s[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']] for s in sheets]
        w, h, below = round(f['w'] * scale), round(f['h'] * scale), f['h'] - f['anchor']['y']
        take = pick(art[0], w, h).ravel()
        arts.append([a.reshape(-1, 4)[take].reshape(h, w, 4) for a in art])
        f.update(w=w, h=h, anchor={'x': round(f['anchor']['x'] * scale), 'y': h - round(below * scale)}, size=round(f.get('size', 1) * scale, 4))
    x = y = line = 0
    for f in data['frames']:
        if x + f['w'] > 1024:
            x, y, line = 0, y + line, 0
        f.update(x=x, y=y)
        x += f['w'] + 1
        line = max(line, f['h'] + 1)
    for player, key in enumerate(('image', 'p2Image')):
        sheet = np.zeros((y + line, 1024, 4), dtype=np.uint8)
        for f, art in zip(data['frames'], arts):
            sheet[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']] = art[player]
        Image.fromarray(sheet).save(root / data[key], optimize=True)
    data['shrink'] = scale
    (root / 'duel.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    idle = data['frames'][data['clips']['idle']['frames'][0]]
    return data['character'], idle['w'] - idle['anchor']['x']


def sub(text, pattern, value):
    text, n = re.subn(pattern, lambda m: m.group(1) + str(value), text, count=1, flags=re.S)
    assert n == 1, pattern
    return text


def main():
    pick = load_pick()
    people, duel = REPO / 'src/data/characters.json', REPO / 'src/combat/duel.ts'
    for folder, scale in SCALES.items():
        done = shrink(ART / folder, scale, pick)
        if not done:
            print(folder, '이미 줄였다')
            continue
        who, front = done
        manifest = json.loads((ART / folder / 'manifest.json').read_text())
        tall = max(manifest['frames'][i]['h'] for i in manifest['clips']['idle']['frames'])
        text = people.read_text()
        at = text.index(f'"id": "{who}"')
        text = text[:at] + sub(sub(text[at:], r'("displayHeight": )\d+', round(tall * scale) * SCALE), r'("artHeight": )\d+', round(tall * scale) * SCALE)
        people.write_text(text)
        code = sub(duel.read_text(), rf'(FRONT: .*?{who}: )\d+', front)
        code = re.sub(rf' {who}: 0\.\d+,', '', code)
        duel.write_text(code.replace('BODY_SCALE: Record<string, number> = {', f'BODY_SCALE: Record<string, number> = {{ {who}: {scale},', 1).replace(', };', ' };', 1))
        print(folder, scale, '키', round(tall * scale), '앞끝', front)


main()
