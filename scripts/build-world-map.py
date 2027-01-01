"""공룡 도감의 세계 지도를 도트로 굽는다.

  npm pack world-atlas@2 && tar xzf world-atlas-*.tgz
  python3 scripts/build-world-map.py package/land-50m.json

바탕 자료는 Natural Earth(퍼블릭 도메인). 우리나라가 가운데쯤 오게 대서양에서 자른다.
결과: src/data/worldMap.ts (줄마다 [시작, 길이]를 36진수 두 자리씩 이어 적은 글)
"""
import json
import sys
from PIL import Image, ImageDraw

WEST, TOP, BOTTOM, WIDTH, FINE = -30, 76, -56, 310, 6
SCALE = WIDTH / 360
HEIGHT = round((TOP - BOTTOM) * SCALE)

topo = json.load(open(sys.argv[1]))
sx, sy = topo['transform']['scale']
tx, ty = topo['transform']['translate']
arcs = []
for arc in topo['arcs']:
    x = y = 0
    points = []
    for dx, dy in arc:
        x += dx
        y += dy
        points.append((x * sx + tx, y * sy + ty))
    arcs.append(points)


def ring(ids):
    out = []
    for i in ids:
        points = arcs[i] if i >= 0 else arcs[~i][::-1]
        out += points[1:] if out else points
    # 날짜 변경선을 건너는 땅은 경도를 이어 준다(안 그러면 지도를 가로지르는 띠가 생긴다).
    joined = [out[0]]
    for lon, lat in out[1:]:
        lon += 360 * round((joined[-1][0] - lon) / 360)
        joined.append((lon, lat))
    return joined


image = Image.new('L', (WIDTH * FINE, HEIGHT * FINE), 0)
draw = ImageDraw.Draw(image)
polygons = [p for g in topo['objects']['land']['geometries'] for p in (g['arcs'] if g['type'] == 'MultiPolygon' else [g['arcs']])]
for shift in (-360, 0, 360):
    for polygon in polygons:
        for n, ids in enumerate(polygon):
            draw.polygon([((lon + shift - WEST) * SCALE * FINE, (TOP - lat) * SCALE * FINE) for lon, lat in ring(ids)], fill=0 if n else 255)
small = image.resize((WIDTH, HEIGHT), Image.BOX)

digits = '0123456789abcdefghijklmnopqrstuvwxyz'
two = lambda n: digits[n // 36] + digits[n % 36]
rows = []
for y in range(HEIGHT):
    row, start = '', None
    for x in range(WIDTH + 1):
        land = x < WIDTH and small.getpixel((x, y)) >= 110
        if land and start is None:
            start = x
        if not land and start is not None:
            row += two(start) + two(x - start)
            start = None
    rows.append(row)

with open('src/data/worldMap.ts', 'w') as out:
    out.write('/** 도감의 세계 지도. scripts/build-world-map.py가 만든다(바탕: Natural Earth, 퍼블릭 도메인). */\n')
    out.write(f'export const WORLD = {{ width: {WIDTH}, height: {HEIGHT}, west: {WEST}, top: {TOP}, scale: {WIDTH} / 360 }} as const;\n\n')
    out.write('/** 줄마다 땅의 [시작, 길이]를 36진수 두 자리씩 이어 적었다. */\n')
    out.write('const ROWS = [\n' + ''.join(f"  '{r}',\n" for r in rows) + '];\n\n')
    out.write('''/** 줄마다 땅이 놓인 [시작, 길이]. */
export const WORLD_LAND: readonly (readonly (readonly [number, number])[])[] = ROWS.map((row) => (
  (row.match(/.{4}/g) ?? []).map((run) => [parseInt(run.slice(0, 2), 36), parseInt(run.slice(2), 36)] as const)
));

/** 경도·위도를 지도 안의 도트 자리로. */
export function worldSpot(lon: number, lat: number): { x: number; y: number } {
  return { x: Math.round(((lon - WORLD.west + 360) % 360) * WORLD.scale), y: Math.round((WORLD.top - lat) * WORLD.scale) };
}
''')
print(WIDTH, HEIGHT, sum(map(len, rows)))
