import { tr } from '../../i18n';
import { airName } from '../../combat/air';
import { comboName, type ComboRoute } from '../../combat/combos';
import { getCharacter, getMove } from '../../data';
import { GRABS } from '../../combat/grabs';
import { TRAITS } from '../../combat/traits';
import { buildKeyboardBindings, keyCodeLabel, type KeyMapping } from '../../input/bindings';
import type { AssetLoader } from '../AssetLoader';
import { dotSprites, PORTRAIT_SIZE } from './DotSprites';
import { DOT, DOT_K_UI, box, dotTextWidth, inDotGrid, panel, text, textCenter } from './PixelStyle';

/**
 * 기술표: 단추를 누르는 순서와 나오는 기술 이름.
 * 이름은 연속기 데이터에서 그대로 읽으므로 기술이 바뀌면 표도 같이 바뀐다.
 */
const W = 640;
const H = 360;
const CARD_W = 300;

type Button = 'light' | 'heavy' | 'special' | 'grab' | 'down' | 'dash';
const BUTTONS: Record<Button, { label: string; fill: string; top: string }> = {
  light: { label: '약', fill: '#2f78b8', top: '#7cc4f0' },
  heavy: { label: '강', fill: '#c8482f', top: '#f59a6a' },
  special: { label: '특', fill: '#7a4ab8', top: '#c49af0' },
  grab: { label: '잡', fill: '#3f8a4a', top: '#9ad88a' },
  down: { label: '↓', fill: '#5a4a72', top: '#a08cc0' },
  dash: { label: '→', fill: '#5a4a72', top: '#a08cc0' },
};

/** 첫 장에 싣는 3단 연속기. 약과 강을 어떤 차례로 눌러도 이 가운데 하나가 나온다. */
export const TABLE_ROUTES: readonly ComboRoute[] = ['LLL', 'LLH', 'LHL', 'LHH', 'HLL', 'HLH', 'HHL', 'HHH'];
const ROW = 21;

/** 강공격이 평범한 한 대가 아닌 공룡의 한마디. */
const TIPS: Record<string, string> = {
  tyrannosaurus: '강으로 물었으면 바로 이어 누르기!',
  ankylosaurus: '강은 막기를 부숴요',
  velociraptor: '강을 맞히면 뒤로 튕겨 나와요',
  pachycephalosaurus: '강으로 벽에 부딪치면 어질어질',
  pteranodon: '강을 맞히면 상대를 넘어 날아가요',
  stegosaurus: '강의 골판은 가까이서 맞혀야 이어져요',
};

export interface MoveRow { buttons: Button[]; name: string; best?: boolean; /** 첫 두 단추를 같이 누른다. */ together?: boolean }

/** 첫 장은 연속기, 둘째 장은 특수기·띄우기·잡기. */
export function moveRows(id: string, page = 0): MoveRow[] {
  if (page === 0) {
    return TABLE_ROUTES.map((route) => ({
      buttons: [...route].map((key): Button => (key === 'L' ? 'light' : 'heavy')),
      name: comboName(id, route),
      best: route === 'HHH',
    }));
  }
  return [
    { buttons: ['special'], name: getMove(getCharacter(id).moves.special).name, best: true },
    { buttons: ['light', 'light', 'special'], name: '특수기로 마무리' },
    { buttons: ['down', 'heavy'], name: '띄우기', together: true },
    { buttons: ['down', 'heavy', 'light'], name: airName(id, 'pop'), together: true },
    { buttons: ['down', 'heavy', 'heavy'], name: airName(id, 'end'), best: true, together: true },
    { buttons: ['grab'], name: GRABS[id].name },
    { buttons: ['light', 'heavy'], name: '강타', together: true },
    { buttons: ['dash', 'dash', 'heavy'], name: '대시 공격' },
  ];
}

export interface MovesView {
  loader: AssetLoader;
  /** 보여 줄 공룡(한 장이면 가운데, 두 장이면 나란히). */
  /** hand: 누르는 키를 어느 쪽 것으로 보여 줄지(없으면 player). */
  cards: ReadonlyArray<{ player: 0 | 1; id: string; hand?: 0 | 1 }>;
  keys: KeyMapping;
  /** 몇째 장인지(0부터). */
  page?: number;
  footer: string;
}

function chip(g: CanvasRenderingContext2D, button: Button, x: number, y: number): void {
  const look = BUTTONS[button];
  panel(g, x, y, 22, 20, { fill: look.fill, top: look.top });
  const arrow = button === 'down' || button === 'dash';
  textCenter(g, arrow ? look.label : tr(look.label)[0], x + 11, y + 10, { size: 11, color: DOT.white });
}

function card(g: CanvasRenderingContext2D, view: MovesView, { player, id, hand = player }: MovesView['cards'][number], x: number): void {
  const color = player === 0 ? DOT.p1 : DOT.p2;
  panel(g, x, 38, CARD_W, 288, { fill: DOT.deep, top: color });
  panel(g, x + 8, 46, PORTRAIT_SIZE + 4, PORTRAIT_SIZE + 4, { fill: DOT.panel, top: DOT.stone });
  dotSprites(view.loader).drawPortrait(g, id, x + 10, 48, PORTRAIT_SIZE);

  const left = x + 88;
  text(g, `${player + 1}P`, left, 50, { size: 11, color });
  text(g, getCharacter(id).name, left, 66, { size: 14, color: DOT.gold });
  const trait = TRAITS[id];
  text(g, trait.tag, x + CARD_W - 12 - dotTextWidth(trait.tag, 11), 50, { size: 11, color: DOT.gold });
  // 지금 쓰는 키를 그대로 적는다(설정에서 바꾼 키 포함).
  const binding = buildKeyboardBindings(view.keys)[hand];
  let keyX = left;
  for (const button of ['light', 'heavy', 'special', 'grab'] as const) {
    chip(g, button, keyX, 90);
    const label = keyCodeLabel(binding[button][0] ?? '');
    text(g, label, keyX + 26, 95, { size: 11, color: DOT.white });
    keyX += Math.max(48, 26 + dotTextWidth(label, 11) + 10);
  }

  box(g, x + 10, 124, CARD_W - 20, 1, DOT.stone);
  moveRows(id, view.page).forEach((row, i) => {
    const y = 128 + i * ROW;
    if (i % 2 === 0) box(g, x + 6, y - 1, CARD_W - 12, ROW, DOT.shade);
    const plus = row.together ? 8 : 0;
    row.buttons.forEach((button, k) => chip(g, button, x + 12 + k * 26 + (k ? plus : 0), y));
    if (plus) textCenter(g, '+', x + 40, y + 10, { size: 11, color: DOT.white });
    text(g, row.name, x + 100, y + 3, { size: 14, color: row.best ? DOT.gold : DOT.white });
  });
  const tip = TIPS[id];
  if (!view.page) {
    textCenter(g, '아무 데서나 특을 누르면 특수기로 이어져요', x + CARD_W / 2, tip ? 305 : 311, { size: 11, color: DOT.white });
    if (tip) textCenter(g, tip, x + CARD_W / 2, 318, { size: 11, color: DOT.gold });
    return;
  }
  ([['light', trait.light], ['grab', trait.grab]] as const).forEach(([button, line], i) => {
    text(g, tr(BUTTONS[button].label)[0], x + 14, 299 + i * 13, { size: 11, color: BUTTONS[button].top });
    text(g, line, x + 32, 299 + i * 13, { size: 11, color: DOT.white });
  });
}

export function drawMovesScreen(g: CanvasRenderingContext2D, view: MovesView): void {
  inDotGrid(g, DOT_K_UI, (c) => {
    c.globalAlpha = 0.97;
    box(c, 0, 0, W, H, DOT.ink);
    c.globalAlpha = 1;
    textCenter(c, '기술표', 60, 20, { size: 14, color: DOT.gold });
    textCenter(c, `${(view.page ?? 0) + 1} / 2`, W - 40, 20, { size: 11, color: DOT.gold });
    textCenter(c, view.page ? '상대가 떠 있을 때 바로 누르면 공중에서 이어져요!' : '맞을 때마다 다음 단추를 바로 누르면 이어져요!', W / 2 + 10, 20, { size: 11, color: DOT.white });
    const gap = 12;
    const total = view.cards.length * CARD_W + (view.cards.length - 1) * gap;
    view.cards.forEach((one, i) => card(c, view, one, Math.round((W - total) / 2) + i * (CARD_W + gap)));
    textCenter(c, view.footer, W / 2, 343, { size: 11, color: DOT.dim });
  });
}
