import { describe, expect, it, vi } from 'vitest';
import { NET_APART, NET_LEFT, NET_LOST, NET_VERSION, NetPlay, type Link } from './NetPlay';

/** 시간을 손으로 돌리는 두 기기. latency는 한 번 보낼 때마다의 지연(ms). */
function pair(latency: () => number, versions = ['v', 'v']) {
  let now = 0;
  const post: { at: number; to: number; data: unknown }[] = [], last = [0, 0];
  const links: Link[] = [0, 1].map((me) => ({
    send: (data) => {
      // 보낸 순서는 지켜진다.
      last[me] = Math.max(last[me], now + latency());
      post.push({ at: last[me], to: 1 - me, data: JSON.parse(JSON.stringify(data)) });
    },
    close: () => undefined, onData: () => undefined, onClose: () => undefined,
  }));
  const nets = [0, 1].map((me) => new NetPlay(links[me], me === 0, { version: versions[me], open: [`open${me}`, 'both'], name: ['이모', ''][me] }, () => now, () => 0.25));
  const run = (ms: number): void => {
    for (let i = 0; i < ms; i++) {
      now += 1;
      for (let k = 0; k < post.length; k++) if (post[k].at <= now) { const [one] = post.splice(k--, 1); links[one.to].onData(one.data); }
    }
  };
  return { nets, links, run };
}

describe('두 기기로 하기', () => {
  it('인사를 마치면 같은 씨앗과 늦춤을 갖고, 연 것을 함께 쓴다', () => {
    const { nets, run } = pair(() => 20);
    run(600);
    expect(nets.every((net) => net.started)).toBe(true);
    expect(nets[0].seed).toBe(nets[1].seed);
    expect(nets[0].delay).toBe(nets[1].delay);
    expect(nets.map((net) => [net.nameOf(0), net.nameOf(1)])).toEqual([['이모', '상대'], ['이모', '나']]);
    for (const net of nets) expect(['open0', 'open1', 'both', 'no'].map((id) => net.isOpen(id))).toEqual([true, true, true, false]);
  });

  it('들쭉날쭉한 회선에서도 양쪽이 같은 버튼을 같은 틱에 받고, 거의 끊기지 않는다', () => {
    let n = 0;
    const { nets, run } = pair(() => 8 + (n = (n * 37 + 11) % 24));
    run(600);
    nets.forEach((net) => net.beginScene());
    const got: string[][] = [[], []];
    for (let frame = 0; frame < 600; frame++) {
      nets.forEach((net, i) => {
        const masks = net.advance(true, () => (frame * 7 + i * 13) % 1000);
        if (masks) got[i].push(masks.join());
      });
      run(frame % 3 === 2 ? 16 : 17);
    }
    const length = Math.min(got[0].length, got[1].length);
    expect(length).toBeGreaterThan(570);
    expect(got[0].slice(0, length)).toEqual(got[1].slice(0, length));
    expect(new Set(got[0]).size).toBeGreaterThan(100);
  });

  it('한쪽이 덜 준비됐으면 둘 다 기다리고, 먼저 넘어간 쪽의 버튼도 잃지 않는다', () => {
    const { nets: [a, b], run } = pair(() => 5);
    run(300);
    a.beginScene();
    expect(a.advance(true, () => 1)).toBeNull();
    run(50);
    b.beginScene();
    expect(b.advance(false, () => 2)).toBeNull();
    run(50);
    expect(a.advance(true, () => 1)).toBeNull();
    b.advance(true, () => 2);
    run(50);
    expect(a.advance(true, () => 1)).toEqual([0, 0]);
    expect(b.advance(true, () => 2)).not.toBeNull();
  });

  it('버전이 다르거나, 나가거나, 소식이 끊기거나, 계산이 어긋나면 이유를 알려 준다', () => {
    vi.useFakeTimers();
    const other = pair(() => 5, ['v', 'w']);
    other.run(50);
    expect(other.nets.map((net) => net.over)).toEqual([NET_VERSION, NET_VERSION]);

    const play = (): ReturnType<typeof pair> => {
      const one = pair(() => 5);
      one.run(300);
      one.nets.forEach((net) => net.beginScene());
      return one;
    };
    const left = play();
    left.nets[0].leave();
    left.run(50);
    left.nets[1].advance(true, () => 0);
    expect(left.nets[1].over).toBe(NET_LEFT);

    const silent = play();
    silent.run(60_000);
    silent.nets[1].advance(true, () => 0);
    expect(silent.nets[1].over).toBe(NET_LOST);

    const same = play(), apart = play();
    for (const [one, drift] of [[same, 0.3], [apart, 5]] as const) {
      for (let frame = 0; frame < 70; frame++) {
        one.nets.forEach((net, i) => { if (net.advance(true, () => 0)) net.check(() => [net.tick, 100 + i * drift]); });
        one.run(17);
      }
    }
    expect(same.nets.map((net) => net.over)).toEqual([null, null]);
    expect(apart.nets.map((net) => net.over)).toContain(NET_APART);
    vi.useRealTimers();
  });

  it('엉뚱한 것을 받아도 무시한다', () => {
    const { nets, links, run } = pair(() => 5);
    run(300);
    nets.forEach((net) => net.beginScene());
    for (const junk of [null, 'x', {}, [], ['input'], ['input', 1, -1, 5], ['input', 99, 1, 1], ['go', 1, 400], ['check', 1, 30, 'no'], ['hello', 'zzz']]) links[1].onData(junk);
    expect(nets[1].over).toBeNull();
    nets.forEach((net) => net.advance(true, () => 0));
    run(50);
    expect(nets[1].advance(true, () => 0)).toEqual([0, 0]);
  });
});
