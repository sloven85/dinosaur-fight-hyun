import type { Fighter } from '../../combat/Fighter';
import { GRAB_CATCH, GRAB_THROW, GRABS, throwFrame } from '../../combat/grabs';
import { bodyScale } from '../../combat/duel';
import { GRAVITY } from '../../core/constants';
import type { Pose } from './DuelMotion';
import { PIXEL_ART_SCALE as S, PIXEL_VIEW_W } from './PixelBackground';

/**
 * 잡기 그림. 전투 규칙(언제 잡히고 풀리는지, 피해)은 건드리지 않고,
 * 붙잡힌 몸을 잡은 쪽의 입·발톱·뿔·꼬리에 붙여 그린다.
 */
interface Beat {
  /** 붙잡은 뒤 틱. */
  u: number;
  /** 잡은 쪽 그림. 티라노는 턱 그림의 [자세, 머리 높이 줄]. */
  f: number | readonly [number, number];
  /** 붙잡은 자리(발 기준 아트px, 앞이 +x, 위가 -y). */
  at: readonly [number, number];
  /** 붙잡은 자리에서 상대 몸 가운데까지(상대 몸 반지름의 배수). */
  to?: readonly [number, number];
  /** 상대가 기울어진 각도. -는 뒤로 젖혀짐. */
  rot?: number;
  /** 바닥에 등을 대고 눕힌다. */
  lie?: boolean;
  /** 공중에서 배가 위로 오게 뒤집혀 있다. */
  belly?: boolean;
  /** 잡은 쪽이 떠오른 높이(아트px). */
  up?: number;
}
const FRONT = [0.7, 0.1] as const, ABOVE = [0, -0.7] as const, HANG = [0.45, 0.4] as const;

const BEATS: Record<string, readonly Beat[]> = {
  tyrannosaurus: [
    { u: 0, f: [2, 3], at: [84, -68] }, { u: 5, f: [2, 0], at: [84, -101], to: HANG, rot: -0.5 },
    { u: 12, f: [2, 7], at: [84, -30], lie: true }, { u: 20, f: [2, 2], at: [84, -85], rot: -0.7 },
    { u: 24, f: [2, 0], at: [82, -101], to: HANG, rot: -0.3 }, { u: 28, f: [2, 3], at: [88, -72], rot: -0.8 },
    { u: 30, f: [1, 3], at: [88, -72] }, { u: 38, f: [6, 3], at: [0, 0] },
  ],
  spinosaurus: [
    { u: 0, f: 64, at: [81, -79] }, { u: 5, f: 53, at: [58, -107], to: HANG, rot: -0.3 }, { u: 9, f: 54, at: [44, -121], to: HANG, rot: -0.5 },
    { u: 13, f: 56, at: [61, -30], lie: true }, { u: 21, f: 53, at: [58, -105], to: HANG, rot: -0.6 },
    { u: 25, f: 54, at: [44, -121], to: HANG, rot: -0.4 }, { u: 28, f: 64, at: [81, -79], rot: -0.9 },
    { u: 34, f: 66, at: [0, 0] }, { u: 41, f: 67, at: [0, 0] },
  ],
  carnotaurus: [
    { u: 0, f: 64, at: [63, -62] }, { u: 4, f: 54, at: [36, -90], rot: -0.7 }, { u: 9, f: 56, at: [59, -50], rot: 0.35 },
    { u: 13, f: 54, at: [36, -90], rot: -0.7 }, { u: 17, f: 56, at: [59, -50], rot: 0.35 },
    { u: 21, f: 54, at: [36, -92], rot: -0.6 }, { u: 28, f: 64, at: [63, -66], rot: -1 },
    { u: 34, f: 66, at: [0, 0] }, { u: 41, f: 67, at: [0, 0] },
  ],
  dilophosaurus: [
    { u: 0, f: 64, at: [48, -48] }, { u: 5, f: 56, at: [40, -30], lie: true }, { u: 12, f: 57, at: [34, -30], lie: true },
    { u: 17, f: 53, at: [34, -72], rot: -0.6 }, { u: 23, f: 62, at: [22, -73], rot: -0.3 }, { u: 28, f: 64, at: [48, -52], rot: -0.9 },
    { u: 34, f: 66, at: [0, 0] }, { u: 41, f: 67, at: [0, 0] },
  ],
  velociraptor: [
    { u: 0, f: 64, at: [42, -30] }, { u: 5, f: 56, at: [30, -20], lie: true }, { u: 11, f: 54, at: [30, -20], lie: true },
    { u: 16, f: 57, at: [30, -20], lie: true }, { u: 21, f: 24, at: [36, -20], lie: true }, { u: 25, f: 25, at: [42, -45], rot: -0.6 },
    { u: 29, f: 26, at: [60, -72], rot: -1 }, { u: 36, f: 28, at: [0, 0] }, { u: 42, f: 29, at: [0, 0] },
  ],
  therizinosaurus: [
    { u: 0, f: 64, at: [66, -48] }, { u: 6, f: 26, at: [50, -40], rot: -0.4 },
    { u: 10, f: 27, at: [52, -105], to: [0.35, -0.3], rot: -1.2 }, { u: 16, f: 28, at: [52, -108], to: [0.35, -0.3], rot: -1.35 },
    { u: 21, f: 27, at: [52, -105], to: [0.35, -0.3], rot: -1.2 }, { u: 28, f: 64, at: [70, -60], rot: -1.6 },
    { u: 34, f: 66, at: [0, 0] }, { u: 41, f: 67, at: [0, 0] },
  ],
  pteranodon: [
    { u: 0, f: 64, at: [54, -48] }, { u: 5, f: 32, at: [42, -52], to: [0.5, 0.5], up: 18, rot: -0.3 },
    { u: 10, f: 30, at: [44, -56], to: [0.5, 0.6], up: 42, rot: 0.2 }, { u: 15, f: 32, at: [42, -56], to: [0.5, 0.6], up: 58, rot: -0.3 },
    { u: 20, f: 30, at: [44, -56], to: [0.5, 0.6], up: 66, rot: 0.2 }, { u: 25, f: 32, at: [42, -56], to: [0.5, 0.4], up: 66, rot: -0.7 },
    { u: 30, f: 30, at: [0, 0], up: 50 }, { u: 37, f: 32, at: [0, 0], up: 22 }, { u: 43, f: 30, at: [0, 0], up: 0 },
    { u: 47, f: 67, at: [0, 0] },
  ],
  triceratops: [
    { u: 0, f: 25, at: [70, -44] }, { u: 5, f: 26, at: [66, -80], to: [0.1, -0.6], rot: 0.4 },
    { u: 10, f: 27, at: [34, -122], to: ABOVE, rot: 1.1 }, { u: 16, f: 28, at: [-6, -128], to: ABOVE, rot: 1.9 },
    { u: 23, f: 27, at: [-52, -96], to: [-0.4, -0.3], rot: 2.7 }, { u: 28, f: 29, at: [-84, -70], to: [-0.4, 0], rot: 3.3 },
    { u: 38, f: 22, at: [0, 0] },
  ],
  pachycephalosaurus: [
    { u: 0, f: 56, at: [44, -48] }, { u: 6, f: 58, at: [28, -76], to: [0.1, -0.6], rot: 0.4 },
    { u: 11, f: 31, at: [18, -110], to: [0, -0.5], rot: 1.1 }, { u: 17, f: 31, at: [-14, -108], to: [0, -0.5], rot: 1.9 },
    { u: 23, f: 58, at: [-48, -90], to: [-0.4, -0.3], rot: 2.7 }, { u: 28, f: 59, at: [-70, -70], to: [-0.4, 0], rot: 3.3 },
    { u: 38, f: 67, at: [0, 0] },
  ],
  // 고개를 숙여 볏을 몸 밑에 넣고, 번쩍 떠서 공중에서 뒤집어 바로 앞에 배를 보이게 눕힌다.
  parasaurolophus: [
    { u: 0, f: 52, at: [92, -30], to: [0.35, -0.5] }, { u: 6, f: 58, at: [96, -26], to: [0.35, -0.6], rot: 0.15 },
    { u: 12, f: 53, at: [88, -92], to: [0.5, -0.1], rot: -0.5 }, { u: 17, f: 53, at: [92, -112], to: [0.5, 0], rot: 0.5, belly: true },
    { u: 22, f: 61, at: [96, -106], to: [0.5, 0], rot: 0.15, belly: true }, { u: 28, f: 61, at: [100, -20], to: [0.5, 0], lie: true },
    { u: 36, f: 21, at: [0, 0] },
  ],
  ankylosaurus: [
    { u: 0, f: 53, at: [64, -40] }, { u: 5, f: 24, at: [52, -50], rot: -0.5 }, { u: 10, f: 26, at: [78, -20], to: [0, 0], lie: true },
    { u: 24, f: 25, at: [78, -20], to: [0, 0], lie: true }, { u: 27, f: 73, at: [72, -80], to: [0.3, 0], rot: -1 },
    { u: 36, f: 28, at: [0, 0] }, { u: 43, f: 29, at: [0, 0] },
  ],
  stegosaurus: [
    { u: 0, f: 63, at: [70, -36] }, { u: 5, f: 54, at: [48, -60], rot: -0.6 }, { u: 11, f: 55, at: [58, -30], to: [0.3, 0], lie: true },
    { u: 14, f: 68, at: [58, -20], to: [0.3, 0], lie: true }, { u: 24, f: 55, at: [58, -20], to: [0.3, 0], lie: true },
    { u: 27, f: 54, at: [58, -85], rot: -1 }, { u: 36, f: 58, at: [0, 0] }, { u: 42, f: 59, at: [0, 0] },
  ],
  brachiosaurus: [
    { u: 0, f: 64, at: [110, -90], to: [0.5, 0.5] }, { u: 6, f: 53, at: [66, -140], to: [0.6, 0.6], rot: -0.6 },
    { u: 13, f: 57, at: [81, -20], to: [0.2, 0], lie: true }, { u: 22, f: 56, at: [81, -30], to: [0.2, 0], lie: true },
    { u: 25, f: 58, at: [70, -110], to: [0.5, 0.5], rot: -0.7 }, { u: 28, f: 64, at: [110, -95], to: [0.4, 0.3], rot: -1.1 },
    { u: 34, f: 66, at: [0, 0] }, { u: 41, f: 67, at: [0, 0] },
  ],
};
export const GRAB_BEATS = BEATS;

interface Center { x: number; y: number; rot: number; lie: boolean; belly?: boolean }
const starts = new WeakMap<object, Center>();
const flights = new WeakMap<Fighter, Center & { total: number; end: number; slide: boolean }>();
/** 눕기 직전·일어난 직후의 뒤로 젖힌 각도. */
const LYING = -0.6;
const smooth = (t: number) => { const v = Math.max(0, Math.min(1, t)); return v * v * (3 - 2 * v); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** 돌아간 그림의 [꼭대기, 바닥](발 기준 아트px, 위가 -). 칠해진 칸만 본다. */
const edges = new WeakMap<object, [number, number, number][]>();
export function poseSpan(p: Pose): [number, number] {
  const f = p.frame, { pixels, image } = p.assets;
  let rows = edges.get(f);
  if (!rows) {
    rows = [];
    for (let v = 0; v < f.h; v++) {
      let left = -1, right = -1;
      for (let u = 0; u < f.w; u++) if (!pixels || pixels[4 * ((f.y + v) * image.width + f.x + u) + 3]) { if (left < 0) left = u; right = u; }
      if (left >= 0) rows.push([left - f.anchor.x, right + 1 - f.anchor.x, v - f.anchor.y]);
    }
    edges.set(f, rows);
  }
  const sin = Math.sin(p.lean ?? 0), cos = Math.cos(p.lean ?? 0), sole = p.sole ?? 0;
  const ys = rows.flatMap(([l, r, v]) => [l, r].flatMap(u => [v, v + 1].map(w => u * sin + w * cos - sole)));
  return [Math.min(...ys), Math.ceil(Math.max(...ys))];
}

/** 몸 가운데와 각도로 그림 자세를 정한다. 땅 아래로 내려가거나 화면 위로 나가지 않게 한다. */
function place(p: Pose, c: Center): void {
  const { manifest } = p.assets, { frames, clips } = manifest;
  const f = p.frame = c.lie || c.belly ? frames[clips.down.frames[2]] : hanging(p);
  const rot = c.lie ? 0 : Math.round(c.rot * 16) / 16;
  const dir = p.dir ?? 1, u = f.w / 2 - f.anchor.x, v = f.h / 2 - f.anchor.y;
  p.lean = rot; p.sole = 0;
  p.x = c.x - dir * (u * Math.cos(rot) - v * Math.sin(rot)) * S;
  p.y = c.y - (u * Math.sin(rot) + v * Math.cos(rot)) * S;
  // 땅에 묻히지 않게 하고, 체력바(발에서 202칸 위)도 가리지 않게 한다.
  const [top, bottom] = poseSpan(p);
  if (c.lie || p.y + bottom * S > 0) p.y = -bottom * S;
  p.y = Math.max(p.y, (-202 - top) * S);
}
function hanging(p: Pose) {
  const { frames, clips } = p.assets.manifest;
  return clips.flail.frames.map(i => frames[i]).reduce((a, b) => a.h < b.h ? a : b);
}

/** 붙잡은 동안과 던진 뒤의 두 몸. 붙잡힌 몸의 가운데를 돌려준다. */
export function grabPose(a: Fighter, d: Fighter, p: Pose, target: Pose): { x: number; y: number } | undefined {
  const attack = a.attack, run = attack?.script;
  if (attack?.move.id !== 'grab' || !run) return;
  if (!run.grabbed) {
    // 티라노는 입을 벌리고 달려들고, 헛물면 다문다.
    if (a.data.id === 'tyrannosaurus') { p.lean = p.sole = 0; jaw(a, p, [attack.frame < 2 ? 0 : attack.frame < 12 ? 1 : 6, 3]); }
    return;
  }
  const beats = BEATS[a.data.id], quick = (GRAB_THROW - GRAB_CATCH) / (throwFrame(GRABS[a.data.id]) - GRAB_CATCH),
    u = (attack.frame - GRAB_CATCH) * quick;
  const index = Math.max(0, beats.filter(b => u >= b.u).length - 1), beat = beats[index], before = beats[index - 1];
  p.lean = p.sole = 0;
  const up = smooth((u - beat.u) / 5);
  p.y = a.y - mix(before?.up ?? 0, beat.up ?? 0, up) * S;
  // 던지고 나서 마지막 그림으로 굳어 있지 않고 평소 자세로 돌아온다.
  const rest = !beats[index + 1] && u >= beat.u + 11;
  if (rest) p.frame = p.assets.manifest.frames[p.assets.manifest.clips.idle.frames[0]];
  else if (typeof beat.f === 'number') p.frame = p.assets.manifest.frames[beat.f];
  else jaw(a, p, beat.f);
  if (a.holding !== d) return;

  const size = hanging(target), radius = Math.min(size.w, size.h) / 2, own = bodyScale(a.data.id);
  const centerOf = (b: Beat): Center => {
    const [ox, oy] = b.to ?? FRONT;
    let x = b.at[0] * own + ox * radius, rot = b.rot ?? 0;
    // 등 뒤에 자리가 없으면 넘기지 않고 앞에서 튕겨 올린다.
    if (run.grabForward && x < radius) { x = radius + (radius - x) * 0.4; rot = -rot; }
    return { x: a.facing * x * S + p.x, y: (b.at[1] * own + oy * radius - (b.up ?? 0)) * S, rot, lie: !!b.lie, belly: b.belly };
  };
  let from = starts.get(run);
  if (!from) {
    const f = target.frame, dir = target.dir ?? 1;
    from = { x: target.x + dir * (f.w / 2 - f.anchor.x) * S, y: target.y + (f.h / 2 - f.anchor.y) * S, rot: 0, lie: false };
    starts.set(run, from);
  }
  const prev = before ? centerOf(before) : from, next = centerOf(beat);
  const span = Math.min(prev.lie ? 3 : 5, (beats[index + 1]?.u ?? GRAB_THROW) - beat.u), t = beat.lie && before && !before.lie ? smooth((u - beat.u + 4) / 6) : smooth((u - beat.u + 1) / span);
  // 눕힐 때는 뒤로 넘어가며 눕고, 일으킬 때는 누운 각도에서 들린다.
  // 바닥에 찍을 때는 붙잡힌 몸이 머리보다 늦지 않게 조금 먼저 내려온다.
  const then = beats[index + 1], dive = !next.lie && then?.lie ? smooth((u - then.u + 4) / 6) : 0;
  const low = dive ? centerOf(then) : next;
  const c: Center = {
    x: mix(mix(prev.x, next.x, t), low.x, dive), y: mix(mix(prev.y, next.y, t), low.y, dive),
    rot: mix(prev.lie ? LYING : prev.rot, next.lie ? prev.belly ? 0 : LYING : next.rot, t),
    lie: next.lie && (prev.lie || t > 0.8),
    belly: next.belly || prev.belly,
  };
  const edge = radius * 0.8 * S;
  c.x = Math.max(edge, Math.min(PIXEL_VIEW_W * S - edge, c.x));
  target.dir = -a.facing as 1 | -1;
  place(target, c);
  flights.set(d, { ...c, total: 0, end: 0, slide: !!GRABS[a.data.id].slide });
  return c;
}

/** 던져진 몸은 놓인 자리에서 날아가며 돌고, 등으로 떨어진다. */
export function flightPose(d: Fighter, p: Pose): { x: number; y: number } | undefined {
  const flight = flights.get(d);
  if (!flight || d.heldBy) return;
  if (d.onGround || d.state !== 'hit') { flights.delete(d); return; }
  const left = (-d.vy + Math.sqrt(d.vy * d.vy + 2 * GRAVITY * Math.max(0, -d.y))) / GRAVITY;
  const half = hanging(p).h / 2 * S;
  if (!flight.total) {
    flight.total = left;
    flight.x -= d.x; flight.y -= d.y - half;
    if (flight.lie) flight.rot = LYING;
    // 한 바퀴를 채워 수평으로 떨어진다. 누운 그림도 머리와 꼬리가 같은 쪽이라 이어진다.
    flight.end = flight.rot > 1.5 ? Math.PI * 2 : -Math.PI * 2;
  }
  const t = 1 - left / flight.total, stay = 1 - smooth(t * 1.6);
  const c = { x: d.x + flight.x * stay, y: d.y - half + flight.y * stay, rot: mix(flight.rot, flight.end, t), lie: flight.slide };
  place(p, c);
  return t < 0.05 ? c : undefined;
}

/** 티라노는 입을 벌리고 다무는 턱 그림을 쓴다. */
export function jaw(a: Fighter, p: Pose, [pose, row]: readonly [number, number]): void {
  if (!p.assets.bite) return;
  p.assets = { manifest: p.assets.manifest, image: p.assets.bite, pixels: p.assets.jawPixels };
  p.frame = { x: pose * 208, y: (row + (a.look === true ? 8 : 0)) * 160, w: 208, h: 160, anchor: { x: 104, y: 144 }, source: 'bite.png' };
}
