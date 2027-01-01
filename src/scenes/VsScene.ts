import { getCharacter, getStage } from '../data';
import { resolveLooks } from '../data/skins';
import type { GameContext } from '../core/GameContext';
import { loadCharacterAssets, type CharacterAssets } from '../rendering/CharacterAssets';
import { BaseScene } from './BaseScene';
import { guideKeys } from './guideKeys';
import { BattleScene } from './BattleScene';
import { ArcadeSelectScene } from './ArcadeSelectScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { fightSnow } from './arcadeFlow';
import { drawVsScreen } from '../rendering/pixel/PixelScreens';
import { PixelBackground } from '../rendering/pixel/PixelBackground';
import { VS_BEATS } from '../rendering/pixel/VsShow';
import { SPECIES_VOICE, bgmForStage } from '../audio/tracks';

/** 키 안내를 읽을 시간을 준다. 확인을 누르면 바로 넘어간다. */
const HOLD_SECONDS = 4.5;

/** VS 화면. 이 사이에 두 캐릭터의 스프라이트를 미리 불러온다(계획서 14절 AssetLoader). */
export class VsScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'VsScene';
  readonly tapConfirm = true;
  get netReady(): boolean {
    return !!this.characterAssets;
  }
  private elapsed = 0;
  private characterAssets: [CharacterAssets, CharacterAssets] | null = null;
  private disposed = false;
  private loadFailed = false;
  /** 화면 연출용 시간. 다시 불러오기를 해도 되감지 않는다. */
  private showTime = 0;
  private backdrop: PixelBackground | null = null;

  enter(context: GameContext): void {
    super.enter(context);
    // 캡처용: ?mirror=1이면 2P가 1P와 같은 종을 쓴다(2P 팔레트 구분 확인용).
    if (typeof location !== 'undefined' && location.search.includes('mirror=1')) {
      context.session.characters[1] = context.session.characters[0];
    }
    this.elapsed = this.showTime = 0;
    this.characterAssets = null;
    this.disposed = false;
    this.loadFailed = false;
    context.audio?.prepareBgm(bgmForStage(context.session.stage));
    context.audio?.prepareBgm('victory');
    void this.preload(context);
  }

  exit(): void {
    this.disposed = true;
    this.backdrop?.dispose();
    this.backdrop = null;
  }

  /** 화면에 맞춰 쾅 소리와 두 공룡의 울음을 낸다. */
  private playCues(before: number, now: number): void {
    const cues: [number, string][] = [[VS_BEATS.slam, 'meteor_impact']];
    this.context.session.characters.forEach((id, i) => cues.push([VS_BEATS.roar[i], SPECIES_VOICE[id]]));
    for (const [at, sound] of cues) if (before < at && now >= at) this.context.audio?.playSfx(sound);
  }

  private async preload(context: GameContext): Promise<void> {
    const [p1, p2] = context.session.characters;
    // 캐릭터와 함께 고른 경기장 배경도 이 화면에서 다 받아 둔다(대전 첫 화면부터 배경이 보이게).
    try {
      const [loaded] = await Promise.all([
        Promise.all([loadCharacterAssets(context.assets, p1), loadCharacterAssets(context.assets, p2)]),
        this.preloadDot(context, p1, p2),
      ]);
      if (this.disposed) return;
      if (!loaded.every((a) => a.rig)) {
        this.failed(context);
        return;
      }
      this.characterAssets = loaded;
    } catch {
      if (!this.disposed) this.failed(context);
    }
  }

  /** 두 기기로 할 때는 상대가 기다리고 있으니 알아서 다시 받는다. */
  private failed(context: GameContext): void {
    if (!context.net) { this.loadFailed = true; return; }
    setTimeout(() => { if (!this.disposed) void this.preload(context); }, 1500);
  }

  /**
   * 대전에 쓸 두 종의 도트 시트와 경기장 레이어를 여기서 받아 둔다.
   * 이게 없으면 대전 시작 때 VS 화면이 그만큼 더 멈춰 보인다(정종길 11/27).
   */
  private async preloadDot(context: GameContext, p1: string, p2: string): Promise<void> {
    const [{ preloadSpecies }, { preloadPixelStage }] = await Promise.all([
      import('../rendering/pixel/SpriteStage'),
      import('../rendering/pixel/PixelBackground'),
    ]);
    await Promise.all([
      preloadSpecies(context.assets, [p1, p2]),
      preloadPixelStage(context.assets, context.session.stage),
    ]);
  }

  protected tick(dt: number): void {
    this.elapsed += dt;
    this.playCues(this.showTime, this.showTime + dt);
    this.showTime += dt;
    if (this.context.input.anyPressed('cancel')) {
      this.context.setScene(this.context.session.arcade ? new ArcadeSelectScene() : new CharacterSelectScene());
      return;
    }
    if (this.loadFailed) {
      if (this.context.input.anyPressed('confirm')) {
        this.loadFailed = false;
        this.elapsed = 0;
        void this.preload(this.context);
      }
      return;
    }
    // Elapsed time is only a status hint, never permission to discard pending assets.
    if (!this.characterAssets) return;

    const canSkip = this.elapsed > 0.4 && this.context.input.anyPressed('confirm');
    if (this.elapsed >= HOLD_SECONDS || canSkip) {
      this.context.setScene(new BattleScene(this.characterAssets));
    }
  }

  render(g: CanvasRenderingContext2D): void {
    const session = this.context.session;
    const p1 = getCharacter(session.characters[0]);
    const p2 = getCharacter(session.characters[1]);
    const stage = getStage(session.stage);
    const looks = resolveLooks(session.characters, session.skins);

    this.backdrop ??= new PixelBackground(this.context.assets);
    this.backdrop.snow = fightSnow(this.context);
    drawVsScreen(g, {
      loader: this.context.assets,
      p1: { id: p1.id, name: p1.name, look: looks[0] },
      p2: { id: p2.id, name: p2.name, look: looks[1] },
      stage: stage.name,
      guides: guideKeys(this.context),
      stageId: stage.id,
      background: this.backdrop,
      time: this.showTime,
      status: this.loadFailed
        ? '그림을 불러오지 못했습니다 · 확인: 다시 시도 · 취소: 뒤로'
        : this.characterAssets ? '확인 버튼으로 바로 시작' : '캐릭터 준비 중…',
    });
  }
}
