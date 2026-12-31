import type { MatchEvent } from '../../combat/Match';
import { PIXEL_ART_SCALE as S } from './PixelBackground';

const styles = {
  guard: [8, 14, '#28529b', '#4ae6ff'],
  perfect: [16, 40, '#1f6fb0', '#bff4ff'],
  shove: [16, 52, '#8a5a12', '#ffdf46'],
  light: [10, 26, '#bb481e', '#ffdf46'],
  heavy: [11, 29, '#ac233a', '#ff862e'],
  special: [14, 38, '#852591', '#ff60bd'],
} as const;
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
      dir: e.direction, style: e.type === 'shove' ? 'shove' : e.type === 'guard' ? (e.perfect ? 'perfect' : 'guard') : e.dot?.move ?? e.kind, age: 0 });
  }
  render(g: CanvasRenderingContext2D) {
    for (const b of this.live.values()) {
      const [life, radius, edge, color] = styles[b.style];
      const t = b.age / life;
      g.save(); g.translate(b.x, b.y); g.scale(S * b.dir, S);
      const dot = (x: number, y: number, size: number, ink: string) => {
        g.fillStyle = ink;
        g.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
      };
      // Two passes keep a continuous rim, without covering the contact itself.
      for (const rim of [true, false]) {
        const pad = rim ? 2 : 0;
        const core = t < .42 ? '#ffffdf' : color;
        if (b.style === 'guard') {
          for (let i = -14; i <= 14; i++) {
            const x = -9 - Math.floor((14 - Math.abs(i)) / 2) - t * 5;
            dot(x, i, 3 + pad, rim ? edge : color);
            if (Math.abs(i) <= 9) dot(x - 4, i, 1 + pad, rim ? edge : core);
          }
          continue;
        }
        if (b.style === 'shove') {
          // 앞으로 부채꼴로 퍼지는 바람 세 겹.
          for (let ring = 0; ring < 3; ring++) {
            const r = 12 + ring * 11 + t * radius;
            for (let a = -1; a <= 1; a += 1 / r) dot(Math.cos(a) * r - 10, Math.sin(a) * r, Math.max(1, Math.round((4 - ring) * (1 - t))) + pad, rim ? edge : ring ? color : core);
          }
          continue;
        }
        const count = b.style === 'light' ? 8 : b.style === 'heavy' ? 8 : 10;
        for (let i = 0; i < count; i++) {
          const angle = (i + .5) * Math.PI * 2 / count;
          const dx = Math.cos(angle), dy = Math.sin(angle);
          const len = radius * (i % 2 ? .74 : 1);
          const start = (b.style === 'light' ? 11 : 15) + t * len, end = len + t * 11;
          for (let r = start; r <= end; r++) {
            const f = (r - start) / (end - start + 1);
            const size = 1 + Math.floor(4 * (1 - f) * (1 - t));
            dot(dx * r, dy * r, size + pad, rim ? edge : f < .45 ? core : color);
          }
          if (t < .85) dot(dx * (end + 5), dy * (end + 5), 2 + pad, rim ? edge : color);
        }
      }
      g.restore();
    }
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
