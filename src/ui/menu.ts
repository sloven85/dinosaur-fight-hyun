import { random } from '../core/random';

export type Direction = 'left' | 'right' | 'up' | 'down';

/** 3행 4열 같은 격자 커서를 가장자리에서 반대편으로 감아 이동한다. */
export function moveGridIndex(index: number, rows: number, cols: number, direction: Direction): number {
  const row = Math.floor(index / cols);
  const col = index % cols;

  if (direction === 'left') return row * cols + ((col - 1 + cols) % cols);
  if (direction === 'right') return row * cols + ((col + 1) % cols);
  if (direction === 'up') return ((row - 1 + rows) % rows) * cols + col;
  return ((row + 1) % rows) * cols + col;
}

/** 고른 것을 보여 주고 다음 화면으로 넘어가기까지의 시간(초). */
export const SHOW_PICK = 0.9;

/** 열린 칸 가운데 아무거나 하나. */
export function randomIndex(items: readonly { id: string }[], isLocked: (id: string) => boolean): number {
  const open = items.flatMap((one, i) => isLocked(one.id) ? [] : [i]);
  return open[Math.floor(random() * open.length)];
}

/** 세로 목록 커서를 감아 이동한다. */
export function moveListIndex(index: number, length: number, delta: number): number {
  return (index + delta + length) % length;
}
