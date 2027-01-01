import { tr } from '../../i18n';
import { ROUTES, SHORT_NAMES } from '../../data/story';
import { STAGES, getCharacter, getStage } from '../../data';
import type { AssetLoader } from '../AssetLoader';
import { PORTRAIT_SIZE, dotSprites } from './DotSprites';
import { STAGE_THUMBS, board, tabRow } from './PixelScreens';
import { DOT, DOT_K_UI, box, inDotGrid, panel, text, textCenter, title } from './PixelStyle';
import { drawSunStone } from './StoryShow';

const W = 640, H = 360;
const CARD_W = 194, CARD_H = 212, CARD_Y = 72;

export interface ArcadeSelectView {
  loader: AssetLoader;
  /** 카드 0~2 또는 그 아래 단추(3부터). */
  index: number;
  routes: ReadonlyArray<{ cleared: boolean; won: number }>;
  buttons: string[];
  time: number;
}

/** 세 주인공 가운데 이야기를 고르는 화면. */
export function drawArcadeSelect(g: CanvasRenderingContext2D, view: ArcadeSelectView): void {
  const sprites = dotSprites(view.loader);
  inDotGrid(g, DOT_K_UI, (c) => {
    board(c, view.loader, 'stage', DOT.shade);
    box(c, 0, 0, W, H, 'rgba(18, 13, 28, 0.5)');
    box(c, 0, 0, W, 62, 'rgba(18, 13, 28, 0.86)');
    text(c, '태양의 돌을 찾아서', 24, 14, { size: 20, color: DOT.gold });
    const whole = view.routes.every((route) => route.cleared);
    text(c, whole ? '조각을 모두 찾았어요! 이야기는 언제든 다시 할 수 있어요' : '주인공을 골라 조각을 찾아 주세요', 24, 42, { size: 12, color: DOT.white });
    if (whole) drawSunStone(c, 590, 31, null, true, view.time);
    else ROUTES.forEach((_, i) => {
      const x = 498 + i * 46;
      if (view.routes[i].cleared) drawSunStone(c, x + [-9, 0, 9][i], 31 + [5, -10, 5][i], i, false, 0);
      else textCenter(c, '?', x, 31, { size: 20, color: DOT.dim });
    });

    ROUTES.forEach((route, i) => {
      const x = 15 + i * (CARD_W + 14), selected = view.index === i, state = view.routes[i];
      const middle = x + CARD_W / 2;
      panel(c, x, CARD_Y, CARD_W, CARD_H, { fill: selected ? DOT.panel : DOT.deep, top: selected ? DOT.gold : DOT.stone, border: selected ? DOT.gold : DOT.ink });
      if (selected) box(c, x + 2, CARD_Y + 2, CARD_W - 4, 2, DOT.gold);
      textCenter(c, route.title, middle, CARD_Y + 18, { size: 16, color: selected ? DOT.gold : DOT.white });
      textCenter(c, route.note, middle, CARD_Y + 36, { size: 11, color: DOT.dim, max: CARD_W - 12 });
      const ground = CARD_Y + 154;
      box(c, x + 14, ground - 2, CARD_W - 28, 3, DOT.ink);
      sprites.request(route.hero);
      const walk = selected ? Math.floor(view.time * 10) : 0;
      sprites.drawState(c, route.hero, selected ? 'walk' : 'idle', walk, middle, ground, 1);
      // 네 판 가운데 어디까지 이겼는지.
      route.fights.forEach((_, n) => {
        const done = state.cleared || n < state.won, px = middle - 54 + n * 30;
        if (n) box(c, px - 14, CARD_Y + 168, 14, 2, DOT.stone);
        box(c, px, CARD_Y + 162, 16, 14, DOT.ink);
        box(c, px + 1, CARD_Y + 163, 14, 12, done ? DOT.gold : DOT.panelTop);
        if (n === route.fights.length - 1) box(c, px + 6, CARD_Y + 166, 4, 6, done ? DOT.ink : DOT.p1);
      });
      const label = state.cleared ? (state.won ? tr('다시 하는 중 · {0}판부터', state.won + 1) : '조각을 찾았어요!') : state.won ? tr('이어하기 · {0}판부터', state.won + 1) : '처음부터';
      textCenter(c, label, middle, CARD_Y + 187, { size: 11, color: state.cleared ? DOT.gold : DOT.white });
      textCenter(c, `${tr(state.cleared ? '열림' : '깨면')}: ${route.unlocks.map((id) => tr(SHORT_NAMES[id])).join('·')}`, middle, CARD_Y + 202, { size: 11, color: DOT.moss });
    });
    box(c, 0, 292, W, 68, 'rgba(18, 13, 28, 0.86)');
    tabRow(c, view.buttons.map((label) => ({ label })), view.index - ROUTES.length, W / 2, 300, 26);
    textCenter(c, '좌우로 고르기 · 아래로 이야기 다시 보기 · 확인 선택', W / 2, 344, { size: 11, color: DOT.dim });
  });
}

export interface UnlockView { loader: AssetLoader; stages: string[]; characters: string[]; time: number }

/** 새로 열린 경기장이나 공룡을 보여 준다. */
export function drawUnlockScreen(g: CanvasRenderingContext2D, view: UnlockView): void {
  const sprites = dotSprites(view.loader);
  inDotGrid(g, DOT_K_UI, (c) => {
    board(c, view.loader, 'stage', DOT.shade);
    box(c, 0, 0, W, H, 'rgba(18, 13, 28, 0.88)');
    // 가운데서 천천히 도는 빛살.
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2 + view.time * 0.4;
      for (let d = 90; d < 330; d += 6) box(c, Math.round(W / 2 + Math.cos(angle) * d), Math.round(178 + Math.sin(angle) * d * 0.6), 3, 3, 'rgba(242, 193, 78, 0.28)');
    }
    const friends = view.characters.length > 0;
    title(c, friends ? '새 친구가 열렸어요!' : view.stages.some((id) => getStage(id).hidden) ? '숨은 경기장이 열렸어요!' : '새 경기장이 열렸어요!', W / 2, 46, 36, DOT.white, { align: 'center', two: DOT.gold, rim: 3 });
    const pop = Math.max(0, Math.round(26 * (1 - view.time / 0.25)));
    if (friends) view.characters.forEach((id, i) => {
      const x = W / 2 + (i - (view.characters.length - 1) / 2) * 196;
      sprites.request(id);
      box(c, x - 46, 253, 92, 3, 'rgba(0, 0, 0, 0.5)');
      if (!sprites.drawState(c, id, 'victory', 0, x, 256 + pop, 1)) box(c, x - PORTRAIT_SIZE / 2, 180, PORTRAIT_SIZE, PORTRAIT_SIZE, DOT.panel);
      textCenter(c, getCharacter(id).name, x, 274, { size: 13, color: DOT.white });
    });
    else view.stages.forEach((id, i) => {
      const x = W / 2 + (i - (view.stages.length - 1) / 2) * 200, order = STAGES.findIndex((stage) => stage.id === id);
      panel(c, x - 92, 116 + pop, 184, 118, { fill: DOT.ink, top: DOT.gold, border: DOT.gold });
      const thumbs = view.loader.image(STAGE_THUMBS);
      // 미니 사진(56×34)을 정수 3배로 키운다.
      if (thumbs) c.drawImage(thumbs, order * 56, 0, 56, 34, x - 84, 124 + pop, 168, 102);
      else box(c, x - 84, 124 + pop, 168, 102, getStage(id).placeholderColor);
      textCenter(c, getStage(id).name, x, 254, { size: 16, color: DOT.white });
    });
    textCenter(c, '대전에서도 고를 수 있어요', W / 2, 306, { size: 13, color: DOT.dim });
    if (Math.floor(view.time * 2.5) % 2 === 0) textCenter(c, '확인 버튼으로 계속', W / 2, 332, { size: 12, color: DOT.white });
  });
}
