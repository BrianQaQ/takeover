/* Modern HiDPI Widescreen Renderer: Finished-Game Cartography, 5 Support Towers, Elite Unit FX & Minimap */
(function(root){
'use strict';

const FACTION_THEME = {
  Green:  { main: '#45d46e', dark: '#1a5c32', light: '#a8f7be', tint: 'rgba(72, 212, 108, 0.17)', border: '#6df08e', label: '翡翠' },
  Red:    { main: '#f05242', dark: '#6e1912', light: '#ffaba1', tint: 'rgba(240, 82, 66, 0.18)',  border: '#ff7b6b', label: '赤焰' },
  Blue:   { main: '#38bdf8', dark: '#144c75', light: '#a6e4ff', tint: 'rgba(56, 189, 248, 0.18)', border: '#7dd3fc', label: '凛冬' },
  Purple: { main: '#b87cff', dark: '#462178', light: '#e0c2ff', tint: 'rgba(184, 124, 255, 0.19)',border: '#d0a3ff', label: '黑暗' },
  Gray:   { main: '#94a3b8', dark: '#334155', light: '#e2e8f0', tint: 'rgba(148, 163, 184, 0.08)',border: '#cbd5e1', label: '中立' }
};

// Dynamic territory environment themes when a faction occupies a castle, town, mage tower, or defensive tower
const FACTION_BIOME = {
  Green: {
    groundCore: 'rgba(104, 184, 62, 0.72)',
    groundMid:  'rgba(74, 148, 46, 0.40)',
    speck:      'rgba(254, 240, 138, 0.42)',
    wave:       '#6df08e',
    mtnShade:   '#536b4f', mtnLit: '#7da16b', mtnCap: 'rgba(236, 252, 203, 0.52)',
    rock:       '#657a5d', bush: '#3e8c2c', tuft: 'rgba(54, 122, 34, 0.68)'
  },
  Red: {
    groundCore: 'rgba(176, 94, 48, 0.76)',
    groundMid:  'rgba(136, 62, 34, 0.44)',
    speck:      'rgba(251, 146, 60, 0.36)',
    wave:       '#fb923c',
    mtnShade:   '#592c21', mtnLit: '#944a32', mtnCap: 'rgba(255, 168, 92, 0.56)',
    rock:       '#8c4b32', bush: '#a84724', tuft: 'rgba(148, 72, 32, 0.65)'
  },
  Blue: {
    groundCore: 'rgba(208, 232, 248, 0.84)',
    groundMid:  'rgba(146, 196, 230, 0.48)',
    speck:      'rgba(255, 255, 255, 0.56)',
    wave:       '#7dd3fc',
    mtnShade:   '#627f99', mtnLit: '#9dbbd4', mtnCap: '#f5fbff',
    rock:       '#86a1b8', bush: '#4e8780', tuft: 'rgba(235, 248, 255, 0.72)'
  },
  Purple: {
    groundCore: 'rgba(72, 50, 104, 0.80)',
    groundMid:  'rgba(48, 34, 74, 0.48)',
    speck:      'rgba(192, 132, 252, 0.36)',
    wave:       '#c084fc',
    mtnShade:   '#2b223d', mtnLit: '#4b3b69', mtnCap: 'rgba(196, 165, 255, 0.42)',
    rock:       '#433859', bush: '#4a3566', tuft: 'rgba(116, 86, 158, 0.68)'
  }
};

class ModernRenderer {
  constructor(canvas){
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.dpr = 1;
    this.viewW = 1280;
    this.viewH = 720;
    this.camera = { x: 1050, y: 660, zoom: 0.72, minZoom: 0.36, maxZoom: 2.5 };
    this.animCache = new root.AnimationCache(() => new Image(), root.GAME_DATA.sprites, { budget: 128 * 1024 * 1024, concurrency: 6 });
    this.statusCache = new root.NativeStatusArt.FrameCache(() => document.createElement('canvas'), root.GAME_DATA.sprites);
    root.NativeMaps = root.NativeMaps || {};
    this.nativeTerrainCache = root.TerrainCache ? new root.TerrainCache(() => document.createElement('canvas'), root.NativeMapBounds || {}, 3) : null;
    this.nativeTerrainWorld = null;
    this.requestedNativeMaps = new Set();
    window.addEventListener('native-map-ready', () => this.invalidateTerrain());
    this.terrainCanvas = document.createElement('canvas');
    this.terrainKey = '';
    this.waterSparkles = [];
    this.weatherSeeds = Array.from({ length: 26 }, (_, i) => ({
      rx: (i * 0.3719) % 1,
      ry: (i * 0.6180) % 1,
      spd: 0.65 + (i % 5) * 0.18,
      phase: i * 1.37,
      size: 1.6 + (i % 3) * 0.85
    }));
    this.unitFormationCache = new Map();
    this.unitVisualKeys = new Map();
    this.warmedKeys = new Set();
    this.badgeLayoutCache = null;
    this.renderFrameId = 0;
    this.resolvedPoses = new Map();
    this.resolvedPoseBattle = null;
    this.buildingVisuals = new Map();
    this.buildingVisualBattle = null;
    this.moraleVisuals = new Map();
    this.moraleVisualBattle = null;
    this.actionVisuals = new Map();
    this.actionVisualBattle = null;
    this.perfMode = 'balanced';

    // Native Takeover UI & Projectile Atlases + Authentic Hand-Painted Custom Building Sprites
    this.uiAtlasImg = new Image();
    this.uiAtlasImg.src = 'assets/takeover/ui/atlases/native-render-ui.webp';
    this.healthAtlasImg = new Image();
    this.healthAtlasImg.src = 'assets/takeover/ui/atlases/badge-health.webp';
    this.feedbackAtlasImg = new Image();
    this.feedbackAtlasImg.src = root.NativeFeedbackDelivery || 'assets/takeover/ui/atlases/native-feedback.webp';
    this.customBuildingImgs = {};
    for(const key of ['WatchTower','FrostTower','CannonTower','HealTower','DrumTower','ArcaneSpire','AncientForge','SacredSpring','GrandMine','TowerRuins']){
      const im = new Image();
      im.src = `assets/takeover/custom-buildings/${key}.png`;
      this.customBuildingImgs[key] = im;
    }
  }

  resize(){
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const cap = this.perfMode === 'ultra' ? 2 : 1.25;
    this.dpr = Math.min(cap, window.devicePixelRatio || 1);
    this.viewW = Math.max(320, Math.round(rect.width));
    this.viewH = Math.max(240, Math.round(rect.height));
    const pw = Math.round(this.viewW * this.dpr);
    const ph = Math.round(this.viewH * this.dpr);
    if(this.canvas.width !== pw || this.canvas.height !== ph){
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'low';
  }

  fitWorld(worldW = 2280, worldH = 1420, insets = {}){
    this.resize();
    const left = insets.left || 20, right = insets.right || 20, top = insets.top || 60, bottom = insets.bottom || 20;
    const availW = Math.max(260, this.viewW - left - right);
    const availH = Math.max(200, this.viewH - top - bottom);
    const maxFitZoom = worldW <= 900 ? 1.85 : 1.35;
    const zoom = Math.max(this.camera.minZoom, Math.min(maxFitZoom, Math.min(availW / worldW, availH / worldH)));
    this.camera.zoom = zoom;
    const offsetScreenX = (left - right) / 2;
    const offsetScreenY = (top - bottom) / 2;
    this.camera.x = worldW / 2 - offsetScreenX / zoom;
    this.camera.y = worldH / 2 - offsetScreenY / zoom;
  }

  screenToWorld(clientX, clientY){
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - this.viewW / 2) / this.camera.zoom + this.camera.x,
      y: (sy - this.viewH / 2) / this.camera.zoom + this.camera.y
    };
  }

  worldToScreen(wx, wy){
    return {
      x: (wx - this.camera.x) * this.camera.zoom + this.viewW / 2,
      y: (wy - this.camera.y) * this.camera.zoom + this.viewH / 2
    };
  }

  zoomAt(clientX, clientY, factor, worldW = 2100, worldH = 1320){
    const before = this.screenToWorld(clientX, clientY);
    this.camera.zoom = Math.max(this.camera.minZoom, Math.min(this.camera.maxZoom, this.camera.zoom * factor));
    const after = this.screenToWorld(clientX, clientY);
    this.camera.x = Math.max(-120, Math.min(worldW + 120, this.camera.x + (before.x - after.x)));
    this.camera.y = Math.max(-120, Math.min(worldH + 120, this.camera.y + (before.y - after.y)));
  }

  panByScreen(dx, dy, worldW = 2100, worldH = 1320){
    this.camera.x = Math.max(-140, Math.min(worldW + 140, this.camera.x - dx / this.camera.zoom));
    this.camera.y = Math.max(-140, Math.min(worldH + 140, this.camera.y - dy / this.camera.zoom));
  }

  centerOn(wx, wy, worldW = 2100, worldH = 1320){
    this.camera.x = Math.max(-100, Math.min(worldW + 100, wx));
    this.camera.y = Math.max(-100, Math.min(worldH + 100, wy));
  }

  // =========================================================
  // Original Sprite & Pivot Helpers
  // =========================================================

  img(key){ return this.animCache.get(key); }

  drawUIAtlas(ctx, key, x, y, w, h = w){
    const rect = root.NativeRenderUI?.[key];
    if(!rect || !this.uiAtlasImg.complete || !this.uiAtlasImg.naturalWidth) return false;
    ctx.drawImage(this.uiAtlasImg, rect.x, rect.y, rect.w, rect.h, x - w / 2, y - h / 2, w, h);
    return true;
  }

  drawHealthMask(ctx, hpRatio, x, y, size){
    if(!this.healthAtlasImg.complete || !this.healthAtlasImg.naturalWidth) return false;
    const health = Math.min(100, Math.max(1, 101 - Math.floor(100 * hpRatio)));
    const n = health - 1;
    ctx.drawImage(this.healthAtlasImg, (n % 10) * 40, Math.floor(n / 10) * 40, 40, 40, x - size / 2, y - size / 2, size, size);
    return true;
  }

  drawFeedbackSprite(ctx, key, x, y, scale = 1, angle = 0){
    const rect = root.NativeFeedbackArt?.[key];
    if(!rect || !this.feedbackAtlasImg.complete || !this.feedbackAtlasImg.naturalWidth) return false;
    ctx.save();
    ctx.translate(x, y);
    if(angle) ctx.rotate(angle);
    const px = rect.pivot?.[0] ?? rect.w / 2;
    const py = rect.pivot?.[1] ?? rect.h / 2;
    ctx.drawImage(this.feedbackAtlasImg, rect.x, rect.y, rect.w, rect.h, -px * scale, -py * scale, rect.w * scale, rect.h * scale);
    ctx.restore();
    return true;
  }

  drawSprite(ctx, key, x, y, scale = 1, frame = 0, tone = null){
    const meta = root.GAME_DATA.sprites[key];
    if(!meta) return false;
    const im = this.img(key);
    if(!im.complete || !im.naturalWidth) return false;
    frame = Math.max(0, Math.floor(frame)) % meta.frames;
    const sx = (frame % meta.cols) * meta.fw;
    const sy = Math.floor(frame / meta.cols) * meta.fh;
    const pivot = root.MoraleRuntime?.pivots?.[key] || root.NativeFeedback?.pivots?.[key] || root.UnitPivots?.[key] || root.BuildingPivots?.[key] || root.SpellPivots?.[key] || root.NativeUnitAnimation?.pivots?.[key];
    const tinted = tone && this.statusCache.get(key, frame, im, tone);
    ctx.drawImage(
      tinted || im,
      tinted ? 0 : sx, tinted ? 0 : sy, meta.fw, meta.fh,
      x - (pivot?.[0] ?? meta.fw / 2) * scale,
      y - (pivot?.[1] ?? meta.fh / 2) * scale,
      meta.fw * scale, meta.fh * scale
    );
    return true;
  }

  buildingArtKey(b){
    const type = b.visualType || b.type;
    const owner = b.owner === 'Gray' ? 'Purple' : b.owner;
    return type + owner + (b.ruined ? (type === 'MageTower' ? 'Razed' : 'Raze') : '') + 'Class';
  }

  warmSpritesForBattle(battle){
    const newlyNeeded = [];
    const consider = k => {
      if(k && !this.warmedKeys.has(k) && root.GAME_DATA.sprites[k]){
        this.warmedKeys.add(k);
        newlyNeeded.push(k);
      }
    };
    consider('BuildHereTopClass'); consider('ChestClass'); consider('BuildingRizeEffectClass');
    consider('ExplosionClass'); consider('CraterFromExplosionClass'); consider('goldMessageClass');
    consider('GoldStarIconClass'); consider('SilverStarIconClass');
    for(const k of (root.MoraleRuntime?.keys || [])) consider(k);
    for(const a of Object.values(root.NativeFeedback?.actions || {})) consider(a.key);
    for(const b of battle.buildings){
      if(!root.Conquest.TOWER_SPECS[b.type] && !root.Conquest.LANDMARK_SPECS?.[b.type]){
        const k = this.buildingArtKey(b);
        consider(k);
        consider(k.replace('Class', 'AnimClass'));
      }
    }
    for(const s of battle.slots){
      if(s.type && ['mine', 'farm', 'obelisk'].includes(s.type)){
        const home = battle.building(s.parent);
        if(home){
          const sk = { mine: 'Mine', farm: 'Village', obelisk: 'Obelisk' }[s.type] + (home.owner === 'Gray' ? 'Purple' : home.owner) + 'Class';
          consider(sk);
          consider(sk.replace('Class', 'AnimClass'));
        }
      }
    }
    for(const u of battle.units){
      if(!u.record) continue;
      const p = root.UnitArt.prefix(u.record);
      for(const d of ['Down', 'Right', 'Left', 'Up']){
        consider(p + d + '_Go');
        consider(p + d + '_Attack');
        consider(p + d + '_Die');
      }
      consider(root.UnitArt.icon(u.record));
    }
    for(const e of battle.effects) if(e.fx) consider(e.fx);
    if(newlyNeeded.length){
      this.animCache.pin(this.warmedKeys);
      this.animCache.warm(newlyNeeded);
    }
  }

  // =========================================================
  // Finished-Game-Grade Pre-baked Terrain Canvas (Zero Per-Frame Cost!)
  // =========================================================

  invalidateTerrain(){ this.terrainKey = ''; }

  loadNativeMap(level){
    if(level == null) return;
    if(level === 'highlands'){
      root.HighlandsTerrain?.load?.();
      return;
    }
    if(root.NativeMaps?.[level] || this.requestedNativeMaps.has(level)) return;
    this.requestedNativeMaps.add(level);
    const s = document.createElement('script');
    s.src = `assets/takeover/maps/level-${level}.js`;
    s.onerror = () => { this.requestedNativeMaps.delete(level); s.remove(); };
    document.head.appendChild(s);
  }

  ensureTerrainCache(bp, compiled, battleBuildings){
    if(bp.isClassic && bp.nativeLevel != null){
      const ownerCode = { Red: 0, Green: 1, Blue: 2, Purple: 3 };
      const owners = {};
      if(battleBuildings){
        for(const b of battleBuildings){
          if(b.location != null){
            const c = b.captureOwner || b.owner;
            if(ownerCode[c] != null) owners[b.location] = ownerCode[c];
          }
        }
      } else {
        for(const e of bp.entities){
          if(e.locationNum != null && ownerCode[e.owner] != null) owners[e.locationNum] = ownerCode[e.owner];
        }
      }
      const ownersKey = Object.entries(owners).sort(([a], [b]) => Number(a) - Number(b)).map(([k, v]) => `${k}:${v}`).join(',');
      const native = root.NativeMaps?.[bp.nativeLevel];
      const key = `classic:${bp.nativeLevel}:${native ? 1 : 0}:${ownersKey}`;
      if(this.terrainKey === key && this.terrainCanvas.width === bp.width) return;

      const c = this.terrainCanvas;
      c.width = bp.width;
      c.height = bp.height;
      const g = c.getContext('2d');
      this.waterSparkles = [];

      if(!native){
        this.loadNativeMap(bp.nativeLevel);
        this.nativeTerrainWorld = null;
        g.fillStyle = bp.nativeLevel === 'highlands' ? '#132638' : '#266d87';
        g.fillRect(0, 0, bp.width, bp.height);
        // Clean loading shimmer & road preview while native map script streams (<60ms locally)
        g.strokeStyle = 'rgba(214, 190, 148, 0.55)';
        g.lineWidth = 8;
        g.lineCap = 'round';
        for(const [a, b] of (compiled?.roads?.edges || [])){
          const pa = compiled.roads.points[a], pb = compiled.roads.points[b];
          if(!pa || !pb) continue;
          g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke();
        }
        return;
      }

      this.terrainKey = key;
      this.nativeTerrainWorld = this.nativeTerrainCache
        ? this.nativeTerrainCache.get(bp.nativeLevel, native, owners, bp.width, bp.height)
        : null;
      g.fillStyle = bp.nativeLevel === 'highlands' ? '#0f1f30' : '#4fa8c2';
      g.fillRect(0, 0, bp.width, bp.height);
      if(this.nativeTerrainWorld){
        g.drawImage(this.nativeTerrainWorld.canvas, this.nativeTerrainWorld.left, this.nativeTerrainWorld.top);
      }
      return;
    }

    this.nativeTerrainWorld = null;
    let ownersKey = 'edit';
    if(battleBuildings){
      ownersKey = '';
      for(let i = 0; i < battleBuildings.length; i++){
        const b = battleBuildings[i];
        const stage = !b.ruined ? 2 : (b.captureOwner ? (b.hp >= b.maxHp * 0.5 ? 1 : 0) : -1);
        ownersKey += b.id + ':' + (b.captureOwner || b.owner) + ':' + stage + ',';
      }
    } else {
      ownersKey = 'edit:' + bp.entities.map(e => `${e.uid}:${e.owner}:${e.kind}`).join(',');
    }
    const key = `${bp.id}:${bp.biome}:${bp.islands.length}:${(bp.plateaus || []).length}:${(bp.lakes || []).length}:${(bp.barriers || []).length}:${(bp.forests || []).length}:${bp.entities.length}:${bp.edges.length}:${ownersKey}`;
    if(this.terrainKey === key && this.terrainCanvas.width === bp.width) return;
    this.terrainKey = key;

    // Precompute ocean shimmer spots once per rebuild
    this.waterSparkles = [];
    for(let i = 0; i < 34; i++){
      const wx = ((i * 251 + 91) % (bp.width - 120)) + 60;
      const wy = ((i * 173 + 67) % (bp.height - 120)) + 60;
      if(!root.SandboxMapGen.isOnLand(bp, wx, wy)){
        this.waterSparkles.push({ x: wx, y: wy, phase: i * 0.85 });
      }
    }

    const c = this.terrainCanvas;
    c.width = bp.width;
    c.height = bp.height;
    const g = c.getContext('2d');
    const bio = root.SandboxMapGen.BIOMES[bp.biome] || root.SandboxMapGen.BIOMES.emerald;

    // 1. Seamless Multi-Stop Bathymetric Ocean Backdrop (fades to exact bio.waterDeep inside canvas bounds!)
    g.fillStyle = bio.waterDeep;
    g.fillRect(0, 0, bp.width, bp.height);
    const seaGrad = g.createRadialGradient(bp.width * 0.5, bp.height * 0.5, 90, bp.width * 0.5, bp.height * 0.5, Math.min(bp.width, bp.height) * 0.49);
    seaGrad.addColorStop(0, bio.waterShallow);
    seaGrad.addColorStop(0.55, bio.waterMid || bio.waterShallow);
    seaGrad.addColorStop(1, bio.waterDeep);
    g.fillStyle = seaGrad;
    g.fillRect(0, 0, bp.width, bp.height);

    const traceSmooth = (pts, offsetY = 0) => {
      if(!pts || !pts.length) return;
      g.beginPath();
      const fmX = (pts[pts.length - 1].x + pts[0].x) / 2;
      const fmY = (pts[pts.length - 1].y + pts[0].y) / 2 + offsetY;
      g.moveTo(fmX, fmY);
      for(let i = 0; i < pts.length; i++){
        const next = pts[(i + 1) % pts.length];
        g.quadraticCurveTo(pts[i].x, pts[i].y + offsetY, (pts[i].x + next.x) / 2, (pts[i].y + next.y) / 2 + offsetY);
      }
      g.closePath();
    };

    // 2. Stepped Shallow Shelf, Foam Rings & 3D Coastal Cliffs
    for(const isl of bp.islands){
      g.save();
      // Deep drop shadow into sea
      traceSmooth(isl.points, 28);
      g.fillStyle = 'rgba(2, 10, 22, 0.36)';
      g.fill();

      // Outer shallow shelf band
      traceSmooth(isl.points, 12);
      g.strokeStyle = bio.waterShallow;
      g.globalAlpha = 0.42;
      g.lineWidth = 42;
      g.stroke();

      // Inner turquoise surf foam ring
      traceSmooth(isl.points, 8);
      g.strokeStyle = bio.foam;
      g.globalAlpha = 0.28;
      g.lineWidth = 16;
      g.stroke();

      // Crisp thin wave crest line
      traceSmooth(isl.points, 14);
      g.strokeStyle = 'rgba(255,255,255,0.22)';
      g.globalAlpha = 1;
      g.lineWidth = 2;
      g.stroke();

      // 3D rocky cliff drop wall
      traceSmooth(isl.points, 17);
      g.fillStyle = bio.cliff;
      g.fill();
      g.strokeStyle = 'rgba(18, 12, 8, 0.72)';
      g.lineWidth = 2.4;
      g.stroke();

      // Subtle cliff vertical striations along southern rim
      g.strokeStyle = 'rgba(0,0,0,0.22)';
      g.lineWidth = 1.6;
      for(let i = 0; i < isl.points.length; i++){
        const p = isl.points[i];
        if(p.y > isl.cy - 10){
          g.beginPath(); g.moveTo(p.x, p.y + 2); g.lineTo(p.x, p.y + 15); g.stroke();
        }
      }
      g.restore();
    }

    // 3. Land Top Surface + Warm Coastal Beach Rim + Clipped Detail
    g.save();
    g.beginPath();
    for(const isl of bp.islands){
      const pts = isl.points;
      if(!pts.length) continue;
      const fmX = (pts[pts.length - 1].x + pts[0].x) / 2;
      const fmY = (pts[pts.length - 1].y + pts[0].y) / 2;
      g.moveTo(fmX, fmY);
      for(let i = 0; i < pts.length; i++){
        const next = pts[(i + 1) % pts.length];
        g.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + next.x) / 2, (pts[i].y + next.y) / 2);
      }
      g.closePath();
    }
    const landGrad = g.createLinearGradient(0, 0, bp.width * 0.25, bp.height);
    landGrad.addColorStop(0, bio.landHi);
    landGrad.addColorStop(0.52, bio.landBase);
    landGrad.addColorStop(1, bio.landShadow);
    g.fillStyle = landGrad;
    g.fill();

    // Soft coastal sand/beach rim inside shoreline
    g.save();
    g.clip();
    g.strokeStyle = bio.sand || '#d4be8a';
    g.globalAlpha = 0.55;
    g.lineWidth = 15;
    g.stroke();
    g.restore();

    // Crisp sunlit rim border
    g.strokeStyle = 'rgba(255, 250, 228, 0.34)';
    g.lineWidth = 2.5;
    g.stroke();

    // Clip everything interior to landmasses
    g.clip();

    // 3A. Natural Dappled Meadow / Elevation Shading Patches
    for(const isl of bp.islands){
      const hill = g.createRadialGradient(isl.cx - isl.rx * 0.22, isl.cy - isl.ry * 0.22, 24, isl.cx, isl.cy, Math.max(isl.rx, isl.ry) * 0.95);
      hill.addColorStop(0, 'rgba(255, 255, 232, 0.16)');
      hill.addColorStop(0.65, 'rgba(255, 255, 232, 0.02)');
      hill.addColorStop(1, 'rgba(0, 12, 8, 0.16)');
      g.fillStyle = hill;
      g.fillRect(isl.cx - isl.rx * 1.4, isl.cy - isl.ry * 1.4, isl.rx * 2.8, isl.ry * 2.8);

      // Subtle dappled sunlit patches for organic texture
      for(let k = 0; k < 5; k++){
        const px = isl.cx + Math.cos(k * 1.9 + isl.cx * 0.01) * isl.rx * 0.45;
        const py = isl.cy + Math.sin(k * 2.3 + isl.cy * 0.01) * isl.ry * 0.42;
        const pr = 65 + (k % 3) * 38;
        const patch = g.createRadialGradient(px, py, 8, px, py, pr);
        patch.addColorStop(0, k % 2 === 0 ? 'rgba(255,250,210,0.09)' : 'rgba(15,35,15,0.09)');
        patch.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = patch;
        g.beginPath(); g.arc(px, py, pr, 0, Math.PI * 2); g.fill();
      }
    }

    // 3B. Terraced Elevated Plateaus (2.5D Highland Mesas!)
    for(const pl of bp.plateaus || []){
      g.save();
      traceSmooth(pl.points, 16);
      g.fillStyle = 'rgba(0, 0, 0, 0.22)';
      g.fill();

      traceSmooth(pl.points, 10);
      g.fillStyle = bio.plateauCliff || bio.cliff;
      g.fill();
      g.strokeStyle = 'rgba(20, 14, 10, 0.55)';
      g.lineWidth = 1.8;
      g.stroke();

      traceSmooth(pl.points, 0);
      const pGrad = g.createLinearGradient(pl.cx, pl.cy - pl.ry, pl.cx, pl.cy + pl.ry);
      pGrad.addColorStop(0, bio.plateauTop || bio.landHi);
      pGrad.addColorStop(1, bio.landBase);
      g.fillStyle = pGrad;
      g.fill();
      g.strokeStyle = bio.plateauRim || 'rgba(255,255,240,0.4)';
      g.globalAlpha = 0.5;
      g.lineWidth = 2.5;
      g.stroke();
      g.restore();
    }

    // 3C. Inland Lakes & River Basins!
    for(const lk of bp.lakes || []){
      g.save();
      // Sandy bank outer rim
      traceSmooth(lk.points, 0);
      g.strokeStyle = bio.sand || '#d4be8a';
      g.lineWidth = 12;
      g.globalAlpha = 0.65;
      g.stroke();

      // Recessed shoreline shadow + water fill
      g.globalAlpha = 1;
      traceSmooth(lk.points, 0);
      const lkGrad = g.createRadialGradient(lk.cx - lk.rx * 0.15, lk.cy - lk.ry * 0.15, 10, lk.cx, lk.cy, Math.max(lk.rx, lk.ry) * 1.05);
      lkGrad.addColorStop(0, bio.lakeDeep || bio.waterMid);
      lkGrad.addColorStop(0.76, bio.lakeShallow || bio.waterShallow);
      lkGrad.addColorStop(1, bio.foam);
      g.fillStyle = lkGrad;
      g.fill();

      g.strokeStyle = 'rgba(15, 25, 35, 0.45)';
      g.lineWidth = 2.5;
      g.stroke();

      // Subtle inner shore ripple
      g.clip();
      traceSmooth(lk.points, 6);
      g.strokeStyle = 'rgba(255,255,255,0.22)';
      g.lineWidth = 3;
      g.stroke();
      g.restore();
    }

    // 3D. Dynamic Faction Biome Ground Conversion around Occupied Bases & Towers!
    const territorySources = battleBuildings
      ? battleBuildings
          .filter(b => (!b.ruined || b.captureOwner) && (b.captureOwner || b.owner) !== 'Gray')
          .map(b => {
            const owner = b.captureOwner || b.owner;
            const scale = !b.ruined ? 1 : (b.hp >= b.maxHp * 0.5 ? 0.72 : 0.45);
            const baseRad = b.type === 'Castle' ? 315 : b.type === 'MageTower' ? 250 : root.Conquest.LANDMARK_SPECS?.[b.type] ? 260 : root.Conquest.TOWER_SPECS[b.type] ? 195 : 238;
            return { x: b.x, y: b.y, owner, kind: b.type, rad: baseRad * scale };
          })
      : bp.entities
          .filter(e => e.kind !== 'Chest' && e.kind !== 'Ogre' && e.owner && e.owner !== 'Gray')
          .map(e => ({
            x: e.x, y: e.y, owner: e.owner, kind: e.kind,
            rad: e.kind === 'Castle' ? 315 : e.kind === 'MageTower' ? 250 : root.Conquest.LANDMARK_SPECS?.[e.kind] ? 260 : root.Conquest.TOWER_SPECS[e.kind] ? 195 : 238
          }));

    for(const src of territorySources){
      const th = FACTION_THEME[src.owner];
      const fb = FACTION_BIOME[src.owner];
      if(!th || !fb) continue;
      const rad = src.rad;

      // Rich faction-themed earth transformation (meadow / scorched steppe / frost snowfield / shadow blight)
      const bgGrad = g.createRadialGradient(src.x, src.y, 16, src.x, src.y, rad);
      bgGrad.addColorStop(0, fb.groundCore);
      bgGrad.addColorStop(0.56, fb.groundMid);
      bgGrad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = bgGrad;
      g.beginPath();
      g.ellipse(src.x, src.y + 6, rad, rad * 0.78, 0, 0, Math.PI * 2);
      g.fill();

      // Organic environmental texture flecks (snowdrifts / ember cracks / golden petals / twilight haze)
      g.fillStyle = fb.speck;
      for(let k = 0; k < 10; k++){
        const ang = k * 0.628 + (src.x * 0.017 + src.y * 0.013);
        const distR = rad * (0.24 + ((k * 37) % 10) * 0.058);
        const fx = src.x + Math.cos(ang) * distR;
        const fy = src.y + Math.sin(ang) * distR * 0.68;
        g.beginPath();
        if(src.owner === 'Blue') g.ellipse(fx, fy, 11 + (k % 3) * 5, 4.5, 0, 0, Math.PI * 2);
        else if(src.owner === 'Red') g.ellipse(fx, fy, 8, 2.2, ang, 0, Math.PI * 2);
        else g.arc(fx, fy, 2.2 + (k % 3) * 1.1, 0, Math.PI * 2);
        g.fill();
      }

      // Subtle frontier ring
      g.strokeStyle = th.border;
      g.globalAlpha = 0.24;
      g.lineWidth = 1.6;
      g.setLineDash([10, 8]);
      g.beginPath();
      g.ellipse(src.x, src.y + 8, rad * 0.76, rad * 0.48, 0, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      g.globalAlpha = 1;
    }

    // Re-carve inland lakes crisply on top of biome ground patches so lakes never get muddied
    for(const lk of bp.lakes || []){
      g.save();
      traceSmooth(lk.points, 0);
      const lkGrad = g.createRadialGradient(lk.cx - lk.rx * 0.15, lk.cy - lk.ry * 0.15, 10, lk.cx, lk.cy, Math.max(lk.rx, lk.ry) * 1.05);
      lkGrad.addColorStop(0, bio.lakeDeep || bio.waterMid);
      lkGrad.addColorStop(0.76, bio.lakeShallow || bio.waterShallow);
      lkGrad.addColorStop(1, bio.foam);
      g.fillStyle = lkGrad;
      g.fill();
      g.strokeStyle = 'rgba(15, 25, 35, 0.42)';
      g.lineWidth = 2.2;
      g.stroke();
      g.restore();
    }

    // 3E. Alpine Barrier Ridge Ground Footprints (clearly defines impassable mountain corridors!)
    for(const bar of bp.barriers || []){
      g.save();
      traceSmooth(bar.points, 5);
      g.fillStyle = 'rgba(20, 18, 16, 0.34)';
      g.fill();
      traceSmooth(bar.points, 0);
      const bGrad = g.createRadialGradient(bar.cx - bar.rx * 0.12, bar.cy - bar.ry * 0.14, 12, bar.cx, bar.cy, Math.max(bar.rx, bar.ry) * 1.1);
      bGrad.addColorStop(0, bio.cliff);
      bGrad.addColorStop(0.72, bio.landShadow);
      bGrad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = bGrad;
      g.fill();
      g.restore();
    }

    // 3F. Tactical Roadside Forest Cover Groves (visually signals -22% ranged cover zones!)
    for(const f of bp.forests || []){
      g.save();
      const fg = g.createRadialGradient(f.x, f.y, 10, f.x, f.y, f.r);
      fg.addColorStop(0, bio.id === 'nordic' ? 'rgba(30, 82, 88, 0.34)' : bio.id === 'twilight' ? 'rgba(42, 32, 74, 0.36)' : 'rgba(20, 68, 24, 0.34)');
      fg.addColorStop(0.75, bio.id === 'nordic' ? 'rgba(30, 82, 88, 0.18)' : 'rgba(24, 72, 26, 0.16)');
      fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.fillStyle = fg;
      g.beginPath();
      g.ellipse(f.x, f.y, f.r, f.r * 0.72, 0, 0, Math.PI * 2);
      g.fill();

      g.strokeStyle = bio.id === 'nordic' ? 'rgba(125, 211, 252, 0.32)' : 'rgba(134, 239, 172, 0.32)';
      g.lineWidth = 1.6;
      g.setLineDash([6, 6]);
      g.beginPath();
      g.ellipse(f.x, f.y, f.r * 0.92, f.r * 0.66, 0, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      g.restore();
    }

    // 4. Curved Cobblestone Roads with Dirt Verge (inside land clip, excluding lakes via bridge pass)
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const drawnPaths = new Set();
    for(const [edgeKey, pts] of Object.entries(compiled.roads?.paths || {})){
      const [a, b] = edgeKey.split(':');
      const canon = Number(a) < Number(b) ? `${a}:${b}` : `${b}:${a}`;
      if(drawnPaths.has(canon) || pts.length < 2) continue;
      drawnPaths.add(canon);

      g.beginPath();
      pts.forEach((p, idx) => idx ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
      // Soft earthen verge
      g.strokeStyle = 'rgba(42, 30, 18, 0.28)';
      g.lineWidth = 28;
      g.stroke();

      // Stone curb
      g.strokeStyle = bio.roadOut;
      g.lineWidth = 21;
      g.stroke();

      // Warm cobblestone surface
      g.strokeStyle = bio.roadIn;
      g.lineWidth = 14.5;
      g.stroke();

      // Subtle center paving stone highlight
      g.strokeStyle = 'rgba(255,250,235,0.28)';
      g.lineWidth = 3.5;
      g.setLineDash([4, 10]);
      g.stroke();
      g.setLineDash([]);
    }
    g.restore();

    // 5. Multi-Arch Stone Bridges over Ocean & Inland Lake Crossings!
    for(const span of compiled.bridges || []){
      if(span.length < 2) continue;
      g.save();
      g.lineCap = 'round';
      g.lineJoin = 'round';

      // Water reflection shadow
      g.beginPath();
      span.forEach((p, i) => i ? g.lineTo(p.x, p.y + 11) : g.moveTo(p.x, p.y + 11));
      g.strokeStyle = 'rgba(0, 10, 22, 0.44)';
      g.lineWidth = 26;
      g.stroke();

      // Stone bridge support piers along span
      g.fillStyle = '#574e47';
      g.strokeStyle = '#26201c';
      g.lineWidth = 1.6;
      for(let i = 1; i < span.length - 1; i += 2){
        const p = span[i];
        g.beginPath();
        g.roundRect(p.x - 5, p.y + 4, 10, 12, 3);
        g.fill(); g.stroke();
      }

      // Parapet outer wall
      g.beginPath();
      span.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
      g.strokeStyle = '#47403a';
      g.lineWidth = 23;
      g.stroke();

      // Highlighted stone coping
      g.strokeStyle = '#80766c';
      g.lineWidth = 19;
      g.stroke();

      // Bridge stone deck
      g.strokeStyle = '#cfc2ac';
      g.lineWidth = 14.5;
      g.stroke();

      // Masonry joint lines
      g.strokeStyle = 'rgba(65, 48, 32, 0.36)';
      g.lineWidth = 12.5;
      g.setLineDash([2.5, 8.5]);
      g.stroke();
      g.setLineDash([]);
      g.restore();
    }

    // 6. Finished-Game Scenic Props — Dynamically Transformed by Controlling Faction's Theme!
    const factionAt = (x, y) => {
      let bestOwner = null, bestScore = 0;
      for(let i = 0; i < territorySources.length; i++){
        const s = territorySources[i];
        const d = Math.hypot(x - s.x, (y - s.y) * 1.15);
        if(d < s.rad){
          const score = 1 - d / s.rad;
          if(score > bestScore){ bestScore = score; bestOwner = s.owner; }
        }
      }
      return bestOwner;
    };
    for(const prop of bp.props || []){
      this.drawProp(g, prop, bio, factionAt(prop.x, prop.y));
    }
    // Perimeter canopy framing each tactical Forest Cover Grove (leaving center road readable)
    for(const f of bp.forests || []){
      const owner = factionAt(f.x, f.y);
      for(let k = 0; k < 6; k++){
        const ang = k * (Math.PI * 2 / 6) + (f.x * 0.01);
        const tx = f.x + Math.cos(ang) * f.r * 0.78;
        const ty = f.y + Math.sin(ang) * f.r * 0.56;
        if(root.SandboxMapGen.isOnLand(bp, tx, ty)){
          this.drawProp(g, { kind: bio.tree, x: tx, y: ty, scale: 0.92 + (k % 2) * 0.16 }, bio, owner);
        }
      }
    }
  }

  drawProp(ctx, p, bio, factionOwner = null){
    const fb = factionOwner ? FACTION_BIOME[factionOwner] : null;
    // Transform tree / undergrowth / crystal species to match occupying faction's biome!
    let kind = p.kind;
    if(factionOwner){
      const isTree = kind === 'oak' || kind === 'pine' || kind === 'palm' || kind === 'dead';
      if(isTree){
        kind = factionOwner === 'Green' ? 'oak'
          : factionOwner === 'Red' ? 'red_tree'
          : factionOwner === 'Blue' ? 'frost_pine'
          : 'purple_dead';
      } else if(kind === 'flower' || kind === 'bush' || kind === 'crystal'){
        if(factionOwner === 'Green') kind = kind === 'crystal' ? 'flower' : kind;
        else if(factionOwner === 'Red') kind = kind === 'crystal' ? 'red_crystal' : 'bush';
        else if(factionOwner === 'Blue') kind = kind === 'flower' ? 'crystal' : kind;
        else if(factionOwner === 'Purple') kind = kind === 'flower' ? 'purple_crystal' : kind === 'crystal' ? 'purple_crystal' : 'bush';
      }
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.scale || 1, p.scale || 1);

    if(kind === 'tuft'){
      ctx.strokeStyle = fb ? fb.tuft : (bio.id === 'nordic' ? 'rgba(235,248,255,0.55)' : bio.id === 'crimson' ? 'rgba(130,85,40,0.5)' : 'rgba(42,88,28,0.55)');
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-4, 2); ctx.lineTo(-6, -4);
      ctx.moveTo(0, 3);  ctx.lineTo(0, -5);
      ctx.moveTo(4, 2);  ctx.lineTo(6, -3);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if(kind === 'flower'){
      ctx.fillStyle = factionOwner === 'Green' ? '#fef08a' : (bio.id === 'twilight' ? '#c084fc' : bio.id === 'crimson' ? '#fb923c' : '#fef08a');
      ctx.beginPath(); ctx.arc(-4, 0, 2.2, 0, Math.PI * 2); ctx.arc(3, -2, 2.3, 0, Math.PI * 2); ctx.arc(1, 3, 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = factionOwner === 'Green' ? '#fb7185' : (bio.id === 'twilight' ? '#7dd3fc' : '#f472b6');
      ctx.beginPath(); ctx.arc(-1, -3, 2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      return;
    }

    // Soft ground contact shadow
    ctx.fillStyle = 'rgba(0, 10, 8, 0.24)';
    ctx.beginPath();
    ctx.ellipse(2, 6, kind === 'mountain' ? 24 : 14, kind === 'mountain' ? 9 : 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(26, 20, 15, 0.85)';
    ctx.lineWidth = 1.5;

    if(kind === 'mountain'){
      const shade = fb ? fb.mtnShade : (bio.id === 'nordic' ? '#5e7387' : bio.id === 'crimson' ? '#633c2e' : bio.id === 'twilight' ? '#36334a' : '#58524d');
      const lit   = fb ? fb.mtnLit   : (bio.id === 'nordic' ? '#8ea6bc' : bio.id === 'crimson' ? '#8f5940' : bio.id === 'twilight' ? '#535070' : '#7f7871');
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.moveTo(-26, 8); ctx.lineTo(-3, -27); ctx.lineTo(25, 8); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = lit;
      ctx.beginPath();
      ctx.moveTo(-26, 8); ctx.lineTo(-3, -27); ctx.lineTo(3, 8); ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-26, 8); ctx.lineTo(-3, -27); ctx.lineTo(25, 8); ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = fb ? fb.mtnCap : (bio.id === 'nordic' ? '#f4fbff' : bio.id === 'crimson' ? 'rgba(255,210,165,0.38)' : 'rgba(250,248,240,0.52)');
      ctx.beginPath();
      ctx.moveTo(-11, -14); ctx.lineTo(-3, -27); ctx.lineTo(6, -13); ctx.lineTo(1, -15); ctx.lineTo(-4, -11); ctx.closePath();
      ctx.fill();
    } else if(kind === 'pine' || kind === 'frost_pine'){
      const snowy = kind === 'frost_pine' || bio.id === 'nordic';
      ctx.fillStyle = '#4e311a';
      ctx.fillRect(-3, -3, 6, 10);
      const cols = snowy ? ['#245257', '#337075', '#589ba1'] : ['#1f4a28', '#2a6335', '#3e8549'];
      [[-4, 15, 13], [-12, 12, 12], [-20, 9, 10]].forEach(([y, w, h], idx) => {
        ctx.fillStyle = cols[idx];
        ctx.beginPath(); ctx.moveTo(-w, y); ctx.lineTo(0, y - h); ctx.lineTo(w, y); ctx.closePath();
        ctx.fill(); ctx.stroke();
        if(snowy){
          ctx.fillStyle = 'rgba(242,251,255,0.82)';
          ctx.beginPath(); ctx.moveTo(-w * 0.52, y - h * 0.45); ctx.lineTo(0, y - h); ctx.lineTo(w * 0.48, y - h * 0.46); ctx.closePath(); ctx.fill();
        }
      });
    } else if(kind === 'oak'){
      ctx.fillStyle = '#5e3b1f';
      ctx.fillRect(-3.2, -5, 6.4, 12);
      ctx.strokeRect(-3.2, -5, 6.4, 12);
      const greens = factionOwner === 'Green'
        ? [[-8, -12, 10, '#2e7d22'], [8, -11, 9, '#449e2f'], [0, -19, 11.5, '#64c442']]
        : [[-8, -12, 10, '#2f6a21'], [8, -11, 9, '#3d7f29'], [0, -19, 11, '#54a23b']];
      greens.forEach(([cx, cy, r, col]) => {
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      });
      ctx.fillStyle = 'rgba(220, 255, 160, 0.42)';
      ctx.beginPath(); ctx.arc(-3, -22, 4.5, 0, Math.PI * 2); ctx.fill();
    } else if(kind === 'red_tree'){
      // Scorched autumn/volcanic crimson-amber tree for Red territory
      ctx.fillStyle = '#472518';
      ctx.fillRect(-3, -5, 6, 12);
      ctx.strokeRect(-3, -5, 6, 12);
      [[-8, -12, 9.5, '#992b1d'], [8, -11, 8.5, '#c2411a'], [0, -19, 10.5, '#ea6c1f']].forEach(([cx, cy, r, col]) => {
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      });
      ctx.fillStyle = 'rgba(254, 215, 102, 0.45)';
      ctx.beginPath(); ctx.arc(-2, -22, 3.8, 0, Math.PI * 2); ctx.fill();
    } else if(kind === 'palm'){
      ctx.fillStyle = '#754b25';
      ctx.beginPath(); ctx.moveTo(-3, 7); ctx.quadraticCurveTo(3, -8, 2, -20); ctx.lineTo(6, -20); ctx.quadraticCurveTo(7, -8, 2, 7); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#539434';
      [-2.3, -1.4, -0.5, 0.3, 1.0].forEach(a => {
        ctx.save(); ctx.translate(4, -20); ctx.rotate(a);
        ctx.beginPath(); ctx.ellipse(9, 0, 9, 3.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      });
    } else if(kind === 'crystal' || kind === 'red_crystal' || kind === 'purple_crystal'){
      const c1 = kind === 'red_crystal' ? '#fb923c' : kind === 'purple_crystal' ? '#c084fc' : '#67e8f9';
      const c2 = kind === 'red_crystal' ? '#ef4444' : kind === 'purple_crystal' ? '#7c3aed' : '#38bdf8';
      ctx.fillStyle = c1;
      ctx.beginPath(); ctx.moveTo(-5, 6); ctx.lineTo(-8, -9); ctx.lineTo(-1, -18); ctx.lineTo(5, -6); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = c2;
      ctx.beginPath(); ctx.moveTo(2, 6); ctx.lineTo(5, -7); ctx.lineTo(11, -13); ctx.lineTo(12, 5); ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if(kind === 'dead' || kind === 'purple_dead'){
      ctx.strokeStyle = kind === 'purple_dead' ? '#2c2038' : '#33292c';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, 6); ctx.lineTo(0, -15); ctx.lineTo(-10, -23);
      ctx.moveTo(0, -10); ctx.lineTo(9, -20);
      ctx.moveTo(-5, -18); ctx.lineTo(-3, -26);
      ctx.stroke();
      if(kind === 'purple_dead'){
        ctx.fillStyle = 'rgba(192, 132, 252, 0.55)';
        ctx.beginPath(); ctx.arc(-10, -23, 2.3, 0, Math.PI * 2); ctx.arc(9, -20, 2, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      ctx.fillStyle = kind === 'bush' ? (fb ? fb.bush : '#437a2e') : (fb ? fb.rock : '#7b756e');
      ctx.beginPath(); ctx.ellipse(0, 1, 11, 6.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  // =========================================================
  // 6 Authentic Takeover-Style Hand-Painted Defensive Towers
  // & 3 Strategic Terrain Landmarks
  // =========================================================

  drawFactionFlag(ctx, owner, x, y, scale = 1, time = 0){
    const th = FACTION_THEME[owner] || FACTION_THEME.Gray;
    const wave = Math.sin(time * 5.2 + x * 0.12) * 2.4;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    // Flagpole
    ctx.strokeStyle = '#2b1a0e';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -24); ctx.stroke();
    ctx.fillStyle = '#fde047';
    ctx.beginPath(); ctx.arc(0, -25, 2.2, 0, Math.PI * 2); ctx.fill();
    // Fluttering forked pennant
    ctx.fillStyle = th.main;
    ctx.strokeStyle = '#1f1208';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -23);
    ctx.quadraticCurveTo(9, -22 + wave * 0.6, 17, -19 + wave);
    ctx.lineTo(13, -15 + wave * 0.7);
    ctx.lineTo(17, -11 + wave);
    ctx.quadraticCurveTo(8, -12 + wave * 0.5, 0, -13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  drawDefensiveTower(ctx, kind, owner, x, y, level = 1, ruined = false, scale = 1, time = 0){
    const th = FACTION_THEME[owner] || FACTION_THEME.Gray;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    // Soft elliptical ground contact shadow matching original Takeover Castles
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 10, 32, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle faction ownership ground crest ring for instant readability
    if(!ruined && owner && owner !== 'Gray'){
      ctx.strokeStyle = th.main;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, 9, 31, 13.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    const sprKey = ruined ? 'TowerRuins' : kind;
    const im = this.customBuildingImgs[sprKey];
    const drawSz = ruined ? 76 : (86 + (level - 1) * 4);
    if(im && im.complete && im.naturalWidth){
      ctx.drawImage(im, -drawSz / 2, -drawSz + 15, drawSz, drawSz);
    } else {
      // Minimal instant fallback only while PNG streams on first frame
      ctx.fillStyle = ruined ? '#645c56' : th.main;
      ctx.strokeStyle = '#1b1410';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, -18, 18, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    if(!ruined){
      // Faction pennant / crest so ownership reads immediately when captured!
      if(kind === 'WatchTower'){
        // Fluttering pennant mounted right on WatchTower's built-in flagpole!
        const wave = Math.sin(time * 5.2 + x) * 2.2;
        ctx.fillStyle = th.main;
        ctx.strokeStyle = '#1b1208';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-12.5, -62);
        ctx.quadraticCurveTo(-4, -61 + wave * 0.5, 4, -58 + wave);
        ctx.lineTo(0, -54 + wave * 0.6);
        ctx.lineTo(4, -50 + wave);
        ctx.quadraticCurveTo(-5, -52 + wave * 0.4, -12.5, -53);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else if(owner && owner !== 'Gray'){
        this.drawFactionFlag(ctx, owner, 24, 2, 0.85, time);
      }

      // Living tower ambient micro-VFX (zero allocations!)
      if(kind === 'FrostTower'){
        const pulse = 0.5 + 0.5 * Math.sin(time * 4.2 + x);
        ctx.strokeStyle = `rgba(125, 249, 255, ${(0.3 + pulse * 0.45).toFixed(2)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(0, -50, 14 + pulse * 4, 5 + pulse * 1.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if(kind === 'HealTower'){
        const pulse = 0.5 + 0.5 * Math.sin(time * 3.4 + y);
        ctx.fillStyle = `rgba(134, 239, 172, ${(0.14 + pulse * 0.14).toFixed(2)})`;
        ctx.beginPath(); ctx.arc(0, -44, 15 + pulse * 3, 0, Math.PI * 2); ctx.fill();
      } else if(kind === 'DrumTower'){
        const flicker = 0.7 + 0.3 * Math.sin(time * 11 + x);
        ctx.fillStyle = `rgba(251, 146, 60, ${(0.28 * flicker).toFixed(2)})`;
        ctx.beginPath(); ctx.arc(-20, -28, 7 * flicker, 0, Math.PI * 2); ctx.arc(3, -18, 7 * flicker, 0, Math.PI * 2); ctx.fill();
      } else if(kind === 'ArcaneSpire'){
        const pulse = 0.5 + 0.5 * Math.sin(time * 6.5 + x);
        ctx.strokeStyle = `rgba(192, 132, 252, ${(0.35 + pulse * 0.5).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, -45, 11 + pulse * 5, time * 2.5, time * 2.5 + Math.PI * 1.3);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawLandmark(ctx, kind, owner, x, y, level = 1, ruined = false, time = 0){
    const th = FACTION_THEME[owner] || FACTION_THEME.Gray;
    const lm = root.Conquest.LANDMARK_SPECS?.[kind];
    ctx.save();
    ctx.translate(x, y);

    // Grand landmark contact shadow
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.ellipse(0, 13, 50, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glowing strategic ownership aura ring
    if(!ruined && owner && owner !== 'Gray'){
      ctx.strokeStyle = th.main;
      ctx.globalAlpha = 0.58;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 11, 48, 21, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Always render the authentic Landmark silhouette (weathered/dimmed when unclaimed so players spot landmarks at 00:00!)
    const im = this.customBuildingImgs[kind];
    const drawSz = 118;
    if(im && im.complete && im.naturalWidth){
      if(ruined) ctx.globalAlpha = 0.68;
      ctx.drawImage(im, -drawSz / 2, -drawSz + 22, drawSz, drawSz);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = lm?.color || th.main;
      ctx.beginPath(); ctx.arc(0, -24, 28, 0, Math.PI * 2); ctx.fill();
    }

    if(!ruined){
      if(owner && owner !== 'Gray') this.drawFactionFlag(ctx, owner, 38, 4, 1.05, time);
      // Signature animated ambient polish for each landmark!
      if(kind === 'AncientForge'){
        const glow = 0.55 + 0.45 * Math.sin(time * 7.5 + x);
        ctx.fillStyle = `rgba(251, 146, 60, ${(0.18 * glow).toFixed(2)})`;
        ctx.beginPath(); ctx.arc(-6, -24, 16 + glow * 4, 0, Math.PI * 2); ctx.fill();
      } else if(kind === 'SacredSpring'){
        const p = (time * 0.75) % 1;
        ctx.strokeStyle = `rgba(94, 234, 212, ${(0.55 * (1 - p)).toFixed(2)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.ellipse(0, -18, 12 + p * 22, 6 + p * 11, 0, 0, Math.PI * 2); ctx.stroke();
      } else if(kind === 'GrandMine'){
        const glint = Math.pow(0.5 + 0.5 * Math.sin(time * 4.5 + y), 4);
        if(glint > 0.35){
          ctx.fillStyle = `rgba(254, 240, 138, ${glint.toFixed(2)})`;
          ctx.beginPath(); ctx.arc(20, -4, 3.5 * glint, 0, Math.PI * 2); ctx.arc(-14, -36, 2.8 * glint, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  // =========================================================
  // LIVE BATTLE RENDER
  // =========================================================

  renderBattle(battle, bp, compiled, uiState){
    this.renderFrameId++;
    const ctx = this.ctx;

    this.ensureTerrainCache(bp, compiled, battle.buildings);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const bio = root.SandboxMapGen.BIOMES[bp.biome] || root.SandboxMapGen.BIOMES.emerald;
    if(bp.isClassic){
      if(bp.nativeLevel === 'highlands'){
        ctx.fillStyle = '#0f1f30';
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      } else {
        const og = ctx.createRadialGradient(this.viewW * 0.5, this.viewH * 0.5, 80, this.viewW * 0.5, this.viewH * 0.5, Math.max(this.viewW, this.viewH) * 0.72);
        og.addColorStop(0, '#62c3dc');
        og.addColorStop(0.58, '#2b7b99');
        og.addColorStop(1, '#10354a');
        ctx.fillStyle = og;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      }
    } else {
      ctx.fillStyle = bio.waterDeep;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    ctx.save();
    ctx.translate(this.viewW / 2, this.viewH / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    // 1. Pre-baked HD Cartographic Terrain OR Native SWF Original Map Terrain
    if(bp.isClassic && this.nativeTerrainWorld){
      if(bp.nativeLevel === 'highlands'){
        ctx.save();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.beginPath();
        ctx.roundRect(this.nativeTerrainWorld.left - 8, this.nativeTerrainWorld.top - 4, this.nativeTerrainWorld.canvas.width + 16, this.nativeTerrainWorld.canvas.height + 16, 18);
        ctx.fill();
        ctx.beginPath();
        ctx.roundRect(this.nativeTerrainWorld.left, this.nativeTerrainWorld.top, this.nativeTerrainWorld.canvas.width, this.nativeTerrainWorld.canvas.height, 14);
        ctx.clip();
        ctx.drawImage(this.nativeTerrainWorld.canvas, this.nativeTerrainWorld.left, this.nativeTerrainWorld.top);
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = 'rgba(234, 179, 8, 0.45)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(this.nativeTerrainWorld.left, this.nativeTerrainWorld.top, this.nativeTerrainWorld.canvas.width, this.nativeTerrainWorld.canvas.height, 14);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.drawImage(this.nativeTerrainWorld.canvas, this.nativeTerrainWorld.left, this.nativeTerrainWorld.top);
      }
    } else {
      ctx.drawImage(this.terrainCanvas, 0, 0);
    }

    // Precomputed zero-cost water shimmer
    this.drawAmbientWater(ctx, battle.time);

    // 2. Ground Spell Effects, Active Custom Spell Zones & Corpses
    this.drawCustomZones(ctx, battle);
    this.drawBattleEffects(ctx, battle, 'ground');
    this.drawBattleEffects(ctx, battle, 'corpse');

    // 3. Selected Squad Order Routes
    for(const id of uiState.selectedUnitIds || []){
      const u = battle.unit(id);
      if(u?.order && u.path?.length){
        this.drawOrderPath(ctx, [{ x: u.x, y: u.y }, ...u.path], u.owner);
      }
    }

    // 4. Depth-Sorted Entities (including native SWF trees/scenery objects on classic maps!)
    const visualUnits = uiState.visualUnits || battle.units;
    const items = [];
    for(const s of battle.slots) items.push({ y: s.y, kind: 'slot', o: s });
    for(const b of battle.buildings) items.push({ y: b.y, kind: 'building', o: b });
    for(const ch of battle.chests) if(!ch.collected) items.push({ y: ch.y, kind: 'chest', o: ch });
    if(bp.isClassic && this.nativeTerrainWorld?.objects){
      for(const lo of this.nativeTerrainWorld.objects){
        items.push({ y: lo.y + (lo.footY || 0), kind: 'landObject', o: lo });
      }
    }
    for(const u of visualUnits){
      if(u.garrisonId || u.hp <= 0) continue;
      const heading = u.visualHeading ?? u.heading ?? Math.PI / 2;
      const count = Math.max(1, Math.ceil(u.stats.members * u.hp / u.maxHp));
      const shape = this.unitFormation(u.stats.members);
      for(let i = 0; i < count; i++){
        const [dx, dy] = shape[i] || [0, 0];
        const mx = u.x + dx * Math.cos(heading) - dy * Math.sin(heading);
        const my = u.y + (dx * Math.sin(heading) + dy * Math.cos(heading)) * 0.5;
        items.push({ y: my, kind: 'unitMember', o: { u, index: i, mx, my } });
      }
    }
    items.sort((a, b) => a.y - b.y);

    for(const it of items){
      if(it.kind === 'slot') this.drawSlot(ctx, battle, it.o, uiState);
      else if(it.kind === 'building') this.drawBuilding(ctx, battle, it.o, uiState);
      else if(it.kind === 'chest') this.drawChest(ctx, it.o, battle.time);
      else if(it.kind === 'landObject') ctx.drawImage(it.o.image, it.o.x + it.o.offsetX, it.o.y + it.o.offsetY);
      else this.drawUnitMember(ctx, battle, it.o.u, it.o.index, it.o.mx, it.o.my, uiState);
    }

    // 5. Crisp Overhead Badges (Buildings & Squads)
    for(const b of battle.buildings) this.drawBuildingHud(ctx, battle, b, uiState);
    for(const u of visualUnits) if(u.hp > 0) this.drawUnitBadge(ctx, battle, u, uiState);

    // 6. Combat Effects, Projectiles, Spell VFX & Biome/Dynamic Event Atmosphere
    this.drawBattleEffects(ctx, battle, 'above');
    this.drawAmbientAtmosphere(ctx, bp, bio, battle.time, battle.activeEvent);

    // 7. Interactive Overlays
    this.drawInteractionOverlays(ctx, battle, uiState);

    ctx.restore();

    // 8. Full-Screen Native Ultimate Declaration Overlay (Screen Space — Always Centered & Crisp!)
    this.drawUltimateDeclarations(ctx, battle);
  }

  drawUltimateDeclarations(ctx, battle){
    for(const e of battle.effects){
      if(e.type !== 'declaration') continue;
      const elapsed = Math.max(0, e.max - e.t);
      const th = FACTION_THEME[e.owner] || FACTION_THEME.Green;
      const fade = Math.min(1, elapsed * 5, e.t * 4);
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // Subtle cinematic vignette behind ultimate banner
      ctx.fillStyle = `rgba(6, 10, 18, ${(0.36 * fade).toFixed(3)})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);

      const scale = Math.min(this.viewW / 800, this.viewH / 600) * 0.94;
      const ox = (this.viewW - 800 * scale) / 2;
      const oy = (this.viewH - 600 * scale) / 2;

      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(scale, scale);
      let drawn = false;
      if(root.DeclarationArt){
        drawn = root.DeclarationArt.draw(ctx, e.fx, elapsed, 0, 0);
      }
      if(!drawn){
        drawn = this.drawSprite(ctx, e.fx, 400, 300, 1, Math.min((root.GAME_DATA.sprites[e.fx]?.frames || 1) - 1, elapsed * 30));
      }
      ctx.restore();

      // Instant fallback banner ONLY if atlas frame is still streaming on first frame
      if(!drawn){
        const title = root.Conquest.ULTIMATES[e.owner]?.name || '终极秘法';
        const sub = `${root.Conquest.COLOR_NAMES[e.owner] || ''} 终极奥义降临`;
        const cy = this.viewH * 0.44;
        ctx.globalAlpha = fade;
        const grad = ctx.createLinearGradient(0, cy - 52, 0, cy + 52);
        grad.addColorStop(0, 'rgba(10, 15, 28, 0)');
        grad.addColorStop(0.25, 'rgba(10, 15, 28, 0.88)');
        grad.addColorStop(0.75, 'rgba(10, 15, 28, 0.88)');
        grad.addColorStop(1, 'rgba(10, 15, 28, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, cy - 56, this.viewW, 112);

        ctx.strokeStyle = th.main;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(this.viewW * 0.2, cy - 36); ctx.lineTo(this.viewW * 0.8, cy - 36);
        ctx.moveTo(this.viewW * 0.2, cy + 36); ctx.lineTo(this.viewW * 0.8, cy + 36);
        ctx.stroke();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '900 36px system-ui, "PingFang SC", sans-serif';
        ctx.fillStyle = '#fffbeb';
        ctx.fillText(title, this.viewW / 2, cy - 6);
        ctx.font = '700 14px system-ui, "PingFang SC", sans-serif';
        ctx.fillStyle = th.light;
        ctx.fillText(sub, this.viewW / 2, cy + 22);
      }
      ctx.restore();
    }
  }

  drawAmbientWater(ctx, time){
    if(!this.waterSparkles.length) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for(let i = 0; i < this.waterSparkles.length; i++){
      const sp = this.waterSparkles[i];
      const sway = Math.sin(time * 1.5 + sp.phase) * 5;
      ctx.moveTo(sp.x - 11 + sway, sp.y);
      ctx.quadraticCurveTo(sp.x + sway, sp.y - 2.6, sp.x + 11 + sway, sp.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  drawAmbientAtmosphere(ctx, bp, bio, time, activeEvent = null){
    const evId = activeEvent?.id;
    const style = evId === 'frostwave' ? 'snow' : evId === 'bloodmoon' ? 'blood' : evId === 'sanctuary' ? 'gold' : (bio.weather || 'petals');
    ctx.save();
    if(evId === 'bloodmoon'){
      ctx.fillStyle = 'rgba(127, 29, 29, 0.10)';
      ctx.fillRect(0, 0, bp.width, bp.height);
    } else if(evId === 'frostwave'){
      ctx.fillStyle = 'rgba(14, 116, 144, 0.08)';
      ctx.fillRect(0, 0, bp.width, bp.height);
    }
    ctx.fillStyle = style === 'snow' ? 'rgba(240,250,255,0.68)'
      : style === 'blood' ? 'rgba(248, 113, 113, 0.62)'
      : style === 'gold' ? 'rgba(253, 224, 71, 0.56)'
      : style === 'embers' ? 'rgba(255,155,70,0.52)'
      : style === 'wisps' ? 'rgba(192,132,252,0.44)'
      : 'rgba(255,252,225,0.42)';
    ctx.beginPath();
    for(let i = 0; i < this.weatherSeeds.length; i++){
      const s = this.weatherSeeds[i];
      const driftX = style === 'snow' ? 28 : style === 'embers' || style === 'blood' ? -14 : 24;
      const driftY = style === 'embers' || style === 'blood' || style === 'gold' ? -28 : style === 'wisps' ? -10 : 22;
      const x = ((s.rx * bp.width + time * driftX * s.spd + Math.sin(time * 0.9 + s.phase) * 28) % bp.width + bp.width) % bp.width;
      const y = ((s.ry * bp.height + time * driftY * s.spd + Math.cos(time * 0.7 + s.phase) * 16) % bp.height + bp.height) % bp.height;
      ctx.moveTo(x + s.size, y);
      ctx.arc(x, y, s.size, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();
  }

  drawCustomZones(ctx, battle){
    const zones = battle.customZones;
    if(!zones || !zones.length) return;
    const palette = {
      flame:      { fill: 'rgba(249, 115, 22, 0.18)', stroke: '#fb923c' },
      blizzard:   { fill: 'rgba(56, 189, 248, 0.20)', stroke: '#7dd3fc' },
      overcharge: { fill: 'rgba(96, 165, 250, 0.16)', stroke: '#93c5fd' },
      plague:     { fill: 'rgba(168, 85, 247, 0.20)', stroke: '#c084fc' }
    };
    ctx.save();
    for(const z of zones){
      const col = palette[z.kind] || { fill: 'rgba(253,224,71,0.16)', stroke: '#fde047' };
      const pulse = 0.92 + Math.sin(battle.time * 5 + z.x) * 0.08;
      ctx.fillStyle = col.fill;
      ctx.strokeStyle = col.stroke;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(z.x, z.y, z.radius * pulse, z.radius * 0.5 * pulse, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  drawSlot(ctx, battle, s, uiState){
    const home = battle.building(s.parent);
    if(!home) return;
    const isSel = uiState.selected?.type === 'slot' && uiState.selected.id === s.id;
    const th = FACTION_THEME[home.owner] || FACTION_THEME.Gray;

    if(isSel){
      ctx.save();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + 4, 28, 15, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if(s.type && root.Conquest.SLOT_TOWER_KIND[s.type]){
      const tKind = root.Conquest.SLOT_TOWER_KIND[s.type];
      if(isSel){
        const spec = root.Conquest.TOWER_SPECS[tKind];
        ctx.save();
        ctx.strokeStyle = 'rgba(255,224,102,0.48)';
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, spec.range, spec.range * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      this.drawDefensiveTower(ctx, tKind, home.owner, s.x, s.y, home.level, home.ruined, 0.72, battle.time);
      return;
    }

    if(s.type){
      const key = { mine: 'Mine', farm: 'Village', obelisk: 'Obelisk' }[s.type] + (home.owner === 'Gray' ? 'Purple' : home.owner) + 'Class';
      if(!this.drawSprite(ctx, key, s.x, s.y, 1, 0)){
        ctx.fillStyle = th.main;
        ctx.beginPath(); ctx.arc(s.x, s.y, 14, 0, Math.PI * 2); ctx.fill();
      } else {
        const animKey = key.replace('Class', 'AnimClass');
        const meta = root.GAME_DATA.sprites[animKey];
        if(meta && meta.frames > 1 && !home.ruined){
          const delay = s.type === 'obelisk' ? 1 : s.type === 'farm' ? 1.8 : 0.8;
          const frame = root.NativeFeedback.buildingFrame(battle.time - Math.max(s.visualSince || 0, home.visualSince || 0), meta.frames, delay);
          this.drawSprite(ctx, animKey, s.x, s.y, 1, frame);
        }
      }
      return;
    }

    if(!this.drawSprite(ctx, 'BuildHereTopClass', s.x, s.y, 0.92, 0)){
      ctx.save();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.strokeStyle = '#1f160f';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  drawBuilding(ctx, battle, b, uiState){
    const isSel = uiState.selected?.type === 'building' && uiState.selected.id === b.id;
    const th = FACTION_THEME[b.captureOwner || b.owner] || FACTION_THEME.Gray;

    // Active multi-squad repair pulse ring
    if(b.repairRate > 0){
      const p = (battle.time * 1.4) % 1;
      ctx.save();
      ctx.strokeStyle = '#4ade80';
      ctx.globalAlpha = 0.58 * (1 - p);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y + 8, 36 + p * 26, 18 + p * 13, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if(isSel){
      ctx.save();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y + 8, 52, 26, 0, 0, Math.PI * 2);
      ctx.stroke();
      const spec = root.Conquest.TOWER_SPECS[b.type];
      if(spec && !b.ruined){
        ctx.strokeStyle = th.border;
        ctx.globalAlpha = 0.45;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.ellipse(b.x, b.y, spec.range, spec.range * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    if(root.Conquest.TOWER_SPECS[b.type]){
      this.drawDefensiveTower(ctx, b.type, b.owner, b.x, b.y, b.level, b.ruined, 1.0, battle.time);
    } else if(root.Conquest.LANDMARK_SPECS?.[b.type]){
      this.drawLandmark(ctx, b.type, b.owner, b.x, b.y, b.level, b.ruined, battle.time);
    } else {
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y + 12, b.type === 'Castle' ? 54 : 40, b.type === 'Castle' ? 24 : 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const key = this.buildingArtKey(b);
      this.drawSprite(ctx, key, b.x, b.y, 1, 0);

      if(this.buildingVisualBattle !== battle){ this.buildingVisualBattle = battle; this.buildingVisuals.clear(); }
      const animKey = key.replace('Class', 'AnimClass');
      const meta = root.GAME_DATA.sprites[animKey];
      if(meta && meta.frames > 1 && !b.ruined){
        const frame = root.NativeFeedback.buildingFrame(battle.time - (b.visualSince || 0), meta.frames, 4);
        this.drawSprite(ctx, animKey, b.x, b.y, 1, frame);
      }
    }

    // Deterministic Rising Dark Smoke on Heavily Damaged Buildings (zero allocations!)
    if(!b.ruined && b.hp < b.maxHp * 0.55){
      ctx.save();
      for(let i = 0; i < 3; i++){
        const prog = ((battle.time * 0.65 + i * 0.33 + b.id * 0.17) % 1);
        const sx = b.x + Math.sin(prog * 5 + i) * 9 + (i - 1) * 10;
        const sy = b.y - 26 - prog * 42;
        ctx.fillStyle = 'rgba(30, 32, 38, 0.55)';
        ctx.globalAlpha = (1 - prog) * 0.55;
        ctx.beginPath();
        ctx.arc(sx, sy, 6 + prog * 9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawBuildingHud(ctx, battle, b, uiState){
    const owner = b.captureOwner || b.owner;
    const th = FACTION_THEME[owner] || FACTION_THEME.Gray;
    const yOff = root.Conquest.TOWER_SPECS[b.type] ? -78 : root.Conquest.LANDMARK_SPECS?.[b.type] ? -94 : (b.type === 'Castle' ? -72 : b.type === 'MageTower' ? -84 : -58);
    const y = b.y + yOff;
    const ratio = Math.max(0, Math.min(1, b.hp / Math.max(1, b.maxHp)));
    const team = battle.teamOf(owner);
    const barW = b.type === 'Castle' ? 88 : 72;

    ctx.save();
    ctx.fillStyle = 'rgba(12, 19, 34, 0.88)';
    ctx.strokeStyle = b.ruined ? '#f59e0b' : th.border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(b.x - barW / 2 - 14, y - 10, barW + 28, 19, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = th.main;
    ctx.beginPath();
    ctx.arc(b.x - barW / 2 - 4, y - 0.5, 6.2, 0, Math.PI * 2);
    ctx.fill();
    if(owner !== 'Gray'){
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(team, b.x - barW / 2 - 4, y);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(b.x - barW / 2 + 6, y - 5, barW - 2, 9, 4);
    ctx.fill();

    ctx.fillStyle = b.ruined ? '#fbbf24' : th.main;
    if(ratio > 0){
      ctx.beginPath();
      ctx.roundRect(b.x - barW / 2 + 6, y - 5, Math.max(4, (barW - 2) * ratio), 9, 4);
      ctx.fill();
    }

    ctx.font = 'bold 10px system-ui, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    const stars = b.level > 1 ? ' ' + '★'.repeat(b.level) : '';
    const lmShort = { AncientForge: '锻炉', SacredSpring: '圣泉', GrandMine: '金矿城' }[b.type];
    const text = b.ruined
      ? (b.captureOwner ? `${Math.round(ratio * 100)}%` : (lmShort ? `${lmShort}·无主` : '废墟'))
      : (lmShort ? `${lmShort} ${Math.ceil(b.hp / 100)}` : `${Math.ceil(b.hp / 100)}${stars}`);
    ctx.fillText(text, b.x + 5, y);

    // Multi-squad repair stacking feedback pill
    if(b.repairRate > 0){
      const rTxt = `+${Math.round(b.repairRate)}/s`;
      ctx.font = '700 9.5px system-ui, sans-serif';
      const rw = ctx.measureText(rTxt).width + 10;
      ctx.fillStyle = 'rgba(20, 83, 45, 0.92)';
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(b.x - rw / 2, y - 25, rw, 13, 6);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#bbf7d0';
      ctx.fillText(rTxt, b.x, y - 18.5);
    }
    ctx.restore();
  }

  drawChest(ctx, ch, time){
    if(!this.drawSprite(ctx, 'ChestClass', ch.x, ch.y, 1, time * 18)){
      ctx.save();
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#1f160f';
      ctx.lineWidth = 2;
      ctx.fillRect(ch.x - 10, ch.y - 8, 20, 14);
      ctx.strokeRect(ch.x - 10, ch.y - 8, 20, 14);
      ctx.restore();
    }
  }

  unitFormation(members){
    if(!this.unitFormationCache.has(members)){
      this.unitFormationCache.set(members, root.UnitRules.formation(members));
    }
    return this.unitFormationCache.get(members);
  }

  unitVisualKey(u, action, direction){
    const prefix = root.UnitArt.prefix(u.record);
    const suffix = a => a === 'SpecialA' ? 'SpecialA' : a === 'Stand' ? '_Die' : '_' + a;
    const face = direction || (action === 'Attack' || action === 'SpecialA' ? u.attackFacing || u.facing : u.facing);
    const wanted = prefix + face + suffix(action);
    const ready = k => root.GAME_DATA.sprites[k] && this.img(k).complete && this.img(k).naturalWidth;
    if(ready(wanted)){ this.unitVisualKeys.set(prefix + ':' + action, wanted); return wanted; }
    const prior = this.unitVisualKeys.get(prefix + ':' + action);
    if(prior && ready(prior)) return prior;
    for(const a of (action === 'SpecialA' ? ['SpecialA', 'Attack', 'Go'] : [action, 'Go'])){
      for(const d of [face, ...['Down', 'Right', 'Left', 'Up'].filter(v => v !== face)]){
        const k = prefix + d + suffix(a);
        if(ready(k)) return k;
      }
    }
    return wanted;
  }

  resolvedPose(battle, u){
    if(this.resolvedPoseBattle !== battle){ this.resolvedPoseBattle = battle; this.resolvedPoses.clear(); }
    const prior = this.resolvedPoses.get(u.id);
    if((this.renderFrameId > 0 && prior?.renderFrame === this.renderFrameId) || (u.frozen > 0 && prior)) return prior;
    const pose = root.NativeUnitAnimation.pose(battle, u, battle.time, root.GAME_DATA.sprites);
    const key = this.unitVisualKey(u, pose.action, pose.facing);
    const count = Math.max(1, root.GAME_DATA.sprites[key]?.frames || 1);
    let frame = pose.frame;
    if(pose.action === 'Attack' || pose.action === 'SpecialA'){
      frame = Math.min(count - 1, Math.max(0, (battle.time - (u.lastAttack ?? battle.time)) / Math.max(1 / 30, u.attackDuration || u.stats.attackInterval || 1) * count));
    }
    const res = { ...pose, key, frame, renderFrame: this.renderFrameId };
    this.resolvedPoses.set(u.id, res);
    if(this.resolvedPoses.size > 512) this.resolvedPoses.delete(this.resolvedPoses.keys().next().value);
    return res;
  }

  drawUnitMember(ctx, battle, u, index, mx, my, uiState){
    const pose = this.resolvedPose(battle, u);
    const meta = root.GAME_DATA.sprites[pose.key];
    const members = Math.max(1, u.stats.members);
    const frame = pose.frame + (pose.walking ? index * (meta?.frames || 20) / Math.max(3, members) : 0);
    const tone = root.NativeStatusArt.mode(u);
    const unitScale = u.avatar ? 1.5 : (u.record?.visualScale || 1);

    if(index === 0){
      if(u.avatar) this.drawSprite(ctx, 'AvatarBackLightEffectClass', u.x, u.y, 1, battle.time * 30);

      // Lv.4 Ace Promotion Gilded Command Aura Ring
      if(u.rank >= 4){
        const pulse = 0.5 + 0.5 * Math.sin(battle.time * 4 + u.id);
        ctx.save();
        ctx.strokeStyle = '#facc15';
        ctx.globalAlpha = 0.36 + pulse * 0.28;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(u.x, u.y + 4, 28 + pulse * 2.5, 14 + pulse * 1.2, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if(u.aceAura > 0){
        ctx.save();
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.42)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(u.x, u.y + 4, 22, 11, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Elite squad subtle crest ring so Vanguard/Specialist units stand out cleanly!
      if(u.record?.badgeTint){
        ctx.save();
        ctx.strokeStyle = u.record.badgeTint;
        ctx.globalAlpha = 0.52;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.ellipse(u.x, u.y + 4, 21, 10.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Authentic DivinePresence Holy Aura & Intimidiation Dread Aura subtle ground halos
      if(u.stats?.abilities?.DivinePresence || u.divineAura > 0){
        const pulse = 0.5 + 0.5 * Math.sin(battle.time * 3.8 + u.id);
        ctx.save();
        ctx.strokeStyle = '#fef08a';
        ctx.globalAlpha = u.stats?.abilities?.DivinePresence ? (0.34 + pulse * 0.24) : 0.28;
        ctx.lineWidth = u.stats?.abilities?.DivinePresence ? 1.9 : 1.3;
        ctx.beginPath();
        ctx.ellipse(u.x, u.y + 4, u.stats?.abilities?.DivinePresence ? 25 + pulse * 3 : 20, u.stats?.abilities?.DivinePresence ? 12.5 + pulse * 1.5 : 10, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if(u.stats?.abilities?.Intimidiation || u.dreadAura > 0){
        const pulse = 0.5 + 0.5 * Math.sin(battle.time * 4.4 + u.id);
        ctx.save();
        ctx.strokeStyle = '#a855f7';
        ctx.globalAlpha = u.stats?.abilities?.Intimidiation ? (0.30 + pulse * 0.22) : 0.34;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.ellipse(u.x, u.y + 4, 24 + pulse * 2, 12 + pulse, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Active buff ground rings (Shield / Drum / Pact / Overcharge)
      if(u.shieldBuff > 0 || u.drumBuff > 0 || u.pactBuff > 0 || u.overchargeBuff > 0){
        ctx.save();
        ctx.strokeStyle = u.shieldBuff > 0 ? '#fde047' : u.drumBuff > 0 ? '#fb923c' : u.pactBuff > 0 ? '#c084fc' : '#60a5fa';
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.ellipse(u.x, u.y + 4, 24, 12, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Melee engagement lock feedback (crimson clash arcs)
      if((u.engagedUntil || 0) > battle.time){
        ctx.save();
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.52)';
        ctx.lineWidth = 1.7;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.ellipse(u.x, u.y + 4, 26, 13, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Selection / Inspection ring
      const isInspected = uiState.selected?.type === 'unit' && uiState.selected.id === u.id;
      if(uiState.selectedUnitIds?.has(u.id) || isInspected){
        ctx.save();
        ctx.strokeStyle = uiState.selectedUnitIds?.has(u.id) ? '#38bdf8' : '#fde047';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(u.x, u.y + 3, 27, 14, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Per-soldier soft ground contact shadow (gives depth & grounds every figure cleanly on terrain!)
    const shadowR = u.avatar ? 14 : u.type === 'siege' ? 15 : u.type === 'cavalry' ? 10 : u.record?.name === 'Giantbots' ? 12 : 6.5;
    ctx.fillStyle = 'rgba(0, 8, 10, 0.28)';
    ctx.beginPath();
    ctx.ellipse(mx, my + 4.5, shadowR, shadowR * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();

    // Complexified per-soldier micro-choreography (stride bob, idle breath, attack lunge, hit recoil, dash lean!)
    let offX = 0, offY = 0, sx = 1, sy = 1, lean = 0;
    const phase = battle.time * 6.5 + index * 1.17 + u.id * 0.73;
    const isAttacking = pose.action === 'Attack' || pose.action === 'SpecialA';
    const dashing = (u.horrificDashUntil || 0) > battle.time;

    if(pose.walking){
      const stride = Math.abs(Math.sin(phase * (u.type === 'cavalry' ? 1.55 : 1.25)));
      offY -= stride * (u.type === 'cavalry' ? 2.6 : 1.7);
      if(u.type === 'cavalry' || dashing){
        lean = Math.cos(u.heading || 0) * (dashing ? 0.14 : 0.06);
      }
    } else if(isAttacking){
      const dur = Math.max(0.18, u.attackDuration || u.stats.attackInterval || 0.7);
      const ap = Math.max(0, Math.min(1, (battle.time - (u.lastAttack ?? battle.time)) / dur));
      const lunge = Math.sin(ap * Math.PI) * (u.stats.range > 35 ? 1.5 : 3.8);
      const face = u.attackFacing || u.facing;
      if(face === 'Right') offX += lunge;
      else if(face === 'Left') offX -= lunge;
      else if(face === 'Down') offY += lunge * 0.6;
      else if(face === 'Up') offY -= lunge * 0.6;
    } else {
      // Subtle living idle breathing sway
      const breath = Math.sin(battle.time * 2.6 + index * 1.1 + u.id) * 0.028;
      sy = 1 + breath;
      sx = 1 - breath * 0.5;
    }

    // Hit-recoil stagger jolt when struck recently
    const hitAge = battle.time - (u.lastHitAt ?? -99);
    if(hitAge >= 0 && hitAge < 0.14){
      const j = (1 - hitAge / 0.14) * 2.6;
      offX += ((u.id + index) % 2 === 0 ? 1 : -1) * j;
      offY -= j * 0.4;
    }

    // Marching dust puffs & kinetic dash/charge wind-streaks
    if(pose.walking && (u.type === 'cavalry' || u.type === 'vanguard' || u.charging || dashing) && index % 2 === 0){
      const dp = (battle.time * 3.4 + index * 0.42) % 1;
      const hx = Math.cos(u.heading || 0), hy = Math.sin(u.heading || 0) * 0.5;
      ctx.save();
      ctx.fillStyle = dashing ? 'rgba(192, 132, 252, 0.52)' : u.charging ? 'rgba(251, 146, 60, 0.45)' : 'rgba(225, 212, 185, 0.36)';
      ctx.globalAlpha = (1 - dp) * 0.52;
      ctx.beginPath();
      ctx.arc(mx - hx * (6 + dp * 10), my + 4 - hy * (4 + dp * 6), (u.charging ? 3.0 : 2.4) + dp * 3.8, 0, Math.PI * 2);
      ctx.fill();
      if(dashing || u.charging){
        ctx.strokeStyle = dashing ? 'rgba(216, 180, 254, 0.72)' : 'rgba(254, 215, 170, 0.78)';
        ctx.lineWidth = u.charging ? 2.0 : 1.7;
        ctx.beginPath();
        ctx.moveTo(mx - hx * 3, my - 6);
        ctx.lineTo(mx - hx * (u.charging ? 22 : 19), my - 6 - hy * 10);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw soldier sprite with subtle kinematic transform
    ctx.save();
    if(u.avatar && u.avatarLife != null && u.avatarLife < 8){
      ctx.globalAlpha = 0.52 + 0.45 * Math.abs(Math.sin(battle.time * 6));
    } else if(dashing){
      ctx.globalAlpha = 0.78;
    }
    ctx.translate(mx + offX, my + 2 + offY);
    if(lean) ctx.transform(1, 0, lean, 1, 0, 0);
    if(sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    if(!this.drawSprite(ctx, pose.key, 0, 0, unitScale, frame, tone)){
      const th = FACTION_THEME[u.owner] || FACTION_THEME.Gray;
      ctx.fillStyle = th.main;
      ctx.beginPath(); ctx.arc(0, -6, 5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // Active status & Lv.4 Ace ambient particles (zero array allocations, 60 FPS!)
    if(index === 0){
      if(u.avatar) this.drawSprite(ctx, 'AvatarFrontLightEffectClass', u.x, u.y, 1, battle.time * 30);
      if(u.rank >= 4 || u.heroic > 0 || u.poison > 0 || u.frozen > 0 || u.bloodlust > 0){
        ctx.save();
        for(let k = 0; k < 3; k++){
          const prog = (battle.time * 1.15 + k * 0.33 + u.id * 0.19) % 1;
          const px = u.x + Math.sin(prog * 6 + k * 2.1) * 12;
          const py = u.y - 4 - prog * 24;
          ctx.globalAlpha = (1 - prog) * 0.78;
          ctx.fillStyle = u.poison > 0 ? '#4ade80' : u.frozen > 0 ? '#7dd3fc' : u.bloodlust > 0 ? '#f87171' : '#fde047';
          ctx.beginPath(); ctx.arc(px, py, 1.8 + (1 - prog) * 1.4, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  badgePoint(battle, u){
    if(!u.garrisonId) return { x: u.x, y: u.y - 54 };
    if(!this.badgeLayoutCache || this.badgeLayoutCache.battle !== battle || this.badgeLayoutCache.time !== battle.time || this.badgeLayoutCache.count !== battle.units.length){
      const bMap = new Map(battle.buildings.map(b => [b.id, b]));
      const groups = new Map(), points = new Map();
      for(const v of battle.units){
        if(v.garrisonId && v.hp > 0){
          if(!groups.has(v.garrisonId)) groups.set(v.garrisonId, []);
          groups.get(v.garrisonId).push(v);
        }
      }
      for(const [id, group] of groups){
        const b = bMap.get(id);
        if(!b) continue;
        const baseY = b.y - (b.type === 'Castle' ? 106 : b.type === 'MageTower' ? 116 : 92);
        const cols = Math.min(5, group.length);
        group.forEach((v, idx) => {
          points.set(v.id, {
            x: b.x + (idx % 5 - (cols - 1) / 2) * 40,
            y: baseY - Math.floor(idx / 5) * 40
          });
        });
      }
      this.badgeLayoutCache = { battle, time: battle.time, count: battle.units.length, points };
    }
    return this.badgeLayoutCache.points.get(u.id) || { x: u.x, y: u.y - 54 };
  }

  drawUnitBadge(ctx, battle, u, uiState){
    const p = this.badgePoint(battle, u);
    const th = FACTION_THEME[u.owner] || FACTION_THEME.Gray;
    const hpRatio = Math.max(0, Math.min(1, u.hp / Math.max(1, u.maxHp)));
    const isSel = uiState.selectedUnitIds?.has(u.id);
    const isInspected = uiState.selected?.type === 'unit' && uiState.selected.id === u.id;
    const badgeSize = 40;
    const r = 18;
    const badgeScale = 1; // Exact 40px native badge coordinate space!

    if(this.actionVisualBattle !== battle){ this.actionVisualBattle = battle; this.actionVisuals.clear(); }
    if(this.moraleVisualBattle !== battle){ this.moraleVisualBattle = battle; this.moraleVisuals.clear(); }

    ctx.save();
    if(isSel || isInspected){
      ctx.strokeStyle = isSel ? '#38bdf8' : '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 4.5, 0, Math.PI * 2); ctx.stroke();
    }

    // Lv.4 Ace Gilded Radiant Halo behind native medallion
    if(u.rank >= 4){
      const gp = 0.55 + 0.45 * Math.sin(battle.time * 5 + u.id);
      ctx.strokeStyle = `rgba(250, 204, 21, ${(0.55 + gp * 0.4).toFixed(2)})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 3, 0, Math.PI * 2); ctx.stroke();
    }

    // Authentic Original Takeover 3-Layer Draining-Circle Health Medallion!
    // Layer 1: Glossy faction-colored sphere; Layer 2: Top-to-bottom dark depletion mask; Layer 3: Rank bezel
    const drewColor = this.drawUIAtlas(ctx, 'badge-color-' + u.owner + '.svg', p.x, p.y, badgeSize, badgeSize);
    const drewHealth = drewColor && this.drawHealthMask(ctx, hpRatio, p.x, p.y, badgeSize);
    if(!drewColor || !drewHealth){
      // Seamless draining-circle canvas fallback while WebP atlas streams on frame 1
      ctx.save();
      ctx.beginPath(); ctx.arc(p.x, p.y, r - 1.5, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = th.main;
      ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
      const emptyH = (1 - hpRatio) * (r * 2 - 3);
      if(emptyH > 0){
        ctx.fillStyle = 'rgba(28, 30, 34, 0.86)';
        ctx.fillRect(p.x - r, p.y - r + 1.5, r * 2, emptyH);
      }
      ctx.restore();
    }
    const nativeRank = Math.max(1, Math.min(3, u.rank || 1));
    if(!this.drawUIAtlas(ctx, 'badge-rank-' + nativeRank + '.svg', p.x, p.y, badgeSize, badgeSize)){
      ctx.strokeStyle = u.rank >= 3 ? '#facc15' : u.rank === 2 ? '#e2e8f0' : '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(p.x, p.y, r - 1, 0, Math.PI * 2); ctx.stroke();
    }

    // Elite subtle outer accent dot-ring so custom Vanguard/Specialist stand apart cleanly
    if(u.record?.badgeTint && u.rank < 4){
      ctx.strokeStyle = u.record.badgeTint;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(p.x, p.y, r + 1.2, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Center: Original unit portrait icon (strictly centered inside the draining medallion!)
    const iconKey = root.UnitArt.icon(u.record);
    this.drawSprite(ctx, iconKey, p.x, p.y, 0.86, 0);

    // Top-Right Quadrant: Native Veterancy Rank Star (Lv.2 Silver / Lv.3 Gold / Lv.4 Ace Crown!)
    if(u.rank > 1){
      const sx = p.x + 15.5, sy = p.y - 14.5;
      if(u.rank >= 4){
        // Radiant Lv.4 Ace Golden Crown Emblem
        ctx.save();
        ctx.translate(sx, sy);
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#713f12';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-7, 4); ctx.lineTo(-8, -4); ctx.lineTo(-3, 0); ctx.lineTo(0, -7); ctx.lineTo(3, 0); ctx.lineTo(8, -4); ctx.lineTo(7, 4);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.restore();
      } else {
        const starKey = u.rank >= 3 ? 'GoldStarIconClass' : 'SilverStarIconClass';
        if(!this.drawSprite(ctx, starKey, sx, sy, 0.78, 0)){
          ctx.fillStyle = u.rank >= 3 ? '#fbbf24' : '#e2e8f0';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.font = 'bold 11px sans-serif';
          ctx.textAlign = 'center';
          ctx.strokeText('★', sx, sy + 4);
          ctx.fillText('★', sx, sy + 4);
        }
      }
    }
    if(u.levelGlow > 0){
      const gp = Math.max(0, Math.min(1, u.levelGlow / (u.rank >= 4 ? 2.6 : 1.6)));
      ctx.save();
      ctx.strokeStyle = u.rank >= 3 ? '#fde047' : '#e2e8f0';
      ctx.globalAlpha = gp * 0.92;
      ctx.lineWidth = u.rank >= 4 ? 3.2 : 2.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 4 + (1 - gp) * 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Bottom-Left Quadrant: Native Action Animation (Moving / Melee / Ranged / Defending / Repairing)
    const actMode = root.NativeFeedback.action(u);
    const actArt = actMode && root.NativeFeedback.actions[actMode];
    if(actArt && root.GAME_DATA.sprites[actArt.key]){
      let vis = this.actionVisuals.get(u.id);
      if(!vis || vis.mode !== actMode){ vis = { mode: actMode, since: battle.time }; this.actionVisuals.set(u.id, vis); }
      if(this.actionVisuals.size > 256) for(const id of this.actionVisuals.keys()) if(!battle.unit(id)) this.actionVisuals.delete(id);
      const aFrame = root.NativeFeedback.actionFrame(actMode, battle.time - vis.since, root.GAME_DATA.sprites[actArt.key].frames);
      this.drawSprite(ctx, actArt.key, p.x, p.y, badgeScale, aFrame);
    }

    // Top-Left Quadrant: Native Morale Animation (High / Heroic / Low / Fear)
    const mMode = root.MoraleRuntime.status(u);
    const mArt = root.MoraleRuntime.art[mMode];
    if(mArt?.key && root.GAME_DATA.sprites[mArt.key]){
      let vis = this.moraleVisuals.get(u.id);
      if(!vis || vis.mode !== mMode){ vis = { mode: mMode, since: battle.time }; this.moraleVisuals.set(u.id, vis); }
      if(this.moraleVisuals.size > 256) for(const id of this.moraleVisuals.keys()) if(!battle.unit(id)) this.moraleVisuals.delete(id);
      const mFrame = root.MoraleRuntime.frame(mMode, battle.time - vis.since, root.GAME_DATA.sprites[mArt.key].frames);
      this.drawSprite(ctx, mArt.key, p.x, p.y, badgeScale, mFrame);
    }

    // Middle-Right Rim: Compact Spell-Buff / Freeze Indicator (clear of all 4 corner emblems!)
    if(u.frozen > 0 || u.chilled > 0){
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(p.x + r, p.y + 1, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if(u.shieldBuff > 0 || u.drumBuff > 0 || u.bloodlust > 0 || u.pactBuff > 0 || u.overchargeBuff > 0){
      ctx.fillStyle = u.shieldBuff > 0 ? '#fde047' : u.pactBuff > 0 ? '#c084fc' : u.overchargeBuff > 0 ? '#60a5fa' : '#fb923c';
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(p.x + r, p.y + 1, 4.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // Bottom-Right Quadrant: Multi-selection squad index
    if(isSel && uiState.selectedUnitIds.size > 1){
      const num = [...uiState.selectedUnitIds].indexOf(u.id) + 1;
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath(); ctx.arc(p.x + 15, p.y + 14, 7.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(num), p.x + 15, p.y + 14.5);
    }
    ctx.restore();
  }

  drawBattleEffects(ctx, battle, layer){
    for(const e of battle.effects){
      if(e.type === 'sound' || e.type === 'declaration') continue;
      if(e.type === 'tower_shot' || e.type === 'tower_frost' || e.type === 'tower_aura' || e.type === 'tower_chain' || e.type === 'promotion_pillar' || e.type === 'biome_wave' || e.type === 'shadow_dash' || e.type === 'dash_ghost' || e.type === 'shield_block' || e.type === 'brace' || e.type === 'resurrect'){
        if(layer !== 'above') continue;
        const p = Math.max(0, Math.min(1, 1 - e.t / e.max));
        ctx.save();
        if(e.type === 'shadow_dash'){
          const col = e.owner === 'Red' ? '#fb7185' : '#c084fc';
          ctx.strokeStyle = col;
          ctx.globalAlpha = (1 - p) * 0.85;
          ctx.lineWidth = 5 * (1 - p * 0.5);
          ctx.beginPath();
          ctx.moveTo(e.x, e.y - 10);
          ctx.lineTo(e.tx, e.ty - 10);
          ctx.stroke();
          ctx.fillStyle = e.owner === 'Red' ? 'rgba(190, 18, 60, 0.35)' : 'rgba(126, 34, 206, 0.38)';
          ctx.beginPath();
          ctx.ellipse(e.x, e.y - 4, 12 + p * 18, 7 + p * 10, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if(e.type === 'dash_ghost'){
          ctx.fillStyle = e.owner === 'Red' ? 'rgba(244, 63, 94, 0.42)' : 'rgba(168, 85, 247, 0.45)';
          ctx.globalAlpha = (1 - p) * 0.72;
          ctx.beginPath();
          ctx.ellipse(e.x, e.y - 10, 8 * (1 - p * 0.3), 13 * (1 - p * 0.2), 0, 0, Math.PI * 2);
          ctx.fill();
        } else if(e.type === 'shield_block'){
          ctx.strokeStyle = '#93c5fd';
          ctx.globalAlpha = (1 - p) * 0.92;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(e.x, e.y - 4, 9 + p * 7, -Math.PI * 0.85, -Math.PI * 0.15);
          ctx.stroke();
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(e.x - 4, e.y - 14 - p * 4);
          ctx.lineTo(e.x + 4, e.y - 10 - p * 6);
          ctx.stroke();
        } else if(e.type === 'brace'){
          ctx.strokeStyle = '#38bdf8';
          ctx.globalAlpha = (1 - p) * 0.95;
          ctx.lineWidth = 3.0;
          const r = 10 + p * 12;
          ctx.beginPath();
          ctx.moveTo(e.x - r, e.y - r * 0.7); ctx.lineTo(e.x + r, e.y + r * 0.7);
          ctx.moveTo(e.x + r, e.y - r * 0.7); ctx.lineTo(e.x - r, e.y + r * 0.7);
          ctx.stroke();
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(e.x, e.y + 4, 14 + p * 14, 7 + p * 7, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if(e.type === 'resurrect'){
          const isPurple = e.owner === 'Purple';
          const grad = ctx.createLinearGradient(e.x, e.y - 54, e.x, e.y + 6);
          grad.addColorStop(0, 'rgba(255,255,255,0)');
          grad.addColorStop(0.55, isPurple ? 'rgba(192, 132, 252, 0.55)' : 'rgba(253, 224, 71, 0.58)');
          grad.addColorStop(1, isPurple ? 'rgba(168, 85, 247, 0.08)' : 'rgba(74, 222, 128, 0.08)');
          ctx.globalAlpha = Math.sin(p * Math.PI);
          ctx.fillStyle = grad;
          ctx.fillRect(e.x - 9, e.y - 54, 18, 60);
          ctx.fillStyle = isPurple ? '#e9d5ff' : '#fef9c3';
          for(let k = 0; k < 4; k++){
            const px = e.x + Math.sin(k * 1.9 + p * 5) * 10;
            const py = e.y + 2 - p * 38 - k * 5;
            ctx.beginPath(); ctx.arc(px, py, 2.2 * (1 - p * 0.5), 0, Math.PI * 2); ctx.fill();
          }
        } else if(e.type === 'promotion_pillar'){
          const fade = Math.sin(p * Math.PI);
          const col = e.owner === 'Red' ? '#fb923c' : e.owner === 'Blue' ? '#38bdf8' : e.owner === 'Purple' ? '#c084fc' : '#fde047';
          const grad = ctx.createLinearGradient(e.x, e.y - 160, e.x, e.y + 10);
          grad.addColorStop(0, 'rgba(255, 251, 235, 0)');
          grad.addColorStop(0.55, 'rgba(253, 224, 71, 0.36)');
          grad.addColorStop(1, 'rgba(253, 224, 71, 0.05)');
          ctx.globalAlpha = fade;
          ctx.fillStyle = grad;
          ctx.fillRect(e.x - 16 * (1 - p * 0.35), e.y - 165, 32 * (1 - p * 0.35), 175);
          ctx.strokeStyle = col;
          ctx.lineWidth = 3 * (1 - p * 0.5);
          ctx.beginPath();
          ctx.ellipse(e.x, e.y + 4, 18 + p * 54, 9 + p * 27, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if(e.type === 'tower_chain' && e.points?.length >= 2){
          const alpha = Math.max(0, 1 - p * 0.9);
          for(let pass = 0; pass < 2; pass++){
            ctx.strokeStyle = pass === 0 ? (e.color || '#a855f7') : '#f5f3ff';
            ctx.lineWidth = pass === 0 ? 5.2 * alpha : 2.1 * alpha;
            ctx.globalAlpha = pass === 0 ? alpha * 0.65 : alpha;
            ctx.beginPath();
            for(let i = 0; i < e.points.length - 1; i++){
              const a = e.points[i], b = e.points[i + 1];
              if(i === 0) ctx.moveTo(a.x, a.y);
              const mx1 = a.x + (b.x - a.x) * 0.35 + Math.sin((e.id || 1) * 7 + i * 3 + p * 18) * 11;
              const my1 = a.y + (b.y - a.y) * 0.35 + Math.cos((e.id || 1) * 5 + i * 4) * 9;
              const mx2 = a.x + (b.x - a.x) * 0.70 - Math.sin((e.id || 1) * 9 + i * 2 + p * 14) * 10;
              const my2 = a.y + (b.y - a.y) * 0.70 - Math.cos((e.id || 1) * 6 + i * 5) * 8;
              ctx.lineTo(mx1, my1); ctx.lineTo(mx2, my2); ctx.lineTo(b.x, b.y);
            }
            ctx.stroke();
          }
          for(let i = 1; i < e.points.length; i++){
            ctx.strokeStyle = '#e9d5ff';
            ctx.globalAlpha = alpha * 0.85;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(e.points[i].x, e.points[i].y, 6 + p * 12, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else if(e.type === 'biome_wave'){
          const fb = FACTION_BIOME[e.owner];
          const col = fb?.wave || '#fde047';
          const rad = (e.r || 220) * (0.18 + Math.pow(p, 0.72) * 0.82);
          ctx.strokeStyle = col;
          ctx.globalAlpha = (1 - p) * 0.85;
          ctx.lineWidth = 4.5 * (1 - p * 0.55);
          ctx.beginPath();
          ctx.ellipse(e.x, e.y + 6, rad, rad * 0.62, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = col;
          ctx.globalAlpha = (1 - p) * 0.14;
          ctx.fill();
        } else if(e.type === 'tower_aura'){
          const rad = (e.r || 110) * (0.35 + p * 0.65);
          ctx.strokeStyle = e.color || '#4ade80';
          ctx.globalAlpha = (1 - p) * 0.85;
          ctx.lineWidth = 3 * (1 - p * 0.5);
          ctx.beginPath();
          ctx.ellipse(e.x, e.y, rad, rad * 0.52, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = e.color || '#4ade80';
          ctx.globalAlpha = (1 - p) * 0.14;
          ctx.fill();
        } else if(e.type === 'tower_frost'){
          ctx.strokeStyle = '#70e8ff';
          ctx.fillStyle = 'rgba(112, 232, 255, 0.22)';
          ctx.globalAlpha = 1 - p;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(e.x, e.y, e.r * p, e.r * 0.55 * p, 0, 0, Math.PI * 2);
          ctx.fill(); ctx.stroke();
        } else {
          const arc = e.kind === 'cannon' ? 48 : 22;
          const x = e.x + (e.tx - e.x) * p;
          const y = e.y + (e.ty - e.y) * p - Math.sin(p * Math.PI) * arc;
          const r = e.kind === 'cannon' ? 5.5 : e.kind === 'frost' ? 4.5 : 3.2;
          ctx.fillStyle = e.color || '#fde047';
          ctx.globalAlpha = 0.28;
          ctx.beginPath(); ctx.arc(x, y, r * 2.1, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
        continue;
      }

      if(!root.NativeFeedback.effectInLayer(e, layer, root.GAME_DATA.sprites)) continue;
      const p = Math.max(0, Math.min(1, 1 - e.t / e.max));
      ctx.save();
      ctx.globalAlpha = Math.min(1, e.t * 3);

      if(e.type === 'magic'){
        const meta = root.GAME_DATA.sprites[e.fx];
        const elapsed = e.max - e.t;
        if(meta && elapsed >= 0){
          ctx.globalAlpha = e.static ? Math.min(1, e.t) : 1;
          const count = Math.max(1, meta.frames - 2);
          const frame = e.static ? 0 : e.fullFrames ? Math.min(meta.frames - 1, elapsed * (e.fps || 30)) : 1 + (e.loop ? (elapsed * (e.fps || 30)) % count : Math.min(count, elapsed * (e.fps || 30)));
          this.drawSprite(ctx, e.fx, e.x, e.y, 1, frame);
        }
      } else if(e.type === 'treasure'){
        this.drawSprite(ctx, 'goldMessageClass', e.x, e.y + 8, 1, p * 39);
        ctx.font = '800 15px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#1e130b'; ctx.lineWidth = 3;
        ctx.strokeText(`+${e.value || 500}G`, e.x, e.y - 28 - p * 26);
        ctx.fillStyle = '#fde047';
        ctx.fillText(`+${e.value || 500}G`, e.x, e.y - 28 - p * 26);
      } else if(e.type === 'damage'){
        ctx.textAlign = 'center';
        const special = e.crit || e.charge || e.ambush || e.brace;
        ctx.font = special ? '900 14.5px system-ui, sans-serif' : '800 12.5px system-ui, sans-serif';
        ctx.strokeStyle = '#1c0f0e'; ctx.lineWidth = 2.8;
        const prefix = e.crit ? '暴击 ' : e.ambush ? '暗袭 ' : e.charge ? '冲锋 ' : e.brace ? '稳阵 ' : '';
        const txt = prefix + '-' + e.value;
        ctx.strokeText(txt, e.x, e.y - p * 25);
        ctx.fillStyle = e.crit ? '#facc15' : e.ambush ? '#e879f9' : e.charge ? '#fb923c' : e.brace ? '#7dd3fc' : e.ranged ? '#fde047' : '#fb7185';
        ctx.fillText(txt, e.x, e.y - p * 25);
      } else if(e.type === 'arrow'){
        ctx.globalAlpha = 1;
        const pt = root.NativeFeedback.arrowPoint(e, p);
        const prevPt = root.NativeFeedback.arrowPoint(e, Math.max(0, p - 0.12));
        const ang = Math.atan2(pt.y - prevPt.y, pt.x - prevPt.x);
        // 1. Native Flash Projectile Sprite (Gunsmiths rifle, Gunbot, Giantbot, Zealot, Acolyte/Wizard, Catapult boulder!)
        if(e.projectileKey === 'BulletClass'){
          // Crisp musket volley muzzle flash + powder smoke + bright metallic bullet tracer for Blue T1 Gunsmiths!
          if(p < 0.35){
            const mp = p / 0.35;
            ctx.fillStyle = `rgba(254, 240, 138, ${(1 - mp) * 0.92})`;
            ctx.beginPath(); ctx.arc(e.x, e.y, 4.5 * (1 - mp * 0.5), 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = `rgba(226, 232, 240, ${(1 - mp) * 0.55})`;
            ctx.beginPath(); ctx.arc(e.x + Math.cos(ang) * (4 + mp * 8), e.y + Math.sin(ang) * (4 + mp * 8) - mp * 4, 3 + mp * 4, 0, Math.PI * 2); ctx.fill();
          }
          ctx.strokeStyle = 'rgba(254, 249, 195, 0.92)';
          ctx.lineWidth = 2.0;
          ctx.beginPath(); ctx.moveTo(prevPt.x, prevPt.y); ctx.lineTo(pt.x, pt.y); ctx.stroke();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath(); ctx.arc(pt.x, pt.y, 2.2, 0, Math.PI * 2); ctx.fill();
        } else if(e.projectileKey && root.NativeFeedbackArt?.[e.projectileKey]){
          // Glowing energy or dust trail behind native projectile
          ctx.strokeStyle = e.frost ? 'rgba(103, 232, 249, 0.7)' : e.fire ? 'rgba(251, 146, 60, 0.72)' : e.poison ? 'rgba(74, 222, 128, 0.65)' : e.projectileKey === 'CatapultMissileClass' ? 'rgba(214, 198, 172, 0.55)' : 'rgba(254, 240, 138, 0.75)';
          ctx.lineWidth = e.projectileKey === 'CatapultMissileClass' ? 3.2 : 2.2;
          ctx.beginPath(); ctx.moveTo(prevPt.x, prevPt.y); ctx.lineTo(pt.x, pt.y); ctx.stroke();
          const spin = e.projectileKey === 'CatapultMissileClass' ? p * Math.PI * 3 : ang;
          if(!this.drawFeedbackSprite(ctx, e.projectileKey, pt.x, pt.y, e.projectileKey === 'CatapultMissileClass' ? 1.35 : 1.15, spin)){
            root.NativeFeedback.drawArrow(ctx, e, p);
          }
        } else {
          // 2. Staggered Multi-Arrow / Crossbow Bolt Volley (scales with live archer count!)
          const count = Math.max(1, Math.min(4, Math.ceil((e.members || 3) / 2.5)));
          const seed = e.id || 1;
          for(let k = 0; k < count; k++){
            const stagger = (k - (count - 1) / 2) * 0.09;
            const pk = Math.max(0, Math.min(1, p - Math.abs(stagger) * 0.45));
            const ox = Math.sin(seed * 3.1 + k * 2.3) * 10;
            const oy = Math.cos(seed * 2.7 + k * 1.9) * 6;
            const a = root.NativeFeedback.arrowPoint({ ...e, x: e.x + ox, y: e.y + oy, tx: e.tx + ox * 0.6, ty: e.ty + oy * 0.6 }, pk);
            const b = root.NativeFeedback.arrowPoint({ ...e, x: e.x + ox, y: e.y + oy, tx: e.tx + ox * 0.6, ty: e.ty + oy * 0.6 }, Math.max(0, pk - 0.14));
            // Feathered wind streak tail
            ctx.strokeStyle = e.poison ? 'rgba(74, 222, 128, 0.75)' : e.pierce ? 'rgba(253, 224, 71, 0.85)' : e.frost ? 'rgba(125, 211, 252, 0.8)' : 'rgba(241, 245, 249, 0.55)';
            ctx.lineWidth = e.pierce ? 2.0 : 1.4;
            ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(a.x, a.y); ctx.stroke();
            // Dark iron arrowhead shaft
            const ka = Math.atan2(a.y - b.y, a.x - b.x);
            ctx.strokeStyle = '#18181b';
            ctx.lineWidth = 1.6;
            ctx.beginPath(); ctx.moveTo(a.x - Math.cos(ka) * 5, a.y - Math.sin(ka) * 5); ctx.lineTo(a.x + Math.cos(ka) * 3, a.y + Math.sin(ka) * 3); ctx.stroke();
          }
        }
        // Impact splash / frost / poison ring right as projectile strikes
        if(p > 0.82){
          const ip = (p - 0.82) / 0.18;
          ctx.strokeStyle = e.frost ? '#67e8f9' : e.poison ? '#4ade80' : e.fire ? '#fb923c' : e.splash ? '#e7d5b4' : '#fef08a';
          ctx.globalAlpha = (1 - ip) * 0.85;
          ctx.lineWidth = e.splash ? 2.6 : 1.6;
          ctx.beginPath();
          ctx.ellipse(e.tx, e.ty + 2, (e.splash ? 16 : 6) + ip * (e.splash ? 22 : 9), (e.splash ? 8 : 3) + ip * (e.splash ? 11 : 4.5), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if(e.type === 'hit'){
        // Complexified Dual-Blade Clash Arcs + Metallic Sparks + Cavalry Charge Shockwave!
        const ang = Math.atan2(e.ty - e.y, e.tx - e.x);
        if(e.charge){
          // Dramatic Cavalry Charge Crescent Impact Wave!
          ctx.strokeStyle = '#fb923c';
          ctx.lineWidth = 4.2 * (1 - p * 0.55);
          ctx.globalAlpha = (1 - p) * 0.92;
          ctx.beginPath();
          ctx.arc(e.tx, e.ty, 10 + p * 22, ang - 1.35, ang + 1.35);
          ctx.stroke();
          ctx.fillStyle = 'rgba(254, 215, 170, 0.35)';
          ctx.beginPath();
          ctx.ellipse(e.tx, e.ty + 4, 14 + p * 18, 7 + p * 9, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        // Primary & counter crossed steel slash arcs
        ctx.strokeStyle = e.ambush ? '#e879f9' : e.frost ? '#7dd3fc' : e.poison ? '#86efac' : '#fffbeb';
        ctx.lineWidth = (e.ambush ? 3.2 : 2.6) * (1 - p * 0.45);
        ctx.globalAlpha = 1 - p;
        ctx.beginPath();
        ctx.arc(e.tx, e.ty, 7 + p * 10, ang - 1.2, ang + 1.2);
        ctx.stroke();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 1.8 * (1 - p * 0.5);
        ctx.beginPath();
        ctx.arc(e.tx, e.ty, 5 + p * 7, ang + 1.8, ang + 3.8);
        ctx.stroke();

        // Directional clash sparks
        ctx.strokeStyle = e.charge ? '#fb923c' : '#fde047';
        ctx.lineWidth = 1.6;
        const sparks = e.charge ? 6 : 4;
        for(let i = 0; i < sparks; i++){
          const a = ang + (i - (sparks - 1) / 2) * 0.72;
          ctx.beginPath();
          ctx.moveTo(e.tx + Math.cos(a) * (3 + p * 3), e.ty + Math.sin(a) * (3 + p * 3));
          ctx.lineTo(e.tx + Math.cos(a) * (8 + p * (e.charge ? 18 : 12)), e.ty + Math.sin(a) * (8 + p * (e.charge ? 18 : 12)));
          ctx.stroke();
        }
      } else if(e.type === 'death'){
        const death = root.NativeFeedback.deathVisual(e, root.GAME_DATA.sprites);
        ctx.globalAlpha = death.alpha;
        this.drawSprite(ctx, death.key, e.x, e.y, 1, death.frame);
      }
      ctx.restore();
    }
  }

  drawOrderPath(ctx, points, owner){
    if(points.length < 2) return;
    const th = FACTION_THEME[owner] || FACTION_THEME.Green;
    ctx.save();
    ctx.strokeStyle = th.border;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.stroke();
    ctx.restore();
  }

  drawInteractionOverlays(ctx, battle, uiState){
    if(uiState.drag?.mode === 'unit' && Math.hypot(uiState.mouse.x - uiState.drag.start.x, uiState.mouse.y - uiState.drag.start.y) > 8){
      const from = uiState.drag.start, to = uiState.mouse;
      const th = FACTION_THEME[battle.player] || FACTION_THEME.Green;
      const ang = Math.atan2(to.y - from.y, to.x - from.x);
      ctx.save();
      ctx.strokeStyle = uiState.dragHostile ? '#fb7185' : th.border;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 6]);
      ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(to.x, to.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = uiState.dragHostile ? '#fb7185' : th.border;
      ctx.translate(to.x, to.y); ctx.rotate(ang);
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-9, -7); ctx.lineTo(-5, 0); ctx.lineTo(-9, 7); ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if(uiState.drag?.mode === 'box'){
      const a = uiState.drag.start, b = uiState.mouse;
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      ctx.restore();
    }

    if(uiState.pendingSpell && battle.player){
      const spec = battle.spellSpec(uiState.pendingSpell, battle.player);
      const rad = spec?.row?.radius || 110;
      ctx.save();
      ctx.strokeStyle = '#fde047';
      ctx.fillStyle = 'rgba(253, 224, 71, 0.14)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.ellipse(uiState.mouse.x, uiState.mouse.y, rad, rad * 0.5, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // =========================================================
  // Interactive Minimap Renderer
  // =========================================================

  renderMinimap(miniCanvas, bp, battle){
    if(!miniCanvas || !bp || !this.terrainCanvas.width) return;
    const ctx = miniCanvas.getContext('2d');
    const mw = miniCanvas.width, mh = miniCanvas.height;
    const sx = mw / bp.width, sy = mh / bp.height;

    ctx.clearRect(0, 0, mw, mh);
    ctx.drawImage(this.terrainCanvas, 0, 0, mw, mh);

    if(battle){
      for(const b of battle.buildings){
        const th = FACTION_THEME[b.captureOwner || b.owner] || FACTION_THEME.Gray;
        ctx.fillStyle = th.main;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1;
        const r = b.type === 'Castle' ? 4.2 : root.Conquest.LANDMARK_SPECS?.[b.type] ? 3.8 : root.Conquest.TOWER_SPECS[b.type] ? 2.5 : 3.2;
        ctx.beginPath();
        ctx.arc(b.x * sx, b.y * sy, r, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      }
      for(const u of battle.units){
        if(u.hp <= 0 || u.garrisonId) continue;
        const th = FACTION_THEME[u.owner] || FACTION_THEME.Gray;
        ctx.fillStyle = th.light;
        ctx.fillRect(u.x * sx - 1.3, u.y * sy - 1.3, 2.6, 2.6);
      }
    } else {
      for(const e of bp.entities){
        if(e.kind === 'Chest' || e.kind === 'Ogre') continue;
        const th = FACTION_THEME[e.owner] || FACTION_THEME.Gray;
        ctx.fillStyle = th.main;
        ctx.beginPath();
        ctx.arc(e.x * sx, e.y * sy, e.kind === 'Castle' ? 4 : 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Camera viewport rect
    const halfW = (this.viewW / 2) / this.camera.zoom;
    const halfH = (this.viewH / 2) / this.camera.zoom;
    const vx = (this.camera.x - halfW) * sx;
    const vy = (this.camera.y - halfH) * sy;
    const vw = halfW * 2 * sx;
    const vh = halfH * 2 * sy;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(vx, vy, vw, vh);
  }

  // =========================================================
  // WYSIWYG MAP EDITOR RENDER
  // =========================================================

  renderEditor(editor, compiled, mouseWorld, time){
    const bp = editor.blueprint;
    this.ensureTerrainCache(bp, compiled, null);
    const ctx = this.ctx;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const bio = root.SandboxMapGen.BIOMES[bp.biome] || root.SandboxMapGen.BIOMES.emerald;
    if(bp.isClassic){
      if(bp.nativeLevel === 'highlands'){
        ctx.fillStyle = '#0f1f30';
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      } else {
        const og = ctx.createRadialGradient(this.viewW * 0.5, this.viewH * 0.5, 80, this.viewW * 0.5, this.viewH * 0.5, Math.max(this.viewW, this.viewH) * 0.72);
        og.addColorStop(0, '#62c3dc');
        og.addColorStop(0.58, '#2b7b99');
        og.addColorStop(1, '#10354a');
        ctx.fillStyle = og;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      }
    } else {
      ctx.fillStyle = bio.waterDeep;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    ctx.save();
    ctx.translate(this.viewW / 2, this.viewH / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);

    if(bp.isClassic && this.nativeTerrainWorld){
      if(bp.nativeLevel === 'highlands'){
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(this.nativeTerrainWorld.left, this.nativeTerrainWorld.top, this.nativeTerrainWorld.canvas.width, this.nativeTerrainWorld.canvas.height, 14);
        ctx.clip();
        ctx.drawImage(this.nativeTerrainWorld.canvas, this.nativeTerrainWorld.left, this.nativeTerrainWorld.top);
        ctx.restore();
        ctx.save();
        ctx.strokeStyle = 'rgba(234, 179, 8, 0.45)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(this.nativeTerrainWorld.left, this.nativeTerrainWorld.top, this.nativeTerrainWorld.canvas.width, this.nativeTerrainWorld.canvas.height, 14);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.drawImage(this.nativeTerrainWorld.canvas, this.nativeTerrainWorld.left, this.nativeTerrainWorld.top);
      }
      for(const lo of (this.nativeTerrainWorld.objects || [])){
        ctx.drawImage(lo.image, lo.x + lo.offsetX, lo.y + lo.offsetY);
      }
    } else {
      ctx.drawImage(this.terrainCanvas, 0, 0);
    }
    this.drawAmbientWater(ctx, time);

    const entMap = new Map(bp.entities.map(e => [e.uid, e]));
    ctx.save();
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.42)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 6]);
    for(const [u1, u2] of bp.edges){
      const a = entMap.get(u1), b = entMap.get(u2);
      if(!a || !b) continue;
      ctx.beginPath(); ctx.moveTo(a.x, a.y + 12); ctx.lineTo(b.x, b.y + 12); ctx.stroke();
    }
    ctx.setLineDash([]);

    if(editor.tool === 'road' && editor.roadFromUid){
      const from = entMap.get(editor.roadFromUid);
      if(from){
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(mouseWorld.x, mouseWorld.y); ctx.stroke();
      }
    }
    ctx.restore();

    for(const n of compiled.nodes){
      if(n.markerClass !== 'NodeBuildHereClass') continue;
      ctx.save();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(n.x, n.y, 13, 8, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore();
    }

    const sorted = bp.entities.slice().sort((a, b) => a.y - b.y);
    for(const ent of sorted){
      const isSel = editor.selectedUid === ent.uid;
      const isRoadStart = editor.roadFromUid === ent.uid;
      const th = FACTION_THEME[ent.owner] || FACTION_THEME.Gray;

      if(isSel || isRoadStart){
        ctx.save();
        ctx.strokeStyle = isRoadStart ? '#38bdf8' : '#fde047';
        ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.ellipse(ent.x, ent.y + 8, 52, 26, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }

      if(ent.kind === 'Chest'){
        this.drawChest(ctx, ent, time);
      } else if(ent.kind === 'Ogre'){
        if(!this.drawSprite(ctx, 'GrayMagicDown_Go', ent.x, ent.y, 1.15, (time * 12) % 10)){
          ctx.fillStyle = '#a8a29e'; ctx.beginPath(); ctx.arc(ent.x, ent.y - 10, 16, 0, Math.PI * 2); ctx.fill();
        }
      } else if(root.Conquest.TOWER_SPECS[ent.kind]){
        this.drawDefensiveTower(ctx, ent.kind, ent.owner, ent.x, ent.y, ent.level, ent.owner === 'Gray', 1, time);
      } else if(root.Conquest.LANDMARK_SPECS?.[ent.kind]){
        this.drawLandmark(ctx, ent.kind, ent.owner, ent.x, ent.y, ent.level, ent.owner === 'Gray', time);
      } else {
        const fakeB = { type: ent.kind === 'Warcamp' ? 'Town' : ent.kind, visualType: ent.kind, owner: ent.owner, ruined: ent.owner === 'Gray' };
        const key = this.buildingArtKey(fakeB);
        if(!this.drawSprite(ctx, key, ent.x, ent.y, 1, 0)){
          ctx.fillStyle = th.main; ctx.beginPath(); ctx.arc(ent.x, ent.y, 24, 0, Math.PI * 2); ctx.fill();
        }
      }

      // Clean minimal label pill
      const kindMeta = root.SandboxEditor.ENTITY_PALETTE.find(p => p.kind === ent.kind);
      const label = `${kindMeta?.label || ent.kind}${ent.level > 1 ? ' Lv.' + ent.level : ''}`;
      ctx.save();
      ctx.font = '700 11px system-ui, "PingFang SC", sans-serif';
      const tw = ctx.measureText(label).width + 20;
      ctx.fillStyle = 'rgba(12, 19, 34, 0.88)';
      ctx.strokeStyle = th.border;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(ent.x - tw / 2, ent.y + 20, tw, 19, 8);
      ctx.fill(); ctx.stroke();

      ctx.fillStyle = th.main;
      ctx.beginPath(); ctx.arc(ent.x - tw / 2 + 8, ent.y + 29.5, 3.5, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, ent.x + 4, ent.y + 29.5);
      ctx.restore();
    }

    if((editor.tool === 'place' || editor.tool === 'island') && mouseWorld){
      ctx.save();
      ctx.globalAlpha = 0.56;
      if(editor.tool === 'island'){
        ctx.strokeStyle = '#34d399';
        ctx.fillStyle = 'rgba(52, 211, 153, 0.2)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.ellipse(mouseWorld.x, mouseWorld.y, 140, 96, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      } else {
        const th = FACTION_THEME[editor.placeOwner] || FACTION_THEME.Gray;
        ctx.strokeStyle = th.border;
        ctx.fillStyle = th.tint;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(mouseWorld.x, mouseWorld.y, 38, 20, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }
}

const api = { ModernRenderer, FACTION_THEME };
if(typeof module !== 'undefined') module.exports = api;
else root.ModernRenderer = api;
})(typeof window !== 'undefined' ? window : globalThis);
