import { tr } from '../../i18n';
import type { AssetLoader } from '../AssetLoader';
import type { GuideKeys } from './KeyGuide';
import { dotSprites } from './DotSprites';
import { wifi } from './NetMarks';
import { bigDino, board, drawLock, listRows, menuKeys, sidePlate, wrap } from './PixelScreens';
import { DOT, DOT_K_UI, box, dotTextWidth, inDotGrid, slab, text, textCenter, textLines, title } from './PixelStyle';

const W = 640, H = 360;

export interface OnlineView {
  loader: AssetLoader;
  /** menu 고르기 · making 방 여는 중 · hosting 상대 기다리기 · rooms 방 고르기 · linked 이어져 인사 중 */
  step: 'menu' | 'making' | 'hosting' | 'rooms' | 'linked';
  index: number;
  /** 내 이름(안 정했으면 빈칸). */
  name: string;
  rooms: readonly { name: string; owner: string; locked: boolean }[];
  /** 내가 만든 방 이름. */
  room: string;
  message: string;
  time: number;
  guide?: GuideKeys;
}

const dots = (time: number): string => '.'.repeat(1 + Math.floor(time * 2.5) % 3);

export function drawOnlineScreen(g: CanvasRenderingContext2D, view: OnlineView): void {
  const { step, time } = view, sprites = dotSprites(view.loader);
  inDotGrid(g, DOT_K_UI, (c) => {
    board(c, view.loader, 'menu', DOT.shade);
    box(c, 0, 0, W, H, 'rgba(18, 13, 28, 0.45)');
    const beat = Math.floor(time * 6), linked = step === 'linked', cx = 462;
    bigDino(c, sprites, 'triceratops', 'idle', beat, 372, 318, 1, 3);
    if (linked) bigDino(c, sprites, 'tyrannosaurus', 'idle', beat, 560, 318, -1, 3, true);
    else if (step !== 'menu' && !view.rooms.length) title(c, '?', 560, 264 + Math.floor(time * 2) % 2 * 2, 70, DOT.gold, { align: 'center', two: DOT.goldDark, rim: 3 });
    sidePlate(c, 200);
    title(c, '온라인 대전', 26, 34, 24, DOT.white, { rim: 0 });
    const listed = step === 'rooms' && view.rooms.length > 0;
    if (step === 'menu') {
      listRows(c, ['방 만들기', '방 들어가기', '내 이름'], view.index, 32, 66, 262, 46, 22);
      const words = ['방을 만들고 상대를 기다려요', '상대가 만든 방에 들어가요', view.name ? tr('지금 이름: {0}', view.name) : '대전할 때 보일 이름을 정해요'];
      textLines(c, wrap(words[view.index], 13, 168), 26, 218, { size: 13 }, 6);
    } else {
      const help = linked ? '곧 공룡 고르기로 넘어가요'
        : listed ? '들어갈 방을 골라 주세요'
        : step === 'rooms' ? '상대가 방을 만들면 여기에 나와요'
        : '다른 기기에서 온라인 대전을 누르고 방 들어가기를 눌러 주세요';
      textLines(c, wrap(help, 14, 168), 26, 84, { size: 14 }, 7);
    }
    if (listed) roomRows(c, view.rooms, view.index);
    else if (!linked) wifi(c, cx, 96, 5, time);
    if (view.message) note(c, view.message, cx, listed ? 24 : 120);
    else if (step !== 'menu' && !listed) {
      if (step === 'hosting') title(c, view.room, cx, 172, 22, DOT.white, { align: 'center' });
      const label = linked ? '이어졌어요!' : tr(step === 'making' ? '방을 만드는 중' : step === 'hosting' ? '상대를 기다리는 중' : '방을 찾는 중') + dots(time);
      textCenter(c, label, cx, 136, { size: 24, color: DOT.gold });
    }
    menuKeys(c, view.guide, step === 'menu' || listed ? [['confirm', '고르기'], ['cancel', '뒤로']] : [['cancel', '그만두기']], 26, 314);
  });
}

/** 방 목록. 잠긴 방에는 자물쇠, 오른쪽에는 만든 사람 이름을 적는다. */
function roomRows(c: CanvasRenderingContext2D, rooms: OnlineView['rooms'], index: number): void {
  rooms.forEach((room, i) => {
    const y = 62 + i * 40, on = i === index;
    slab(c, 300, y, 322, 34, on ? DOT.gold : 'rgba(18, 13, 28, 0.82)');
    title(c, room.name, 322, y + 17, 18, on ? DOT.ink : DOT.white, { rim: 0 });
    if (room.owner) text(c, room.owner, room.locked ? 572 : 600, y + 11, { size: 12, color: on ? DOT.ink : DOT.dim, align: 'right' });
    if (room.locked) drawLock(c, 592, y + 17);
  });
}

/** 알림 글의 가장 넓은 폭. 더 길면 글자를 줄인다. */
const NOTE_W = 290;

function note(c: CanvasRenderingContext2D, message: string, cx: number, y: number): void {
  const w = Math.round(Math.min(NOTE_W, dotTextWidth(message, 14))) + 30;
  slab(c, cx - w / 2 - 4, y, w, 26, DOT.p1);
  textCenter(c, message, cx, y + 13, { size: 14, color: '#ffffff', max: NOTE_W });
}

/** 상대 버튼이 늦을 때 화면 위에 겹친다. */
export function drawNetWait(g: CanvasRenderingContext2D, time: number): void {
  inDotGrid(g, DOT_K_UI, (c) => {
    slab(c, 190, 150, 260, 44, DOT.ink);
    textCenter(c, tr('상대를 기다리는 중') + dots(time), W / 2, 172, { size: 18, color: DOT.gold });
  });
}
