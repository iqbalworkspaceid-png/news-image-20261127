// main.ts — "The World in One Day", Friday 27 November 2026.
//
// A single Node 22 program (standard library only) that draws a one-page
// magazine-style summary of the world's news of Friday 27 November 2026
// as a 1024x768 PNG. No network access, no clock and no randomness, so
// every run writes byte-identical output.
//
// Run:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//       # writes out/entry.png (1024x768 PNG, under 1 MiB)
// Without MAKEFUN_OUTPUT_DIR it writes /output/entry.png, as the grader
// expects.

import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 768;

// ---------------------------------------------------------------------------
// Canvas: a plain RGB byte buffer, white paper by default.
// ---------------------------------------------------------------------------

type RGB = [number, number, number];

const WHITE: RGB = [255, 255, 255];
const INK: RGB = [32, 32, 34];
const SOFT: RGB = [90, 92, 96];
const FAINT: RGB = [148, 152, 158];
const PAPER: RGB = [250, 250, 248];
const CARD: RGB = [255, 255, 255];
const LINE: RGB = [226, 228, 230];
const RED: RGB = [220, 38, 38];

const img = Buffer.alloc(W * H * 3, 255);

function put(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  img[i] = c[0];
  img[i + 1] = c[1];
  img[i + 2] = c[2];
}

function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w);
  const y1 = Math.min(H, y + h);
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const i = (yy * W + xx) * 3;
      img[i] = c[0];
      img[i + 1] = c[1];
      img[i + 2] = c[2];
    }
  }
}

function hLine(x: number, y: number, w: number, c: RGB): void {
  fillRect(x, y, w, 1, c);
}

function vLine(x: number, y: number, h: number, c: RGB): void {
  fillRect(x, y, 1, h, c);
}

// Bresenham line.
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    put(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

function disc(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y <= r * r) put(cx + x, cy + y, c);
    }
  }
}

function ring(cx: number, cy: number, r: number, t: number, c: RGB): void {
  for (let a = 0; a < 360; a += 2) {
    const rad = (a * Math.PI) / 180;
    for (let k = 0; k < t; k++) {
      put(
        Math.round(cx + (r + k) * Math.cos(rad)),
        Math.round(cy + (r + k) * Math.sin(rad)),
        c,
      );
    }
  }
}

function tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  const minX = Math.max(0, Math.min(x0, x1, x2));
  const maxX = Math.min(W - 1, Math.max(x0, x1, x2));
  const minY = Math.max(0, Math.min(y0, y1, y2));
  const maxY = Math.min(H - 1, Math.max(y0, y1, y2));
  const d = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
  if (d === 0) return;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const a = ((x1 - x) * (y2 - y) - (y1 - y) * (x2 - x)) / d;
      const b = ((x2 - x) * (y0 - y) - (y2 - y) * (x0 - x)) / d;
      const cc = 1 - a - b;
      if (a >= 0 && b >= 0 && cc >= 0) put(x, y, c);
    }
  }
}

// Even-odd scanline fill for a simple polygon.
function poly(pts: Array<[number, number]>, c: RGB): void {
  const minY = Math.max(0, Math.min(...pts.map((p) => p[1])));
  const maxY = Math.min(H - 1, Math.max(...pts.map((p) => p[1])));
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      if ((ay <= y && by > y) || (by <= y && ay > y)) {
        xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.max(0, Math.ceil(xs[k]));
      const x1 = Math.min(W - 1, Math.floor(xs[k + 1]));
      for (let x = x0; x <= x1; x++) put(x, y, c);
    }
  }
}

// A five-pointed starburst (explosion) centred at (cx, cy).
function burst(cx: number, cy: number, r1: number, r2: number, points: number, c: RGB): void {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? r1 : r2;
    const a = (i * Math.PI) / points - Math.PI / 2;
    pts.push([Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a))]);
  }
  poly(pts, c);
}

// ---------------------------------------------------------------------------
// PNG encoder (zlib deflate, filter 0 on every scanline).
// ---------------------------------------------------------------------------

const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, "ascii");
  data.copy(out, 8);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 0);
  crc.copy(out, 8 + data.length);
  return out;
}

function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    img.copy(raw, y * (1 + W * 3) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Bitmap font: 5 wide, 7 tall, one glyph per character.
// Each glyph is seven rows of five pixels, "1" set and "0" clear.
// ---------------------------------------------------------------------------

const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  a: ["00000", "00000", "01110", "00001", "01111", "10001", "01111"],
  b: ["10000", "10000", "11110", "10001", "10001", "10001", "11110"],
  c: ["00000", "00000", "01110", "10000", "10000", "10001", "01110"],
  d: ["00001", "00001", "01111", "10001", "10001", "10001", "01111"],
  e: ["00000", "00000", "01110", "10001", "11111", "10000", "01110"],
  f: ["00110", "01001", "01000", "11110", "01000", "01000", "01000"],
  g: ["00000", "01111", "10001", "10001", "01111", "00001", "01110"],
  h: ["10000", "10000", "11110", "10001", "10001", "10001", "10001"],
  i: ["00100", "00000", "01100", "00100", "00100", "00100", "01110"],
  j: ["00010", "00000", "00110", "00010", "00010", "10010", "01100"],
  k: ["10000", "10000", "10010", "10100", "11000", "10100", "10010"],
  l: ["01100", "00100", "00100", "00100", "00100", "00100", "01110"],
  m: ["00000", "00000", "11010", "10101", "10101", "10101", "10101"],
  n: ["00000", "00000", "11110", "10001", "10001", "10001", "10001"],
  o: ["00000", "00000", "01110", "10001", "10001", "10001", "01110"],
  p: ["00000", "00000", "11110", "10001", "10001", "11110", "10000"],
  q: ["00000", "00000", "01111", "10001", "10001", "01111", "00001"],
  r: ["00000", "00000", "10110", "11001", "10000", "10000", "10000"],
  s: ["00000", "00000", "01111", "10000", "01110", "00001", "11110"],
  t: ["01000", "01000", "11110", "01000", "01000", "01001", "00110"],
  u: ["00000", "00000", "10001", "10001", "10001", "10011", "01101"],
  v: ["00000", "00000", "10001", "10001", "10001", "01010", "00100"],
  w: ["00000", "00000", "10001", "10101", "10101", "10101", "01010"],
  x: ["00000", "00000", "10001", "01010", "00100", "01010", "10001"],
  y: ["00000", "00000", "10001", "10001", "01111", "00001", "01110"],
  z: ["00000", "00000", "11111", "00010", "00100", "01000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "@": ["01110", "10001", "10111", "10101", "10110", "10000", "01110"],
  "*": ["00000", "10101", "01110", "11111", "01110", "10101", "00000"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
  "·": ["00000", "00000", "00000", "00000", "01100", "01100", "00000"],
  "—": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "|": ["00100", "00100", "00100", "00100", "00100", "00100", "00100"],
};

const CHAR_W = 6; // 5 pixels of glyph + 1 of spacing

function textWidth(s: string, scale: number): number {
  if (s.length === 0) return 0;
  return s.length * CHAR_W * scale - scale;
}

function drawText(s: string, x: number, y: number, scale: number, c: RGB): void {
  let cx = x;
  for (const ch of s) {
    const g = FONT[ch] ?? FONT["?"];
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === "1") {
          fillRect(cx + col * scale, y + r * scale, scale, scale, c);
        }
      }
    }
    cx += CHAR_W * scale;
  }
}

function drawTextRight(s: string, right: number, y: number, scale: number, c: RGB): void {
  drawText(s, right - textWidth(s, scale), y, scale, c);
}

function drawTextCenter(s: string, cx: number, y: number, scale: number, c: RGB): void {
  drawText(s, cx - Math.floor(textWidth(s, scale) / 2), y, scale, c);
}

// Greedy word wrap. Returns lines that fit in maxW pixels at the scale.
function wrap(s: string, maxW: number, scale: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur === "" ? w : cur + " " + w;
    if (textWidth(next, scale) <= maxW || cur === "") {
      cur = next;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

function drawLines(lines: string[], x: number, y: number, scale: number, c: RGB, leading: number): void {
  for (let i = 0; i < lines.length; i++) {
    drawText(lines[i], x, y + i * leading, scale, c);
  }
}

// A small status pill: coloured background, white text.
function pill(s: string, x: number, y: number, bg: RGB): number {
  const pad = 4;
  const w = textWidth(s, 1) + pad * 2;
  fillRect(x, y, w, 11, bg);
  drawText(s, x + pad, y + 2, 1, WHITE);
  return w;
}

// ---------------------------------------------------------------------------
// The news: 50 stories first reported on Friday 27 November 2026.
// 3 leads, 10 featured cards, 37 more in the list. 9 regions.
// ---------------------------------------------------------------------------

type Region = string;

const REGION_COLOR: Record<Region, RGB> = {
  "N. AMERICA": [37, 99, 235],
  EUROPE: [124, 58, 237],
  "MIDDLE EAST": [220, 38, 38],
  ASIA: [234, 88, 12],
  AFRICA: [22, 163, 74],
  OCEANIA: [8, 145, 178],
  "LATIN AMERICA": [219, 39, 119],
  UK: [15, 118, 110],
  GLOBAL: [71, 85, 105],
};

const REGION_ORDER: Region[] = [
  "N. AMERICA",
  "EUROPE",
  "MIDDLE EAST",
  "ASIA",
  "AFRICA",
  "OCEANIA",
  "LATIN AMERICA",
  "UK",
  "GLOBAL",
];

type Story = {
  n: number;
  region: Region;
  city: string;
  head: string;
  sub: string;
  tag: string;
};

const LEADS: Story[] = [
  {
    n: 1,
    region: "MIDDLE EAST",
    city: "HORMUZ",
    head: "Iran says mines hit tankers in Hormuz",
    sub: "IRGC says two tankers and an LNG carrier struck naval mines; two exploded and burned north of Oman's Khasab port.",
    tag: "REPORTED",
  },
  {
    n: 2,
    region: "EUROPE",
    city: "BRUSSELS",
    head: "EU summit ends with no budget deal",
    sub: "Leaders fail on the 2028-34 budget and the EUR 45bn Ukraine loan; talks move to December 17-18.",
    tag: "CONFIRMED",
  },
  {
    n: 3,
    region: "MIDDLE EAST",
    city: "KUWAIT",
    head: "Drone strike kills two Italians in Kuwait",
    sub: "Rheinmetall technicians die at an air-defence station; Italy blames Iranian drones, Tehran denies it.",
    tag: "REPORTED",
  },
];

const CARDS: Story[] = [
  {
    n: 4,
    region: "N. AMERICA",
    city: "WASHINGTON",
    head: "Trump urges Putin to end aggression",
    sub: "Asked Putin to pull back across Europe.",
    tag: "REPORTED",
  },
  {
    n: 5,
    region: "ASIA",
    city: "PYONGYANG",
    head: "North Korea halts military aid to Russia",
    sub: "Kyiv says Pyongyang suspended arms aid to Moscow.",
    tag: "CLAIM",
  },
  {
    n: 6,
    region: "EUROPE",
    city: "FRANKFURT",
    head: "De Cos chosen as next ECB president",
    sub: "Pablo Hernandez de Cos succeeds Christine Lagarde at the ECB.",
    tag: "CONFIRMED",
  },
  {
    n: 7,
    region: "AFRICA",
    city: "KINSHASA",
    head: "Congo Ebola cases pass 12,000",
    sub: "Fighting disrupts aid as cases pass 12,000.",
    tag: "REPORTED",
  },
  {
    n: 8,
    region: "N. AMERICA",
    city: "WASHINGTON",
    head: "US partners reject new tariff case",
    sub: "Partners push back on the new tariff case for 14 economies.",
    tag: "REPORTED",
  },
  {
    n: 9,
    region: "N. AMERICA",
    city: "NEW YORK",
    head: "Storms cut power to 800,000 at Thanksgiving",
    sub: "Storms flood the East Coast; parade moves to Saturday.",
    tag: "OFFICIAL",
  },
  {
    n: 10,
    region: "ASIA",
    city: "SANTA CLARA",
    head: "Nvidia halts AI chip shipments",
    sub: "Nvidia stops AI server shipments to four SE Asian states.",
    tag: "CONFIRMED",
  },
  {
    n: 11,
    region: "ASIA",
    city: "BEIJING",
    head: "China pledges market support as stocks jump",
    sub: "Beijing vows market support; Shanghai jumps over 3%.",
    tag: "CONFIRMED",
  },
  {
    n: 12,
    region: "MIDDLE EAST",
    city: "RIYADH",
    head: "Houthi strike kills worker at Saudi refinery",
    sub: "Aramco's Jazan refinery hit; oil rebounds near $95.",
    tag: "REPORTED",
  },
  {
    n: 13,
    region: "MIDDLE EAST",
    city: "GAZA",
    head: "Israel kills third senior Hamas figure",
    sub: "Hamas official Khaled Abu Nada killed with his wife.",
    tag: "REPORTED",
  },
];

const LIST: Story[] = [
  { n: 14, region: "UK", city: "LONDON", head: "UK net migration falls to 77,000", sub: "", tag: "REPORTED" },
  { n: 15, region: "UK", city: "LONDON", head: "Britain contacts 100,000 veterans", sub: "", tag: "REPORTED" },
  { n: 16, region: "GLOBAL", city: "GENEVA", head: "UN sees zero growth in sea trade", sub: "", tag: "REPORTED" },
  { n: 17, region: "EUROPE", city: "MADRID", head: "Spain votes in snap election Sunday", sub: "", tag: "CONFIRMED" },
  { n: 18, region: "ASIA", city: "NEW DELHI", head: "India says US trade deal is near", sub: "", tag: "REPORTED" },
  { n: 19, region: "ASIA", city: "HANOI", head: "Vietnam says US trade deal done", sub: "", tag: "REPORTED" },
  { n: 20, region: "ASIA", city: "TOKYO", head: "Japan sets steel, chemical duties", sub: "", tag: "CONFIRMED" },
  { n: 21, region: "ASIA", city: "SHANGHAI", head: "China probes Shanghai party chief", sub: "", tag: "REPORTED" },
  { n: 22, region: "ASIA", city: "TAIPEI", head: "Taiwan lifts 2026 growth to 13.28%", sub: "", tag: "CONFIRMED" },
  { n: 23, region: "ASIA", city: "JAKARTA", head: "Indonesia arrests three in stock case", sub: "", tag: "REPORTED" },
  { n: 24, region: "GLOBAL", city: "HANOI", head: "CPTPP opens talks with three new members", sub: "", tag: "CONFIRMED" },
  { n: 25, region: "ASIA", city: "SEOUL", head: "Seoul sends six North Koreans home", sub: "", tag: "OFFICIAL" },
  { n: 26, region: "ASIA", city: "NEW DELHI", head: "Delhi police free 164 from cyber fraud", sub: "", tag: "OFFICIAL" },
  { n: 27, region: "AFRICA", city: "BISSAU", head: "Guinea-Bissau vote delayed to 2028", sub: "", tag: "REPORTED" },
  { n: 28, region: "AFRICA", city: "NAIROBI", head: "Kenya ex-governor jailed for 25 years", sub: "", tag: "CONFIRMED" },
  { n: 29, region: "AFRICA", city: "KHARTOUM", head: "Sudan rejects Ethiopia peace offer", sub: "", tag: "REPORTED" },
  { n: 30, region: "AFRICA", city: "ADDIS ABABA", head: "Abiy accuses Eritrea of arming rebels", sub: "", tag: "REPORTED" },
  { n: 31, region: "AFRICA", city: "NIAMEY", head: "At least 13 Niger soldiers killed", sub: "", tag: "REPORTED" },
  { n: 32, region: "AFRICA", city: "RABAT", head: "Morocco, Senegal reach U-17 knockouts", sub: "", tag: "CONFIRMED" },
  { n: 33, region: "OCEANIA", city: "WELLINGTON", head: "NZ coalition falls one seat short", sub: "", tag: "CONFIRMED" },
  { n: 34, region: "LATIN AMERICA", city: "SAN JOSE", head: "Costa Rica bars UN rapporteur", sub: "", tag: "REPORTED" },
  { n: 35, region: "EUROPE", city: "BELGRADE", head: "Serbia sets presidential vote for Dec 27", sub: "", tag: "CONFIRMED" },
  { n: 36, region: "N. AMERICA", city: "WASHINGTON", head: "Trump calls GDP figures 'fake'", sub: "", tag: "REPORTED" },
  { n: 37, region: "N. AMERICA", city: "WASHINGTON", head: "US drops energy-deal plan on Russia", sub: "", tag: "REPORTED" },
  { n: 38, region: "N. AMERICA", city: "WASHINGTON", head: "US Q3 growth revised up to 4.3%", sub: "", tag: "CONFIRMED" },
  { n: 39, region: "GLOBAL", city: "SEATTLE", head: "Amazon workers strike in 20+ nations", sub: "", tag: "REPORTED" },
  { n: 40, region: "N. AMERICA", city: "ARLINGTON", head: "Eagles rally to beat Cowboys", sub: "", tag: "CONFIRMED" },
  { n: 41, region: "N. AMERICA", city: "DETROIT", head: "Bears edge Lions 39-35", sub: "", tag: "CONFIRMED" },
  { n: 42, region: "N. AMERICA", city: "WICHITA", head: "Pizza Hut co-founder dies at 95", sub: "", tag: "CONFIRMED" },
  { n: 43, region: "ASIA", city: "DHAKA", head: "Garment workers clash with police", sub: "", tag: "REPORTED" },
  { n: 44, region: "N. AMERICA", city: "OTTAWA", head: "Canada court weighs Quebec symbols ban", sub: "", tag: "REPORTED" },
  { n: 45, region: "GLOBAL", city: "NEW YORK", head: "Bitcoin's dormant supply nears $60,000", sub: "", tag: "REPORTED" },
  { n: 46, region: "ASIA", city: "JAKARTA", head: "16 dead in Indonesia gold mine flood", sub: "", tag: "REPORTED" },
  { n: 47, region: "MIDDLE EAST", city: "BAGHDAD", head: "Iraq shuts two crossings with Syria, Iran", sub: "", tag: "REPORTED" },
  { n: 48, region: "ASIA", city: "NAYPYIDAW", head: "Myanmar rejects parts of ICJ ruling", sub: "", tag: "REPORTED" },
  { n: 49, region: "EUROPE", city: "KYIV", head: "Zelensky hits out at Trump-Putin ties", sub: "", tag: "REPORTED" },
  { n: 50, region: "ASIA", city: "TAIPEI", head: "Taiwan holds local elections", sub: "", tag: "CONFIRMED" },
];

const STATS: Array<{ big: string; label: string; color: RGB }> = [
  { big: "2", label: "tankers hit by mines in Hormuz", color: REGION_COLOR["MIDDLE EAST"] },
  { big: "77,000", label: "UK net migration, lowest since 1997", color: REGION_COLOR.UK },
  { big: "800,000", label: "customers without power in US storms", color: REGION_COLOR["N. AMERICA"] },
  { big: "12,000", label: "Congo Ebola cases and counting", color: REGION_COLOR.AFRICA },
  { big: "100,000", label: "UK veterans contacted on readiness", color: REGION_COLOR.UK },
  { big: "164", label: "Malaysians, Indonesians freed in Delhi", color: REGION_COLOR.ASIA },
];

const TAG_COLOR: Record<string, RGB> = {
  OFFICIAL: [22, 163, 74],
  CONFIRMED: [37, 99, 235],
  REPORTED: [234, 88, 12],
  CLAIM: [220, 38, 38],
};

// ---------------------------------------------------------------------------
// Illustrations. Every picture is drawn in code from rectangles, discs,
// triangles and polygons — no external images.
// ---------------------------------------------------------------------------

function rainbowBar(x: number, y: number, w: number, h: number): void {
  const seg = w / REGION_ORDER.length;
  for (let i = 0; i < REGION_ORDER.length; i++) {
    fillRect(Math.round(x + i * seg), y, Math.ceil(seg), h, REGION_COLOR[REGION_ORDER[i]]);
  }
}

// Cover art: a tanker in the Strait of Hormuz, naval mines, an explosion.
function illHormuz(x: number, y: number, w: number, h: number): void {
  const SKY: RGB = [186, 222, 240];
  const SEA: RGB = [24, 90, 140];
  const SEA2: RGB = [16, 66, 104];
  const HULL: RGB = [38, 44, 52];
  const SUN: RGB = [250, 204, 21];
  const FIRE: RGB = [249, 115, 22];
  const FIRE2: RGB = [220, 38, 38];
  fillRect(x, y, w, h, SKY);
  disc(x + w - 52, y + 30, 20, SUN);
  // distant headland
  poly(
    [
      [x, y + 62],
      [x + 90, y + 40],
      [x + 170, y + 62],
    ],
    [148, 163, 184],
  );
  fillRect(x, y + 62, w, h - 62, SEA);
  fillRect(x, y + 62, w, 4, SEA2);
  // wave lines
  for (let i = 0; i < 5; i++) {
    const wy = y + 84 + i * 16;
    hLine(x + 20 + i * 30, wy, 120, [125, 190, 220]);
  }
  // tanker hull
  const hy = y + h - 62;
  poly(
    [
      [x + 60, hy],
      [x + w - 50, hy],
      [x + w - 86, hy + 34],
      [x + 96, hy + 34],
    ],
    HULL,
  );
  // containers
  const cont: RGB[] = [
    [220, 38, 38],
    [37, 99, 235],
    [22, 163, 74],
    [234, 88, 12],
    [124, 58, 237],
  ];
  for (let i = 0; i < 5; i++) {
    fillRect(x + 108 + i * 58, hy - 30, 54, 28, cont[i]);
  }
  // bridge tower
  fillRect(x + w - 108, hy - 52, 40, 50, [226, 232, 240]);
  fillRect(x + w - 100, hy - 46, 24, 8, [37, 99, 235]);
  // naval mine: spiked ball
  const mx = x + 52;
  const my = y + h - 26;
  disc(mx, my, 11, [20, 20, 22]);
  for (let a = 0; a < 8; a++) {
    const rad = (a * Math.PI) / 4;
    line(mx, my, Math.round(mx + 18 * Math.cos(rad)), Math.round(my + 18 * Math.sin(rad)), [20, 20, 22]);
  }
  // explosion over the bow
  const ex = x + w - 70;
  const ey = y + 42;
  burst(ex, ey, 26, 12, 8, FIRE);
  burst(ex, ey, 15, 7, 8, FIRE2);
  disc(ex, ey, 7, SUN);
}

// Feature art: EU flag stars and a small budget bar chart (strip-sized).
function illEU(x: number, y: number, w: number, h: number): void {
  const BLUE: RGB = [30, 64, 175];
  const GOLD: RGB = [250, 204, 21];
  fillRect(x, y, w, h, BLUE);
  // small ring of stars at the left
  const cx = x + 26;
  const cy = y + 13;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    disc(Math.round(cx + 9 * Math.cos(a)), Math.round(cy + 9 * Math.sin(a)), 2, GOLD);
  }
  drawText("EUR", x + 48, y + 6, 2, WHITE);
  // small bars at the right
  const bars = [8, 13, 10, 16, 12, 18, 11];
  const bx = x + 150;
  for (let i = 0; i < bars.length; i++) {
    fillRect(bx + i * 40, y + h - 4 - bars[i], 26, bars[i], i % 2 === 0 ? GOLD : [96, 165, 250]);
  }
}

// Feature art: a drone over a desert radar station (strip-sized).
function illKuwait(x: number, y: number, w: number, h: number): void {
  const SAND: RGB = [233, 196, 138];
  const DUSK: RGB = [64, 48, 84];
  fillRect(x, y, w, h, DUSK);
  disc(x + w - 40, y + 8, 7, [250, 204, 21]);
  fillRect(x, y + h - 9, w, 9, SAND);
  // radar mast and dish
  const rx = x + 60;
  vLine(rx, y + 8, 10, [226, 232, 240]);
  tri(rx - 12, y + 8, rx + 12, y + 8, rx, y + 17, [226, 232, 240]);
  // radar sweep
  line(rx, y + 12, rx + 34, y + 4, [74, 222, 128]);
  disc(rx + 34, y + 4, 2, [74, 222, 128]);
  // drone silhouette
  const dx = x + w - 130;
  const dy = y + 8;
  fillRect(dx, dy, 26, 5, [20, 20, 22]);
  fillRect(dx + 9, dy + 5, 8, 4, [20, 20, 22]);
  hLine(dx - 7, dy - 2, 40, [20, 20, 22]);
  // warning flash
  burst(x + 18, y + 12, 8, 3, 6, [249, 115, 22]);
}

// Small strip pictures for the ten featured cards.
// kind: 0 Trump/Putin, 1 N. Korea missile, 2 ECB columns, 3 Ebola,
//       4 tariffs, 5 storm, 6 Nvidia chip, 7 China chart,
//       8 refinery, 9 Gaza map.
function illStrip(kind: number, x: number, y: number, w: number, h: number): void {
  const BG: RGB[] = [
    [219, 234, 254],
    [24, 24, 38],
    [30, 64, 175],
    [254, 226, 226],
    [255, 237, 213],
    [55, 65, 81],
    [20, 83, 45],
    [220, 38, 38],
    [41, 37, 36],
    [254, 243, 199],
  ];
  fillRect(x, y, w, h, BG[kind]);
  if (kind === 0) {
    // two flags side by side
    for (let i = 0; i < 4; i++) fillRect(x + 8, y + 3 + i * 5, 52, 3, i % 2 === 0 ? [220, 38, 38] : WHITE);
    fillRect(x + 8, y + 3, 22, 10, [30, 64, 175]);
    fillRect(x + w - 60, y + 3, 52, 7, WHITE);
    fillRect(x + w - 60, y + 10, 52, 7, [30, 64, 175]);
    fillRect(x + w - 60, y + 17, 52, 7, [220, 38, 38]);
  } else if (kind === 1) {
    // missile rising
    fillRect(x + w / 2 - 4, y + 4, 8, h - 8, [226, 232, 240]);
    tri(x + w / 2 - 4, y + 4, x + w / 2 + 4, y + 4, x + w / 2, y - 2, [220, 38, 38]);
    burst(x + w / 2, y + h - 4, 9, 4, 6, [249, 115, 22]);
    disc(x + 16, y + 8, 4, [220, 38, 38]);
  } else if (kind === 2) {
    // bank columns
    tri(x + 8, y + 2, x + w - 8, y + 2, x + w / 2, y + 9, [250, 204, 21]);
    for (let i = 0; i < 4; i++) fillRect(x + 22 + i * 40, y + 11, 10, h - 14, [226, 232, 240]);
    fillRect(x + 8, y + h - 4, w - 16, 3, [250, 204, 21]);
  } else if (kind === 3) {
    // virus dots
    const spots: Array<[number, number, number, RGB]> = [
      [30, 10, 5, [220, 38, 38]],
      [70, 14, 4, [185, 28, 28]],
      [110, 8, 5, [220, 38, 38]],
      [150, 13, 4, [185, 28, 28]],
      [50, 18, 3, [220, 38, 38]],
      [130, 18, 3, [220, 38, 38]],
    ];
    for (const [sx, sy, sr, sc] of spots) disc(x + sx, y + sy, sr, sc);
  } else if (kind === 4) {
    // stacked containers and a big percent
    fillRect(x + 10, y + 12, 46, 8, [220, 38, 38]);
    fillRect(x + 60, y + 12, 46, 8, [37, 99, 235]);
    fillRect(x + 34, y + 3, 46, 8, [22, 163, 74]);
    drawText("%", x + w - 34, y + 2, 3, WHITE);
  } else if (kind === 5) {
    // storm cloud, rain, lightning
    disc(x + 46, y + 8, 8, [226, 232, 240]);
    disc(x + 66, y + 6, 10, [226, 232, 240]);
    disc(x + 86, y + 8, 8, [226, 232, 240]);
    fillRect(x + 36, y + 12, 64, 5, [226, 232, 240]);
    for (let i = 0; i < 4; i++) line(x + 44 + i * 16, y + 18, x + 40 + i * 16, y + h - 2, [96, 165, 250]);
    poly(
      [
        [x + 150, y + 2],
        [x + 138, y + 14],
        [x + 148, y + 14],
        [x + 138, y + h - 2],
        [x + 152, y + 12],
        [x + 142, y + 12],
      ],
      [250, 204, 21],
    );
  } else if (kind === 6) {
    // chip
    fillRect(x + w / 2 - 16, y + 3, 32, h - 6, [22, 163, 74]);
    fillRect(x + w / 2 - 9, y + 7, 18, h - 14, [4, 120, 87]);
    for (let i = 0; i < 3; i++) {
      hLine(x + w / 2 - 24, y + 7 + i * 7, 8, [74, 222, 128]);
      hLine(x + w / 2 + 16, y + 7 + i * 7, 8, [74, 222, 128]);
    }
  } else if (kind === 7) {
    // rising market line
    line(x + 8, y + h - 6, x + 60, y + 14, [250, 204, 21]);
    line(x + 60, y + 14, x + 110, y + 16, [250, 204, 21]);
    line(x + 110, y + 16, x + w - 12, y + 4, [250, 204, 21]);
    disc(x + w - 12, y + 4, 4, [250, 204, 21]);
    drawText("+3%", x + 14, y + 3, 2, WHITE);
  } else if (kind === 8) {
    // refinery towers and flame
    for (let i = 0; i < 3; i++) {
      const tx = x + 20 + i * 44;
      fillRect(tx, y + 6, 12, h - 6, [120, 113, 108]);
      tri(tx - 3, y + 6, tx + 15, y + 6, tx + 6, y - 1, [120, 113, 108]);
    }
    burst(x + w - 30, y + 8, 10, 4, 7, [249, 115, 22]);
  } else {
    // map outline and blast
    poly(
      [
        [x + 20, y + 4],
        [x + 90, y + 2],
        [x + 150, y + 10],
        [x + 170, y + h - 4],
        [x + 60, y + h - 2],
        [x + 16, y + 14],
      ],
      [253, 230, 138],
    );
    burst(x + 110, y + 12, 11, 5, 7, [220, 38, 38]);
  }
}

// ---------------------------------------------------------------------------
// Layout. Magazine style: white paper, big masthead, rainbow bars,
// colour-coded sections, one cover story, two features, a stat strip,
// ten cards and a 37-story list.
// ---------------------------------------------------------------------------

const M = 16; // page margin
const CW = W - M * 2; // 992 content width

function frame(x: number, y: number, w: number, h: number, c: RGB): void {
  hLine(x, y, w, c);
  hLine(x, y + h - 1, w, c);
  vLine(x, y, h, c);
  vLine(x + w - 1, y, h, c);
}

function kickerLine(s: Story, x: number, y: number, maxW: number): void {
  const col = REGION_COLOR[s.region];
  fillRect(x, y - 1, 14, 12, col);
  drawTextCenter(String(s.n), x + 7, y + 1, 1, WHITE);
  drawText(`${s.city} — ${s.region}`, x + 19, y + 1, 1, col);
  const tagW = textWidth(s.tag, 1) + 8;
  pill(s.tag, x + maxW - tagW, y - 1, TAG_COLOR[s.tag]);
}

function drawCover(s: Story): void {
  const x = M;
  const y = 98;
  const w = 454;
  const h = 160;
  illHormuz(x, y, w, h);
  frame(x, y, w, h, [120, 120, 126]);
  const tx = 486;
  const tw = 522;
  kickerLine(s, tx, 104, tw);
  const headLines = wrap(s.head, tw, 4);
  drawLines(headLines, tx, 126, 4, INK, 28);
  const subLines = wrap(s.sub, tw, 2);
  drawLines(subLines, tx, 126 + headLines.length * 28 + 10, 2, SOFT, 15);
}

function drawFeature(s: Story, x: number, ill: (x: number, y: number, w: number, h: number) => void): void {
  const y = 266;
  const w = 487;
  const h = 96;
  fillRect(x, y, w, h, CARD);
  frame(x, y, w, h, LINE);
  ill(x + 1, y + 1, w - 2, 26);
  kickerLine(s, x + 10, y + 32, w - 20);
  const headLines = wrap(s.head, w - 20, 2);
  drawLines(headLines, x + 10, y + 46, 2, INK, 15);
  const subLines = wrap(s.sub, w - 20, 1);
  drawLines(subLines.slice(0, 2), x + 10, y + 46 + headLines.length * 15 + 2, 1, SOFT, 8);
}

function drawStats(): void {
  const y = 370;
  const h = 52;
  for (let i = 0; i < STATS.length; i++) {
    const x = M + i * 166;
    const w = 160;
    const st = STATS[i];
    fillRect(x, y, w, h, CARD);
    frame(x, y, w, h, LINE);
    fillRect(x, y, w, 4, st.color);
    drawTextCenter(st.big, x + Math.floor(w / 2), y + 9, 3, INK);
    const lab = wrap(st.label, w - 12, 1).slice(0, 2);
    for (let k = 0; k < lab.length; k++) {
      const lx = x + Math.floor((w - textWidth(lab[k], 1)) / 2);
      drawText(lab[k], lx, y + 33 + k * 8, 1, SOFT);
    }
  }
}

function drawCards(): void {
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 5; c++) {
      const idx = r * 5 + c;
      const s = CARDS[idx];
      const x = M + c * 200;
      const y = 430 + r * 86;
      const w = 192;
      const h = 78;
      fillRect(x, y, w, h, CARD);
      frame(x, y, w, h, LINE);
      fillRect(x, y, w, 4, REGION_COLOR[s.region]);
      illStrip(idx, x + 1, y + 5, w - 2, 22);
      const col = REGION_COLOR[s.region];
      fillRect(x + 6, y + 32, 13, 11, col);
      drawTextCenter(String(s.n), x + 12, y + 33, 1, WHITE);
      drawText(s.city, x + 23, y + 33, 1, col);
      const headLines = wrap(s.head, w - 12, 1).slice(0, 3);
      drawLines(headLines, x + 6, y + 45, 1, INK, 8);
      const subLines = wrap(s.sub, w - 12, 1).slice(0, 2);
      drawLines(subLines, x + 6, y + 45 + headLines.length * 8 + 1, 1, SOFT, 7);
    }
  }
}

function drawList(): void {
  drawText("ALSO ON FRIDAY", M, 604, 2, INK);
  drawTextRight("37 MORE STORIES", W - M, 606, 1, RED);
  hLine(M, 618, CW, LINE);
  const colX = [M, 352, 688];
  const colW = 320;
  for (let col = 0; col < 3; col++) {
    const items = LIST.slice(col * 13, col * 13 + 13);
    for (let i = 0; i < items.length; i++) {
      const s = items[i];
      const y = 626 + i * 8;
      const x = colX[col];
      drawText(String(s.n), x, y, 1, REGION_COLOR[s.region]);
      drawText(`${s.city}: ${s.head}`, x + 16, y, 1, INK);
    }
  }
}

function build(): void {
  fillRect(0, 0, W, H, PAPER);
  rainbowBar(0, 0, W, 8);

  // Masthead.
  drawText("THE WORLD", M, 16, 5, INK);
  drawText("IN ONE DAY", M + textWidth("THE WORLD", 5) + 15, 16, 5, RED);
  drawTextRight("FRIDAY", W - M, 18, 2, INK);
  drawTextRight("27 NOVEMBER 2026", W - M, 36, 2, INK);
  const pillText = "50 STORIES | 9 REGIONS";
  const pw = textWidth(pillText, 1) + 8;
  pill(pillText, W - M - pw, 54, RED);

  // Subline: the three leads.
  drawText(
    "Iran says mines hit tankers in Hormuz  ·  EU summit ends with no budget deal  ·  Drone strike kills two Italians in Kuwait",
    M,
    72,
    1,
    SOFT,
  );
  rainbowBar(M, 88, CW, 4);

  drawCover(LEADS[0]);
  drawFeature(LEADS[1], M, illEU);
  drawFeature(LEADS[2], 521, illKuwait);
  drawStats();
  drawCards();
  drawList();

  // Footer: date check and sources.
  hLine(M, 740, CW, LINE);
  drawText(
    "DATE CHECK: Spain votes Sun 29 Nov  ·  Serbia votes Dec 27  ·  Macy's parade Sat 28 Nov  ·  Duterte ICC trial Mon 30 Nov",
    M,
    746,
    1,
    SOFT,
  );
  drawText(
    "SOURCES: Reuters  ·  BBC  ·  Guardian  ·  Bloomberg  ·  Al Jazeera  ·  AP  ·  AFP     OFFICIAL / CONFIRMED / REPORTED / CLAIM",
    M,
    757,
    1,
    FAINT,
  );
}

build();

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/entry.png`, encodePNG());
