"""Offline: python scripts/bake-duel-size.py (Pillow, numpy, scipy).
Repack whole poses; original sheets remain the UI/portrait and calibration source.
"""
import json
from pathlib import Path
from PIL import Image
import numpy as np
from scipy.ndimage import distance_transform_edt


def body(image):
    mask = np.asarray(image)[:, :, 3] > 0
    depth = distance_transform_edt(np.pad(mask, 1))
    # Three linear gauges: ink mass, thick core (de-emphasise extended
    # extremities), inscribed diameter. No dependence on overall height.
    return np.array([mask.sum() ** .5, (depth ** 2).sum() ** .25, depth.max() * 2])


def crop(sheet, f):
    x, y, w, h = map(f.get, 'xywh')
    return sheet.crop((x, y, x + w, y + h))


def bake(root):
    m = json.loads((root / 'manifest.json').read_text())
    m.pop('grid', None)  # tightly packed instead of the source sheet's fixed slots
    images = [Image.open(root / m[k]).convert('RGBA') for k in ('image', 'p2Image')]
    slam = [Image.open(root / f'anky_heavy_slam_{p}p.png').convert('RGBA') for p in (1,2)] if root.name == 'anky' else []
    frames = m['frames']
    baseline = body(crop(images[0], frames[m['clips']['idle']['frames'][0]]))
    rows, metrics = [], []
    for state, clip in m['clips'].items():
        for i in clip['frames']:
            f = frames[i]
            art = [crop(img, f) for img in images]
            if slam and state == 'strong':
                x = 506 * clip['frames'].index(i)
                art = [img.crop((x, 0, x+502, 304)) for img in slam]
                l,t,r,b = art[0].getbbox()
                assert b == 298 and art[0].getchannel('A').tobytes() == art[1].getchannel('A').tobytes()
                art = [img.crop((l,t,r,b)) for img in art]
                f.update(w=r-l,h=b-t,anchor=dict(x=251-l,y=b-t))
            if state in ('light','strong','special') and root.name in ('pachy','velo'):
                # Select the same pixels in both palettes, retain highlights and alpha.
                pix = [np.array(a) for a in art]
                shades = [((186,163,132),.82)] if root.name=='pachy' else [((172,73,25),.87),((159,64,25),.89),((234,127,46),.96)]
                for rgb,k in shades:
                    mask = (np.asarray(art[0])[:,:,:3]==rgb).all(axis=2)
                    for data in pix:
                        data[mask,:3] = np.rint(data[mask,:3]*k)
                art = [Image.fromarray(data) for data in pix]
            ratio = body(art[0]) / baseline
            # Limit the influence of broad crests or limbs crossing the chest.
            mass, core, diameter = ratio
            factor = 1 / (.42 * mass + .38 * core + .20 * np.clip(diameter, mass * .9, mass * 1.1))
            if state == 'idle' or abs(factor - 1) < .022:
                factor = 1
            w, h = round(f['w'] * factor), round(f['h'] * factor)
            pair = [a.resize((w, h), Image.Resampling.NEAREST) for a in art]
            anchor = f['anchor']
            # A vertical long-necked toss would exceed the playfield after
            # restoring its build. Tip the entire airborne drawing, not its size.
            if root.name == 'brachio' and state == 'flail':
                angle = [-35, -30, -24, 0][clip['frames'].index(i)]
                pair = [a.rotate(angle, expand=True) for a in pair]
                pair = [a.crop(a.getbbox()) for a in pair]
                w, h = pair[0].size
                anchor['x'] = round(w / (2 * factor))
            # Support line is the bottom opaque row. Preserve intentional air gaps.
            gap = anchor['y'] - art[0].getbbox()[3]
            if state in ('light', 'strong', 'special') and gap <= 2:
                gap = 0
            # Strip only trailing transparent rows. The anchor retains air gaps.
            h = pair[0].getbbox()[3]
            pair = [a.crop((0, 0, w, h)) for a in pair]
            anchor['x'] = round(anchor['x'] * factor)
            anchor['y'] = pair[0].getbbox()[3] + gap
            f.update(w=w, h=h)
            rows.append((f, pair))
            metrics.append([ratio, body(pair[0]) / baseline])
    assert len(rows) == len(frames) == len(set(id(r[0]) for r in rows))
    x = y = line = 0
    for f, _ in rows:
        if x + f['w'] > 1024:
            x, y, line = 0, y + line, 0
        f.update(x=x, y=y)
        x += f['w'] + 1
        line = max(line, f['h'] + 1)
    for player, key in enumerate(('image', 'p2Image')):
        sheet = Image.new('RGBA', (1024, y + line))
        for f, pair in rows:
            sheet.paste(pair[player], (f['x'], f['y']))
        m[key] = ('duel.png', 'duel_p2.png')[player]
        sheet.save(root / m[key])
    (root / 'duel.json').write_text(json.dumps(m, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(root.name, 'mean absolute % error before/after', (np.abs(np.array(metrics) - 1).mean(0) * 100).round(1).tolist())


if __name__ == '__main__':
    for folder in sorted(Path('dev-art/species').glob('*/manifest.json')):
        bake(folder.parent)
