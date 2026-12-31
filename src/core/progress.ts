import { STAGES } from '../data';
import { ROUTES, routeById, type RouteId } from '../data/story';
import { safeLocalStorage, type SettingsStorage } from './settings';

/** 처음부터 열려 있는 공룡과 경기장. 나머지는 아케이드로 연다. */
export const STARTERS: readonly string[] = ROUTES.map((route) => route.hero);
export const FIRST_STAGE = 'jungle';
export const PROGRESS_STORAGE_KEY = 'dino-fighters.arcade.v1';

interface ProgressData {
  cleared: RouteId[];
  /** 길마다 지금까지 이긴 판 수. 끝까지 깨면 0으로 돌아간다. */
  at: Partial<Record<RouteId, number>>;
  prologue: boolean;
  ending: boolean;
}

export interface Unlocked { stages: string[]; characters: string[] }

/** 저장값이 깨져 있어도 읽을 수 있는 것만 살린다. */
function sanitize(raw: unknown): ProgressData {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cleared = Array.isArray(value.cleared) ? value.cleared : [];
  const at = (value.at && typeof value.at === 'object' ? value.at : {}) as Record<string, unknown>;
  const data: ProgressData = { cleared: [], at: {}, prologue: value.prologue === true, ending: value.ending === true };
  for (const route of ROUTES) {
    if (cleared.includes(route.id)) data.cleared.push(route.id);
    const won = at[route.id];
    if (typeof won === 'number' && Number.isInteger(won) && won > 0 && won < route.fights.length) data.at[route.id] = won;
  }
  return data;
}

/** 아케이드 진행을 보관하고 저장한다. 저장이 막혀 있어도 이번 판은 그대로 진행한다. */
export class ProgressStore {
  private data: ProgressData;

  constructor(private readonly storage: SettingsStorage | null = safeLocalStorage()) {
    let raw: unknown = null;
    try { raw = JSON.parse(storage?.getItem(PROGRESS_STORAGE_KEY) ?? 'null'); }
    catch (error) { console.warn('[progress] 저장된 진행을 읽지 못해 처음부터 시작합니다.', error); }
    this.data = sanitize(raw);
  }

  get prologueSeen(): boolean { return this.data.prologue; }
  get endingSeen(): boolean { return this.data.ending; }
  get allCleared(): boolean { return this.data.cleared.length === ROUTES.length; }
  get clearedCount(): number { return this.data.cleared.length; }

  isCleared(id: RouteId): boolean { return this.data.cleared.includes(id); }

  /** 이어서 할 판의 순번. */
  fightIndex(id: RouteId): number { return this.data.at[id] ?? 0; }

  characters(): Set<string> {
    return new Set([...STARTERS, ...ROUTES.filter((route) => this.isCleared(route.id)).flatMap((route) => route.unlocks)]);
  }

  stages(): Set<string> {
    const open = new Set([FIRST_STAGE]);
    for (const route of ROUTES) {
      const won = this.isCleared(route.id) ? route.fights.length : this.fightIndex(route.id);
      for (const fight of route.fights.slice(0, won)) open.add(fight.stage);
    }
    if (this.data.ending) for (const stage of STAGES) if (stage.hidden) open.add(stage.id);
    return open;
  }

  /** 한 판 이긴 것을 적고, 새로 열린 것을 돌려준다. */
  recordWin(id: RouteId, fight: number): Unlocked {
    const before = { stages: this.stages(), characters: this.characters() };
    if (fight + 1 >= routeById(id).fights.length) {
      if (!this.isCleared(id)) this.data.cleared.push(id);
      delete this.data.at[id];
    } else this.data.at[id] = fight + 1;
    this.persist();
    return {
      stages: [...this.stages()].filter((one) => !before.stages.has(one)),
      characters: [...this.characters()].filter((one) => !before.characters.has(one)),
    };
  }

  markPrologue(): void { this.data.prologue = true; this.persist(); }

  /** 엔딩을 봤다고 적고, 처음 봤으면 새로 열린 숨은 경기장을 돌려준다. */
  markEnding(): string[] {
    const before = this.stages();
    this.data.ending = true;
    this.persist();
    return [...this.stages()].filter((one) => !before.has(one));
  }

  /** 아무것도 하지 않은 처음 상태인지. */
  get untouched(): boolean {
    return !this.data.prologue && !this.data.ending && !this.data.cleared.length && !Object.keys(this.data.at).length;
  }

  /** 이야기 기록과 열린 공룡·경기장을 처음으로 되돌린다. */
  reset(): void { this.data = sanitize(null); this.persist(); }

  private persist(): void {
    try { this.storage?.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(this.data)); }
    catch (error) { console.warn('[progress] 진행을 저장하지 못했습니다.', error); }
  }
}

export interface ArcadeRun { route: RouteId; fight: number; losses: number }

/**
 * 판의 세기. 깬 이야기가 많을수록 세지고, 같은 판에서 두 번 지면 그때부터 조금씩 약해진다.
 * 어른 설정이 '보통'이면 처음부터 보통 상대가 나온다.
 */
export function arcadeStrength(chosen: 'easy' | 'normal', otherCleared: number, losses: number): { difficulty: 'easy' | 'normal'; cpuTempo: number; cpuHealth: number } {
  const step = Math.min(2, otherCleared);
  const mercy = Math.min(4, Math.max(0, losses - 1));
  return {
    difficulty: chosen === 'normal' || step > 0 ? 'normal' : 'easy',
    cpuTempo: (chosen === 'normal' ? [0.85, 1, 1.1] : [0.85, 0.5, 0.7])[step] * 0.85 ** mercy,
    cpuHealth: 1 - 0.1 * mercy,
  };
}
