/** 계획서 11절: 1920x1080 디자인 좌표(16:9)를 기준으로 한다. */
export const DESIGN_WIDTH = 1920;
export const DESIGN_HEIGHT = 1080;

/** 계획서 3절: 60Hz 고정 시뮬레이션. */
export const SIMULATION_HZ = 60;
export const FIXED_DT = 1 / SIMULATION_HZ;

/** 한 프레임에서 한꺼번에 처리할 수 있는 최대 경과 시간(초). 긴 정지 후 몰아서 처리하지 않는다. */
export const MAX_FRAME_DELTA = 0.25;

/** 60초 라운드, 2라운드 선승. */
export const ROUND_SECONDS = 60;
export const ROUNDS_TO_WIN = 2;
/** 무승부가 반복될 때 경기를 끝내기 위한 안전 상한. */
export const MAX_ROUNDS = 9;

/** 계획서 3절 공통 값(디자인 px, 프레임). */
/**
 * 걷기 이동속도(디자인 px/초). 아트 걷기 8아트px/90ms = 88.9아트px/s = 355.6화면px/s에 맞춘다.
 * 이 값이 어긋나면 지면에 붙은 발만큼 그림이 미끄러진다(아트는 다시 계산하지 않는다).
 */
export const BASE_MOVE_SPEED = 356;
export const JUMP_VELOCITY = -900;
export const GRAVITY = 2400;

/**
 * 화면 안쪽 여유. 실제 이동 한계는 여기에 displayBox(리그 실측 상자)만큼 더 들어온 값이라
 * 티라노 기준 x 411~1509이고, 그 안에서 스프라이트(가장 긴 앞끝 364)가 화면 밖으로 나가지 않는다.
 * 이 범위의 중점은 화면 중심±549를 넘지 않아 지면 1.00 시차(여백 ±704)를 여유 있게 소화한다.
 */
export const ARENA_LEFT = 60;
export const ARENA_RIGHT = 1860;
/** 시작 간격: 주둥이 앞끝 사이 300~360px. 티라노 앞끝 332×2 + 302 = 966(화면 중심 기준 ±483). */
export const START_X_P1 = 477;
export const START_X_P2 = 1443;

/** 계획서 2절 게이지. */
export const MAX_METER = 100;
export const START_METER = 50;
export const METER_PER_SECOND = 4;
export const METER_ON_HIT = 8;
export const METER_ON_HIT_TAKEN = 4;
/** 막은 공격 1회마다 막은 쪽이 얻는 게이지. 딱 막으면 더 얻는다. */
export const METER_ON_GUARD = 6;
export const METER_ON_PERFECT_GUARD = 12;
/** 밀쳐내기에 드는 게이지. */
export const SHOVE_COST = 50;
/** 게이지 부족으로 특수기가 나가지 않을 때 아이콘 깜빡임 프레임. */
export const SPECIAL_FLASH_FRAMES = 30;
/** 끊긴 특수기의 게이지가 돌아왔을 때 게이지가 반짝이는 프레임. */
export const REFUND_FLASH_FRAMES = 48;

/** 넉백은 지정 거리(px)를 이 프레임 동안 나눠 이동한다. */
export const KNOCKBACK_FRAMES = 15;
export const GUARD_KNOCKBACK_RATIO = 0.5;

/** 가드 시 특수기 피해 비율. 약·강공격은 0이다. 체력은 1 아래로 내려가지 않는다. */
export const GUARD_DAMAGE_SPECIAL_RATIO = 0.2;
export const GUARD_MIN_HEALTH = 1;

/** 계획서 3절 연속 피격 보호: 3회 연속 명중 후 30프레임 공격 무적(이동은 가능). */
export const CONSECUTIVE_HIT_LIMIT = 3;
export const HIT_INVULN_FRAMES = 30;
/** 연속기 첫 강공격이 상대를 넘어뜨리기까지 기다리는 프레임(이 사이에 다음 단을 잇는다). */
export const COMBO_FALL_DELAY = 7;
/** 약공격을 맞힌 뒤 다음 단추를 누를 수 있는 시간(멈춤은 세지 않는다). 천천히 누르는 아이도 이어지게 넉넉히 둔다. */
export const COMBO_WINDOW = 18;
/** 약과 강을 이만큼 어긋나게 눌러도 같이 누른 것으로 친다. */
export const CHORD_FRAMES = 5;
/** 대전에서 조금 일찍 누른 공격을 기억하는 시간. */
export const DUEL_BUFFER_FRAMES = 12;
/** 내 공격이 헛치거나 막힌 뒤의 회복 중에는 더 오래 기억한다. 눌렀는데 아무것도 안 나가는 일을 줄인다. */
export const ATTACK_BUFFER_FRAMES = 24;
/** 날린 것(골판·물결)이 맞았을 때 연속기로 이어지는 최대 틈(몸 앞끝 사이 px). */
export const COMBO_SHOT_GAP = 160;
/** 붙잡았다가 연속기로 넘어갈 때 상대가 굳어 있는 프레임. */
export const COMBO_RELEASE_STUN = 24;
/** 이어 맞을수록 덜 아프다(몇 번째로 이어 맞은 공격인지에 따른 배율). */
export const STRING_DAMAGE = [1, 0.8, 0.6, 0.5, 0.4];
/** 연속기 끝에 쓴 특수기는 아무리 늦게 이어져도 이 비율만큼은 아프다. */
export const LINKED_SPECIAL_RATIO = 0.68;
/** 아무것도 못 하고 끊긴 특수기가 돌려주는 게이지 비율. */
export const SPECIAL_REFUND = 0.5;
/** '3연타!' 표시가 남는 프레임. */
export const COMBO_SHOW_FRAMES = 50;

/** 계획서 16절 프롬프트 4: 파키케팔로사우루스 도약 돌진(지상 강공격 시작 시). */
export const LEAP_CHARGE_VELOCITY = -760;
/** 도약 중 앞으로 나가는 속도(디자인 px/초). */
export const LEAP_CHARGE_SPEED = 520;
/** 도약 전진이 유지되는 프레임 수. */
export const LEAP_CHARGE_FRAMES = 18;

/** 계획서 16절 프롬프트 4: 프테라노돈 제한된 활공. */
/** 활공 중 하강 속도 상한(디자인 px/초). */
export const GLIDE_FALL_SPEED = 150;
/** 한 번 뜬 뒤 활공할 수 있는 최대 프레임(1.5초). */
export const GLIDE_MAX_FRAMES = 90;

/** 계획서 3절 입력 보관: 공격 버튼의 새 누름을 최대 120ms 보관(60Hz에서 7프레임). */
export const INPUT_BUFFER_FRAMES = 7;

/** 라운드 연출 길이(프레임). */
export const ROUND_INTRO_FRAMES = 90;
export const ROUND_OVER_FRAMES = 120;
/** 시간이 다 됐을 때 '타임업!'을 외치는 동안. 이만큼 지나야 누가 이겼는지 가려 준다. */
export const TIME_UP_FRAMES = 72;

/**
 * 기술 판정 상자의 가로 기준(마스터 결정 2026-10-01): 몸 앞끝(displayBox.right)에서
 * 얼마나 더 앞으로 나가는지(디자인 px). 약 < 강 < 특수 순서를 지킨다.
 * moves.json의 가로 값은 상자 모양(폭·여러 상자 간 간격)만 쓰고, 위치는 이 기준으로 다시 잡는다.
 */
export const HITBOX_OVERSHOOT = { light: 45, heavy: 100, special: 160 } as const;

/** 화면 전환 직후 입력을 막는 틱 수(60Hz에서 18틱 = 0.3초). */
export const SCENE_INPUT_BLOCK_FRAMES = 18;
