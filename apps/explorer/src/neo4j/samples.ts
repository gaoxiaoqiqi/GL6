// Built-in sample graphs for exploring without a database. Both are invented.
// "films" mirrors tests/fixtures/sample.cypher. "companies" is a generated
// business network, deterministic from a fixed seed, sized to exercise the
// explorer: about 3,000 nodes and 11,000 relationships, nine labels, fourteen
// relationship types, multi-label nodes, parallel relationships, communities and
// supernodes above the expand limit.
import type { Plain } from './convert';

export interface DNode {
  eid: string;
  labels: string[];
  props: Record<string, Plain>;
}
export interface DRel {
  eid: string;
  type: string;
  start: string;
  end: string;
  props: Record<string, Plain>;
}
export interface SampleGraph {
  nodes: Map<string, DNode>;
  rels: Map<string, DRel>;
}

export interface SampleInfo {
  name: string;
  title: string;
  summary: string;
}

export const SAMPLES: SampleInfo[] = [
  {
    name: 'companies',
    title: 'Company network',
    summary:
      '3,000 nodes and 11,000 relationships: companies, people, funds, products, industries and places, with funding rounds, supply chains, board seats and acquisitions.',
  },
  {
    name: 'films',
    title: 'Small film graph',
    summary: '13 people and films plus a hub with 450 neighbors. The same data as the end-to-end test.',
  },
];

function graph() {
  const nodes = new Map<string, DNode>();
  const rels = new Map<string, DRel>();
  let seq = 0;
  const node = (labels: string[], props: Record<string, Plain>) => {
    const eid = 'demo:n' + seq++;
    nodes.set(eid, { eid, labels, props });
    return eid;
  };
  const rel = (type: string, start: string, end: string, props: Record<string, Plain> = {}) => {
    const eid = 'demo:r' + seq++;
    rels.set(eid, { eid, type, start, end, props });
    return eid;
  };
  return { nodes, rels, node, rel };
}

export function buildSample(name: string): SampleGraph {
  return name === 'films' ? films() : companies();
}

function films(): SampleGraph {
  const { nodes, rels, node, rel } = graph();
  const people: Record<string, string> = {};
  for (const [name, born] of [
    ['Ada Lindqvist', 1971],
    ['Ben Okafor', 1980],
    ['Cleo Marchetti', 1985],
    ['Dev Raman', 1968],
    ['Eli Brandt', 1990],
    ['Fay Moreau', 1977],
    ['Gus Halloran', 1962],
    ['Hana Sato', 1993],
  ] as const)
    people[name] = node(['Person'], { name, born });
  const filmIds: Record<string, string> = {};
  for (const [title, released, premiered] of [
    ['Northern Lights', 2001, '2001-03-09'],
    ['Paper Moon Harbor', 2005, '2005-10-21'],
    ['Glass Orchard', 2010, '2010-06-04'],
    ['Signal Fire', 2015, '2015-11-13'],
    ['Quiet Machines', 2020, '2020-02-28'],
  ] as const)
    filmIds[title] = node(['Film'], { title, released, premiered, location: { srid: 4326, x: 18, y: 59.3 } });
  for (const [p, f, role] of [
    ['Ada Lindqvist', 'Northern Lights', 'Ingrid'],
    ['Ben Okafor', 'Northern Lights', 'Tomas'],
    ['Ben Okafor', 'Paper Moon Harbor', 'Captain'],
    ['Hana Sato', 'Paper Moon Harbor', 'Mika'],
    ['Cleo Marchetti', 'Glass Orchard', 'Lucia'],
    ['Eli Brandt', 'Glass Orchard', 'Jonas'],
    ['Eli Brandt', 'Signal Fire', 'Operator'],
    ['Fay Moreau', 'Signal Fire', 'Anne'],
    ['Fay Moreau', 'Quiet Machines', 'Engineer'],
    ['Cleo Marchetti', 'Quiet Machines', 'Voice'],
  ])
    rel('ACTED_IN', people[p], filmIds[f], { roles: [role] });
  for (const [p, f] of [
    ['Dev Raman', 'Northern Lights'],
    ['Dev Raman', 'Glass Orchard'],
    ['Gus Halloran', 'Paper Moon Harbor'],
    ['Gus Halloran', 'Signal Fire'],
    ['Gus Halloran', 'Quiet Machines'],
  ])
    rel('DIRECTED', people[p], filmIds[f]);
  rel('FOLLOWS', people['Ada Lindqvist'], people['Dev Raman'], { since: 2019 });
  rel('FOLLOWS', people['Hana Sato'], people['Eli Brandt'], { since: 2021 });
  const hub = node(['Station'], { name: 'Central Station' });
  for (let i = 1; i <= 450; i++)
    rel('LINKS', hub, node(['Stop'], { name: 'Stop ' + i, idx: i }), { weight: i % 7 });
  return { nodes, rels };
}

/** Mulberry32: a small, fast, seeded generator, so the sample is the same on every load. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function companies(): SampleGraph {
  const { nodes, rels, node, rel } = graph();
  const r = rng(20261219);
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const chance = (p: number) => r() < p;
  const date = (y0: number, y1: number) =>
    `${int(y0, y1)}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`;
  const used = new Set<string>();
  const unique = (make: () => string) => {
    for (let i = 0; i < 50; i++) {
      const s = make();
      if (!used.has(s)) return (used.add(s), s);
    }
    const s = make() + ' ' + int(2, 99);
    used.add(s);
    return s;
  };

  // Places: regions hold countries, countries hold cities.
  const geo: Record<string, [string, string[]][]> = {
    Europe: [
      ['Norland', ['Varholm', 'Eskby', 'Trosund']],
      ['Valdoria', ['Porto Vell', 'Merana', 'Castelfino']],
      ['Ostmark', ['Kellstadt', 'Brunau', 'Lindwald']],
      ['Calvenia', ['Saint-Orme', 'Lavaux']],
    ],
    Americas: [
      ['Westara', ['Harbor City', 'Pine Ridge', 'Redmont', 'Calder Bay']],
      ['Sorinia', ['Santa Lume', 'Rio Claro', 'Valle Alto']],
      ['Northvale', ['Frostburg', 'Maple Point']],
    ],
    Asia: [
      ['Kirasawa', ['Minato Kai', 'Hoshiyama', 'Tsurugi']],
      ['Lanzhou Free State', ['Jinhai', 'Baiyun', 'Qinglong']],
      ['Pelangi', ['Kota Laut', 'Batu Hijau', 'Sungai Emas']],
      ['Varanya', ['Chandrapur', 'Nilgiri Bay']],
    ],
    Africa: [['Zambara', ['Kisuma', 'Ondo Falls', 'Nyali']]],
  };
  const regions = Object.keys(geo);
  const citiesByRegion: Record<string, string[]> = {};
  for (const region of regions) {
    citiesByRegion[region] = [];
    for (const [country, cities] of geo[region]) {
      const c = node(['Country'], { name: country, region });
      for (const city of cities) {
        const id = node(['City'], { name: city, population: int(150, 9000) * 1000 });
        rel('LOCATED_IN', id, c);
        citiesByRegion[region].push(id);
      }
    }
  }

  // Industries, and which feed which in a supply chain.
  const industryNames = [
    'Semiconductors',
    'Batteries',
    'Robotics',
    'Logistics',
    'Retail',
    'Software',
    'Payments',
    'Pharma',
    'Agritech',
    'Media',
  ] as const;
  type Industry = (typeof industryNames)[number];
  const feeds: Record<Industry, Industry[]> = {
    Semiconductors: ['Robotics', 'Software', 'Batteries'],
    Batteries: ['Robotics', 'Logistics'],
    Robotics: ['Logistics', 'Agritech', 'Pharma'],
    Logistics: ['Retail', 'Pharma', 'Agritech'],
    Retail: [],
    Software: ['Payments', 'Media', 'Retail', 'Logistics'],
    Payments: ['Retail', 'Media'],
    Pharma: ['Retail'],
    Agritech: ['Retail'],
    Media: [],
  };
  const homeRegion: Record<Industry, string[]> = {
    Semiconductors: ['Asia', 'Americas'],
    Batteries: ['Asia', 'Europe'],
    Robotics: ['Asia', 'Europe'],
    Logistics: ['Europe', 'Americas', 'Africa'],
    Retail: ['Americas', 'Europe', 'Asia'],
    Software: ['Americas', 'Europe'],
    Payments: ['Americas', 'Asia', 'Africa'],
    Pharma: ['Europe', 'Americas'],
    Agritech: ['Africa', 'Americas', 'Asia'],
    Media: ['Americas', 'Europe'],
  };
  const industry: Record<string, string> = {};
  for (const name of industryNames)
    industry[name] = node(['Industry'], { name, sector: name === 'Pharma' ? 'Health' : 'Industrial' });

  // Companies, clustered by industry and home region.
  const stems = [
    'Nor',
    'Val',
    'Kest',
    'Aur',
    'Bryn',
    'Cal',
    'Dun',
    'Ever',
    'Fal',
    'Gal',
    'Hel',
    'Iso',
    'Jun',
    'Kor',
    'Lum',
    'Mir',
    'Nex',
    'Ori',
    'Pax',
    'Quil',
    'Ros',
    'Sol',
    'Tor',
    'Umb',
    'Ves',
    'Wyn',
    'Xen',
    'Yar',
    'Zel',
    'Arc',
    'Bel',
    'Cor',
  ];
  const tails = ['ara', 'ion', 'ex', 'ova', 'ium', 'ent', 'ica', 'is', 'or', 'yx', 'en', 'ane', 'ora', 'eta'];
  const kinds: Record<Industry, string[]> = {
    Semiconductors: ['Semiconductor', 'Silicon', 'Microdevices', 'Foundry'],
    Batteries: ['Energy Cells', 'Power', 'Battery Works', 'Storage'],
    Robotics: ['Robotics', 'Automation', 'Motion', 'Machines'],
    Logistics: ['Freight', 'Logistics', 'Shipping', 'Couriers'],
    Retail: ['Markets', 'Stores', 'Retail Group', 'Outfitters'],
    Software: ['Systems', 'Labs', 'Software', 'Cloud'],
    Payments: ['Pay', 'Ledger', 'Payments', 'Exchange'],
    Pharma: ['Therapeutics', 'Biosciences', 'Pharma', 'Health'],
    Agritech: ['Agro', 'Harvest', 'Farms', 'Seed Co.'],
    Media: ['Media', 'Studios', 'Broadcasting', 'Press'],
  };
  interface Co {
    id: string;
    ind: Industry;
    region: string;
    founded: number;
  }
  const cos: Co[] = [];
  const byIndustry = new Map<Industry, Co[]>(industryNames.map((i) => [i, []]));
  for (let i = 0; i < 600; i++) {
    const ind = industryNames[i % industryNames.length];
    const region = chance(0.8) ? pick(homeRegion[ind]) : pick(regions);
    const founded = int(1955, 2023);
    const isPublic = founded < 2012 && chance(0.35);
    const name = unique(() => pick(stems) + pick(tails) + ' ' + pick(kinds[ind]));
    const props: Record<string, Plain> = {
      name,
      founded,
      employees: Math.round(10 ** (1 + r() * 4.5)),
      revenueMUSD: Math.round(10 ** (r() * 4.2)),
      public: isPublic,
    };
    if (isPublic)
      props.ticker = name
        .replace(/[^A-Za-z]/g, '')
        .slice(0, 4)
        .toUpperCase();
    const id = node(['Company'], props);
    rel('IN_INDUSTRY', id, industry[ind], { primary: true });
    if (chance(0.25)) rel('IN_INDUSTRY', id, industry[pick(industryNames)], { primary: false });
    rel('HEADQUARTERED_IN', id, pick(citiesByRegion[region]));
    const co = { id, ind, region, founded };
    cos.push(co);
    byIndustry.get(ind)!.push(co);
  }
  const sameRegionFirst = (from: Co, pool: Co[]) => {
    const near = pool.filter((c) => c.region === from.region && c !== from);
    return near.length && chance(0.7) ? pick(near) : pick(pool.filter((c) => c !== from));
  };

  // Conglomerates own subsidiaries across industries.
  const parents = cos.filter((c) => c.founded < 1990).slice(0, 14);
  for (const p of parents)
    for (let k = int(3, 12); k > 0; k--) {
      const child = pick(cos);
      if (child === p || parents.includes(child)) continue;
      rel('SUBSIDIARY_OF', child.id, p.id, { stakePct: int(51, 100) });
    }

  // Supply chains follow the industry graph, mostly within a region.
  for (const c of cos) {
    for (const downstream of feeds[c.ind])
      for (let k = int(0, 3); k > 0; k--) {
        const buyer = sameRegionFirst(c, byIndustry.get(downstream)!);
        rel('SUPPLIES', c.id, buyer.id, {
          volumeMUSD: int(1, 900),
          since: int(Math.max(c.founded, 1990), 2025),
        });
      }
  }
  // Competitors inside an industry.
  for (const c of cos)
    if (chance(0.6)) {
      const other = sameRegionFirst(c, byIndustry.get(c.ind)!);
      rel('COMPETES_WITH', c.id, other.id);
    }
  // Acquisitions.
  for (let i = 0; i < 70; i++) {
    const buyer = pick(cos);
    const target = sameRegionFirst(buyer, chance(0.6) ? byIndustry.get(buyer.ind)! : cos);
    rel('ACQUIRED', buyer.id, target.id, {
      date: date(Math.max(buyer.founded, target.founded) + 3, 2025),
      priceMUSD: int(5, 30000),
    });
  }

  // Funds and angels. Two mega-funds invest in hundreds of companies; several
  // rounds in one company become parallel relationships.
  const fundNames = [
    'Atlas Peak Capital',
    'Meridian Growth',
    'Harborlight Ventures',
    'Northstar Partners',
    'Kestrel Fund',
    'Bluewater Holdings',
    'Sable Ridge',
    'Copperleaf Capital',
    'Lantern Ventures',
    'Tidewater Equity',
  ];
  const funds: string[] = [];
  for (let i = 0; i < 40; i++) {
    const name =
      i < fundNames.length
        ? fundNames[i]
        : unique(() => pick(stems) + pick(tails) + ' ' + pick(['Ventures', 'Capital', 'Partners', 'Fund']));
    funds.push(
      node(['Fund', 'Investor'], {
        name,
        aumMUSD: i < 2 ? int(40000, 90000) : int(50, 8000),
        vintage: int(1995, 2022),
      }),
    );
  }
  const rounds = ['Seed', 'Series A', 'Series B', 'Series C', 'Growth'];
  const invest = (investor: string, c: Co, many: boolean) => {
    const n = many ? int(1, 3) : 1;
    let year = Math.max(c.founded + 1, 2000);
    for (let k = 0; k < n && year <= 2025; k++) {
      rel('INVESTED_IN', investor, c.id, {
        round: rounds[Math.min(k + int(0, 2), rounds.length - 1)],
        amountMUSD: int(1, 400),
        date: date(year, Math.min(year + 2, 2025)),
      });
      year += int(1, 3);
    }
  };
  for (let i = 0; i < 2; i++) for (const c of cos) if (chance(0.5)) invest(funds[i], c, true);
  for (const f of funds.slice(2)) {
    const focus = pick(industryNames);
    for (let k = int(6, 28); k > 0; k--)
      invest(f, chance(0.7) ? pick(byIndustry.get(focus)!) : pick(cos), chance(0.4));
  }

  // People: employees, founders, board members, angels and who knows whom.
  const first = [
    'Ada',
    'Bram',
    'Chiara',
    'Dmitri',
    'Elif',
    'Farid',
    'Greta',
    'Hiro',
    'Ines',
    'Jonas',
    'Kaia',
    'Luca',
    'Mei',
    'Nadia',
    'Oskar',
    'Priya',
    'Quentin',
    'Rosa',
    'Sami',
    'Tara',
    'Umar',
    'Vera',
    'Wen',
    'Ximena',
    'Yusuf',
    'Zoe',
    'Amara',
    'Bjorn',
    'Camila',
    'Dario',
    'Esme',
    'Felix',
    'Ganesh',
    'Hanna',
    'Ivo',
    'Jia',
    'Kofi',
    'Lena',
    'Mateo',
    'Noor',
  ];
  const last = [
    'Lindqvist',
    'Okafor',
    'Marchetti',
    'Raman',
    'Brandt',
    'Moreau',
    'Halloran',
    'Sato',
    'Kowalski',
    'Haddad',
    'Novak',
    'Ferreira',
    'Tanaka',
    'Mensah',
    'Iyer',
    'Castillo',
    'Weber',
    'Aydin',
    'Larsen',
    'Duarte',
    'Nakamura',
    'Osei',
    'Petrov',
    'Quist',
    'Rinaldi',
    'Silva',
    'Toivonen',
    'Varga',
    'Wolff',
    'Yilmaz',
    'Zhou',
    'Achebe',
    'Bianchi',
  ];
  const titles = [
    'Engineer',
    'Analyst',
    'Designer',
    'Sales Lead',
    'Product Manager',
    'Researcher',
    'Operations',
    'Counsel',
  ];
  const execs = ['CEO', 'CTO', 'CFO', 'COO', 'Chief Scientist'];
  const people: { id: string; co: Co; senior: boolean }[] = [];
  for (let i = 0; i < 1790; i++) {
    const co = pick(cos);
    const senior = chance(0.18);
    const founder = senior && chance(0.45);
    const angel = senior && chance(0.25);
    const labels = ['Person', ...(founder ? ['Founder'] : []), ...(angel ? ['Investor'] : [])];
    const id = node(labels, { name: unique(() => pick(first) + ' ' + pick(last)), born: int(1950, 2001) });
    rel('WORKS_AT', id, co.id, {
      title: senior ? pick(execs) : pick(titles),
      since: int(Math.max(co.founded, 1985), 2025),
    });
    if (founder) rel('FOUNDED', id, co.id, { year: co.founded });
    if (chance(0.12))
      rel('WORKS_AT', id, pick(cos).id, {
        title: pick(titles),
        since: int(1985, 2015),
        until: int(2016, 2024),
      });
    if (senior)
      for (let k = int(0, 3); k > 0; k--)
        rel('BOARD_MEMBER_OF', id, pick(cos).id, { since: int(2000, 2025) });
    if (angel) for (let k = int(1, 6); k > 0; k--) invest(id, pick(cos), false);
    people.push({ id, co, senior });
  }
  const colleagues = new Map<Co, string[]>();
  for (const p of people) colleagues.set(p.co, [...(colleagues.get(p.co) ?? []), p.id]);
  for (const p of people) {
    const near = colleagues.get(p.co)!;
    for (let k = int(0, 2); k > 0; k--) {
      const other = chance(0.75) && near.length > 1 ? pick(near) : pick(people).id;
      if (other !== p.id) rel('KNOWS', p.id, other, { since: int(1995, 2025) });
    }
  }

  // Products, and which products are built from which.
  const productWords: Record<Industry, string[]> = {
    Semiconductors: ['X-Core', 'NanoGate', 'Photon', 'Vector'],
    Batteries: ['CellPack', 'VoltBlock', 'Lumen Cell', 'GridStack'],
    Robotics: ['Arm', 'Rover', 'Picker', 'Sentinel'],
    Logistics: ['RouteOS', 'Dock', 'FleetLink', 'Parcel+'],
    Retail: ['Basket', 'StoreFront', 'Loyalty', 'Shelf'],
    Software: ['Atlas', 'Beacon', 'Forge', 'Pulse'],
    Payments: ['Wallet', 'Clear', 'Settle', 'Tap'],
    Pharma: ['Vexatin', 'Corabine', 'Lumiprol', 'Tavicept'],
    Agritech: ['SoilSense', 'GrowNet', 'Seedline', 'Harvester'],
    Media: ['Stream', 'Reel', 'Signal', 'Echo'],
  };
  const products: { id: string; ind: Industry }[] = [];
  for (let i = 0; i < 520; i++) {
    const c = pick(cos);
    const id = node(['Product'], {
      name: unique(
        () =>
          pick(productWords[c.ind]) +
          ' ' +
          pick(['One', 'Pro', 'Max', 'Lite', 'X', '2', '3', '7', 'Neo', 'Prime']),
      ),
      launched: date(Math.max(c.founded, 1990), 2025),
      priceUSD: int(5, 250000),
    });
    rel('MADE_BY', id, c.id);
    products.push({ id, ind: c.ind });
  }
  for (const p of products) {
    const upstream = industryNames.filter((u) => feeds[u].includes(p.ind));
    for (let k = int(0, 2); k > 0 && upstream.length; k--) {
      const pool = products.filter((q) => upstream.includes(q.ind));
      if (pool.length) rel('USES', p.id, pick(pool).id);
    }
  }
  return { nodes, rels };
}
