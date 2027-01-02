# 그림 규격

## 도트 크기

| 화면 | 그림 크기 | 화면에서 도트 한 칸 |
| --- | --- | --- |
| 제목·메뉴·고르기·이야기·도감 | 640×360 | 3px |
| 대전 | 480×270 | 4px |

게임 화면은 1920×1080입니다. 한 화면에 두 크기를 섞지 않고, 정수배로만 키웁니다.

## 공룡 (`dev-art/species/<이름>`)

- 게임은 `duel.json`과 `duel.png`(2P 색은 `duel_p2.png`)를 씁니다.
- `manifest.json`, `sheet.png`, `sheet_p2.png`는 `duel`을 만든 원본입니다. 테스트도 이 파일을 봅니다.
- 한 칸은 502×304, 발이 닿는 줄은 298, 가로 기준은 251입니다. 모두 오른쪽을 봅니다.
- 동작 한 장은 온몸을 그린 완성 그림입니다. 부위를 따로 그려 맞추지 않습니다.
- 종마다 서 있을 때 키는 `displayHeightLock.test.ts`, 동작별 몸 크기는 `bodySize.test.ts`가 지킵니다.

원본에서 `duel`을 다시 구울 때는 이 차례로 돌립니다.

1. `bake-duel-size.py`
2. `fix-spino-arm.py`, `add-stego-crouch.py`, `fix-trike-hit.py`
3. `even-out-sizes.py`
4. `add-stego-tail.py`, `shorten-dilo-arms.py`
5. `resize-species.py` (진짜 크기 차례에 맞춰 줄이기. 공룡별 배율은 이 파일의 `SCALES`에 있습니다)

2P 색 원본은 `build-p2-all-species.py`로 만듭니다.

## 경기장 (`dev-art/stages/<이름>`)

`layers.json`과 그림 세 장입니다. 발이 닿는 줄은 298입니다.

| 층 | 크기 | 비고 |
| --- | --- | --- |
| 먼 배경 `far` | 960×360 | 투명한 곳 없음 |
| 가운데 `mid` | 736×360 | 위쪽은 투명 |
| 땅 `ground` | 832×360 | 위쪽은 투명 |

배경을 바꾸면 `build-stage-thumbs.py`로 고르기 화면의 작은 사진도 다시 만듭니다. 보물 동굴은 `build-cave-stage.mjs`가 그립니다.
