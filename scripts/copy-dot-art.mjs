/**
 * 빌드 마지막 단계: 게임 그림인 도트 아트(dev-art/)를 dist로 복사한다.
 * 색이 몇 가지뿐인 PNG는 픽셀을 그대로 둔 채 색 번호 방식(indexed)으로 다시 담아 용량을 줄인다.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

/** 8비트 RGB·RGBA PNG를 풀어 { width, height, rgba }로. 다른 형식이면 null. */
function decode(file) {
  let width = 0, height = 0, channels = 0;
  const idat = [];
  for (let at = 8; at < file.length;) {
    const size = file.readUInt32BE(at), type = file.toString('latin1', at + 4, at + 8);
    const data = file.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      channels = data[9] === 6 ? 4 : data[9] === 2 ? 3 : 0;
      if (data[8] !== 8 || !channels || data[12]) return null;
    } else if (type === 'tRNS' || type === 'gAMA' || type === 'iCCP') return null;
    else if (type === 'IDAT') idat.push(data);
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(idat)), stride = width * channels;
  const rgba = Buffer.alloc(width * height * 4, 255);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const row = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? row[x - channels] : 0, b = prev[x], c = x >= channels ? prev[x - channels] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      row[x] = (row[x] + add) & 255;
    }
    for (let x = 0; x < width; x++) row.copy(rgba, (y * width + x) * 4, x * channels, (x + 1) * channels);
    prev = row;
  }
  return { width, height, rgba };
}

/** 색이 256가지 이하면 indexed PNG로 다시 담는다. 줄지 않으면 원본을 돌려준다. */
export function shrink(file) {
  if (!file.subarray(0, 8).equals(SIGNATURE)) return file;
  const image = decode(file);
  if (!image) return file;
  const { width, height, rgba } = image;
  const colors = new Map();
  for (let i = 0; i < rgba.length; i += 4) {
    const key = rgba.readUInt32BE(i);
    if (!colors.has(key)) colors.set(key, colors.size);
    if (colors.size > 256) return file;
  }
  const bits = colors.size <= 2 ? 1 : colors.size <= 4 ? 2 : colors.size <= 16 ? 4 : 8;
  const stride = Math.ceil((width * bits) / 8), rows = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const bit = x * bits;
    rows[y * (stride + 1) + 1 + (bit >> 3)] |= colors.get(rgba.readUInt32BE((y * width + x) * 4)) << (8 - bits - (bit & 7));
  }
  const palette = Buffer.alloc(colors.size * 3), alpha = Buffer.alloc(colors.size);
  for (const [key, i] of colors) {
    palette.writeUIntBE(key >>> 8, i * 3, 3);
    alpha[i] = key & 255;
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = bits;
  head[9] = 3;
  const out = Buffer.concat([
    SIGNATURE, chunk('IHDR', head), chunk('PLTE', palette), chunk('tRNS', alpha),
    chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
  return out.length < file.length ? out : file;
}

const out = join(process.cwd(), 'dist', 'dev-art');
const parts = ['species', 'stages', 'ui', 'palettes'];
let copied = 0, before = 0, after = 0;

function copy(from, to) {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const source = join(from, entry.name), target = join(to, entry.name);
    if (entry.isDirectory()) copy(source, target);
    else if (entry.name.endsWith('.png')) {
      const file = readFileSync(source), small = shrink(file);
      before += file.length;
      after += small.length;
      writeFileSync(target, small);
    } else copyFileSync(source, target);
  }
}

for (const part of parts) {
  const from = join(process.cwd(), 'dev-art', part);
  if (!existsSync(from)) continue;
  copy(from, join(out, part));
  copied++;
}
console.log(`[build] dev-art ${copied}개 폴더 → dist/dev-art (PNG ${Math.round(before / 1024)}KB → ${Math.round(after / 1024)}KB)`);
