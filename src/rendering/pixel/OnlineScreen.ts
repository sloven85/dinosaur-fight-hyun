import type { AssetLoader } from '../AssetLoader';
import type { GuideKeys } from './KeyGuide';
import { dotSprites } from './DotSprites';
import { wifi } from './NetMarks';
import { bigDino, board, listRows, menuKeys, sidePlate, wrap } from './PixelScreens';
import { DOT, DOT_K_UI, box, dotTextWidth, inDotGrid, slab, textCenter, textLines, title } from './PixelStyle';

const W = 640, H = 360;

export interface OnlineView {
  loader: AssetLoader;
  /** menu 고르기 · opening 방 여는 중 · hosting 상대 기다리기 · enter 번호 넣기 · joining 찾는 중 · linked 인사 중 */
  step: 'menu' | 'opening' | 'hosting' | 'enter' | 'joining' | 'linked';
  index: number;
  code: string;
  /** 번호 넣기에서 고치고 있는 칸. */
  slot: number;
  message: string;
  time: number;
  guide?: GuideKeys;
}

const dots = (time: number): string => '.'.repeat(1 + Math.floor(time * 2.5) % 3);

export function drawOnlineScreen(g: CanvasRenderingContext2D, view: OnlineView): void {
  const { step, time, code } = view, sprites = dotSprites(view.loader);
  inDotGrid(g, DOT_K_UI, (c) => {
    board(c, view.loader, 'menu', DOT.shade);
    box(c, 0, 0, W, H, 'rgba(18, 13, 28, 0.45)');
    const beat = Math.floor(time * 6), joined = step === 'linked';
    bigDino(c, sprites, 'triceratops', 'idle', beat, joined ? 360 : 330, 318, 1, 3);
    if (joined) bigDino(c, sprites, 'tyrannosaurus', 'idle', beat, 560, 318, -1, 3, true);
    sidePlate(c, 200);
    title(c, '와이파이 대전', 26, 34, 24, DOT.white, { rim: 0 });

    const cx = 462;
    if (step === 'menu') {
      listRows(c, ['방 만들기', '방 찾아가기'], view.index, 32, 78, 262, 54, 23);
      textLines(c, wrap(view.index === 0 ? '번호를 받아서 상대에게 알려 주세요' : '상대가 알려 준 번호를 넣어요', 12, 170), 26, 206, { size: 12 }, 6);
      wifi(c, 548, 210, 5, time);
    } else if (step === 'enter') {
      textLines(c, wrap('위아래로 숫자를 바꾸고 좌우로 옮겨요. 다 넣으면 확인!', 12, 168), 26, 84, { size: 12 }, 6);
      plates(c, code, cx, 130, view.slot, time);
    } else if (step === 'hosting') {
      textLines(c, wrap('다른 기기에서 [와이파이 대전 > 방 찾아가기]를 누르고 이 번호를 넣어 주세요', 12, 168), 26, 84, { size: 12 }, 6);
      textCenter(c, '방 번호', cx, 50, { size: 20, color: DOT.gold });
      plates(c, code, cx, 110, -1, time);
      textCenter(c, `상대를 기다리는 중${dots(time)}`, cx, 186, { size: 14 });
      wifi(c, 548, 270, 4, time);
    } else {
      const label = step === 'linked' ? '이어졌어요!' : step === 'joining' ? `${code} 방을 찾는 중${dots(time)}` : `방을 여는 중${dots(time)}`;
      textCenter(c, label, cx, 110, { size: 24, color: DOT.gold });
    }
    if (view.message) note(c, view.message, cx, 24);
    menuKeys(c, view.guide, step === 'menu' || step === 'enter' ? [['confirm', '고르기'], ['cancel', '뒤로']] : [['cancel', '그만두기']], 26, 314);
  });
}

/** 숫자 판. 고치고 있는 칸은 노란색이고 위아래 화살표가 붙는다. */
function plates(c: CanvasRenderingContext2D, code: string, cx: number, cy: number, slot: number, time: number): void {
  const step = 66, x0 = cx - (code.length - 1) * step / 2;
  [...code].forEach((digit, i) => {
    const x = x0 + i * step, on = i === slot;
    box(c, x - 27, cy - 37, 54, 74, DOT.ink);
    box(c, x - 24, cy - 34, 48, 68, on ? DOT.gold : DOT.white);
    title(c, digit, x, cy, 48, DOT.ink, { align: 'center', rim: 0 });
    if (!on) return;
    const bob = Math.floor(time * 3) % 2 * 2;
    for (let k = 0; k < 6; k++) {
      box(c, x - 2 - k * 2, cy - 56 - bob + k * 2, 4 + k * 4, 2, DOT.gold);
      box(c, x - 2 - k * 2, cy + 54 + bob - k * 2, 4 + k * 4, 2, DOT.gold);
    }
  });
}

function note(c: CanvasRenderingContext2D, message: string, cx: number, y: number): void {
  const w = Math.round(dotTextWidth(message, 14)) + 30;
  slab(c, cx - w / 2 - 4, y, w, 26, DOT.p1);
  textCenter(c, message, cx, y + 13, { size: 14, color: '#ffffff' });
}

/** 상대 버튼이 늦을 때 화면 위에 겹친다. */
export function drawNetWait(g: CanvasRenderingContext2D, time: number): void {
  inDotGrid(g, DOT_K_UI, (c) => {
    slab(c, 190, 150, 260, 44, DOT.ink);
    textCenter(c, `상대를 기다리는 중${dots(time)}`, W / 2, 172, { size: 18, color: DOT.gold });
  });
}
