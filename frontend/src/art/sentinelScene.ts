/**
 * Original procedural hero artwork: a hooded, faceless sentinel bust rendered by ray-marching a
 * signed-distance scene with a key light, rim light, soft shadow and ambient occlusion.
 * Output is a luminance map (0..1) that the page turns into halftone dots.
 * Pure function, no DOM: runs in a Web Worker (with a main-thread fallback).
 */

export const MAP_W = 300;
export const MAP_H = 380;
const F = 2.2; // focal length
const CZ = -5; // camera z

/** Projects a world point to map pixel coordinates (used to place the visor overlay). */
export function project(x: number, y: number, z: number) {
  const s = F / (z - CZ);
  return { px: MAP_W / 2 + x * s * (MAP_H / 2), py: MAP_H / 2 - y * s * (MAP_H / 2) };
}

/** World coordinates of the visor slit (top and bottom), inside the hood's cavity. */
export const VISOR = { x: 0, yTop: 1.13, yBottom: 0.74, z: -0.18 };

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

function ellipsoid(px: number, py: number, pz: number, rx: number, ry: number, rz: number) {
  const ax = px / rx, ay = py / ry, az = pz / rz;
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  const bx = px / (rx * rx), by = py / (ry * ry), bz = pz / (rz * rz);
  const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
  return k1 === 0 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}

/** iq's exact round cone between a and b with radii r1, r2 (constants precomputed). */
function makeCone(a: number[], b: number[], r1: number, r2: number) {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  return (px: number, py: number, pz: number) => {
    const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
    const y = pax * bax + pay * bay + paz * baz;
    const z = y - l2;
    const xx = pax * l2 - bax * y, xy = pay * l2 - bay * y, xz = paz * l2 - baz * y;
    const x2 = xx * xx + xy * xy + xz * xz;
    const y2 = y * y * l2;
    const z2 = z * z * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
  };
}

function smin(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);

const tip = makeCone([0, 1.0, 0.18], [0, 1.72, 0.62], 0.5, 0.09);
const drape = makeCone([0, 0.85, 0.1], [0, -0.35, 0.25], 0.58, 1.0);
const cloak = makeCone([0, -0.6, 0.35], [0, -3.4, 0.45], 1.25, 2.05);

const CAV = [0, 0.92, -0.62];
const cavity = (x: number, y: number, z: number) => ellipsoid(x - CAV[0], y - CAV[1], z - CAV[2], 0.34, 0.5, 0.48);

function scene(x: number, y: number, z: number) {
  let hood = ellipsoid(x, y - 1.0, z - 0.05, 0.62, 0.78, 0.66);
  hood = smin(hood, tip(x, y, z), 0.3);
  hood = smin(hood, drape(x, y, z), 0.25);
  // fine fabric creases on the hood
  hood += 0.01 * Math.sin(Math.atan2(x, z) * 22 + y * 3.1);

  let body = smin(ellipsoid(x, y + 0.82, z - 0.35, 1.9, 0.68, 0.9), cloak(x, y, z), 0.3);
  if (y < 0.4) {
    const w = clamp((0.4 - y) / 0.7, 0, 1);
    body += w * (0.04 * Math.sin(Math.atan2(x, z - 0.35) * 15 + y * 0.9) + 0.015 * Math.sin(Math.atan2(x, z) * 37));
  }
  const d = smin(hood, body, 0.35);
  return smax(d, -cavity(x, y, z), 0.05);
}

function softShadow(ox: number, oy: number, oz: number, lx: number, ly: number, lz: number) {
  let res = 1;
  let t = 0.03;
  for (let i = 0; i < 28 && t < 4; i++) {
    const h = scene(ox + lx * t, oy + ly * t, oz + lz * t);
    if (h < 0.001) return 0;
    res = Math.min(res, (9 * h) / t);
    t += clamp(h, 0.03, 0.4);
  }
  return clamp(res, 0, 1);
}

const norm3 = (x: number, y: number, z: number) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l];
};
const L1 = norm3(-0.88, 0.38, -0.3); // key light: upper left, in front
const L2 = norm3(0.8, 0.2, 0.55); // rim light: right, behind

export function renderSentinel(): Float32Array {
  const out = new Float32Array(MAP_W * MAP_H);
  const halo = project(0, 1.0, 0.9);
  const haloR1 = (1.0 * F) / (0.9 - CZ) * (MAP_H / 2);
  const haloR2 = (1.32 * F) / (0.9 - CZ) * (MAP_H / 2);

  for (let j = 0; j < MAP_H; j++) {
    for (let i = 0; i < MAP_W; i++) {
      const ux = (i + 0.5 - MAP_W / 2) / (MAP_H / 2);
      const uy = (MAP_H / 2 - j - 0.5) / (MAP_H / 2);
      const [dx, dy, dz] = norm3(ux, uy, F);
      let t = 3.2;
      let hit = false;
      let px = 0, py = 0, pz = 0;
      for (let s = 0; s < 90 && t < 10; s++) {
        px = dx * t;
        py = dy * t;
        pz = CZ + dz * t;
        const d = scene(px, py, pz);
        if (d < 0.0012 * t) {
          hit = true;
          break;
        }
        t += d * 0.85;
      }

      let lum: number;
      if (hit) {
        const e = 0.0025;
        const a = scene(px + e, py - e, pz - e);
        const b = scene(px - e, py - e, pz + e);
        const c = scene(px - e, py + e, pz - e);
        const dd = scene(px + e, py + e, pz + e);
        const [nx, ny, nz] = norm3(a - b - c + dd, -a - b + c + dd, -a + b - c + dd);

        const dif = Math.max(nx * L1[0] + ny * L1[1] + nz * L1[2], 0);
        const sh = dif > 0 ? softShadow(px + nx * 0.01, py + ny * 0.01, pz + nz * 0.01, L1[0], L1[1], L1[2]) : 0;
        let occ = 0;
        let sc = 1;
        for (let k = 1; k <= 5; k++) {
          const h = 0.02 + 0.07 * k;
          occ += (h - scene(px + nx * h, py + ny * h, pz + nz * h)) * sc;
          sc *= 0.72;
        }
        const ao = clamp(1 - 2.6 * occ, 0, 1);
        const fres = Math.pow(clamp(1 + (nx * dx + ny * dy + nz * dz), 0, 1), 3);
        const rim = fres * Math.max(nx * L2[0] + ny * L2[1] + nz * L2[2] + 0.35, 0);
        const sky = 0.5 + 0.5 * ny;

        lum = (1.0 * Math.pow(dif, 1.4) * sh + 0.035 * sky) * ao + 0.85 * rim * ao;
        // the cavity under the hood stays nearly black: a faceless guardian
        const cv = cavity(px, py, pz);
        const inCav = clamp((0.05 - cv) / 0.07, 0, 1);
        lum *= 1 - 0.93 * inCav;
        // the cloak falls into darkness
        lum *= 0.12 + 0.88 * Math.pow(clamp((py + 1.5) / 1.9, 0, 1), 1.3);
      } else {
        // atmospheric key light haze from the upper left + seal rings behind the head
        const g = Math.max(0, 1 - Math.hypot(ux + 0.95, uy - 1.0) / 1.7);
        lum = 0.14 * g * g * g + 0.01;
        const dist = Math.hypot(i - halo.px, j - halo.py);
        lum += 0.22 * Math.exp(-(((dist - haloR1) / 0.9) ** 2));
        const ang = Math.atan2(j - halo.py, i - halo.px);
        if (Math.sin(ang * 90) > 0.2) lum += 0.12 * Math.exp(-(((dist - haloR2) / 0.8) ** 2));
        // ground fog
        lum += 0.03 * clamp((uy + 0.6) / -0.4, 0, 1);
      }
      out[j * MAP_W + i] = Math.pow(clamp(lum, 0, 1), 0.82);
    }
  }
  return out;
}
