import { CODE_VERSION } from 'virtual:asset-version';
import { CHARACTERS, STAGES } from '../data';
import type { GameContext } from '../core/GameContext';
import { seedRandom } from '../core/random';
import { NetPlay, type Link } from '../net/NetPlay';
import { meet } from '../net/PeerLink';
import { drawOnlineScreen } from '../rendering/pixel/OnlineScreen';
import { BaseScene } from './BaseScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { ModeScene } from './ModeScene';
import { guideKeys } from './guideKeys';

/** 와이파이 대전: 이 화면에 들어온 두 기기가 서로를 찾아 함께 시작한다. */
export class OnlineScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'OnlineScene';
  readonly local = true;
  private searching = false;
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
    // 끊겨서 돌아왔으면 이유부터 보여 준다.
    if (!this.message) this.search();
  }

  exit(): void {
    this.hangUp();
  }

  protected tick(dt: number): void {
    this.time += dt;
    if (this.net && this.follow(this.net)) return;
    const { input } = this.context;
    if (input.anyPressed('cancel')) this.context.setScene(new ModeScene());
    else if (!this.searching && input.anyPressed('confirm')) this.search();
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

  private search(): void {
    this.message = '';
    this.searching = true;
    this.time = 0;
    this.stop = meet({
      onLink: (link, host) => this.greet(link, host),
      onError: (message) => this.back(message),
    });
  }

  private greet(link: Link, host: boolean): void {
    const { settings, progress } = this.context;
    const open = settings.value.unlockAll
      ? [...CHARACTERS, ...STAGES].map((one) => one.id)
      : [...progress.characters(), ...progress.stages()];
    this.net = new NetPlay(link, host, { version: CODE_VERSION, open });
  }

  private back(message: string): void {
    this.hangUp();
    this.searching = false;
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
      step: this.net ? 'linked' : this.searching ? 'search' : 'stopped',
      message: this.message,
      time: this.time,
      guide: guideKeys(this.context)[0],
    });
  }
}
