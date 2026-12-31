/** 아케이드 이야기: 등장인물·세 갈래 길·장면 대본. 화면은 이 자료만 보고 그린다. */

const T = 'tyrannosaurus', R = 'triceratops', V = 'velociraptor';
const PACHY = 'pachycephalosaurus', CARNO = 'carnotaurus', ANKY = 'ankylosaurus';
const STEGO = 'stegosaurus', THERI = 'therizinosaurus', BRACHIO = 'brachiosaurus';
const PTERA = 'pteranodon', DILO = 'dilophosaurus', SPINO = 'spinosaurus';

export const SHORT_NAMES: Record<string, string> = {
  [T]: '티라노', [R]: '트리케라', [V]: '벨로', [PACHY]: '파키', [CARNO]: '카르노', [ANKY]: '안킬로',
  [STEGO]: '스테고', [THERI]: '테리지노', [BRACHIO]: '브라키오', [PTERA]: '프테라', [DILO]: '딜로포', [SPINO]: '스피노',
};

/** 배우의 자세. lie는 쓰러짐, sad는 고개 숙임, reel은 놀라 젖힘, shiver는 덜덜 떪. */
export type Pose = 'stand' | 'roar' | 'sad' | 'reel' | 'lie' | 'shiver';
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
}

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
}

export interface StoryScript {
  stage: string;
  cast: Record<string, { x: number; face: 1 | -1; pose?: Pose }>;
  props?: Record<string, PropState>;
  snow?: boolean;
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

const LEFT = 180, RIGHT = 460;
/** 싸우기 전 마주 선 둘. */
const facing = (hero: string, rival: string): StoryScript['cast'] => ({ [hero]: { x: -120, face: 1 }, [rival]: { x: RIGHT, face: -1 } });
/** 싸운 뒤: 진 쪽이 누워 있다가 일어난다. */
const beaten = (hero: string, rival: string): StoryScript['cast'] => ({ [hero]: { x: LEFT, face: 1 }, [rival]: { x: RIGHT, face: -1, pose: 'lie' } });
const enter = (hero: string): Beat => act(0.8, { to: { [hero]: LEFT }, time: 0.8 });
const riseUp = (rival: string): Beat => act(0.9, { pose: { [rival]: 'lie' }, emote: { [rival]: 'sweat' } });

export const PROLOGUE: StoryScript = {
  stage: 'jungle',
  cast: { [T]: { x: 105, face: 1 }, [R]: { x: 285, face: 1 }, [V]: { x: 435, face: 1 } },
  props: { pedestal: { kind: 'pedestal', x: 560 }, stone: { kind: 'stone', x: 560, y: 22, glow: true } },
  beats: [
    tell('공룡 섬을 따뜻하게 해 주는 태양의 돌.\n그 앞에서 셋이 다투고 있었다.'),
    say(T, '내가 제일 세! 비켜!', { pose: { [T]: 'roar' }, face: { [R]: -1, [V]: -1 } }),
    act(0.45, { pose: { [T]: 'stand', [R]: 'reel' }, to: { [T]: 140, [R]: 305 }, time: 0.18, sound: 'hit_light' }),
    say(R, '밀지 마!', { pose: { [R]: 'roar' } }),
    act(0.5, { pose: { [T]: 'reel', [R]: 'stand', [V]: 'reel' }, to: { [T]: 95, [R]: 330, [V]: 475 }, time: 0.18, sound: 'hit_heavy', shake: true }),
    say(V, '어, 어어…?', { to: { [V]: 505 }, time: 0.3, emote: { [V]: 'sweat' }, props: { stone: { kind: 'stone', x: 578, y: 0, arc: 14, glow: true } } }),
    act(1.2, {
      pose: { [T]: 'reel', [R]: 'reel', [V]: 'reel' }, sound: 'meteor_impact', shake: true, flash: true, time: 1.1,
      props: {
        stone: null, piece0: { kind: 'piece0', x: 200, y: 420, arc: 60 }, piece1: { kind: 'piece1', x: 430, y: 440, arc: 60 },
        piece2: { kind: 'piece2', x: 720, y: 400, arc: 60 },
      },
    }),
    tell('태양의 돌이 세 조각으로 깨져 날아갔다!', { props: { piece0: null, piece1: null, piece2: null } }),
    tell('해가 흐려지고, 섬에 눈이 내리기 시작했다.', { snow: true, pose: { [T]: 'shiver', [R]: 'shiver', [V]: 'shiver' } }),
  ],
};

const POWER: StoryRoute = {
  id: 'power', hero: T, title: '힘의 조각', note: '힘센 티라노가 숨긴 말', unlocks: [PACHY, CARNO, ANKY],
  fights: [
    {
      stage: 'jungle', rival: PACHY,
      before: {
        stage: 'jungle', snow: true,
        cast: { [T]: { x: 150, face: 1 }, [R]: { x: 330, face: -1 }, [V]: { x: 500, face: -1 }, [PACHY]: { x: 780, face: -1 } },
        beats: [
          tell('그날, 티라노는…'),
          say(T, '너희가 밀어서 깨진 거야!', { pose: { [T]: 'roar' }, sound: 'trex_roar' }),
          say(R, '네가 먼저 밀었잖아!', { pose: { [T]: 'stand', [R]: 'roar' } }),
          say(V, '나, 난 안 밀었어! 진짜야!', { pose: { [R]: 'stand' }, emote: { [V]: 'sweat' } }),
          say(T, '됐어! 나 혼자 찾아올 거야!', { pose: { [T]: 'roar' } }),
          act(0.9, { pose: { [T]: 'stand' }, face: { [R]: 1, [V]: 1 }, to: { [R]: 780, [V]: 800 }, time: 0.85 }),
          act(0.9, { to: { [PACHY]: RIGHT }, time: 0.7, props: { ball: { kind: 'piece0', x: 395, y: 0, arc: 40 } }, sound: 'jump' }),
          say(PACHY, '통통! 이 공 진짜 잘 튄다!', { hop: [PACHY], props: { ball: { kind: 'piece0', x: 395, y: 0, arc: 46 } } }),
          say(T, '그거 태양의 돌이야! 돌려줘!', { emote: { [T]: '!' } }),
          say(PACHY, '내가 주운 공인데? 박치기로 이기면 줄게!', { pose: { [PACHY]: 'roar' }, sound: 'pachy_butt' }),
        ],
      },
      after: {
        stage: 'jungle', snow: true, cast: beaten(T, PACHY), props: { ball: { kind: 'piece0', x: 390, y: 0 } },
        beats: [
          riseUp(PACHY),
          say(PACHY, '아직이야! 마지막 박치기!', { pose: { [PACHY]: 'stand' }, hop: [PACHY] }),
          act(0.9, { to: { [PACHY]: 410 }, time: 0.8, props: { ball: { kind: 'piece0', x: 720, y: 260, arc: 90 } }, sound: 'pachy_butt', shake: true }),
          say(PACHY, '어… 어어? 너무 세게 받았다! 사막까지 날아갔어!', { props: { ball: null }, emote: { [PACHY]: 'sweat' } }),
          say(T, '뭐?! 사막까지 뛰어야 되잖아!', { pose: { [T]: 'roar' }, emote: { [T]: '!' } }),
          say(PACHY, '미안… 그거 그렇게 중요한 거였어?', { pose: { [T]: 'stand', [PACHY]: 'sad' } }),
        ],
      },
    },
    {
      stage: 'desert', rival: CARNO,
      before: {
        stage: 'desert', snow: true, cast: facing(T, CARNO),
        beats: [
          enter(T),
          say(CARNO, '달리기 시합에 온 걸 환영한다! 상품은 하늘에서 떨어진 돌!', { pose: { [CARNO]: 'roar' }, sound: 'carno_snort' }),
          say(T, '그거 태양의 돌이야. 없으면 섬이 다 얼어붙어!', { pose: { [CARNO]: 'stand' } }),
          say(CARNO, '거짓말! 갖고 싶어서 그러지?'),
          say(CARNO, '상품은 딴 데 숨겼지! 이기면 알려 줄게!', { hop: [CARNO] }),
        ],
      },
      after: {
        stage: 'desert', snow: true, cast: beaten(T, CARNO),
        beats: [
          riseUp(CARNO),
          say(CARNO, '어? 사막에 눈이 오네…', { pose: { [CARNO]: 'shiver' }, emote: { [CARNO]: '?' } }),
          say(CARNO, '진짜였어? 어쩌지, 자랑하려고 박물관에 맡겼는데.', { pose: { [CARNO]: 'sad' } }),
          say(T, '박물관? 거긴 안킬로 할아버지가 지키는 데잖아!', { emote: { [T]: 'sweat' } }),
          say(CARNO, '미안. 다음엔 말부터 들을게!', { pose: { [CARNO]: 'stand' } }),
        ],
      },
    },
    {
      stage: 'museum', rival: ANKY,
      before: {
        stage: 'museum', cast: facing(T, ANKY), props: { piece: { kind: 'piece0', x: 330, y: 0 } },
        beats: [
          enter(T),
          say(ANKY, '이 돌이 왜 깨졌는지… 아는가?'),
          say(T, '…친구들이 밀어서요.', { emote: { [T]: 'sweat' } }),
          say(ANKY, '흠. 눈을 피하는구먼. 거짓말하는 자에게는 못 주네.', { emote: { [ANKY]: '...' } }),
          say(T, '그럼 힘으로 가져갈 거예요!', { pose: { [T]: 'roar' }, sound: 'trex_roar' }),
        ],
      },
      after: {
        stage: 'museum', cast: beaten(T, ANKY), props: { piece: { kind: 'piece0', x: 330, y: 0 } },
        beats: [
          riseUp(ANKY),
          say(ANKY, '힘은 충분하구먼. 다시 묻지. 왜 깨졌나?', { pose: { [ANKY]: 'stand' } }),
          say(T, '…….', { emote: { [T]: '...' }, pose: { [T]: 'sad' } }),
          say(T, '…내가 먼저 밀었어요.'),
          say(ANKY, '그 말이 제일 무거웠을 게야. 이제 가져가게.', { props: { piece: { kind: 'piece0', x: 250, y: 0, arc: 30 } } }),
          say(T, '이 말, 트리케라한테 해야 돼!', { pose: { [T]: 'stand' }, hop: [T] }),
        ],
      },
    },
    {
      stage: 'jungle', rival: R,
      before: {
        stage: 'jungle', snow: true, cast: facing(T, R),
        beats: [
          enter(T),
          say(T, '트리케라, 나 할 말이…'),
          say(R, '또 내 탓 하려고? 안 들어!', { pose: { [R]: 'roar' }, sound: 'trike_snort' }),
          say(T, '아니, 그게 아니라…!', { pose: { [R]: 'stand' }, emote: { [T]: 'sweat' } }),
          say(R, '맨날 소리만 지르면서! 이번엔 안 참아!', { hop: [R] }),
        ],
      },
      after: {
        stage: 'jungle', snow: true, cast: beaten(T, R),
        beats: [
          riseUp(R),
          say(T, '내가 먼저 밀었어. 네 탓 해서 미안해.', { pose: { [R]: 'stand', [T]: 'sad' } }),
          say(R, '…그 말 하려고 온 거야?', { emote: { [R]: '?' } }),
          say(R, '나도 맞밀었잖아. 나도 미안.', { pose: { [R]: 'sad' } }),
          act(0.9, { pose: { [T]: 'stand', [R]: 'stand' }, emote: { [T]: 'heart', [R]: 'heart' }, props: { piece: { kind: 'piece0', x: 320, y: 30, glow: true } }, flash: true, sound: 'star_twinkle' }),
          tell('차갑던 「힘의 조각」이 다시 빛나기 시작했다!'),
        ],
      },
    },
  ],
};

const GUARD: StoryRoute = {
  id: 'guard', hero: R, title: '지킴의 조각', note: '혼자 다 하려는 트리케라', unlocks: [STEGO, THERI, BRACHIO],
  fights: [
    {
      stage: 'meadow', rival: STEGO,
      before: {
        stage: 'meadow', snow: true, cast: facing(R, STEGO), props: { flowers: { kind: 'crushed', x: 330 } },
        beats: [
          tell('그날, 트리케라는…'),
          enter(R),
          say(R, '둘 다 가 버렸네. 괜찮아, 이런 건 늘 내가 치웠으니까.', { emote: { [R]: '...' } }),
          say(STEGO, '내 꽃밭! 네가 밟았지?', { pose: { [STEGO]: 'roar' }, sound: 'stego_swing' }),
          say(R, '난 지금 왔어. 여기 떨어진 돌 못 봤어?', { pose: { [STEGO]: 'stand' }, emote: { [R]: '?' } }),
          say(STEGO, '범인은 꼭 그렇게 말하더라!', { hop: [STEGO] }),
        ],
      },
      after: {
        stage: 'meadow', snow: true, cast: beaten(R, STEGO), props: { flowers: { kind: 'crushed', x: 330 } },
        beats: [
          riseUp(STEGO),
          say(STEGO, '어? 네 발자국이 아니네. 이건… 긴 발톱이야!', { pose: { [STEGO]: 'sad' }, emote: { [STEGO]: '!' } }),
          say(STEGO, '돌을 주워서 눈 덮인 숲으로 갔어. 의심해서 미안해.', { pose: { [STEGO]: 'stand' } }),
          say(R, '꽃밭은 나중에 내가 다 고쳐 줄게.'),
          say(STEGO, '혼자서? 이 넓은 걸?', { emote: { [STEGO]: '?' } }),
        ],
      },
    },
    {
      stage: 'snow', rival: THERI,
      before: {
        stage: 'snow', snow: true, cast: facing(R, THERI), props: { eggs: { kind: 'eggs', x: 555 }, piece: { kind: 'piece1', x: 595, y: 0 } },
        beats: [
          enter(R),
          say(THERI, '오, 오지 마! 이거 못 줘!', { pose: { [THERI]: 'shiver' }, emote: { [THERI]: 'sweat' } }),
          say(R, '그게 없으면 섬이 다 얼어.'),
          say(THERI, '이게 없으면 이 알들이 먼저 얼어!', { pose: { [THERI]: 'roar' }, sound: 'theri_slash' }),
        ],
      },
      after: {
        stage: 'snow', snow: true, cast: beaten(R, THERI), props: { eggs: { kind: 'eggs', x: 555 }, piece: { kind: 'piece1', x: 595, y: 0 } },
        beats: [
          riseUp(THERI),
          say(THERI, '가져가… 난 발톱만 길지, 약하니까.', { pose: { [THERI]: 'sad' } }),
          say(R, '…못 가져가겠어. 알부터 따뜻한 데로 옮기자.', { emote: { [R]: '...' } }),
          say(THERI, '정말? 브라키오 할머니 둥지가 제일 따뜻하댔어!', { pose: { [THERI]: 'stand' }, hop: [THERI] }),
        ],
      },
    },
    {
      stage: 'jungle', rival: BRACHIO,
      before: {
        stage: 'jungle', snow: true, cast: { [R]: { x: -120, face: 1 }, [BRACHIO]: { x: 480, face: -1 } }, props: { eggs: { kind: 'eggs', x: -10, y: 14 } },
        beats: [
          tell('트리케라는 알을 모두 안고 정글까지 걸었다.'),
          act(1, { to: { [R]: LEFT }, time: 0.9, props: { eggs: { kind: 'eggs', x: 320, y: 0 } } }),
          say(BRACHIO, '알은… 맡아 주마. 그런데 너는… 왜 혼자 들고 왔니?'),
          say(R, '제가 다 할 수 있어요.', { emote: { [R]: 'sweat' } }),
          say(BRACHIO, '그래? 그럼… 나를 밀어 보렴.', { pose: { [BRACHIO]: 'roar' }, sound: 'brachio_trumpet' }),
        ],
      },
      after: {
        stage: 'jungle', snow: true, cast: beaten(R, BRACHIO), props: { eggs: { kind: 'eggs', x: 320 } },
        beats: [
          riseUp(BRACHIO),
          say(BRACHIO, '힘이 세구나. 그런데 다리가… 떨리네.', { pose: { [BRACHIO]: 'stand', [R]: 'shiver' } }),
          say(R, '…사실은 힘들어요. 도와주세요.', { pose: { [R]: 'sad' } }),
          say(BRACHIO, '그 말을… 기다렸단다.', { emote: { [BRACHIO]: 'heart' } }),
          say(BRACHIO, '알은 이제 따뜻하단다. 조각을… 가져가렴.', { props: { piece: { kind: 'piece1', x: 262, y: 0, arc: 50 } } }),
          say(R, '친구한테도 말해 볼게요. 도와 달라고!', { pose: { [R]: 'stand' }, hop: [R] }),
        ],
      },
    },
    {
      stage: 'meadow', rival: V,
      before: {
        stage: 'meadow', snow: true, cast: { [R]: { x: -120, face: 1 }, [V]: { x: RIGHT, face: 1, pose: 'sad' } }, props: { flowers: { kind: 'crushed', x: 330 } },
        beats: [
          tell('꽃밭을 고치러 돌아오니, 도망갔던 벨로가 숨어 있었다.'),
          enter(R),
          say(R, '벨로! 왜 도망갔어?', { face: { [V]: -1 }, pose: { [V]: 'stand' }, emote: { [R]: '!', [V]: 'sweat' } }),
          say(V, '어차피 네가 다 할 거잖아! 난 필요 없지?'),
          say(R, '그런 말 한 적 없어!', { pose: { [R]: 'roar' } }),
          say(V, '맨날 "내가 할게"라며!', { pose: { [R]: 'stand', [V]: 'roar' }, sound: 'velo_screech' }),
        ],
      },
      after: {
        stage: 'meadow', snow: true, cast: beaten(R, V), props: { flowers: { kind: 'crushed', x: 330 } },
        beats: [
          riseUp(V),
          say(R, '미안. 나 혼자 못 해. 같이 해 줄래?', { pose: { [V]: 'stand', [R]: 'sad' } }),
          say(V, '…진작 말하지! 어디부터 고칠까?', { pose: { [R]: 'stand' }, hop: [V] }),
          act(1, { props: { flowers: { kind: 'flowers', x: 330 } }, emote: { [R]: 'heart', [V]: 'heart' }, hop: [R, V], sound: 'leaves_rustle' }),
          tell('둘이 하니 꽃밭은 금방 되살아났다.'),
          act(0.7, { props: { piece: { kind: 'piece1', x: 320, y: 60, glow: true } }, flash: true, sound: 'star_twinkle' }),
          tell('차갑던 「지킴의 조각」이 다시 빛나기 시작했다!'),
        ],
      },
    },
  ],
};

const WIT: StoryRoute = {
  id: 'wit', hero: V, title: '꾀의 조각', note: '벨로의 말 못 한 비밀', unlocks: [PTERA, DILO, SPINO],
  fights: [
    {
      stage: 'lagoon', rival: PTERA,
      before: {
        stage: 'lagoon', snow: true, cast: facing(V, PTERA),
        beats: [
          tell('그날, 벨로는…'),
          enter(V),
          say(V, '난 안 밀었어! …살짝 건드리긴 했는데. 아무도 못 봤겠지?', { emote: { [V]: 'sweat' } }),
          say(PTERA, '또 사기꾼이야? 내 반짝이 가져간 녀석이랑 한패지!', { pose: { [PTERA]: 'roar' }, sound: 'ptera_screech' }),
          say(V, '아니야! 난… 어… 돌 검사관이야!', { pose: { [PTERA]: 'stand' }, emote: { [V]: 'sweat' } }),
          say(PTERA, '그런 게 어딨어!', { hop: [PTERA] }),
        ],
      },
      after: {
        stage: 'lagoon', snow: true, cast: beaten(V, PTERA),
        beats: [
          riseUp(PTERA),
          say(PTERA, '딜로포가 "더 큰 보석이랑 바꾸자" 했는데, 그냥 조개였어…', { pose: { [PTERA]: 'sad' }, props: { shell: { kind: 'shell', x: 380 } } }),
          say(V, '와, 진짜 나쁘다!'),
          say(V, '…나도 방금 거짓말했구나.', { pose: { [V]: 'sad' }, emote: { [V]: '...' } }),
          say(PTERA, '걔는 달밤 늪에 살아. 말을 다 믿지는 마!', { pose: { [PTERA]: 'stand', [V]: 'stand' } }),
        ],
      },
    },
    {
      stage: 'swamp', rival: DILO,
      before: {
        stage: 'swamp', snow: true, cast: facing(V, DILO),
        beats: [
          enter(V),
          say(DILO, '조각? 그런 거 없어. 있었는데 없어. 아니, 있어!'),
          say(V, '어느 쪽이야!', { pose: { [V]: 'roar' }, emote: { [V]: '?' } }),
          say(DILO, '이기면 알려 주지. 아마도? 히히!', { pose: { [V]: 'stand', [DILO]: 'roar' }, sound: 'dilo_shriek' }),
        ],
      },
      after: {
        stage: 'swamp', snow: true, cast: beaten(V, DILO),
        beats: [
          riseUp(DILO),
          say(DILO, '스피노한테 팔았어. 화산으로 가져갔어. 이번엔 진짜야.', { pose: { [DILO]: 'stand' } }),
          say(V, '널 어떻게 믿어?', { emote: { [V]: '?' } }),
          say(DILO, '…다들 그러더라. 그래서 나 친구 없어.', { pose: { [DILO]: 'sad' }, emote: { [DILO]: '...' } }),
          say(V, '그럼 나랑 해. 대신 거짓말 금지!', { hop: [V] }),
          say(DILO, '…정말? 거짓말 아니지?', { pose: { [DILO]: 'stand' }, emote: { [DILO]: 'heart' } }),
        ],
      },
    },
    {
      stage: 'volcano', rival: SPINO,
      before: {
        stage: 'volcano', cast: facing(V, SPINO), props: { piece: { kind: 'piece2', x: 560, y: 0 } },
        beats: [
          enter(V),
          say(SPINO, '물러서라! 나는 물의 왕, 스피노!', { pose: { [SPINO]: 'roar' }, sound: 'spino_roar' }),
          say(SPINO, '…앗, 뜨거!', { pose: { [SPINO]: 'reel' }, hop: [SPINO], emote: { [SPINO]: 'sweat' } }),
          say(V, '거기서 뭐 해? 그 조각 위험해!', { pose: { [SPINO]: 'stand' }, emote: { [V]: '!' } }),
          say(SPINO, '강이 얼어붙었다. 이 돌을 달궈 강을 녹일 것이다!'),
          say(V, '그러다 돌이 녹아 버려!', { pose: { [V]: 'roar' } }),
        ],
      },
      after: {
        stage: 'volcano', cast: beaten(V, SPINO), props: { piece: { kind: 'piece2', x: 560, y: 0 } },
        beats: [
          riseUp(SPINO),
          say(SPINO, '내 강은 이제 어쩌나… 대체 누가 돌을 깬 거냐!', { pose: { [SPINO]: 'sad' } }),
          say(V, '…나야. 나도 돌을 건드렸어.', { pose: { [V]: 'sad' }, emote: { [V]: '...' } }),
          say(V, '내가 꼭 돌려놓을게. 그럼 강도 녹을 거야!', { pose: { [V]: 'stand' } }),
          say(SPINO, '솔직하구나. 믿어 보마. 가져가라!', { pose: { [SPINO]: 'stand' }, props: { piece: { kind: 'piece2', x: 250, y: 0, arc: 110 } } }),
          say(V, '이제 티라노한테도 말해야지. …떨린다.', { pose: { [V]: 'shiver' } }),
        ],
      },
    },
    {
      stage: 'jungle', rival: T,
      before: {
        stage: 'jungle', snow: true, cast: facing(V, T),
        beats: [
          enter(V),
          say(V, '티라노, 사실 그때… 돌은 내가 건드렸어.', { pose: { [V]: 'sad' } }),
          say(T, '뭐? 아니라며! 그 말 믿고 난 트리케라 탓만 했잖아!', { pose: { [T]: 'roar' }, sound: 'trex_roar', shake: true }),
          say(V, '화내도 돼. 이번엔 안 도망가!', { pose: { [V]: 'stand', [T]: 'stand' }, hop: [V] }),
        ],
      },
      after: {
        stage: 'jungle', snow: true, cast: beaten(V, T),
        beats: [
          riseUp(T),
          say(T, '진짜 도망 안 갔네.', { pose: { [T]: 'stand' } }),
          say(V, '응. 거짓말해서 미안해.', { pose: { [V]: 'sad' } }),
          say(T, '…나도 소리 질러서 미안.', { pose: { [T]: 'sad' } }),
          act(0.9, { pose: { [T]: 'stand', [V]: 'stand' }, emote: { [T]: 'heart', [V]: 'heart' }, props: { piece: { kind: 'piece2', x: 320, y: 30, glow: true } }, flash: true, sound: 'star_twinkle' }),
          tell('차갑던 「꾀의 조각」이 다시 빛나기 시작했다!'),
        ],
      },
    },
  ],
};

export const ROUTES: readonly StoryRoute[] = [POWER, GUARD, WIT];

export const TRUE_ENDING: StoryScript = {
  stage: 'jungle', snow: true,
  cast: { [T]: { x: 105, face: 1 }, [R]: { x: 530, face: -1 }, [V]: { x: 250, face: 1 } },
  props: {
    piece0: { kind: 'piece0', x: 412, y: 74, glow: true }, piece1: { kind: 'piece1', x: 375, y: 14, glow: true }, piece2: { kind: 'piece2', x: 338, y: 74, glow: true },
  },
  beats: [
    tell('세 친구가 다시 모였다. 조각은 셋 다 빛나는데…\n서로 붙지 않았다.'),
    say(T, '왜 안 되지? 내가 더 세게…!', { pose: { [T]: 'roar' }, emote: { [T]: '?' } }),
    say(R, '아니야. 다 같이, 살살.', { pose: { [T]: 'stand' } }),
    say(V, '이번엔 아무도 안 밀기다? 하나, 둘…', { hop: [V] }),
    say(T, '셋!', {
      pose: { [T]: 'stand' }, hop: [T, R, V], time: 0.7,
      props: { piece0: { kind: 'piece0', x: 388, y: 55, glow: true }, piece1: { kind: 'piece1', x: 375, y: 33, glow: true }, piece2: { kind: 'piece2', x: 362, y: 55, glow: true } },
    }),
    act(1.3, {
      props: { piece0: null, piece1: null, piece2: null, stone: { kind: 'stone', x: 375, y: 40, glow: true } },
      flash: true, shake: true, sound: 'star_twinkle', snow: false, emote: { [T]: 'heart', [R]: 'heart', [V]: 'heart' },
    }),
    tell('태양의 돌이 환하게 빛나고, 얼었던 강이 다시 흐르기 시작했다.'),
    say(R, '다행이다. 알들도 꽃밭도 이제 괜찮겠어.'),
    say(T, '그래서… 우리 중에 누가 제일 세?', { emote: { [T]: '?' } }),
    say(V, '또 시작이야!!', { pose: { [V]: 'roar', [R]: 'roar' }, face: { [V]: -1 }, shake: true, sound: 'velo_screech' }),
  ],
};

export function routeById(id: RouteId): StoryRoute {
  const route = ROUTES.find((one) => one.id === id);
  if (!route) throw new Error(`알 수 없는 이야기: ${id}`);
  return route;
}
