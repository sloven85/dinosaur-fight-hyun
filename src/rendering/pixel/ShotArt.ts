import type { Projectile } from '../../combat/Match';
import { drawRubble, hitColors } from './HitArt';
import { Ink } from './Ink';
import { PIXEL_ART_SCALE as S } from './PixelBackground';

/** 나가는 울음은 따뜻한 색, 돌아오는 메아리는 푸른색이다. */
const WAVES = { call: ['#fffbe0', '#ffd46a', '#d8862e'], echo: ['#ffffff', '#8ae8ff', '#3c86e0'] } as const;
const SIDE = 200;
const rubble = new Ink(SIDE, SIDE);
let page: CanvasRenderingContext2D | null | undefined;

/** 날아가는 것. 도는 그림도 도트 판에서 먼저 돌린 뒤 키워, 칸이 공룡 그림과 똑같이 맞는다. */
export function drawShot(g: CanvasRenderingContext2D, p: Projectile, image: HTMLImageElement | null, groundY: number): void {
  const grow = (1 + (p.spec.grow ?? 0) * p.age) / S, w = p.spec.w * grow, h = p.spec.h * grow;
  g.translate(Math.round(p.x / S) * S, Math.round((groundY + p.y) / S) * S);
  g.scale(S, S);
  if (!image) {
    rubble.clear();
    if (p.spec.wave) {
      drawWave(rubble, w, h, p.age, p.spec.wave === 'echo');
      g.scale(p.facing, 1);
      rubble.paint(g, WAVES[p.spec.wave]);
      return;
    }
    drawRubble(rubble, w, h, p.age);
    g.scale(p.facing, 1);
    rubble.paint(g, hitColors(''));
    return;
  }
  page ??= Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE }).getContext('2d');
  if (!page) return;
  const scale = Math.max(w / image.width, h / image.height);
  page.setTransform(1, 0, 0, 1, 0, 0);
  page.clearRect(0, 0, SIDE, SIDE);
  page.imageSmoothingEnabled = false;
  page.translate(SIDE / 2, SIDE / 2);
  page.scale(p.facing, 1);
  page.rotate(p.rotation);
  page.drawImage(image, -Math.round(image.width * scale / 2), -Math.round(image.height * scale / 2), Math.round(image.width * scale), Math.round(image.height * scale));
  g.imageSmoothingEnabled = false;
  g.drawImage(page.canvas, -SIDE / 2, -SIDE / 2);
}

/** 앞으로 볼록한 소리 물결 세 겹. 앞의 것일수록 크고, 나가는 동안 살짝 떨린다. 돌아오는 메아리는 더 크고 다섯 겹이다. */
function drawWave(d: Ink, w: number, h: number, age: number, echo: boolean): void {
  const grow = Math.min(1, 0.45 + age * 5) * (echo ? 1.25 : 1), rings = echo ? 5 : 3;
  for (let i = 0; i < rings; i++) {
    const half = h / 2 * (1 - i * (echo ? 0.15 : 0.24)) * grow, front = w / 2 - i * w * 0.34 + Math.sin(age * 40 + i * 2) * 1.2, bend = half * 0.5;
    d.blade((k) => [front - bend * (2 * k - 1) ** 2, half * (2 * k - 1)], (echo ? 11 : 9) - i * 2, 0, 1, [1, 2, 3], 0.4);
  }
}
