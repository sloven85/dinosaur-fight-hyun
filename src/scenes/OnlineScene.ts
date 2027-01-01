import { tr } from '../i18n';
import { CODE_VERSION } from 'virtual:asset-version';
import type { GameContext } from '../core/GameContext';
import { seedRandom } from '../core/random';
import { safeLocalStorage } from '../core/settings';
import { CHARACTERS, STAGES } from '../data';
import { SKINS, skinKey } from '../data/skins';
import { NetPlay, type Link } from '../net/NetPlay';
import { NAME_MAX, PASSWORD_MAX, browseRooms, cleanName, hostRoom, type Room, type RoomBrowser } from '../net/PeerLink';
import { drawOnlineScreen, type OnlineView } from '../rendering/pixel/OnlineScreen';
import { AskForm, type AskField } from '../ui/AskForm';
import { moveListIndex } from '../ui/menu';
import { BaseScene } from './BaseScene';
import { CharacterSelectScene } from './CharacterSelectScene';
import { ModeScene } from './ModeScene';
import { guideKeys } from './guideKeys';

/** 이 기기에 적어 두는 내 이름과 마지막 방 이름. */
const STORAGE_KEY = 'dino-fighters.online.v1';
const WRONG = '비밀번호가 달라요';

/** 온라인 대전: 한 사람이 방을 만들고, 다른 사람이 목록에서 골라 들어간다. */
export class OnlineScene extends BaseScene {
  /** 캡처 스크립트·진단용 고정 이름(번들에서 클래스 이름이 압축되어도 유지). */
  readonly sceneId = 'OnlineScene';
  readonly local = true;
  private step: Exclude<OnlineView['step'], 'linked'> = 'menu';
  private index = 0;
  private time = 0;
  private name = '';
  private roomName = '';
  private made = '';
  private rooms: Room[] = [];
  private form: AskForm | null = null;
  private browser: RoomBrowser | null = null;
  private stop: (() => void) | null = null;
  private net: NetPlay | null = null;

  /** message: 먼저 보여 줄 말(연결이 끊겨 돌아왔을 때). */
  constructor(private message = '') {
    super();
  }

  enter(context: GameContext): void {
    super.enter(context);
    context.audio.playBgm('title');
    try {
      const saved = JSON.parse(safeLocalStorage()?.getItem(STORAGE_KEY) ?? '{}') as Record<string, unknown> | null;
      this.name = cleanName(saved?.name);
      this.roomName = cleanName(saved?.room);
    } catch { /* 저장된 것이 깨졌으면 빈칸으로 시작한다. */ }
  }

  exit(): void {
    this.hangUp();
  }

  protected tick(dt: number): void {
    this.time += dt;
    if (this.net && this.follow(this.net)) return;
    const { input } = this.context;
    if (this.form) {
      // 화면 버튼과 게임패드로도 창을 닫을 수 있다.
      if (input.anyPressed('cancel')) this.closeForm();
      else if (input.anyPressed('confirm')) this.form.submit();
      return;
    }
    if (input.anyPressed('cancel')) {
      if (this.step === 'menu') this.context.setScene(new ModeScene('online'));
      else this.back('');
      return;
    }
    const count = this.step === 'menu' ? 3 : this.step === 'rooms' ? this.rooms.length : 0;
    if (!count) return;
    if (input.anyPressed('up')) this.index = moveListIndex(this.index, count, -1);
    if (input.anyPressed('down')) this.index = moveListIndex(this.index, count, 1);
    if (!input.anyPressed('confirm')) return;
    this.message = '';
    if (this.step === 'rooms') this.pick(this.rooms[this.index]);
    else [() => this.askRoom(), () => this.browse(), () => this.askName()][this.index]();
  }

  // --- 글자 적기 ---

  private ask(heading: string, fields: AskField[], ok: string, done: (values: string[]) => void): void {
    this.closeForm();
    this.form = new AskForm(heading, fields, ok, (values) => { this.closeForm(); done(values); }, () => this.closeForm(), !this.context.input.touching);
  }

  private closeForm(): void {
    this.form?.close();
    this.form = null;
  }

  private askName(): void {
    this.ask('내 이름', [{ label: '대전할 때 보일 이름', value: this.name, max: NAME_MAX }], '정하기', ([name]) => {
      this.name = cleanName(name);
      this.save();
    });
  }

  private askRoom(): void {
    const usual = this.roomName || cleanName(this.name ? tr('{0}의 방', this.name) : tr('공룡 방'));
    this.ask('방 만들기', [
      { label: '방 이름', value: usual, max: NAME_MAX },
      { label: '비밀번호 (없어도 돼요)', value: '', max: PASSWORD_MAX },
    ], '만들기', ([name, password]) => {
      const room = { name: cleanName(name) || usual, owner: this.name, password: cleanName(password, PASSWORD_MAX) };
      // 저절로 붙은 이름은 적어 두지 않는다. 내 이름을 바꾸면 같이 바뀌어야 한다.
      if (room.name !== usual) { this.roomName = room.name; this.save(); }
      this.made = room.name;
      this.go('making');
      this.stop = hostRoom(room, {
        onOpen: () => this.go('hosting'),
        onLink: (link) => this.greet(link, true),
        onError: (message) => this.back(message),
      });
    });
  }

  private save(): void {
    try { safeLocalStorage()?.setItem(STORAGE_KEY, JSON.stringify({ name: this.name, room: this.roomName })); }
    catch { /* 저장이 막혀 있어도 이번에는 그대로 쓴다. */ }
  }

  // --- 방 찾기 ---

  private browse(): void {
    this.go('rooms');
    this.rooms = [];
    this.index = 0;
    this.browser = browseRooms({
      onRooms: (rooms) => {
        // 목록이 바뀌어도 가리키던 방을 계속 가리킨다.
        const at = rooms.findIndex((room) => room.place === this.rooms[this.index]?.place);
        this.rooms = rooms;
        this.index = Math.max(0, at);
      },
      onRefused: () => { this.message = WRONG; },
      onLink: (link) => this.greet(link, false),
      onError: (message) => this.back(message),
    });
    this.stop = () => this.browser?.stop();
  }

  private pick(room: Room): void {
    if (!room.locked) { this.browser?.enter(room.place, ''); return; }
    this.ask(room.name, [{ label: '비밀번호', value: '', max: PASSWORD_MAX }], '들어가기', ([password]) => {
      this.browser?.enter(room.place, cleanName(password, PASSWORD_MAX));
    });
  }

  private greet(link: Link, host: boolean): void {
    const { settings, progress } = this.context;
    const open = settings.value.unlockAll
      ? [...[...CHARACTERS, ...STAGES].map((one) => one.id), ...CHARACTERS.flatMap(({ id }) => SKINS.map((skin) => skinKey(id, skin.id)))]
      : [...progress.characters(), ...progress.stages(), ...CHARACTERS.flatMap(({ id }) => [...progress.skins(id)].map((skin) => skinKey(id, skin)))];
    this.closeForm();
    this.message = '';
    this.net = new NetPlay(link, host, { version: CODE_VERSION, open, name: this.name });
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

  private go(step: typeof this.step): void {
    this.step = step;
    this.time = 0;
  }

  private back(message: string): void {
    this.hangUp();
    this.index = this.step === 'rooms' ? 1 : 0;
    this.go('menu');
    this.message = message;
  }

  private hangUp(): void {
    this.closeForm();
    this.stop?.();
    this.stop = this.browser = null;
    this.net?.leave();
    this.net = null;
  }

  render(g: CanvasRenderingContext2D): void {
    drawOnlineScreen(g, {
      loader: this.context.assets,
      step: this.net ? 'linked' : this.step,
      index: this.index,
      name: this.name,
      rooms: this.step === 'rooms' ? this.rooms : [],
      room: this.made,
      message: this.message,
      time: this.time,
      guide: guideKeys(this.context)[0],
    });
  }
}
