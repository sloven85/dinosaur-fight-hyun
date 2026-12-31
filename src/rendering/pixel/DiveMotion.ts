import type { Fighter } from '../../combat/Fighter';
import { PIXEL_ART_SCALE as S } from './PixelBackground';
import type { Pose } from './DuelMotion';

/**
 * 스피노 '잠수 기습'의 그림. 몸이 물웅덩이로 들어가 등지느러미만 내놓고 다가가다가 솟구친다.
 * 판정은 기술 데이터가 정하고, 여기서는 내려간 깊이(sink)를 화면에 옮기기만 한다.
 */
const DIVE_ID = 'spinosaurus_special';
/** 기술 데이터에서 완전히 잠긴 깊이. */
export const FULL_SINK = 441;
/** 잠긴 동안 물 위에 남는 등지느러미 높이(아트 px). */
const FIN = 15;
/** 솟구친 뒤 웅덩이가 남아 있는 마지막 프레임. */
const POOL_END = 60;
const WATER = ['#123f63', '#2478b4', '#5cc0ea', '#d8f6ff'] as const;

/** 물에 잠긴 정도 0~1. 잠수 중이 아니면 0. */
export function diveDepth(f: Fighter): number {
  if (f.state !== 'attack' || f.attack?.move.id !== DIVE_ID) return 0;
  return Math.max(0, Math.min(1, (f.scriptVisual?.sink ?? 0) / FULL_SINK));
}

/** 잠긴 깊이만큼 그림을 내린다. 몸을 낮춘 그림은 등지느러미가 가장 높아서 그것만 남는다. */
export function divePose(f: Fighter, p: Pose): void {
  const depth = diveDepth(f);
  if (!depth) return;
  const { frames, clips } = p.assets.manifest;
  const rising = f.attack!.frame > 35;
  if (!rising) {
    p.frame = frames[clips.special.frames[2]];
    p.lean = p.sole = 0;
    p.x = f.x;
  }
  p.y = Math.min(0, rising ? p.y : 0) + Math.round(depth * (p.frame.anchor.y - FIN)) * S;
}

function ellipse(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string): void {
  g.fillStyle = color;
  for (let row = -ry; row <= ry; row++) {
    const half = Math.round(rx * Math.sqrt(1 - (row / (ry + 0.5)) ** 2));
    g.fillRect(x - half * S, y + row * S, half * 2 * S, S);
  }
}

/** 몸 뒤에 깔리는 물웅덩이. */
export function drawPool(g: CanvasRenderingContext2D, f: Fighter, x: number, groundY: number): void {
  const t = f.attack?.frame ?? 0;
  if (f.state !== 'attack' || f.attack?.move.id !== DIVE_ID || t < 3 || t > POOL_END) return;
  const size = Math.min(1, (t - 2) / 8) * Math.min(1, (POOL_END + 1 - t) / 10);
  // 잠겨서 달리는 동안은 작아지고, 들어가고 나올 때 넓게 퍼진다.
  const rx = Math.round((t >= 18 && t < 36 ? 38 : 58) * size), ry = Math.max(1, Math.round(5 * size));
  const px = Math.round(x / S) * S, py = Math.round(groundY / S) * S;
  ellipse(g, px, py, rx, ry, WATER[0]);
  ellipse(g, px, py, Math.max(1, rx - 3), Math.max(1, ry - 1), WATER[1]);
  g.fillStyle = WATER[2];
  for (let i = 0; i < 5; i++) {
    const at = ((i * 23 + t * 2) % (rx * 2 + 1)) - rx;
    if (Math.abs(at) < rx - 9) g.fillRect(px + at * S, py + ((i % 3) - 1) * 2 * S, 6 * S, S);
  }
}

/** 몸과 물이 만나는 곳의 거품과, 달릴 때 뒤로 갈라지는 물살. 몸 앞에 그린다. */
export function drawFoam(g: CanvasRenderingContext2D, f: Fighter, x: number, groundY: number): void {
  const depth = diveDepth(f), t = f.attack?.frame ?? 0;
  if (depth < 0.05) return;
  const px = Math.round(x / S) * S, py = Math.round(groundY / S) * S;
  const half = depth > 0.9 ? 17 : 34;
  for (let i = -half; i <= half; i += 3) {
    const lift = (i * 7 + t * 5) % 4;
    g.fillStyle = WATER[(i + t) % 2 ? 3 : 2];
    g.fillRect(px + i * S, py - Math.abs(lift) * S / 2, 3 * S, (lift > 1 ? 2 : 1) * S);
  }
  if (depth < 0.9 || t < 18) return;
  g.fillStyle = WATER[3];
  for (let i = 0; i < 4; i++) {
    const back = 16 + i * 9 + (t % 3) * 2;
    g.fillRect(px - f.facing * back * S, py + (i % 2 ? 2 : -1) * S, (7 - i) * S, S);
  }
}
