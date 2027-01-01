import { setLanguage } from '../i18n';
import { describe, expect, it } from 'vitest';
import { AudioManager, MUSIC_DUCKED, MUSIC_LEVEL, type AudioElementLike } from './AudioManager';
import { AUDIO_TRACKS, trackById } from './tracks';

/** 트랙 id가 쓰는 요소(같은 파일을 여러 id가 같이 쓴다). */
function elementFor(created: FakeAudio[], id: string): FakeAudio {
  const path = trackById(id)?.path ?? '';
  const found = created.find((e) => e.src.endsWith(path));
  if (!found) throw new Error(`no element for ${id}`);
  return found;
}

class FakeAudio implements AudioElementLike {
  src: string;
  volume = 1;
  loop = false;
  preload = '';
  currentTime = 0;
  playCalls = 0;
  pauseCalls = 0;
  playResult: Promise<void> = Promise.resolve();
  private readonly listeners = new Map<string, Set<() => void>>();

  constructor(src: string) {
    this.src = src;
  }

  play(): Promise<void> {
    this.playCalls += 1;
    return this.playResult;
  }

  pause(): void {
    this.pauseCalls += 1;
  }

  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set<() => void>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  emit(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

function collectFactory(): { created: FakeAudio[]; factory: (src: string) => FakeAudio } {
  const created: FakeAudio[] = [];
  const factory = (src: string): FakeAudio => {
    const element = new FakeAudio(src);
    created.push(element);
    return element;
  };
  return { created, factory };
}

describe('사운드 매니저 (프롬프트 6)', () => {
  it('review gain applies to all three pooled voices without changing the default', () => {
    const { created, factory } = collectFactory();
    const audio = new AudioManager('./', factory);
    audio.preload();
    for (const element of created) element.emit('loadeddata');
    audio.unlock();
    for (let i = 0; i < 3; i++) audio.playSfx('heavy', 0.25);
    const played = created.filter(element => element.playCalls > 0);
    expect(played).toHaveLength(3);
    for (const element of played) expect(element.volume).toBe(0.2);
    audio.playSfx('heavy');
    expect(played[0].volume).toBe(0.8);
  });
  it('음원이 없으면(null 팩토리) 무음으로 진행하고 예외를 던지지 않는다', () => {
    const audio = new AudioManager('./', () => null);
    audio.preload();
    expect(audio.hasSources).toBe(false);
    expect(audio.status).toBe('locked');

    audio.unlock();
    expect(audio.status).toBe('silent');
    expect(() => audio.playSfx('light')).not.toThrow();
  });

  it('음원 목록마다 요소를 만들고 로드 전에는 재생하지 않는다', () => {
    const { created, factory } = collectFactory();
    const audio = new AudioManager('./', factory);
    audio.preload();

    // 파일마다 요소 하나(같은 파일을 쓰는 id끼리는 같이 쓴다).
    expect(created).toHaveLength(new Set(AUDIO_TRACKS.map((t) => t.path)).size);
    audio.unlock();
    // 아직 loadeddata가 없으므로 무음 상태다.
    expect(audio.status).toBe('silent');
    audio.playSfx('light');
    expect(created[0].playCalls).toBe(0);
  });

  it('음원이 준비되면 재생하고, 음량 설정이 모든 요소에 적용된다', () => {
    const { created, factory } = collectFactory();
    const audio = new AudioManager('./', factory);
    audio.preload();
    audio.setVolume(0.4);
    audio.unlock();

    const light = elementFor(created, 'light');
    light.emit('loadeddata');

    expect(audio.status).toBe('ready');
    expect(audio.readySourceCount).toBeGreaterThanOrEqual(1);
    audio.playSfx('light');
    expect(light.playCalls).toBe(1);
    expect(light.volume).toBeCloseTo(0.4, 5);
    expect(created[0].volume).toBeCloseTo(0.4 * MUSIC_LEVEL, 5); // 음악은 효과음보다 작게 깔린다
  });

  it('재생이 막히면 소리 켜기 버튼이 다시 필요해진다', async () => {
    const { created, factory } = collectFactory();
    const audio = new AudioManager('./', factory);
    audio.preload();
    audio.unlock();

    const light = elementFor(created, 'light');
    light.emit('canplaythrough');
    light.playResult = Promise.reject(new Error('자동재생 차단'));
    audio.playSfx('light');

    await Promise.resolve();
    await Promise.resolve();
    expect(audio.needsUnlock).toBe(true);
    expect(audio.status).toBe('locked');
  });

  it('BGM은 잠금 상태에서 예약됐다가 unlock 때 재생된다', () => {
    const { created, factory } = collectFactory();
    const audio = new AudioManager('./', factory);
    audio.preload();

    const battle = elementFor(created, 'battle');
    battle.emit('loadeddata');

    audio.playBgm('battle'); // 아직 잠김 → 예약만
    expect(battle.playCalls).toBe(0);

    audio.unlock();
    expect(battle.playCalls).toBe(1);
    expect(battle.loop).toBe(true);
  });
  it('배경음은 한 곡만 난다: 다른 곡을 틀면 앞 곡이 꺼지고, 같은 파일이면 이어진다', () => {
    const { created, factory } = collectFactory();
    const audio = new AudioManager('./', factory);
    audio.preload();
    const jungle = elementFor(created, 'bgm_jungle'), swamp = elementFor(created, 'bgm_swamp');
    jungle.emit('loadeddata'); swamp.emit('loadeddata');
    audio.unlock();
    audio.playBgm('bgm_jungle');
    jungle.currentTime = 7;
    audio.playBgm('bgm_jungle_snow');
    expect([jungle.pauseCalls, jungle.currentTime]).toEqual([0, 7]);
    swamp.currentTime = 9;
    audio.playBgm('bgm_swamp');
    expect([jungle.pauseCalls, swamp.playCalls, swamp.currentTime]).toEqual([1, 1, 0]);
  });
  it('음악만 꺼도 효과음 크기는 그대로다', () => {
    const { created, factory } = collectFactory();
    const audio = new AudioManager('./', factory);
    audio.preload();
    audio.setVolume(0.6, 0);
    expect([elementFor(created, 'title').volume, elementFor(created, 'ko').volume]).toEqual([0, 0.6]);
    audio.duckBgm(true);
    expect(elementFor(created, 'title').volume).toBe(0);
  });
  it('경기장 곡은 처음에 받지 않고, 틀거나 미리 부를 때 받는다', () => {
    const { created, factory } = collectFactory();
    const audio = new AudioManager('./', factory);
    audio.preload(true);
    audio.playBgm('title');
    const at = (id: string) => elementFor(created, id).preload;
    expect(at('title')).toBe('none');
    audio.startLoading();
    expect([at('title'), at('ko'), at('bgm_swamp'), at('bgm_cave')]).toEqual(['auto', 'auto', 'none', 'none']);
    audio.prepareBgm('bgm_swamp');
    audio.playBgm('bgm_cave');
    expect([at('bgm_swamp'), at('bgm_cave'), at('bgm_desert')]).toEqual(['auto', 'auto', 'none']);
  });
  it('음악은 효과음보다 작게 깔리고, 큰 장면에서만 더 줄었다가 돌아온다', () => {
    const { created, factory } = collectFactory();
    const audio = new AudioManager('./', factory);
    audio.preload();
    audio.setVolume(0.5);
    const song = elementFor(created, 'bgm_lagoon'), hit = elementFor(created, 'light');
    expect([song.volume, hit.volume]).toEqual([0.5 * MUSIC_LEVEL, 0.5]);
    hit.volume = 0.2;
    audio.duckBgm(true);
    expect([song.volume, hit.volume]).toEqual([0.5 * MUSIC_DUCKED, 0.2]);
    audio.duckBgm(false);
    expect(song.volume).toBe(0.5 * MUSIC_LEVEL);
    expect(elementFor(created, 'victory').loop).toBe(false);
  });
  it('실제로 있는 음원 목록이 주어지면 목록 밖 트랙은 요청하지 않는다(404 방지)', () => {
    const { created, factory } = collectFactory();
    const audio = new AudioManager('./', factory, new Set(['assets/audio/sfx/ko_bell.mp3']));
    audio.preload();

    expect(created).toHaveLength(1);
    expect(created[0].src).toBe('./assets/audio/sfx/ko_bell.mp3');
    audio.unlock();
    expect(audio.status).toBe('silent');
    expect(() => audio.playSfx('light')).not.toThrow();
    expect(() => audio.playBgm('battle')).not.toThrow();
  });

  it('빈 음원 목록이면 아무것도 요청하지 않고 무음으로 진행한다', () => {
    const { created, factory } = collectFactory();
    const audio = new AudioManager('./', factory, new Set());
    audio.preload();

    expect(created).toHaveLength(0);
    audio.unlock();
    expect(audio.status).toBe('silent');
  });

  it('진행자 목소리는 고른 언어로 나온다', () => {
    const played: string[] = [];
    const audio = new AudioManager('./', (path) => {
      const element = new FakeAudio(path);
      element.play = () => { played.push(path); return Promise.resolve(); };
      return element;
    });
    audio.preload(true);
    audio.startLoading();
    audio.unlock();
    const say = (): void => { audio.playSfx('ann_fight'); audio.playSfx('light'); };
    for (const element of (audio as unknown as { elements: Map<string, FakeAudio> }).elements.values()) element.emit('loadeddata');
    say();
    setLanguage('en');
    say();
    setLanguage('es');
    say();
    setLanguage('pt');
    say();
    setLanguage('de');
    say();
    setLanguage('fr');
    say();
    setLanguage('ja');
    say();
    setLanguage('zh');
    say();
    setLanguage('tw');
    say();
    setLanguage('ko');
    expect(played.filter((path) => path.includes('voice'))).toEqual(['./assets/audio/voice/fight.mp3', './assets/audio/voice/en/fight.mp3', './assets/audio/voice/es/fight.mp3', './assets/audio/voice/pt/fight.mp3', './assets/audio/voice/de/fight.mp3', './assets/audio/voice/fr/fight.mp3', './assets/audio/voice/ja/fight.mp3', './assets/audio/voice/zh/fight.mp3', './assets/audio/voice/zh/fight.mp3']);
  });
});
