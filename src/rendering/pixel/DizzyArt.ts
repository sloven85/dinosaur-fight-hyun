import type { Fighter } from '../../combat/Fighter';
import { isPack } from '../../data';
import { support, type Pose } from './DuelMotion';
import { Ink } from './Ink';
import { PIXEL_ART_SCALE as S } from './PixelBackground';

/** 확장팩 공룡의 메아리에 맞아 어질어질한 모습: 눈을 질끈 감고 비틀거리고, 머리 위에 별이 돈다. */
const STARS = 5;
const COLORS = ['#fffbe0', '#ffd83d'];
const halo = new Ink(96, 48);

const dizzy = (f: Fighter): boolean => f.state === 'stun' && !!f.opponent && isPack(f.opponent.data.id);

export function dizzyPose(f: Fighter, p: Pose): void {
  if (!dizzy(f)) return;
  const { frames, clips } = p.assets.manifest;
  p.frame = frames[clips.hit.frames[0]];
  // 깨어날 때쯤 흔들림이 잦아든다.
  p.lean = Math.round(Math.sin(f.stunFrames / 5) * Math.min(1, f.stunFrames / 20) * 4) / 32;
  p.sole = support(p, p.lean);
}

/** 그림 앞쪽(머리 쪽)에서 가장 높은 칸. 발 기준 아트px. */
const heads = new WeakMap<object, readonly [number, number]>();
function headOf(p: Pose, id: string): readonly [number, number] {
  const f = p.frame, { pixels, image } = p.assets;
  let head = heads.get(f);
  if (head) return head;
  head = [f.w * 0.75 - f.anchor.x, -f.anchor.y];
  // 스테고는 등판이 머리보다 높아 더 앞쪽만 본다.
  const from = Math.floor(f.w * (id === 'stegosaurus' ? 0.84 : 0.6));
  for (let v = 0; pixels && v < f.h; v++) {
    const row: number[] = [];
    for (let u = from; u < f.w; u++) if (pixels[4 * ((f.y + v) * image.width + f.x + u) + 3]) row.push(u);
    if (row.length > 5) { head = [(row[0] + row[row.length - 1]) / 2 - f.anchor.x, v - f.anchor.y]; break; }
  }
  heads.set(f, head);
  return head;
}

export function drawDizzy(g: CanvasRenderingContext2D, f: Fighter, p: Pose, groundY: number): void {
  if (!dizzy(f)) return;
  const [u, v] = headOf(p, f.data.id), lean = p.lean ?? 0, dir = p.dir ?? 1;
  const x = u * Math.cos(lean) - v * Math.sin(lean), y = u * Math.sin(lean) + v * Math.cos(lean) - (p.sole ?? 0);
  halo.clear();
  for (let i = 0; i < STARS; i++) {
    const a = -f.stunFrames / 9 + i * Math.PI * 2 / STARS, near = (1 + Math.sin(a)) / 2;
    halo.star(Math.cos(a) * 26, Math.sin(a) * 8, 5, 6 + near * 3, 2.6 + near * 1.3, near > 0.5 ? 1 : 2, a);
  }
  g.save();
  g.translate(Math.round((p.x + dir * x * S) / S) * S, Math.round((groundY + p.y + (y - 9) * S) / S) * S);
  g.scale(S, S);
  halo.paint(g, COLORS);
  g.restore();
}
