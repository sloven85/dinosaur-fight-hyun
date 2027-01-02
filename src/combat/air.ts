import { FIXED_DT, GRAVITY } from '../core/constants';
import { ROUTE_DAMAGE, type ComboLook } from './combos';
import { bodyScale } from './duel';
import type { HitParams, MoveScript, ScriptEvent, ScriptKey } from './moveScript';
import type { MoveData } from './types';

/**
 * 띄운 뒤의 공중 공격.
 *
 * 띄우기(↓+강)가 맞으면 상대가 떨어지는 동안 약으로 두 번까지 더 쳐올리고, 강으로 공룡마다 다른 마무리를 한다.
 * 상대가 떠 있는 높이는 누른 때마다 다르므로, 기술을 시작하는 순간 닿을 때와 뛰어오를 높이를 정한다.
 */
/** 땅에서 치기 · 마주 뛰어올라 치기 · 위로 넘어가 내리치기 · 쏘아 맞히기. */
type AirWay = 'ground' | 'leap' | 'over' | 'shoot';

interface AirSpec {
  name: string;
  look: ComboLook;
  way: AirWay;
  /** 가장 빠를 때 닿는 프레임. */
  start: number;
  poses: readonly number[];
  windup?: readonly number[];
  tip: readonly [number, number];
  hit?: Partial<HitParams>;
  /** 닿는 순간(0) 기준 몇 프레임 뒤에 터질지로 적은 연출. */
  events?: ScriptEvent[];
}

const fx = (f: number, kind: 'dust' | 'shake' | 'flash' | 'splash' | 'feathers' | 'slash' | 'shout', strength = 1, y = 0): ScriptEvent =>
  ({ f, type: 'fx', fx: kind, strength, x: kind === 'dust' ? 0 : 50, y });
const away = (vx: number, vy: number, knockdown: number): Partial<HitParams> => ({ launch: { vx, vy }, knockdown });
/** 땅으로 내리꽂기. 떨어지는 순간 땅이 울린다. */
const smash = (vx: number, quake: number): Partial<HitParams> => ({ launch: { vx, vy: 1150 }, knockdown: 46, quake });

const HEAVY = [22, 23, 24, 25, 26, 27, 28, 29];
const POP_NAME = '한 번 더 쳐올리기';
/** 약: 가볍게 한 번 더 쳐올린다. */
const pops: Record<string, Omit<AirSpec, 'name' | 'way' | 'start'>> = {
  tyrannosaurus: { look: 'rise', poses: [26, 27, 27, 26, 33, 32, 36, 37], tip: [60, -98] },
  triceratops: { look: 'rise', poses: [22, 24, 25, 25, 26, 27, 29, 22], tip: [74, -87] },
  velociraptor: { look: 'claw', poses: [30, 31, 24, 11, 34, 35, 36, 37], tip: [52, -40] },
  spinosaurus: { look: 'rise', poses: [56, 57, 57, 56, 18, 19, 20, 21], tip: [43, -64] },
  ankylosaurus: { look: 'push', poses: [22, 23, 23, 16, 11, 11, 20, 21], tip: [86, -58] },
  stegosaurus: { look: 'rise', poses: [60, 61, 62, 17, 64, 65, 66, 67], tip: [82, -48] },
  carnotaurus: { look: 'rise', poses: [26, 27, 27, 26, 18, 24, 28, 29], tip: [70, -64] },
  pachycephalosaurus: { look: 'push', poses: [60, 61, 56, 57, 64, 65, 66, 67], tip: [62, -53] },
  parasaurolophus: { look: 'rise', poses: [63, 52, 52, 52, 53, 53, 61, 13], tip: [76, -106] },
  therizinosaurus: { look: 'claw', poses: [14, 15, 16, 17, 18, 19, 20, 21], tip: [74, -45] },
  dilophosaurus: { look: 'push', poses: [30, 31, 32, 33, 34, 35, 36, 37], tip: [50, -45] },
  brachiosaurus: { look: 'rise', poses: [56, 57, 57, 56, 18, 19, 20, 21], tip: [121, -100] },
  pteranodon: { look: 'stab', poses: [30, 31, 32, 32, 33, 34, 28, 29], tip: [46, -62] },
};

/** 강: 공룡마다 다른 마무리. */
const ends: Record<string, AirSpec> = {
  tyrannosaurus: { name: '공중에서 덥석', look: 'bite', way: 'ground', start: 11, poses: [30, 31, 32, 32, 33, 34, 36, 37], tip: [61, -112],
    hit: smash(300, 1.3), events: [fx(-8, 'dust')] },
  triceratops: { name: '뿔로 받아 던지기', look: 'rise', way: 'ground', start: 11, poses: [22, 23, 24, 25, 27, 28, 26, 29], tip: [57, -98],
    hit: away(420, -1040, 44), events: [fx(-8, 'dust'), fx(0, 'shake', 0.6)] },
  velociraptor: { name: '공중 발차기', look: 'kick', way: 'leap', start: 12, poses: HEAVY, windup: [23, 11, 11, 24, 25], tip: [63, -70],
    hit: away(1050, -300, 42), events: [fx(-10, 'dust'), fx(0, 'slash')] },
  spinosaurus: { name: '물보라 꼬리치기', look: 'sweep', way: 'ground', start: 12, poses: HEAVY, tip: [87, -46],
    hit: away(1150, -520, 44), events: [fx(-6, 'splash', 1.2), fx(0, 'splash', 1.4), fx(0, 'shake', 0.7)] },
  ankylosaurus: { name: '곤봉 홈런', look: 'burst', way: 'ground', start: 14, poses: [26, 27, 26, 26, 25, 24, 28, 29], windup: [22, 24, 28, 26, 27, 26], tip: [83, -98],
    hit: away(1500, -860, 50), events: [fx(-10, 'dust'), fx(0, 'dust', 1.4), fx(0, 'shake', 1)] },
  stegosaurus: { name: '골판 쏘아 올리기', look: 'rays', way: 'shoot', start: 15, poses: [22, 52, 53, 53, 33, 34, 36, 37], tip: [74, -32],
    hit: away(620, -760, 44), events: [fx(-8, 'dust'), fx(-7, 'flash', 0.7), fx(0, 'shake', 0.7)] },
  carnotaurus: { name: '떨어질 때 들이받기', look: 'dash', way: 'ground', start: 13, poses: [31, 32, 32, 33, 34, 35, 36, 37], windup: [31, 32, 31, 32, 33], tip: [65, -43],
    hit: away(1400, -560, 46), events: [fx(-10, 'dust'), fx(-4, 'dust', 1.3), fx(0, 'shake', 0.9)] },
  pachycephalosaurus: { name: '하늘 박치기', look: 'push', way: 'leap', start: 12, poses: [56, 57, 57, 54, 31, 36, 28, 29], tip: [42, -90],
    hit: away(300, -1080, 44), events: [fx(-9, 'dust', 1.2), fx(0, 'shake', 0.6)] },
  parasaurolophus: { name: '울음으로 날려 보내기', look: 'gust', way: 'ground', start: 13, poses: [30, 31, 32, 32, 33, 34, 36, 37], tip: [90, -88],
    hit: away(900, -820, 46), events: [fx(-8, 'dust'), fx(-1, 'shout'), fx(0, 'shake', 0.8), fx(0, 'flash', 0.6)] },
  therizinosaurus: { name: '하늘 가르기', look: 'claw', way: 'leap', start: 12, poses: [22, 23, 26, 26, 27, 28, 28, 29], windup: [31, 32, 33, 26], tip: [67, -108],
    hit: away(640, -760, 44), events: [fx(-8, 'feathers'), fx(0, 'slash', 1, -200), fx(3, 'slash', 1.3, -120)] },
  dilophosaurus: { name: '번쩍 위에서 치기', look: 'rays', way: 'over', start: 14, poses: [52, 53, 54, 55, 56, 57, 58, 59], tip: [43, -44],
    hit: smash(200, 1), events: [fx(-10, 'flash', 1.2), fx(0, 'flash', 0.8)] },
  brachiosaurus: { name: '긴 목 내리치기', look: 'chop', way: 'ground', start: 15, poses: [53, 54, 54, 55, 64, 56, 58, 59], windup: [53, 54, 54, 55], tip: [120, -100],
    hit: smash(180, 1.8), events: [fx(-8, 'dust'), fx(0, 'shake', 0.8)] },
  pteranodon: { name: '날아올라 내리꽂기', look: 'dive', way: 'over', start: 15, poses: HEAVY, windup: [30, 32, 33, 24, 25], tip: [44, -4],
    hit: smash(260, 1), events: [fx(-10, 'feathers', 1.2), fx(0, 'feathers', 1.4)] },
};

export const airName = (id: string, kind: 'pop' | 'end'): string => (kind === 'pop' ? POP_NAME : ends[id].name);

const arts = new Map<string, AirSpec>(Object.keys(ends).flatMap((id) => [
  [`${id}_RL`, { ...pops[id], name: POP_NAME, way: 'leap', start: 8 }], [`${id}_RH`, ends[id]]] as [string, AirSpec][]));
/** 그림 정보(연속기와 같은 모양). still이면 몸은 그 자리에 두고 날린 것이 맞힌다. */
export const airArt = (moveId: string): Pick<AirSpec, 'poses' | 'windup' | 'tip' | 'look'> & { still: boolean } | undefined => {
  const s = arts.get(moveId);
  return s && { poses: s.poses, windup: s.windup, tip: s.tip, look: s.look, still: s.way === 'shoot' };
};

/** 떠 있는 상대. gap은 두 몸 중심 사이(px), 속도는 px/초. from은 때리는 쪽이 지금 떠 있는 높이. */
export interface Airborne { from: number; gap: number; y: number; vy: number; vx: number; height: number; front: number }

/** 도트 한 칸은 화면 4px. */
const DOT_PX = 4;
/** 상대가 땅에 닿기 직전이어도 이만큼은 떠 있는 채로 맞힌다. */
const LOWEST = -18;
const HIGHEST = -360;
/** 땅에서 치는 기술이 상대가 내려오기를 기다려 주는 최대 프레임. */
const PATIENCE = 16;
/** 날린 것이 날아가는 프레임. */
const FLIGHT = 7;

const fallTo = (foe: Airborne, t: number): number => foe.y + foe.vy * t * FIXED_DT + (GRAVITY * (t * FIXED_DT) ** 2) / 2;
/** t프레임 뒤에 y에 있으려면 지금 가져야 할 세로 속도. */
export const aimFall = (from: number, y: number, t: number): number => (y - from) / (t * FIXED_DT) - (GRAVITY * t * FIXED_DT) / 2;

export function airMove(id: string, kind: 'pop' | 'end', base: MoveData, front: number, body: number, foe: Airborne, last = false): { move: MoveData; vy: number } {
  const s = arts.get(`${id}_${kind === 'pop' ? 'RL' : 'RH'}`)!;
  const mid = foe.height / 2, tip = -s.tip[1] * bodyScale(id) * DOT_PX;
  let at = s.start, y = Math.min(LOWEST, Math.max(HIGHEST, fallTo(foe, at)));
  if (s.way === 'ground') {
    // 끝점 높이에 상대 몸통이 올 때를 기다린다.
    const best = Math.min(LOWEST, mid - tip), give = foe.height * 0.25;
    const fit = (t: number) => Math.min(Math.min(LOWEST, best + give), Math.max(best - give, fallTo(foe, t)));
    for (let t = at, miss = Infinity; t <= s.start + PATIENCE; t++) {
      const off = Math.abs(fit(t) - fallTo(foe, t));
      if (off < miss - 1) { miss = off; at = t; }
      if (off < 1) break;
    }
    y = fit(at);
  }
  const vy = aimFall(foe.y, y, at);
  const near = foe.gap + foe.vx * at * FIXED_DT - front - foe.front;
  const drive = s.way === 'shoot' ? 0 : Math.max(-60, Math.min(420, near + 30));
  const rise = s.way === 'ground' || s.way === 'shoot' ? 0 : Math.min(0, y - mid + tip);
  const down = Math.ceil(Math.sqrt((-2 * rise) / GRAVITY) / FIXED_DT);
  const land = at + 3 + down, frames = Math.max(at + 24, land + 10);
  // 키의 높이는 기술을 시작한 자리에서 잰다. 앞 공격으로 이미 떠 있으면 거기서부터 움직여 땅으로 내려온다.
  const up = (to: number): number => to - foe.from;
  const keys: ScriptKey[] = rise === 0 ? [{ f: 0, x: 0 }, { f: at, x: drive, ease: 'in' }]
    : s.way === 'leap' ? [{ f: 0, x: 0, y: 0 }, { f: 2, y: 0 }, { f: at, x: drive, y: up(rise), ease: 'out' }, { f: at + 3, y: up(rise) }, { f: land, y: up(0), ease: 'in' }]
      // 위로 넘어가는 기술은 상대보다 높이 올랐다가 같이 내려온다.
      : [{ f: 0, x: 0, y: 0 }, { f: 3, y: 0 }, { f: at - 4, x: drive * 0.9, y: up(Math.min(-120, rise - 150)), ease: 'out' },
        { f: at, x: drive, y: up(rise), ease: 'in' }, { f: at + 1, y: up(rise) }, { f: at + 9, y: up(0), ease: 'in' }];
  const damage = kind === 'pop' ? ROUTE_DAMAGE.RL - ROUTE_DAMAGE.R : ROUTE_DAMAGE.RH - ROUTE_DAMAGE.R;
  const blow: HitParams = {
    damage, knockback: 60, hitstun: 20, hitstop: 8,
    ...(kind === 'pop' ? away(110, last ? -640 : -720, 20) : s.hit),
  };
  const events = (s.events ?? []).map((e) => ({ ...e, f: Math.max(1, at + e.f) }));
  const script: MoveScript = { frames, reach: 200, keys, events };
  if (s.way === 'shoot') {
    // 등에서 쏘아 올린 골판이 FLIGHT 프레임 뒤 상대 몸통에 닿는다.
    const from = { x: -body - 20, y: -380 }, t = FLIGHT * FIXED_DT;
    const plate = (f: number, dx: number, dy: number, harmless: boolean): ScriptEvent => ({
      f, type: 'projectile', x: from.x, y: from.y, spin: 18, life: harmless ? 0.5 : 0.3, w: 130, h: 130, sprite: 'assets/effects/stego_plate.png',
      vx: (foe.gap + foe.vx * at * FIXED_DT - 20 + dx) / t, vy: (y - mid - from.y + dy) / t,
      ...(harmless ? { harmless, damage: 0, knockback: 0, hitstun: 0, hitstop: 0 } : blow),
    });
    script.events = [...events, plate(at - FLIGHT, 0, 0, false), plate(at - FLIGHT + 2, -130, -90, true), plate(at - FLIGHT + 4, 110, -170, true)];
  } else {
    script.hits = [{ from: at, to: at + 2, box: { x: -body, y: -760, w: front + 260, h: 960 }, ...blow }];
  }
  return {
    vy,
    move: {
      ...base, id: `${id}_${kind === 'pop' ? 'RL' : 'RH'}`, name: s.name, startupFrames: at, activeFrames: 3, recoveryFrames: frames - at - 3,
      damage, knockback: 60, hitstunFrames: 20, hitstopFrames: 8, hitboxes: [], script,
    },
  };
}
