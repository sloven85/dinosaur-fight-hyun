import type { GameContext } from '../core/GameContext';
import { arcadeStrength } from '../core/progress';
import { PROLOGUE, TRUE_ENDING, routeById, type RouteId, type StoryFight } from '../data/story';
import { ArcadeSelectScene } from './ArcadeSelectScene';
import { StoryScene } from './StoryScene';
import { UnlockScene } from './UnlockScene';
import { VsScene } from './VsScene';

/** 아케이드의 순서: 처음 이야기 → 고르기 → (앞 이야기 → 싸움 → 뒷이야기 → 열림) × 4 → 고르기. */

export function openArcade(context: GameContext): void {
  const select = (): void => context.setScene(new ArcadeSelectScene());
  // 셋째 이야기를 깨고 엔딩을 다 보기 전에 게임을 껐어도, 다시 들어오면 엔딩부터 나온다.
  if (context.progress.allCleared && !context.progress.endingSeen) { playEnding(context); return; }
  if (context.progress.prologueSeen) { select(); return; }
  context.setScene(new StoryScene(PROLOGUE, () => { context.progress.markPrologue(); select(); }));
}

function playEnding(context: GameContext): void {
  const select = (): void => context.setScene(new ArcadeSelectScene());
  context.setScene(new StoryScene(TRUE_ENDING, () => {
    const stages = context.progress.markEnding();
    if (stages.length) context.setScene(new UnlockScene({ stages, characters: [] }, select));
    else select();
  }));
}

/** 하던 데가 있으면 그 판부터 잇는다. */
export function startRoute(context: GameContext, id: RouteId): void {
  startFight(context, id, context.progress.fightIndex(id));
}

function startFight(context: GameContext, id: RouteId, fight: number): void {
  const route = routeById(id), { stage, rival, before } = route.fights[fight];
  context.session.mode = 'cpu';
  context.session.arcade = { route: id, fight, losses: 0 };
  context.session.characters = [route.hero, rival];
  // 이야기 속 공룡은 늘 같은 모습이다.
  context.session.skins = ['base', 'base'];
  context.session.stage = stage;
  context.setScene(new StoryScene(before, () => context.setScene(new VsScene())));
}

export function currentFight(context: GameContext): StoryFight | null {
  const run = context.session.arcade;
  return run ? routeById(run.route).fights[run.fight] : null;
}

/** 이야기에서 눈이 오던 판이면 그때의 날씨. 마주 서기·싸움·결과까지 잇는다. */
export function fightSnow(context: GameContext): [number, number, number] | null {
  return currentFight(context)?.before.snow ? context.progress.powers(context.session.arcade?.route) : null;
}

/** 지금 판의 상대 세기. */
export function currentStrength(context: GameContext): ReturnType<typeof arcadeStrength> | null {
  const run = context.session.arcade;
  if (!run) return null;
  const others = context.progress.clearedCount - (context.progress.isCleared(run.route) ? 1 : 0);
  return arcadeStrength(context.settings.difficulty, others, run.losses);
}

/** 이긴 뒤: 진행을 적고, 뒷이야기 → 열린 것 → 다음 판(또는 끝)으로 잇는다. */
export function winFight(context: GameContext): void {
  const run = context.session.arcade;
  if (!run) return;
  const route = routeById(run.route), last = run.fight + 1 >= route.fights.length;
  const opened = context.progress.recordWin(run.route, run.fight);

  const finish = (): void => {
    if (!last) { startFight(context, run.route, run.fight + 1); return; }
    // 셋을 다 깬 뒤에는 어느 이야기를 다시 끝내도 엔딩으로 마무리한다.
    if (context.progress.allCleared) playEnding(context);
    else context.setScene(new ArcadeSelectScene());
  };
  const showCharacters = (): void => {
    if (opened.characters.length) context.setScene(new UnlockScene({ stages: [], characters: opened.characters }, finish));
    else finish();
  };
  const showStages = (): void => {
    if (opened.stages.length) context.setScene(new UnlockScene({ stages: opened.stages, characters: [] }, showCharacters));
    else showCharacters();
  };
  context.setScene(new StoryScene(route.fights[run.fight].after, showStages));
}
