import type { DataConnection, Peer, PeerOptions } from 'peerjs';
import type { Link } from './NetPlay';

/** 방 번호 앞에 붙여 다른 게임의 방과 겹치지 않게 한다. */
const PREFIX = 'dino-fighters-hyun-';
/** 이만큼(ms) 안에 이어지지 않으면 그만둔다. */
const JOIN_MS = 20_000;
export const CODE_LENGTH = 4;

export interface RoomEvents {
  /** 방이 열렸다(번호를 보여 준다). */
  onCode?: (code: string) => void;
  onLink: (link: Link) => void;
  onError: (message: string) => void;
}

const MESSAGES: Record<string, string> = {
  'peer-unavailable': '그 번호의 방이 없어요. 번호를 다시 봐 주세요',
  'browser-incompatible': '이 브라우저에서는 이어서 할 수 없어요',
};
const OFFLINE = '이어지지 않아요. 와이파이를 확인해 주세요';
const TOO_LATE = '상대와 이어지지 않아요. 같은 와이파이인지 봐 주세요';

/** 개발 서버에서만: ?peer=9000이면 이 컴퓨터의 중계를 쓴다. */
function options(): PeerOptions {
  const port = import.meta.env.DEV ? new URLSearchParams(location.search).get('peer') : null;
  return port ? { host: '127.0.0.1', port: Number(port), path: '/', config: { iceServers: [] } } : {};
}

/**
 * 두 기기를 잇는다. 서로를 찾을 때만 공개 중계(PeerJS)를 쓰고, 이어진 뒤에는 기기끼리 바로 주고받는다.
 * 돌려주는 함수를 부르면 찾기를 그만둔다. 이미 이어진 길은 닫지 않는다.
 */
export function openRoom(events: RoomEvents, join: string | null): () => void {
  let peer: Peer | null = null, done = false, timer = 0;
  const finish = (): void => { done = true; clearTimeout(timer); };
  const fail = (message: string): void => {
    if (done) return;
    finish();
    peer?.destroy();
    events.onError(message);
  };
  const connected = (conn: DataConnection): void => {
    conn.on('open', () => {
      if (done) { conn.close(); return; }
      finish();
      events.onLink(linkOf(conn, () => peer?.destroy()));
      // 이제 찾아 줄 필요가 없으니 중계에서는 빠진다(이어진 길은 남는다).
      peer?.disconnect();
    });
    conn.on('error', () => fail(TOO_LATE));
  };
  const start = async (): Promise<void> => {
    try {
      const { Peer } = await import('peerjs');
      if (done) return;
      const code = join ?? String(Math.floor(Math.random() * 10 ** CODE_LENGTH)).padStart(CODE_LENGTH, '0');
      const one = peer = join ? new Peer(options()) : new Peer(PREFIX + code, options());
      one.on('error', (error) => {
        // 마침 누가 쓰는 번호면 다른 번호로 다시 연다.
        if (error.type === 'unavailable-id' && !done) { one.destroy(); void start(); return; }
        fail(MESSAGES[error.type] ?? OFFLINE);
      });
      one.on('open', () => {
        if (done) return;
        if (!join) { events.onCode?.(code); return; }
        timer = window.setTimeout(() => fail(TOO_LATE), JOIN_MS);
        connected(one.connect(PREFIX + join, { reliable: true, serialization: 'json' }));
      });
      one.on('connection', (conn) => { if (done || join) conn.close(); else connected(conn); });
    } catch {
      fail(OFFLINE);
    }
  };
  void start();
  return () => { if (!done) { finish(); peer?.destroy(); } };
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
