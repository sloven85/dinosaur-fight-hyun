import { CHARACTERS, STAGES } from '../data';
import type { SkinId } from '../data/skins';
import type { ArcadeRun } from './progress';

export type GameMode = 'cpu' | 'versus';

/** 화면 전환 사이에 유지되는 선택 상태. */
export interface Session {
  mode: GameMode;
  /** [1P, 2P] 캐릭터 id */
  characters: [string, string];
  /** [1P, 2P] 공룡 색 */
  skins: [SkinId, SkinId];
  stage: string;
  /** 아케이드 진행 중이면 지금 판, 아니면 null. 이때 mode는 'cpu'다. */
  arcade: ArcadeRun | null;
}

export function createSession(): Session {
  return {
    mode: 'versus',
    characters: [CHARACTERS[0].id, CHARACTERS[1].id],
    skins: ['base', 'base'],
    stage: STAGES[0].id,
    arcade: null,
  };
}
