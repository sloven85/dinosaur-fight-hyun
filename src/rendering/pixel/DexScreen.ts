import { language, tr, type Language } from '../../i18n';
import { TRAITS } from '../../combat/traits';
import { GRABS } from '../../combat/grabs';
import { CHARACTERS, getMove, getStage } from '../../data';
import { DEX, type DexEntry } from '../../data/dex';
import { ROUTES } from '../../data/story';
import { WORLD, WORLD_LAND, worldSpot } from '../../data/worldMap';
import type { AssetLoader } from '../AssetLoader';
import { dotSprites, drawFace, type DotSpritesApi } from './DotSprites';
import type { GuideKeys } from './KeyGuide';
import { FACE_INKS, SELECT_CELL, SELECT_FACE, bigDino, board, menuKeys, wrap, type ResultBackdrop } from './PixelScreens';
import { DOT, DOT_K_UI, box, dotTextWidth, inDotGrid, slab, text, textCenter, textLines, title } from './PixelStyle';

/** 공룡 도감. 열두 얼굴에서 공룡을 고르면, 왼쪽에 공룡을 두고 오른쪽에서 설명 네 장을 넘긴다. */
const W = 640, H = 360;
const LEFT = 318, RIGHT = 628;
const CHILD = 1.2;

export const DEX_PAGES = ['소개', '살던 곳', '크기', '게임에서'] as const;

export interface DexView {
  loader: AssetLoader;
  index: number;
  /** 읽고 있는 설명. 아직 공룡을 고르는 중이면 null. */
  page: number | null;
  time: number;
  /** 이름을 부르는 동안 제자리에서 걷는다. */
  walking: boolean;
  background: ResultBackdrop;
  guide?: GuideKeys;
}

export function drawDexScreen(g: CanvasRenderingContext2D, view: DexView): void {
  const picking = view.page === null, sprites = dotSprites(view.loader), one = CHARACTERS[view.index], dex = DEX[one.id];
  for (const { id } of CHARACTERS) sprites.request(id);
  inDotGrid(g, DOT_K_UI, (c) => {
    // 공룡 발이 아래 얼굴 줄 위에 오게 배경을 끌어올린다.
    c.save();
    c.translate(0, -62);
    if (!view.background.renderArt(c, dex.stage, picking ? W / 2 : 150, W)) board(c, view.loader, 'menu', DOT.shade);
    c.restore();
    box(c, 0, 0, W, 42, 'rgba(18, 13, 28, 0.55)');
    title(c, one.name, 14, 22, 25, DOT.white);
    bigDino(c, sprites, one.id, view.walking ? 'walk' : 'idle', Math.floor(view.time * (view.walking ? 9 : 5)), picking ? W / 2 : 148, 236, 1, 4);

    if (view.page === null) title(c, '공룡 도감', RIGHT, 22, 20, DOT.gold, { align: 'right' });
    else {
      slab(c, LEFT - 46, 0, W, 250, 'rgba(18, 13, 28, 0.9)', 0.14);
      tabs(c, view.page, view.time);
    }
    if (view.page === 0) about(c, dex);
    else if (view.page === 1) where(c, dex, view.time);
    else if (view.page === 2) size(c, sprites, one.id, dex);
    else if (view.page === 3) inGame(c, one.id);

    box(c, 0, 246, W, H - 246, DOT.ink);
    CHARACTERS.forEach((character, i) => {
      const x = 38 + i * SELECT_CELL, mine = i === view.index, y = mine ? 252 : 256;
      if (mine) box(c, x - 3, y - 3, SELECT_FACE + 6, SELECT_FACE + 6, DOT.gold);
      box(c, x, y, SELECT_FACE, SELECT_FACE, FACE_INKS[character.id]);
      drawFace(c, sprites, character.id, x, y, SELECT_FACE);
      // 설명을 읽는 동안에는 고른 공룡만 밝다.
      if (!picking && !mine) box(c, x, y, SELECT_FACE, SELECT_FACE, 'rgba(18, 13, 28, 0.72)');
    });
    const used = menuKeys(c, view.guide, [['confirm', picking ? '보기' : '이름'], ['cancel', '뒤로']], 14, 318);
    arrow(c, 268, 331, 'left'); arrow(c, 280, 331, 'right');
    text(c, picking ? '공룡 고르기' : '설명 넘기기', 294, 326, { size: 12 });
    if (used < 300) text(c, `${view.index + 1} / ${CHARACTERS.length}`, RIGHT, 326, { size: 12, color: DOT.gold, align: 'right' });
  });
}

function arrow(c: CanvasRenderingContext2D, x: number, y: number, to: 'left' | 'right'): void {
  for (let i = 0; i < 4; i++) {
    const d = to === 'left' ? i : 3 - i;
    box(c, x - 2 + i, y - d, 1, d * 2 + 1, DOT.gold);
  }
}

function tabs(c: CanvasRenderingContext2D, page: number, time: number): void {
  // 좌우로 넘긴다는 것을 양옆 화살표로 알린다.
  const nudge = Math.floor(time * 2) % 2;
  arrow(c, LEFT - 5 - nudge, 21, 'left'); arrow(c, 632 + nudge, 21, 'right');

  DEX_PAGES.forEach((label, i) => {
    const w = 70, x = LEFT + 4 + i * 77;
    slab(c, x, 10, w, 22, i === page ? DOT.gold : DOT.shade);
    textCenter(c, label, x + w / 2 + 3, 21, { size: 14, color: i === page ? DOT.ink : DOT.dim, max: 58 });
  });
}

function about(c: CanvasRenderingContext2D, dex: DexEntry): void {
  ([['이름 뜻', dex.meaning], ['먹이', dex.food], ['살던 곳', tr('지금의 {0}', dex.place)], ['살던 때', dex.era]] as const).forEach(([label, value], i) => {
    text(c, label, LEFT, 46 + i * 19, { size: 12, color: DOT.gold });
    text(c, value, LEFT + 54, 45 + i * 19, { size: 14 });
  });
  text(c, dex.years, LEFT + 54, 121, { size: 11, color: DOT.dim });
  eraBar(c, dex.mya);
  text(c, '알고 있나요?', LEFT, 178, { size: 12, color: DOT.gold });
  textLines(c, wrap(dex.fact, 13, RIGHT - LEFT - 4), LEFT, 195, { size: 13 }, 4);
}

/** 지도에서 '우리나라'가 있는 곳(경도, 위도). 언어마다 그 말을 쓰는 주요 나라. 이름은 각 사전의 '우리나라'에 같은 차례로, ·로 나눠 적는다. */
export const HOMES: Record<Language, [number, number][]> = {
  ko: [[127.5, 37]], en: [[-84, 35], [-1.5, 52.5]], es: [[-4, 40], [-102, 23]], pt: [[-8, 39.5], [-50, -12]],
  de: [[10, 51]], fr: [[2.5, 47]], ja: [[138, 36]], zh: [[112, 31]], tw: [[112, 31]],
};

/** 지금의 세계 지도에 뼈가 발견된 곳과 우리나라를 찍는다. */
function where(c: CanvasRenderingContext2D, dex: DexEntry, time: number): void {
  const top = 88, pin = (x: number, y: number, ink: string): void => {
    box(c, x - 3, y - 3, 7, 7, DOT.ink); box(c, x - 2, y - 2, 5, 5, ink); box(c, x - 1, y - 2, 2, 2, DOT.white);
  };
  title(c, tr('지금의 {0}', dex.place), LEFT, 54, 20, DOT.white, { rim: 0 });
  text(c, dex.land, LEFT, 71, { size: 13, color: DOT.gold });
  box(c, LEFT - 2, top - 2, WORLD.width + 4, WORLD.height + 4, DOT.ink);
  box(c, LEFT, top, WORLD.width, WORLD.height, '#1f5c8c');
  WORLD_LAND.forEach((runs, y) => {
    for (const [x, w] of runs) { box(c, LEFT + x, top + y + 1, w, 1, '#17456b'); box(c, LEFT + x, top + y, w, 1, y % 2 ? '#7fae62' : '#86b668'); }
  });
  const names = tr('우리나라').split('·');
  HOMES[language()].forEach((place, i) => {
    const home = worldSpot(...place), hx = LEFT + home.x, hy = top + home.y;
    pin(hx, hy, DOT.p2);
    mapLabel(c, names[i], hx, hy + 12, DOT.p2);
  });
  const spots = dex.spots.map(([lon, lat]) => worldSpot(lon, lat));
  // 물결처럼 퍼지는 네모로 눈에 띄게 한다.
  const mid = spots[0], wave = 5 + Math.floor((time * 1.2 % 1) * 9);
  for (const [dx, dy, w, h] of [[-wave, -wave, wave * 2 + 1, 1], [-wave, wave, wave * 2 + 1, 1], [-wave, -wave, 1, wave * 2 + 1], [wave, -wave, 1, wave * 2 + 1]]) {
    box(c, LEFT + mid.x + dx, top + mid.y + dy, w, h, DOT.gold);
  }
  for (const { x, y } of spots) pin(LEFT + x, top + y, DOT.p1);
  textLines(c, '빨간 점은 뼈가 발견된 곳이에요.\n공룡이 살던 때는 땅 모양이 지금과 달랐어요.', LEFT, 210, { size: 12, color: DOT.dim }, 5);
}

function mapLabel(c: CanvasRenderingContext2D, label: string, x: number, y: number, ink: string): void {
  const w = Math.round(dotTextWidth(label, 10)) + 8, half = Math.ceil(w / 2);
  x = Math.max(LEFT + half, Math.min(LEFT + WORLD.width - half, x)); // 지도 밖으로 나가지 않게
  box(c, x - Math.round(w / 2), y - 6, w, 13, ink);
  textCenter(c, label, x, y + 0.5, { size: 10, color: '#ffffff' });
}

/** 공룡 시대 띠. 왼쪽이 더 옛날이다. */
const ERAS = [['트라이아스기', 252, 201, '#7a4a3a'], ['쥐라기', 201, 145, '#3f6e4a'], ['백악기', 145, 66, '#3d5f8c']] as const;
function eraBar(c: CanvasRenderingContext2D, mya: number): void {
  const at = (value: number): number => LEFT + Math.round((252 - value) / 186 * (RIGHT - LEFT));
  for (const [label, from, to, ink] of ERAS) {
    box(c, at(from), 148, at(to) - at(from) - 1, 18, ink);
    textCenter(c, label, (at(from) + at(to)) / 2, 157, { size: 11, color: DOT.white });
  }
  const x = at(mya);
  box(c, x - 1, 143, 3, 8, DOT.gold);
  box(c, x - 4, 139, 9, 3, DOT.gold); box(c, x - 3, 142, 7, 2, DOT.gold);
}

function size(c: CanvasRenderingContext2D, sprites: DotSpritesApi, id: string, dex: DexEntry): void {
  title(c, dex.sizeLabel, LEFT, 55, 22, DOT.white, { rim: 0 });
  text(c, dex.sizeNote, LEFT, 74, { size: 13, color: DOT.gold });
  // 공룡과 어린이를 같은 자로 잰다.
  const ground = 222, room = RIGHT - LEFT, unit = Math.min((room - 24) / (dex.length + 1.4), 116 / dex.height, 52);
  const child = CHILD * unit, left = LEFT + Math.round(child * 0.5) + 14;
  // 자는 꼬리 끝에서 0으로 시작한다.
  for (let m = 0; left + m * unit <= RIGHT; m++) {
    const big = unit > 30 || m % 5 === 0;
    box(c, left + Math.round(m * unit), ground + 2, 1, big ? 6 : 3, big ? DOT.white : DOT.dim);
  }
  box(c, LEFT, ground, room, 2, DOT.dim);
  const step = unit > 30 ? 1 : 5;
  for (let m = 0; left + m * unit <= RIGHT - 8; m += step) text(c, `${m}m`, left + Math.round(m * unit), ground + 11, { size: 9, color: DOT.dim, align: 'center' });
  drawChild(c, LEFT + Math.round(child * 0.25) + 2, ground, child);
  shadow(c, sprites, id, left, ground, dex.length * unit, dex.height * unit);
  text(c, '노란 그림은 키 120cm 어린이', RIGHT, 94, { size: 10, color: DOT.dim, align: 'right' });
}

/** 서 있는 어린이. tall은 키(아트 px). */
function drawChild(c: CanvasRenderingContext2D, x: number, ground: number, tall: number): void {
  const px = (part: number): number => Math.max(1, Math.round(tall * part)), head = px(0.24), body = px(0.38), leg = Math.max(1, Math.round(tall) - head - body);
  const top = ground - head - body - leg, limb = px(0.09), wide = px(0.24);
  box(c, x - Math.floor(head / 2), top, head, head, DOT.gold);
  box(c, x - Math.floor(wide / 2), top + head, wide, body, DOT.gold);
  box(c, x - Math.floor(wide / 2), ground - leg, limb, leg, DOT.gold);
  box(c, x - Math.floor(wide / 2) + wide - limb, ground - leg, limb, leg, DOT.gold);
  if (tall > 30) for (const side of [-1, 1]) box(c, x + side * Math.round(wide / 2 + limb / 2) - Math.floor(limb / 2), top + head + 1, limb, px(0.3), DOT.gold);
}

let pad: HTMLCanvasElement | undefined;
/** 게임 그림은 머리가 크고 키가 커서, 진짜 길이와 높이에 맞춰 눌러 그린다. */
function shadow(c: CanvasRenderingContext2D, sprites: DotSpritesApi, id: string, x: number, ground: number, w: number, h: number): void {
  const frame = sprites.frameSize(id);
  if (!frame || typeof document === 'undefined') return;
  const sheet = (pad ??= document.createElement('canvas'));
  sheet.width = frame.w; sheet.height = frame.h;
  const g = sheet.getContext('2d');
  if (!g) return;
  sprites.drawState(g, id, 'idle', 0, frame.x, frame.y, 1);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = FACE_INKS[id];
  g.fillRect(0, 0, frame.w, frame.h);
  c.save();
  c.imageSmoothingEnabled = false;
  c.drawImage(sheet, x, ground - Math.round(h), Math.round(w), Math.round(h));
  c.restore();
}

/** 이야기에서 이 공룡을 만나는 곳. */
function storyPlace(id: string): string {
  const route = ROUTES.find((one) => one.hero === id);
  if (route) return '주인공';
  const fight = ROUTES.flatMap((one) => one.fights).find((one) => one.rival === id);
  return fight ? tr('{0}에서 만나요', getStage(fight.stage).name) : '';
}

function inGame(c: CanvasRenderingContext2D, id: string): void {
  const one = CHARACTERS.find((character) => character.id === id)!, trait = TRAITS[id];
  const w = Math.round(dotTextWidth(trait.tag, 16)) + 28;
  slab(c, LEFT, 44, w, 24, DOT.p1);
  textCenter(c, trait.tag, LEFT + w / 2 + 3, 56, { size: 16, color: '#ffffff' });
  ([['약공격', trait.light], ['강공격', getMove(one.moves.heavy).name], ['특수기', getMove(one.moves.special).name], ['잡기', GRABS[id].name], ['이야기', storyPlace(id)]] as const)
    .forEach(([label, value], i) => {
      text(c, label, LEFT, 84 + i * 22, { size: 12, color: DOT.gold, max: 54 });
      text(c, value, LEFT + 60, 83 + i * 22, { size: 14, max: 250 });
    });
  textLines(c, '기술과 울음소리는 상상해서 만들었어요.\n진짜 공룡의 소리는 아무도 몰라요.', LEFT, 206, { size: 11, color: DOT.dim }, 5);
}
