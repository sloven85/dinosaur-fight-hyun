import { QUICK } from '../../combat/traits';
import type { Look } from '../../data/skins';
import { paintFrame } from './SkinPaint';
import type { Fighter } from '../../combat/Fighter';
import { clipSpanAt } from '../../combat/moveScript';
import { moveTotalFrames, type MoveData } from '../../combat/types';

/**
 * 12종 도트 스프라이트 재생기 (디렉터 확정 계약).
 *
 * 규격: 셀 502×304, 발 기준선 footY=298, 기준 x anchorX=251, 정수배(×4)만.
 * 이 모듈은 그림을 "부위로 잘라 돌리는" 대신 통째로 그려진 프레임을 순서대로 재생한다.
 * 그리는 위치는 항상 배율 격자(아트 1px = 화면 4px)에 맞춘다.
 * 판정·피해·사거리는 이 모듈이 만지지 않는다(전투 쪽 값 그대로).
 */

/** 디렉터 지정 10상태. 아티스트 클립 이름과 1:1로 대응한다. */
export const SPRITE_STATES = ['idle', 'walk', 'jump', 'light', 'strong', 'special', 'hit', 'flail', 'down', 'victory'] as const;
export type SpriteState = typeof SPRITE_STATES[number];

export const STATE_LABELS: Record<SpriteState, string> = {
  idle: '대기', walk: '걷기', jump: '점프', light: '약공격', strong: '강공격',
  special: '특수', hit: '피격', flail: '공중버둥', down: '다운', victory: '승리',
};

/** 아티스트 납품 클립 이름 → 게임 상태. 표에 없는 클립은 받지 않는다. */
export const ART_CLIPS: Record<SpriteState, string> = {
  idle: 'idle', walk: 'walk', jump: 'jump', light: 'light_attack', strong: 'heavy_slam',
  special: 'special', hit: 'hit', flail: 'flail', down: 'down', victory: 'victory',
};

export interface SpriteFrame {
  /** 시트 안의 잘라낸 그림 사각형(원본 픽셀). */
  x: number; y: number; w: number; h: number;
  /** 잘라낸 그림 안에서 발 기준점이 놓이는 위치. 그림이 바닥에서 떠 있으면 경계 밖일 수 있다. */
  anchor: { x: number; y: number };
  /** 원본 파일 이름(추적용). */
  source: string;
  /** 몸 크기를 맞추며 바꾼 배율(scripts/even-out-sizes.py). 그림 위의 때리는 끝점에 곱한다. */
  size?: number;
}

export interface SpriteClip {
  /** manifest.frames 배열의 인덱스 순서. */
  frames: number[];
  /** 프레임별 지속 틱(60Hz). */
  ticks: number[];
  /** 아티스트 원본 ms. 공격 클립을 기술 길이에 맞춰 늘릴 때 기준이 된다. */
  artMs: number[];
  loop: boolean;
  art: string;
  artLabel: string;
}

/** 공격 시트만 사용. 의도적인 공중 여백은 그대로 두고 두 줄 이내만 보정한다. */
export function attackBaseline(rgba: Uint8ClampedArray, stride: number, f: SpriteFrame): number {
  for (let row = f.h - 1; row >= Math.max(0, f.h - 3); row--) {
    const start = (f.y + row) * stride + f.x;
    for (let col = 0; col < f.w; col++) {
      if (rgba[(start + col) * 4 + 3]) return row + 1;
    }
  }
  return f.anchor.y;
}

export interface SpriteManifest {
  version: 1;
  character: string;
  folder: string;
  name: string;
  image: string;
  /** 2P 전용 팔레트 시트(포장 단계에서 인덱스 치환으로 뽑은 것). 없으면 1P 시트를 그대로 쓴다. */
  p2Image?: string;
  facing: 'right' | 'left';
  scale: number;
  cell: [number, number];
  footY: number;
  anchorX: number;
  frames: SpriteFrame[];
  clips: Record<SpriteState, SpriteClip>;
}

export interface SpriteAssets {
  outlines?: Map<SpriteFrame, number[]>;
  pixels?: Uint8ClampedArray;
  jawPixels?: Uint8ClampedArray;
  bite?: HTMLImageElement;
  manifest: SpriteManifest;
  image: CanvasImageSource & { width: number; height: number };
  /** 동종 미러에서 2P가 쓰는 같은 프레임의 다른 팔레트 시트. 프레임 좌표는 1P와 동일하다. */
  p2?: CanvasImageSource & { width: number; height: number };
}

/** 이 캐릭터가 지금 어느 시트로 그려지는가. 2P(미러)만 팔레트 시트를 쓴다 — 모양은 같다. */
export function spriteSheetFor(assets: SpriteAssets, look: Look): CanvasImageSource & { width: number; height: number } {
  return look === true && assets.p2 ? assets.p2 : assets.image;
}

export interface SpriteSample { state: SpriteState; frame: number; /** 클립 안에서 몇 번째 그림인지. */ step: number }

const CONTRACT = { cellW: 502, cellH: 304, footY: 298, anchorX: 251, scale: 4 } as const;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v: unknown, min: number, max = 1 << 16): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/**
 * 저장소의 도트 manifest를 검증한다. 규격이 하나라도 어긋나면 그리지 않고 던진다 —
 * 반쯤 맞는 그림으로 화면을 채우면 손교정 여부를 판단할 수 없기 때문이다.
 */
export function parseSpriteManifest(raw: unknown): SpriteManifest {
  if (!isObject(raw) || raw.version !== 1) throw new Error('도트 manifest 버전이 1이 아닙니다.');
  for (const [key, want] of [['footY', CONTRACT.footY], ['anchorX', CONTRACT.anchorX]] as const) {
    if (raw[key] !== want) throw new Error(`도트 계약 위반: ${key}는 ${want}이어야 합니다(받은 값 ${String(raw[key])}).`);
  }
  if (!Array.isArray(raw.cell) || raw.cell[0] !== CONTRACT.cellW || raw.cell[1] !== CONTRACT.cellH) {
    throw new Error(`도트 계약 위반: 셀은 ${CONTRACT.cellW}×${CONTRACT.cellH}이어야 합니다.`);
  }
  if (raw.p2Image !== undefined && (typeof raw.p2Image !== 'string' || !/^[\w./-]+\.png$/i.test(raw.p2Image) ||
      raw.p2Image.startsWith('/') || raw.p2Image.includes('..'))) {
    throw new Error('2P 팔레트 시트 경로가 올바르지 않습니다.');
  }
  if (typeof raw.character !== 'string' || !raw.character || typeof raw.image !== 'string' ||
      !/^[\w./-]+\.png$/i.test(raw.image) || raw.image.startsWith('/') || raw.image.includes('..')) {
    throw new Error('도트 manifest의 종 이름이나 PNG 경로가 올바르지 않습니다.');
  }
  if (!Array.isArray(raw.frames) || raw.frames.length < 1 || raw.frames.length > 512) {
    throw new Error('도트 manifest의 프레임 수가 범위를 벗어났습니다.');
  }
  const frames = raw.frames.map((f, i) => {
    if (!isObject(f) || !int(f.x, 0) || !int(f.y, 0) || !int(f.w, 1) || !int(f.h, 1) ||
        !isObject(f.anchor) || !int(f.anchor.x, -1024, 1024) || !int(f.anchor.y, -1024, 1024)) {
      throw new Error(`${i}번 프레임의 좌표·발 기준점이 잘못되었습니다.`);
    }
    return {
      x: f.x, y: f.y, w: f.w, h: f.h,
      anchor: { x: f.anchor.x, y: f.anchor.y },
      source: typeof f.source === 'string' ? f.source : '',
      ...(typeof f.size === 'number' && f.size > 0.5 && f.size < 2 ? { size: f.size } : {}),
    } satisfies SpriteFrame;
  });
  if (!isObject(raw.clips)) throw new Error('도트 manifest에 상태 클립이 없습니다.');
  const clips = {} as Record<SpriteState, SpriteClip>;
  for (const state of SPRITE_STATES) {
    const clip = raw.clips[state];
    if (!isObject(clip) || !Array.isArray(clip.frames) || !Array.isArray(clip.ticks) ||
        clip.frames.length < 1 || clip.frames.length !== clip.ticks.length ||
        clip.frames.length > 64) {
      throw new Error(`${STATE_LABELS[state]}(${state}) 클립의 프레임/지속시간이 잘못되었습니다.`);
    }
    const indices = clip.frames.map((v) => {
      if (!int(v, 0, frames.length - 1)) throw new Error(`${state}: 없는 프레임을 가리킵니다.`);
      return v;
    });
    const ticks = clip.ticks.map((v) => {
      if (!int(v, 1, 600)) throw new Error(`${state}: 지속 틱이 범위를 벗어났습니다.`);
      return v;
    });
    const artMs = Array.isArray(clip.artMs) ? clip.artMs.map((v) => (typeof v === 'number' && v > 0 ? v : 0)) : ticks.map((t) => t * 1000 / 60);
    if (artMs.length !== ticks.length) throw new Error(`${state}: 원본 시간 길이가 다릅니다.`);
    clips[state] = {
      frames: indices, ticks, artMs,
      loop: clip.loop === true,
      art: typeof clip.art === 'string' ? clip.art : ART_CLIPS[state],
      artLabel: typeof clip.artLabel === 'string' ? clip.artLabel : STATE_LABELS[state],
    };
  }
  return {
    version: 1, character: raw.character, folder: typeof raw.folder === 'string' ? raw.folder : '',
    name: typeof raw.name === 'string' ? raw.name : raw.character,
    image: raw.image, p2Image: raw.p2Image as string | undefined,
    facing: raw.facing === 'left' ? 'left' : 'right',
    scale: Number.isInteger(raw.scale) ? (raw.scale as number) : CONTRACT.scale,
    cell: [CONTRACT.cellW, CONTRACT.cellH],
    footY: CONTRACT.footY, anchorX: CONTRACT.anchorX, frames, clips,
  };
}

export function clipTicks(clip: SpriteClip): number {
  return clip.ticks.reduce((n, t) => n + t, 0);
}

/**
 * 클립을 특정 틱에서 샘플링한다. `stretchTo`가 있으면 원본 리듬(artMs 비율)을 유지한 채
 * 전체 길이를 그 틱 수에 맞춘다 — 공격은 기술 프레임 수에 맞춰야 접촉 순간과 그림이 어긋나지 않는다.
 */
export function sampleSpriteClip(manifest: SpriteManifest, state: SpriteState, tick: number, stretchTo?: number): SpriteSample {
  const clip = manifest.clips[state];
  const total = clipTicks(clip);
  const safe = Number.isFinite(tick) ? Math.max(0, Math.floor(tick)) : 0;
  let index = 0;
  if (stretchTo && stretchTo > 0) {
    // 비율만 쓴다: 프레임 경계는 원본 리듬 그대로, 전체 길이만 기술 길이.
    const ratio = Math.min(0.999999, safe / stretchTo);
    const totalMs = clip.artMs.reduce((n, v) => n + v, 0) || total;
    let time = ratio * totalMs;
    index = clip.frames.length - 1;
    for (let i = 0; i < clip.artMs.length; i++) {
      if (time < clip.artMs[i]) { index = i; break; }
      time -= clip.artMs[i];
    }
    if (safe >= stretchTo) index = clip.frames.length - 1;
  } else if (clip.loop) {
    let remaining = total > 0 ? safe % total : 0;
    index = clip.frames.length - 1;
    for (let i = 0; i < clip.ticks.length; i++) {
      if (remaining < clip.ticks[i]) { index = i; break; }
      remaining -= clip.ticks[i];
    }
  } else {
    let remaining = Math.min(safe, Math.max(0, total - 1));
    index = clip.frames.length - 1;
    for (let i = 0; i < clip.ticks.length; i++) {
      if (remaining < clip.ticks[i]) { index = i; break; }
      remaining -= clip.ticks[i];
    }
  }
  return { state, step: index, frame: clip.frames[index] };
}

/** 위치를 배율 격자(정수 배)에 맞춘다. 아트 1픽셀 = scale 화면 px. */
export function snapToScale(value: number, scale: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(scale) || scale <= 0) return 0;
  return Math.round(value / scale) * scale;
}

/**
 * 상태 → 재생할 클립. **항상 클립을 돌려준다** — "그림이 없으니 파츠 렌더러로 그린다"는
 * 폴백을 만들지 않기 위해서다(확정 2026-10-29: 파츠 조립 금지, 전신 1프레임만).
 * 매핑이 없는 상태는 가장 가까운 전신 클립으로 보낸다.
 */
export function spriteStateFor(fighter: Fighter): SpriteState {
  switch (fighter.state) {
    case 'idle':
    case 'crouch':
    case 'guard':
    case 'stun':
      return 'idle';
    case 'walk':
      return 'walk';
    case 'jump':
      return fighter.onGround ? 'idle' : 'jump';
    case 'attack': {
      const kind = fighter.attack?.move.kind;
      if (kind === 'heavy') return 'strong';
      if (kind === 'special') return 'special';
      // light이거나 아직 기술 데이터가 붙기 전 프레임: 약공격 전신 그림으로 그린다.
      return 'light';
    }
    case 'hit':
      return fighter.onGround ? 'hit' : 'flail';
    case 'held':
    // 넘어진 동안의 판정 자세. 화면에는 fallenFrame의 쓰러짐 그림을 그린다.
    case 'fallen':
      return 'flail';
    case 'down':
      return 'down';
    case 'victory':
      return 'victory';
    default:
      return 'idle';
  }
}

/** 이 상태를 기술 길이에 맞춰 늘려 재생해야 하는가(공격 3종). */
export function stretchTargetFor(fighter: Fighter, move: MoveData | undefined): number | undefined {
  if (fighter.state !== 'attack' || !move) return undefined;
  const total = moveTotalFrames(move);
  return total > 0 ? total : undefined;
}

/** 쓰러짐 그림 4장: 0 뒤로 젖힘 · 1 엉덩방아 · 2 배를 보임 · 3 누움. */
const FALLEN_ON_BACK_TICK = 19;
/** 일어나기는 넘어지는 앞 두 장을 거꾸로 쓴다. 남은 프레임 기준. */
const GET_UP_SIT = 10;
const GET_UP_STAND = 5;

/** 넘어진 동안 보여 줄 쓰러짐 그림 번호. 맞은 직후엔 넘어지고, 끝나기 직전엔 일어난다. */
export function fallenStep(tick: number, remaining: number, fromAir: boolean): number {
  if (remaining <= GET_UP_STAND) return 0;
  if (remaining <= GET_UP_SIT) return 1;
  // 공중에서 떨어졌으면 이미 뒤집혀 있으므로 등으로 바로 떨어진다.
  if (fromAir) return tick < 6 ? 2 : 3;
  return tick < 3 ? 0 : tick < 7 ? 1 : tick < 12 ? 2 : 3;
}

/** 종별 앉은 그림: [내려가는 중(없으면 바로), 다 앉은 자세]. 스테고 68번은 scripts/add-stego-crouch.py 가 만든다. */
export const CROUCH_FRAMES: Record<string, readonly [number, number]> = {
  tyrannosaurus: [13, 13], triceratops: [12, 13], velociraptor: [12, 13], spinosaurus: [13, 13],
  parasaurolophus: [63, 10],
  ankylosaurus: [70, 71], stegosaurus: [13, 68], carnotaurus: [13, 13], pachycephalosaurus: [13, 13],
  therizinosaurus: [12, 13], dilophosaurus: [12, 13], brachiosaurus: [31, 34], pteranodon: [15, 56],
};
const CROUCH_DOWN_TICKS = 3;

/** 아래를 눌러 앉아 있거나, 앉은 채 막은 반동 중인지. */
export const isCrouched = (fighter: Fighter): boolean =>
  fighter.onGround && (fighter.state === 'crouch' || (fighter.state === 'guard' && fighter.guardCrouching));

export const crouchFrame = (id: string, tick: number): number => CROUCH_FRAMES[id][tick < CROUCH_DOWN_TICKS ? 0 : 1];

/** 캐릭터 하나의 재생 시계. 상태·공격이 바뀌면 처음부터. 피격은 HP가 줄 때 다시 시작. */
export class SpriteClock {
  private key = '';
  private age = 0;
  private health: number | null = null;
  private air = 0;
  /** 넘어진 뒤 흐른 틱. 넘어지지 않았으면 -1. */
  fallenTick = -1;
  /** 앉은 뒤 흐른 틱. 앉지 않았으면 -1. */
  crouchTick = -1;
  reset(): void { this.crouchTick = -1; this.key = ''; this.age = 0; this.health = null; this.air = 0; this.fallenTick = -1; }

  step(fighter: Fighter, frozen: boolean): void {
    const state = spriteStateFor(fighter);
    const key = `${state}:${fighter.attack?.attackId ?? 0}`;
    const hitAgain = fighter.state === 'hit' && this.health !== null && fighter.health < this.health;
    if (key !== this.key || hitAgain) { this.key = key; this.age = 0; }
    else if (!frozen) this.age++;
    // 넘어진 채 KO되면 다시 서지 않고 누운 그림에서 이어 간다.
    if (this.fallenTick >= 0 && fighter.state === 'down') this.age = Math.max(this.age, FALLEN_ON_BACK_TICK);
    if (fighter.state !== 'fallen') this.fallenTick = -1;
    else if (this.fallenTick < 0 || !frozen) this.fallenTick++;
    if (!isCrouched(fighter)) this.crouchTick = -1;
    else if (this.crouchTick < 0 || !frozen) this.crouchTick++;
    if (!frozen) this.air = fighter.onGround ? 0 : this.air + 1;
    if (fighter.onGround) this.air = 0;
    this.health = fighter.health;
  }

  /** 지금 재생할 상태와 그 상태에서 흐른 틱. 판정은 전투 쪽 값을 그대로 쓴다. */
  read(fighter: Fighter): { state: SpriteState; tick: number; air: number } {
    return { state: spriteStateFor(fighter), tick: this.age, air: this.air };
  }
}

/**
 * 한 캐릭터를 그 상태에 맞춰 샘플링한다.
 * 공격은 기술 프레임 수에 그림 전체를 맞추고, 점프는 공중에 떠 있는 동안 원본 길이로 돈다.
 */
export function sampleFighter(manifest: SpriteManifest, fighter: Fighter, clock: SpriteClock): SpriteSample {
  const { state, tick } = clock.read(fighter);
  const move = fighter.state === 'attack' ? fighter.attack?.move : undefined;
  const frame = fighter.attack?.frame ?? 0;
  // 기술이 선언한 구간이 있으면 그 구간 안에서 클립 한 사이클을 처음~끝 고르게 재생한다
  // (end·잡기 점프로 짧아진 구간에서도 클립 뒷장이 나오게). 없으면 기술 전체 길이 기준.
  const span = fighter.state === 'attack' ? clipSpanAt(move?.script, frame) : null;
  if (span) return sampleSpriteClip(manifest, state, frame - span.from, span.to - span.from);
  const stretch = stretchTargetFor(fighter, move);
  if (stretch) return sampleSpriteClip(manifest, state, frame, stretch);
  // 재빠른 공룡은 발도 더 자주 구른다.
  const stride = state === 'walk' ? QUICK[fighter.data.id]?.stride ?? 1 : 1;
  return sampleSpriteClip(manifest, state, Math.round(tick * stride));
}

/**
 * 넘어진 동안 화면에 그릴 그림. 넘어지지 않았으면 undefined.
 * 판정은 sampleFighter의 자세를 그대로 쓴다 — 그림을 눕혔다고 추가타가 빗나가면 안 된다.
 */
export function fallenFrame(manifest: SpriteManifest, fighter: Fighter, clock: SpriteClock): SpriteFrame | undefined {
  if (fighter.state !== 'fallen') return undefined;
  const step = fallenStep(Math.max(0, clock.fallenTick), fighter.fallenFrames, fighter.fellFromAir);
  return manifest.frames[manifest.clips.down.frames[step]];
}

/** 프레임 하나를 화면에 그린다. 고정 등록(anchor) + 정수배만, 프레임별 맞춤 없음. */
export function drawSpriteFrame(
  g: CanvasRenderingContext2D,
  assets: SpriteAssets,
  frame: SpriteFrame,
  x: number,
  y: number,
  facing: 1 | -1,
  scale: number,
  look: Look = false,
  lean=0, sole=0,
): void {
  const { manifest } = assets;
  // 같은 프레임 사각형, 같은 배율. 2P는 팔레트만 다른 시트를 쓴다(모양·크기 동일).
  const image = spriteSheetFor(assets, look), painted = paintFrame(image, frame, manifest.character, look);
  const flip = facing * (manifest.facing === 'right' ? 1 : -1);
  g.save();
  g.imageSmoothingEnabled = false;
  // 아트 픽셀 경계가 화면 배율 격자에 딱 맞도록 위치를 배율 단위로 맞춘다.
  // 이렇게 해야 캐릭터 블록(4px)과 배경 블록(4px)이 같은 격자 위에 놓인다.
  g.translate(snapToScale(x, scale), snapToScale(y, scale));
  g.scale(flip, 1);
  if(lean){g.translate(0,-sole*scale);g.rotate(lean);}
  g.drawImage(painted ?? image, painted ? 0 : frame.x, painted ? 0 : frame.y, frame.w, frame.h,
    -frame.anchor.x * scale, -frame.anchor.y * scale, frame.w * scale, frame.h * scale);
  g.restore();
}
