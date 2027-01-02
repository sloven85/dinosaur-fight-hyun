/**
 * 메뉴 화면들 — 타이틀·모드·공룡 고르기·경기장 고르기·대결·결과·설정·일시정지.
 *
 * 좌표는 640×360 아트 px이고 화면에는 3배(1920×1080)로 그려진다.
 * 테두리 상자 대신 비스듬한 띠와 글씨 크기로 고른 것을 보여 준다. 키 안내는 키보드에 놓인 자리대로 그린다.
 */
import { tr } from '../../i18n';
import { SHORT_NAMES } from '../../data/story';
import { SKINS, SKIN_GOALS, resolveLooks, type Look, type SkinId } from '../../data/skins';
import { CHARACTERS, getMove, getStage, type CharacterData } from '../../data';
import { TRAITS } from '../../combat/traits';
import type { AssetLoader } from '../AssetLoader';
import { drawKeyCard, drawMenuKeys, type GuideKeys } from './KeyGuide';
import { dotSprites, drawFace, type DotSpritesApi } from './DotSprites';
import type { SpriteState } from './SpeciesSprite';
import { drawVsActor, drawVsBackdrop, drawVsMark, vsShake } from './VsShow';
import { drawNameTag, nameTagWidth, wifi } from './NetMarks';
import { drawSunStone } from './StoryShow';
import { renderDotBackdropArt } from './PixelStageFallback';
import {
  DOT, DOT_K_UI, box, dither, dotTextWidth, linePieces, drawUiBoard, inDotGrid, slab, text, textCenter, textLines, title, uiBoard, type UiBoard,
} from './PixelStyle';

const W = 640;
const H = 360;

export interface MenuTab { label: string }

/** 보드가 없을 때: 같은 팔레트의 밤 하늘 + 능선(도트). */
export function fallbackBackdrop(g: CanvasRenderingContext2D, tint: string): void {
  box(g, 0, 0, W, H, DOT.deep);
  for (let y = 0; y < H; y += 4) {
    box(g, 0, y, W, 2, y % 8 === 0 ? DOT.shade : tint);
  }
  dither(g, 0, 150, W, 210, DOT.ink, 4);
}

export function board(g: CanvasRenderingContext2D, loader: AssetLoader, name: UiBoard, tint: string): void {
  const image = uiBoard(loader, name);
  if (image) drawUiBoard(g, image);
  else fallbackBackdrop(g, tint);
}

/** 판 폭에 맞춰 글자를 자른다(말줄임 없이 마지막 글자만 제거 — 글자 겹침 방지). */
export function clipText(value: string, size: number, maxWidth: number): string {
  let out = tr(value);
  if (dotTextWidth(out, size) <= maxWidth) return out;
  while (out.length > 1 && dotTextWidth(`${out}…`, size) > maxWidth) out = out.slice(0, -1);
  return `${out}…`;
}

/** 가로 메뉴. 고른 것만 노란 띠 위에 크게 쓴다. */
export function tabRow(
  g: CanvasRenderingContext2D,
  items: MenuTab[],
  index: number,
  cx: number,
  y: number,
  height = 28,
): void {
  const size = Math.round(height * 0.62);
  const widths = items.map((item) => Math.max(84, dotTextWidth(item.label, size) + 40));
  let x = Math.round(cx - widths.reduce((a, b) => a + b, 0) / 2);
  items.forEach((item, i) => {
    const w = widths[i], selected = i === index;
    if (selected) slab(g, x - height * 0.18, y, w, height, DOT.gold);
    title(g, item.label, x + w / 2, y + height / 2, selected ? size : size - 2, selected ? DOT.ink : DOT.dim, { align: 'center', rim: 0 });
    x += w;
  });
}

/** 세로 메뉴. 고른 줄은 화면 왼쪽 끝에서 뻗어 나온 노란 띠가 된다. */
export function listRows(g: CanvasRenderingContext2D, items: string[], index: number, x: number, y: number, right: number, rowH: number, size: number): void {
  items.forEach((label, i) => {
    const cy = y + i * rowH + rowH / 2, selected = i === index, h = Math.round(rowH * 0.8);
    if (selected) slab(g, -20, Math.round(cy - h / 2), right + 20, h, DOT.gold);
    title(g, label, x, cy, selected ? Math.round(size * 1.2) : size, selected ? DOT.ink : DOT.dim, { rim: 0 });
  });
}

/** 왼쪽의 비스듬한 메뉴 판과 두 줄 띠. */
export function sidePlate(g: CanvasRenderingContext2D, right: number): void {
  slab(g, -130, 0, right + 130, H, DOT.ink, 0.28);
  slab(g, right + 7, 0, 7, H, DOT.p1, 0.28);
  slab(g, right + 18, 0, 3, H, DOT.gold, 0.28);
}

/** 공룡을 정수 화면 배율로 키워 그린다(grain = 도트 한 칸의 화면 px). 그림이 아직이면 false. */
export function bigDino(
  g: CanvasRenderingContext2D, sprites: DotSpritesApi, id: string, state: SpriteState, step: number,
  x: number, ground: number, facing: 1 | -1, grain: number, look: Look = false,
): boolean {
  sprites.request(id);
  const zoom = grain / DOT_K_UI;
  box(g, x - 36 * zoom, ground - 3, 72 * zoom, 4, 'rgba(0, 0, 0, 0.4)');
  g.save();
  g.scale(zoom, zoom);
  const drawn = sprites.drawState(g, id, state, step, x / zoom, ground / zoom, facing, look);
  g.restore();
  return drawn;
}

/** 숨 쉬는 그림의 순번. */
const breath = (time: number): number => Math.floor(time * 5);

// --- 타이틀 ---

export interface TitleView {
  loader: AssetLoader;
  padHint: string;
  p1: string;
  p2: string;
  sound: string;
  time?: number;
}

/** 제목이 떨어져 찍히는 순간(초). */
const LOGO_LANDS = 0.55;

/** 세 주인공이 태양의 돌 앞에 선 그림. 그림 위에서는 불티와 돌의 반짝임만 움직인다. */
export function drawTitleScreen(g: CanvasRenderingContext2D, view: TitleView): void {
  const time = view.time ?? 9;
  inDotGrid(g, DOT_K_UI, (c) => {
    // 제목이 찍힐 때 땅이 잠깐 울린다.
    const since = time - LOGO_LANDS, jolt = since > 0 && since < 0.24 ? (Math.floor(since * 25) % 2 ? 2 : -2) : 0;
    box(c, 0, 0, W, H, '#140b1c');
    c.save();
    c.translate(0, jolt);
    const art = uiBoard(view.loader, 'title');
    if (art) drawUiBoard(c, art);
    // 태양의 돌에서 햇살 알갱이가 퍼져 나간다.
    for (let i = 0; i < 30; i++) {
      const life = (time * (0.1 + (i % 4) * 0.03) + i * 0.137) % 1, angle = Math.PI * (1.02 + 0.96 * ((i * 0.618) % 1));
      const far = 128 + life * 190, size = life > 0.7 ? 1 : 1 + (i % 3 === 0 ? 1 : 0);
      box(c, Math.round(319 + Math.cos(angle) * far), Math.round(128 + Math.sin(angle) * far), size, size, i % 2 ? DOT.gold : DOT.white);
    }
    // 화산에서 튀는 불티.
    for (let i = 0; i < 9; i++) {
      const life = (time * 0.45 + i / 9) % 1;
      box(c, Math.round(562 + (i - 4) * 5 * life), Math.round(94 - Math.sin(life * 2.6) * (18 + (i % 3) * 7)), 2, 2, i % 2 ? '#ff7a2e' : DOT.gold);
    }
    c.restore();

    // 아래 어두운 자리: 제목과 메뉴.
    const fall = Math.min(1, Math.max(0, (time - 0.25) / (LOGO_LANDS - 0.25)));
    if (fall > 0) title(c, '다이노 파이터즈', W / 2, Math.round(287 - 330 * (1 - fall * fall)), 54, DOT.white, { align: 'center', two: DOT.gold, rim: 4, drop: 4 });
    if (since > 0 && since < 0.08) box(c, 0, 0, W, H, 'rgba(255, 246, 220, 0.5)');
    // 제목이 떨어진 뒤 천천히 깜빡인다.
    if (since > 0.3 && since % 1.2 < 0.85) title(c, '아무거나 눌러서 시작!', W / 2, 327, 19, DOT.white, { align: 'center', rim: 3 });
    text(c, `1P ${tr(view.p1)}  ·  2P ${tr(view.p2)}  ·  ${tr(view.sound)}`, 12, 346, { size: 9, color: DOT.dim });
    text(c, clipText(view.padHint, 9, 330), W - 12, 346, { size: 9, color: DOT.dim, align: 'right' });
  });
}

// --- 모드 선택 ---

export interface ModeView {
  loader: AssetLoader;
  options: string[];
  index: number;
  hint: string;
  time?: number;
  guide?: GuideKeys;
}

export function drawModeScreen(g: CanvasRenderingContext2D, view: ModeView): void {
  const sprites = dotSprites(view.loader);
  inDotGrid(g, DOT_K_UI, (c) => {
    board(c, view.loader, 'menu', DOT.shade);
    box(c, 0, 0, W, H, 'rgba(18, 13, 28, 0.3)');
    const time = view.time ?? 0;
    if (view.index === 0) storyArt(c, sprites, time);
    else if (view.index === 4) dexArt(c, sprites, time);
    else if (view.index === 5) settingsArt(c, time);
    else duelArt(c, sprites, time, view.index === 1);
    if (view.index === 3) wifi(c, 456, 190, 4, time);
    sidePlate(c, 200);
    title(c, '메인 메뉴', 26, 28, 24, DOT.white, { rim: 0 });
    listRows(c, view.options, view.index, 32, 50, 262, 34, 20);
    textLines(c, wrap(view.hint, 12, 170), 26, 262, { size: 12 }, 6);
    menuKeys(c, view.guide, [['confirm', '고르기'], ['cancel', '뒤로']], 26, 314);
  });
}

/** 스토리 모드: 세 주인공이 태양의 돌 아래 모였다. */
function storyArt(c: CanvasRenderingContext2D, sprites: DotSpritesApi, time: number): void {
  c.save();
  c.translate(452, 84);
  c.scale(2, 2);
  drawSunStone(c, 0, 0, null, true, time);
  c.restore();
  // 뒷줄에 트리케라와 티라노가 마주 보고, 작은 벨로는 앞줄에서 둘을 번갈아 본다.
  const step = breath(time);
  bigDino(c, sprites, 'triceratops', 'idle', step, 346, 258, 1, 3);
  bigDino(c, sprites, 'tyrannosaurus', 'idle', step + 5, 546, 258, -1, 3);
  bigDino(c, sprites, 'velociraptor', 'idle', step + 3, 456, 338, time % 6 < 3 ? 1 : -1, 3);
}

/** 도감: 열두 마리의 얼굴 카드. 한 장씩 차례로 들썩인다. */
function dexArt(c: CanvasRenderingContext2D, sprites: DotSpritesApi, time: number): void {
  const size = 72, gap = 10, up = Math.floor(time * 2.5) % CHARACTERS.length;
  CHARACTERS.forEach(({ id }, i) => {
    const x = 296 + (i % 4) * (size + gap), y = 58 + Math.floor(i / 4) * (size + gap) - (i === up ? 5 : 0);
    sprites.request(id);
    box(c, x - 3, y - 3, size + 6, size + 6, i === up ? DOT.gold : DOT.ink);
    box(c, x, y, size, size, FACE_INKS[id]);
    drawFace(c, sprites, id, x, y, size);
  });
}

/** 설정: 도는 톱니바퀴와 소리 크기 막대. */
function settingsArt(c: CanvasRenderingContext2D, time: number): void {
  gear(c, 440, 128, 15, time * 0.5, DOT.gold);
  gear(c, 538, 182, 10, -time * 0.75 + 0.2, DOT.p2);
  for (let i = 0; i < 3; i++) {
    const y = 258 + i * 24, at = Math.round(110 + Math.sin(time * 1.3 + i * 2) * 70);
    box(c, 346, y, 224, 8, DOT.ink);
    box(c, 348, y + 2, at, 4, i % 2 ? DOT.p2 : DOT.gold);
    box(c, 344 + at, y - 5, 10, 18, DOT.white);
  }
}

function gear(c: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number, color: string): void {
  const dot = 4, edge = r + 2;
  // 톱니 사이는 각도로 잰다. 한 칸 큰 먹색을 먼저 깔아 테두리로 쓴다.
  const solid = (dx: number, dy: number): boolean => {
    const far = Math.hypot(dx, dy), tooth = Math.cos((Math.atan2(dy, dx) + turn) * 8) > 0;
    return far >= r * 0.36 && far <= (tooth ? r : r * 0.78);
  };
  for (const rim of [true, false]) for (let dy = -edge; dy <= edge; dy++) for (let dx = -edge; dx <= edge; dx++) {
    const on = rim ? solid(dx - 1, dy) || solid(dx + 1, dy) || solid(dx, dy - 1) || solid(dx, dy + 1) : solid(dx, dy);
    if (on) box(c, x + dx * dot, y + dy * dot, dot, dot, rim ? DOT.ink : color);
  }
}

/** 대전: 내 쪽은 빨강, 상대 쪽은 파랑. 1인 대전의 상대는 누가 나올지 모르는 그림자다. */
function duelArt(c: CanvasRenderingContext2D, sprites: DotSpritesApi, time: number, alone: boolean): void {
  slab(c, 200, 0, 228, H, 'rgba(160, 40, 52, 0.62)', 0.28);
  slab(c, 428, 0, 320, H, 'rgba(28, 74, 148, 0.62)', 0.28);
  const step = breath(time), ground = 300;
  bigDino(c, sprites, 'tyrannosaurus', 'idle', step, 356, ground, 1, 3);
  if (alone) {
    shadowDino(c, sprites, 'triceratops', step, 556, ground);
    title(c, '?', 548, 236 + (Math.floor(time * 2) % 2) * 2, 70, DOT.gold, { align: 'center', two: DOT.goldDark, rim: 3 });
  } else bigDino(c, sprites, 'triceratops', 'idle', step, 556, ground, -1, 3, true);
  nameTag(c, '1P', 356, 318, DOT.p1);
  nameTag(c, alone ? '컴퓨터' : '2P', 556, 318, DOT.p2);
  title(c, 'VS', 462, 100, 50, DOT.gold, { align: 'center', two: DOT.goldDark, rim: 3 });
}

function nameTag(c: CanvasRenderingContext2D, label: string, x: number, y: number, color: string): void {
  const w = Math.round(dotTextWidth(label, 18)) + 30;
  slab(c, x - w / 2 - 4, y, w, 26, color);
  textCenter(c, label, x, y + 13, { size: 18, color: '#ffffff' });
}

let shadowPad: HTMLCanvasElement | undefined;
/** 몸 모양만 보이는 그림자 공룡. */
function shadowDino(c: CanvasRenderingContext2D, sprites: DotSpritesApi, id: string, step: number, x: number, ground: number): void {
  if (typeof document === 'undefined') return;
  const pad = (shadowPad ??= Object.assign(document.createElement('canvas'), { width: 260, height: 220 })), g = pad.getContext('2d');
  if (!g) return;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, 260, 220);
  sprites.request(id);
  sprites.drawState(g, id, 'idle', step, 130, 210, -1);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#0c1830';
  g.fillRect(0, 0, 260, 220);
  c.drawImage(pad, x - 130, ground - 210);
}

/** 키보드로 하는 사람에게만 키보드 모양 안내를 보여 준다. 패드는 단추 자리를 말로 적는다. */
export function menuKeys(c: CanvasRenderingContext2D, keys: GuideKeys | undefined, words: Parameters<typeof drawMenuKeys>[2], x: number, y: number): number {
  if (!keys) return 0;
  if (!keys.pad) return drawMenuKeys(c, keys.binding, words, x, y);
  const at = { confirm: '아래', cancel: '오른쪽', special: '위' };
  const line = words.map(([action, word]) => `${tr(at[action])} ${tr(word)}`).join('   '), w = dotTextWidth(line, 11);
  // 오른쪽 사람 것은 화면 끝에 맞춘다.
  text(c, line, x > W / 2 ? W - 14 - w : x, y + 12, { size: 11, color: DOT.dim });
  return w;
}

/** 아주 단순한 도트 줄바꿈. */
export function wrap(value: string, size: number, maxWidth: number): string {
  const lines: string[] = [];
  let line = '';
  for (const piece of linePieces(tr(value))) {
    const candidate = line + piece;
    if (dotTextWidth(candidate, size) > maxWidth && line) {
      lines.push(line);
      line = piece.trimStart();
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

// --- 캐릭터 선택 ---

export interface SelectPickView {
  cursor: number;
  locked: boolean;
  /** 공룡을 정하고 고르는 중인 색(SKINS 순서). 아직 공룡을 고르는 중이면 없음. */
  skin?: number;
  /** 이 공룡에게 아직 열리지 않은 색(SKINS 순서). */
  lockedSkins?: readonly boolean[];
  /** 맨 앞의 랜덤 칸을 가리킨다. */
  random?: boolean;
  /** 아직 아무것도 가리키지 않는 쪽(1인 대전의 컴퓨터). */
  hidden?: boolean;
  /** 1~5 눈금. */
  speed: number;
  power: number;
  toughness: number;
}

export interface SelectView {
  loader: AssetLoader;
  /** 고를 수 있는 공룡. 적지 않으면 원래 열둘이다. */
  roster?: readonly CharacterData[];
  picks: [SelectPickView, SelectPickView];
  settings: string[];
  twoPlayer: boolean;
  /** 1인 대전: 지금 고르는 쪽(0은 내 공룡, 1은 컴퓨터 공룡). */
  choosing?: 0 | 1;
  /** 아직 아케이드로 열지 않은 칸(roster 순서). */
  locked?: readonly boolean[];
  /** 잠긴 칸을 가리킬 때 여는 방법. */
  lockNote?: string;
  guides: readonly GuideKeys[];
  time?: number;
  /** 온라인 대전: 두 사람 이름과 이 기기의 사람이 맡은 쪽. */
  online?: { names: [string, string]; me: 0 | 1 };
}

/** 아래 얼굴 줄에서 한 칸의 폭과 얼굴 크기. */
export const SELECT_CELL = 47;
export const SELECT_FACE = 43;

export const FACE_INKS: Record<string, string> = {
  tyrannosaurus: '#4c7a4e', triceratops: '#8c6a3a', velociraptor: '#a8542a', spinosaurus: '#2c7280', ankylosaurus: '#7a5230', stegosaurus: '#5c8a44',
  carnotaurus: '#8c2f2f', pachycephalosaurus: '#6d6660', therizinosaurus: '#6e4d80', dilophosaurus: '#8f8a2c', brachiosaurus: '#527f95', pteranodon: '#5b4a9a',
  parasaurolophus: '#6e5c2c',
};

/** 난이도·도움은 1인 대전에서만 적용된다. 2인 대전에서는 그 사실을 그대로 적는다. */
export function selectSettingsChip(settings: readonly string[], twoPlayer: boolean): string {
  const difficulty = settings[0] ?? '난이도 보통';
  const assist = settings[1] ?? '도움 꺼짐';
  return twoPlayer ? `${tr(settings[2] ?? '2인 대전')} · ${tr('난이도·도움 미적용')}` : `${tr(difficulty)} · ${tr(assist)}`;
}

export function drawSelectScreen(g: CanvasRenderingContext2D, view: SelectView): void {
  const sprites = dotSprites(view.loader), { roster = CHARACTERS } = view;
  // 확장팩 공룡까지 한 줄에 들어가게 칸을 조금 좁힌다.
  const cell = roster.length > CHARACTERS.length ? 44 : SELECT_CELL, face = cell - SELECT_CELL + SELECT_FACE, mid = Math.floor(face / 2);
  for (const character of roster) sprites.request(character.id);
  const time = view.time ?? 0;

  inDotGrid(g, DOT_K_UI, (c) => {
    board(c, view.loader, 'menu', DOT.shade);
    box(c, 0, 0, W, H, 'rgba(18, 13, 28, 0.55)');
    slab(c, -160, 0, 420, 250, '#7a1f2c', 0.3);
    slab(c, 420, 0, 460, 250, '#173f7d', 0.3);

    const looks = resolveLooks(
      [view.picks[0].cursor, view.picks[1].cursor].map(String) as [string, string],
      view.picks.map((pick) => SKINS[hiddenSkin(pick, pick.skin) ? 0 : pick.skin ?? 0].id) as [SkinId, SkinId],
    );
    view.picks.forEach((pick, player) => {
      const left = player === 0, facing = left ? 1 : -1, x = left ? 140 : W - 140;
      if (pick.hidden) {
        title(c, '?', x, 140, 110, '#2f63b0', { align: 'center' });
        return;
      }
      if (pick.random) {
        title(c, '?', x, 140, 110, DOT.gold, { align: 'center', two: DOT.goldDark });
        title(c, '랜덤', left ? 14 : W - 14, 23, 25, DOT.white, { align: left ? 'left' : 'right' });
        return;
      }
      const one = roster[pick.cursor], shut = !!view.locked?.[pick.cursor];
      const align = left ? 'left' : 'right', at = (v: number): number => (left ? v : W - v);
      c.save();
      if (shut) c.globalAlpha = 0.3;
      // 확정하면 포효하는 자세로 바뀐다.
      bigDino(c, sprites, one.id, pick.locked ? 'victory' : 'idle', pick.locked ? 0 : breath(time), x, 240, facing, 4, looks[player]);
      c.restore();
      title(c, one.name, at(14), 23, 25, DOT.white, { align });
      if (shut) {
        drawLock(c, x, 150);
        return;
      }
      if (pick.skin !== undefined) {
        skinRow(c, pick, left, FACE_INKS[one.id]);
        if (pick.lockedSkins?.[pick.skin]) drawLock(c, x, 150);
        if (pick.locked) title(c, '준비!', at(210), 210, 28, DOT.gold, { align: 'center', two: DOT.goldDark });
        return;
      }
      const tag = TRAITS[one.id].tag, tagW = Math.round(dotTextWidth(tag, 12)) + 24;
      const chipX = left ? 12 : W - 18 - tagW;
      slab(c, chipX, 44, tagW, 17, left ? DOT.p1 : DOT.p2);
      textCenter(c, tag, chipX + tagW / 2 + 3, 52.5, { size: 12, color: '#ffffff' });
      ([['빠름', pick.speed], ['힘', pick.power], ['단단함', pick.toughness]] as const).forEach(([label, value], i) => {
        const y = 69 + i * 14;
        text(c, label, at(14), y, { size: 11, color: DOT.white, align, max: 35 });
        for (let n = 0; n < 5; n++) slab(c, left ? 52 + n * 11 : W - 62 - n * 11, y + 1, 9, 8, n < value ? DOT.gold : 'rgba(18, 13, 28, 0.55)', left ? 0.35 : -0.35);
      });
      if (pick.locked) title(c, '준비!', at(left ? 210 : 210), 210, 28, DOT.gold, { align: 'center', two: DOT.goldDark });
    });
    view.online?.names.forEach((name, i) => {
      const half = nameTagWidth(name) / 2 + 12;
      drawNameTag(c, i as 0 | 1, name, i === view.online!.me, i === 0 ? half : W - half, 138);
    });
    if (view.choosing !== undefined && !view.picks[view.choosing].locked) {
      title(c, view.choosing ? '상대 공룡 고르기' : '내 공룡 고르기', W / 2, 84, 20, DOT.white, { align: 'center', two: view.choosing ? DOT.p2 : DOT.p1 });
    }
    title(c, 'VS', W / 2, 128, 42, DOT.gold, { align: 'center', two: DOT.goldDark, rim: 3 });
    textCenter(c, selectSettingsChip(view.settings, view.twoPlayer), W / 2, 176, { size: 9, color: DOT.dim });

    box(c, 0, 246, W, H - 246, DOT.ink);
    [...roster, null].forEach((character, i) => {
      // 랜덤 칸은 번호로는 끝이지만 맨 앞에 놓는다.
      const x = 14 + (character ? i + 1 : 0) * cell, y = 256, mine = view.picks.map((p) => !p.hidden && p.cursor === i);
      const lift = mine[0] || mine[1] ? 4 : 0;
      if (mine[0]) box(c, x - 3, y - 3 - lift, mine[1] ? mid + 4 : face + 6, face + 6, DOT.p1);
      if (mine[1]) box(c, mine[0] ? x + mid + 1 : x - 3, y - 3 - lift, mine[0] ? face - mid + 2 : face + 6, face + 6, DOT.p2);
      box(c, x, y - lift, face, face, character ? FACE_INKS[character.id] : DOT.shade);
      if (!character) title(c, '?', x + face / 2, y + face / 2 - lift, 30, DOT.gold, { align: 'center', two: DOT.goldDark });
      else if (!drawFace(c, sprites, character.id, x, y - lift, face)) textCenter(c, character.name.slice(0, 2), x + mid, y + mid, { size: 14, color: DOT.dim });
      if (view.locked?.[i]) {
        box(c, x, y - lift, face, face, 'rgba(18, 13, 28, 0.78)');
        drawLock(c, x + face / 2, y + face / 2 - lift);
      }
      for (const player of [0, 1]) if (mine[player]) {
        title(c, `${player + 1}P`, mine[0] && mine[1] ? x + mid - 11 + player * 23 : x + mid, 306, 14, player ? DOT.p2 : DOT.p1, { align: 'center', rim: 0 });
      }
    });

    const words = [['confirm', '고르기'], ['cancel', '뒤로'], ['special', '기술표']] as const;
    menuKeys(c, view.guides[0], words, 14, 322);
    if (view.guides[1]) menuKeys(c, view.guides[1], words, W - 14 - 126, 322);
    const pick = roster[view.picks[view.choosing ?? 0].cursor];
    if (view.lockNote) textCenter(c, clipText(view.lockNote, 12, 340), W / 2, 338, { size: 12, color: DOT.gold });
    else if (view.picks.some((one) => one.skin !== undefined && !one.locked && !one.hidden)) textCenter(c, '좌우로 색을 바꾸고 확인을 누르세요', W / 2, 338, { size: 12, color: DOT.white });
    else if (!pick) textCenter(c, '아무 공룡이나 고릅니다', W / 2, 338, { size: 12, color: DOT.white });
    else {
      textCenter(c, clipText(pick.description, 12, view.guides[1]?.pad ? 230 : 320), W / 2, 331, { size: 12, color: DOT.white });
      textCenter(c, tr('특수기 · {0}', getMove(pick.moves.special).name), W / 2, 348, { size: 11, color: DOT.gold });
    }
  });
}

/** 열릴 때까지 무슨 색인지 숨기는 색인지. */
const hiddenSkin = (pick: SelectPickView, skin?: number): boolean => (
  skin !== undefined && !!pick.lockedSkins?.[skin] && !!SKIN_GOALS[SKINS[skin].id]?.secret
);

/** 공룡 이름 아래에 색 열 개를 두 줄로 늘어놓는다. */
function skinRow(c: CanvasRenderingContext2D, pick: SelectPickView, left: boolean, base: string): void {
  const x0 = left ? 14 : W - 14 - 108, now = pick.skin!;
  SKINS.forEach((skin, i) => {
    const x = x0 + (i % 5) * 22, y = 44 + Math.floor(i / 5) * 22, ramp = 'ramp' in skin ? skin.ramp : null;
    if (i === now) box(c, x - 3, y - 3, 24, 24, left ? DOT.p1 : DOT.p2);
    box(c, x - 1, y - 1, 20, 20, i === now ? DOT.white : DOT.ink);
    box(c, x, y, 18, 18, ramp ? ramp[2] : base);
    if (ramp) { box(c, x, y, 18, 5, ramp[3]); box(c, x, y + 13, 18, 5, ramp[1]); }
    if (hiddenSkin(pick, i)) {
      box(c, x, y, 18, 18, DOT.shade);
      title(c, '?', x + 9, y + 9, 14, DOT.gold, { align: 'center', rim: 0 });
    } else if (pick.lockedSkins?.[i]) {
      box(c, x, y, 18, 18, 'rgba(18, 13, 28, 0.45)');
      box(c, x + 5, y + 8, 8, 6, DOT.gold); box(c, x + 6, y + 4, 1, 4, DOT.gold); box(c, x + 11, y + 4, 1, 4, DOT.gold); box(c, x + 6, y + 4, 6, 1, DOT.gold);
    }
  });
  title(c, hiddenSkin(pick, now) ? '???' : SKINS[now].name, left ? 14 : W - 14, 99, 17, DOT.gold, { align: left ? 'left' : 'right' });
}

/** 새 색이 열렸다고 어느 화면에서든 위에 잠깐 알린다. */
export function drawSkinNews(g: CanvasRenderingContext2D, news: { characterId: string; skin: string }): void {
  const skin = SKINS.find((one) => one.id === news.skin), who = SHORT_NAMES[news.characterId];
  if (!skin) return;
  inDotGrid(g, DOT_K_UI, (c) => {
    slab(c, W / 2 - 122, 76, 244, 30, DOT.ink);
    slab(c, W / 2 - 119, 79, 238, 24, DOT.p1);
    if ('ramp' in skin) { box(c, W / 2 - 99, 82, 18, 18, DOT.ink); box(c, W / 2 - 98, 83, 16, 16, skin.ramp[2]); box(c, W / 2 - 98, 83, 16, 5, skin.ramp[3]); }
    textCenter(c, tr('{0} 새 색이 열렸어요! {1}', who, skin.name), W / 2 + 12, 91, { size: 13, color: DOT.white });
  });
}

/** 자물쇠. */
export function drawLock(c: CanvasRenderingContext2D, x: number, y: number): void {
  box(c, x - 6, y - 10, 12, 10, DOT.ink); box(c, x - 5, y - 9, 10, 9, DOT.stoneLight); box(c, x - 3, y - 7, 6, 7, DOT.ink);
  box(c, x - 9, y - 2, 18, 13, DOT.ink); box(c, x - 8, y - 1, 16, 11, DOT.gold); box(c, x - 8, y + 7, 16, 3, DOT.goldDark);
  box(c, x - 1, y + 2, 2, 5, DOT.ink);
}

// --- 경기장 선택 ---

export interface StageView {
  loader: AssetLoader;
  stages: ReadonlyArray<{ id: string; name: string; tint: string; locked?: boolean; hidden?: boolean }>;
  /** 경기장 수와 같으면 위쪽 랜덤 칸을 가리킨다. */
  index: number;
  time?: number;
  /** 고른 경기장의 큰 배경. */
  background?: ResultBackdrop;
  guide?: GuideKeys;
}

/** 미니 사진 띠(scripts/build-stage-thumbs.py, 경기장 데이터 순서). */
export const STAGE_THUMBS = 'dev-art/ui/stage_thumbs.png';
const STAGE_THUMB_W = 56;
const STAGE_THUMB_H = 34;

/** 지도 그림에서 싸울 수 있는 8곳(정글·화산·꽃밭·설원·해변·늪·동굴·사막)과, 아래 줄에 가리지 않게 지도를 올리는 높이. 박물관은 오른쪽 끝 구름 뒤에 숨긴다. */
const STAGE_SPOTS = [[134, 129], [316, 133], [300, 176], [480, 134], [567, 222], [420, 254], [246, 222], [211, 249]] as const;
const MAP_UP = 8;
/** 지도 오른쪽 위 구름의 윗선(x 578부터 한 점씩). 물음표를 구름 뒤에 숨길 때 구름을 다시 덮는다. */
const CLOUD_X = 578;
const CLOUD_TOPS = [43, 42, 41, 41, 41, 41, 37, 37, 37, 34, 34, 32, 32, 31, 31, 30, 30, 30, 30, 30, 30, 32, 32, 32, 33, 34, 32, 28, 28, 27, 26, 22, 22, 22, 20, 18, 18, 17, 16, 16];

export function drawStageScreen(g: CanvasRenderingContext2D, view: StageView): void {
  inDotGrid(g, DOT_K_UI, (c) => {
    if (!view.loader.image(STAGE_THUMBS)) void view.loader.loadImage(STAGE_THUMBS);
    const thumbs = view.loader.image(STAGE_THUMBS), random = view.index >= view.stages.length, picked = view.stages[view.index] ?? { id: '', name: '랜덤', tint: DOT.shade };
    // 숨은 경기장은 열기 전까지 이름도 그림도 알려 주지 않는다.
    const secret = !!picked.locked && !!picked.hidden, name = secret ? '???' : picked.name;
    // 고른 경기장을 화면 가득 보여 준다. 받는 동안에는 미니 사진 빛깔로 채운다.
    // 아래 줄에 가려지는 바닥이 보이게 조금 올린다.
    c.save();
    c.translate(0, -40);
    if (random || !view.background?.renderArt(c, picked.id, W / 2, W)) {
      box(c, 0, 0, W, H, picked.tint);
      box(c, 0, 0, W, H, 'rgba(18, 13, 28, 0.35)');
    }
    c.restore();
    if (picked.locked) box(c, 0, 0, W, H, secret ? DOT.deep : 'rgba(18, 13, 28, 0.7)');

    // 랜덤을 가리키면 공룡 나라 지도가 펼쳐지고, 곳곳에서 물음표가 차례로 통통 뛴다.
    if (random) {
      c.save();
      c.translate(0, -MAP_UP);
      board(c, view.loader, 'stage', picked.tint);
      c.restore();
      STAGE_SPOTS.forEach(([x, y], i) => {
        const hop = Math.max(0, Math.sin((view.time ?? 0) * 3 - i * 0.7)) * 7;
        title(c, '?', x, Math.round(y - MAP_UP - hop), 26, DOT.gold, { align: 'center', two: DOT.goldDark });
      });
      // 박물관은 아직 비밀. 구름 뒤에서 물음표가 살짝 올라왔다 내려간다.
      const time = view.time ?? 0, peek = Math.round(Math.max(0, Math.sin(time * 1.2)) * 5);
      title(c, '?', 597, 21 - peek, 24, DOT.gold, { align: 'center', two: DOT.goldDark });
      const map = uiBoard(view.loader, 'stage');
      if (map) CLOUD_TOPS.forEach((top, i) => c.drawImage(map, CLOUD_X + i, top, 1, 56 - top, CLOUD_X + i, top - MAP_UP, 1, 56 - top));
    }
    const rx = W / 2 - 42;
    box(c, rx - 3, 9, 90, 46, random ? DOT.gold : DOT.shade);
    box(c, rx, 12, 84, 40, DOT.deep);
    title(c, '?', rx + 17, 32, 28, DOT.gold, { align: 'center', two: DOT.goldDark });
    title(c, '랜덤', rx + 54, 32, 19, DOT.white, { align: 'center', rim: 0, max: 50 });
    slab(c, -20, 16, 210, 28, DOT.ink);
    title(c, '경기장 고르기', 18, 30, 19, DOT.white, { rim: 0, max: 166 });
    const nameW = dotTextWidth(name, 38) + 70;
    slab(c, -20, 206, nameW + 20, 50, DOT.ink);
    slab(c, nameW + 5, 206, 7, 50, DOT.gold);
    title(c, name, 26, 231, 38, picked.locked ? DOT.dim : DOT.gold, { rim: 0, two: picked.locked ? undefined : DOT.goldDark });
    if (picked.locked) {
      drawLock(c, nameW + 40, 230);
      text(c, secret ? '숨은 경기장! 스토리 모드 엔딩을 보면 열려요' : '스토리 모드에서 이 경기장 상대를 이기면 열려요', nameW + 62, 226, { size: 13, color: DOT.white, max: W - nameW - 70 });
    }

    box(c, 0, 268, W, H - 268, DOT.ink);
    view.stages.forEach((stage, i) => {
      const x = 17 + i * 61, selected = i === view.index, y = selected ? 274 : 278;
      box(c, x - 2, y - 3, STAGE_THUMB_W + 4, STAGE_THUMB_H + 6, selected ? DOT.gold : DOT.shade);
      if (thumbs) c.drawImage(thumbs, i * STAGE_THUMB_W, 0, STAGE_THUMB_W, STAGE_THUMB_H, x, y, STAGE_THUMB_W, STAGE_THUMB_H);
      else box(c, x, y, STAGE_THUMB_W, STAGE_THUMB_H, stage.tint);
      if (stage.locked) {
        box(c, x, y, STAGE_THUMB_W, STAGE_THUMB_H, stage.hidden ? DOT.deep : 'rgba(18, 13, 28, 0.75)');
        drawLock(c, x + STAGE_THUMB_W / 2, y + STAGE_THUMB_H / 2);
      }
    });
    menuKeys(c, view.guide, [['confirm', '고르기'], ['cancel', '뒤로']], 14, 324);
    if (random) {
      textCenter(c, '아무 데서나 싸우기', W / 2, 331, { size: 14, color: DOT.white });
      textCenter(c, '아래를 누르면 직접 골라요', W / 2, 348, { size: 11, color: DOT.dim });
    }
  });
}

// --- VS ---

export interface VsView {
  loader: AssetLoader;
  p1: { id: string; name: string; look?: Look };
  p2: { id: string; name: string; look?: Look };
  stage: string;
  stageId: string;
  background?: ResultBackdrop;
  guides: readonly GuideKeys[];
  /** 화면에 들어온 뒤 흐른 시간(초). */
  time: number;
  status: string;
}

export function drawVsScreen(g: CanvasRenderingContext2D, view: VsView): void {
  const sprites = dotSprites(view.loader);
  sprites.request(view.p1.id);
  sprites.request(view.p2.id);
  const time = view.time;
  const slide = Math.max(0, 1 - time / 0.4);
  inDotGrid(g, DOT_K_UI, (c) => {
    const shake = vsShake(time);
    c.save();
    c.translate(shake.x, shake.y);
    // 고른 경기장 위에서 마주 선다. 아직 못 받았으면 어두운 도트 판으로 대신한다.
    if (!view.background?.renderArt(c, view.stageId, 0, W)) {
      box(c, -8, -8, W + 16, H + 16, DOT.deep);
      box(c, -8, 120, W + 16, 180, DOT.shade);
    }
    drawVsBackdrop(c, time);
    drawVsActor(c, sprites, view.p1.id, 0, time, view.p1.look);
    drawVsActor(c, sprites, view.p2.id, 1, time, view.p2.look);
    drawVsMark(c, time);
    c.restore();

    slab(c, 200, 0, 240, 24, DOT.ink, 0);
    title(c, view.stage, W / 2, 12, 15, DOT.gold, { align: 'center', rim: 0 });
    for (const keys of view.guides) drawKeyCard(c, keys, keys.player === 0 ? 8 : W - 316, 30, 308, 92);

    box(c, 0, 304, W, H - 304, 'rgba(18, 13, 28, 0.86)');
    const off = Math.round(slide * slide * 280);
    title(c, view.p1.name, 16 - off, 322, 24, DOT.white, { two: '#ff9a8a', max: 236 });
    title(c, view.p2.name, W - 16 + off, 322, 24, DOT.white, { align: 'right', two: '#9ad0ff', max: 236 });
    textCenter(c, '막는 중에 잡기를 누르면 밀쳐내요', W / 2, 344, { size: 11, color: DOT.gold });
    textCenter(c, clipText(view.status, 11, 200), W / 2, 318, { size: 11, color: DOT.dim });
  });
}

// --- 결과 ---

/** 결과 화면에서 승자가 서는 지면선(아트 px) — 배경 레이어의 standLine(298)과 같은 행. */
export const RESULT_GROUND_Y = 298;
/** 아래 선택 띠의 위쪽 경계. 승자 발(298) 아래에서 시작해 배경을 가리지 않는다. */
const RESULT_DOCK_TOP = 300;

/** 결과 화면 뒤에 깔 도트 배경(경기장 3레이어). 없으면 어두운 도트 판으로 대신한다. */
export interface ResultBackdrop {
  renderArt(g: CanvasRenderingContext2D, stage: string, focusX: number, width: number, parallax?: { far: number; mid: number; ground: number }, shade?: number): boolean;
}

export interface ResultView {
  loader: AssetLoader;
  winner: 0 | 1 | null;
  winnerId: string | null;
  winnerLook?: Look;
  /** 승자 종 이름(제목 아래 한 줄). */
  winnerName?: string;
  /** 제목을 '1P 승리' 대신 쓸 때. */
  headline?: string;
  options: string[];
  index: number;
  /** 경기장 id — 결과 화면은 그 무대의 밀림 배경을 이어서 깐다. */
  stage?: string;
  background?: ResultBackdrop;
}

export function drawResultScreen(g: CanvasRenderingContext2D, view: ResultView): void {
  const sprites = dotSprites(view.loader);
  inDotGrid(g, DOT_K_UI, (c) => {
    // 1) 전투가 끝난 경기장의 밀림 배경 3레이어 → 2) 어둡게 눌러 → 3) 승자·문구를 위에.
    const backdrop = view.stage && view.background
      ? view.background.renderArt(c, view.stage, 0, W)
      : false;
    if (!backdrop) {
      // 레이어 아트가 없는 경기장은 전투와 같은 절차적 도트 배경을 이어서 깐다
      // (평평한 판을 깔면 "그 경기장에서 끝난 판"이 아니라 다른 화면처럼 보인다).
      const stage = view.stage ? getStage(view.stage) : null;
      if (stage) {
        renderDotBackdropArt(
          c,
          { id: stage.id, groundY: stage.groundY, placeholderColor: stage.placeholderColor },
          RESULT_GROUND_Y,
        );
      } else {
        fallbackBackdrop(c, DOT.shade);
      }
    }
    // 배경 위에 글자·스프라이트가 묻히지 않게 한 겹 눌러 준다(그라디언트 없이 단색 한 겹).
    box(c, 0, 0, W, H, 'rgba(18, 13, 28, 0.58)');
    box(c, 0, RESULT_DOCK_TOP, W, H - RESULT_DOCK_TOP, DOT.ink);
    const color = view.winner === 0 ? DOT.p1 : view.winner === 1 ? DOT.p2 : DOT.stone;
    const head = view.headline ?? (view.winner === null ? '무승부' : tr('{0} 승리', `${view.winner + 1}P`));
    slab(c, -40, 14, W + 80, 54, 'rgba(18, 13, 28, 0.8)', 0);
    box(c, 0, 66, W, 4, color);
    title(c, head, W / 2, 41, 42, DOT.white, { align: 'center', two: view.winner === null ? DOT.dim : color, rim: 3 });
    if (view.winnerName) title(c, view.winnerName, W / 2, 84, 17, DOT.white, { align: 'center' });

    if (view.winnerId) {
      // 발을 배경 지면선(298)에 맞춘다.
      bigDino(c, sprites, view.winnerId, 'victory', 0, W / 2, RESULT_GROUND_Y, view.winner === 1 ? -1 : 1, 4, view.winnerLook);
    }
    tabRow(c, view.options.map((label) => ({ label })), view.index, W / 2, RESULT_DOCK_TOP + 15, 30);
  });
}

// --- 설정 ---

export interface SettingsView {
  loader: AssetLoader;
  title: string;
  hint: string;
  rows: string[];
  values: string[];
  index: number;
  footer: string;
}

export function drawSettingsScreen(g: CanvasRenderingContext2D, view: SettingsView): void {
  inDotGrid(g, DOT_K_UI, (c) => {
    board(c, view.loader, 'menu', DOT.shade);
    box(c, 0, 0, W, H, 'rgba(18, 13, 28, 0.86)');
    slab(c, -20, 14, 40 + dotTextWidth(view.title, 24) + 40, 36, DOT.p1);
    title(c, view.title, 30, 32, 24, DOT.white, { rim: 0 });
    text(c, clipText(view.hint, 12, 400), W - 24, 28, { size: 12, color: DOT.dim, align: 'right' });

    // 줄이 많은 키 설정 화면도 아래 안내 줄을 넘지 않게 좁힌다.
    const rowH = Math.min(22, Math.floor(236 / view.rows.length));
    view.rows.forEach((label, i) => {
      const y = 62 + i * rowH, cy = y + (rowH - 2) / 2, selected = i === view.index;
      if (selected) slab(c, 30, y, 574, rowH - 2, DOT.gold);
      const ink = selected ? DOT.ink : DOT.white;
      textCenterY(c, clipText(label, 13, 270), 52, cy, selected ? ink : DOT.dim, 'left');
      textCenterY(c, view.values[i] ?? '', 588, cy, ink, 'right');
    });
    textCenter(c, clipText(view.footer, 12, 560), W / 2, 318, { size: 12, color: DOT.gold });
    textCenter(c, '좌우로 값 바꾸기  ·  확인  ·  취소로 뒤로', W / 2, 340, { size: 11, color: DOT.dim });
  });
}

function textCenterY(c: CanvasRenderingContext2D, value: string, x: number, cy: number, color: string, align: 'left' | 'right'): void {
  text(c, value, x, cy - 6, { size: 13, color, align });
}

// --- 일시정지 ---

export interface PauseView {
  loader: AssetLoader;
  items: string[];
  index: number;
  title: string;
  detail: string;
  confirming: string | null;
  confirmIndex: number;
  guides: readonly GuideKeys[];
}

/** 일시정지 화면에 적는 요령: [누르는 법, 나오는 것]. */
const PAUSE_TIPS: ReadonlyArray<readonly [string, string]> = [
  ['막는 중에 잡기', '밀쳐내기 (게이지 절반)'],
  ['맞기 직전에 막기', '딱 막고 반격'],
  ['약 + 강 같이', '강타'],
  ['→→  /  ←←', '대시  /  역대시'],
  ['대시 중에 약 / 강', '대시 공격'],
  ['↓ + 강', '띄우기'],
];

export function drawPauseScreen(g: CanvasRenderingContext2D, view: PauseView): void {
  inDotGrid(g, DOT_K_UI, (c) => {
    box(c, 0, 0, W, H, 'rgba(18, 13, 28, 0.72)');
    sidePlate(c, 214);
    title(c, view.title, 24, 34, 27, DOT.white, { rim: 0 });
    if (view.detail) textLines(c, wrap(view.detail, 12, 190), 24, 56, { size: 12, color: DOT.p1 }, 3);
    if (view.confirming) {
      title(c, view.confirming, 24, 92, 16, DOT.gold, { rim: 0 });
      textLines(c, '정말 나갈까요?\n지금 판은 사라져요', 24, 112, { size: 12 }, 6);
      listRows(c, ['아니오', '네'], view.confirmIndex, 32, 170, 240, 42, 20);
    } else listRows(c, view.items, view.index, 24, 88, 266, 42, 17);

    const single = view.guides.length === 1;
    view.guides.forEach((keys, i) => drawKeyCard(c, keys, 322, single ? 54 : 14 + i * 98, 308, 92));
    const y0 = single ? 176 : 220;
    PAUSE_TIPS.forEach(([how, what], i) => {
      const y = y0 + i * 22;
      box(c, 300, y - 4, 330, 20, i % 2 ? 'rgba(18, 13, 28, 0.55)' : 'rgba(47, 36, 70, 0.75)');
      text(c, how, 312, y, { size: 12, color: DOT.gold });
      text(c, what, 446, y, { size: 12 });
    });
  });
}
