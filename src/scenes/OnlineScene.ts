import { CODE_VERSION } from 'virtual:asset-version';
import { type Action } from '../input/actions';
import { CHARACTERS, STAGES } from '../data';
import type { GameContext } from '../core/GameContext';
import { seedRandom } from '../core/random';
import { NetPlay, type Link } from '../net/NetPlay';
import { CODE_LENGTH, openRoom } from '../net/PeerLink';
import { drawOnlineScreen, type OnlineView } from '../rendering/pixel/OnlineScreen';
import { moveListIndex } from '../ui/menu';
import { BaseScene } from './BaseScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { ModeScene } from './ModeScene';
import { guideKeys } from './guideKeys';

type Step = OnlineView['step'];

/** 와이파이 대전: 한 사람이 방을 만들고 다른 사람이 번호로 찾아간다. */
export class OnlineScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'OnlineScene';
  readonly local = true;
  private step: Step = 'menu';
  private index = 0;
  private readonly digits = Array.from({ length: CODE_LENGTH }, () => 0);
  private slot = 0;
  private code = '';
  private time = 0;
  private stop: (() => void) | null = null;
  private net: NetPlay | null = null;

  /** message: 먼저 보여 줄 말(연결이 끊겨 돌아왔을 때). */
  constructor(private message = '') {
    super();
  }

  enter(context: GameContext): void {
    super.enter(context);
    context.audio.playBgm('title');
  }

  exit(): void {
    this.hangUp();
  }

  protected tick(dt: number): void {
    this.time += dt;
    if (this.net && this.follow(this.net)) return;
    const { input } = this.context;
    const pressed = (action: Action): boolean => input.anyPressed(action);

    if (pressed('cancel')) {
      if (this.step === 'menu') this.context.setScene(new ModeScene());
      else this.back('');
      return;
    }
    if (this.step === 'menu') {
      if (pressed('up') || pressed('down')) this.index = 1 - this.index;
      if (pressed('confirm')) {
        this.message = '';
        if (this.index === 0) this.open(null);
        else this.step = 'enter';
      }
    } else if (this.step === 'enter') {
      if (pressed('left')) this.slot = moveListIndex(this.slot, CODE_LENGTH, -1);
      if (pressed('right')) this.slot = moveListIndex(this.slot, CODE_LENGTH, 1);
      if (pressed('up')) this.digits[this.slot] = (this.digits[this.slot] + 1) % 10;
      if (pressed('down')) this.digits[this.slot] = (this.digits[this.slot] + 9) % 10;
      if (pressed('confirm')) this.open(this.digits.join(''));
    }
  }

  /** 이어진 상대와 인사가 끝나면 함께 공룡 고르기로 간다. */
  private follow(net: NetPlay): boolean {
    if (net.over) {
      this.back(net.over);
      return true;
    }
    if (!net.started) return false;
    const { context } = this;
    this.net = null;
    context.net = net;
    context.session.mode = 'versus';
    context.session.arcade = null;
    context.input.startOnline(net.me);
    seedRandom(net.seed);
    context.setScene(new CharacterSelectScene());
    return true;
  }

  private open(join: string | null): void {
    this.step = join ? 'joining' : 'opening';
    this.code = join ?? '';
    this.stop = openRoom({
      onCode: (code) => { this.code = code; this.step = 'hosting'; },
      onLink: (link) => this.greet(link, join === null),
      onError: (message) => this.back(message),
    }, join);
  }

  private greet(link: Link, host: boolean): void {
    const { settings, progress } = this.context;
    const open = settings.value.unlockAll
      ? [...CHARACTERS, ...STAGES].map((one) => one.id)
      : [...progress.characters(), ...progress.stages()];
    this.step = 'linked';
    this.net = new NetPlay(link, host, { version: CODE_VERSION, open });
  }

  private back(message: string): void {
    this.hangUp();
    // 번호를 잘못 넣었으면 넣던 번호를 그대로 두고 고치게 한다.
    this.step = message && this.step === 'joining' ? 'enter' : 'menu';
    this.message = message;
  }

  private hangUp(): void {
    this.stop?.();
    this.stop = null;
    this.net?.leave();
    this.net = null;
  }

  render(g: CanvasRenderingContext2D): void {
    drawOnlineScreen(g, {
      loader: this.context.assets,
      step: this.step,
      index: this.index,
      code: this.step === 'enter' ? this.digits.join('') : this.code,
      slot: this.slot,
      message: this.message,
      time: this.time,
      guide: guideKeys(this.context)[0],
    });
  }
}
