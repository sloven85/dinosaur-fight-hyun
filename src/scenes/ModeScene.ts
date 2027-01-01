import type { GameContext } from '../core/GameContext';
import type { GameMode } from '../core/session';
import { BaseScene } from './BaseScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { OnlineScene } from './OnlineScene';
import { TitleScene } from './TitleScene';
import { guideKeys } from './guideKeys';
import { openArcade } from './arcadeFlow';
import { moveListIndex } from '../ui/menu';
import { drawModeScreen } from '../rendering/pixel/PixelScreens';

interface ModeOption {
  id: GameMode | 'arcade' | 'online';
  label: string;
  hint: string;
}

const OPTIONS: ModeOption[] = [
  { id: 'arcade', label: '스토리 모드', hint: '이야기를 따라 싸우고 새 공룡과 경기장을 엽니다' },
  { id: 'cpu', label: '1인 대전', hint: '2P는 컴퓨터가 조종합니다' },
  { id: 'versus', label: '2인 대전', hint: '한 기기에서 두 사람이 겨룹니다' },
  { id: 'online', label: '와이파이 대전', hint: '두 기기에서 함께 누르면 바로 만나요' },
];

export class ModeScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'ModeScene';
  readonly local = true;
  private index = 0;

  private time = 0;

  enter(context: GameContext): void {
    super.enter(context);
    context.audio.playBgm('title');
  }

  protected tick(dt: number): void {
    this.time += dt;
    const input = this.context.input;

    if (input.anyPressed('cancel')) {
      this.context.setScene(new TitleScene());
      return;
    }
    if (input.anyPressed('up')) this.index = moveListIndex(this.index, OPTIONS.length, -1);
    if (input.anyPressed('down')) this.index = moveListIndex(this.index, OPTIONS.length, 1);
    if (input.anyPressed('confirm')) {
      const { id } = OPTIONS[this.index];
      // 화면 버튼은 한 사람 몫뿐이다.
      if (id === 'versus' && input.touching) {
        this.context.audio.playSfx('ui_cancel');
        return;
      }
      if (id === 'online') {
        this.context.setScene(new OnlineScene());
        return;
      }
      if (id === 'arcade') {
        openArcade(this.context);
        return;
      }
      this.context.session.mode = id;
      this.context.session.arcade = null;
      this.context.setScene(new CharacterSelectScene());
    }
  }

  render(g: CanvasRenderingContext2D): void {
    drawModeScreen(g, {
      loader: this.context.assets,
      options: OPTIONS.map((option) => option.label),
      index: this.index,
      hint: this.context.input.touching && OPTIONS[this.index].id === 'versus' ? '터치 화면에서는 와이파이 대전으로 둘이 할 수 있어요' : OPTIONS[this.index].hint,
      time: this.time,
      guide: guideKeys(this.context)[0],
    });
  }
}
