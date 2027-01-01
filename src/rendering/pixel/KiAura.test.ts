import { describe, expect, it } from 'vitest';
import { bodyColumns, FLARE_FRAMES, puff, rise, spike } from './KiAura';
import type { SpriteFrame } from './SpeciesSprite';

describe('특수기 준비 기', () => {
  it('몸 윤곽만 따라 부풀고, 넓은 틈은 메우지 않는다', () => {
    const frame = { x: 1, y: 0, w: 3, h: 4, anchor: { x: 1, y: 4 } } as SpriteFrame;
    const pixels = new Uint8ClampedArray(5 * 4 * 4);
    for (const [x, y] of [[1, 1], [1, 3], [3, 2]]) pixels[(y * 5 + x) * 4 + 3] = 255;
    expect(bodyColumns(pixels, 5, frame)).toEqual([[[1, 2], [3, 4]], [], [[2, 3]]]);
    const legs = [[[0, 40]], ...Array.from({ length: 20 }, () => [[0, 10]]), [[0, 40]]] as [number, number][][];
    const glow = puff(legs, 3);
    expect(glow).toHaveLength(28);
    expect(glow[3 + 10]).toEqual([[-3, 13]]);
    expect(glow[3 + 2]).toEqual([[-3, 42]]);
  });

  it('불꽃은 뾰족하고, 시간에 따라 솟았다 꺼진다', () => {
    const row = Array.from({ length: 160 }, (_, i) => spike(i, 30));
    expect(Math.min(...row)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...row)).toBeLessThanOrEqual(1);
    const peaks = row.filter((v, i) => i > 0 && i < 159 && v > row[i - 1] && v >= row[i + 1]);
    expect(peaks.length).toBeGreaterThan(10);
    expect(new Set(Array.from({ length: 20 }, (_, t) => spike(6, t))).size).toBeGreaterThan(5);
  });

  it('막 찼을 때만 크게 타오르고, 그 뒤로는 공룡을 가리지 않게 낮게 깔린다', () => {
    const peak = Math.max(...Array.from({ length: FLARE_FRAMES }, (_, t) => rise(t)));
    expect(peak).toBeGreaterThan(20);
    for (const age of [FLARE_FRAMES, 200, 2000]) expect(rise(age)).toBeLessThan(8);
    expect(rise(200)).toBeGreaterThan(0);
  });
});
