import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from './AudioManager';
import { SoundDeck } from './WebSound';

/** 아이패드처럼 손가락이 닿기 전에는 깨어나지 않는 소리 장치. */
class FakeContext {
  state = 'suspended';
  touched = false;
  destination = {};
  started: { loop: boolean; src: string; stopped: boolean }[] = [];
  createGain() { return { gain: { value: 1 }, connect() {} }; }
  createBufferSource() {
    const note = { loop: false, src: '', stopped: false };
    const { started } = this;
    return {
      set loop(v: boolean) { note.loop = v; },
      set buffer(v: { src: string }) { note.src = v.src; },
      onended: null, connect() {}, disconnect() {},
      start() { started.push(note); }, stop() { note.stopped = true; },
    };
  }
  async decodeAudioData(data: unknown) { return data; }
  resume(): Promise<void> {
    if (!this.touched) return new Promise(() => {});
    this.state = 'running';
    return Promise.resolve();
  }
  async suspend() { this.state = 'suspended'; }
}

const settle = async (): Promise<void> => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
let context: FakeContext, deck: SoundDeck, audio: AudioManager, asked: string[];

beforeEach(() => {
  asked = [];
  vi.stubGlobal('fetch', async (src: string) => { asked.push(src); return { ok: true, arrayBuffer: async () => ({ src }) }; });
  context = new FakeContext();
  deck = new SoundDeck(context as unknown as AudioContext);
  audio = new AudioManager('./', (src) => deck.sound(src));
  audio.preload(true);
});
afterEach(() => vi.unstubAllGlobals());

const playing = (): string[] => context.started.filter((note) => !note.stopped).map((note) => note.src);

describe('Web Audio 재생', () => {
  it('손대기 전에도 음악을 받아 두고, 첫 터치 뒤에 튼다', async () => {
    audio.playBgm('title');
    audio.startLoading();
    await settle();
    expect(asked.some((src) => src.includes('/bgm/title'))).toBe(true);
    expect(playing()).toEqual([]);
    context.touched = true;
    deck.wake();
    audio.unlock();
    await settle();
    expect(context.state).toBe('running');
    expect(playing()).toEqual([expect.stringContaining('/bgm/title')]);
    expect(context.started[0].loop).toBe(true);
  });

  it('같은 곡은 겹치지 않고, 다른 곡으로 바꾸면 앞 곡이 멈춘다', async () => {
    context.touched = true;
    deck.wake();
    audio.unlock();
    audio.startLoading();
    for (const id of ['title', 'title', 'story']) { audio.playBgm(id); await settle(); }
    expect(context.started).toHaveLength(2);
    expect(playing()).toEqual([expect.stringContaining('/bgm/story')]);
  });

  it('받는 중에 다른 곡으로 넘어가면 늦게 온 곡은 틀지 않는다', async () => {
    context.touched = true;
    deck.wake();
    audio.unlock();
    audio.startLoading();
    audio.playBgm('title');
    audio.playBgm('story');
    await settle();
    expect(playing()).toEqual([expect.stringContaining('/bgm/story')]);
  });

  it('효과음은 깨어 있을 때 겹쳐 울린다', async () => {
    context.touched = true;
    deck.wake();
    audio.unlock();
    audio.startLoading();
    await settle();
    audio.playSfx('ko');
    await settle();
    expect(context.started.length).toBeGreaterThan(0);
  });

  it('곡은 최근 몇 곡만 들고 있고, 버린 곡도 다시 틀 수 있다', async () => {
    context.touched = true;
    deck.wake();
    audio.unlock();
    audio.startLoading();
    for (const id of ['title', 'story', 'bgm_jungle', 'bgm_lagoon', 'bgm_cave', 'title']) { audio.playBgm(id); await settle(); }
    expect(playing()).toEqual([expect.stringContaining('/bgm/title')]);
    expect(asked.filter((src) => src.includes('/bgm/title'))).toHaveLength(2);
  });

  it('깨어날 수 없을 때의 효과음은 나중에 몰아서 울리지 않는다', async () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
    const bite = deck.sound('sfx/a.mp3');
    let wakeUp = (): void => {};
    context.resume = () => new Promise<void>((resolve) => { wakeUp = resolve; });
    void bite.play();
    clock.mockReturnValue(5000);
    wakeUp();
    await settle();
    expect(context.started).toHaveLength(0);
    clock.mockRestore();
  });
});
