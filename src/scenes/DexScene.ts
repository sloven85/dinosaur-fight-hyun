import { nameCall } from '../audio/tracks';
import type { GameContext } from '../core/GameContext';
import { CHARACTERS } from '../data';
import { DEX } from '../data/dex';
import type { TouchButton } from '../input/TouchPad';
import { DEX_PAGES, drawDexScreen } from '../rendering/pixel/DexScreen';
import { PixelBackground, preloadPixelStage } from '../rendering/pixel/PixelBackground';
import { moveListIndex } from '../ui/menu';
import { BaseScene } from './BaseScene';
import { TitleScene } from './TitleScene';
import { guideKeys } from './guideKeys';

/** 이름을 부르는 동안 걷는 시간(초). */
const WALK_SECONDS = 1.8;

/** 공룡 도감. 좌우로 공룡을, 위아래로 설명을 넘긴다. 잠긴 공룡도 모두 볼 수 있다. */
export class DexScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'DexScene';
  readonly local = true;
  readonly touchButtons: readonly TouchButton[] = [['confirm', '이름'], ['cancel', '뒤로']];
  private index = 0;
  private page = 0;
  private time = 0;
  private walk = 0;
  private backdrop: PixelBackground | null = null;

  enter(context: GameContext): void {
    super.enter(context);
    context.audio.playBgm('title');
    this.show();
  }

  exit(): void {
    this.backdrop?.dispose();
    this.backdrop = null;
  }

  private show(): void {
    this.walk = 0;
    void preloadPixelStage(this.context.assets, DEX[CHARACTERS[this.index].id].stage).catch(() => undefined);
  }

  protected tick(dt: number): void {
    this.time += dt;
    this.walk = Math.max(0, this.walk - dt);
    const { input, audio } = this.context;
    if (input.anyPressed('cancel')) {
      this.context.setScene(new TitleScene());
      return;
    }
    const turn = Number(input.anyPressed('right')) - Number(input.anyPressed('left'));
    if (turn) {
      this.index = moveListIndex(this.index, CHARACTERS.length, turn as 1 | -1);
      this.show();
    }
    const flip = Number(input.anyPressed('down')) - Number(input.anyPressed('up'));
    if (flip) this.page = moveListIndex(this.page, DEX_PAGES.length, flip as 1 | -1);
    if (input.anyPressed('confirm')) {
      audio.playSfx(nameCall(CHARACTERS[this.index].id));
      this.walk = WALK_SECONDS;
    }
  }

  render(g: CanvasRenderingContext2D): void {
    drawDexScreen(g, {
      loader: this.context.assets,
      index: this.index,
      page: this.page,
      time: this.time,
      walking: this.walk > 0,
      background: this.backdrop ??= new PixelBackground(this.context.assets),
      guide: guideKeys(this.context)[0],
    });
  }
}
