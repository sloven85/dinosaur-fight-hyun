import { DE } from './de';
import { EN } from './en';
import { ES } from './es';
import { FR } from './fr';
import { JA } from './ja';
import { PT } from './pt';
import { TW } from './tw';
import { ZH } from './zh';

/**
 * 화면 글의 언어. 코드와 자료에는 한국어로 적고, 그 글을 그대로 열쇠로 써서 바꾼다.
 * 글자를 그리는 곳(PixelStyle의 bake)이 tr을 거치므로, 통째로 그리는 글은 사전에 넣기만 하면 된다.
 * 말을 끼워 넣거나 줄을 나누는 글만 쓰는 곳에서 tr을 부른다.
 */
export const LANGUAGES = [{ id: 'ko', name: '한국어' }, { id: 'en', name: 'English' }, { id: 'es', name: 'Español' }, { id: 'pt', name: 'Português' },
  { id: 'de', name: 'Deutsch' }, { id: 'fr', name: 'Français' }, { id: 'ja', name: 'にほんご' },
  { id: 'zh', name: '简体中文' }, { id: 'tw', name: '繁體中文' },
] as const;
export type Language = (typeof LANGUAGES)[number]['id'];

const BOOKS: Record<Language, Readonly<Record<string, string>> | null> = { ko: null, en: EN, es: ES, pt: PT, de: DE, fr: FR, ja: JA, zh: ZH, tw: TW };
let now: Language = 'ko';

export const language = (): Language => now;
/** 진행자 목소리의 언어. 목소리를 아직 안 만든 언어는 영어로 말한다. 중국어는 간체와 번체가 한 목소리를 쓴다. */
const SPOKEN = ['ko', 'en', 'es', 'pt', 'de', 'fr', 'ja', 'zh'] as const;
export const voiceLanguage = (): (typeof SPOKEN)[number] => SPOKEN.find((one) => one === (now === 'tw' ? 'zh' : now)) ?? 'en';
export const isLanguage = (value: unknown): value is Language => LANGUAGES.some((one) => one.id === value);

/** 기기 언어. 우리가 모르는 언어면 영어. */
export function deviceLanguage(): Language {
  const full = typeof navigator === 'undefined' ? 'ko' : (navigator.language ?? 'ko').toLowerCase();
  const own = /^zh.*(tw|hk|mo|hant)/.test(full) ? 'tw' : full.slice(0, 2);
  return isLanguage(own) ? own : 'en';
}

export function setLanguage(next: Language): void {
  now = next;
  if (typeof document === 'undefined' || !document.documentElement) return;
  document.documentElement.lang = { zh: 'zh-Hans', tw: 'zh-Hant' }[next as string] ?? next;
  document.title = tr('다이노 파이터즈');
}

/** 지금 언어의 글. {0}, {1}… 자리에는 args를 (그것도 옮겨서) 끼운다. 사전에 없으면 그대로 둔다. */
export function tr(korean: string, ...args: ReadonlyArray<string | number>): string {
  const book = BOOKS[now], found = (value: string): string => (book && Object.hasOwn(book, value) ? book[value] : value);
  const text = found(korean);
  return args.length ? text.replace(/\{(\d)\}/g, (_, at) => found(String(args[Number(at)]))) : text;
}
