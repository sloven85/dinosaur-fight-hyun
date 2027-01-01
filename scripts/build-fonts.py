#!/usr/bin/env python3
"""게임이 실제로 쓰는 글자만 뽑아 public/fonts 의 두 글꼴을 만든다.

사용법: python -I scripts/build-fonts.py <black-han-sans 패키지 폴더> <do-hyeon 패키지 폴더>
원본: npm @fontsource/black-han-sans, @fontsource/do-hyeon (둘 다 SIL OFL 1.1). fonttools, brotli 필요.
"""
import glob, os, sys, tempfile, unicodedata
from fontTools import merge, subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
used = {ord(c) for ext in ('ts', 'json') for p in glob.glob(f'{ROOT}/src/**/*.{ext}', recursive=True)
        for c in open(p, encoding='utf8').read() if ord(c) >= 32}
# 이름과 방 이름에 쓸 수 있게 서유럽 글자는 모두 넣는다.
used |= set(range(0xC0, 0x100))
# 점·물결의 모양. 가로는 가운데에서, 세로는 아래에서 잰 값이고 단위는 표시 높이다.
MARKS = {
    '\u0301': [[(-.55, 0), (-.1, 1), (.75, 1), (.15, 0)]],
    '\u0300': [[(.55, 0), (.1, 1), (-.75, 1), (-.15, 0)]],
    '\u0302': [[(-1, 0), (-.35, 1), (.35, 1), (1, 0), (.4, 0), (0, .5), (-.4, 0)]],
    '\u0303': [[(-1, 0), (-1, .55), (-.45, 1), (.4, .55), (1, 1), (1, .45), (.45, 0), (-.4, .45)]],
    '\u0327': [[(-.3, .1), (.3, .1), (.3, -.3), (.6, -.5), (.6, -.95), (.2, -1.2), (-.5, -1.2), (-.5, -.85), (.05, -.85), (.05, -.6), (-.3, -.5)]],
    '\u0308': [[(-.95, 0), (-.95, .85), (-.15, .85), (-.15, 0)], [(.15, 0), (.15, .85), (.95, .85), (.95, 0)]],
}


def add_letters(font, want):
    """원본에 없는 á ñ ü ¿ ¡ 같은 글자를, 있는 글자에 점·물결을 얹거나 뒤집어 만든다."""
    cmap, shapes, em = font.getBestCmap(), font.getGlyphSet(), font['head'].unitsPerEm
    low = font['glyf'][cmap[ord('a')]].yMax
    for code in sorted(want - set(cmap)):
        char, pen = chr(code), TTGlyphPen(None)
        base, mark = (unicodedata.normalize('NFD', char) + ' ')[:2]
        if char in '¿¡':
            base = '?' if char == '¿' else '!'
            box = font['glyf'][cmap[ord(base)]]
            shapes[cmap[ord(base)]].draw(TransformPen(pen, (-1, 0, 0, -1, box.xMin + box.xMax, low + box.yMin)))
        elif mark in MARKS and ord(base) in cmap:
            ink = DecomposingRecordingPen(shapes)
            shapes[cmap[ord(base)]].draw(ink)
            parts, part = [], []
            for step in ink.value:
                part.append(step)
                if step[0] == 'closePath':
                    parts.append(part)
                    part = []
            floor = lambda p: min(y for _, points in p for _, y in points)
            # i의 점은 떼고 그 자리에 표시를 얹는다.
            if base in 'ij':
                parts.remove(max(parts, key=floor))
            points = [xy for p in parts for _, at in p for xy in at]
            middle = (min(x for x, _ in points) + max(x for x, _ in points)) / 2
            top, size = max(y for _, y in points) + em * .035, em * .17
            # 세디유(ç)만 글자 아래에 붙는다.
            if mark == '\u0327':
                top = min(y for _, y in points)
            for p in parts:
                for name, at in p:
                    getattr(pen, name)(*at)
            for shape in MARKS[mark]:
                spots = [(round(middle + x * size), round(top + y * size)) for x, y in shape]
                pen.moveTo(spots[0])
                for spot in spots[1:]:
                    pen.lineTo(spot)
                pen.closePath()
        else:
            continue
        name = f'uni{code:04X}'
        font.setGlyphOrder([*font.getGlyphOrder(), name])
        font['glyf'][name] = pen.glyph()
        font['glyf'][name].recalcBounds(font['glyf'])
        font['hmtx'][name] = (font['hmtx'][cmap[ord(base)]][0], font['glyf'][name].xMin)
        for table in font['cmap'].tables:
            if table.isUnicode():
                table.cmap[code] = name


for folder, slug, name in ((sys.argv[1], 'black-han-sans', 'BlackHanSans'), (sys.argv[2], 'do-hyeon', 'DoHyeon')):
    parts = []
    with tempfile.TemporaryDirectory() as tmp:
        for part in ('latin', 'korean'):
            font = TTFont(f'{folder}/files/{slug}-{part}-400-normal.woff2')
            font.flavor = None
            if part == 'latin':
                add_letters(font, used)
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
