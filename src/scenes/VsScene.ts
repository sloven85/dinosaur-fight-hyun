import { getCharacter, getStage } from '../data';
import type { GameContext } from '../core/GameContext';
import { emptyAssets, loadCharacterAssets, type CharacterAssets } from '../rendering/CharacterAssets';
import { loadRig } from '../rendering/rig';
import { preloadStages } from '../rendering/stageRenderer';
import { BaseScene } from './BaseScene';
import { BattleScene } from './BattleScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { drawText, fillRoundRect } from '../ui/draw';
import { COLORS, FONTS } from '../ui/theme';
import { DOT_PILOT_BUILD, dotUiEnabled } from '../rendering/pixel/pilotFlag';
import { drawVsScreen } from '../rendering/pixel/PixelScreens';

const HOLD_SECONDS = 2.2;
const VS_BG = 'assets/ui/vs_bg.jpg';
const SLOW_LOAD_SECONDS = 10;

/** Match must never receive an empty sprite set after a slow or failed load. */
function hasDisplayableSprite(assets: CharacterAssets): boolean {
  return !!(assets.rig?.master.usable && assets.master) ||
    !!(assets.portrait && assets.rig?.portrait.usable !== false);
}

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
    // 파일럿 캡처용: ?mirror=1이면 2P가 1P와 같은 종을 쓴다(2P 팔레트 구분 확인용, 파일럿 빌드 전용).
    if (DOT_PILOT_BUILD && typeof location !== 'undefined' && location.search.includes('mirror=1')) {
      context.session.characters[1] = context.session.characters[0];
    }
    if (!DOT_PILOT_BUILD) void context.assets.loadImage(VS_BG);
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
      const character = async (id: string) => DOT_PILOT_BUILD
        ? { ...emptyAssets(id), rig: await loadRig(context.assets, getCharacter(id).rigPath) }
        : loadCharacterAssets(context.assets, id);
      const [loaded] = await Promise.all([
        Promise.all([character(p1), character(p2)]),
        DOT_PILOT_BUILD ? undefined : preloadStages(context.assets, [getStage(context.session.stage)]),
        this.preloadDot(context, p1, p2),
      ]);
      if (this.disposed) return;
      if (!loaded.every(a => DOT_PILOT_BUILD ? !!a.rig : hasDisplayableSprite(a))) {
        this.loadFailed = true;
        return;
      }
      this.characterAssets = loaded;
    } catch {
      if (!this.disposed) this.loadFailed = true;
    }
  }

  /**
   * 도트 빌드: 대전에 쓸 두 종의 도트 시트를 여기서 받아 둔다.
   * 이게 없으면 대전 첫 프레임들이 옛 벡터 렌더러로 그려져 화면이 한 번 번쩍인다(정종길 11/27).
   * 모듈은 동적 import로 받아 공개 베타(벡터) 번들에는 들어가지 않게 한다.
   */
  private async preloadDot(context: GameContext, p1: string, p2: string): Promise<void> {
    if (!dotUiEnabled(import.meta.env.DEV, typeof location === 'undefined' ? '' : location.search)) return;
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

  render(g: CanvasRenderingContext2D, width: number, height: number): void {
    const session = this.context.session;
    const p1 = getCharacter(session.characters[0]);
    const p2 = getCharacter(session.characters[1]);
    const stage = getStage(session.stage);

    if (dotUiEnabled(import.meta.env.DEV, typeof location === 'undefined' ? '' : location.search)) {
      drawVsScreen(g, {
        loader: this.context.assets,
        p1: { id: p1.id, name: p1.name },
        p2: { id: p2.id, name: p2.name },
        stage: stage.name,
        progress: Math.min(1, this.elapsed / HOLD_SECONDS),
        status: this.loadFailed
          ? '그림을 불러오지 못했습니다 · 확인: 다시 시도 · 취소: 캐릭터 선택'
          : this.characterAssets ? '확인 버튼으로 바로 시작' : '캐릭터 준비 중…',
      });
      return;
    }

    g.fillStyle = COLORS.bg;
    g.fillRect(0, 0, width, height);
    // VS 배경(아티스트 UI, 5168534).
    const bg = this.context.assets.image(VS_BG);
    if (bg) g.drawImage(bg, 0, 0, width, height);

    // 양쪽 초상이 바깥에서 미끄러져 들어온다(0.35초).
    const t = Math.min(1, this.elapsed / 0.35);
    const slide = (1 - Math.pow(1 - t, 3)) * 1;
    this.renderPortrait(g, this.characterAssets?.[0] ?? null, p1.color, 180 - (1 - slide) * 700, 260, 600, 560, COLORS.p1, false);
    this.renderPortrait(g, this.characterAssets?.[1] ?? null, p2.color, 1140 + (1 - slide) * 700, 260, 600, 560, COLORS.p2, true);

    drawText(g, p1.name, 480, 870, { font: FONTS.heading, color: '#ffffff' });
    drawText(g, p2.name, 1440, 870, { font: FONTS.heading, color: '#ffffff' });

    const pop = 1 + Math.max(0, 0.6 - this.elapsed * 2) ;
    g.save();
    g.translate(width / 2, 540);
    g.scale(pop, pop);
    drawText(g, 'VS', 0, 0, { font: 'bold 160px "Noto Sans KR", system-ui, sans-serif', color: COLORS.accent });
    g.restore();
    drawText(g, stage.name, width / 2, 920, { font: FONTS.heading, color: COLORS.text });

    const label = this.loadFailed
      ? '캐릭터를 불러오지 못했습니다 · 확인: 다시 시도 · 취소: 캐릭터 선택'
      : this.characterAssets ? '확인 버튼으로 바로 시작'
      : this.elapsed >= SLOW_LOAD_SECONDS
        ? '로딩이 늦어지고 있습니다 · 준비가 끝나면 시작합니다 · 취소: 캐릭터 선택'
        : '캐릭터 준비 중… · 취소: 캐릭터 선택';
    drawText(g, label, width / 2, 1000, { font: FONTS.small, color: COLORS.textDim });
  }

  private renderPortrait(
    g: CanvasRenderingContext2D,
    assets: CharacterAssets | null,
    color: string,
    x: number,
    y: number,
    w: number,
    h: number,
    border: string,
    mirror: boolean,
  ): void {
    fillRoundRect(g, x - 8, y - 8, w + 16, h + 16, 30, null, border, 8);
    const portrait = assets?.portrait;
    if (!portrait) {
      fillRoundRect(g, x, y, w, h, 24, color, null, 0);
      return;
    }
    // 정식 초상은 둥근 종 대표색 카드라 그대로 크게. 2P는 마주 보게 뒤집는다.
    const size = Math.min(w, h);
    g.save();
    g.translate(x + w / 2, y + h / 2);
    if (mirror) g.scale(-1, 1);
    g.drawImage(portrait, -size / 2, -size / 2, size, size);
    g.restore();
  }
}
