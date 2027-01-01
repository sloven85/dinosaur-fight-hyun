import type { GameContext } from '../core/GameContext';
import type { TouchButton } from '../input/TouchPad';

/** 모든 화면(타이틀·선택·대전·결과)이 구현하는 공통 인터페이스. */
export interface Scene {
  /** true인 화면에서만 일시정지 입력(1·2 / 9·0 / Esc / 패드 Start)이 동작한다. */
  readonly pausable?: boolean;
  /** 화면 버튼에 적을 것(없으면 확인·뒤로). */
  readonly touchButtons?: readonly TouchButton[];
  /** 터치 화면에서 화면 아무 데나 눌러도 확인으로 치는지. */
  readonly tapConfirm?: boolean;
  /** 1P가 특수기를 쓸 수 있는지(화면 버튼이 빛난다). */
  readonly specialReady?: boolean;
  enter(context: GameContext): void;
  exit(): void;
  update(dt: number, context: GameContext): void;
  render(g: CanvasRenderingContext2D, width: number, height: number): void;
}
