import { deviceLanguage, setLanguage } from '../i18n';
import { DESIGN_HEIGHT, DESIGN_WIDTH, FIXED_DT, MAX_FRAME_DELTA } from './constants';
import { createSession } from './session';
import { createSettings, type SettingsStore } from './settings';
import { AudioManager } from '../audio/AudioManager';
import { SoundDeck } from '../audio/WebSound';
import { AUDIO_FILES } from 'virtual:asset-version';
import { InputManager } from '../input/InputManager';
import { OnlineScene } from '../scenes/OnlineScene';
import { FIGHT_BUTTONS, MENU_BUTTONS, TouchPad } from '../input/TouchPad';
import { AssetLoader } from '../rendering/AssetLoader';
import type { SkinNews } from './progress';
import { SceneManager } from '../scenes/SceneManager';
import { ModeScene } from '../scenes/ModeScene';
import { TitleScene } from '../scenes/TitleScene';
import { PauseMenu } from '../ui/pauseMenu';
import { ArcadeSelectScene } from '../scenes/ArcadeSelectScene';
import { CharacterSelectScene } from '../scenes/CharacterSelectScene';
import { guideKeys } from '../scenes/guideKeys';
import { drawNetWait } from '../rendering/pixel/OnlineScreen';
import { STAGE_THUMBS, drawPauseScreen, drawSkinNews } from '../rendering/pixel/PixelScreens';
import { warmBoards } from '../rendering/pixel/PixelStyle';
import { dotSprites } from '../rendering/pixel/DotSprites';
import { CHARACTERS } from '../data';
import { drawMovesScreen } from '../rendering/pixel/MovesScreen';
import { PAUSE_ITEMS } from '../ui/pauseMenu';

/**
 * 게임 루프를 소유한다. 시뮬레이션은 FIXED_DT(60Hz)로 고정하고
 * 렌더링은 매 프레임 수행한다(계획서 14절).
 * 일시정지는 전투 상태와 별도의 상위 플래그로 관리한다(계획서 15절).
 */
/** 일시정지 이유 문구(도트 오버레이용). */
function pauseReasonText(reason: string | null): string {
  if (reason === 'gamepad-disconnected') return '게임패드 연결이 끊어졌습니다';
  if (reason === 'focus-lost') return '창이 활성 상태가 아닙니다';
  return '';
}

export class Game {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly input: InputManager;
  private readonly assets: AssetLoader;
  private readonly audio: AudioManager;
  private readonly settings: SettingsStore;
  private readonly scenes: SceneManager;
  private readonly pauseMenu = new PauseMenu();
  private readonly touchPad: TouchPad;
  private running = false;
  private accumulator = 0;
  private lastTime = 0;
  /** 두 기기로 할 때 상대를 기다리기 시작한 때. */
  private waitingSince: number | null = null;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D 렌더링 컨텍스트를 만들 수 없습니다.');
    }
    this.ctx = ctx;
    canvas.width = DESIGN_WIDTH;
    canvas.height = DESIGN_HEIGHT;

    // 저장된 설정이 없거나 저장소를 못 쓰면 기본값으로 시작한다.
    // 키 재지정을 InputManager 생성 시점에 반영해야 첫 화면부터 적용된다.
    this.settings = createSettings();
    setLanguage(this.settings.value.language ?? deviceLanguage());
    this.input = new InputManager(window, this.settings.value.keyMapping);
    this.assets = new AssetLoader();
    const deck = SoundDeck.create();
    this.audio = new AudioManager(this.assets.resolve(''), deck ? (src) => deck.sound(src) : undefined, new Set(AUDIO_FILES));
    this.audio.setVolume(this.settings.value.sfxVolume, this.settings.value.musicVolume);
    // 그림을 먼저 받고 소리는 그다음에 받는다. 소리가 앞서면 공룡 사진이 늦게 뜬다.
    this.audio.preload(true);
    this.installAudioUnlock(deck);
    this.scenes = new SceneManager(this.input, createSession(), this.assets, this.settings, this.audio);
    this.touchPad = new TouchPad(this.input, canvas);
    this.scenes.change(new TitleScene());
    // 창을 닫으면 상대에게 바로 알린다.
    window.addEventListener('pagehide', () => this.scenes.context.net?.leave());
    void this.warmUp();
  }

  /** 시작 화면이 떠 있는 동안 다음 화면들의 그림을 미리 받는다. */
  private async warmUp(): Promise<void> {
    const art = Promise.all([
      warmBoards(this.assets),
      this.assets.loadImage(STAGE_THUMBS),
      dotSprites(this.assets).warm(CHARACTERS.map((character) => character.id)),
    ]);
    // 회선이 아주 느려도 소리가 끝없이 밀리지 않게 한다.
    await Promise.race([art, new Promise((resolve) => setTimeout(resolve, 8000))]).catch(() => undefined);
    this.audio.startLoading();
    this.audio.warmSfx();
  }

  /**
   * 계획서 2절: 소리는 사용자의 클릭·키 입력 뒤에만 시작할 수 있다.
   * 첫 입력에서 자동으로 잠금을 풀고, 그래도 막히면 화면이 "소리 켜기" 버튼을 보여 준다.
   */
  private installAudioUnlock(deck: SoundDeck | null): void {
    if (deck) {
      // 전화가 오거나 화면을 잠갔다 켜면 소리가 다시 멈추므로, 누를 때마다 깨어 있는지 본다.
      for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown']) window.addEventListener(type, () => deck.wake(), true);
      document.addEventListener('visibilitychange', () => (document.hidden ? deck.sleep() : deck.wake()));
    }
    const unlock = (): void => this.audio.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    // 손가락은 떼는 순간에야 '사용자가 눌렀다'로 쳐 준다.
    window.addEventListener('pointerup', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    requestAnimationFrame(this.frame);
  }

  stop(): void {
    this.running = false;
  }

  private readonly frame = (now: number): void => {
    if (!this.running) return;

    const elapsed = Math.min((now - this.lastTime) / 1000, MAX_FRAME_DELTA);
    this.lastTime = now;

    this.accumulator += elapsed;
    while (this.accumulator >= FIXED_DT) {
      // 상대 버튼이 아직이면 밀린 시간을 쌓지 않고 다음 프레임에 이어 한다.
      if (!this.step(FIXED_DT)) { this.accumulator = FIXED_DT; break; }
      this.accumulator -= FIXED_DT;
    }

    this.syncTouchPad();
    this.scenes.render(this.ctx, DESIGN_WIDTH, DESIGN_HEIGHT);
    if (this.input.isPaused && this.scenes.pausable && this.pauseMenu.showingMoves) {
      const [p1, p2] = this.scenes.context.session.characters;
      drawMovesScreen(this.ctx, {
        loader: this.assets,
        cards: [{ player: 0, id: p1 }, { player: 1, id: p2 }],
        keys: this.input.currentKeyMapping,
        page: this.pauseMenu.movesPage,
        footer: '위아래: 다음 장 · 확인: 돌아가기',
      });
    } else if (this.input.isPaused) {
      // 일시정지도 같은 격자·같은 팔레트로 그린다.
      const items = PAUSE_ITEMS.map((item) => (
        item.choice === 'characterSelect' && this.scenes.context.session.arcade ? { ...item, label: '이야기 다시 고르기' } : item
      ));
      const confirming = this.pauseMenu.confirming
        ? items.find((item) => item.choice === this.pauseMenu.confirming)?.label ?? null
        : null;
      drawPauseScreen(this.ctx, {
        loader: this.assets,
        items: this.scenes.pausable
          ? items.map((item) => item.label)
          : ['계속하기'],
        index: this.scenes.pausable ? this.pauseMenu.index : 0,
        title: '일시정지',
        detail: pauseReasonText(this.input.pauseReason),
        confirming,
        confirmIndex: this.pauseMenu.confirmIndex,
        guides: guideKeys(this.scenes.context),
      });
    }

    this.showNews(now);
    if (this.waitingSince !== null && now - this.waitingSince > 700) drawNetWait(this.ctx, now / 1000);

    requestAnimationFrame(this.frame);
  };

  private news: { what: SkinNews; until: number } | null = null;

  /** 새 색이 열리면 몇 초 동안 알린다. */
  private showNews(now: number): void {
    if (!this.news || now > this.news.until) {
      const what = this.scenes.context.progress.takeNews();
      this.news = what ? { what, until: now + 3500 } : null;
      if (what) this.audio.playSfx('star_twinkle');
    }
    if (this.news) drawSkinNews(this.ctx, this.news.what);
  }

  private syncTouchPad(): void {
    const { scene, pausable, context } = this.scenes;
    const fighting = pausable && !this.input.isPaused;
    this.touchPad.sync({
      visible: this.input.touching && !(pausable && context.session.mode === 'versus' && !context.net),
      fighting,
      buttons: fighting ? FIGHT_BUTTONS : this.input.isPaused ? MENU_BUTTONS : scene?.touchButtons ?? MENU_BUTTONS,
      special: fighting && !!scene?.specialReady,
      tapConfirm: !this.input.isPaused && !!scene?.tapConfirm,
    });
  }

  /** 한 틱을 나아간다. 두 기기로 할 때 상대 버튼을 기다려야 하면 false. */
  private step(dt: number): boolean {
    const { net } = this.scenes.context;
    if (net) {
      const masks = net.advance(this.scenes.scene?.netReady !== false, () => this.input.sample());
      if (!masks) {
        this.waitingSince ??= performance.now();
        if (net.over) this.scenes.change(new OnlineScene(net.over));
        return false;
      }
      this.input.setMasks(masks);
    } else this.input.update();
    this.waitingSince = null;

    this.advance(dt);
    const { scene, context } = this.scenes;
    context.net?.check(() => scene?.netState?.() ?? []);
    return true;
  }

  private advance(dt: number): void {
    if (this.input.isPaused) {
      if (this.scenes.pausable) {
        // 대전 중: 계속하기 / 기술표 / 캐릭터 다시 고르기 / 메인 메뉴로(나가기는 한 번 더 확인).
        this.handlePauseMenu();
      } else if (this.input.anyPressed('confirm') || this.input.anyPressed('pause')) {
        // 메뉴 화면: 연결 해제·포커스 이탈은 확인 버튼으로 재개한다(계획서 1절).
        this.input.resume();
      }
      return;
    }

    if (this.scenes.pausable && this.input.anyPressed('pause')) {
      this.pauseMenu.reset();
      this.input.requestPause('menu');
      return;
    }

    this.scenes.update(dt);
  }

  private handlePauseMenu(): void {
    const input = this.input;
    const choice = this.pauseMenu.update({
      up: input.anyPressed('up'),
      down: input.anyPressed('down'),
      left: input.anyPressed('left'),
      right: input.anyPressed('right'),
      confirm: input.anyPressed('confirm'),
      cancel: input.anyPressed('cancel'),
      pause: input.anyPressed('pause'),
    });
    if (!choice) return;
    if (choice === 'characterSelect') this.scenes.change(this.scenes.context.session.arcade ? new ArcadeSelectScene() : new CharacterSelectScene());
    else if (choice === 'title') {
      const { arcade, mode } = this.scenes.context.session;
      this.scenes.change(new ModeScene(arcade ? 'arcade' : mode));
    }
    this.pauseMenu.reset();
    this.input.resume();
  }
}
