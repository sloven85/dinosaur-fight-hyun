import { STAGES } from '../data';
import { BaseScene } from './BaseScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { VsScene } from './VsScene';
import { moveListIndex } from '../ui/menu';
import { drawStageScreen } from '../rendering/pixel/PixelScreens';

/** 한 줄에 4곳, 8곳이면 2줄. */
const PER_ROW = 4;

/** 도트 배경이 이미 있는 경기장은 그렇다고 표시한다(없는 곳은 절차적 도트 톤). */
const DOT_STAGE_NOTE: Record<string, string> = {
  jungle: '도트 배경', volcano: '도트 배경', desert: '도트 배경', museum: '도트 배경',
  lagoon: '도트 배경', snow: '도트 배경', swamp: '도트 배경', meadow: '도트 배경',
};

export class StageSelectScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'StageSelectScene';
  private cursor = 0;

  protected tick(_dt: number): void {
    const input = this.context.input;

    if (input.anyPressed('cancel')) {
      this.context.setScene(new CharacterSelectScene());
      return;
    }
    if (input.anyPressed('left')) this.cursor = moveListIndex(this.cursor, STAGES.length, -1);
    if (input.anyPressed('right')) this.cursor = moveListIndex(this.cursor, STAGES.length, 1);
    if (input.anyPressed('down') && this.cursor + PER_ROW < STAGES.length) this.cursor += PER_ROW;
    if (input.anyPressed('up') && this.cursor - PER_ROW >= 0) this.cursor -= PER_ROW;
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
        note: DOT_STAGE_NOTE[stage.id] ?? '도트 톤',
        tint: stage.placeholderColor,
        locked: this.isLocked(stage.id),
      })),
      index: this.cursor,
    });
  }
}
