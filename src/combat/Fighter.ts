import type { Look } from '../data/skins';
import {
  ARENA_LEFT,
  ARENA_RIGHT,
  BASE_MOVE_SPEED,
  FIXED_DT,
  GLIDE_FALL_SPEED,
  GLIDE_MAX_FRAMES,
  GRAVITY,
  HITBOX_OVERSHOOT,
  ATTACK_BUFFER_FRAMES,
  CHORD_FRAMES,
  COMBO_FALL_DELAY,
  COMBO_RELEASE_STUN,
  COMBO_WINDOW,
  DUEL_BUFFER_FRAMES,
  CONSECUTIVE_HIT_LIMIT,
  INPUT_BUFFER_FRAMES,
  JUMP_VELOCITY,
  LEAP_CHARGE_FRAMES,
  LEAP_CHARGE_SPEED,
  LEAP_CHARGE_VELOCITY,
  LINKED_SPECIAL_RATIO,
  MAX_METER,
  METER_PER_SECOND,
  REFUND_FLASH_FRAMES,
  SHOVE_COST,
  SPECIAL_FLASH_FRAMES,
  SPECIAL_REFUND,
  START_METER,
  STRING_DAMAGE,
} from '../core/constants';
import { getCharacter, getMove, type CharacterData } from '../data';
import type { Action } from '../input/actions';
import type { PlayerIndex } from '../input/InputManager';
import { emptyAssets, type CharacterAssets } from '../rendering/CharacterAssets';
import { spriteScale } from '../rendering/rig';
import { FRONT, quickLight } from './duel';
import { aimFall, airMove } from './air';
import { comboMoves, hasCombos, isFinisher, LINK_MIN_DAMAGE, ROUTE_DAMAGE, type ComboRoute, type ComboSet } from './combos';
import { commandMove, type Command } from './commands';
import { newReaction, stepReaction } from './reaction';
import { DAZE_FRAMES, DAZE_REST, HEAVY_HOPS, isFirstLight, lunge, QUICK } from './traits';
import { type ScriptRuntime,
  hasChannel,
  sampleChannel,
  sampleFace,
  sampleParts,
  type MoveScript,
} from './moveScript';
import {
  attackPhase,
  moveTotalFrames,
  type AttackInstance,
  type AttackKind,
  type FighterState,
  type MoveData,
  type Rect,
} from './types';

let nextAttackId = 1;

/** 몸통 판정 폭 비율(디자인 높이 대비). */
const BODY_WIDTH_RATIO = 0.62;
const CROUCH_HEIGHT_RATIO = 0.75;
/** 잡기 단추를 미리 눌러 둘 수 있는 프레임. */
const GRAB_BUFFER = 12;
/** 아래를 뗀 뒤 이만큼 안에 강을 눌러도 띄우기로 친다. */
const RISE_GRACE = 8;
/** 다음 단이 닿을 때까지 상대를 맞은 자세로 붙드는 시간. */
const COMBO_HOLD = 14;
/** 막기를 새로 누른 뒤 이 프레임 안에 맞으면 '딱 막기'. 도움 설정이면 더 넉넉하다. */
const PERFECT_WINDOW = 6;
const PERFECT_WINDOW_ASSIST = 10;
/** 막기를 마구 두드려서는 딱 막기가 나오지 않게 하는, 앞서 누른 때와의 최소 간격. */
const PERFECT_REST = 20;
/** 딱 막힌 쪽이 휘청이는 프레임. */
const STAGGER_FRAMES = 26;
const STAGGER_FALL = 1500;
/** 밀쳐내는 자세를 유지하는 프레임. */
export const SHOVE_FRAMES = 14;

/** 일어난 뒤 잠깐 무적(넘어뜨리기 후 바로 다시 맞지 않게). */
const GET_UP_INVULN_FRAMES = 30;
/** 잔상으로 남길 지난 프레임 수. */
const GHOST_LENGTH = 6;

/** 스크립트 기술이 정한 '보이는 모양'(판정과 무관). */
export interface ScriptVisual {
  rot: number;
  sx: number;
  sy: number;
  ghost: number;
  /** 보이는 모양만 땅 아래로(px). */
  sink: number;
  parts: Record<string, number> | null;
}

/** 잔상 한 장. */
export interface GhostSnapshot {
  x: number;
  y: number;
  facing: 1 | -1;
  visual: ScriptVisual;
  alpha: number;
}

/** Fighter가 필요로 하는 입력 표면. CPU는 항상 false를 돌려주는 구현을 쓴다(프롬프트 5). */
export interface FighterInput {
  isHeld(player: PlayerIndex, action: Action): boolean;
  isPressed(player: PlayerIndex, action: Action): boolean;
}

export const NULL_INPUT: FighterInput = {
  isHeld: () => false,
  isPressed: () => false,
};

/**
 * 한 캐릭터의 전투 상태·물리·기술을 담는다.
 * 계획서 15절 상태(idle·walk·crouch·jump·attack·hit·down·victory)를 따른다.
 */
export class Fighter {
  readonly player: PlayerIndex;
  readonly data: CharacterData;
  readonly moves: Record<AttackKind, MoveData>;
  readonly assets: CharacterAssets;

  x: number;
  y = 0;
  vy = 0;
  onGround = true;
  facing: 1 | -1;
  state: FighterState = 'idle';
  reaction = newReaction();

  health: number;
  /** 이번 경기의 최대 체력. 도움 설정(1P 1.5배)이 걸리면 baseHealth보다 커진다. */
  maxHealth: number;
  meter = START_METER;
  roundWins = 0;

  attack: AttackInstance | null = null;
  hitstunFrames = 0;
  hitstopFrames = 0;
  invulnFrames = 0;
  specialFlashFrames = 0;
  consecutiveHits = 0;
  /** 정신 차릴 틈 없이 이어 맞은 공격들. 이어질수록 덜 아프다. */
  readonly strung = { count: 0, last: -1, rest: 0 };

  kbFrames = 0;
  kbPerFrame = 0;

  /** 동일 캐릭터 대전에서 2P에 보조색을 적용할지. Match가 정한다(계획서 4절). */
  useAlternatePalette = false;
  /** 고른 색. 안 정했으면 미러전 규칙만 따른다(그림에만 쓴다). */
  skin: Look | null = null;
  get look(): Look { return this.skin ?? this.useAlternatePalette; }
  /** 이번에 뜬 뒤 남은 활공 프레임. 착지하면 회복된다(프테라노돈). */
  glideFrames = GLIDE_MAX_FRAMES;
  /** 이번 틱에 활공 중이었는지(렌더링·테스트용). */
  gliding = false;
  /** 이번 틱에 착지했는지(프롬프트 6 착지 먼지 연출용). */
  landedThisStep = false;

  // --- 기술 스크립트(잡기·띄우기·넘어뜨리기·기절) ---
  /** 상대(Match가 연결). 돌진 거리 계산에 쓴다. */
  opponent: Fighter | null = null;
  /** 다단히트를 '연속 피격 1회'로 세기 위한 마지막 공격 id. */
  lastCountedAttackId = -1;
  /** 내가 붙잡고 있는 상대. */
  holding: Fighter | null = null;
  /** 나를 붙잡고 있는 상대. */
  heldBy: Fighter | null = null;
  /** 붙잡힌 동안 보이는 기울기(라디안). */
  heldRot = 0;
  /** 띄워졌을 때 가로 속도(px/초). */
  vx = 0;
  /** 착지하면 넘어질 프레임(띄우기·던지기 후). */
  pendingKnockdown = 0;
  fallenFrames = 0;
  /** 공중에서 떨어져 넘어졌는지(선 채로 넘어진 것과 그림이 다르다). 연출 전용. */
  fellFromAir = false;
  /** 잡기로 던져져 날아가는 중(떨어질 때 크게 울린다). */
  thrown = false;
  /** 띄워져 날아가는 동안의 경과 프레임(0 = 날아가는 중 아님). 연출 전용. */
  airTumble = 0;
  stunFrames = 0;
  /** 막은 직후 반동 남은 프레임. */
  guardFrames = 0;
  /** 스크립트 기술의 보이는 모양. 스크립트 기술이 아니면 null. */
  scriptVisual: ScriptVisual | null = null;
  /** 잔상(오래된 것부터). */
  ghosts: GhostSnapshot[] = [];

  private airAttackUsed = false;
  private bufferedAttack: AttackKind | null = null;
  private bufferFrames = 0;
  private inputLeft = false;
  private inputRight = false;
  private inputUp = false;
  private inputUpHeld = false;
  private inputDown = false;
  /** 대시(요청 2026-10-02): 같은 방향을 두 번 누르면 앞 대시 / 뒤 백스텝. */
  dashFrames = 0;
  dashDir: 1 | -1 = 1;
  /** 방금 대시가 앞(상대 쪽)인지. 연출(잔상·먼지)용. */
  dashForward = true;
  private lastTapDir: -1 | 0 | 1 = 0;
  private lastTapAge = 999;
  private prevLeftHeld = false;
  private prevRightHeld = false;
  /** 도약 돌진 전진 잔여 프레임과 프레임당 이동량. */
  private leapFrames = 0;
  private leapPerFrame = 0;

  constructor(
    player: PlayerIndex,
    characterId: string,
    x: number,
    facing: 1 | -1,
    assets: CharacterAssets = emptyAssets(characterId),
  ) {
    this.player = player;
    this.data = getCharacter(characterId);
    this.assets = assets;
    this.x = x;
    this.facing = facing;
    this.maxHealth = this.data.baseHealth;
    this.health = this.maxHealth;
    this.moves = {
      light: getMove(this.data.moves.light),
      heavy: getMove(this.data.moves.heavy),
      special: getMove(this.data.moves.special),
    };
  }

  // --- 판정 상자 ---
  impactTiming = false;
  duel = false;
  throwGrace = 0;
  get throwable() {
    if (this.onGround && this.state === 'hit' && this.reelFrames > 0) return true;
    return this.onGround && !this.throwGrace && !this.invulnFrames &&
      !['guard', 'hit', 'stun', 'held', 'fallen', 'down', 'victory'].includes(this.state);
  }
  /** 딱 막혀 휘청이는 동안(잡기도 들어간다). */
  reelFrames = 0;
  punishFrames = 0;
  /** 다시 어질어질해지지 않는 남은 시간과, 던져진 뒤 일어날 때 걸릴지. */
  dazeRest = 0;
  dazeOnRise = false;
  /** 밀려나다 벽에 부딪칠 예정인지. */
  splat = false;
  /** 던져진 몸이 땅에 닿을 때 흔들리는 세기. */
  quake = 0;
  /** 상대가 움직이지 못하는 동안 잇달아 맞힌 횟수와 화면에 남길 시간. */
  comboHits = 0;
  comboFrames = 0;
  /** 연속기 첫 강공격의 넘어뜨리기·띄우기. 다음 단으로 이어지지 않을 때만 터진다. */
  deferredFall: { launch?: { vx: number; vy: number }; knockdown: number; frames: number } | null = null;
  private comboQueue: AttackKind[] = [];
  private combos: ComboSet | null = null;
  private jumpBuffer = 0;
  /** 내가 띄워 아직 떠 있는 상대에게 여기까지 이었다(R, RL, RLL). 상대가 땅에 닿으면 사라진다. */
  juggle = '';
  /** 끊긴 특수기의 게이지가 돌아와 반짝이는 남은 시간. */
  refundFrames = 0;
  /** 아래를 뗀 지 몇 프레임인지. 살짝 먼저 떼도 띄우기가 나간다. */
  private downAge = 99;
  private bufferedRise = false;
  private chord: { id: number; first: 'light' | 'heavy'; side: number } | null = null;
  private tapFacing = 0;
  private command?: Command;
  private firstButton?: 'light' | 'heavy';

  get recovering(): boolean {
    const a = this.attack;
    const s = a?.move.script;
    if (!a || !s || this.holding || this.state !== 'attack') return false;
    if (s.grab) return !!a.script?.grabResolved && !a.script.grabbed;
    if (s.counter || !s.hits?.length) return false;
    return s.hits.every(h => a.frame > h.to);
  }

  get hurtFront(): number {
    return this.duel ? FRONT[this.data.id] * 4 : this.bodyFront;
  }

  get canChain(): boolean {
    const a = this.attack;
    return this.duel && this.onGround && this.state === 'attack' && a?.move.kind === 'light'
      && a.confirmedAt !== undefined && a.frame - a.confirmedAt < 8;
  }

  /** 이 공룡이 약·강 연속기를 쓰는지. */
  get comboFighter(): boolean {
    return this.duel && hasCombos(this.data.id);
  }

  /** 지금 이어 누를 수 있는 단추. 앞 공격이 막히지 않고 맞은 직후나, 띄운 상대가 떠 있는 동안에만 있다. */
  get comboOptions(): AttackKind[] {
    const a = this.attack, special: AttackKind[] = this.isMeterFull() ? ['special'] : [];
    if (this.juggleOpen) return ['light', 'heavy', ...special];
    if (!a?.combo || a.combo[0] === 'R' || this.state !== 'attack' || a.confirmedAt === undefined || isFinisher(a.combo)) return [];
    // 첫 강공격은 상대가 넘어지기 전에만 이어진다.
    if (a.frame - a.confirmedAt >= this.comboWindow(a.combo)) return [];
    return ['light', 'heavy', ...special];
  }

  /** 띄운 상대를 지금 공중에서 더 칠 수 있는지. */
  private get juggleOpen(): boolean {
    const a = this.attack, foe = this.opponent;
    if (!this.juggle || !foe || foe.state !== 'hit' || foe.onGround || !this.onGround && !a) return false;
    return a ? this.state === 'attack' && a.combo === this.juggle && a.confirmedAt !== undefined : this.canAct();
  }

  private comboWindow(combo: string): number {
    if (combo === 'H') return COMBO_FALL_DELAY - 1;
    // 프테라는 맞힌 뒤 곧 날아오르므로 조금 짧다.
    return combo === 'L' && this.data.id === 'pteranodon' ? 12 : COMBO_WINDOW;
  }

  private comboSet(): ComboSet {
    return this.combos ??= comboMoves(this.data.id, this.moves, this.hurtFront, this.bodyFront);
  }

  /** 기억해 둔 단추로 다음 단을 시작한다. */
  private tryCombo(): boolean {
    const a = this.attack, opp = this.opponent, options = this.comboOptions;
    if (!a?.combo || !opp || !options.length) return false;
    // 지금 쓸 수 없는 단추(게이지가 모자란 특수기)는 건너뛰고, 그 뒤에 누른 것을 본다.
    while (this.comboQueue.length && !options.includes(this.comboQueue[0])) this.comboQueue.shift();
    const kind = this.comboQueue[0];
    if (!kind) return false;
    if (this.juggle) return this.startAir(kind);
    this.comboQueue.shift();
    const route = a.combo + (kind === 'light' ? 'L' : 'H'), dealt = a.dealt ?? ROUTE_DAMAGE[a.combo];
    if (this.holding) {
      opp.y = 0;
      opp.hitstunFrames = COMBO_RELEASE_STUN;
    }
    const rest = this.comboQueue;
    this.endAttack();
    this.comboQueue = kind === 'special' ? [] : rest;
    this.frozenAttack = this.bufferedAttack = null;
    // 늦게 이어도 다음 타가 닿을 때까지는 맞은 자세로 붙들어 둔다.
    if (opp.state === 'hit') opp.hitstunFrames = Math.max(opp.hitstunFrames, kind === 'special' ? this.specialReach + 4 : COMBO_HOLD);
    this.facing = opp.x >= this.x ? 1 : -1;
    opp.deferredFall = null;
    // 크게 밀어내는 공격도, 이어 누르면 닿는 거리에 붙들어 둔다.
    if (this.data.id === 'ankylosaurus' && a.combo === 'L') opp.kbPerFrame *= 0.5;
    if (this.data.id === 'pachycephalosaurus' && a.combo === 'H') opp.kbPerFrame *= 0.45;
    // 끝거리에서 맞혔으면 더 밀려나지 않게 해서 다음 타가 닿게 한다.
    if (Math.abs(opp.x - this.x) - this.hurtFront - opp.hurtFront > 60) opp.kbPerFrame *= 0.25;
    opp.splat = false;
    opp.dropGuardTime();
    if (kind === 'special') {
      this.linkSpecial(a.combo.length);
      return true;
    }
    this.startMove(this.comboSet()[route as ComboRoute]);
    this.linkDamage(route, dealt);
    return true;
  }

  /** 연속기 도중에 보호 무적이 끼어들어 다음 단이 헛나가지 않게 한다. 다음 첫 타에서 다시 걸린다. */
  private dropGuardTime(): void {
    if (this.invulnFrames <= 0) return;
    this.invulnFrames = 0;
    this.consecutiveHits = CONSECUTIVE_HIT_LIMIT - 1;
  }

  /** 이어 친 공격의 피해를, 지금까지 준 피해와 합쳐 그 차례의 몫(ROUTE_DAMAGE)이 되도록 맞춘다. */
  private linkDamage(route: string, dealt: number): void {
    const a = this.attack!, add = Math.max(LINK_MIN_DAMAGE, ROUTE_DAMAGE[route] - dealt);
    a.combo = route;
    a.dealt = dealt + add;
    a.scale = add / STRING_DAMAGE[Math.min(route.length, STRING_DAMAGE.length) - 1] / a.move.damage;
  }

  /** 특수기가 처음 닿는 프레임(이어질 때 상대를 그때까지 붙들어 둔다). */
  private get specialReach(): number {
    const script = this.moves.special.script;
    if (!script) return this.moves.special.startupFrames;
    // 반격 자세인 특수기는 이어질 때 기다리지 않고 바로 후려친다.
    const { counter } = script;
    if (counter) return Math.min(...script.hits!.filter((h) => h.onCounter).map((h) => h.from)) - counter.success;
    // 머리 위에서 떨어지는 것은 한가운데로 오는 것이 상대 키까지 내려오는 때를 본다.
    const shots = (script.events ?? []).flatMap((e) => (e.type !== 'projectile' || e.harmless || (e.at === 'opponent' && e.x) ? []
      : [e.f + (e.at === 'opponent' ? (-(this.opponent?.bodyHeight ?? 0) - e.y) / (e.vy ?? 1) / FIXED_DT : 0)]));
    return Math.min(script.grab?.from ?? Infinity, ...(script.hits ?? []).map((h) => h.from), ...shots);
  }

  /** 앞 공격에 이어 특수기를 바로 쓴다. hits는 그 앞에 맞힌 횟수. */
  private linkSpecial(hits: number): void {
    const { special } = this.moves, counter = special.script?.counter;
    this.startMove(special);
    this.meter -= special.meterCost;
    this.attack!.linked = true;
    this.attack!.scale = Math.max(1, LINKED_SPECIAL_RATIO / STRING_DAMAGE[Math.min(hits, STRING_DAMAGE.length - 1)]);
    if (counter) {
      this.attack!.script!.countered = true;
      this.attack!.frame = counter.success;
      this.applyScriptFrame();
    }
  }

  /** 떠 있는 상대에게 약·강·특수기를 잇는다. */
  private startAir(kind: AttackKind): boolean {
    const foe = this.opponent!, route = this.juggle + (kind === 'light' && this.juggle.length < 3 ? 'L' : 'H');
    const dealt = this.attack?.dealt ?? ROUTE_DAMAGE[this.juggle];
    if (kind === 'special') {
      // 특수기는 상대가 땅에 떨어지는 순간에 맞춘다. 아직 높으면 조금 내려올 때까지 기다린다.
      const reach = Math.max(6, this.specialReach - 2), left = foe.airLeft;
      if (!this.onGround || left > reach * 1.3 + 4) return false;
      foe.vy = aimFall(foe.y, 0, reach);
      foe.pendingKnockdown = 0;
      foe.hitstunFrames = Math.max(foe.hitstunFrames, 8);
    }
    const last = this.comboQueue.slice(1), hits = this.juggle.length;
    if (this.attack) this.endAttack();
    this.comboQueue = kind === 'special' ? [] : last;
    this.frozenAttack = this.bufferedAttack = null;
    this.facing = foe.x >= this.x ? 1 : -1;
    foe.dropGuardTime();
    if (kind === 'special') {
      this.juggle = '';
      this.linkSpecial(hits);
      return true;
    }
    const pop = route.endsWith('L');
    const { move, vy } = airMove(this.data.id, pop ? 'pop' : 'end', this.moves[kind], this.hurtFront, this.bodyFront, {
      from: this.y, gap: Math.abs(foe.x - this.x), y: foe.y, vy: foe.vy, vx: foe.vx * this.facing, height: foe.bodyHeight, front: foe.hurtFront,
    }, route.length === 3);
    foe.vy = vy;
    this.startMove(move);
    this.linkDamage(route, dealt);
    return true;
  }

  /** 떨어지고 있을 때 땅에 닿기까지 남은 프레임. */
  get airLeft(): number {
    return this.onGround ? 0 : (Math.sqrt(this.vy ** 2 - 2 * GRAVITY * this.y) - this.vy) / GRAVITY / FIXED_DT;
  }

  /** 아무것도 하기 전에 끊긴 특수기는 게이지를 반 돌려준다. */
  refundSpecial(): void {
    const a = this.attack, run = a?.script, script = a?.move.script;
    if (!this.duel || a?.move.kind !== 'special' || a.linked || !run || !script) return;
    const acted = run.landed.size > 0 || run.grabbed || run.countered || a.contacted
      || (script.events ?? []).some((e, i) => e.type === 'projectile' && !e.harmless && run.fired.has(i));
    const over = Math.max(script.grab?.to ?? 0, script.counter?.to ?? 0, ...(script.hits ?? []).map((h) => h.to));
    if (acted || (over > 0 && a.frame > over)) return;
    this.meter = Math.min(MAX_METER, this.meter + a.move.meterCost * SPECIAL_REFUND);
    this.refundFrames = REFUND_FLASH_FRAMES;
  }
  private frozenAttack: AttackKind | null = null;
  private frozenAge = 0;

  /** Public-art recoil is visual only: never move roots, hitboxes, or held attachments. */
  startImpactRecoil(kind: AttackKind, direction: 1 | -1): void {
    if (!this.impactTiming) return;
    const spring = this.reaction.torso;
    const sign = -direction * this.facing;
    spring.value = Math.max(-3, Math.min(3, spring.value + sign * (kind === 'light' ? 1 : 2)));
    spring.velocity = Math.max(-220, Math.min(220, spring.velocity + sign * 200));
  }

  /** Terminal poses must never inherit an attack, hold, guard, or recoil deformation. */
  finishRound(state: 'down' | 'victory' | 'crouch'): void {
    this.deferredFall = null;
    this.comboQueue = [];
    this.frozenAttack = null;
    this.frozenAge = 0;
    this.releaseHold();
    this.heldBy = null; this.heldRot = 0;
    this.attack = null; this.scriptVisual = null; this.ghosts = [];
    this.reaction = newReaction();
    this.hitstunFrames = this.hitstopFrames = this.invulnFrames = this.specialFlashFrames = 0;
    this.kbFrames = this.kbPerFrame = this.vx = this.vy = 0;
    this.pendingKnockdown = this.fallenFrames = this.airTumble = this.stunFrames = this.guardFrames = 0;
    this.fellFromAir = this.thrown = false; this.dashFrames = this.leapFrames = this.leapPerFrame = 0;
    this.bufferedAttack = null; this.bufferFrames = 0;
    this.inputLeft = this.inputRight = this.inputUp = this.inputUpHeld = this.inputDown = false;
    this.gliding = false;
    this.y = Math.min(0, this.y); this.onGround = this.y === 0;
    this.state = state;
  }

  /** Continue gravity after combat stops; no input or attacks run during this descent. */
  settleAfterRound(dt: number): void {
    if (this.state !== 'down' && this.state !== 'victory' && this.state !== 'crouch') return;
    if (this.onGround) { this.y = 0; this.vy = 0; return; }
    this.vy += GRAVITY * dt;
    this.y = Math.min(0, this.y + this.vy * dt);
    if (this.y === 0) { this.onGround = true; this.vy = 0; this.landedThisStep = true; }
  }

  private get masterBox() {
    const rig = this.assets.rig;
    if (!rig || !rig.master.usable || !rig.master.box) return null;
    return { box: rig.master.box, rootX: rig.root.x, rootY: rig.root.y };
  }

  /**
   * 리그 실측 상자를 화면(디자인 px) 기준으로 환산한 값.
   * 새 아트는 화면 키의 약 2.7배(슈퍼샘플)로 그려져 있어, 실측 상자를 그대로 쓰면
   * 판정·이동 범위가 실제 화면 크기의 2.7배가 된다. 렌더러와 같은 배율로 환산해 쓴다.
   */
  private get displayBox(): {
    w: number;
    h: number;
    left: number;
    right: number;
    top: number;
    bottom: number;
  } | null {
    const master = this.masterBox;
    if (!master) return null;
    const scale = spriteScale(this.data.displayHeight, master.box);
    const { box, rootX, rootY } = master;
    return {
      w: box.w * scale,
      h: box.h * scale,
      left: (box.minX - rootX) * scale,
      right: (box.maxX - rootX) * scale,
      top: (box.minY - rootY) * scale,
      bottom: (box.maxY - rootY) * scale,
    };
  }

  get bodyWidth(): number {
    const box = this.displayBox;
    return box ? box.w : this.data.displayHeight * BODY_WIDTH_RATIO;
  }

  get bodyHeight(): number {
    const box = this.displayBox;
    const base = box ? box.h : this.data.displayHeight;
    return base * (this.state === 'crouch' ? CROUCH_HEIGHT_RATIO : 1);
  }

  /**
   * 몸통 판정. 리그의 실측 마스터 경계를 화면 크기로 환산해 쓴다(계획서 3절).
   * 리그가 없으면 표시 높이 기반 임시 판정으로 대체한다.
   */
  hurtbox(): Rect {
    const box = this.displayBox;
    if (!box) {
      const halfW = this.bodyWidth / 2;
      return {
        left: this.x - halfW,
        right: this.x + halfW,
        top: this.y - this.bodyHeight,
        bottom: this.y,
      };
    }

    const crouch = this.state === 'crouch' ? CROUCH_HEIGHT_RATIO : 1;
    const left = box.left;
    const right = this.hurtFront;
    const top = box.top * crouch;
    const bottom = box.bottom;

    return this.facing === 1
      ? { left: this.x + left, right: this.x + right, top: this.y + top, bottom: this.y + bottom }
      : { left: this.x - right, right: this.x - left, top: this.y + top, bottom: this.y + bottom };
  }

  /** 판정 프레임에만 켜지는 공격 상자. 렌더링과 분리되어 있다(계획서 16절 프롬프트 2). */
  activeHitboxes(): Rect[] {
    if (this.state !== 'attack' || !this.attack) return [];
    const { move, frame } = this.attack;
    if (move.script) return [];
    if (attackPhase(move, frame) !== 'active') return [];

    const shift = this.hitboxShift(move);
    const boxes: Rect[] = [];
    for (const hitbox of move.hitboxes) {
      if (frame < hitbox.startFrame || frame > hitbox.endFrame) continue;
      const top = this.y + hitbox.y;
      const bottom = top + hitbox.height;
      const x = hitbox.x + shift;
      const left = this.facing === 1 ? this.x + x : this.x - x - hitbox.width;
      boxes.push({ left, right: left + hitbox.width, top, bottom });
    }
    return boxes;
  }

  // --- 규칙 판정 ---

  canAct(): boolean {
    return (
      this.state === 'idle' ||
      this.state === 'walk' ||
      this.state === 'crouch' ||
      this.state === 'jump' ||
      this.state === 'guard'
    );
  }

  /**
   * 방어(마스터 결정 2026-10-01): 땅에서 뒤 또는 아래를 누르고 있으면 막는다.
   * 4세도 쓰도록 버튼을 늘리지 않는다. 잡기는 Match에서 방어를 무시한다.
   */
  isGuarding(opponent: Fighter, level: 'high' | 'mid' | 'low' = 'mid'): boolean {
    if (!this.onGround) return false;
    if (this.state !== 'idle' && this.state !== 'walk' && this.state !== 'crouch' && this.state !== 'guard') return false;
    const stance = this.guardKind(opponent);
    if (stance === null) return false;
    // 뒤로 막으면 높이와 상관없이 다 막는다. 앉아 막기는 위에서 찍는 공격만 못 막는다(도움 설정이면 그것도 막는다).
    return this.guardAll || stance === 'stand' || level !== 'high';
  }

  /** 가까이서 공격이 오는 동안 뒤를 누르고 있는지. 뒷걸음질을 멈추고 버틴다. */
  get bracing(): boolean {
    const foe = this.opponent;
    if (!this.duel || !foe || !this.onGround || this.dashFrames > 0) return false;
    if (this.state !== 'idle' && this.state !== 'walk') return false;
    if (foe.state !== 'attack' || foe.recovering || this.guardKind(foe) !== 'stand') return false;
    return foe.attack?.move.kind === 'special' || Math.abs(foe.x - this.x) - this.hurtFront - foe.hurtFront < BRACE_RANGE;
  }

  /** 라운드 시작 등장 자세를 보여 줄지(Match가 intro 앞부분에만 켠다, 연출 전용). */
  entrancePose = false;

  /** 도움 설정: 높이와 상관없이 막는다(Match가 1P에만 켠다). */
  guardAll = false;
  /** 막기를 새로 누른 뒤 지난 프레임. 연달아 두드리면 딱 막기로 치지 않는다. */
  private guardAge = Infinity;
  private guardFresh = false;
  private guardKeyHeld = false;
  /** CPU가 우연히 너무 자주 딱 막지 않게 끄는 스위치. 사람은 늘 켜져 있다. */
  perfectAllowed = true;
  /** 마지막으로 막은 공격(여러 번 때리는 기술도 게이지는 한 번만 준다). */
  lastGuardedAttackId = -1;
  /** 이번 틱에 밀쳐내기를 눌렀는지. 실제로 밀지는 Match가 정한다. */
  shoveWanted = false;
  /** 밀쳐내는 자세의 남은 프레임. */
  shoveFrames = 0;

  /** 지금 맞는 공격을 맞기 직전에 막았는지. */
  get perfectGuard(): boolean {
    return this.duel && this.perfectAllowed && this.guardFresh && this.guardAge <= (this.guardAll ? PERFECT_WINDOW_ASSIST : PERFECT_WINDOW);
  }

  private readGuardTap(): void {
    const opp = this.opponent;
    if (!opp) return;
    const held = this.inputDown || this.holdingBack(opp);
    this.guardAge += 1;
    if (held && !this.guardKeyHeld) {
      this.guardFresh = this.guardAge > PERFECT_REST;
      this.guardAge = 0;
    }
    this.guardKeyHeld = held;
  }

  /** 하던 동작이 끊기고 비틀거린다(딱 막힘·밀쳐짐). 피해는 없다. */
  stagger(direction: 1 | -1, push: number, frames = STAGGER_FRAMES): void {
    this.releaseHold();
    this.endAttack();
    this.comboQueue = [];
    this.frozenAttack = this.bufferedAttack = null;
    this.deferredFall = null;
    this.state = 'hit';
    this.hitstunFrames = frames;
    this.vx = 0;
    // 뛰어들다 끊겼으면 곧장 떨어뜨려, 막은 쪽이 땅에서 반격할 수 있게 한다.
    if (!this.onGround) this.vy = Math.max(this.vy, STAGGER_FALL);
    this.leapFrames = this.dashFrames = 0;
    this.kbPerFrame = (direction * push) / SHOVE_FRAMES;
    this.kbFrames = SHOVE_FRAMES;
  }
  /** 막은 순간의 자세(반동 동안 유지). */
  private grabBuffer = 0;
  private guardHeldKind: 'stand' | 'crouch' = 'stand';

  /**
   * 지금 방어 자세: 뒤를 누르면 서서 막기, 아래(또는 아래+뒤)를 누르면 앉아 막기. 없으면 null.
   * 막는 반동 중에는 막은 자세를 유지한다(상대가 몸을 통과해 왕복해도 방어가 풀리지 않게).
   */
  guardKind(opponent: Fighter): 'stand' | 'crouch' | null {
    if (this.state === 'guard') return this.guardHeldKind;
    if (this.inputDown) return 'crouch';
    return this.holdingBack(opponent) ? 'stand' : null;
  }

  /**
   * 상대 반대쪽을 누르고 있는지. 특수기는 머리 위나 등 뒤로 넘어오므로,
   * 기술이 시작될 때 뒤였던 쪽을 계속 누르고 있어도 막는 것으로 친다.
   */
  private holdingBack(opponent: Fighter): boolean {
    if (this.x <= opponent.x ? this.inputLeft : this.inputRight) return true;
    const attack = opponent.state === 'attack' ? opponent.attack : null;
    if (attack?.move.kind !== 'special' || !attack.script) return false;
    return attack.script.startFacing === -1 ? this.inputLeft : this.inputRight;
  }

  /** 지금 방어 자세를 보여 줄지(뒤·아래를 누르고 서 있음). 연출용. */
  get guardStance(): boolean {
    if (!this.onGround || !this.opponent) return false;
    if (this.state === 'guard') return true;
    if (this.state !== 'idle' && this.state !== 'walk' && this.state !== 'crouch') return false;
    return this.isGuarding(this.opponent);
  }

  /** 앉아 막는 중인지(연출: 더 낮게 웅크리고 방패도 아래로). */
  get guardCrouching(): boolean {
    return this.guardStance && !!this.opponent && this.guardKind(this.opponent) === 'crouch';
  }

  isMeterFull(): boolean {
    return this.meter >= MAX_METER;
  }

  /** 기술별 최대 도달 거리(중심에서 바깥쪽 끝까지, 디자인 px). CPU가 사거리를 판단할 때 쓴다. */
  reachOf(kind: AttackKind): number {
    const script = this.moves[kind].script;
    if (script) return this.bodyFront + script.reach;
    return this.bodyFront + HITBOX_OVERSHOOT[kind];
  }

  /**
   * 몸 앞끝(중심에서 얼굴 쪽 바깥 경계, 디자인 px). 새 아트 비율을 따라가도록
   * 기술 판정 상자의 가로 위치는 이 값을 기준으로 잡는다(마스터 결정 2026-10-01).
   */
  get bodyFront(): number {
    const box = this.displayBox;
    return box ? box.right : this.bodyWidth / 2;
  }

  /** moves.json의 가장 앞 상자 끝을 '몸 앞끝 + 초과분'에 맞추는 가로 이동량. */
  private hitboxShift(move: MoveData): number {
    let dataFront = 0;
    for (const hitbox of move.hitboxes) dataFront = Math.max(dataFront, hitbox.x + hitbox.width);
    return this.bodyFront + HITBOX_OVERSHOOT[move.kind] - dataFront;
  }

  /**
   * 계획서 2절 도움 설정: 최대 체력을 baseHealth의 배수로 다시 잡는다.
   * 라운드가 시작될 때마다 resetForRound가 이 값을 기준으로 체력을 채운다.
   */
  setMaxHealthMultiplier(multiplier: number): void {
    this.maxHealth = Math.round(this.data.baseHealth * multiplier);
    this.health = this.maxHealth;
  }

  // --- 진행 ---

  step(input: FighterInput, dt: number): void {
    this.landedThisStep = this.shoveWanted = false;
    if (this.state === 'down' || this.state === 'victory') return;

    if (this.duel && (!this.canAct() || this.state === 'guard' || !this.onGround)) {
      this.dashFrames = this.lastTapDir = 0;
    }

    if (this.duel && input.isPressed(this.player, 'up')) this.jumpBuffer = 5;
    if (this.duel && input.isPressed(this.player, 'grab')) this.grabBuffer = GRAB_BUFFER;
    if (this.punishFrames > 0) this.punishFrames--;
    if (this.comboFrames > 0) this.comboFrames--;
    // 연속기는 공격이 나간 뒤 아무 때나 눌러 두면 맞는 순간 이어진다.
    if (this.state === 'attack' && this.attack?.combo) {
      for (const kind of ['light', 'heavy', 'special'] as const) {
        if (!input.isPressed(this.player, kind)) continue;
        // 누른 차례대로 기억한다. 세 단을 채우고도 남는 단추는 버린다.
        if (kind === 'special') { if (this.isMeterFull()) this.comboQueue = ['special']; }
        else if (this.attack.combo.length + this.comboQueue.length < (this.attack.combo[0] === 'R' ? 4 : 3)) this.comboQueue.push(kind);
      }
    }

    if (this.hitstopFrames > 0) {
      if (this.impactTiming && !(this.duel && input.isPressed(this.player,'light') && input.isPressed(this.player,'heavy'))) {
        for (const kind of ['light', 'heavy', 'special'] as const) {
          if (input.isPressed(this.player, kind)) {
            this.frozenAttack = kind;
            this.frozenAge = 0;
          }
        }
      }
      this.hitstopFrames -= 1;
      return;
    }

    // Count only non-stop frames, including held frames. A later hitstop pauses
    // this age but never renews an old press; only a new press starts a new age.
    if (this.impactTiming && this.frozenAttack && ++this.frozenAge > (this.duel ? this.bufferTime : 8)) {
      this.frozenAttack = null;
    }

    this.updateGhosts();
    stepReaction(this.reaction, dt);

    // 붙잡힌 동안 위치는 잡은 쪽(Match)이 정한다.
    if (this.state === 'held') {
      this.readInput(input);
      if (this.duel) {
        this.jumpBuffer = 0;
        this.bufferedAttack = null;
      }
      return;
    }

    if (this.invulnFrames > 0) this.invulnFrames -= 1;
    if (this.throwGrace > 0) this.throwGrace--;
    if (this.dazeRest > 0) this.dazeRest--;
    if (this.specialFlashFrames > 0) this.specialFlashFrames -= 1;
    if (this.refundFrames > 0) this.refundFrames--;
    if (this.juggle && (this.opponent?.state !== 'hit' || this.opponent.onGround)) this.juggle = '';

    this.command = this.firstButton = undefined;
    this.readInput(input);
    if (this.duel) this.readGuardTap();
    if (this.shoveFrames > 0) this.shoveFrames--;
    if (this.impactTiming && this.frozenAttack) {
      if (this.canAct() || this.canChain) {
        this.bufferAttack(this.frozenAttack);
        this.frozenAttack = null;
      }
    }
    if (!this.duel) this.tickBuffer();

    if (this.kbFrames > 0) {
      this.x += this.kbPerFrame;
      this.kbFrames -= 1;
      if (this.splat && !this.kbFrames) {
        this.splat = false;
        if (this.state === 'hit' && this.onGround) this.daze();
      }
    }

    // 도약 돌진 전진분. 넉백과 별개로 적용한다.
    if (this.leapFrames > 0) {
      this.x += this.leapPerFrame;
      this.leapFrames -= 1;
    }

    this.meter = Math.min(MAX_METER, this.meter + METER_PER_SECOND * dt);

    switch (this.state) {
      case 'hit':
        if (!this.onGround) {
          // 띄워진 동안은 착지할 때까지 경직이 이어진다. 넘어질 예정이면 뒤로 돌며 날아간다.
          this.x += this.vx * dt;
          // 연출용 공중 경과(렌더러가 ±15° 안의 젖힘·허우적으로 바꾼다).
          this.airTumble += 1;
          break;
        }
        if (this.deferredFall && --this.deferredFall.frames <= 0) {
          const { launch, knockdown } = this.deferredFall;
          this.deferredFall = null;
          if (launch) this.launch(launch.vx, launch.vy, knockdown);
          else this.knockDown(knockdown);
          break;
        }
        this.hitstunFrames -= 1;
        if (this.reelFrames > 0) this.reelFrames--;
        if (this.hitstunFrames <= 0) this.state = 'idle';
        break;
      case 'fallen':
        this.fallenFrames -= 1;
        if (this.fallenFrames <= 0) {
          this.state = 'idle';
          this.landedThisStep = true;
          if (this.dazeOnRise) this.daze();
          else if (this.duel) this.throwGrace = 13;
          else this.invulnFrames = Math.max(this.invulnFrames, GET_UP_INVULN_FRAMES);
        }
        break;
      case 'stun':
        this.stunFrames -= 1;
        if (this.stunFrames <= 0) this.state = 'idle';
        break;
      case 'guard':
        // 막는 중에 잡기 단추: 밀쳐내기. 게이지가 모자라면 풀려난 뒤 보통 잡기로 나간다.
        if (this.grabBuffer > 0 && this.meter >= SHOVE_COST && !this.shoveFrames) this.shoveWanted = true;
        this.guardFrames -= 1;
        if (this.guardFrames <= 0) {
          this.state = 'idle';
          if (this.duel) this.throwGrace = 9;
        }
        break;
      case 'attack':
        if (this.attack?.combo) {
          if (!this.tryCombo() && !this.slipAway()) this.advanceAttack();
        } else if (this.canChain && (this.bufferedAttack === 'heavy' ||
            (this.bufferedAttack === 'special' && this.isMeterFull()))) {
          this.endAttack();
          this.tryStartAttack();
        } else this.advanceAttack();
        break;
      default:
        // 띄우기가 끝나기 전에 눌러 둔 단추. 특수기는 상대가 알맞게 내려올 때까지 기다린다.
        if (this.comboQueue.length && this.juggleOpen && this.startAir(this.comboQueue[0])) break;
        if (!this.tryStartAttack(this.command)) this.updateFreeMovement();
        else if (this.firstButton && this.attack) {
          this.chord = { id: this.attack.attackId, first: this.firstButton, side: this.facing };
        }
        break;
    }

    if (this.duel) {
      this.tickBuffer();
      if (this.jumpBuffer > 0) this.jumpBuffer--;
    }
    if (!this.scriptOwnsHeight()) this.applyGravity();
    this.clampToArena();
  }

  /** 지금 스크립트 기술이 높이(y)를 직접 정하는지. */
  private scriptOwnsHeight(): boolean {
    const script = this.attack?.move.script;
    return this.state === 'attack' && !!script && (hasChannel(script, 'y') || this.comboLanding);
  }

  /** 공중에서 맞힌 첫 공격을 이어받아 땅으로 내려오는 중인지. */
  private get comboLanding(): boolean {
    return !!(this.attack?.combo || this.attack?.linked) && (this.attack.script?.startY ?? 0) < 0;
  }

  /** 스크립트 기술 진행 중이면 그 데이터. */
  get activeScript(): MoveScript | null {
    return this.state === 'attack' ? this.attack?.move.script ?? null : null;
  }

  /**
   * 스크립트 키프레임으로 위치·방향·보이는 모양을 맞춘다.
   * Match가 잡기 성공/실패로 프레임을 건너뛴 뒤에도 다시 부른다.
   */
  applyScriptFrame(): void {
    const script = this.activeScript;
    const run = this.attack?.script;
    if (!script || !run || !this.attack) return;
    const f = this.attack.frame;
    if (this.opponent && f >= (script.blinks?.[run.decoys.length] ?? Infinity)) this.blink(this.opponent, run);
    const forward =
      sampleChannel(script, 'x', f) +
      sampleChannel(script, 'xr', f) * run.dashDistance +
      sampleChannel(script, 'xw', f) * run.wallDistance +
      sampleChannel(script, 'xo', f) * run.opponentGap;
    this.x = run.startX + run.startFacing * forward;
    if (hasChannel(script, 'y')) {
      // 뛰어서 때리던 중에 이은 특수기와 연속기는 처음 몇 프레임 동안 땅 높이로 돌아온다.
      const settles = this.attack.linked || (this.attack.combo?.length ?? 0) > 1 && this.attack.combo![0] !== 'R';
      const base = settles ? run.startY * Math.max(0, 1 - f / 6) : run.startY;
      this.y = Math.min(0, base + sampleChannel(script, 'y', f));
      this.onGround = this.y >= 0;
      this.vy = 0;
    } else if (this.comboLanding) {
      this.y = Math.min(0, run.startY * (1 - f / 5));
      this.onGround = this.y >= 0;
      this.vy = 0;
    }
    this.facing = (run.startFacing * sampleFace(script, f)) as 1 | -1;
    this.scriptVisual = {
      rot: sampleChannel(script, 'rot', f),
      sx: sampleChannel(script, 'sx', f),
      sy: sampleChannel(script, 'sy', f),
      ghost: sampleChannel(script, 'ghost', f),
      sink: sampleChannel(script, 'sink', f),
      parts: sampleParts(script, f),
    };
  }

  /** 가짜를 남기고 상대의 반대쪽 바로 옆으로 옮긴다. 벽에 막히면 벽까지만 간다. */
  private blink(foe: Fighter, run: ScriptRuntime): void {
    run.decoys.push({ x: this.x, facing: this.facing });
    const side = this.x < foe.x ? 1 : -1;
    const to = this.arenaX(foe.x + side * (foe.bodyWidth / 2 + this.bodyFront * 0.6), -side as 1 | -1);
    run.startX += to - this.x;
  }

  /** 땅속·순간이동 중이라 맞지 않는지. */
  isIntangible(): boolean {
    const script = this.activeScript;
    return !!script && sampleChannel(script, 'intang', this.attack?.frame ?? 0) >= 0.5;
  }

  /** 반격 자세 구간이면 성공 프레임으로 건너뛰고 true. */
  tryCounter(): boolean {
    const script = this.activeScript;
    const run = this.attack?.script;
    const counter = script?.counter;
    if (!script || !run || !counter || run.countered || !this.attack) return false;
    const f = this.attack.frame;
    if (f < counter.from || f > counter.to) return false;
    run.countered = true;
    this.attack.frame = counter.success;
    this.applyScriptFrame();
    return true;
  }

  /** 잡은 상대의 위치(몸 앞끝 기준)와 기울기. */
  holdOffset(): { x: number; y: number; rot: number } {
    const script = this.activeScript;
    const f = this.attack?.frame ?? 0;
    if (!script) return { x: 0, y: 0, rot: 0 };
    return {
      x: sampleChannel(script, 'holdX', f),
      y: sampleChannel(script, 'holdY', f),
      rot: sampleChannel(script, 'holdRot', f),
    };
  }

  /** 잡기를 풀어 준다(던지기·피격·라운드 종료). 붙잡힌 쪽은 공중이면 떨어진다. */
  releaseHold(): void {
    const target = this.holding;
    this.holding = null;
    if (!target) return;
    target.heldBy = null;
    target.heldRot = 0;
    if (target.state === 'held') {
      target.state = 'hit';
      target.hitstunFrames = Math.max(target.hitstunFrames, 12);
      target.onGround = target.y >= 0;
      target.vy = 0;
    }
  }

  /** 띄우기: 공중으로 날리고, 착지하면 knockdown 프레임 동안 눕힌다. */
  launch(vx: number, vy: number, knockdown: number): void {
    this.state = 'hit';
    this.attack = null;
    this.vx = vx;
    this.vy = vy;
    this.onGround = false;
    this.y = Math.min(this.y, -1);
    this.hitstunFrames = Math.max(this.hitstunFrames, 10);
    this.pendingKnockdown = knockdown;
    this.airTumble = 0;
  }

  knockDown(frames: number): void {
    this.state = 'fallen';
    this.attack = null;
    this.vx = 0;
    this.fallenFrames = frames;
    this.fellFromAir = this.airTumble > 0;
    this.airTumble = 0;
    this.pendingKnockdown = 0;
    this.landedThisStep = true;
  }

  /** 막았을 때: 짧은 반동(움직일 수 없음). 반동 중에도 계속 막는다. */
  guardRecoil(frames: number): void {
    if (this.opponent && this.state !== 'guard') this.guardHeldKind = this.guardKind(this.opponent) ?? 'stand';
    this.state = 'guard';
    this.attack = null;
    this.scriptVisual = null;
    this.guardFrames = Math.max(this.guardFrames, frames);
  }

  /** 밀쳐내기를 실제로 했을 때 막은 쪽에 일어나는 일. */
  shove(): void {
    this.meter -= SHOVE_COST;
    this.grabBuffer = 0;
    this.shoveWanted = false;
    this.state = 'guard';
    this.guardFrames = this.shoveFrames = SHOVE_FRAMES;
    this.kbFrames = 0;
    this.invulnFrames = Math.max(this.invulnFrames, SHOVE_FRAMES);
  }

  /** 어질어질. 얼마 전에 걸렸으면 걸리지 않는다. */
  daze(): boolean {
    this.dazeOnRise = false;
    if (this.dazeRest > 0) return false;
    this.dazeRest = DAZE_REST;
    this.stun(DAZE_FRAMES);
    return true;
  }

  stun(frames: number): void {
    this.state = 'stun';
    this.attack = null;
    this.stunFrames = frames;
  }

  private updateGhosts(): void {
    for (const ghost of this.ghosts) ghost.alpha -= 0.12;
    this.ghosts = this.ghosts.filter((ghost) => ghost.alpha > 0.02);
    const visual = this.scriptVisual;
    if (this.state === 'attack' && visual && visual.ghost > 0.01) {
      this.ghosts.push({ x: this.x, y: this.y, facing: this.facing, visual: { ...visual }, alpha: 0.55 * visual.ghost });
      if (this.ghosts.length > GHOST_LENGTH) this.ghosts.shift();
    } else if (this.dashFrames > 0 && this.dashFrames % 2 === 0) {
      // 대시 잔상: 몸 그대로 옅게.
      this.ghosts.push({ x: this.x, y: this.y, facing: this.facing, visual: { rot: this.dashForward ? 0.08 : -0.06, sx: 1.06, sy: 0.95, ghost: 1, sink: 0, parts: null }, alpha: 0.4 });
      if (this.ghosts.length > GHOST_LENGTH) this.ghosts.shift();
    }
  }

  /** 스프라이트 실측 폭을 고려해 화면 밖으로 나가지 않게 한다(계획서 2절: 양끝을 통과하지 않는다). */
  clampToArena(): void {
    this.x = this.arenaX(this.x, this.facing);
  }

  arenaX(x: number, facing: number): number {
    const box = this.displayBox;
    if (!box) {
      return clamp(x, ARENA_LEFT, ARENA_RIGHT);
    }
    const minX = facing === 1 ? ARENA_LEFT - box.left : ARENA_LEFT + box.right;
    const maxX = facing === 1 ? ARENA_RIGHT - box.right : ARENA_RIGHT + box.left;
    return Math.min(Math.max(x, minX), Math.max(minX, maxX));
  }

  resetForRound(x: number, facing: 1 | -1): void {
    this.dazeRest = this.quake = 0;
    this.dazeOnRise = this.splat = false;
    this.throwGrace = this.reelFrames = this.shoveFrames = this.grabBuffer = 0;
    this.guardAge = Infinity;
    this.guardFresh = this.guardKeyHeld = this.shoveWanted = false;
    this.comboHits = this.comboFrames = 0;
    this.deferredFall = null;
    this.comboQueue = [];
    this.juggle = '';
    this.refundFrames = 0;
    this.downAge = 99;
    this.chord = null;
    this.punishFrames = 0;
    this.jumpBuffer = 0;
    this.lastTapDir = 0;
    this.prevLeftHeld = this.prevRightHeld = false;
    this.reaction = newReaction();
    this.x = x;
    this.y = 0;
    this.vy = 0;
    this.onGround = true;
    this.facing = facing;
    this.state = 'idle';
    this.health = this.maxHealth;
    this.meter = START_METER;
    this.attack = null;
    this.hitstunFrames = 0;
    this.hitstopFrames = 0;
    this.invulnFrames = 0;
    this.specialFlashFrames = 0;
    this.consecutiveHits = 0;
    this.strung.count = this.strung.rest = 0;
    this.strung.last = -1;
    this.kbFrames = 0;
    this.kbPerFrame = 0;
    this.leapFrames = 0;
    this.leapPerFrame = 0;
    this.glideFrames = GLIDE_MAX_FRAMES;
    this.gliding = false;
    this.landedThisStep = false;
    this.airAttackUsed = false;
    this.bufferedAttack = null;
    this.bufferFrames = 0;
    this.holding = null;
    this.frozenAttack = null;
    this.frozenAge = 0;
    this.heldBy = null;
    this.heldRot = 0;
    this.vx = 0;
    this.pendingKnockdown = 0;
    this.fallenFrames = 0;
    this.fellFromAir = this.thrown = false;
    this.airTumble = 0;
    this.stunFrames = 0;
    this.guardFrames = 0;
    this.dashFrames = 0;
    this.scriptVisual = null;
    this.ghosts = [];
  }

  resetRoundWins(): void {
    this.roundWins = 0;
  }

  /** 약공격을 맞힌 뒤 빠지기: 벨로는 뒤를 누르고 있으면 물러나고, 프테라는 저절로 떠오른다. */
  private slipAway(): boolean {
    const a = this.attack!, id = this.data.id;
    if (a.confirmedAt === undefined) return false;
    const hop = a.combo === 'H' ? HEAVY_HOPS[id] : undefined;
    // 이어 누를 틈이 지나야 떠난다.
    if (hop && a.frame - a.confirmedAt >= COMBO_FALL_DELAY - 1) {
      this.hop(hop.vy, hop.frames, hop.perFrame);
      return true;
    }
    if (!this.onGround || !isFirstLight(a.move, id)) return false;
    const away = this.facing === 1 ? this.inputLeft : this.inputRight;
    if (id === 'velociraptor' && away && a.frame >= Math.max(...a.move.script!.hits!.map((h) => h.to))) {
      this.endAttack();
      this.startDash(-this.facing as 1 | -1);
      return true;
    }
    if (id === 'pteranodon' && a.frame - a.confirmedAt >= this.comboWindow('L')) {
      this.hop(-640, 16, -5);
      return true;
    }
    return false;
  }

  /** 공격을 끝내고 떠오른다. perFrame은 앞쪽(+)으로 틱마다 가는 거리. */
  private hop(vy: number, frames: number, perFrame: number): void {
    this.endAttack();
    this.vy = vy;
    this.onGround = false;
    this.state = 'jump';
    this.airAttackUsed = true;
    this.leapFrames = frames;
    this.leapPerFrame = this.facing * perFrame;
  }

  /** 계획서 3절: 준비 → 판정 → 회복. */
  currentPhase(): ReturnType<typeof attackPhase> | null {
    return this.attack ? attackPhase(this.attack.move, this.attack.frame) : null;
  }

  // --- 내부 ---

  private readInput(input: FighterInput): void {
    const player = this.player;
    this.inputLeft = input.isHeld(player, 'left');
    this.inputRight = input.isHeld(player, 'right');
    this.inputUp = input.isPressed(player, 'up') || this.jumpBuffer > 0;
    this.inputUpHeld = input.isHeld(player, 'up');
    this.inputDown = input.isHeld(player, 'down');
    this.readDashTap(input);

    // A newer press supersedes an older press saved during hitstop.
    if (this.impactTiming && ['light', 'heavy', 'special'].some(kind => input.isPressed(player, kind as AttackKind))) {
      this.frozenAttack = null;
      this.frozenAge = 0;
    }
    if (this.duel && this.readCommands(input)) return;
    if (input.isPressed(player, 'special')) this.bufferAttack('special');
    else if (input.isPressed(player, 'heavy')) this.bufferAttack('heavy');
    else if (input.isPressed(player, 'light')) this.bufferAttack('light');
  }

  private readCommands(input: FighterInput): boolean {
    const light = input.isPressed(this.player, 'light'), heavy = input.isPressed(this.player, 'heavy');
    this.downAge = this.inputDown ? 0 : Math.min(99, this.downAge + 1);
    const special = input.isPressed(this.player, 'special');
    const free = this.onGround && this.canAct() && this.state !== 'guard';
    const invalid = (this.inputLeft && this.inputRight) || (this.inputDown && this.inputUpHeld);
    if (this.chord && !input.isHeld(this.player, this.chord.first)) this.chord = null;
    // 잡기 단추: 아래+약+강과 같은 기술. 조금 일찍 눌러도 움직일 수 있게 되는 순간 나간다.
    if (this.grabBuffer > 0) {
      this.grabBuffer--;
      if (free) {
        this.grabBuffer = this.lastTapDir = 0;
        this.bufferAttack('heavy');
        this.command = 'grab';
        return true;
      }
    }
    if (special || (!light && !heavy)) return false;
    if (invalid && light && heavy) return true;
    const a = this.attack, first = this.chord;
    const overlap = first && a && first.id === a.attackId && first.side === this.facing && a.frame < CHORD_FRAMES && a.confirmedAt === undefined
      && input.isHeld(this.player, first.first) && (first.first === 'light' ? heavy : light);
    // Never reinterpret a rejected chord as a buffered heavy (including on block).
    if (!free && !overlap) return light && heavy;
    let command: Command | undefined;
    if (overlap || (light && heavy)) command = this.inputDown ? 'grab' : 'smash';
    else if (heavy && this.wantsRise) command = 'rise';
    else if (this.dashFrames > 0 && this.dashForward && this.dashDir === this.facing) command = 'rush';
    if (overlap) this.endAttack();
    this.lastTapDir = 0;
    this.bufferAttack(command || heavy ? 'heavy' : 'light');
    this.command = command;
    if ((!command || command === 'rise') && !invalid && !this.dashFrames && !this.juggle) this.firstButton = heavy ? 'heavy' : 'light';
    return true;
  }

  /** 좌·우를 새로 누른 순간을 기록하고, 같은 방향을 DASH_TAP_WINDOW 안에 두 번 누르면 대시를 시작한다. */
  private readDashTap(input: FighterInput): void {
    const tapLeft = this.inputLeft && (!this.prevLeftHeld || input.isPressed(this.player, 'left'));
    const tapRight = this.inputRight && (!this.prevRightHeld || input.isPressed(this.player, 'right'));
    this.prevLeftHeld = this.inputLeft;
    this.prevRightHeld = this.inputRight;
    this.lastTapAge += 1;
    if (this.duel) {
      if (this.tapFacing !== this.facing) this.lastTapDir = 0;
      this.tapFacing = this.facing;
      if (this.inputDown || this.inputUpHeld || this.inputLeft && this.inputRight || !this.onGround
          || this.dashFrames || !['idle', 'walk'].includes(this.state)) {
        this.lastTapDir = 0;
        return;
      }
    }
    const tap: -1 | 0 | 1 = tapRight ? 1 : tapLeft ? -1 : 0;
    if (tap === 0) return;
    if (tap === this.lastTapDir && this.lastTapAge <= DASH_TAP_WINDOW) {
      this.lastTapDir = 0;
      this.startDash(tap);
      return;
    }
    this.lastTapDir = tap;
    this.lastTapAge = 0;
  }

  private startDash(dir: 1 | -1): void {
    if (!this.onGround || this.dashFrames > 0) return;
    if (this.state !== 'idle' && this.state !== 'walk') return;
    const toward = this.opponent ? Math.sign(this.opponent.x - this.x) || this.facing : this.facing;
    this.dashForward = dir === toward;
    this.dashDir = dir;
    this.dashFrames = this.dashForward ? DASH_FRAMES : BACKSTEP_FRAMES;
    this.dashTotal = this.dashFrames;
  }

  dashTotal = DASH_FRAMES;

  private get wantsRise(): boolean {
    return this.duel && this.downAge <= RISE_GRACE && !this.inputUpHeld;
  }

  private bufferAttack(kind: AttackKind): void {
    this.bufferedAttack = kind;
    this.bufferedRise = kind === 'heavy' && this.wantsRise;
    this.bufferFrames = this.duel ? this.bufferTime : INPUT_BUFFER_FRAMES;
  }

  private get bufferTime(): number {
    return this.state === 'attack' ? ATTACK_BUFFER_FRAMES : DUEL_BUFFER_FRAMES;
  }

  private tickBuffer(): void {
    if (this.bufferedAttack === null) return;
    this.bufferFrames -= 1;
    if (this.bufferFrames <= 0) this.bufferedAttack = null;
  }

  private tryStartAttack(command?: Command): boolean {
    if (!this.canAct() || this.bufferedAttack === null) return false;

    const kind = this.bufferedAttack;
    // 띄우기가 끝난 뒤에 눌러도 상대가 떠 있으면 공중 공격이 나간다.
    if (this.juggleOpen && (kind !== 'special' || this.isMeterFull())) {
      this.comboQueue = [kind];
      this.bufferedAttack = null;
      return this.startAir(kind);
    }
    if (!this.onGround && kind !== 'light') return false;
    if (!this.onGround && this.airAttackUsed) return false;

    if (kind === 'special' && !this.isMeterFull()) {
      // 계획서 2절: 게이지가 부족하면 발동하지 않고 아이콘만 짧게 깜빡인다.
      this.specialFlashFrames = SPECIAL_FLASH_FRAMES;
      this.bufferedAttack = null;
      return false;
    }

    // 조금 일찍 누른 ↓+강도 띄우기로 나간다.
    if (!command && this.bufferedRise && kind === 'heavy') command = 'rise';
    let move = this.moves[kind];
    if (this.duel && kind === 'light') move = quickLight(move);
    const quick = QUICK[this.data.id];
    if (quick && !command && kind === 'light' && this.duel && this.onGround) move = lunge(move, quick.light);
    if (!command && kind === 'light' && this.data.id === 'carnotaurus' && this.duel && this.onGround && (this.facing === 1 ? this.inputRight : this.inputLeft)) move = lunge(move);
    const feint = !command && kind === 'light' && this.data.id === 'dilophosaurus' && this.duel && this.onGround && this.inputDown;
    if (command) move = commandMove(command, move, this.hurtFront, this.bodyFront, quick?.command);
    if (command === 'grab') this.invulnFrames = 0;
    // 대시 중 공격: 대시는 끝내고 남은 기세는 기술 내딛기에 맡긴다.
    this.dashFrames = 0;
    this.startMove(move);
    if (feint) this.attack!.feint = true;
    this.comboQueue = [];
    if (!command && !feint && kind !== 'special' && this.onGround && this.comboFighter) this.attack!.combo = kind === 'light' ? 'L' : 'H';
    if (command === 'rise' && this.comboFighter) this.attack!.combo = 'R';
    this.bufferedAttack = null;
    if (kind === 'special') this.meter -= move.meterCost;
    if (!this.onGround) this.airAttackUsed = true;

    // 파키케팔로사우루스: 지상 강공격은 앞으로 뛰어들며 시작한다(도약 돌진).
    if (kind === 'heavy' && this.onGround && this.data.traits?.leapCharge && !move.script) {
      this.vy = LEAP_CHARGE_VELOCITY;
      this.onGround = false;
      this.airAttackUsed = true;
      this.leapFrames = LEAP_CHARGE_FRAMES;
      this.leapPerFrame = this.facing * LEAP_CHARGE_SPEED * FIXED_DT;
    }
    return true;
  }

  /** 기술 1회분을 만들고 첫 프레임 자세를 잡는다. */
  private startMove(move: MoveData): void {
    this.attack = { move, attackId: nextAttackId++, frame: 0, hitTargets: new Set() };
    this.state = 'attack';
    if (move.script) {
      const opp = this.opponent;
      const gap = opp ? Math.abs(opp.x - this.x) : 400;
      // xr=1: 상대 몸을 지나 바로 뒤까지(왕복 공격). 너무 멀거나 가까우면 자른다.
      const dash = opp ? gap + opp.bodyWidth / 2 + this.bodyFront * 0.6 : 500;
      const wall =
        (this.facing === 1 ? ARENA_RIGHT - this.x : this.x - ARENA_LEFT) -
        this.bodyFront -
        (opp ? opp.bodyWidth : 0);
      this.attack.script = {
        startX: this.x,
        startY: this.y,
        startFacing: this.facing,
        dashDistance: Math.max(260, Math.min(900, dash)),
        wallDistance: Math.max(0, wall),
        opponentGap: opp ? (opp.x - this.x) * this.facing : 400,
        countered: false,
        fired: new Set(),
        landed: new Set(),
        grabbed: false,
        grabResolved: false,
        decoys: [],
      };
      this.applyScriptFrame();
    }
  }

  private advanceAttack(): void {
    if (!this.attack) {
      this.state = this.onGround ? 'idle' : 'jump';
      return;
    }
    this.attack.frame += 1;
    const back = this.attack.script?.pushback;
    if (back && back.frames-- > 0) this.attack.script!.startX += back.perFrame;
    if (this.attack.frame >= (this.attack.feint ? this.attack.move.startupFrames + 6 : moveTotalFrames(this.attack.move))) {
      this.endAttack();
      return;
    }
    if (this.attack.move.script) this.applyScriptFrame();
  }

  /** 기술을 끝낸다(스크립트 'end' 사건 포함). 잡고 있으면 놓는다. */
  endAttack(): void {
    this.releaseHold();
    this.attack = null;
    this.scriptVisual = null;
    this.state = this.onGround ? 'idle' : 'jump';
  }

  private updateFreeMovement(): void {
    const direction = (this.inputRight ? 1 : 0) - (this.inputLeft ? 1 : 0);
    const speed = BASE_MOVE_SPEED * this.data.speedScale * FIXED_DT * (this.duel ? 1.15 : 1);

    if (this.onGround) {
      if (this.dashFrames > 0) {
        // 대시: 튀어 나가듯 시작해 끝에서 확 줄인다. 대시 중에도 공격·점프로 바로 이어갈 수 있다.
        const t = this.dashFrames / this.dashTotal;
        const quick = QUICK[this.data.id], mult = this.dashForward ? DASH_SPEED_MULT * (quick?.dash ?? 1) : BACKSTEP_SPEED_MULT * (quick?.back ?? 1);
        this.x += this.dashDir * BASE_MOVE_SPEED * mult * (0.15 + 0.85 * t * t) * FIXED_DT;
        this.dashFrames -= 1;
        this.state = 'walk';
        if (this.inputUp) {
          this.jumpBuffer = 0;
          this.dashFrames = 0;
          this.vy = JUMP_VELOCITY;
          this.onGround = false;
          this.state = 'jump';
          this.airAttackUsed = false;
        }
        return;
      }
      if (this.inputDown) {
        this.state = 'crouch';
        return;
      }
      if (this.bracing && !this.inputUp) {
        this.state = 'idle';
        return;
      }
      this.state = direction === 0 ? 'idle' : 'walk';
      this.x += direction * speed;

      if (this.inputUp) {
        this.jumpBuffer = 0;
        this.vy = JUMP_VELOCITY;
        this.onGround = false;
        this.state = 'jump';
        this.airAttackUsed = false;
      }
      return;
    }

    this.state = 'jump';
    this.x += direction * speed;
  }

  private applyGravity(): void {
    if (this.onGround) {
      // 착지하면 활공 프레임을 회복한다.
      this.glideFrames = GLIDE_MAX_FRAMES;
      this.gliding = false;
      return;
    }

    this.vy += GRAVITY * FIXED_DT;

    // 프테라노돈: 공중에서 위를 누르고 있으면 제한된 프레임 동안 천천히 하강한다.
    if (this.data.traits?.glide && this.glideFrames > 0 && this.inputUpHeld && this.vy > 0) {
      this.gliding = true;
      this.glideFrames -= 1;
      this.vy = Math.min(this.vy, GLIDE_FALL_SPEED);
    } else {
      this.gliding = false;
    }

    this.y += this.vy * FIXED_DT;
    if (this.y >= 0) {
      this.y = 0;
      this.vy = 0;
      this.onGround = true;
      this.landedThisStep = true;
      this.vx = 0;
      if (this.state === 'jump') this.state = 'idle';
      if (this.state === 'hit' && this.pendingKnockdown > 0) this.knockDown(this.pendingKnockdown);
    }
  }
}

/** 대시 입력 간격(프레임, 약 0.23초)·길이·속도 배율. 4세도 되도록 간격은 넉넉하게. */
const DASH_TAP_WINDOW = 14;
const DASH_FRAMES = 18;
const DASH_SPEED_MULT = 7.6;
const BACKSTEP_FRAMES = 15;
const BACKSTEP_SPEED_MULT = 5.6;
/** 두 몸 사이가 이보다 좁을 때 상대가 공격하면, 뒤를 누른 채 멈춰 서서 막는다. */
const BRACE_RANGE = 320;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
