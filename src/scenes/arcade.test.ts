import { describe, expect, it, vi } from 'vitest';
import type { GameContext } from '../core/GameContext';
import { PROGRESS_STORAGE_KEY, ProgressStore, STARTERS, arcadeStrength } from '../core/progress';
import { createSession } from '../core/session';
import { SettingsStore } from '../core/settings';
import { CHARACTERS, STAGES, getStage } from '../data';
import { ALTAR, PROLOGUE, ROUTES, SHORT_NAMES, TRUE_ENDING, type StoryScript } from '../data/story';
import { AUDIO_TRACKS } from '../audio/tracks';
import type { AssetLoader } from '../rendering/AssetLoader';
import { drawArcadeSelect, drawUnlockScreen } from '../rendering/pixel/ArcadeScreens';
import { drawStoryScreen, stateAfter, CAPTION_WIDTH, worldAt, wrapLine } from '../rendering/pixel/StoryShow';
import { Match } from '../combat/Match';
import type { Scene } from './Scene';
import { currentStrength, openArcade, startRoute, winFight } from './arcadeFlow';
import { BattleScene } from './BattleScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { SettingsScene } from './SettingsScene';
import { StageSelectScene } from './StageSelectScene';
import { StoryScene } from './StoryScene';

const SCRIPTS: [string, StoryScript][] = [
  ['처음', PROLOGUE], ['끝', TRUE_ENDING],
  ...ROUTES.flatMap((route) => route.fights.flatMap((fight, i): [string, StoryScript][] => [
    [`${route.id} ${i + 1} 앞`, fight.before], [`${route.id} ${i + 1} 뒤`, fight.after],
  ])),
];

function memory(first: Record<string, string> = {}) {
  const data = { ...first };
  return { data, getItem: (key: string) => data[key] ?? null, setItem: (key: string, value: string) => { data[key] = value; } };
}

const loader = { image: () => null, loadImage: async () => null, loadJson: async () => null, resolve: (path: string) => path } as unknown as AssetLoader;

function world(progress = new ProgressStore(null)) {
  const pressed = new Set<string>(), held = new Set<string>();
  const scenes: Scene[] = [];
  const context = {
    session: createSession(), progress, settings: new SettingsStore(null), assets: loader,
    audio: { playBgm: vi.fn(), stopBgm: vi.fn(), duckBgm: vi.fn(), prepareBgm: vi.fn(), playSfx: vi.fn() },
    input: {
      anyPressed: (action: string) => pressed.has(action), isPressed: (player: number, action: string) => player === 0 && pressed.has(action),
      anyHeld: (action: string) => held.has(action), isHeld: () => false, padIndex: () => null, currentKeyMapping: {},
    },
    setScene: (scene: Scene) => { scenes.push(scene); scene.enter(context as unknown as GameContext); },
  };
  const id = () => (scenes.at(-1) as unknown as { sceneId: string } | undefined)?.sceneId;
  const tick = (n = 1) => { for (let i = 0; i < n; i++) scenes.at(-1)?.update(1 / 60, context as unknown as GameContext); };
  /** 이야기·열림 화면을 확인만 눌러 끝까지 본다. */
  const watch = (stop: string) => { pressed.add('confirm'); for (let i = 0; i < 9000 && id() !== stop; i++) tick(); pressed.clear(); };
  return { context: context as unknown as GameContext, pressed, held, scenes, id, tick, watch };
}

describe('아케이드 대본', () => {
  it('열두 판에서 처음 세 공룡 말고는 모두 한 번씩만 만난다', () => {
    const rivals = ROUTES.flatMap((route) => route.fights.map((fight) => fight.rival));
    expect(rivals).toHaveLength(12);
    expect(new Set(rivals).size).toBe(12);
    for (const route of ROUTES) expect(route.fights.slice(0, 3).map((fight) => fight.rival)).toEqual(route.unlocks);
  });

  it.each(SCRIPTS)('%s: 나오는 이름·소리·자리가 맞고 대사가 풍선 세 줄을 넘지 않는다', (_name, script) => {
    const sounds = new Set(AUDIO_TRACKS.map((track) => track.id));
    expect(getStage(script.stage).id).toBe(script.stage);
    script.beats.forEach((beat, i) => {
      const { actors } = stateAfter(script, i + 1);
      for (const id of [beat.who, ...Object.keys({ ...beat.pose, ...beat.to, ...beat.face, ...beat.emote }), ...(beat.hop ?? [])]) {
        if (id) expect(actors, `${i}번째 박자의 ${id}`).toHaveProperty(id);
      }
      if (beat.who) {
        expect(SHORT_NAMES[beat.who]).toBeTruthy();
        expect(actors[beat.who].x, `${i}번째 박자: 화면 밖에서 말함`).toBeGreaterThan(60);
        expect(actors[beat.who].x).toBeLessThan(580);
      }
      if (beat.text) expect(wrapLine(beat.text, beat.who ? undefined : CAPTION_WIDTH).length, beat.text).toBeLessThanOrEqual(beat.who ? 3 : 2);
      else expect(beat.hold).toBeGreaterThan(0);
      if (beat.sound) expect(sounds.has(beat.sound), beat.sound).toBe(true);
    });
  });

  it('판마다 지도를 걸어 그 경기장에 닿고, 앞 판이 끝난 곳에서 출발한다', () => {
    const STAGE_OF: Record<string, string> = { jungleEnd: 'jungle' };
    for (const route of ROUTES) {
      let here = 'jungle';
      for (const fight of route.fights) {
        const path = fight.before.beats.flatMap((beat) => (beat.trip ? [beat.trip.path] : []))[0];
        expect(path, `${route.id} ${fight.rival}`).toBeDefined();
        expect(path[0], `${route.id} ${fight.rival}`).toBe(here);
        here = path[path.length - 1];
        expect(STAGE_OF[here] ?? here).toBe(fight.stage);
      }
    }
  });

  it('티라노는 돌이 깨진 자리가 아니라 멀리 떨어진 곳에서 조각을 만난다', () => {
    const script = ROUTES[0].fights[0].before, trip = script.beats.findIndex((beat) => beat.trip);
    const piece = script.beats.findIndex((beat) => Object.values(beat.props ?? {}).some((prop) => prop?.kind === 'piece0'));
    expect(piece).toBe(trip);
    expect([stateAfter(script, trip).mirror, stateAfter(script, trip + 1).mirror]).toEqual([PROLOGUE.mirror, false]);
  });

  it('빛나며 나타나는 조각 말고는 물건이 장면 중간에 갑자기 생기지 않는다', () => {
    const popped: string[] = [];
    for (const [name, script] of SCRIPTS) script.beats.forEach((beat, index) => {
      const before = stateAfter(script, index).props;
      for (const [key, prop] of Object.entries(beat.props ?? {})) {
        if (prop && !prop.glow && !before[key] && !beat.trip) popped.push(`${name} ${index} ${key}`);
      }
    });
    expect(popped).toEqual([]);
  });

  it('태양의 돌은 높은 제단에서 떨어져 깨지고, 마지막에 같은 제단 위에서 다시 붙는다', () => {
    const begin = stateAfter(PROLOGUE, 0).props, drop = PROLOGUE.beats.findIndex((beat) => beat.props?.stone?.fall);
    expect([begin.pedestal.x, begin.stone.x, begin.stone.y]).toEqual([ALTAR.x, ALTAR.x, ALTAR.top]);
    // 가장 작은 벨로의 머리보다 높은 곳에서 떨어진다.
    expect(ALTAR.top).toBeGreaterThanOrEqual(90);
    expect(stateAfter(PROLOGUE, drop).props.stone).toMatchObject({ y: ALTAR.top, wobble: true });
    expect(PROLOGUE.beats[drop].props!.stone!.y).toBe(0);
    expect(PROLOGUE.beats[drop + 1].props!.stone!.crack).toBe(true);
    const end = stateAfter(TRUE_ENDING, TRUE_ENDING.beats.length).props;
    expect([end.pedestal.x, end.stone.x, end.stone.y]).toEqual([ALTAR.x, ALTAR.x, ALTAR.top]);
    for (const piece of Object.values(stateAfter(TRUE_ENDING, 0).props)) if (piece.kind !== 'pedestal') expect(piece.y).toBe(ALTAR.top);
  });

  it('파키는 물러났다가 달려와 이마로 조각을 쳐서 날려 보낸다', () => {
    const script = ROUTES[0].fights[0].after, pose = (index: number) => script.beats[index].pose?.pachycephalosaurus;
    const hit = script.beats.findIndex((beat) => beat.props?.ball?.hit === 'far');
    expect([pose(hit - 2), pose(hit - 1), pose(hit)]).toEqual(['brace', 'ram', 'butt']);
    // 물러난 자리에서 달려와, 이마가 조각에 닿는 데서 멈춘다.
    const from = stateAfter(script, hit - 1).actors.pachycephalosaurus.x, at = stateAfter(script, hit).actors.pachycephalosaurus.x, ball = stateAfter(script, hit).props.ball.x;
    expect(from - at).toBeGreaterThan(80);
    expect(at - ball).toBeGreaterThan(50);
    expect(at - ball).toBeLessThan(72);
    // 박치기 그림은 파키에게만 쓴다.
    for (const [name, one] of SCRIPTS) for (const beat of one.beats) for (const [id, pose] of Object.entries(beat.pose ?? {})) {
      if (['brace', 'ram', 'butt'].includes(pose)) expect(id, name).toBe('pachycephalosaurus');
    }
  });

  it('돌이 깨지면 세 힘이 잠들고, 셋이 다시 붙은 마지막 이야기에서만 모두 깨어난다', () => {
    const first = (script: StoryScript) => worldAt(script, 0, 0), last = (script: StoryScript) => worldAt(script, script.beats.length - 1, 9);
    expect([first(PROLOGUE), last(PROLOGUE)]).toEqual([[1, 1, 1], [0, 0, 0]]);
    for (const route of ROUTES) for (const fight of route.fights) expect([last(fight.before), last(fight.after)]).toEqual([[0, 0, 0], [0, 0, 0]]);
    expect([first(TRUE_ENDING), last(TRUE_ENDING)]).toEqual([[0, 0, 0], [1, 1, 1]]);
    const joined = TRUE_ENDING.beats.findIndex((beat) => beat.props?.stone), woken = TRUE_ENDING.beats.findIndex((beat) => beat.wake !== undefined);
    expect(joined).toBeGreaterThan(0);
    expect(woken).toBeGreaterThan(joined);
  });

  it('다른 곳을 비춘 뒤에는 하던 무대로 돌아오고, 추워하던 세 친구가 힘마다 한 번씩 나온다', () => {
    const beats = TRUE_ENDING.beats, cuts = beats.map((beat, i) => (beat.cut ? i : -1)).filter((i) => i >= 0);
    expect(cuts.filter((i) => beats[i].who).map((i) => [beats[i].who, beats[i].cut?.stage])).toEqual([['carnotaurus', 'desert'], ['stegosaurus', 'meadow'], ['pteranodon', 'volcano']]);
    expect(cuts.filter((i) => beats[i].who).map((i) => beats[i - 1].wake)).toEqual([0, 1, 2]);
    for (const i of cuts) {
      expect(getStage(beats[i].cut!.stage).id).toBe(beats[i].cut!.stage);
      expect(Object.keys(stateAfter(TRUE_ENDING, i + 1).actors)).toEqual(Object.keys(beats[i].cut!.cast));
    }
    expect(Object.keys(stateAfter(TRUE_ENDING, beats.length).actors)).toEqual(Object.keys(TRUE_ENDING.cast));
  });

  it('모든 장면이 정수 도트 격자에 그려진다', () => {
    const bad: string[] = [];
    let label = '';
    const g = new Proxy({ canvas: {} } as Record<string, unknown>, {
      get: (store, key) => (key in store ? store[key as string] : (...args: unknown[]) => {
        if (key === 'fillRect' && args.some((value) => !Number.isInteger(value))) bad.push(`${label} ${args.join()}`);
        if (['arc', 'fillText', 'roundRect'].includes(String(key))) bad.push(`${label} ${String(key)}`);
      }),
      set: (store, key, value) => { store[key as string] = value; return true; },
    }) as unknown as CanvasRenderingContext2D;
    for (const [name, script] of SCRIPTS) script.beats.forEach((_, index) => {
      for (const beatTime of [0, 0.13, 0.4, 2]) {
        label = `${name} ${index}`;
        drawStoryScreen(g, { loader, script, index, beatTime, time: index + beatTime, skip: 0.4, background: { renderArt: () => false }, guides: [] });
      }
    });
    drawArcadeSelect(g, { loader, index: 3, routes: [{ cleared: true, won: 1 }, { cleared: false, won: 2 }, { cleared: false, won: 0 }], buttons: ['가'], time: 1.3 });
    drawUnlockScreen(g, { loader, stages: ['snow'], characters: [], time: 0.1 });
    drawUnlockScreen(g, { loader, stages: [], characters: ROUTES[0].unlocks, time: 2 });
    expect(bad).toEqual([]);
  });
});

describe('아케이드 진행', () => {
  it('세 이야기를 모두 깨면 공룡 12종과 경기장 8곳이 열리고, 엔딩을 보면 숨은 경기장까지 다 열린다', () => {
    const progress = new ProgressStore(null);
    expect([...progress.characters()]).toEqual([...STARTERS]);
    expect([...progress.stages()]).toEqual(['jungle']);
    let stages = 1;
    ROUTES.forEach((route, n) => {
      route.fights.forEach((_, fight) => { stages += progress.recordWin(route.id, fight).stages.length; });
      expect(progress.characters().size).toBe(3 + 3 * (n + 1));
    });
    const hidden = STAGES.filter((stage) => stage.hidden).map((stage) => stage.id);
    expect(stages).toBe(STAGES.length - hidden.length);
    expect(progress.markEnding()).toEqual(hidden);
    expect(progress.markEnding()).toEqual([]);
    expect(progress.stages().size).toBe(STAGES.length);
    expect(progress.characters().size).toBe(CHARACTERS.length);
    expect(progress.allCleared).toBe(true);
  });

  it('저장한 진행을 이어 읽고, 깬 이야기를 다시 해도 잠기지 않는다', () => {
    const storage = memory();
    const first = new ProgressStore(storage);
    ROUTES[0].fights.forEach((_, fight) => first.recordWin('power', fight));
    expect(first.recordWin('power', 0)).toEqual({ stages: [], characters: [] });
    const again = new ProgressStore(storage);
    expect(again.isCleared('power')).toBe(true);
    expect(again.fightIndex('power')).toBe(1);
    expect(again.characters().size).toBe(6);
  });

  it('저장값이 깨졌거나 저장이 막혀도 처음부터 시작한다', () => {
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const text of ['{', '3', '{"cleared":5,"at":{"power":99,"guard":-1,"wit":"2"}}']) {
      const progress = new ProgressStore(memory({ [PROGRESS_STORAGE_KEY]: text }));
      expect(progress.clearedCount).toBe(0);
      expect(progress.fightIndex('power')).toBe(0);
    }
    const blocked = new ProgressStore({ getItem: () => null, setItem: () => { throw new Error('막힘'); } });
    expect(blocked.recordWin('power', 0).stages).toEqual([]);
    expect(blocked.fightIndex('power')).toBe(1);
    quiet.mockRestore();
  });

  it('깬 이야기가 늘수록 세지고, 두 번 넘게 지면 약해진다', () => {
    expect(arcadeStrength('easy', 0, 0)).toEqual({ difficulty: 'easy', cpuTempo: 0.85, cpuHealth: 1 });
    expect(arcadeStrength('easy', 2, 0).difficulty).toBe('normal');
    expect(arcadeStrength('easy', 0, 1)).toEqual(arcadeStrength('easy', 0, 0));
    expect(arcadeStrength('easy', 0, 3).cpuHealth).toBeLessThan(arcadeStrength('easy', 0, 2).cpuHealth);
    const weak = new Match('cpu', ['tyrannosaurus', 'triceratops'], undefined, { duel: true, cpuHealth: 0.5 });
    expect(weak.p2.health).toBe(Math.round(weak.p2.data.baseHealth * 0.5));
    expect(weak.p1.health).toBe(weak.p1.data.baseHealth);
  });
});

describe('아케이드 흐름', () => {
  it('처음 이야기부터 진짜 엔딩까지 끊기지 않고 이어진다', () => {
    const { context, scenes, id, watch } = world();
    openArcade(context);
    expect(id()).toBe('StoryScene');
    watch('ArcadeSelectScene');
    expect(context.progress.prologueSeen).toBe(true);
    for (const route of ROUTES) {
      startRoute(context, route.id);
      for (const fight of route.fights) {
        watch('VsScene');
        expect(context.session.characters).toEqual([route.hero, fight.rival]);
        expect(context.session.stage).toBe(fight.stage);
        winFight(context);
      }
      watch('ArcadeSelectScene');
      expect(context.progress.isCleared(route.id)).toBe(true);
      expect(context.session.arcade).toBeNull();
    }
    expect(context.progress.endingSeen).toBe(true);
    expect(scenes.filter((scene) => (scene as unknown as { sceneId: string }).sceneId === 'UnlockScene')).toHaveLength(7 + 3 + 1);
  });

  it('엔딩을 보기 전에 껐어도 다시 들어오면 엔딩이 나오고, 다 깬 뒤 다시 끝내도 엔딩으로 마무리한다', () => {
    const progress = new ProgressStore(null);
    progress.markPrologue();
    for (const route of ROUTES) route.fights.forEach((_, fight) => progress.recordWin(route.id, fight));
    const { context, scenes, id, watch } = world(progress);
    const showing = () => (scenes.at(-1) as unknown as { script: StoryScript }).script;
    openArcade(context);
    expect(showing()).toBe(TRUE_ENDING);
    watch('ArcadeSelectScene');
    expect(progress.endingSeen).toBe(true);
    openArcade(context);
    expect(id()).toBe('ArcadeSelectScene');
    progress.recordWin('wit', 0); progress.recordWin('wit', 1); progress.recordWin('wit', 2);
    startRoute(context, 'wit');
    watch('VsScene');
    winFight(context);
    watch('ArcadeSelectScene');
    expect((scenes.at(-2) as unknown as { script: StoryScript }).script).toBe(TRUE_ENDING);
  });

  it('하던 판부터 잇고, 같은 이야기를 다시 할 때 자기 자신은 세기에 넣지 않는다', () => {
    const { context } = world();
    context.progress.recordWin('guard', 0);
    startRoute(context, 'guard');
    expect(context.session.arcade).toEqual({ route: 'guard', fight: 1, losses: 0 });
    ROUTES[1].fights.forEach((_, fight) => context.progress.recordWin('guard', fight));
    expect(currentStrength(context)?.cpuTempo).toBe(0.85);
  });

  it('지면 같은 판에 다시 도전하고 진 횟수가 쌓이며, 이기면 뒷이야기로 간다', () => {
    const { context, scenes, id, pressed, tick } = world();
    Object.assign(context.input, { consumeDebugToggle: () => false });
    startRoute(context, 'guard');
    const finish = (winner: 0 | 1) => {
      const battle = scenes.at(-1) as unknown as { match: Match; spriteStage: unknown };
      battle.spriteStage = { sampleMotion: () => {}, step: () => {}, dispose: () => {} };
      battle.match.phase = 'matchOver';
      battle.match.matchWinner = winner;
      tick();
    };
    context.setScene(new BattleScene());
    finish(1);
    expect(id()).toBe('ResultScene');
    expect(context.session.arcade).toEqual({ route: 'guard', fight: 0, losses: 1 });
    expect(context.progress.fightIndex('guard')).toBe(0);
    tick(); pressed.add('confirm'); tick(); pressed.clear();
    expect(id()).toBe('BattleScene');
    finish(1);
    expect(currentStrength(context)?.cpuHealth).toBeLessThan(1);
    context.setScene(new BattleScene());
    finish(0);
    expect(id()).toBe('StoryScene');
    expect(context.progress.fightIndex('guard')).toBe(1);
  });

  it('확인은 글자를 먼저 다 보여 주고, 취소를 길게 누르면 건너뛴다', () => {
    const { context, pressed, held, tick } = world();
    const done = vi.fn();
    const scene = new StoryScene(PROLOGUE, done);
    context.setScene(scene);
    const look = scene as unknown as { index: number; started: boolean };
    tick(260);
    expect(look.started).toBe(true);
    pressed.add('confirm'); tick(); expect(look.index).toBeLessThanOrEqual(1);
    pressed.clear(); held.add('cancel'); tick(30); expect(done).not.toHaveBeenCalled();
    held.clear(); tick(); held.add('cancel'); tick(60);
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe('아케이드 처음부터', () => {
  const open = (storage = memory()) => {
    const progress = new ProgressStore(storage);
    progress.markPrologue();
    ROUTES[0].fights.forEach((_, fight) => progress.recordWin('power', fight));
    progress.recordWin('guard', 0);
    const all = world(progress);
    const press = (...keys: string[]) => keys.forEach((key) => { all.pressed.add(key); all.tick(); all.pressed.clear(); });
    all.context.setScene(new SettingsScene());
    // 맨 아래 '돌아가기' 바로 위.
    press('up', 'up', 'confirm');
    return { ...all, progress, storage, press };
  };
  it('네를 골라야만 지우고, 지운 기록은 다시 켜도 처음 상태다', () => {
    const { progress, storage, context, press } = open();
    context.settings.update({ sfxVolume: 0.3 });
    press('confirm');
    expect(progress.isCleared('power')).toBe(true);
    press('confirm', 'down', 'cancel');
    expect(progress.isCleared('power')).toBe(true);
    press('confirm', 'right', 'confirm');
    expect(progress.untouched).toBe(true);
    expect(context.settings.value.sfxVolume).toBe(0.3);
    const again = new ProgressStore(storage);
    expect(again.untouched).toBe(true);
    expect([...again.characters()]).toEqual([...STARTERS]);
    expect([...again.stages()]).toEqual(['jungle']);
  });
});

describe('대전 잠금', () => {
  const pick = (mode: 'cpu' | 'versus', unlockAll: boolean) => {
    const { context, pressed, tick, scenes } = world();
    context.session.mode = mode;
    context.settings.update({ unlockAll });
    context.setScene(new CharacterSelectScene());
    (scenes[0] as unknown as { picks: { cursor: number }[] }).picks[0].cursor = CHARACTERS.length - 1;
    for (let n = 0; n < 2; n++) { pressed.add('confirm'); tick(); pressed.clear(); tick(); }
    return (scenes[0] as unknown as { picks: { locked: boolean }[] }).picks[0].locked;
  };
  it('안 연 공룡은 1인·2인 대전에서 막히고, 모두 열기를 켜면 풀린다', () => {
    expect(pick('cpu', false)).toBe(false);
    expect(pick('cpu', true)).toBe(true);
    expect(pick('versus', false)).toBe(false);
    expect(pick('versus', true)).toBe(true);
  });
  it('모두 열기를 켜도 색은 도전과제를 채워야 쓴다', () => {
    const choose = (played: boolean): boolean => {
      const { context, pressed, tick, scenes } = world();
      context.session.mode = 'cpu';
      context.settings.update({ unlockAll: true });
      if (played) context.progress.recordFight(CHARACTERS[0].id, CHARACTERS[1].id, { plays: 1 });
      context.setScene(new CharacterSelectScene());
      const one = (scenes[0] as unknown as { picks: { cursor: number; skin: number; locked: boolean }[] }).picks[0];
      one.cursor = 0;
      pressed.add('confirm'); tick(); pressed.clear(); tick();
      one.skin = 1; // 레드: 1판 싸우기
      pressed.add('confirm'); tick(); pressed.clear(); tick();
      return one.locked;
    };
    expect([choose(false), choose(true)]).toEqual([false, true]);
  });
  it('내 공룡과 색을 정한 다음 컴퓨터 공룡을 직접 고르고, 뒤로는 한 걸음씩 물러난다', () => {
    const { context, pressed, tick, id, scenes } = world();
    context.session.mode = 'cpu';
    context.settings.update({ unlockAll: true });
    context.setScene(new CharacterSelectScene());
    const tap = (action: string): void => { pressed.add(action); tick(); pressed.clear(); tick(); };
    const picks = (scenes[0] as unknown as { picks: { cursor: number; locked: boolean }[] }).picks;
    picks[0].cursor = 4;
    tap('confirm'); tap('confirm');
    // 내 것을 정해도 컴퓨터가 마음대로 고르지 않고 기다린다.
    tick(120);
    expect([picks[0].locked, picks[1].locked, id()]).toEqual([true, false, 'CharacterSelectScene']);
    // 랜덤 칸에서 오른쪽으로 세 칸이면 세 번째 공룡이다.
    for (let n = 0; n < 3; n++) tap('right');
    expect([picks[0].cursor, picks[1].cursor]).toEqual([4, 2]);
    tap('confirm');
    expect(picks[1].locked).toBe(true);
    tap('cancel');
    expect([picks[0].locked, picks[1].locked]).toEqual([true, false]);
    tap('cancel');
    expect([picks[0].locked, id()]).toEqual([false, 'CharacterSelectScene']);
    tap('confirm'); tap('left'); tap('left'); tap('confirm');
    tick(240);
    expect([id(), ...context.session.characters]).toEqual(['StageSelectScene', CHARACTERS[4].id, CHARACTERS[0].id]);
  });
  it('컴퓨터 공룡도 안 연 것은 못 고른다', () => {
    const { context, pressed, tick, scenes } = world();
    context.session.mode = 'cpu';
    context.setScene(new CharacterSelectScene());
    const picks = (scenes[0] as unknown as { picks: { cursor: number; locked: boolean }[] }).picks;
    for (let n = 0; n < 3; n++) {
      if (n === 2) picks[1].cursor = CHARACTERS.length - 1;
      pressed.add('confirm'); tick(); pressed.clear(); tick();
    }
    expect([picks[0].locked, picks[1].locked]).toEqual([true, false]);
  });
  it('랜덤 상대도 열린 공룡 가운데서만 나온다', () => {
    for (let round = 0; round < 12; round++) {
      const { context, pressed, tick, id } = world();
      context.session.mode = 'cpu';
      context.setScene(new CharacterSelectScene());
      // 내 공룡, 내 색, 상대 공룡.
      for (let n = 0; n < 3; n++) { pressed.add('confirm'); tick(); pressed.clear(); tick(); }
      tick(120);
      expect(id()).toBe('StageSelectScene');
      expect(STARTERS).toContain(context.session.characters[0]);
      expect(STARTERS).toContain(context.session.characters[1]);
    }
  });
  it('랜덤은 1P·2P 모두 처음부터 가리키고, 열린 공룡과 경기장만 나온다', () => {
    for (let round = 0; round < 8; round++) {
      const { context, pressed, tick, id, scenes } = world();
      context.session.mode = 'versus';
      context.input.isPressed = (_player, action) => pressed.has(action);
      context.setScene(new CharacterSelectScene());
      // 공룡을 정하고, 이어서 원래 색 그대로 정한다.
      for (let n = 0; n < 2; n++) { pressed.add('confirm'); tick(); pressed.clear(); tick(); }
      // 누른 자리에서 바로 정해져 보이고, 잠깐 뒤에 넘어간다.
      const picked = [...context.session.characters];
      expect((scenes[0] as unknown as { picks: { cursor: number }[] }).picks.map((one) => CHARACTERS[one.cursor].id)).toEqual(picked);
      tick(30);
      expect(id()).toBe('CharacterSelectScene');
      // 진행자가 두 이름을 차례로 다 부른 다음 넘어간다.
      tick(60);
      expect(id()).toBe('StageSelectScene');
      const called = vi.mocked(context.audio.playSfx).mock.calls.map(([sound]) => sound).filter((sound) => sound.startsWith('name_'));
      expect(called).toEqual(picked.map((one) => `name_${one}`));
      expect(context.session.characters).toEqual(picked);
      for (const one of context.session.characters) expect(STARTERS).toContain(one);
      pressed.add('confirm'); tick(); pressed.clear(); tick(70);
      expect(id()).toBe('VsScene');
      expect(context.session.stage).toBe('jungle');
    }
  });
  it('경기장은 아래로 내려가 직접 고르고 위로 올라가 랜덤으로 돌아온다', () => {
    const { context, pressed, tick, scenes } = world();
    context.settings.update({ unlockAll: true });
    context.setScene(new StageSelectScene());
    const at = (key: string) => { pressed.add(key); tick(); pressed.clear(); return (scenes[0] as unknown as { cursor: number }).cursor; };
    expect([at('down'), at('right'), at('up'), at('down'), at('left')]).toEqual([0, 1, STAGES.length, 1, 0]);
  });
  it.each(['cpu', 'versus'] as const)('안 연 경기장은 고를 수 없다(%s)', (mode) => {
    const { context, pressed, tick, id, scenes } = world();
    context.session.mode = mode;
    context.setScene(new StageSelectScene());
    (scenes[0] as unknown as { cursor: number }).cursor = 1;
    pressed.add('confirm'); tick();
    expect(id()).toBe('StageSelectScene');
  });
});
