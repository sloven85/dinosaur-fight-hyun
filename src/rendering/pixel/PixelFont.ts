/**
 * 화면 글꼴 로더.
 *  - 큰 글씨(제목·이름·숫자): Black Han Sans
 *  - 작은 글씨(설명·안내): Do Hyeon
 *  - 가나: 큰 글씨 Dela Gothic One, 작은 글씨 RocknRoll One
 *  - 한자: 큰 글씨 Noto Sans Black, 작은 글씨 Noto Sans Bold (중국어를 고를 때만 받는다)
 *  - 이 글꼴들에 없는 기호(가운뎃점·화살표 등): Galmuri11
 * 모두 SIL Open Font License 1.1 (public/fonts/LICENSE-*).
 *
 * Galmuri11 말고는 게임에 나오는 글자만 담았다. 새 글자를 쓰면 scripts/build-fonts.py 로 다시 뽑는다
 * (빠진 글자는 PixelFont.test.ts 가 잡는다).
 */

export const TITLE_FONT = 'BlackHanSans';
export const BODY_FONT = 'DoHyeon';
/** 위 두 글꼴과 짝을 이루는 가나 글꼴. */
export const KANA_FONT: Record<string, string> = { [TITLE_FONT]: 'DelaGothicOne', [BODY_FONT]: 'RocknRollOne' };

export interface TextFace {
  family: string;
  /** 글꼴 크기(아트 px). */
  px: number;
  /** 한글 한 글자의 폭 어림값. 캔버스가 없는 테스트에서만 쓴다. */
  advance: number;
}

export const PIXEL_FONT_FILES: ReadonlyArray<{ family: string; file: string }> = [
  { family: TITLE_FONT, file: 'fonts/BlackHanSans.woff2' },
  { family: BODY_FONT, file: 'fonts/DoHyeon.woff2' },
  { family: KANA_FONT[TITLE_FONT], file: 'fonts/DelaGothicOne.woff2' },
  { family: KANA_FONT[BODY_FONT], file: 'fonts/RocknRollOne.woff2' },
  { family: 'Galmuri11', file: 'fonts/Galmuri11.woff2' },
];

/** 이 크기부터는 굵은 제목 글꼴을 쓴다. */
export const TITLE_FROM = 14;

/** 요청 크기(아트 px, 글자 잉크 높이에 가깝다) → 글꼴. body면 커도 설명 글꼴을 쓴다. */
export function faceFor(size: number, body = false): TextFace {
  if (size >= TITLE_FROM && !body) return { family: TITLE_FONT, px: size * 1.15, advance: size };
  return { family: BODY_FONT, px: size + 2.5, advance: size };
}

/** 중국어의 한자 글꼴. 크기가 커서 그 언어를 쓸 때만 받는다. */
export const HAN_FONTS: Record<string, { title: string; body: string }> = {
  zh: { title: 'NotoSansSC-Black', body: 'NotoSansSC-Bold' },
  tw: { title: 'NotoSansTC-Black', body: 'NotoSansTC-Bold' },
};
const asked = new Set<string>();

/** 이 언어의 한자 글꼴 이름. 처음 부르면 받기 시작하고, 다 받으면 done을 부른다. */
export function hanFont(family: string, language: string, done: () => void): string | null {
  const pair = HAN_FONTS[language];
  if (!pair) return null;
  if (!asked.has(language) && typeof FontFace !== 'undefined') {
    asked.add(language);
    void Promise.all([pair.title, pair.body].map((name) => loadFont(name, `fonts/${name}.woff2`))).then(done, () => undefined);
  }
  return family === TITLE_FONT ? pair.title : pair.body;
}

async function loadFont(family: string, file: string): Promise<void> {
  const base = (import.meta.env as Record<string, string | undefined>).BASE_URL ?? '/';
  const face = new FontFace(family, `url("${base}${file}")`, { display: 'block' }) as unknown as FontFaceLike;
  const loaded = await face.load();
  // @ts-expect-error FontFace.load() 의 반환형은 환경마다 다르다(전부 글꼴 객체).
  document.fonts.add(loaded);
}

type FontFaceLike = { load(): Promise<unknown> };

let applied = false;
let failed = false;

/**
 * 글꼴 적용을 한 번만 시도한다. 성공 여부를 돌려준다(브라우저 캡처·테스트에서 즉시 확인용).
 * document 가 없는 환경(단위 테스트)에서는 false.
 */
export async function ensurePixelFonts(): Promise<boolean> {
  if (applied) return true;
  if (failed) return false;
  if (typeof document === 'undefined' || typeof FontFace === 'undefined' || !document.fonts) {
    return false;
  }
  try {
    await Promise.all(PIXEL_FONT_FILES.map(({ family, file }) => loadFont(family, file)));
    await document.fonts.ready;
    applied = true;
    return true;
  } catch {
    failed = true;
    return false;
  }
}

/** 글꼴 적용 여부(디버그·캡처 판정용). */
export function pixelFontsApplied(): boolean {
  return applied;
}
