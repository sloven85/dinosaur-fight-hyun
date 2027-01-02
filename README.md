# 다이노 파이터즈 (Dino Fighters)

공룡 열두 마리가 겨루는 도트 그림 대전 게임입니다. 설치 없이 브라우저에서 바로 합니다. 어린 조카에게 주려고 만들었고, 아이도 쉽게 할 수 있게 다듬었습니다.

**▶ 바로 하기: https://sloven85.github.io/dinosaur-fight-hyun/**

![제목 화면](docs/images/title.png)

| | |
| --- | --- |
| ![대전](docs/images/battle.png) | ![이야기](docs/images/story.png) |
| ![공룡 고르기](docs/images/select.png) | ![공룡 도감](docs/images/dex.png) |

> **English** — A pixel-art dinosaur fighting game that runs in the browser: 12 dinosaurs, 10 arenas, a story mode, local and online versus, and a dinosaur encyclopedia. Text comes in 9 languages and the announcer speaks 8. Play it at the link above.

## 무엇을 할 수 있나

- **스토리 모드**: 깨진 태양의 돌을 되찾는 이야기입니다. 티라노·트리케라·벨로 이야기가 네 판씩이고, 셋을 모두 끝내면 마지막 이야기가 나옵니다. 이기면 새 공룡과 경기장이 열립니다.
- **1인 대전**: 컴퓨터와 겨룹니다. 난이도와 어린이 도움 설정이 있습니다.
- **2인 대전**: 한 기기에서 키보드 하나를 나눠 쓰거나 게임패드로 합니다.
- **온라인 대전**: 한 명이 방을 만들고 다른 기기에서 들어옵니다. 휴대폰과 태블릿은 터치로 합니다.
- **공룡 도감**: 열두 마리가 언제 어디서 어떻게 살았는지 봅니다.
- **공룡 색 모으기**: 공룡마다 도전을 해내면 새 색이 열립니다.

언어는 한국어, 영어, 스페인어, 포르투갈어(브라질), 독일어, 프랑스어, 일본어, 중국어(간체·번체)입니다. 기기 언어를 따르고, 설정에서 바꿀 수 있습니다.

## 조작

| 동작 | 1P 키보드 | 2P 키보드 | 게임패드 (Xbox 배치) |
| --- | --- | --- | --- |
| 이동 | A D | ← → | 방향키 / 왼쪽 스틱 |
| 점프 · 앉기 | W · S | ↑ · ↓ | 위 · 아래 |
| 약공격 | F | L | X |
| 강공격 | G | ; | Y |
| 특수기 | H | ' | B |
| 잡기 | T | P | A |
| 확인 · 뒤로 | F · G | L · ; | A · B |
| 일시정지 | 1 · 2 | 9 · 0 | Start |

- Esc는 누구나 쓰는 일시정지입니다. 키는 **설정 → 키 재지정**에서 바꿉니다.
- **막기**: 상대 반대쪽이나 아래를 누르고 있습니다.
- **연속기**: 약과 강을 어떤 순서로 세 번 눌러도 기술이 나갑니다.
- **띄우기**: 아래 + 강. 떠오른 상대를 이어서 때릴 수 있습니다.
- **특수기**: 게이지가 가득 차면 씁니다.
- 공룡마다 다른 기술은 공룡을 고를 때 특수기 키를 누르면 나오는 기술표에 있습니다.

자세한 규칙과 숫자는 [docs/rules.md](docs/rules.md)에 있습니다.

## 개발

TypeScript, Vite, Canvas 2D로 만들었습니다. Node.js 22를 씁니다.

```bash
npm install
npm run dev      # 개발 서버
npm test         # 테스트
npm run build    # 타입 검사 후 dist/에 빌드
```

`main`에 올라가면 GitHub Actions가 테스트와 빌드를 거쳐 GitHub Pages에 배포합니다.

| 폴더 | 내용 |
| --- | --- |
| `src/core` | 게임 루프, 상수, 저장 |
| `src/scenes` | 제목·메뉴·고르기·대전·이야기·도감 화면 |
| `src/combat` | 기술, 판정, 막기, 연속기, 승패 |
| `src/rendering` | 도트 그림과 효과 |
| `src/input` · `src/ai` · `src/net` · `src/audio` | 조작, 컴퓨터 상대, 온라인, 소리 |
| `src/data` | 공룡·기술·경기장 수치, 이야기 대본, 도감 글, 공룡 색 |
| `src/i18n` | 번역 |
| `dev-art` | 도트 그림 원본. 빌드할 때 `dist/dev-art`로 복사합니다 |
| `public` | 글꼴, 소리, 투사체 그림, 몸 치수 |
| `scripts` | 그림·글꼴·지도를 만드는 도구 |

고치기 전에 알아 둘 것:

- **글**: 코드와 자료에는 한국어로 적고, 번역은 `src/i18n`에 짝으로 넣습니다. 빠지면 테스트가 실패합니다.
- **글꼴**: 게임에 나오는 글자만 담았습니다. 새 글자를 쓰면 `scripts/build-fonts.py`로 다시 뽑습니다.
- **그림**: 크기와 기준선 규칙은 [docs/art.md](docs/art.md)에 있습니다.
- **몸 치수**: `public/assets/characters/*/rig.json`은 그림이 아니라 판정에 쓰는 값입니다. 고치면 사거리와 맞는 범위가 바뀝니다.
- **온라인**: 두 기기가 누른 버튼만 주고받고 경기는 각자 똑같이 계산합니다. 경기 결과에 `Math.random`이나 시계를 쓰면 어긋나므로, 뽑기는 `src/core/random.ts`를 씁니다.

## 출처

- 글꼴: Black Han Sans, Do Hyeon, Dela Gothic One, RocknRoll One, Noto Sans SC·TC, Galmuri11. 라이선스는 `public/fonts`에 있습니다.
- 도감 지도: Natural Earth (퍼블릭 도메인)
- 온라인 연결: [PeerJS](https://peerjs.com)
