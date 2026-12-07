/* Interactive Map & Faction Editor Controller for Takeover Modern Sandbox */
(function(root){
'use strict';

const ENTITY_PALETTE = [
  { kind: 'Castle',       label: '主城',     cat: 'base',     desc: '全七系招募 · 3建造位 · 人口+2' },
  { kind: 'Town',         label: '城镇',     cat: 'base',     desc: '步兵/弓手/法师/先锋 · 2建造位 · 人口+1' },
  { kind: 'Warcamp',      label: '战营',     cat: 'base',     desc: '前线营垒 · 步兵/骑兵/先锋/奇兵 · 2建造位' },
  { kind: 'MageTower',    label: '法师塔',   cat: 'base',     desc: '法师/奇兵/先锋招募 · 解锁大招蓄能' },
  { kind: 'AncientForge', label: '锻炉',     cat: 'landmark', desc: '战略奇观 · 占领后全军伤害 +12%、攻城 +15%' },
  { kind: 'SacredSpring', label: '圣泉',     cat: 'landmark', desc: '战略奇观 · 魔力 +1.3/s、脱战友军自动回血' },
  { kind: 'GrandMine',    label: '金矿城',   cat: 'landmark', desc: '战略奇观 · 占领后金币收入 +3.4/秒' },
  { kind: 'WatchTower',   label: '箭塔',     cat: 'tower',    desc: '高频弩箭支援（配合军团协同作战）' },
  { kind: 'FrostTower',   label: '冰塔',     cat: 'tower',    desc: '低伤范围冰霜减速控场防御塔' },
  { kind: 'CannonTower',  label: '炮塔',     cat: 'tower',    desc: '远程重炮溅射扰乱阵型' },
  { kind: 'HealTower',    label: '愈塔',     cat: 'tower',    desc: '持续治疗周围友军并驱散减益' },
  { kind: 'DrumTower',    label: '鼓塔',     cat: 'tower',    desc: '提升周围友军攻速 +25% 与士气' },
  { kind: 'ArcaneSpire',  label: '秘塔',     cat: 'tower',    desc: '连锁秘法闪电穿透盾墙，最多弹射 3 队敌人' },
  { kind: 'Chest',        label: '宝箱',     cat: 'neutral',  desc: '派兵拾取获得 +500 金币' },
  { kind: 'Ogre',         label: '食人魔',   cat: 'neutral',  desc: '中立守宝巨兽，驻守周边区域' }
];

class MapEditor {
  constructor(blueprint, onChange){
    this.blueprint = blueprint;
    this.onChange = onChange || (() => {});
    this.tool = 'select'; // 'select' | 'place' | 'road' | 'erase' | 'island'
    this.placeKind = 'Castle';
    this.placeOwner = 'Green';
    this.placeLevel = 1;
    this.selectedUid = null;
    this.roadFromUid = null;
    this.draggingUid = null;
    this.undoStack = [];
    this.uidCounter = 1000;
  }

  setBlueprint(bp){
    this.blueprint = bp;
    this.selectedUid = null;
    this.roadFromUid = null;
    this.draggingUid = null;
    this.undoStack = [];
    this.onChange(true);
  }

  pushUndo(){
    this.undoStack.push(structuredClone(this.blueprint));
    if(this.undoStack.length > 30) this.undoStack.shift();
  }

  undo(){
    const prev = this.undoStack.pop();
    if(!prev) return false;
    this.blueprint = prev;
    this.selectedUid = null;
    this.roadFromUid = null;
    this.onChange(true);
    return true;
  }

  selectedEntity(){
    return this.blueprint.entities.find(e => e.uid === this.selectedUid) || null;
  }

  hitEntity(x, y){
    return this.blueprint.entities
      .filter(e => Math.hypot(e.x - x, e.y - y) < 38)
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0] || null;
  }

  hitEdge(x, y){
    const map = new Map(this.blueprint.entities.map(e => [e.uid, e]));
    let best = null, bestD = 20;
    this.blueprint.edges.forEach((edge, idx) => {
      const a = map.get(edge[0]), b = map.get(edge[1]);
      if(!a || !b) return;
      const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
      const t = len2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2)) : 0;
      const d = Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
      if(d < bestD){ bestD = d; best = idx; }
    });
    return best;
  }

  toggleEdge(uidA, uidB){
    if(!uidA || !uidB || uidA === uidB) return;
    const idx = this.blueprint.edges.findIndex(([a, b]) => (a === uidA && b === uidB) || (a === uidB && b === uidA));
    this.pushUndo();
    if(idx >= 0) this.blueprint.edges.splice(idx, 1);
    else this.blueprint.edges.push([uidA, uidB]);
    this.onChange(true);
  }

  autoConnectAll(){
    if(this.blueprint.isClassic) return;
    this.pushUndo();
    this.blueprint.edges = root.SandboxMapGen.buildNaturalRoadEdges(this.blueprint.entities, this.blueprint);
    this.onChange(true);
  }

  updateSelected(patch){
    const ent = this.selectedEntity();
    if(!ent) return;
    this.pushUndo();
    Object.assign(ent, patch);
    if(ent.owner && ent.owner !== 'Gray' && this.blueprint.factionConfigs[ent.owner]){
      this.blueprint.factionConfigs[ent.owner].enabled = true;
    }
    this.onChange(true);
  }

  deleteEntity(uid){
    const idx = this.blueprint.entities.findIndex(e => e.uid === uid);
    if(idx < 0) return;
    this.pushUndo();
    this.blueprint.entities.splice(idx, 1);
    this.blueprint.edges = this.blueprint.edges.filter(([a, b]) => a !== uid && b !== uid);
    if(this.selectedUid === uid) this.selectedUid = null;
    if(this.roadFromUid === uid) this.roadFromUid = null;
    this.onChange(true);
  }

  onPointerDown(worldPos, button = 0){
    const { x, y } = worldPos;
    if(button === 2){
      if(this.roadFromUid){ this.roadFromUid = null; this.onChange(false); return; }
      const hit = this.hitEntity(x, y);
      if(hit){ this.deleteEntity(hit.uid); return; }
      const edgeIdx = this.hitEdge(x, y);
      if(edgeIdx !== null){
        this.pushUndo();
        this.blueprint.edges.splice(edgeIdx, 1);
        this.onChange(true);
      }
      return;
    }

    if(this.tool === 'select'){
      const hit = this.hitEntity(x, y);
      this.selectedUid = hit ? hit.uid : null;
      if(hit){
        this.pushUndo();
        this.draggingUid = hit.uid;
      }
      this.onChange(false);
      return;
    }

    if(this.tool === 'place'){
      const clampedX = Math.round(Math.max(90, Math.min(this.blueprint.width - 90, x)));
      const clampedY = Math.round(Math.max(90, Math.min(this.blueprint.height - 90, y)));
      this.pushUndo();
      if(!root.SandboxMapGen.isOnLand(this.blueprint, clampedX, clampedY)){
        const rng = () => Math.random();
        this.blueprint.islands.push(root.SandboxMapGen.makeOrganicPolygon(clampedX, clampedY, 120, 86, rng, 0.14, 22));
      }
      const owner = (this.placeKind === 'Chest' || this.placeKind === 'Ogre') ? 'Gray' : this.placeOwner;
      const ent = {
        uid: 'ed_' + (this.uidCounter++),
        kind: this.placeKind,
        owner,
        level: this.placeLevel,
        x: clampedX,
        y: clampedY,
        gold: this.placeKind === 'Chest' ? 500 : undefined
      };
      this.blueprint.entities.push(ent);
      if(owner !== 'Gray' && this.blueprint.factionConfigs[owner]){
        this.blueprint.factionConfigs[owner].enabled = true;
      }
      if(ent.kind !== 'Ogre'){
        const others = this.blueprint.entities
          .filter(o => o.uid !== ent.uid && o.kind !== 'Ogre')
          .sort((a, b) => Math.hypot(a.x - ent.x, a.y - ent.y) - Math.hypot(b.x - ent.x, b.y - ent.y))
          .slice(0, 2);
        for(const o of others){
          this.blueprint.edges.push([ent.uid, o.uid]);
        }
      }
      this.selectedUid = ent.uid;
      this.onChange(true);
      return;
    }

    if(this.tool === 'road'){
      const hit = this.hitEntity(x, y);
      if(!hit || hit.kind === 'Ogre'){
        this.roadFromUid = null;
        this.onChange(false);
        return;
      }
      if(!this.roadFromUid){
        this.roadFromUid = hit.uid;
        this.onChange(false);
      } else if(this.roadFromUid === hit.uid){
        this.roadFromUid = null;
        this.onChange(false);
      } else {
        this.toggleEdge(this.roadFromUid, hit.uid);
        this.roadFromUid = null;
      }
      return;
    }

    if(this.tool === 'erase'){
      const hit = this.hitEntity(x, y);
      if(hit){ this.deleteEntity(hit.uid); return; }
      const edgeIdx = this.hitEdge(x, y);
      if(edgeIdx !== null){
        this.pushUndo();
        this.blueprint.edges.splice(edgeIdx, 1);
        this.onChange(true);
      }
      return;
    }

    if(this.tool === 'island'){
      this.pushUndo();
      const rng = () => Math.random();
      this.blueprint.islands.push(root.SandboxMapGen.makeOrganicPolygon(x, y, 145, 102, rng, 0.15, 24));
      this.onChange(true);
    }
  }

  onPointerMove(worldPos){
    if(!this.draggingUid) return;
    const ent = this.blueprint.entities.find(e => e.uid === this.draggingUid);
    if(!ent) return;
    ent.x = Math.round(Math.max(90, Math.min(this.blueprint.width - 90, worldPos.x)));
    ent.y = Math.round(Math.max(90, Math.min(this.blueprint.height - 90, worldPos.y)));
    this.onChange(false);
  }

  onPointerUp(){
    if(this.draggingUid){
      this.draggingUid = null;
      this.onChange(true);
    }
  }
}

const api = { MapEditor, ENTITY_PALETTE };
if(typeof module !== 'undefined') module.exports = api;
else root.SandboxEditor = api;
})(typeof window !== 'undefined' ? window : globalThis);
