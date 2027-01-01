import type { AssetLoader } from '../AssetLoader';
import type { GuideKeys } from './KeyGuide';
import { dotSprites } from './DotSprites';
import { wifi } from './NetMarks';
import { bigDino, board, menuKeys, sidePlate, wrap } from './PixelScreens';
import { DOT, DOT_K_UI, box, dotTextWidth, inDotGrid, slab, textCenter, textLines, title } from './PixelStyle';

const W = 640, H = 360;

export interface OnlineView {
  loader: AssetLoader;
  /** search 상대 찾는 중 · linked 이어져 인사 중 · stopped 그만함(이유를 보여 준다) */
  step: 'search' | 'linked' | 'stopped';
  message: string;
  time: number;
  guide?: GuideKeys;
}

const dots = (time: number): string => '.'.repeat(1 + Math.floor(time * 2.5) % 3);

/** 이만큼(초) 못 만나면 도움말을 바꾼다. */
const LONG_WAIT = 20;

export function drawOnlineScreen(g: CanvasRenderingContext2D, view: OnlineView): void {
  const { step, time } = view, sprites = dotSprites(view.loader);
  inDotGrid(g, DOT_K_UI, (c) => {
    board(c, view.loader, 'menu', DOT.shade);
    box(c, 0, 0, W, H, 'rgba(18, 13, 28, 0.45)');
    const beat = Math.floor(time * 6), linked = step === 'linked', cx = 462;
    bigDino(c, sprites, 'triceratops', 'idle', beat, 372, 318, 1, 3);
    if (linked) bigDino(c, sprites, 'tyrannosaurus', 'idle', beat, 560, 318, -1, 3, true);
    else if (step === 'search') title(c, '?', 560, 264 + Math.floor(time * 2) % 2 * 2, 70, DOT.gold, { align: 'center', two: DOT.goldDark, rim: 3 });
    sidePlate(c, 200);
    title(c, '와이파이 대전', 26, 34, 24, DOT.white, { rim: 0 });
    const help = step === 'stopped' ? '확인을 누르면 상대를 다시 찾아요'
      : linked ? '곧 공룡 고르기로 넘어가요'
      : time < LONG_WAIT ? '다른 기기에서도 와이파이 대전을 눌러 주세요. 저절로 만나요!'
      : '아직 못 만났어요. 두 기기 모두 와이파이를 확인하고, 안 되면 둘 다 나갔다가 다시 들어와 보세요';
    textLines(c, wrap(help, 14, 168), 26, 84, { size: 14 }, 7);
    if (step === 'search') wifi(c, cx, 96, 5, time);
    if (view.message) note(c, view.message, cx, 120);
    else textCenter(c, linked ? '이어졌어요!' : `상대를 찾는 중${dots(time)}`, cx, 136, { size: 24, color: DOT.gold });
    menuKeys(c, view.guide, step === 'stopped' ? [['confirm', '다시 찾기'], ['cancel', '뒤로']] : [['cancel', '그만두기']], 26, 314);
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
