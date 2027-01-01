import { DOT, box, dotTextWidth, slab, textCenter } from './PixelStyle';

/** 온라인 대전에서 공룡 위에 다는 이름표. 내 것에는 화살표가 붙는다. */
export function drawNameTag(c: CanvasRenderingContext2D, player: 0 | 1, name: string, mine: boolean, x: number, y: number): void {
  const color = player === 0 ? DOT.p1 : DOT.p2, w = nameTagWidth(name);
  c.save();
  if (!mine) c.globalAlpha *= 0.75;
  slab(c, x - w / 2 - 2, y - 20, w, 18, color);
  textCenter(c, name, x, y - 11, { size: 13, color: '#ffffff' });
  if (mine) for (let k = 0; k < 4; k++) box(c, x - 4 + k, y - 2 + k, 8 - k * 2, 1, color);
  c.restore();
}
export const nameTagWidth = (name: string): number => Math.round(dotTextWidth(name, 13)) + 16;

/** 도트 와이파이 표시. 안쪽부터 차례로 켜진다. */
export function wifi(c: CanvasRenderingContext2D, x: number, y: number, dot: number, time: number): void {
  const lit = Math.floor(time * 3) % 4;
  box(c, x - dot, y - dot, dot * 2, dot * 2, DOT.gold);
  [4, 7, 10].forEach((radius, ring) => {
    const seen = new Set<string>();
    for (let a = -Math.PI * 0.75; a <= -Math.PI * 0.25; a += 0.04) {
      const px = Math.round(Math.cos(a) * radius), py = Math.round(Math.sin(a) * radius), key = `${px},${py}`;
      if (seen.has(key)) continue;
      seen.add(key);
      box(c, x + px * dot - dot / 2, y + py * dot, dot, dot, ring < lit ? DOT.gold : 'rgba(255, 255, 255, 0.28)');
    }
  });
}
