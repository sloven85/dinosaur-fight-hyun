import type { AudioElementLike } from './AudioManager';

/**
 * 소리를 직접 받아 풀어서 트는 Web Audio 재생기.
 *
 * 아이패드·아이폰의 사파리는 <audio>를 손가락으로 직접 틀기 전에는 파일을 받지도, "다 받았다"고
 * 알리지도 않아 음악이 영영 시작되지 않는다. Web Audio는 첫 터치에 한 번만 깨우면 된다.
 */

/** 풀어 둔 곡은 하나에 십여 MB라 최근 몇 곡만 들고 있는다. 효과음은 작아서 모두 둔다. */
const KEEP_SONGS = 3;
/** 막 깨우는 중이면 이 시간(ms) 안에 깨어났을 때만 효과음을 낸다(밀린 소리가 한꺼번에 터지지 않게). */
const LATE_MS = 300;

export class SoundDeck {
  private readonly buffers = new Map<string, Promise<AudioBuffer>>();
  private readonly ready = new Map<string, AudioBuffer>();

  constructor(readonly context: AudioContext) {}

  static create(): SoundDeck | null {
    if (typeof AudioContext === 'undefined') return null;
    try {
      const deck = new SoundDeck(new AudioContext());
      // 사파리는 무음 모드에서 Web Audio만 끈다. 음악 앱처럼 들리게 한다(다른 브라우저에는 없는 값).
      const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
      if (session) session.type = 'playback';
      return deck;
    } catch {
      return null;
    }
  }

  /** 첫 터치, 그리고 전화·화면 잠금 뒤에 멈춘 소리를 다시 깨운다. */
  wake(): void {
    if (this.context.state !== 'running') void this.context.resume().catch(() => undefined);
  }

  /** 게임을 안 보는 동안에는 멈춘다. */
  sleep(): void {
    void this.context.suspend().catch(() => undefined);
  }

  get(src: string): AudioBuffer | undefined {
    const buffer = this.ready.get(src);
    if (buffer) { this.ready.delete(src); this.ready.set(src, buffer); }
    return buffer;
  }

  load(src: string): Promise<AudioBuffer> {
    let job = this.buffers.get(src);
    if (!job) {
      job = (async () => {
        const response = await fetch(src);
        if (!response.ok) throw new Error(`${response.status}`);
        const buffer = await this.context.decodeAudioData(await response.arrayBuffer());
        this.ready.set(src, buffer);
        this.trim();
        return buffer;
      })();
      this.buffers.set(src, job);
      // 끊겨서 못 받았으면 다음에 다시 받는다.
      job.catch(() => this.buffers.delete(src));
    }
    return job;
  }

  private trim(): void {
    const songs = [...this.ready.keys()].filter((src) => src.includes('/bgm/'));
    for (const src of songs.slice(0, -KEEP_SONGS)) { this.ready.delete(src); this.buffers.delete(src); }
  }

  sound(src: string): AudioElementLike { return new WebSound(this, src); }
}

/** 소리 하나. 늘 처음부터 튼다. */
class WebSound implements AudioElementLike {
  loop = false;
  private readonly gain: GainNode;
  private readonly listeners: (() => void)[] = [];
  private node: AudioBufferSourceNode | null = null;
  private wanted = false;
  private preloadValue = 'none';

  constructor(private readonly deck: SoundDeck, readonly src: string) {
    this.gain = deck.context.createGain();
    this.gain.connect(deck.context.destination);
  }

  get volume(): number { return this.gain.gain.value; }
  set volume(value: number) { this.gain.gain.value = value; }

  get preload(): string { return this.preloadValue; }
  set preload(value: string) {
    this.preloadValue = value;
    if (value === 'auto') this.load();
  }

  get currentTime(): number { return 0; }
  set currentTime(_zero: number) { this.cut(); }

  addEventListener(type: string, listener: () => void): void {
    if (type === 'loadeddata') this.listeners.push(listener);
  }

  load(): void {
    // 못 받으면 무음으로 둔다.
    void this.deck.load(this.src).then(() => this.listeners.splice(0).forEach((tell) => tell()), () => undefined);
  }

  async play(): Promise<void> {
    if (this.node) return;
    this.wanted = true;
    const { context } = this.deck;
    if (!this.loop && context.state !== 'running') {
      const asked = performance.now();
      await context.resume().catch(() => undefined);
      if (performance.now() - asked > LATE_MS) return;
    }
    const buffer = this.deck.get(this.src) ?? await this.deck.load(this.src).catch(() => null);
    if (!buffer || !this.wanted || this.node) return;
    const node = context.createBufferSource();
    node.buffer = buffer;
    node.loop = this.loop;
    node.connect(this.gain);
    node.onended = () => { if (this.node === node) this.node = null; };
    this.node = node;
    node.start();
  }

  pause(): void {
    this.wanted = false;
    this.cut();
  }

  private cut(): void {
    const node = this.node;
    this.node = null;
    if (node) { node.onended = null; node.stop(); node.disconnect(); }
  }
}
