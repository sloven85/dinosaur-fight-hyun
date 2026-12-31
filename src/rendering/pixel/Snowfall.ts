/** 눈 오는 배경: 푸르스름하게 식은 빛과 떨어지는 눈송이. 이야기와 전투가 같이 쓴다(아트 px). */

export const SNOW_TINT = 'rgba(70, 110, 170, 0.24)';

export function drawSnowfall(g: CanvasRenderingContext2D, time: number, width = 640): void {
  g.fillStyle = 'rgba(246, 250, 255, 0.85)';
  const count = Math.round((46 * width) / 640);
  for (let i = 0; i < count; i++) {
    const speed = 22 + (i % 5) * 9, size = i % 3 === 0 ? 4 : 3;
    const y = Math.round((i * 53 + time * speed) % 290) + 10;
    const x = Math.round((i * 97 + Math.sin(time + i) * 10 + time * 8) % width);
    g.fillRect(x, y, size, size);
  }
}
