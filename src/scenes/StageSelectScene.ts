import { STAGES } from '../data';
import { BaseScene } from './BaseScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { guideKeys } from './guideKeys';
import { VsScene } from './VsScene';
import { moveListIndex } from '../ui/menu';
import { PixelBackground } from '../rendering/pixel/PixelBackground';
import { drawStageScreen } from '../rendering/pixel/PixelScreens';

export class StageSelectScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'StageSelectScene';
  private cursor = 0;
  private backdrop?: PixelBackground;

  protected tick(_dt: number): void {
    const input = this.context.input;

    if (input.anyPressed('cancel')) {
      this.context.setScene(new CharacterSelectScene());
      return;
    }
    if (input.anyPressed('left')) this.cursor = moveListIndex(this.cursor, STAGES.length, -1);
    if (input.anyPressed('right')) this.cursor = moveListIndex(this.cursor, STAGES.length, 1);
    if (input.anyPressed('confirm')) {
      if (this.isLocked(STAGES[this.cursor].id)) {
        this.context.audio.playSfx('ui_cancel');
        return;
      }
      this.context.session.stage = STAGES[this.cursor].id;
      this.context.setScene(new VsScene());
    }
  }

  /** 1인 대전에서는 아케이드로 연 경기장만 고를 수 있다. */
  private isLocked(id: string): boolean {
    const { session, settings, progress } = this.context;
    return session.mode === 'cpu' && !settings.value.unlockAll && !progress.stages().has(id);
  }

  render(g: CanvasRenderingContext2D): void {
    drawStageScreen(g, {
      loader: this.context.assets,
      stages: STAGES.map((stage) => ({
        id: stage.id,
        name: stage.name,
        tint: stage.placeholderColor,
        locked: this.isLocked(stage.id),
      })),
      index: this.cursor,
      background: this.backdrop ??= new PixelBackground(this.context.assets),
      guide: guideKeys(this.context)[0],
    });
  }
}
