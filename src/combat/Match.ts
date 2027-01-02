import { resolveLooks, type SkinId } from '../data/skins';
import {
  COMBO_FALL_DELAY,
  COMBO_SHOT_GAP,
  COMBO_SHOW_FRAMES,
  CONSECUTIVE_HIT_LIMIT,
  GUARD_DAMAGE_SPECIAL_RATIO,
  GUARD_KNOCKBACK_RATIO,
  GUARD_MIN_HEALTH,
  HIT_INVULN_FRAMES,
  KNOCKBACK_FRAMES,
  MAX_METER,
  MAX_ROUNDS,
  METER_ON_HIT,
  METER_ON_HIT_TAKEN,
  METER_ON_GUARD,
  METER_ON_PERFECT_GUARD,
  ROUND_INTRO_FRAMES,
  ROUND_OVER_FRAMES,
  TIME_UP_FRAMES,
  ROUND_SECONDS,
  ROUNDS_TO_WIN,
  SIMULATION_HZ,
  START_X_P1,
  START_X_P2,
  STRING_DAMAGE,
  ARENA_LEFT,
  ARENA_RIGHT,
} from '../core/constants';
import { AIController } from '../ai/AIController';
import {
  ASSIST_CPU_ATTACK_FREQUENCY_SCALE,
  P1_ASSIST_HEALTH_MULTIPLIER,
  type CpuDifficulty,
} from '../core/settings';
import type { GameMode } from '../core/session';
import { finisherStop, isFinisher } from './combos';
import { GRABS, roomBehind } from './grabs';
import { BREAK_FRAMES, CLAW_TIP_DAMAGE, CLAW_TIP_GAP, isFirstLight, PULL, THORN_DAMAGE } from './traits';
import { holdIn } from './duel';
import { closing, contactWindows, overlapPoint } from './contactBeat';
import type { PlayerIndex } from '../input/InputManager';
import { emptyAssets, type CharacterAssets } from '../rendering/CharacterAssets';
import { Fighter, NULL_INPUT, SHOVE_FRAMES, type FighterInput } from './Fighter';
import { rectsOverlap, type AttackKind, type MoveData, type Rect } from './types';
import { impactStop } from './impactTiming';

/** 맞을 때 최소로 밀려나는 거리(px). 넉백이 0인 다단히트(벨로키 왕복 등)도 조금씩 밀린다. */
const MIN_PUSH: Record<string, number> = { light: 40, heavy: 70, special: 100 };
/** 때린 쪽이 따라 들어가는 비율. */
const FOLLOW_RATIO = 0.33;

/** 막았을 때 반동 프레임(파란 방패 불꽃 + '팅'). */
const GUARD_RECOIL_FRAMES = 10;
/** 딱 막기: 둘이 멈칫하는 프레임, 막은 쪽 반동, 공격한 쪽이 밀리는 거리. */
const PERFECT_STOP = 10;
const PERFECT_RECOIL_FRAMES = 2;
const PERFECT_PUSH = 40;
/** 밀쳐내기: 닿는 거리(두 몸 사이), 밀리는 거리, 밀린 쪽이 비틀거리는 프레임. */
export const SHOVE_REACH = 260;
const SHOVE_PUSH = 420;
const SHOVE_STUN = 20;
/** 겹친 두 몸을 천천히 벌릴 때 한쪽이 프레임마다 움직이는 거리(px). */
const EASE_APART_STEP = 9;
const COMBO_APART_STEP = 20;
import type { HitParams, ProjectileSpec, ScriptBox } from './moveScript';

/** 날아가는 그림(골판·물결·충격파). 판정은 Match가, 그림은 BattleScene이 맡는다. */
export interface Projectile {
  owner: PlayerIndex;
  kind: AttackKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  rotation: number;
  spin: number | null;
  life: number;
  /** 나온 뒤 지난 시간(초). 커지기·사라지기 연출용. */
  age: number;
  /** 쏜 기술의 공격 id(소나기 여러 장을 연속 피격 1회로 센다). */
  attackId: number;
  /** 이미 맞혔는지(관통 투사체). */
  spent: boolean;
  spec: ProjectileSpec;
  facing: 1 | -1;
}

export type RoundPhase = 'intro' | 'fight' | 'roundOver' | 'matchOver';

/**
 * 프롬프트 6 연출용 사건. Match는 "무슨 일이 있었는지"만 남기고,
 * 화면(BattleScene)이 이벤트를 소비해 먼지·별·충격파·진동·소리를 낸다.
 * 이벤트는 보이는 연출 전용이라 전투 수치에 영향을 주지 않는다.
 */
/** 두 번 때리는 연속기에서 아직 본타가 남았는지. */
const isOpening = ({ attack: a }: Fighter): boolean => {
  const hits = a?.move.script?.hits ?? [];
  return (a?.combo?.length ?? 0) > 1 && hits.length > 1 && !a!.script!.landed.has(hits.length - 1);
};

export interface MatchEvent {
  hurtAtContact?: Rect;
  boxAtContact?: Rect;
  grip?: 'catch' | 'release';
  dot?: { x: number; y: number; projectile: boolean; move: AttackKind };
  /** 맞기 직전에 막았다. */
  perfect?: boolean;
  /** 잡기로 던진 순간. 불꽃을 그려진 몸 위치에 터뜨린다. */
  thrown?: boolean;
  /** shove = 막던 쪽(player)이 밀쳐냈다. fx = 기술 스크립트가 낸 화면 연출(흔들림·먼지·충격파·물보라·번쩍). stun = 기절 시작. */
  type: 'hit' | 'guard' | 'ko' | 'fx' | 'stun' | 'special' | 'shove';
  /** echo = 울음이 화면 끝에 튕겼다. */
  fx?: 'shake' | 'dust' | 'shockwave' | 'splash' | 'flash' | 'slash' | 'feathers' | 'shout' | 'echo';
  strength?: number;
  /** 사건이 일어난 위치(화면 x, 지면 기준 y). */
  x: number;
  y: number;
  direction: 1 | -1;
  kind: AttackKind;
  player: PlayerIndex;
  /** 때린 쪽 종 id(종별 타격 불꽃 색, 특수기 컷인). */
  attackerId?: string;
  /** 때린 기술과 연속기 단계, 잇달아 맞힌 횟수(연출 전용). */
  moveId?: string;
  moveName?: string;
  /** 두 번 때리는 연속기의 첫 타. */
  opening?: boolean;
  combo?: string;
  streak?: number;
}

/** 돌아오는 메아리의 빠르기(나갈 때의 배율). 보고 뛰거나 막을 틈을 준다. */
const ECHO_SPEED = 1.1;

/** 특수기 컷인 동안 경기를 멈추는 프레임(0.6초). */
export const SPECIAL_CUTIN_FRAMES = 36;

/** 계획서 16절 프롬프트 5: 난이도·도움 설정·테스트용 난수원. */
export interface MatchOptions {
  duel?: boolean;
  difficulty?: CpuDifficulty;
  assist?: boolean;
  random?: () => number;
  /** 특수기 컷인 동안 경기를 멈출지(화면에서만 켠다. 규칙 테스트는 끈 채로 프레임을 센다). */
  specialCutin?: boolean;
  impactTiming?: boolean;
  /** 아케이드 세기: 컴퓨터가 공격하는 빈도와 체력의 배율. */
  cpuTempo?: number;
  cpuHealth?: number;
  /** [1P, 2P]가 고른 공룡 색. */
  skins?: readonly [SkinId, SkinId];
}

interface HitEvent {
  attacker: Fighter;
  defender: Fighter;
  move: MoveData;
  guarded: boolean;
}

/** 이어 맞은 차례마다의 피해 배율과, 이만큼(틱) 자유로우면 처음부터 다시 센다. */
const STRING_REST = 12;

/**
 * 한 경기(60초 라운드 · 2라운드 선승)를 진행한다.
 * 계획서 2~3절: 자동 가드, 게이지, 넉백, 피격 경직, 동시 타격 해결 후 KO 판정, 무승부 재라운드.
 */
export class Match {
  readonly fighters: [Fighter, Fighter];

  phase: RoundPhase = 'intro';
  phaseFrames = 0;
  roundNumber = 1;
  timerFrames = ROUND_SECONDS * SIMULATION_HZ;
  roundWinner: PlayerIndex | null = null;
  matchWinner: PlayerIndex | null = null;
  /** 이번 라운드가 무승부였는지(연출 표시용). */
  roundWasDraw = false;
  /** 쓰러뜨려서가 아니라 시간이 다 돼서 끝난 라운드인지. */
  timedOut = false;
  /** 두 플레이어가 같은 캐릭터인지(계획서 4절: 동일 캐릭터 대전 허용, 2P 보조색). */
  readonly mirrorMatch: boolean;
  /** 고른 CPU 난이도. */
  readonly difficulty: CpuDifficulty;
  /** 도움 설정이 실제로 켜져 있는지(1인 대전에서만 적용). */
  readonly assistActive: boolean;

  private readonly cpu: AIController | null;
  /** 아직 화면이 소비하지 않은 연출 이벤트. */
  private events: MatchEvent[] = [];
  /** 남은 특수기 컷인 프레임(0이면 없음)과 발동한 쪽. */
  cutinFrames = 0;
  cutinPlayer: PlayerIndex = 0;
  private readonly specialCutin: boolean;
  private readonly impactTiming: boolean;
  /** 지금 날아가는 투사체. */
  projectiles: Projectile[] = [];
  // Sample both bodies after motion but before hit, guard, launch or grip.
  beforeCollision?: (match:Match)=>void;
  flightContact?: (p:Projectile,target:Fighter)=>{x:number;y:number}|undefined;
  strikeContact?: (target:Fighter)=>{x:number;y:number}|undefined;
  readonly lastFlight: Projectile[]=[];

  constructor(
    private readonly mode: GameMode,
    characterIds: [string, string],
    assets: [CharacterAssets, CharacterAssets] = [
      emptyAssets(characterIds[0]),
      emptyAssets(characterIds[1]),
    ],
    options: MatchOptions = {},
  ) {
    this.mirrorMatch = characterIds[0] === characterIds[1];
    this.difficulty = options.difficulty ?? 'easy';
    this.specialCutin = options.specialCutin === true;
    this.impactTiming = options.impactTiming === true;
    // 계획서 2절: 도움 설정은 1P 체력 1.5배 + CPU 공격 빈도 감소. 기본값은 꺼짐.
    this.assistActive = this.mode === 'cpu' && options.assist === true;

    this.fighters = [
      new Fighter(0, characterIds[0], START_X_P1, 1, assets[0]),
      new Fighter(1, characterIds[1], START_X_P2, -1, assets[1]),
    ];
    this.fighters[0].opponent = this.fighters[1];
    for (const fighter of this.fighters) fighter.impactTiming = this.impactTiming;
    for (const fighter of this.fighters) fighter.duel = !!options.duel;
    this.fighters[1].opponent = this.fighters[0];
    // 동일 캐릭터일 때만 2P에 보조색을 적용해 구분한다.
    this.fighters[1].useAlternatePalette = this.mirrorMatch;
    if (options.skins) resolveLooks(characterIds, options.skins).forEach((look, i) => { this.fighters[i].skin = look; });

    this.cpu =
      this.mode === 'cpu'
        ? new AIController(1, {
            difficulty: this.difficulty,
            attackFrequencyScale: (options.cpuTempo ?? 1) * (this.assistActive ? ASSIST_CPU_ATTACK_FREQUENCY_SCALE : 1),
            random: options.random,
          })
        : null;

    this.applyAssistHealth();
    if (this.cpu && options.cpuHealth) this.fighters[1].setMaxHealthMultiplier(options.cpuHealth);
  }

  /** CPU 컨트롤러(1인 대전에서만 존재). 테스트·디버그용. */
  get cpuController(): AIController | null {
    return this.cpu;
  }

  /** 이번 틱에 쌓인 연출 이벤트를 돌려주고 비운다(화면이 매 프레임 소비). */
  consumeEvents(): MatchEvent[] {
    if (this.events.length === 0) return [];
    const events = this.events;
    this.events = [];
    return events;
  }

  /** 2P가 CPU인 경로에서는 사람 입력 대신 AIController의 Action을 쓴다(프롬프트 5). */
  private inputFor(player: PlayerIndex, input: FighterInput): FighterInput {
    if (this.mode === 'cpu' && player === 1) return this.cpu ?? NULL_INPUT;
    return input;
  }

  /** 도움 설정이 켜져 있으면 1P 최대 체력을 1.5배로 잡는다. */
  private applyAssistHealth(): void {
    if (this.assistActive) {
      this.fighters[0].setMaxHealthMultiplier(P1_ASSIST_HEALTH_MULTIPLIER);
      // 4세 도움 모드: 상단·하단 구분 없이 뒤나 아래만 누르면 다 막는다.
      this.fighters[0].guardAll = true;
    }
  }

  get p1(): Fighter {
    return this.fighters[0];
  }

  get p2(): Fighter {
    return this.fighters[1];
  }

  get timeLeftSeconds(): number {
    return Math.max(0, Math.ceil(this.timerFrames / SIMULATION_HZ));
  }

  step(input: FighterInput, dt: number): void {
    this.lastFlight.length=0;
    this.phaseFrames += 1;

    switch (this.phase) {
      case 'intro':
        // 등장 포즈: ROUND 로고 동안(첫 라운드만). FIGHT!부터는 기본 자세.
        for (const f of this.fighters) f.entrancePose = this.roundNumber === 1 && this.phaseFrames < 55;
        if (this.phaseFrames >= ROUND_INTRO_FRAMES) {
          for (const f of this.fighters) f.entrancePose = false;
          this.phase = 'fight';
          this.phaseFrames = 0;
        }
        break;

      case 'fight':
        // 특수기 컷인: 화면이 어두워지고 초상이 지나가는 동안 경기를 멈춘다.
        if (this.cutinFrames > 0) {
          this.cutinFrames -= 1;
          break;
        }
        // CPU는 이번 틱의 공개 상태를 보고 Action을 정한 뒤, 사람과 같은 경로로 step한다.
        this.cpu?.update(this.p2, this.p1, dt);
        this.restStrung();
        for (const fighter of this.fighters) {
          const wasAttacking = fighter.attack?.attackId;
          fighter.step(this.inputFor(fighter.player, input), dt);
          if (fighter.attack && fighter.attack.attackId !== wasAttacking && fighter.attack.move.kind === 'special') {
            if (this.specialCutin) this.cutinFrames = SPECIAL_CUTIN_FRAMES;
            this.cutinPlayer = fighter.player;
            this.events.push({ type: 'special', x: fighter.x, y: 0, direction: fighter.facing, kind: 'special', player: fighter.player, attackerId: fighter.data.id });
          }
        }
        this.resolveShove();
        this.updateHeld();
        this.updateFacing();
        this.separate();
        this.beforeCollision?.(this);
        this.resolveScripts();
        this.updateHeld();
        this.stepProjectiles(dt);
        this.resolveHits();
        this.timerFrames -= 1;
        if (this.checkKnockouts()) break;
        if (this.timerFrames <= 0) this.resolveTimeout();
        break;

      case 'roundOver':
        for (const fighter of this.fighters) fighter.settleAfterRound(dt);
        if (this.timedOut && this.phaseFrames === TIME_UP_FRAMES) this.judge();
        if (this.phaseFrames >= ROUND_OVER_FRAMES + (this.timedOut ? TIME_UP_FRAMES : 0) && this.fighters.every(f=>f.onGround)) this.advanceAfterRound();
        break;

      case 'matchOver':
        break;
    }
  }

  // --- 라운드 진행 ---

  private startRound(): void {
    this.phase = 'intro';
    this.phaseFrames = 0;
    this.roundWinner = null;
    this.roundWasDraw = false;
    this.timedOut = false;
    this.timerFrames = ROUND_SECONDS * SIMULATION_HZ;
    this.applyAssistHealth();
    this.p1.resetForRound(START_X_P1, 1);
    this.p2.resetForRound(START_X_P2, -1);
    this.p2.useAlternatePalette = this.mirrorMatch;
    this.projectiles = [];
    this.cutinFrames = 0;
    // 라운드가 바뀌면 CPU 판단·휴식·특수기 쿨다운도 정확히 초기화한다.
    this.cpu?.reset();
  }

  private endRound(winner: PlayerIndex | null, timedOut = false): void {
    this.phase = 'roundOver';
    this.phaseFrames = 0;
    this.roundWinner = winner;
    this.roundWasDraw = winner === null;
    this.timedOut = timedOut;

    this.projectiles = [];
    for (const fighter of this.fighters) {
      fighter.releaseHold();
      fighter.attack = null;
      fighter.scriptVisual = null;
      fighter.ghosts = [];
      fighter.hitstunFrames = 0;
      fighter.kbFrames = 0;
      fighter.kbPerFrame = 0;
    }

    if (timedOut) {
      // 둘 다 그 자리에 멈춘다. 이기고 진 모습은 '타임업!' 다음에 judge가 보여 준다.
      for (const fighter of this.fighters) fighter.finishRound(fighter.onGround ? 'idle' : 'jump');
      return;
    }
    if (winner === null) {
      // 무승부는 승수를 올리지 않고 재라운드한다(계획서 2절).
      this.p1.finishRound('down');
      this.p2.finishRound('down');
      this.pushKoEvent(this.p1);
      this.pushKoEvent(this.p2);
    } else {
      this.fighters[winner].roundWins += 1;
      this.fighters[winner].finishRound('victory');
      const loser = this.fighters[1 - winner];
      loser.finishRound('down');
      // 프롬프트 6: KO 뒤 쓰러진 캐릭터에 별이 돈다.
      this.pushKoEvent(loser);
    }
  }

  /** 시간이 다 된 라운드의 판정. 진 쪽도 체력이 남아 있으므로 쓰러지지 않고 주저앉는다. */
  private judge(): void {
    for (const fighter of this.fighters) {
      const won = fighter.player === this.roundWinner;
      if (won) fighter.roundWins += 1;
      fighter.finishRound(won ? 'victory' : 'crouch');
    }
  }

  private pushKoEvent(fighter: Fighter): void {
    this.events.push({
      type: 'ko',
      x: fighter.x,
      y: fighter.y - fighter.bodyHeight * 0.4,
      direction: fighter.facing,
      kind: 'heavy',
      player: fighter.player,
    });
  }

  private advanceAfterRound(): void {
    if (this.p1.roundWins >= ROUNDS_TO_WIN) {
      this.matchWinner = 0;
      this.phase = 'matchOver';
      return;
    }
    if (this.p2.roundWins >= ROUNDS_TO_WIN) {
      this.matchWinner = 1;
      this.phase = 'matchOver';
      return;
    }
    if (this.roundNumber >= MAX_ROUNDS) {
      this.matchWinner = null;
      this.phase = 'matchOver';
      return;
    }
    this.roundNumber += 1;
    this.startRound();
  }

  // --- 판정 ---

  private updateFacing(): void {
    const [a, b] = this.fighters;
    if (a.x === b.x) return;
    const free = (f: Fighter): boolean => f.state !== 'attack' && f.state !== 'held';
    // 가짜에 속은 쪽은 물릴 때까지 돌아보지 못한다. 막기는 어느 쪽을 보든 그대로 된다.
    const fooled = (by: Fighter) => {
      const script = by.activeScript, n = by.attack?.script?.decoys.length ?? 0;
      return !!script?.blinks && n > 0 && by.attack!.frame <= script.hits![n - 1].to;
    };
    if (free(a) && !fooled(b)) a.facing = a.x < b.x ? 1 : -1;
    if (free(b) && !fooled(a)) b.facing = b.x < a.x ? 1 : -1;
    // 등 뒤로 갔든 벽에 막혀 못 갔든, 나타난 쪽은 상대를 본다.
    for (const f of this.fighters) {
      if (f.attack?.script?.decoys.length && f.activeScript) f.facing = (f === a) === (a.x < b.x) ? 1 : -1;
    }
  }

  /** 몸통이 겹치지 않게 밀어낸다. 상대 몸통을 통과하지 않는다. */
  private separate(): void {
    const [a, b] = this.fighters;
    // 잡기 중이거나 상대를 통과하는 기술(왕복)은 밀어내지 않는다.
    if (a.holding || b.holding) return;
    if (a.activeScript?.passThrough || b.activeScript?.passThrough) return this.easeApart();
    if (a.isIntangible() || b.isIntangible()) return;
    // 연속기 도중에는 한 번에 튕겨 내지 않는다(다음 단이 헛나간다).
    if (this.fighters.some((f) => (f.attack?.combo?.length ?? 0) > 1)) return this.pushApart(COMBO_APART_STEP);
    // 넘어진 상대는 넘어갈 수 있다(쓰러진 위로 지나가기).
    if (a.state === 'fallen' || b.state === 'fallen') return this.easeApart();
    const minGap = this.minGap;
    const gap = Math.abs(a.x - b.x);
    if (gap >= minGap) return;

    const push = (minGap - gap) / 2;
    if (a.x <= b.x) {
      a.x -= push;
      b.x += push;
    } else {
      a.x += push;
      b.x -= push;
    }
    a.clampToArena();
    b.clampToArena();
    // Transfer unresolved separation to the free fighter when the other is against a wall.
    const remaining = a.duel ? minGap - Math.abs(a.x - b.x) : 0;
    if (remaining > 0.01) {
      const sign = a.x <= b.x ? -1 : 1;
      a.x += sign * remaining; a.clampToArena();
      const rest = minGap - Math.abs(a.x - b.x);
      if (rest > 0) { b.x -= sign * rest; b.clampToArena(); }
    }
  }

  private get minGap(): number {
    return (this.pushWidth(this.p1) + this.pushWidth(this.p2)) / 2;
  }

  /**
   * 돌진이 끝난 뒤나 넘어진 상대 위에 멈춰 섰을 때, 몸속에 박혀 있다가 마지막에 튕겨 나오지 않게
   * 조금씩 벌린다. 때리는 중이거나 걸어서·뛰어서 넘어가는 중이면 건드리지 않는다.
   */
  private easeApart(): void {
    const [a, b] = this.fighters;
    const settled = (f: Fighter): boolean => {
      if (!f.duel || !f.onGround || f.hitstopFrames > 0) return false;
      if (f.state !== 'attack') return f.state !== 'walk' && f.state !== 'jump' && f.dashFrames <= 0;
      if (!f.attack?.script) return false;
      const windows = contactWindows(f.attack.move);
      return windows.length > 0 && f.attack.frame > Math.max(...windows.map((w) => w.to));
    };
    if (settled(a) && settled(b)) this.pushApart(EASE_APART_STEP);
  }

  /** 겹친 두 몸을 한쪽당 최대 step만큼 벌린다. */
  private pushApart(step: number): void {
    const [a, b] = this.fighters;
    const push = Math.min(step, (this.minGap - Math.abs(a.x - b.x)) / 2);
    if (push <= 0) return;
    const side = a.x <= b.x ? -1 : 1;
    for (const [f, dx] of [[a, side * push], [b, -side * push]] as const) {
      const from = f.x;
      f.x += dx;
      f.clampToArena();
      // 스크립트 기술은 시작점 기준으로 자리를 다시 계산하므로 시작점도 같이 옮긴다.
      if (f.attack?.script) f.attack.script.startX += f.x - from;
    }
  }

  pushWidth(f: Fighter): number {
    return f.duel ? f.hurtFront * 1.9 : f.bodyWidth;
  }

  /** 동일 틱의 양쪽 타격을 모아 함께 해결한다(계획서 16절 프롬프트 2). */
  private resolveHits(): void {
    const events: HitEvent[] = [];

    for (const attacker of this.fighters) {
      if (attacker.state !== 'attack' || !attacker.attack) continue;
      const defender = this.opponentOf(attacker);
      if (attacker.attack.hitTargets.has(defender.player)) continue;
      if (defender.invulnFrames > 0) continue;
      if (defender.state === 'down' || defender.state === 'victory') continue;
      if (defender.state === 'held' || defender.state === 'fallen') continue;
      if (defender.isIntangible()) continue;

      const hitboxes = attacker.activeHitboxes();
      if (hitboxes.length === 0) continue;
      const hurtbox = defender.hurtbox();
      if (!hitboxes.some((box) => rectsOverlap(box, hurtbox))) continue;

      attacker.attack.hitTargets.add(defender.player);
      events.push({
        attacker,
        defender,
        move: attacker.attack.move,
        guarded: defender.isGuarding(attacker),
      });
    }

    for (const event of events) this.applyHit(event);
  }

  /** 맞는 쪽이 반격 자세면 피해 없이 반격으로 넘어간다(안킬로 철벽 반격). */
  private counterHit(attacker: Fighter, defender: Fighter): boolean {
    if (!defender.tryCounter()) return false;
    attacker.hitstopFrames = 10;
    defender.hitstopFrames = 10;
    // 반격이 맞는 방향을 보도록 돌려 세운다.
    this.pushFx(defender, 'flash', 1.5);
    this.events.push({ type: 'guard', x: (attacker.x + defender.x) / 2, y: defender.y - defender.bodyHeight * 0.55, direction: defender.facing, kind: 'special', player: defender.player });
    return true;
  }

  /** 막던 쪽이 밀쳐내기를 눌렀으면 공격을 끊고 밀어낸다. 닿지 않으면 게이지를 쓰지 않는다. */
  private resolveShove(): void {
    for (const f of this.fighters) {
      if (!f.shoveWanted) continue;
      const foe = this.opponentOf(f);
      const gap = Math.abs(foe.x - f.x) - f.hurtFront - foe.hurtFront;
      if (gap > SHOVE_REACH || foe.isIntangible() || !(foe.canAct() || foe.state === 'attack')) continue;
      const dir: 1 | -1 = foe.x >= f.x ? 1 : -1;
      f.shove();
      f.facing = dir;
      const room = Math.abs(foe.arenaX(foe.x + dir * SHOVE_PUSH, foe.facing) - foe.x);
      foe.stagger(dir, room, SHOVE_STUN);
      // 상대가 벽에 막히면 모자란 만큼 내가 물러난다.
      if (SHOVE_PUSH - room > 1) {
        f.kbPerFrame = (-dir * (SHOVE_PUSH - room)) / SHOVE_FRAMES;
        f.kbFrames = SHOVE_FRAMES;
      }
      f.hitstopFrames = foe.hitstopFrames = 6;
      this.events.push({ type: 'shove', x: f.x + dir * f.hurtFront, y: -f.bodyHeight * 0.55, direction: dir, kind: 'heavy', player: f.player, attackerId: f.data.id });
    }
  }

  /** 막은 쪽 게이지. 한 공격에 한 번만 준다. */
  private rewardGuard(defender: Fighter, attackId: number, perfect: boolean): void {
    if (!defender.duel || (attackId === defender.lastGuardedAttackId && !perfect)) return;
    defender.lastGuardedAttackId = attackId;
    defender.meter = Math.min(MAX_METER, defender.meter + (perfect ? METER_ON_PERFECT_GUARD : METER_ON_GUARD));
  }

  /** 이어 맞은 차례에 따른 피해 배율. 한 공격이 여러 번 때리는 것은 한 차례로 친다. */
  private easedBy(defender: Fighter, attackId: number): number {
    const { strung } = defender;
    strung.rest = 0;
    if (strung.last !== attackId) { strung.last = attackId; strung.count += 1; }
    return STRING_DAMAGE[Math.min(strung.count, STRING_DAMAGE.length) - 1];
  }

  private restStrung(): void {
    for (const f of this.fighters) {
      if (['hit', 'stun', 'held', 'fallen'].includes(f.state)) f.strung.rest = 0;
      else if (f.strung.count && ++f.strung.rest > STRING_REST) { f.strung.count = 0; f.strung.last = -1; }
    }
  }

  private applyHit({ attacker, defender, move, guarded }: HitEvent): void {
    const direction: 1 | -1 = defender.x >= attacker.x ? 1 : -1;
    if (this.counterHit(attacker, defender)) return;

    if (!guarded) defender.startImpactRecoil(move.kind, direction);

    let damage = move.damage * attacker.data.damageScale;
    if (!guarded) damage *= this.easedBy(defender, attacker.attack?.attackId ?? -1);
    if (guarded) {
      damage *= move.kind === 'special' ? GUARD_DAMAGE_SPECIAL_RATIO : 0;
    }
    damage = Math.round(damage);

    if (guarded) {
      // 가드: 약·강 피해 0, 특수기 20%. 체력은 1 아래로 내려가지 않는다.
      defender.health = Math.max(GUARD_MIN_HEALTH, defender.health - damage);
      defender.kbPerFrame = (direction * move.knockback * GUARD_KNOCKBACK_RATIO) / KNOCKBACK_FRAMES;
      defender.kbFrames = KNOCKBACK_FRAMES;
      defender.guardRecoil(GUARD_RECOIL_FRAMES);
    } else {
      defender.health = Math.max(0, defender.health - damage);
      defender.releaseHold();
      defender.state = 'hit';
      defender.hitstunFrames = move.hitstunFrames;
      defender.attack = null;
      defender.scriptVisual = null;
      defender.kbPerFrame = (direction * move.knockback) / KNOCKBACK_FRAMES;
      defender.kbFrames = KNOCKBACK_FRAMES;

      attacker.meter = Math.min(MAX_METER, attacker.meter + METER_ON_HIT);
      defender.meter = Math.min(MAX_METER, defender.meter + METER_ON_HIT_TAKEN);
      attacker.consecutiveHits = 0;

      defender.consecutiveHits += 1;
      if (defender.consecutiveHits >= CONSECUTIVE_HIT_LIMIT) {
        defender.invulnFrames = HIT_INVULN_FRAMES;
        defender.consecutiveHits = 0;
      }
    }

    // 타격 정지는 양측에 동일 적용한다.
    const stop = this.impactTiming
      ? impactStop(attacker.data.id, move.kind, move.hitstopFrames, guarded, false)
      : move.hitstopFrames;
    attacker.hitstopFrames = stop;
    defender.hitstopFrames = stop;

    // 연출용 이벤트(피해와 무관). 맞은 지점은 두 몸통 사이, 가슴 높이로 잡는다.
    this.events.push({
      type: guarded ? 'guard' : 'hit',
      x: (attacker.x + defender.x) / 2,
      y: defender.y - defender.bodyHeight * 0.55,
      direction,
      kind: move.kind,
      player: defender.player,
    });
  }

  // --- 기술 스크립트(잡기·다단히트·투사체·던지기·위치 바꾸기) ---

  /** 잡힌 쪽을 잡은 쪽 입 앞(스크립트 hold 키)에 붙인다. */
  private updateHeld(): void {
    for (const holder of this.fighters) {
      const target = holder.holding;
      if (!target) continue;
      if (holder.state !== 'attack') {
        holder.releaseHold();
        continue;
      }
      const hold = holder.holdOffset();
      // 전신 도트는 파츠처럼 턱이 따로 늘어나지 않는다. 물고 흔드는 폭만 제한한다.
      const offset = holder.attack?.move.id === 'grab'
        // 작은 몸은 그만큼 품 안쪽에 잡힌다.
        ? (holder.hurtFront + target.hurtFront * .72 - holdIn(target.data.id)) * (holder.attack.script?.grabForward ? Math.max(0.6, hold.x < 0 ? -hold.x : hold.x) : hold.x)
        : holder.duel && holder.data.id === 'tyrannosaurus'
        ? holder.hurtFront + target.hurtFront * 0.47 + (hold.x - 190) * 0.28
        : holder.bodyFront + hold.x;
      target.x = holder.x + holder.facing * offset;
      // 밀고 가다 상대가 벽에 닿으면 둘 다 거기서 멈춘다.
      if (holder.attack?.move.id === 'grab' && GRABS[holder.data.id]?.carry) {
        target.facing = (-holder.facing) as 1 | -1;
        const past = target.x - target.arenaX(target.x, target.facing);
        if (past * holder.facing > 0) {
          target.x -= past;
          holder.x -= past;
          holder.attack.script!.startX -= past;
        }
      }
      target.y = Math.min(0, holder.y + hold.y);
      target.onGround = target.y >= 0;
      target.vy = 0;
      target.facing = (-holder.facing) as 1 | -1;
      target.heldRot = hold.rot;
    }
  }

  private scriptBoxRect(fighter: Fighter, box: ScriptBox): Rect {
    const origin = box.anchor === 'center' ? 0 : fighter.bodyFront;
    const near = origin + box.x;
    const left = fighter.facing === 1 ? fighter.x + near : fighter.x - near - box.w;
    const top = fighter.y + box.y;
    return { left, right: left + box.w, top, bottom: top + box.h };
  }

  // The authored box limits reach. Only the painted weapon cell can confirm
  // a strike within that reach; ground waves retain their area test.
  private weaponBox(target:Fighter,broad:Rect):Rect|undefined {
    if(!this.strikeContact)return broad;
    const tip=this.strikeContact(target);
    if(tip)return {left:tip.x-2,right:tip.x+2,top:tip.y-2,bottom:tip.y+2};
    return undefined;
  }

  /** 디버그 표시용: 지금 프레임에 켜진 스크립트 판정 상자. */
  scriptHitboxes(fighter: Fighter): Rect[] {
    const script = fighter.activeScript;
    const frame = fighter.attack?.frame ?? -1;
    if (!script) return [];
    const boxes: Rect[] = [];
    for (const hit of script.hits ?? []) {
      if (hit.onCounter && !fighter.attack?.script?.countered) continue;
      if (hit.box && closing(frame, hit)) boxes.push(this.scriptBoxRect(fighter, hit.box));
    }
    const grab = script.grab;
    if (grab && closing(frame, grab)) boxes.push(this.scriptBoxRect(fighter, grab.box));
    return boxes;
  }

  private canBeTouched(defender: Fighter, otg = false): boolean {
    return (
      defender.invulnFrames <= 0 &&
      !defender.isIntangible() &&
      defender.state !== 'down' &&
      defender.state !== 'victory' &&
      (otg || defender.state !== 'fallen')
    );
  }

  private resolveScripts(): void {
    // 약공격끼리 같은 틱에 닿으면 순서 때문에 2P 공격이 지워지지 않게 둘 다 수집한다.
    const trade = this.fighters.every(f => f.duel && f.attack?.move.kind === 'light');
    const strikes: (() => void)[] = [];
    // A same-tick strike interrupts the common throw regardless of seat.
    const order = this.p1.attack?.move.id === 'grab' ? [this.p2, this.p1] : this.fighters;
    const clash = this.fighters.every(f => f.attack?.move.id === 'grab' && f.attack.frame === f.attack.move.startupFrames &&
      this.scriptHitboxes(f).some(box => rectsOverlap(box, this.opponentOf(f).hurtbox())));
    for (const attacker of order) {
      const attack = attacker.attack;
      const script = attacker.activeScript;
      const run = attack?.script;
      if (!attack || !script || !run) continue;
      if (attacker.hitstopFrames > 0) continue;
      const defender = this.opponentOf(attacker);
      const f = attack.frame;
      // 치는 척만 하는 약공격은 아무것도 때리지 않는다.
      if (attack.feint) continue;

      // 잡기: 구간 안에 닿으면 붙잡고 성공 경로로, 끝까지 못 잡으면 헛방 경로로.
      const grab = script.grab;
      if (grab && !run.grabResolved && closing(f, grab)) {
        const reach = this.scriptBoxRect(attacker, grab.box);
        const gripBox=this.weaponBox(defender,reach);
        const touch =
          (!attacker.duel || (attack.move.id === 'grab' ? defender.throwable && !clash :
            attack.linked || (!defender.throwGrace && !['guard','hit','stun'].includes(defender.state)))) &&
          this.canBeTouched(defender) &&
          defender.state !== 'held' &&
          gripBox && rectsOverlap(reach, defender.hurtbox());
        // 낚아채는 특수기(프테라)는 막을 수 있다. 막히면 붙잡지 못하고 그대로 날아오른다.
        if (touch && gripBox && attack.move.kind === 'special' && defender.isGuarding(attacker)) {
          run.grabResolved = true;
          const damage = Math.max(attack.move.damage, ...(script.events ?? []).map((e) => (e.type === 'throw' ? e.damage : 0)));
          attack.frame = grab.miss;
          attacker.applyScriptFrame();
          this.applyDamage(attacker, defender, { damage, knockback: 160, hitstun: 24, hitstop: 8 }, 'special', true,
            defender.x >= attacker.x ? 1 : -1, false, undefined, undefined, gripBox);
          continue;
        }
        if (touch && gripBox) {
          const capturedHurt=defender.hurtbox();
          if (attacker.duel) {
            const hurt = capturedHurt;
            this.events.push({ type: 'fx', grip: 'catch', player: defender.player, direction: attacker.facing,
              kind: attack.move.kind, hurtAtContact: hurt, boxAtContact: gripBox,
              ...overlapPoint(gripBox, hurt, attacker.facing) });
          }
          run.grabResolved = true;
          run.grabbed = true;
          if (attacker.duel) defender.dashFrames = 0;
          defender.releaseHold();
          defender.refundSpecial();
          defender.attack = null;
          defender.scriptVisual = null;
          defender.state = 'held';
          defender.heldBy = attacker;
          attacker.holding = defender;
          run.grabForward = attack.move.id === 'grab' && !roomBehind(attacker, defender);
          if (grab.success !== undefined) attack.frame = grab.success;
          // 붙잡은 동안의 타격이 따로 없으면 붙잡은 순간이 연속기의 첫 타다.
          if (attack.combo && !script.hits?.length) {
            attack.confirmedAt = attack.frame;
            attacker.comboHits = 1;
            attacker.comboFrames = COMBO_SHOW_FRAMES;
          }
          attacker.applyScriptFrame();
          this.updateHeld();
          this.pushFx(attacker, 'dust', 1);
          continue;
        }
        if (f === grab.to || clash) {
          run.grabResolved = true;
          // Only the failed branch lasts through jump landing + smash startup.
          if (attack.move.id === 'grab') {
            script.frames = grab.miss + 55;
            attack.move.recoveryFrames = script.frames - grab.to - 1;
          }
          attack.frame = grab.miss;
          attacker.applyScriptFrame();
          continue;
        }
      }

      // 다단히트: 판정마다 한 번씩.
      (script.hits ?? []).forEach((hit, index) => {
        if (run.landed.has(index) || !closing(f, hit)) return;
        // 반격 성공 실행에서만 들어가는 판정(안킬로 철벽 반격의 후속타).
        if (hit.onCounter && !run.countered) return;
        if (hit.target === 'held') {
          if (attacker.holding === defender && (!this.strikeContact||this.strikeContact(defender))) {
            run.landed.add(index);
            this.applyDamage(attacker, defender, hit, attack.move.kind, false, attacker.facing, true);
          }
          return;
        }
        if (!hit.box || !this.canBeTouched(defender, hit.otg) || defender.state === 'held') return;
        if (hit.groundOnly && !defender.onGround) return;
        const reach = this.scriptBoxRect(attacker, hit.box);
        const box=hit.groundOnly?reach:this.weaponBox(defender,reach);
        if (!box||!rectsOverlap(reach, defender.hurtbox())) return;
        run.landed.add(index);
        const guarded = !hit.unguardable && defender.isGuarding(attacker, hit.level ?? 'mid');
        // 밀려나는 방향은 '공격자에게서 멀어지는 쪽'(뒤돌아 꼬리로 칠 때도 맞다).
        const away: 1 | -1 = defender.x >= attacker.x ? 1 : -1;
        if (trade) {
          strikes.push(() => this.applyDamage(attacker, defender, hit, attack.move.kind, guarded, away, false, undefined, attack.attackId, box));
        } else this.applyDamage(attacker, defender, hit, attack.move.kind, guarded, away, false, undefined, undefined, box);
      });

      // 사건: 해당 프레임에 한 번.
      (script.events ?? []).forEach((event, index) => {
        if (event.f !== f || run.fired.has(index)) return;
        run.fired.add(index);
        // 반격 성공 실행에서만 터지는 사건(후속타 궤적·충격 연출).
        if ('onCounter' in event && event.onCounter && !run.countered) return;
        switch (event.type) {
          case 'projectile':
            this.projectiles.push({
              owner: attacker.player,
              kind: attack.move.kind,
              // 방향은 기술 시작 방향 기준(뒤돌아 꼬리 휘두르는 중에도 상대 쪽으로 쏜다).
              x:
                event.at === 'opponent'
                  ? defender.x + run.startFacing * event.x
                  : attacker.x + run.startFacing * (attacker.bodyFront + event.x),
              y: event.at === 'opponent' ? event.y : attacker.y + event.y,
              vx: run.startFacing * event.vx,
              vy: event.vy ?? 0,
              gravity: event.gravity ?? 0,
              rotation: 0,
              spin: event.spin ?? null,
              life: event.life,
              age: 0,
              attackId: attack.attackId,
              spent: false,
              spec: event,
              facing: run.startFacing,
            });
            break;
          case 'throw': {
            const target = attacker.holding;
            if (!target) break;
            attacker.releaseHold();
            const grabbed = attack.move.id === 'grab', behind = event.behind && !run.grabForward;
            target.thrown = grabbed;
            const dir = behind ? -attacker.facing : attacker.facing;
            // 밀고 간 끝이 벽이면 벽에도 부딪친다.
            const beyond = target.x + dir * 30;
            const pinned = !!event.wall && Math.abs(target.arenaX(beyond, target.facing) - beyond) > 1;
            if (pinned) this.pushFx(attacker, 'shake', 1);
            target.dazeOnRise = !!event.daze;
            target.quake = event.quake ?? 0;
            target.health = Math.max(0, target.health - Math.round((event.damage + (pinned ? event.wall! : 0)) * attacker.data.damageScale * this.easedBy(target, attack.attackId)));
            target.launch(dir * event.vx, event.vy, event.knockdown);
            attacker.meter = Math.min(MAX_METER, attacker.meter + METER_ON_HIT);
            const rect = attacker.duel ? target.hurtbox() : undefined;
            this.pushHitEvent(attacker, target, attack.move.kind, false, dir as 1 | -1, undefined,
              rect ? { x:(rect.left+rect.right)/2, y:(rect.top+rect.bottom)/2, projectile:false, move:attack.move.kind } : undefined, true, rect);
            if (grabbed) this.events[this.events.length - 1].thrown = true;
            break;
          }
          case 'crush':
            if (attacker.holding === defender) {
              this.applyDamage(attacker, defender, { damage: event.damage, knockback: 0, hitstun: 0, hitstop: 2, fx: 'light' },
                attack.move.kind, false, attacker.facing, true);
            }
            break;
          case 'blink':
            run.startX -= run.startFacing * event.x;
            attacker.x -= run.startFacing * event.x;
            attacker.clampToArena();
            this.pushFx(attacker, 'dust', 1);
            break;
          case 'swap': {
            const ax = attacker.x;
            attacker.x = defender.x;
            defender.x = ax;
            break;
          }
          case 'fx':
            this.pushFx(attacker, event.fx, event.strength ?? 1, event.x, event.y);
            break;
          case 'end':
            attacker.endAttack();
            break;
        }
      });
    }
    for (const strike of strikes) strike();
    // 던져진 몸이 떨어지는 순간 땅이 흔들린다.
    for (const f of this.fighters) if (f.quake && f.state === 'fallen') {
      this.pushFx(f, 'shake', f.quake, -f.bodyFront);
      this.pushFx(f, 'dust', 1.6, -f.bodyFront);
      f.quake = 0;
    }
  }

  private pushFx(
    fighter: Fighter,
    fx: NonNullable<MatchEvent['fx']>,
    strength: number,
    x = 0,
    y = 0,
  ): void {
    this.events.push({
      type: 'fx',
      fx,
      strength,
      x: fighter.x + fighter.facing * (fighter.bodyFront + x),
      y: fighter.y + y,
      direction: fighter.facing,
      kind: fighter.attack?.move.kind ?? 'heavy',
      player: fighter.player,
    });
  }

  /** 울음이 화면 끝에 닿으면 메아리가 되어 돌아온다. 나갈 때 맞았어도 한 번 더 맞는다. */
  private bounce(p: Projectile): void {
    const wall = p.vx > 0 ? ARENA_RIGHT : ARENA_LEFT;
    if (!p.spec.echo || (p.x - wall) * p.vx < 0) return;
    const { echo, ...call } = p.spec;
    p.spec = { ...call, ...echo, wave: 'echo' };
    p.x = wall;
    p.vx *= -ECHO_SPEED;
    p.facing = -p.facing as 1 | -1;
    p.spent = false;
    p.age = 0;
    const y = p.y;
    // 튕기며 작아진 메아리는 땅을 타고 낮게 돌아온다.
    p.y = -p.spec.h / 2;
    this.events.push({ type: 'fx', fx: 'echo', x: p.x, y, direction: p.facing, kind: p.kind, player: p.owner });
  }

  private stepProjectiles(dt: number): void {
    const alive: Projectile[] = [];
    for (const p of this.projectiles) {
      p.life -= dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation = p.spin === null ? Math.atan2(p.vy, Math.abs(p.vx)) : p.rotation + p.spin * dt;
      p.age += dt;
      this.bounce(p);
      if (p.life <= 0 || p.x < -400 || p.x > 2320 || p.y > 0) {
        if (p.y > 0) this.events.push({ type: 'fx', fx: 'dust', strength: 0.8, x: p.x, y: 0, direction: p.facing, kind: p.kind, player: p.owner });
        continue;
      }
      const target = this.fighters[1 - p.owner];
      const owner = this.fighters[p.owner];
      // 다음 단으로 넘어갔으면 앞 기술의 여파가 끼어들어 넘어뜨리지 않게 한다. 돌아오는 메아리는 연속기를 도우므로 그대로 둔다.
      if (!p.spec.wave && (owner.attack?.combo?.length ?? 0) > 1 && p.attackId !== owner.attack!.attackId) continue;
      const grow = 1 + (p.spec.grow ?? 0) * p.age;
      const box: Rect = {
        left: p.x - (p.spec.w * grow) / 2,
        right: p.x + (p.spec.w * grow) / 2,
        top: p.y - (p.spec.h * grow) / 2,
        bottom: p.y + (p.spec.h * grow) / 2,
      };
      // 낮은 메아리는 뜬 몸 밑으로 들어가면 넘은 것으로 친다. 몸이 긴 공룡도 제때 뛰면 피한다.
      if (p.spec.wave === 'echo' && !target.onGround) {
        const body = target.hurtbox();
        if (box.left < body.right && box.right > body.left) p.spent = true;
      }
      if (
        !p.spec.harmless &&
        !p.spent &&
        this.canBeTouched(target, p.spec.otg) &&
        target.state !== 'held' &&
        !(p.spec.groundOnly && !target.onGround) &&
        rectsOverlap(box, target.hurtbox())
      ) {
        const ink=this.flightContact?.(p,target);
        if(this.flightContact&&!ink){alive.push(p);continue;}
        // 등 뒤에서 덮치는 메아리는 막을 수 없다. 뛰어넘어야 한다.
        const behind = p.spec.wave === 'echo' && p.facing === target.facing;
        const guarded = !p.spec.unguardable && !behind && target.isGuarding(owner, p.spec.level ?? 'mid');
        this.applyDamage(owner, target, p.spec, p.kind, guarded, p.facing, false, p.x, p.attackId, box,ink);
        if (!p.spec.pierce) {this.lastFlight.push(p);continue;}
        p.spent = true;
      }
      alive.push(p);
    }
    this.projectiles = alive;
  }

  /**
   * 피해·경직·넉백·띄우기·넘어뜨리기·기절 공통 처리(스크립트·투사체).
   * held=true면 잡힌 채로 맞는 타격이라 경직·넉백 없이 피해와 멈칫만 준다.
   */
  private applyDamage(
    attacker: Fighter,
    defender: Fighter,
    hit: HitParams,
    moveKind: AttackKind,
    guarded: boolean,
    direction: 1 | -1,
    held: boolean,
    atX?: number,
    sourceAttackId?: number,
    box?: Rect,
    ink?: {x:number;y:number},
  ): void {
    if (!held && this.counterHit(attacker, defender)) return;
    if (!held && this.bracedHit(attacker, defender, hit, moveKind, guarded, direction, atX, box)) return;
    if (defender.duel) defender.dashFrames = defender.reelFrames = 0;
    // 방금 날린 것이 코앞에서 맞으면 직접 맞힌 것처럼 이어진다.
    const near = atX === undefined || (sourceAttackId === attacker.attack?.attackId && (attacker.attack?.combo?.[0] === 'R'
      || Math.abs(defender.x - attacker.x) - attacker.hurtFront - defender.hurtFront < COMBO_SHOT_GAP));
    const combo = near && !held ? attacker.attack?.combo : undefined;
    // 두 번 때리는 연속기의 첫 타. 둘째 타까지 맞아야 다음 단으로 이어지고 끝내기로 친다.
    const opening = atX === undefined && !held && isOpening(attacker);
    const ender = !opening && isFinisher(combo);
    if (attacker.duel && !guarded) {
      const linked = ['hit', 'stun', 'held', 'fallen'].includes(defender.state) || (combo?.length ?? 0) > 1;
      attacker.comboHits = linked && attacker.comboFrames > 0 ? attacker.comboHits + 1 : 1;
      attacker.comboFrames = COMBO_SHOW_FRAMES;
    }
    // Capture the overlap before recoil; a projectile can land during a different move.
    const hurt = attacker.duel ? defender.hurtbox() : undefined;
    const dot = hurt && box ? {
      ...(ink??overlapPoint(box, hurt, direction)),
      projectile: atX !== undefined, move: moveKind,
    } : held && attacker.duel ? { x: defender.x, y: defender.y - defender.bodyHeight / 2,
      projectile: false, move: moveKind } : undefined;
    if (!guarded && !held) defender.startImpactRecoil(moveKind, direction);
    if (attacker.duel) {
      const attack = attacker.attack;
      if (!guarded && !held && attack && atX === undefined && moveKind === 'light') {
        if (!opening) attack.confirmedAt = attack.frame;
        if (defender.recovering) {
          attacker.punishFrames = 32;
          hit = { ...hit, hitstun: hit.hitstun + 4 };
        }
      }
      if (!guarded && combo && !opening) attack!.confirmedAt = attack!.frame;
      if (attack && (atX === undefined || sourceAttackId === attack.attackId)) attack.contacted = true;
      if (!guarded && attack?.combo?.length === 1 && (held || near)) attack.dealt = (attack.dealt ?? 0) + hit.damage;
      // 붙잡고 넣은 첫 타 직후에 단추를 더 누르면 흔들기·던지기 대신 연속기로 넘어간다.
      if (held && attack?.combo) attack.confirmedAt ??= attack.frame;
      const multi = (attack?.move.script?.hits?.length ?? 0) > 2;
      const stop = held ? Math.min(hit.hitstop, 5) : guarded ? 3 : opening ? 4
        : (moveKind === 'light' ? 5 : multi ? 4 : moveKind === 'heavy' ? 8 : 9) + finisherStop(combo);
      hit = { ...hit, hitstop: stop };
    } else if (this.impactTiming) {
      hit = { ...hit, hitstop: impactStop(attacker.data.id, moveKind, hit.hitstop, guarded, held) };
    }
    const firstLight = attacker.duel && !held && atX === undefined && isFirstLight(attacker.attack?.move, attacker.data.id);
    const apart = Math.abs(defender.x - attacker.x) - attacker.hurtFront - defender.hurtFront;
    if (firstLight && !guarded && attacker.data.id === 'therizinosaurus' && apart > CLAW_TIP_GAP) {
      hit = { ...hit, damage: hit.damage + CLAW_TIP_DAMAGE };
      this.pushFx(attacker, 'flash', 0.4);
    }
    const pull = firstLight && !guarded && attacker.data.id === 'spinosaurus' && attacker.onGround
      ? Math.min(PULL, Math.max(0, apart - 4)) : undefined;
    if (pull !== undefined) this.pushFx(attacker, 'splash', 0.6, 40, 0);
    let damage = hit.damage * attacker.data.damageScale;
    if (atX === undefined) damage *= attacker.attack?.scale ?? 1;
    if (!guarded) damage *= this.easedBy(defender, sourceAttackId ?? attacker.attack?.attackId ?? -1);
    if (guarded) damage *= moveKind === 'special' ? GUARD_DAMAGE_SPECIAL_RATIO : 0;
    // 가시는 막아도 조금 찔린다.
    if (guarded && attacker.duel && moveKind === 'light' && atX === undefined && attacker.data.id === 'stegosaurus') damage = THORN_DAMAGE;
    damage = Math.round(damage);

    if (defender.state === 'fallen') {
      // 넘어진 상대를 덮치기(otg): 넘어진 채로 피해와 멈칫만 받는다.
      defender.health = Math.max(0, defender.health - damage);
      defender.fallenFrames = Math.max(defender.fallenFrames, 24);
      attacker.hitstopFrames = hit.hitstop;
      defender.hitstopFrames = hit.hitstop;
      this.pushHitEvent(attacker, defender, hit.fx ?? moveKind, false, direction, atX, dot, false, hurt, box);
      return;
    }
    if (guarded) this.rewardGuard(defender, sourceAttackId ?? attacker.attack?.attackId ?? -1, defender.perfectGuard);
    if (guarded && defender.perfectGuard) {
      // 딱 막기: 피해도 밀림도 없고, 붙어서 때린 쪽은 휘청여 반격당한다. 멀리서 날린 것은 막기만 한다.
      defender.guardRecoil(PERFECT_RECOIL_FRAMES);
      defender.hitstopFrames = PERFECT_STOP;
      this.pushHitEvent(attacker, defender, hit.fx ?? moveKind, true, direction, atX, dot, false, hurt, box);
      this.events[this.events.length - 1].perfect = true;
      if (near) {
        attacker.stagger(direction === 1 ? -1 : 1, PERFECT_PUSH);
        attacker.reelFrames = attacker.hitstunFrames;
        attacker.hitstopFrames = PERFECT_STOP;
        defender.punishFrames = 32;
      }
      return;
    }
    if (guarded && hit.breaks) {
      // 막기 부수기: 절반만 아프지만 막은 쪽이 휘청여 다음 공격을 못 막는다.
      defender.health = Math.max(GUARD_MIN_HEALTH, defender.health - Math.round(hit.damage * attacker.data.damageScale * 0.5));
      defender.stagger(direction, 160);
      defender.reelFrames = defender.hitstunFrames = BREAK_FRAMES;
      attacker.hitstopFrames = defender.hitstopFrames = hit.hitstop + 4;
      this.pushFx(attacker, 'shake', 1);
      this.pushHitEvent(attacker, defender, hit.fx ?? moveKind, true, direction, atX, dot, false, hurt, box);
      return;
    }
    if (guarded) {
      defender.health = Math.max(GUARD_MIN_HEALTH, defender.health - damage);
      defender.kbPerFrame = (direction * Math.max(hit.knockback, 60) * GUARD_KNOCKBACK_RATIO) / KNOCKBACK_FRAMES;
      defender.kbFrames = KNOCKBACK_FRAMES;
      defender.guardRecoil(attacker.duel && moveKind === 'light' ? 8 : GUARD_RECOIL_FRAMES);
    } else {
      defender.health = Math.max(0, defender.health - damage);
      attacker.meter = Math.min(MAX_METER, attacker.meter + METER_ON_HIT);
      defender.meter = Math.min(MAX_METER, defender.meter + METER_ON_HIT_TAKEN);
      if (!held) {
        defender.releaseHold();
        defender.refundSpecial();
        defender.attack = null;
        defender.scriptVisual = null;
        defender.deferredFall = null;
        if (combo === 'H' && defender.onGround && (hit.launch || hit.knockdown)) {
          defender.state = 'hit';
          defender.hitstunFrames = hit.hitstun;
          defender.deferredFall = {
            launch: hit.launch && { vx: direction * hit.launch.vx, vy: hit.launch.vy },
            knockdown: (hit.knockdown ?? 0) - (hit.launch ? 0 : COMBO_FALL_DELAY), frames: COMBO_FALL_DELAY,
          };
        } else if (hit.launch) {
          defender.launch(direction * hit.launch.vx, hit.launch.vy, hit.knockdown ?? 0);
          defender.quake = hit.quake ?? 0;
          attacker.juggle = combo?.[0] === 'R' && !isFinisher(combo) ? combo : '';
        } else if (hit.knockdown) {
          defender.knockDown(hit.knockdown);
        } else if (hit.daze && defender.daze()) {
          this.events.push({ type: 'stun', x: defender.x, y: defender.y - defender.bodyHeight, direction, kind: moveKind, player: defender.player });
        } else if (hit.stun) {
          defender.stun(hit.stun);
          this.events.push({ type: 'stun', x: defender.x, y: defender.y - defender.bodyHeight, direction, kind: moveKind, player: defender.player });
        } else {
          defender.state = 'hit';
          defender.hitstunFrames = hit.hitstun;
        }
        // '벽에 대고 치는 느낌' 없애기(2026-10-02): 맞으면 최소한 이만큼은 밀려나고,
        // 때린 쪽은 그 1/3만큼 따라 들어간다(맞는 순간 몸이 서로 붙어 있는 것처럼 보이지 않게).
        const push = pull !== undefined ? -pull : Math.max(hit.knockback, MIN_PUSH[hit.fx ?? moveKind] ?? 40);
        defender.kbPerFrame = (direction * push) / KNOCKBACK_FRAMES;
        const end = defender.x + direction * push;
        defender.splat = !!hit.splat && Math.abs(defender.arenaX(end, defender.facing) - end) > 1;
        defender.kbFrames = hit.launch ? 0 : KNOCKBACK_FRAMES;
        if (!hit.launch && !hit.drag && pull === undefined && !attacker.holding && attacker.onGround) {
          const follow = direction * push * FOLLOW_RATIO;
          // 스크립트 기술은 위치를 시작점 기준으로 다시 계산하므로 시작점을 옮겨 따라 들어가게 한다.
          if (attacker.attack?.script) attacker.attack.script.startX += follow;
          else if (attacker.kbFrames <= 0) {
            attacker.kbPerFrame = follow / KNOCKBACK_FRAMES;
            attacker.kbFrames = KNOCKBACK_FRAMES;
          }
        }
      }
      if (ender) this.openGap(attacker, defender, direction, hit.knockback);
      // 다단히트 기술은 한 기술을 '연속 피격 1회'로 센다(왕복 5연타가 보호 무적에 끊기지 않게).
      const attackId = sourceAttackId ?? attacker.attack?.attackId ?? -1;
      if (combo && combo.length > 1) {
        // 이음 타격은 횟수에 넣지 않고, 끝내기 뒤에는 반드시 보호 무적을 준다.
        if (ender) {
          // 높이 날아간 상대는 땅에 닿을 때까지 더 때릴 수 없다.
          defender.invulnFrames = Math.max(HIT_INVULN_FRAMES, Math.ceil(defender.airLeft));
          defender.consecutiveHits = 0;
        }
      } else if (defender.lastCountedAttackId !== attackId || attackId === -1) {
        defender.lastCountedAttackId = attackId;
        attacker.consecutiveHits = 0;
        defender.consecutiveHits += 1;
        if (defender.consecutiveHits >= CONSECUTIVE_HIT_LIMIT && !held) {
          defender.invulnFrames = HIT_INVULN_FRAMES;
          defender.consecutiveHits = 0;
        }
      }
    }

    attacker.hitstopFrames = hit.hitstop;
    defender.hitstopFrames = hit.hitstop;
    this.pushHitEvent(attacker, defender, hit.fx ?? moveKind, guarded, direction, atX, dot, false, hurt, box);
  }

  /** 트리케라는 약공격을 찌르는 동안 약한 한 대를 버틴다. 아프기는 하지만 끊기지 않는다. */
  private bracedHit(attacker: Fighter, defender: Fighter, hit: HitParams, kind: AttackKind, guarded: boolean, direction: 1 | -1, atX?: number, box?: Rect): boolean {
    const a = defender.attack;
    if (!defender.duel || defender.data.id !== 'triceratops' || !a || a.braced || guarded || kind !== 'light' || atX !== undefined
      || isFinisher(attacker.attack?.combo) || !isFirstLight(a.move, 'triceratops') || defender.recovering) return false;
    a.braced = true;
    defender.health = Math.max(0, defender.health - Math.round(hit.damage * attacker.data.damageScale));
    attacker.hitstopFrames = defender.hitstopFrames = 3;
    const hurt = defender.hurtbox();
    this.pushHitEvent(attacker, defender, 'light', false, direction, atX,
      box && { ...overlapPoint(box, hurt, direction), projectile: false, move: 'light' }, false, hurt, box);
    return true;
  }

  /** 상대가 벽에 막혀 밀려나지 못하면 그만큼 때린 쪽이 물러난다(구석에서 끝없이 맞지 않게). */
  private openGap(attacker: Fighter, defender: Fighter, direction: 1 | -1, push: number): void {
    const run = attacker.attack?.script;
    const want = Math.max(push, 180);
    const room = Math.abs(defender.arenaX(defender.x + direction * want, defender.facing) - defender.x);
    if (run && want - room > 1) run.pushback = { perFrame: (-direction * (want - room)) / 10, frames: 10 };
  }

  private pushHitEvent(
    attacker: Fighter,
    defender: Fighter,
    kind: AttackKind,
    guarded: boolean,
    direction: 1 | -1,
    atX?: number,
    dot?: MatchEvent['dot'],
    release = false,
    hurtAtContact?: Rect, boxAtContact?: Rect,
  ): void {
    this.events.push({
      ...(dot && { dot }),
      ...(hurtAtContact && { hurtAtContact, boxAtContact }),
      ...(release && attacker.duel && { grip: 'release' as const }),
      type: guarded ? 'guard' : 'hit',
      x: atX ?? (defender.duel ? defender.x - direction * defender.hurtFront : (attacker.x + defender.x) / 2),
      y: defender.y - defender.bodyHeight * 0.55,
      direction,
      kind,
      player: defender.player,
      attackerId: attacker.data.id,
      ...(attacker.duel && !guarded && {
        streak: attacker.comboHits,
        // 날아간 탄은 지금 하는 기술과 다를 수 있다.
        ...(atX === undefined && { moveId: attacker.attack?.move.id, moveName: attacker.attack?.move.name, combo: attacker.attack?.combo, ...(isOpening(attacker) && { opening: true }) }),
      }),
    });
  }

  private checkKnockouts(): boolean {
    const fallen = this.fighters.filter((fighter) => fighter.health <= 0);
    if (fallen.length === 0) return false;
    if (fallen.length === 2) {
      this.endRound(null);
    } else {
      this.endRound(fallen[0].player === 0 ? 1 : 0);
    }
    return true;
  }

  /** 계획서 2절: 시간 종료 시 절대 체력이 아닌 남은 체력 비율을 비교한다. */
  private resolveTimeout(): void {
    // 도움 설정으로 최대 체력이 달라져도 공정하게 비교한다.
    const ratioP1 = this.p1.health / this.p1.maxHealth;
    const ratioP2 = this.p2.health / this.p2.maxHealth;
    if (Math.abs(ratioP1 - ratioP2) < 1e-6) {
      this.endRound(null, true);
    } else {
      this.endRound(ratioP1 > ratioP2 ? 0 : 1, true);
    }
  }

  private opponentOf(fighter: Fighter): Fighter {
    return fighter.player === 0 ? this.p2 : this.p1;
  }
}
