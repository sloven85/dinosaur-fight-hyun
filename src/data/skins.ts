/**
 * 공룡 색. 그림을 새로 그리지 않고, 몸과 줄무늬에 쓴 색만 골라 밝고 어두운 차례를 지키며 바꾼다.
 * 배·눈·발톱·뿔·윤곽선은 그대로 둔다.
 */
export const SKINS = [
  { id: 'base', name: '원래 색' },
  { id: 'red', name: '레드', ramp: ['#3d0710', '#8e1624', '#d8303a', '#f4695f', '#ffb3a1'] },
  { id: 'green', name: '그린', ramp: ['#06301f', '#0f6b3c', '#2fae55', '#77d873', '#c9f5ae'] },
  { id: 'sky', name: '스카이', ramp: ['#103a66', '#2a7cc0', '#63c3f2', '#a3e4ff', '#e2faff'] },
  { id: 'purple', name: '퍼플', ramp: ['#241046', '#52278f', '#8a4cd0', '#b98aee', '#e3cdff'] },
  { id: 'pink', name: '핑크', ramp: ['#651c47', '#bf4583', '#f780b4', '#ffb2d3', '#ffe2ee'] },
  { id: 'white', name: '화이트', ramp: ['#6f7690', '#b4bcd0', '#eef1f7', '#ffffff', '#ffffff'] },
  { id: 'black', name: '블랙', ramp: ['#0c0c12', '#1c1d28', '#353746', '#575b70', '#8b90a8'] },
  { id: 'silver', name: '실버', ramp: ['#262d3a', '#5b687b', '#9facbd', '#dbe5ee', '#ffffff'] },
  { id: 'gold', name: '골드', ramp: ['#4a2604', '#a5670c', '#eeb422', '#ffe062', '#fffbd0'] },
] as const;

/** 공룡마다 세는 것: 싸운 판, 이긴 판, 한 라운드도 안 지고 이긴 판, 특수기로 끝내고 이긴 판. */
export const FEATS = ['plays', 'wins', 'cleans', 'finishes'] as const;
export type Feat = (typeof FEATS)[number];

/** 그 공룡으로 해내면 열리는 색. 원래 색만 처음부터 쓴다. hint가 있으면 열릴 때까지 무슨 색인지 숨긴다. */
export const SKIN_GOALS: Readonly<Record<string, { feat: Feat; need: number; hint?: string }>> = {
  red: { feat: 'plays', need: 1 },
  green: { feat: 'plays', need: 2 },
  sky: { feat: 'plays', need: 3 },
  purple: { feat: 'wins', need: 2 },
  pink: { feat: 'plays', need: 5 },
  white: { feat: 'plays', need: 7 },
  black: { feat: 'wins', need: 5 },
  silver: { feat: 'cleans', need: 3, hint: '한 라운드도 지지 말고 이겨 보세요' },
  gold: { feat: 'finishes', need: 3, hint: '마지막 한 방을 특수기로 끝내 보세요' },
};

/** 온라인 인사에서 공룡·경기장 이름과 섞이지 않게 쓰는 이름. */
export const skinKey = (characterId: string, skin: string): string => `skin:${characterId}:${skin}`;

export type SkinId = (typeof SKINS)[number]['id'];
/** 어느 그림으로 그릴지: 원래 그림(false), 2P용 그림(true), 색을 바꾼 그림(색 이름). */
export type Look = boolean | SkinId;

/** 두 사람이 고른 색으로 실제 그림을 정한다. 같은 공룡에 같은 색이면 2P를 바꿔 구별한다. */
export function resolveLooks(characters: readonly [string, string], skins: readonly [SkinId, SkinId]): [Look, Look] {
  const own = (skin: SkinId): Look => (skin === 'base' ? false : skin);
  const clash = characters[0] === characters[1] && skins[0] === skins[1];
  return [own(skins[0]), clash ? skins[1] === 'base' : own(skins[1])];
}

/** 몸에 쓴 색: 색상 범위(도, 0을 넘겨 이어짐) · 채도 하한 · 명도 상한 · 몸 색의 대표 밝기. */
interface Coat { from: number; to: number; sat: number; max?: number; mid: number }
const COATS: Record<string, Coat> = {
  tyrannosaurus: { from: 50, to: 150, sat: 0.5, mid: 0.5 },
  triceratops: { from: 340, to: 19, sat: 0.5, mid: 0.42 },
  velociraptor: { from: 335, to: 46, sat: 0.62, mid: 0.48 },
  spinosaurus: { from: 170, to: 226, sat: 0.18, mid: 0.38 },
  ankylosaurus: { from: 340, to: 19, sat: 0.6, mid: 0.3 },
  stegosaurus: { from: 55, to: 150, sat: 0.3, mid: 0.48 },
  carnotaurus: { from: 340, to: 12, sat: 0.5, mid: 0.36 },
  pachycephalosaurus: { from: 340, to: 30, sat: 0.24, max: 0.8, mid: 0.45 },
  therizinosaurus: { from: 285, to: 358, sat: 0.12, mid: 0.43 },
  dilophosaurus: { from: 5, to: 150, sat: 0.55, mid: 0.6 },
  brachiosaurus: { from: 180, to: 230, sat: 0.1, mid: 0.52 },
  pteranodon: { from: 235, to: 345, sat: 0.12, mid: 0.38 },
};

const STOPS = [0.25, 0.6, 1, 1.4, 1.9];
/** 이보다 어두운 도트는 윤곽선이다. */
const INK = 0.2;

const ramps = new Map<string, number[][]>();
function rampOf(skin: Look): number[][] | null {
  const found = SKINS.find((one) => one.id === skin);
  if (!found || !('ramp' in found)) return null;
  let ramp = ramps.get(found.id);
  if (!ramp) ramps.set(found.id, ramp = found.ramp.map((hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))));
  return ramp;
}

/** 도트 하나의 새 색(0xRRGGBB). 몸이 아니면 그대로 돌려준다. */
export function skinColor(characterId: string, skin: Look, r: number, g: number, b: number): number {
  const same = (r << 16) | (g << 8) | b, coat = COATS[characterId], ramp = rampOf(skin);
  if (!coat || !ramp) return same;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), span = max - min, value = max / 255;
  if (value < INK || value > (coat.max ?? 1) || !span || span / max < coat.sat) return same;
  const hue = (60 * (max === r ? (g - b) / span : max === g ? 2 + (b - r) / span : 4 + (r - g) / span) + 360) % 360;
  if (coat.from < coat.to ? hue < coat.from || hue > coat.to : hue < coat.from && hue > coat.to) return same;
  const at = (0.3 * r + 0.59 * g + 0.11 * b) / 255 / coat.mid;
  let i = 0;
  while (i < STOPS.length - 2 && at > STOPS[i + 1]) i++;
  const t = Math.max(0, Math.min(1, (at - STOPS[i]) / (STOPS[i + 1] - STOPS[i])));
  const [nr, ng, nb] = ramp[i].map((from, n) => Math.round(from + (ramp[i + 1][n] - from) * t));
  return (nr << 16) | (ng << 8) | nb;
}
