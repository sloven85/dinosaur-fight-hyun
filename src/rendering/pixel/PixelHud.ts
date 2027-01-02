/**
 * 전투 정보 — 얼굴·이름·체력·게이지·이긴 판·남은 시간·키 안내, 그리고 라운드 글자.
 * 640×360 격자에 비스듬한 띠로 그린다. 1P 자리를 정하고 2P는 거울처럼 뒤집는다.
 */
import { SHORT_NAMES } from '../../data/story';
import type { Action } from '../../input/actions';
import type { Fighter } from '../../combat/Fighter';
import { MAX_METER, ROUNDS_TO_WIN, SHOVE_COST } from '../../core/constants';
import { EMOTION_LABELS, emotionFor, type Emotion } from '../../combat/emotion';
import { drawKeyStrip, type GuideKeys } from './KeyGuide';
import { drawFace, type DotSpritesApi } from './DotSprites';
import { DOT, DOT_K_UI, box, dotTextWidth, inDotGrid, slab, title } from './PixelStyle';

/** 이름이 이보다 넓으면 짧은 이름을 쓴다. 그 옆에 알림말이 들어갈 자리를 남긴다. */
const NAME_W = 165;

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

const VIEW_W = 640;
const VIEW_H = 360;
/** 전투 정보가 차지하는 위쪽 높이. */
export const HUD_BAND_H = 58;
const LEAN = 0.5;
const BAR = { x: 44, y: 11, w: 238, h: 17 } as const;
const METER = { x: 48, y: 30, w: 122, h: 8 } as const;

export const ROUND_PIP_SIZE = 9;
export const ROUND_PIP_GAP = 4;
export const ROUND_PIP_EMPTY = DOT.stone;
export const ROUND_PIP_WON = DOT.gold;
export const ROUND_PIP_Y = 30;
/** 이긴 판 표시의 안쪽 끝. */
const PIP_ANCHOR = 276;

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

/** 1P 자리에 그릴 띠. 2P면 좌우로 뒤집는다. */
function side(g: CanvasRenderingContext2D, mirrored: boolean, x: number, y: number, w: number, h: number, color: string): void {
  if (w <= 0) return;
  // slab은 위쪽이 오른쪽으로 밀리므로, 뒤집을 때는 기울기도 반대로 준다.
  if (mirrored) slab(g, VIEW_W - x - w, y, w, h, color, -LEAN);
  else slab(g, x, y, w, h, color, LEAN);
}

/** 체력이 줄수록 초록 → 노랑 → 빨강. */
const HP_INKS: Record<Emotion, readonly [string, string]> = {
  energetic: [DOT.hp, '#c4ff8a'], steady: [DOT.gold, '#ffe9a0'], tired: [DOT.hpLow, '#ffb09a'],
};

export function drawPixelHud(g: CanvasRenderingContext2D, width: number, _height: number, view: HudView): void {
  if (width % DOT_K_UI !== 0) return;
  const { p1, p2, sprites } = view;
  sprites.request(p1.data.id);
  sprites.request(p2.data.id);

  inDotGrid(g, DOT_K_UI, (c) => {
    for (const [fighter, mirrored, accent] of [[p1, false, DOT.p1], [p2, true, DOT.p2]] as const) {
      const strip = (x: number, y: number, w: number, h: number, color: string): void => side(c, mirrored, x, y, w, h, color);
      const ratio = Math.max(0, Math.min(1, fighter.health / fighter.maxHealth));
      const inner = BAR.w - 4, lost = Math.max(ratio, Math.min(1, view.trail?.[fighter.player] ?? 0));
      const [fill, shine] = HP_INKS[emotionFor(ratio)];
      strip(BAR.x, BAR.y, BAR.w, BAR.h, DOT.ink);
      strip(BAR.x + 2, BAR.y + 2, inner, BAR.h - 4, DOT.hpBack);
      strip(BAR.x + 2, BAR.y + 2, Math.round(inner * lost), BAR.h - 4, DOT.white);
      strip(BAR.x + 2, BAR.y + 2, Math.round(inner * ratio), BAR.h - 4, fill);
      strip(BAR.x + 7, BAR.y + 2, Math.round(inner * ratio) - 5, 4, shine);

      // 게이지: 절반을 넘으면 막는 중에 밀쳐낼 수 있고, 가득 차면 금색으로 바뀐다.
      const ready = fighter.isMeterFull(), full = METER.w - 2;
      strip(METER.x, METER.y, METER.w, METER.h, DOT.ink);
      strip(METER.x + 1, METER.y + 1, Math.round(full * Math.min(1, fighter.meter / MAX_METER)), METER.h - 2, ready ? DOT.gold : DOT.meter);
      // 끊긴 특수기의 게이지가 반 돌아왔다.
      const back = fighter.refundFrames;
      if (back > 0 && back % 12 < 7) strip(METER.x + 1, METER.y + 1, Math.round(full * Math.min(1, fighter.meter / MAX_METER)), METER.h - 2, DOT.white);
      if (ready) strip(METER.x + 3, METER.y + 1, full - 4, 2, DOT.white);
      strip(METER.x + Math.round(full * SHOVE_COST / MAX_METER), METER.y, 2, METER.h, fighter.meter >= SHOVE_COST ? DOT.white : DOT.stone);

      for (const pip of roundPipRects(fighter.roundWins, mirrored)) {
        box(c, pip.x, pip.y, pip.w, pip.h, DOT.ink);
        box(c, pip.x + 1, pip.y + 1, pip.w - 2, pip.h - 2, pip.filled ? ROUND_PIP_WON : ROUND_PIP_EMPTY);
      }

      const px = mirrored ? VIEW_W - 50 : 6;
      box(c, px, 6, 44, 44, DOT.ink);
      box(c, px + 2, 8, 40, 40, accent);
      drawFace(c, sprites, fighter.data.id, px + 2, 8, 40, fighter.look, mirrored);

      const align = mirrored ? 'right' : 'left', at = (x: number): number => (mirrored ? VIEW_W - x : x);
      const long = fighter.data.name, name = dotTextWidth(long, 15) > NAME_W ? SHORT_NAMES[fighter.data.id] ?? long : long;
      title(c, name, at(55), 48, 15, DOT.white, { align, rim: 1, drop: 1 });
      const guard = fighter.state === 'guard';
      const label = fighter.punishFrames ? '반격!' : fighter.shoveFrames ? '밀쳐내기' : guard ? '가드'
        : back ? '게이지 절반 돌아옴' : fighter.throwGrace ? '잡기 방어' : fighter.specialFlashFrames && !ready ? '게이지 부족' : ready ? SPECIAL_READY_LABEL : '';
      if (label) title(c, label, at(68 + dotTextWidth(name, 15)), 48, 14, guard && !fighter.punishFrames ? '#89eaff' : DOT.gold, { align, rim: 1, drop: 1 });
    }

    for (const { keys, held } of view.guides ?? []) {
      const f = keys.player === 0 ? p1 : p2;
      const ready = f.isMeterFull();
      drawKeyStrip(c, keys, VIEW_W, VIEW_H - 3, (action) => ({
        down: held(action),
        glow: action === 'special' ? ready : action === 'grab' && f.state === 'guard' && f.meter >= SHOVE_COST,
        dim: action === 'special' && !ready,
      }));
    }

    // 시계가 멈추면 같은 자리에 결과를 쓴다.
    if (view.result) title(c, view.result, VIEW_W / 2, 24, view.result === 'K.O.' ? 26 : 16, view.result === 'K.O.' ? DOT.p1 : DOT.gold, { align: 'center' });
    else title(c, `${view.timeLeft}`, VIEW_W / 2, 24, 30, view.timeLeft <= 10 ? '#ffb09a' : DOT.white, { align: 'center', two: view.timeLeft <= 10 ? DOT.p1 : DOT.gold, lean: 0 });
  });
}

/** 라운드·승부 글자. 화면을 가로지르는 비스듬한 띠 위에 크게 쓴다. */
export function drawPixelCallout(g: CanvasRenderingContext2D, width: number, _height: number, label: string, color: string = DOT.gold, y = 104): void {
  if (width % DOT_K_UI !== 0) return;
  inDotGrid(g, DOT_K_UI, (c) => {
    // 글자가 길면 띠가 화면 안에 들어오게 줄인다.
    const size = Math.min(56, Math.floor(56 * 500 / dotTextWidth(label, 56)));
    const h = 62, w = dotTextWidth(label, size) + 110, x = Math.round((VIEW_W - w) / 2 - h * LEAN / 2);
    slab(c, x, y, w, h, 'rgba(18, 13, 28, 0.78)', LEAN);
    slab(c, x - 14, y, 8, h, color, LEAN);
    slab(c, x + w + 6, y, 8, h, color, LEAN);
    title(c, label, VIEW_W / 2, y + h / 2, size, DOT.white, { align: 'center', two: color, rim: 3 });
  });
}
