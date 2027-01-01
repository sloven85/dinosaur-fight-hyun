import type { PlayerIndex } from '../input/InputManager';

/** 상대 기기와 이어진 길. 보낸 순서대로, 빠짐없이 도착한다고 본다. */
export interface Link {
  send(data: unknown): void;
  close(): void;
  onData: (data: unknown) => void;
  onClose: () => void;
}

export interface Hello {
  /** 코드가 다르면 계산이 어긋나므로 같은 버전끼리만 이어진다. */
  version: string;
  /** 이 기기에서 연 공룡과 경기장. 둘 중 한 명만 열었어도 함께 쓴다. */
  open: readonly string[];
  /** 이 기기의 사람이 정한 이름(없으면 빈칸). */
  name: string;
}

/** 첫 인사에서 왕복 시간을 재는 횟수. */
const PINGS = 7;
const TICK_MS = 1000 / 60;
/** 누른 버튼을 몇 틱 뒤에 쓸지의 범위. 클수록 덜 끊기지만 늦게 반응한다. */
const MIN_DELAY = 3, MAX_DELAY = 9;
/** 경기가 서로 같은지 맞춰 보는 간격(틱)과 봐줄 차이. 기종마다 소수점 끝자리가 조금 다를 수 있다. */
const CHECK_EVERY = 30, CHECK_SLACK = 1;
/** 내가 앞서 있으면 이만큼(틱)에 한 번 쉬어 상대와 발을 맞춘다. */
const PACE_EVERY = 20;
/** 상대 소식이 이만큼(ms) 없으면 끊긴 것으로 본다. 그림을 받는 동안은 더 기다린다. */
const LOST_MS = 20_000, LOADING_MS = 45_000, HELLO_MS = 15_000;
const BYE_MS = 1500;

export const NET_LOST = '연결이 끊어졌어요';
export const NET_LEFT = '상대가 나갔어요';
export const NET_VERSION = '두 기기 모두 새로고침한 다음 다시 이어 주세요';
export const NET_APART = '두 화면이 서로 달라져서 그만해요. 다시 이어 주세요';

/** 한 화면(장면) 동안 주고받은 것. 상대가 먼저 다음 화면으로 갔을 수 있어 화면 번호마다 따로 담는다. */
interface Epoch { inputs: Map<number, number>; checks: Map<number, number[]>; ready: boolean }

const count = (value: unknown, max = 2 ** 31): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < max;

/**
 * 두 기기 대전. 누른 버튼만 주고받고 경기는 각자 똑같이 계산한다.
 * 화면이 바뀔 때마다 둘 다 준비되기를 기다렸다가, 양쪽 버튼이 모두 모인 틱만 진행한다.
 */
export class NetPlay {
  readonly me: PlayerIndex;
  /** 인사를 마치고 함께 시작해도 되는지. */
  started = false;
  seed = 0;
  private theirName = '';
  delay = MIN_DELAY;
  /** 지금 화면에서 진행한 틱 수. */
  tick = 0;

  private epoch = 0;
  private readonly epochs = new Map<number, Epoch>();
  private readonly mine = new Map<number, number>();
  private readonly myChecks = new Map<number, number[]>();
  private sentUpTo = 0;
  private sentReady = false;
  /** 내가 상대보다 얼마나 앞서 있는지(틱, 천천히 따라가는 평균). */
  private ahead = 0;
  private pacedAt = -1;
  private open = new Set<string>();
  private greeted = false;
  private readonly trips: number[] = [];
  private pingAt = 0;
  private heardAt: number;
  private reason: string | null = null;
  private closing: string | null = null;
  private left = false;

  constructor(
    private readonly link: Link,
    host: boolean,
    private readonly hello: Hello,
    private readonly now: () => number = () => performance.now(),
    private readonly roll: () => number = Math.random,
  ) {
    this.me = host ? 0 : 1;
    this.heardAt = now();
    link.onData = (data) => this.receive(data);
    // 이미 받아 둔 버튼까지는 마저 진행하고 끝낸다.
    link.onClose = () => { this.closing ??= NET_LOST; };
    this.send('hello', hello.version, [...hello.open], hello.name);
  }

  /** 끝난 이유. 아직 이어져 있으면 null. */
  get over(): string | null {
    if (!this.reason) {
      const silent = this.now() - this.heardAt;
      if (!this.started && (this.closing || silent > HELLO_MS)) this.reason = this.closing ?? NET_LOST;
    }
    return this.reason;
  }

  /** 화면에 적을 이름. 안 정했으면 나·상대. */
  nameOf(player: PlayerIndex): string {
    return player === this.me ? this.hello.name || '나' : this.theirName || '상대';
  }

  isOpen(id: string): boolean {
    return this.open.has(id);
  }

  /** 새 화면으로 넘어갔다. 여기서부터 틱을 0부터 다시 센다. */
  beginScene(): void {
    this.epochs.delete(this.epoch);
    this.epoch += 1;
    this.tick = this.sentUpTo = 0;
    this.sentReady = false;
    this.ahead = 0;
    this.pacedAt = -1;
    this.mine.clear();
    this.myChecks.clear();
  }

  /**
   * 한 틱을 나아갈 수 있으면 두 사람의 버튼을, 아직이면 null을 준다.
   * sample은 지금 내가 누른 버튼을 읽는 함수로, 보낼 차례가 된 틱에만 한 번 부른다.
   */
  advance(sceneReady: boolean, sample: () => number): [number, number] | null {
    if (this.reason) return null;
    if (sceneReady && !this.sentReady) {
      this.sentReady = true;
      this.send('ready', this.epoch);
    }
    const theirs = this.epochOf(this.epoch);
    if (!this.sentReady || !theirs.ready) return this.stall(LOADING_MS);

    // 한쪽이 늘 앞서가면 그쪽만 자꾸 끊긴다. 앞선 쪽이 한 번씩 쉬어 준다.
    if (this.ahead >= 1.5 && this.tick - this.pacedAt >= PACE_EVERY) {
      this.pacedAt = this.tick;
      return null;
    }
    if (this.sentUpTo <= this.tick) {
      const mask = sample();
      this.mine.set(this.tick + this.delay, mask);
      this.send('input', this.epoch, this.tick + this.delay, mask, theirs.inputs.size);
      this.sentUpTo = this.tick + 1;
    }
    // 처음 몇 틱은 아직 도착할 버튼이 없다.
    const early = this.tick < this.delay;
    const other = early ? 0 : theirs.inputs.get(this.tick);
    if (other === undefined) return this.stall(LOST_MS);
    const own = this.mine.get(this.tick) ?? 0;
    this.mine.delete(this.tick);
    theirs.inputs.delete(this.tick);
    this.tick += 1;
    return this.me === 0 ? [own, other] : [other, own];
  }

  /** 한 번씩 경기의 주요 숫자를 서로 맞춰 본다. */
  check(state: () => number[]): void {
    if (!this.tick || this.tick % CHECK_EVERY) return;
    const value = state();
    this.myChecks.set(this.tick, value);
    this.send('check', this.epoch, this.tick, value);
    this.compare();
  }

  /** 내가 먼저 나간다. 마지막 버튼이 도착할 시간을 주고 닫는다. */
  leave(): void {
    if (this.left) return;
    this.left = true;
    this.reason ??= NET_LEFT;
    this.send('bye');
    this.link.onData = () => undefined;
    this.link.onClose = () => undefined;
    setTimeout(() => this.link.close(), BYE_MS);
  }

  private stall(patience: number): null {
    if (this.closing) this.reason = this.closing;
    else if (this.now() - this.heardAt > patience) this.reason = NET_LOST;
    return null;
  }

  private epochOf(number: number): Epoch {
    let one = this.epochs.get(number);
    if (!one) this.epochs.set(number, one = { inputs: new Map(), checks: new Map(), ready: false });
    return one;
  }

  private compare(): void {
    const { checks } = this.epochOf(this.epoch);
    for (const [tick, value] of this.myChecks) {
      const other = checks.get(tick);
      if (other === undefined) continue;
      if (other.length !== value.length || value.some((one, i) => !(Math.abs(one - other[i]) <= CHECK_SLACK))) this.reason ??= NET_APART;
      this.myChecks.delete(tick);
      checks.delete(tick);
    }
  }

  private send(...message: unknown[]): void {
    try { this.link.send(message); } catch { this.closing ??= NET_LOST; }
  }

  private receive(data: unknown): void {
    if (!Array.isArray(data)) return;
    this.heardAt = this.now();
    const [kind, a, b, c, d] = data as unknown[];
    switch (kind) {
      case 'hello':
        if (this.greeted) return;
        this.greeted = true;
        if (a !== this.hello.version) { this.reason ??= NET_VERSION; return; }
        this.open = new Set([...this.hello.open, ...(Array.isArray(b) ? b.slice(0, 100).filter((id): id is string => typeof id === 'string') : [])]);
        this.theirName = typeof c === 'string' ? [...c].slice(0, 10).join('') : '';
        if (this.me === 0) this.ping();
        return;
      case 'ping': this.send('pong'); return;
      case 'pong':
        if (this.me !== 0 || this.started) return;
        this.trips.push(this.now() - this.pingAt);
        if (this.trips.length < PINGS) this.ping();
        else this.go();
        return;
      case 'go':
        if (this.me !== 1 || this.started || !count(a, 2 ** 32) || !count(b, MAX_DELAY + 1) || b < MIN_DELAY) return;
        this.seed = a;
        this.delay = b;
        this.started = true;
        return;
      case 'ready': if (this.near(a)) this.epochOf(a).ready = true; return;
      case 'input': 
        if (!this.near(a) || !count(b) || !count(c, 2 ** 22)) return;
        this.epochOf(a).inputs.set(b, c);
        if (a === this.epoch && count(d)) this.ahead += (d - this.epochOf(a).inputs.size - this.ahead) * 0.1;
        return;
      case 'check':
        if (!this.near(a) || !count(b) || !Array.isArray(c)) return;
        this.epochOf(a).checks.set(b, c.slice(0, 32).map(Number));
        this.compare();
        return;
      case 'bye': this.closing = NET_LEFT; return;
    }
  }

  /** 지금 화면이나 바로 다음 화면 이야기만 받는다. */
  private near(epoch: unknown): epoch is number {
    return count(epoch) && epoch >= this.epoch && epoch <= this.epoch + 2;
  }

  private ping(): void {
    this.pingAt = this.now();
    this.send('ping');
  }

  /** 잰 시간으로 버튼을 늦출 만큼을 정하고 함께 시작한다. */
  private go(): void {
    const trip = [...this.trips].sort((x, y) => x - y)[Math.floor(PINGS * 0.7)];
    this.delay = Math.max(MIN_DELAY, Math.min(MAX_DELAY, Math.ceil(trip / 2 / TICK_MS) + 2));
    this.seed = Math.floor(this.roll() * 2 ** 32);
    this.started = true;
    this.send('go', this.seed, this.delay);
  }
}
