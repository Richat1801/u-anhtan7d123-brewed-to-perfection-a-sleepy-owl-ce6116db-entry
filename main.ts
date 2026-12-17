// Brewed to Perfection: a sleepy owl barista's first latte art.
// Fully procedural storybook illustration, Node stdlib only, deterministic.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const W = 1024, H = 1024;
type C = [number, number, number];
type Col = C | ((x: number, y: number) => C);
const buf = new Uint8ClampedArray(W * H * 3);
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a: C, b: C, t: number): C => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (s: string): C => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];

// seeded PRNG so every run is byte-identical
let seed = 20261217;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

function blend(x: number, y: number, c: C, a: number) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const i = (y * W + x) * 3;
  buf[i] = buf[i] * (1 - a) + c[0] * a;
  buf[i + 1] = buf[i + 1] * (1 - a) + c[1] * a;
  buf[i + 2] = buf[i + 2] * (1 - a) + c[2] * a;
}
// Fill where sdf(x,y) < 0, with 1px anti-aliased edge. soft>0 widens the edge (shadows/glow).
function fill(x0: number, y0: number, x1: number, y1: number,
  sdf: (x: number, y: number) => number, col: Col, alpha = 1, soft = 0) {
  const xa = Math.max(0, Math.floor(x0)), xb = Math.min(W - 1, Math.ceil(x1));
  const ya = Math.max(0, Math.floor(y0)), yb = Math.min(H - 1, Math.ceil(y1));
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const d = sdf(x + 0.5, y + 0.5);
    const a = clamp(0.5 - d / (1 + soft)) * alpha;
    if (a > 0.003) blend(x, y, typeof col === "function" ? col(x, y) : col, a);
  }
}
const rot = (x: number, y: number, cx: number, cy: number, r: number): [number, number] => {
  const c = Math.cos(r), s = Math.sin(r), dx = x - cx, dy = y - cy;
  return [cx + dx * c + dy * s, cy - dx * s + dy * c];
};
const ell = (cx: number, cy: number, rx: number, ry: number, r = 0) => (x: number, y: number) => {
  const [px, py] = r ? rot(x, y, cx, cy, r) : [x, y];
  const k = Math.hypot((px - cx) / rx, (py - cy) / ry);
  return (k - 1) * Math.min(rx, ry);
};
const circ = (cx: number, cy: number, r: number) => ell(cx, cy, r, r);
const rrect = (cx: number, cy: number, hw: number, hh: number, rad: number, r = 0) => (x: number, y: number) => {
  const [px, py] = r ? rot(x, y, cx, cy, r) : [x, y];
  const qx = Math.abs(px - cx) - (hw - rad), qy = Math.abs(py - cy) - (hh - rad);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
};
function segDist(x: number, y: number, x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy || 1;
  const t = clamp(((x - x1) * dx + (y - y1) * dy) / L);
  return Math.hypot(x - (x1 + dx * t), y - (y1 + dy * t));
}
const cap = (x1: number, y1: number, x2: number, y2: number, w: number) =>
  (x: number, y: number) => segDist(x, y, x1, y1, x2, y2) - w;
type Pt = [number, number];
const poly = (pts: Pt[]) => (x: number, y: number) => {
  let d = 1e9, inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    d = Math.min(d, segDist(x, y, pts[j][0], pts[j][1], pts[i][0], pts[i][1]));
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside ? -d : d;
};
function shape(sdf: (x: number, y: number) => number, col: Col, alpha = 1, soft = 0,
  box: [number, number, number, number] = [0, 0, W, H]) {
  fill(box[0], box[1], box[2], box[3], sdf, col, alpha, soft);
}
function ellipse(cx: number, cy: number, rx: number, ry: number, col: Col, alpha = 1, r = 0, soft = 0) {
  const m = Math.max(rx, ry) + 4 + soft;
  shape(ell(cx, cy, rx, ry, r), col, alpha, soft, [cx - m, cy - m, cx + m, cy + m]);
}
function capsule(x1: number, y1: number, x2: number, y2: number, w: number, col: Col, alpha = 1, soft = 0) {
  const m = w + 4 + soft;
  shape(cap(x1, y1, x2, y2, w), col, alpha, soft,
    [Math.min(x1, x2) - m, Math.min(y1, y2) - m, Math.max(x1, x2) + m, Math.max(y1, y2) + m]);
}
function stroke(pts: Pt[], w: number, col: Col, alpha = 1, soft = 0) {
  for (let i = 0; i + 1 < pts.length; i++) capsule(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], w, col, alpha, soft);
}
function polygon(pts: Pt[], col: Col, alpha = 1, soft = 0) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), m = 4 + soft;
  shape(poly(pts), col, alpha, soft, [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m]);
}
function sparkle(cx: number, cy: number, r: number, col: Col, alpha = 1) {
  const pts: Pt[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, rr = i % 2 ? r * 0.22 : r;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  polygon(pts, col, alpha);
}
// parametric heart, deliberately warped: huge left lobe, tiny right lobe, bent tail
function crookedHeart(cx: number, cy: number, s: number, r: number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i < 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    let hx = 16 * Math.pow(Math.sin(t), 3);
    let hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    hx *= hx < 0 ? 1.38 : 0.52;               // lopsided lobes
    hy = hy * (hy > 0 ? 1.05 : 0.8);
    hx += (hy < 0 ? -hy * 0.34 : 0);          // tail hooks sideways
    const px = cx + (hx * Math.cos(r) + hy * Math.sin(r)) * s;
    const py = cy - (-hx * Math.sin(r) + hy * Math.cos(r)) * s;
    pts.push([px, py]);
  }
  return pts;
}

// ---------- palette ----------
const wallTop = hex("#f7d9b0"), wallBot = hex("#eebd8d");
const teal = hex("#2e7d74"), tealDk = hex("#1f5c55"), cream = hex("#fff3dd");
const brown = hex("#8a5a36"), brownDk = hex("#6b4226"), brownLt = hex("#a9743f");
const coral = hex("#e2603f"), coralDk = hex("#c44a2c"), ink = hex("#33231a");

// ---------- background: morning cafe ----------
fill(0, 0, W, H, () => -1, (_x, y) => mix(wallTop, wallBot, y / H));
// sun-washed arch window, back left
shape(rrect(196, 330, 150, 300, 140), hex("#ffeec9"), 0.95, 0, [30, 10, 360, 650]);
shape(rrect(196, 330, 132, 282, 124), (x, y) => mix(hex("#fff7dc"), hex("#ffd98f"), clamp((y - 60) / 560)), 1, 0, [50, 30, 340, 630]);
capsule(196, 60, 196, 600, 7, hex("#c98d54"), 0.85);
capsule(72, 330, 320, 330, 7, hex("#c98d54"), 0.85);
ellipse(140, 190, 52, 52, hex("#fff3b8"), 0.9);            // low morning sun
ellipse(140, 190, 86, 86, hex("#ffedb0"), 0.35, 0, 40);
// shelf with cups, back right (kept soft / uncluttered)
capsule(742, 238, 986, 238, 9, hex("#a06a3c"));
for (const [cx, c] of [[792, teal], [862, coral], [932, hex("#e9a13b")]] as [number, C][]) {
  shape(rrect(cx, 204, 30, 26, 9), c, 0.92, 0, [cx - 40, 168, cx + 40, 240]);
  shape((x, y) => Math.abs(ell(cx + 38, 204, 14, 17)(x, y)) - 5, c, 0.92, 0, [cx + 16, 180, cx + 62, 230]);
}
capsule(742, 392, 986, 392, 9, hex("#a06a3c"));
for (const cx of [800, 884, 956]) {                        // jars of beans
  shape(rrect(cx, 348, 30, 38, 10), hex("#f6e3c2"), 0.95, 0, [cx - 40, 300, cx + 40, 395]);
  ellipse(cx, 360, 24, 24, hex("#7a4a28"), 0.95);
  shape(rrect(cx, 312, 32, 9, 5), hex("#a06a3c"), 1, 0, [cx - 42, 298, cx + 42, 328]);
}
// hanging lamp
capsule(600, 0, 600, 92, 5, ink, 0.8);
polygon([[548, 150], [652, 150], [622, 92], [578, 92]], tealDk);
ellipse(600, 152, 52, 12, hex("#ffd98f"));
ellipse(600, 190, 120, 70, hex("#ffe9b0"), 0.28, 0, 60);
// bunting string
{
  const pts: Pt[] = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; pts.push([360 + t * 640, 66 + Math.sin(t * Math.PI) * 46]); }
  stroke(pts, 3, hex("#a06a3c"), 0.7);
  const cols = [coral, hex("#e9a13b"), teal, hex("#e88ca0")];
  for (let i = 0; i < 7; i++) {
    const t = 0.08 + i * 0.14, x = 360 + t * 640, y = 66 + Math.sin(t * Math.PI) * 46;
    polygon([[x - 24, y], [x + 24, y + 4], [x + 2, y + 46]], cols[i % 4], 0.92);
  }
}
// counter
fill(0, 806, W, H, () => -1, (_x, y) => mix(hex("#b57a44"), hex("#8a5a2e"), clamp((y - 806) / 218)));
capsule(0, 808, W, 808, 6, hex("#d29a5c"));
for (let i = 0; i < 5; i++) capsule(0, 856 + i * 38, W, 850 + i * 38, 2.5, hex("#7c4f26"), 0.35);
ellipse(430, 838, 300, 34, hex("#5e3a1c"), 0.35, 0, 30);   // soft contact shadows
ellipse(756, 852, 230, 30, hex("#5e3a1c"), 0.4, 0, 30);

// ---------- the owl ----------
const OX = 408, OY = 512;
// tail feathers peeking behind, left
for (const [dx, dy, r] of [[-196, 196, 0.7], [-160, 238, 0.45], [-104, 262, 0.2]] as number[][])
  ellipse(OX + dx, OY + dy, 34, 92, brownDk, 1, r);
// ruffled ear tufts (behind head) — several scruffy spikes, one flopped
for (const [dx, dy, r, len] of [[-168, -188, -0.85, 78], [-118, -220, -0.4, 84], [-52, -236, -0.08, 68],
  [66, -232, 0.28, 72], [132, -212, 0.62, 82], [182, -172, 1.15, 68]] as number[][])
  ellipse(OX + dx, OY + dy, 30, len, brownDk, 1, r);
// body: plump teardrop
ellipse(OX, OY + 30, 232, 292, (x, y) => mix(brownLt, brown, clamp((y - 240) / 560)));
ellipse(OX - 150, OY - 60, 130, 210, hex("#bd8650"), 0.55, 0.25, 50);   // warm rim light, window side
ellipse(OX + 196, OY + 40, 60, 200, hex("#5e3a1c"), 0.35, -0.15, 40);  // shade side
// belly
ellipse(OX - 6, OY + 150, 152, 176, (x, y) => mix(hex("#fbe8c4"), hex("#f2d3a0"), clamp((y - 520) / 320)));
// belly feather scallops
for (let row = 0; row < 4; row++) for (let i = 0; i < 4 - (row % 2); i++) {
  const cx = OX - 84 + i * 56 + (row % 2) * 28, cy = OY + 118 + row * 52;
  shape((x, y) => Math.abs(ell(cx, cy, 27, 20)(x, y)) - 3.5, hex("#dcb47e"), 0.8, 0, [cx - 36, cy - 28, cx + 36, cy + 28]);
}
// apron: bib + skirt over the belly, straps, pocket with stitched heart
polygon([[OX - 108, OY + 66], [OX + 96, OY + 66], [OX + 150, OY + 318], [OX - 158, OY + 318]],
  (x, y) => mix(hex("#359186"), teal, clamp((y - 560) / 280)));
capsule(OX - 104, OY + 70, OX - 150, OY - 58, 17, tealDk);   // straps
capsule(OX + 92, OY + 70, OX + 140, OY - 58, 17, tealDk);
capsule(OX - 158, OY + 318, OX + 150, OY + 318, 10, tealDk);
shape(rrect(OX - 4, OY + 238, 62, 46, 14), tealDk, 1, 0, [OX - 76, OY + 184, OX + 68, OY + 294]);
polygon(crookedHeart(OX - 4, OY + 240, 1.15, 0.12), hex("#ffd9a8"));
capsule(OX - 150, OY + 150, OX + 142, OY + 150, 7, hex("#ffd9a8"), 0.55); // apron waist tie line
// neckerchief
polygon([[OX - 92, OY + 34], [OX + 88, OY + 34], [OX - 2, OY + 118]], coral);
ellipse(OX - 2, OY + 44, 26, 20, coralDk);
// face disc: two overlapping cream lobes (classic owl heart-face)
ellipse(OX - 86, OY - 118, 112, 122, cream);
ellipse(OX + 84, OY - 118, 112, 122, cream);
ellipse(OX - 2, OY - 34, 104, 96, cream);
ellipse(OX - 86, OY - 118, 112, 122, hex("#f2d3a0"), 0.35, 0, 30);
// sleepy eyes, pupils gazing down-right at the mug
// left eye: half-shut — heavy lid drooping over the top half
ellipse(OX - 88, OY - 128, 47, 52, ink);
ellipse(OX - 74, OY - 112, 15, 15, hex("#ffffff"));         // glint low = looking down
ellipse(OX - 88, OY - 178, 54, 31, brownLt, 1, 0.14);       // drooping lid
capsule(OX - 138, OY - 142, OX - 40, OY - 130, 7, brownDk);  // lid crease line
for (let i = 0; i < 3; i++)                                  // lashes
  capsule(OX - 128 + i * 34, OY - 140, OX - 140 + i * 38, OY - 118, 6, ink);
// right eye: open but drowsy, lid at a third
ellipse(OX + 84, OY - 128, 47, 52, ink);
ellipse(OX + 98, OY - 110, 16, 16, hex("#ffffff"));
ellipse(OX + 70, OY - 146, 8, 8, hex("#ffffff"), 0.9);
ellipse(OX + 84, OY - 194, 54, 27, brownLt, 1, -0.08);
capsule(OX + 36, OY - 164, OX + 134, OY - 170, 7, brownDk);
// (brows omitted: the heavy lids carry the sleepy expression on their own)
// tiny beak, slightly open with concentration (little "o")
polygon([[OX - 26, OY - 66], [OX + 24, OY - 66], [OX - 2, OY - 22]], hex("#e9a13b"));
ellipse(OX - 1, OY - 40, 11, 13, hex("#8a4a1c"));
// blush
ellipse(OX - 158, OY - 52, 34, 20, hex("#f2a18a"), 0.75, 0.2, 12);
ellipse(OX + 156, OY - 52, 34, 20, hex("#f2a18a"), 0.75, -0.2, 12);
// stray ruffled feathers on cheeks / crown
for (const [dx, dy, r] of [[8, -254, 0.15], [-38, -248, -0.3]] as number[][])
  ellipse(OX + dx, OY + dy, 16, 42, brown, 1, r);
// floating Zzz — sleepy, drifting up-left
function zed(cx: number, cy: number, s: number, col: C, a: number) {
  stroke([[cx - s, cy - s], [cx + s, cy - s], [cx - s, cy + s], [cx + s, cy + s]], s * 0.34, col, a);
}
zed(196, 196, 17, tealDk, 0.55); zed(148, 138, 24, tealDk, 0.75); zed(88, 66, 33, tealDk, 0.95);
// left wing resting on the counter, feather tips splayed
ellipse(OX - 208, OY + 150, 62, 150, brown, 1, 0.5);
for (let i = 0; i < 3; i++) ellipse(OX - 258 + i * 30, OY + 292, 17, 46, brownDk, 1, 0.25 - i * 0.22);
ellipse(OX - 232, OY + 96, 34, 96, hex("#bd8650"), 0.6, 0.5, 24);
// feet on the counter edge
for (const dx of [-88, 66]) {
  ellipse(OX + dx, 834, 44, 16, hex("#e9a13b"));
  for (let i = -1; i <= 1; i++) capsule(OX + dx + i * 26, 830, OX + dx + i * 34, 848, 9, hex("#e9a13b"));
}

// ---------- milk pitcher in the raised right wing ----------
const PX = 640, PY = 438, tilt = -0.58;                       // tilted, mid-pour
ellipse(OX + 196, OY + 96, 58, 138, brown, 1, -0.95);        // right wing reaching out
for (let i = 0; i < 3; i++) ellipse(586 + i * 24, 520 - i * 20, 16, 44, brownDk, 1, -0.9 + i * 0.18);
// pitcher in plain screen coords: body leaning right, spout low, pouring
{
  shape((x, y) => Math.abs(ell(566, 452, 30, 46, 0.25)(x, y)) - 11, hex("#8fa5b2"), 1, 0, [500, 380, 640, 530]); // handle
  polygon([[588, 378], [706, 412], [694, 544], [580, 522]],     // stainless body
    (x, y) => mix(hex("#eef3f6"), hex("#93a9b6"), clamp((x - 580) / 140)));
  polygon([[706, 412], [776, 474], [700, 492]], hex("#c7d3db")); // spout beak, tip at (776,474)
  ellipse(647, 394, 62, 17, hex("#fffaf0"), 1, 0.27);           // steamed milk surface
  ellipse(647, 394, 62, 17, hex("#d9e4ea"), 0.0, 0.27);
  capsule(612, 410, 606, 500, 12, hex("#ffffff"), 0.7, 8);       // metal shine
  capsule(588, 522, 694, 544, 8, hex("#7e95a3"));               // base rim
  for (let i = 0; i < 3; i++) ellipse(586 + i * 26, 528 - i * 12, 15, 40, brown, 1, -0.7 + i * 0.18); // wing tips gripping
}
// the pour: a wobbly white stream arcing into the mug (sleepy aim!)
{
  const pts: Pt[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    pts.push([768 + Math.sin(t * 5.2) * 6 * t - t * 30, 480 + t * 164]);
  }
  stroke(pts, 7.5, hex("#fffaf0"), 0.95);
  stroke(pts.map(([x, y]) => [x - 3, y] as Pt), 2.5, hex("#ffffff"), 0.9);
  for (const [dx, dy, r] of [[-26, 96, 6], [30, 118, 5], [-14, 132, 4]] as number[][])
    ellipse(752 + dx, 480 + dy, r, r * 1.5, hex("#fffaf0"), 0.9);   // stray drips
}

// ---------- the mug with the crooked heart ----------
const MX = 728, MY = 726;
shape((x, y) => Math.abs(ell(MX + 186, MY + 6, 50, 70)(x, y)) - 24, coralDk, 1, 0, [MX + 104, MY - 92, MX + 262, MY + 104]); // handle
polygon([[MX - 178, MY - 84], [MX + 178, MY - 84], [MX + 148, MY + 118], [MX - 148, MY + 118]],
  (x, y) => mix(hex("#ef7a52"), coralDk, clamp((x - (MX - 178)) / 356)));
ellipse(MX, MY + 118, 148, 26, coralDk);
ellipse(MX - 120, MY + 6, 44, 96, hex("#ffab8a"), 0.55, 0.06, 26);  // ceramic shine
// saucer + spoon
ellipse(MX, MY + 138, 196, 27, hex("#f6e3c2"));
ellipse(MX, MY + 133, 196, 25, cream);
capsule(MX - 196, MY + 132, MX - 96, MY + 120, 8, hex("#b9c6cf"));
ellipse(MX - 84, MY + 119, 26, 13, hex("#d7e1e8"), 1, -0.12);
// coffee surface
ellipse(MX, MY - 84, 178, 54, hex("#5e3a1c"));
ellipse(MX, MY - 86, 166, 47, (x, y) => mix(hex("#7a4a28"), hex("#54331a"), clamp((y - (MY - 134)) / 96)));
// THE crooked heart: huge lobe, tiny lobe, hooked tail, tilted hard
const flatHeart = (cx: number, cy: number, sc: number) =>
  crookedHeart(cx, cy, sc, -0.3).map(([x, y]) => [x, cy + (y - cy) * 0.74] as Pt);
polygon(flatHeart(MX + 22, MY - 78, 5.7), hex("#fff3dd"));
ellipse(MX - 62, MY - 98, 26, 12, hex("#ffffff"), 0.85, -0.3);   // foam highlight on the big lobe
ellipse(MX + 118, MY - 58, 20, 13, cream, 0.95, -0.4);       // foam blob that escaped
ellipse(MX + 146, MY - 74, 10, 7, cream, 0.9);
ellipse(MX - 128, MY - 104, 12, 8, cream, 0.85);
ellipse(MX - 104, MY - 62, 8, 6, cream, 0.8);
// foam dribble down the mug's side
capsule(MX + 158, MY - 70, MX + 150, MY + 26, 13, cream, 0.95);
ellipse(MX + 149, MY + 36, 15, 19, cream, 0.95);
// steam curls
for (const [sx, ph] of [[MX - 92, 0], [MX + 6, 2.1], [MX + 98, 4.2]] as number[][]) {
  const pts: Pt[] = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push([sx + Math.sin(t * 6 + ph) * 20 * t, MY - 150 - t * 128]); }
  stroke(pts, 9, hex("#ffffff"), 0.5, 10);
}
// croissant on a plate, front left; scattered beans
ellipse(168, 884, 128, 30, cream);
ellipse(168, 878, 128, 28, hex("#f6e3c2"));
for (let i = 0; i < 5; i++) {
  const t = i / 4, cx = 96 + t * 144, cy = 856 - Math.sin(t * Math.PI) * 30;
  ellipse(cx, cy, 40 - Math.abs(t - 0.5) * 34, 34 - Math.abs(t - 0.5) * 20, hex(i % 2 ? "#d99a4e" : "#c9853c"), 1, (t - 0.5) * 0.9);
}
for (let i = 0; i < 14; i++) {
  const cx = 330 + rnd() * 620, cy = 884 + rnd() * 96;
  ellipse(cx, cy, 13, 9, hex("#6b4226"), 0.95, rnd() * 3);
  capsule(cx - 8, cy, cx + 8, cy, 2.5, hex("#4a2c16"), 0.8);
}
// warm sparkles
for (const [cx, cy, r] of [[352, 150, 22], [884, 130, 18], [958, 520, 20], [92, 520, 16], [560, 262, 15]] as number[][])
  sparkle(cx, cy, r, hex("#fff0bc"), 0.9);
// gentle vignette
fill(0, 0, W, H, (x, y) => Math.hypot(x - 512, y - 500) - 560, hex("#7a4a28"), 0.16, 260);

// ---------- PNG encoder (own, zlib + CRC32) ----------
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c; }
function crc32(b: Uint8Array): number {
  let c = -1;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
const raw = new Uint8Array(H * (1 + W * 3));
for (let y = 0; y < H; y++) raw.set(buf.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
const ihdr = new Uint8Array(13);
{ const dv = new DataView(ihdr.buffer); dv.setUint32(0, W); dv.setUint32(4, H); ihdr[8] = 8; ihdr[9] = 2; }
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", new Uint8Array(0)),
]);
let outDir = "/output";
try { mkdirSync(outDir, { recursive: true }); } catch { outDir = "output"; mkdirSync(outDir, { recursive: true }); }
writeFileSync(`${outDir}/entry.png`, png);
console.log(`wrote ${outDir}/entry.png ${W}x${H} ${png.length} bytes`);
