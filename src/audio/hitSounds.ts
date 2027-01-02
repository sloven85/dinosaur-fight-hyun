import type { MatchEvent } from '../combat/Match';
import { COMBO_ROUTES, comboLook } from '../combat/combos';

/**
 * 맞는 소리를 동작에 맞춘다: 물면 이빨, 할퀴면 발톱, 꼬리로 치면 꼬리 소리.
 * 소문자는 작은 공격, 대문자는 큰 공격, '-'는 공통 타격음(빛·포효·던지는 것)이다.
 * 차례: 첫 약 · 첫 강 · 특수 | LL LH HL HH · LLL LLH LHL LHH HLL HLH HHL HHH · 공중 RL RH
 */
const MOVE_SOUNDS: Record<string, string> = {
  tyrannosaurus: 'bB-|bRrRrBBRBRRBRB',
  triceratops: 'sRR|sRsrrRRRRRRFRR',
  velociraptor: 'cCC|sCcscCsRCCcRcC',
  spinosaurus: 'cTB|bCccsTBCrTbTcT',
  ankylosaurus: 'rTT|rTrTrTRTTTTTRT',
  stegosaurus: 's--|sFrsrTsTTFsFs-',
  carnotaurus: 'sRR|sRsRrRRRRRsRRR',
  pachycephalosaurus: 'rRR|rRrrrRRRRRrRrR',
  parasaurolophus: 'sR-|srrR-TsRsFsFr-',
  therizinosaurus: 'cCC|cCsssCCCCCCCcC',
  dilophosaurus: 's-s|cRcRrCrCsC-RrC',
  brachiosaurus: 'tFF|rRRrrTtTRTTFRF',
  pteranodon: 'sR-|stssrTTstssRsR',
};

const SOUNDS: Record<string, { id: string; gain: number }> = {
  b: { id: 'move_bite', gain: 1 }, B: { id: 'move_bite_big', gain: 0.9 },
  c: { id: 'move_claw', gain: 1 }, C: { id: 'move_claw_big', gain: 0.9 },
  s: { id: 'move_stab', gain: 1 },
  r: { id: 'move_bump', gain: 1 }, R: { id: 'move_ram', gain: 0.9 },
  t: { id: 'move_tail', gain: 0.7 }, T: { id: 'move_tail', gain: 0.9 },
  f: { id: 'move_bump', gain: 1 }, F: { id: 'move_stomp', gain: 0.9 },
};

/** 맞은 기술의 소리. 전용 소리가 없으면 undefined(공통 타격음을 쓴다). again이면 같은 기술이 이어서 때린 것이라 작게 낸다. */
export function moveSound(event: Pick<MatchEvent, 'attackerId' | 'moveId' | 'kind' | 'opening'>, again = false): { id: string; gain: number } | undefined {
  const row = MOVE_SOUNDS[event.attackerId ?? ''];
  // 발과 곤봉으로 땅을 친 울림은 몸이 안 닿아도 땅 울리는 소리가 난다.
  if (!event.moveId && event.kind !== 'light' && (event.attackerId === 'brachiosaurus' || event.attackerId === 'ankylosaurus')) return SOUNDS.F;
  if (!row || !event.moveId) return undefined;
  // 물어서 던지는 연속기는 첫 타가 무는 소리다.
  if (event.opening && comboLook(event.moveId, true) === 'bite') return SOUNDS.b;
  const [first, chain] = row.split('|');
  const route = [...COMBO_ROUTES, 'RL', 'RH'].findIndex((one) => event.moveId === `${event.attackerId}_${one}`);
  // 여러 번 나눠 때리는 강공격은 한 대 한 대가 약한 타격으로 적혀 있어 기술 이름을 먼저 본다.
  const named = ['light', 'heavy', 'special'].findIndex((kind) => event.moveId === `${event.attackerId}_${kind}`);
  const slot = named >= 0 ? named : event.kind === 'light' ? 0 : event.kind === 'heavy' ? 1 : 2;
  // 달려가며 치기 같은 공통 기술은 그 공룡의 첫 공격 소리를 쓴다.
  const letter = route >= 0 ? chain[route] : first[slot];
  return SOUNDS[again ? letter.toLowerCase() : letter];
}
