/* Takeover: Modern Sandbox & Spectator App Controller (Clean UI + Squad Detail Card + Minimap + 6 Spells) */
(function(root){
'use strict';

const $ = id => document.getElementById(id);
const { Battle, TYPES, BUILD, TOWER_SPECS, LANDMARK_SPECS, TERRAIN_INFO, COLOR_NAMES, dist } = root.Conquest;
const MapGen = root.SandboxMapGen;
const { MapEditor, ENTITY_PALETTE } = root.SandboxEditor;
const { ModernRenderer, FACTION_THEME } = root.ModernRenderer;
const AI_PERSONALITIES = root.EnemyAI.AI_PERSONALITIES;
const FACTIONS_ORDER = ['Green', 'Red', 'Blue', 'Purple'];
const ALL_TEAMS = ['A', 'B', 'C', 'D'];

const TRAIT_LABELS = {
  ShieldWall: v => ({ text: `盾墙 ${v}%`, tip: `远程箭矢/弹幕伤害减免 ${v}%` }),
  LongSpear: v => ({ text: `长矛反骑 +${v}%`, tip: `对骑兵伤害 +${v}%，且可稳阵格挡骑兵冲锋击退并大幅削弱冲锋爆发` }),
  Discipline: () => ({ text: '铁律抗恐', tip: '军纪严明，免疫恐惧溃散与威慑光环' }),
  DivinePresence: v => ({ text: `神圣光环 ${v}`, tip: `持续鼓舞周围 125 范围友军士气、加速驱散恐惧，且对亡灵增伤` }),
  MartialArtists: () => ({ text: '近战无惩', tip: '远程单位在近身肉搏时无伤害惩罚' }),
  PoisonImmunity: () => ({ text: '百毒不侵', tip: '完全免疫剧毒侵蚀效果' }),
  Mechanism: () => ({ text: '器械体', tip: '免疫士气/恐惧/剧毒/击退/墓穴转化，享受工匠暴击加成' }),
  SiegeWeapon: v => ({ text: `攻城 +${v * 10}%`, tip: `对城池、据点与防御塔造成额外攻城破坏` }),
  Berserk: () => ({ text: '残血狂暴', tip: '血量越低攻速越快，最高 +50% 攻速' }),
  Charge: v => ({ text: `冲锋破阵 ×${v}`, tip: `接敌疾驰提速 32%，首击造成 ${v} 倍伤害并击退震慑敌阵（脱战自动重置）` }),
  SplashDamage: v => ({ text: `范围溅射 ${v}`, tip: `攻击对落点周围 ${v} 范围内多个敌兵造成群体溅射` }),
  BurnAura: () => ({ text: '烈焰灼烧', tip: '火焰法术爆炸，造成范围烈焰溅射' }),
  FreezeArrow: v => ({ text: `寒冰箭矢 ${v}%`, tip: `命中后令目标移速与攻速降低 ${v}%` }),
  FreezeBlast: v => ({ text: `范围冰爆 ${v}%`, tip: `命中后引爆冰霜新星，减速周围 68 范围内所有敌军 ${v}%` }),
  Undead: () => ({ text: '亡灵不朽', tip: '免疫士气波动、恐惧与剧毒' }),
  Poisonous: v => ({ text: `剧毒侵蚀 ${v}`, tip: `命中令活体目标持续中毒掉血（每 3 秒发作）` }),
  HorrificDash: v => ({ text: `幽影闪现 ${v}`, tip: `中近距瞬身突袭敌阵，期间闪避 50% 远程伤害并触发 +30% 暗袭爆发与士气震慑` }),
  Intimidiation: v => ({ text: `恐惧威慑 ${v}`, tip: `攻击与 105 范围恐惧光环持续瓦解周围活体敌军士气` }),
  Lifesteal: v => ({ text: `吸血 ${v}%`, tip: `将造成伤害的 ${v}% 转化为自身生命回复` }),
  ArmorPierce: v => ({ text: `破甲 ${v}%`, tip: `远程攻击无视目标 ${v}% 盾墙格挡` })
};

class ModernTakeoverApp {
  constructor(){
    this.canvas = $('battleCanvas');
    this.minimapCanvas = $('minimapCanvas');
    this.renderer = new ModernRenderer(this.canvas);
    this.mode = 'editor'; // 'editor' | 'battle'
    this.blueprint = MapGen.generateMap({ template: 'archipelago', biome: 'emerald', factionCount: 4 });
    this.compiled = MapGen.compileBlueprint(this.blueprint);
    this.editor = new MapEditor(this.blueprint, rebuild => this.onEditorChanged(rebuild));

    this.battle = null;
    this.clock = new root.SimulationClock.FixedClock();
    this.motion = new root.SimulationClock.LocalMotion();
    this.paused = false;
    this.speed = 1;
    this.audioOn = false;
    this.resultShown = false;

    // UI Tabs & Collapse state
    this.editorTab = 'map';
    this.battleTab = 'ranks';
    this.rightCollapsed = false;

    // Interactive battle state
    this.selected = null; // { type: 'building'|'slot'|'unit', id }
    this.selectedUnitIds = new Set();
    this.pendingSpell = null;
    this.drag = null;
    this.mouseWorld = { x: 1050, y: 660 };
    this.panState = null;
    this.minimapDragging = false;
    this.spaceHeld = false;
    this.keysHeld = new Set();

    // Signature-gated HUD refresh trackers
    this.lastUiTick = 0;
    this.lastMinimapTick = 0;
    this.lastDockSig = '';
    this.lastBarSig = '';
    this.lastBoardSig = '';
    this.lastFeedSig = '';
    this.lastInfoSig = '';
    this.lastSparkLen = -1;
    this.fpsFrames = 0;
    this.fpsAt = performance.now();
    this.toastTimer = null;

    this.bindControls();
    this.bindTabs();
    this.bindCanvasEvents();
    this.bindMinimapEvents();
    this.bindKeyboard();

    this.fitCameraForCurrentMode();
    this.syncModeUI();
    this.renderEditorSidebar();
    this.renderSavedMapsList();

    // Main 60 FPS Loop
    let prev = performance.now();
    const tick = now => {
      const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000));
      prev = now;
      this.fpsFrames++;
      if(now - this.fpsAt >= 600){
        const fps = Math.round(this.fpsFrames * 1000 / (now - this.fpsAt));
        const fpsEl = $('fpsCounter');
        if(fpsEl) fpsEl.textContent = fps + ' FPS';
        this.fpsFrames = 0;
        this.fpsAt = now;
      }

      this.stepCameraKeys(dt);

      if(this.mode === 'battle' && this.battle){
        if(!this.paused && !this.battle.result){
          const stepSize = this.clock.step;
          this.clock.accumulator += Math.min(0.06, dt) * this.speed;
          const totalSteps = Math.min(10, Math.floor((this.clock.accumulator + 1e-9) / stepSize));
          for(let i = 0; i < totalSteps; i++){
            if(this.battle.result) break;
            if(i === totalSteps - 1) this.motion.beforeStep(this.battle);
            this.battle.update(stepSize);
            this.clock.accumulator -= stepSize;
          }
          if(this.clock.accumulator > stepSize * 4) this.clock.accumulator = 0;
          if(this.clock.accumulator < 0) this.clock.accumulator = 0;
        } else {
          this.clock.reset();
        }

        if(this.audioOn) root.NativeAudio.tick(this.battle, !this.battle.result);

        const visualUnits = (this.paused || this.speed >= 4) ? this.battle.units : this.motion.project(this.battle.units, this.clock.alpha);
        this.renderer.renderBattle(this.battle, this.blueprint, this.compiled, {
          visualUnits,
          selected: this.selected,
          selectedUnitIds: this.selectedUnitIds,
          pendingSpell: this.pendingSpell,
          drag: this.drag,
          dragHostile: this.isMouseHostileTarget(),
          mouse: this.mouseWorld
        });

        if(now - this.lastMinimapTick > 110){
          this.lastMinimapTick = now;
          this.renderer.renderMinimap(this.minimapCanvas, this.blueprint, this.battle);
        }

        if(now - this.lastUiTick > 260){
          this.lastUiTick = now;
          this.renderer.warmSpritesForBattle(this.battle);
          this.prepareUltimateDeclarations();
          this.updateLiveHud();
        }
        if(this.battle.result && !this.resultShown){
          this.resultShown = true;
          this.showMatchSummary();
        }
      } else {
        if(this.audioOn) root.NativeAudio.tick(null, false);
        this.renderer.renderEditor(this.editor, this.compiled, this.mouseWorld, now / 1000);
        if(now - this.lastMinimapTick > 140){
          this.lastMinimapTick = now;
          this.renderer.renderMinimap(this.minimapCanvas, this.blueprint, null);
        }
      }

      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  toast(msg){
    const el = $('toast');
    if(!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), 2100);
  }

  // =========================================================
  // Camera Fitting & Mode Transitions
  // =========================================================

  fitCameraForCurrentMode(){
    if(this.mode === 'editor'){
      this.renderer.fitWorld(this.blueprint.width, this.blueprint.height, { left: 288, right: 24, top: 62, bottom: 20 });
    } else {
      const controlling = !!this.battle?.player;
      const rightPad = this.rightCollapsed ? 20 : 276;
      this.renderer.fitWorld(this.blueprint.width, this.blueprint.height, { left: 18, right: rightPad, top: 62, bottom: controlling ? 124 : 20 });
    }
  }

  onEditorChanged(rebuildCompiled){
    this.blueprint = this.editor.blueprint;
    if(rebuildCompiled){
      this.compiled = MapGen.compileBlueprint(this.blueprint);
      this.renderer.invalidateTerrain();
    }
    this.renderEditorInspector();
    this.renderFactionSetupCards();
  }

  regenerateRandomMap(customSeed = null, forcedTemplate = null){
    const template = forcedTemplate || $('genTemplate')?.value || this.blueprint.template;
    const biome = $('genBiome')?.value || this.blueprint.biome;
    const rawCount = $('genFactionCount')?.value || '4';
    const factionCount = rawCount === 'original' ? 'original' : Number(rawCount || 4);
    const seed = customSeed || Math.floor(Math.random() * 899999 + 100000);

    const nextConfigs = MapGen.defaultFactionConfigs(factionCount);
    if(this.blueprint?.factionConfigs){
      const effN = factionCount === 'original' ? 4 : factionCount;
      FACTIONS_ORDER.forEach((f, idx) => {
        const old = this.blueprint.factionConfigs[f];
        if(old) nextConfigs[f] = { ...old, difficulty: 'nightmare', personality: 'steady', enabled: idx < effN };
      });
    }

    const bp = MapGen.generateMap({ template, biome, factionCount, seed, factionConfigs: nextConfigs });
    bp.dynamicEvents = $('chkDynamicEvents') ? $('chkDynamicEvents').checked : (this.blueprint?.dynamicEvents ?? true);
    this.blueprint = bp;
    this.compiled = MapGen.compileBlueprint(bp);
    this.editor.setBlueprint(bp);
    this.renderer.invalidateTerrain();
    if(bp.isClassic && bp.nativeLevel != null) this.renderer.loadNativeMap(bp.nativeLevel);
    this.fitCameraForCurrentMode();
    if($('genSeed')) $('genSeed').value = String(bp.seed);
    this.renderEditorSidebar();
    this.toast(`已加载：${bp.name}`);
  }

  pickNextRandomTemplate(){
    if(this.blueprint?.isClassic){
      const ids = Object.keys(MapGen.CLASSIC_MAPS).filter(id => id !== this.blueprint.template);
      return ids[Math.floor(Math.random() * ids.length)] || this.blueprint.template;
    }
    return this.blueprint.template;
  }

  startMatch(humanOwner = null){
    this.compiled = MapGen.compileBlueprint(this.blueprint);
    const presentFactions = new Set(
      this.blueprint.entities.filter(e => e.owner && e.owner !== 'Gray' && e.kind !== 'Chest' && e.kind !== 'Ogre').map(e => e.owner)
    );
    if(presentFactions.size < 2){
      this.toast('地图上至少需要 2 个势力的据点才能开战');
      return;
    }

    const teams = {};
    for(const f of FACTIONS_ORDER){
      teams[f] = this.blueprint.factionConfigs[f]?.team || { Green: 'A', Red: 'B', Blue: 'C', Purple: 'D' }[f];
    }
    if(humanOwner && !presentFactions.has(humanOwner)) humanOwner = [...presentFactions][0];

    this.battle = new Battle(this.compiled, {
      player: humanOwner,
      humanOwners: humanOwner ? [humanOwner] : [],
      difficulty: 'nightmare',
      sandbox: true,
      dynamicEvents: this.blueprint.dynamicEvents !== false,
      factionConfigs: structuredClone(this.blueprint.factionConfigs),
      teams
    });

    this.mode = 'battle';
    this.paused = false;
    this.speed = humanOwner ? 1 : 2;
    this.resultShown = false;
    this.selected = humanOwner ? { type: 'building', id: this.battle.owned(humanOwner)[0]?.id } : null;
    this.selectedUnitIds.clear();
    this.pendingSpell = null;
    this.drag = null;
    this.resetHudSigs();
    this.clock.reset();
    this.motion.previous.clear();
    this.renderer.warmedKeys.clear();
    this.renderer.invalidateTerrain();
    this.renderer.warmSpritesForBattle(this.battle);
    if(root.DeclarationArt){
      const declKeys = Object.keys(this.battle.factions).filter(c => c !== 'Gray').map(c => 'UltimateMessage' + ({ Green: 1, Red: 2, Purple: 3, Blue: 4 }[c]) + 'Class');
      root.DeclarationArt.preload(declKeys).catch(() => {});
    }
    $('resultModal')?.classList.add('hidden');

    this.syncModeUI();
    this.fitCameraForCurrentMode();
    this.updateLiveHud();
    this.toast(humanOwner ? `统帅【${COLOR_NAMES[humanOwner]}】出征` : '观战模式已启动，点击任意军团可查看详情');
  }

  resetHudSigs(){
    this.lastDockSig = '';
    this.lastBarSig = '';
    this.lastBoardSig = '';
    this.lastFeedSig = '';
    this.lastInfoSig = '';
    this.lastSparkLen = -1;
  }

  returnToEditor(){
    this.mode = 'editor';
    this.battle = null;
    this.paused = true;
    this.selected = null;
    this.selectedUnitIds.clear();
    this.pendingSpell = null;
    $('resultModal')?.classList.add('hidden');
    $('unitInfoCard')?.classList.add('hidden');
    $('eventBanner')?.classList.add('hidden');
    this.compiled = MapGen.compileBlueprint(this.blueprint);
    this.renderer.invalidateTerrain();
    this.syncModeUI();
    this.fitCameraForCurrentMode();
    this.renderEditorSidebar();
  }

  takeoverFaction(ownerOrNull){
    if(!this.battle || this.battle.result) return;
    this.battle.setHumanControl(ownerOrNull);
    this.selectedUnitIds.clear();
    this.pendingSpell = null;
    this.selected = ownerOrNull ? { type: 'building', id: this.battle.owned(ownerOrNull)[0]?.id } : null;
    if(ownerOrNull && this.speed > 2) this.speed = 1;
    this.resetHudSigs();
    this.syncModeUI();
    this.updateLiveHud();
    this.toast(ownerOrNull ? `已接管【${COLOR_NAMES[ownerOrNull]}】` : '已交还 AI 托管');
  }

  syncModeUI(){
    const isEditor = this.mode === 'editor';
    $('editorDrawer')?.classList.toggle('hidden', !isEditor);
    if(!isEditor) $('editorSelectionCard')?.classList.add('hidden');
    $('battleRightPanel')?.classList.toggle('hidden', isEditor || this.rightCollapsed);
    $('btnExpandRight')?.classList.toggle('hidden', isEditor || !this.rightCollapsed);
    $('battleTopControls')?.classList.toggle('hidden', isEditor);
    $('editorTopControls')?.classList.toggle('hidden', !isEditor);
    $('territoryBarWrap')?.classList.toggle('hidden', isEditor);

    const controlling = !isEditor && !!this.battle?.player;
    $('commandDock')?.classList.toggle('hidden', !controlling);

    const badge = $('modeBadge');
    if(badge){
      if(isEditor){
        badge.textContent = '地图工坊';
        badge.className = 'mode-badge badge-editor';
      } else if(controlling){
        const th = FACTION_THEME[this.battle.player];
        badge.textContent = `统帅 · ${COLOR_NAMES[this.battle.player]}`;
        badge.className = 'mode-badge badge-player';
        badge.style.setProperty('--accent', th.main);
      } else {
        badge.textContent = '观战看海';
        badge.className = 'mode-badge badge-spectator';
      }
    }

    this.syncSpeedButtons();
  }

  syncSpeedButtons(){
    document.querySelectorAll('.speed-btn').forEach(btn => {
      const val = btn.dataset.speed;
      const active = (val === 'pause' && this.paused) || (!this.paused && Number(val) === this.speed);
      btn.classList.toggle('active', active);
    });
  }

  // =========================================================
  // Tabs & Controls Binding
  // =========================================================

  bindTabs(){
    document.querySelectorAll('[data-ed-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.editorTab = btn.dataset.edTab;
        document.querySelectorAll('[data-ed-tab]').forEach(b => b.classList.toggle('active', b.dataset.edTab === this.editorTab));
        document.querySelectorAll('[data-ed-pane]').forEach(p => p.classList.toggle('hidden', p.dataset.edPane !== this.editorTab));
      });
    });

    document.querySelectorAll('[data-bt-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.battleTab = btn.dataset.btTab;
        document.querySelectorAll('[data-bt-tab]').forEach(b => b.classList.toggle('active', b.dataset.btTab === this.battleTab));
        document.querySelectorAll('[data-bt-pane]').forEach(p => p.classList.toggle('hidden', p.dataset.btPane !== this.battleTab));
        if(this.battleTab === 'intel') this.drawSparkline($('trendChart'));
      });
    });

    $('btnCollapseRight')?.addEventListener('click', () => {
      this.rightCollapsed = true;
      this.syncModeUI();
    });
    $('btnExpandRight')?.addEventListener('click', () => {
      this.rightCollapsed = false;
      this.syncModeUI();
    });
    $('btnCloseInfo')?.addEventListener('click', () => {
      if(this.selected?.type === 'unit') this.selectedUnitIds.clear();
      this.selected = null;
      this.lastInfoSig = '';
      this.lastDockSig = '';
      this.updateUnitInfoCard();
      if(this.battle?.player) this.updateCommandDock();
    });
    $('btnCloseEdSel')?.addEventListener('click', () => {
      this.editor.selectedUid = null;
      this.renderEditorInspector();
    });
  }

  bindControls(){
    $('btnRandomMap')?.addEventListener('click', () => this.regenerateRandomMap(null, this.blueprint?.isClassic ? this.pickNextRandomTemplate() : null));
    $('btnApplySeed')?.addEventListener('click', () => {
      const s = parseInt($('genSeed')?.value || '', 10);
      this.regenerateRandomMap(Number.isFinite(s) && s > 0 ? s : null);
    });
    $('genTemplate')?.addEventListener('change', () => this.regenerateRandomMap());
    $('genBiome')?.addEventListener('change', () => {
      this.blueprint.biome = $('genBiome').value;
      this.blueprint.props = MapGen.scatterProps(this.blueprint, () => Math.random());
      this.renderer.invalidateTerrain();
      this.toast(`地貌：${MapGen.BIOMES[this.blueprint.biome]?.name}`);
    });
    $('genFactionCount')?.addEventListener('change', () => this.regenerateRandomMap());
    $('chkDynamicEvents')?.addEventListener('change', e => {
      this.blueprint.dynamicEvents = !!e.target.checked;
      this.toast(this.blueprint.dynamicEvents ? '已开启战场动态事件' : '已关闭战场动态事件');
    });

    $('btnLaunchSpectate')?.addEventListener('click', () => this.startMatch(null));
    $('btnLaunchPlay')?.addEventListener('click', () => this.startMatch($('playAsFaction')?.value || 'Green'));

    $('btnUndo')?.addEventListener('click', () => {
      if(!this.editor.undo()) this.toast('无可撤销操作');
    });
    $('btnAutoRoads')?.addEventListener('click', () => {
      this.editor.autoConnectAll();
      this.toast('已重连路网与桥梁');
    });
    $('btnSaveMap')?.addEventListener('click', () => {
      const nameInput = $('mapNameInput')?.value?.trim();
      if(nameInput) this.blueprint.name = nameInput;
      MapGen.saveCustomMap(this.blueprint);
      this.renderSavedMapsList();
      this.toast(`已保存：${this.blueprint.name}`);
    });
    $('btnExportJson')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(this.blueprint, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${this.blueprint.id || 'takeover-map'}.json`;
      a.click();
      URL.revokeObjectURL(url);
    });
    $('btnImportJson')?.addEventListener('click', () => $('importJsonFile')?.click());
    $('importJsonFile')?.addEventListener('change', ev => {
      const file = ev.target.files?.[0];
      if(!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try{
          const parsed = JSON.parse(String(reader.result));
          if(!parsed.entities || !parsed.islands) throw new Error('无效格式');
          this.blueprint = parsed;
          this.compiled = MapGen.compileBlueprint(parsed);
          this.editor.setBlueprint(parsed);
          this.renderer.invalidateTerrain();
          this.fitCameraForCurrentMode();
          this.renderEditorSidebar();
          this.toast(`已导入：${parsed.name || '自定义地图'}`);
        }catch(err){
          this.toast('导入失败：' + err.message);
        }
      };
      reader.readAsText(file);
      ev.target.value = '';
    });

    document.querySelectorAll('.speed-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.speed;
        if(val === 'pause') this.paused = !this.paused;
        else { this.paused = false; this.speed = Number(val); }
        this.syncSpeedButtons();
      });
    });

    $('btnFitCamera')?.addEventListener('click', () => this.fitCameraForCurrentMode());
    $('btnToggleAudio')?.addEventListener('click', () => {
      this.audioOn = root.NativeAudio.setEnabled(!this.audioOn);
      $('btnToggleAudio').textContent = this.audioOn ? '音效开' : '音效关';
      if(this.audioOn) root.NativeAudio.play('sndButtonClick');
    });
    $('btnBackEditor')?.addEventListener('click', () => this.returnToEditor());
    $('btnBattleRandom')?.addEventListener('click', () => {
      const wasHuman = this.battle?.player || null;
      this.regenerateRandomMap(null, this.pickNextRandomTemplate());
      this.startMatch(wasHuman);
    });
    $('btnRelinquish')?.addEventListener('click', () => this.takeoverFaction(null));

    $('btnGodGold')?.addEventListener('click', () => {
      const t = $('godTargetFaction')?.value;
      if(this.battle?.factions[t]){
        this.battle.factions[t].gold += 500;
        this.battle.emit(`${COLOR_NAMES[t]}获得赐金 +500`);
        this.toast(`${COLOR_NAMES[t]} 金币 +500`);
        this.updateLiveHud();
      }
    });
    $('btnGodMana')?.addEventListener('click', () => {
      const t = $('godTargetFaction')?.value;
      if(this.battle?.factions[t]){
        this.battle.factions[t].mana = 500;
        if(this.battle.player === t) this.battle.ultimateCharge = this.battle.ultimateDuration;
        else this.battle.factions[t].ultimateCharge = 999;
        const declKey = 'UltimateMessage' + ({ Green: 1, Red: 2, Purple: 3, Blue: 4 }[t]) + 'Class';
        root.DeclarationArt?.prepare(declKey);
        this.battle.emit(`${COLOR_NAMES[t]}魔力与大招充满`);
        this.toast(`${COLOR_NAMES[t]} 已满魔满大招`);
        this.updateLiveHud();
      }
    });
    $('btnGodAllFfa')?.addEventListener('click', () => {
      if(!this.battle) return;
      FACTIONS_ORDER.forEach((c, i) => this.battle.setTeam(c, ALL_TEAMS[i]));
      this.toast('全员已解除同盟');
      this.updateLiveHud();
    });

    $('btnResReplay')?.addEventListener('click', () => this.startMatch(this.battle?.player || null));
    $('btnResRandom')?.addEventListener('click', () => {
      const wasHuman = this.battle?.player || null;
      this.regenerateRandomMap(null, this.pickNextRandomTemplate());
      this.startMatch(wasHuman);
    });
    $('btnResEditor')?.addEventListener('click', () => this.returnToEditor());
  }

  // =========================================================
  // Editor Sidebar Rendering
  // =========================================================

  renderEditorSidebar(){
    if($('genTemplate')) $('genTemplate').value = this.blueprint.template;
    if($('genBiome')){
      $('genBiome').value = this.blueprint.biome;
      $('genBiome').disabled = !!this.blueprint.isClassic;
    }
    if($('genSeed')) $('genSeed').value = String(this.blueprint.seed);
    if($('chkDynamicEvents')) $('chkDynamicEvents').checked = this.blueprint.dynamicEvents !== false;
    if($('mapNameInput')) $('mapNameInput').value = this.blueprint.name;
    if($('templateDesc')) $('templateDesc').textContent = MapGen.TEMPLATES[this.blueprint.template]?.desc || MapGen.CLASSIC_MAPS[this.blueprint.template]?.desc || '';

    const tools = [
      { id: 'select', label: '选择拖动' },
      { id: 'place',  label: '放置物体' },
      { id: 'road',   label: '连路断路' },
      { id: 'island', label: '造陆扩岛' },
      { id: 'erase',  label: '删除' }
    ];
    const toolWrap = $('editorTools');
    if(toolWrap){
      toolWrap.innerHTML = tools.map(t =>
        `<button class="tool-pill ${this.editor.tool === t.id ? 'active' : ''}" data-tool="${t.id}">${t.label}</button>`
      ).join('');
      toolWrap.querySelectorAll('.tool-pill').forEach(btn => {
        btn.onclick = () => {
          this.editor.tool = btn.dataset.tool;
          this.editor.roadFromUid = null;
          this.renderEditorSidebar();
        };
      });
    }

    const ownerWrap = $('placeOwnerBar');
    if(ownerWrap){
      ownerWrap.innerHTML = ['Green', 'Red', 'Blue', 'Purple', 'Gray'].map(o => {
        const th = FACTION_THEME[o];
        return `<button class="owner-chip ${this.editor.placeOwner === o ? 'active' : ''}" data-owner="${o}" style="--dot:${th.main}"><i></i>${th.label}</button>`;
      }).join('');
      ownerWrap.querySelectorAll('.owner-chip').forEach(btn => {
        btn.onclick = () => {
          this.editor.placeOwner = btn.dataset.owner;
          this.editor.tool = 'place';
          this.renderEditorSidebar();
        };
      });
    }

    const catTag = { base: '据点', landmark: '奇观', tower: '辅塔', neutral: '中立' };
    const palWrap = $('entityPalette');
    if(palWrap){
      palWrap.innerHTML = ENTITY_PALETTE.map(p => `
        <button class="palette-btn ${this.editor.tool === 'place' && this.editor.placeKind === p.kind ? 'active' : ''}" data-kind="${p.kind}" title="${p.desc}">
          <span>${p.label}</span>
          <small>${catTag[p.cat] || ''}</small>
        </button>
      `).join('');
      palWrap.querySelectorAll('.palette-btn').forEach(btn => {
        btn.onclick = () => {
          this.editor.placeKind = btn.dataset.kind;
          this.editor.tool = 'place';
          this.renderEditorSidebar();
        };
      });
    }

    this.renderEditorInspector();
    this.renderFactionSetupCards();
  }

  renderEditorInspector(){
    const card = $('editorSelectionCard');
    const box = $('selectedInspector');
    if(!card || !box) return;
    const ent = this.editor.selectedEntity();
    if(!ent || this.mode !== 'editor'){
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');
    const meta = ENTITY_PALETTE.find(p => p.kind === ent.kind);
    if($('edSelTitle')) $('edSelTitle').textContent = `${meta?.label || ent.kind} 属性`;

    const kindOptions = ENTITY_PALETTE.map(p => `<option value="${p.kind}" ${ent.kind === p.kind ? 'selected' : ''}>${p.label}</option>`).join('');
    const ownerOptions = ['Green', 'Red', 'Blue', 'Purple', 'Gray'].map(o => `<option value="${o}" ${ent.owner === o ? 'selected' : ''}>${COLOR_NAMES[o]}</option>`).join('');
    const isStruct = ent.kind !== 'Chest' && ent.kind !== 'Ogre';

    box.innerHTML = `
      <div class="inspector-grid">
        <label>建筑类型
          <select id="inspKind">${kindOptions}</select>
        </label>
        ${isStruct ? `<label>所属势力
          <select id="inspOwner">${ownerOptions}</select>
        </label>
        <label>初始等级
          <select id="inspLevel">
            <option value="1" ${ent.level === 1 ? 'selected' : ''}>Lv.1 青铜</option>
            <option value="2" ${ent.level === 2 ? 'selected' : ''}>Lv.2 白银</option>
            <option value="3" ${ent.level === 3 ? 'selected' : ''}>Lv.3 黄金</option>
          </select>
        </label>` : ''}
        <button id="inspDelete" class="btn-danger-sm">删除该物体</button>
      </div>
    `;
    $('inspKind')?.addEventListener('change', e => this.editor.updateSelected({ kind: e.target.value }));
    $('inspOwner')?.addEventListener('change', e => this.editor.updateSelected({ owner: e.target.value }));
    $('inspLevel')?.addEventListener('change', e => this.editor.updateSelected({ level: Number(e.target.value) }));
    $('inspDelete')?.addEventListener('click', () => this.editor.deleteEntity(ent.uid));
  }

  renderFactionSetupCards(){
    const wrap = $('factionSetupList');
    if(!wrap) return;
    const counts = {};
    for(const e of this.blueprint.entities){
      if(e.owner && e.owner !== 'Gray' && e.kind !== 'Chest' && e.kind !== 'Ogre'){
        counts[e.owner] = (counts[e.owner] || 0) + 1;
      }
    }

    const playSel = $('playAsFaction');
    if(playSel){
      const cur = playSel.value;
      const avail = FACTIONS_ORDER.filter(f => (counts[f] || 0) > 0);
      playSel.innerHTML = (avail.length ? avail : FACTIONS_ORDER).map(f =>
        `<option value="${f}" ${f === cur ? 'selected' : ''}>${COLOR_NAMES[f]}</option>`
      ).join('');
    }

    wrap.innerHTML = FACTIONS_ORDER.map(f => {
      const cfg = this.blueprint.factionConfigs[f];
      const th = FACTION_THEME[f];
      const nodeCount = counts[f] || 0;
      const teamOpts = ALL_TEAMS.map(t => `<option value="${t}" ${cfg.team === t ? 'selected' : ''}>同盟 ${t}</option>`).join('');

      return `
        <div class="faction-cfg-card ${nodeCount ? '' : 'dimmed'}" style="--fc:${th.main}">
          <div class="fc-head">
            <span class="fc-title"><i></i>${COLOR_NAMES[f]}</span>
            <span class="fc-count">${nodeCount} 据点</span>
          </div>
          <div class="fc-controls">
            <select data-fc="${f}" data-prop="team">${teamOpts}</select>
            <select data-fc="${f}" data-prop="techLevel">
              <option value="1" ${cfg.techLevel === 1 ? 'selected' : ''}>T1 基础（纯一阶原版兵）</option>
              <option value="2" ${cfg.techLevel === 2 ? 'selected' : ''}>T2 进阶（全二阶原版兵）</option>
              <option value="3" ${cfg.techLevel === 3 ? 'selected' : ''}>T3 满级（终阶+精锐）</option>
            </select>
          </div>
          <div class="fc-gold-row">
            <label>初始金 <input type="number" min="100" max="5000" step="50" value="${cfg.startGold}" data-fc="${f}" data-prop="startGold"></label>
            <label>初始魔 <input type="number" min="0" max="500" step="20" value="${cfg.startMana}" data-fc="${f}" data-prop="startMana"></label>
          </div>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-fc]').forEach(el => {
      el.addEventListener('change', () => {
        const f = el.dataset.fc, prop = el.dataset.prop;
        this.blueprint.factionConfigs[f][prop] = (el.type === 'number' || prop === 'techLevel') ? Number(el.value) : el.value;
      });
    });
  }

  renderSavedMapsList(){
    const listEl = $('savedMapsList');
    if(!listEl) return;
    const saved = MapGen.loadSavedMaps();
    if(!saved.length){
      listEl.innerHTML = `<p class="subtle-note">暂无本地存档，点击“保存当前图”即可收藏。</p>`;
      return;
    }
    listEl.innerHTML = saved.map(m => `
      <div class="saved-map-row">
        <button class="saved-load-btn" data-load-map="${m.id}">${m.name}</button>
        <button class="saved-del-btn" data-del-map="${m.id}" title="删除">×</button>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-load-map]').forEach(b => {
      b.onclick = () => {
        const found = MapGen.loadSavedMaps().find(x => x.id === b.dataset.loadMap);
        if(!found) return;
        this.blueprint = structuredClone(found);
        this.compiled = MapGen.compileBlueprint(this.blueprint);
        this.editor.setBlueprint(this.blueprint);
        this.renderer.invalidateTerrain();
        if(this.blueprint.isClassic && this.blueprint.nativeLevel != null) this.renderer.loadNativeMap(this.blueprint.nativeLevel);
        this.fitCameraForCurrentMode();
        this.renderEditorSidebar();
        this.toast(`已加载：${found.name}`);
      };
    });
    listEl.querySelectorAll('[data-del-map]').forEach(b => {
      b.onclick = () => { MapGen.deleteSavedMap(b.dataset.delMap); this.renderSavedMapsList(); };
    });
  }

  // =========================================================
  // Squad & Stronghold Detail Card (Bottom-Left)
  // =========================================================

  updateUnitInfoCard(){
    const card = $('unitInfoCard');
    const dock = $('commandDock');
    if(!card || !this.battle || this.mode !== 'battle'){
      card?.classList.add('hidden');
      dock?.classList.add('dock-wide');
      return;
    }
    const b = this.battle;
    const selU = this.selected?.type === 'unit' ? b.unit(this.selected.id) : null;
    const selB = this.selected?.type === 'building' ? b.building(this.selected.id) : null;

    if(selU && selU.hp > 0){
      card.classList.remove('hidden');
      dock?.classList.remove('dock-wide');
      const st = selU.stats;
      const alive = Math.max(1, Math.ceil(st.members * selU.hp / Math.max(1, selU.maxHp)));
      const mMod = root.MoraleRuntime?.modifiers ? root.MoraleRuntime.modifiers(selU) : { mode: 'normal', damageMult: 1, speedMult: 1, hasteMult: 1, takenMult: 1 };
      const haste = (selU.drumBuff > 0 ? 1.25 : 1) * (selU.overchargeBuff > 0 ? 1.3 : 1) * (selU.pactBuff > 0 ? 1.15 : 1) * (selU.stats.abilities?.Berserk && selU.hp < selU.maxHp * 0.5 ? 1.35 : 1) * mMod.hasteMult;
      const effInt = Math.max(0.18, (st.attackInterval || 1) / haste);
      const rate = (1 / effInt).toFixed(2);
      const avgHit = (st.damageMin + st.damageMax) / 2 * mMod.damageMult;
      const dps = Math.round(alive * avgHit / effInt);
      const engaged = (selU.engagedUntil || 0) > b.time;
      const moraleTxtMap = { immune: '免疫', heroic: '英勇 +50%', high: '高昂 +14%', normal: '平稳', low: '低落 -10%', fear: '恐惧 -42%' };
      const moraleTxt = moraleTxtMap[mMod.mode] || '平稳';

      const sig = `U:${selU.id}:${Math.round(selU.hp)}:${selU.rank}:${Math.round(selU.xp||0)}:${selU.kills||0}:${selU.terrain||''}:${alive}:${engaged}:${Math.round(selU.shieldBuff||0)}:${Math.round(selU.drumBuff||0)}:${Math.round(selU.pactBuff||0)}:${Math.round(selU.chilled||0)}:${selU.poison>0?1:0}:${selU.aceAura>0?1:0}:${selU.divineAura>0?1:0}:${selU.dreadAura>0?1:0}:${selU.charging?1:0}:${selU.chargeReady?1:0}:${selU.ambushReady?1:0}:${selU.avatarLife!=null?Math.ceil(selU.avatarLife):''}:${selU.garrisonId||0}:${mMod.mode}`;
      if(sig === this.lastInfoSig) return;
      this.lastInfoSig = sig;

      const th = FACTION_THEME[selU.owner] || FACTION_THEME.Gray;
      $('infoName').textContent = selU.rank >= 4 && selU.aceTitle ? `${root.UnitArt.label(selU.record)} · ${selU.aceTitle}` : root.UnitArt.label(selU.record);
      const tag = $('infoOwnerTag');
      tag.textContent = selU.neutral ? '中立' : COLOR_NAMES[selU.owner];
      tag.style.setProperty('--tag-c', th.main);

      const stars = selU.rank >= 4 ? ' ♛王牌' : selU.rank > 1 ? ' ' + '★'.repeat(selU.rank) : '';
      $('infoSubLine').textContent = `Lv.${selU.rank}${stars} · 兵员 ${alive}/${st.members} · 击溃 ${selU.kills || 0}`;
      const fill = $('infoHpFill');
      fill.style.width = `${Math.max(2, Math.min(100, selU.hp / Math.max(1, selU.maxHp) * 100))}%`;
      fill.style.background = th.main;

      // XP & Promotion Progress Track
      const xpWrap = $('infoXpWrap');
      if(xpWrap){
        if(selU.neutral){
          xpWrap.classList.add('hidden');
        } else {
          xpWrap.classList.remove('hidden');
          const curXp = Math.floor(selU.xp || 0);
          const nextRank = Math.min(4, (selU.rank || 1) + 1);
          const prevReq = root.UnitRules.experience(selU.rank || 1);
          const nextReq = root.UnitRules.experience(nextRank);
          const pct = selU.rank >= 4 ? 100 : Math.max(0, Math.min(100, (curXp - prevReq) / Math.max(1, nextReq - prevReq) * 100));
          $('infoXpFill').style.width = `${pct}%`;
          $('infoXpLabel').textContent = selU.rank >= 4 ? 'Lv.4 王牌满阶' : `晋升 XP ${curXp}/${nextReq}`;
        }
      }

      // Render unit sprite portrait onto 44x44 canvas
      const pCanvas = $('infoPortrait');
      if(pCanvas){
        const pctx = pCanvas.getContext('2d');
        pctx.clearRect(0, 0, 44, 44);
        pctx.fillStyle = 'rgba(15,23,42,0.85)';
        pctx.fillRect(0, 0, 44, 44);
        const iconKey = root.UnitArt.icon(selU.record);
        this.renderer.drawSprite(pctx, iconKey, 22, 22, 1.08, 0);
      }

      // Live status, Ace perk & Terrain chips
      const statuses = [];
      if(selU.rank >= 4 && selU.acePerk) statuses.push(`<span class="chip chip-ace" title="${selU.acePerk.desc}">♛ ${selU.acePerk.name}</span>`);
      else if(selU.aceAura > 0) statuses.push('<span class="chip chip-ace">王牌光环 +10%伤</span>');
      if(selU.terrain && TERRAIN_INFO?.[selU.terrain]){
        const ti = TERRAIN_INFO[selU.terrain];
        statuses.push(`<span class="chip chip-terrain" title="${ti.desc}">${ti.name}</span>`);
      }
      if(engaged) statuses.push('<span class="chip chip-warn">交战缠斗中 · 撤退减速</span>');
      if(selU.garrisonId){
        const gb = b.building(selU.garrisonId);
        statuses.push(`<span class="chip chip-ok">${gb?.repairRate > 0 ? `驻扎修复 +${Math.round(gb.repairRate)}/s` : '驻守城内'}</span>`);
      }
      if(selU.avatar && selU.avatarLife != null) statuses.push(`<span class="chip chip-ace">化身剩余 ${Math.max(1, Math.ceil(selU.avatarLife))}s</span>`);
      if(selU.charging) statuses.push('<span class="chip chip-buff">冲锋疾驰 +32%移速</span>');
      else if(st.abilities?.Charge && selU.chargeReady) statuses.push('<span class="chip chip-ok">冲锋破阵就绪</span>');
      if(selU.ambushReady) statuses.push('<span class="chip chip-buff">幽影暗袭 +30%伤</span>');
      if(selU.divineAura > 0) statuses.push('<span class="chip chip-ok">神圣光环鼓舞</span>');
      if(selU.dreadAura > 0) statuses.push('<span class="chip chip-warn">恐惧威慑压迫</span>');
      if(mMod.mode === 'heroic') statuses.push('<span class="chip chip-buff">英勇 +50%伤/+12%攻速</span>');
      else if(mMod.mode === 'high') statuses.push('<span class="chip chip-ok">士气高昂 +14%伤</span>');
      else if(mMod.mode === 'low') statuses.push('<span class="chip chip-warn">士气低落 -10%伤</span>');
      else if(mMod.mode === 'fear') statuses.push('<span class="chip chip-warn">恐惧溃乱 -42%伤/+12%易伤</span>');
      if(selU.shieldBuff > 0) statuses.push('<span class="chip chip-buff">圣盾 -40%伤</span>');
      if(selU.drumBuff > 0) statuses.push('<span class="chip chip-buff">战鼓 +25%攻速</span>');
      if(selU.overchargeBuff > 0) statuses.push('<span class="chip chip-cold">涌动 +30%攻速</span>');
      if(selU.pactBuff > 0) statuses.push('<span class="chip chip-buff">冥契 +35%吸血</span>');
      if(selU.bloodlust > 0) statuses.push('<span class="chip chip-buff">嗜血</span>');
      if(selU.poison > 0) statuses.push('<span class="chip chip-warn">剧毒侵蚀</span>');
      if(selU.frozen > 0) statuses.push('<span class="chip chip-cold">深度冻结</span>');
      else if(selU.chilled > 0) statuses.push('<span class="chip chip-cold">寒霜减速</span>');
      $('infoStatusRow').innerHTML = statuses.join('');

      $('infoStatsGrid').innerHTML = `
        <div class="stat-cell"><span>单次伤害</span><strong>${st.damageMin.toFixed(1)}–${st.damageMax.toFixed(1)}</strong></div>
        <div class="stat-cell"><span>攻击频率</span><strong>${rate} 次/秒</strong></div>
        <div class="stat-cell"><span>全队秒伤</span><strong>${dps} DPS</strong></div>
        <div class="stat-cell"><span>射程</span><strong>${st.range > 35 ? Math.round(st.range) : '近战'}</strong></div>
        <div class="stat-cell"><span>移速</span><strong>${Math.round(st.speed * mMod.speedMult)}</strong></div>
        <div class="stat-cell" title="${root.MoraleRuntime?.describe ? root.MoraleRuntime.describe(selU) : ''}"><span>士气</span><strong>${moraleTxt}</strong></div>
      `;

      const traits = [];
      for(const [k, v] of Object.entries(st.abilities || {})){
        if(TRAIT_LABELS[k]){
          const info = TRAIT_LABELS[k](v);
          traits.push(`<span class="chip" title="${info.tip || ''}">${info.text}</span>`);
        }
      }
      $('infoTraitsRow').innerHTML = traits.join('');
      return;
    }

    if(selB && (!b.player || selB.owner !== b.player || TOWER_SPECS[selB.type] || LANDMARK_SPECS?.[selB.type])){
      // In Spectator mode, clicking any building/tower also shows clean strategic info!
      card.classList.remove('hidden');
      dock?.classList.remove('dock-wide');
      const garrison = b.units.filter(u => u.garrisonId === selB.id && u.hp > 0);
      const spec = TOWER_SPECS[selB.type];
      const lmSpec = LANDMARK_SPECS?.[selB.type];
      const sig = `B:${selB.id}:${selB.owner}:${Math.round(selB.hp)}:${selB.level}:${garrison.length}:${Math.round(selB.repairRate || 0)}`;
      if(sig === this.lastInfoSig) return;
      this.lastInfoSig = sig;
      $('infoXpWrap')?.classList.add('hidden');

      const owner = selB.captureOwner || selB.owner;
      const th = FACTION_THEME[owner] || FACTION_THEME.Gray;
      $('infoName').textContent = selB.name;
      const tag = $('infoOwnerTag');
      tag.textContent = COLOR_NAMES[owner];
      tag.style.setProperty('--tag-c', th.main);
      $('infoSubLine').textContent = `Lv.${selB.level} · 耐久 ${Math.ceil(selB.hp)}/${Math.ceil(selB.maxHp)}`;
      const fill = $('infoHpFill');
      fill.style.width = `${Math.max(0, Math.min(100, selB.hp / Math.max(1, selB.maxHp) * 100))}%`;
      fill.style.background = selB.ruined ? '#fbbf24' : th.main;

      const pCanvas = $('infoPortrait');
      if(pCanvas){
        const pctx = pCanvas.getContext('2d');
        pctx.clearRect(0, 0, 44, 44);
        pctx.fillStyle = 'rgba(15,23,42,0.85)';
        pctx.fillRect(0, 0, 44, 44);
        if(spec) this.renderer.drawDefensiveTower(pctx, selB.type, owner, 22, 36, selB.level, selB.ruined, 0.48, b.time);
        else if(lmSpec) this.renderer.drawLandmark(pctx, selB.type, owner, 22, 37, selB.level, selB.ruined, b.time);
        else this.renderer.drawSprite(pctx, this.renderer.buildingArtKey(selB), 22, 32, 0.34, 0);
      }

      const chips = [];
      if(lmSpec) chips.push(`<span class="chip chip-ace">奇观增益 · ${lmSpec.tag}</span>`);
      if(selB.type === 'MageTower' && !selB.ruined && owner !== 'Gray'){
        const uRate = b.ultimateRate ? b.ultimateRate(owner) : 1;
        chips.push(`<span class="chip chip-buff">大招充能 ×${uRate.toFixed(2)}（多塔加速）</span>`);
      }
      if(selB.repairRate > 0) chips.push(`<span class="chip chip-ok">协同修复 +${Math.round(selB.repairRate)}/s (${garrison.length}队)</span>`);
      else if(selB.ruined) chips.push('<span class="chip chip-warn">待修复废墟</span>');
      $('infoStatusRow').innerHTML = chips.join('');

      if(spec){
        const effectVal = spec.mode === 'heal' ? `+${spec.heal} 治疗` : spec.mode === 'buff' ? '+25% 攻速' : spec.mode === 'chain' ? `${spec.damage}×${spec.chain} 连锁` : `${spec.damage} 伤害`;
        $('infoStatsGrid').innerHTML = `
          <div class="stat-cell"><span>支援效果</span><strong>${effectVal}</strong></div>
          <div class="stat-cell"><span>触发间隔</span><strong>${spec.interval}s</strong></div>
          <div class="stat-cell"><span>覆盖射程</span><strong>${spec.range}</strong></div>
        `;
      } else if(lmSpec){
        $('infoStatsGrid').innerHTML = `
          <div class="stat-cell"><span>全局效果</span><strong>${lmSpec.tag}</strong></div>
          <div class="stat-cell"><span>驻守军团</span><strong>${garrison.length} 队</strong></div>
          <div class="stat-cell"><span>状态</span><strong>${selB.ruined ? '待修复' : '生效中'}</strong></div>
        `;
      } else {
        $('infoStatsGrid').innerHTML = `
          <div class="stat-cell"><span>驻守军团</span><strong>${garrison.length} 队</strong></div>
          <div class="stat-cell"><span>修复速率</span><strong>${selB.repairRate ? `+${Math.round(selB.repairRate)}/s` : '—'}</strong></div>
          <div class="stat-cell"><span>等级</span><strong>Lv.${selB.level}</strong></div>
        `;
      }
      $('infoTraitsRow').innerHTML = lmSpec ? `<span class="chip">${lmSpec.desc}</span>` : '';
      return;
    }

    card.classList.add('hidden');
    dock?.classList.add('dock-wide');
    this.lastInfoSig = '';
  }

  // =========================================================
  // Live Battle & Spectator Dashboard Updates
  // =========================================================

  updateLiveHud(){
    if(!this.battle) return;
    const b = this.battle;

    const sec = Math.floor(b.time);
    const clockEl = $('battleClock');
    if(clockEl) clockEl.textContent = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

    // Active Dynamic World Event Banner (completely hidden when idle!)
    const evEl = $('eventBanner');
    if(evEl){
      const ev = b.activeEvent;
      if(ev && this.mode === 'battle' && !b.result){
        evEl.classList.remove('hidden');
        evEl.style.setProperty('--ev-c', ev.color || '#f59e0b');
        $('eventTitle').textContent = ev.name;
        $('eventDesc').textContent = ev.desc;
        $('eventTimer').textContent = ev.duration > 0 ? `${Math.max(1, Math.ceil(ev.remaining))}s` : '持续';
      } else {
        evEl.classList.add('hidden');
      }
    }

    const totalB = Math.max(1, b.buildings.length);
    const activeColors = FACTIONS_ORDER.filter(c => b.factions[c]);
    const barEl = $('territoryBar');
    if(barEl){
      const counts = activeColors.map(c => b.buildings.filter(n => (n.captureOwner || n.owner) === c).length);
      const neutralCnt = b.buildings.filter(n => !n.captureOwner && n.owner === 'Gray').length;
      const barSig = counts.join(',') + ':' + neutralCnt;
      if(barSig !== this.lastBarSig){
        this.lastBarSig = barSig;
        const segs = activeColors.map((c, i) => {
          const pct = (counts[i] / totalB) * 100;
          return `<div class="t-seg" style="width:${pct}%;background:${FACTION_THEME[c].main}" title="${COLOR_NAMES[c]}：${counts[i]}座"></div>`;
        }).join('');
        const neutralPct = (neutralCnt / totalB) * 100;
        barEl.innerHTML = segs + (neutralPct > 0 ? `<div class="t-seg" style="width:${neutralPct}%;background:#64748b"></div>` : '');
      }
    }

    const boardEl = $('leaderboardList');
    if(boardEl){
      const rows = activeColors.map(c => {
        const owned = b.buildings.filter(n => n.owner === c && (!n.ruined || n.captureOwner === c));
        const squads = b.units.filter(u => u.owner === c && !u.neutral && u.hp > 0);
        const power = Math.round(squads.reduce((s, u) => s + u.hp * 0.4 + (u.stats?.damageMax || 8) * (u.stats?.members || 4) * 2, 0));
        const alive = owned.length > 0 || squads.length > 0;
        const rates = b.rates(c);
        const personaLabel = '噩梦';
        return { c, owned: owned.length, squads: squads.length, cap: b.cap(c), power, gold: Math.floor(b.factions[c].gold), income: rates.gold.toFixed(1), alive, team: b.teamOf(c), personaLabel };
      }).sort((a, c) => Number(c.alive) - Number(a.alive) || c.owned - a.owned || c.power - a.power);

      const boardSig = b.player + '|' + rows.map(r => `${r.c}:${r.team}:${r.alive}:${r.owned}:${r.squads}/${r.cap}:${Math.round(r.power/10)}:${Math.floor(r.gold/5)}`).join('|');
      if(boardSig !== this.lastBoardSig){
        this.lastBoardSig = boardSig;
        boardEl.innerHTML = rows.map(r => {
          const th = FACTION_THEME[r.c];
          const isMe = b.player === r.c;
          return `
            <div class="lb-card ${isMe ? 'is-human' : ''} ${r.alive ? '' : 'eliminated'}" style="--fc:${th.main}">
              <div class="lb-top">
                <div class="lb-name">
                  <span class="lb-dot"></span>
                  <strong>${COLOR_NAMES[r.c]}</strong>
                  <button class="team-pill" data-cycle-team="${r.c}" title="点击切换同盟">盟 ${r.team}</button>
                </div>
                <span class="lb-persona">${isMe ? '玩家' : r.alive ? r.personaLabel : '已覆灭'}</span>
              </div>
              <div class="lb-metrics">
                <span><small>据点</small>${r.owned}</span>
                <span><small>军团</small>${r.squads}/${r.cap}</span>
                <span><small>战力</small>${r.power}</span>
                <span><small>金币</small>${r.gold}</span>
              </div>
              ${r.alive ? `<div class="lb-actions">
                ${isMe
                  ? `<button class="btn-mini btn-release" data-takeover="">AI 托管</button>`
                  : `<button class="btn-mini btn-takeover" data-takeover="${r.c}">接管</button>`}
              </div>` : ''}
            </div>
          `;
        }).join('');

        boardEl.querySelectorAll('[data-takeover]').forEach(btn => {
          btn.onclick = () => this.takeoverFaction(btn.dataset.takeover || null);
        });
        boardEl.querySelectorAll('[data-cycle-team]').forEach(btn => {
          btn.onclick = () => {
            const c = btn.dataset.cycleTeam;
            const next = ALL_TEAMS[(ALL_TEAMS.indexOf(b.teamOf(c)) + 1) % ALL_TEAMS.length];
            b.setTeam(c, next);
            this.lastBoardSig = '';
            this.updateLiveHud();
          };
        });
      }
    }

    const godSel = $('godTargetFaction');
    if(godSel && godSel.options.length !== activeColors.length){
      godSel.innerHTML = activeColors.map(c => `<option value="${c}">${COLOR_NAMES[c]}</option>`).join('');
    }

    if(this.battleTab === 'intel' && b.telemetry.length !== this.lastSparkLen){
      this.lastSparkLen = b.telemetry.length;
      this.drawSparkline($('trendChart'));
    }

    const logEl = $('warFeed');
    if(logEl){
      const head = b.events[0];
      const feedSig = head ? `${head.time.toFixed(1)}:${head.text}:${b.events.length}` : 'empty';
      if(feedSig !== this.lastFeedSig){
        this.lastFeedSig = feedSig;
        logEl.innerHTML = b.events.slice(0, 8).map(ev => {
          const s = Math.floor(ev.time);
          const ts = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
          return `<div class="feed-row"><span>${ts}</span>${ev.text}</div>`;
        }).join('');
      }
    }

    this.updateUnitInfoCard();
    if(b.player) this.updateCommandDock();
  }

  drawSparkline(canvas){
    if(!canvas || !this.battle) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(9, 14, 24, 0.72)';
    ctx.fillRect(0, 0, w, h);

    const hist = this.battle.telemetry;
    if(hist.length < 2) return;
    const active = FACTIONS_ORDER.filter(c => this.battle.factions[c]);
    let maxPower = 300;
    for(const snap of hist){
      for(const c of active) maxPower = Math.max(maxPower, snap.factions[c]?.power || 0);
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    [0.25, 0.5, 0.75].forEach(r => {
      ctx.beginPath(); ctx.moveTo(0, h * r); ctx.lineTo(w, h * r); ctx.stroke();
    });

    for(const c of active){
      ctx.strokeStyle = FACTION_THEME[c].main;
      ctx.lineWidth = 2;
      ctx.beginPath();
      hist.forEach((snap, idx) => {
        const x = (idx / (hist.length - 1)) * (w - 8) + 4;
        const val = snap.factions[c]?.power || 0;
        const y = h - 6 - (val / maxPower) * (h - 14);
        if(idx === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }

  updateCommandDock(){
    const b = this.battle;
    const p = b.player;
    if(!p || !b.factions[p]) return;
    const f = b.factions[p];
    const rates = b.rates(p);

    $('dockGold').textContent = `${Math.floor(f.gold)} (+${rates.gold.toFixed(1)})`;
    $('dockMana').textContent = `${Math.floor(f.mana)} (+${rates.mana.toFixed(1)})`;
    const popEl = $('dockPop');
    const mult = b.armyCostMultiplier(p);
    popEl.textContent = mult > 1.01 ? `${b.pop(p)}/${b.cap(p)} · ×${mult.toFixed(2)}` : `${b.pop(p)}/${b.cap(p)}`;
    popEl.parentElement.title = mult > 1.01
      ? `当前军团规模达 ${b.pop(p)} 队，招兵费用溢价 ×${mult.toFixed(2)}（超过 3 队后每队 +17%）`
      : '军团人口上限（超过 3 队后招兵费用将随军团数量递增）';

    this.selectedUnitIds = new Set([...this.selectedUnitIds].filter(id => b.unit(id)?.owner === p && b.unit(id)?.hp > 0));

    const selB = this.selected?.type === 'building' ? b.building(this.selected.id) : null;
    const selS = this.selected?.type === 'slot' ? b.slots.find(s => s.id === this.selected.id) : null;
    const selU = this.selected?.type === 'unit' ? b.unit(this.selected.id) : null;

    const sig = JSON.stringify([
      p, this.selected, [...this.selectedUnitIds], selB?.owner, selB?.level, selB?.ruined, Math.round(selB?.repairRate || 0),
      selS?.type, Math.floor(f.gold / 10), Math.floor(f.mana / 10), b.pop(p), b.cap(p), this.pendingSpell,
      Math.floor(b.ultimateCharge)
    ]);
    if(sig === this.lastDockSig) return;
    this.lastDockSig = sig;

    const titleEl = $('dockSelTitle');
    const subEl = $('dockSelSub');
    const actEl = $('dockActions');

    if(selB && selB.owner === p && !selB.ruined){
      const garrisonCnt = b.units.filter(u => u.garrisonId === selB.id && u.hp > 0).length;
      titleEl.textContent = `${selB.name} · Lv.${selB.level}`;
      subEl.textContent = `耐久 ${Math.ceil(selB.hp)}/${Math.ceil(selB.maxHp)} · 驻军 ${garrisonCnt} 队` + (selB.repairRate > 0 ? ` · 修复 +${Math.round(selB.repairRate)}/s` : '');
      const allowed = b.allowedUnits(selB);
      const pBonus = b.bonusFor(p);
      let html = allowed.map((type, idx) => {
        const rec = root.UnitArt.recruit(p, TYPES[type].sprite, pBonus);
        const cost = b.recruitCost(type, p);
        const dis = f.gold < cost || b.pop(p) >= b.cap(p);
        return `<button class="dock-btn" data-recruit="${type}" ${dis ? 'disabled' : ''}>
          <kbd>${idx + 1}</kbd><strong>${root.UnitArt.label(rec)}</strong><small>${cost} G</small>
        </button>`;
      }).join('');
      const upCost = 150 * selB.level;
      html += `<button class="dock-btn dock-btn-gold" id="btnDockUpgrade" ${selB.level >= 3 || f.gold < upCost ? 'disabled' : ''}>
        <kbd>U</kbd><strong>${selB.level >= 3 ? '已满级' : `升级 Lv.${selB.level + 1}`}</strong><small>${selB.level >= 3 ? 'MAX' : `${upCost} G`}</small>
      </button>`;
      actEl.innerHTML = html;

      actEl.querySelectorAll('[data-recruit]').forEach(btn => {
        btn.onclick = () => {
          const err = b.recruit(selB.id, btn.dataset.recruit);
          if(err) this.toast(err);
          else { if(this.audioOn) root.NativeAudio.play('sndButtonClick'); this.lastDockSig = ''; this.updateCommandDock(); }
        };
      });
      $('btnDockUpgrade')?.addEventListener('click', () => {
        const err = b.upgrade(selB.id);
        if(err) this.toast(err);
        else { this.toast('据点升级完成'); this.lastDockSig = ''; this.updateCommandDock(); }
      });
    } else if(selS && b.territoryOwned(b.building(selS.parent), p)){
      if(!selS.type){
        titleEl.textContent = '空建造位';
        subEl.textContent = '经济设施与辅助防御塔';
        const kinds = ['mine', 'farm', 'obelisk', 'watchtower', 'frosttower', 'cannontower', 'healthtower', 'drumtower', 'arcanespire'];
        actEl.innerHTML = kinds.map(k => {
          const cost = Math.round(BUILD[k].cost * (1 + (b.bonusFor(p)[31] || 0) / 100));
          return `<button class="dock-btn" data-build="${k}" ${f.gold < cost ? 'disabled' : ''} title="${BUILD[k].desc}">
            <strong>${BUILD[k].name}</strong><small>${cost} G</small>
          </button>`;
        }).join('');
        actEl.querySelectorAll('[data-build]').forEach(btn => {
          btn.onclick = () => {
            const err = b.build(selS.id, btn.dataset.build);
            if(err) this.toast(err);
            else { this.selected = null; this.lastDockSig = ''; this.updateCommandDock(); }
          };
        });
      } else {
        const refund = Math.floor((selS.paidCost || BUILD[selS.type].cost) / 2);
        titleEl.textContent = BUILD[selS.type].name;
        subEl.textContent = BUILD[selS.type].desc || '';
        actEl.innerHTML = `<button class="dock-btn btn-danger-sm" id="btnDockDemolish"><strong>拆除改建</strong><small>+${refund} G</small></button>`;
        $('btnDockDemolish')?.addEventListener('click', () => {
          b.demolish(selS.id);
          this.selected = null;
          this.lastDockSig = '';
          this.updateCommandDock();
        });
      }
    } else if(this.selectedUnitIds.size > 0){
      const cnt = this.selectedUnitIds.size;
      titleEl.textContent = cnt > 1 ? `已选 ${cnt} 支军团` : root.UnitArt.label(selU?.record || b.unit([...this.selectedUnitIds][0])?.record);
      subEl.textContent = '右键出征 · 拖拽圆圈进攻';
      actEl.innerHTML = `
        <button class="dock-btn" id="btnDockAll"><kbd>A</kbd><strong>全军集结</strong><small>城外部队</small></button>
        <button class="dock-btn" id="btnDockStop"><kbd>S</kbd><strong>原地驻守</strong><small>停止行军</small></button>
        <button class="dock-btn" id="btnDockRetreat"><kbd>H</kbd><strong>回城协修</strong><small>最近城池</small></button>
      `;
      $('btnDockAll')?.addEventListener('click', () => this.selectAllFieldUnits());
      $('btnDockStop')?.addEventListener('click', () => { b.stopFor(p, [...this.selectedUnitIds]); });
      $('btnDockRetreat')?.addEventListener('click', () => {
        const u = b.unit([...this.selectedUnitIds][0]);
        const home = u && b.owned(p).filter(n => !TOWER_SPECS[n.type]).sort((a, c) => dist(u, a) - dist(u, c))[0];
        if(home) b.command([...this.selectedUnitIds], home, home.id);
      });
    } else {
      titleEl.textContent = `${COLOR_NAMES[p]} 统帅部`;
      subEl.textContent = '点击城池招募 · 拖框多选 · 点击军团看属性';
      actEl.innerHTML = `
        <button class="dock-btn" id="btnDockHome"><strong>选中主城</strong><small>招募升级</small></button>
        <button class="dock-btn" id="btnDockAll2"><kbd>A</kbd><strong>全选部队</strong><small>城外集结</small></button>
      `;
      $('btnDockHome')?.addEventListener('click', () => {
        const home = b.owned(p).find(n => n.type === 'Castle') || b.owned(p)[0];
        if(home){ this.selected = { type: 'building', id: home.id }; this.lastDockSig = ''; this.updateCommandDock(); }
      });
      $('btnDockAll2')?.addEventListener('click', () => this.selectAllFieldUnits());
    }

    // 6-Spell Bar: Q / W / E / F / T / R
    const spellWrap = $('dockSpells');
    if(spellWrap){
      const keys = [
        ['heal', 'Q'],
        ['fire', 'W'],
        ['summon', 'E'],
        ['tactic1', 'F'],
        ['tactic2', 'T'],
        ['ultimate', 'R']
      ];
      spellWrap.innerHTML = keys.map(([k, hk]) => {
        const st = b.spellState(k, p);
        if(!st?.spec) return '';
        const label = st.spec.name || k;
        const sub = st.locked ? '未解锁' : st.requiresTower ? '需法师塔' : st.remaining > 0 ? `${Math.ceil(st.remaining)}s` : k === 'ultimate' ? '就绪' : `${st.spec.cost} 魔`;
        const tip = k === 'ultimate' && st.chargeRate > 1.01 ? `${st.spec.name}（多座魔法塔充能加速 ×${st.chargeRate.toFixed(2)}）` : (st.spec.desc || label);
        return `<button class="spell-pill-btn ${k === 'ultimate' ? 'spell-ult' : ''} ${this.pendingSpell === k ? 'aiming' : ''}" data-spell="${k}" ${st.ready ? '' : 'disabled'} title="${tip}">
          <kbd>${hk}</kbd><strong>${label}</strong><small>${sub}</small>
        </button>`;
      }).join('');
      spellWrap.querySelectorAll('[data-spell]').forEach(btn => {
        btn.onclick = () => this.activateSpell(btn.dataset.spell);
      });
    }
  }

  activateSpell(key){
    if(!this.battle || !this.battle.player) return;
    if(this.pendingSpell === key){ this.pendingSpell = null; this.lastDockSig = ''; this.updateCommandDock(); return; }
    const st = this.battle.spellState(key, this.battle.player);
    if(!st?.ready){ this.toast(st?.requiresTower ? '需占领法师塔蓄能' : '魔力不足或尚未就绪'); return; }
    if(key === 'ultimate'){
      const err = this.battle.cast('ultimate', { x: 0, y: 0 }, this.battle.player);
      if(err) this.toast(err);
      else this.toast(`终极秘法【${st.spec.name}】降临`);
      this.pendingSpell = null;
    } else {
      this.pendingSpell = key;
      this.toast(`准备施放【${st.spec.name}】— 左键选点，右键取消`);
    }
    this.lastDockSig = '';
    this.updateCommandDock();
  }

  selectAllFieldUnits(){
    if(!this.battle || !this.battle.player) return;
    const p = this.battle.player;
    this.selectedUnitIds = new Set(this.battle.units.filter(u => u.owner === p && !u.garrisonId && u.hp > 0).map(u => u.id));
    this.selected = this.selectedUnitIds.size ? { type: 'unit', id: [...this.selectedUnitIds][0] } : null;
    this.lastDockSig = '';
    this.lastInfoSig = '';
    this.updateCommandDock();
    this.updateUnitInfoCard();
  }

  showMatchSummary(){
    const b = this.battle;
    const modal = $('resultModal');
    if(!modal || !b) return;
    const winners = (b.winners || (b.winner ? [b.winner] : [])).map(c => COLOR_NAMES[c]).join(' & ');
    $('resTitle').textContent = winners ? `${winners} 胜出` : '战局终结';
    const sec = Math.floor(b.time);
    $('resSub').textContent = `耗时 ${Math.floor(sec / 60)} 分 ${sec % 60} 秒 · ${this.blueprint.name}`;

    const active = FACTIONS_ORDER.filter(c => b.factions[c]);
    $('resTable').innerHTML = active.map(c => {
      const th = FACTION_THEME[c];
      const owned = b.buildings.filter(n => n.owner === c && !n.ruined).length;
      const winMark = (b.winners || []).includes(c) ? '胜 · ' : '';
      return `<div class="res-row" style="--fc:${th.main}">
        <span><strong>${winMark}${COLOR_NAMES[c]}</strong> (盟 ${b.teamOf(c)})</span>
        <span>据点 ${owned} · 击溃 ${b.kills[c] || 0}</span>
      </div>`;
    }).join('');
    modal.classList.remove('hidden');
  }

  // =========================================================
  // Minimap Click & Drag Navigation
  // =========================================================

  bindMinimapEvents(){
    const mc = this.minimapCanvas;
    if(!mc) return;
    const panToMinimapEvent = e => {
      const rect = mc.getBoundingClientRect();
      const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      this.renderer.centerOn(rx * this.blueprint.width, ry * this.blueprint.height, this.blueprint.width, this.blueprint.height);
    };
    mc.addEventListener('pointerdown', e => {
      e.preventDefault();
      mc.setPointerCapture(e.pointerId);
      this.minimapDragging = true;
      panToMinimapEvent(e);
    });
    mc.addEventListener('pointermove', e => {
      if(this.minimapDragging) panToMinimapEvent(e);
    });
    mc.addEventListener('pointerup', () => { this.minimapDragging = false; });
  }

  // =========================================================
  // Canvas Pointer, Drag, Zoom & Pan Events
  // =========================================================

  hitBattleObject(p){
    const b = this.battle;
    if(!b) return null;
    // 1. Any Squad Badge (field OR garrisoned — so clicking any squad ALWAYS inspects it!)
    const badgeHit = b.units
      .filter(u => u.hp > 0 && dist(this.renderer.badgePoint(b, u), p) < 20)
      .sort((a, c) => dist(this.renderer.badgePoint(b, a), p) - dist(this.renderer.badgePoint(b, c), p))[0];
    if(badgeHit) return { type: 'unit', id: badgeHit.id, owner: badgeHit.owner };
    // 2. Field Squad Body
    const unitHit = b.units.find(u => u.hp > 0 && !u.garrisonId && dist(u, p) < 28);
    if(unitHit) return { type: 'unit', id: unitHit.id, owner: unitHit.owner };
    // 3. Buildings / Towers
    const bHit = b.buildings.filter(n => Math.hypot(n.x - p.x, (n.y - 14) - p.y) < 46).sort((a, c) => c.y - a.y)[0];
    if(bHit) return { type: 'building', id: bHit.id, owner: bHit.owner };
    // 4. Chests
    const cHit = b.chests.find(ch => !ch.collected && dist(ch, p) < 24);
    if(cHit) return { type: 'chest', id: cHit.id };
    // 5. Build Slots
    const sHit = b.slots.find(s => dist(s, p) < 22);
    if(sHit) return { type: 'slot', id: sHit.id, owner: b.building(sHit.parent)?.owner };
    return null;
  }

  isMouseHostileTarget(){
    if(!this.battle || !this.battle.player) return false;
    const h = this.hitBattleObject(this.mouseWorld);
    return !!(h && h.owner && this.battle.isHostile(this.battle.player, h.owner));
  }

  prepareUltimateDeclarations(){
    if(!this.battle || !root.DeclarationArt) return;
    for(const owner of Object.keys(this.battle.factions)){
      if(owner === 'Gray') continue;
      const duration = 120 * (1 + (this.battle.bonusFor(owner)[12] || 0) / 100);
      const charge = owner === this.battle.player ? this.battle.ultimateCharge : (this.battle.factions[owner].ultimateCharge || 0);
      if(charge > 0 && duration - charge <= 35){
        root.DeclarationArt.prepare('UltimateMessage' + ({ Green: 1, Red: 2, Purple: 3, Blue: 4 }[owner]) + 'Class');
      }
    }
  }

  issueOrderAt(worldP, hitObj){
    const b = this.battle;
    if(!b || !b.player || !this.selectedUnitIds.size) return;
    const ids = [...this.selectedUnitIds];
    const units = ids.map(id => b.unit(id)).filter(Boolean);
    let target = hitObj ? (hitObj.type === 'building' ? b.building(hitObj.id) : hitObj.type === 'unit' ? b.unit(hitObj.id) : hitObj.type === 'chest' ? b.chest(hitObj.id) : null) : null;
    if(target?.garrisonId) target = b.building(target.garrisonId);
    let dest = target || worldP;
    if(!target && b.data.roads?.edges.length) dest = b.projectRoad(dest);
    b.command(ids, dest, target?.id || null);
    if(this.audioOn) root.NativeAudio.play(root.NativeAudio.dispatchSound(units), 0.28);
  }

  bindCanvasEvents(){
    this.canvas.addEventListener('contextmenu', e => e.preventDefault());

    this.canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      this.renderer.zoomAt(e.clientX, e.clientY, factor, this.blueprint.width, this.blueprint.height);
    }, { passive: false });

    this.canvas.addEventListener('pointerdown', e => {
      e.preventDefault();
      this.canvas.setPointerCapture(e.pointerId);
      this.mouseWorld = this.renderer.screenToWorld(e.clientX, e.clientY);

      if(e.button === 1 || (e.button === 0 && this.spaceHeld)){
        this.panState = { x: e.clientX, y: e.clientY };
        return;
      }

      if(this.mode === 'editor'){
        this.editor.onPointerDown(this.mouseWorld, e.button);
        return;
      }

      const b = this.battle;
      if(!b) return;

      // Spectator mode: click ANY squad or building to inspect; drag empty area to pan
      if(!b.player){
        if(e.button === 0){
          const h = this.hitBattleObject(this.mouseWorld);
          if(h?.type === 'unit' || h?.type === 'building'){
            this.selected = { type: h.type, id: h.id };
            this.lastInfoSig = '';
            this.updateUnitInfoCard();
          } else {
            this.panState = { x: e.clientX, y: e.clientY };
          }
        }
        return;
      }

      const h = this.hitBattleObject(this.mouseWorld);
      if(e.button === 2){
        if(this.pendingSpell){ this.pendingSpell = null; this.lastDockSig = ''; this.updateCommandDock(); return; }
        this.issueOrderAt(this.mouseWorld, h);
        return;
      }

      if(this.pendingSpell){
        const err = b.cast(this.pendingSpell, this.mouseWorld, b.player);
        if(err) this.toast(err);
        this.pendingSpell = null;
        this.lastDockSig = '';
        this.updateCommandDock();
        return;
      }

      if(h?.type === 'unit' && h.owner === b.player){
        if(e.shiftKey){
          if(this.selectedUnitIds.has(h.id)) this.selectedUnitIds.delete(h.id);
          else this.selectedUnitIds.add(h.id);
        } else if(!this.selectedUnitIds.has(h.id)){
          this.selectedUnitIds.clear();
          this.selectedUnitIds.add(h.id);
        }
        this.selected = { type: 'unit', id: h.id };
        this.drag = { mode: 'unit', start: { ...this.mouseWorld } };
      } else if(h?.type === 'unit' && h.owner !== b.player){
        // Clicking any enemy or neutral squad displays its detailed Squad Info Card! (Right-click or drag attacks)
        this.selected = { type: 'unit', id: h.id };
        this.selectedUnitIds.clear();
        this.drag = null;
      } else if(h && (h.owner === b.player || (h.type === 'building' && !this.selectedUnitIds.size))){
        this.selected = { type: h.type, id: h.id };
        this.selectedUnitIds.clear();
        this.drag = null;
      } else if(h && this.selectedUnitIds.size > 0){
        this.issueOrderAt(this.mouseWorld, h);
        this.drag = null;
      } else {
        this.drag = { mode: 'box', start: { ...this.mouseWorld }, append: e.shiftKey };
      }
      this.lastDockSig = '';
      this.lastInfoSig = '';
      this.updateUnitInfoCard();
      this.updateCommandDock();
    });

    this.canvas.addEventListener('pointermove', e => {
      if(this.panState){
        this.renderer.panByScreen(e.clientX - this.panState.x, e.clientY - this.panState.y, this.blueprint.width, this.blueprint.height);
        this.panState = { x: e.clientX, y: e.clientY };
        return;
      }
      this.mouseWorld = this.renderer.screenToWorld(e.clientX, e.clientY);
      if(this.mode === 'editor') this.editor.onPointerMove(this.mouseWorld);
    });

    this.canvas.addEventListener('pointerup', () => {
      if(this.panState){ this.panState = null; return; }
      if(this.mode === 'editor'){ this.editor.onPointerUp(); return; }
      if(!this.drag || !this.battle || !this.battle.player){ this.drag = null; return; }

      const moved = dist(this.mouseWorld, this.drag.start) * this.renderer.camera.zoom > 8;
      if(this.drag.mode === 'unit' && moved){
        this.issueOrderAt(this.mouseWorld, this.hitBattleObject(this.mouseWorld));
      } else if(this.drag.mode === 'box'){
        if(moved){
          if(!this.drag.append) this.selectedUnitIds.clear();
          const minX = Math.min(this.mouseWorld.x, this.drag.start.x), maxX = Math.max(this.mouseWorld.x, this.drag.start.x);
          const minY = Math.min(this.mouseWorld.y, this.drag.start.y), maxY = Math.max(this.mouseWorld.y, this.drag.start.y);
          for(const u of this.battle.units){
            if(u.owner !== this.battle.player || u.hp <= 0) continue;
            const bp = this.renderer.badgePoint(this.battle, u);
            const inside = q => q.x >= minX && q.x <= maxX && q.y >= minY && q.y <= maxY;
            if(inside(bp) || (!u.garrisonId && inside(u))) this.selectedUnitIds.add(u.id);
          }
          this.selected = this.selectedUnitIds.size ? { type: 'unit', id: [...this.selectedUnitIds][0] } : null;
        } else if(!this.drag.append){
          this.selectedUnitIds.clear();
          this.selected = null;
        }
      }
      this.drag = null;
      this.lastDockSig = '';
      this.lastInfoSig = '';
      this.updateUnitInfoCard();
      this.updateCommandDock();
    });
  }

  bindKeyboard(){
    window.addEventListener('keydown', e => {
      if(['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      this.keysHeld.add(k);

      if(e.code === 'Space'){
        e.preventDefault();
        if(this.mode === 'editor') this.spaceHeld = true;
        else if(!e.repeat){ this.paused = !this.paused; this.syncSpeedButtons(); }
        return;
      }

      if(this.mode === 'editor'){
        if(k === 'r') this.fitCameraForCurrentMode();
        if((e.metaKey || e.ctrlKey) && k === 'z'){ e.preventDefault(); this.editor.undo(); }
        if(k === 'delete' || k === 'backspace'){ if(this.editor.selectedUid) this.editor.deleteEntity(this.editor.selectedUid); }
        return;
      }

      if(!this.battle) return;
      if(k === 'escape'){
        this.pendingSpell = null;
        this.selectedUnitIds.clear();
        this.selected = null;
        this.lastDockSig = '';
        this.lastInfoSig = '';
        this.updateUnitInfoCard();
        if(this.battle.player) this.updateCommandDock();
        return;
      }
      if(!this.battle.player) return;

      if(k === 'a'){ e.preventDefault(); this.selectAllFieldUnits(); }
      else if(k === 's') this.battle.stopFor(this.battle.player, [...this.selectedUnitIds]);
      else if(k === 'h'){
        const u = this.battle.unit([...this.selectedUnitIds][0]);
        const home = u && this.battle.owned(this.battle.player).filter(n => !TOWER_SPECS[n.type]).sort((a, c) => dist(u, a) - dist(u, c))[0];
        if(home) this.battle.command([...this.selectedUnitIds], home, home.id);
      }
      else if(k === 'q') this.activateSpell('heal');
      else if(k === 'w') this.activateSpell('fire');
      else if(k === 'e') this.activateSpell('summon');
      else if(k === 'f') this.activateSpell('tactic1');
      else if(k === 't') this.activateSpell('tactic2');
      else if(k === 'r') this.activateSpell('ultimate');
      else if(['1', '2', '3', '4', '5', '6', '7'].includes(k) && this.selected?.type === 'building'){
        const b = this.battle.building(this.selected.id);
        const role = b && this.battle.allowedUnits(b)[Number(k) - 1];
        if(role){ const err = this.battle.recruit(b.id, role); if(err) this.toast(err); this.lastDockSig = ''; this.updateCommandDock(); }
      } else if(k === 'u' && this.selected?.type === 'building'){
        const err = this.battle.upgrade(this.selected.id);
        if(err) this.toast(err);
        this.lastDockSig = ''; this.updateCommandDock();
      }
    });

    window.addEventListener('keyup', e => {
      this.keysHeld.delete(e.key.toLowerCase());
      if(e.code === 'Space') this.spaceHeld = false;
    });
    window.addEventListener('resize', () => this.renderer.resize());
  }

  stepCameraKeys(dt){
    const panSpeed = 580 * dt;
    let dx = 0, dy = 0;
    if(this.keysHeld.has('arrowleft')) dx += panSpeed;
    if(this.keysHeld.has('arrowright')) dx -= panSpeed;
    if(this.keysHeld.has('arrowup')) dy += panSpeed;
    if(this.keysHeld.has('arrowdown')) dy -= panSpeed;
    if(dx || dy) this.renderer.panByScreen(dx, dy, this.blueprint.width, this.blueprint.height);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  if(navigator.serviceWorker){
    navigator.serviceWorker.getRegistrations().then(regs => regs.forEach(r => r.unregister())).catch(() => {});
  }
  root.modernApp = new ModernTakeoverApp();
});
})(window);
