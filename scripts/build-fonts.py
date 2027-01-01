#!/usr/bin/env python3
"""게임이 실제로 쓰는 글자만 뽑아 public/fonts 의 글꼴을 만든다.

사용법: python -I scripts/build-fonts.py <black-han-sans 패키지 폴더> <do-hyeon 패키지 폴더> <dela-gothic-one 패키지 폴더> <rocknroll-one 패키지 폴더> <noto-sans-sc 패키지 폴더> <noto-sans-tc 패키지 폴더>
원본: npm @fontsource/black-han-sans, @fontsource/do-hyeon, @fontsource/dela-gothic-one, @fontsource/rocknroll-one, @fontsource/noto-sans-sc, @fontsource/noto-sans-tc (모두 SIL OFL 1.1). fonttools, brotli 필요.
"""
import glob, os, sys, tempfile, unicodedata
from fontTools import merge, subset
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
used = {ord(c) for ext in ('ts', 'json') for p in glob.glob(f'{ROOT}/src/**/*.{ext}', recursive=True)
        for c in open(p, encoding='utf8').read() if ord(c) >= 32}
# 이름과 방 이름에 쓸 수 있게 서유럽 글자는 모두 넣는다.
used |= set(range(0xC0, 0x100))
# 가나와 일본어 문장 부호는 따로 만드는 두 글꼴이 맡는다. 한자는 쓰지 않는다.
KANA = {*range(0x3041, 0x3095), *range(0x30A1, 0x30FD), *map(ord, '。、「」！？（）～')}
used -= KANA
# 한자도 중국어 글꼴이 맡는다. 간체와 번체는 같은 글자도 모양이 달라 따로 만든다.
HAN_MARKS = set(map(ord, '，。、！？：；（）「」“”…'))
used -= {*range(0x4E00, 0xA000), *map(ord, '，：；“”')}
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
        elif char in 'œß':
            base = 'o' if char == 'œ' else 'n'
            stem = font['glyf'][cmap[ord('l')]]
            thick = stem.xMax - stem.xMin
            if char == 'œ':  # o와 e를 세로획 하나만큼 겹친다.
                o, e = font['glyf'][cmap[ord('o')]], font['glyf'][cmap[ord('e')]]
                shift = o.xMax - thick * .9 - e.xMin
                shapes[cmap[ord('o')]].draw(pen)
                shapes[cmap[ord('e')]].draw(TransformPen(pen, (1, 0, 0, 1, shift, 0)))
                wide = font['hmtx'][cmap[ord('e')]][0] + shift
            else:  # 왼쪽 기둥에서 시작해 배 두 개를 한 획으로 잇는다.
                n = font['glyf'][cmap[ord('n')]]
                w, h, c = n.xMax - n.xMin, stem.yMax, thick * .5
                # 굵은 글꼴에서도 속이 메워지지 않게 오른쪽 획과 가로획은 폭·높이에 맞춰 줄인다.
                t, r, b = min(thick, w * .36), min(thick, w * .33), min(thick * .8, h * .17)
                gap, mid, x1 = t + w * .08, h * .44, w * .95
                line = [(0, 0), (0, h - c), (c, h), (x1 - c, h), (x1, h - c), (x1, h * .64), (w * .86, h * .55),
                        (w, mid), (w, c), (w - c, 0), (gap, 0), (gap, b), (w - r - 20, b), (w - r, b + 20),
                        (w - r, mid - 20), (w - r - 20, mid), (gap, mid), (gap, mid + b), (x1 - r - 20, mid + b),
                        (x1 - r, mid + b + 20), (x1 - r, h - b - 20), (x1 - r - 20, h - b), (t + 20, h - b), (t, h - b - 20), (t, 0)]
                spots = [(round(x + n.xMin), round(y)) for x, y in line]
                pen.moveTo(spots[0])
                for spot in spots[1:]:
                    pen.lineTo(spot)
                pen.closePath()
                wide = font['hmtx'][cmap[ord('n')]][0]
        else:
            continue
        name = f'uni{code:04X}'
        font.setGlyphOrder([*font.getGlyphOrder(), name])
        font['glyf'][name] = pen.glyph()
        font['glyf'][name].recalcBounds(font['glyf'])
        font['hmtx'][name] = (round(wide) if char in 'œß' else font['hmtx'][cmap[ord(base)]][0], font['glyf'][name].xMin)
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

# 가나는 한글보다 글자 수가 많이 들어 폭을 조금 좁히고, 문장 부호의 빈자리를 줄인다.
GAP = .09


def han(label, *names):  # label: 설정 화면에 나오는 언어 이름
    words = ''.join(open(f'{ROOT}/src/i18n/{name}.ts', encoding='utf8').read() for name in names)
    return HAN_MARKS | {ord(c) for c in words + label if 0x4E00 <= ord(c) < 0xA000}


SIMPLE, FULL = han('简体中文', 'zh', 'storyZh'), han('繁體中文', 'tw', 'storyTw')
for folder, weight, name, want, narrow in (
    (sys.argv[3], 400, 'DelaGothicOne', KANA, .9), (sys.argv[4], 400, 'RocknRollOne', KANA, .9),
    (sys.argv[5], 900, 'NotoSansSC-Black', SIMPLE, 1), (sys.argv[5], 700, 'NotoSansSC-Bold', SIMPLE, 1),
    (sys.argv[6], 900, 'NotoSansTC-Black', FULL, 1), (sys.argv[6], 700, 'NotoSansTC-Bold', FULL, 1),
):
    left, font, glyphs = set(want), None, {}
    for path in sorted(glob.glob(f'{folder}/files/*-{weight}-normal*.woff2')):
        if not left:
            break
        part = TTFont(path)
        cmap, shapes, em = part.getBestCmap(), part.getGlyphSet(), part['head'].unitsPerEm
        for code in sorted(left & set(cmap)):
            ink = DecomposingRecordingPen(shapes)
            shapes[cmap[code]].draw(ink)
            glyphs[code] = (ink, part['hmtx'][cmap[code]][0])
            font = font or part
        left -= set(glyphs)
    assert not left, f'{name}: {"".join(map(chr, left))}'
    order, table, widths = ['.notdef'], {'.notdef': TTGlyphPen(None).glyph()}, {'.notdef': (em // 2, 0)}
    for code, (ink, wide) in sorted(glyphs.items()):
        def draw(shift):
            pen = TTGlyphPen(None)
            ink.replay(TransformPen(pen, (narrow, 0, 0, 1, shift, 0)))
            glyph = pen.glyph(round)
            glyph.recalcBounds(None)
            return glyph
        glyph, width = draw(0), wide * narrow
        if chr(code) in '。、「」！？（），：；“”':
            glyph = draw(em * GAP - glyph.xMin)
            width = glyph.xMax + em * GAP * (2.5 if chr(code) in '。、，' else 2.5 if want in (SIMPLE, FULL) and chr(code) in '！？：' else 1)
        key = f'uni{code:04X}'
        order.append(key)
        table[key], widths[key] = glyph, (round(width), glyph.xMin)
    build = FontBuilder(em, isTTF=True)
    build.setupGlyphOrder(order)
    build.setupCharacterMap({code: f'uni{code:04X}' for code in glyphs})
    build.setupGlyf(table)
    build.setupHorizontalMetrics(widths)
    build.setupHorizontalHeader(ascent=font['hhea'].ascent, descent=font['hhea'].descent)
    build.setupNameTable({'familyName': name, 'styleName': 'Regular', 'licenseDescription': f'SIL Open Font License 1.1 (LICENSE-{name.split("-")[0]}.txt)'})
    build.setupOS2(sTypoAscender=font['hhea'].ascent, sTypoDescender=font['hhea'].descent, usWinAscent=font['OS/2'].usWinAscent, usWinDescent=font['OS/2'].usWinDescent)
    build.setupPost()
    build.font.flavor = 'woff2'
    out = f'{ROOT}/public/fonts/{name}.woff2'
    build.save(out)
    print(name, len(glyphs), os.path.getsize(out))
