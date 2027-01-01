import { tr } from '../i18n';
import type { GameContext } from '../core/GameContext';
import type { TouchButton } from '../input/TouchPad';
import { BaseScene } from './BaseScene';
import { ModeScene } from './ModeScene';
import { drawTitleScreen } from '../rendering/pixel/PixelScreens';

/** 시작 화면. 무엇이든 누르면 메인 메뉴로 간다. 막혀 있던 소리도 그때 함께 켜진다. */
export class TitleScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'TitleScene';
  readonly local = true;
  readonly tapConfirm = true;
  readonly touchButtons: readonly TouchButton[] = [['confirm', '시작']];
  private time = 0;

  enter(context: GameContext): void {
    super.enter(context);
    context.audio.playBgm('title');
  }

  protected tick(dt: number): void {
    this.time += dt;
    if (!this.context.input.anything) return;
    this.context.audio.playSfx('ui_confirm');
    this.context.setScene(new ModeScene());
  }

  render(g: CanvasRenderingContext2D): void {
    const { input } = this.context, seen = input.connectedPadCount;
    drawTitleScreen(g, {
      loader: this.context.assets,
      padHint: input.touching ? '' : input.padBlocked
        ? '브라우저가 패드를 막았습니다 · 게임 주소를 새 탭에서 열어 주세요'
        : seen === 0 ? '패드: 아직 안 보임 · 패드 버튼을 한 번 눌러 주세요'
                  : tr('패드 {0}개 보임 · 아래쪽 얼굴 버튼으로 참가', seen),
      p1: input.touching ? '화면 버튼' : padLabel(input.padIndex(0)),
      p2: padLabel(input.padIndex(1)),
      sound: this.soundLabel(),
      time: this.time,
    });
  }

  private soundLabel(): string {
    const audio = this.context.audio;
    if (audio.needsUnlock) return '누르면 소리 켜짐';
    if (audio.readySourceCount === 0) return '무음(음원 없음)';
    return '소리 켜짐';
  }
}

function padLabel(index: number | null): string {
  return index === null ? '키보드' : '패드';
}
