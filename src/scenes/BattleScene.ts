import { isFinisher } from '../combat/combos';
import { tr } from '../i18n';
import { DEX } from '../data/dex';
import { RIVALS } from '../data/skins';
import { FeatTally } from '../combat/FeatTally';
import { TIME_UP_FRAMES } from '../core/constants';
import type { GameContext } from '../core/GameContext';
import { getStage, isPack } from '../data';
import { Match, SPECIAL_CUTIN_FRAMES, type Projectile } from '../combat/Match';
import type { Fighter } from '../combat/Fighter';
import type { Rect } from '../combat/types';
import { EffectSystem } from '../rendering/effects';
import type { CharacterAssets } from '../rendering/CharacterAssets';
import { DecoyShow } from '../rendering/pixel/Decoy';
import { moveSound } from '../audio/hitSounds';
import { SPECIES_VOICE, bgmForStage, sfxIdForEvent } from '../audio/tracks';
import { BaseScene } from './BaseScene';
import { guideKeys } from './guideKeys';
import { currentStrength, fightSnow, winFight } from './arcadeFlow';
import { ResultScene } from './ResultScene';
import { drawText } from '../ui/draw';
import { COLORS, FONTS } from '../ui/theme';
import type { SpriteStage } from '../rendering/pixel/SpriteStage';
import { drawPixelCallout, drawPixelHud } from '../rendering/pixel/PixelHud';
import { dotSprites } from '../rendering/pixel/DotSprites';
import { drawNameTag } from '../rendering/pixel/NetMarks';
import { ComboShow } from '../rendering/pixel/ComboShow';
import { drawShot } from '../rendering/pixel/ShotArt';
import { ImpactDots } from '../rendering/pixel/ImpactDots';
import { DOT, DOT_K_BATTLE, DOT_K_UI, box, dotTextWidth, fitSize, inDotScale, title } from '../rendering/pixel/PixelStyle';

/** 라운드 시작에서 '파이트!'가 나오는 때(프레임). 앞의 '라운드 원!'이 끝난 다음이다. */
const FIGHT_CALL = 60;

/** 컷인 초상 자르기 크기(아트 px). 배율 4로 그려 화면 416px. */
const CUTIN_PORTRAIT_ART = 104;

/** 화면 흔들림: 세기(px)와 지속 프레임. 약하게, 짧게. */
const SHAKE_HEAVY = 9;
const SHAKE_SPECIAL = 14;
const SHAKE_FRAMES = 10;
/** 마무리 타격: 멈춤 9프레임(0.15초) 뒤 확대가 24프레임에 걸쳐 풀린다. */
const FINISH_FREEZE_FRAMES = 9;
const FINISH_ZOOM_FRAMES = 24;
const FINISH_ZOOM = 1.12;
/** KO 슬로모션 길이(60fps 기준 1초). */
const KO_SLOW_FRAMES = 60;

/** 계획서 16절 프롬프트 6: 대전 화면. 전투 규칙은 Match, 보이는 모양은 SpriteStage·EffectSystem이 맡는다. */
export class BattleScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'BattleScene';
  readonly pausable = true;
  get specialReady(): boolean {
    return !!this.match?.fighters[this.context.net?.me ?? 0].isMeterFull();
  }
  get netReady(): boolean {
    return !!this.spriteStage;
  }
  netState(): number[] {
    const { fighters, roundNumber, phaseFrames } = this.match;
    return [roundNumber, phaseFrames, ...fighters.flatMap((f) => [f.x, f.y, f.health, f.meter])];
  }

  private match!: Match;
  private debugBoxes = false;
  private elapsed = 0;
  private readonly effects = new EffectSystem();
  private readonly dots = new ImpactDots();
  private shakeFrames = 0;
  private shakeStrength = 0;
  private flashFrames = 0;
  private prevPhase = '';
  /** 특수기 컷인 연출(경기 정지는 Match가 맡는다). */
  private cutinTotal = 0;
  private cutinPlayer = 0;
  /** 마무리 확대·멈춤: 남은 프레임과 확대 중심. */
  private finishFrames = 0;
  /** KO 슬로모션 남은 프레임, KO 로고 시작 시각. */
  private koFrames = 0;
  private koTick = 0;
  private koLogoAt = -1;
  /** 라운드 시작 아나운서를 이번 라운드에 냈는지. */
  private announcedRound = 0;
  private readonly decoys = new DecoyShow();
  /** 마지막으로 맞힌 기술과 때. */
  private lastHit: { move?: string; at: number; special?: boolean } = { at: -9 };
  /** 이번 라운드를 특수기로 쓰러뜨려 끝냈는지. */
  private specialFinish = false;
  private announcedFight = 0;
  private readonly combo = new ComboShow();
  private finishX = 960;
  private finishY = 600;
  private spriteStage: SpriteStage | null = null;
  private readonly trail = [1, 1];
  private disposed = false;

  constructor(private readonly characterAssets: [CharacterAssets, CharacterAssets] | null = null) {
    super();
  }

  enter(context: GameContext): void {
    super.enter(context);
    this.disposed = false;
    this.loadStage(context);
    const { session, settings } = context;
    this.elapsed = 0;
    this.effects.clear();
    this.dots.clear();
    this.combo.clear();
    this.decoys.clear();
    this.shakeFrames = 0;
    this.flashFrames = 0;
    this.prevPhase = '';
    this.finishFrames = 0;
    // 다시 하기를 눌러 새 경기를 시작할 때도 저장된 난이도·도움 설정을 그대로 다시 읽는다.
    const options = { difficulty: settings.difficulty, ...currentStrength(context), assist: settings.assist, skins: session.skins, specialCutin: true, impactTiming: true, duel: true };
    this.match = this.characterAssets
      ? new Match(session.mode, session.characters, this.characterAssets, options)
      : new Match(session.mode, session.characters, undefined, options);
    // 경기장별 배경음(아티스트 사운드 팩 v1).
    context.audio.playBgm(bgmForStage(session.stage));
    this.cuePrev = [];
    this.koFrames = 0;
    this.koLogoAt = -1;
    this.announcedRound = 0;
    this.announcedFight = 0;
  }

  private loadStage(context: GameContext): void {
    void import('../rendering/pixel/SpriteStage').then(async ({ SpriteStage }) => {
      if (this.disposed) return;
      const stage = new SpriteStage(context.assets);
      stage.snow = fightSnow(context);
      try { await stage.prime(this.match); }
      catch (error) { stage.dispose(); throw error; }
      if (this.disposed) stage.dispose();
      else this.spriteStage = stage;
    }).catch(async () => {
      const { VsScene } = await import('./VsScene');
      if (this.disposed) return;
      // 두 기기로 할 때 혼자 화면을 바꾸면 어긋난다. 제자리에서 다시 받는다.
      if (context.net) setTimeout(() => { if (!this.disposed) this.loadStage(context); }, 1500);
      else context.setScene(new VsScene());
    });
  }

  exit(): void {
    this.disposed = true;
    this.spriteStage?.dispose();
    this.spriteStage = null;
    this.context.audio.duckBgm(false);
    this.context.audio.stopBgm();
  }

  protected tick(dt: number): void {
    // 도트 재생기가 준비될 때까지 경기를 시작하지 않는다.
    if (!this.spriteStage) return;
    const input = this.context.input;
    const settings = this.context.settings.value;
    const stage = getStage(this.context.session.stage);
    this.elapsed += dt;

    if (input.consumeDebugToggle()) this.debugBoxes = !this.debugBoxes;
    if (!this.effectsOn) {
      this.shakeFrames = this.flashFrames = this.finishFrames = this.koFrames = 0;
      this.effects.clear();
    }

    // 마무리 한 방: 0.15초 멈추고 화면을 살짝 확대한다(그동안 경기는 멈춘다).
    if (this.finishFrames > FINISH_ZOOM_FRAMES) {
      this.finishFrames -= 1;
      return;
    }
    if (this.finishFrames > 0) this.finishFrames -= 1;

    // KO 슬로모션: 1초 동안 경기를 2틱에 1번만 진행한다(화면 연출은 그대로 돈다).
    this.koTick += 1;
    if (this.koFrames > 0) {
      this.koFrames -= 1;
      if (this.koTick % 2 === 0) {
        this.effects.update(dt);
        this.dots.tick();
        this.combo.tick();
        return;
      }
    }

    const pixelFrozen = this.match.fighters.map(f => f.hitstopFrames > 0 || this.match.cutinFrames > 0);
    this.match.beforeCollision=m=>this.spriteStage?.sampleMotion(m);
    this.match.step(input, dt);
    this.match.fighters.forEach((fighter, i) => {
      const hp = fighter.health / fighter.maxHealth;
      const hold = fighter.hitstopFrames > 0 || fighter.state === 'held';
      this.trail[i] = Math.max(hp, this.trail[i] - (hold ? 0 : 0.006));
    });
    this.spriteStage.step(this.match, pixelFrozen);
    // 개발 서버 전용: ?devko=1이면 2P 체력을 1로(KO 연출 확인용). 배포 빌드에는 들어가지 않는다.
    if (import.meta.env.DEV && typeof location !== 'undefined' && location.search.includes('devko=1') && this.match.phase === 'fight') {
      this.match.p2.health = Math.min(this.match.p2.health, 1);
    }
    // 캡처 스크립트가 '싸움 시작' 시점을 알 수 있게 상태만 노출한다.
    if (typeof window !== 'undefined') {
      (window as unknown as { __dotPhase?: string }).__dotPhase = this.match.phase;
      (window as unknown as { __dotHealth?: number[] }).__dotHealth =
        this.match.fighters.map((fighter) => fighter.health);
    }
    // 개발 서버 전용: 확인용으로 현재 상태를 창에 노출(배포 빌드에는 없음).
    if (import.meta.env.DEV && typeof window !== 'undefined') {
      (window as unknown as { __dev?: unknown }).__dev = {
        p1: { x: this.match.p1.x, y: this.match.p1.y, state: this.match.p1.state, dash: this.match.p1.dashFrames, guard: this.match.p1.guardStance, kind: this.match.p1.attack?.move.kind ?? null, meter: this.match.p1.meter },
        p2: { x: this.match.p2.x, state: this.match.p2.state, guard: this.match.p2.guardStance, hp: this.match.p2.health },
        phase: this.match.phase,
      };
    }
    this.dots.tick();
    this.combo.tick();
    this.decoys.tick(this.match);
    this.combo.swings(this.match, (player) => this.spriteStage?.contact(player), stage.groundY);
    this.consumeMatchEvents(stage.groundY, settings.screenShake, settings.vibration);
    if (this.effectsOn) this.spawnLandingDust(stage.groundY);
    this.effects.update(dt);
    if (this.shakeFrames > 0) this.shakeFrames -= 1;
    if (this.flashFrames > 0) this.flashFrames -= 1;

    this.context.audio.duckBgm(this.match.cutinFrames > 0 || this.koFrames > 0 || this.callingTimeUp);

    // 라운드 시작: 휘슬 + 진행자 '라운드 원!' → '파이트!'.
    if (this.match.phase === 'intro') {
      const n = this.match.roundNumber;
      if (this.announcedRound !== n && this.match.phaseFrames >= 4) {
        this.announcedRound = n;
        this.context.audio.playSfx('countdown');
        this.context.audio.playSfx(`ann_round${n}`);
      }
      if (this.announcedFight !== n && this.match.phaseFrames >= FIGHT_CALL) {
        this.announcedFight = n;
        this.context.audio.playSfx('ann_fight');
      }
    }
    if (this.match.phase === 'roundOver' && this.effectsOn) {
      const begun = this.prevPhase === 'fight', { timedOut, phaseFrames } = this.match;
      if (begun && timedOut) this.onTimeUp();
      // 시간이 다 된 라운드는 '타임업!'을 외친 다음에 이긴 쪽이 포효한다.
      if (timedOut ? phaseFrames === TIME_UP_FRAMES : begun) this.onRoundFinished(stage.groundY);
    }
    if (this.match.phase === 'matchOver') {
      const { arcade, mode } = this.context.session, { matchWinner } = this.match;
      // 컴퓨터가 이긴 판에는 '승리!'를 외치지 않는다.
      if (matchWinner === null) this.context.audio.playSfx('ann_draw');
      else if (matchWinner === 0 || mode === 'versus') this.context.audio.playSfx('ann_win');
      this.recordFeats();
      if (arcade && this.match.matchWinner === 0) {
        winFight(this.context);
        return;
      }
      if (arcade) arcade.losses += 1;
      const { audio } = this.context;
      this.context.setScene(new ResultScene(this.match.matchWinner, this.characterAssets));
      // 이 화면을 나가며 음악을 끄므로 그 뒤에 튼다.
      audio.playBgm('victory');
      return;
    }
    this.playFighterCues();
    this.prevPhase = this.match.phase;
  }

  /** 이 판에서 두 사람이 해낸 것. 공룡 색을 연다. */
  private readonly tally = new FeatTally();

  private recordFeats(): void {
    const { matchWinner } = this.match, { characters, stage } = this.context.session, { progress } = this.context;
    // 만드는 중인 확장팩 공룡과 싸운 판은 기록에 넣지 않는다.
    if (characters.some(isPack)) return;
    if (matchWinner !== null && this.specialFinish) this.tally.did(matchWinner, 'finishes');
    // 둘이 같은 공룡으로 싸워도 한 판은 한 판이다.
    const used = new Set<string>();
    for (const player of [0, 1]) if (this.mine(player)) {
      const id = characters[player], foe = characters[1 - player];
      if (!used.has(id)) this.tally.did(player, 'plays');
      if (RIVALS[id] === foe) this.tally.did(player, 'rivals');
      if (DEX[id].stage === stage) this.tally.did(player, 'homes');
      used.add(id);
      progress.recordFight(id, foe, this.tally.done[player]);
    }
  }

  /** 이 기기의 사람이 맡은 쪽인지. 한 기기에서 둘이 하면 둘 다다. */
  private mine(player: number): boolean {
    const { net, session } = this.context;
    return net ? player === net.me : session.mode === 'versus' || player === 0;
  }

  /** Match가 남긴 연출 이벤트를 먼지·별·충격파·소리·진동으로 바꾼다(피해와 무관). */
  private consumeMatchEvents(groundY: number, screenShake: boolean, vibration: boolean): void {
    if (!this.effectsOn) {
      this.match.consumeEvents();
      this.dots.clear();
      this.combo.clear();
      this.decoys.clear();
      this.effects.clear();
      this.shakeFrames = this.flashFrames = this.finishFrames = this.koFrames = 0;
      return;
    }
    for (const event of this.match.consumeEvents()) {
      this.tally.add(event);
      const y = groundY + event.y;
      if (event.type === 'fx') {
        // 베는 자국(slash)은 ComboShow가 때린 자리에 그린다.
        if (event.grip === 'catch') this.dots.add(event, groundY, this.spriteStage?.contact(event.player));
        const strength = event.strength ?? 1;
        if (event.fx === 'shake') {
          if (screenShake) this.triggerShake(SHAKE_HEAVY * strength);
        } else if (event.fx === 'dust') {
          this.effects.spawnDust(event.x, y, Math.round(6 * strength), strength);
        } else if (event.fx === 'shockwave') {
          this.effects.spawnShockwave(event.x, y, event.direction);
        } else if (event.fx === 'splash') {
          this.effects.spawnSplash(event.x, y, strength);
        } else if (event.fx === 'shout') {
          this.context.audio.playSfx('para_shout');
        } else if (event.fx === 'echo') {
          this.combo.add(event, groundY);
          this.effects.spawnDust(event.x, y, 8, 1.4);
          if (screenShake) this.triggerShake(SHAKE_HEAVY);
          this.context.audio.playSfx('echo_wall');
        } else if (event.fx === 'feathers') {
          this.effects.spawnFeathers(event.x, y, Math.round(6 * strength));
        } else if (event.fx === 'flash') {
          this.flashFrames = Math.max(this.flashFrames, Math.round(3 * strength));
        }
        continue;
      }
      if (event.type === 'stun') {
        // 확장팩 공룡의 메아리에 걸리면 머리 위에 별이 계속 돈다(DizzyArt).
        if (isPack(this.match.fighters[1 - event.player].data.id)) this.combo.add(event, groundY);
        else this.effects.spawnStars(event.x, y, 3);
        continue;
      }
      if (event.type === 'ko') {
        this.specialFinish = !!this.lastHit.special;
        this.finishFrames = FINISH_FREEZE_FRAMES + FINISH_ZOOM_FRAMES;
        this.finishX = event.x;
        this.finishY = y;
        this.effects.spawnStars(event.x, y, 7);
        this.context.audio.playSfx('ko');
        this.context.audio.playSfx('ann_ko');
        this.koFrames = KO_SLOW_FRAMES;
        this.koLogoAt = this.elapsed;
        if (vibration) this.context.input.rumble(event.player, 0.9, 260);
        continue;
      }

      if (event.type === 'special') {
        this.cutinTotal = SPECIAL_CUTIN_FRAMES;
        this.cutinPlayer = event.player;
        this.context.audio.playSfx('super_flash');
        this.context.audio.playSfx(SPECIES_VOICE[event.attackerId ?? ''] ?? 'roar');
        continue;
      }

      this.dots.add(event, groundY, this.spriteStage?.contact(event.player));
      this.combo.add(event, groundY, this.spriteStage?.contact(event.player));
      if (event.type === 'hit' && (event.combo === 'HHH' || event.combo === 'LHH' || event.combo === 'HLH' || (event.combo?.[0] === 'R' && isFinisher(event.combo)))) {
        // 큰 끝내기는 화면을 당긴다(그림만). 멈춤은 Match의 hitstop이 맡아 단추 입력을 잃지 않는다.
        this.finishFrames = Math.max(this.finishFrames, FINISH_ZOOM_FRAMES);
        this.finishX = event.x;
        this.finishY = y;
      }
      const sfx = sfxIdForEvent(event);
      const blocked = event.type === 'guard' && !event.perfect;
      if (event.type === 'shove') {
        this.effects.spawnDust(event.x, groundY, 8, 1.2);
        this.context.audio.playSfx(SPECIES_VOICE[event.attackerId ?? ''] ?? 'roar', 0.5);
        if (screenShake) this.triggerShake(SHAKE_HEAVY);
      }
      if (event.perfect) {
        this.flashFrames = Math.max(this.flashFrames, 3);
        const foe = this.match.fighters[1 - event.player];
        if (foe.reelFrames > 0) this.effects.spawnStars(foe.x + foe.facing * foe.bodyFront * 0.6, groundY - foe.bodyHeight, 4);
      }
      // 음악에 묻히지 않을 만큼 키우되, 연타가 겹쳐도 찌그러지지 않는 크기다.
      const gain = blocked ? 0.8 : event.kind === 'light' ? 1 : 0.46;
      // 물고 흔들기처럼 한 기술이 잇달아 때리면 첫 번째만 크게 낸다.
      // 두 번 때리는 연속기는 거꾸로 둘째 타가 크다.
      const again = (event.combo?.length ?? 0) > 1 ? !!event.opening
        : event.type === 'hit' && event.moveId === this.lastHit.move && this.elapsed - this.lastHit.at < 0.6;
      if (event.type === 'hit') this.lastHit = { move: event.moveId, at: this.elapsed, special: event.kind === 'special' };
      const own = event.type === 'hit' ? moveSound(event, again) : undefined;
      if (own) this.context.audio.playSfx(own.id, own.gain);
      else this.context.audio.playSfx(sfx === 'light' ? 'light_review' : sfx, gain);

      if (vibration) {
        const special = event.kind === 'special';
        this.context.input.rumble(event.player, blocked ? 0.18 : special ? 0.8 : 0.45, blocked ? 45 : special ? 180 : 90);
      }
      if (screenShake && event.type === 'hit' && (event.kind === 'heavy' || event.kind === 'special')) {
        this.triggerShake(event.kind === 'special' ? SHAKE_SPECIAL : SHAKE_HEAVY);
      }
      if (event.type === 'hit' && event.kind === 'special') this.flashFrames = 4;
    }
  }

  /** 직전 틱 상태(효과음 신호용). */
  private cuePrev: { state: string; onGround: boolean; dash: number; holding: boolean; attackId: number; hit: boolean; recovering: boolean }[] = [];

  /**
   * 몸 상태 변화로 효과음을 낸다(점프·착지·대시·다운·기상·잡기·헛방). 전투 규칙과 무관한 연출.
   * 헛방: 마지막 유효 구간이 끝날 때 한 번. 도중에 맞아 끊긴 공격은 제외한다.
   */
  private playFighterCues(): void {
    const audio = this.context.audio;
    this.match.fighters.forEach((f, i) => {
      const prev = this.cuePrev[i];
      const attackId = f.attack?.attackId ?? 0;
      const hit = !!f.attack && (f.attack.hitTargets.size > 0 || (f.attack.script?.landed.size ?? 0) > 0 || !!f.attack.script?.grabbed || !!f.holding);
      if (prev) {
        if (prev.onGround && !f.onGround && f.state === 'jump') audio.playSfx('jump');
        if (!prev.onGround && f.onGround && prev.state === 'jump') audio.playSfx('land');
        if (prev.dash === 0 && f.dashFrames > 0) audio.playSfx('dash');
        if (prev.state !== 'fallen' && f.state === 'fallen') audio.playSfx('knockdown');
        if (prev.state === 'fallen' && f.state !== 'fallen' && f.state !== 'down') audio.playSfx('getup');
        if (!prev.holding && f.holding) audio.playSfx('throw_grab');
        const missed = f.duel && f.recovering && !hit && !prev.recovering;
        const ended = prev.attackId !== 0 && prev.attackId !== attackId && !prev.hit && !prev.recovering && f.canAct();
        if (missed || ended) audio.playSfx('whiff', f.duel ? 0.32 : 1);
      }
      this.cuePrev[i] = { state: f.state, onGround: f.onGround, dash: f.dashFrames, holding: !!f.holding, attackId, hit, recovering: f.duel && f.recovering };
    });
  }

  private spawnLandingDust(groundY: number): void {
    for (const fighter of this.match.fighters) {
      // 대시 출발·도중 발밑 먼지.
      if (fighter.dashFrames > 0 && fighter.dashFrames % 4 === 0) {
        this.effects.spawnDust(fighter.x - fighter.dashDir * fighter.bodyWidth * 0.3, groundY, 2, 0.7);
      }
      if (!fighter.landedThisStep) continue;
      fighter.landedThisStep = false;
      if (fighter.thrown) {
        fighter.thrown = false;
        this.effects.spawnDust(fighter.x, groundY, 9, 1.3);
        if (this.context.settings.value.screenShake) this.triggerShake(SHAKE_HEAVY);
      }
      this.effects.spawnDust(fighter.x, groundY, 5, 0.8);
    }
  }

  /**
   * 특수기 컷인(0.6초): 화면이 어두워지고 그 종 초상이 종 대표색 띠와 함께 옆으로 쓱 지나간다.
   * 1P는 왼쪽에서, 2P는 오른쪽에서 들어온다.
   */
  private renderCutin(g: CanvasRenderingContext2D, width: number, height: number): void {
    const left = this.match.cutinFrames;
    if (left <= 0 || this.cutinTotal <= 0) return;
    const t = 1 - left / this.cutinTotal; // 0 → 1
    const fighter = this.match.fighters[this.cutinPlayer as 0 | 1];
    const fromLeft = this.cutinPlayer === 0;
    const fade = Math.min(1, t * 5, (1 - t) * 5);
    const tilt = fromLeft ? -0.08 : 0.08;
    g.save();
    g.fillStyle = `rgba(0, 0, 0, ${0.55 * fade})`;
    g.fillRect(0, 0, width, height);
    // 띠: 비스듬한 종 대표색 띠.
    const bandH = 300;
    const cy = height * 0.5;
    g.translate(width / 2, cy);
    g.rotate(tilt);
    g.globalAlpha = fade;
    g.fillStyle = fighter.data.color;
    g.fillRect(-width, -bandH / 2, width * 2, bandH);
    g.fillStyle = 'rgba(255, 255, 255, 0.85)';
    g.fillRect(-width, -bandH / 2 - 8, width * 2, 8);
    g.fillRect(-width, bandH / 2, width * 2, 8);
    // 속도선.
    g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    g.lineWidth = 6;
    for (let i = 0; i < 9; i++) {
      const yy = -bandH / 2 + 20 + i * 32;
      const off = ((t * 2600 + i * 210) % (width * 1.6)) - width * 0.8;
      const sx = fromLeft ? off : -off;
      g.beginPath();
      g.moveTo(sx, yy);
      g.lineTo(sx + (fromLeft ? -220 : 220), yy);
      g.stroke();
    }
    // 초상: 빠르게 들어와 가운데서 천천히, 다시 빠르게 나간다.
    const ease = t < 0.25 ? 1 - Math.pow(1 - t / 0.25, 3) : t > 0.8 ? 1 + Math.pow((t - 0.8) / 0.2, 2) : 1 + (t - 0.25) * 0.15;
    const px = (fromLeft ? -1 : 1) * (width * 0.9) * (1 - ease);
    // 띠는 기울어져 있지만 초상만은 회전을 되돌려 축에 맞춘다 — 돌리면 픽셀 격자가 깨진다.
    g.save();
    g.rotate(-tilt);
    this.drawDotCutinPortrait(g, fighter, fromLeft, px);
    g.restore();
    g.rotate(fromLeft ? 0.08 : -0.08);
    // 기술 이름은 다른 전투 글자와 같은 글씨로, 띠 위에 똑바로 쓴다.
    inDotScale(g, DOT_K_UI, () => {
      const name = fighter.attack?.move.name ?? '', max = 270;
      const half = dotTextWidth(name, fitSize(name, 34, max)) / 2, off = Math.max(110, 6 + half); // 긴 이름은 초상을 가리지 않게 더 비켜 쓴다
      title(g, name, px / DOT_K_UI + (fromLeft ? off : -off), 0, 34, DOT.white, { align: 'center', rim: 3, max });
    });
    g.restore();
  }

  /**
   * 컷인 초상(도트): idle 첫 칸에서 머리를 잘라 배율 4로 그린다.
   * 띠 위에서 묻히지 않게 어두운 판을 깔고, 1P/2P는 서로 반대 방향에서 들어온다.
   */
  private drawDotCutinPortrait(
    g: CanvasRenderingContext2D,
    fighter: Fighter,
    fromLeft: boolean,
    px: number,
  ): void {
    const dot = dotSprites(this.context.assets).portrait(fighter.data.id, fighter.look, CUTIN_PORTRAIT_ART);
    if (!dot) return;
    const k = DOT_K_BATTLE;
    const dw = dot.sw * k;
    const dh = dot.sh * k;
    const left = Math.round((fromLeft ? px : -px) - 260 - dw / 2);
    const top = Math.round(-dh / 2);
    g.save();
    g.imageSmoothingEnabled = false;
    if (!fromLeft) g.scale(-1, 1);
    box(g, left - 18, top - 18, dw + 36, dh + 36, DOT.ink);
    box(g, left - 9, top - 9, dw + 18, dh + 18, fromLeft ? DOT.p1 : DOT.p2);
    g.drawImage(dot.image, dot.sx, dot.sy, dot.sw, dot.sh, left, top, dw, dh);
    g.restore();
  }

  private onTimeUp(): void {
    this.specialFinish = false;
    // 연속기 글자가 '타임업!' 띠와 겹치지 않게 지운다.
    this.combo.clear();
    this.context.audio.playSfx('ann_timeup');
  }

  private onRoundFinished(groundY: number): void {
    const winner = this.match.roundWinner;
    if (winner !== null) {
      const fighter = this.match.fighters[winner];
      this.effects.spawnStars(fighter.x, groundY + fighter.y - fighter.bodyHeight * 0.7, 5);
      this.context.audio.playSfx('roar');
    }
  }

  /** 개발 관찰 패널에서 연출을 끄면 이펙트·컷인도 함께 끈다. */
  private get effectsOn(): boolean {
    return this.spriteStage?.effects ?? true;
  }

  private triggerShake(strength: number): void {
    this.shakeStrength = Math.max(this.shakeStrength, strength);
    this.shakeFrames = SHAKE_FRAMES;
  }

  private shakeOffset(): { x: number; y: number } {
    if (this.shakeFrames <= 0 || !this.context.settings.value.screenShake) return { x: 0, y: 0 };
    const decay = this.shakeFrames / SHAKE_FRAMES;
    const magnitude = this.shakeStrength * decay;
    return {
      x: Math.sin(this.elapsed * 82) * magnitude,
      y: Math.cos(this.elapsed * 71) * magnitude * 0.6,
    };
  }

  render(g: CanvasRenderingContext2D, width: number, height: number): void {
    // 도트 준비 전에는 아무것도 덮어쓰지 않는다 — 캔버스에 남은 도트 VS 화면이 그대로 보인다.
    if (!this.spriteStage) return;
    const stage = getStage(this.context.session.stage);
    const shake = this.shakeOffset();
    const pan = this.spriteStage.cornerPan;

    // 흔들림은 무대·캐릭터·이펙트에만 적용하고 HUD는 고정한다.
    g.save();
    // Fixed from round intro. Move the whole world, including floor and FX, not the HUD.
    const zoom = 1 + (FINISH_ZOOM - 1) * Math.min(1, this.finishFrames / FINISH_ZOOM_FRAMES);
    const dx = shake.x + pan + (1 - zoom) * this.finishX;
    const dy = shake.y + 80 + (1 - zoom) * this.finishY;
    const frame = this.match.phase === 'roundOver'
      ? this.spriteStage.finishCamera(width, height, stage.groundY, dx, dy, zoom) : undefined;
    g.translate(frame?.x ?? dx, frame?.y ?? dy);
    const scale = frame?.zoom ?? zoom;
    g.scale(scale, scale);

    const focusX = (this.match.p1.x + this.match.p2.x) / 2;
    this.spriteStage.renderBackground(g, stage.id, stage.groundY, focusX, width, height);

    if (this.effectsOn) this.decoys.render(g, dotSprites(this.context.assets), stage.groundY, (player) => this.match.fighters[player].look);

    // 잡힌 쪽은 잡은 쪽 뒤에 그린다(입에 물린 것처럼).
    const order = drawOrder(this.match.fighters);
    for (const fighter of order) {
      this.spriteStage.render(g, fighter, stage.groundY);
    }
    // Render the actual final flight sample, with the same atlas, scale and
    // rotation. A spent projectile is not advanced or tested a second time.
    for(const p of this.match.lastFlight) this.renderProjectile(g,p,stage.groundY);
    for (const projectile of this.match.projectiles) {
      this.renderProjectile(g, projectile, stage.groundY);
    }

    // 이펙트는 캐릭터 뒤가 아니라 앞에 그려 타격이 보이게 한다.
    this.effects.render(g);
    if (this.effectsOn) {
      this.dots.render(g);
      this.combo.renderWorld(g);
      this.decoys.renderWords(g, stage.groundY);
    }

    const { net } = this.context;
    if (net && this.match.phase !== 'roundOver') {
      for (const f of this.match.fighters) {
        if (f.state === 'fallen' || (f.player !== net.me && f.isIntangible())) continue;
        const top = stage.groundY + f.y - f.data.displayHeight - 24;
        inDotScale(g, DOT_K_UI, () => drawNameTag(g, f.player, net.nameOf(f.player), f.player === net.me, Math.round(f.x / DOT_K_UI), Math.round(top / DOT_K_UI)));
      }
    }

    if (this.debugBoxes) {
      this.renderDebugBoxes(g, stage.groundY);
    }
    g.restore();

    if (this.flashFrames > 0) {
      g.fillStyle = `rgba(255, 255, 255, ${this.flashFrames * 0.05})`;
      g.fillRect(0, 0, width, height);
    }

    this.renderHud(g, width);
    if (this.effectsOn) this.combo.renderScreen(g, width);
    if (this.effectsOn) this.renderCutin(g, width, height);
    this.renderRoundText(g, width, height);

    if (this.debugBoxes) {
      drawText(g, 'F3: 판정 상자 표시', width / 2, height - 40, {
        font: FONTS.small,
        color: COLORS.textDim,
      });
    }
  }

  // --- HUD ---

  private get callingTimeUp(): boolean {
    const { phase, phaseFrames, timedOut } = this.match;
    return phase === 'roundOver' && timedOut && phaseFrames < TIME_UP_FRAMES;
  }

  private winWords(player: 0 | 1): string {
    return tr('{0} 승리', this.context.net?.nameOf(player) ?? `${player + 1}P`);
  }

  private renderHud(g: CanvasRenderingContext2D, width: number): void {
    const [p1, p2] = this.match.fighters;
    drawPixelHud(g, width, 1080, {
      result: this.match.phase !== 'roundOver' || this.callingTimeUp ? undefined
        : this.koLogoAt >= 0 && this.elapsed - this.koLogoAt < 1.6 ? 'K.O.'
        : this.match.roundWinner === null ? '무승부' : this.winWords(this.match.roundWinner),
      intro: this.match.phase === 'intro',
      p1,
      p2,
      timeLeft: this.match.timeLeftSeconds,
      trail: this.trail,
      versus: this.context.session.mode === 'versus',
      guides: this.context.settings.value.keyGuide ? guideKeys(this.context).map((keys) => ({
        keys, held: (action) => this.context.input.isHeld(keys.player, action),
      })) : [],
      remapped: Object.keys(this.context.input.currentKeyMapping).length > 0,
      difficulty: this.match.difficulty,
      assist: this.match.assistActive,
      sprites: dotSprites(this.context.assets),
    });
  }

  // --- 라운드 연출 ---

  /** 라운드/승부 글자. 도트 판과 글자만 쓴다. */
  private renderRoundText(g: CanvasRenderingContext2D, width: number, height: number): void {
    const { phase, phaseFrames } = this.match;
    if (phase === 'intro') {
      const fight = phaseFrames >= FIGHT_CALL;
      drawPixelCallout(g, width, height, fight ? '파이트!' : tr('라운드 {0}', this.match.roundNumber), fight ? DOT.p1 : DOT.gold);
      return;
    }
    // 키 큰 공룡의 머리를 가리지 않게 조금 높이 띄운다.
    if (this.callingTimeUp) drawPixelCallout(g, width, height, '타임업!', DOT.p2, 70);
    if (phase === 'matchOver') {
      drawPixelCallout(
        g, width, height,
        this.match.matchWinner === null ? '무승부' : this.winWords(this.match.matchWinner),
      );
    }
  }

  // --- 개발용 판정 상자 ---

  private renderDebugBoxes(g: CanvasRenderingContext2D, groundY: number): void {
    for (const fighter of this.match.fighters) {
      drawBox(g, shift(fighter.hurtbox(), groundY), '#4dabf7');
      for (const box of fighter.activeHitboxes()) {
        drawBox(g, shift(box, groundY), '#ff6b6b');
      }
      for (const box of this.match.scriptHitboxes(fighter)) {
        drawBox(g, shift(box, groundY), '#ff6b6b');
      }
    }
    for (const p of this.match.projectiles) {
      const box = { left: p.x - p.spec.w / 2, right: p.x + p.spec.w / 2, top: p.y - p.spec.h / 2, bottom: p.y + p.spec.h / 2 };
      drawBox(g, shift(box, groundY), '#ffa94d');
    }
  }

  /** 투사체: 그림이 있으면 그림, 없으면 색 마름모. 진행 방향으로 뒤집고 속도선 3줄을 붙인다. */
  private renderProjectile(g: CanvasRenderingContext2D, p: Projectile, groundY: number): void {
    const { spec } = p;
    if (spec.hidden) return;
    // 1P와 모양은 같고 색만 다른 골판.
    const sprite = spec.sprite?.includes('stego_plate') && this.match.fighters[p.owner].look === true
      ? spec.sprite.replace('.png', '_p2.png') : spec.sprite;
    const image = sprite ? this.context.assets.image(sprite) : null;
    if (sprite && !image) void this.context.assets.loadImage(sprite);
    if (sprite && !image) return;
    g.save();
    if (spec.fade) g.globalAlpha = Math.max(0, Math.min(1, p.life / 0.25));
    drawShot(g, p, image, groundY);
    g.restore();
  }
}

/**
 * 그리기 순서(뒤 → 앞). 공격 중인 쪽을 항상 앞에 그려 돌진·왕복 중 상대 몸 뒤로 숨지 않게 한다
 * (마스터 판정 2026-10-01). 잡히거나 넘어진 쪽은 상대 뒤.
 */
export function drawOrder(fighters: readonly Fighter[]): Fighter[] {
  const rank = (f: Fighter): number => {
    if (f.state === 'victory') return 3;
    if (f.state === 'held' || f.state === 'fallen') return 0;
    if (f.state === 'attack') return 2;
    return 1;
  };
  return [...fighters].sort((a, b) => rank(a) - rank(b));
}

/** 판정 상자는 지면 기준 y라서 화면 좌표로 옮겨 그린다. */
function shift(box: Rect, groundY: number): Rect {
  return { left: box.left, right: box.right, top: box.top + groundY, bottom: box.bottom + groundY };
}

function drawBox(g: CanvasRenderingContext2D, box: Rect, color: string): void {
  g.strokeStyle = color;
  g.lineWidth = 3;
  g.strokeRect(box.left, box.top, box.right - box.left, box.bottom - box.top);
}

export type { Fighter };
