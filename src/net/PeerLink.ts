import type { DataConnection, Peer, PeerOptions } from 'peerjs';
import type { Link } from './NetPlay';

/** 방이 생기는 자리들. 들어가는 쪽은 모든 자리를 두드려 보고 열린 방을 목록으로 보여 준다. */
const PLACE = 'dino-fighters-hyun-';
const PLACES = 5;
/** 빈 자리를 이만큼(ms)마다 다시 두드린다. */
const KNOCK_MS = 6000;
export const NAME_MAX = 10, PASSWORD_MAX = 10;

export interface Room {
  place: number;
  name: string;
  /** 만든 사람 이름(안 정했으면 빈칸). */
  owner: string;
  locked: boolean;
}

const OFFLINE = '이어지지 않아요. 와이파이를 확인해 주세요';
const FULL = '지금은 방을 만들 수 없어요. 조금 있다가 해 보세요';
const TOO_OLD = '이 브라우저에서는 이어서 할 수 없어요';

/** 상대가 보낸 글은 그대로 쓰지 않고, 짧은 한 줄만 받는다. */
export const cleanName = (value: unknown, max = NAME_MAX): string =>
  typeof value === 'string' ? [...value.replace(/\s+/g, ' ').trim()].slice(0, max).join('') : '';

/** 개발 서버에서만: ?peer=9000이면 이 컴퓨터의 중계를 쓴다. */
function options(): PeerOptions {
  const port = import.meta.env.DEV ? new URLSearchParams(location.search).get('peer') : null;
  return port ? { host: '127.0.0.1', port: Number(port), path: '/', config: { iceServers: [] } } : {};
}

async function load(): Promise<typeof import('peerjs')> {
  const lib = await import('peerjs');
  if (!lib.util.supports.data) throw new Error(TOO_OLD);
  return lib;
}
const reason = (error: unknown): string => error instanceof Error && error.message === TOO_OLD ? TOO_OLD : OFFLINE;

/**
 * 방을 만들고 들어올 사람을 기다린다. 서로를 찾을 때만 공개 중계(PeerJS)를 쓰고, 이어진 뒤에는 기기끼리 바로 주고받는다.
 * 돌려주는 함수를 부르면 방을 닫는다. 이미 시작한 상대와의 길은 닫지 않는다.
 */
export function hostRoom(room: { name: string; owner: string; password: string }, events: {
  onOpen: () => void; onLink: (link: Link) => void; onError: (message: string) => void;
}): () => void {
  let peer: Peer | null = null, done = false;
  const drop = (): void => { const old = peer; peer = null; old?.destroy(); };
  const fail = (message: string): void => { if (!done) { done = true; drop(); events.onError(message); } };

  const welcome = (from: Peer, conn: DataConnection): void => {
    conn.on('open', () => {
      if (done || peer !== from) { conn.close(); return; }
      const link = linkOf(conn, () => from.destroy());
      link.onData = (data) => {
        if (done || !Array.isArray(data) || data[0] !== 'enter') return;
        if (room.password && data[1] !== room.password) { link.send(['no']); return; }
        done = true;
        peer = null;
        link.send(['ok']);
        events.onLink(link);
        // 자리를 비우고, 구경하던 다른 기기는 돌려보낸다. 이어진 길은 남는다.
        from.disconnect();
        for (const other of others) if (other !== conn) other.close();
      };
      link.send(['room', room.name, room.owner, !!room.password]);
    });
  };
  const others = new Set<DataConnection>();

  void load().then(({ Peer }) => {
    const open = (place: number): void => {
      if (done) return;
      const one = peer = new Peer(PLACE + place, options());
      one.on('open', () => { if (peer === one) events.onOpen(); });
      one.on('connection', (conn) => { others.add(conn); welcome(one, conn); });
      one.on('error', (error) => {
        if (peer !== one) return;
        if (error.type === 'unavailable-id' && place + 1 < PLACES) { drop(); open(place + 1); }
        else if (!one.open) fail(error.type === 'unavailable-id' ? FULL : OFFLINE);
      });
      one.on('disconnected', () => { if (peer === one) { drop(); open(0); } });
    };
    open(0);
  }).catch((error) => fail(reason(error)));
  return () => { done = true; drop(); };
}

export interface RoomBrowser {
  /** 고른 방에 들어가 본다. 결과는 onLink나 onRefused로 온다. */
  enter(place: number, password: string): void;
  stop(): void;
}

/** 지금 열린 방을 찾아 알려 준다. */
export function browseRooms(events: {
  onRooms: (rooms: Room[]) => void; onRefused: () => void; onLink: (link: Link) => void; onError: (message: string) => void;
}): RoomBrowser {
  let peer: Peer | null = null, done = false, timer = 0;
  const open = new Map<number, { room: Room; link: RoomLink }>();
  const tell = (): void => { if (!done) events.onRooms([...open.values()].map((one) => one.room).sort((a, b) => a.place - b.place)); };
  const drop = (): void => { clearTimeout(timer); const old = peer; peer = null; old?.destroy(); };
  const fail = (message: string): void => { if (!done) { done = true; drop(); events.onError(message); } };

  const look = (from: Peer, place: number, conn: DataConnection): void => {
    conn.on('open', () => {
      if (done || peer !== from || open.has(place)) { conn.close(); return; }
      const link = linkOf(conn, () => from.destroy());
      link.onClose = () => { if (open.get(place)?.link === link) { open.delete(place); tell(); } };
      link.onData = (data) => {
        if (done || !Array.isArray(data)) return;
        if (data[0] === 'room') {
          open.set(place, { link, room: { place, name: cleanName(data[1]) || '공룡 방', owner: cleanName(data[2]), locked: data[3] === true } });
          tell();
        } else if (data[0] === 'no') events.onRefused();
        else if (data[0] === 'ok') {
          done = true;
          peer = null;
          clearTimeout(timer);
          const rest = [...open.values()].filter((one) => one.link !== link);
          events.onLink(link);
          from.disconnect();
          for (const one of rest) one.link.close(false);
        }
      };
    });
  };

  void load().then(({ Peer }) => {
    const start = (): void => {
      if (done) return;
      const one = peer = new Peer(options());
      const knock = (): void => {
        const tries: DataConnection[] = [];
        for (let place = 0; place < PLACES; place++) {
          if (open.has(place)) continue;
          const conn = one.connect(PLACE + place, { reliable: true, serialization: 'json' });
          if (conn) { tries.push(conn); look(one, place, conn); }
        }
        timer = window.setTimeout(() => {
          for (const conn of tries) if (!conn.open) conn.close();
          knock();
        }, KNOCK_MS);
      };
      one.on('open', () => { if (peer === one) knock(); });
      // 빈 자리를 두드리면 나는 오류는 넘긴다.
      one.on('error', () => { if (peer === one && !one.open) fail(OFFLINE); });
      one.on('disconnected', () => { if (peer === one) { open.clear(); tell(); drop(); start(); } });
    };
    start();
  }).catch((error) => fail(reason(error)));

  return {
    enter: (place, password) => {
      const one = open.get(place);
      if (one) one.link.send(['enter', password]);
      else tell();
    },
    stop: () => { done = true; drop(); },
  };
}

/** close(false)는 이 길만 닫고, 기기의 다른 길은 남긴다. */
interface RoomLink extends Link { close(all?: boolean): void }

function linkOf(conn: DataConnection, destroy: () => void): RoomLink {
  // 받는 쪽이 붙기 전에 온 것은 모아 두었다가 넘긴다.
  let waiting: unknown[] | null = [], onData: (data: unknown) => void = () => undefined, closed = false;
  const link: RoomLink = {
    send: (data) => { void conn.send(data); },
    close: (all = true) => { conn.close(); if (all) destroy(); },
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
