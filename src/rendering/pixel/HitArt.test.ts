import { describe, expect, it } from 'vitest';
import type { ComboLook } from '../../combat/combos';
import { EVERYONE as CHARACTERS } from '../../data';
import { drawHit, hitColors } from './HitArt';
import { Ink, RIM } from './Ink';

const LOOKS: ComboLook[] = ['stab', 'claw', 'kick', 'sweep', 'rise', 'push', 'dash', 'slam', 'spin', 'rays', 'burst', 'bite', 'chop', 'dive', 'ward', 'cross', 'swipe', 'gust'];

/** 찍힌 칸과 색. */
function shot(look: ComboLook, id: string, t: number, floor = 60) {
  const ink = new Ink(300, 260), spots: { x: number; y: number; w: number; color: string }[] = [];
  drawHit(ink, look, id, t, 1, floor);
  const g = { fillStyle: '', fillRect(x: number, y: number, w: number) { spots.push({ x, y, w, color: this.fillStyle }); } };
  ink.paint(g as unknown as CanvasRenderingContext2D, hitColors(id));
  return spots;
}

describe('타격 그림', () => {
  it('모든 공룡의 모든 모양이 어두운 테두리와 함께 그려지고 땅속으로 내려가지 않는다', () => {
    for (const { id } of CHARACTERS) for (const look of LOOKS) {
      const spots = shot(look, id, 0.3);
      expect(spots.length, `${id} ${look}`).toBeGreaterThan(20);
      expect(spots.some((s) => s.color === RIM)).toBe(true);
      expect(spots.every((s) => s.color)).toBe(true);
      expect(Math.max(...spots.map((s) => s.y))).toBeLessThanOrEqual(65);
      expect(spots.every((s) => Number.isInteger(s.x) && Number.isInteger(s.y))).toBe(true);
    }
  });

  it('이빨은 벌어졌다가 맞물린다', () => {
    const height = (t: number) => { const ys = shot('bite', 'tyrannosaurus', t, 120).map((s) => s.y); return Math.max(...ys) - Math.min(...ys); };
    expect(height(0.15)).toBeGreaterThan(height(0.4) + 15);
  });

  it('같은 찌르기라도 공룡마다 무기 모양이 다르다', () => {
    const key = (id: string) => shot('stab', id, 0.3).map((s) => `${s.x},${s.y},${s.w}`).join();
    const ids = ['triceratops', 'carnotaurus', 'stegosaurus', 'pteranodon', 'therizinosaurus', 'pachycephalosaurus'];
    expect(new Set(ids.map(key)).size).toBe(ids.length);
  });
});
