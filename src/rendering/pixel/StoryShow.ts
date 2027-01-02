import { language, tr } from '../../i18n';
import type { Beat, MapSpot, Pose, PropState, StoryScript } from '../../data/story';
import { ALTAR, SHORT_NAMES } from '../../data/story';
import { CHARACTERS } from '../../data';
import type { AssetLoader } from '../AssetLoader';
import { dotSprites, drawFace } from './DotSprites';
import { drawKeyHint, type GuideKeys } from './KeyGuide';
import { board, fallbackBackdrop, type ResultBackdrop } from './PixelScreens';
import { drawBreeze, drawChill, drawIslePowers, drawMeadow, drawSnowfall, drawSunDust, type World } from './Weather';
import { DOT, DOT_K_UI, box, dotTextWidth, linePieces, inDotGrid, outline, panel, text, textCenter } from './PixelStyle';

const W = 640;
/** 배우의 발이 닿는 바닥(경기장 그림의 지면선). */
const GROUND = 298;
/** 영어는 같은 말에 글자가 더 많이 들어 그만큼 빨리 찍는다. */
const lettersPerSecond = (): number => ({ ko: 30, ja: 36, zh: 20, tw: 20 }[language() as string] ?? 48);
const HOP = 0.36;
/** 말풍선 한 줄과 해설 한 줄의 최대 너비, 글자 크기(아트 px). */
export const LINE_WIDTH = 312;
export const CAPTION_WIDTH = 580;
export const LINE_SIZE = 18;
const LINE_GAP = 23;

/** 입을 크게 벌린 승리 그림의 순번(없으면 0). */
const OPEN_MOUTH: Record<string, number> = { dilophosaurus: 1, pachycephalosaurus: 1, tyrannosaurus: 1 };

interface ActorState { x: number; face: 1 | -1; pose: Pose }
export interface StageState { actors: Record<string, ActorState>; props: Record<string, PropState>; snow: boolean; mirror: boolean }

/** 대본의 처음부터 count번째 박자까지 진행한 무대. 잠깐 비춘 다른 곳(cut)은 그 박자의 끝에서만 나온다. */
export function stateAfter(script: StoryScript, count: number): StageState {
  const last = script.beats[count - 1];
  if (last?.cut) return stateAfter({ ...last.cut, beats: [{ ...last, cut: undefined }] }, 1);
  const actors: Record<string, ActorState> = {};
  for (const [id, one] of Object.entries(script.cast)) actors[id] = { x: one.x, face: one.face, pose: one.pose ?? 'stand' };
  const props = { ...script.props };
  let snow = script.snow ?? false, mirror = script.mirror ?? false;
  for (const beat of script.beats.slice(0, count)) {
    if (beat.cut) continue;
    for (const [id, actor] of Object.entries(actors)) {
      actors[id] = { x: beat.to?.[id] ?? actor.x, face: beat.face?.[id] ?? actor.face, pose: beat.pose?.[id] ?? actor.pose };
    }
    for (const [key, prop] of Object.entries(beat.props ?? {})) {
      if (prop) props[key] = prop; else delete props[key];
    }
    snow = beat.snow ?? snow;
    mirror = beat.mirror ?? mirror;
  }
  return { actors, props, snow, mirror };
}

const moveSeconds = (beat: Beat): number => beat.time ?? 0.6;
export const typingSeconds = (beat: Beat): number => tr(beat.text ?? '').length / lettersPerSecond();

/** 정해진 너비에 맞춰 줄을 바꾼다. */
export function wrapLine(value: string, width = LINE_WIDTH, size = LINE_SIZE): string[] {
  return tr(value).split('\n').flatMap((part) => {
    const lines: string[] = [];
    let line = '';
    for (const piece of linePieces(part)) {
      const next = line + piece;
      if (line && dotTextWidth(next, size) > width) { lines.push(line); line = piece.trimStart(); } else line = next;
    }
    return [...lines, line];
  });
}

/** 줄 수는 그대로 두고 너비를 줄여 고르게 나눈다. 문장이 끝나는 데서 끊기는 쪽을 먼저 고른다. */
export function balancedLines(value: string, width: number): string[] {
  const clean = (lines: string[]): number => lines.slice(0, -1).filter((line) => /[.?!…,。、！？，]$/.test(line)).length;
  let best = wrapLine(value, width);
  for (let narrow = width - 12; narrow > 90; narrow -= 12) {
    const next = wrapLine(value, narrow);
    if (next.length > best.length) break;
    if (clean(next) >= clean(best)) best = next;
  }
  return best;
}

export interface StoryView {
  loader: AssetLoader;
  script: StoryScript;
  index: number;
  /** 이 박자가 시작된 뒤의 시간과 장면 전체 시간(초). */
  beatTime: number;
  time: number;
  /** 취소를 누르고 있는 정도 0~1. */
  skip: number;
  background: ResultBackdrop;
  guides: readonly GuideKeys[];
}

/** index번째 박자의 세계. 깨어나는 박자에서는 힘이 서서히 퍼진다. */
export function worldAt(script: StoryScript, index: number, beatTime: number): World {
  const start = script.whole ? 1 : 0;
  let levels: [number, number, number] = [start, start, start];
  script.beats.slice(0, index + 1).forEach((beat, i) => {
    if (beat.sleep) levels = [0, 0, 0];
    if (beat.wake !== undefined) levels[beat.wake] = i < index ? 1 : Math.min(1, beatTime / moveSeconds(beat));
  });
  return levels;
}

/** 바로 앞에 이어진 다른 곳 장면의 수. 돌아올 때는 그 앞의 무대에서 잇는다. */
function trailingCuts(script: StoryScript, index: number): number {
  let count = 0;
  while (script.beats[index - 1 - count]?.cut) count += 1;
  return count;
}

export function drawStoryScreen(g: CanvasRenderingContext2D, view: StoryView): void {
  const { script, index, beatTime, time } = view;
  const beat = script.beats[index];
  const from = beat.cut ? stateAfter({ ...beat.cut, beats: [] }, 0) : stateAfter(script, index - trailingCuts(script, index)), to = stateAfter(script, index + 1);
  const t = Math.min(1, beatTime / moveSeconds(beat));
  const world = worldAt(script, index, beatTime);

  inDotGrid(g, DOT_K_UI, (c) => {
    const shake = beat.shake && beatTime < 0.35 ? Math.round(5 * (1 - beatTime / 0.35)) * (Math.floor(time * 30) % 2 ? 1 : -1) : 0;
    const drawStage = (): void => {
      c.save();
      if (to.mirror) { c.translate(W, 0); c.scale(-1, 1); }
      if (!view.background.renderArt(c, beat.cut?.stage ?? script.stage, 0, W, undefined, 1 - world[0])) fallbackBackdrop(c, DOT.shade);
      c.restore();
      // 돌이 깨진 뒤로는 어디나 푸르스름하게 식어 있다.
      if (to.snow) drawChill(c, world, -8, 0, W + 16, 360);
      drawSunDust(c, world, time);
      // 용암과 모래밭에는 꽃이 돋지 않는다.
      if (!beat.cut || beat.cut.stage === 'meadow') drawMeadow(c, world, time);
      drawProps(c, view, from, to, t, world, false);
      for (const id of Object.keys(to.actors)) drawActor(c, view, id, beat, from.actors[id], to.actors[id], t);
      drawProps(c, view, from, to, t, world, true);
      drawBreeze(c, world, time);
      // 바람이 깨어나며 눈구름을 밀어낸다.
      if (to.snow) drawSnowfall(c, time, world, W, beat.wake === 2 ? 1 - t : 1);
    };
    c.save();
    c.translate(shake, 0);
    if (beat.map || beat.trip) drawMap(c, view, beat, t, world);
    else drawStage();
    if (beat.closeup) drawCloseup(c, time);

    c.restore();
    if (beat.flash && beatTime < 0.3) {
      c.save(); c.globalAlpha = 0.8 * (1 - beatTime / 0.3);
      box(c, 0, 0, W, 360, DOT.white);
      c.restore();
    }
    box(c, 0, 0, W, 20, DOT.ink);
    drawHints(c, view);
    if (beat.text && !beat.who) drawCaption(c, view, beat.text);
    if (beat.text && beat.who) drawBubble(c, view, beat, beat.who, to.actors[beat.who], to.props.pedestal ? to.props.pedestal.x - ALTAR.half : W);
  });
}

function drawActor(c: CanvasRenderingContext2D, view: StoryView, id: string, beat: Beat, from: ActorState, to: ActorState, t: number): void {
  const sprites = dotSprites(view.loader);
  const { beatTime, time } = view;
  let x = Math.round(from.x + (to.x - from.x) * t), lift = 0;
  const travel = to.x - from.x, moving = Math.abs(travel) > 60 && t < 1;
  // 걸어갈 때는 가는 쪽을 본다(밀려날 때는 그대로).
  const face = moving ? (travel > 0 ? 1 : -1) : to.face;
  let clip: Parameters<typeof sprites.drawState>[2] = 'idle', step = Math.floor(time * 2 + (id.length % 2));
  if (to.pose === 'fly') {
    // 날개를 펴고 접으며 하늘을 가로지른다.
    const flap = Math.floor(time * 7) % 2;
    clip = flap ? 'flail' : 'jump'; step = flap; lift = 118 + Math.round(Math.sin(time * 3) * 7) + flap * 3;
  } else if (to.pose === 'brace') {
    // 고개를 젖혀 벼르며 뒷발로 땅을 찬다.
    const kick = Math.floor(beatTime * 9) % 2;
    clip = kick ? 'light' : 'idle'; step = kick ? 2 : 1;
    drawPuffs(c, x - face * 46, (beatTime * 3) % 1, -face as 1 | -1);
  } else if (to.pose === 'ram') {
    // 달리다가 마지막에 머리부터 뛰어든다.
    const leap = Math.max(0, (t - 0.5) / 0.5);
    clip = leap ? 'strong' : 'walk'; step = leap ? (leap > 0.6 ? 4 : 2) : Math.floor(beatTime * 30);
    lift = Math.round(Math.sin(leap * Math.PI) * 15);
    for (let k = 1; k < 5; k++) box(c, x - face * (40 + k * 16), GROUND - 22 - k * 11, 20 - k * 2, 2, 'rgba(255, 255, 255, 0.6)');
    drawPuffs(c, x - face * 50, t, -face as 1 | -1);
  } else if (to.pose === 'butt') {
    clip = 'strong'; step = beatTime < BONK_STOP + 0.2 ? 5 : beatTime < BONK_STOP + 0.34 ? 6 : 7;
  } else if (moving) { clip = 'walk'; step = Math.floor(time * 16); }
  else if (to.pose === 'roar') { clip = 'victory'; step = OPEN_MOUTH[id] ?? 0; }
  else if (to.pose === 'sad') { clip = 'jump'; step = 3; }
  else if (to.pose === 'reel') { clip = 'hit'; step = 0; }
  else if (to.pose === 'lie') { clip = 'down'; step = 3; }
  else if (to.pose === 'shiver') { step = 1; x += Math.floor(time * 20) % 2; }

  if (beat.hop?.includes(id) && beatTime < HOP * 2) {
    const h = (beatTime % HOP) / HOP;
    lift = Math.round(Math.sin(h * Math.PI) * 18);
    if (to.pose === 'stand' && lift > 5) { clip = 'jump'; step = 1; }
  } else if (beat.who === id && to.pose !== 'lie' && beatTime < typingSeconds(beat)) lift = Math.floor(time * 9) % 2;

  box(c, x - 44, GROUND - 3, 88, 3, 'rgba(0, 0, 0, 0.36)');
  sprites.drawState(c, id, clip, step, x, GROUND - lift, face);

  const mood = beat.emote?.[id];
  // 말하는 배우의 기분은 말풍선에 붙인다.
  if (!mood || (beat.who === id && beat.text)) return;
  const tall = headHeight(id, to.pose);
  const rise = Math.min(1, beatTime / 0.14);
  drawEmote(c, mood, Math.max(20, Math.min(W - 20, x + face * 40)), Math.max(34, GROUND - tall - 18 - Math.round(6 * rise)));
}

/** 박치기가 닿은 채 멈춰 있는 시간(초). */
const BONK_STOP = 0.14;

/** 발을 구르거나 달릴 때 뒤로 이는 흙먼지. age 0~1. */
function drawPuffs(c: CanvasRenderingContext2D, x: number, age: number, way: 1 | -1): void {
  for (let k = 0; k < 5; k++) {
    const size = Math.max(0, 8 - Math.round(age * 6) - (k % 3)), px = Math.round(x + way * (k * 5 + age * (14 + k * 7))), py = Math.round(GROUND - 3 - age * (4 + k * 4));
    if (size > 1) box(c, px - (size >> 1), py - (size >> 1), size, size, k % 2 ? '#cdb98a' : '#efe3bd');
  }
}

/** 이마와 돌이 부딪힌 자리의 불꽃. 굵은 빛살이 터졌다가 바깥으로 흩어진다. */
function drawBonk(c: CanvasRenderingContext2D, x: number, y: number, age: number): void {
  const spread = Math.min(1, age / 0.34);
  // 밑동이 굵고 끝이 뾰족한 빛살. 먹선을 먼저 깔고 그 위에 빛을 얹는다.
  for (const ink of [true, false]) for (let k = 0; k < 9; k++) {
    const angle = (k / 9) * Math.PI * 2 + 0.25, near = 9 + spread * 26, long = (k % 2 ? 24 : 40) * (1 - spread * 0.65), thick = 9 * (1 - spread * 0.55);
    for (let d = 0; d < long; d++) {
      const size = Math.max(1, Math.round(thick * (1 - d / long))) + (ink ? 3 : 0), px = Math.round(x + Math.cos(angle) * (near + d)), py = Math.round(y + Math.sin(angle) * (near + d));
      box(c, px - (size >> 1), py - (size >> 1), size, size, ink ? DOT.ink : d < long * 0.45 ? DOT.white : DOT.gold);
    }
  }
  if (age < BONK_STOP * 0.7) { box(c, x - 13, y - 8, 26, 16, DOT.white); box(c, x - 8, y - 13, 16, 26, DOT.white); box(c, x - 11, y - 11, 22, 22, DOT.white); }
}

/** 하늘 끝에서 반짝: 네 갈래 별이 커졌다 작아진다. age 0~1. */
function drawTwinkle(c: CanvasRenderingContext2D, x: number, y: number, age: number): void {
  const reach = Math.round(Math.sin(Math.min(1, age) * Math.PI) * 20);
  for (let d = 0; d <= reach; d += 2) {
    const size = d < reach * 0.35 ? 4 : 2;
    for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) box(c, x + sx * d - (size >> 1), y + sy * d - (size >> 1), size, size, d < reach * 0.6 ? DOT.white : DOT.gold);
  }
}

/** 발에서 머리 꼭대기까지(아트 px). 고개를 젖히면 조금 더 높다. */
function headHeight(id: string, pose: Pose): number {
  if (pose === 'lie') return 40;
  const stand = Math.round((CHARACTERS.find((one) => one.id === id)?.artHeight ?? 400) / 4);
  return Math.min(158, stand) + (pose === 'roar' || pose === 'reel' ? 14 : 0);
}

const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];
const DROP = ['...#...', '..###..', '..###..', '.#####.', '.#####.', '..###..'];

function drawEmote(c: CanvasRenderingContext2D, mood: string, x: number, y: number): void {
  box(c, x - 12, y - 10, 24, 20, DOT.ink);
  box(c, x - 11, y - 9, 22, 18, DOT.white);
  box(c, x - 3, y + 9, 6, 3, DOT.white);
  const icon = mood === 'heart' ? HEART : mood === 'sweat' ? DROP : null;
  if (!icon) {
    if (mood === '...') for (let i = -1; i <= 1; i++) box(c, x + i * 6 - 1, y - 1, 3, 3, DOT.ink);
    else textCenter(c, mood, x, y, { size: 14, color: mood === '!' ? DOT.p1 : DOT.p2 });
    return;
  }
  icon.forEach((row, r) => [...row].forEach((dot, i) => { if (dot === '#') box(c, x - 7 + i * 2, y - 6 + r * 2, 2, 2, mood === 'heart' ? DOT.p1 : DOT.p2); }));
}

/** 공룡 나라 지도(경기장 고르기 판)에서 본 자리. */
const SPOTS: Record<MapSpot, readonly [number, number]> = {
  jungle: [134, 129], jungleEnd: [184, 172], volcano: [316, 133], meadow: [300, 176], snow: [480, 134], lagoon: [567, 222],
  swamp: [420, 268], desert: [211, 249], cave: [246, 222],
};
const ISLES: readonly MapSpot[] = ['jungle', 'volcano', 'desert', 'snow', 'swamp', 'lagoon'];
/** 정글을 떠난 조각이 떨어지는 자리(빨강·초록·파랑). */
const MAP_FROM = SPOTS.jungle;
const MAP_FALLS = [SPOTS.jungleEnd, SPOTS.meadow, SPOTS.lagoon] as const;
const FACE = 40;

/** 지도 장면. 제목과 눈은 같이 그리고, 그 위에 장면마다 다른 것을 얹는다. */
function drawMap(c: CanvasRenderingContext2D, view: StoryView, beat: Beat, t: number, world: World): void {
  board(c, view.loader, 'stage', DOT.shade);
  // 떠돌아다니는 동안은 늘 돌이 깨진 뒤라, 눈 없는 동굴·화산으로 갈 때도 바깥은 춥다.
  const cold = !!beat.trip || beat.map === 'cold';
  if (cold) drawChill(c, world, -8, 0, W + 16, 360);
  // 온전한 돌의 힘은 정글 섬에서 시작해 섬마다 차례로 퍼진다.
  if (beat.map === 'warm') ISLES.forEach((spot, i) => {
    const level = Math.max(0, Math.min(1, t * ISLES.length - i));
    drawIslePowers(c, SPOTS[spot][0], SPOTS[spot][1], [level, level, level], view.time, i);
  });
  if (cold) drawSnowfall(c, view.time, world);
  textCenter(c, beat.map === 'fly' ? '조각은 어디로 갔을까?' : beat.map === 'cold' ? '모두 꽁꽁!' : '공룡 나라', W / 2, 30, { size: 18, color: DOT.ink });
  if (beat.map === 'fly') drawMapFlight(c, view, t);
  else if (beat.map === 'warm') drawMapWarm(c, view, t);
  else if (beat.trip) drawMapTrip(c, view, beat.trip, t);
}

/** 정글 섬의 돌에서 온기가 퍼져 섬마다 차례로 밝아진다. */
function drawMapWarm(c: CanvasRenderingContext2D, view: StoryView, t: number): void {
  ISLES.forEach((spot, i) => {
    const [x, y] = SPOTS[spot], on = t * ISLES.length - i;
    if (on <= 0) return;
    const r = Math.round(14 + Math.min(1, on) * 26 + (Math.floor(view.time * 3 + i) % 2) * 3);
    for (let k = 0; k < 24; k++) {
      const a = k * Math.PI / 12, size = k % 2 ? 4 : 6;
      box(c, Math.round(x + Math.cos(a) * r) - (size >> 1), Math.round(y + Math.sin(a) * r * 0.7) - (size >> 1), size, size, k % 2 ? DOT.white : DOT.gold);
    }
    box(c, x - 6, y - 6, 12, 12, DOT.gold); box(c, x - 3, y - 3, 6, 6, DOT.white);
  });
}

/** 주인공 얼굴이 섬 사이 징검다리를 콩콩 건너간다. */
function drawMapTrip(c: CanvasRenderingContext2D, view: StoryView, trip: NonNullable<Beat['trip']>, t: number): void {
  const path = trip.path.map((spot) => SPOTS[spot]);
  const spans = path.slice(1).map(([x, y], i) => Math.hypot(x - path[i][0], y - path[i][1]));
  const total = spans.reduce((a, b) => a + b, 0);
  const at = (gone: number): [number, number, number] => {
    let left = gone;
    for (let i = 0; i < spans.length; i++) {
      if (left <= spans[i] || i === spans.length - 1) {
        const v = Math.min(1, left / spans[i]), [ax, ay] = path[i], [bx, by] = path[i + 1];
        return [Math.round(ax + (bx - ax) * v), Math.round(ay + (by - ay) * v), bx - ax];
      }
      left -= spans[i];
    }
    return [path[0][0], path[0][1], 1];
  };
  const gone = total * t;
  // 갈 길은 흰 점, 지나온 길은 금색 점.
  for (let d = 0; d <= total; d += 12) {
    const [x, y] = at(d);
    box(c, x - 4, y - 4, 8, 8, DOT.ink); box(c, x - 3, y - 3, 6, 6, d <= gone ? DOT.gold : DOT.white);
  }
  const [gx, gy] = path[path.length - 1], blink = 13 + (Math.floor(view.time * 4) % 2) * 3;
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(c, gx + dx * blink - 2, gy + dy * blink - 2, 5, 5, DOT.gold);
  if (trip.piece !== undefined) drawMapPiece(c, gx, gy, trip.piece);
  const D = dotSprites(view.loader);
  const token = (id: string, done: number): void => {
    const [x, y, way] = at(done), hop = t < 1 ? Math.round(Math.abs(Math.sin(done / 14)) * 6) : 0;
    const left = x - FACE / 2, top = y - FACE - 12 - hop;
    box(c, left - 3, top - 3, FACE + 6, FACE + 6, DOT.ink); box(c, left - 2, top - 2, FACE + 4, FACE + 4, DOT.gold); box(c, left, top, FACE, FACE, DOT.panel);
    for (let i = 0; i < 5; i++) box(c, x - 5 + i, top + FACE + 3 + i, 10 - i * 2, 1, DOT.ink);
    drawFace(c, D, id, left, top, FACE, false, way < 0);
  };
  // 뒤따라가는 친구는 얼굴 하나만큼 떨어져 온다.
  if (trip.mate) token(trip.mate, Math.max(0, gone - FACE - 10));
  token(trip.who, gone);
}

function drawMapPiece(c: CanvasRenderingContext2D, x: number, y: number, index: number): void {
  const [deep, light] = PIECE_INKS[index];
  box(c, x - 7, y - 7, 14, 14, DOT.ink); box(c, x - 6, y - 6, 12, 12, deep); box(c, x - 6, y - 6, 8, 8, light); box(c, x - 4, y - 4, 3, 3, DOT.white);
}

/** 섬 지도 위로 세 조각이 꼬리를 끌며 날아가 떨어진다. */
function drawMapFlight(c: CanvasRenderingContext2D, view: StoryView, t: number): void {
  MAP_FALLS.forEach(([x, y], i) => {
    // 가까운 데부터 차례로 떨어진다.
    const span = 0.5 + i * 0.25, high = 60 + i * 35;
    const at = (v: number): [number, number] => [
      Math.round(MAP_FROM[0] + (x - MAP_FROM[0]) * v), Math.round(MAP_FROM[1] + (y - MAP_FROM[1]) * v - Math.sin(v * Math.PI) * high),
    ];
    const now = Math.min(1, t / span), [deep, light] = PIECE_INKS[i];
    for (let k = 14; k > 0; k--) {
      const v = now - k * 0.022;
      if (v <= 0 || now >= 1) continue;
      const [tx, ty] = at(v), size = Math.max(2, 8 - Math.floor(k / 2));
      box(c, tx - (size >> 1), ty - (size >> 1), size, size, k > 8 ? deep : k > 4 ? light : DOT.white);
    }
    const [px, py] = at(now);
    if (now >= 1) {
      const ring = Math.min(1, (t - span) / 0.2) || 0, r = Math.round(6 + ring * 14);
      if (ring < 1) for (let k = 0; k < 16; k++) box(c, Math.round(px + Math.cos(k * 0.3927) * r) - 1, Math.round(py + Math.sin(k * 0.3927) * r * 0.6) - 1, 3, 3, DOT.white);
      const twinkle = 11 + (Math.floor(view.time * 4) % 2) * 3;
      for (let k = 0; k < 4; k++) box(c, px - 1 + [0, twinkle, 0, -twinkle][k], py - 1 + [-twinkle, 0, twinkle, 0][k], 3, 3, DOT.gold);
    }
    drawMapPiece(c, px, py, i);
  });
}

// --- 물건 ---

/** 태양의 돌의 세 조각: 기준점(돌의 한가운데)에서 본 각도 구간. 색은 이야기마다 다르다. */
const PIECE_INKS = [['#e0533f', '#ff9a5c'], ['#7fae72', '#c3e07a'], ['#3f8fd0', '#8fd0f0']] as const;
const STONE_R = 25;
/** 조각마다 새겨진 힘의 문양: 해님·나뭇잎·바람. 제목 그림의 돌과 같다. */
const MARKS = [
  ['#..#..#', '.#...#.', '..###..', '#.###.#', '..###..', '.#...#.', '#..#..#'],
  ['....###', '..#####', '.####.#', '.###.##', '.##.##.', '.#.##..', '#......'],
  ['..###..', '.#...#.', '.....#.', '#####..', '.......', '######.', '.....##'],
];
const MARK_AT = [[17, -9], [0, 19], [-17, -9]] as const;
const BIG_MARK_SHADES = ['#a8341f', '#2f6a35', '#1f5f9e'] as const;
const MARK_INKS = ['#fff3d6', '#2f6a35', '#fff3d6'] as const;

/** 돌의 한 조각을 도트로 채운다. only가 없으면 온전한 돌. */
export function drawSunStone(c: CanvasRenderingContext2D, cx: number, cy: number, only: number | null, glow: boolean, time: number, marked = true, spin = 0): void {
  if (glow) {
    const pulse = Math.floor(time * 4) % 2;
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2, near = STONE_R + 5 + (i % 2) * 2 + pulse * 2;
      for (let d = 0; d < 8; d += 2) box(c, Math.round(cx + Math.cos(angle) * (near + d)) - 1, Math.round(cy + Math.sin(angle) * (near + d)) - 1, 2, 2, d < 4 ? DOT.white : DOT.gold);
    }
  }
  for (let y = -STONE_R; y <= STONE_R; y++) {
    for (let x = -STONE_R; x <= STONE_R; x++) {
      const radius = Math.hypot(x, y);
      if (radius > STONE_R) continue;
      const turn = ((Math.atan2(y, x) - spin + Math.PI / 2 + Math.PI * 4 + Math.sin(radius * 0.4) * 0.12) % (Math.PI * 2)) / (Math.PI * 2);
      const slice = Math.min(2, Math.floor(turn * 3));
      if (only !== null && slice !== only) continue;
      const edge = radius > STONE_R - 2 || (only !== null && (turn * 3 - slice < 0.09 || slice + 1 - turn * 3 < 0.09));
      const [deep, light] = PIECE_INKS[slice];
      const ink = edge ? DOT.ink : radius < 8 ? (glow ? DOT.white : DOT.gold) : radius < 15 ? (glow ? DOT.gold : DOT.goldDark) : glow ? light : deep;
      box(c, cx + x, cy + y, 1, 1, ink);
    }
  }
  if (marked) MARKS.forEach((mark, i) => {
    if (only !== null && only !== i) return;
    const [ax, ay] = MARK_AT[i], mx = Math.round(ax * Math.cos(spin) - ay * Math.sin(spin)), my = Math.round(ax * Math.sin(spin) + ay * Math.cos(spin));
    mark.forEach((row, r) => [...row].forEach((dot, k) => { if (dot === '#') box(c, cx + mx - 3 + k, cy + my - 3 + r, 1, 1, MARK_INKS[i]); }));
  });
}

/** 문양이 보이게 돌을 네 배로 비춘다. */
function drawCloseup(c: CanvasRenderingContext2D, time: number): void {
  box(c, -8, 0, W + 16, 360, 'rgba(18, 13, 28, 0.72)');
  c.save();
  c.translate(W / 2, 222);
  c.scale(4, 4);
  drawSunStone(c, 0, 0, null, true, time, false);
  c.restore();
  // 문양은 한 칸 4px로 크게, 그림자를 깔아 또렷하게.
  MARKS.forEach((mark, i) => {
    const mx = W / 2 + [67, 0, -67][i] - 14, my = 222 + [-39, 77, -39][i] - 14;
    for (const [d, ink] of [[2, BIG_MARK_SHADES[i]], [0, DOT.white]] as const) {
      mark.forEach((row, r) => [...row].forEach((dot, k) => { if (dot === '#') box(c, mx + k * 4 + d, my + r * 4 + d, 4, 4, ink); }));
    }
  });
}

/** 한 조각의 무게중심이 기준점에 오도록 옮긴다. */
const PIECE_SHIFT = [[-13, 7], [0, -15], [13, 7]] as const;

/** 제단 가장자리까지 굴러가는 데 쓰는 시간의 몫. 나머지는 떨어지는 시간이다. */
const ROLL = 0.36;

function drawProps(c: CanvasRenderingContext2D, view: StoryView, from: StageState, to: StageState, t: number, world: World, front: boolean): void {
  const { beatTime, time } = view, beat = view.script.beats[view.index];
  // 꽃밭과 제단은 공룡 뒤, 나머지는 공룡 앞.
  for (const [key, prop] of Object.entries(to.props)) {
    const behind = prop.kind === 'flowers' || prop.kind === 'crushed' || prop.kind === 'pedestal';
    if (behind === front) continue;
    const changed = beat.props?.[key], start = from.props[key];
    let x = prop.x, y = prop.y ?? 0, spin = 0;
    if (prop.kind === 'pedestal') {
      const jolt = changed && prop.wobble && beatTime < 0.4 ? (Math.floor(time * 30) % 2 ? 2 : -2) : 0;
      drawAltar(c, x + jolt, GROUND, world, to.snow && world[0] < 1);
      continue;
    }
    if (changed && start && prop.hit) {
      const age = beatTime - BONK_STOP, u = Math.max(0, Math.min(1, age / moveSeconds(beat))), way = Math.sign(prop.x - start.x), high = start.y ?? 0;
      // 맞은 순간 빠르게 튕겨 나가 점점 느려진다.
      const at = (v: number): [number, number] => {
        const gone = 1 - (1 - v) ** 1.5;
        return [Math.round(start.x + (prop.x - start.x) * gone), Math.round(GROUND - high - ((prop.y ?? 0) - high) * gone - Math.sin(gone * Math.PI) * (prop.arc ?? 0))];
      };
      const [px, py] = at(u), far = prop.hit === 'far', [deep, light] = PIECE_INKS[Number(prop.kind.slice(-1))];
      if (far && u >= 1) drawTwinkle(c, px, py - 12, (age - moveSeconds(beat)) / 0.4);
      else {
        // 날아간 길에 빛 꼬리가 남는다.
        if (far && u > 0) for (let k = 12; k > 0; k--) {
          const v = u - k * 0.02;
          if (v <= 0) continue;
          const [tx, ty] = at(v), size = Math.max(2, 11 - k);
          box(c, tx - (size >> 1), ty - 13 - (size >> 1), size, size, k > 8 ? deep : k > 4 ? light : DOT.white);
        }
        // 멀어질수록 작아진다.
        if (far && u > 0.78) { box(c, px - 4, py - 16, 8, 8, DOT.ink); box(c, px - 3, py - 15, 6, 6, light); } else if (far && u > 0.5) drawMapPiece(c, px, py - 12, Number(prop.kind.slice(-1)));
        else drawProp(c, prop, px + (age < 0 ? (Math.floor(time * 40) % 2 ? 1 : -1) : 0), py, time, far ? way * u * Math.PI * 5 : way * u * Math.PI * 2);
      }
      if (beatTime < 0.42) drawBonk(c, start.x - way * 20, GROUND - high - 22, beatTime);
      continue;
    }
    if (prop.wobble) {
      // 바닥을 굴리듯 기우뚱거린다: 기운 만큼 옆으로 움직인다.
      spin = Math.sin(time * 9) * 0.26;
      x += spin * STONE_R;
    } else if (changed && start && prop.fall) {
      const edge = start.x + Math.sign(prop.x - start.x) * ALTAR.half, high = start.y ?? 0;
      const roll = Math.min(1, t / ROLL), drop = Math.max(0, (t - ROLL) / (1 - ROLL));
      x = drop ? edge + (prop.x - edge) * drop : start.x + (edge - start.x) * roll ** 1.5;
      y = high + ((prop.y ?? 0) - high) * drop ** 2;
      spin = Math.sign(prop.x - start.x) * t * Math.PI * 2;
    } else if (changed && start) {
      const still = start.x === prop.x && (start.y ?? 0) === (prop.y ?? 0);
      const at = still ? (time * 1.8) % 1 : t;
      x = start.x + (prop.x - start.x) * at;
      y = (start.y ?? 0) + ((prop.y ?? 0) - (start.y ?? 0)) * at + Math.sin(at * Math.PI) * (prop.arc ?? 0);
    } else if (changed && prop.kind.startsWith('piece') && beat.time === undefined && !prop.glow) y += Math.sin(t * Math.PI) * (prop.arc ?? 0);
    drawProp(c, prop, Math.round(x), GROUND - Math.round(y), time, spin);
  }
}

const ROCK = { mid: '#8d886f', light: '#beb795', dark: '#625f4c', moss: '#5f8f3a', mossLight: '#8dbb4a', snow: '#eef5fb' } as const;
/** 제단의 단: [바닥에서 아랫면, 높이, 반너비]. 넓은 두 단 위에 기둥이 서고, 윗돌이 돌을 받친다. */
const TIERS = [[0, 11, 50], [11, 10, 40], [21, 54, 25], [75, 9, 33], [84, 12, ALTAR.half]] as const;
/** 단마다 낀 이끼: [단, 왼쪽에서, 너비]. */
const MOSS = [[0, 4, 15], [0, 66, 24], [1, 9, 10], [1, 58, 14], [3, 48, 12], [4, 3, 17], [4, 60, 10]] as const;

/** 정글의 오래된 돌 제단. 기둥에 새긴 세 문양은 그 힘이 깨어 있을 때 빛난다. */
function drawAltar(c: CanvasRenderingContext2D, x: number, ground: number, world: World, snowy: boolean): void {
  for (const [low, high, half] of TIERS) box(c, x - half - 2, ground - low - high - 2, half * 2 + 4, high + 2, DOT.ink);
  TIERS.forEach(([low, high, half], i) => {
    const top = ground - low - high;
    box(c, x - half, top, half * 2, high, ROCK.mid);
    box(c, x + half - 5, top, 5, high, ROCK.dark); box(c, x - half, top + high - 2, half * 2, 2, ROCK.dark);
    box(c, x - half, top, half * 2, 3, ROCK.light); box(c, x - half, top, 3, high - 2, ROCK.light);
    // 돌 사이의 금. 기둥은 문양 자리라 비워 둔다.
    if (i !== 2) for (let k = 1 - (i % 2) * 0.5; k < 3; k++) box(c, x - half + Math.round((half * 2 * k) / 3), top + 3, 2, high - 3, ROCK.dark);
  });
  const [, tall, wide] = TIERS[2], shaft = ground - TIERS[2][0] - tall;
  MARKS.forEach((mark, i) => {
    const lit = world[i] > 0.5, [deep, light] = PIECE_INKS[i], mx = x - 7, my = shaft + 3 + i * 17;
    box(c, x - 10, my - 1, 20, 16, lit ? deep : ROCK.dark);
    mark.forEach((row, r) => [...row].forEach((dot, k) => { if (dot === '#') box(c, mx + k * 2, my + r * 2, 2, 2, lit ? (r + k) % 5 ? light : DOT.white : '#a49d80'); }));
  });
  for (const [tier, left, long] of MOSS) {
    const [low, high, half] = TIERS[tier], mx = x - half + left, my = ground - low - high;
    box(c, mx, my, long, 3, ROCK.moss); box(c, mx + 2, my, long - 6, 1, ROCK.mossLight);
    box(c, mx + 3, my + 3, 3, 3, ROCK.moss); box(c, mx + long - 5, my + 3, 2, 2, ROCK.moss);
  }
  // 윗돌에서 늘어진 덩굴.
  for (let k = 0; k < 9; k++) { box(c, x - wide - 9 + (k % 4 === 1 ? 1 : k % 4 === 3 ? -1 : 0), ground - 84 + k * 4, 2, 4, ROCK.moss); if (k % 2) box(c, x - wide - 12 + (k % 4) * 2, ground - 83 + k * 4, 4, 3, ROCK.mossLight); }
  // 눈이 오는 동안 단마다 눈이 쌓이고, 햇살이 돌아오면 녹는다.
  if (snowy) for (const i of [0, 1, 4]) {
    const [low, high, half] = TIERS[i], top = ground - low - high;
    box(c, x - half, top - 2, half * 2, 4, ROCK.snow);
    // 눈 끝은 들쭉날쭉 늘어진다.
    for (let k = 3, n = i; k < half * 2 - 12; n++) { const long = 4 + ((n * 7) % 9); box(c, x - half + k, top + 2, long, 1 + (n % 3), ROCK.snow); k += long + 5 + ((n * 5) % 8); }
  }
}

function drawProp(c: CanvasRenderingContext2D, prop: PropState, x: number, ground: number, time: number, spin = 0): void {
  if (prop.kind === 'stone') {
    if (prop.crack) x += Math.floor(time * 24) % 2 ? 1 : -1;
    drawSunStone(c, x, ground - STONE_R + 4, null, !!prop.glow, time, true, spin);
    if (prop.crack) drawCracks(c, x, ground - STONE_R + 4, time);
  } else if (prop.kind === 'eggs') {
    box(c, x - 30, ground - 8, 60, 8, '#6b4a2a'); box(c, x - 26, ground - 10, 52, 4, '#9a7040');
    for (const dx of [-17, 0, 17]) drawEgg(c, x + dx, ground - 6);
  } else if (prop.kind === 'shell') {
    drawShell(c, x, ground, time);
  } else if (prop.kind === 'flowers' || prop.kind === 'crushed') {
    for (let i = 0; i < 11; i++) {
      const fx = x - 125 + i * 25, h = 20 + (i % 3) * 6, ink = [DOT.p1, DOT.gold, '#e58ac0'][i % 3];
      if (prop.kind === 'crushed') { box(c, fx - 9, ground - 4, 18, 3, '#4c7a45'); box(c, fx + (i % 2 ? 6 : -14), ground - 8, 9, 7, ink); box(c, fx + (i % 2 ? 9 : -11), ground - 6, 3, 3, DOT.white); continue; }
      box(c, fx, ground - h, 2, h, '#4c7a45');
      box(c, fx - 6, ground - h - 4, 14, 6, ink); box(c, fx - 2, ground - h - 8, 6, 14, ink); box(c, fx - 1, ground - h - 3, 4, 4, DOT.white);
    }
  } else {
    const piece = Number(prop.kind.slice(-1));
    const [sx, sy] = PIECE_SHIFT[piece], dx = Math.round(sx * Math.cos(spin) - sy * Math.sin(spin)), dy = Math.round(sx * Math.sin(spin) + sy * Math.cos(spin));
    if (prop.glow) for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2 + 0.2, near = 22 + (Math.floor(time * 4) % 2) * 2;
      for (let d = 0; d < 6; d += 2) box(c, Math.round(x + Math.cos(angle) * (near + d)), Math.round(ground - 13 + Math.sin(angle) * (near + d)), 2, 2, d < 3 ? DOT.white : DOT.gold);
    }
    // 빛살은 위에서 그렸으므로 조각에는 넣지 않는다.
    drawSunStone(c, x + dx, ground - 13 + dy, piece, false, 0, true, spin);
    if (prop.glow) box(c, x - 2, ground - 15, 4, 4, DOT.white);
  }
}

/** 바닥에 부딪힌 자리에서 삐뚤빼뚤 퍼진 금: [꺾이는 점들]. 돌 한가운데 기준. */
const CRACKS: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
  [[4, 23], [-1, 13], [6, 5], [-2, -5], [5, -13], [1, -23]],
  [[6, 5], [14, 1], [23, 6]],
  [[-2, -5], [-10, -3], [-14, -12], [-19, -15]],
  [[-1, 13], [-11, 10], [-20, 14]],
];
/** 새는 빛줄기의 방향(라디안)과 길이. */
const LEAKS = [[-1.5, 26], [-2.5, 17], [-0.65, 21], [0.2, 15], [2.75, 19], [-2.05, 12], [-1.05, 13]] as const;

/** 돌에 간 금과 그 틈으로 새는 빛. */
function drawCracks(c: CanvasRenderingContext2D, cx: number, cy: number, time: number): void {
  LEAKS.forEach(([angle, long], i) => {
    const reach = STONE_R + long + (Math.floor(time * 9 + i * 1.7) % 3) * 5;
    for (let d = STONE_R - 2; d < reach; d += 2) {
      const size = 2 + Math.floor((d - STONE_R + 2) / 8);
      box(c, Math.round(cx + Math.cos(angle) * d - size / 2), Math.round(cy + Math.sin(angle) * d - size / 2), size, size, d < STONE_R + long / 2 ? DOT.white : DOT.gold);
    }
  });
  for (const [grow, ink] of [[1, DOT.ink], [0, DOT.white]] as const) {
    for (const line of CRACKS) for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], [bx, by] = line[i], steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
      for (let k = 0; k <= steps; k++) box(c, cx + Math.round(ax + ((bx - ax) * k) / steps) - grow, cy + Math.round(ay + ((by - ay) * k) / steps) - grow, 1 + grow * 2, 1 + grow * 2, ink);
    }
  }
}

/** 조개: 부채꼴로 펼친 가리비. 골 일곱 줄과 물결진 가장자리로 한눈에 알아보게 한다. */
const SHELL_SPREAD = 1.2, SHELL_RIBS = 7, SHELL_LONG = 31;
function shellInk(px: number, py: number): string | null {
  // 아래 꼭지 양옆의 작은 귀
  if (py <= 0 && py > -7 && Math.abs(px) <= 11 + py * 0.4) return Math.abs(px) > 6 ? '#e58a9c' : '#c9607e';
  const far = Math.hypot(px, py), angle = Math.atan2(px, -py);
  if (py > 0 || Math.abs(angle) > SHELL_SPREAD) return null;
  const rib = ((angle + SHELL_SPREAD) / (SHELL_SPREAD * 2)) * SHELL_RIBS, off = Math.abs((rib % 1) - 0.5) * 2;
  if (far > SHELL_LONG - off * off * 4) return null;
  if (off > 0.78 && far > 8) return '#c9607e';
  if (far > 25 - off * 2) return off < 0.35 ? '#fff6ee' : '#ffdcd2';
  if (far > 15 && far < 18) return '#ee93a4';
  return off < 0.3 ? '#ffd9d4' : '#f7b3b6';
}

function drawShell(c: CanvasRenderingContext2D, x: number, ground: number, time: number): void {
  const at = (px: number, py: number): string | null => shellInk(px, py);
  for (let py = -33; py <= 1; py++) for (let px = -32; px <= 32; px++) {
    const ink = at(px, py) ?? (at(px - 1, py) || at(px + 1, py) || at(px, py - 1) || at(px, py + 1) ? DOT.ink : null);
    if (ink) box(c, x + px, ground - 2 + py, 1, 1, ink);
  }
  // 반짝이라고 부를 만하게 번갈아 반짝인다.
  const beat = Math.floor(time * 3) % 4;
  ([[-15, -27], [17, -22]] as const).forEach(([sx, sy], i) => {
    if (beat !== i * 2) return;
    box(c, x + sx - 4, ground + sy, 9, 1, DOT.white); box(c, x + sx, ground + sy - 4, 1, 9, DOT.white); box(c, x + sx - 1, ground + sy - 1, 3, 3, DOT.white);
  });
}

function drawEgg(c: CanvasRenderingContext2D, x: number, ground: number): void {
  const widths = [6, 10, 12, 14, 14, 16, 16, 16, 14, 12];
  widths.forEach((w, i) => { box(c, x - w / 2 - 1, ground - 20 + i * 2, w + 2, 2, DOT.ink); box(c, x - w / 2, ground - 20 + i * 2, w, 2, DOT.parchment); });
  box(c, x - 3, ground - 14, 3, 3, DOT.moss); box(c, x + 2, ground - 9, 4, 3, DOT.moss);
}

// --- 대사 ---

/** 글자를 한 자씩 찍는다. */
function drawTyped(c: CanvasRenderingContext2D, lines: string[], letters: number, x: number, y: number, color: string, centered = false): void {
  let left = letters;
  lines.forEach((line, i) => {
    const shown = line.slice(0, Math.max(0, left));
    left -= line.length;
    if (shown.trim()) text(c, shown, centered ? Math.round(x - dotTextWidth(line, LINE_SIZE, true) / 2) : x, y + i * LINE_GAP, { size: LINE_SIZE, color, body: true });
  });
}

/** 다 찍은 뒤 깜빡이는 '다음' 표시. */
function drawNext(c: CanvasRenderingContext2D, view: StoryView, value: string, x: number, y: number, color: string): void {
  if (view.beatTime < tr(value).length / lettersPerSecond() || Math.floor(view.time * 3) % 2 === 0) return;
  for (let i = 0; i < 5; i++) box(c, x + i, y + i, 10 - i * 2, 1, color);
}

/** 해설: 화면 위쪽 자막. */
function drawCaption(c: CanvasRenderingContext2D, view: StoryView, value: string): void {
  const lines = balancedLines(value, CAPTION_WIDTH), h = lines.length * LINE_GAP + 17;
  const w = Math.max(...lines.map((line) => dotTextWidth(line, LINE_SIZE, true))) + 48;
  // 지도에서는 날아가는 조각을 가리지 않게 아래에 둔다.
  const now = view.script.beats[view.index];
  const x = Math.round((W - w) / 2), y = now.map || now.trip ? 356 - h : 44;
  panel(c, x, y, w, h, { fill: DOT.deep, top: DOT.shade, border: DOT.gold });
  drawTyped(c, lines, Math.floor(view.beatTime * lettersPerSecond()), W / 2, y + 11, DOT.gold, true);
  drawNext(c, view, value, x + w - 18, y + h - 11, DOT.white);
}

/** 말하는 배우 머리 위의 말풍선. 꼬리가 입 쪽을 가리킨다. */
/** limit은 말풍선이 넘지 않을 오른쪽 끝(제단 위의 돌을 가리지 않게). */
function drawBubble(c: CanvasRenderingContext2D, view: StoryView, beat: Beat, id: string, actor: ActorState, limit = W): void {
  const value = beat.text ?? '', lines = balancedLines(value, LINE_WIDTH);
  const name = SHORT_NAMES[id], nameW = dotTextWidth(name, 13) + 16;
  const w = Math.max(nameW + 40, Math.max(...lines.map((line) => dotTextWidth(line, LINE_SIZE, true))) + 40);
  const h = lines.length * LINE_GAP + 19;
  const mouth = Math.round(actor.x + actor.face * 44);
  const x = Math.max(10, Math.min(limit - w - 10, Math.round((mouth + actor.x) / 2 - w / 2)));
  // 입을 여는 순간 살짝 튀어 오른다.
  const pop = view.beatTime < 0.08 ? 4 : 0;
  const y = Math.max(36, GROUND - headHeight(id, actor.pose) - 18 - h) + pop;
  // 모서리를 한 칸씩 깎은 흰 풍선.
  box(c, x + 2, y, w - 4, h, DOT.ink); box(c, x, y + 2, w, h - 4, DOT.ink);
  box(c, x + 4, y + 2, w - 8, h - 4, DOT.white); box(c, x + 2, y + 4, w - 4, h - 8, DOT.white);
  const tail = Math.max(x + 14, Math.min(x + w - 26, mouth - 6));
  for (let i = 0; i < 6; i++) {
    const at = tail + (actor.face === 1 ? i : 0), wide = 12 - i * 2 + 4;
    box(c, at - 2, y + h - 2 + i * 2, wide, 2, DOT.ink);
    if (wide > 4) box(c, at, y + h - 2 + i * 2, wide - 4, 2, DOT.white);
  }
  panel(c, x + 10, y - 11, nameW, 19, { fill: DOT.panel, top: DOT.panelTop });
  textCenter(c, name, x + 10 + nameW / 2, y - 2, { size: 13, color: DOT.gold });
  drawTyped(c, lines, Math.floor(view.beatTime * lettersPerSecond()), x + 16, y + 14, DOT.ink);
  drawNext(c, view, value, x + w - 17, y + h - 11, DOT.p1);
  const mood = beat.emote?.[id];
  if (mood) drawEmote(c, mood, x + w - 16, y - 6);
}

/** 화면 맨 위의 조작 안내와 건너뛰기 눈금. */
function drawHints(c: CanvasRenderingContext2D, view: StoryView): void {
  const key = view.guides.find((one) => !one.pad)?.binding;
  if (key) {
    const x = 16 + drawKeyHint(c, [key.confirm[0] ?? ''], '다음', 16, 3) + 14;
    drawKeyHint(c, [key.cancel[0] ?? ''], '길게 누르면 건너뛰기', x, 3);
  } else text(c, view.guides.length ? '확인: 다음 · 취소 길게: 건너뛰기' : '건너뛰기는 길게 누르세요', 16, 5, { size: 11, color: DOT.dim });
  if (view.skip > 0) {
    outline(c, 520, 6, 102, 8, DOT.stoneLight);
    box(c, 521, 7, Math.round(100 * view.skip), 6, DOT.gold);
  }
}
