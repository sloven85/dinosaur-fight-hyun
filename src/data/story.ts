/** 아케이드 이야기: 등장인물·세 갈래 길·장면 대본. 화면은 이 자료만 보고 그린다. */

const T = 'tyrannosaurus', R = 'triceratops', V = 'velociraptor';
const PACHY = 'pachycephalosaurus', CARNO = 'carnotaurus', ANKY = 'ankylosaurus';
const STEGO = 'stegosaurus', THERI = 'therizinosaurus', BRACHIO = 'brachiosaurus';
const PTERA = 'pteranodon', DILO = 'dilophosaurus', SPINO = 'spinosaurus';

export const SHORT_NAMES: Record<string, string> = {
  [T]: '티라노', [R]: '트리케라', [V]: '벨로', [PACHY]: '파키', [CARNO]: '카르노', [ANKY]: '안킬로',
  [STEGO]: '스테고', [THERI]: '테리지노', [BRACHIO]: '브라키오', [PTERA]: '프테라', [DILO]: '딜로포', [SPINO]: '스피노',
  // 만드는 중인 확장팩 공룡.
  parasaurolophus: '파라',
};

/** 배우의 자세. lie는 쓰러짐, sad는 고개 숙임, reel은 놀라 젖힘, shiver는 덜덜 떪, fly는 날아가기(날개 있는 공룡만).
 *  박치기(파키만)는 세 박자다: brace 물러나 벼르기, ram 달려와 뛰어들기, butt 이마로 쾅. */
export type Pose = 'brace' | 'ram' | 'butt' | 'fly' | 'stand' | 'roar' | 'sad' | 'reel' | 'lie' | 'shiver';
export type PropKind = 'stone' | 'piece0' | 'piece1' | 'piece2' | 'eggs' | 'shell' | 'pedestal' | 'flowers' | 'crushed';

export interface PropState {
  kind: PropKind;
  /** 바닥 기준 가로 위치와 높이(아트 px). */
  x: number;
  y?: number;
  /** 이 자리로 날아올 때 그리는 포물선 높이. 자리가 그대로면 제자리에서 통통 튄다. */
  arc?: number;
  /** 빛나는지. */
  glow?: boolean;
  /** 금이 가서 빛이 새는지(온전한 돌만). */
  crack?: boolean;
  /** 부딪혀 흔들리는지. 제단은 잠깐 떨고, 돌은 계속 기우뚱거린다. */
  wobble?: boolean;
  /** 제단 가장자리로 굴러가 뚝 떨어진다. */
  fall?: boolean;
  /** 박치기에 맞아 잠깐 멈춘 뒤 튕겨 나간다. far면 하늘 끝까지 날아가 반짝하고 사라진다. */
  hit?: 'near' | 'far';
}

/** 태양의 돌을 올려 둔 돌 제단: 가로 자리와 윗면의 높이·반너비(아트 px). 어느 장면에서나 같은 자리다. */
export const ALTAR = { x: 540, top: 96, half: 42 } as const;
const altar: PropState = { kind: 'pedestal', x: ALTAR.x };

/** 공룡 나라 지도의 자리. 여섯 섬에 꽃밭·동굴·정글 섬 반대쪽 끝을 더했다. */
export type MapSpot = 'jungle' | 'jungleEnd' | 'volcano' | 'meadow' | 'snow' | 'lagoon' | 'swamp' | 'desert' | 'cave';

/** 장면의 한 박자. 글이 있으면 확인을 누를 때까지 기다리고, 없으면 hold초 뒤 넘어간다. */
export interface Beat {
  who?: string;
  text?: string;
  hold?: number;
  /** 움직이는 데 걸리는 시간(초). */
  time?: number;
  pose?: Record<string, Pose>;
  to?: Record<string, number>;
  face?: Record<string, 1 | -1>;
  /** 제자리에서 폴짝 뛴다. */
  hop?: string[];
  emote?: Record<string, '!' | '?' | '...' | 'heart' | 'sweat'>;
  /** null이면 치운다. 적지 않은 물건은 그대로 둔다. */
  props?: Record<string, PropState | null>;
  sound?: string;
  shake?: boolean;
  flash?: boolean;
  snow?: boolean;
  /** 태양의 돌을 크게 비춘다. */
  closeup?: boolean;
  /** 지도 장면: 온기가 퍼짐(warm), 세 조각이 날아가 떨어짐(fly), 모든 섬이 얼어붙음(cold). */
  map?: 'warm' | 'fly' | 'cold';
  /** 이 조각의 힘이 깨어난다(0 해님, 1 나뭇잎, 2 바람). time초 동안 세계에 퍼진다. */
  wake?: 0 | 1 | 2;
  /** 돌이 깨져 세 힘이 모두 잠든다. */
  sleep?: boolean;
  /** 지도 위를 걸어 다른 곳으로 가는 장면. piece는 그곳에서 반짝이는 조각, mate는 뒤따라가는 친구. */
  trip?: { who: string; path: MapSpot[]; piece?: 0 | 1 | 2; mate?: string };
  /** 이 박자에만 잠깐 비추는 다른 곳. 끝나면 하던 무대로 돌아온다. */
  cut?: { stage: string; cast: StoryScript['cast']; props?: Record<string, PropState>; snow?: boolean };
  /** 같은 경기장의 다른 자리. 배경을 좌우로 뒤집어 그린다. */
  mirror?: boolean;
}

export interface StoryScript {
  stage: string;
  cast: Record<string, { x: number; face: 1 | -1; pose?: Pose }>;
  props?: Record<string, PropState>;
  snow?: boolean;
  mirror?: boolean;
  /** 처음부터 돌이 온전해 세 힘이 깨어 있는지. */
  whole?: boolean;
  beats: Beat[];
}

export type RouteId = 'power' | 'guard' | 'wit';

export interface StoryFight { stage: string; rival: string; before: StoryScript; after: StoryScript }

export interface StoryRoute {
  id: RouteId;
  hero: string;
  title: string;
  note: string;
  /** 끝까지 깨면 열리는 공룡. */
  unlocks: string[];
  fights: StoryFight[];
}

const say = (who: string, text: string, more: Beat = {}): Beat => ({ who, text, ...more });
const tell = (text: string, more: Beat = {}): Beat => ({ text, ...more });
const act = (hold: number, more: Beat): Beat => ({ hold, ...more });

/** 지도 위를 걸어간다. */
const trip = (who: string, path: MapSpot[], text: string, more: Beat = {}, piece?: 0 | 1 | 2, mate?: string): Beat => tell(text, { trip: { who, path, piece, mate }, time: 2.2, sound: 'leaves_rustle', ...more });

const LEFT = 180, RIGHT = 460;
/** 싸우기 전 마주 선 둘. */
const facing = (hero: string, rival: string): StoryScript['cast'] => ({ [hero]: { x: -120, face: 1 }, [rival]: { x: RIGHT, face: -1 } });
/** 싸운 뒤: 진 쪽이 누워 있다가 일어난다. */
const beaten = (hero: string, rival: string): StoryScript['cast'] => ({ [hero]: { x: LEFT, face: 1 }, [rival]: { x: RIGHT, face: -1, pose: 'lie' } });
const enter = (hero: string): Beat => act(0.8, { to: { [hero]: LEFT }, time: 0.8 });
const riseUp = (rival: string): Beat => act(0.9, { pose: { [rival]: 'lie' }, emote: { [rival]: 'sweat' } });

/*
 * 이 이야기의 규칙
 * - 태양의 돌은 여섯 섬이 모인 공룡 나라를 지키는 보물이다. 온전할 때만 햇살·꽃·바람이 온 섬에 돈다.
 * - 깨지면 세 힘이 잠들어 모든 섬에 눈이 온다. 화산은 뜨겁고 동굴은 땅속이라 눈이 없다.
 * - 돌에는 해님·나뭇잎·바람의 세 힘이 조각마다 하나씩 들었다. 깨지면 셋 다 잠들어 눈보라가 친다.
 *   조각 하나로는 아무 힘도 안 깨어난다. 셋이 다시 붙어야 햇살·꽃·바람이 차례로 돌아오고 눈이 그친다.
 * - 조각 하나는 손난로만큼만 따뜻하다. 떨어진 곳이 더워지지 않는다.
 * - 프테라는 바람이 있어야 난다. 바람이 든 파란 조각을 안고 있으면 바람이 깨어날 줄 알고 지켰다.
 * - 벨로는 둘이 미는 바람에 밀렸을 뿐 잘못이 없다. 무서워서 아프다고 말하지 못한 것이 벨로의 이야기다.
 * - 태양의 돌은 공룡 머리만큼 높은 제단 위에 있었다. 그래서 떨어져 깨졌고, 다시 붙을 때도 그 제단 위에 올린다.
 *   제단에 새긴 세 문양은 그 힘이 깨어 있을 때만 빛난다.
 * - 돌이 있던 자리는 배경을 뒤집어(mirror) 정글의 다른 곳과 구별한다.
 */
export const PROLOGUE: StoryScript = {
  stage: 'jungle', mirror: true, whole: true,
  cast: { [T]: { x: 105, face: 1 }, [R]: { x: 285, face: 1 }, [V]: { x: 435, face: 1 } },
  props: { pedestal: altar, stone: { kind: 'stone', x: ALTAR.x, y: ALTAR.top, glow: true } },
  beats: [
    tell('반짝반짝 태양의 돌은\n공룡 나라를 지키는 보물이에요.'),
    tell('돌 속에는 해님, 나뭇잎, 바람,\n세 가지 힘이 들어 있어요.', { closeup: true, sound: 'star_twinkle' }),
    tell('그 힘으로 섬마다 햇살이 비치고\n꽃이 피고, 바람이 불어요.', { map: 'warm', time: 2 }),
    say(T, '내가 제일 세! 비켜!', { pose: { [T]: 'roar' }, face: { [R]: -1, [V]: -1 } }),
    act(0.45, { pose: { [T]: 'stand', [R]: 'reel' }, to: { [T]: 140, [R]: 305 }, time: 0.18, sound: 'hit_light' }),
    say(R, '밀지 마!', { pose: { [R]: 'roar' } }),
    // 벨로가 제단에 쿵 부딪혀 돌이 기우뚱거리다가, 가장자리로 굴러 뚝 떨어진다.
    act(0.5, {
      pose: { [T]: 'reel', [R]: 'stand', [V]: 'reel' }, to: { [T]: 90, [R]: 312, [V]: 466 }, time: 0.18, sound: 'hit_heavy', shake: true,
      props: { pedestal: { ...altar, wobble: true }, stone: { kind: 'stone', x: ALTAR.x, y: ALTAR.top, glow: true, wobble: true } },
    }),
    say(V, '어, 어어…?', { face: { [V]: 1 }, emote: { [V]: 'sweat' } }),
    act(0.7, {
      pose: { [V]: 'reel' }, face: { [T]: 1, [R]: 1 }, to: { [V]: 446 }, emote: { [T]: '!', [R]: '!', [V]: '!' }, time: 0.7,
      props: { stone: { kind: 'stone', x: 606, y: 0, glow: true, fall: true } },
    }),
    tell('쩍! 돌에 금이 갔어요.\n돌 속에 든 힘이 새어 나와요!', {
      pose: { [T]: 'stand', [V]: 'stand' }, sound: 'meteor_impact', shake: true, time: 0.3,
      props: { stone: { kind: 'stone', x: 606, y: 0, glow: true, crack: true } },
    }),
    say(V, '어? 돌이 부들부들 떨려!', { emote: { [V]: '!' }, pose: { [V]: 'shiver' } }),
    act(0.35, {
      pose: { [T]: 'reel', [R]: 'reel', [V]: 'reel' }, sound: 'meteor_impact', shake: true, flash: true, sleep: true,
      props: {
        stone: null, piece0: { kind: 'piece0', x: 600, y: 8, glow: true }, piece1: { kind: 'piece1', x: 606, y: 26, glow: true }, piece2: { kind: 'piece2', x: 614, y: 8, glow: true },
      },
    }),
    act(0.9, {
      shake: true, time: 0.8,
      props: { piece0: { kind: 'piece0', x: 250, y: 340, glow: true }, piece1: { kind: 'piece1', x: 470, y: 380, glow: true }, piece2: { kind: 'piece2', x: 640, y: 360, glow: true } },
    }),
    tell('펑! 힘이 터지면서\n돌이 세 조각으로 깨졌어요!', { props: { piece0: null, piece1: null, piece2: null } }),
    tell('조각은 별똥별처럼 날아가서\n다른 섬까지 멀리멀리 떨어졌어요.', { map: 'fly', time: 2.2, sound: 'star_twinkle' }),
    tell('세 힘이 모두 잠들어서\n섬마다 눈이 와요. 더운 사막 섬에도요!', { map: 'cold', time: 1.2, snow: true }),
    tell('으, 추워! 조각 세 개를 모두 모아야\n다시 따뜻해져요.', { snow: true, pose: { [T]: 'shiver', [R]: 'shiver', [V]: 'shiver' } }),
  ],
};

const POWER: StoryRoute = {
  id: 'power', hero: T, title: '빨간 조각', note: '티라노야, 미안하다고 말해 봐!', unlocks: [PACHY, CARNO, ANKY],
  fights: [
    {
      stage: 'jungle', rival: PACHY,
      before: {
        stage: 'jungle', snow: true, mirror: true, props: { pedestal: altar },
        cast: { [T]: { x: 140, face: 1 }, [R]: { x: 310, face: -1 }, [V]: { x: 455, face: -1 }, [PACHY]: { x: 780, face: -1 } },
        beats: [
          tell('티라노의 이야기예요.'),
          say(T, '너희가 밀어서 깨졌잖아!', { pose: { [T]: 'roar' }, sound: 'trex_roar' }),
          say(R, '네가 먼저 밀었잖아!', { pose: { [T]: 'stand', [R]: 'roar' } }),
          say(V, '나도 밀려서 아팠는데…', { pose: { [R]: 'stand', [V]: 'sad' }, emote: { [V]: '...' } }),
          say(T, '흥! 빨간 조각은 나 혼자 찾을 거야!', { pose: { [T]: 'roar' } }),
          act(1.1, { pose: { [T]: 'stand' }, to: { [T]: 780 }, time: 1 }),
          trip(T, ['jungle', 'jungleEnd'], '빨간 별똥별이 떨어진 곳을 찾아\n정글 섬 끝까지 한참 걸어갔어요.', {
            mirror: false, to: { [T]: -120, [R]: 900, [V]: 900, [PACHY]: RIGHT }, face: { [T]: 1 }, props: { pedestal: null, ball: { kind: 'piece0', x: 395, y: 0 } },
          }, 0),
          enter(T),
          say(PACHY, '하늘에서 단단한 돌이 떨어졌어! 박치기하기 딱 좋다!', { hop: [PACHY] }),
          act(0.75, { pose: { [PACHY]: 'butt' }, time: 0.45, props: { ball: { kind: 'piece0', x: 350, y: 0, arc: 26, hit: 'near' } }, sound: 'pachy_butt', shake: true }),
          say(T, '하지 마! 그거 태양의 돌 조각이야! 돌려줘!', { pose: { [PACHY]: 'stand' }, emote: { [T]: '!' } }),
          say(PACHY, '싫어! 나를 이기면 줄게!', { pose: { [PACHY]: 'roar' }, sound: 'pachy_butt' }),
        ],
      },
      after: {
        stage: 'jungle', snow: true, cast: beaten(T, PACHY), props: { ball: { kind: 'piece0', x: 350, y: 0 } },
        beats: [
          riseUp(PACHY),
          say(PACHY, '한 번 더! 박치기!', { pose: { [PACHY]: 'stand' }, hop: [PACHY] }),
          act(0.7, { pose: { [PACHY]: 'brace' }, to: { [PACHY]: 512 }, time: 0.3 }),
          act(0.34, { pose: { [PACHY]: 'ram' }, to: { [PACHY]: 412 }, time: 0.34, emote: { [T]: '!' } }),
          act(1.75, {
            pose: { [PACHY]: 'butt', [T]: 'reel' }, face: { [T]: -1 }, time: 1.1, sound: 'pachy_butt', shake: true,
            props: { ball: { kind: 'piece0', x: 46, y: 236, arc: 74, hit: 'far' } },
          }),
          say(PACHY, '어, 어어? 바다 건너 사막 섬까지 날아갔다!', { pose: { [PACHY]: 'stand' }, props: { ball: null }, emote: { [PACHY]: 'sweat' } }),
          say(T, '뭐? 거기는 엄청 멀잖아!', { pose: { [T]: 'roar' }, face: { [T]: 1 }, emote: { [T]: '!' } }),
          say(PACHY, '미안해. 너무 세게 박았어.', { pose: { [T]: 'stand', [PACHY]: 'sad' } }),
        ],
      },
    },
    {
      stage: 'desert', rival: CARNO,
      before: {
        stage: 'desert', snow: true, cast: facing(T, CARNO),
        beats: [
          trip(T, ['jungleEnd', 'desert'], '징검다리를 콩콩 건너서\n사막 섬에 왔어요!'),
          enter(T),
          say(CARNO, '나는 사막에서 제일 빠른 카르노!', { pose: { [CARNO]: 'roar' }, sound: 'carno_snort' }),
          say(T, '여기 빨간 돌 조각 떨어졌지? 돌려줘!', { pose: { [CARNO]: 'stand' } }),
          say(CARNO, '응, 봤지! 그런데 그냥은 안 알려 줘!'),
          say(CARNO, '나를 이기면 어디 있는지 알려 줄게!', { hop: [CARNO] }),
        ],
      },
      after: {
        stage: 'desert', snow: true, cast: beaten(T, CARNO),
        beats: [
          riseUp(CARNO),
          say(CARNO, '으, 추워! 더운 사막에 왜 눈이 와?', { pose: { [CARNO]: 'shiver' }, emote: { [CARNO]: '?' } }),
          say(T, '태양의 돌이 깨져서 그래. 조각을 다 모아야 따뜻해져!'),
          say(CARNO, '그랬구나! 조각은 땅속 보물 동굴로 굴러갔어.', { pose: { [CARNO]: 'sad' } }),
          say(T, '보물 동굴? 안킬로 할아버지가 있는 데잖아!', { emote: { [T]: 'sweat' } }),
          say(CARNO, '응! 빨리 가서 찾아와!', { pose: { [CARNO]: 'stand' } }),
        ],
      },
    },
    {
      stage: 'cave', rival: ANKY,
      before: {
        stage: 'cave', cast: facing(T, ANKY), props: { piece: { kind: 'piece0', x: 330, y: 0 } },
        beats: [
          trip(T, ['desert', 'cave'], '사막 섬 땅속에 있는\n보물 동굴로 내려가요.', {}, 0),
          enter(T),
          say(T, '할아버지! 빨간 조각 찾으러 왔어요!'),
          say(ANKY, '티라노구나! 이건 태양의 돌 조각이잖니. 어쩌다 깨졌니?', { emote: { [ANKY]: '?' } }),
          say(T, '치, 친구들이 그랬어요.', { emote: { [T]: 'sweat' } }),
          say(ANKY, '정말이니? 거짓말하면 못 준단다.', { emote: { [ANKY]: '...' } }),
          say(T, '싫어요! 가져갈 거예요!', { pose: { [T]: 'roar' }, sound: 'trex_roar' }),
        ],
      },
      after: {
        stage: 'cave', cast: beaten(T, ANKY), props: { piece: { kind: 'piece0', x: 330, y: 0 } },
        beats: [
          riseUp(ANKY),
          say(ANKY, '힘이 세구나. 이제 사실대로 말해 주렴. 돌은 왜 깨졌니?', { pose: { [ANKY]: 'stand' } }),
          say(T, '음…', { emote: { [T]: '...' }, pose: { [T]: 'sad' } }),
          say(T, '사실은… 내가 먼저 밀었어요.'),
          say(ANKY, '솔직하게 말했구나. 참 잘했다! 자, 가져가렴.', { props: { piece: { kind: 'piece0', x: 250, y: 0, arc: 30 } } }),
          say(T, '트리케라한테 미안하다고 할래요!', { pose: { [T]: 'stand' }, hop: [T] }),
        ],
      },
    },
    {
      stage: 'jungle', rival: R,
      before: {
        stage: 'jungle', snow: true, cast: facing(T, R),
        beats: [
          trip(T, ['cave', 'desert', 'jungleEnd', 'jungle'], '빨간 조각을 꼭 안고\n정글 섬으로 돌아왔어요.'),
          enter(T),
          say(T, '트리케라! 나 왔어!'),
          say(R, '흥! 나 밀어 놓고 왜 왔어?', { pose: { [R]: 'roar' }, sound: 'trike_snort' }),
          say(T, '잠깐만! 나 할 말이 있어!', { pose: { [R]: 'stand' }, emote: { [T]: 'sweat' } }),
          say(R, '싫어! 나 아직 화났어! 덤벼!', { hop: [R] }),
        ],
      },
      after: {
        stage: 'jungle', snow: true, cast: beaten(T, R),
        beats: [
          riseUp(R),
          say(T, '괜찮아? 이제 내 말 들어 봐.', { pose: { [R]: 'stand' } }),
          say(T, '아까 내가 먼저 밀었어. 정말 미안해.', { pose: { [T]: 'sad' } }),
          say(R, '그 말 하러 왔구나! 나도 밀어서 미안해.', { pose: { [R]: 'sad' } }),
          say(R, '우리 다시 사이좋게 놀자!', { pose: { [T]: 'stand', [R]: 'stand' }, hop: [R] }),
          act(0.9, { pose: { [T]: 'stand', [R]: 'stand' }, emote: { [T]: 'heart', [R]: 'heart' }, props: { piece: { kind: 'piece0', x: 320, y: 30, glow: true } }, flash: true, sound: 'star_twinkle' }),
          tell('사이좋게 화해하니까,\n「빨간 조각」이 반짝반짝 빛나요!'),
        ],
      },
    },
  ],
};

const GUARD: StoryRoute = {
  id: 'guard', hero: R, title: '초록 조각', note: '트리케라야, 도와 달라고 말해 봐!', unlocks: [STEGO, THERI, BRACHIO],
  fights: [
    {
      stage: 'meadow', rival: STEGO,
      before: {
        stage: 'meadow', snow: true, cast: facing(R, STEGO), props: { flowers: { kind: 'crushed', x: 330 } },
        beats: [
          trip(R, ['jungle', 'volcano', 'meadow'], '트리케라의 이야기예요. 초록 조각을 찾아\n화산 섬 아래 꽃밭으로 가요.', {}, 1),
          enter(R),
          say(R, '초록 조각이 어디 있지? 나 혼자 찾아야지!', { emote: { [R]: '...' } }),
          say(STEGO, '내 꽃밭! 네가 밟았지?', { pose: { [STEGO]: 'roar' }, sound: 'stego_swing' }),
          say(R, '나 아니야! 난 지금 왔어.', { pose: { [STEGO]: 'stand' }, emote: { [R]: '?' } }),
          say(STEGO, '거짓말! 네가 밟았잖아!', { hop: [STEGO] }),
        ],
      },
      after: {
        stage: 'meadow', snow: true, cast: beaten(R, STEGO), props: { flowers: { kind: 'crushed', x: 330 } },
        beats: [
          riseUp(STEGO),
          say(STEGO, '어? 네 발자국이 아니네! 발톱이 길어.', { pose: { [STEGO]: 'sad' }, emote: { [STEGO]: '!' } }),
          say(STEGO, '테리지노 발자국이야! 조각을 주워서 눈 섬으로 갔나 봐. 화내서 미안해.', { pose: { [STEGO]: 'stand' } }),
          say(R, '괜찮아! 꽃밭은 내가 고쳐 줄게.'),
          say(STEGO, '너 혼자서? 힘들 텐데!', { emote: { [STEGO]: '?' } }),
        ],
      },
    },
    {
      stage: 'snow', rival: THERI,
      before: {
        stage: 'snow', snow: true, cast: facing(R, THERI), props: { eggs: { kind: 'eggs', x: 555 }, piece: { kind: 'piece1', x: 595, y: 0 } },
        beats: [
          trip(R, ['meadow', 'volcano', 'snow'], '테리지노를 찾아서\n눈 섬으로 건너가요.', {}, 1),
          enter(R),
          say(THERI, '오, 오지 마! 이 조각 못 줘!', { pose: { [THERI]: 'shiver' }, emote: { [THERI]: 'sweat' } }),
          say(R, '조각을 다 모아야 눈이 그쳐!'),
          say(THERI, '안 돼! 이걸 안아야 알이 조금 따뜻해!', { pose: { [THERI]: 'roar' }, sound: 'theri_slash' }),
        ],
      },
      after: {
        stage: 'snow', snow: true, cast: beaten(R, THERI), props: { eggs: { kind: 'eggs', x: 555 }, piece: { kind: 'piece1', x: 595, y: 0 } },
        beats: [
          riseUp(THERI),
          say(THERI, '졌다… 알들아, 추워서 어떡해.', { pose: { [THERI]: 'sad' } }),
          say(R, '울지 마. 알을 따뜻한 데로 데려가자!'),
          say(THERI, '고마워! 정글 섬 브라키오 할머니 품이 제일 따뜻해!', { pose: { [THERI]: 'stand' }, hop: [THERI] }),
          say(THERI, '알은 엄마인 내가 꼭 안고 갈게. 그런데 눈이 길을 막았어!'),
          say(R, '걱정 마! 눈은 내가 다 치울게!', { hop: [R] }),
        ],
      },
    },
    {
      stage: 'jungle', rival: BRACHIO,
      before: {
        stage: 'jungle', snow: true, cast: { [THERI]: { x: -120, face: 1 }, [R]: { x: -280, face: 1 }, [BRACHIO]: { x: 520, face: -1 } }, props: { eggs: { kind: 'eggs', x: -20, y: 14 }, piece: { kind: 'piece1', x: 20, y: 14 } },
        beats: [
          trip(R, ['snow', 'volcano', 'jungle'], '트리케라가 앞에서 혼자 눈을 치워요. 낑낑!\n테리지노는 알을 꼭 안고 따라가요.', {}, undefined, THERI),
          act(1, { to: { [R]: 85, [THERI]: 250 }, time: 0.9, props: { eggs: { kind: 'eggs', x: 350, y: 0 }, piece: { kind: 'piece1', x: 390, y: 0 } } }),
          say(THERI, '할머니, 알이 추워해요. 품어 주세요!'),
          say(BRACHIO, '그래, 이리 오렴. 눈이 많이 쌓였을 텐데 어떻게 왔니?'),
          say(THERI, '트리케라가 혼자 눈을 다 치웠어요!', { emote: { [THERI]: '!' } }),
          say(BRACHIO, '저런, 힘들었겠구나. 여기서 좀 쉬렴.'),
          say(R, '하나도 안 힘들어요! 할머니랑 힘겨루기도 할 수 있어요!', { emote: { [R]: 'sweat' }, hop: [R] }),
          say(BRACHIO, '허허, 그럼 살살 놀아 줄게. 힘들면 꼭 말하렴!', { sound: 'brachio_trumpet' }),
        ],
      },
      after: {
        stage: 'jungle', snow: true, cast: { [THERI]: { x: 250, face: 1 }, [R]: { x: 85, face: 1 }, [BRACHIO]: { x: 520, face: -1, pose: 'lie' } }, props: { eggs: { kind: 'eggs', x: 350 }, piece: { kind: 'piece1', x: 390, y: 0 } },
        beats: [
          riseUp(BRACHIO),
          say(BRACHIO, '아이고, 내가 졌다! 그런데 다리가 덜덜 떨리네?', { pose: { [BRACHIO]: 'stand', [R]: 'shiver' } }),
          say(R, '사실은 아까부터 힘들었어요. 도와주세요.', { pose: { [R]: 'sad' } }),
          say(BRACHIO, '그래, 힘들 때는 도와 달라고 하는 거야.', { emote: { [BRACHIO]: 'heart' } }),
          say(THERI, '맞아! 돌아가는 길은 같이 치우자!', { face: { [THERI]: -1 } }),
          say(BRACHIO, '알은 내가 따뜻하게 품어 줄게.'),
          say(THERI, '이제 알이 안 춥겠다! 조각은 네가 가져가.', { hop: [THERI], props: { piece: { kind: 'piece1', x: 170, y: 0, arc: 40 } } }),
          say(R, '고마워! 이제 친구한테도 도와 달라고 할래!', { pose: { [R]: 'stand' }, hop: [R] }),
        ],
      },
    },
    {
      stage: 'meadow', rival: V,
      before: {
        stage: 'meadow', snow: true, cast: { [R]: { x: -120, face: 1 }, [V]: { x: RIGHT, face: 1, pose: 'sad' } }, props: { flowers: { kind: 'crushed', x: 330 } },
        beats: [
          trip(R, ['jungle', 'volcano', 'meadow'], '초록 조각을 들고 꽃밭에 돌아왔어요.\n어? 벨로가 있네요!'),
          enter(R),
          say(R, '벨로! 나 이제 꽃밭 고칠 거야!', { face: { [V]: -1 }, pose: { [V]: 'stand' }, emote: { [R]: '!' } }),
          say(V, '또 너 혼자? 왜 나는 안 끼워 줘?', { emote: { [V]: '?' } }),
          say(R, '너는 작아서 힘들까 봐 그랬지.', { emote: { [R]: 'sweat' } }),
          say(V, '아니야! 나도 힘세! 한번 볼래?', { pose: { [V]: 'roar' }, sound: 'velo_screech' }),
        ],
      },
      after: {
        stage: 'meadow', snow: true, cast: beaten(R, V), props: { flowers: { kind: 'crushed', x: 330 } },
        beats: [
          riseUp(V),
          say(R, '우아, 벨로! 너 진짜 힘세다!', { pose: { [V]: 'stand' }, emote: { [R]: '!' } }),
          say(V, '그렇지? 나도 잘할 수 있어!', { hop: [V] }),
          say(R, '안 끼워 줘서 미안해. 나 좀 도와줄래?', { pose: { [R]: 'sad' } }),
          say(V, '좋아! 같이 하자!', { pose: { [R]: 'stand' }, hop: [V] }),
          act(1, { props: { flowers: { kind: 'flowers', x: 330 } }, emote: { [R]: 'heart', [V]: 'heart' }, hop: [R, V], sound: 'leaves_rustle' }),
          tell('둘이 같이 하니까 꽃이 활짝 피었어요!'),
          act(0.7, { props: { piece: { kind: 'piece1', x: 320, y: 60, glow: true } }, flash: true, sound: 'star_twinkle' }),
          tell('서로 도와주니까,\n「초록 조각」이 반짝반짝 빛나요!'),
        ],
      },
    },
  ],
};

const WIT: StoryRoute = {
  id: 'wit', hero: V, title: '파란 조각', note: '벨로야, 싫으면 싫다고 말해 봐!', unlocks: [SPINO, DILO, PTERA],
  fights: [
    {
      stage: 'lagoon', rival: SPINO,
      before: {
        stage: 'lagoon', snow: true, cast: facing(V, SPINO), props: { shell: { kind: 'shell', x: 380 } },
        beats: [
          trip(V, ['jungle', 'volcano', 'snow', 'lagoon'], '벨로의 이야기예요. 파란 조각을 찾아\n바닷가 섬으로 가요.', {}, 2),
          enter(V),
          say(V, '아까 밀려서 아팠는데… 무서워서 말 못 했어.', { pose: { [V]: 'sad' }, emote: { [V]: '...' } }),
          say(SPINO, '크앙! 너도 내 반짝이 뺏으러 왔지!', { pose: { [SPINO]: 'roar', [V]: 'stand' }, sound: 'spino_roar' }),
          say(V, '저, 저기… 그게… 조각…', { pose: { [SPINO]: 'stand', [V]: 'shiver' }, emote: { [V]: 'sweat' } }),
          say(SPINO, '뭐라고? 무슨 말이야? 너 도둑이지!', { hop: [SPINO] }),
        ],
      },
      after: {
        stage: 'lagoon', snow: true, cast: beaten(V, SPINO), props: { shell: { kind: 'shell', x: 380 } },
        beats: [
          riseUp(SPINO),
          say(SPINO, '도둑 아니었어? 말을 해 줘야 알지!', { pose: { [SPINO]: 'stand' } }),
          say(V, '응… 나는 돌 조각을 찾으러 왔어.'),
          say(SPINO, '그 조각, 내가 바닷속에서 주웠어!'),
          say(SPINO, '그런데 딜로포가 조개랑 바꾸자고 했어. 싫은데 싫다고 못 했어.', { pose: { [SPINO]: 'sad' }, props: { shell: { kind: 'shell', x: 380, arc: 14 } } }),
          say(V, '너도? 나도 싫다고 말하는 게 무서워.', { emote: { [V]: '!' } }),
          say(SPINO, '딜로포는 깜깜한 늪 섬에 살아. 우리 싫으면 싫다고 말해 보자!', { pose: { [SPINO]: 'stand' }, hop: [SPINO] }),
        ],
      },
    },
    {
      stage: 'swamp', rival: DILO,
      before: {
        stage: 'swamp', snow: true, cast: facing(V, DILO),
        beats: [
          trip(V, ['lagoon', 'swamp'], '딜로포를 찾아서\n깜깜한 늪 섬으로 가요.'),
          enter(V),
          say(V, '저기… 파란 돌 못 봤어?'),
          say(DILO, '돌? 없어! 아니, 있어! 아니, 없어!'),
          say(V, '있어, 없어?', { emote: { [V]: '?' } }),
          say(DILO, '안 알려 주지! 메롱! 메롱!', { hop: [DILO] }),
          say(V, '하, 하지 마…', { pose: { [V]: 'shiver' }, emote: { [V]: 'sweat' } }),
          say(DILO, '뭐? 무슨 말인지 모르겠는데? 히히!', { pose: { [V]: 'stand', [DILO]: 'roar' }, sound: 'dilo_shriek' }),
        ],
      },
      after: {
        stage: 'swamp', snow: true, cast: beaten(V, DILO),
        beats: [
          riseUp(DILO),
          say(V, '놀리지 마! 나 싫어!', { pose: { [V]: 'roar', [DILO]: 'stand' }, sound: 'velo_screech' }),
          say(DILO, '싫었어? 재밌어하는 줄 알았어. 미안해.', { pose: { [V]: 'stand', [DILO]: 'sad' }, emote: { [DILO]: '!' } }),
          say(V, '괜찮아! 이제 놀리지 마.'),
          say(DILO, '응, 약속! 조각은 화산 섬 프테라한테 줬어. 꼭 필요하대!', { pose: { [DILO]: 'stand' } }),
          say(V, '우아, 싫다고 말하니까 되네!', { hop: [V] }),
        ],
      },
    },
    {
      stage: 'volcano', rival: PTERA,
      before: {
        stage: 'volcano', cast: facing(V, PTERA), props: { piece: { kind: 'piece2', x: 560, y: 0 } },
        beats: [
          trip(V, ['swamp', 'desert', 'jungle', 'volcano'], '프테라를 찾아서\n뜨거운 화산 섬으로 가요.', {}, 2),
          enter(V),
          say(PTERA, '저리 가! 여기는 내 새 둥지야!', { pose: { [PTERA]: 'roar' }, sound: 'ptera_screech' }),
          say(V, '그 파란 조각, 돌려줘!', { pose: { [PTERA]: 'stand' }, emote: { [V]: '!' } }),
          say(PTERA, '싫어! 이건 바람이 든 조각이야! 나는 바람이 있어야 날 수 있어!', { hop: [PTERA] }),
          say(V, '안 돼! 우리한테 꼭 필요해!', { pose: { [V]: 'roar' }, sound: 'velo_screech' }),
        ],
      },
      after: {
        stage: 'volcano', cast: beaten(V, PTERA), props: { piece: { kind: 'piece2', x: 560, y: 0 } },
        beats: [
          riseUp(PTERA),
          say(PTERA, '바람이 잠들어서 못 날아. 꼭 안고 있으면 바람이 깨어날 줄 알았어…', { pose: { [PTERA]: 'sad' } }),
          say(V, '하나만 있으면 안 깨어나! 셋을 다 붙여야 바람이 불어!'),
          say(PTERA, '정말? 바닷가에도 날아갈 수 있어?', { pose: { [PTERA]: 'stand' }, emote: { [PTERA]: '!' }, hop: [PTERA] }),
          say(PTERA, '너는 하고 싶은 말을 참 잘하는구나! 자, 받아!', { props: { piece: { kind: 'piece2', x: 250, y: 0, arc: 110 } } }),
          say(V, '이제 티라노한테도 말할 수 있어!', { hop: [V] }),
        ],
      },
    },
    {
      stage: 'jungle', rival: T,
      before: {
        stage: 'jungle', snow: true, cast: facing(V, T),
        beats: [
          trip(V, ['volcano', 'jungle'], '파란 조각을 꼭 안고\n정글 섬으로 돌아왔어요.'),
          enter(V),
          say(V, '티라노! 너희가 밀어서 나 아팠어!', { emote: { [V]: '!' } }),
          say(T, '뭐? 나는 너 안 밀었어!', { pose: { [T]: 'roar' }, sound: 'trex_roar', shake: true }),
          say(V, '둘이 밀다가 나까지 쿵 밀렸잖아!', { pose: { [T]: 'stand', [V]: 'roar' } }),
          say(T, '그럼 그때 왜 말 안 했어?', { pose: { [V]: 'stand' }, emote: { [T]: '?' } }),
          say(V, '무서워서 못 했어! 이제 도망 안 갈 거야! 덤벼!', { pose: { [V]: 'roar' }, sound: 'velo_screech' }),
        ],
      },
      after: {
        stage: 'jungle', snow: true, cast: beaten(V, T),
        beats: [
          riseUp(T),
          say(T, '우아, 진짜 도망 안 갔네!', { pose: { [T]: 'stand' } }),
          say(V, '나 그때 진짜 아팠어. 이제 밀지 마!'),
          say(T, '아팠구나. 몰랐어. 밀어서 미안해.', { pose: { [T]: 'sad' } }),
          say(V, '괜찮아! 말하니까 기분 좋다!', { pose: { [T]: 'stand' }, hop: [V] }),
          act(0.9, { pose: { [T]: 'stand', [V]: 'stand' }, emote: { [T]: 'heart', [V]: 'heart' }, props: { piece: { kind: 'piece2', x: 320, y: 30, glow: true } }, flash: true, sound: 'star_twinkle' }),
          tell('싫은 걸 싫다고 말하니까,\n「파란 조각」이 반짝반짝 빛나요!'),
        ],
      },
    },
  ],
};

export const ROUTES: readonly StoryRoute[] = [POWER, GUARD, WIT];

export const TRUE_ENDING: StoryScript = {
  stage: 'jungle', snow: true, mirror: true,
  cast: { [T]: { x: 100, face: 1 }, [V]: { x: 240, face: 1 }, [R]: { x: 398, face: 1 } },
  // 저마다 찾아온 조각을 제단 위에 올려놓았다.
  props: {
    pedestal: altar,
    piece0: { kind: 'piece0', x: ALTAR.x + 34, y: ALTAR.top, glow: true }, piece1: { kind: 'piece1', x: ALTAR.x, y: ALTAR.top, glow: true },
    piece2: { kind: 'piece2', x: ALTAR.x - 34, y: ALTAR.top, glow: true },
  },
  beats: [
    tell('세 친구가 다시 모였어요.\n그런데 조각이 안 붙어요!'),
    say(T, '왜 안 붙지? 더 세게 밀까?', { pose: { [T]: 'roar' }, emote: { [T]: '?' } }),
    // 세 친구가 저마다 배운 말을 해야 돌이 붙는다: 싫어, 미안해, 도와줘.
    say(V, '싫어! 밀지 마!', { pose: { [T]: 'stand', [V]: 'roar' }, face: { [V]: -1 }, sound: 'velo_screech' }),
    say(T, '앗, 미안해!', { pose: { [T]: 'sad', [V]: 'stand' } }),
    say(R, '혼자는 안 돼. 다 같이 도와줘!', { pose: { [T]: 'stand' }, face: { [V]: 1, [R]: -1 } }),
    say(V, '좋아! 하나, 둘…', { hop: [V] }),
    say(T, '셋!', {
      pose: { [T]: 'stand' }, face: { [R]: 1 }, hop: [T, R, V], time: 0.7,
      props: {
        piece0: { kind: 'piece0', x: ALTAR.x + 13, y: ALTAR.top + 16, arc: 16, glow: true }, piece1: { kind: 'piece1', x: ALTAR.x, y: ALTAR.top, glow: true },
        piece2: { kind: 'piece2', x: ALTAR.x - 13, y: ALTAR.top + 16, arc: 16, glow: true },
      },
    }),
    act(1.3, {
      props: { piece0: null, piece1: null, piece2: null, stone: { kind: 'stone', x: ALTAR.x, y: ALTAR.top, glow: true } },
      flash: true, shake: true, sound: 'star_twinkle', emote: { [T]: 'heart', [R]: 'heart', [V]: 'heart' },
    }),
    tell('태양의 돌이 다시 반짝!\n잠자던 세 힘이 깨어나요!'),
    tell('해님의 힘이 깨어나\n구름 사이로 햇살이 비쳐요!', { wake: 0, time: 1.6, sound: 'star_twinkle' }),
    say(CARNO, '와! 사막이 다시 따뜻해졌어!', { cut: { stage: 'desert', cast: { [CARNO]: { x: 320, face: 1 } } }, hop: [CARNO], sound: 'carno_snort' }),
    tell('나뭇잎의 힘이 깨어나\n눈 사이로 꽃이 활짝 피어요!', { wake: 1, time: 2, sound: 'leaves_rustle' }),
    say(STEGO, '내 꽃밭에 꽃이 활짝 피었어!', { cut: { stage: 'meadow', snow: true, cast: { [STEGO]: { x: 320, face: 1 } }, props: { flowers: { kind: 'flowers', x: 320 } } }, hop: [STEGO] }),
    tell('바람의 힘이 깨어나\n눈구름을 멀리멀리 날려 보내요!', { wake: 2, time: 2.4, sound: 'leaves_rustle' }),
    say(PTERA, '바람이다! 바닷가까지 날아갈래!', { cut: { stage: 'volcano', cast: { [PTERA]: { x: 320, face: 1 } } }, pose: { [PTERA]: 'roar' }, sound: 'ptera_screech' }),
    act(2.7, { cut: { stage: 'lagoon', cast: { [PTERA]: { x: -90, face: 1, pose: 'fly' }, [SPINO]: { x: 430, face: -1 } } }, to: { [PTERA]: 740 }, time: 2.8, hop: [SPINO], emote: { [SPINO]: '!' }, sound: 'leaves_rustle' }),
    tell('모든 섬에 눈이 그쳤어요.\n이제 어디나 따뜻해요!', { map: 'warm', time: 2, snow: false }),
    say(R, '와, 따뜻하다! 이제 안 추워!'),
    say(T, '그런데 우리 중에 누가 제일 세?', { emote: { [T]: '?' } }),
    say(V, '또 시작이야!', { pose: { [V]: 'roar' }, face: { [V]: -1 }, shake: true, sound: 'velo_screech' }),
    say(R, '셋이 힘을 합칠 때가 제일 세지!', { pose: { [V]: 'stand' }, face: { [V]: 1, [R]: -1 }, hop: [R], sound: 'trike_snort' }),
    act(1.6, { hop: [T, R, V], emote: { [T]: 'heart', [R]: 'heart', [V]: 'heart' }, sound: 'star_twinkle' }),
  ],
};

export function routeById(id: RouteId): StoryRoute {
  const route = ROUTES.find((one) => one.id === id);
  if (!route) throw new Error(`알 수 없는 이야기: ${id}`);
  return route;
}
