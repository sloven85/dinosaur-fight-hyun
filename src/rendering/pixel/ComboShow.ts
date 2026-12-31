import { comboLook, isFinisher, type ComboLook } from '../../combat/combos';
import type { MatchEvent } from '../../combat/Match';
import { PIXEL_ART_SCALE as S } from './PixelBackground';
import { DOT, text } from './PixelStyle';

/**
 * 연속기가 눈에 보이게 하는 연출: 때린 자리의 연타 숫자, 화면 가운데 기술 이름, 기술마다 다른 궤적.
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
const COUNT_INKS = [DOT.white, '#ffdf46', '#ff862e', '#ff60bd'];
export const TRAIL_LIFE = 20;
const COUNT_LIFE = 48;
const COUNT_TOP = 345;
export const BANNER_LIFE = 56;

interface Trail { x: number; y: number; dir: 1 | -1; look: ComboLook; size: number; inks: readonly string[]; ground: number; age: number }
interface Count { x: number; y: number; n: number; age: number }
/** 막던 쪽이 뒤집은 순간 머리 위에 뜨는 말. */
interface Tag { x: number; y: number; word: string; ink: string; age: number }
interface Banner { name: string; ink: string; big: boolean; fromLeft: boolean; age: number }

/** 연타 숫자의 글자 크기(아트 px). 많이 이을수록 커진다. */
export const countSize = (n: number): number => Math.min(30, 14 + (n - 2) * 5);

export class ComboShow {
  private trails: Trail[] = [];
  private readonly counts = new Map<number, Count>();
  private readonly tags = new Map<number, Tag>();
  private banner: Banner | null = null;

  clear(): void {
    this.trails = [];
    this.counts.clear();
    this.tags.clear();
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
      this.tags.set(e.player, { x: e.x + (e.perfect ? e.direction : -e.direction) * 90, y: Math.max(COUNT_TOP, ground + Math.min(-300, e.y * 1.8)),
        word: e.perfect ? '딱 막기!' : '밀쳐내기!', ink: e.perfect ? '#89eaff' : '#ffdf46', age: 0 });
      return;
    }
    if (e.type !== 'hit') return;
    const x = contact?.x ?? e.dot?.x ?? e.x, y = ground + (contact?.y ?? e.dot?.y ?? e.y);
    if ((e.streak ?? 0) > 1) {
      const top = ground + Math.min(-300, (e.hurtAtContact?.top ?? e.y) - 40);
      // 키 큰 상대라도 화면 위쪽의 기술 이름 아래에 뜬다.
      this.counts.set(1 - e.player, { x, y: Math.max(COUNT_TOP, top), n: e.streak!, age: 0 });
    }
    const look = comboLook(e.moveId);
    if (!look || !e.combo) return;
    const inks = INKS[e.attackerId ?? ''] ?? INKS.velociraptor;
    const last = isFinisher(e.combo);
    // 멈춘 화면에서도 궤적이 이미 펼쳐져 있도록 조금 진행된 상태로 시작한다.
    this.trails.push({ x, y, dir: e.direction, look, inks, ground, size: e.combo === 'HHH' ? 1.7 : last ? 1.3 : 0.8, age: 4 });
    if (last) this.banner = { name: `${e.moveName}!`, ink: inks[1], big: e.combo === 'HHH', fromLeft: e.player === 1, age: 0 };
  }

  /** 캐릭터 앞, 무대 좌표. */
  renderWorld(g: CanvasRenderingContext2D): void {
    for (const t of this.trails) drawTrail(g, t);
    for (const c of this.counts.values()) {
      const pop = c.age < 4 ? 4 - c.age : 0;
      const rise = Math.min(10, c.age / 3);
      g.save();
      g.translate(Math.round(c.x / S) * S, Math.round(c.y / S) * S);
      g.scale(S, S);
      g.globalAlpha = Math.min(1, (COUNT_LIFE - c.age) / 8);
      const size = countSize(c.n) + pop * 2;
      rimText(g, `${c.n}연타!`, 0, -Math.round(rise) - size, size, COUNT_INKS[Math.min(COUNT_INKS.length - 1, c.n - 2)]);
      g.restore();
    }
    for (const t of this.tags.values()) {
      const pop = t.age < 4 ? 4 - t.age : 0;
      g.save();
      g.translate(Math.round(t.x / S) * S, Math.round(t.y / S) * S);
      g.scale(S, S);
      g.globalAlpha = Math.min(1, (COUNT_LIFE - t.age) / 8);
      rimText(g, t.word, 0, -Math.round(Math.min(10, t.age / 3)) - 17, 17 + pop * 2, t.ink);
      g.restore();
    }
  }

  /** 화면 고정. 기술 이름은 때린 쪽에서 미끄러져 들어와 가운데 잠깐 머문다. */
  renderScreen(g: CanvasRenderingContext2D, width: number): void {
    const b = this.banner;
    if (!b) return;
    const slide = b.age < 6 ? (1 - b.age / 6) ** 2 * 120 : 0;
    const size = b.big ? 30 : 23;
    g.save();
    g.scale(S, S);
    g.globalAlpha = Math.min(1, (BANNER_LIFE - b.age) / 10);
    rimText(g, b.name, Math.round(width / S / 2 + (b.fromLeft ? -slide : slide)), 38, size, b.ink);
    g.restore();
  }
}

function rimText(g: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color: string): void {
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    if (Math.abs(dx) + Math.abs(dy) === 3 || (Math.abs(dx) + Math.abs(dy) === 2 && dx * dy === 0)) text(g, value, x + dx, y + dy, { size, align: 'center', color: INK });
  }
  text(g, value, x, y, { size, align: 'center', color });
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
