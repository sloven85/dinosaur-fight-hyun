import type { Projectile } from '../../combat/Match';
import { drawRubble, hitColors } from './HitArt';
import { Ink } from './Ink';
import { PIXEL_ART_SCALE as S } from './PixelBackground';

/** 나가는 울음은 따뜻한 색, 돌아오는 메아리는 푸른색이다. */
const WAVES = { call: ['#fffbe0', '#ffd46a', '#d8862e'], echo: ['#ffffff', '#6fdcff', '#1f74e8'] } as const;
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
      (p.spec.wave === 'echo' ? drawEcho : drawWave)(rubble, w, h, p.age);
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

/** 앞으로 볼록한 소리 물결 세 겹. 앞의 것일수록 크고, 나가는 동안 살짝 떨린다. */
function drawWave(d: Ink, w: number, h: number, age: number): void {
  const grow = Math.min(1, 0.45 + age * 5);
  for (let i = 0; i < 3; i++) {
    const half = h / 2 * (1 - i * 0.24) * grow, front = w / 2 - i * w * 0.34 + Math.sin(age * 40 + i * 2) * 1.2, bend = half * 0.5;
    d.blade((k) => [front - bend * (2 * k - 1) ** 2, half * (2 * k - 1)], 9 - i * 2, 0, 1, [1, 2, 3], 0.4);
  }
}

/** 땅을 타고 낮게 돌아오는 메아리 네 겹. 나가는 울음과 같은 모양이 작아져 바닥에 붙어 있고, 지나간 자리에 잔물결이 튄다. */
function drawEcho(d: Ink, w: number, h: number, age: number): void {
  for (let i = 0; i < 4; i++) {
    const half = h / 2 * (1 - i * 0.14), front = w / 2 - i * w * 0.25 + Math.sin(age * 40 + i * 2), mid = h / 2 - half;
    d.blade((k) => [front - half * 0.75 * (2 * k - 1) ** 2, mid + half * (2 * k - 1)], 9 - i * 1.5, 0, 1, [1, 2, 3], 0.5);
  }
  for (let i = 0; i < 3; i++) d.oval(-w / 2 - 6 - i * 8, h / 2 - 3 - Math.abs(Math.sin(age * 24 + i * 1.7)) * 7, 2.8 - i * 0.4, 2.8 - i * 0.4, 2);
}
