import type { DataConnection, Peer, PeerOptions } from 'peerjs';
import type { Link } from './NetPlay';

/** 만나는 자리. 모두가 같은 자리에서 만난다. 이어진 둘은 자리를 비우므로 다른 둘이 또 만날 수 있다. */
const PLACE = 'dino-fighters-hyun-';
/** 먼저 와 있던 기기가 말없이 꺼지면 자리가 한동안 막힌다. 그때는 다음 자리로 옮긴다. */
const PLACES = 3;
/** 먼저 온 기기와 이만큼(ms) 안에 이어지지 않으면 다음 자리로 간다. */
const JOIN_MS = 7000;
/** 첫 자리가 아닌 곳에서 이만큼(ms) 기다렸으면 처음부터 다시 둘러본다. 서로 다른 자리에서 기다리지 않게 한다. */
const LOOK_AGAIN_MS = 9000;

export interface MeetEvents {
  onLink: (link: Link, host: boolean) => void;
  onError: (message: string) => void;
}

const OFFLINE = '이어지지 않아요. 와이파이를 확인해 주세요';
const TOO_OLD = '이 브라우저에서는 이어서 할 수 없어요';

/** 개발 서버에서만: ?peer=9000이면 이 컴퓨터의 중계를 쓴다. */
function options(): PeerOptions {
  const port = import.meta.env.DEV ? new URLSearchParams(location.search).get('peer') : null;
  return port ? { host: '127.0.0.1', port: Number(port), path: '/', config: { iceServers: [] } } : {};
}

/**
 * 지금 상대를 찾고 있는 다른 기기와 잇는다. 먼저 온 쪽이 자리를 맡고(1P), 나중에 온 쪽이 찾아간다.
 * 서로를 찾을 때만 공개 중계(PeerJS)를 쓰고, 이어진 뒤에는 기기끼리 바로 주고받는다.
 * 돌려주는 함수를 부르면 찾기를 그만둔다. 이미 이어진 길은 닫지 않는다.
 */
export function meet(events: MeetEvents): () => void {
  let peer: Peer | null = null, done = false, timer = 0;
  /** 이번 시도를 접고 다음으로 넘어간다. 접은 것에서 늦게 온 소식은 무시한다. */
  const drop = (): void => { clearTimeout(timer); const old = peer; peer = null; old?.destroy(); };
  const fail = (message: string): void => { if (!done) { done = true; drop(); events.onError(message); } };

  const connected = (from: Peer, conn: DataConnection, host: boolean): void => {
    conn.on('open', () => {
      if (done || peer !== from) { conn.close(); return; }
      done = true;
      // 그만두기가 이어진 길까지 닫지 않게 손을 뗀다.
      peer = null;
      clearTimeout(timer);
      events.onLink(linkOf(conn, () => from.destroy()), host);
      // 이제 찾아 줄 필요가 없으니 중계에서는 빠진다(이어진 길은 남는다).
      from.disconnect();
    });
  };

  const start = async (): Promise<void> => {
    const { Peer, util } = await import('peerjs');
    if (!util.supports.data) { fail(TOO_OLD); return; }

    const visit = (place: number): void => {
      if (done) return;
      const one = peer = new Peer(PLACE + place, options());
      one.on('open', () => {
        if (peer === one && place > 0) timer = window.setTimeout(() => { drop(); visit(0); }, LOOK_AGAIN_MS);
      });
      one.on('connection', (conn) => connected(one, conn, true));
      one.on('error', (error) => {
        if (peer !== one) return;
        // 누가 먼저 와 있다.
        if (error.type === 'unavailable-id') { drop(); join(place); }
        else if (!one.open) fail(OFFLINE);
      });
      one.on('disconnected', () => { if (peer === one && !done) { drop(); visit(0); } });
    };
    const join = (place: number): void => {
      if (done) return;
      const one = peer = new Peer(options());
      const next = (): void => { if (peer === one && !done) { drop(); visit((place + 1) % PLACES); } };
      one.on('open', () => {
        if (peer !== one) return;
        timer = window.setTimeout(next, JOIN_MS);
        connected(one, one.connect(PLACE + place, { reliable: true, serialization: 'json' }), false);
      });
      one.on('error', () => { if (peer === one && !one.open) fail(OFFLINE); else next(); });
    };
    visit(0);
  };
  start().catch(() => fail(OFFLINE));
  return () => { done = true; drop(); };
}

function linkOf(conn: DataConnection, destroy: () => void): Link {
  // 받는 쪽이 붙기 전에 온 것은 모아 두었다가 넘긴다.
  let waiting: unknown[] | null = [], onData: (data: unknown) => void = () => undefined, closed = false;
  const link: Link = {
    send: (data) => { void conn.send(data); },
    close: () => { conn.close(); destroy(); },
    get onData() { return onData; },
    set onData(next) {
      onData = next;
      const held = waiting;
      waiting = null;
      for (const one of held ?? []) next(one);
    },
    onClose: () => undefined,
  };
  conn.on('data', (data) => { if (waiting) waiting.push(data); else onData(data); });
  const over = (): void => { if (!closed) { closed = true; link.onClose(); } };
  conn.on('close', over);
  conn.on('error', over);
  return link;
}
