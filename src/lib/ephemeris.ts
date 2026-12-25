/**
 * A small working solar system. Planet orbits use JPL's approximate elements
 * (good to a fraction of a degree between 1800 and 2050); the Moon uses the main
 * terms of its orbit. Everything is a pure function of the moment in time.
 */

export type BodyId = "sun" | "moon" | "mercury" | "venus" | "mars" | "jupiter" | "saturn" | "uranus" | "neptune";
export type Vec = [number, number, number];

const RAD = Math.PI / 180;
const wrap = (d: number) => ((d % 360) + 360) % 360;
const sin = (d: number) => Math.sin(d * RAD), cos = (d: number) => Math.cos(d * RAD);

/** Days since noon on 1 January 2000 (UTC). */
const days2000 = (t: number) => t / 86_400_000 - 10957.5;

/** a (au), e, inclination, mean longitude, perihelion, node; then the change of each per century */
const ORBITS: Record<string, number[]> = {
  mercury: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
  earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
  uranus: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503, -0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
  neptune: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574, 0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
};

/** Position around the Sun in the plane of Earth's orbit (au). */
function heliocentric(id: string, d: number): Vec {
  const T = d / 36525, k = ORBITS[id];
  const [a, e, I, L, w, O] = [0, 1, 2, 3, 4, 5].map((i) => k[i] + k[i + 6] * T);
  const M = wrap(L - w + 180) - 180;
  let E = M + (e / RAD) * sin(M);
  for (let i = 0; i < 6; i++) E += (M - (E - (e / RAD) * sin(E))) / (1 - e * cos(E)); // Kepler's equation
  const x = a * (cos(E) - e), y = a * Math.sqrt(1 - e * e) * sin(E), p = w - O;
  return [
    (cos(p) * cos(O) - sin(p) * sin(O) * cos(I)) * x + (-sin(p) * cos(O) - cos(p) * sin(O) * cos(I)) * y,
    (cos(p) * sin(O) + sin(p) * cos(O) * cos(I)) * x + (-sin(p) * sin(O) + cos(p) * cos(O) * cos(I)) * y,
    sin(p) * sin(I) * x + cos(p) * sin(I) * y,
  ];
}

const AU_KM = 149_597_870.7;
function moonFromEarth(d: number): Vec {
  const L = 218.316 + 13.176396 * d, M = 134.963 + 13.064993 * d, F = 93.272 + 13.22935 * d, D = 297.85 + 12.190749 * d, Ms = 357.529 + 0.98560028 * d;
  const lon = L + 6.289 * sin(M) + 1.274 * sin(2 * D - M) + 0.658 * sin(2 * D) + 0.214 * sin(2 * M) - 0.186 * sin(Ms) - 0.114 * sin(2 * F);
  const lat = 5.128 * sin(F) + 0.281 * sin(M + F) + 0.278 * sin(M - F) + 0.173 * sin(2 * D - F);
  const r = (385_001 - 20_905 * cos(M) - 3_699 * cos(2 * D - M) - 2_956 * cos(2 * D)) / AU_KM;
  return [r * cos(lat) * cos(lon), r * cos(lat) * sin(lon), r * sin(lat)];
}

/** From Earth to the body, in the plane of Earth's orbit (au). */
export function geocentric(id: BodyId, time: number): Vec {
  const d = days2000(time);
  if (id === "moon") return moonFromEarth(d);
  const e = heliocentric("earth", d);
  if (id === "sun") return [-e[0], -e[1], -e[2]];
  const p = heliocentric(id, d);
  return [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
}

const len = (v: Vec) => Math.hypot(...v);
export const separation = (a: Vec, b: Vec) => Math.acos(Math.min(1, Math.max(-1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b))))) / RAD;

const TILT = 23.4393;
export interface Place {
  lat: number;
  lon: number;
}

/** Star time at this longitude, degrees. */
export const siderealTime = (time: number, lon: number) => wrap(280.46061837 + 360.98564736629 * days2000(time) + lon);

/** Height above the horizon, and compass direction (0 north, 90 east), for right ascension and declination. */
export function horizontal(ra: number, dec: number, time: number, at: Place) {
  const H = siderealTime(time, at.lon) - ra;
  const alt = Math.asin(sin(at.lat) * sin(dec) + cos(at.lat) * cos(dec) * cos(H)) / RAD;
  const az = wrap(Math.atan2(-sin(H) * cos(dec), sin(dec) * cos(at.lat) - cos(dec) * cos(H) * sin(at.lat)) / RAD);
  return { alt, az };
}

export function whereIs(id: BodyId, time: number, at: Place) {
  const [x, y, z] = geocentric(id, time);
  const Y = y * cos(TILT) - z * sin(TILT), Z = y * sin(TILT) + z * cos(TILT);
  return horizontal(wrap(Math.atan2(Y, x) / RAD), Math.atan2(Z, Math.hypot(x, Y)) / RAD, time, at);
}

/** Angle at the body between Sun and Earth: 0 = fully lit for us, 180 = dark side. */
export function phaseAngle(id: BodyId, time: number): number {
  if (id === "sun") return 0;
  const p = geocentric(id, time), s = geocentric("sun", time);
  return separation([-p[0], -p[1], -p[2]], [s[0] - p[0], s[1] - p[1], s[2] - p[2]]);
}

/** Local clock hours of sunrise and sunset (sun's centre on the horizon). Scans the day, so it also works near the poles. */
export function sunTimes(midnight: number, at: Place): { rise: number; set: number } {
  let rise = 6, set = 18, before = whereIs("sun", midnight, at).alt;
  for (let h = 0.25; h <= 24; h += 0.25) {
    const alt = whereIs("sun", midnight + h * 3_600_000, at).alt;
    if (before < 0 && alt >= 0) rise = h - (0.25 * alt) / (alt - before);
    if (before >= 0 && alt < 0) set = h - (0.25 * alt) / (alt - before);
    before = alt;
  }
  return { rise, set };
}

/** The clock stretched so that real sunrise and sunset fall where the light expects them. */
export function lightHours(hours: number, { rise, set }: { rise: number; set: number }): number {
  // Twilight lasts about an hour and a half on either side
  const from = [0, Math.max(0.1, rise - 1.3), rise, (rise + set) / 2, set, Math.min(23.9, set + 1.4), 24], to = [0, 5, 6.4, 12.2, 18.6, 20.5, 24];
  const i = Math.max(1, from.findIndex((f, k) => k > 0 && hours <= f));
  return to[i - 1] + ((hours - from[i - 1]) / (from[i] - from[i - 1])) * (to[i] - to[i - 1]);
}

/**
 * The time zone tells roughly how far east you are; the latitude is a guess
 * (northern tropics), because asking for a location isn't worth it for a view.
 */
export const placeFromClock = (offsetMinutes: number): Place => ({ lat: 20, lon: (-offsetMinutes / 60) * 15 });

/**
 * Wide lens for the solar system. The real sky spans 180° and reaches overhead;
 * this keeps every body's order and its rising and setting, but brings them
 * together so a phone screen can show them. South is straight ahead.
 */
export function throughLens(alt: number, az: number, squeeze = 0.36): { azimuth: number; elevation: number } {
  const side = wrap(az - 180 + 180) - 180;
  return { azimuth: side * squeeze, elevation: alt <= 0 ? alt * 0.6 : 16 * (1 - Math.exp(-alt / 25)) };
}

export function direction(azimuth: number, elevation: number): Vec {
  return [sin(azimuth) * cos(elevation), sin(elevation), -cos(azimuth) * cos(elevation)];
}
