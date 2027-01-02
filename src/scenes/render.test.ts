import { describe, expect, it, vi } from 'vitest';
import type { Match, MatchEvent } from '../combat/Match';
import { AudioManager } from '../audio/AudioManager';
import type { GameContext } from '../core/GameContext';
import { ProgressStore } from '../core/progress';
import { createSession } from '../core/session';
import { SettingsStore } from '../core/settings';
import type { AssetLoader } from '../rendering/AssetLoader';
import { EffectSystem } from '../rendering/effects';
import type { InputManager } from '../input/InputManager';
import { BattleScene } from './BattleScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { DexScene } from './DexScene';
import { ModeScene } from './ModeScene';
import { ResultScene } from './ResultScene';
import { SettingsScene } from './SettingsScene';
import { StageSelectScene } from './StageSelectScene';
import { TitleScene } from './TitleScene';
import { VsScene } from './VsScene';

/** 그리기 호출을 모두 삼키는 가짜 2D 컨텍스트(렌더 경로가 예외 없이 도는지만 본다). */
function fakeContext(): CanvasRenderingContext2D {
  const target: Record<string, unknown> = {};
  return new Proxy(target, {
    get: (store, property) => {
      if (property in store) return store[property as string];
      // 그라디언트·패턴처럼 객체를 돌려주는 호출은 addColorStop 등을 가진 빈 객체로.
      if (typeof property === 'string' && /^create/.test(property)) return () => ({ addColorStop: () => {} });
      return () => {};
    },
    set: (store, property, value) => {
      store[property as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function fakeInput(): InputManager {
  return {
    anyPressed: () => false,
    anyHeld: () => false,
    isPressed: () => false,
    isHeld: () => false,
    isReleased: () => false,
    padIndex: () => null,
    consumeDebugToggle: () => false,
    requestPause: () => {},
    resume: () => {},
    resetEdges: () => {},
    setKeyMapping: () => {},
    currentKeyMapping: {},
    captureNextKey: () => {},
    cancelKeyCapture: () => {},
    isCapturingKey: false,
    rumble: () => {},
    rumbleAll: () => {},
  } as unknown as InputManager;
}

/** 네트워크·이미지 없이 도는 가짜 에셋 로더. */
function fakeAssets(): AssetLoader {
  return {
    resolve: (path: string) => path,
    image: () => null,
    loadImage: async () => null,
    loadJson: async () => null,
    loadImages: async () => {},
    missingFiles: [],
  } as unknown as AssetLoader;
}

function makeContext(): GameContext {
  return {
    input: fakeInput(),
    session: createSession(),
    progress: new ProgressStore(null),
    assets: fakeAssets(),
    audio: new AudioManager('./', () => null),
    settings: new SettingsStore(null),
    setScene: () => {},
    requestPause: () => {},
  };
}

const W = 1920;
const H = 1080;

describe('화면 렌더 스모크 (프롬프트 6)', () => {
  it('battle and restart always use the dot duel rules; impact audio uses reviewed gain', () => {
    const context = makeContext();
    const play = vi.spyOn(context.audio, 'playSfx');
    for (let restart = 0; restart < 2; restart++) {
      const scene = new BattleScene(); scene.enter(context);
      const internals = scene as unknown as { match: Match; consumeMatchEvents(y: number, shake: boolean, vibration: boolean): void };
      expect(internals.match.fighters.every(f => f.impactTiming && f.duel)).toBe(true);
      const base = { x: 500, y: -100, direction: 1, kind: 'light', player: 1 } as const;
      vi.spyOn(internals.match, 'consumeEvents').mockReturnValue([
        { ...base, type: 'hit' }, { ...base, type: 'guard' },
      ] as MatchEvent[]);
      internals.consumeMatchEvents(880, false, false);
      expect(play).toHaveBeenCalledWith('light_review', 1);
      expect(play).toHaveBeenCalledWith('guard', 0.8);
      play.mockClear();
      vi.spyOn(internals.match, 'consumeEvents').mockReturnValue([]);
      internals.consumeMatchEvents(880, false, false);
      expect(play).not.toHaveBeenCalled();
    }
  });
  it('시간이 다 된 라운드는 K.O. 소리 대신 타임업으로 알리고, 쓰러뜨린 라운드만 K.O.다', () => {
    for (const byTime of [true, false]) {
      const context = makeContext(), scene = new BattleScene();
      const play = vi.spyOn(context.audio, 'playSfx');
      scene.enter(context);
      const inside = scene as unknown as { match: Match; spriteStage: unknown };
      // 그림 재생기 대신 아무것도 안 그리는 것을 끼워 경기만 돌린다.
      inside.spriteStage = { effects: true, cornerPan: 0, step: () => {}, sampleMotion: () => {}, contact: () => undefined };
      const { match } = inside;
      match.phase = 'fight';
      scene.update(1 / 60, context);
      match.p2.health = byTime ? match.p2.health / 2 : 0;
      match.timerFrames = 1;
      play.mockClear();
      const heard = () => play.mock.calls.map(([id]) => id);
      for (let i = 0; i < 3; i++) scene.update(1 / 60, context);
      expect(match.timedOut).toBe(byTime);
      expect(['ann_timeup', 'ko', 'ann_ko', 'roar'].filter((id) => heard().includes(id))).toEqual(byTime ? ['ann_timeup'] : ['ko', 'ann_ko', 'roar']);
      // 포효는 '타임업!'을 다 외친 다음에 한 번만 한다.
      for (let i = 0; i < 100; i++) scene.update(1 / 60, context);
      expect(heard().filter((id) => id === 'roar')).toHaveLength(1);
    }
  });

  it('모든 화면이 예외 없이 그려진다', () => {
    const context = makeContext();
    const g = fakeContext();

    const scenes = [
      new TitleScene(),
      new ModeScene(),
      new DexScene(),
      new CharacterSelectScene(),
      new StageSelectScene(),
      new VsScene(),
      new BattleScene(),
      new ResultScene(0),
      new SettingsScene(),
    ];

    for (const scene of scenes) {
      expect(() => {
        scene.enter(context);
        scene.render(g, W, H);
      }, `${scene.constructor.name} 렌더 실패`).not.toThrow();
    }
  });

  it('설정의 키 재지정 화면도 그려진다', () => {
    const context = makeContext();
    const scene = new SettingsScene();
    scene.enter(context);
    (scene as unknown as { mode: string }).mode = 'keys';
    expect(() => scene.render(fakeContext())).not.toThrow();
  });

  it('이펙트 시스템은 화면 좌표로 예외 없이 그려진다', () => {
    const effects = new EffectSystem(() => 0.5);
    effects.spawnDust(900, 700, 6);
    effects.spawnShockwave(900, 700);
    effects.spawnFeathers(900, 700);
    effects.spawnStars(900, 600, 6);
    expect(() => effects.render(fakeContext())).not.toThrow();
  });
});
