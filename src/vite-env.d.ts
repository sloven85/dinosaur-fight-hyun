/// <reference types="vite/client" />

/**
 * vite.config.ts가 빌드·개발 시점에 주입하는 에셋 버전 해시.
 * AssetLoader가 에셋 URL 뒤에 `?v=`로 붙여 캐시를 무효화한다.
 */
declare module 'virtual:asset-version' {
  export const ASSET_VERSION: string;
  /** 소스 코드가 같은지 가리는 해시(두 기기 대전). */
  export const CODE_VERSION: string;
  /** public/assets/audio 아래 실제 음원 파일(public 기준 경로). */
  export const AUDIO_FILES: readonly string[];
}
