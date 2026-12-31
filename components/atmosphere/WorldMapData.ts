/**
 * Simplified equirectangular continent polygons (lon, lat) and precomputed
 * dotted world-map matrix for United-Carriers-inspired global visuals.
 */
export const MAP_WIDTH = 1000;
export const MAP_HEIGHT = 480;

export function projectEquirect(lon: number, lat: number): [number, number] {
  const x = ((lon + 180) / 360) * MAP_WIDTH;
  const y = ((82 - lat) / 140) * MAP_HEIGHT;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

export const WORLD_POLYGONS: [number, number][][] = [
  // North America
  [[-168,66],[-162,58],[-148,60],[-136,57],[-126,50],[-124,42],[-118,33],[-112,26],[-105,19],[-96,16],[-87,13],[-83,9],[-79,9],[-84,18],[-89,21],[-82,25],[-81,31],[-75,35],[-70,42],[-64,45],[-55,51],[-64,58],[-76,63],[-84,68],[-102,70],[-128,70],[-154,71]],
  // Greenland
  [[-52,60],[-43,61],[-31,68],[-18,76],[-24,81],[-46,82],[-60,78],[-56,69]],
  // South America
  [[-79,9],[-71,12],[-61,10],[-50,2],[-38,-4],[-35,-10],[-39,-19],[-47,-26],[-53,-34],[-62,-40],[-66,-49],[-70,-55],[-74,-52],[-72,-40],[-71,-26],[-78,-12],[-81,-4],[-79,4]],
  // Europe
  [[-10,37],[-9,43],[-2,44],[-4,49],[2,51],[8,54],[10,58],[5,62],[12,68],[24,71],[32,69],[42,67],[52,62],[50,49],[39,45],[29,42],[24,38],[19,40],[13,44],[10,41],[4,43],[-1,37]],
  // UK & Ireland
  [[-6,50],[2,51],[0,56],[-5,58],[-9,54]],
  // Africa
  [[-17,15],[-14,26],[-8,35],[10,37],[22,32],[32,31],[39,22],[44,12],[51,11],[43,-2],[40,-14],[35,-24],[28,-33],[18,-34],[14,-22],[11,-6],[8,4],[-4,5],[-13,8]],
  // Madagascar
  [[44,-25],[47,-25],[50,-15],[48,-12],[44,-18]],
  // Asia + Middle East + India + SE Asia
  [[28,41],[38,45],[50,49],[52,62],[66,70],[96,74],[126,72],[162,68],[172,62],[152,58],[140,54],[134,46],[128,38],[122,32],[120,24],[110,20],[105,11],[103,2],[99,8],[96,17],[90,22],[85,20],[80,8],[76,10],[72,19],[68,24],[60,25],[56,26],[58,20],[48,13],[43,13],[36,22],[33,31],[36,36]],
  // Japan
  [[130,31],[136,34],[142,40],[145,44],[140,43],[134,36]],
  // Indonesia / Borneo / Philippines hints
  [[96,5],[105,-6],[115,-8],[118,-6],[108,-3],[99,2]],
  [[109,2],[118,5],[118,-3],[110,-3]],
  [[121,18],[126,11],[125,6],[122,9],[120,15]],
  // Australia
  [[114,-22],[122,-17],[132,-12],[142,-11],[149,-18],[153,-27],[148,-37],[138,-35],[128,-32],[115,-34],[113,-27]],
  // New Zealand
  [[167,-46],[174,-41],[178,-37],[174,-35],[171,-42]],
];

function pointInPoly(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isLandLonLat(lon: number, lat: number): boolean {
  for (const p of WORLD_POLYGONS) {
    if (pointInPoly(lon, lat, p)) return true;
  }
  return false;
}

export function polygonSvgPaths(): string[] {
  return WORLD_POLYGONS.map((poly) => {
    const pts = poly.map(([lon, lat]) => projectEquirect(lon, lat));
    return `M${pts.map(([x, y]) => `${x},${y}`).join('L')}Z`;
  });
}

/** Deterministic precomputed dot-matrix world map points (~680 crisp dots). */
export function buildWorldDots(lonStep = 4.6, latStep = 4.6): { x: number; y: number; lon: number; lat: number }[] {
  const dots: { x: number; y: number; lon: number; lat: number }[] = [];
  for (let lat = -54; lat <= 78; lat += latStep) {
    for (let lon = -168; lon <= 176; lon += lonStep) {
      if (isLandLonLat(lon, lat)) {
        const [x, y] = projectEquirect(lon, lat);
        dots.push({ x, y, lon, lat });
      }
    }
  }
  return dots;
}

export const WORLD_DOTS = buildWorldDots(4.8, 4.8);
export const WORLD_PATHS = polygonSvgPaths();

export interface GeoHub {
  id: string;
  name: string;
  region: string;
  lon: number;
  lat: number;
  primary?: boolean;
}

export const DISCOVERY_HUBS: GeoHub[] = [
  { id: 'blr', name: 'Bengaluru', region: 'Karnataka, India', lon: 77.59, lat: 12.97, primary: true },
  { id: 'lon', name: 'London', region: 'United Kingdom', lon: -0.13, lat: 51.51 },
  { id: 'ber', name: 'Berlin', region: 'Germany', lon: 13.4, lat: 52.52 },
  { id: 'sfo', name: 'San Francisco', region: 'United States', lon: -122.42, lat: 37.77 },
  { id: 'nyc', name: 'New York', region: 'United States', lon: -74.0, lat: 40.71 },
  { id: 'sgp', name: 'Singapore', region: 'APAC Hub', lon: 103.82, lat: 1.35 },
  { id: 'tyo', name: 'Tokyo', region: 'Japan', lon: 139.69, lat: 35.68 },
  { id: 'syd', name: 'Sydney', region: 'Australia', lon: 151.21, lat: -33.87 },
  { id: 'tor', name: 'Toronto', region: 'Canada', lon: -79.38, lat: 43.65 },
];

export function arcPath(from: GeoHub, to: GeoHub, lift = 58): string {
  const [x1, y1] = projectEquirect(from.lon, from.lat);
  const [x2, y2] = projectEquirect(to.lon, to.lat);
  const mx = (x1 + x2) / 2;
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const my = Math.min(y1, y2) - Math.min(lift, dist * 0.24);
  return `M${x1},${y1} Q${mx},${Math.max(12, my)} ${x2},${y2}`;
}
