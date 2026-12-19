// Lantern Line — the world: three archipelagos, their terrain, sky palettes,
// runways, sky-lighthouses, villages, thermals and weather.
//
// Everything is procedural and deterministic: a seeded value-noise height
// field per map, so every pilot flies the same islands and the minimap,
// the collision check and the renderer all read one height function.

export function makeRng(seed) {
  let s = seed >>> 0;
  return function rng() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function hash2(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) { return t * t * (3 - 2 * t); }

export function valueNoise(x, z, seed) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed);
  const c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
  const u = smooth(xf), v = smooth(zf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x, z, seed, octaves) {
  let sum = 0, amp = 0.55, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, z * freq, seed + i * 101);
    norm += amp;
    amp *= 0.52;
    freq *= 2.13;
  }
  return sum / norm; // 0..1
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const TAU = Math.PI * 2;

export function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

export function mixColor(c1, c2, t) {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}

export const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// ---------------------------------------------------------------- palettes
// One palette per time of day. The renderer fogs terrain toward `haze`, the
// sky gradient runs zenith -> mid -> horizon, and `sun` tints the light.
export const TIMES = {
  dawn: {
    label: 'Dawn', zenith: [58, 74, 128], mid: [168, 132, 150], horizon: [255, 183, 120],
    haze: [232, 178, 146], sun: [255, 205, 150], sunElev: 0.10, sunAzim: 1.35,
    ambient: 0.62, stars: 0.15, water: [64, 96, 128], glint: [255, 190, 130],
  },
  noon: {
    label: 'Midday', zenith: [52, 116, 196], mid: [120, 178, 230], horizon: [205, 232, 244],
    haze: [196, 224, 238], sun: [255, 250, 230], sunElev: 0.95, sunAzim: 2.6,
    ambient: 1.0, stars: 0, water: [38, 110, 160], glint: [255, 255, 240],
  },
  dusk: {
    label: 'Dusk', zenith: [38, 42, 92], mid: [150, 82, 116], horizon: [255, 138, 76],
    haze: [210, 148, 126], sun: [255, 150, 80], sunElev: 0.045, sunAzim: -1.25,
    ambient: 0.68, stars: 0.35, water: [40, 66, 112], glint: [255, 150, 84],
  },
  night: {
    label: 'Night', zenith: [8, 12, 34], mid: [22, 30, 62], horizon: [52, 62, 98],
    haze: [40, 50, 80], sun: [210, 224, 255], sunElev: 0.55, sunAzim: 0.7,
    ambient: 0.30, stars: 1, water: [16, 28, 54], glint: [190, 210, 255],
  },
};

export const WEATHERS = {
  clear: { label: 'Clear', wind: 2, gust: 0.6, rain: 0, cloud: 0.35, fog: 1.0, dark: 0 },
  breeze: { label: 'Sea breeze', wind: 7, gust: 2.4, rain: 0, cloud: 0.5, fog: 0.95, dark: 0.05 },
  overcast: { label: 'Overcast', wind: 6, gust: 2, rain: 0, cloud: 0.9, fog: 0.8, dark: 0.28 },
  rain: { label: 'Rain squall', wind: 11, gust: 4.5, rain: 0.7, cloud: 1, fog: 0.62, dark: 0.42 },
  storm: { label: 'Storm', wind: 17, gust: 8, rain: 1, cloud: 1, fog: 0.5, dark: 0.55 },
};

// ------------------------------------------------------------------- maps
// Terrain kinds share one height function with different shaping:
//  isles  — gaussian island chain over open sea (Ember Archipelago)
//  canyon — a carved river gorge through red mesas (Saffron Canyon)
//  peaks  — ridged alpine massif around a frozen lake (Frostmere Peaks)
export const MAPS = [
  {
    id: 'ember', name: 'Ember Archipelago', kind: 'isles', seed: 1907,
    blurb: 'Nine lantern islands in a copper sea. The home route.',
    seaLevel: 0, home: { x: -2600, z: 2400, heading: 0.5 },
    biome: {
      deep: [30, 62, 104], shallow: [64, 138, 158], sand: [238, 205, 150],
      grass: [96, 158, 92], forest: [52, 112, 70], rock: [128, 116, 104], snow: [245, 246, 250],
    },
    islands: [
      [-2600, 2400, 1500, 150], [-900, 900, 1100, 210], [900, 1500, 1300, 260],
      [2600, 300, 1000, 190], [-1900, -900, 1200, 300], [100, -600, 900, 170],
      [1900, -1500, 1400, 340], [-600, -2600, 1100, 240], [1500, -3200, 900, 200],
      [3400, -2600, 800, 160], [-3600, -2200, 850, 180], [3600, 1900, 900, 150],
    ],
  },
  {
    id: 'saffron', name: 'Saffron Canyon', kind: 'canyon', seed: 4711,
    blurb: 'A green river threading red mesas. Thermals off every wall.',
    seaLevel: -32, home: { x: -3000, z: 2800, heading: 0.9 },
    biome: {
      deep: [36, 104, 108], shallow: [78, 150, 134], sand: [224, 180, 118],
      grass: [170, 126, 78], forest: [138, 94, 60], rock: [166, 90, 62], snow: [250, 226, 196],
    },
    islands: [],
  },
  {
    id: 'frostmere', name: 'Frostmere Peaks', kind: 'peaks', seed: 7331,
    blurb: 'Snowfields, a frozen lake, and beacons that burn blue.',
    seaLevel: 0, home: { x: -2800, z: 2600, heading: 0.65 },
    biome: {
      deep: [36, 66, 104], shallow: [120, 170, 200], sand: [214, 222, 232],
      grass: [104, 140, 118], forest: [58, 96, 84], rock: [110, 116, 130], snow: [248, 250, 255],
    },
    islands: [
      [-2800, 2600, 1600, 220], [2400, 2400, 1800, 420], [-2400, -2400, 1900, 520],
      [2600, -2200, 1700, 460], [0, -3400, 1500, 380],
    ],
  },
];

export const WORLD_R = 5600; // soft edge of the charted world, metres

export function terrainHeight(map, x, z) {
  const s = map.seed;
  if (map.kind === 'isles') {
    let h = -26 + fbm(x * 0.00035, z * 0.00035, s, 3) * 14;
    for (const [ix, iz, r, peak] of map.islands) {
      const dx = x - ix, dz = z - iz;
      const d2 = (dx * dx + dz * dz) / (r * r);
      if (d2 < 4) {
        const dome = Math.exp(-d2 * 1.55);
        const rough = 0.72 + fbm(x * 0.0016, z * 0.0016, s + 7, 4) * 0.62;
        h = Math.max(h, -18 + dome * peak * rough);
      }
    }
    return h;
  }
  if (map.kind === 'canyon') {
    // Mesa plateau with a meandering carved gorge; the river sits at -34.
    const plateau = 150 + fbm(x * 0.00045, z * 0.00045, s, 4) * 190;
    const riverX = Math.sin(z * 0.00042) * 1500 + Math.sin(z * 0.0011 + 1.7) * 420;
    const dist = Math.abs(x - riverX);
    const gorge = smooth(clamp(dist / 640, 0, 1));
    const bench = Math.floor(plateau / 46) * 46 + (plateau % 46) * 0.35; // strata steps
    let h = lerp(-34, bench, Math.pow(gorge, 1.35));
    h += fbm(x * 0.004, z * 0.004, s + 3, 3) * 16 * gorge;
    const edge = clamp((Math.hypot(x, z) - 4300) / 1400, 0, 1);
    return lerp(h, 330, edge * 0.8);
  }
  // peaks: ridged noise, lake basin in the middle
  const ridge = 1 - Math.abs(fbm(x * 0.0005, z * 0.0005, s, 5) * 2 - 1);
  let h = Math.pow(ridge, 2.1) * 640 - 60;
  for (const [ix, iz, r, peak] of map.islands) {
    const dx = x - ix, dz = z - iz;
    const d2 = (dx * dx + dz * dz) / (r * r);
    if (d2 < 3) h = Math.max(h, -14 + Math.exp(-d2 * 1.3) * peak);
  }
  const lake = clamp((Math.hypot(x - 200, z - 100) - 900) / 900, 0, 1);
  h = lerp(-6, h, smooth(lake));
  return h;
}

export function terrainColor(map, x, z, h, slope) {
  const b = map.biome;
  if (h < map.seaLevel + 1.5) return null; // water, handled by the renderer
  const jitter = (hash2(Math.floor(x / 90), Math.floor(z / 90), map.seed) - 0.5) * 2.5;
  let c;
  if (h < 3.5) c = b.sand;
  else if (h < 95) c = mixColor(b.grass, b.forest, clamp((h - 3.5) / 91, 0, 1));
  else if (h < 240) c = mixColor(b.forest, b.rock, clamp((h - 95) / 145, 0, 1));
  else c = mixColor(b.rock, b.snow, clamp((h - 240) / 190, 0, 1));
  if (slope > 0.55) c = mixColor(c, b.rock, clamp((slope - 0.55) * 1.4, 0, 0.85));
  if (map.kind === 'canyon' && h > 60) {
    // painted strata bands on the mesa walls
    const band = Math.floor(h / 34) % 3;
    const tints = [[186, 104, 70], [214, 138, 88], [160, 84, 62]];
    c = mixColor(c, tints[band], 0.55);
  }
  return [clamp(c[0] + jitter, 0, 255), clamp(c[1] + jitter, 0, 255), clamp(c[2] + jitter, 0, 255)];
}

// ------------------------------------------------------------- landmarks
// Runways are flattened pads with a heading; beacons are the sky-lighthouses
// the keeper relights; villages cluster houses near the strips.
function flatSpot(map, x, z) {
  return Math.max(terrainHeight(map, x, z), map.seaLevel + 4);
}

export function buildLandmarks(map) {
  const rng = makeRng(map.seed * 31 + 5);
  const runways = [];
  const beacons = [];
  const villages = [];
  const thermals = [];

  const strip = (name, x, z, heading, len = 520) => {
    const y = flatSpot(map, x, z);
    runways.push({ name, x, z, y, heading, len, wid: 46 });
    villages.push({ x: x + Math.cos(heading) * 190, z: z - Math.sin(heading) * 190, y, houses: 9 + Math.floor(rng() * 7), seed: Math.floor(rng() * 1e9) });
  };
  const beacon = (name, x, z) => {
    const y = Math.max(terrainHeight(map, x, z), map.seaLevel + 6);
    beacons.push({ name, x, z, y, lit: false, phase: rng() * TAU });
  };

  if (map.id === 'ember') {
    strip('Lantern Field', -2600, 2400, 0.5);
    strip('Gullwing Strip', 900, 1500, -0.4);
    strip('Copper Bay', 1900, -1500, 1.1);
    strip('Far Lantern', -600, -2600, 0.15);
    beacon('Ember Light', -900, 900); beacon('Tidewatch', 2600, 300);
    beacon('Widow\'s Lamp', -1900, -900); beacon('Salt Lantern', 100, -600);
    beacon('Storm Lantern', 1500, -3200); beacon('East Ember', 3400, -2600);
    beacon('West Ember', -3600, -2200); beacon('Harbour Light', 3600, 1900);
  } else if (map.id === 'saffron') {
    strip('Saffron Field', -3000, 2800, 0.9);
    strip('Riverbend', -350, 300, 0.25);
    strip('Mesa Top', 2100, -1900, -0.7);
    strip('Coyote Flats', -1900, -2700, 1.35);
    beacon('Ochre Light', -1400, 1500); beacon('Vulture Lamp', 1300, 2100);
    beacon('Gorge Lantern', 500, -500); beacon('Dust Lantern', -2600, -1100);
    beacon('Far Mesa Light', 2900, -3000); beacon('North Saffron', 300, 3400);
    beacon('Redwall Lamp', -3300, 300); beacon('Sunset Lantern', 2400, 600);
  } else {
    strip('Frostmere Field', -2800, 2600, 0.65);
    strip('Lake Ice Strip', 200, 100, 0.05, 700);
    strip('Bluehour Strip', 2600, -2200, -0.9);
    strip('Pinefall', -2400, -2400, 1.2);
    beacon('Blue Lantern', 2400, 2400); beacon('Aurora Lamp', -600, -1400);
    beacon('Glacier Light', 900, -3000); beacon('Pine Lantern', -3300, -400);
    beacon('Summit Lamp', 0, -3400); beacon('East Frost', 3600, 300);
    beacon('West Frost', -3800, 1500); beacon('Moon Lantern', 1500, 3300);
  }

  for (let i = 0; i < 7; i++) {
    const x = (rng() - 0.5) * 7200, z = (rng() - 0.5) * 7200;
    thermals.push({ x, z, r: 260 + rng() * 220, lift: 3.2 + rng() * 3.4, phase: rng() * TAU });
  }
  return { runways, beacons, villages, thermals };
}

// Height of the ground a plane can touch: terrain, flattened near runways.
export function groundHeight(map, landmarks, x, z) {
  let h = terrainHeight(map, x, z);
  for (const r of landmarks.runways) {
    const dx = x - r.x, dz = z - r.z;
    const along = dx * Math.sin(r.heading) - dz * Math.cos(r.heading);
    const across = dx * Math.cos(r.heading) + dz * Math.sin(r.heading);
    const da = Math.max(0, Math.abs(along) - r.len / 2);
    const dc = Math.max(0, Math.abs(across) - r.wid * 2.4);
    const d = Math.hypot(da, dc);
    if (d < 260) h = lerp(r.y, h, smooth(clamp(d / 260, 0, 1)));
  }
  return h;
}

export function onRunway(landmarks, x, z) {
  for (const r of landmarks.runways) {
    const dx = x - r.x, dz = z - r.z;
    const along = dx * Math.sin(r.heading) - dz * Math.cos(r.heading);
    const across = dx * Math.cos(r.heading) + dz * Math.sin(r.heading);
    if (Math.abs(along) < r.len / 2 && Math.abs(across) < r.wid / 2) return r;
  }
  return null;
}
