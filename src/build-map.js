// Builds map.json: two sides (West = Americas, East = Europe/Africa/Middle East),
// projected sideways (west at top of screen, north on the right) into each home zone.
const fs = require('fs');
const topo = require('topojson-client');
const world = JSON.parse(fs.readFileSync(require.resolve('world-atlas/countries-50m.json')));
const countries = topo.feature(world, world.objects.countries).features;

const W = 820, H = 1180;
const HOME = {
  W: { x0: 14, x1: 806, y0: 14, y1: 388 },
  E: { x0: 14, x1: 806, y0: 792, y1: 1166 },
};
const GEO = {
  W: { lon0: -128, lon1: -30, lat0: -56, lat1: 72 },
  E: { lon0: -25, lon1: 60, lat0: -35, lat1: 72 },
};
const C = Math.cos(25 * Math.PI / 180), SX = 1.22;

const T = {
  W: {
    canada: ['Canada', ['124']],
    usa: ['United States', ['840']],
    central: ['Central America', ['484','320','084','340','222','558','188','591','192','332','214','388','044','630','780']],
    andes: ['Gran Colombia', ['170','862','328','740','218','604']],
    brazil: ['Brazil', ['076']],
    cone: ['Southern Cone', ['032','152','068','600','858','238']],
  },
  E: {
    weurope: ['Western Europe', ['826','372','250','724','620','056','528','442','756','380','352','276','040','208','020','492','438','674','336','470']],
    nordic: ['Scandinavia', ['578','752','246']],
    eeurope: ['Eastern Europe', ['616','203','703','348','642','100','688','191','705','070','499','008','807','300','498','804','112','440','428','233','-99']],
    russia: ['Russia', ['643','398']],
    mideast: ['Middle East', ['792','760','368','364','682','400','376','422','414','784','512','887','634','268','051','031','196','275','795','860','048']],
    nafrica: ['North Africa', ['504','732','012','788','434','818']],
    wafrica: ['West Africa', ['478','466','686','270','624','324','694','430','384','854','288','768','204','562','566','148','120','140','226','266','178','180','132','678']],
    eafrica: ['East Africa', ['729','728','231','232','262','706','404','800','646','108','834']],
    safrica: ['Southern Africa', ['024','894','454','508','716','072','516','710','426','748','450','174','480']],
  },
};
const lookup = {};
for (const s of ['W','E']) for (const [k,[,ids]] of Object.entries(T[s])) for (const id of ids) lookup[id] = lookup[id] || [s,k];

const CITIES = {
  W: [['New York',-74,40.7],['Los Angeles',-118.2,34],['Chicago',-87.6,41.9],['Mexico City',-99.1,19.4],['São Paulo',-46.6,-23.5],['Buenos Aires',-58.4,-34.6],['Toronto',-79.4,43.7],['Bogotá',-74.1,4.7],['Lima',-77,-12],['Rio',-43.2,-22.9],['Houston',-95.4,29.8],['Washington',-77,38.9],['Santiago',-70.7,-33.4],['Montreal',-73.6,45.5],['Vancouver',-123.1,49.3],['Caracas',-66.9,10.5],['Havana',-82.4,23.1],['Brasília',-47.9,-15.8],['Seattle',-122.3,47.6],['Miami',-80.2,25.8],['Denver',-105,39.7],['Guatemala',-90.5,14.6],['Quito',-78.5,-0.2],['Calgary',-114,51],['Winnipeg',-97.1,49.9],['Manaus',-60,-3.1],['Recife',-34.9,-8.05],['La Paz',-68.1,-16.5],['Monterrey',-100.3,25.7],['Panama',-79.5,9],['Montevideo',-56.2,-34.9],['Córdoba',-64.2,-31.4],['Halifax',-63.6,44.6],['Dallas',-96.8,32.8],['Atlanta',-84.4,33.7],['Phoenix',-112,33.4],['Yellowknife',-114.4,62.5],['Edmonton',-113.5,53.5],['Salvador',-38.5,-13],['Asunción',-57.6,-25.3],['Guadalajara',-103.3,20.7],['Churchill',-94.2,58.8],['Iqaluit',-68.5,63.7],['Medellín',-75.6,6.2],['Belém',-48.5,-1.45],['Porto Alegre',-51.2,-30],['Punta Arenas',-70.9,-53.2],['Arequipa',-71.5,-16.4]],
  E: [['London',-0.1,51.5],['Paris',2.35,48.86],['Moscow',37.6,55.75],['Cairo',31.2,30],['Lagos',3.4,6.5],['Istanbul',29,41],['Tehran',51.4,35.7],['Berlin',13.4,52.5],['Madrid',-3.7,40.4],['Rome',12.5,41.9],['Kinshasa',15.3,-4.3],['Johannesburg',28,-26.2],['Riyadh',46.7,24.7],['Baghdad',44.4,33.3],['Kyiv',30.5,50.45],['Nairobi',36.8,-1.3],['Stockholm',18.1,59.3],['Oslo',10.75,59.9],['Helsinki',24.9,60.2],['Warsaw',21,52.2],['Addis Ababa',38.7,9],['Khartoum',32.5,15.6],['Casablanca',-7.6,33.6],['Algiers',3,36.75],['St Petersburg',30.3,59.9],['Luanda',13.2,-8.8],['Cape Town',18.4,-33.9],['Dakar',-17.4,14.7],['Accra',-0.2,5.6],['Dar es Salaam',39.3,-6.8],['Ankara',32.9,39.9],['Bucharest',26.1,44.4],['Athens',23.7,38],['Tripoli',13.2,32.9],['Tunis',10.2,36.8],['Lisbon',-9.1,38.7],['Dublin',-6.3,53.3],['Reykjavik',-21.9,64.1],['Copenhagen',12.6,55.7],['Kazan',49.1,55.8],['Volgograd',44.5,48.7],['Murmansk',33.1,68.97],['Dubai',55.3,25.2],['Jeddah',39.2,21.5],['Mogadishu',45.3,2.05],['Kampala',32.6,0.35],['Lusaka',28.3,-15.4],['Harare',31.05,-17.8],['Maputo',32.6,-25.97],['Antananarivo',47.5,-18.9],['Windhoek',17.1,-22.6],['Bamako',-8,12.65],['Kano',8.5,12],['Abidjan',-4,5.35],['Douala',9.7,4.05],['Budapest',19,47.5],['Minsk',27.6,53.9],['Samara',50.1,53.2],['Arkhangelsk',40.5,64.5],['Trondheim',10.4,63.4],['Luleå',22.15,65.6],['Muscat',58.4,23.6],['Sanaa',44.2,15.4],['Benghazi',20.1,32.1],['Nouakchott',-15.98,18.1],['Niamey',2.1,13.5],["N'Djamena",15,12.1],['Bangui',18.6,4.4],['Juba',31.6,4.85],['Tamanrasset',5.5,22.8]],
};

// --- helpers
function clipRing(ring, b) {
  const edges = [
    [p => p[0] >= b.lon0, (a, c) => inter(a, c, 0, b.lon0)],
    [p => p[0] <= b.lon1, (a, c) => inter(a, c, 0, b.lon1)],
    [p => p[1] >= b.lat0, (a, c) => inter(a, c, 1, b.lat0)],
    [p => p[1] <= b.lat1, (a, c) => inter(a, c, 1, b.lat1)],
  ];
  let out = ring;
  for (const [inside, cut] of edges) {
    const inp = out; out = [];
    if (!inp.length) break;
    for (let i = 0; i < inp.length; i++) {
      const cur = inp[i], prev = inp[(i + inp.length - 1) % inp.length];
      if (inside(cur)) { if (!inside(prev)) out.push(cut(prev, cur)); out.push(cur); }
      else if (inside(prev)) out.push(cut(prev, cur));
    }
  }
  return out;
}
function inter(a, c, ax, v) { const t = (v - a[ax]) / (c[ax] - a[ax]); return [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]; }
function area(r) { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; }
function centroid(r) { let x = 0, y = 0, s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; const f = a[0] * b[1] - b[0] * a[1]; x += (a[0] + b[0]) * f; y += (a[1] + b[1]) * f; s += f; } return s ? [x / (3 * s), y / (3 * s)] : r[0]; }
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const [x1, y1] = pts[a], [x2, y2] = pts[b], dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / L; if (d > md) { md = d; mi = i; } }
    if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function pip(pt, ring) { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// --- collect clipped polygons (outer rings only) per side
const polys = { W: [], E: [] };
for (const f of countries) {
  if (f.id === '304') continue; // Greenland: cut off by the frame, dropped
  const g = f.geometry; if (!g) continue;
  const list = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  for (const poly of list) {
    let outer = poly[0];
    { let a = 1e9, b = -1e9; for (const [x] of outer) { a = Math.min(a, x); b = Math.max(b, x); }
      if (b - a > 180) outer = outer.map(([x, y]) => [x < 0 ? x + 360 : x, y]); }
    const cLon = centroid(outer)[0];
    for (const s of ['W', 'E']) {
      const clipped = clipRing(outer, GEO[s]);
      if (clipped.length < 3 || Math.abs(area(clipped)) < 0.05) continue;
      const lk = lookup[f.id];
      polys[s].push({ id: f.id, ring: clipped, terr: lk && lk[0] === s ? lk[1] : null });
    }
  }
}

const out = { W: 820, H: 1180, sides: {} };
for (const s of ['W', 'E']) {
  // fit to land bbox
  let lo0 = 1e9, lo1 = -1e9, la0 = 1e9, la1 = -1e9;
  for (const p of polys[s]) for (const [lo, la] of p.ring) { lo0 = Math.min(lo0, lo); lo1 = Math.max(lo1, lo); la0 = Math.min(la0, la); la1 = Math.max(la1, la); }
  const hb = HOME[s];
  const k = Math.min((hb.x1 - hb.x0) / ((la1 - la0) * SX), (hb.y1 - hb.y0) / ((lo1 - lo0) * C));
  const cx = (hb.x0 + hb.x1) / 2, laM = (la0 + la1) / 2;
  const hgt = (lo1 - lo0) * C * k, yOff = hb.y0 + ((hb.y1 - hb.y0) - hgt) / 2;
  const P = ([lo, la]) => [cx + (la - laM) * k * SX, yOff + (lo - lo0) * C * k];

  // unassigned polygons -> nearest territory by centroid
  const tc = {};
  for (const p of polys[s]) if (p.terr) { const c = centroid(p.ring); (tc[p.terr] = tc[p.terr] || []).push(c); }
  const tcm = Object.fromEntries(Object.entries(tc).map(([k2, a]) => [k2, [a.reduce((q, c) => q + c[0], 0) / a.length, a.reduce((q, c) => q + c[1], 0) / a.length]]));
  for (const p of polys[s]) if (!p.terr) { const c = centroid(p.ring); let best, bd = 1e9; for (const [k2, m] of Object.entries(tcm)) { const d = Math.hypot(c[0] - m[0], c[1] - m[1]); if (d < bd) { bd = d; best = k2; } } p.terr = best; }

  const terrs = {};
  for (const [key, [name]] of Object.entries(T[s])) terrs[key] = { key, name, rings: [], area: 0 };
  for (const p of polys[s]) {
    let pts = p.ring.map(P);
    if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
    let fi = 0, fd = -1; for (let i = 0; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; fi = i; } }
    const scr = fi > 0 ? simplify(pts.slice(0, fi + 1), 0.7).concat(simplify(pts.slice(fi).concat([pts[0]]), 0.7).slice(1, -1)) : pts;
    if (scr.length < 3) continue;
    const a = Math.abs(area(scr)); if (a < 6) continue;
    terrs[p.terr].rings.push(scr); terrs[p.terr].area += a;
  }
  const list = Object.values(terrs).filter(t => t.rings.length);
  const sq = list.reduce((q, t) => q + Math.sqrt(t.area), 0), atot = list.reduce((q, t) => q + t.area, 0);
  const inT = (pt, t) => t.rings.some(r => pip(pt, r));
  const placed = [];
  const free = (pt, d) => placed.every(q => Math.hypot(q[0] - pt[0], q[1] - pt[1]) >= d);
  const CITY_TOTAL = 24, SILO_TOTAL = 9, HOMES = { W: 'usa', E: 'weurope' };
  list.sort((a, b) => (b.key === HOMES[s]) - (a.key === HOMES[s]));
  for (const t of list) {
    t.areaFrac = +(t.area / atot).toFixed(3);
    t.home = t.key === HOMES[s];
    const nc = t.home ? 5 : Math.max(2, Math.round(CITY_TOTAL * Math.sqrt(t.area) / sq));
    const ns = t.home ? 3 : Math.max(1, Math.round(SILO_TOTAL * Math.sqrt(t.area) / sq));
    t.cities = [];
    for (const [n, lo, la] of CITIES[s]) {
      if (t.cities.length >= nc) break;
      const pt = P([lo, la]);
      if (inT(pt, t) && free(pt, t.home ? 20 : 26)) { t.cities.push({ n, x: +pt[0].toFixed(1), y: +pt[1].toFixed(1) }); placed.push(pt); }
    }
    // biggest ring bbox for random fill
    let bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9;
    for (const r of t.rings) for (const [x, y] of r) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y); }
    let guard = 0;
    while (t.cities.length < nc && guard++ < 5000) { const pt = [bx0 + rnd() * (bx1 - bx0), by0 + rnd() * (by1 - by0)]; if (inT(pt, t) && free(pt, 24)) { t.cities.push({ n: '', x: +pt[0].toFixed(1), y: +pt[1].toFixed(1) }); placed.push(pt); } }
    t.silos = []; guard = 0;
    while (t.silos.length < ns && guard++ < 5000) { const pt = [bx0 + rnd() * (bx1 - bx0), by0 + rnd() * (by1 - by0)]; if (inT(pt, t) && free(pt, t.home ? 16 : 20)) { t.silos.push({ x: +pt[0].toFixed(1), y: +pt[1].toFixed(1) }); placed.push(pt); } }
    let cx2 = 0, cy2 = 0; for (const c of t.cities) { cx2 += c.x; cy2 += c.y; } t.cx = +(cx2 / t.cities.length).toFixed(1); t.cy = +(cy2 / t.cities.length).toFixed(1);
    t.rings = t.rings.map(r => r.flatMap(([x, y]) => [Math.round(x * 2) / 2, Math.round(y * 2) / 2]));
    delete t.area;
  }
  out.sides[s] = { home: hb, territories: list };
  console.log(s, list.map(t => `${t.name}: ${t.cities.length}c ${t.silos.length}s ${t.areaFrac}`).join(' | '));
}
fs.writeFileSync('map.json', JSON.stringify(out));
console.log('bytes', fs.statSync('map.json').size);
