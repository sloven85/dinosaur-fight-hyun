import type { GameContext } from '../core/GameContext';
import type { Unlocked } from '../core/progress';
import { STAGE_THUMBS } from '../rendering/pixel/PixelScreens';
import { drawUnlockScreen } from '../rendering/pixel/ArcadeScreens';
import { BaseScene } from './BaseScene';

/** 새로 열린 것을 자랑하는 화면. */
export class UnlockScene extends BaseScene {
  readonly sceneId = 'UnlockScene';
  readonly tapConfirm = true;
  private time = 0;

  constructor(private readonly opened: Unlocked, private readonly done: () => void) {
    super();
  }

  enter(context: GameContext): void {
    super.enter(context);
    void context.assets.loadImage(STAGE_THUMBS);
    context.audio.playSfx('star_twinkle');
  }

  protected tick(dt: number): void {
    this.time += dt;
    if (this.context.input.anyPressed('confirm')) this.done();
  }

  render(g: CanvasRenderingContext2D): void {
    drawUnlockScreen(g, { loader: this.context.assets, ...this.opened, time: this.time });
  }
}
