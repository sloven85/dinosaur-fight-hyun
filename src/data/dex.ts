/**
 * 공룡 도감에 싣는 진짜 공룡 이야기.
 *
 * 영국 자연사박물관 공룡 사전과 미국 자연사박물관 등에서 확인한 것만 적는다. 크기는 어림한 값이고,
 * 학자마다 생각이 다른 것은 단정하지 않는다. 공룡이 낸 소리는 아무도 모르므로 싣지 않는다.
 */
export interface DexEntry {
  /** 이름의 뜻. */
  meaning: string;
  food: string;
  /** 살던 때와 곳. */
  era: string;
  years: string;
  place: string;
  /** 시대 띠에 찍을 자리(백만 년 전). */
  mya: number;
  fact: string;
  /** 몸길이와 머리까지의 높이(m). 익룡의 길이는 서 있을 때의 폭이다. */
  length: number;
  height: number;
  sizeLabel: string;
  sizeNote: string;
  /** 도감에서 뒤에 깔리는 경기장. */
  stage: string;
}

const LAST = { era: '백악기 끝', years: '약 6,800만~6,600만 년 전', place: '북아메리카', mya: 67 };

export const DEX: Record<string, DexEntry> = {
  tyrannosaurus: {
    ...LAST, meaning: '폭군 도마뱀', food: '고기',
    fact: '땅에 살던 동물 가운데 무는 힘이 가장 센 편이에요. 뼈까지 부술 수 있었어요.',
    length: 12, height: 4.5, sizeLabel: '몸길이 약 12m', sizeNote: '어린이 열 명을 한 줄로 이은 길이', stage: 'jungle',
  },
  triceratops: {
    ...LAST, meaning: '뿔이 세 개인 얼굴', food: '풀과 나뭇잎',
    fact: '눈 위의 뿔은 길이가 1m쯤 돼요. 티라노사우루스와 같은 때, 같은 곳에 살았어요.',
    length: 9, height: 3, sizeLabel: '몸길이 약 9m', sizeNote: '자동차 두 대를 이은 길이', stage: 'meadow',
  },
  velociraptor: {
    meaning: '날쌘 도둑', food: '고기', era: '백악기 뒤쪽', years: '약 7,400만~7,000만 년 전', place: '몽골과 중국', mya: 72,
    fact: '앞다리뼈에 깃털이 붙었던 자국이 있어요. 몸에 깃털이 나 있었을 거예요.',
    length: 1.8, height: 0.8, sizeLabel: '몸길이 약 1.8m', sizeNote: '생각보다 작지요? 어린이보다 키가 작아요', stage: 'desert',
  },
  spinosaurus: {
    meaning: '가시 도마뱀', food: '물고기', era: '백악기 가운데', years: '약 9,900만~9,400만 년 전', place: '북아프리카', mya: 97,
    fact: '지금까지 알려진 고기 먹는 공룡 가운데 가장 길어요. 등의 돛은 높이가 1.5m쯤 돼요.',
    length: 14, height: 4.5, sizeLabel: '몸길이 약 14m', sizeNote: '버스보다도 긴 길이', stage: 'lagoon',
  },
  ankylosaurus: {
    ...LAST, meaning: '뼈가 서로 붙은 도마뱀', food: '풀과 나뭇잎',
    fact: '꼬리 끝에 단단한 뼈 곤봉이 있어요. 큰 곤봉은 상대의 뼈를 부러뜨릴 만큼 셌어요.',
    length: 7, height: 1.8, sizeLabel: '몸길이 약 7m', sizeNote: '자동차 한 대 반을 이은 길이', stage: 'cave',
  },
  stegosaurus: {
    meaning: '지붕 도마뱀', food: '풀과 나뭇잎', era: '쥐라기 끝', years: '약 1억 5,500만~1억 4,500만 년 전', place: '북아메리카', mya: 150,
    fact: '등에는 골판이 17개쯤, 꼬리에는 가시가 4개 있어요. 티라노사우루스보다 훨씬 먼저 살았어요.',
    length: 8, height: 3.5, sizeLabel: '몸길이 약 8m', sizeNote: '자동차 두 대보다 조금 짧은 길이', stage: 'meadow',
  },
  carnotaurus: {
    meaning: '고기 먹는 황소', food: '고기', era: '백악기 끝', years: '약 7,200만~6,900만 년 전', place: '남아메리카 아르헨티나', mya: 70,
    fact: '눈 위에 황소처럼 뿔이 두 개 있어요. 앞다리는 아주 짧지만 달리기는 빨랐을 거예요.',
    length: 8, height: 3, sizeLabel: '몸길이 약 8m', sizeNote: '자동차 두 대보다 조금 짧은 길이', stage: 'desert',
  },
  pachycephalosaurus: {
    meaning: '머리가 두꺼운 도마뱀', food: '풀과 나뭇잎', era: '백악기 끝', years: '약 7,000만~6,600만 년 전', place: '북아메리카', mya: 68,
    fact: '머리뼈 두께가 20cm를 넘어요. 정말 박치기를 했는지는 학자들이 아직 알아보는 중이에요.',
    length: 4.5, height: 1.8, sizeLabel: '몸길이 약 4.5m', sizeNote: '자동차 한 대만 한 길이', stage: 'jungle',
  },
  therizinosaurus: {
    meaning: '낫 도마뱀', food: '풀과 나뭇잎', era: '백악기 끝', years: '약 7,000만 년 전', place: '몽골', mya: 70,
    fact: '앞발톱 길이가 50cm나 돼요. 무서워 보이지만 풀과 나뭇잎을 먹었을 거예요.',
    length: 10, height: 5, sizeLabel: '몸길이 약 10m', sizeNote: '버스와 비슷한 길이', stage: 'snow',
  },
  dilophosaurus: {
    meaning: '볏이 두 개인 도마뱀', food: '고기', era: '쥐라기 앞쪽', years: '약 1억 8,500만 년 전', place: '북아메리카', mya: 185,
    fact: '머리에 얇은 볏이 두 개 있어요. 영화에서처럼 독을 뱉었다는 증거는 없어요.',
    length: 6, height: 2.2, sizeLabel: '몸길이 약 6m', sizeNote: '어린이 다섯 명을 한 줄로 이은 길이', stage: 'swamp',
  },
  brachiosaurus: {
    meaning: '팔 도마뱀', food: '나뭇잎', era: '쥐라기 끝', years: '약 1억 5,400만 년 전', place: '북아메리카', mya: 154,
    fact: '앞다리가 뒷다리보다 길어요. 목도 아주 길어서 높은 나무의 잎을 먹기 좋았어요.',
    length: 22, height: 12, sizeLabel: '몸길이 약 22m', sizeNote: '버스 두 대를 이은 길이', stage: 'jungle',
  },
  pteranodon: {
    meaning: '날개는 있고 이빨은 없다', food: '물고기', era: '백악기 뒤쪽', years: '약 8,500만 년 전', place: '북아메리카', mya: 85,
    fact: '사실은 공룡이 아니라 하늘을 나는 익룡이에요! 공룡과는 가까운 친척이에요.',
    length: 2.2, height: 1.8, sizeLabel: '날개를 펴면 약 6m', sizeNote: '어린이 다섯 명이 나란히 팔을 벌린 길이', stage: 'volcano',
  },
};
