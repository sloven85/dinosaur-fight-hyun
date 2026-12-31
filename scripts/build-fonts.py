#!/usr/bin/env python3
"""게임이 실제로 쓰는 글자만 뽑아 public/fonts 의 두 글꼴을 만든다.

사용법: python -I scripts/build-fonts.py <black-han-sans 패키지 폴더> <do-hyeon 패키지 폴더>
원본: npm @fontsource/black-han-sans, @fontsource/do-hyeon (둘 다 SIL OFL 1.1). fonttools, brotli 필요.
"""
import glob, os, sys, tempfile
from fontTools import merge, subset
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
used = {ord(c) for ext in ('ts', 'json') for p in glob.glob(f'{ROOT}/src/**/*.{ext}', recursive=True)
        for c in open(p, encoding='utf8').read() if ord(c) >= 32}
for folder, slug, name in ((sys.argv[1], 'black-han-sans', 'BlackHanSans'), (sys.argv[2], 'do-hyeon', 'DoHyeon')):
    parts = []
    with tempfile.TemporaryDirectory() as tmp:
        for part in ('latin', 'korean'):
            font = TTFont(f'{folder}/files/{slug}-{part}-400-normal.woff2')
            font.flavor = None
            taken = set().union(*(set(TTFont(p).getBestCmap()) for p in parts)) if parts else set()
            cut = subset.Subsetter(subset.Options(layout_features=[], name_IDs=['*'], notdef_outline=True))
            cut.populate(unicodes=used & set(font.getBestCmap()) - taken)
            cut.subset(font)
            parts.append(f'{tmp}/{part}.ttf')
            font.save(parts[-1])
        out = merge.Merger().merge(parts)
        out.flavor = 'woff2'
        out.save(f'{ROOT}/public/fonts/{name}.woff2')
        have = set(out.getBestCmap())
        print(name, len(have), os.path.getsize(f'{ROOT}/public/fonts/{name}.woff2'),
              'missing:', ''.join(chr(c) for c in sorted(used - have)))
