import { MAX_METER, ROUNDS_TO_WIN, ROUND_INTRO_FRAMES } from '../core/constants';
import { contactCandidate } from '../core/contactCandidate';
import type { GameContext } from '../core/GameContext';
import { getStage } from '../data';
import { Match, SPECIAL_CUTIN_FRAMES, type Projectile } from '../combat/Match';
import type { Fighter } from '../combat/Fighter';
import { EMOTION_COLORS, EMOTION_LABELS, emotionFor } from '../combat/emotion';
import type { Rect } from '../combat/types';
import { EffectSystem } from '../rendering/effects';
import { renderFighter, setOverlayLoader } from '../rendering/FighterRenderer';
import { renderStage, setStageLoader } from '../rendering/stageRenderer';
import type { CharacterAssets } from '../rendering/CharacterAssets';
import { SPECIES_VOICE, bgmForStage, sfxIdForEvent } from '../audio/tracks';
import { BaseScene } from './BaseScene';
import { ResultScene } from './ResultScene';
import { drawText, fillRoundRect } from '../ui/draw';
import { COLORS, FONTS } from '../ui/theme';
import type { PixelPilot } from '../rendering/pixel/PixelPilot';
import { DOT_PILOT_BUILD } from '../rendering/pixel/pilotFlag';
import type { SpriteStage } from '../rendering/pixel/SpriteStage';
import { drawPixelCallout, drawPixelHud } from '../rendering/pixel/PixelHud';
import { dotSprites } from '../rendering/pixel/DotSprites';
import { ImpactDots } from '../rendering/pixel/ImpactDots';
import { DOT, DOT_K_BATTLE } from '../rendering/pixel/PixelStyle';

/** 컷인 초상 자르기 크기(아트 px). 배율 4로 그려 화면 416px. */
const CUTIN_PORTRAIT_ART = 104;

const HUD_BAR_W = 700;
const HUD_BAR_H = 42;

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
const ROUND_INTRO_TOTAL = ROUND_INTRO_FRAMES;
const LOGO_ROUND = 'assets/ui/logo_round.png';
const LOGO_FIGHT = 'assets/ui/logo_fight.png';
const LOGO_KO = 'assets/ui/logo_ko.png';

/** 계획서 16절 프롬프트 6: 대전 화면. 전투 규칙은 Match, 보이는 모양은 FighterRenderer·EffectSystem이 맡는다. */
export class BattleScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'BattleScene';
  readonly pausable = true;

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
  private announcedFight = 0;
  private finishX = 960;
  private finishY = 600;
  private pixelPilot: PixelPilot | null = null;
  private spriteStage: SpriteStage | null = null;
  private readonly trail = [1, 1];
  /** 도트 재생기 화면인가(빌드 상수/개발 쿼리). 준비 전 프레임에 옛 렌더러가 새지 않게 한다. */
  private dotView = false;
  private disposed = false;

  constructor(private readonly characterAssets: [CharacterAssets, CharacterAssets] | null = null) {
    super();
  }

  enter(context: GameContext): void {
    super.enter(context);
    this.disposed = false;
    if (import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).get('pixelPilot') === '1') {
      void import('../rendering/pixel/PixelPilot').then(({ PixelPilot }) => {
        if (!this.disposed) this.pixelPilot = new PixelPilot(context.assets);
      });
    }
    // 12종 도트 재생기. 파일럿 빌드에서는 기본, 개발 서버에서는 ?pixelStage=1.
    // 두 상수 모두 빌드 시 값으로 인라인되므로, 공개 베타 빌드에서는 이 분기와
    // SpriteStage 청크가 통째로 빠진다(조건을 함수 호출로 감싸면 청크가 남는다).
    const dotView = DOT_PILOT_BUILD ||
      (import.meta.env.DEV && typeof location !== 'undefined' &&
        new URLSearchParams(location.search).get('pixelStage') === '1');
    this.dotView = dotView;
    if (dotView) {
      void import('../rendering/pixel/SpriteStage').then(async ({ SpriteStage }) => {
        if (this.disposed) return;
        const stage = new SpriteStage(context.assets);
        try { await stage.prime(this.match); }
        catch (error) { stage.dispose(); throw error; }
        if (this.disposed) stage.dispose();
        else this.spriteStage = stage;
      }).catch(async () => {
        const { VsScene } = await import('./VsScene');
        if (!this.disposed) context.setScene(new VsScene());
      });
    }
    const { session, settings } = context;
    this.elapsed = 0;
    this.effects.clear();
    this.dots.clear();
    this.shakeFrames = 0;
    this.flashFrames = 0;
    this.prevPhase = '';
    this.finishFrames = 0;
    // 다시 하기를 눌러 새 경기를 시작할 때도 저장된 난이도·도움 설정을 그대로 다시 읽는다.
    const options = { difficulty: settings.difficulty, assist: settings.assist, specialCutin: true, partContacts: contactCandidate(), impactTiming: true, duel: dotView };
    this.match = this.characterAssets
      ? new Match(session.mode, session.characters, this.characterAssets, options)
      : new Match(session.mode, session.characters, undefined, options);
    // 경기장별 배경음(아티스트 사운드 팩 v1).
    context.audio.playBgm(bgmForStage(session.stage));
    this.cuePrev = [];
    setOverlayLoader(context.assets);
    setStageLoader(context.assets);
    if (!dotView) void context.assets.loadImages([LOGO_ROUND, LOGO_FIGHT, LOGO_KO]);
    this.koFrames = 0;
    this.koLogoAt = -1;
    this.announcedRound = 0;
    this.announcedFight = 0;
  }

  exit(): void {
    this.disposed = true;
    this.pixelPilot?.dispose();
    this.pixelPilot = null;
    this.spriteStage?.dispose();
    this.spriteStage = null;
    this.context.audio.stopBgm();
  }

  protected tick(dt: number): void {
    // 도트 재생기가 붙기 전 몇 프레임은 옛 벡터 화면이 그려진다(정종길 11/27 "순간순간 예전 화면").
    if (this.dotView && !this.spriteStage) return;
    const input = this.context.input;
    const settings = this.context.settings.value;
    const stage = getStage(this.context.session.stage);
    this.elapsed += dt;

    if (input.consumeDebugToggle()) this.debugBoxes = !this.debugBoxes;
    if ((this.pixelPilot && !this.pixelPilot.effects) || (this.spriteStage && !this.spriteStage.effects)) {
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
        return;
      }
    }

    const pixelFrozen = this.match.fighters.map(f => f.hitstopFrames > 0 || this.match.cutinFrames > 0);
    if(this.spriteStage) this.match.beforeCollision=m=>this.spriteStage?.sampleMotion(m);
    this.match.step(input, dt);
    this.match.fighters.forEach((fighter, i) => {
      const hp = fighter.health / fighter.maxHealth;
      const hold = fighter.hitstopFrames > 0 || fighter.state === 'held';
      this.trail[i] = Math.max(hp, this.trail[i] - (hold ? 0 : 0.006));
    });
    this.pixelPilot?.step(this.match, pixelFrozen);
    this.spriteStage?.step(this.match, pixelFrozen);
    // 개발 서버 전용: ?devko=1이면 2P 체력을 1로(KO 연출 확인용). 배포 빌드에는 들어가지 않는다.
    if (import.meta.env.DEV && typeof location !== 'undefined' && location.search.includes('devko=1') && this.match.phase === 'fight') {
      this.match.p2.health = Math.min(this.match.p2.health, 1);
    }
    // 파일럿 빌드: 캡처 스크립트가 '싸움 시작' 시점을 알 수 있게 상태만 노출한다.
    if (DOT_PILOT_BUILD && typeof window !== 'undefined') {
      (window as unknown as { __dotPhase?: string }).__dotPhase = this.match.phase;
      (window as unknown as { __dotHealth?: number[] }).__dotHealth =
        this.match.fighters.map((fighter) => fighter.health);
    }
    // 파일럿 빌드 캡처용: ?koShot=1이면 KO 연출·결과 화면까지 한 번에 찍을 수 있게 2P 체력을 1로.
    // 공개 베타 빌드에서는 DOT_PILOT_BUILD가 false로 인라인되어 이 분기가 사라진다.
    if (DOT_PILOT_BUILD && typeof location !== 'undefined' && location.search.includes('koShot=1') && this.match.phase === 'fight') {
      this.match.p2.health = Math.min(this.match.p2.health, 1);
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
    this.consumeMatchEvents(stage.groundY, settings.screenShake, settings.vibration);
    if (effectsOn(this.pixelPilot, this.spriteStage)) this.spawnLandingDust(stage.groundY);
    this.effects.update(dt);
    if (this.shakeFrames > 0) this.shakeFrames -= 1;
    if (this.flashFrames > 0) this.flashFrames -= 1;

    // 라운드 시작 소리(준비 → 라운드 → 시작).
    // 라운드 시작: 휘슬 + 아나운서 'ROUND 1' → 'FIGHT!'.
    if (this.match.phase === 'intro') {
      const n = this.match.roundNumber;
      if (this.announcedRound !== n && this.match.phaseFrames >= 4) {
        this.announcedRound = n;
        this.context.audio.playSfx('countdown');
        this.context.audio.playSfx('ann_round1');
      }
      if (this.announcedFight !== n && this.match.phaseFrames >= 55) {
        this.announcedFight = n;
        this.context.audio.playSfx('ann_fight');
      }
    }
    if (this.match.phase === 'roundOver' && this.prevPhase === 'fight' && effectsOn(this.pixelPilot, this.spriteStage)) {
      this.onRoundFinished(stage.groundY);
    }
    if (this.match.phase === 'matchOver') {
      this.context.audio.playBgm('victory');
      this.context.setScene(new ResultScene(this.match.matchWinner, this.characterAssets));
      return;
    }
    this.playFighterCues();
    this.prevPhase = this.match.phase;
  }

  /** Match가 남긴 연출 이벤트를 먼지·별·충격파·소리·진동으로 바꾼다(피해와 무관). */
  private consumeMatchEvents(groundY: number, screenShake: boolean, vibration: boolean): void {
    if ((this.pixelPilot && !this.pixelPilot.effects) || (this.spriteStage && !this.spriteStage.effects)) {
      this.match.consumeEvents();
      this.dots.clear();
      this.effects.clear();
      this.shakeFrames = this.flashFrames = this.finishFrames = this.koFrames = 0;
      return;
    }
    for (const event of this.match.consumeEvents()) {
      const y = groundY + event.y;
      if (event.type === 'fx') {
        if (event.grip === 'catch') this.dots.add(event, groundY, this.spriteStage?.contact(event.player));
        const strength = event.strength ?? 1;
        if (event.fx === 'shake') {
          if (screenShake) this.triggerShake(SHAKE_HEAVY * strength);
        } else if (event.fx === 'dust') {
          this.effects.spawnDust(event.x, y, Math.round(6 * strength), strength);
        } else if (event.fx === 'shockwave') {
          this.effects.spawnShockwave(event.x, y, event.direction);
        } else if (event.fx === 'splash') {
          this.effects.spawnDust(event.x, y, Math.round(8 * strength), strength * 1.2);
        } else if (event.fx === 'slash') {
          this.effects.spawnSlash(event.x, y, event.direction === 1 ? 0.9 : Math.PI - 0.9, 110 * strength);
        } else if (event.fx === 'feathers') {
          this.effects.spawnFeathers(event.x, y, Math.round(6 * strength));
        } else if (event.fx === 'flash') {
          this.flashFrames = Math.max(this.flashFrames, Math.round(3 * strength));
        }
        continue;
      }
      if (event.type === 'stun') {
        this.effects.spawnStars(event.x, y, 3);
        continue;
      }
      if (event.type === 'ko') {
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

      const point = this.spriteStage?.contact(event.player);
      if (this.dotView) this.dots.add(event, groundY, point);
      else this.effects.spawnHit(point?.x ?? event.x, point ? groundY + point.y : y, {
        kind: event.kind,
        guarded: event.type === 'guard',
        direction: event.direction,
        attackerId: event.attackerId,
      });
      const sfx = sfxIdForEvent(event);
      const blocked = event.type === 'guard';
      const gain = !this.dotView ? 0.25 : blocked ? 0.22 : event.kind === 'light' ? 0.3 : 0.46;
      this.context.audio.playSfx(sfx === 'light' ? 'light_review' : sfx, gain);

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
    if (this.spriteStage) {
      // 도트 빌드: 컷인 초상도 같은 도트 시트에서 머리를 잘라 그린다(예전 3D 초상 금지).
      // 띠는 기울어져 있지만 초상만은 회전을 되돌려 축에 맞춘다 — 돌리면 픽셀 격자가 깨진다.
      g.save();
      g.rotate(-tilt);
      this.drawDotCutinPortrait(g, fighter, fromLeft, px);
      g.restore();
    } else {
      const portrait = fighter.assets.portrait;
      const size = 420;
      if (portrait) {
        g.save();
        if (!fromLeft) g.scale(-1, 1);
        g.drawImage(portrait, (fromLeft ? px : -px) - size / 2 - 260, -size / 2, size, size);
        g.restore();
      }
    }
    g.rotate(fromLeft ? 0.08 : -0.08);
    drawText(g, fighter.attack?.move.name ?? '', px + (fromLeft ? 220 : -220), 0, {
      font: FONTS.heading,
      color: '#ffffff',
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
    const dot = dotSprites(this.context.assets).portrait(fighter.data.id, fighter.useAlternatePalette, CUTIN_PORTRAIT_ART);
    if (!dot) return;
    const k = DOT_K_BATTLE;
    const dw = dot.sw * k;
    const dh = dot.sh * k;
    const left = Math.round((fromLeft ? px : -px) - 260 - dw / 2);
    const top = Math.round(-dh / 2);
    g.save();
    g.imageSmoothingEnabled = false;
    if (!fromLeft) g.scale(-1, 1);
    fillRoundRect(g, left - 18, top - 18, dw + 36, dh + 36, 18, DOT.ink);
    fillRoundRect(g, left - 9, top - 9, dw + 18, dh + 18, 12, DOT.panel);
    g.drawImage(dot.image, dot.sx, dot.sy, dot.sw, dot.sh, left, top, dw, dh);
    g.restore();
  }

  private onRoundFinished(groundY: number): void {
    const winner = this.match.roundWinner;
    if (winner !== null) {
      const fighter = this.match.fighters[winner];
      this.effects.spawnStars(fighter.x, groundY + fighter.y - fighter.bodyHeight * 0.7, 5);
      this.context.audio.playSfx('roar');
    }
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
    if (this.dotView && !this.spriteStage) return;
    const stage = getStage(this.context.session.stage);
    const shake = this.shakeOffset();
    const pan = this.spriteStage?.cornerPan ?? 0;

    // 흔들림은 무대·캐릭터·이펙트에만 적용하고 HUD는 고정한다.
    g.save();
    // Fixed from round intro. Move the whole world, including floor and FX, not the HUD.
    const zoom = 1 + (FINISH_ZOOM - 1) * Math.min(1, this.finishFrames / FINISH_ZOOM_FRAMES);
    const dx = shake.x + pan + (1 - zoom) * this.finishX;
    const dy = shake.y + (this.spriteStage ? 80 : 0) + (1 - zoom) * this.finishY;
    const frame = this.match.phase === 'roundOver'
      ? this.spriteStage?.finishCamera(width, height, stage.groundY, dx, dy, zoom) : undefined;
    g.translate(frame?.x ?? dx, frame?.y ?? dy);
    const scale = frame?.zoom ?? zoom;
    g.scale(scale, scale);

    const focusX = (this.match.p1.x + this.match.p2.x) / 2;
    // 도트 배경 3레이어가 준비된 무대는 정수배·타일로 그리고, 없으면 기존 배경을 쓴다.
    // 빌드 상수를 식에 넣어 공개 베타 번들에서는 이 경로가 통째로 사라지게 한다
    // (파일럿 빌드에서 빠지면 캐릭터만 도트, 배경만 그림체가 되어 섞인다).
    const dotBackground = DOT_PILOT_BUILD || import.meta.env.DEV;
    const pixelBackground = dotBackground &&
      !!this.spriteStage?.renderBackground(g, stage.id, stage.groundY, focusX, width, height);
    if (!pixelBackground && !this.dotView) renderStage(g, stage, width, height, this.elapsed, focusX);

    // 잡힌 쪽은 잡은 쪽 뒤에 그린다(입에 물린 것처럼).
    const order = drawOrder(this.match.fighters);
    for (const fighter of order) {
      if (!this.spriteStage?.render(g, fighter, stage.groundY) && !this.dotView && !this.pixelPilot?.render(g, fighter, stage.groundY)) {
        renderFighter(g, fighter, stage.groundY, this.elapsed, effectsOn(this.pixelPilot, this.spriteStage));
      }
    }
    // Render the actual final flight sample, with the same atlas, scale and
    // rotation. A spent projectile is not advanced or tested a second time.
    if(this.spriteStage) for(const p of this.match.lastFlight) this.renderProjectile(g,p,stage.groundY);
    for (const projectile of this.match.projectiles) {
      this.renderProjectile(g, projectile, stage.groundY);
    }

    // 이펙트는 캐릭터 뒤가 아니라 앞에 그려 타격이 보이게 한다.
    this.effects.render(g);
    if (effectsOn(this.pixelPilot, this.spriteStage)) this.dots.render(g);

    if (this.debugBoxes) {
      this.renderDebugBoxes(g, stage.groundY);
    }
    g.restore();

    if (this.flashFrames > 0) {
      g.fillStyle = `rgba(255, 255, 255, ${this.flashFrames * 0.05})`;
      g.fillRect(0, 0, width, height);
    }

    this.renderHud(g, width);
    if (effectsOn(this.pixelPilot, this.spriteStage)) this.renderCutin(g, width, height);
    this.renderRoundText(g, width, height);

    if (this.debugBoxes) {
      drawText(g, 'F3: 판정 상자 표시', width / 2, height - 40, {
        font: FONTS.small,
        color: COLORS.textDim,
      });
    }
  }

  // --- HUD ---

  private renderHud(g: CanvasRenderingContext2D, width: number): void {
    const [p1, p2] = this.match.fighters;
    // 도트 재생기가 켜진 화면은 HUD도 같은 격자·같은 팔레트로 그린다(벡터 HUD가 한 화면도 남지 않게).
    if (this.spriteStage) {
      drawPixelHud(g, width, 1080, {
        result: this.match.phase !== 'roundOver' ? undefined
          : this.koLogoAt >= 0 && this.elapsed - this.koLogoAt < 1.6 ? 'K.O.'
          : this.match.roundWinner === null ? '무승부' : `${this.match.roundWinner + 1}P 승리`,
        intro: this.match.phase === 'intro',
        p1,
        p2,
        timeLeft: this.match.timeLeftSeconds,
        trail: this.trail,
        versus: this.context.session.mode === 'versus',
        remapped: Object.keys(this.context.input.currentKeyMapping).length > 0,
        difficulty: this.match.difficulty,
        assist: this.match.assistActive,
        sprites: dotSprites(this.context.assets),
      });
      return;
    }

    // 도움 설정으로 최대 체력이 달라질 수 있어 data.baseHealth가 아니라 maxHealth로 나눈다.
    renderBar(g, 60, 60, HUD_BAR_W, HUD_BAR_H, p1.health / p1.maxHealth, COLORS.health, false);
    renderBar(
      g,
      width - 60 - HUD_BAR_W,
      60,
      HUD_BAR_W,
      HUD_BAR_H,
      p2.health / p2.maxHealth,
      COLORS.health,
      true,
    );

    drawText(g, `${this.match.timeLeftSeconds}`, width / 2, 84, {
      font: FONTS.heading,
      color: COLORS.text,
    });

    this.renderRoundPips(g, 60, 118, false, p1.roundWins);
    this.renderRoundPips(g, width - 60, 118, true, p2.roundWins);

    // 이름: 양쪽 체력바 바로 아래, 라운드 점 옆 같은 높이(1P 왼쪽 정렬, 2P 오른쪽 정렬).
    drawText(g, p1.data.name, 60 + 90, 120, { font: FONTS.small, color: '#ffffff', align: 'left' });
    drawText(g, p2.data.name, width - 60 - 90, 120, { font: FONTS.small, color: '#ffffff', align: 'right' });

    this.renderMeter(g, 60, 160, p1.meter, p1.specialFlashFrames > 0, false);
    this.renderMeter(g, width - 60 - 480, 160, p2.meter, p2.specialFlashFrames > 0, true);

    drawText(g, '1P', 60, 256, { font: FONTS.small, color: COLORS.p1, align: 'left' });
    drawText(g, '2P', width - 60, 256, { font: FONTS.small, color: COLORS.p2, align: 'right' });

    // 감정 3단계: 남은 체력 비율로 활기·보통·지침을 보여 준다(연출 전용).
    this.renderEmotion(g, p1, 200, 256, false);
    this.renderEmotion(g, p2, width - 200, 256, true);

    this.renderSettingsChip(g, width);
  }

  /** 감정 3단계 아이콘. 색과 표정만 바뀌고 전투 수치에는 영향이 없다. */
  private renderEmotion(
    g: CanvasRenderingContext2D,
    fighter: Fighter,
    x: number,
    y: number,
    right: boolean,
  ): void {
    const emotion = emotionFor(fighter.health / fighter.maxHealth);
    const color = EMOTION_COLORS[emotion];

    g.beginPath();
    g.arc(x, y, 22, 0, Math.PI * 2);
    g.fillStyle = 'rgba(8, 12, 16, 0.72)';
    g.fill();
    g.strokeStyle = color;
    g.lineWidth = 3;
    g.stroke();

    // 눈 두 개.
    g.fillStyle = color;
    g.beginPath();
    g.arc(x - 7, y - 5, 2.6, 0, Math.PI * 2);
    g.arc(x + 7, y - 5, 2.6, 0, Math.PI * 2);
    g.fill();

    // 입 모양: 활기=웃음, 보통=일자, 지침=처짐.
    g.strokeStyle = color;
    g.lineWidth = 2.6;
    g.beginPath();
    if (emotion === 'energetic') {
      g.arc(x, y + 3, 8, 0.15 * Math.PI, 0.85 * Math.PI);
    } else if (emotion === 'tired') {
      g.arc(x, y + 13, 8, 1.15 * Math.PI, 1.85 * Math.PI);
    } else {
      g.moveTo(x - 8, y + 7);
      g.lineTo(x + 8, y + 7);
    }
    g.stroke();

    drawText(g, EMOTION_LABELS[emotion], right ? x - 34 : x + 34, y, {
      font: FONTS.tiny,
      color,
      align: right ? 'right' : 'left',
    });
  }

  /**
   * 1인 대전에서만 현재 난이도·도움 설정을 알려 준다.
   * 체력바·게이지·캐릭터와 섞이지 않게 중앙 빈칸의 별도 판으로 그린다(C3).
   */
  private renderSettingsChip(g: CanvasRenderingContext2D, width: number): void {
    if (this.context.session.mode !== 'cpu') return;

    const label = `난이도 ${this.match.difficulty === 'easy' ? '쉬움' : '보통'}${
      this.match.assistActive ? ' · 도움 설정 켜짐' : ''
    }`;
    const chipW = 380;
    const chipH = 44;
    const x = width / 2 - chipW / 2;
    const y = 158;
    fillRoundRect(g, x, y, chipW, chipH, 22, 'rgba(8, 12, 16, 0.72)', COLORS.panelBorder, 2);
    drawText(g, label, width / 2, y + chipH / 2, {
      font: FONTS.tiny,
      color: this.match.assistActive ? COLORS.accent : COLORS.textDim,
    });
  }

  private renderRoundPips(
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    right: boolean,
    wins: number,
  ): void {
    for (let i = 0; i < ROUNDS_TO_WIN; i++) {
      const cx = right ? x - i * 34 : x + i * 34;
      g.beginPath();
      g.arc(cx, y, 12, 0, Math.PI * 2);
      g.fillStyle = i < wins ? COLORS.accent : COLORS.healthBack;
      g.fill();
    }
  }

  private renderMeter(
    g: CanvasRenderingContext2D,
    x: number,
    y: number,
    meter: number,
    flash: boolean,
    right: boolean,
  ): void {
    const full = meter >= MAX_METER;
    const color = flash && !full ? '#ffffff' : full ? COLORS.accent : COLORS.meter;
    renderBar(g, x, y, 480, 18, meter / MAX_METER, color, right);
    if (full) {
      drawText(g, '특수기 준비', right ? x + 480 - 90 : x + 90, y + 44, {
        font: FONTS.small,
        color: COLORS.accent,
      });
    }
  }

  // --- 라운드 연출 ---

  private renderRoundText(g: CanvasRenderingContext2D, width: number, height: number): void {
    const { phase, phaseFrames } = this.match;
    if (this.spriteStage) {
      this.renderRoundTextPixel(g, width, height, phase, phaseFrames);
      return;
    }

    if (phase === 'intro') {
      // ROUND N(0~54틱) → FIGHT!(55틱~). 아티스트 로고가 있으면 로고, 없으면 글자.
      const fight = phaseFrames >= 55;
      const local = fight ? phaseFrames - 55 : phaseFrames;
      const pop = local < 8 ? 1.6 - (local / 8) * 0.6 : 1 + Math.sin(local * 0.25) * 0.02;
      const alpha = fight ? Math.min(1, (ROUND_INTRO_TOTAL - phaseFrames) / 8 + 0.2) : 1;
      const logo = this.context.assets.image(fight ? LOGO_FIGHT : LOGO_ROUND);
      g.save();
      g.globalAlpha = Math.max(0, Math.min(1, alpha));
      g.translate(width / 2, height / 2 - 120);
      g.scale(pop, pop);
      if (logo) {
        const w = fight ? 760 : 820;
        const h = (logo.height / logo.width) * w;
        if (fight || this.match.roundNumber === 1) {
          g.drawImage(logo, -w / 2, -h / 2, w, h);
        } else {
          // 2라운드부터: 로고의 'ROUND' 부분(왼쪽 79%)만 쓰고 숫자는 같은 느낌(흰 글자·주황 테두리)으로 그린다.
          const cut = 0.79;
          g.drawImage(logo, 0, 0, logo.width * cut, logo.height, -w / 2, -h / 2, w * cut, h);
          g.font = `bold ${Math.round(h * 0.72)}px "Noto Sans KR", system-ui, sans-serif`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.lineJoin = 'round';
          g.lineWidth = h * 0.12;
          g.strokeStyle = '#e8781c';
          const nx = -w / 2 + w * (cut + 0.1);
          g.strokeText(`${this.match.roundNumber}`, nx, h * 0.04);
          g.fillStyle = '#fffaf0';
          g.fillText(`${this.match.roundNumber}`, nx, h * 0.04);
        }
      } else {
        drawText(g, fight ? '시작!' : `라운드 ${this.match.roundNumber}`, 0, 0, { font: FONTS.title, color: COLORS.accent });
      }
      g.restore();
      return;
    }

    if (this.koLogoAt >= 0 && this.elapsed - this.koLogoAt < 1.6) {
      // K.O. 로고: 쾅 커졌다가 흔들리며 자리 잡는다.
      const t = this.elapsed - this.koLogoAt;
      const logo = this.context.assets.image(LOGO_KO);
      const pop = t < 0.12 ? 2.2 - (t / 0.12) * 1.2 : 1 + Math.sin(t * 30) * Math.max(0, 0.06 - t * 0.05);
      g.save();
      g.globalAlpha = Math.min(1, (1.6 - t) / 0.3);
      g.translate(width / 2, height / 2 - 80);
      g.scale(pop, pop);
      if (logo) {
        const w = 640;
        g.drawImage(logo, -w / 2, -((logo.height / logo.width) * w) / 2, w, (logo.height / logo.width) * w);
      } else {
        drawText(g, 'K.O.', 0, 0, { font: FONTS.title, color: '#ff4d3d' });
      }
      g.restore();
      return;
    }

    if (phase === 'roundOver') {
      const label =
        this.match.roundWinner === null ? '무승부' : `${this.match.roundWinner + 1}P 라운드 승리`;
      drawText(g, label, width / 2, height / 2 - 140, { font: FONTS.heading, color: COLORS.text });
      return;
    }

    if (phase === 'matchOver') {
      const label = this.match.matchWinner === null ? '무승부' : `${this.match.matchWinner + 1}P 승리`;
      drawText(g, label, width / 2, height / 2 - 140, { font: FONTS.heading, color: COLORS.text });
    }
  }

  /** 도트 화면의 라운드/승부 글자. 로고 이미지·회전·확대 대신 도트 판과 글자만 쓴다. */
  private renderRoundTextPixel(
    g: CanvasRenderingContext2D,
    width: number,
    height: number,
    phase: string,
    phaseFrames: number,
  ): void {
    if (phase === 'intro') {
      const fight = phaseFrames >= 55;
      drawPixelCallout(g, width, height, fight ? '시작!' : `라운드 ${this.match.roundNumber}`, '', fight ? DOT.p1 : DOT.gold);
      return;
    }
    if (phase === 'matchOver') {
      drawPixelCallout(
        g, width, height,
        this.match.matchWinner === null ? '무승부' : `${this.match.matchWinner + 1}P 승리`,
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
    // The whole-body slam already paints the club. The legacy arc uses the
    // unshifted root and its loading placeholder covers the striking pose.
    if (this.spriteStage && spec.harmless && spec.sprite === 'assets/effects/anky_club_arc.png') return;
    const image = spec.sprite ? this.context.assets.image(spec.sprite) : null;
    if (spec.sprite && !image) void this.context.assets.loadImage(spec.sprite);
    g.save();
    g.translate(p.x, groundY + p.y);
    const grow = 1 + (spec.grow ?? 0) * p.age;
    if (spec.fade) g.globalAlpha = Math.max(0, Math.min(1, p.life / 0.25));
    g.scale(grow, grow);
    // 속도선(회전 전, 진행 반대쪽).
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 5;
    g.lineCap = 'round';
    for (let i = -1; i <= 1 && !spec.noTrail && !image; i++) {
      g.beginPath();
      g.moveTo(-p.facing * spec.w * 0.55, i * spec.h * 0.22);
      g.lineTo(-p.facing * spec.w * (0.95 + Math.abs(i) * -0.15), i * spec.h * 0.22);
      g.stroke();
    }
    if (p.facing === -1) g.scale(-1, 1);
    g.rotate(p.facing === -1 ? -p.rotation : p.rotation);
    if (image) {
      const scale = Math.max(spec.w / image.width, spec.h / image.height);
      const w = image.width * scale;
      const h = image.height * scale;
      g.drawImage(image, -w / 2, -h / 2, w, h);
    } else {
      g.fillStyle = spec.color ?? '#ffffff';
      g.beginPath();
      g.moveTo(spec.w / 2, 0);
      g.lineTo(0, -spec.h / 2);
      g.lineTo(-spec.w / 2, 0);
      g.lineTo(0, spec.h / 2);
      g.closePath();
      g.fill();
    }
    g.restore();
  }
}

/**
 * 그리기 순서(뒤 → 앞). 공격 중인 쪽을 항상 앞에 그려 돌진·왕복 중 상대 몸 뒤로 숨지 않게 한다
 * (마스터 판정 2026-10-01). 잡힌 쪽은 잡은 쪽 뒤.
 */
export function drawOrder(fighters: readonly Fighter[]): Fighter[] {
  const rank = (f: Fighter): number => {
    if (f.state === 'victory') return 3;
    if (f.state === 'held') return 0;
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

function renderBar(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  color: string,
  mirrored: boolean,
): void {
  const clamped = Math.min(1, Math.max(0, ratio));
  fillRoundRect(g, x, y, w, h, h / 2, COLORS.healthBack, null);
  const fillW = w * clamped;
  if (fillW > 0) {
    fillRoundRect(g, mirrored ? x + w - fillW : x, y, fillW, h, h / 2, color, null);
  }
}

export type { Fighter };

/** 도트 비교판이 연출을 끄면 이펙트·컷인도 함께 끈다. 비교판이 없으면 배포와 같은 동작. */
function effectsOn(pilot: PixelPilot | null, stage: SpriteStage | null): boolean {
  if (stage) return stage.effects;
  if (pilot) return pilot.effects;
  return true;
}
