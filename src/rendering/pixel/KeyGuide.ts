import { tr } from '../../i18n';
import { keyCodeLabel, type KeyboardBinding } from '../../input/bindings';
import type { Action } from '../../input/actions';
import { DOT, box, dotTextHeight, dotTextWidth, fitSize, outline, text, title } from './PixelStyle';

/**
 * 키 안내 그림. 키를 한 줄로 늘어놓지 않고 실제 키보드(또는 패드)에 놓인 자리대로 그린다.
 * 모든 좌표는 아트 px이고, 자리는 '키 한 칸' 단위로 계산한다.
 */
export type GuideAction = Extract<Action, 'left' | 'right' | 'up' | 'down' | 'light' | 'heavy' | 'special' | 'grab'>;
export const ATTACKS = ['light', 'heavy', 'special', 'grab'] as const satisfies readonly GuideAction[];
const MOVES = ['up', 'left', 'down', 'right'] as const satisfies readonly GuideAction[];

/** 한 사람의 조작 장치. 패드로 참가했으면 단추 자리로 그린다. */
export interface GuideKeys { player: 0 | 1; binding: KeyboardBinding; pad: boolean }

/** 단추 색. top은 눌렸을 때와 윗면, edge는 키 옆면. */
export const ATTACK_INKS: Record<(typeof ATTACKS)[number], { label: string; fill: string; top: string; edge: string }> = {
  light: { label: '약', fill: '#2f86d8', top: '#8fd0ff', edge: '#1b4f8a' },
  heavy: { label: '강', fill: '#e0452f', top: '#ffab7a', edge: '#8a2418' },
  special: { label: '특수', fill: '#8a48d8', top: '#d3a8ff', edge: '#52258a' },
  grab: { label: '잡기', fill: '#35994a', top: '#a0e88a', edge: '#1c5a2a' },
};
const MOVE_INK = { fill: '#5a4f78', top: '#a79cc8', edge: '#332a4a' };

/** 키보드 줄과 첫 글쇠의 가로 자리. 아래 줄일수록 조금씩 오른쪽으로 밀려 있다. */
const ROWS: ReadonlyArray<readonly [number, readonly string[]]> = [
  [1, [...'1234567890'].map((d) => `Digit${d}`)],
  [1.5, [...[...'QWERTYUIOP'].map((k) => `Key${k}`), 'BracketLeft', 'BracketRight']],
  [1.75, [...[...'ASDFGHJKL'].map((k) => `Key${k}`), 'Semicolon', 'Quote']],
  [2.25, [...[...'ZXCVBNM'].map((k) => `Key${k}`), 'Comma', 'Period', 'Slash']],
];
export interface Spot { x: number; y: number }
const SPOTS = new Map<string, Spot>(ROWS.flatMap(([x0, codes], y) => codes.map((code, i) => [code, { x: x0 + i, y }] as const)));
// 방향키는 실제로 글자판 오른쪽에 따로 있다. 높이만 글자판에 맞춘다.
SPOTS.set('ArrowUp', { x: 14.25, y: 1 });
['ArrowLeft', 'ArrowDown', 'ArrowRight'].forEach((code, i) => SPOTS.set(code, { x: 13.25 + i, y: 2 }));

/** 키를 멀리 흩어 놓았거나 글자판에 없는 키를 골랐을 때 쓰는 기본 자리. */
const FALLBACK: readonly [Record<GuideAction, Spot>, Record<GuideAction, Spot>] = [
  { up: { x: 2.5, y: 1 }, left: { x: 1.75, y: 2 }, down: { x: 2.75, y: 2 }, right: { x: 3.75, y: 2 },
    grab: { x: 5.5, y: 1 }, light: { x: 4.75, y: 2 }, heavy: { x: 5.75, y: 2 }, special: { x: 6.75, y: 2 } },
  { up: { x: 14.25, y: 1 }, left: { x: 13.25, y: 2 }, down: { x: 14.25, y: 2 }, right: { x: 15.25, y: 2 },
    grab: { x: 10.5, y: 1 }, light: { x: 9.75, y: 2 }, heavy: { x: 10.75, y: 2 }, special: { x: 11.75, y: 2 } },
];
/** 패드: 왼쪽 십자 방향 단추, 오른쪽 단추 네 개. 두 줄에 들어가게 좌우 단추를 반 칸 내린다. */
const PAD: Record<GuideAction, Spot> = {
  up: { x: 1, y: 0 }, left: { x: 0, y: 0.5 }, right: { x: 2, y: 0.5 }, down: { x: 1, y: 1 },
  heavy: { x: 4.5, y: 0 }, light: { x: 3.5, y: 0.5 }, special: { x: 5.5, y: 0.5 }, grab: { x: 4.5, y: 1 },
};

export interface GuideLayout { spots: Map<GuideAction, Spot>; blanks: Spot[]; w: number; h: number }

/** 고른 동작들의 자리(왼쪽 위가 0,0)와, 사이에 끼어 있는 안 쓰는 키. */
export function guideLayout(keys: GuideKeys, actions: readonly GuideAction[]): GuideLayout {
  let real = false;
  let spots = new Map<GuideAction, Spot>();
  if (keys.pad) for (const a of actions) spots.set(a, PAD[a]);
  else {
    const found = actions.map((a) => SPOTS.get(keys.binding[a][0] ?? ''));
    const at = found.filter((s): s is Spot => !!s);
    const span = (pick: (s: Spot) => number): number => Math.max(...at.map(pick)) - Math.min(...at.map(pick));
    const distinct = new Set(at.map((s) => `${s.x},${s.y}`)).size === actions.length;
    real = distinct && span((s) => s.y) <= 1 && span((s) => s.x) <= (actions.length > 4 ? 6 : 4);
    actions.forEach((a, i) => spots.set(a, real ? found[i]! : FALLBACK[keys.player][a]));
  }
  const all = [...spots.values()];
  const left = Math.min(...all.map((s) => s.x)), top = Math.min(...all.map((s) => s.y));
  const blanks: Spot[] = [];
  if (real) for (const [code, s] of SPOTS) {
    if (code.startsWith('Arrow')) continue;
    const row = all.filter((o) => o.y === s.y);
    if (row.some((o) => o.x < s.x) && row.some((o) => o.x > s.x && o.x < 13) && !row.some((o) => o.x === s.x)) blanks.push(s);
  }
  const move = (s: Spot): Spot => ({ x: s.x - left, y: s.y - top });
  spots = new Map([...spots].map(([a, s]) => [a, move(s)]));
  return { spots, blanks: blanks.map(move), w: Math.max(...all.map((s) => s.x)) - left + 1, h: Math.max(...all.map((s) => s.y)) - top + 1 };
}

/** 동작 이름. 막기는 상대 반대쪽이라 1P는 왼쪽, 2P는 오른쪽이다. */
export function guideWord(player: 0 | 1, action: GuideAction): string {
  if (action === 'up') return '점프';
  if (action === 'down') return '앉기';
  if (action === 'left' || action === 'right') return (action === 'left') === (player === 0) ? '막기' : '앞으로';
  return ATTACK_INKS[action].label;
}

/** 키에 적는 짧은 이름. 어느 쪽 Shift인지는 자리로 보인다. */
const shortKey = (code: string): string => keyCodeLabel(code).replace(/^오른쪽 /, '');

function keyLabel(keys: GuideKeys, action: GuideAction): string {
  if (keys.pad) return { up: '↑', down: '↓', left: '←', right: '→' }[action as 'up'] ?? '';
  return shortKey(keys.binding[action][0] ?? '');
}

/** 키 글자. 쌍반점과 작은따옴표는 글꼴 그대로면 점처럼 작아서 크게 찍는다. */
function glyph(g: CanvasRenderingContext2D, label: string, cx: number, cy: number, size: number, room: number, color: string): void {
  if (label === ';' || label === "'") {
    const u = Math.max(2, Math.round(size / 6)), x = Math.round(cx - u / 2), y = Math.round(cy);
    if (label === "'") { box(g, x, y - u * 2, u, u * 2 + 1, color); return; }
    box(g, x, y - u * 2, u, u, color);
    box(g, x, y + u - 1, u, u, color);
    box(g, x - 1, y + u * 2 - 1, u, 1, color);
    return;
  }
  let fit = size, value = tr(label);
  while (fit > 9 && dotTextWidth(value, fit) > room) fit--;
  while (value.length > 1 && dotTextWidth(value, fit) > room) value = value.slice(0, -1);
  text(g, value, cx, cy - Math.round(dotTextHeight(value, fit) / 2), { size: fit, color, align: 'center' });
}

export interface CapState { down?: boolean; glow?: boolean; dim?: boolean }

/** 키 한 개. 높은 키는 글자 아래에, 납작한 키는 옆에 동작 이름을 적는다. */
function cap(g: CanvasRenderingContext2D, keys: GuideKeys, action: GuideAction, x: number, y: number, w: number, h: number, state: CapState): void {
  keycap(g, keyLabel(keys, action), guideWord(keys.player, action), action in ATTACK_INKS ? ATTACK_INKS[action as 'light'] : MOVE_INK, x, y, w, h, state);
}

function keycap(
  g: CanvasRenderingContext2D, label: string, word: string, ink: { fill: string; top: string; edge: string },
  x: number, y: number, w: number, h: number, state: CapState,
): void {
  // 누르면 옆면이 사라지며 내려간다.
  const side = h >= 26 ? 4 : 2, drop = state.down ? side : 0, top = y + drop, face = h - side;
  if (state.glow) box(g, x - 2, y - 2, w + 4, h + 4, DOT.gold);
  box(g, x - 1, y - 1, w + 2, h + 2, DOT.ink);
  if (!state.down) box(g, x, y + face, w, side, state.dim ? DOT.deep : ink.edge);
  box(g, x, top, w, face, state.down ? ink.top : state.dim ? DOT.shade : ink.fill);
  const color = state.down ? DOT.ink : state.dim ? DOT.stoneLight : '#ffffff';
  const wordAt = (cx: number, cy: number): void =>
    {
      const size = fitSize(word, 11, h >= 26 ? w - 4 : label ? w - 19 : w - 4);
      text(g, word, cx, cy - dotTextHeight(word, size) / 2, { size, color, align: 'center' });
    };
  if (!label) { wordAt(x + w / 2, top + face / 2); return; }
  if (h >= 26) {
    const roomy = h >= 34;
    glyph(g, label, x + w / 2, top + (roomy ? 10 : 8), roomy ? 16 : 14, w - 4, color);
    wordAt(x + w / 2, top + face - (roomy ? 8 : 7));
    return;
  }
  // 키 글자는 왼쪽 칸에, 동작 이름은 남은 자리 가운데에.
  glyph(g, label, x + 9, top + face / 2, 14, 14, color);
  wordAt(x + 16 + (w - 18) / 2, top + face / 2);
}

function drawKeys(
  g: CanvasRenderingContext2D, keys: GuideKeys, layout: GuideLayout, x: number, y: number,
  unitW: number, unitH: number, state: (action: GuideAction) => CapState, gap = 3,
): void {
  const at = (s: Spot): [number, number] => [Math.round(x + s.x * unitW), Math.round(y + s.y * unitH)];
  for (const s of layout.blanks) {
    const [bx, by] = at(s);
    outline(g, bx, by, unitW - gap, unitH - gap, DOT.stone);
  }
  for (const [action, s] of layout.spots) cap(g, keys, action, ...at(s), unitW - gap, unitH - gap, state(action));
}

/** 이동·공격 키를 모두 담은 큰 판(대결·일시정지 화면). */
export function drawKeyCard(g: CanvasRenderingContext2D, keys: GuideKeys, x: number, y: number, w: number, h: number): void {
  const color = keys.player === 0 ? DOT.p1 : DOT.p2;
  box(g, x, y, w, h, 'rgba(18, 13, 28, 0.82)');
  box(g, keys.player === 0 ? x : x + w - 3, y, 3, h, color);
  title(g, `${keys.player + 1}P`, x + 20, y + 14, 18, color, { align: 'center', rim: 0 });
  const layout = guideLayout(keys, [...MOVES, ...ATTACKS]);
  const unitW = Math.min(40, Math.floor((w - 42) / layout.w)), unitH = Math.min(40, Math.floor((h - 10) / layout.h));
  drawKeys(g, keys, layout, x + 34 + (w - 40 - layout.w * unitW) / 2, y + (h - layout.h * unitH) / 2 + 2, unitW, unitH, () => ({}));
}

export const STRIP_UNIT_W = 52;
export const STRIP_UNIT_H = 19;

/** 싸우는 화면 바닥 구석의 작은 공격 키. 누른 키는 밝아지고, 지금 쓸 수 있는 기술은 금색 테두리가 생긴다. */
export function drawKeyStrip(
  g: CanvasRenderingContext2D, keys: GuideKeys, viewW: number, bottom: number, state: (action: GuideAction) => CapState,
): void {
  const layout = guideLayout(keys, ATTACKS);
  const w = Math.round(layout.w * STRIP_UNIT_W);
  drawKeys(g, keys, layout, keys.player === 0 ? 6 : viewW - w - 4, bottom - layout.h * STRIP_UNIT_H, STRIP_UNIT_W, STRIP_UNIT_H, state, 2);
}

type MenuAction = 'confirm' | 'cancel' | 'special';
const MENU_INKS: Record<MenuAction, { fill: string; top: string; edge: string }> = {
  confirm: ATTACK_INKS.grab, cancel: MOVE_INK, special: ATTACK_INKS.special,
};
const MENU_W = 42, MENU_H = 32;

/** 메뉴 화면 아래의 키 안내. 키보드에 놓인 자리대로 붙여 그리고, 그린 폭을 돌려준다. */
export function drawMenuKeys(
  g: CanvasRenderingContext2D, binding: KeyboardBinding, words: ReadonlyArray<readonly [MenuAction, string]>, x: number, y: number,
): number {
  const codes = words.map(([action]) => binding[action][0] ?? '');
  const at = codes.map((code) => SPOTS.get(code));
  const left = Math.min(...at.map((s) => s?.x ?? 0));
  // 같은 줄에 가까이 있을 때만 실제 자리로. 멀리 흩어 놓았으면 차례대로 붙인다.
  const real = at.every((s) => s && s.y === at[0]!.y && s.x - left < 4) && new Set(at.map((s) => s!.x)).size === at.length;
  let far = 0;
  words.forEach(([action, word], i) => {
    const slot = real ? at[i]!.x - left : i;
    far = Math.max(far, slot + 1);
    keycap(g, shortKey(codes[i]), word, MENU_INKS[action], x + slot * MENU_W, y, MENU_W - 2, MENU_H, {});
  });
  return far * MENU_W;
}

/** 메뉴 화면 아래의 작은 키 이름표. 그린 폭을 돌려준다. */
export function drawKeyHint(g: CanvasRenderingContext2D, codes: readonly string[], word: string, x: number, y: number): number {
  let cx = x;
  for (const code of codes) {
    const label = shortKey(code);
    const w = Math.max(14, dotTextWidth(label, 11) + 6);
    box(g, cx, y, w, 14, MOVE_INK.edge);
    box(g, cx, y, w, 12, MOVE_INK.fill);
    glyph(g, label, cx + w / 2, y + 7, 11, w - 2, DOT.white);
    cx += w + 2;
  }
  text(g, word, cx + 2, y + 7 - Math.round(dotTextHeight(word, 11) / 2), { size: 11, color: DOT.white });
  return cx + 2 + dotTextWidth(word, 11) - x;
}
