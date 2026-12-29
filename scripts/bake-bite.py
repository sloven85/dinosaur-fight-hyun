"""Bake the project's v2 bite art into complete grounded poses. Run from repository root (Pillow)."""
from functools import cache
from pathlib import Path
from PIL import Image

root = Path('dev-art/species/trex')
source = Image.open('dev-art/tyrannosaurus/trex_pixel_sheet_v2.png').convert('RGBA')
base, alternate = [Image.open(root / name).convert('RGBA') for name in ('sheet.png', 'sheet_p2.png')]
palette = dict(zip(base.getdata(), alternate.getdata()))

@cache
def ink(pixel):
    r, g, b, a = pixel
    if not a or (r, g, b) == (71, 9, 75):
        return pixel
    return min(palette, key=lambda c: sum((c[i] - pixel[i]) ** 2 for i in range(4)))

# Whole-body lean in art pixels. Keep the supporting legs fixed, angle the
# chest down for low opponents and up for the lift. Never transform in game.
sheet = Image.new('RGBA', (208 * 7, 160 * 8 * 2))
for pose in range(7):
    for x in range(208):
        for y in range(-16, 128):
            for row in range(8):
                drop = round((row * 8 - 16) * min(1, max(0, (x - 96) / 70)))
                # Below the chest the displacement fades to zero at the sole.
                sy = y - drop if y <= 70 + drop else 127 - round((127-y)*57/(57-drop))
                if not 0 <= sy < 128:
                    continue
                pixel = source.getpixel((208 * pose + x, 272 + sy))
                if not pixel[3]:
                    continue
                # Leave a window between the teeth: the target is visible through it.
                if pose == 3 and x >= 170 and 47 <= sy <= 53 and pixel[:3] == (71, 9, 75):
                    continue
                color = ink(pixel)
                for player, value in enumerate((color, palette.get(color, color))):
                    sheet.putpixel((208 * pose + x, (player * 8 + row) * 160 + y + 16), value)
# Match the idle build without changing gape. All biting poses share the same
# enlargement around the supporting foot. Wind-up already matches idle.
for row in range(16):
    for pose in range(1, 7):
        x, y = pose * 208, row * 160
        tile = sheet.crop((x, y, x+208, y+160))
        tile = tile.resize((220, 169), Image.Resampling.NEAREST).crop((6, 8, 214, 168))
        sheet.paste(tile, (x, y))
sheet.save(root / 'bite.png', optimize=True)
