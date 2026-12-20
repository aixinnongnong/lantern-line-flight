// Lantern Line — the renderer: a hand-rolled 3D painter on canvas 2D.
//
// Low-poly heightfield terrain with fog and sun shading, a gradient sky
// with sun/moon, stars and (over Frostmere at night) aurora ribbons,
// billboard clouds, instanced pines, villages with lit windows, striped
// sky-lighthouses with rotating beams, marked runways with edge lights,
// glowing objective rings, AI traffic, thermal birds and particles.
// No library, no assets: every pixel is drawn from the world model.

import { clamp, lerp, mixColor, rgb, hash2, fbm, terrainHeight, terrainColor, groundHeight, TAU } from './world.js';
import { drawPlaneChase } from './aircraft.js';

export class Camera {
  constructor() {
    this.x = 0; this.y = 300; this.z = 0;
    this.heading = 0; this.pitch = 0; this.roll = 0;
    this.fov = 1.02; // vertical radians
  }
  basis() {
    const ch = Math.cos(this.heading), sh = Math.sin(this.heading);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const fwd = { x: sh * cp, y: sp, z: -ch * cp };
    let right = { x: ch, y: 0, z: sh };
    let up = {
      x: right.y * fwd.z - right.z * fwd.y,
      y: right.z * fwd.x - right.x * fwd.z,
      z: right.x * fwd.y - right.y * fwd.x,
    };
    if (this.roll) {
      const cr = Math.cos(this.roll), sr = Math.sin(this.roll);
      const r2 = {
        x: right.x * cr + up.x * sr, y: right.y * cr + up.y * sr, z: right.z * cr + up.z * sr,
      };
      const u2 = {
        x: up.x * cr - right.x * sr, y: up.y * cr - right.y * sr, z: up.z * cr - right.z * sr,
      };
      right = r2; up = u2;
    }
    return { fwd, right, up };
  }
}

export class Projector {
  constructor(cam, w, h) {
    this.cam = cam; this.w = w; this.h = h;
    this.focal = (h / 2) / Math.tan(cam.fov / 2);
    const b = cam.basis();
    this.fwd = b.fwd; this.right = b.right; this.up = b.up;
  }
  // Returns {x, y, depth, scale} or null when behind the camera.
  point(x, y, z) {
    const dx = x - this.cam.x, dy = y - this.cam.y, dz = z - this.cam.z;
    const cz = dx * this.fwd.x + dy * this.fwd.y + dz * this.fwd.z;
    if (cz < 2.5) return null;
    const cx = dx * this.right.x + dy * this.right.y + dz * this.right.z;
    const cy = dx * this.up.x + dy * this.up.y + dz * this.up.z;
    return {
      x: this.w / 2 + (cx / cz) * this.focal,
      y: this.h / 2 - (cy / cz) * this.focal,
      depth: cz,
      scale: this.focal / cz,
    };
  }
  depthOf(x, y, z) {
    return (x - this.cam.x) * this.fwd.x + (y - this.cam.y) * this.fwd.y + (z - this.cam.z) * this.fwd.z;
  }
}

export class Particles {
  constructor() { this.list = []; this.rings = []; }
  // an expanding shockwave ring, for the moment a lantern catches
  ring(x, y, z, color) {
    this.rings.push({ x, y, z, color, life: 1.15, maxLife: 1.15, r: 12 });
  }
  spawn(x, y, z, vx, vy, vz, life, size, color, gravity = 0, drag = 0) {
    if (this.list.length > 900) this.list.shift();
    this.list.push({ x, y, z, vx, vy, vz, life, maxLife: life, size, color, gravity, drag });
  }
  burst(x, y, z, n, speed, life, size, color) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, e = (Math.random() - 0.35) * 1.6;
      this.spawn(x, y, z,
        Math.cos(a) * Math.cos(e) * speed * (0.4 + Math.random()),
        Math.sin(e) * speed,
        Math.sin(a) * Math.cos(e) * speed * (0.4 + Math.random()),
        life * (0.5 + Math.random()), size, color, -2.5, 0.6);
    }
  }
  step(dt) {
    for (const p of this.list) {
      p.life -= dt;
      p.vy += p.gravity * dt;
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    this.list = this.list.filter((p) => p.life > 0);
    for (const r of this.rings) { r.life -= dt; r.r += dt * 260; }
    this.rings = this.rings.filter((r) => r.life > 0);
  }
  draw(ctx, proj) {
    for (const r of this.rings) {
      const s = proj.point(r.x, r.y, r.z);
      if (!s) continue;
      const a = clamp(r.life / r.maxLife, 0, 1);
      ctx.strokeStyle = r.color.replace('A', String((a * 0.8).toFixed(3)));
      ctx.lineWidth = Math.max(2, 7 * a * s.scale);
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, r.r * s.scale, r.r * s.scale * 0.42, 0, 0, TAU);
      ctx.stroke();
    }
    for (const p of this.list) {
      const s = proj.point(p.x, p.y, p.z);
      if (!s) continue;
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.fillStyle = p.color.replace('A', String((a * 0.85).toFixed(3)));
      const r = clamp(p.size * s.scale * 0.42, 0.7, 7);
      ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, TAU); ctx.fill();
    }
  }
}

const CLOUDS = [];
{
  let seed = 4242;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 120; i++) {
    CLOUDS.push({
      x: (rnd() - 0.5) * 11000, z: (rnd() - 0.5) * 11000,
      y: 820 + rnd() * 640, r: 220 + rnd() * 430, puffs: 4 + Math.floor(rnd() * 4),
      seed: rnd() * 100, shade: 0.82 + rnd() * 0.3,
    });
  }
}

function fogFactor(depth, weather) {
  return clamp(1 - Math.exp(-depth / (5200 * weather.fog)), 0, 0.94);
}

export function drawScene(ctx, view) {
  const { w, h, cam, map, landmarks, palette, weather, time, plane, objective, quality } = view;
  const proj = new Projector(cam, w, h);
  drawSky(ctx, view, proj);
  drawTerrain(ctx, view, proj);
  drawRunways(ctx, view, proj);

  // depth-sorted world objects
  const objects = [];
  collectTrees(view, objects);
  for (const v of landmarks.villages) objects.push({ kind: 'village', x: v.x, y: v.y, z: v.z, v });
  for (const b of landmarks.beacons) objects.push({ kind: 'beacon', x: b.x, y: b.y, z: b.z, b });
  for (const t of landmarks.thermals) objects.push({ kind: 'birds', x: t.x, y: 260, z: t.z, t });
  for (const c of plane.crates) objects.push({ kind: 'crate', x: c.x, y: c.y, z: c.z, c });
  for (const ai of view.traffic) objects.push({ kind: 'traffic', x: ai.x, y: ai.y, z: ai.z, ai });
  for (const cloud of CLOUDS) {
    // wrap clouds around the camera so the sky is never empty
    const span = 11000;
    let cx = cloud.x + time * weather.wind * 1.6;
    cx = cam.x + (((cx - cam.x) % span) + span * 1.5) % span - span / 2;
    const cz = cam.z + (((cloud.z - cam.z) % span) + span * 1.5) % span - span / 2;
    objects.push({ kind: 'cloud', x: cx, y: cloud.y, z: cz, cloud });
  }
  for (const o of objects) o.depth = proj.depthOf(o.x, o.y, o.z);
  objects.sort((a, b) => b.depth - a.depth);
  for (const o of objects) {
    if (o.depth < 4 || o.depth > 9500) continue;
    if (o.kind === 'tree') drawTree(ctx, view, proj, o);
    else if (o.kind === 'village') drawVillage(ctx, view, proj, o.v);
    else if (o.kind === 'beacon') drawBeacon(ctx, view, proj, o.b);
    else if (o.kind === 'birds') drawBirds(ctx, view, proj, o.t);
    else if (o.kind === 'crate') drawCrate(ctx, view, proj, o.c);
    else if (o.kind === 'traffic') drawTraffic(ctx, view, proj, o.ai);
    else if (o.kind === 'cloud') drawCloud(ctx, view, proj, o);
  }

  if (objective) drawObjective(ctx, view, proj, objective);
  view.particles.draw(ctx, proj);
  if (weather.rain > 0) drawRain(ctx, view);
  if (view.flash > 0.01) {
    ctx.fillStyle = `rgba(230,238,255,${(view.flash * 0.55).toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }
  // soft vignette to seat the instruments
  const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, h * 0.95);
  vg.addColorStop(0, 'rgba(6,8,18,0)');
  vg.addColorStop(1, 'rgba(6,8,18,0.34)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);
  return proj;
}

function drawSky(ctx, view, proj) {
  const { w, h, cam, palette, weather, time, map } = view;
  const horizonY = h / 2 + Math.tan(cam.pitch) * proj.focal;
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, 1));
  const dim = 1 - weather.dark * 0.55;
  const tint = (c) => rgb(c.map((v) => Math.round(v * dim)));
  grad.addColorStop(0, tint(palette.zenith));
  grad.addColorStop(0.55, tint(palette.mid));
  grad.addColorStop(1, tint(palette.horizon));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // stars, fixed to the sky dome
  if (palette.stars > 0.02) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 240; i++) {
      const az = hash2(i, 7, 99) * TAU;
      const el = 0.06 + hash2(i, 13, 99) * 1.25;
      const rel = ((az - cam.heading) % TAU + TAU * 1.5) % TAU - Math.PI;
      if (Math.abs(rel) > 1.15) continue;
      const x = w / 2 + Math.tan(rel) * proj.focal;
      const y = horizonY - Math.tan(el - cam.pitch * 0.4) * proj.focal * 0.62;
      if (y < -4 || y > horizonY) continue;
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(time * 1.6 + i * 1.7));
      ctx.globalAlpha = palette.stars * tw * clamp(1 - y / Math.max(1, horizonY), 0.15, 1);
      const r = hash2(i, 21, 99) > 0.92 ? 1.9 : 1.05;
      ctx.fillRect(x, y, r, r);
    }
    ctx.globalAlpha = 1;
  }

  // aurora ribbons over Frostmere at night
  if (map.id === 'frostmere' && palette.stars > 0.6) {
    for (let band = 0; band < 3; band++) {
      ctx.beginPath();
      for (let x = -40; x <= w + 40; x += 26) {
        const t = x / w;
        const y = h * (0.10 + band * 0.075)
          + Math.sin(t * 5.2 + time * 0.22 + band * 1.9) * h * 0.045
          + Math.sin(t * 11 + time * 0.4) * h * 0.016;
        if (x === -40) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let x = w + 40; x >= -40; x -= 26) {
        const t = x / w;
        const y = h * (0.10 + band * 0.075) + h * 0.13
          + Math.sin(t * 5.2 + time * 0.22 + band * 1.9) * h * 0.045;
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createLinearGradient(0, h * 0.05, 0, h * 0.42);
      g.addColorStop(0, `rgba(90,255,190,${0.30 - band * 0.06})`);
      g.addColorStop(0.7, `rgba(120,140,255,${0.10 - band * 0.025})`);
      g.addColorStop(1, 'rgba(120,140,255,0)');
      ctx.fillStyle = g;
      ctx.fill();
    }
  }

  // sun / moon disc with glow
  const sunDir = {
    x: Math.sin(palette.sunAzim) * Math.cos(palette.sunElev),
    y: Math.sin(palette.sunElev),
    z: -Math.cos(palette.sunAzim) * Math.cos(palette.sunElev),
  };
  const sp = proj.point(cam.x + sunDir.x * 8000, cam.y + sunDir.y * 8000, cam.z + sunDir.z * 8000);
  if (sp && weather.dark < 0.75) {
    const R = h * 0.105;
    const glow = ctx.createRadialGradient(sp.x, sp.y, 0, sp.x, sp.y, R * 2.6);
    glow.addColorStop(0, rgb(palette.sun, 0.85));
    glow.addColorStop(0.22, rgb(palette.sun, 0.38));
    glow.addColorStop(1, rgb(palette.sun, 0));
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(sp.x, sp.y, R * 2.6, 0, TAU); ctx.fill();
    ctx.fillStyle = rgb(mixColor(palette.sun, [255, 255, 255], 0.55), 0.96);
    ctx.beginPath(); ctx.arc(sp.x, sp.y, R * 0.34, 0, TAU); ctx.fill();
  }

  // distant silhouette ranges, two hazy layers pinned to the horizon
  for (const layer of [0, 1]) {
    ctx.beginPath();
    ctx.moveTo(-10, horizonY + 2);
    for (let x = -10; x <= w + 10; x += 18) {
      const ang = cam.heading + (x / w - 0.5) * 1.9 + layer * 2.7;
      const ridge = fbm(Math.cos(ang) * 2.4 + layer * 9, Math.sin(ang) * 2.4, map.seed + layer * 31, 3);
      const y = horizonY - ridge * h * (layer ? 0.085 : 0.16) + layer * h * 0.012;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w + 10, horizonY + 2);
    ctx.closePath();
    const base = mixColor(palette.haze, palette.mid, layer ? 0.25 : 0.55);
    ctx.fillStyle = rgb(base.map((v) => Math.round(v * (1 - weather.dark * 0.4))), layer ? 0.55 : 0.8);
    ctx.fill();
  }

  // sea to the horizon: fills everything below the skyline so the terrain
  // mesh edge never shows raw sky beneath it
  const seaGrad = ctx.createLinearGradient(0, horizonY, 0, h);
  seaGrad.addColorStop(0, rgb(mixColor(palette.haze, palette.water, 0.45).map((v) => Math.round(v * dim))));
  seaGrad.addColorStop(0.35, rgb(palette.water.map((v) => Math.round(v * (0.55 + palette.ambient * 0.6) * dim))));
  seaGrad.addColorStop(1, rgb(palette.water.map((v) => Math.round(v * 0.62 * dim))));
  ctx.fillStyle = seaGrad;
  ctx.fillRect(0, Math.max(0, horizonY), w, h - Math.max(0, horizonY));
}

function drawTerrain(ctx, view, proj) {
  const { cam, map, landmarks, palette, weather, time, quality } = view;
  const N = quality === 'high' ? 68 : quality === 'low' ? 40 : 54;
  const cell = quality === 'low' ? 150 : quality === 'high' ? 96 : 112;
  const ox = Math.floor(cam.x / cell) * cell - (N / 2) * cell;
  const oz = Math.floor(cam.z / cell) * cell - (N / 2) * cell;
  const heights = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      heights[j * (N + 1) + i] = groundHeight(map, landmarks, ox + i * cell, oz + j * cell);
    }
  }
  const sunX = Math.sin(palette.sunAzim), sunZ = -Math.cos(palette.sunAzim);
  const quads = [];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x0 = ox + i * cell, z0 = oz + j * cell;
      const h00 = heights[j * (N + 1) + i], h10 = heights[j * (N + 1) + i + 1];
      const h01 = heights[(j + 1) * (N + 1) + i], h11 = heights[(j + 1) * (N + 1) + i + 1];
      const cx = x0 + cell / 2, cz = z0 + cell / 2;
      const depth = proj.depthOf(cx, (h00 + h11) / 2, cz);
      if (depth < -cell) continue;
      quads.push({ x0, z0, h00, h10, h01, h11, cx, cz, depth });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  const hazeDim = palette.haze.map((v) => Math.round(v * (1 - weather.dark * 0.38)));

  for (const q of quads) {
    const p00 = proj.point(q.x0, Math.max(q.h00, map.seaLevel), q.z0);
    const p10 = proj.point(q.x0 + cell, Math.max(q.h10, map.seaLevel), q.z0);
    const p11 = proj.point(q.x0 + cell, Math.max(q.h11, map.seaLevel), q.z0 + cell);
    const p01 = proj.point(q.x0, Math.max(q.h01, map.seaLevel), q.z0 + cell);
    if (!p00 || !p10 || !p11 || !p01) continue;
    if (Math.max(p00.x, p10.x, p11.x, p01.x) < -80 || Math.min(p00.x, p10.x, p11.x, p01.x) > view.w + 80) continue;
    const hAvg = (q.h00 + q.h10 + q.h01 + q.h11) / 4;
    const slope = Math.max(Math.abs(q.h10 - q.h00), Math.abs(q.h01 - q.h00)) / cell;
    let color;
    if (hAvg < map.seaLevel + 1.2) {
      // water: depth tint + sun glint sparkle
      const deep = clamp((map.seaLevel - hAvg) / 42, 0, 1);
      color = mixColor(map.biome.shallow, palette.water, 0.55 + deep * 0.45);
      const sparkle = hash2(Math.floor(q.cx / cell), Math.floor(q.cz / cell), map.seed + Math.floor(time * 2.2));
      if (sparkle > 0.86 && palette.ambient > 0.4) color = mixColor(color, palette.glint, 0.5);
      // the sun's glitter path: water aligned with the sun azimuth
      // catches the light in a bright road toward the horizon
      const azToQuad = Math.atan2(q.cx - cam.x, -(q.cz - cam.z));
      let azDiff = Math.abs(azToQuad - palette.sunAzim) % TAU;
      if (azDiff > Math.PI) azDiff = TAU - azDiff;
      if (azDiff < 0.34 && palette.ambient > 0.35 && sparkle > 0.55) {
        color = mixColor(color, palette.glint, (0.34 - azDiff) * 1.5 * (sparkle - 0.4));
      }
      if (map.id === 'frostmere') color = mixColor(color, [205, 224, 238], 0.55); // lake ice sheen
    } else {
      color = terrainColor(map, q.cx, q.cz, hAvg, slope) || map.biome.sand;
      const gradX = (q.h10 - q.h00) / cell, gradZ = (q.h01 - q.h00) / cell;
      const shade = clamp(palette.ambient + (gradX * sunX + gradZ * sunZ) * -0.48, 0.3, 1.18);
      color = color.map((v) => clamp(v * shade * (1 - weather.dark * 0.42), 0, 255));
      // surf foam breathing on the shoreline
      if (hAvg < map.seaLevel + 4.5 && map.kind !== 'canyon') {
        const foam = 0.30 + 0.22 * Math.sin(time * 1.7 + q.cx * 0.008 + q.cz * 0.006);
        color = mixColor(color, [250, 248, 240], clamp(foam, 0, 0.55));
      }
    }
    color = mixColor(color, hazeDim, fogFactor(Math.max(0, q.depth), weather));
    ctx.fillStyle = rgb(color);
    ctx.beginPath();
    ctx.moveTo(p00.x, p00.y); ctx.lineTo(p10.x, p10.y);
    ctx.lineTo(p11.x, p11.y); ctx.lineTo(p01.x, p01.y);
    ctx.closePath(); ctx.fill();
  }
}

function drawRunways(ctx, view, proj) {
  const { landmarks, palette, time } = view;
  const strips = [...landmarks.runways]
    .map((r) => ({ r, depth: proj.depthOf(r.x, r.y, r.z) }))
    .filter((s) => s.depth > 0 && s.depth < 8000)
    .sort((a, b) => b.depth - a.depth);
  for (const { r } of strips) {
    const fx = Math.sin(r.heading), fz = -Math.cos(r.heading);
    const rx = Math.cos(r.heading), rz = Math.sin(r.heading);
    const corner = (along, across, lift = 0.6) => proj.point(
      r.x + fx * along + rx * across, r.y + lift, r.z + fz * along + rz * across);
    const c = [corner(-r.len / 2, -r.wid / 2), corner(r.len / 2, -r.wid / 2),
      corner(r.len / 2, r.wid / 2), corner(-r.len / 2, r.wid / 2)];
    if (c.some((p) => !p)) continue;
    const fog = fogFactor(proj.depthOf(r.x, r.y, r.z), view.weather);
    const asphalt = mixColor([52, 54, 62], palette.haze, fog);
    ctx.fillStyle = rgb(asphalt);
    ctx.beginPath();
    c.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath(); ctx.fill();
    // threshold bars + centreline dashes
    ctx.fillStyle = rgb(mixColor([240, 238, 228], palette.haze, fog));
    for (const end of [-1, 1]) {
      for (let i = -2; i <= 2; i++) {
        const a = corner(end * (r.len / 2 - 16), i * r.wid * 0.17, 0.8);
        const b = corner(end * (r.len / 2 - 44), i * r.wid * 0.17, 0.8);
        if (a && b) {
          ctx.lineWidth = Math.max(1, a.scale * 3.4);
          ctx.strokeStyle = ctx.fillStyle;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }
    for (let d = -r.len / 2 + 80; d < r.len / 2 - 60; d += 64) {
      const a = corner(d, 0, 0.8), b = corner(d + 30, 0, 0.8);
      if (a && b) {
        ctx.lineWidth = Math.max(1, a.scale * 2.6);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    // edge lights, lit whenever the light is low
    if (palette.ambient < 0.85) {
      for (let d = -r.len / 2; d <= r.len / 2; d += 65) {
        for (const side of [-1, 1]) {
          const p = corner(d, side * (r.wid / 2 + 4), 1.6);
          if (!p) continue;
          const tw = 0.75 + 0.25 * Math.sin(time * 3 + d * 0.05);
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, Math.max(3, p.scale * 9));
          g.addColorStop(0, `rgba(255,214,130,${0.9 * tw})`);
          g.addColorStop(1, 'rgba(255,180,80,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(3, p.scale * 9), 0, TAU); ctx.fill();
        }
      }
    }
    // approach guidance when this strip is the landing objective: a
    // sequenced "rabbit" of strobes running in to each threshold, and
    // four PAPI boxes beside it that read white/red by glide angle
    if (view.objective && view.objective.type === 'land' && view.objective.ref === r) {
      for (const end of [-1, 1]) {
        for (let i = 1; i <= 7; i++) {
          const along = end * (r.len / 2 + i * 62);
          const p = corner(along, 0, 2.2);
          if (!p) continue;
          const seq = (time * 2.4 + (7 - i) * 0.16) % 1.7;
          const bright = seq < 0.22 ? 1 - seq / 0.22 : 0.14;
          const R = Math.max(3, p.scale * 13);
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
          g.addColorStop(0, `rgba(235,245,255,${0.95 * bright})`);
          g.addColorStop(1, 'rgba(180,215,255,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fill();
        }
        // PAPI: two white two red on a 3-degree glide; more red = low
        const plane = view.plane;
        const distToStrip = Math.hypot(plane.x - r.x, plane.z - r.z);
        const glide = Math.atan2(Math.max(0, plane.y - r.y), Math.max(60, distToStrip));
        const whites = glide > 0.075 ? 4 : glide > 0.058 ? 3 : glide > 0.042 ? 2 : glide > 0.026 ? 1 : 0;
        for (let i = 0; i < 4; i++) {
          const p = corner(end * (r.len / 2 - 90), r.wid / 2 + 16 + i * 13, 3);
          if (!p) continue;
          const R = Math.max(2.6, p.scale * 8.5);
          const col = i < whites ? '255,246,225' : '255,74,56';
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R);
          g.addColorStop(0, `rgba(${col},0.98)`);
          g.addColorStop(1, `rgba(${col},0)`);
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fill();
        }
      }
    }
    // windsock + hangar at the threshold
    const sockBase = corner(-r.len / 2 + 30, r.wid / 2 + 26, 0);
    const sockTop = corner(-r.len / 2 + 30, r.wid / 2 + 26, 15);
    if (sockBase && sockTop) {
      ctx.strokeStyle = 'rgba(230,230,235,0.9)';
      ctx.lineWidth = Math.max(1, sockBase.scale * 0.8);
      ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
      const sway = Math.sin(time * 2.4 + r.x) * 0.3;
      ctx.fillStyle = '#e4572e';
      ctx.beginPath();
      ctx.moveTo(sockTop.x, sockTop.y);
      ctx.lineTo(sockTop.x + sockTop.scale * (11 + view.weather.wind * 0.5), sockTop.y + sockTop.scale * (2 + sway * 4));
      ctx.lineTo(sockTop.x, sockTop.y + sockTop.scale * 3.4);
      ctx.closePath(); ctx.fill();
    }
    drawBox(ctx, proj,
      r.x + rx * (r.wid / 2 + 85) - fx * r.len * 0.28, r.y, r.z + rz * (r.wid / 2 + 85) - fz * r.len * 0.28,
      64, 22, 44, r.heading, [122, 84, 62], [86, 58, 44], view);
  }
}

// Axis-aligned box rotated by heading; faces painter-sorted.
export function drawBox(ctx, proj, x, y, z, wdt, hgt, dep, heading, wall, roof, view) {
  const fx = Math.sin(heading), fz = -Math.cos(heading);
  const rx = Math.cos(heading), rz = Math.sin(heading);
  const corner = (a, b, up) => {
    const px = x + fx * a + rx * b, pz = z + fz * a + rz * b;
    return { p: proj.point(px, y + up, pz), depth: proj.depthOf(px, y + up, pz) };
  };
  const A = corner(-dep / 2, -wdt / 2, 0), B = corner(dep / 2, -wdt / 2, 0);
  const C = corner(dep / 2, wdt / 2, 0), D = corner(-dep / 2, wdt / 2, 0);
  const A2 = corner(-dep / 2, -wdt / 2, hgt), B2 = corner(dep / 2, -wdt / 2, hgt);
  const C2 = corner(dep / 2, wdt / 2, hgt), D2 = corner(-dep / 2, wdt / 2, hgt);
  const faces = [
    { pts: [A, B, B2, A2], color: wall, shade: 0.82 },
    { pts: [B, C, C2, B2], color: wall, shade: 1.0 },
    { pts: [C, D, D2, C2], color: wall, shade: 0.68 },
    { pts: [D, A, A2, D2], color: wall, shade: 0.9 },
    { pts: [A2, B2, C2, D2], color: roof, shade: 1.05 },
  ];
  for (const f of faces) f.depth = f.pts.reduce((s, q) => s + q.depth, 0) / 4;
  faces.sort((a, b) => b.depth - a.depth);
  const fog = fogFactor(Math.max(0, proj.depthOf(x, y, z)), view.weather);
  for (const f of faces) {
    if (f.pts.some((q) => !q.p)) continue;
    const lit = f.color.map((v) => clamp(v * f.shade * (0.35 + view.palette.ambient * 0.75), 0, 255));
    ctx.fillStyle = rgb(mixColor(lit, view.palette.haze, fog));
    ctx.beginPath();
    f.pts.forEach((q, i) => (i ? ctx.lineTo(q.p.x, q.p.y) : ctx.moveTo(q.p.x, q.p.y)));
    ctx.closePath(); ctx.fill();
  }
}

function collectTrees(view, objects) {
  const { cam, map, quality } = view;
  const cell = 150;
  const radius = quality === 'high' ? 2500 : quality === 'low' ? 1400 : 2000;
  const i0 = Math.floor((cam.x - radius) / cell), i1 = Math.floor((cam.x + radius) / cell);
  const j0 = Math.floor((cam.z - radius) / cell), j1 = Math.floor((cam.z + radius) / cell);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const hsh = hash2(i, j, map.seed + 555);
      if (hsh > 0.62) continue;
      const x = (i + hash2(i, j, 61)) * cell;
      const z = (j + hash2(i, j, 67)) * cell;
      if (Math.hypot(x - cam.x, z - cam.z) > radius) continue;
      const h = terrainHeight(map, x, z);
      const maxH = map.id === 'saffron' ? 120 : 260;
      if (h < 6 || h > maxH) continue;
      if (fbm(x * 0.0011, z * 0.0011, map.seed + 9, 2) < 0.42) continue; // forest clumps
      objects.push({ kind: 'tree', x, y: h, z, size: 13 + hsh * 17, tone: hsh });
    }
  }
}

function drawTree(ctx, view, proj, o) {
  const base = proj.point(o.x, o.y, o.z);
  const top = proj.point(o.x, o.y + o.size, o.z);
  if (!base || !top) return;
  const fog = fogFactor(Math.max(0, o.depth), view.weather);
  const pine = view.map.id === 'saffron' ? [96, 104, 58] : [38, 92, 58];
  const lit = pine.map((v) => clamp(v * (0.4 + view.palette.ambient * 0.8) * (0.85 + o.tone * 0.4), 0, 255));
  ctx.fillStyle = rgb(mixColor(lit, view.palette.haze, fog));
  const wHalf = Math.max(1.2, o.size * 0.34 * base.scale);
  for (const [fy, fw] of [[0, 1], [0.42, 0.72], [0.74, 0.44]]) {
    const yBase = base.y + (top.y - base.y) * fy;
    const yTop = base.y + (top.y - base.y) * Math.min(1, fy + 0.52);
    ctx.beginPath();
    ctx.moveTo(base.x - wHalf * fw, yBase);
    ctx.lineTo(base.x, yTop);
    ctx.lineTo(base.x + wHalf * fw, yBase);
    ctx.closePath(); ctx.fill();
  }
  if (view.map.id === 'frostmere') {
    ctx.fillStyle = `rgba(248,250,255,${0.75 * (1 - fog)})`;
    ctx.beginPath();
    ctx.moveTo(base.x - wHalf * 0.2, base.y + (top.y - base.y) * 0.86);
    ctx.lineTo(base.x, top.y);
    ctx.lineTo(base.x + wHalf * 0.2, base.y + (top.y - base.y) * 0.86);
    ctx.closePath(); ctx.fill();
  }
}

function drawVillage(ctx, view, proj, v) {
  const depth = proj.depthOf(v.x, v.y, v.z);
  if (depth > 5200) return;
  for (let i = 0; i < v.houses; i++) {
    const a = hash2(i, 3, v.seed) * TAU;
    const d = 26 + hash2(i, 5, v.seed) * 150;
    const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d;
    const y = Math.max(groundHeight(view.map, view.landmarks, x, z), view.map.seaLevel + 2);
    const wdt = 17 + hash2(i, 7, v.seed) * 13;
    const hgt = 11 + hash2(i, 11, v.seed) * 9;
    const wallTones = [[238, 226, 205], [226, 199, 168], [205, 180, 158], [240, 214, 190]];
    const roofTones = [[168, 74, 52], [128, 84, 66], [92, 102, 120], [150, 62, 58]];
    drawBox(ctx, proj, x, y, z, wdt, hgt, wdt * 0.85, hash2(i, 13, v.seed) * Math.PI,
      wallTones[i % 4], roofTones[i % 4], view);
    // lit windows when the light is low
    if (view.palette.ambient < 0.85 && depth < 2600) {
      const p = proj.point(x, y + hgt * 0.55, z);
      if (p) {
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, Math.max(4, p.scale * 11));
        g.addColorStop(0, 'rgba(255,205,120,0.85)');
        g.addColorStop(1, 'rgba(255,180,80,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(4, p.scale * 11), 0, TAU); ctx.fill();
      }
    }
  }
  // chimney smoke drifting off the village, so it reads as lived-in
  if (depth < 3000) {
    for (let i = 0; i < 3; i++) {
      const a = hash2(i, 17, v.seed) * TAU;
      const sx = v.x + Math.cos(a) * 70, sz = v.z + Math.sin(a) * 70;
      for (let puff = 0; puff < 3; puff++) {
        const rise = ((view.time * 0.14 + puff / 3 + hash2(i, 19, v.seed)) % 1);
        const p = proj.point(sx + rise * 26, v.y + 16 + rise * 34, sz);
        if (!p) continue;
        const R = Math.max(3, (5 + rise * 13) * p.scale);
        ctx.fillStyle = `rgba(228,226,232,${(0.30 * (1 - rise)).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.fill();
      }
    }
  }
  // village lantern pole at the green
  const poleBase = proj.point(v.x, v.y, v.z);
  const poleTop = proj.point(v.x, v.y + 17, v.z);
  if (poleBase && poleTop) {
    ctx.strokeStyle = 'rgba(40,34,30,0.9)';
    ctx.lineWidth = Math.max(1, poleBase.scale * 0.7);
    ctx.beginPath(); ctx.moveTo(poleBase.x, poleBase.y); ctx.lineTo(poleTop.x, poleTop.y); ctx.stroke();
    const g = ctx.createRadialGradient(poleTop.x, poleTop.y, 0, poleTop.x, poleTop.y, Math.max(6, poleTop.scale * 20));
    g.addColorStop(0, 'rgba(255,214,140,0.95)');
    g.addColorStop(1, 'rgba(255,170,70,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(poleTop.x, poleTop.y, Math.max(6, poleTop.scale * 20), 0, TAU); ctx.fill();
  }
}

function drawBeacon(ctx, view, proj, b) {
  const { palette, time } = view;
  const depth = proj.depthOf(b.x, b.y, b.z);
  const towerH = 74;
  const base = proj.point(b.x, b.y, b.z);
  const top = proj.point(b.x, b.y + towerH, b.z);
  if (!base || !top) return;
  const fog = fogFactor(Math.max(0, depth), view.weather);
  const wBase = Math.max(1.5, 13 * base.scale);
  const wTop = Math.max(1, 7.5 * top.scale);
  // striped tapered tower: red/white bands, blue/white over Frostmere
  const bands = 5;
  for (let i = 0; i < bands; i++) {
    const t0 = i / bands, t1 = (i + 1) / bands;
    const y0 = lerp(base.y, top.y, t0), y1 = lerp(base.y, top.y, t1);
    const w0 = lerp(wBase, wTop, t0), w1 = lerp(wBase, wTop, t1);
    const stripe = i % 2 === 0
      ? (view.map.id === 'frostmere' ? [62, 96, 168] : [196, 64, 48])
      : [242, 238, 228];
    const lit = stripe.map((v) => clamp(v * (0.38 + palette.ambient * 0.78), 0, 255));
    ctx.fillStyle = rgb(mixColor(lit, palette.haze, fog));
    ctx.beginPath();
    ctx.moveTo(base.x - w0, y0); ctx.lineTo(base.x + w0, y0);
    ctx.lineTo(top.x + w1, y1); ctx.lineTo(top.x - w1, y1);
    ctx.closePath(); ctx.fill();
  }
  // lamp room + cap
  ctx.fillStyle = rgb(mixColor([36, 38, 48], palette.haze, fog));
  ctx.fillRect(top.x - wTop * 1.15, top.y - 9 * top.scale, wTop * 2.3, 9 * top.scale);
  ctx.beginPath();
  ctx.moveTo(top.x - wTop * 1.45, top.y - 9 * top.scale);
  ctx.lineTo(top.x, top.y - 19 * top.scale);
  ctx.lineTo(top.x + wTop * 1.45, top.y - 9 * top.scale);
  ctx.closePath(); ctx.fill();

  // the keeper's cottage at the tower's foot, one window always lit
  drawBox(ctx, proj, b.x + 34, b.y, b.z + 18, 30, 14, 24, b.phase,
    [236, 224, 200], [150, 66, 52], view);
  const win = proj.point(b.x + 34, b.y + 8, b.z + 18);
  if (win && palette.ambient < 0.9) {
    const R = Math.max(4, 15 * win.scale);
    const g = ctx.createRadialGradient(win.x, win.y, 0, win.x, win.y, R);
    g.addColorStop(0, 'rgba(255,210,130,0.9)');
    g.addColorStop(1, 'rgba(255,180,80,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(win.x, win.y, R, 0, TAU); ctx.fill();
  }
  const lampY = top.y - 4.5 * top.scale;
  if (b.lit) {
    // rotating twin beams
    const ang = time * 0.55 + b.phase;
    for (const dir of [0, Math.PI]) {
      const bx = b.x + Math.cos(ang + dir) * 1500;
      const bz = b.z + Math.sin(ang + dir) * 1500;
      const tip = proj.point(bx, b.y + towerH - 30, bz);
      if (tip) {
        const grad = ctx.createLinearGradient(top.x, lampY, tip.x, tip.y);
        const beamCol = view.map.id === 'frostmere' ? '150,200,255' : '255,206,120';
        grad.addColorStop(0, `rgba(${beamCol},0.5)`);
        grad.addColorStop(1, `rgba(${beamCol},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(top.x, lampY - 3 * top.scale);
        ctx.lineTo(tip.x, tip.y - 26 * tip.scale);
        ctx.lineTo(tip.x, tip.y + 26 * tip.scale);
        ctx.lineTo(top.x, lampY + 3 * top.scale);
        ctx.closePath(); ctx.fill();
      }
    }
    const R = Math.max(9, 46 * top.scale);
    const g = ctx.createRadialGradient(top.x, lampY, 0, top.x, lampY, R);
    g.addColorStop(0, 'rgba(255,232,170,0.98)');
    g.addColorStop(0.3, 'rgba(255,190,95,0.55)');
    g.addColorStop(1, 'rgba(255,170,70,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(top.x, lampY, R, 0, TAU); ctx.fill();
  } else {
    // dark lantern: a faint ember so the pilot can find it
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.2 + b.phase);
    const R = Math.max(5, 20 * top.scale);
    const g = ctx.createRadialGradient(top.x, lampY, 0, top.x, lampY, R);
    g.addColorStop(0, `rgba(255,150,80,${0.35 + pulse * 0.3})`);
    g.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(top.x, lampY, R, 0, TAU); ctx.fill();
  }
}

function drawBirds(ctx, view, proj, t) {
  const { time } = view;
  for (let i = 0; i < 7; i++) {
    const a = time * 0.32 + t.phase + i * 0.55;
    const r = t.r * (0.45 + (i % 3) * 0.16);
    const x = t.x + Math.cos(a) * r;
    const z = t.z + Math.sin(a) * r;
    const y = 240 + Math.sin(time * 0.5 + i) * 26 + i * 9;
    const p = proj.point(x, y, z);
    if (!p || p.depth > 3200) continue;
    const flap = Math.sin(time * 9 + i * 1.9) * 0.55;
    const s = Math.max(2.2, 5.2 * p.scale);
    ctx.strokeStyle = `rgba(30,30,42,${clamp(1.15 - p.depth / 3200, 0.15, 0.9)})`;
    ctx.lineWidth = Math.max(1, p.scale * 0.55);
    ctx.beginPath();
    ctx.moveTo(p.x - s, p.y - flap * s * 0.6);
    ctx.quadraticCurveTo(p.x - s * 0.4, p.y + s * 0.22, p.x, p.y);
    ctx.quadraticCurveTo(p.x + s * 0.4, p.y + s * 0.22, p.x + s, p.y - flap * s * 0.6);
    ctx.stroke();
  }
}

function drawCrate(ctx, view, proj, c) {
  const p = proj.point(c.x, c.y, c.z);
  if (!p) return;
  const s = Math.max(1.6, 2.6 * p.scale);
  if (!c.landed && c.chute > 0.25) {
    // parachute canopy + lines
    ctx.fillStyle = '#e8b34b';
    ctx.beginPath();
    ctx.arc(p.x, p.y - s * 3.4, s * 2.5, Math.PI, 0);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(240,235,220,0.85)';
    ctx.lineWidth = 1;
    for (const fx of [-2.3, 0, 2.3]) {
      ctx.beginPath();
      ctx.moveTo(p.x + fx * s, p.y - s * 3.4);
      ctx.lineTo(p.x, p.y - s * 0.6);
      ctx.stroke();
    }
  }
  ctx.fillStyle = '#8a6238';
  ctx.fillRect(p.x - s, p.y - s, s * 2, s * 2);
  ctx.strokeStyle = '#5d3f22';
  ctx.lineWidth = Math.max(1, s * 0.22);
  ctx.strokeRect(p.x - s, p.y - s, s * 2, s * 2);
  ctx.beginPath();
  ctx.moveTo(p.x - s, p.y - s); ctx.lineTo(p.x + s, p.y + s);
  ctx.moveTo(p.x + s, p.y - s); ctx.lineTo(p.x - s, p.y + s);
  ctx.stroke();
  // red-cross medkit mark
  ctx.fillStyle = '#f4ead2';
  ctx.fillRect(p.x - s * 0.42, p.y - s * 0.42, s * 0.84, s * 0.84);
  ctx.fillStyle = '#c9403a';
  ctx.fillRect(p.x - s * 0.13, p.y - s * 0.36, s * 0.26, s * 0.72);
  ctx.fillRect(p.x - s * 0.36, p.y - s * 0.13, s * 0.72, s * 0.26);
}

function drawTraffic(ctx, view, proj, ai) {
  const p = proj.point(ai.x, ai.y, ai.z);
  if (!p || p.depth > 6000) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  const span = clamp(11 * p.scale, 4, 190);
  drawPlaneChase(ctx, ai.def, span, ai.roll, 0, view.time * 30, { time: view.time, gearDown: false });
  ctx.restore();
}

function drawCloud(ctx, view, proj, o) {
  const { palette, weather } = view;
  const p = proj.point(o.x, o.y, o.z);
  if (!p) return;
  const cover = weather.cloud;
  const alpha = clamp(cover * 0.95 - 0.16, 0, 0.82) * clamp(1.3 - o.depth / 9000, 0, 1);
  if (alpha <= 0.02) return;
  const R = o.cloud.r * p.scale;
  if (R < 6) return;
  const top = mixColor([255, 252, 248], palette.horizon, palette.ambient < 0.7 ? 0.45 : 0.12)
    .map((v) => Math.round(v * (0.30 + palette.ambient * 0.75)));
  const base = mixColor(palette.mid, [70, 74, 96], weather.dark + (palette.ambient < 0.6 ? 0.35 : 0.05));
  for (let i = 0; i < o.cloud.puffs; i++) {
    const fx = (hash2(i, 3, o.cloud.seed) - 0.5) * 1.5;
    const fy = (hash2(i, 5, o.cloud.seed) - 0.5) * 0.34;
    const pr = R * (0.34 + hash2(i, 7, o.cloud.seed) * 0.4);
    const cx = p.x + fx * R, cy = p.y + fy * R;
    const g = ctx.createRadialGradient(cx, cy - pr * 0.35, pr * 0.1, cx, cy, pr);
    g.addColorStop(0, rgb(top.map((v) => v * o.cloud.shade), alpha));
    g.addColorStop(0.72, rgb(mixColor(top, base, 0.55), alpha * 0.85));
    g.addColorStop(1, rgb(base, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, pr * 1.25, pr * 0.62, 0, 0, TAU);
    ctx.fill();
  }
}

function drawObjective(ctx, view, proj, obj) {
  const { time } = view;
  if (obj.type === 'ring' || obj.type === 'beacon') {
    const p = proj.point(obj.x, obj.y, obj.z);
    if (!p) return;
    const R = Math.max(14, obj.r * 0.82 * p.scale);
    const pulse = 1 + Math.sin(time * 3.2) * 0.045;
    // glow halo
    const g = ctx.createRadialGradient(p.x, p.y, R * 0.55, p.x, p.y, R * 1.5);
    g.addColorStop(0, 'rgba(255,196,92,0)');
    g.addColorStop(0.62, 'rgba(255,196,92,0.34)');
    g.addColorStop(1, 'rgba(255,170,70,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p.x, p.y, R * 1.5, 0, TAU); ctx.fill();
    // the ring itself: bright rim, darker core line, rotating chevrons
    ctx.lineWidth = Math.max(3, R * 0.085);
    ctx.strokeStyle = '#ffd97a';
    ctx.beginPath(); ctx.arc(p.x, p.y, R * pulse, 0, TAU); ctx.stroke();
    ctx.lineWidth = Math.max(1.5, R * 0.035);
    ctx.strokeStyle = '#fff6dd';
    ctx.beginPath(); ctx.arc(p.x, p.y, R * pulse, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#ffb84d';
    for (let i = 0; i < 8; i++) {
      const a = time * 0.9 + (i / 8) * TAU;
      const cx = p.x + Math.cos(a) * R * 1.14 * pulse;
      const cy = p.y + Math.sin(a) * R * 1.14 * pulse;
      const s = Math.max(3, R * 0.09);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(a + Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(s * 0.72, s * 0.7); ctx.lineTo(-s * 0.72, s * 0.7);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // light pillar so the ring reads from far away
    const topP = proj.point(obj.x, obj.y + 420, obj.z);
    const botP = proj.point(obj.x, Math.max(0, obj.y - 420), obj.z);
    if (topP && botP) {
      const grad = ctx.createLinearGradient(0, topP.y, 0, botP.y);
      grad.addColorStop(0, 'rgba(255,205,120,0)');
      grad.addColorStop(0.5, 'rgba(255,205,120,0.20)');
      grad.addColorStop(1, 'rgba(255,205,120,0)');
      ctx.fillStyle = grad;
      const wdt = Math.max(3, R * 0.16);
      ctx.fillRect(p.x - wdt / 2, topP.y, wdt, botP.y - topP.y);
    }
  } else if (obj.type === 'drop' || obj.type === 'land') {
    // ground target: painted circle + smoke flare
    const p = proj.point(obj.x, obj.y + 2, obj.z);
    if (!p) return;
    const R = Math.max(10, obj.r * p.scale);
    ctx.strokeStyle = obj.type === 'drop' ? '#ffd97a' : '#9fe8ff';
    ctx.lineWidth = Math.max(2.5, R * 0.05);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, R, R * 0.34, 0, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, R * 0.45, R * 0.16, 0, 0, TAU);
    ctx.stroke();
    const flareTop = proj.point(obj.x, obj.y + 130, obj.z);
    if (flareTop) {
      const grad = ctx.createLinearGradient(0, flareTop.y, 0, p.y);
      grad.addColorStop(0, 'rgba(255,120,80,0)');
      grad.addColorStop(1, 'rgba(255,120,80,0.4)');
      ctx.fillStyle = grad;
      ctx.fillRect(p.x - Math.max(2, R * 0.05), flareTop.y, Math.max(4, R * 0.1), p.y - flareTop.y);
    }
  } else if (obj.type === 'escort') {
    // the lost post plane herself, distress flare popping, with a
    // dashed companionship ring showing how close is close enough
    const p = proj.point(obj.x, obj.y, obj.z);
    if (!p) return;
    const R = Math.max(20, obj.r * 0.5 * p.scale);
    ctx.strokeStyle = 'rgba(160,235,255,0.75)';
    ctx.lineWidth = Math.max(2, R * 0.035);
    ctx.setLineDash([R * 0.16, R * 0.11]);
    ctx.lineDashOffset = -time * R * 0.35;
    ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    const flare = 0.55 + 0.45 * Math.sin(time * 5.2);
    const fg = ctx.createRadialGradient(p.x, p.y - R * 0.5, 0, p.x, p.y - R * 0.5, R * 0.55);
    fg.addColorStop(0, `rgba(255,110,80,${0.85 * flare})`);
    fg.addColorStop(1, 'rgba(255,90,60,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.arc(p.x, p.y - R * 0.5, R * 0.55, 0, TAU); ctx.fill();
    ctx.save();
    ctx.translate(p.x, p.y);
    drawPlaneChase(ctx, view.escortDef, clamp(11.5 * p.scale, 12, 260),
      0.38, 0, time * 30, { time, gearDown: false });
    ctx.restore();
  } else if (obj.type === 'photo') {
    const p = proj.point(obj.x, obj.y, obj.z);
    if (!p) return;
    const R = Math.max(26, obj.r * 0.5 * p.scale);
    ctx.strokeStyle = 'rgba(190,240,255,0.95)';
    ctx.lineWidth = 3;
    const corner = R * 0.34;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(p.x + sx * R - sx * corner, p.y + sy * R * 0.72);
      ctx.lineTo(p.x + sx * R, p.y + sy * R * 0.72);
      ctx.lineTo(p.x + sx * R, p.y + sy * R * 0.72 - sy * corner * 0.72);
      ctx.stroke();
    }
  }
}

function drawRain(ctx, view) {
  const { w, h, weather, time, plane } = view;
  const n = Math.floor(weather.rain * 260);
  ctx.strokeStyle = 'rgba(200,220,245,0.4)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  const slant = clamp(plane.speed * 0.16, 4, 15);
  for (let i = 0; i < n; i++) {
    const seedX = hash2(i, 31, 77) * w;
    const speed = 620 + hash2(i, 37, 77) * 420;
    const y = ((hash2(i, 41, 77) * h + time * speed) % (h + 40)) - 20;
    const x = (seedX + time * slant * 6) % (w + 40) - 20;
    ctx.moveTo(x, y);
    ctx.lineTo(x - slant, y + 17);
  }
  ctx.stroke();
}
