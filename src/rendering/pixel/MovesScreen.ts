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

type Button = 'light' | 'heavy' | 'special' | 'grab';
const BUTTONS: Record<Button, { label: string; fill: string; top: string }> = {
  light: { label: '약', fill: '#2f78b8', top: '#7cc4f0' },
  heavy: { label: '강', fill: '#c8482f', top: '#f59a6a' },
  special: { label: '특', fill: '#7a4ab8', top: '#c49af0' },
  grab: { label: '잡', fill: '#3f8a4a', top: '#9ad88a' },
};

/** 표에 싣는 3단 연속기(쉬운 것부터). */
export const TABLE_ROUTES: readonly ComboRoute[] = ['LLL', 'LLH', 'LHH', 'HHL', 'HHH'];

/** 강공격이 평범한 한 대가 아닌 공룡의 한마디. */
const TIPS: Record<string, string> = {
  tyrannosaurus: '강으로 물었으면 바로 이어 누르기!',
  ankylosaurus: '강은 막기를 부숴요',
  velociraptor: '강을 맞히면 뒤로 튕겨 나와요',
  pachycephalosaurus: '강으로 벽에 부딪치면 어질어질',
  pteranodon: '강을 맞히면 상대를 넘어 날아가요',
  stegosaurus: '강의 골판은 가까이서 맞혀야 이어져요',
};

export interface MoveRow { buttons: Button[]; name: string }

export function moveRows(id: string): MoveRow[] {
  return [
    ...TABLE_ROUTES.map((route) => ({
      buttons: [...route].map((key): Button => (key === 'L' ? 'light' : 'heavy')),
      name: comboName(id, route),
    })),
    { buttons: ['special'], name: getMove(getCharacter(id).moves.special).name },
    { buttons: ['grab'], name: GRABS[id].name },
  ];
}

export interface MovesView {
  loader: AssetLoader;
  /** 보여 줄 공룡(한 장이면 가운데, 두 장이면 나란히). */
  cards: ReadonlyArray<{ player: 0 | 1; id: string }>;
  keys: KeyMapping;
  footer: string;
}

function chip(g: CanvasRenderingContext2D, button: Button, x: number, y: number): void {
  const look = BUTTONS[button];
  panel(g, x, y, 22, 20, { fill: look.fill, top: look.top, side: DOT.ink, border: DOT.ink });
  textCenter(g, look.label, x + 11, y + 10, { size: 11, color: DOT.white });
}

function card(g: CanvasRenderingContext2D, view: MovesView, player: 0 | 1, id: string, x: number): void {
  const color = player === 0 ? DOT.p1 : DOT.p2;
  panel(g, x, 38, CARD_W, 288, { fill: DOT.deep, top: color, side: DOT.ink, border: DOT.stone });
  panel(g, x + 8, 46, PORTRAIT_SIZE + 4, PORTRAIT_SIZE + 4, { fill: DOT.panel, top: DOT.stone, side: DOT.ink, border: DOT.ink });
  dotSprites(view.loader).drawPortrait(g, id, x + 10, 48, PORTRAIT_SIZE);

  const left = x + 88;
  text(g, `${player + 1}P`, left, 50, { size: 11, color });
  text(g, getCharacter(id).name, left, 66, { size: 14, color: DOT.gold });
  const trait = TRAITS[id];
  text(g, trait.tag, x + CARD_W - 12 - dotTextWidth(trait.tag, 11), 50, { size: 11, color: DOT.gold });
  // 지금 쓰는 키를 그대로 적는다(어른 설정에서 바꾼 키 포함).
  const binding = buildKeyboardBindings(view.keys)[player];
  let keyX = left;
  for (const button of Object.keys(BUTTONS) as Button[]) {
    chip(g, button, keyX, 90);
    const label = keyCodeLabel(binding[button][0] ?? '');
    text(g, label, keyX + 26, 95, { size: 11, color: DOT.white });
    keyX += Math.max(48, 26 + dotTextWidth(label, 11) + 10);
  }

  box(g, x + 10, 124, CARD_W - 20, 1, DOT.stone);
  moveRows(id).forEach((row, i) => {
    const y = 128 + i * 22;
    if (i % 2 === 0) box(g, x + 6, y - 1, CARD_W - 12, 22, DOT.shade);
    row.buttons.forEach((button, k) => chip(g, button, x + 12 + k * 26, y));
    text(g, row.name, x + 100, y + 3, { size: 14, color: i === 4 ? DOT.gold : DOT.white });
  });
  ([['light', trait.light], ['grab', trait.grab]] as const).forEach(([button, line], i) => {
    text(g, BUTTONS[button].label, x + 14, 285 + i * 13, { size: 11, color: BUTTONS[button].top });
    text(g, line, x + 32, 285 + i * 13, { size: 11, color: DOT.white });
  });
  const tip = TIPS[id];
  if (tip) textCenter(g, tip, x + CARD_W / 2, 317, { size: 11, color: DOT.gold });
}

export function drawMovesScreen(g: CanvasRenderingContext2D, view: MovesView): void {
  inDotGrid(g, DOT_K_UI, (c) => {
    c.globalAlpha = 0.92;
    box(c, 0, 0, W, H, DOT.ink);
    c.globalAlpha = 1;
    textCenter(c, '기술표', 60, 20, { size: 14, color: DOT.gold });
    textCenter(c, '맞을 때마다 다음 단추를 바로 누르면 이어져요!', W / 2 + 30, 20, { size: 11, color: DOT.white });
    const gap = 12;
    const total = view.cards.length * CARD_W + (view.cards.length - 1) * gap;
    view.cards.forEach(({ player, id }, i) => card(c, view, player, id, Math.round((W - total) / 2) + i * (CARD_W + gap)));
    textCenter(c, view.footer, W / 2, 343, { size: 11, color: DOT.dim });
  });
}
