import { getCharacter, getStage } from '../data';
import type { GameContext } from '../core/GameContext';
import { loadCharacterAssets, type CharacterAssets } from '../rendering/CharacterAssets';
import { BaseScene } from './BaseScene';
import { guideKeys } from './guideKeys';
import { BattleScene } from './BattleScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { drawVsScreen } from '../rendering/pixel/PixelScreens';

/** 키 안내를 읽을 시간을 준다. 확인을 누르면 바로 넘어간다. */
const HOLD_SECONDS = 4.5;

/** VS 화면. 이 사이에 두 캐릭터의 스프라이트를 미리 불러온다(계획서 14절 AssetLoader). */
export class VsScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'VsScene';
  private elapsed = 0;
  private characterAssets: [CharacterAssets, CharacterAssets] | null = null;
  private disposed = false;
  private loadFailed = false;

  enter(context: GameContext): void {
    super.enter(context);
    // 캡처용: ?mirror=1이면 2P가 1P와 같은 종을 쓴다(2P 팔레트 구분 확인용).
    if (typeof location !== 'undefined' && location.search.includes('mirror=1')) {
      context.session.characters[1] = context.session.characters[0];
    }
    this.elapsed = 0;
    this.characterAssets = null;
    this.disposed = false;
    this.loadFailed = false;
    void this.preload(context);
  }

  exit(): void {
    this.disposed = true;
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
        this.loadFailed = true;
        return;
      }
      this.characterAssets = loaded;
    } catch {
      if (!this.disposed) this.loadFailed = true;
    }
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
    if (this.context.input.anyPressed('cancel')) {
      this.context.setScene(new CharacterSelectScene());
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

    drawVsScreen(g, {
      loader: this.context.assets,
      p1: { id: p1.id, name: p1.name },
      p2: { id: p2.id, name: p2.name },
      stage: stage.name,
      guides: guideKeys(this.context),
      progress: Math.min(1, this.elapsed / HOLD_SECONDS),
      status: this.loadFailed
        ? '그림을 불러오지 못했습니다 · 확인: 다시 시도 · 취소: 캐릭터 선택'
        : this.characterAssets ? '확인 버튼으로 바로 시작' : '캐릭터 준비 중…',
    });
  }
}
