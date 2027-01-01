import { STAGES } from '../data';
import type { Action } from '../input/actions';
import { BaseScene } from './BaseScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { guideKeys } from './guideKeys';
import { VsScene } from './VsScene';
import { moveListIndex } from '../ui/menu';
import { Roulette } from '../ui/Roulette';
import { PixelBackground } from '../rendering/pixel/PixelBackground';
import { drawStageScreen } from '../rendering/pixel/PixelScreens';

/** 줄 위쪽 가운데에 따로 놓이는 랜덤 칸. 들어오면 여기부터 가리킨다. */
const RANDOM = STAGES.length;

export class StageSelectScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'StageSelectScene';
  private cursor = RANDOM;
  /** 랜덤 칸에서 아래로 내려갈 때 돌아갈 경기장. */
  private row = 0;
  /** 랜덤 칸을 골라 돌아가는 중. */
  private spin?: Roulette;
  private backdrop?: PixelBackground;

  protected tick(dt: number): void {
    const input = this.context.input;

    if (input.anyPressed('cancel')) {
      if (this.spin) {
        this.spin = undefined;
        this.cursor = RANDOM;
        return;
      }
      this.context.setScene(new CharacterSelectScene());
      return;
    }
    if (this.spin) {
      const done = this.spin.step(dt, () => this.context.audio.playSfx('ui_move', 0.5));
      this.cursor = this.spin.current;
      if (done) this.start();
      return;
    }
    if (this.cursor === RANDOM) {
      if (['down', 'left', 'right'].some((key) => input.anyPressed(key as Action))) this.cursor = this.row;
    } else if (input.anyPressed('up')) {
      this.row = this.cursor;
      this.cursor = RANDOM;
    } else {
      if (input.anyPressed('left')) this.cursor = moveListIndex(this.cursor, STAGES.length, -1);
      if (input.anyPressed('right')) this.cursor = moveListIndex(this.cursor, STAGES.length, 1);
    }
    if (input.anyPressed('confirm')) {
      if (this.cursor === RANDOM) {
        this.spin = new Roulette(STAGES.flatMap((one, i) => this.isLocked(one.id) ? [] : [i]));
        return;
      }
      if (this.isLocked(STAGES[this.cursor].id)) {
        this.context.audio.playSfx('ui_cancel');
        return;
      }
      this.start();
    }
  }

  private start(): void {
    this.context.session.stage = STAGES[this.cursor].id;
    this.context.setScene(new VsScene());
  }

  /** 1인·2인 대전 모두 아케이드로 연 경기장만 고를 수 있다. */
  private isLocked(id: string): boolean {
    const { settings, progress } = this.context;
    return !settings.value.unlockAll && !progress.stages().has(id);
  }

  render(g: CanvasRenderingContext2D): void {
    drawStageScreen(g, {
      loader: this.context.assets,
      stages: STAGES.map((stage) => ({
        id: stage.id,
        name: stage.name,
        tint: stage.placeholderColor,
        locked: this.isLocked(stage.id),
        hidden: stage.hidden,
      })),
      index: this.cursor,
      spinning: !!this.spin,
      background: this.backdrop ??= new PixelBackground(this.context.assets),
      guide: guideKeys(this.context)[0],
    });
  }
}
