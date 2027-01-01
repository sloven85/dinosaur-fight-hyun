import { DOT, box, slab, textCenter } from './PixelStyle';

/** 내가 어느 쪽인지 알려 주는 표시. */
export function drawMine(c: CanvasRenderingContext2D, me: 0 | 1, x: number, y: number): void {
  const color = me === 0 ? DOT.p1 : DOT.p2;
  slab(c, x - 15, y - 20, 28, 18, color);
  textCenter(c, '나', x, y - 11, { size: 14, color: '#ffffff' });
  for (let k = 0; k < 4; k++) box(c, x - 4 + k, y - 2 + k, 8 - k * 2, 1, color);
}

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
