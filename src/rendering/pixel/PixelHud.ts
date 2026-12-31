/**
 * 전투 HUD 도트 버전 — 체력바·이름표·초상·게이지·라운드 점·타이머·감정.
 *
 * 전투 화면은 아트 1px = 화면 4px 계약(2026-10-29)을 그대로 쓴다. HUD도 같은 격자,
 * 480×270 아트 좌표 위에 그린다. 둥근 막대·그라디언트 없이 4px 블록 눈금으로 채운다.
 *
 * 기존판(공개 베타)과 같은 정보를 같은 자리에 둔다 — 도트판이 더 낮으면 안 된다(정종길 님 8108869):
 *  - 라운드 승수 점은 0승에서도 보이도록 8아트px + 어두운 테두리 + 밝은 빈 색을 쓴다.
 *  - 감정은 얼굴 아이콘 + 문구(활기·보통·지침)를 함께 쓴다.
 *  - 게이지가 꽉 차면 '특수기 준비' 문구를 게이지 옆에 쓴다.
 */
import type { Action } from '../../input/actions';
import type { Fighter } from '../../combat/Fighter';
import { MAX_METER, ROUNDS_TO_WIN, SHOVE_COST } from '../../core/constants';
import { EMOTION_LABELS, emotionFor, type Emotion } from '../../combat/emotion';
import { drawKeyStrip, type GuideKeys } from './KeyGuide';
import type { DotSpritesApi } from './DotSprites';
import { DOT, DOT_K_BATTLE, box, dither, dotTextHeight, inDotGrid, outline, panel, text, textCenter } from './PixelStyle';

export interface HudView {
  result?: string;
  intro?: boolean;
  trail?: readonly number[];
  versus?: boolean;
  remapped?: boolean;
  /** 바닥에 보여 줄 키 안내. 지금 누르고 있는지도 알려 준다. */
  guides?: ReadonlyArray<{ keys: GuideKeys; held: (action: Action) => boolean }>;
  p1: Fighter;
  p2: Fighter;
  timeLeft: number;
  difficulty: 'easy' | 'normal';
  assist: boolean;
  sprites: DotSpritesApi;
}

const VIEW_W = 480;
const VIEW_H = 270;
/** Upper limit, not a painted band. Messages share the meter row. */
export const HUD_BAND_H = 24;

/** 라운드 점: 8아트px(=화면 32px) 정사각형 + 1px 테두리 — 기존판 24px 원보다 크다. */
export const ROUND_PIP_SIZE = 8;
export const ROUND_PIP_GAP = 4;
/** 0승 점도 배경과 구분되게 밝은 빈 색을 쓴다(예전 hpBack은 띠 색과 거의 같았다). */
export const ROUND_PIP_EMPTY = DOT.stone;
export const ROUND_PIP_WON = DOT.gold;
/** 라운드 점이 놓이는 행(아트 px). 이름표 줄과 같은 높이다. */
export const ROUND_PIP_Y = 14;
/** 라운드 점 묶음이 붙는 x(체력바 안쪽 끝 = 1P 198 / 2P 282에서 시작). */
const PIP_ANCHOR = 210;

/** 게이지가 꽉 찼을 때만 나오는 문구. */
export const SPECIAL_READY_LABEL = '특수기 준비';

/** 감정 문구의 도트 팔레트 색(기존 EMOTION_COLORS와 같은 의미: 활기=초록·보통=노랑·지침=주황). */
export const EMOTION_DOT_COLORS: Record<Emotion, string> = {
  energetic: DOT.hp,
  steady: DOT.gold,
  tired: DOT.p1,
};

export interface EmotionMark { emotion: Emotion; label: string; color: string }

/** 체력 비율 → 감정 3단계(문구·색). 기존판과 같은 기준(0.6 / 0.3)을 쓴다. */
export function emotionMark(healthRatio: number): EmotionMark {
  const emotion = emotionFor(healthRatio);
  return { emotion, label: EMOTION_LABELS[emotion], color: EMOTION_DOT_COLORS[emotion] };
}

export interface PipRect { x: number; y: number; w: number; h: number; filled: boolean }

/**
 * 라운드 승수 점의 자리. 1P는 체력바 안쪽(가운데 쪽) 끝에, 2P는 반대쪽에 같은 모양으로 놓는다.
 * 좌표를 순수 함수로 빼 두어 "0승에서도 보이는가"를 테스트가 직접 검사한다.
 */
export function roundPipRects(wins: number, mirrored: boolean): PipRect[] {
  const step = ROUND_PIP_SIZE + ROUND_PIP_GAP;
  const span = ROUNDS_TO_WIN * ROUND_PIP_SIZE + (ROUNDS_TO_WIN - 1) * ROUND_PIP_GAP;
  const start = mirrored ? VIEW_W - PIP_ANCHOR : PIP_ANCHOR - span;
  return Array.from({ length: ROUNDS_TO_WIN }, (_, i) => ({
    x: mirrored ? start + (ROUNDS_TO_WIN - 1 - i) * step : start + i * step,
    y: ROUND_PIP_Y,
    w: ROUND_PIP_SIZE,
    h: ROUND_PIP_SIZE,
    filled: i < wins,
  }));
}

/** 4px 블록 눈금 막대(도트). 오른쪽 정렬이면 오른쪽에서 채운다. */
function blockBar(
  g: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  ratio: number, color: string, mirrored: boolean,
  trail = 0,
): void {
  box(g, x, y, w, h, DOT.ink);
  box(g, x + 1, y + 1, w - 2, h - 2, DOT.hpBack);
  const clamped = Math.max(0, Math.min(1, ratio));
  const inner = w - 2;
  const filled = Math.round(inner * clamped);
  const lost = Math.round(inner * trail) - filled;
  if (lost > 0) box(g, mirrored ? x + 1 + inner - filled - lost : x + 1 + filled,
    y + 1, lost, h - 2, DOT.p1);
  const block = 4;
  const count = Math.floor(filled / block);
  for (let i = 0; i < count; i++) {
    const bx = mirrored ? x + 1 + inner - (i + 1) * block : x + 1 + i * block;
    box(g, bx, y + 1, block - 1, h - 2, color);
  }
  // 남은 자투리도 한 블록(끝이 뚝 끊겨 보이지 않게).
  const rest = filled - count * block;
  if (rest > 0) {
    const bx = mirrored ? x + 1 + inner - filled : x + 1 + count * block;
    box(g, bx, y + 1, rest, h - 2, color);
  }
}

function portrait(
  g: CanvasRenderingContext2D,
  sprites: DotSpritesApi,
  id: string,
  x: number, y: number, size: number,
  alternate: boolean,
  accent: string,
): void {
  panel(g, x, y, size, size, { fill: DOT.shade, top: DOT.stone, side: DOT.ink, border: DOT.ink });
  if (!sprites.drawPortrait(g, id, x + 2, y + 2, size - 4, alternate)) {
    box(g, x + 2, y + 2, size - 4, size - 4, DOT.panel);
  }
  box(g, x, y + size - 3, size, 3, accent);
}

/** 라운드 점: 어두운 테두리를 먼저 깔고 안을 채운다(0승 점도 띠와 구분된다). */
function roundPips(g: CanvasRenderingContext2D, wins: number, mirrored: boolean): void {
  for (const pip of roundPipRects(wins, mirrored)) {
    box(g, pip.x, pip.y, pip.w, pip.h, DOT.ink);
    box(g, pip.x + 1, pip.y + 1, pip.w - 2, pip.h - 2, pip.filled ? ROUND_PIP_WON : ROUND_PIP_EMPTY);
    if (pip.filled) box(g, pip.x + 1, pip.y + 1, pip.w - 2, 1, DOT.parchment);
  }
}

export function drawPixelHud(g: CanvasRenderingContext2D, width: number, height: number, view: HudView): void {
  if (width % DOT_K_BATTLE !== 0) return;
  void height;
  const { p1, p2, sprites } = view;
  sprites.request(p1.data.id);
  sprites.request(p2.data.id);

  /** 기준 x를 2P에서 좌우 반전한다(1P 왼쪽 정렬 ↔ 2P 오른쪽 정렬). */
  const edge = (mirrored: boolean, x: number, w = 0): number => (mirrored ? VIEW_W - x - w : x);
  const anchor = (mirrored: boolean, x: number): number => (mirrored ? VIEW_W - x : x);

  inDotGrid(g, DOT_K_BATTLE, (c) => {
    const sides = [
      { fighter: p1, mirrored: false, accent: DOT.p1 },
      { fighter: p2, mirrored: true, accent: DOT.p2 },
    ] as const;

    for (const { fighter, mirrored, accent } of sides) {
      const ratio = fighter.health / fighter.maxHealth;

      // Keep a 48px source crop, drawn at the menu's integer 3x grid.
      if (view.intro) inDotGrid(c, 3, ctx => portrait(ctx, sprites, fighter.data.id, mirrored ? 584 : 4, 32, 52, fighter.useAlternatePalette, accent));

      // 체력: 가운데에서 바깥으로 줄어드는 방향(1P 왼쪽 정렬, 2P 오른쪽 정렬).
      blockBar(c, edge(mirrored, 5, 205), 3, 205, 9, ratio, DOT.hp, mirrored, view.trail?.[fighter.player]);
      // Half-grid lettering leaves the bar's fill and damage trail visible between glyphs.
      inDotGrid(c, DOT_K_BATTLE / 2, ctx => {
        const name = fighter.data.name;
        const x = anchor(mirrored, 9) * 2;
        const y = 15 - Math.floor(dotTextHeight(name, 11) / 2);
        const align = mirrored ? 'right' : 'left';
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (dx || dy) text(ctx, name, x + dx, y + dy, { size: 11, align, color: DOT.ink });
        }
        text(ctx, name, x, y, { size: 11, align, color: DOT.white });
      });

      // 1P/2P 색 표식(체력바 바로 아래 얇은 띠).
      box(c, edge(mirrored, 5, 34), 12, 34, 1, accent);

      // 게이지: 얇은 블록 눈금. 꽉 차면 색이 금색으로 바뀌고 옆에 '특수기 준비'.
      const meterW = 70;
      const ready = fighter.meter >= MAX_METER;
      blockBar(c, edge(mirrored, 5, meterW), 15, meterW, 6, fighter.meter / MAX_METER, ready ? DOT.gold : DOT.moss, mirrored);
      // 절반 눈금: 여기까지 차면 막는 중에 밀쳐낼 수 있다.
      box(c, edge(mirrored, 5, meterW) + meterW / 2 - 1, 14, 2, 8, fighter.meter >= SHOVE_COST ? DOT.white : DOT.stone);

      // 라운드 점: 0승에서도 보이는 점.
      roundPips(c, fighter.roundWins, mirrored);
      const guard = fighter.state === 'guard';
      const label = fighter.punishFrames ? '반격!' : fighter.shoveFrames ? '밀쳐내기' : guard ? '가드'
        : fighter.throwGrace ? '잡기 방어' : fighter.specialFlashFrames && !ready ? '게이지 부족' : '';
      if (label) {
        box(c, edge(mirrored, 80, 64), 12, 64, 12, DOT.ink);
        text(c, label, anchor(mirrored, 112), 13, { size: 9, color: guard && !fighter.punishFrames ? '#89eaff' : DOT.gold, align: 'center' });
      }
    }

    for (const { keys, held } of view.guides ?? []) {
      const f = keys.player === 0 ? p1 : p2;
      const ready = f.isMeterFull();
      drawKeyStrip(c, keys, VIEW_W, VIEW_H - 1, (action) => ({
        down: held(action),
        glow: action === 'special' ? ready : action === 'grab' && f.state === 'guard' && f.meter >= SHOVE_COST,
        dim: action === 'special' && !ready,
      }));
    }

    // Once the clock stops, reuse the gap between the two bars, not the playfield.
    if (view.result) {
      const ko = view.result === 'K.O.';
      panel(c, VIEW_W / 2 - 28, 1, 56, 22, { fill: DOT.ink, top: DOT.stone, side: DOT.ink, border: DOT.gold });
      textCenter(c, view.result, VIEW_W / 2, 12, { size: ko ? 16 : 11, color: ko ? DOT.p1 : DOT.gold });
      return;
    }
    box(c, VIEW_W / 2 - 20, 1, 40, 22, DOT.ink);
    outline(c, VIEW_W / 2 - 20, 1, 40, 22, DOT.stone);
    text(c, `${view.timeLeft}`, VIEW_W / 2, 3, { size: 16, color: DOT.gold, align: 'center' });

  });
}

/**
 * 라운드/승부 연출 글자(ROUND 1 · 시작! · K.O. · 승리)의 도트 버전.
 * 로고 이미지·둥근 띠·회전 대신 판 + 도트 글자만 쓴다.
 */
export function drawPixelCallout(
  g: CanvasRenderingContext2D,
  width: number,
  height: number,
  label: string,
  sub = '',
  color: string = DOT.gold,
): void {
  if (width % DOT_K_BATTLE !== 0) return;
  void height;
  inDotGrid(g, DOT_K_BATTLE, (c) => {
    const w = Math.max(120, label.length * 26 + 40);
    const h = sub ? 54 : 42;
    const x = Math.round(W2 / 2 - w / 2);
    const y = 96;
    panel(c, x, y, w, h, { fill: DOT.ink, top: DOT.stone, side: DOT.ink, border: DOT.gold });
    dither(c, x + 2, y + 2, w - 4, h - 4, DOT.shade, 2);
    text(c, label, W2 / 2, y + 8, { size: 20, color, align: 'center' });
    if (sub) text(c, sub, W2 / 2, y + 34, { size: 8, color: DOT.dim, align: 'center' });
  });
}

const W2 = 480;
