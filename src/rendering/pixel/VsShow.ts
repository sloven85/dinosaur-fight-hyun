import { CHARACTERS } from '../../data';
import type { Look } from '../../data/skins';
import type { DotSpritesApi } from './DotSprites';
import { DOT, box, textCenter } from './PixelStyle';

/** 대결 화면 순서(초): 달려와 멈춤 → VS 쾅 → 1P 포효 → 2P 포효 → 서로 노려봄. */
export const VS_BEATS = { arrive: 0.55, slam: 0.62, roar: [1.0, 1.85], roarLength: 0.75 } as const;

const W = 640;
const GROUND = 300;
const STAND_X = 150;
/** 승리 클립에서 [입을 크게 벌린 그림, 싸울 자세 그림]의 순번. */
const POSES: Record<string, readonly [number, number]> = {
  dilophosaurus: [1, 2], pachycephalosaurus: [1, 2], pteranodon: [0, 1], spinosaurus: [0, 3], tyrannosaurus: [1, 2],
};

type Clip = 'walk' | 'idle' | 'victory';

/** 이 시각에 한쪽 공룡이 취할 그림과 화면 밖에서부터의 거리(아트 px). */
export function vsActor(id: string, player: 0 | 1, time: number): { clip: Clip; step: number; away: number; roar: number } {
  const [open, stance] = POSES[id] ?? [0, 2];
  if (time < VS_BEATS.arrive) {
    const left = 1 - time / VS_BEATS.arrive;
    return { clip: 'walk', step: Math.floor(time * 24), away: Math.round(330 * left * left), roar: 0 };
  }
  const roar = (time - VS_BEATS.roar[player]) / VS_BEATS.roarLength;
  if (roar >= 0 && roar < 1) return { clip: 'victory', step: open, away: 0, roar: Math.max(0.01, roar) };
  return roar < 0 ? { clip: 'idle', step: 0, away: 0, roar: 0 } : { clip: 'victory', step: stance, away: 0, roar: 0 };
}

/** VS가 박히는 순간과 포효하는 동안의 화면 흔들림(아트 px). */
export function vsShake(time: number): { x: number; y: number } {
  const slam = time - VS_BEATS.slam;
  let power = slam >= 0 && slam < 0.3 ? 5 * (1 - slam / 0.3) : 0;
  for (const at of VS_BEATS.roar) if (time > at && time < at + VS_BEATS.roarLength - 0.2) power = Math.max(power, 1.4);
  const tick = Math.floor(time * 30);
  return { x: Math.round(power * (tick % 2 ? 1 : -1)), y: Math.round(power * 0.6 * (tick % 3 ? 1 : -1)) };
}

/** 양쪽 색을 입히고 가운데를 비스듬한 빛줄기로 가른다. */
export function drawVsBackdrop(c: CanvasRenderingContext2D, time: number): void {
  box(c, -8, -8, W + 16, 376, 'rgba(18, 13, 28, 0.34)');
  for (let y = -8; y < 368; y += 4) {
    const x = splitX(y);
    box(c, -8, y, x + 8, 4, 'rgba(224, 83, 63, 0.22)');
    box(c, x, y, W + 8 - x, 4, 'rgba(63, 143, 208, 0.24)');
  }
  // 양쪽에서 가운데로 몰리는 빠른 줄.
  for (let i = 0; i < 14; i++) {
    const y = 140 + i * 11, run = (i * 97 + time * (260 + (i % 4) * 90)) % 360, length = 14 + (i % 3) * 12;
    c.globalAlpha = 0.28;
    box(c, Math.round(run) - 40, y, length, 1, DOT.white);
    box(c, W + 40 - Math.round(run) - length, y + 5, length, 1, DOT.white);
    c.globalAlpha = 1;
  }
  if (time < VS_BEATS.slam) return;
  const flicker = Math.floor(time * 12);
  for (let y = 132; y < GROUND; y += 4) {
    const jag = ((y * 7 + flicker * 13) % 5) - 2;
    box(c, splitX(y) + jag - 2, y, 4, 4, DOT.gold);
    box(c, splitX(y) + jag - 1, y, 2, 4, DOT.white);
  }
}

const splitX = (y: number): number => Math.round((W / 2 + (216 - y) * 0.22) / 2) * 2;

export function drawVsActor(c: CanvasRenderingContext2D, sprites: DotSpritesApi, id: string, player: 0 | 1, time: number, look: Look = false): void {
  const facing = player === 0 ? 1 : -1;
  const act = vsActor(id, player, time);
  const at = (away: number): number => (player === 0 ? STAND_X - away : W - STAND_X + away);
  if (act.away > 8) {
    c.save();
    for (const [lag, alpha] of [[52, 0.18], [26, 0.32]]) {
      c.globalAlpha = alpha;
      sprites.drawState(c, id, act.clip, act.step, at(act.away + lag), GROUND, facing, look);
    }
    c.restore();
  } else box(c, at(0) - 46, GROUND - 3, 92, 3, 'rgba(0, 0, 0, 0.38)');
  sprites.drawState(c, id, act.clip, act.step, at(act.away), GROUND, facing, look);
  if (act.away <= 8 && time < VS_BEATS.arrive + 0.35) drawDust(c, at(0), (time - VS_BEATS.arrive + 0.1) / 0.45);
  if (act.roar) drawRoar(c, id, at(0), facing, act.roar);
}

function drawDust(c: CanvasRenderingContext2D, x: number, t: number): void {
  c.save();
  c.globalAlpha = Math.max(0, 0.7 * (1 - t));
  for (let i = 0; i < 9; i++) {
    const side = i % 2 ? 1 : -1, size = 3 + (i % 3) * 2;
    box(c, Math.round(x + side * (22 + i * 5 + t * 26)), Math.round(GROUND - size - t * (6 + (i % 4) * 5)), size, size, DOT.parchmentMid);
  }
  c.restore();
}

/** 입에서 퍼지는 소리 물결. 키가 큰 공룡일수록 높은 데서 나온다. */
function drawRoar(c: CanvasRenderingContext2D, id: string, x: number, facing: 1 | -1, t: number): void {
  const tall = CHARACTERS.find((one) => one.id === id)?.artHeight ?? 480;
  const mouthX = x + facing * 62, mouthY = GROUND - Math.min(158, Math.round(tall / 4 * 0.9));
  c.save();
  for (let ring = 0; ring < 3; ring++) {
    const grow = t * 1.5 - ring * 0.22;
    if (grow <= 0 || grow >= 1) continue;
    const radius = 12 + grow * 66;
    c.globalAlpha = 0.9 * (1 - grow);
    for (let a = -0.85; a <= 0.86; a += 0.06) {
      box(c, Math.round(mouthX + facing * Math.cos(a) * radius), Math.round(mouthY + Math.sin(a) * radius), 2, 2, ring % 2 ? DOT.white : DOT.gold);
    }
  }
  c.restore();
}

/** 크게 날아와 박히는 VS. 박히는 순간 사방으로 불꽃이 튄다. */
export function drawVsMark(c: CanvasRenderingContext2D, time: number): void {
  const since = time - VS_BEATS.slam;
  if (since < -0.14) return;
  const size = since < 0 ? Math.round(56 + -since * 500) : since < 0.12 ? 62 : 56;
  const y = 176;
  if (since >= 0 && since < 0.45) {
    const t = since / 0.45;
    for (let i = 0; i < 16; i++) {
      const angle = (i / 16) * Math.PI * 2, from = 26 + t * 86, length = Math.round(18 * (1 - t));
      for (let d = 0; d < length; d += 3) {
        box(c, Math.round(W / 2 + Math.cos(angle) * (from + d)), Math.round(y + Math.sin(angle) * (from + d) * 0.7), 3, 3, i % 2 ? DOT.gold : DOT.white);
      }
    }
  }
  for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [3, 4]]) textCenter(c, 'VS', W / 2 + dx, y + dy, { size, color: DOT.ink });
  textCenter(c, 'VS', W / 2, y, { size, color: since >= 0 && since < 0.08 ? DOT.white : DOT.gold });
  if (since >= 0 && since < 0.1) {
    c.save();
    c.globalAlpha = 0.55 * (1 - since / 0.1);
    box(c, -8, -8, W + 16, 376, DOT.white);
    c.restore();
  }
}
