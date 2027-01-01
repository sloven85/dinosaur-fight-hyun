import type { MatchEvent } from '../../combat/Match';
import { Ink, type Pt } from './Ink';
import { PIXEL_ART_SCALE as S } from './PixelBackground';

// 지속 프레임, 크기, 밝은 속·가운데·그늘 색.
const styles = {
  guard: [8, 26, '#f4ffff', '#5ad8ff', '#2a62c0'],
  perfect: [16, 40, '#ffffff', '#9aeaff', '#2f80d8'],
  shove: [16, 52, '#fffbe0', '#ffdf46', '#c8801e'],
  grip: [11, 27, '#fffbe0', '#ff9a3e', '#c02a3a'],
  light: [9, 23, '#fffbe0', '#ffdf46', '#ee7a1e'],
  heavy: [11, 30, '#fffbe0', '#ffa63a', '#d8322e'],
  special: [14, 39, '#ffffff', '#ff8ad0', '#9a2ab0'],
} as const;
const ALL = [1, 2, 3] as const;
const page = new Ink(200, 200);
type Style = keyof typeof styles;
type Burst = { x: number; y: number; dir: number; style: Style; age: number };

export class ImpactDots {
  // Keep the latest contact per defender: trades coexist; repeated bites never stack.
  private live = new Map<number, Burst>();
  clear() { this.live.clear(); }
  tick() {
    for (const [id, b] of this.live) if (++b.age >= styles[b.style][0]) this.live.delete(id);
  }
  add(e: MatchEvent, ground: number, socket?: { x: number; y: number }) {
    if ((e.grip === 'release' && !e.dot) || (e.grip !== 'catch' && !['guard', 'hit', 'shove'].includes(e.type))) return;
    const pt = impactPoint(e, e.grip === 'release' && !e.thrown ? undefined : socket);
    this.live.set(e.player, { x: Math.round(pt.x / S) * S, y: Math.round((ground + pt.y) / S) * S,
      dir: e.direction, style: e.grip === 'catch' ? 'grip' : e.type === 'shove' ? 'shove' : e.type === 'guard' ? (e.perfect ? 'perfect' : 'guard') : e.dot?.move ?? e.kind, age: 0 });
  }
  render(g: CanvasRenderingContext2D) {
    for (const b of this.live.values()) {
      const [life, , ...colors] = styles[b.style];
      const t = b.age / life;
      page.clear();
      drawSpark(page, b.style, t);
      g.save(); g.translate(b.x, b.y); g.scale(S * b.dir, S);
      page.paint(g, colors, Math.max(0, (t - .7) / .3));
      g.restore();
    }
  }
}

function drawSpark(d: Ink, style: Style, t: number) {
  const r = styles[style][1];
  if (style === 'guard' || style === 'perfect') {
    // 몸 앞에 선 푸른빛 방패. 딱 막으면 커다란 방패가 번쩍 펼쳐진다.
    const k = style === 'perfect' ? .8 + Math.min(.3, t) : 1 - t * .25, x = -13 - t * 5, w = r * .34 * k, h = r * .72 * k;
    const shield = (m: number): Pt[] => [[x - w * m, -h * .55 * m], [x, -h * m], [x + w * m, -h * .55 * m], [x + w * m, h * .55 * m], [x, h * m], [x - w * m, h * .55 * m]];
    d.poly(shield(1), 3); d.poly(shield(.8), 2);
    d.poly([[x - w * .7, -h * .1], [x + w * .5, -h * .55], [x + w * .5, -h * .2], [x - w * .7, h * .25]], 1);
    if (style === 'guard') return;
    for (let i = 0; i < 8; i++) {
      const a = (i + .5) * Math.PI / 4, at = r * (.9 + t * .5);
      d.blade(q => [x + Math.cos(a) * (at + q * 14), Math.sin(a) * (at + q * 14)], 6 * (1 - t * .5), 0, 1, ALL);
    }
    return;
  }
  if (style === 'shove') {
    // 앞으로 부채꼴로 퍼지는 바람 세 겹.
    for (let ring = 0; ring < 3; ring++) {
      const q = 14 + ring * 13 + t * r;
      d.blade(k => [Math.cos(k * 2 - 1) * q - 10, Math.sin(k * 2 - 1) * q], (12 - ring * 2) * (1 - t * .6), 0, 1, ALL);
    }
    return;
  }
  // 터지는 별: 꽉 찬 별로 시작해 가운데부터 비며 조각으로 흩어진다.
  const n = style === 'special' ? 11 : style === 'light' ? 7 : 9, grow = .72 + .4 * Math.min(1, t * 2.5);
  const hole = style === 'grip' ? 9 + t * 14 : (t - .3) * r * 1.05;
  if (t < .8) {
    d.star(0, 0, n, r * grow, r * .56 * grow, 3, .25);
    d.star(0, 0, n, r * .84 * grow, r * .46 * grow, 2, .25);
    d.star(0, 0, n, r * .6 * grow, r * .34 * grow, 1, .25);
    if (hole > 0) d.oval(0, 0, hole, hole, 0);
  }
  if (t > .25) for (let i = 0; i < n; i += 2) {
    const a = .25 + (i + .5) * Math.PI * 2 / n, at = r * (.75 + t * .75);
    d.star(Math.cos(a) * at, Math.sin(a) * at, 2, 6 * (1.2 - t), 2, i % 4 ? 2 : 1, a);
  }
}

// The socket follows the rendered head. Keep the spark inside the actual
// intersection captured before hit recoil, launch, or grip repositioning.
export function impactPoint(e: MatchEvent, socket?: {x: number; y: number}) {
  const pt = e.dot?.projectile ? e.dot : socket ?? e.dot ?? e;
  const h = e.hurtAtContact, b = e.boxAtContact ?? h;
  if (!h || !b) return pt;
  const fit = (value: number, lo: number, hi: number, min: number, max: number) => {
    // A grazing overlap may be narrower than a dot. Prefer the closest grid
    // centre that still belongs to the defender rather than rounding outside.
    const grid = Math.round(Math.max(lo, Math.min(hi, value)) / S);
    return Math.max(Math.ceil(min / S), Math.min(Math.floor(max / S),grid)) * S;
  };
  return { x: fit(pt.x, Math.max(h.left,b.left), Math.min(h.right,b.right), h.left,h.right),
    y: fit(pt.y, Math.max(h.top,b.top), Math.min(h.bottom,b.bottom), h.top,h.bottom) };
}
