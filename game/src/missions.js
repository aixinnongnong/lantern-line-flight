// Lantern Line — the sortie board: twelve missions across three
// archipelagos, built from six objective kinds (relight a sky-lighthouse,
// thread a ring, drop a crate, photograph a landmark, shepherd a lost
// post plane home by lantern-light, land the strip).
//
// Objectives name landmarks rather than raw coordinates wherever they can,
// so a beacon objective always sits on its lighthouse and a landing always
// ends on a real runway. buildObjectives resolves them against the map's
// landmarks at sortie start.

const beacon = (name) => ({ type: 'beacon', name });
const ring = (x, z, alt, r = 95) => ({ type: 'ring', x, z, alt, r });
const drop = (near, label) => ({ type: 'drop', near, label });
const photo = (x, z, alt, label) => ({ type: 'photo', x, z, alt, label });
const land = (name) => ({ type: 'land', name });
const escort = (near) => ({ type: 'escort', near });

export const MISSIONS = [
  // ---------------------------------------------------------- Ember Isles
  {
    id: 'first-light', map: 'ember', name: 'First Light', time: 'dusk', weather: 'clear',
    plane: 'moth', start: 'runway', par: 300,
    brief: 'Dusk is coming down on the Ember Isles. Take off from Lantern Field, ' +
      'relight Ember Light, thread the harbour ring and put her down at Gullwing before dark.',
    objectives: [beacon('Ember Light'), ring(150, 1150, 300), land('Gullwing Strip')],
  },
  {
    id: 'medicine-run', map: 'ember', name: 'The Medicine Run', time: 'dawn', weather: 'breeze',
    plane: 'gull', start: 'air', par: 420,
    brief: 'Fever on two islands and the boats are becalmed. Drop a medicine crate on ' +
      'each village green — low and slow wins — then bring the Gull home.',
    objectives: [drop('Gullwing Strip', 'Gullwing village'), drop('Copper Bay', 'Copper Bay village'), land('Lantern Field')],
  },
  {
    id: 'storm-lanterns', map: 'ember', name: 'Storm Lanterns', time: 'dusk', weather: 'storm',
    plane: 'dart', start: 'air', par: 480,
    brief: 'A storm is walking the archipelago and three lanterns have gone dark. ' +
      'Relight them in the teeth of it and land at Far Lantern, whatever the wind says.',
    objectives: [beacon('Widow\'s Lamp'), beacon('Salt Lantern'), beacon('Storm Lantern'), land('Far Lantern')],
  },
  {
    id: 'night-mail', map: 'ember', name: 'Night Mail', time: 'night', weather: 'clear',
    plane: 'owl', start: 'air', par: 660,
    brief: 'The long night circuit: East Ember and Harbour Light, then a lost ' +
      'post plane circling in the dark — shepherd her by your lantern until she ' +
      'finds the route — West Ember, and home. Mind your fuel; the sea is wide.',
    objectives: [beacon('East Ember'), beacon('Harbour Light'), escort('Harbour Light'), beacon('West Ember'), land('Lantern Field')],
  },
  // -------------------------------------------------------- Saffron Canyon
  {
    id: 'canyon-school', map: 'saffron', name: 'Canyon School', time: 'noon', weather: 'clear',
    plane: 'moth', start: 'air', par: 360,
    brief: 'Learn the gorge the keeper\'s way: three rings down the river bends, ' +
      'walls close on both sides, then land at Riverbend.',
    objectives: [ring(820, 1850, 185), ring(680, 620, 165), ring(-120, -720, 195), land('Riverbend')],
  },
  {
    id: 'mesa-post', map: 'saffron', name: 'Mesa Post', time: 'noon', weather: 'breeze',
    plane: 'gull', start: 'air', par: 480,
    brief: 'Post for the mesa-top village, a photograph of the gorge for the ' +
      'almanac, and home to Saffron Field before the thermals turn rough.',
    objectives: [drop('Mesa Top', 'Mesa Top village'), photo(500, -500, 330, 'the gorge'), land('Saffron Field')],
  },
  {
    id: 'vulture-circuit', map: 'saffron', name: 'Vulture Circuit', time: 'dawn', weather: 'overcast',
    plane: 'dart', start: 'air', par: 420,
    brief: 'The racers\' dawn circuit: three lanterns and the river ring against ' +
      'the clock. The vultures are already up and showing off.',
    objectives: [beacon('Ochre Light'), beacon('Vulture Lamp'), beacon('Sunset Lantern'), ring(520, 150, 200, 80), land('Riverbend')],
  },
  {
    id: 'dust-thunder', map: 'saffron', name: 'Dust & Thunder', time: 'dusk', weather: 'rain',
    plane: 'moth', start: 'air', par: 540,
    brief: 'Rain over red rock. Dust Lantern, Gorge Lantern and Far Mesa Light ' +
      'are dark, and Coyote Flats is the only dry strip for fifty miles.',
    objectives: [beacon('Dust Lantern'), beacon('Gorge Lantern'), beacon('Far Mesa Light'), land('Coyote Flats')],
  },
  // ------------------------------------------------------- Frostmere Peaks
  {
    id: 'blue-hour', map: 'frostmere', name: 'Blue Hour', time: 'dawn', weather: 'clear',
    plane: 'owl', start: 'runway', par: 420,
    brief: 'Take off into the blue hour, wake the Blue Lantern and the Moon ' +
      'Lantern, then land on the frozen lake while the ice still holds the light.',
    objectives: [beacon('Blue Lantern'), beacon('Moon Lantern'), land('Lake Ice Strip')],
  },
  {
    id: 'glacier-post', map: 'frostmere', name: 'Glacier Post', time: 'noon', weather: 'breeze',
    plane: 'gull', start: 'air', par: 600,
    brief: 'Supplies for Pinefall, a photograph of the summit cross, the Glacier ' +
      'Light relit, and home. Thin air up here — she climbs like she means it or not at all.',
    objectives: [drop('Pinefall', 'Pinefall village'), photo(0, -3400, 820, 'the summit'), beacon('Glacier Light'), land('Frostmere Field')],
  },
  {
    id: 'aurora-watch', map: 'frostmere', name: 'Aurora Watch', time: 'night', weather: 'clear',
    plane: 'owl', start: 'air', par: 600,
    brief: 'Aurora over the peaks and three lanterns dark beneath it. A mail ' +
      'plane is lost under the lights, too — fly formation with her until her ' +
      'nerve comes back, relight every lantern, and land on the lake ice.',
    objectives: [beacon('Aurora Lamp'), escort('Aurora Lamp'), beacon('Pine Lantern'), beacon('West Frost'), land('Lake Ice Strip')],
  },
  {
    id: 'last-light', map: 'frostmere', name: 'The Last Light', time: 'dusk', weather: 'storm',
    plane: 'dart', start: 'air', par: 540,
    brief: 'The keeper\'s hardest night: Summit Lamp, East Frost and the Blue ' +
      'Lantern in a mountain storm, then Bluehour Strip or the snow. ' +
      'Light them all, and the whole sky stays lit.',
    objectives: [beacon('Summit Lamp'), beacon('East Frost'), beacon('Blue Lantern'), land('Bluehour Strip')],
  },
];

export function missionsForMap(mapId) {
  return MISSIONS.filter((m) => m.map === mapId);
}

export function totalObjectives() {
  return MISSIONS.reduce((n, m) => n + m.objectives.length, 0);
}

// Resolve a mission's objective specs into world positions.
export function buildObjectives(mission, landmarks) {
  return mission.objectives.map((spec) => {
    if (spec.type === 'beacon') {
      const b = landmarks.beacons.find((x) => x.name === spec.name);
      return { type: 'beacon', x: b.x, z: b.z, y: b.y + 95, r: 120, ref: b,
        label: `Relight ${spec.name}`, verb: 'Fly through the lantern ring' };
    }
    if (spec.type === 'ring') {
      return { type: 'ring', x: spec.x, z: spec.z, y: spec.alt, r: spec.r,
        label: 'Thread the ring', verb: 'Fly through the glowing ring' };
    }
    if (spec.type === 'drop') {
      const strip = landmarks.runways.find((x) => x.name === spec.near);
      const vx = strip.x + Math.cos(strip.heading) * 190;
      const vz = strip.z - Math.sin(strip.heading) * 190;
      return { type: 'drop', x: vx, z: vz, y: strip.y, r: 130,
        label: `Drop the crate on ${spec.label}`, verb: 'Press F over the marked green' };
    }
    if (spec.type === 'photo') {
      return { type: 'photo', x: spec.x, z: spec.z, y: spec.alt, r: 420,
        label: `Photograph ${spec.label}`, verb: 'Hold steady inside the frame' };
    }
    if (spec.type === 'escort') {
      // The lost post plane circles the dark lantern, too frightened to
      // leave it. Her position is live state: main.js flies her round the
      // beacon and the objective point rides with her.
      const b = landmarks.beacons.find((x) => x.name === spec.near);
      return { type: 'escort', x: b.x + 520, z: b.z, y: b.y + 300, r: 320, ref: b,
        cx: b.x, cz: b.z, cy: b.y + 300, orbitR: 520, angle: 0, heading: 0,
        label: 'Shepherd the lost post plane', verb: 'Stay within 320 m of her' };
    }
    const strip = landmarks.runways.find((x) => x.name === spec.name);
    return { type: 'land', x: strip.x, z: strip.z, y: strip.y, r: 200, ref: strip,
      label: `Land at ${spec.name}`, verb: 'Touch down gentle and roll to a stop' };
  });
}

// Score a finished sortie: time against par, hull kept, fuel kept, crates
// on target. Returns 1-3 stars and the points breakdown for the debrief.
export function scoreSortie(mission, result) {
  const timeScore = Math.max(0, Math.min(1, mission.par / Math.max(1, result.seconds)));
  const hullScore = Math.max(0, result.hull) / 100;
  const fuelScore = Math.max(0, Math.min(1, result.fuelLeft / 60));
  const dropScore = result.drops ? result.dropHits / result.drops : 1;
  const total = Math.round(1000 * (0.42 * timeScore + 0.28 * hullScore + 0.12 * fuelScore + 0.18 * dropScore));
  const stars = total >= 780 ? 3 : total >= 560 ? 2 : 1;
  return { total, stars, timeScore, hullScore, fuelScore, dropScore };
}
