import type { GameMode } from '../core/session';
import { BaseScene } from './BaseScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { TitleScene } from './TitleScene';
import { moveListIndex } from '../ui/menu';
import { drawModeScreen } from '../rendering/pixel/PixelScreens';

interface ModeOption {
  id: GameMode;
  label: string;
  hint: string;
}

const OPTIONS: ModeOption[] = [
  { id: 'cpu', label: '1인 대전', hint: '2P는 컴퓨터가 조종합니다' },
  { id: 'versus', label: '2인 대전', hint: '한 기기에서 두 사람이 겨룹니다' },
];

export class ModeScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'ModeScene';
  private index = 0;

  protected tick(_dt: number): void {
    const input = this.context.input;

    if (input.anyPressed('cancel')) {
      this.context.setScene(new TitleScene());
      return;
    }
    if (input.anyPressed('up')) this.index = moveListIndex(this.index, OPTIONS.length, -1);
    if (input.anyPressed('down')) this.index = moveListIndex(this.index, OPTIONS.length, 1);
    if (input.anyPressed('confirm')) {
      this.context.session.mode = OPTIONS[this.index].id;
      this.context.setScene(new CharacterSelectScene());
    }
  }

  render(g: CanvasRenderingContext2D): void {
    drawModeScreen(g, {
      loader: this.context.assets,
      options: OPTIONS.map((option) => option.label),
      index: this.index,
      hint: OPTIONS[this.index].hint,
    });
  }
}
