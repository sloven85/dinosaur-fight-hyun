import type { GameContext } from '../core/GameContext';
import type { TouchButton } from '../input/TouchPad';
import { BaseScene } from './BaseScene';
import { DexScene } from './DexScene';
import { ModeScene } from './ModeScene';
import { SettingsScene } from './SettingsScene';
import { moveListIndex } from '../ui/menu';
import { drawTitleScreen } from '../rendering/pixel/PixelScreens';

interface TitleOption {
  label: string;
  run: () => void;
}

/** 계획서 1절 시작 화면. 시작·공룡 도감·어른 설정, 그리고 소리가 막혔을 때 소리 켜기 버튼. */
export class TitleScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'TitleScene';
  readonly local = true;
  readonly tapConfirm = true;
  readonly touchButtons: readonly TouchButton[] = [['confirm', '확인']];
  private index = 0;
  private time = 0;

  enter(context: GameContext): void {
    super.enter(context);
    context.audio.playBgm('title');
  }

  private get options(): TitleOption[] {
    const items: TitleOption[] = [
      { label: '시작', run: () => this.context.setScene(new ModeScene()) },
      { label: '공룡 도감', run: () => this.context.setScene(new DexScene()) },
      { label: '어른 설정', run: () => this.context.setScene(new SettingsScene()) },
    ];
    // 계획서 2절: 브라우저가 소리를 막으면 큰 "소리 켜기" 버튼을 보여 준다.
    if (this.context.audio.needsUnlock) {
      items.push({
        label: this.context.audio.hasSources ? '소리 켜기' : '소리 켜기 (음원 없음)',
        run: () => this.context.audio.unlock(),
      });
    }
    return items;
  }

  protected tick(dt: number): void {
    this.time += dt;
    const input = this.context.input;
    const options = this.options;
    if (this.index >= options.length) this.index = 0;

    if (input.anyPressed('up') || input.anyPressed('left')) this.index = moveListIndex(this.index, options.length, -1);
    if (input.anyPressed('down') || input.anyPressed('right')) this.index = moveListIndex(this.index, options.length, 1);
    if (input.anyPressed('confirm')) options[this.index].run();
  }

  render(g: CanvasRenderingContext2D): void {
    const seen = this.context.input.connectedPadCount;
    drawTitleScreen(g, {
      loader: this.context.assets,
      options: this.options.map((option) => option.label),
      index: this.index,
      padHint: this.context.input.touching ? '' : this.context.input.padBlocked
        ? '브라우저가 패드를 막았습니다 · 게임 주소를 새 탭에서 열어 주세요'
        : seen === 0 ? '패드: 아직 안 보임 · 패드 버튼을 한 번 눌러 주세요'
                  : `패드 ${seen}개 보임 · 아래쪽 얼굴 버튼으로 참가`,
      p1: this.context.input.touching ? '화면 버튼' : padLabel(this.context.input.padIndex(0)),
      p2: padLabel(this.context.input.padIndex(1)),
      sound: this.soundLabel(),
      time: this.time,
    });
  }

  private soundLabel(): string {
    const audio = this.context.audio;
    if (audio.needsUnlock) return '소리 대기 중';
    if (audio.readySourceCount === 0) return '무음(음원 없음)';
    return '소리 켜짐';
  }
}

function padLabel(index: number | null): string {
  return index === null ? '키보드' : '패드';
}
