import { comboLook, isFinisher, type ComboLook } from '../../combat/combos';
import { contactWindows } from '../../combat/contactBeat';
import type { Fighter } from '../../combat/Fighter';
import type { MatchEvent } from '../../combat/Match';
import { PIXEL_ART_SCALE as S } from './PixelBackground';
import { DOT, DOT_K_BATTLE, DOT_K_UI, dotTextWidth, inDotGrid, inDotScale, slab, title } from './PixelStyle';

/**
 * 연속기가 눈에 보이게 하는 연출: 때린 쪽 옆의 연타 숫자와 기술 이름, 때린 자리의 기술별 궤적.
 * 화면에만 쓴다 — 판정과 피해는 건드리지 않는다.
 */
const INK = '#120a1c';
/** 종별 궤적 색(밝은 속 → 가운데 → 끝). */
const INKS: Record<string, readonly [string, string, string]> = {
  velociraptor: ['#ffffdf', '#ffb13d', '#e0402a'],
  ankylosaurus: ['#ffffdf', '#ffdf46', '#b0702c'],
  dilophosaurus: ['#ffffdf', '#ffe85a', '#ff60bd'],
  tyrannosaurus: ['#ffffdf', '#ff8a3c', '#c8202a'],
  triceratops: ['#ffffff', '#ffd98a', '#c87828'],
  spinosaurus: ['#ffffff', '#6fe6ff', '#2a78e0'],
  stegosaurus: ['#ffffdf', '#c4f05a', '#e0522a'],
  carnotaurus: ['#ffffdf', '#ff6a4a', '#a01830'],
  pachycephalosaurus: ['#ffffff', '#ffe9a0', '#d09040'],
  therizinosaurus: ['#ffffff', '#f0a8ff', '#8a3cd0'],
  brachiosaurus: ['#ffffff', '#a8f0ff', '#4a90b8'],
  pteranodon: ['#ffffff', '#c8b0ff', '#6a4ae0'],
};
/** 첫 약공격의 궤적 모양. 빗나가도 휘두른 자리에 남는다. */
const LIGHT_LOOKS: Record<string, ComboLook> = {
  tyrannosaurus: 'bite', triceratops: 'stab', velociraptor: 'claw', spinosaurus: 'claw', ankylosaurus: 'push', stegosaurus: 'stab',
  carnotaurus: 'stab', pachycephalosaurus: 'push', therizinosaurus: 'claw', dilophosaurus: 'stab', brachiosaurus: 'kick', pteranodon: 'stab',
};
/** 연타 숫자의 위·아래 색. 이을수록 뜨거워진다. */
const COUNT_INKS = [[DOT.white, '#ffd98a'], [DOT.gold, '#ff9a1e'], [DOT.gold, '#ff5a1e'], ['#ffd0f0', '#ff40a8']] as const;
export const TRAIL_LIFE = 20;
const COUNT_LIFE = 48;
const TAG_TOP = 345;
export const BANNER_LIFE = 56;

interface Trail { x: number; y: number; dir: 1 | -1; look: ComboLook; size: number; inks: readonly string[]; ground: number; age: number }
interface Count { n: number; age: number }
/** 막던 쪽이 뒤집은 순간 머리 위에 뜨는 말. */
interface Tag { x: number; y: number; word: string; ink: string; age: number }
interface Banner { name: string; big: boolean; fromLeft: boolean; age: number }

/** 연타 숫자의 글자 크기(아트 px). 많이 이을수록 커진다. */
export const countSize = (n: number): number => Math.min(74, 50 + (n - 2) * 8);

export class ComboShow {
  private trails: Trail[] = [];
  private readonly counts = new Map<number, Count>();
  private readonly tags = new Map<number, Tag>();
  private banner: Banner | null = null;
  private readonly swung = new Map<number, string>();

  clear(): void {
    this.trails = [];
    this.counts.clear();
    this.tags.clear();
    this.swung.clear();
    this.banner = null;
  }

  tick(): void {
    this.trails = this.trails.filter((t) => ++t.age < TRAIL_LIFE);
    for (const [player, c] of this.counts) if (++c.age >= COUNT_LIFE) this.counts.delete(player);
    for (const [player, tag] of this.tags) if (++tag.age >= COUNT_LIFE) this.tags.delete(player);
    if (this.banner && ++this.banner.age >= BANNER_LIFE) this.banner = null;
  }

  /** 연속기 끝내기 이름(테스트·접근용). */
  get title(): string | undefined {
    return this.banner?.name;
  }

  /** 머리 위에 떠 있는 말(테스트·접근용). */
  tagOf(player: number): string | undefined {
    return this.tags.get(player)?.word;
  }

  add(e: MatchEvent, ground: number, contact?: { x: number; y: number }): void {
    if (e.perfect || e.type === 'shove') {
      // 막은 쪽 몸 위에 띄운다.
      this.tags.set(e.player, { x: e.x + (e.perfect ? e.direction : -e.direction) * 90, y: Math.max(TAG_TOP, ground + Math.min(-300, e.y * 1.8)),
        word: e.perfect ? '딱 막기!' : '밀쳐내기!', ink: e.perfect ? '#89eaff' : '#ffdf46', age: 0 });
      return;
    }
    if (e.type !== 'hit') return;
    const x = contact?.x ?? e.dot?.x ?? e.x, y = ground + (contact?.y ?? e.dot?.y ?? e.y);
    if ((e.streak ?? 0) > 1) this.counts.set(1 - e.player, { n: e.streak!, age: 0 });
    const look = comboLook(e.moveId);
    if (!look || !e.combo) return;
    const inks = INKS[e.attackerId ?? ''] ?? INKS.velociraptor;
    const last = isFinisher(e.combo);
    // 멈춘 화면에서도 궤적이 이미 펼쳐져 있도록 조금 진행된 상태로 시작한다.
    this.trails.push({ x, y, dir: e.direction, look, inks, ground, size: e.combo === 'HHH' ? 1.7 : last ? 1.3 : 0.8, age: 4 });
    if (last) this.banner = { name: e.moveName ?? '', big: e.combo === 'HHH', fromLeft: e.player === 1, age: 0 };
  }

  /** 이번에 막 휘두른 첫 약공격마다 궤적을 하나씩 남긴다. 여러 번 때리는 공격은 때마다 나온다. */
  swings(match: { fighters: readonly Fighter[] }, contact: (player: number) => { x: number; y: number } | undefined, ground: number): void {
    for (const f of match.fighters) {
      const a = f.attack, id = a?.move.id;
      if (!a || !id?.endsWith('_light')) { this.swung.delete(f.player); continue; }
      const beat = contactWindows(a.move).findIndex((h) => a.frame >= h.from && a.frame <= h.to), at = contact(1 - f.player);
      const key = `${a.attackId}:${beat}`;
      if (beat < 0 || !at || this.swung.get(f.player) === key) continue;
      this.swung.set(f.player, key);
      this.swing(f.data.id, at.x, ground + at.y, f.facing, ground);
    }
  }

  /** 첫 약공격을 휘두르는 순간의 궤적. x·y는 때리는 끝점(무대 좌표). */
  swing(id: string, x: number, y: number, dir: 1 | -1, ground: number): void {
    this.trails.push({ x, y, dir, look: LIGHT_LOOKS[id] ?? 'stab', inks: INKS[id] ?? INKS.velociraptor, ground, size: id === 'brachiosaurus' ? 1.3 : 1.05, age: 3 });
  }

  /** 캐릭터 앞, 무대 좌표. */
  renderWorld(g: CanvasRenderingContext2D): void {
    for (const t of this.trails) drawTrail(g, t);
    if (this.tags.size) inDotScale(g, DOT_K_BATTLE, () => {
      for (const t of this.tags.values()) {
        g.globalAlpha = Math.min(1, (COUNT_LIFE - t.age) / 8);
        title(g, t.word, Math.round(t.x / S), Math.round(t.y / S - Math.min(10, t.age / 3)) - 9, 20 + Math.max(0, 4 - t.age) * 2, t.ink, { align: 'center' });
      }
    });
  }

  /** 화면 고정. 연타 수와 기술 이름은 때린 쪽 가장자리에 모아 공룡을 가리지 않는다. */
  renderScreen(g: CanvasRenderingContext2D, width: number): void {
    if (!this.counts.size && !this.banner) return;
    inDotGrid(g, DOT_K_UI, (c) => {
      const W = width / DOT_K_UI;
      for (const [attacker, { n, age }] of this.counts) {
        const left = attacker === 0, size = countSize(n) + Math.max(0, 4 - age) * 7;
        const [top, low] = COUNT_INKS[Math.min(COUNT_INKS.length - 1, n - 2)];
        const digits = `${n}`, digitsW = dotTextWidth(digits, countSize(n)), wordW = dotTextWidth('연타', 28);
        c.globalAlpha = Math.min(1, (COUNT_LIFE - age) / 8);
        const x = left ? 20 : W - 20 - wordW - 10 - digitsW;
        title(c, digits, x + digitsW / 2, 112, size, top, { align: 'center', two: low, rim: 3 });
        title(c, '연타', x + digitsW + 10, 125, 28, DOT.white);
      }
      const b = this.banner;
      if (!b) return;
      const slide = b.age < 6 ? Math.round((1 - b.age / 6) ** 2 * 160) : 0;
      const size = b.big ? 24 : 19, h = b.big ? 32 : 26, w = dotTextWidth(b.name, size) + 46;
      const x = b.fromLeft ? 10 - slide : W - 10 - w + slide, color = b.fromLeft ? DOT.p1 : DOT.p2;
      c.globalAlpha = Math.min(1, (BANNER_LIFE - b.age) / 10);
      slab(c, x, 154, w, h, DOT.ink);
      slab(c, b.fromLeft ? x : x + w - 7, 154, 7, h, color);
      title(c, b.name, x + w / 2 + h * 0.18, 154 + h / 2, size, b.big ? DOT.gold : DOT.white, { align: 'center', rim: 0 });
    });
  }
}

type Stroke = { at: (t: number) => [number, number]; width: number; delay?: number };

const arc = (r: number, from: number, to: number, width: number, squash = 1, cx = 0, cy = 0, delay = 0): Stroke => ({
  at: (t) => { const a = from + (to - from) * t; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * squash]; }, width, delay });
const line = (x0: number, y0: number, x1: number, y1: number, width: number, delay = 0): Stroke => ({
  at: (t) => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t], width, delay });
const rays = (n: number, from: number, to: number, width: number): Stroke[] => Array.from({ length: n }, (_, i) => {
  const a = (i + 0.5) * Math.PI * 2 / n, k = i % 2 ? 0.7 : 1;
  return line(Math.cos(a) * from, Math.sin(a) * from, Math.cos(a) * to * k, Math.sin(a) * to * k, width);
});

/** 때린 점 기준 궤적(오른쪽을 볼 때, 아트 px). floor는 바닥까지의 거리. */
export function strokes(look: ComboLook, floor: number): Stroke[] {
  switch (look) {
    case 'stab': return [line(-34, 0, 20, 0, 5), line(-24, -7, 8, -3, 2, 0.1), line(-24, 7, 8, 3, 2, 0.1)];
    case 'claw': return [-11, 0, 11].map((o, i) => ({ at: (t: number): [number, number] => [-16 + o + 34 * t + Math.sin(t * Math.PI) * 9, -30 + 58 * t], width: 5, delay: i * 0.08 }));
    case 'kick': return [arc(40, Math.PI * 0.62, -Math.PI * 0.3, 8, 1, -26, 4)];
    case 'sweep': return [arc(58, Math.PI * 1.02, -Math.PI * 0.06, 8, 0.28, -10, floor - 12), arc(46, Math.PI, 0, 3, 0.28, -10, floor - 12, 0.12)];
    case 'rise': return [line(0, 26, 6, -58, 10), line(-12, 22, -24, -36, 6, 0.12), line(12, 22, 36, -34, 6, 0.12), line(-20, 16, -44, -12, 4, 0.24), line(20, 16, 54, -10, 4, 0.24)];
    case 'push': return [0, 13, 26].map((x, i) => ({ at: (t: number): [number, number] => [x + 12 - Math.abs(t - 0.5) * 34, -30 + 60 * t], width: 5 - i, delay: i * 0.12 }));
    case 'dash': return [line(-60, 0, 74, -2, 7), line(-44, -13, 60, -12, 3, 0.1), line(-50, 12, 66, 10, 3, 0.15)];
    case 'slam': return [line(-4, -60, 2, floor - 2, 9), ...[-1, 1].flatMap((d) => [
      line(d * 4, floor - 2, d * 48, floor - 5, 4, 0.2), line(d * 12, floor - 3, d * 26, floor - 26, 4, 0.25), line(d * 26, floor - 3, d * 46, floor - 18, 3, 0.3)])];
    case 'spin': return [arc(60, Math.PI * 1.5, -Math.PI * 0.45, 9, 0.5, -16, 0), arc(46, Math.PI * 1.7, -Math.PI * 0.2, 4, 0.5, -16, 0, 0.1), ...rays(8, 14, 38, 3)];
    // 위아래 이빨이 맞물린다.
    case 'bite': return [-1, 1].flatMap((d) => [
      { at: (t: number): [number, number] => [-34 + 68 * t, d * (30 - 22 * t)], width: 5 },
      ...[0, 1, 2, 3].map((i) => line(-22 + i * 15, d * (26 - i * 5), -18 + i * 15, d * (6 - i), 5, 0.1 + i * 0.05))]);
    case 'rays': return rays(12, 14, 46, 4);
    case 'burst': return [...rays(14, 16, 56, 5), arc(34, 0, Math.PI * 2, 4)];
  }
}

function drawTrail(g: CanvasRenderingContext2D, t: Trail): void {
  const life = t.age / TRAIL_LIFE;
  const list = strokes(t.look, Math.max(6, (t.ground - t.y) / S / t.size));
  g.save();
  g.translate(Math.round(t.x / S) * S, Math.round(t.y / S) * S);
  g.scale(S * t.dir, S);
  for (const rim of [true, false]) for (const s of list) {
    // 앞끝이 먼저 뻗고 꼬리가 뒤따라 사라진다.
    const head = Math.min(1, Math.max(0, life * 3.2 - (s.delay ?? 0))), tail = Math.max(0, life * 1.9 - 0.75);
    if (head <= tail) continue;
    const [ax, ay] = s.at(0), [mx, my] = s.at(0.5), [bx, by] = s.at(1);
    const steps = Math.max(8, Math.ceil((Math.hypot(mx - ax, my - ay) + Math.hypot(bx - mx, by - my)) * t.size));
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      if (u < tail || u > head) continue;
      const near = (u - tail) / (head - tail);
      const w = Math.max(1, Math.round(s.width * t.size * Math.sin(Math.PI * Math.min(0.94, 0.12 + near * 0.82)) * (1 - life * 0.5)));
      const [x, y] = s.at(u);
      const size = w + (rim ? 2 : 0);
      g.fillStyle = rim ? INK : t.inks[near > 0.62 ? 0 : near > 0.3 ? 1 : 2];
      g.fillRect(Math.round(x * t.size - size / 2), Math.round(y * t.size - size / 2), size, size);
    }
  }
  g.restore();
}
