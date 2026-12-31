"""경기장 고르기 카드에 쓰는 미니 사진을 만든다. 실제 배경 층을 겹쳐 줄인다.

python3 scripts/build-stage-thumbs.py  →  dev-art/ui/stage_thumbs.png (56×34 × 경기장 수, 데이터 순서)
"""
import json
from pathlib import Path

from PIL import Image

W, H = 56, 34
root = Path(__file__).resolve().parent.parent
stages = json.loads((root / 'src/data/stages.json').read_text())['stages']
strip = Image.new('RGB', (W * len(stages), H))
for i, stage in enumerate(stages):
    folder = root / 'dev-art/stages' / stage.get('art', stage['id'])
    raw = json.loads((folder / 'layers.json').read_text())
    scene = Image.new('RGBA', tuple(raw['native']))
    for name in ('far', 'mid', 'ground'):
        ref = raw['layers'].get(name)
        if not ref:
            continue
        file, pad = (ref, 0) if isinstance(ref, str) else (ref['file'], ref.get('pad', 0))
        scene.alpha_composite(Image.open(folder / file).convert('RGBA').crop((pad, 0, pad + 640, 360)))
    if stage.get('snow'):
        scene.alpha_composite(Image.new('RGBA', scene.size, (70, 110, 170, 61)))
        for n in range(40):
            x, y = n * 97 % 632, n * 53 % 300 + 20
            scene.paste((246, 250, 255, 255), (x, y, x + 9, y + 9))
    # 땅이 조금 보이는 가운데를 카드 비율로 잘라 줄인다.
    crop = scene.convert('RGB').crop((60, 20, 580, 336)).resize((W, H), Image.Resampling.BOX)
    strip.paste(crop.quantize(20, dither=Image.Dither.NONE).convert('RGB'), (i * W, 0))
strip.save(root / 'dev-art/ui/stage_thumbs.png', optimize=True)
