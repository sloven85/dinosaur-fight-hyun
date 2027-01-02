import type { ComboLook } from '../../combat/combos';
import { Ink, type Pt } from './Ink';

/**
 * 때리는 순간의 그림. 공룡의 손과 입은 작으니, 무엇으로 때렸는지를 커다란 그림으로 보여 준다:
 * 물기는 이빨, 할퀴기는 발톱 자국, 찌르기는 뿔·가시·부리, 밀기는 부딪힌 별, 내려찍기는 갈라진 땅.
 */
const IVORY = ['#fffbe6', '#f2d9a2', '#b07a4a'] as const;
/** 종별 색(밝은 속 → 가운데 → 그늘). */
const INKS: Record<string, readonly [string, string, string]> = {
  velociraptor: ['#fffbe0', '#ffb13d', '#e0402a'],
  ankylosaurus: ['#ffffff', '#ffd75a', '#c0762a'],
  dilophosaurus: ['#fffbd0', '#ffe04a', '#ff50b0'],
  tyrannosaurus: ['#fff2d0', '#ff8a3c', '#c8202a'],
  triceratops: ['#ffffff', '#ffd98a', '#c87828'],
  spinosaurus: ['#ffffff', '#6fe6ff', '#2a78e0'],
  stegosaurus: ['#ffffdf', '#ff9a4a', '#d23a24'],
  carnotaurus: ['#ffe9d0', '#ff6a4a', '#a01830'],
  pachycephalosaurus: ['#ffffff', '#ffe070', '#d08a30'],
  parasaurolophus: ['#fffbe0', '#ffd46a', '#c87a2e'],
  therizinosaurus: ['#ffffff', '#e0a0ff', '#8a3cd0'],
  brachiosaurus: ['#ffffff', '#a8f0ff', '#4a90b8'],
  pteranodon: ['#ffffff', '#c8b0ff', '#6a4ae0'],
};
/** 잇몸 색(밝음·어두움). */
const GUMS: Record<string, readonly [string, string]> = { tyrannosaurus: ['#ff6a5a', '#a81e34'], spinosaurus: ['#5ab0e8', '#1e4f96'] };
const ROCK = ['#e8cf9c', '#b08a58', '#6e4c34'] as const;
type Spear = { kind: 'horn' | 'spike' | 'beak' | 'claw'; n: number; len: number; fat: number };
/** 찌르는 무기의 모양. 없으면 부딪힌 별로 그린다. */
const SPEARS: Record<string, Spear> = {
  triceratops: { kind: 'horn', n: 3, len: 62, fat: 11 }, carnotaurus: { kind: 'horn', n: 2, len: 40, fat: 13 },
  stegosaurus: { kind: 'spike', n: 2, len: 66, fat: 9 }, pteranodon: { kind: 'beak', n: 1, len: 72, fat: 15 },
  dilophosaurus: { kind: 'beak', n: 1, len: 50, fat: 17 }, spinosaurus: { kind: 'beak', n: 1, len: 64, fat: 17 },
  parasaurolophus: { kind: 'beak', n: 1, len: 52, fat: 19 },
  velociraptor: { kind: 'claw', n: 1, len: 48, fat: 13 }, therizinosaurus: { kind: 'claw', n: 3, len: 74, fat: 9 },
};

// 1~3 종 색, 4~6 이빨·뿔 색, 7~8 잇몸, 9~11 돌.
const OWN = [1, 2, 3] as const, BONE = [4, 5, 6] as const, STONE = [9, 10, 11] as const;
export const hitColors = (id: string): string[] =>
  [...(INKS[id] ?? INKS.velociraptor), ...IVORY, ...(GUMS[id] ?? GUMS.tyrannosaurus), ...ROCK];

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const around = (cx: number, cy: number, r: number, from: number, to: number, squash = 1) => (t: number): Pt => {
  const a = mix(from, to, t);
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * squash];
};
const curve = (a: Pt, b: Pt, c: Pt) => (t: number): Pt =>
  [0, 1].map((i) => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * b[i] + t * t * c[i]) as unknown as Pt;

/** 위아래 이빨이 꽉 맞물린다. 스피노는 길고 잘다. */
function jaws(d: Ink, t: number, z: number, long: boolean): void {
  z *= 0.8;
  const X = 20 * z, half = (long ? 48 : 38) * z, n = long ? 7 : 5, step = half * 2 / n;
  const gap = (t < 0.2 ? 20 : t < 0.25 ? 9 : t < 0.35 ? 0 : t < 0.45 ? 2 : 0) * z;
  const rise = (x: number) => (long ? 12 : 15) * z + 9 * z * Math.sqrt(Math.max(0, 1 - (x / half) ** 2));
  for (const s of [-1, 1]) {
    const shift = s < 0 ? 0 : step / 2, count = s < 0 ? n : n - 1;
    const edge = (x: number, more: number): Pt => [X + x, s * (rise(x) + gap + more)];
    for (let i = 0; i < count; i++) {
      const x = -half + step * (i + 0.5) + shift, big = i % 2 ? 1 : 0.72;
      const w = step * 0.5, root = rise(x) + 2, tip: Pt = [X + x - step * 0.14, s * (gap - 11 * z * big)];
      d.poly([[X + x - w, s * (root + gap)], tip, [X + x + w, s * (root + gap)]], BONE[1]);
      d.poly([[X + x - w, s * (root + gap)], tip, [X + x - w * 0.1, s * (root + gap)]], BONE[0]);
      d.poly([[X + x + w * 0.45, s * (root + gap)], tip, [X + x + w, s * (root + gap)]], BONE[2]);
    }
    const xs = Array.from({ length: 15 }, (_, i) => -half - 2 + (half * 2 + 4) * i / 14);
    d.poly([...xs.map((x) => edge(x, 8 * z)), ...xs.map((x) => edge(x, -1)).reverse()], 8);
    d.poly([...xs.map((x) => edge(x, (s < 0 ? 7 : 3) * z)), ...xs.map((x) => edge(x, (s < 0 ? 4 : 0) * z)).reverse()], 7);
  }
  // 맞물리는 순간 양옆으로 튀는 금.
  if (t > 0.24 && t < 0.62) for (const s of [-1, 1]) for (const a of [-0.5, 0, 0.5]) {
    const r = half + 7 + (t - 0.24) * 26;
    d.blade((k) => [X + s * (r + k * 11 * z) * Math.cos(a), (r + k * 11 * z) * Math.sin(a)], 5 * z, 0, 1, OWN);
  }
}

/** 굵은 발톱 자국. 위에서 아래로 확 그어진다. */
function claws(d: Ink, t: number, z: number, id: string): void {
  const wide = id === 'therizinosaurus', len = (wide ? 84 : 62) * z, gap = (wide ? 17 : 15) * z;
  for (let i = -1; i <= 1; i++) {
    const head = clamp(t * 4.6 - (i + 1) * 0.16), tail = clamp((t - 0.5) * 2.2 - (i + 1) * 0.05), k = i ? 0.82 : 1;
    d.blade(curve([i * gap - 20 * z, -len / 2 * k - i * 3], [i * gap + 18 * z, -6 * z], [i * gap + 4 * z, len / 2 * k - i * 3]),
      (wide ? 9 : 11) * z * k, tail, head, OWN, 0.3);
  }
  if (id === 'spinosaurus') drops(d, t, z, 5);
  else if (t > 0.2) for (let i = 0; i < 4; i++) {
    const a = 0.5 + i * 0.5, r = (26 + t * 34) * z;
    d.star(Math.cos(a) * r, Math.sin(a) * r * 0.9, 2, 4.5 * z, 1.5, i % 2 ? 1 : 2, a);
  }
}

/** 가위처럼 엇갈리는 발톱 자국. 두 번째 날이 조금 늦게 지나간다. */
function cross(d: Ink, t: number, z: number): void {
  for (const s of [1, -1]) for (const o of [-9, 9]) {
    const u = t * 4.6 - (s < 0 ? 0.35 : 0), L = (o * s > 0 ? 42 : 36) * z;
    d.blade(curve([-s * L + o * z, -L * 0.74], [o * z + s * 6 * z, -4 * z], [s * L + o * z, L * 0.74]), 11 * z, clamp((t - 0.5) * 2.2), clamp(u), OWN, 0.3);
  }
  if (t > 0.18 && t < 0.62) d.star(0, 0, 4, (20 - t * 12) * z, 5 * z, 1, t, (t - 0.25) * 18);
}

/** 날개가 일으킨 바람. 물결치며 앞으로 밀려간다. */
function gust(d: Ink, t: number, z: number): void {
  const move = (t * 62 - 22) * z;
  for (let i = 0; i < 5; i++) {
    const y = (i - 2) * 17 * z, L = (88 - Math.abs(i - 2) * 15) * z, from = move - L * 0.55 + (i % 2 ? 10 : 0) * z;
    d.blade((k) => [from + k * L, y + Math.sin(k * 6 + i * 1.9) * 7 * z], (i % 2 ? 7 : 11) * z, clamp(t * 1.9 - 0.75), clamp(t * 4.5 - i % 2 * 0.25), OWN);
  }
  for (let i = 0; i < 2; i++) d.blade(around(move + (18 + i * 17) * z, 0, (38 + i * 6) * z, -0.95, 0.95), (11 - i * 3) * z, clamp(t * 1.5 - 0.9), clamp(t * 5 - i * 0.3), OWN);
}

/** 튀는 물방울. */
function drops(d: Ink, t: number, z: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const a = -Math.PI * (0.1 + 0.75 * i / n), r = (14 + 62 * t) * z, x = Math.cos(a) * r, y = Math.sin(a) * r + 60 * t * t * z, s = (4 - 2 * t) * z;
    d.oval(x, y, s, s + 1, 2);
    d.oval(x - 1, y - 1, s / 2, s / 2, 1);
  }
}

/** 뿔·가시·부리·발톱이 앞으로 나왔다가 걷힌다. */
function spears(d: Ink, t: number, z: number, id: string): boolean {
  const s = SPEARS[id];
  if (!s) return false;
  const out = clamp(t * 5 - 0.1), len = s.len * z, bone = s.kind === 'beak' ? OWN : BONE;
  for (let i = 0; i < s.n; i++) {
    const o = i - (s.n - 1) / 2, y = o * (s.fat + 7) * z, k = o ? 0.84 : 1, L = len * k, w = s.fat * z / 2;
    const tip = mix(-len * 0.1, len * 0.72, out) - Math.abs(o) * 5 * z, root = tip - L;
    const bend = s.kind === 'horn' ? -9 * z : s.kind === 'claw' ? 11 * z : 0;
    const mid = (v: number): Pt => [root + L * 0.5, y + bend * 0.25 + v], end: Pt = [tip, y + bend];
    d.poly([[root, y - w * 0.5], mid(-w), end, mid(w), [root, y + w * 0.5]], bone[1]);
    d.poly([[root, y - w * 0.5], mid(-w), end, mid(-w * 0.25), [root, y - w * 0.1]], bone[0]);
    d.poly([[root, y + w * 0.2], mid(w * 0.4), end, mid(w), [root, y + w * 0.5]], bone[2]);
    if (s.kind === 'beak') d.poly([[root, y - 0.5], [tip - L * 0.14, y - 0.5], [tip - L * 0.14, y + 0.7], [root, y + 0.7]], 8);
    // 뿔 옆을 지나는 바람.
    if (!o || s.n === 2) for (const u of [-1, 1]) d.blade((q) => [root - 8 + q * L * 0.9, y + u * (s.fat * s.n * 0.5 + 9) * z], 4 * z, clamp(t * 1.8 - 0.5), clamp(t * 4), OWN);
  }
  if (t > 0.16 && t < 0.6) d.star(len * 0.72, 0, 4, (15 - t * 8) * z, 4 * z, 1, t, (t - 0.25) * 18);
  return true;
}

/** 쿵 부딪힌 별과 앞으로 밀려 나가는 바람 두 겹. */
function bump(d: Ink, t: number, z: number, id: string): void {
  const grow = mix(0.7, 1.15, clamp(t * 3)), hole = (t - 0.35) * 46 * z;
  if (t < 0.72) {
    d.star(0, 0, 9, 31 * z * grow, 17 * z * grow, 3, 0.2);
    d.star(0, 0, 9, 26 * z * grow, 14 * z * grow, 2, 0.2);
    d.star(0, 0, 9, 17 * z * grow, 10 * z * grow, 1, 0.2);
    if (hole > 0) d.oval(0, 0, hole, hole, 0);
  }
  for (let i = 0; i < 2; i++) d.blade(around((i * 15 + t * 30 - 4) * z, 0, (34 + i * 7) * z, -1, 1), (10 - i * 3) * z, clamp(t * 1.5 - 0.9), clamp(t * 5 - i * 0.3), OWN);
  // 박치기 공룡은 머리에서 별이 핑 돈다.
  if (id === 'pachycephalosaurus') for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 0.4 + t * 5;
    d.star(Math.cos(a) * 42 * z, Math.sin(a) * 17 * z - 26 * z, 5, 6.5 * z, 3 * z, i % 2 ? 1 : 2, a);
  }
}

/** 크게 걷어찬 반달. 벨로는 세 발가락 자국까지 남긴다. */
function kick(d: Ink, t: number, z: number, id: string): void {
  const head = clamp(t * 4.4), tail = clamp((t - 0.45) * 1.9);
  d.blade(around(-26 * z, 4 * z, 46 * z, Math.PI * 0.62, -Math.PI * 0.34), 19 * z, tail, head, OWN, 0.3);
  d.blade(around(-26 * z, 4 * z, 30 * z, Math.PI * 0.5, -Math.PI * 0.2), 6 * z, clamp(tail * 1.3), clamp(head - 0.1), OWN, 0.3);
  if (id === 'velociraptor' && t >= 0.16) footprint(d, 6 * z, 0, z);
}

/** 세 발가락 발자국. */
function footprint(d: Ink, x: number, y: number, z: number): void {
  d.oval(x - 9 * z, y + z, 8 * z, 7 * z, 3);
  d.oval(x - 10 * z, y, 6 * z, 5 * z, 2);
  for (const a of [-0.62, 0, 0.62]) {
    const c = Math.cos(a), s = Math.sin(a), at = (r: number, v: number): Pt => [x - 7 * z + (c * r - s * v) * z, y + (s * r + c * v) * z];
    d.poly([at(6, -3.5), at(19, -3), at(19, 3), at(6, 3.5)], 2);
    d.poly([at(18, -3.5), at(29, 0), at(18, 3.5)], 4);
  }
}

/** 바닥을 쓸고 지나가는 납작한 반달과 흙먼지. */
function sweep(d: Ink, t: number, z: number, floor: number, id: string): void {
  const head = clamp(t * 3.6), tail = clamp((t - 0.45) * 1.9), y = floor - 15 * z;
  d.blade(around(-10 * z, y, 68 * z, Math.PI * 1.04, -Math.PI * 0.08, -0.3), 17 * z, tail, head, OWN, 0.3);
  d.blade(around(-10 * z, y - 7 * z, 52 * z, Math.PI, 0, -0.3), 6 * z, tail, clamp(head - 0.12), OWN, 0.3);
  if (id === 'spinosaurus') drops(d, t, z * 1.2, 7);
  else for (let i = 0; i < 4; i++) puff(d, mix(-44, 52, i / 3) * z, floor - 4 - t * 9 * (i % 2 + 1), (7 - t * 6 + i) * z * 0.8);
}

export function puff(d: Ink, x: number, y: number, r: number, tones: readonly number[] = STONE): void {
  if (r < 1) return;
  d.oval(x, y, r, r * 0.9, tones[2]);
  d.oval(x - r * 0.12, y - r * 0.18, r * 0.84, r * 0.74, tones[1]);
  d.oval(x - r * 0.28, y - r * 0.38, r * 0.46, r * 0.38, tones[0]);
}

/** 아래에서 위로 솟는 커다란 갈고리. */
function rise(d: Ink, t: number, z: number): void {
  const head = clamp(t * 4), tail = clamp((t - 0.45) * 1.9);
  d.blade(curve([-34 * z, 26 * z], [34 * z, 28 * z], [20 * z, -62 * z]), 21 * z, tail, head, OWN);
  d.blade(curve([-34 * z, 12 * z], [10 * z, 14 * z], [2 * z, -42 * z]), 9 * z, tail, clamp(head - 0.12), OWN);
  d.blade(curve([-8 * z, 33 * z], [50 * z, 26 * z], [44 * z, -34 * z]), 8 * z, tail, clamp(head - 0.2), OWN);
}

/** 위에서 아래로 크게 내려치는 반달. 땅 가까이 닿으면 돌이 튄다. */
function chop(d: Ink, t: number, z: number, floor: number): void {
  const head = clamp(t * 4.6), tail = clamp((t - 0.45) * 1.9);
  d.blade(curve([-64 * z, -40 * z], [18 * z, -84 * z], [8 * z, 10 * z]), 21 * z, tail, head, OWN);
  d.blade(curve([-50 * z, -28 * z], [2 * z, -56 * z], [-4 * z, 2 * z]), 8 * z, tail, clamp(head - 0.15), OWN);
  if (t < 0.16 || floor > 45) return;
  for (let i = 0; i < 4; i++) {
    const s = i % 2 ? 1 : -1, u = t - 0.1;
    puff(d, s * (12 + i * 9 + u * 50) * z, floor - 4 - (u * 90 - u * u * 120) * (1 - i * 0.12) * z, (6 - i * 0.7) * z * (1 - t * 0.5));
  }
}

/** 몸 앞에 세운 철벽. 반격을 기다리는 동안 번쩍인다. */
function ward(d: Ink, t: number, z: number): void {
  // 등딱지 같은 갑옷 판 네 장이 벽처럼 맞물린다. 빛이 아래에서 위로 지나간다.
  const k = clamp(0.4 + t * 5) * z, shine = 2.6 - t * 5;
  [[0, 0], [-9, -25], [-9, 25], [11, -25], [11, 25]].forEach(([x, y]) => {
    const hex = (m: number): Pt[] => Array.from({ length: 6 }, (_, i): Pt => [(x + Math.sin(i * Math.PI / 3) * 14 * m) * k, (y + Math.cos(i * Math.PI / 3) * 15 * m) * k]);
    d.poly(hex(1), 6);
    d.poly(hex(0.84), Math.abs(y / 25 - shine) < 0.6 ? 1 : 2);
    d.poly(hex(0.45), Math.abs(y / 25 - shine) < 0.6 ? 1 : 3);
  });
}

/** 땅이 갈라지고 돌덩이가 튄다. */
function slam(d: Ink, t: number, z: number, floor: number): void {
  const grow = clamp(t * 4), y = floor - 2;
  if (t < 0.55) d.blade((k) => [0, mix(y - 78 * z, y - 2, k)], 22 * z, clamp(t * 2.4 - 0.3), 1, OWN, 0.6);
  for (const s of [-1, 1]) {
    const L = 54 * z * grow;
    d.poly([[0, y - 5], [s * L * 0.35, y - 6], [s * L * 0.45, y - 2], [s * L * 0.8, y - 4], [s * L, y], [s * L * 0.6, y + 2], [s * L * 0.3, y + 1], [0, y + 4]], 3);
    d.poly([[0, y - 3], [s * L * 0.32, y - 4], [s * L * 0.42, y - 1], [s * L * 0.7, y - 1], [0, y + 1]], 1);
    for (let i = 0; i < 3; i++) {
      const u = t * 1.1, x = s * (13 + i * 13 + u * (20 + i * 15)) * z, up = (u * (120 - i * 18) - u * u * 130) * z, r = (7.5 - i * 1.4) * z;
      if (up < -4) continue;
      const a = i + t * 6, p = (k: number, q: number): Pt => [x + Math.cos(a + k) * r * q, y - 4 - up + Math.sin(a + k) * r * q];
      d.poly([p(0, 1), p(1.2, 0.85), p(2.4, 1), p(3.7, 0.9), p(5, 1)], STONE[2]);
      d.poly([p(0, 0.7), p(1.2, 0.6), p(2.4, 0.7), p(3.7, 0.8), p(5, 0.8)].map(([a1, b1]): Pt => [a1 - 1, b1 - 1]), STONE[1]);
      d.oval(x - r * 0.3, y - 4 - up - r * 0.4, r * 0.35, r * 0.3, STONE[0]);
    }
  }
}

/** 팽이처럼 감기는 바람. */
function spin(d: Ink, t: number, z: number): void {
  const k = clamp(t * 4), tail = clamp((t - 0.5) * 2);
  for (let i = 0; i < 3; i++) {
    const a = t * 7 + i * Math.PI * 2 / 3, r = (62 - i * 9) * z;
    d.blade(around(-12 * z, (i - 1) * 15 * z, r, a, a + 2.4 * k, 0.42), (15 - i * 2) * z, tail, 1, OWN);
  }
}

/** 몸째 들이받는 바람 촉. */
function dash(d: Ink, t: number, z: number, id: string): void {
  const move = (t * 34 - 6) * z;
  for (let i = 0; i < 2; i++) {
    const x = move + (18 - i * 27) * z, h = (34 - i * 6) * z, b = 20 * z, w = (14 - i * 3) * z * (1 - clamp(t - 0.45));
    d.poly([[x, 0], [x - b, -h], [x - b - w * 0.5, -h], [x - w * 1.5, 0], [x - b - w * 0.5, h], [x - b, h]], 3);
    d.poly([[x - 1, 0], [x - b, -h], [x - w * 1.05, 0], [x - b + 2, h * 0.86]], 2);
    d.poly([[x - 1, 0], [x - b, -h], [x - w * 0.6, 0]], 1);
  }
  for (const [y, L] of [[-22, 50], [-3, 74], [16, 58]]) d.blade((k) => [move + (-34 - L * (1 - k)) * z, y * z], 6 * z, clamp(t * 1.9 - 0.7), 1, OWN);
  if (id === 'pachycephalosaurus' && t < 0.7) d.star(move + 20 * z, 0, 8, 22 * z, 12 * z, 1, 0.2, (t - 0.25) * 30);
}

/** 번쩍. 긴 빛살 사이에 짧은 빛살. */
function rays(d: Ink, t: number, z: number, big: boolean): void {
  const n = big ? 12 : 10, from = (8 + t * 30) * z, out = (big ? 62 : 52) * z;
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) * Math.PI * 2 / n, far = out * (i % 2 ? 0.72 : 1) * clamp(0.5 + t * 2.4);
    d.blade((k) => [Math.cos(a) * mix(from, far, k), Math.sin(a) * mix(from, far, k)], (i % 2 ? 7 : 10) * z * (1 - t * 0.6), 0, 1, OWN);
  }
  if (big && t < 0.6) {
    d.star(0, 0, 10, 36 * z, 22 * z, 3, 0.1);
    d.star(0, 0, 10, 31 * z, 18 * z, 2, 0.1);
    d.star(0, 0, 10, 21 * z, 13 * z, 1, 0.1, (t - 0.28) * 70 * z);
  }
}

/** 때린 점을 기준으로 그린다(오른쪽을 볼 때, 아트 px). floor = 바닥까지의 거리, t = 0~1. */
export function drawHit(d: Ink, look: ComboLook, id: string, t: number, z: number, floor: number): void {
  d.floor = floor + 3;
  switch (look) {
    case 'bite': return jaws(d, t, z, id === 'spinosaurus');
    case 'claw': return claws(d, t, z, id);
    case 'stab': if (!spears(d, t, z, id)) bump(d, t, z, id); return;
    case 'dive':
      d.tilt = 0.95;
      if (!spears(d, t, z, id)) bump(d, t, z, id);
      d.tilt = 0;
      return;
    case 'chop': return chop(d, t, z, floor);
    case 'ward': return ward(d, t, z);
    case 'cross': return cross(d, t, z);
    case 'swipe':
      // 같은 발톱 자국을 눕혀 옆으로 긋는다.
      d.tilt = -1.3;
      claws(d, t, z, id);
      d.tilt = 0;
      return;
    case 'gust': return gust(d, t, z);
    case 'push': return bump(d, t, z, id);
    case 'kick': return kick(d, t, z, id);
    case 'sweep': return sweep(d, t, z, floor, id);
    case 'rise': return rise(d, t, z);
    case 'slam': return slam(d, t, z, floor);
    case 'spin': return spin(d, t, z);
    case 'dash': return dash(d, t, z, id);
    case 'rays': return rays(d, t, z, false);
    case 'burst':
      rays(d, t, z, true);
      // 포효한 티라노는 빛 속에서 커다란 이빨이 튀어나온다.
      if (id === 'tyrannosaurus') jaws(d, t, z, false);
      // 벨로는 두 발 자국을 나란히 찍는다.
      if (id === 'velociraptor') for (const y of [-15, 15]) footprint(d, 4 * z, y * z, z * 0.95);
      return;
  }
}

/** 땅을 타고 굴러가는 흙더미(브라키오 발 구르기). */
export function drawRubble(d: Ink, w: number, h: number, age: number): void {
  for (let i = 0; i < 7; i++) {
    const k = i / 6, bob = Math.sin(age * 30 + i * 2) * 2;
    puff(d, mix(-w / 2, w / 2 - 5, k), h / 2 - 3 - k * h * 0.3 + bob, 5 + k * h * 0.42);
  }
  for (let i = 0; i < 4; i++) {
    const x = w / 2 - i * 11, y = -h * 0.35 - Math.abs(Math.sin(age * 16 + i)) * 12;
    d.poly([[x - 4, y], [x, y - 4], [x + 4, y - 1], [x + 2, y + 4], [x - 3, y + 3]], STONE[1]);
  }
}
