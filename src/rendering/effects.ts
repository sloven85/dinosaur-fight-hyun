/**
 * 계획서 16절 프롬프트 6: 먼지·별·충격파 연출. 타격 불꽃은 pixel/ImpactDots가 맡는다.
 *
 * 모든 파티클은 화면에 보이는 연출일 뿐이며 전투 판정(피해·경직·넉백)에
 * 전혀 관여하지 않는다. Match는 "무슨 일이 있었는지"만 event로 알려 주고,
 * 이 모듈은 그 자리에 그림만 뿌린다.
 */

import { puff } from './pixel/HitArt';
import { Ink, type Pt } from './pixel/Ink';
import { PIXEL_ART_SCALE as S } from './pixel/PixelBackground';

export type EffectKind = 'dust' | 'star' | 'shockwave' | 'feather';

export interface EffectParticle {
  kind: EffectKind;
  /** 화면 좌표(디자인 px). */
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  /** 남은 수명(초). */
  life: number;
  maxLife: number;
  size: number;
  rotation: number;
  spin: number;
  color: string;
}

const MAX_PARTICLES = 420;

const DUST_COLOR = '#cbb68c';
const STAR_COLOR = '#ffe066';
const WATER_COLORS = ['#d8f6ff', '#5cc0ea'];
/** 1~3 흙, 4~6 물, 7~9 별, 10~12 깃털, 13~15 바람. 테두리도 종류마다 어두운 제 색을 쓴다. */
const COLORS = ['#f3e3bb', '#cfb384', '#94714e', '#effcff', '#6fd0f4', '#2a7cc4', '#fffbe0', '#ffd83e', '#e08a1c',
  '#ffffff', '#dcd0f2', '#9a80c8', '#ffffff', '#d8f2f4', '#8ab4c4'];
const RIMS = ['#3c2a24', '#0c2444', '#3a1c10', '#2a1a44', '#1c3444'].flatMap((c) => [c, c, c]);

export class EffectSystem {
  private particles: EffectParticle[] = [];

  constructor(private readonly random: () => number = Math.random) {}

  get count(): number {
    return this.particles.length;
  }

  clear(): void {
    this.particles.length = 0;
  }

  /** 발밑·착지 먼지. */
  spawnDust(x: number, y: number, count = 5, spread = 1, color = DUST_COLOR): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.PI + this.random() * Math.PI; // 위쪽 반원
      const speed = (60 + this.random() * 120) * spread;
      this.push({
        kind: 'dust',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.5,
        gravity: 260,
        life: 0.35 + this.random() * 0.3,
        maxLife: 0.65,
        size: (10 + this.random() * 16) * spread,
        rotation: 0,
        spin: 0,
        color,
      });
    }
  }

  /** 물보라: 먼지보다 작고 높이 튄다. */
  spawnSplash(x: number, y: number, strength = 1): void {
    const from = this.particles.length;
    this.spawnDust(x, y, Math.round(12 * strength), 1);
    for (const drop of this.particles.slice(from)) {
      drop.color = this.random() < 0.4 ? WATER_COLORS[0] : WATER_COLORS[1];
      drop.vx *= 1.6 * strength;
      drop.vy = -Math.abs(drop.vy) - (200 + this.random() * 320) * strength;
      drop.gravity = 1500;
      drop.size *= 0.4;
    }
  }

  /** 흩날리는 깃털(테리지노 회오리). */
  spawnFeathers(x: number, y: number, count = 6, color = '#e9e4f2'): void {
    for (let i = 0; i < count; i++) {
      const angle = this.random() * Math.PI * 2;
      const speed = 80 + this.random() * 160;
      this.push({
        kind: 'feather',
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 80,
        gravity: 120,
        life: 0.7 + this.random() * 0.5,
        maxLife: 1.2,
        size: 12 + this.random() * 8,
        rotation: angle,
        spin: (this.random() - 0.5) * 8,
        color,
      });
    }
  }

  /** 다운·KO 연출의 도는 별. */
  spawnStars(x: number, y: number, count = 6): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + this.random() * 0.4;
      this.push({
        kind: 'star',
        x: x + Math.cos(angle) * 30,
        y: y + Math.sin(angle) * 18 - 10,
        vx: Math.cos(angle) * 40,
        vy: -30 - this.random() * 40,
        gravity: 0,
        life: 0.7 + this.random() * 0.5,
        maxLife: 1.2,
        size: 16 + this.random() * 10,
        rotation: angle,
        spin: (this.random() < 0.5 ? -1 : 1) * (3 + this.random() * 3),
        color: STAR_COLOR,
      });
    }
  }

  /** 특수기·포효의 충격파 고리. */
  spawnShockwave(x: number, y: number, direction: 1 | -1 = 1): void {
    this.push({
      kind: 'shockwave',
      x: x + direction * 10,
      y,
      vx: direction * 260,
      vy: 0,
      gravity: 0,
      life: 0.42,
      maxLife: 0.42,
      size: 24,
      rotation: 0,
      spin: 0,
      color: '#ffffff',
    });
  }

  private push(particle: EffectParticle): void {
    // 오래 쌓이면 성능이 떨어지므로 오래된 것부터 버린다.
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push(particle);
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.spin * dt;
    }
  }

  /** 무대 전체를 덮는 도트 판 하나에 모아 그려, 겹친 먼지가 한 덩어리 구름처럼 보이게 한다. */
  render(g: CanvasRenderingContext2D): void {
    if (!this.particles.length) return;
    const d = this.page ??= new Ink(560, 340, 40, 60);
    d.clear();
    for (const p of this.particles) draw(d, p, Math.max(0, Math.min(1, p.life / p.maxLife)));
    g.save();
    g.scale(S, S);
    d.paint(g, COLORS, 0, RIMS);
    g.restore();
  }

  private page?: Ink;
}

/** t는 남은 수명(1 → 0). 옅어지는 대신 작아지며 사라진다. */
function draw(d: Ink, p: EffectParticle, t: number): void {
  const x = p.x / S, y = p.y / S, r = p.size / S;
  const c = Math.cos(p.rotation), s = Math.sin(p.rotation), at = (u: number, v: number): Pt => [x + c * u - s * v, y + s * u + c * v];
  switch (p.kind) {
    case 'dust': {
      const water = WATER_COLORS.includes(p.color);
      return puff(d, x, y, water ? Math.max(1.2, r * 1.5 * Math.min(1, t * 2)) : r * 1.25 * Math.min(1, t * 1.9), water ? [4, 5, 6] : [1, 2, 3]);
    }
    case 'star': {
      const k = Math.min(1, t * 3) * 1.25, points = (m: number) => Array.from({ length: 10 }, (_, i) => at(0, 0).map((v, axis) =>
        v + (axis ? Math.sin : Math.cos)(p.rotation + i * Math.PI / 5) * r * k * m * (i % 2 ? 0.48 : 1)) as unknown as Pt);
      d.poly(points(1), 9);
      d.poly(points(0.8), 8);
      return d.oval(x - 0.5, y - 0.5, r * k * 0.3, r * k * 0.3, 7);
    }
    case 'feather': {
      const L = r * 1.5 * Math.min(1, t * 3), w = r * 0.5;
      d.poly([at(-L, 0), at(-L * 0.3, -w), at(L * 0.6, -w * 0.8), at(L, 0), at(L * 0.5, w * 0.8), at(-L * 0.3, w)], 11);
      d.poly([at(-L, 0), at(-L * 0.3, -w), at(L * 0.6, -w * 0.8), at(L, 0)], 10);
      return;
    }
    case 'shockwave': {
      const R = r + (1 - t) * 34;
      for (const [from, to] of [[-0.9, 0.9], [2.2, 4.1]]) d.blade((k) => {
        const a = from + (to - from) * k;
        return [x + Math.cos(a) * R, y + Math.sin(a) * R * 0.62];
      }, 9 * t + 2, 0, 1, [13, 14, 15]);
    }
  }
}
