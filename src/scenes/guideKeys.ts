import type { GameContext } from '../core/GameContext';
import { buildKeyboardBindings } from '../input/bindings';
import type { GuideKeys } from '../rendering/pixel/KeyGuide';

/** 지금 조작하는 사람들의 키. 혼자 할 때는 1P만, 바꾼 키와 패드도 그대로 반영한다. */
export function guideKeys({ input, session }: Pick<GameContext, 'input' | 'session'>): GuideKeys[] {
  const bindings = buildKeyboardBindings(input.currentKeyMapping);
  const players: (0 | 1)[] = session.mode === 'versus' ? [0, 1] : [0];
  return players.map((player) => ({ player, binding: bindings[player], pad: input.padIndex(player) !== null }));
}
