import type { Projectile } from '../../combat/Match';
import { drawRubble, hitColors } from './HitArt';
import { Ink } from './Ink';
import { PIXEL_ART_SCALE as S } from './PixelBackground';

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
