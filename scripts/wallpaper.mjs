// Draws the glass-ribbon wallpaper in public/, light and dark, from shapes
// defined here. Needs cwebp. Run with "node scripts/wallpaper.mjs".
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const W = 2400;
const H = 1650;
/** Distances are measured on a grid half this fine and read in between. */
const STEP = 2;

/** A closed smooth outline through the given points (Catmull-Rom). */
function outline(points, pieces = 18) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => points[(i + k + n) % n]);
    for (let j = 0; j < pieces; j++) {
      const t = j / pieces;
      out.push([0, 1].map((x) => 0.5 * (2 * b[x] + (c[x] - a[x]) * t + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * t * t
        + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * t * t * t)));
    }
  }
  return out;
}

/** Signed distance to an outline, positive inside, sampled over the picture. */
function field(path) {
  const cols = Math.ceil(W / STEP) + 2;
  const rows = Math.ceil(H / STEP) + 2;
  const data = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let q = 0; q < cols; q++) {
      const x = q * STEP;
      const y = r * STEP;
      let best = Infinity;
      let inside = false;
      for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
        const [ax, ay] = path[j];
        const [bx, by] = path[i];
        const ex = bx - ax;
        const ey = by - ay;
        const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
        const dx = x - ax - ex * t;
        const dy = y - ay - ey * t;
        best = Math.min(best, dx * dx + dy * dy);
        if ((ay > y) !== (by > y) && x < ax + ((y - ay) / (by - ay)) * ex) inside = !inside;
      }
      data[r * cols + q] = (inside ? 1 : -1) * Math.sqrt(best);
    }
  }
  return (x, y) => {
    const fx = Math.max(0, Math.min(cols - 1.001, x / STEP));
    const fy = Math.max(0, Math.min(rows - 1.001, y / STEP));
    const q = fx | 0;
    const r = fy | 0;
    const u = fx - q;
    const v = fy - r;
    const at = r * cols + q;
    return (data[at] * (1 - u) + data[at + 1] * u) * (1 - v) + (data[at + cols] * (1 - u) + data[at + cols + 1] * u) * v;
  };
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
const clamp = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Colour along a line through the picture: stops of [position 0..1, colour]. */
function ramp(from, to, stops) {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const list = stops.map(([p, c]) => [p, hex(c)]);
  return (x, y) => {
    const t = clamp(((x - from[0]) * dx + (y - from[1]) * dy) / (dx * dx + dy * dy));
    let i = 0;
    while (i < list.length - 2 && t > list[i + 1][0]) i++;
    const [p0, c0] = list[i];
    const [p1, c1] = list[i + 1];
    return mix(c0, c1, smooth(p0, p1, t));
  };
}

const LIGHT = {
  ground: [[0, '#cbd4d4'], [1, '#c0cbcb']],
  sheet: [[0, '#2f9db9'], [0.35, '#1c89a6'], [0.65, '#4fb0c8'], [1, '#79c3d3']],
  wave: [[0, '#4cb4cb'], [0.45, '#1b87a5'], [1, '#0e728f']],
  fold: [[0, '#2394b1'], [0.4, '#015c78'], [0.7, '#0b7896'], [1, '#62c0d6']],
  lip: [[0, '#9ee3ee'], [0.5, '#49b6cd'], [1, '#c4eef3']],
  disc: [[0, '#ffc13d'], [0.45, '#fa9a10'], [1, '#c95f06']],
  core: [[0, '#ffa81c'], [1, '#e06c05']],
  backing: [[0, '#1a8aa8'], [0.5, '#2a97b3'], [1, '#5eb8cd']],
  rim: '#d8fbff', warmRim: '#ffe6a6', shadow: '#05384a',
};
const DARK = {
  ground: [[0, '#0e171b'], [1, '#0a1114']],
  sheet: [[0, '#0f566b'], [0.35, '#0a4558'], [0.65, '#14657b'], [1, '#17414d']],
  wave: [[0, '#17687e'], [0.45, '#0a4a5e'], [1, '#06323f']],
  fold: [[0, '#0c5368'], [0.4, '#021f2a'], [0.7, '#063a4b'], [1, '#1c6f85']],
  lip: [[0, '#3c98ab'], [0.5, '#146278'], [1, '#4aa5b6']],
  disc: [[0, '#d98f1c'], [0.45, '#b85f08'], [1, '#5e2a03']],
  core: [[0, '#cd7a0c'], [1, '#7d3a03']],
  backing: [[0, '#0a4a5e'], [0.5, '#0c5469'], [1, '#146178']],
  rim: '#8fe6f5', warmRim: '#ffc96b', shadow: '#00080b',
};

function layers(p) {
  const shape = (points, colours, from, to, options) => ({
    at: field(outline(points)), colour: ramp(from, to, colours), ...options,
  });
  return [
    // a backing of teal glass under everything, so that no bare ground shows below the ribbons
    shape([[-400, -400], [2800, -400], [2800, 2050], [-400, 2050]],
      p.backing, [0, 600], [2300, 1650], { bevel: 150, rim: p.rim, glow: 0, shadow: 0 }),
    // the broad sheet of teal glass that fills the upper left
    shape([[-300, -300], [1200, -340], [2700, -260], [2660, 250], [2330, 560], [1880, 900], [1500, 1010], [900, 1120], [330, 1230], [-300, 1330]],
      p.sheet, [0, 0], [2300, 800], { bevel: 150, rim: p.rim, glow: 0.85, shadow: 0.2 }),
    // the rounded wave rising on the left
    shape([[-320, 760], [60, 470], [420, 330], [720, 300], [960, 440], [1220, 760], [1380, 1010], [900, 1240], [200, 1400], [-320, 1500]],
      p.wave, [150, 330], [800, 1200], { bevel: 120, rim: p.rim, glow: 0.7, shadow: 0.3 }),
    // the deep fold that crosses from the top to the right
    shape([[640, -220], [940, 100], [1180, 430], [1460, 700], [1740, 780], [2020, 610], [2330, 240], [2640, 40], [2700, 330], [2300, 640], [1960, 960], [1560, 1080], [1180, 920], [880, 560], [620, 220], [340, -240]],
      p.fold, [700, 100], [2300, 700], { bevel: 140, rim: p.rim, glow: 0.95, shadow: 0.34 }),
    // a thin bright lip along the fold
    shape([[760, -200], [1060, 190], [1330, 520], [1600, 690], [1850, 660], [2140, 390], [2520, 60], [2360, 330], [2000, 700], [1660, 840], [1360, 760], [1070, 470], [800, 120], [590, -200]],
      p.lip, [800, 0], [2200, 600], { bevel: 46, rim: p.rim, glow: 1, shadow: 0.18, alpha: 0.62 }),
    // the orange disc in front, with a smaller one set inside it
    shape([[820, 690], [1080, 490], [1390, 490], [1540, 640], [1520, 920], [1330, 1220], [1020, 1430], [760, 1410], [640, 1170], [660, 900]],
      p.disc, [900, 540], [1300, 1340], { bevel: 190, rim: p.warmRim, glow: 0.9, shadow: 0.42 }),
    shape([[930, 810], [1140, 650], [1350, 650], [1420, 780], [1370, 990], [1190, 1190], [970, 1300], [830, 1220], [800, 1030]],
      p.core, [900, 690], [1250, 1240], { bevel: 80, rim: p.warmRim, glow: 0.75, shadow: 0.3 }),
  ];
}

function paint(p) {
  const ground = ramp([0, 0], [W, H], p.ground);
  const shapes = layers(p).map((s) => ({ ...s, rim: hex(s.rim) }));
  const shade = hex(p.shadow);
  const white = [255, 255, 255];
  const [lx, ly, lz] = [-0.42, -0.72, 0.55];
  const pixels = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c = ground(x, y);
      for (const s of shapes) {
        const alpha = s.alpha ?? 1;
        const under = s.at(x - 26, y - 46);
        c = mix(c, shade, s.shadow * smooth(-110, 40, under) * (1 - clamp(s.at(x, y) + 0.5)));
        const d = s.at(x, y);
        const cover = clamp(d + 0.5);
        if (cover === 0) continue;
        // outward direction of the nearest edge
        let gx = s.at(x - 3, y) - s.at(x + 3, y);
        let gy = s.at(x, y - 3) - s.at(x, y + 3);
        const g = Math.hypot(gx, gy) || 1;
        gx /= g;
        gy /= g;
        const t = clamp(d / s.bevel);
        // a rounded edge: steep at the rim, flat inside
        const flat = Math.sqrt(1 - (1 - t) ** 2);
        const side = Math.sqrt(1 - flat * flat);
        const light = gx * side * lx + gy * side * ly + flat * lz;
        let col = s.colour(x, y);
        col = mix(col, shade, clamp(0.5 - light) * 0.5 * side);
        const facing = clamp(gx * lx + gy * ly);
        const back = clamp(-(gx * lx + gy * ly));
        // light caught on the rim, and again where it leaves the far side
        col = mix(col, s.rim, clamp(s.glow * (1 - t) ** 3 * (0.3 + 0.9 * facing + 0.45 * back)));
        // a reflection running inside the edge
        const streak = Math.exp(-(((d - s.bevel * 0.46) / (s.bevel * 0.07)) ** 2));
        col = mix(col, s.rim, clamp(streak * s.glow * (0.1 + 0.55 * facing + 0.2 * back)));
        const spec = clamp(light) ** 18 * side;
        col = mix(col, white, clamp(spec * s.glow * 0.9));
        c = mix(c, col, cover * alpha);
      }
      // fine grain keeps the long gradients from banding
      const grain = ((((x * 73856093) ^ (y * 19349663)) >>> 0) % 5) - 2;
      const i = (y * W + x) * 3;
      for (let k = 0; k < 3; k++) pixels[i + k] = Math.max(0, Math.min(255, Math.round(c[k] + grain * 0.6)));
    }
  }
  return pixels;
}

const out = fileURLToPath(new URL('../public/', import.meta.url));
for (const [name, palette] of [['light', LIGHT], ['dark', DARK]]) {
  const raw = join(tmpdir(), `piggy-wallpaper-${name}.ppm`);
  writeFileSync(raw, Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`), paint(palette)]));
  execFileSync('cwebp', ['-quiet', '-q', '86', '-m', '6', raw, '-o', join(out, `wallpaper-${name}.webp`)]);
  rmSync(raw);
  console.log(`public/wallpaper-${name}.webp`);
}
