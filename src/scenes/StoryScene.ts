import type { GameContext } from '../core/GameContext';
import { PROLOGUE, TRUE_ENDING, type StoryScript } from '../data/story';
import { dotSprites } from '../rendering/pixel/DotSprites';
import { PixelBackground, preloadPixelStage } from '../rendering/pixel/PixelBackground';
import { uiBoard } from '../rendering/pixel/PixelStyle';
import { drawStoryScreen, typingSeconds } from '../rendering/pixel/StoryShow';
import type { TouchButton } from '../input/TouchPad';
import { BaseScene } from './BaseScene';
import { guideKeys } from './guideKeys';

/** 취소를 이만큼(초) 누르고 있으면 장면을 건너뛴다. */
const SKIP_SECONDS = 0.8;
/** 그림이 늦어도 이만큼만 기다린다. */
const WAIT_SECONDS = 4;

/** 이야기 장면. 대본을 한 박자씩 보여 주고 끝나면 done을 부른다. */
export class StoryScene extends BaseScene {
  readonly sceneId = 'StoryScene';
  readonly tapConfirm = true;
  readonly touchButtons: readonly TouchButton[] = [['confirm', '다음'], ['cancel', '건너뛰기']];
  private index = 0;
  private beatTime = 0;
  private time = 0;
  private skip = 0;
  /** 앞 장면을 건너뛰며 누르고 있던 취소가 이 장면까지 넘기지 않게, 한 번 떼야 센다. */
  private skipArmed = false;
  private waited = 0;
  private stageReady = false;
  private started = false;
  private finished = false;
  private backdrop: PixelBackground | null = null;

  constructor(private readonly script: StoryScript, private readonly done: () => void) {
    super();
  }

  enter(context: GameContext): void {
    super.enter(context);
    for (const id of Object.keys(this.script.cast)) dotSprites(context.assets).request(id);
    if (this.script.beats.some((beat) => beat.map || beat.trip)) uiBoard(context.assets, 'stage');
    void preloadPixelStage(context.assets, this.script.stage).catch(() => undefined).then(() => { this.stageReady = true; });
    // 이야기 동안은 잔잔한 곡, 싸움이 시작되면 경기장 곡으로 바뀐다.
    context.audio.playBgm(this.script === TRUE_ENDING ? 'ending' : 'story');
  }

  exit(): void {
    this.backdrop?.dispose();
    this.backdrop = null;
    this.context.audio.stopBgm();
  }

  protected tick(dt: number): void {
    if (this.finished) return;
    const input = this.context.input;
    const holding = input.anyHeld('cancel');
    if (!holding) this.skipArmed = true;
    this.skip = holding && this.skipArmed ? this.skip + dt : 0;
    if (this.skip >= SKIP_SECONDS) { this.finish(); return; }

    if (!this.started) {
      this.waited += dt;
      const sprites = dotSprites(this.context.assets);
      const ready = this.stageReady && Object.keys(this.script.cast).every((id) => sprites.has(id));
      if (!ready && this.waited < WAIT_SECONDS) return;
      this.started = true;
      this.cue();
    }
    this.time += dt;
    this.beatTime += dt;
    const beat = this.script.beats[this.index];
    if (!beat.text) {
      if (this.beatTime >= (beat.hold ?? 1)) this.next();
    } else if (input.anyPressed('confirm')) {
      if (this.beatTime < typingSeconds(beat)) this.beatTime = typingSeconds(beat);
      else { this.context.audio.playSfx('ui_move'); this.next(); }
    }
  }

  private next(): void {
    if (this.index + 1 >= this.script.beats.length) { this.finish(); return; }
    this.index += 1;
    this.beatTime = 0;
    this.cue();
  }

  private cue(): void {
    const sound = this.script.beats[this.index].sound;
    if (sound) this.context.audio.playSfx(sound);
  }

  private finish(): void {
    this.finished = true;
    this.done();
  }

  /** 처음 이야기에서는 모두 잠들고, 마지막 이야기에서는 모두 깨어 있다. */
  private get awake(): [number, number, number] {
    if (this.script === PROLOGUE) return [0, 0, 0];
    if (this.script === TRUE_ENDING) return [1, 1, 1];
    return this.context.progress.powers(this.context.session.arcade?.route);
  }

  render(g: CanvasRenderingContext2D): void {
    drawStoryScreen(g, {
      loader: this.context.assets,
      script: this.script,
      index: this.index,
      beatTime: this.beatTime,
      time: this.time,
      skip: Math.min(1, this.skip / SKIP_SECONDS),
      background: this.backdrop ??= new PixelBackground(this.context.assets),
      awake: this.awake,
      guides: guideKeys(this.context),
    });
  }
}
