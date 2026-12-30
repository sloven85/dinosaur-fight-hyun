import { getCharacter } from '../data';
import type { AssetLoader } from './AssetLoader';
import { loadRig, type RigData } from './rig';

/** 전투가 쓰는 캐릭터 치수. 화면 그림은 도트 시트(dev-art)가 따로 맡는다. */
export interface CharacterAssets {
  id: string;
  rig: RigData | null;
}

export function emptyAssets(id: string): CharacterAssets {
  return { id, rig: null };
}

/** 캐릭터의 rig.json을 읽는다. 없거나 깨졌으면 rig가 null로 남는다. */
export async function loadCharacterAssets(loader: AssetLoader, id: string): Promise<CharacterAssets> {
  return { id, rig: await loadRig(loader, getCharacter(id).rigPath) };
}
