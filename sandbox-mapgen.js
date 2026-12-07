/* Procedural Complex Map Generator + Original Takeover 17-Map Classic Bridge */
(function(root){
'use strict';

const WORLD_W = 2280;
const WORLD_H = 1420;
const ALL_FACTIONS = ['Green', 'Red', 'Blue', 'Purple'];

const TEMPLATES = {
  archipelago: { id: 'archipelago', name: '群岛海战', desc: '四隅主岛加半岛哨所、中央双层秘法圣岛、四座中继要塞岛与外围藏宝礁，多路海桥绞肉战' },
  continent:   { id: 'continent',   name: '翡翠大陆', desc: '三座内湖与双列山脉阻隔出北中南三条走廊，关隘堡垒、秘法高地与藏宝幽谷层层纵深' },
  straits:     { id: 'straits',     name: '双峡争霸', desc: '东西双陆背靠内山与湖泊，中间五座海峡岛群与重炮礁盘交织成多桥抢滩防线' },
  citadel:     { id: 'citadel',     name: '王座之环', desc: '外围四座山岳棱堡、四片环城护城湖与双层中央王座高台，经典逐层包围争夺战' },
  highlands:   { id: 'highlands',   name: '裂谷高地', desc: '五座阶梯高原、三座裂谷湖泊与三条山脊天险交错，盘山隘口与高台包抄战术极深' },
  canyon:      { id: 'canyon',      name: '绝壁峡谷', desc: '十字高山岭与中央裂谷长湖割裂出四大盆地，五座要塞山口与险峻山脊绕后小道纵横' },
  fjord:       { id: 'fjord',       name: '千岛峡湾', desc: '十三座破碎峡湾岛屿与狭窄水道密布，双桥瓶颈、三岛中枢与外海孤礁宝藏极具变数' }
};

const CLASSIC_MAPS = {
  classic_highlands: { id: 'classic_highlands', nativeLevel: 'highlands', name: '原版 · 辽阔高地', desc: '原版 1448×1086 手绘大地图，14 座据点与 48 条弯道，四国纵深大战' },
  classic_99: { id: 'classic_99', nativeLevel: 99, name: '原版 · 四国会战', desc: '原版经典四国混战大地图，8 座据点、4 处宝箱与 4 只食人魔' },
  classic_8:  { id: 'classic_8',  nativeLevel: 8,  name: '原版 · 帝国帝都决战', desc: '原版最终决战地图，8 座宏伟据点与环状帝都纵深防线' },
  classic_7:  { id: 'classic_7',  nativeLevel: 7,  name: '原版 · 战场风云', desc: '原版中央村庄 6 据点地图，多路交汇争夺交通要冲' },
  classic_5:  { id: 'classic_5',  nativeLevel: 5,  name: '原版 · 西港攻防战', desc: '原版三线交锋 6 据点港湾地图，多路包抄空间极佳' },
  classic_4:  { id: 'classic_4',  nativeLevel: 4,  name: '原版 · 前线争夺', desc: '原版 6 据点交错前线地图，开局即展开激烈争夺' },
  classic_3:  { id: 'classic_3',  nativeLevel: 3,  name: '原版 · 大陆桥头堡', desc: '原版 5 据点跨陆长战线地图，含 3 处食人魔守宝点' },
  classic_15: { id: 'classic_15', nativeLevel: 15, name: '原版 · 北境资源', desc: '原版 5 据点富矿地图，4 处宝箱与食人魔群集资源区' },
  classic_16: { id: 'classic_16', nativeLevel: 16, name: '原版 · 纵深攻防', desc: '原版 5 据点长纵深战线，城堡、城镇与法师塔层次分明' },
  classic_14: { id: 'classic_14', nativeLevel: 14, name: '原版 · 交错战线', desc: '原版 5 据点多路交错地图，迂回穿插战术价值极高' },
  classic_13: { id: 'classic_13', nativeLevel: 13, name: '原版 · 东境据点', desc: '原版 5 据点东境战场，多路丘陵要道纵横相连' },
  classic_6:  { id: 'classic_6',  nativeLevel: 6,  name: '原版 · 沿岸征战', desc: '原版 4 据点海岸快节奏攻防图' },
  classic_22: { id: 'classic_22', nativeLevel: 22, name: '原版 · 北境拓展', desc: '原版 4 据点凛冬北境地图，3 宝箱高收益争夺' },
  classic_1:  { id: 'classic_1',  nativeLevel: 1,  name: '原版 · 兵临城下', desc: '原版第 1 关经典西岸据点地图' },
  classic_2:  { id: 'classic_2',  nativeLevel: 2,  name: '原版 · 乱世烽火', desc: '原版第 2 关边境攻防地图' },
  classic_11: { id: 'classic_11', nativeLevel: 11, name: '原版 · 南境立足', desc: '原版赤焰部落首战地图，经典三城角逐' },
  classic_21: { id: 'classic_21', nativeLevel: 21, name: '原版 · 北方门户', desc: '原版凛冬教团首战地图，双宝箱紧凑快战' }
};

const BIOMES = {
  emerald: {
    id: 'emerald', name: '翡翠平原', weather: 'petals',
    waterDeep: '#0d2b40', waterMid: '#154663', waterShallow: '#216e8a', foam: '#9be7f5',
    sand: '#d4be8a', landBase: '#5b8f42', landHi: '#7ab357', landShadow: '#3c662b',
    plateauTop: '#7cb858', plateauRim: '#b7db8a', plateauCliff: '#5f4b3a',
    lakeDeep: '#164d6b', lakeShallow: '#2c829e',
    cliff: '#5b4636', roadOut: '#5c4734', roadIn: '#cdb48a', tree: 'oak'
  },
  nordic: {
    id: 'nordic', name: '凛冬雪原', weather: 'snow',
    waterDeep: '#0e1f33', waterMid: '#173552', waterShallow: '#265375', foam: '#b8e8fa',
    sand: '#97aebf', landBase: '#9db8ca', landHi: '#dcebf5', landShadow: '#6e8ba1',
    plateauTop: '#e3f1fa', plateauRim: '#ffffff', plateauCliff: '#526173',
    lakeDeep: '#183c59', lakeShallow: '#387596',
    cliff: '#485464', roadOut: '#4c5766', roadIn: '#b1bfcc', tree: 'pine'
  },
  crimson: {
    id: 'crimson', name: '赤焰荒原', weather: 'embers',
    waterDeep: '#181421', waterMid: '#2a1d2d', waterShallow: '#452b3b', foam: '#e8966b',
    sand: '#cfa472', landBase: '#9e6f47', landHi: '#c99761', landShadow: '#6b452b',
    plateauTop: '#c48d56', plateauRim: '#e8c18b', plateauCliff: '#543124',
    lakeDeep: '#2b1e2e', lakeShallow: '#5e353d',
    cliff: '#4a2d24', roadOut: '#543525', roadIn: '#d6b485', tree: 'palm'
  },
  twilight: {
    id: 'twilight', name: '暗影高地', weather: 'wisps',
    waterDeep: '#0f1021', waterMid: '#1b1a36', waterShallow: '#2c2952', foam: '#9a92db',
    sand: '#6a6785', landBase: '#4c4f69', landHi: '#6c708f', landShadow: '#32354a',
    plateauTop: '#6a6d8f', plateauRim: '#9d9ec2', plateauCliff: '#2b283d',
    lakeDeep: '#1b1938', lakeShallow: '#3a366b',
    cliff: '#262436', roadOut: '#353147', roadIn: '#9a93b0', tree: 'dead'
  }
};

function mulberry32(seed){
  let a = (seed >>> 0) || 1;
  return function(){
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function defaultFactionConfigs(count = 4){
  const n = count === 'original' ? 4 : Math.max(2, Math.min(4, Number(count) || 4));
  const teams = { Green: 'A', Red: 'B', Blue: 'C', Purple: 'D' };
  const out = {};
  ALL_FACTIONS.forEach((f, idx) => {
    out[f] = {
      enabled: idx < n,
      team: teams[f],
      personality: 'steady',
      difficulty: 'nightmare',
      startGold: 580,
      startMana: 100,
      techLevel: 3
    };
  });
  return out;
}

function makeOrganicPolygon(cx, cy, rx, ry, rng, jagged = 0.16, count = 30){
  const ph1 = rng() * Math.PI * 2, ph2 = rng() * Math.PI * 2, ph3 = rng() * Math.PI * 2;
  const pts = [];
  for(let i = 0; i < count; i++){
    const a = (i / count) * Math.PI * 2;
    const n = 1
      + Math.sin(a * 2 + ph1) * jagged * 0.52
      + Math.sin(a * 3 + ph2) * jagged * 0.44
      + Math.cos(a * 5 + ph3) * jagged * 0.28;
    pts.push({
      x: Math.round(cx + Math.cos(a) * rx * n),
      y: Math.round(cy + Math.sin(a) * ry * n)
    });
  }
  return { cx: Math.round(cx), cy: Math.round(cy), rx: Math.round(rx), ry: Math.round(ry), points: pts };
}

function pointInPolygon(x, y, pts){
  let inside = false;
  for(let i = 0, j = pts.length - 1; i < pts.length; j = i++){
    const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
    const intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 1e-6) + xi);
    if(intersect) inside = !inside;
  }
  return inside;
}

function isOnLand(blueprint, x, y){
  if(blueprint?.isClassic) return true;
  const onIsland = (blueprint.islands || []).some(isl => pointInPolygon(x, y, isl.points));
  if(!onIsland) return false;
  if((blueprint.lakes || []).some(lk => pointInPolygon(x, y, lk.points))) return false;
  return true;
}

function segmentIntersectsPolys(a, b, polys, shrink = 0.84){
  if(!polys || !polys.length) return false;
  const steps = 10;
  for(let k = 1; k < steps; k++){
    const t = k / steps;
    const px = a.x + (b.x - a.x) * t;
    const py = a.y + (b.y - a.y) * t;
    for(const poly of polys){
      const sx = poly.cx + (px - poly.cx) / shrink;
      const sy = poly.cy + (py - poly.cy) / shrink;
      if(pointInPolygon(sx, sy, poly.points)) return true;
    }
  }
  return false;
}

function factionTowerPick(owner, rng){
  if(owner === 'Green') return rng() < 0.45 ? 'HealTower' : rng() < 0.78 ? 'WatchTower' : 'ArcaneSpire';
  if(owner === 'Red')   return rng() < 0.48 ? 'DrumTower' : 'CannonTower';
  if(owner === 'Blue')  return rng() < 0.50 ? 'FrostTower' : rng() < 0.85 ? 'ArcaneSpire' : 'WatchTower';
  if(owner === 'Purple')return rng() < 0.48 ? 'ArcaneSpire' : rng() < 0.78 ? 'DrumTower' : 'WatchTower';
  const pool = ['WatchTower', 'FrostTower', 'CannonTower', 'HealTower', 'DrumTower', 'ArcaneSpire'];
  return pool[Math.floor(rng() * pool.length)];
}

function buildClassicMap({ template, factionCount = 4, factionConfigs = null } = {}){
  const meta = CLASSIC_MAPS[template];
  if(!meta) return null;
  const gameData = root.GAME_DATA || null;
  let source = null;
  if(meta.nativeLevel === 'highlands'){
    const mp = root.MultiplayerMap || (typeof module !== 'undefined' ? require('./multiplayer-map.js') : null);
    if(mp) source = mp.create(gameData || { levels: [] }, [], { map: 'highlands', includeAI: true });
  } else if(gameData?.levels){
    source = gameData.levels.find(l => l.level === meta.nativeLevel);
  }
  if(!source) return null;

  const isOriginalFactions = factionCount === 'original';
  const targetCount = isOriginalFactions ? 4 : Math.max(2, Math.min(4, Number(factionCount) || 4));
  const configs = factionConfigs ? structuredClone(factionConfigs) : defaultFactionConfigs(targetCount);
  ALL_FACTIONS.forEach((f, idx) => {
    if(!configs[f]) configs[f] = defaultFactionConfigs(4)[f];
    configs[f].difficulty = 'nightmare';
    configs[f].personality = 'steady';
    configs[f].enabled = isOriginalFactions ? true : idx < targetCount;
  });

  const width = source.width || 800;
  const height = source.height || 600;
  let uid = 1;
  const nextUid = () => 'c_' + (uid++);
  const entities = [];
  const classicSlots = [];

  for(const n of (source.nodes || [])){
    if(n.markerClass === 'NodeChestClass'){
      entities.push({ uid: nextUid(), kind: 'Chest', owner: 'Gray', level: 1, x: Math.round(n.x), y: Math.round(n.y), gold: n.gold || 500 });
      continue;
    }
    if(n.markerClass === 'NodeDefenderOgreClass'){
      entities.push({ uid: nextUid(), kind: 'Ogre', owner: 'Gray', level: 1, x: Math.round(n.x), y: Math.round(n.y) });
      continue;
    }
    if(n.markerClass === 'NodeBuildHereClass'){
      classicSlots.push({ x: Math.round(n.x), y: Math.round(n.y), locationNum: n.locationNum });
      continue;
    }
    const m = n.markerClass?.match(/^Node(Castle|Town|MageTower|Camp)(Green|Purple|Red|Blue|Gray)Class$/);
    if(m){
      const kind = m[1] === 'Camp' ? 'Warcamp' : m[1];
      entities.push({
        uid: nextUid(),
        kind,
        owner: m[2],
        level: n.level || 1,
        x: Math.round(n.x),
        y: Math.round(n.y),
        locationNum: n.locationNum,
        origX: Math.round(n.x),
        origY: Math.round(n.y),
        isNativeStruct: true
      });
    }
  }

  // Balanced faction assignment when player chooses 2/3/4-way skirmish on classic maps
  const structs = entities.filter(e => e.isNativeStruct);
  const enabledList = ALL_FACTIONS.filter(f => configs[f]?.enabled);
  const alreadyBalanced4 = (meta.nativeLevel === 99 || meta.nativeLevel === 'highlands');
  if(!isOriginalFactions){
    if(alreadyBalanced4){
      const enabledSet = new Set(enabledList);
      for(const s of structs){
        if(s.owner !== 'Gray' && !enabledSet.has(s.owner)) s.owner = 'Gray';
      }
    } else if(structs.length >= 2){
      // Farthest-point sampling picks maximally separated corners as each faction's starting Castle
      const pickCount = Math.min(enabledList.length, structs.length);
      const chosen = [structs.slice().sort((a, b) => (a.x + a.y) - (b.x + b.y))[0]];
      while(chosen.length < pickCount){
        let best = null, bestMinD = -1;
        for(const s of structs){
          if(chosen.includes(s)) continue;
          const minD = Math.min(...chosen.map(c => Math.hypot(s.x - c.x, (s.y - c.y) * 1.35)));
          if(minD > bestMinD){ bestMinD = minD; best = s; }
        }
        if(!best) break;
        chosen.push(best);
      }
      for(const s of structs) s.owner = 'Gray';
      chosen.forEach((s, idx) => {
        s.owner = enabledList[idx];
        if(s.kind === 'Town' || s.kind === 'Warcamp') s.kind = 'Castle';
      });
    }
  }

  // Sync enabled flags to factions actually present on the map
  const present = new Set(structs.map(s => s.owner).filter(o => o !== 'Gray'));
  for(const f of ALL_FACTIONS) configs[f].enabled = present.has(f);

  return {
    id: `${template}_${isOriginalFactions ? 'orig' : targetCount}p`,
    name: meta.name + (isOriginalFactions ? ' (战役原配置)' : ''),
    seed: typeof meta.nativeLevel === 'number' ? meta.nativeLevel : 1448,
    template,
    biome: meta.nativeLevel === 21 || meta.nativeLevel === 22 || meta.nativeLevel === 7 ? 'nordic' : meta.nativeLevel === 11 || meta.nativeLevel === 13 ? 'crimson' : 'emerald',
    isClassic: true,
    nativeLevel: meta.nativeLevel,
    width,
    height,
    islands: [],
    plateaus: [],
    lakes: [],
    barriers: [],
    forests: [],
    dynamicEvents: true,
    entities,
    edges: [],
    props: [],
    classicSlots,
    classicRoads: source.roads ? structuredClone(source.roads) : null,
    classicGrid: source.grid ? [...source.grid] : null,
    factionConfigs: configs
  };
}

function generateMap({
  template = 'archipelago',
  biome = 'emerald',
  factionCount = 4,
  seed = Math.floor(Math.random() * 899999 + 100000),
  factionConfigs = null
} = {}){
  if(CLASSIC_MAPS[template]){
    const classic = buildClassicMap({ template, factionCount, factionConfigs });
    if(classic) return classic;
  }

  const rng = mulberry32(seed);
  const effCount = factionCount === 'original' ? 4 : Math.max(2, Math.min(4, Number(factionCount) || 4));
  const configs = factionConfigs ? structuredClone(factionConfigs) : defaultFactionConfigs(effCount);
  ALL_FACTIONS.forEach((f, idx) => {
    if(!configs[f]) configs[f] = defaultFactionConfigs(4)[f];
    configs[f].difficulty = 'nightmare';
    configs[f].personality = 'steady';
    configs[f].enabled = idx < effCount;
  });
  const enabledList = ALL_FACTIONS.filter(f => configs[f]?.enabled);
  if(enabledList.length < 2){
    configs.Green.enabled = true;
    configs.Red.enabled = true;
    enabledList.push('Green', 'Red');
  }

  let uid = 1;
  const nextUid = () => 'n_' + (uid++);
  const entities = [];
  const islands = [];
  const plateaus = [];
  const lakes = [];
  const barriers = [];

  const addEnt = (kind, owner, x, y, level = 1, extra = {}) => {
    const e = {
      uid: nextUid(),
      kind,
      owner,
      level,
      x: Math.round(Math.max(125, Math.min(WORLD_W - 125, x))),
      y: Math.round(Math.max(115, Math.min(WORLD_H - 115, y))),
      ...extra
    };
    entities.push(e);
    return e;
  };

  if(template === 'archipelago'){
    // 4 Grand Corner Mainlands + 4 Stepping-Stone Fortress Isles + 2 Outer Treasure Reefs + Tiered Central Sanctuary
    const corners = [
      { x: 430,  y: 345, rx: 350, ry: 240, sx: -1, sy: -1 },
      { x: 1850, y: 345, rx: 350, ry: 240, sx: 1,  sy: -1 },
      { x: 430,  y: 1075, rx: 350, ry: 240, sx: -1, sy: 1 },
      { x: 1850, y: 1075, rx: 350, ry: 240, sx: 1,  sy: 1 }
    ];
    corners.forEach((c, i) => {
      const jx = (rng() - 0.5) * 48, jy = (rng() - 0.5) * 36;
      const cx = c.x + jx, cy = c.y + jy;
      islands.push(makeOrganicPolygon(cx, cy, c.rx, c.ry, rng, 0.17, 34));
      plateaus.push(makeOrganicPolygon(cx + c.sx * 72, cy + c.sy * 40, 145, 96, rng, 0.13, 22));
      const owner = enabledList[i] || 'Gray';
      addEnt('Castle', owner, cx + c.sx * 105, cy + c.sy * 52, 1);
      addEnt(i % 2 === 0 ? 'Town' : 'Warcamp', owner, cx - c.sx * 95, cy - c.sy * 42, 1);
      addEnt(i % 2 === 0 ? 'Warcamp' : 'Town', 'Gray', cx - c.sx * 175, cy + c.sy * 68, 1);
      addEnt(factionTowerPick(owner, rng), owner, cx - c.sx * 45, cy + c.sy * 85, 1);
    });

    // Grand 2-Tier Central Sanctuary Island
    islands.push(makeOrganicPolygon(1140, 710, 325, 228, rng, 0.15, 36));
    plateaus.push(makeOrganicPolygon(1140, 705, 215, 145, rng, 0.13, 24));
    plateaus.push(makeOrganicPolygon(1140, 695, 118, 78, rng, 0.11, 18));
    addEnt('MageTower', 'Gray', 1140, 645, 1);
    addEnt('DrumTower', 'Gray', 990, 735, 1);
    addEnt('HealTower', 'Gray', 1290, 735, 1);
    addEnt('ArcaneSpire', 'Gray', 1140, 795, 1);
    addEnt('Chest', 'Gray', 1075, 765, 1, { gold: 600 });
    addEnt('Ogre', 'Gray', 1205, 765, 1);

    // 4 Cardinal Fortress Stepping-Stone Isles (anchored with Strategic Terrain Landmarks!)
    islands.push(makeOrganicPolygon(1140, 225, 210, 122, rng, 0.16, 24));
    addEnt('GrandMine', 'Gray', 1140, 215, 1);
    addEnt('WatchTower', 'Gray', 1245, 245, 1);
    addEnt('Chest', 'Gray', 1025, 245, 1, { gold: 480 });
    addEnt('Ogre', 'Gray', 1055, 215, 1);

    islands.push(makeOrganicPolygon(1140, 1195, 210, 122, rng, 0.16, 24));
    addEnt('AncientForge', 'Gray', 1140, 1200, 1);
    addEnt('CannonTower', 'Gray', 1035, 1170, 1);
    addEnt('Chest', 'Gray', 1250, 1170, 1, { gold: 480 });
    addEnt('Ogre', 'Gray', 1220, 1205, 1);

    islands.push(makeOrganicPolygon(390, 710, 182, 128, rng, 0.16, 24));
    addEnt('SacredSpring', 'Gray', 390, 710, 1);
    addEnt('HealTower', 'Gray', 475, 710, 1);

    islands.push(makeOrganicPolygon(1890, 710, 182, 128, rng, 0.16, 24));
    addEnt('Town', 'Gray', 1890, 710, 1);
    addEnt('FrostTower', 'Gray', 1805, 710, 1);

    // 2 Outer Treasure Skerries
    islands.push(makeOrganicPolygon(765, 480, 92, 66, rng, 0.18, 18));
    addEnt('Chest', 'Gray', 765, 480, 1, { gold: 520 });
    addEnt('Ogre', 'Gray', 785, 458, 1);

    islands.push(makeOrganicPolygon(1515, 940, 92, 66, rng, 0.18, 18));
    addEnt('Chest', 'Gray', 1515, 940, 1, { gold: 520 });
    addEnt('Ogre', 'Gray', 1495, 962, 1);

  } else if(template === 'straits'){
    // Twin Rugged Continents with Interior Lakes & Mountain Spines + 5 Strait Islands
    islands.push(makeOrganicPolygon(515, 710, 435, 585, rng, 0.15, 42));
    islands.push(makeOrganicPolygon(1765, 710, 435, 585, rng, 0.15, 42));
    lakes.push(makeOrganicPolygon(330, 710, 96, 138, rng, 0.17, 22));
    lakes.push(makeOrganicPolygon(1950, 710, 96, 138, rng, 0.17, 22));
    barriers.push(makeOrganicPolygon(535, 515, 92, 54, rng, 0.18, 16));
    barriers.push(makeOrganicPolygon(1745, 905, 92, 54, rng, 0.18, 16));
    plateaus.push(makeOrganicPolygon(440, 345, 165, 108, rng, 0.13, 22));
    plateaus.push(makeOrganicPolygon(1840, 1075, 165, 108, rng, 0.13, 22));
    plateaus.push(makeOrganicPolygon(440, 1075, 150, 96, rng, 0.13, 20));
    plateaus.push(makeOrganicPolygon(1840, 345, 150, 96, rng, 0.13, 20));

    // 5 Strait Fortification Islands (3 main + 2 flanking batteries)
    islands.push(makeOrganicPolygon(1140, 265, 175, 125, rng, 0.15, 24));
    islands.push(makeOrganicPolygon(1140, 710, 215, 170, rng, 0.14, 28));
    islands.push(makeOrganicPolygon(1140, 1155, 175, 125, rng, 0.15, 24));
    islands.push(makeOrganicPolygon(1010, 485, 86, 62, rng, 0.18, 18));
    islands.push(makeOrganicPolygon(1270, 935, 86, 62, rng, 0.18, 18));
    plateaus.push(makeOrganicPolygon(1140, 700, 135, 98, rng, 0.12, 20));

    const slots = [
      { x: 350,  y: 325, tx: 695,  ty: 335, twx: 825,  twy: 350 },
      { x: 1930, y: 325, tx: 1585, ty: 335, twx: 1455, twy: 350 },
      { x: 350,  y: 1095, tx: 695, ty: 1085, twx: 825,  twy: 1070 },
      { x: 1930, y: 1095, tx: 1585, ty: 1085, twx: 1455, twy: 1070 }
    ];
    slots.forEach((s, i) => {
      const owner = enabledList[i] || 'Gray';
      addEnt('Castle', owner, s.x, s.y, 1);
      addEnt(i % 2 === 0 ? 'Town' : 'Warcamp', owner, s.tx, s.ty, 1);
      addEnt(factionTowerPick(owner, rng), owner, s.twx, s.twy, 1);
    });

    // Mid-coast neutral strongholds & rear treasure caches
    addEnt('Warcamp', 'Gray', 630, 710, 1);
    addEnt('Warcamp', 'Gray', 1650, 710, 1);
    addEnt('Town', 'Gray', 515, 885, 1);
    addEnt('Town', 'Gray', 1765, 535, 1);

    // Strait island objectives (featuring GrandMine, SacredSpring & ArcaneSpire!)
    addEnt('GrandMine', 'Gray', 1140, 255, 1);
    addEnt('ArcaneSpire', 'Gray', 1010, 485, 1);
    addEnt('MageTower', 'Gray', 1140, 665, 1);
    addEnt('HealTower', 'Gray', 1040, 735, 1);
    addEnt('DrumTower', 'Gray', 1240, 735, 1);
    addEnt('Chest', 'Gray', 1105, 780, 1, { gold: 650 });
    addEnt('Ogre', 'Gray', 1180, 775, 1);
    addEnt('CannonTower', 'Gray', 1270, 935, 1);
    addEnt('AncientForge', 'Gray', 1140, 1155, 1);
    addEnt('Chest', 'Gray', 1140, 1220, 1, { gold: 500 });
    addEnt('Ogre', 'Gray', 1140, 1095, 1);

  } else if(template === 'citadel'){
    // Grand Concentric Bastion with 4 Moat Lakes, 4 Outer Mountain Bastions & 2-Tier Royal Citadel
    islands.push(makeOrganicPolygon(1140, 710, 1000, 610, rng, 0.12, 48));
    plateaus.push(makeOrganicPolygon(1140, 710, 360, 232, rng, 0.11, 30));
    plateaus.push(makeOrganicPolygon(1140, 710, 185, 122, rng, 0.10, 22));
    const moatAngles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    moatAngles.forEach(a => {
      lakes.push(makeOrganicPolygon(1140 + Math.cos(a) * 480, 710 + Math.sin(a) * 295, 112, 74, rng, 0.16, 22));
      barriers.push(makeOrganicPolygon(1140 + Math.cos(a) * 760, 710 + Math.sin(a) * 465, 86, 56, rng, 0.19, 16));
    });

    const angles = [Math.PI * 0.80, Math.PI * 0.20, Math.PI * 1.20, Math.PI * 1.80];
    angles.forEach((a, i) => {
      const owner = enabledList[i] || 'Gray';
      const cx = 1140 + Math.cos(a) * 765, cy = 710 + Math.sin(a) * 455;
      addEnt('Castle', owner, cx, cy, 1);
      const tx = 1140 + Math.cos(a + (i % 2 ? -0.22 : 0.22)) * 595;
      const ty = 710 + Math.sin(a + (i % 2 ? -0.22 : 0.22)) * 360;
      addEnt('Town', owner, tx, ty, 1);
      const wx = 1140 + Math.cos(a - (i % 2 ? -0.20 : 0.20)) * 645;
      const wy = 710 + Math.sin(a - (i % 2 ? -0.20 : 0.20)) * 390;
      addEnt('Warcamp', 'Gray', wx, wy, 1);
      const twx = 1140 + Math.cos(a) * 430, twy = 710 + Math.sin(a) * 260;
      addEnt(factionTowerPick(owner, rng), 'Gray', twx, twy, 1);
    });

    // Outer Cardinal Gatehouse Strongholds & Landmarks
    addEnt('AncientForge', 'Gray', 320, 710, 1);
    addEnt('SacredSpring', 'Gray', 1960, 710, 1);
    addEnt('MageTower', 'Gray', 1140, 295, 1);
    addEnt('GrandMine', 'Gray', 1140, 1125, 1);

    // 2-Tier Central Royal Citadel
    addEnt('Castle', 'Gray', 1140, 710, 2);
    addEnt('HealTower', 'Gray', 925, 710, 1);
    addEnt('DrumTower', 'Gray', 1355, 710, 1);
    addEnt('ArcaneSpire', 'Gray', 1140, 565, 1);
    addEnt('CannonTower', 'Gray', 1140, 855, 1);
    addEnt('Chest', 'Gray', 990, 610, 1, { gold: 560 });
    addEnt('Ogre', 'Gray', 990, 578, 1);
    addEnt('Chest', 'Gray', 1290, 810, 1, { gold: 560 });
    addEnt('Ogre', 'Gray', 1290, 778, 1);

  } else if(template === 'highlands'){
    // Rugged Terraced Highland Continent: 5 Plateaus, 3 Rift Lakes, 3 Alpine Barrier Ridges
    islands.push(makeOrganicPolygon(1140, 710, 1020, 615, rng, 0.16, 48));
    plateaus.push(makeOrganicPolygon(1140, 710, 285, 180, rng, 0.14, 26));
    plateaus.push(makeOrganicPolygon(1140, 710, 150, 96, rng, 0.12, 18));
    plateaus.push(makeOrganicPolygon(565, 425, 205, 138, rng, 0.14, 22));
    plateaus.push(makeOrganicPolygon(1715, 995, 205, 138, rng, 0.14, 22));
    plateaus.push(makeOrganicPolygon(1715, 425, 180, 120, rng, 0.14, 20));
    plateaus.push(makeOrganicPolygon(565, 995, 180, 120, rng, 0.14, 20));

    lakes.push(makeOrganicPolygon(745, 1015, 125, 82, rng, 0.17, 20));
    lakes.push(makeOrganicPolygon(1535, 405, 125, 82, rng, 0.17, 20));
    lakes.push(makeOrganicPolygon(1140, 445, 92, 56, rng, 0.18, 18));

    barriers.push(makeOrganicPolygon(835, 575, 105, 58, rng, 0.2, 16));
    barriers.push(makeOrganicPolygon(1445, 845, 105, 58, rng, 0.2, 16));
    barriers.push(makeOrganicPolygon(1140, 985, 118, 56, rng, 0.2, 16));

    const bases = [
      { x: 310,  y: 710, tx: 545,  ty: 445, twx: 455, twy: 590 },
      { x: 1970, y: 710, tx: 1735, ty: 975, twx: 1825, twy: 830 },
      { x: 1140, y: 215, tx: 930,  ty: 335, twx: 1320, twy: 335 },
      { x: 1140, y: 1205, tx: 1350, ty: 1085, twx: 960, twy: 1085 }
    ];
    bases.forEach((b, i) => {
      const owner = enabledList[i] || 'Gray';
      addEnt('Castle', owner, b.x, b.y, 1);
      addEnt(i % 2 === 0 ? 'Town' : 'Warcamp', owner, b.tx, b.ty, 1);
      addEnt(factionTowerPick(owner, rng), owner, b.twx, b.twy, 1);
    });

    addEnt('MageTower', 'Gray', 780, 435, 1);
    addEnt('MageTower', 'Gray', 1500, 985, 1);
    addEnt('AncientForge', 'Gray', 795, 845, 1);
    addEnt('SacredSpring', 'Gray', 1485, 575, 1);
    addEnt('GrandMine', 'Gray', 485, 1015, 1);
    addEnt('Warcamp', 'Gray', 1795, 405, 1);
    addEnt('Castle', 'Gray', 1140, 710, 2);
    addEnt('ArcaneSpire', 'Gray', 965, 710, 1);
    addEnt('HealTower', 'Gray', 1315, 710, 1);
    addEnt('DrumTower', 'Gray', 1140, 585, 1);
    addEnt('Chest', 'Gray', 585, 275, 1, { gold: 560 });
    addEnt('Ogre', 'Gray', 605, 308, 1);
    addEnt('Chest', 'Gray', 1695, 1145, 1, { gold: 560 });
    addEnt('Ogre', 'Gray', 1675, 1112, 1);
    addEnt('Chest', 'Gray', 1140, 815, 1, { gold: 520 });
    addEnt('Ogre', 'Gray', 1140, 785, 1);

  } else if(template === 'canyon'){
    // NEW: X-Shaped Alpine Mountain Barriers & Chasm Lakes Dividing 4 Tactical Basins with 5 Fortified Passes!
    islands.push(makeOrganicPolygon(1140, 710, 1020, 615, rng, 0.14, 48));
    // 4 elevated rim basins + sunken central sanctuary plateau
    plateaus.push(makeOrganicPolygon(440, 360, 240, 165, rng, 0.14, 24));
    plateaus.push(makeOrganicPolygon(1840, 360, 240, 165, rng, 0.14, 24));
    plateaus.push(makeOrganicPolygon(440, 1060, 240, 165, rng, 0.14, 24));
    plateaus.push(makeOrganicPolygon(1840, 1060, 240, 165, rng, 0.14, 24));
    plateaus.push(makeOrganicPolygon(1140, 710, 225, 148, rng, 0.13, 24));

    // Twin diagonal mountain walls + north/south chasm lakes creating dramatic mountain-pass chokepoints!
    barriers.push(makeOrganicPolygon(795, 470, 132, 72, rng, 0.21, 18));
    barriers.push(makeOrganicPolygon(1485, 470, 132, 72, rng, 0.21, 18));
    barriers.push(makeOrganicPolygon(795, 950, 132, 72, rng, 0.21, 18));
    barriers.push(makeOrganicPolygon(1485, 950, 132, 72, rng, 0.21, 18));
    lakes.push(makeOrganicPolygon(1140, 415, 112, 68, rng, 0.18, 20));
    lakes.push(makeOrganicPolygon(1140, 1005, 112, 68, rng, 0.18, 20));

    const corners = [
      { x: 350, y: 310, fx: 560, fy: 430, twx: 520, twy: 255 },
      { x: 1930, y: 1110, fx: 1720, fy: 990, twx: 1760, twy: 1165 },
      { x: 1930, y: 310, fx: 1720, fy: 430, twx: 1760, twy: 255 },
      { x: 350, y: 1110, fx: 560, fy: 990, twx: 520, twy: 1165 }
    ];
    corners.forEach((c, i) => {
      const owner = enabledList[i] || 'Gray';
      addEnt('Castle', owner, c.x, c.y, 1);
      addEnt(i % 2 === 0 ? 'Town' : 'Warcamp', owner, c.fx, c.fy, 1);
      addEnt(factionTowerPick(owner, rng), owner, c.twx, c.twy, 1);
    });

    // 4 Outer Canyon Rim Passes (flank routes + Landmarks!)
    addEnt('GrandMine', 'Gray', 1140, 225, 1);
    addEnt('WatchTower', 'Gray', 1020, 240, 1);
    addEnt('AncientForge', 'Gray', 1140, 1195, 1);
    addEnt('CannonTower', 'Gray', 1260, 1180, 1);
    addEnt('SacredSpring', 'Gray', 475, 710, 1);
    addEnt('FrostTower', 'Gray', 620, 710, 1);
    addEnt('Town', 'Gray', 1805, 710, 1);
    addEnt('ArcaneSpire', 'Gray', 1660, 710, 1);

    // Central Sunken Arcane Basin
    addEnt('MageTower', 'Gray', 1140, 665, 1);
    addEnt('HealTower', 'Gray', 985, 710, 1);
    addEnt('DrumTower', 'Gray', 1295, 710, 1);
    addEnt('Chest', 'Gray', 1085, 765, 1, { gold: 650 });
    addEnt('Ogre', 'Gray', 1195, 765, 1);
    // Rim Canyon Treasure Coves
    addEnt('Chest', 'Gray', 845, 255, 1, { gold: 480 });
    addEnt('Ogre', 'Gray', 875, 282, 1);
    addEnt('Chest', 'Gray', 1435, 1165, 1, { gold: 480 });
    addEnt('Ogre', 'Gray', 1405, 1138, 1);

  } else if(template === 'fjord'){
    // NEW: 13 Shattered Nordic Fjord Islands with Winding Channels, Twin Bridge Chokepoints & Triple Central Isles
    const homeIsles = [
      { x: 380, y: 315, rx: 270, ry: 185, sx: -1, sy: -1 },
      { x: 1900, y: 1105, rx: 270, ry: 185, sx: 1, sy: 1 },
      { x: 1900, y: 315, rx: 270, ry: 185, sx: 1, sy: -1 },
      { x: 380, y: 1105, rx: 270, ry: 185, sx: -1, sy: 1 }
    ];
    homeIsles.forEach((h, i) => {
      islands.push(makeOrganicPolygon(h.x, h.y, h.rx, h.ry, rng, 0.2, 30));
      plateaus.push(makeOrganicPolygon(h.x + h.sx * 45, h.y + h.sy * 25, 118, 82, rng, 0.14, 18));
      const owner = enabledList[i] || 'Gray';
      addEnt('Castle', owner, h.x + h.sx * 68, h.y + h.sy * 35, 1);
      addEnt(i % 2 === 0 ? 'Town' : 'Warcamp', owner, h.x - h.sx * 72, h.y - h.sy * 28, 1);
      addEnt(factionTowerPick(owner, rng), owner, h.x - h.sx * 125, h.y + h.sy * 48, 1);
    });

    // 4 Mid-Fjord Bridgehead Isles (with Strategic Landmarks!)
    const midIsles = [
      { x: 825, y: 355, rx: 148, ry: 108, kind: 'GrandMine', tw: 'FrostTower' },
      { x: 1455, y: 355, rx: 148, ry: 108, kind: 'SacredSpring', tw: 'ArcaneSpire' },
      { x: 825, y: 1065, rx: 148, ry: 108, kind: 'AncientForge', tw: 'CannonTower' },
      { x: 1455, y: 1065, rx: 148, ry: 108, kind: 'Town', tw: 'HealTower' }
    ];
    midIsles.forEach(m => {
      islands.push(makeOrganicPolygon(m.x, m.y, m.rx, m.ry, rng, 0.19, 24));
      addEnt(m.kind, 'Gray', m.x, m.y, 1);
      addEnt(m.tw, 'Gray', m.x + (m.x < 1140 ? 64 : -64), m.y, 1);
    });

    // 3 Central Fjord Chain Islands (West Mage -> Center Citadel -> East Mage)
    islands.push(makeOrganicPolygon(1140, 710, 195, 148, rng, 0.17, 26));
    plateaus.push(makeOrganicPolygon(1140, 705, 118, 84, rng, 0.12, 18));
    addEnt('Castle', 'Gray', 1140, 690, 2);
    addEnt('DrumTower', 'Gray', 1045, 745, 1);
    addEnt('HealTower', 'Gray', 1235, 745, 1);

    islands.push(makeOrganicPolygon(675, 710, 150, 115, rng, 0.19, 22));
    addEnt('MageTower', 'Gray', 675, 710, 1);
    addEnt('Chest', 'Gray', 610, 755, 1, { gold: 520 });
    addEnt('Ogre', 'Gray', 735, 755, 1);

    islands.push(makeOrganicPolygon(1605, 710, 150, 115, rng, 0.19, 22));
    addEnt('MageTower', 'Gray', 1605, 710, 1);
    addEnt('Chest', 'Gray', 1670, 665, 1, { gold: 520 });
    addEnt('Ogre', 'Gray', 1545, 665, 1);

    // 2 North/South Sea Skerries
    islands.push(makeOrganicPolygon(1140, 200, 115, 75, rng, 0.2, 18));
    addEnt('Chest', 'Gray', 1140, 200, 1, { gold: 560 });
    addEnt('Ogre', 'Gray', 1140, 232, 1);

    islands.push(makeOrganicPolygon(1140, 1220, 115, 75, rng, 0.2, 18));
    addEnt('Chest', 'Gray', 1140, 1220, 1, { gold: 560 });
    addEnt('Ogre', 'Gray', 1140, 1188, 1);

  } else {
    // 'continent': Vast Lush Mainland Carved by 3 Inland Lakes + 2 Alpine Mountain Ranges -> 3 Distinct Lanes!
    islands.push(makeOrganicPolygon(1140, 710, 1020, 610, rng, 0.15, 48));
    lakes.push(makeOrganicPolygon(770, 710, 118, 160, rng, 0.17, 22));
    lakes.push(makeOrganicPolygon(1510, 710, 118, 160, rng, 0.17, 22));
    lakes.push(makeOrganicPolygon(1140, 1110, 92, 56, rng, 0.18, 18));
    barriers.push(makeOrganicPolygon(1140, 465, 138, 62, rng, 0.2, 18));
    barriers.push(makeOrganicPolygon(1140, 950, 138, 62, rng, 0.2, 18));

    plateaus.push(makeOrganicPolygon(1140, 710, 225, 152, rng, 0.13, 24));
    plateaus.push(makeOrganicPolygon(1140, 265, 190, 96, rng, 0.13, 20));
    plateaus.push(makeOrganicPolygon(1140, 1215, 175, 86, rng, 0.13, 20));

    const corners = [
      { x: 350,  y: 320 },
      { x: 1930, y: 1100 },
      { x: 1930, y: 320 },
      { x: 350,  y: 1100 }
    ];
    corners.forEach((c, i) => {
      const owner = enabledList[i] || 'Gray';
      const jx = (rng() - 0.5) * 58, jy = (rng() - 0.5) * 42;
      const cx = c.x + jx, cy = c.y + jy;
      addEnt('Castle', owner, cx, cy, 1);
      const midX = cx + (1140 - cx) * 0.36 + (rng() - 0.5) * 35;
      const midY = cy + (710 - cy) * 0.28 + (rng() - 0.5) * 28;
      addEnt(i % 2 === 0 ? 'Town' : 'Warcamp', owner, midX, midY, 1);
      addEnt(factionTowerPick(owner, rng), owner, cx + (1140 - cx) * 0.21, cy + (710 - cy) * 0.45, 1);
    });

    // Central High Citadel & 3-Lane Chokepoints + Strategic Landmarks
    addEnt('MageTower', 'Gray', 1140, 665, 1);
    addEnt('GrandMine', 'Gray', 1140, 255, 1);
    addEnt('AncientForge', 'Gray', 1140, 1215, 1);
    addEnt('SacredSpring', 'Gray', 485, 710, 1);
    addEnt('Warcamp', 'Gray', 1795, 710, 1);
    addEnt('Warcamp', 'Gray', 835, 360, 1);
    addEnt('Town', 'Gray', 1445, 1060, 1);
    addEnt('FrostTower', 'Gray', 985, 625, 1);
    addEnt('DrumTower', 'Gray', 1295, 795, 1);
    addEnt('HealTower', 'Gray', 985, 795, 1);
    addEnt('ArcaneSpire', 'Gray', 1295, 625, 1);
    addEnt('Chest', 'Gray', 1075, 765, 1, { gold: 600 });
    addEnt('Ogre', 'Gray', 1195, 760, 1);
    addEnt('Chest', 'Gray', 595, 485, 1, { gold: 480 });
    addEnt('Ogre', 'Gray', 595, 520, 1);
    addEnt('Chest', 'Gray', 1685, 935, 1, { gold: 480 });
    addEnt('Ogre', 'Gray', 1685, 900, 1);
  }

  const bp = {
    id: 'map_' + seed,
    name: `${TEMPLATES[template]?.name || '自定义地图'} #${String(seed).slice(-4)}`,
    seed,
    template,
    biome,
    isClassic: false,
    dynamicEvents: true,
    width: WORLD_W,
    height: WORLD_H,
    islands,
    plateaus,
    lakes,
    barriers,
    forests: [],
    entities,
    edges: [],
    props: [],
    factionConfigs: configs
  };
  bp.edges = buildNaturalRoadEdges(entities, bp);
  // Generate 6-8 tactical roadside Forest Cover Groves so squads fighting along wooded roads gain real cover!
  const entMap = new Map(entities.map(e => [e.uid, e]));
  const forestCandidates = [];
  for(const [u1, u2] of bp.edges){
    const a = entMap.get(u1), b = entMap.get(u2);
    if(!a || !b) continue;
    const mx = Math.round((a.x + b.x) / 2), my = Math.round((a.y + b.y) / 2);
    if(!isOnLand(bp, mx, my)) continue;
    if(plateaus.some(pl => pointInPolygon(mx, my, pl.points))) continue;
    if(entities.some(e => Math.hypot(e.x - mx, e.y - my) < 92)) continue;
    forestCandidates.push({ x: mx, y: my, r: 64 + Math.round(rng() * 18) });
  }
  for(const fc of forestCandidates){
    if(bp.forests.length >= 7) break;
    if(bp.forests.some(f => Math.hypot(f.x - fc.x, f.y - fc.y) < 190)) continue;
    if(rng() < 0.58) bp.forests.push(fc);
  }
  bp.props = scatterProps(bp, rng);
  return bp;
}

function buildNaturalRoadEdges(entities, bp = null){
  const nodes = entities.filter(e => e.kind !== 'Ogre');
  if(nodes.length < 2) return [];
  const d2 = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.42);
  const barriers = bp?.barriers || [];
  const lakes = bp?.lakes || [];
  const edgePenalty = (a, b) => {
    let p = 0;
    if(barriers.length && segmentIntersectsPolys(a, b, barriers, 0.88)) p += 1500;
    if(lakes.length && segmentIntersectsPolys(a, b, lakes, 0.82)) p += 520;
    return p;
  };

  const edgeSet = new Set();
  const edges = [];
  const addEdge = (a, b) => {
    if(a.uid === b.uid) return;
    const key = a.uid < b.uid ? `${a.uid}|${b.uid}` : `${b.uid}|${a.uid}`;
    if(edgeSet.has(key)) return;
    edgeSet.add(key);
    edges.push([a.uid, b.uid]);
  };

  // Phase A: Terrain-aware Prim MST (winds around mountain barriers & lakes while guaranteeing 100% connectivity)
  const visited = new Set([nodes[0].uid]);
  while(visited.size < nodes.length){
    let best = null;
    for(const a of nodes){
      if(!visited.has(a.uid)) continue;
      for(const b of nodes){
        if(visited.has(b.uid)) continue;
        const d = d2(a, b) + edgePenalty(a, b);
        if(!best || d < best.d) best = { a, b, d };
      }
    }
    if(!best) break;
    visited.add(best.b.uid);
    addEdge(best.a, best.b);
  }

  // Phase B: Terrain-aware Gabriel tactical loops (respects mountain walls so passes & chokepoints stay real!)
  for(let i = 0; i < nodes.length; i++){
    for(let j = i + 1; j < nodes.length; j++){
      const a = nodes[i], b = nodes[j];
      const distAB = d2(a, b);
      if(distAB > 690) continue;
      if(a.kind === 'Chest' && b.kind === 'Chest') continue;
      if(barriers.length && segmentIntersectsPolys(a, b, barriers, 0.88)) continue;
      if(lakes.length && distAB > 340 && segmentIntersectsPolys(a, b, lakes, 0.82)) continue;
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const r = distAB * 0.45;
      let blocked = false;
      for(let k = 0; k < nodes.length; k++){
        if(k === i || k === j) continue;
        if(d2(nodes[k], { x: mx, y: my }) < r){ blocked = true; break; }
      }
      if(!blocked) addEdge(a, b);
    }
  }
  return edges;
}

function scatterProps(bp, rng){
  if(bp.isClassic) return [];
  const props = [];
  const biome = BIOMES[bp.biome] || BIOMES.emerald;
  const entMap = new Map(bp.entities.map(e => [e.uid, e]));

  const isClear = (x, y, entClear = 94, roadClear = 36, propClear = 24) => {
    if(x < 68 || x > bp.width - 68 || y < 68 || y > bp.height - 68) return false;
    if(!isOnLand(bp, x, y)) return false;
    if(!isOnLand(bp, x + 20, y) || !isOnLand(bp, x - 20, y) || !isOnLand(bp, x, y + 16) || !isOnLand(bp, x, y - 16)) return false;
    for(const e of bp.entities){
      if(Math.hypot(e.x - x, e.y - y) < entClear) return false;
    }
    for(const [u1, u2] of bp.edges){
      const a = entMap.get(u1), b = entMap.get(u2);
      if(a && b && pointSegDist(x, y, a.x, a.y, b.x, b.y) < roadClear) return false;
    }
    for(const p of props){
      if(Math.hypot(p.x - x, p.y - y) < propClear) return false;
    }
    return true;
  };

  // 0. Impassable Alpine Barrier Ridges (dense visual mountain peaks defining natural passes!)
  for(const bar of (bp.barriers || [])){
    const count = 7 + Math.floor(rng() * 4);
    for(let k = 0; k < count; k++){
      const ang = (k / count) * Math.PI * 2 + rng() * 0.5;
      const rad = 0.25 + rng() * 0.62;
      const mx = bar.cx + Math.cos(ang) * bar.rx * rad;
      const my = bar.cy + Math.sin(ang) * bar.ry * rad;
      if(isClear(mx, my, 82, 30, 22)){
        props.push({ kind: 'mountain', x: Math.round(mx), y: Math.round(my), scale: Number((1.05 + rng() * 0.52).toFixed(2)) });
      }
    }
    if(isClear(bar.cx, bar.cy, 82, 30, 18)){
      props.push({ kind: 'mountain', x: Math.round(bar.cx), y: Math.round(bar.cy), scale: 1.48 });
    }
  }

  // 1. Secondary Mountain Ridges (clustered 2-4 peaks)
  for(let r = 0; r < 24; r++){
    const cx = 110 + rng() * (bp.width - 220);
    const cy = 110 + rng() * (bp.height - 220);
    if(!isClear(cx, cy, 114, 44, 46)) continue;
    const count = 2 + Math.floor(rng() * 3);
    for(let k = 0; k < count; k++){
      const mx = cx + (rng() - 0.5) * 74;
      const my = cy + (rng() - 0.5) * 46;
      if(isClear(mx, my, 102, 40, 26)){
        props.push({ kind: 'mountain', x: Math.round(mx), y: Math.round(my), scale: Number((0.88 + rng() * 0.48).toFixed(2)) });
      }
    }
  }

  // 2. Dense Organic Forest Groves (clusters of 4-8 biome trees + bushes)
  for(let g = 0; g < 54; g++){
    const cx = 90 + rng() * (bp.width - 180);
    const cy = 90 + rng() * (bp.height - 180);
    if(!isClear(cx, cy, 94, 38, 30)) continue;
    const count = 4 + Math.floor(rng() * 5);
    for(let k = 0; k < count; k++){
      const tx = cx + (rng() - 0.5) * 88;
      const ty = cy + (rng() - 0.5) * 58;
      if(isClear(tx, ty, 86, 34, 19)){
        const kind = k === count - 1 && rng() < 0.4 ? (biome.id === 'nordic' ? 'crystal' : 'bush') : biome.tree;
        props.push({ kind, x: Math.round(tx), y: Math.round(ty), scale: Number((0.76 + rng() * 0.44).toFixed(2)) });
      }
    }
  }

  // 3. Scattered Rocks, Crystals, Wildflowers & Grass Tufts
  const scatterKinds = [biome.tree, 'rock', 'tuft', 'tuft', biome.id === 'nordic' ? 'crystal' : 'flower', 'bush'];
  for(let i = 0; i < 280; i++){
    const x = 75 + rng() * (bp.width - 150);
    const y = 75 + rng() * (bp.height - 150);
    const kind = scatterKinds[Math.floor(rng() * scatterKinds.length)];
    const minEnt = (kind === 'tuft' || kind === 'flower') ? 62 : 84;
    const minRoad = (kind === 'tuft' || kind === 'flower') ? 24 : 34;
    if(!isClear(x, y, minEnt, minRoad, 17)) continue;
    props.push({
      kind,
      x: Math.round(x),
      y: Math.round(y),
      scale: Number((0.72 + rng() * 0.44).toFixed(2))
    });
  }

  props.sort((a, b) => a.y - b.y);
  return props;
}

function pointSegDist(px, py, x1, y1, x2, y2){
  const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy;
  if(!len2) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function curvedRoadPoints(a, b, seedNum){
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const sign = (seedNum % 2 === 0 ? 1 : -1);
  const arch = sign * Math.min(38, len * 0.095);
  const sWave = ((seedNum % 3) - 1) * Math.min(20, len * 0.045);
  const steps = Math.max(10, Math.min(24, Math.round(len / 32)));
  const pts = [];
  for(let i = 0; i <= steps; i++){
    const t = i / steps;
    const bend = Math.sin(t * Math.PI) * arch + Math.sin(t * Math.PI * 2) * sWave;
    pts.push({
      x: a.x + dx * t + nx * bend,
      y: a.y + dy * t + ny * bend
    });
  }
  return pts;
}

function compileBlueprint(bp){
  if(bp.isClassic){
    const nodes = [];
    let maxLoc = 0;
    for(const e of bp.entities){
      if(e.locationNum != null && e.locationNum > maxLoc) maxLoc = e.locationNum;
    }
    let nextLoc = maxLoc + 1;
    const usedLocs = new Set();

    for(const e of bp.entities){
      if(e.kind === 'Chest'){
        nodes.push({ markerClass: 'NodeChestClass', x: e.x, y: e.y, gold: e.gold || 500 });
        continue;
      }
      if(e.kind === 'Ogre'){
        nodes.push({ markerClass: 'NodeDefenderOgreClass', x: e.x, y: e.y });
        continue;
      }
      const markerKind = e.kind === 'Warcamp' ? 'Camp' : e.kind;
      const owner = e.owner || 'Gray';
      const myLoc = e.locationNum != null ? e.locationNum : nextLoc++;
      usedLocs.add(myLoc);
      nodes.push({
        markerClass: `Node${markerKind}${owner}Class`,
        x: e.x,
        y: e.y,
        locationNum: myLoc,
        level: e.level || 1,
        name: e.name || null
      });
      // For any newly placed structure in Editor (not originally in classicSlots), auto-add build slots
      if(!e.isNativeStruct){
        const slotCount = e.kind === 'Castle' ? 3 : (e.kind === 'Town' || e.kind === 'Warcamp') ? 2 : e.kind === 'MageTower' ? 1 : 0;
        for(let s = 0; s < slotCount; s++){
          const ang = -Math.PI * 0.78 + s * (slotCount === 3 ? 0.56 : 0.78);
          nodes.push({
            markerClass: 'NodeBuildHereClass',
            x: Math.round(Math.max(40, Math.min(bp.width - 40, e.x + Math.cos(ang) * 56))),
            y: Math.round(Math.max(40, Math.min(bp.height - 40, e.y + Math.sin(ang) * 38))),
            locationNum: myLoc
          });
        }
      }
    }
    for(const sl of (bp.classicSlots || [])){
      if(usedLocs.has(sl.locationNum)){
        nodes.push({ markerClass: 'NodeBuildHereClass', x: sl.x, y: sl.y, locationNum: sl.locationNum });
      }
    }

    // Preserve exact original SWF road graph & waypoints, and attach any newly added editor structures!
    const roads = bp.classicRoads ? structuredClone(bp.classicRoads) : { points: [], edges: [] };
    if(roads.points?.length){
      for(const e of bp.entities){
        if(e.kind === 'Ogre' || e.isNativeStruct) continue;
        // Connect newly added entities to the nearest classic road point so armies can reach them
        let bestIdx = 0, bestD = Infinity;
        roads.points.forEach((pt, idx) => {
          const d = Math.hypot(pt.x - e.x, pt.y - e.y);
          if(d < bestD){ bestD = d; bestIdx = idx; }
        });
        if(bestD > 35){
          const newIdx = roads.points.length;
          roads.points.push({ x: e.x, y: e.y + 12 });
          roads.edges.push([bestIdx, newIdx]);
          if(roads.paths){
            const seg = curvedRoadPoints(roads.points[bestIdx], roads.points[newIdx], newIdx);
            roads.paths[`${bestIdx}:${newIdx}`] = seg;
            roads.paths[`${newIdx}:${bestIdx}`] = seg.slice().reverse();
          }
        }
      }
    }

    return {
      width: bp.width,
      height: bp.height,
      level: bp.nativeLevel,
      nativeLevel: bp.nativeLevel,
      skirmish: true,
      isClassic: true,
      sandboxBlueprint: bp,
      bridges: [],
      nodes,
      roads,
      grid: bp.classicGrid || null
    };
  }

  const nodes = [];
  const entIndex = new Map();
  const roadPoints = [];
  let locId = 1;

  for(const e of bp.entities){
    if(e.kind === 'Chest'){
      nodes.push({ markerClass: 'NodeChestClass', x: e.x, y: e.y, gold: e.gold || 500 });
      entIndex.set(e.uid, roadPoints.length);
      roadPoints.push({ x: e.x, y: e.y });
      continue;
    }
    if(e.kind === 'Ogre'){
      nodes.push({ markerClass: 'NodeDefenderOgreClass', x: e.x, y: e.y });
      continue;
    }
    const markerKind = e.kind === 'Warcamp' ? 'Camp' : e.kind;
    const owner = e.owner || 'Gray';
    const myLoc = locId++;
    nodes.push({
      markerClass: `Node${markerKind}${owner}Class`,
      x: e.x,
      y: e.y,
      locationNum: myLoc,
      level: e.level || 1,
      name: e.name || null
    });
    entIndex.set(e.uid, roadPoints.length);
    roadPoints.push({ x: e.x, y: e.y + 18 });

    const slotCount = e.kind === 'Castle' ? 3 : (e.kind === 'Town' || e.kind === 'Warcamp') ? 2 : e.kind === 'MageTower' ? 1 : 0;
    if(slotCount > 0){
      const baseAngle = e.y < 260 ? Math.PI * 0.25 : -Math.PI * 0.78;
      const spread = slotCount === 3 ? 0.56 : 0.78;
      for(let s = 0; s < slotCount; s++){
        const ang = baseAngle + s * spread;
        const sx = Math.max(60, Math.min(bp.width - 60, e.x + Math.cos(ang) * 82));
        const sy = Math.max(60, Math.min(bp.height - 60, e.y + Math.sin(ang) * 52));
        nodes.push({
          markerClass: 'NodeBuildHereClass',
          x: Math.round(sx),
          y: Math.round(sy),
          locationNum: myLoc,
          presetType: e.presetSlots?.[s] || null
        });
      }
    }
  }

  const roadEdges = [];
  const paths = {};
  const bridges = [];
  let edgeSerial = 1;
  for(const [u1, u2] of bp.edges){
    const i1 = entIndex.get(u1), i2 = entIndex.get(u2);
    if(i1 == null || i2 == null || i1 === i2) continue;
    const a = roadPoints[i1], b = roadPoints[i2];
    const pts = curvedRoadPoints(a, b, edgeSerial++);
    roadEdges.push([i1, i2]);
    paths[`${i1}:${i2}`] = pts;
    paths[`${i2}:${i1}`] = pts.slice().reverse();

    let bridgeStart = null;
    for(let k = 0; k < pts.length; k++){
      const overWater = !isOnLand(bp, pts[k].x, pts[k].y);
      if(overWater && bridgeStart === null) bridgeStart = Math.max(0, k - 1);
      else if(!overWater && bridgeStart !== null){
        bridges.push(pts.slice(bridgeStart, k + 1));
        bridgeStart = null;
      }
    }
    if(bridgeStart !== null) bridges.push(pts.slice(bridgeStart));
  }

  return {
    width: bp.width,
    height: bp.height,
    skirmish: true,
    sandboxBlueprint: bp,
    bridges,
    nodes,
    roads: { points: roadPoints, edges: roadEdges, paths }
  };
}

const STORAGE_KEY = 'takeover_modern_custom_maps_v2';
function loadSavedMaps(){
  try{
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  }catch{ return []; }
}
function saveCustomMap(bp){
  const list = loadSavedMaps().filter(m => m.id !== bp.id);
  const copy = structuredClone(bp);
  copy.savedAt = new Date().toLocaleString();
  list.unshift(copy);
  try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 16))); }catch{}
  return list;
}
function deleteSavedMap(id){
  const list = loadSavedMaps().filter(m => m.id !== id);
  try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); }catch{}
  return list;
}

const api = {
  WORLD_W, WORLD_H, ALL_FACTIONS, TEMPLATES, CLASSIC_MAPS, BIOMES,
  defaultFactionConfigs, generateMap, buildClassicMap, buildNaturalRoadEdges, scatterProps,
  compileBlueprint, isOnLand, makeOrganicPolygon,
  loadSavedMaps, saveCustomMap, deleteSavedMap
};
if(typeof module !== 'undefined') module.exports = api;
else root.SandboxMapGen = api;
})(typeof window !== 'undefined' ? window : globalThis);
