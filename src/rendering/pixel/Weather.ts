/** 눈 오는 배경과 태양의 돌의 세 힘. 이야기·지도·전투가 같이 쓴다(아트 px). */

/** 해님·나뭇잎·바람의 힘이 깨어난 정도(0~1). 돌 조각의 순서와 같다. */
export type World = readonly [sun: number, leaf: number, wind: number];

/** 돌이 깨져 세 힘이 모두 잠든 세계: 어둑하고 눈보라가 친다. */
export const ASLEEP: World = [0, 0, 0];
/** 경기장 자료가 정한 눈(눈 정글): 이야기와 상관없이 잔잔히 내린다. */
export const CALM_SNOW: World = [0, 0, 1];

const PETALS = ['#ff8fb8', '#ffd35c', '#fff3d6', '#8fd0ff'] as const;
const STEM = '#6fc04a', STEM_DARK = '#2f7a3c';

function rect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** 푸르스름하게 식은 빛. 해님의 힘이 깨어나면 걷히고 따스한 빛이 돈다. */
export function drawChill(g: CanvasRenderingContext2D, world: World, x: number, y: number, w: number, h: number): void {
  const sun = world[0], chill = world === CALM_SNOW ? 0.24 : 0.4 - 0.3 * sun;
  rect(g, x, y, w, h, world === CALM_SNOW || sun >= 0.5 ? `rgba(70, 110, 170, ${chill.toFixed(3)})` : `rgba(48, 78, 140, ${chill.toFixed(3)})`);
  if (sun > 0) rect(g, x, y, w, h, `rgba(255, 196, 84, ${(0.09 * sun).toFixed(3)})`);
}

/** 구름 사이로 비스듬히 내려오는 햇살. */
export function drawSunbeams(g: CanvasRenderingContext2D, [sun]: World, time: number, width = 640, bottom = 298): void {
  if (sun <= 0) return;
  const reach = bottom * Math.min(1, sun);
  [[0.3, 44], [0.56, 70], [0.86, 36]].forEach(([at, wide], i) => {
    const alpha = (0.17 + 0.04 * Math.sin(time * 0.9 + i * 2)) * Math.min(1, sun);
    for (let y = 0; y < reach; y += 4) {
      const x = width * at - y * 0.5, grow = y * 0.16;
      rect(g, x, y, wide + grow, 4, `rgba(255, 222, 120, ${alpha.toFixed(3)})`);
      rect(g, x + wide * 0.3, y, wide * 0.35 + grow * 0.5, 4, `rgba(255, 243, 200, ${(alpha * 0.7).toFixed(3)})`);
    }
    // 빛 속에 떠다니는 금가루.
    for (let k = 0; k < 5; k++) {
      const y = (k * 61 + i * 37 + time * 9) % reach;
      rect(g, width * at - y * 0.5 + ((k * 23 + i * 11) % wide), y, 2, 2, 'rgba(255, 243, 200, 0.85)');
    }
  });
}

/** 꽃 한 송이(도트 한 칸 = 2px). grow 0~1로 싹에서 꽃까지 자란다. */
export function drawBloom(g: CanvasRenderingContext2D, x: number, ground: number, seed: number, grow: number, time: number, small = false): void {
  if (grow <= 0) return;
  const u = small ? 1 : 2, tall = (small ? 6 : 9) + (seed * 5) % (small ? 3 : 8);
  const h = Math.max(u * 2, Math.round(tall * Math.min(1, grow * 1.5)));
  const top = ground - h, cx = x + (Math.sin(time * 1.6 + seed) > 0.4 ? u : 0);
  rect(g, x, top, u, h, STEM_DARK);
  rect(g, x - u * 2, ground - u * 2, u * 2, u, STEM); rect(g, x + u, ground - u * 3, u * 2, u, STEM);
  if (grow < 0.55) { rect(g, x - u * 2, top - u, u * 2, u * 2, STEM); rect(g, x + u, top - u * 2, u * 2, u * 2, STEM); return; }
  const ink = PETALS[seed % PETALS.length], r = grow < 0.8 ? 1 : 2;
  rect(g, cx - u * r, top - u, u * (r * 2 + 1), u, ink); rect(g, cx, top - u * (r + 1), u, u * (r * 2 + 1), ink);
  if (r > 1) { rect(g, cx - u, top - u * 2, u * 3, u * 3, ink); }
  rect(g, cx, top - u, u, u, ink === '#ffd35c' ? '#e07a1a' : '#ffc62e');
}

/** 발밑 눈밭을 뚫고 돋는 풀과 꽃. 왼쪽부터 차례로 핀다. */
export function drawMeadow(g: CanvasRenderingContext2D, [, leaf]: World, time: number, width = 640, ground = 298): void {
  if (leaf <= 0) return;
  const count = Math.round((28 * width) / 640);
  for (let i = 0; i < count; i++) {
    const turn = (i * 7) % count, grow = Math.min(1, leaf * 2.4 - (turn / count) * 1.4);
    drawBloom(g, Math.round(((i + 0.5) * width) / count + ((i * 13) % 9) - 4), ground + 8 + ((i * 17) % 36), i, grow, time);
  }
}

/** 눈. 바람의 힘이 잠들어 있으면 옆으로 몰아치고, 깨어나면 살랑살랑 내린다. */
export function drawSnowfall(g: CanvasRenderingContext2D, time: number, [, , wind]: World, width = 640, amount = 1): void {
  const count = Math.round((46 * width) / 640), calm = Math.min(1, wind);
  for (let i = 0; i < count; i++) {
    // 눈이 그칠 때는 하나씩 사라진다.
    if (((i * 17) % count) / count >= amount) continue;
    const size = i % 3 === 0 ? 4 : 3;
    // 몰아치는 눈: 꼬리를 끌며 비스듬히 날아간다. 깨어나는 동안 하나씩 잔잔한 눈으로 바뀐다.
    if (((i * 11) % count) / count >= calm) {
      const speed = 210 + (i % 5) * 46, drift = time * speed;
      const x = (i * 97 + drift) % (width + 60) - 30, y = (i * 53 + drift * 0.3) % 290 + 10;
      rect(g, x - 9, y - 3, 6, 2, 'rgba(246, 250, 255, 0.3)'); rect(g, x - 4, y - 1, 5, 2, 'rgba(246, 250, 255, 0.55)');
      rect(g, x, y, size, size, 'rgba(246, 250, 255, 0.85)');
      continue;
    }
    const speed = 22 + (i % 5) * 9;
    rect(g, (i * 97 + Math.sin(time + i) * 10 + time * 8) % width, Math.round((i * 53 + time * speed) % 290) + 10, size, size, 'rgba(246, 250, 255, 0.85)');
  }
}

/** 지도의 섬 하나에 깨어난 힘을 그린다: 햇살, 꽃, 돌돌 말린 바람. */
export function drawIslePowers(g: CanvasRenderingContext2D, x: number, y: number, [sun, leaf, wind]: World, time: number, seed: number): void {
  if (sun > 0) {
    const tall = Math.round(92 * sun);
    for (let d = 0; d < tall; d += 3) rect(g, x + 26 - d * 0.5, y - 66 + d, 16 + d * 0.22, 3, 'rgba(255, 222, 110, 0.42)');
    if (sun >= 1) for (let k = 0; k < 3; k++) rect(g, x - 14 + ((k * 17 + seed * 7) % 34), y - 30 + ((k * 19 + time * 8) % 44), 2, 2, 'rgba(255, 243, 200, 0.95)');
  }
  if (leaf > 0) [[-40, 12], [-22, 28], [-2, 24], [18, 30], [36, 14], [-46, -10], [44, -10], [-26, -24], [24, -28]].forEach(([dx, dy], i) => {
    drawBloom(g, x + dx, y + dy, i + seed, Math.min(1, leaf * 2 - i * 0.11), time, i % 3 === 2);
  });
  if (wind > 0) for (let k = 0; k < 2; k++) {
    const slide = Math.round(((time * 14 + k * 40 + seed * 23) % 80) - 40), bx = x - 24 + slide, by = y - 26 + k * 46;
    drawCurl(g, bx, by, Math.round(30 * Math.min(1, wind)), 'rgba(214, 240, 255, 0.95)');
  }
}

/** 가로줄 끝이 위로 말려 올라가는 바람결. */
function drawCurl(g: CanvasRenderingContext2D, x: number, y: number, long: number, ink: string): void {
  rect(g, x, y, long, 2, ink);
  if (long < 24) return;
  rect(g, x + 6, y + 5, long - 8, 2, ink);
  rect(g, x + long, y - 5, 2, 6, ink); rect(g, x + long - 6, y - 7, 7, 2, ink); rect(g, x + long - 7, y - 6, 2, 4, ink); rect(g, x + long - 5, y - 3, 3, 2, ink);
}

/** 꽃잎을 싣고 부는 산들바람. */
export function drawBreeze(g: CanvasRenderingContext2D, [, , wind]: World, time: number, width = 640): void {
  if (wind <= 0) return;
  for (let i = 0; i < 4; i++) {
    const x = ((i * 190 + time * (46 + i * 9)) % (width + 120)) - 80;
    drawCurl(g, x, 60 + ((i * 67) % 190), Math.round((44 + i * 8) * wind), 'rgba(226, 244, 255, 0.7)');
  }
  for (let i = 0; i < 16; i++) {
    if (i / 16 >= wind) continue;
    const x = ((i * 83 + time * (52 + (i % 4) * 12)) % (width + 20)) - 10, y = 40 + ((i * 47) % 230) + Math.sin(time * 2 + i) * 9;
    rect(g, x, y, 4, 2, PETALS[i % PETALS.length]); rect(g, x + 1, y + 2, 2, 1, PETALS[i % PETALS.length]);
  }
}
