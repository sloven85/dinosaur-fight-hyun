import type { GameContext } from '../core/GameContext';
import { buildKeyboardBindings } from '../input/bindings';
import type { GuideKeys } from '../rendering/pixel/KeyGuide';

/** 지금 조작하는 사람들의 키. 혼자 할 때는 1P만, 바꾼 키와 패드도 그대로 반영한다. */
export function guideKeys({ input, session, net }: Pick<GameContext, 'input' | 'session' | 'net'>): GuideKeys[] {
  // 화면 버튼으로 할 때는 버튼 자체가 안내다.
  if (input.touching) return [];
  const bindings = buildKeyboardBindings(input.currentKeyMapping);
  // 두 기기로 할 때는 어느 쪽을 맡든 1P 키로 한다.
  if (net) return [{ player: net.me, binding: bindings[0], pad: input.padIndex(0) !== null }];
  const players: (0 | 1)[] = session.mode === 'versus' ? [0, 1] : [0];
  return players.map((player) => ({ player, binding: bindings[player], pad: input.padIndex(player) !== null }));
}
