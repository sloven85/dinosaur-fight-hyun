import { nameCall } from '../audio/tracks';
import type { GameContext } from '../core/GameContext';
import { PROLOGUE, ROUTES, TRUE_ENDING } from '../data/story';
import { drawArcadeSelect } from '../rendering/pixel/ArcadeScreens';
import { moveListIndex } from '../ui/menu';
import { BaseScene } from './BaseScene';
import { startRoute } from './arcadeFlow';
import { ModeScene } from './ModeScene';
import { StoryScene } from './StoryScene';

/** 아케이드: 세 주인공 가운데 하나를 고른다. */
export class ArcadeSelectScene extends BaseScene {
  readonly sceneId = 'ArcadeSelectScene';
  private index = 0;
  private time = 0;

  enter(context: GameContext): void {
    super.enter(context);
    context.audio.playBgm('title');
    context.session.arcade = null;
    // 아직 못 깬 이야기에 먼저 커서를 둔다.
    this.index = Math.max(0, ROUTES.findIndex((route) => !context.progress.isCleared(route.id)));
  }

  private get buttons(): { label: string; run: () => void }[] {
    const back = (): void => this.context.setScene(new ArcadeSelectScene());
    const list = [{ label: '처음 이야기 보기', run: () => this.context.setScene(new StoryScene(PROLOGUE, back)) }];
    if (this.context.progress.endingSeen) list.push({ label: '마지막 이야기 보기', run: () => this.context.setScene(new StoryScene(TRUE_ENDING, back)) });
    return list;
  }

  protected tick(dt: number): void {
    this.time += dt;
    const input = this.context.input, count = ROUTES.length, buttons = this.buttons;
    if (input.anyPressed('cancel')) {
      this.context.setScene(new ModeScene());
      return;
    }
    const step = Number(input.anyPressed('right')) - Number(input.anyPressed('left'));
    if (step) {
      this.index = this.index < count
        ? moveListIndex(this.index, count, step)
        : count + moveListIndex(this.index - count, buttons.length, step);
    }
    if (input.anyPressed('down') && this.index < count) this.index = count + Math.min(buttons.length - 1, this.index === 2 ? 1 : 0);
    else if (input.anyPressed('up') && this.index >= count) this.index = 1;
    if (!input.anyPressed('confirm')) return;
    if (this.index < count) {
      this.context.audio.playSfx(nameCall(ROUTES[this.index].hero));
      startRoute(this.context, ROUTES[this.index].id);
    } else buttons[this.index - count].run();
  }

  render(g: CanvasRenderingContext2D): void {
    const progress = this.context.progress;
    drawArcadeSelect(g, {
      loader: this.context.assets,
      index: this.index,
      routes: ROUTES.map((route) => ({ cleared: progress.isCleared(route.id), won: progress.fightIndex(route.id) })),
      buttons: this.buttons.map((button) => button.label),
      time: this.time,
    });
  }
}
