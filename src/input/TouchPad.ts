import { language, tr } from '../i18n';
import type { Action } from './actions';
import type { InputManager } from './InputManager';

export type Direction = 'left' | 'right' | 'up' | 'down';
/** 화면 버튼 하나: 보낼 동작과 적을 말. */
export type TouchButton = readonly [Action, string];

export const FIGHT_BUTTONS: readonly TouchButton[] = [['grab', '잡기'], ['special', '특수'], ['light', '약'], ['heavy', '강']];
export const MENU_BUTTONS: readonly TouchButton[] = [['confirm', '확인'], ['cancel', '뒤로']];

export interface TouchView {
  /** 화면 버튼을 보일지. 키보드·패드로 하는 동안과 2인 대전에서는 숨긴다. */
  visible: boolean;
  fighting: boolean;
  buttons: readonly TouchButton[];
  /** 특수기를 쓸 수 있는지(버튼이 빛난다). */
  special: boolean;
  /** 화면 아무 데나 눌러도 '확인'이 되는 화면인지. */
  tapConfirm: boolean;
}

/** 가운데에서 이만큼(반지름 비율)은 아무 방향도 아니다. */
const DEAD = 0.22;
/** 대각선으로 치는 폭(라디안). 좁혀서, 걷다가 저도 모르게 뛰거나 앉지 않게 한다. */
const DIAGONAL = Math.PI / 5;

/** 방향판에서 손가락 자리(-1~1)가 뜻하는 방향. 메뉴에서는 한 방향만 준다. */
export function directionsAt(x: number, y: number, diagonal: boolean): Direction[] {
  if (Math.hypot(x, y) < DEAD) return [];
  const side: Direction = x < 0 ? 'left' : 'right', pole: Direction = y < 0 ? 'up' : 'down';
  // 0이면 똑바로 옆, π/2면 똑바로 위아래.
  const angle = Math.atan2(Math.abs(y), Math.abs(x));
  if (diagonal && Math.abs(angle - Math.PI / 4) < DIAGONAL / 2) return [side, pole];
  return [angle < Math.PI / 4 ? side : pole];
}

/** 손가락에서 가장 가까운 버튼. 조금 빗나가도 눌리되, 너무 멀면 없다. */
export function nearestButton(x: number, y: number, spots: ReadonlyArray<{ x: number; y: number; r: number }>): number {
  let best = -1, far = Infinity;
  spots.forEach((spot, i) => {
    const d = Math.hypot(x - spot.x, y - spot.y);
    if (d < spot.r * 1.5 && d < far) { best = i; far = d; }
  });
  return best;
}

const FULLSCREEN_ICON = '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>';

/**
 * 터치 화면용 화면 버튼. 왼쪽은 방향판, 오른쪽은 공격(메뉴에서는 확인·뒤로)이다.
 * 누름을 InputManager의 1P 입력으로 넣을 뿐이라 게임 규칙은 키보드와 똑같다.
 */
export class TouchPad {
  private readonly root = document.createElement('div');
  private readonly stick = document.createElement('div');
  private readonly actions = document.createElement('div');
  private readonly pauseButton = document.createElement('button');
  private readonly fullButton = document.createElement('button');
  private caps: { action: Action; el: HTMLElement }[] = [];
  private stickPointer: number | null = null;
  /** 손가락(pointerId)마다 누르고 있는 버튼. */
  private readonly fingers = new Map<number, Action | null>();
  private readonly held = new Set<Action>();
  private view: TouchView = { visible: false, fighting: false, buttons: [], special: false, tapConfirm: false };
  private key = '';
  private askedFullscreen = false;

  constructor(private readonly input: InputManager, private readonly canvas: HTMLCanvasElement) {
    this.root.className = 'touch';
    this.root.hidden = true;
    this.stick.className = 'touch-stick';
    this.stick.innerHTML = '<i data-d="up"></i><i data-d="left"></i><i data-d="right"></i><i data-d="down"></i>';
    this.actions.className = 'touch-actions';
    this.pauseButton.className = 'touch-small touch-pause';
    this.pauseButton.innerHTML = PAUSE_ICON;
    this.pauseButton.setAttribute('aria-label', tr('일시정지'));
    this.fullButton.className = 'touch-small touch-full';
    this.fullButton.innerHTML = FULLSCREEN_ICON;
    this.fullButton.setAttribute('aria-label', tr('전체화면'));
    this.root.append(this.stick, this.actions, this.pauseButton, this.fullButton);
    document.body.append(this.root);

    if (window.matchMedia?.('(hover: none) and (pointer: coarse)').matches) input.touching = true;
    this.listen();
  }

  /** 매 프레임 지금 화면에 맞는 버튼으로 맞춘다. */
  sync(view: TouchView): void {
    const key = `${language()}|${view.fighting}|${view.buttons.join()}`;
    if (key !== this.key) {
      this.key = key;
      // 버튼이 바뀌면 누르고 있던 손가락은 놓은 것으로 친다(강공격이 '뒤로'가 되지 않게).
      for (const id of this.fingers.keys()) this.fingers.set(id, null);
      this.build(view);
    }
    this.view = view;
    if (this.root.hidden === view.visible) {
      this.root.hidden = !view.visible;
      document.body.classList.toggle('touching', view.visible);
      if (!view.visible) this.releaseAll();
    }
    document.body.classList.toggle('touch-menu', view.visible && !view.fighting);
    this.root.classList.toggle('ready', view.special);
    this.fullButton.hidden = !document.documentElement.requestFullscreen || !!document.fullscreenElement;
    this.apply();
  }

  private build(view: TouchView): void {
    this.pauseButton.hidden = !view.fighting;
    this.actions.className = `touch-actions ${view.fighting ? 'fight' : 'menu'}`;
    this.actions.replaceChildren();
    this.caps = view.buttons.map(([action, label]) => {
      const el = document.createElement('b');
      el.dataset.a = action;
      el.textContent = tr(label);
      const size = el.textContent.replace(/[\u3041-\u30ff]/g, '**').length; // 가나는 넓어서 둘로 센다
      el.classList.toggle('longer', size > 6); // Agarrão, Especial
      el.classList.toggle('long', size > 3); // Heavy, Special처럼 긴 말은 작게
      this.actions.append(el);
      return { action, el };
    });
  }

  private listen(): void {
    const { stick, actions } = this;
    const stop = (e: Event): void => e.preventDefault();
    this.root.addEventListener('contextmenu', stop);
    this.canvas.addEventListener('contextmenu', stop);

    const capture = (el: HTMLElement, id: number): void => { try { el.setPointerCapture(id); } catch { /* 이미 뗀 손가락 */ } };
    stick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      capture(stick, e.pointerId);
      this.stickPointer = e.pointerId;
      this.steer(e);
    });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === this.stickPointer) this.steer(e); });
    actions.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      capture(actions, e.pointerId);
      this.fingers.set(e.pointerId, this.buttonAt(e));
      this.apply();
    });
    // 떼지 않고 옆 버튼으로 미끄러뜨려도 이어 눌린다.
    actions.addEventListener('pointermove', (e) => {
      if (!this.fingers.get(e.pointerId)) return;
      this.fingers.set(e.pointerId, this.buttonAt(e) ?? this.fingers.get(e.pointerId)!);
      this.apply();
    });
    const lift = (e: PointerEvent): void => {
      if (e.pointerId === this.stickPointer) { this.stickPointer = null; this.point([]); }
      this.fingers.delete(e.pointerId);
      this.apply();
    };
    for (const type of ['pointerup', 'pointercancel'] as const) window.addEventListener(type, lift);
    this.pauseButton.addEventListener('pointerdown', (e) => { e.preventDefault(); this.input.tapTouch('pause'); });
    this.fullButton.addEventListener('click', () => this.goFullscreen());

    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.input.touching = true; }, true);
    window.addEventListener('pointerup', (e) => {
      if (e.pointerType !== 'touch') return;
      // 주소창이 화면을 많이 가리므로 첫 터치에 한 번 전체화면으로 바꾼다.
      if (!this.askedFullscreen && !document.fullscreenElement) this.goFullscreen();
      this.askedFullscreen = true;
      if (e.target === this.canvas && this.view.visible && this.view.tapConfirm) this.input.tapTouch('confirm');
    });
  }

  private goFullscreen(): void {
    void (async () => {
      try {
        await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
        await (screen.orientation as unknown as { lock?: (to: string) => Promise<void> }).lock?.('landscape');
      } catch {
        // 거절당해도 지금 화면 그대로 할 수 있다.
      }
    })();
  }

  private directions: readonly Direction[] = [];

  private steer(e: PointerEvent): void {
    const r = this.stick.getBoundingClientRect();
    this.point(directionsAt((e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1, this.view.fighting));
  }

  private point(next: readonly Direction[]): void {
    this.directions = next;
    for (const arm of this.stick.children) arm.classList.toggle('on', next.includes((arm as HTMLElement).dataset.d as Direction));
    this.apply();
  }

  private buttonAt(e: PointerEvent): Action | null {
    const spots = this.caps.map(({ el }) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 };
    });
    return this.caps[nearestButton(e.clientX, e.clientY, spots)]?.action ?? null;
  }

  /** 지금 손가락들이 누르는 것을 입력에 그대로 옮긴다. */
  private apply(): void {
    const next = new Set<Action>(this.directions);
    for (const action of this.fingers.values()) if (action) next.add(action);
    for (const action of this.held) if (!next.has(action)) this.input.setTouch(action, false);
    for (const action of next) if (!this.held.has(action)) this.input.setTouch(action, true);
    this.held.clear();
    for (const action of next) this.held.add(action);
    for (const { action, el } of this.caps) el.classList.toggle('on', next.has(action));
  }

  private releaseAll(): void {
    this.stickPointer = null;
    this.fingers.clear();
    this.point([]);
  }
}
