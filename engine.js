/* Browser-independent simulation for recruitment, movement and combat. */
(function(root){
'use strict';
const UnitRules=typeof module!=='undefined'?require('./unit-rules.js'):root.UnitRules;
const Progress=typeof module!=='undefined'?require('./progression.js'):root.Progression;
const NativeAI=typeof module!=='undefined'?require('./ai-presets.js'):root.NativeAI;
const Difficulty=typeof module!=='undefined'?require('./difficulty.js'):root.Difficulty;
const AnimationTiming=typeof module!=='undefined'?require('./animation-timing.js'):root.AnimationTiming;
const UnitArt=typeof module!=='undefined'?require('./unit-art.js'):root.UnitArt;
const MoraleRuntime=typeof module!=='undefined'?require('./morale-runtime.js'):root.MoraleRuntime;
const SpellRuntime=typeof module!=='undefined'?require('./spell-runtime.js'):root.SpellRuntime;
const OrderRuntime=typeof module!=='undefined'?require('./order-runtime.js'):root.OrderRuntime;
const NativeUnitAnimation=typeof module!=='undefined'?require('./native-unit-animation.js'):root.NativeUnitAnimation;
const CurvedRoads=typeof module!=='undefined'?require('./curved-roads.js'):root.CurvedRoads;
const EnemyAI=typeof module!=='undefined'?require('./enemy-ai.js'):root.EnemyAI;
const TYPES=Object.fromEntries([['infantry','近卫步兵','Infantry'],['archers','长弓手','Archers'],['cavalry','重装骑兵','Cavalry'],['siege','攻城战车','Siege'],['magic','魔法师','Magic'],['vanguard','精锐先锋','Vanguard'],['specialist','特种奇兵','Specialist']].map(([type,name,sprite])=>[type,{...UnitRules.stats(Progress.unit('Green',sprite,1),type),name,sprite,train:0,tier:1}]));
const OriginalSpells=typeof module!=='undefined'?require('./spell-data.js'):root.OriginalSpells;
const BUILD={
 mine:{name:'金矿',cost:90,desc:'金币 +1.8/秒'},
 farm:{name:'农庄',cost:70,desc:'人口上限 +1 队'},
 obelisk:{name:'方尖碑',cost:100,desc:'魔力 +0.9/秒'},
 watchtower:{name:'警戒箭塔',cost:105,desc:'高频轻量箭矢补刀（需军团协同）'},
 frosttower:{name:'寒霜冰塔',cost:125,desc:'低伤范围冰霜减速（极佳控场辅助）'},
 cannontower:{name:'重炮要塞',cost:150,desc:'远距小额溅射扰乱阵型（畏惧近身）'},
 healthtower:{name:'圣光愈塔',cost:120,desc:'周期治疗周围友军并驱散减益'},
 drumtower:{name:'战鼓号塔',cost:115,desc:'提升周围友军攻速 +25% 与士气'},
 arcanespire:{name:'秘法尖塔',cost:145,desc:'连锁奥术闪电无视盾墙，最多弹射 3 队敌人'}
};
// Support-oriented tower balance: force multiplier alongside squads, cannot solo a full army!
const TOWER_SPECS={
 WatchTower:{name:'警戒箭塔',hp:320,range:205,interval:0.72,damage:9,splash:0,slow:0,mode:'attack',projectile:'arrow',color:'#fde047',sound:'sndAttackBow1'},
 FrostTower:{name:'寒霜冰塔',hp:330,range:195,interval:1.25,damage:6,splash:54,slow:3.2,mode:'attack',projectile:'frost',color:'#38bdf8',sound:'sndAttackMagic1'},
 CannonTower:{name:'重炮要塞',hp:360,range:230,interval:1.85,damage:15,splash:66,slow:0,mode:'attack',projectile:'cannon',color:'#fb923c',sound:'sndAttackSiege'},
 HealTower:{name:'圣光愈塔',hp:330,range:200,interval:1.4,heal:18,splash:0,slow:0,mode:'heal',color:'#4ade80',sound:'sndButtonClick'},
 DrumTower:{name:'战鼓号塔',hp:330,range:215,interval:1.6,damage:0,splash:0,slow:0,mode:'buff',color:'#f59e0b',sound:'sndUnitHeroic'},
 ArcaneSpire:{name:'秘法尖塔',hp:330,range:215,interval:1.45,damage:10,chain:3,chainRange:95,splash:0,slow:0,mode:'chain',projectile:'lightning',color:'#a855f7',sound:'sndAttackMagic2'}
};
const LANDMARK_SPECS={
 AncientForge:{name:'远古锻炉',hp:460,tag:'全军伤害 +12%',desc:'占领后己方全军伤害 +12%、攻城伤害 +15%',damageMult:1.12,siegeMult:1.15,color:'#f97316'},
 SacredSpring:{name:'圣泉神殿',hp:440,tag:'魔力 +1.3/s · 野外回血',desc:'占领后魔力 +1.3/s，野外脱战友军每秒恢复 2.2% 生命',manaRate:1.3,fieldRegen:0.022,color:'#2dd4bf'},
 GrandMine:{name:'黄金矿城',hp:480,tag:'金币 +3.4/s',desc:'占领后国库金币收入 +3.4/秒，战略资源枢纽',goldRate:3.4,color:'#facc15'}
};
const TERRAIN_INFO={
 highland:{name:'高地优势',desc:'远程射程 +16% · 远程伤害 +12% · 受近战伤害 -12%',color:'#fbbf24'},
 forest:{name:'密林掩护',desc:'受远程/箭塔伤害 -22% · 骑兵穿行减速 18%',color:'#4ade80'},
 bridge:{name:'桥梁隘口',desc:'狭窄水域通道 · 易受溅射(+8%)',color:'#38bdf8'}
};
const SLOT_TOWER_KIND={watchtower:'WatchTower',frosttower:'FrostTower',cannontower:'CannonTower',healthtower:'HealTower',drumtower:'DrumTower',arcanespire:'ArcaneSpire'};
const COLOR_NAMES={Green:'翡翠王国',Purple:'黑暗神国',Red:'赤焰部落',Blue:'凛冬教团',Gray:'中立领地'},dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),worldDist=(a,b)=>Math.hypot(a.x-b.x,(a.y-b.y)*2);
function pointInPoly(x,y,pts){if(!pts||!pts.length)return false;let inside=false;for(let i=0,j=pts.length-1;i<pts.length;j=i++){const xi=pts[i].x,yi=pts[i].y,xj=pts[j].x,yj=pts[j].y;if(((yi>y)!==(yj>y))&&(x<(xj-xi)*(y-yi)/((yj-yi)||1e-6)+xi))inside=!inside;}return inside;}
// Layout caps requested by the player; keep only existing source positions.
const SITE_LIMIT={Castle:3,Town:2,MageTower:1,WatchTower:0,FrostTower:0,CannonTower:0,HealTower:0,DrumTower:0,ArcaneSpire:0,AncientForge:0,SacredSpring:0,GrandMine:0};
const OGRE_BALANCE={hp:520,damageMin:8,damageMax:10};
function edictsForTechLevel(color,level=1){
 const tree=Progress.tree(color),out={};
 if(level<=0)return Progress.initial(color);
 const rank=Math.max(1,Math.min(3,Math.round(level)));
 if(rank===1){
  // Authentic T1: unlock starter & basic spell edicts WITHOUT any unit-tier upgrades (id 0..4) or T3 capstones (gate 15)!
  // Ensures ALL 4 factions spawn pure T1 troops (Blue Gunsmiths w/ rifles & Rebels, Purple Undying Warriors w/ right-angle scythes, Green Guards, Red Nomads).
  tree.forEach(e=>{
   const lvl0=e.levels[0];
   const upgradesUnit=(lvl0.id>=0&&lvl0.id<=4&&lvl0.value>0)||!!lvl0.upgrades;
   if(!upgradesUnit&&e.gate<15)out[e.n]=1;
  });
  return out;
 }
 const cap=rank===2?8:9;
 tree.slice(0,cap).forEach(e=>{out[e.n]=rank;});
 return out;
}
const SPELLS={
 Green:[
  {name:'圣光裁决',cost:105,fx:'SpellThunderClass',mode:'damage'},
  {name:'治愈旗帜',cost:45,fx:'BannerAuraHealClass',mode:'heal'},
  {name:'英雄旗帜',cost:65,fx:'BannerAuraHeroismClass',mode:'buff'},
  {name:'圣盾结界',cost:75,fx:'BannerAuraHeroismClass',mode:'shield',customId:'shield',radius:120,duration:9,desc:'范围内友军回血 10% 并驱散负面，减伤 40%'},
  {name:'圣耀新星',cost:95,fx:'SpellThunderClass',mode:'nova',customId:'nova',radius:130,duration:1,desc:'治疗并净化范围内友军，同时灼伤敌军'}
 ],
 Red:[
  {name:'石虫召唤',cost:100,fx:'StoneWormsEffectClass',mode:'damage'},
  {name:'不朽军团',cost:250,fx:'RaiseDeadSpellEffectClass',mode:'summon'},
  {name:'嗜血旗帜',cost:50,fx:'BannerEffectBloodlustClass',mode:'buff'},
  {name:'烈焰焚城',cost:115,fx:'FireBallExplosionClass',mode:'flame',customId:'flame',radius:115,duration:7,desc:'持续灼烧目标区域敌军与建筑'},
  {name:'血战战鼓',cost:75,fx:'BannerEffectBloodlustClass',mode:'drums',customId:'drums',radius:130,duration:10,desc:'友军移速 +30%、攻速 +25%'}
 ],
 Blue:[
  {name:'冰霜冲击',cost:95,fx:'IceBlastExplosionClass',mode:'freeze'},
  {name:'寒冰附魔',cost:115,fx:'FrostEncahntmentEffectClass',mode:'buff'},
  {name:'解放旗帜',cost:50,fx:'BannerLiberationEffectClass',mode:'heal'},
  {name:'暴风雪域',cost:100,fx:'IceBlastExplosionClass',mode:'blizzard',customId:'blizzard',radius:135,duration:7,desc:'大范围持续暴风雪伤害并深度减速'},
  {name:'奥术涌动',cost:65,fx:'BannerLiberationEffectClass',mode:'overcharge',customId:'overcharge',radius:135,duration:10,desc:'区域友军与防御塔攻击频率 +30%'}
 ],
 Purple:[
  {name:'亡灵审判',cost:50,fx:'TerrorSpellEffectClass',mode:'terror'},
  {name:'亡灵召唤',cost:245,fx:'RaiseDeadSpellEffectClass',mode:'summon'},
  {name:'亵渎旗帜',cost:65,fx:'BannerAuraDesecrationClass',mode:'heal'},
  {name:'瘟疫毒云',cost:95,fx:'TerrorSplashEffectClass',mode:'plague',customId:'plague',radius:130,duration:8,desc:'剧毒迷雾持续腐蚀敌军并削弱攻防'},
  {name:'冥魂契约',cost:75,fx:'BannerAuraDesecrationClass',mode:'pact',customId:'pact',radius:130,duration:10,desc:'友军获得 35% 攻击吸血、25% 提速与 15% 攻速'}
 ]
};
const ULTIMATES={Green:{name:'神之降临',fx:'SignOfAdventEffectClass'},Red:{name:'天灾陨星',fx:'FireBallExplosionClass'},Blue:{name:'大转化术',fx:'GrandTransformationEffectClass'},Purple:{name:'墓穴召唤',fx:'TerrorSpellEffectClass'}};
class Battle{
 constructor(data,{player='Green',difficulty='nightmare',mission=0,edicts=null,factionEdicts=null,humanOwners=null,multiplayer=false,sandbox=false,factionConfigs=null,teams=null,dynamicEvents=null}={}){
  const initialPlayer=player===null?null:(player||'Green');
  const dynEvents=dynamicEvents!==null?!!dynamicEvents:(data.sandboxBlueprint?.dynamicEvents!==undefined?!!data.sandboxBlueprint.dynamicEvents:true);
  Object.assign(this,{data,player:initialPlayer,difficulty,mission,time:0,nextId:1,units:[],events:[],effects:[],result:null,aiClock:1,ultimateCharge:0,ultimateDuration:120,spellCd:{heal:0,fire:0,summon:0},factions:{},lost:0,archersUnlocked:true,sandbox:!!sandbox,factionConfigs:factionConfigs||{},teams:{Green:'A',Red:'B',Blue:'C',Purple:'D',...(teams||{})},telemetry:[],telemetryAt:0,kills:{Green:0,Red:0,Blue:0,Purple:0},hostilityLog:{},dynamicEventsEnabled:dynEvents,activeEvent:null,nextEventAt:58+Math.random()*14,lastEventId:null,showdownActive:false,aceAuraClock:0});
  this.multiplayer=multiplayer;
  this.humanOwners=Array.isArray(humanOwners)?[...humanOwners]:(initialPlayer?[initialPlayer]:[]);
  this.width=data.width||800;this.height=data.height||600;
  this.settings={...Difficulty.get(difficulty)};
  // Per-faction edicts from sandbox techLevel or explicit factionEdicts
  if(factionEdicts){
   this.factionEdicts=factionEdicts;
  }else if(sandbox&&factionConfigs){
   this.factionEdicts={};
   for(const c of ['Green','Red','Blue','Purple']){
    const fc=factionConfigs[c];
    this.factionEdicts[c]=edictsForTechLevel(c,fc?.techLevel??3);
   }
  }else{
   this.factionEdicts=null;
  }
  const activeEdictColor=initialPlayer||'Green';
  this.edicts={...(edicts||this.factionEdicts?.[activeEdictColor]||Progress.initial(activeEdictColor))};
  this.bonuses=Progress.bonuses(activeEdictColor,this.edicts);
  const native=data.nativePlayer||'Green',swap=c=>(data.skirmish||sandbox)?c:c===native?(initialPlayer||native):c===initialPlayer?native:c;
  this.factionBonuses=Object.fromEntries(Object.entries(NativeAI[native]?.[data.campaignPresetIndex??mission]||{}).map(([owner,bonus])=>{const mapped=swap(owner),sourceFlags={Green:[9,5,14],Red:[20,25,17],Blue:[29,34,36],Purple:[41,42,43]}[owner],targetFlags={Green:[9,5,14],Red:[20,25,17],Blue:[29,34,36],Purple:[46,48,44]}[mapped],normalized={...bonus};for(const flag of sourceFlags)delete normalized[flag];sourceFlags.forEach((flag,i)=>{if(bonus[flag]!=null)normalized[targetFlags[i]]=bonus[flag];});return [mapped,Difficulty.enemyBonus(difficulty,this.bonuses,normalized)];}));
  this.buildings=data.nodes.filter(n=>/Node(Castle|Town|MageTower|Camp|WatchTower|FrostTower|CannonTower|HealTower|DrumTower|ArcaneSpire|AncientForge|SacredSpring|GrandMine)(Green|Purple|Red|Blue|Gray)Class/.test(n.markerClass)).map(n=>{
   const m=n.markerClass.match(/Node(Castle|Town|MageTower|Camp|WatchTower|FrostTower|CannonTower|HealTower|DrumTower|ArcaneSpire|AncientForge|SacredSpring|GrandMine)(Green|Purple|Red|Blue|Gray)Class/);
   const rawType=m[1],type=rawType==='Camp'?'Town':rawType;
   const towerSpec=TOWER_SPECS[type],landmarkSpec=LANDMARK_SPECS[type];
   const hp=towerSpec?towerSpec.hp:landmarkSpec?landmarkSpec.hp:type==='Castle'?1000:500;
   return{id:this.nextId++,x:n.x,y:n.y,owner:swap(m[2]),type,visualType:rawType==='Camp'?'Warcamp':type,hp,maxHp:hp,level:Math.max(1,Math.min(3,n.level||1)),conquered:false,queue:[],fireCd:Math.random()*0.4,ruined:!!n.ruined,captureProgress:0,captureOwner:null,visualSince:0,location:n.locationNum,customName:n.name||null};
  });
  this.buildings.forEach(b=>{
   if(!multiplayer&&!sandbox&&b.owner!==initialPlayer&&b.type==='Castle'){b.level=Math.max(b.level,this.settings.initialCastle);}
   if(b.level>1)b.maxHp*=1+(b.level-1)*.5;
   b.maxHp*=1+(this.bonusFor(b.owner)[11]||0)/100;b.hp=b.maxHp;
   if(b.owner==='Gray'||b.ruined){b.ruined=true;b.hp=0;}
  });
  const typeLabel=b=>TOWER_SPECS[b.type]?.name||LANDMARK_SPECS[b.type]?.name||(b.type==='Castle'?'城堡':b.visualType==='Warcamp'?'战营':b.type==='Town'?'城镇':'法师塔');
  this.buildings.forEach((b,i)=>b.name=b.customName||`${COLOR_NAMES[b.owner]}${typeLabel(b)} ${i+1}`);
  this.slots=[];
  for(const b of this.buildings){
   const limit=SITE_LIMIT[b.type]??0;if(!limit)continue;
   const raw=data.nodes.filter(n=>n.markerClass==='NodeBuildHereClass'&&n.locationNum===b.location),unique=raw.filter((n,i)=>!raw.slice(0,i).some(v=>dist(v,n)<.01));
   unique.sort((a,c)=>worldDist(a,b)-worldDist(c,b)).slice(0,limit).forEach(n=>this.slots.push({id:this.nextId++,x:n.x,y:n.y,parent:b.id,type:n.presetType||null,fireCd:0,visualSince:0}));
  }
  const activeOwners=new Set(this.buildings.map(b=>b.owner));
  if(sandbox&&factionConfigs){
   for(const [c,cfg] of Object.entries(factionConfigs)){
    if(cfg?.enabled&&!activeOwners.has(c))continue;
    if(cfg?.team)this.teams[c]=cfg.team;
   }
  }
  for(const c of activeOwners){
   const ai=c!=='Gray'&&!this.humanOwners.includes(c);
   const fc=this.factionConfigs[c];
   const startGold=fc?.startGold!=null?Number(fc.startGold):480+(this.bonusFor(c)[8]||0)+(ai?this.settings.initialAIGold||0:0);
   const startMana=fc?.startMana!=null?Number(fc.startMana):90+(ai?this.settings.initialAIMana||0:0);
   this.factions[c]={gold:startGold,mana:startMana,ultimateCharge:0,spellCd:{fire:0,heal:0,summon:0}};
  }
  // Campaign-only ownership splits share one original opening stock.
  const openingPool=!multiplayer&&!sandbox&&data.campaignOpeningPool;
  if(openingPool&&openingPool.members.includes(openingPool.source)&&new Set(openingPool.members).size===openingPool.members.length&&openingPool.members.every(c=>c!=='Gray'&&!this.humanOwners.includes(c)&&this.factions[c])){
   const stock={...this.factions[openingPool.source]},members=openingPool.members;
   for(const resource of ['gold','mana']){let remaining=stock[resource];members.forEach((c,i)=>{const share=i===members.length-1?remaining:Math.floor(stock[resource]/members.length);this.factions[c][resource]=share;remaining-=share;});}
  }
  if(mission>0||sandbox)for(const c of Object.keys(this.factions)){
   if(c==='Gray')continue;
   const home=this.buildings.find(b=>b.owner===c&&!b.ruined&&b.type==='Castle')||this.buildings.find(b=>b.owner===c&&!b.ruined&&this.allowedUnits(b).includes('infantry'));
   if(home){const u=this.spawn(home,'infantry');if(u)u.garrisonId=home.id;}
  }
  this.ultimateDuration=120*(1+(this.bonuses[12]||0)/100);this.buildRoadGrid();
  this.chests=data.nodes.filter(n=>n.markerClass==='NodeChestClass').map(n=>({id:this.nextId++,x:n.x,y:n.y,collected:false,gold:n.gold||500}));
  for(const n of data.nodes.filter(n=>n.markerClass==='NodeDefenderOgreClass'))this.spawnOgre(n);
  this.sampleTelemetry();
  this.emit(this.humanOwners.length?'沙盒战局开启！点击城堡招兵或拖动圆圈出征。':'看海观战模式已启动！点击右侧任意势力可随时亲自接管。');
 }
 teamOf(owner){if(!owner||owner==='Gray')return 'NEUTRAL';return this.teams[owner]||owner;}
 areAllies(a,b){if(!a||!b)return false;if(a===b)return true;if(a==='Gray'||b==='Gray')return false;return this.teamOf(a)===this.teamOf(b);}
 isHostile(a,b){return !this.areAllies(a,b);}
 setTeam(owner,team){if(!owner||owner==='Gray')return;this.teams[owner]=team;this.emit(`${COLOR_NAMES[owner]}已加入同盟 [${team}]`);}
 setHumanControl(owner){
  if(owner&&this.factions[owner]&&owner!=='Gray'){
   // Sync player ultimateCharge & spellCd smoothly with faction record
   if(this.player&&this.factions[this.player]){
    this.factions[this.player].ultimateCharge=this.ultimateCharge;
    this.factions[this.player].spellCd={...this.spellCd};
   }
   this.player=owner;
   this.humanOwners=[owner];
   this.edicts={...(this.factionEdicts?.[owner]||edictsForTechLevel(owner,this.factionConfigs[owner]?.techLevel??3))};
   this.bonuses=Progress.bonuses(owner,this.edicts);
   this.ultimateDuration=120*(1+(this.bonuses[12]||0)/100);
   this.ultimateCharge=this.factions[owner].ultimateCharge||0;
   this.spellCd={...(this.factions[owner].spellCd||{fire:0,heal:0,summon:0})};
   this.emit(`统帅亲自接管【${COLOR_NAMES[owner]}】！`);
  }else{
   if(this.player&&this.factions[this.player]){
    this.factions[this.player].ultimateCharge=this.ultimateCharge;
    this.factions[this.player].spellCd={...this.spellCd};
   }
   this.player=null;
   this.humanOwners=[];
   this.emit('已交还 AI 托管，进入自由看海观战模式。');
  }
 }
 sampleTelemetry(){
  const snap={time:Math.round(this.time),factions:{}};
  const totalBuildings=Math.max(1,this.buildings.length);
  for(const c of Object.keys(this.factions)){
   if(c==='Gray')continue;
   const owned=this.buildings.filter(b=>b.owner===c&&(!b.ruined||b.captureOwner===c));
   const squads=this.units.filter(u=>u.owner===c&&!u.neutral&&u.hp>0);
   const power=Math.round(squads.reduce((s,u)=>s+u.hp*0.4+(u.stats?.damageMax||8)*(u.stats?.members||4)*2,0));
   const rates=this.rates(c);
   snap.factions[c]={
    buildings:owned.length,
    territoryPct:Math.round(owned.length/totalBuildings*100),
    squads:squads.length,
    cap:this.cap(c),
    power,
    gold:Math.floor(this.factions[c].gold),
    income:Number(rates.gold.toFixed(1)),
    mana:Math.floor(this.factions[c].mana),
    kills:this.kills[c]||0
   };
  }
  this.telemetry.push(snap);
  if(this.telemetry.length>180)this.telemetry.shift();
 }
 bonusFor(owner){if(!owner||owner==='Gray')return {};if(this.factionEdicts&&this.factionEdicts[owner])return Progress.bonuses(owner,this.factionEdicts[owner]);if(owner===this.player)return this.bonuses;this.equalBonuses??={};if(!this.equalBonuses[owner]){const baseColor=this.player||'Green';const equivalent=Progress.equivalentBonuses(baseColor,owner,this.edicts);this.equalBonuses[owner]=this.difficulty==='normal'?equivalent:Difficulty.enemyBonus(this.difficulty,this.bonuses,{...equivalent,...this.factionBonuses[owner]});}return this.equalBonuses[owner];}
 emit(text){this.events.unshift({time:this.time,text});this.events=this.events.slice(0,40);}
 owned(owner=this.player){if(!owner)return [];return this.buildings.filter(b=>b.owner===owner&&!b.ruined);}
 territoryOwned(b,owner=this.player){return !!owner&&!!b&&b.owner===owner&&(!b.ruined||b.captureOwner===owner);}
 pop(owner=this.player){if(!owner)return 0;return this.units.filter(u=>u.owner===owner).length+this.owned(owner).reduce((n,b)=>n+b.queue.length,0);}
 cap(owner=this.player){if(!owner)return 0;const bonus=this.bonusFor(owner);return this.owned(owner).reduce((n,b)=>n+(TOWER_SPECS[b.type]||LANDMARK_SPECS[b.type]?0:(b.type==='Castle'?2:1))+(b.type==='MageTower'?bonus[38]||0:0),0)+this.slots.filter(s=>s.type==='farm'&&this.territoryOwned(this.building(s.parent),owner)).length;}
 landmarkBonuses(owner=this.player){
  let damageMult=1,siegeMult=1,goldRate=0,manaRate=0,fieldRegen=0;
  if(!owner||owner==='Gray')return {damageMult,siegeMult,goldRate,manaRate,fieldRegen};
  for(const b of this.buildings){
   if(b.ruined||b.owner!==owner)continue;
   const lm=LANDMARK_SPECS[b.type];if(!lm)continue;
   if(lm.damageMult)damageMult=Math.min(1.24,damageMult+(lm.damageMult-1));
   if(lm.siegeMult)siegeMult=Math.min(1.30,siegeMult+(lm.siegeMult-1));
   if(lm.goldRate)goldRate+=lm.goldRate;
   if(lm.manaRate)manaRate+=lm.manaRate;
   if(lm.fieldRegen)fieldRegen=Math.min(0.04,fieldRegen+lm.fieldRegen);
  }
  return {damageMult,siegeMult,goldRate,manaRate,fieldRegen};
 }
 terrainAt(p){
  if(!p)return null;
  const bp=this.data?.sandboxBlueprint;
  if(bp?.plateaus?.length){for(const pl of bp.plateaus){if(Math.abs(p.x-pl.cx)<=pl.rx*1.25&&Math.abs(p.y-pl.cy)<=pl.ry*1.25&&pointInPoly(p.x,p.y,pl.points))return 'highland';}}
  if(bp?.forests?.length){for(const f of bp.forests){const dx=p.x-f.x,dy=p.y-f.y;if(dx*dx+dy*dy<=f.r*f.r)return 'forest';}}
  if(this.data?.bridges?.length){
   for(const span of this.data.bridges){
    for(let i=0;i<span.length;i++){const dx=p.x-span[i].x,dy=p.y-span[i].y;if(dx*dx+dy*dy<=520)return 'bridge';}
   }
  }
  return null;
 }
 effectiveRange(u){let r=u.stats.contactRange;if(u.stats.range>35&&u.terrain==='highland')r*=1.16;return r;}
 rates(owner=this.player){if(!owner||owner==='Gray')return{gold:0,mana:0};const bonus=this.bonusFor(owner),bases=this.owned(owner).filter(b=>!TOWER_SPECS[b.type]&&!LANDMARK_SPECS[b.type]),tower=bases.filter(b=>b.type==='MageTower').length*(bonus[38]||0),lm=this.landmarkBonuses(owner),showdownMult=this.activeEvent?.id==='showdown'?1.5:1;return{gold:(Math.max(bases.length?1:0,bases.filter(b=>b.type==='Castle').length)+tower+bases.reduce((v,b)=>v+(b.conquered?1:0),0)+this.slots.filter(s=>s.type==='mine'&&this.territoryOwned(this.building(s.parent),owner)).length*1.8+lm.goldRate)*showdownMult,mana:bases.length*.65+tower+this.slots.filter(s=>s.type==='obelisk'&&this.territoryOwned(this.building(s.parent),owner)).length*.9+lm.manaRate};}
 building(id){if(id==null)return;return this.buildings.find(b=>b.id===id);}unit(id){if(id==null)return;let cache=this.unitIndex;if(!cache||cache.units!==this.units||cache.count!==this.units.length)cache=this.unitIndex={units:this.units,count:this.units.length,byId:new Map(this.units.map(u=>[u.id,u]))};return cache.byId.get(id);}
 // One broad-phase index per simulation step, with movement padding so a
 // squad updated earlier in the same step remains discoverable.
 nearUnits(point,radius){
  const size=64,padding=48;let cache=this.neighborIndex;
  if(!cache||cache.time!==this.time||cache.units!==this.units||cache.count!==this.units.length){
   const cells=new Map();for(const u of this.units){const key=Math.floor(u.x/size)+':'+Math.floor(u.y*2/size);let cell=cells.get(key);if(!cell)cells.set(key,cell=[]);cell.push(u);}
   cache=this.neighborIndex={time:this.time,units:this.units,count:this.units.length,cells};
  }
  const r=radius+padding,out=[];for(let y=Math.floor((point.y*2-r)/size);y<=Math.floor((point.y*2+r)/size);y++)for(let x=Math.floor((point.x-r)/size);x<=Math.floor((point.x+r)/size);x++){const cell=cache.cells.get(x+':'+y);if(cell)out.push(...cell);}return out;
 }
 siteVisible(s){return !!this.building(s.parent);}
 buildFor(owner,id,type){const s=this.slots.find(s=>s.id===id),b=s&&this.building(s.parent),spec=BUILD[type];if(this.result||!s||!this.territoryOwned(b,owner)||!spec)return '请选择己方领地的空建筑位';if(s.type)return '此处已有建筑';const cost=Math.round(spec.cost*(1+(this.bonusFor(owner)[31]||0)/100));if(this.factions[owner].gold<cost)return '金币不足';this.factions[owner].gold-=cost;s.type=type;s.paidCost=cost;s.visualSince=this.time;const snd=type==='farm'?'sndBuildFarm':type==='obelisk'?'sndBuildObelisk':owner==='Purple'?'sndBuildGraveyard':'sndBuildMine';this.effects.push({type:'sound',sound:snd,x:s.x,y:s.y,t:.2,max:.2});this.emit(COLOR_NAMES[owner]+'建成'+spec.name);return null;}
 upgradeFor(owner,id){const b=this.building(id);if(this.result||!b||b.owner!==owner)return '请选择己方城池';if(b.ruined)return '先占领废墟';if(b.level>=3)return '已达到最高等级';if(this.factions[owner].gold<150*b.level)return '金币不足';this.factions[owner].gold-=150*b.level;const gained=b.maxHp/(1+(b.level-1)*.5)*.5;b.level++;b.maxHp+=gained;b.hp=Math.min(b.maxHp,b.hp+gained);this.effects.push({type:'sound',sound:'sndSquadLevelUp',x:b.x,y:b.y,t:.2,max:.2});return null;}
 ultimateRate(owner=this.player){if(!owner||owner==='Gray')return 0;const towers=this.owned(owner).filter(b=>b.type==='MageTower').length;return towers<=0?0:1+Math.min(2,towers-1)*0.35;}
 spellState(type,owner=this.player){const spec=this.spellSpec(type,owner),f=this.factions[owner],ultimate=type==='ultimate',chargeRate=ultimate?this.ultimateRate(owner):0,requiresTower=ultimate&&chargeRate<=0,duration=ultimate?120*(1+(this.bonusFor(owner)[12]||0)/100):0,rawRem=requiresTower?0:ultimate?Math.max(0,duration-(owner===this.player?this.ultimateCharge:f?.ultimateCharge||0)):0,remaining=chargeRate>0?rawRem/chargeRate:0,affordable=!!f&&(ultimate||f.mana>=spec.cost);return{spec,locked:spec.locked||false,requiresTower,duration,remaining,chargeRate,affordable,resourceCooldown:false,ready:!this.result&&!spec.locked&&!requiresTower&&affordable&&rawRem<=0};}
 cooldowns(owner=this.player){if(!owner)return this.spellCd;if(owner===this.player)return this.spellCd;const f=this.factions[owner];if(!f)return this.spellCd;return f.spellCd||(f.spellCd={fire:0,heal:0,summon:0});}
 buildRoadGrid(){const roads=this.data.roads;if(!roads)return;const columns=Math.ceil(this.width/10),rows=Math.ceil(this.height/10),cells=Array.from({length:rows},()=>Array(columns).fill('0'));for(const [i,j] of roads.edges){const a=roads.points[i],b=roads.points[j],steps=Math.ceil(dist(a,b)/3);for(let k=0;k<=steps;k++){const x=Math.floor((a.x+(b.x-a.x)*k/steps)/10),y=Math.floor((a.y+(b.y-a.y)*k/steps)/10);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(y+dy>=0&&y+dy<rows&&x+dx>=0&&x+dx<columns)cells[y+dy][x+dx]='1';}}}this.roadGrid=cells.map(r=>r.join(''));}
 walkable(x,y){return x>=0&&x<Math.ceil(this.width/10)&&y>=0&&y<Math.ceil(this.height/10)&&(this.roadGrid||this.data.grid)[y][x]==='1';}
 nearest(p){if(this.data.roads?.edges.length)return this.projectRoad(p);let x=Math.max(0,Math.min(Math.ceil(this.width/10)-1,Math.floor(p.x/10))),y=Math.max(0,Math.min(Math.ceil(this.height/10)-1,Math.floor(p.y/10)));if(this.walkable(x,y))return{x:x*10+5,y:y*10+5};for(let r=1;r<80;r++)for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){if(Math.abs(dx)!==r&&Math.abs(dy)!==r)continue;if(this.walkable(x+dx,y+dy))return{x:(x+dx)*10+5,y:(y+dy)*10+5};}return{x:400,y:300};}
 projectRoad(p){const roads=this.data.roads;if(roads.paths)return CurvedRoads.project(roads,p);let best=null;for(const [a,b] of roads.edges){const first=roads.points[a],last=roads.points[b],dx=last.x-first.x,dy=last.y-first.y,len=dx*dx+dy*dy,k=len?Math.max(0,Math.min(1,((p.x-first.x)*dx+(p.y-first.y)*dy)/len)):0,point={x:first.x+k*dx,y:first.y+k*dy,a,b,k};if(!best||dist(p,point)<dist(p,best))best=point;}return best||{x:p.x,y:p.y};}
 path(from,to){if(this.data.roads?.edges.length)return this.roadPath(from,to);return this.findPath(from,to);}
 roadPath(from,to){
 const roads=this.data.roads;if(!roads?.edges.length)return this.findPath(from,to);if(roads.paths)return CurvedRoads.path(this,from,to);const start=this.projectRoad(from),end=this.projectRoad(to),points=roads.points;
 if(start.a===end.a&&start.b===end.b)return [{x:start.x,y:start.y},{x:end.x,y:end.y}].filter((p,i)=>i||worldDist(from,p)>.01);
 const links=this.roadLinks||(this.roadLinks=points.map((_,i)=>roads.edges.flatMap(([a,b])=>a===i?[b]:b===i?[a]:[])));this.roadRoutes??=new Map();let best=null;
 for(const origin of [start.a,start.b]){let table=this.roadRoutes.get(origin);if(!table){const cost=points.map(()=>Infinity),prev=points.map(()=>-1),open=new Set([origin]);cost[origin]=0;while(open.size){let v=-1;for(const i of open)if(v<0||cost[i]<cost[v])v=i;open.delete(v);for(const n of links[v]){const next=cost[v]+worldDist(points[v],points[n]);if(next<cost[n]){cost[n]=next;prev[n]=v;open.add(n);}}}table={cost,prev};this.roadRoutes.set(origin,table);}for(const destination of [end.a,end.b]){const length=worldDist(start,points[origin])+table.cost[destination]+worldDist(points[destination],end);if(!best||length<best.length)best={origin,destination,length,table};}}
 if(!best||!Number.isFinite(best.length))return[];let route=[];for(let i=best.destination;i!==-1;i=best.table.prev[i]){route.unshift({x:points[i].x,y:points[i].y});if(i===best.origin)break;}route=[{x:start.x,y:start.y},...route,{x:end.x,y:end.y}];return route.filter((p,i)=>i===0?worldDist(from,p)>.01:worldDist(route[i-1],p)>.01);
 }

 chest(id){return this.chests.find(c=>c.id===id&&!c.collected);}
 spawnOgre(p){const record=Progress.UNITS.find(r=>r.name==='Ogre'),stats={...UnitRules.stats(record,'magic'),...OGRE_BALANCE,hpPerMember:OGRE_BALANCE.hp,damage:(OGRE_BALANCE.damageMin+OGRE_BALANCE.damageMax)/2};const u={id:this.nextId++,owner:'Gray',neutral:true,type:'magic',rank:1,tech:1,record,stats,unitName:record.name,bonus:{},xp:0,x:p.x,y:p.y,home:{x:p.x,y:p.y},hp:stats.hp,maxHp:stats.hp,order:null,path:[],attackCd:0,repath:0,facing:'Down',state:'idle',anim:0,garrisonId:null};this.units.push(u);return u;}
 creditDamage(attacker,target,damage){if(attacker.neutral||damage<=0)return;attacker.damageDealt=(attacker.damageDealt||0)+damage;target.damageContributors??={};target.damageContributors[attacker.id]=(target.damageContributors[attacker.id]||0)+damage;}
 awardDefeatedXP(target){if(target.neutral)return;const killerUnit=target.lastAttackerId?this.unit(target.lastAttackerId):null;if(killerUnit&&killerUnit.hp>0&&killerUnit.owner!==target.owner){killerUnit.kills=(killerUnit.kills||0)+1;this.addXP(killerUnit,14*(1+(killerUnit.bonus?.[37]||0)/100));const kImm=killerUnit.stats?.abilities?.Undead||killerUnit.stats?.abilities?.Mechanism;if(!kImm){killerUnit.moraleValue=Math.min(1000,(killerUnit.moraleValue??killerUnit.moraleBase??500)+155);for(const ally of this.nearUnits(killerUnit,125)){if(ally===killerUnit||ally.hp<=0||ally.garrisonId||!this.areAllies(killerUnit.owner,ally.owner)||worldDist(killerUnit,ally)>125)continue;if(ally.stats?.abilities?.Undead||ally.stats?.abilities?.Mechanism)continue;ally.moraleValue=Math.min(1000,(ally.moraleValue??ally.moraleBase??500)+65);}}}
  // Authentic Battlefield Psychology: nearby living allies witnessing a squad wipe suffer morale shock
  for(const ally of this.nearUnits(target,125)){if(ally===target||ally.hp<=0||ally.garrisonId||!this.areAllies(target.owner,ally.owner)||worldDist(target,ally)>125)continue;const aAb=ally.stats?.abilities||{};if(aAb.Undead||aAb.Mechanism||aAb.Discipline||ally.protected>0||ally.heroic>0)continue;ally.moraleValue=Math.max(0,(ally.moraleValue??ally.moraleBase??500)-50);}
  const contributions=Object.entries(target.damageContributors||{}),total=contributions.reduce((n,[,v])=>n+v,0);if(!total)return;for(const [id,damage] of contributions){const u=this.unit(Number(id));if(u&&u.hp>0&&u.owner!==target.owner)this.addXP(u,52*damage/total*(1+(u.bonus?.[37]||0)/100));}}
 addXP(u,amount){if(u.neutral||!amount)return;const maxXP=UnitRules.experience(4);u.xp=Math.min(maxXP,(u.xp||0)+amount);const rank=UnitRules.rankForXP(u.xp,u.kills||0);if(rank<=u.rank)return;const ratio=u.hp/Math.max(1,u.maxHp);u.rank=rank;u.stats=UnitRules.stats(u.record,u.type,rank,u.bonus||{});u.maxHp=u.stats.hp;u.hp=Math.min(u.maxHp,ratio*u.maxHp+(rank>=4?u.maxHp*0.25:0));u.levelGlow=rank>=4?2.6:1.6;if(rank>=4){u.aceTitle=UnitRules.ACE_TITLES[u.owner]||'王牌精锐';u.acePerk=UnitRules.ACE_PERKS[u.type]||null;u.aceChargeCd=0;this.effects.push({type:'promotion_pillar',x:u.x,y:u.y,owner:u.owner,t:1.4,max:1.4});this.emit(`【${COLOR_NAMES[u.owner]}】${UnitArt.label(u.record)} 晋升 Lv.4「${u.aceTitle}」(${u.acePerk?.name||'王牌'})！`);}this.effects.push({type:'sound',sound:'sndSquadLevelUp',x:u.x,y:u.y,t:.2,max:.2});}
 canEnter(b,owner){if(!b)return false;return b.ruined?!b.captureOwner||b.captureOwner===owner:b.owner===owner;}
 claim(b,owner){if(!b.ruined||b.captureOwner)return;b.owner=owner;b.captureOwner=owner;b.visualSince=this.time;b.hp=1;b.captureProgress=b.hp/b.maxHp*4;this.emit(COLOR_NAMES[owner]+'开始修复据点');}
 findPath(from,to){const columns=Math.ceil(this.width/10),rows=Math.ceil(this.height/10),a=this.nearest(from),b=this.nearest(to),start=Math.floor(a.y/10)*columns+Math.floor(a.x/10),end=Math.floor(b.y/10)*columns+Math.floor(b.x/10);if(start===end)return[b];const parents=new Int32Array(columns*rows).fill(-1),q=[start];parents[start]=start;let head=0;while(head<q.length&&parents[end]===-1){const v=q[head++],x=v%columns,y=Math.floor(v/columns);for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[-1,1],[1,-1]]){const nx=x+dx,ny=y+dy,n=ny*columns+nx;if(!this.walkable(nx,ny)||parents[n]!==-1)continue;if(dx&&dy&&(!this.walkable(x+dx,y)||!this.walkable(x,y+dy)))continue;parents[n]=v;q.push(n);}}if(parents[end]===-1)return[];let chain=[],v=end;while(v!==start){chain.push({x:v%columns*10+5,y:Math.floor(v/columns)*10+5});v=parents[v];}chain.reverse();return chain.filter((p,i)=>i===chain.length-1||i===0||(p.x-chain[i-1].x)!==(chain[i+1].x-p.x)||(p.y-chain[i-1].y)!==(chain[i+1].y-p.y));}
 spawn(b,type){if(!b)return;const t=TYPES[type],bonus=this.bonusFor(b.owner),tech=1+(bonus[{infantry:0,cavalry:1,archers:2,siege:3,magic:4}[type]]||0),record=Progress.unit(b.owner,t.sprite,tech);let p=this.nearest({x:b.x,y:b.y+45});for(const dx of [0,-30,30,-55,55]){const candidate=this.nearest({x:b.x+dx,y:b.y+45});if(!this.units.some(v=>dist(v,candidate)<26)){p=candidate;break;}}const rank=Math.min(this.humanOwners.includes(b.owner)?3:this.settings.rankCap,b.level||1),stats=UnitRules.stats(record,type,rank,bonus);const u={id:this.nextId++,owner:b.owner,type,rank,tech:record.techLevel,unitName:record.name,record,stats,bonus,xp:UnitRules.experience(rank),kills:0,damageDealt:0,aceTitle:null,acePerk:null,aceAura:0,divineAura:0,dreadAura:0,aceChargeCd:0,chargeCooldown:0,charging:false,dashCd:0,dashEvadeUntil:0,ambushReady:false,terrain:null,terrainClock:0,chargeReady:true,damageScale:1,x:p.x,y:p.y,hp:stats.hp,maxHp:stats.hp,order:null,path:[],attackCd:0,repath:0,facing:'Down',state:'idle',anim:0,garrisonId:b.id||null};if(u.garrisonId){u.x=b.x;u.y=b.y;u.state='garrison';}this.units.push(u);return u;}
 recruit(id,type){const b=this.building(id);if(this.result||!b||!TYPES[type]||b.owner!==this.player)return '请选择己方城池';return this.queue(b,type);}
 armyCostMultiplier(owner=this.player){const p=this.pop(owner);return p<=3?1:Math.min(2.25,1+(p-3)*0.14);}
 recruitCost(type,owner=this.player){const bonus=this.bonusFor(owner),record=Progress.unit(owner,TYPES[type].sprite,1+(bonus[{infantry:0,cavalry:1,archers:2,siege:3,magic:4}[type]]||0)),discount=UnitRules.abilities(record.abilities).Undead?bonus[28]||0:0;const base=record.cost*(1+discount/100)*this.armyCostMultiplier(owner);return Math.max(50,Math.round(base/5)*5);}
 factionTechLevel(owner){
  const cfgTech=this.factionConfigs?.[owner]?.techLevel;
  if(cfgTech!=null)return Number(cfgTech);
  const b=this.bonusFor(owner);
  if(b[0]>=2||b[1]>=2||b[2]>=2||b[51])return 3;
  if(b[0]>=1||b[1]>=1||b[2]>=1||b[3]>=1||b[4]>=1)return 2;
  return 1;
 }
 allowedUnits(b){
  if(TOWER_SPECS[b.type]||LANDMARK_SPECS[b.type])return [];
  const t3=this.factionTechLevel(b.owner)>=3;
  if(b.type==='MageTower')return t3?['magic','specialist','vanguard']:['magic'];
  if(b.visualType==='Warcamp')return t3?['infantry','cavalry','vanguard','specialist']:['infantry','cavalry'];
  if(b.type==='Town')return t3?['infantry','archers','magic','vanguard']:['infantry','archers','magic'];
  return t3?['infantry','archers','cavalry','siege','magic','vanguard','specialist']:['infantry','archers','cavalry','siege','magic'];
 }
 recordHostility(attacker,victim,weight=1){if(!attacker||!victim||attacker===victim||attacker==='Gray'||victim==='Gray'||this.areAllies(attacker,victim))return;this.hostilityLog??={};const key=`${victim}:${attacker}`;const prev=this.hostilityLog[key];this.hostilityLog[key]={at:this.time,weight:(prev&&this.time-prev.at<30?prev.weight:0)+weight};}
 queue(b,type){if(!this.allowedUnits(b).includes(type))return '此建筑不能招募该兵种';const t=TYPES[type],price=this.recruitCost(type,b.owner),f=this.factions[b.owner];if(b.ruined)return '废墟必须先占领';if(this.pop(b.owner)>=this.cap(b.owner))return '补给上限不足';if(f.gold<price)return '金币不足';f.gold-=price;const spawned=this.spawn(b,type);this.emit(`${COLOR_NAMES[b.owner]}招募${spawned?UnitArt.label(spawned.record):t.name}`);return null;}
 build(id,type){return this.buildFor(this.player,id,type);}
 demolishFor(owner,id){const s=this.slots.find(s=>s.id===id),home=s&&this.building(s.parent);if(this.result||!s?.type||!this.territoryOwned(home,owner))return '只能拆除己方附属建筑';const name=BUILD[s.type].name,refund=Math.floor((s.paidCost??Math.round(BUILD[s.type].cost*(1+(this.bonusFor(owner)[31]||0)/100)))/2);s.type=null;s.paidCost=0;s.visualSince=this.time;this.factions[owner].gold+=refund;this.magicEffect('BuildingRizeEffectClass',s,34/30);this.effects.push({type:'sound',sound:'sndDestructionBuilding',x:s.x,y:s.y,t:.2,max:.2});this.emit(`${name}已拆除，返还 ${refund} 金币`);return null;}
 demolish(id){return this.demolishFor(this.player,id);}
 upgrade(id){return this.upgradeFor(this.player,id);}
 deploy(u){if(!u.garrisonId)return;const home=this.building(u.garrisonId);u.garrisonId=null;const p=this.nearest(home||u);u.x=p.x;u.y=p.y;u.state='move';}
 issue(u,p,targetId=null,options={}){u.rangedPosition=null;if(options.manual)u.commandVersion=(u.commandVersion||0)+1;const target=this.unit(targetId)||this.building(targetId)||this.chest(targetId),isBuilding=target&&'queue' in target,enter=!!(isBuilding&&this.canEnter(target,u.owner)),priorFoe=this.unit(u.combatTarget),manualMarch=!!(options.manual&&(enter||!target||this.areAllies(target.owner,u.owner)||'collected' in target)),withdraw=!!(options.manual&&(options.forceMove??enter)&&priorFoe&&(p.x-u.x)*(priorFoe.x-u.x)+4*(p.y-u.y)*(priorFoe.y-u.y)<0);if(u.garrisonId&&enter&&u.garrisonId===targetId){u.order=null;u.pendingAttack=null;u.combatTarget=null;u.attackTarget=null;if(options.manual)u.stayUntil=this.time+3;return;}this.deploy(u);u.pendingAttack=null;u.attackTarget=null;u.engagementCache={};if(options.manual){u.defendHome=null;u.pursuit=null;u.pursuitBlocked=null;}u.stance=null;u.order={commandVersion:u.commandVersion||0,forceMove:options.forceMove??enter,avoidCombat:options.avoidCombat??withdraw,manual:!!options.manual,manualMarch,x:p.x,y:p.y,target:target&&(this.isHostile(target.owner,u.owner)||isBuilding)?targetId:null,enter,collect:!!target&&'collected' in target,capture:!!target?.ruined};u.path=this.path(u,p);u.pathTarget=target?.id||null;u.repath=0;u.combatTarget=null;u.chargeReady=true;}
 defend(b,attacker){if((b.ruined&&!b.captureOwner)||!attacker||attacker.hp<=0||attacker.neutral)return;const crew=this.units.filter(u=>u.hp>0&&u.garrisonId===b.id&&u.owner===b.owner);for(const u of crew){this.issue(u,attacker,attacker.id);u.defendHome=b.id;u.defendUntil=this.time+5;u.stayUntil=0;}}
 isHomeThreat(u,b,anticipate=false){if(u.hp<=0||u.neutral||u.garrisonId||!this.isHostile(u.owner,b.owner))return false;const direct=u.order?.target===b.id||u.pendingAttack?.target===b.id||u.attackTarget===b.id,defender=this.unit(u.combatTarget||u.attackTarget),contact=defender?.owner===b.owner&&defender.defendHome===b.id&&worldDist(u,b)<190&&!OrderRuntime.mutualWithdrawal(this,u,defender);return direct&&worldDist(u,b)<=(anticipate?Math.max(260,u.stats.contactRange+80):u.stats.contactRange+80)||contact||worldDist(u,this.nearest(b))<125&&!OrderRuntime.withdrawing(this,u,b);}
 defendingThreat(b){return this.units.filter(u=>this.isHomeThreat(u,b)).sort((a,c)=>Number(c.order?.target===b.id)-Number(a.order?.target===b.id)||worldDist(a,b)-worldDist(c,b))[0]||null;}


 stopFor(owner,ids){for(const id of ids){const u=this.unit(id);if(!u||u.owner!==owner)continue;u.commandVersion=(u.commandVersion||0)+1;u.order=null;u.path=[];u.pathTarget=null;u.combatTarget=null;u.pendingAttack=null;u.attackTarget=null;u.defendHome=null;u.pursuit=null;u.stance='hold';}}
 command(ids,p,targetId=null){return this.commandFor(this.player,ids,p,targetId);}
 commandFor(owner,ids,p,targetId=null){for(const id of ids){const u=this.unit(id);if(!u||u.owner!==owner||u.hp<=0)continue;u.defendHome=null;u.orderRetryAt=0;this.issue(u,p,targetId,{forceMove:!targetId||!!this.chest(targetId)||this.unit(targetId)?.owner===u.owner||this.canEnter(this.building(targetId)||{},u.owner),manual:true});}}

 spellSpec(type,owner=this.player){
  const bonus=this.bonusFor(owner);
  if(type==='ultimate')return {...ULTIMATES[owner],cost:0,row:OriginalSpells[{Green:0,Red:4,Blue:8,Purple:12}[owner]+3]};
  if(type==='tactic1'||type==='tactic2'){
   const idx=type==='tactic1'?3:4,spec=SPELLS[owner]?.[idx];
   if(!spec)return null;
   return {...spec,row:{id:100+idx,radius:spec.radius||120,time:spec.duration||8,power:20,type:1},cost:Math.round(spec.cost*(1+(bonus[35]||0)/100)),locked:false};
  }
  const index=(owner==='Purple'?{fire:0,heal:2,summon:1}:{fire:0,heal:1,summon:2})[type],spec=SPELLS[owner]?.[index];if(!spec)return null;const flag={Green:[9,5,14],Red:[20,25,17],Blue:[29,34,36],Purple:[46,48,44]}[owner][index];return {...spec,row:OriginalSpells[{Green:0,Red:4,Blue:8,Purple:12}[owner]+index],cost:Math.round(spec.cost*(1+(bonus[35]||0)/100)),locked:flag!=null&&!bonus[flag]};
 }
 magicEffect(fx,p,duration,options={}){const frames=AnimationTiming[fx]||45,seconds=duration??Math.max(1/30,(frames-2)/30);this.effects.push({type:'magic',fx,x:p.x,y:p.y,t:seconds+(options.delay||0),max:seconds,...options});}
 cast(type,p,owner=this.player){return SpellRuntime.cast(this,type,p,owner);}
 castUltimate(p,owner=this.player){return SpellRuntime.ultimate(this,p,owner);}
 ai(){EnemyAI.run(this);}
 chargeFromDeaths(){for(const [owner,f] of Object.entries(this.factions)){const deaths=this.units.filter(u=>u.hp<=0&&u.owner===owner).length;if(owner===this.player)this.lost+=deaths;if(!deaths||!this.owned(owner).some(b=>b.type==='MageTower'))continue;const duration=owner===this.player?this.ultimateDuration:120*(1+(this.bonusFor(owner)[12]||0)/100),gain=deaths*(this.bonusFor(owner)[26]||0)/100*duration;if(owner===this.player)this.ultimateCharge=Math.min(duration,this.ultimateCharge+gain);else f.ultimateCharge=Math.min(duration,(f.ultimateCharge||0)+gain);}}
 fireTowerAt(owner,origin,spec,level=1){
  if(spec.mode==='heal'){
   const wounded=this.nearUnits(origin,spec.range).filter(u=>u.hp>0&&!u.garrisonId&&this.areAllies(owner,u.owner)&&worldDist(origin,u)<=spec.range&&(u.hp<u.maxHp||u.poison>0||u.chilled>0));
   if(!wounded.length)return false;
   const sancMult=this.activeEvent?.id==='sanctuary'?1.35:1;
   const amt=Math.round((spec.heal||18)*(1+(level-1)*0.22)*sancMult);
   for(const u of wounded){
    const beforeM=UnitRules.memberCount(u);
    u.hp=Math.min(u.maxHp,u.hp+amt);
    if(UnitRules.memberCount(u)>beforeM)this.effects.push({type:'resurrect',owner,x:u.x,y:u.y,t:.75,max:.75});
    u.poison=0;u.chilled=Math.max(0,(u.chilled||0)-1.5);
   }
   this.effects.push({type:'tower_aura',color:spec.color,x:origin.x,y:origin.y,r:spec.range*0.72,t:.55,max:.55});
   return true;
  }
  if(spec.mode==='buff'){
   const allies=this.nearUnits(origin,spec.range).filter(u=>u.hp>0&&!u.garrisonId&&this.areAllies(owner,u.owner)&&worldDist(origin,u)<=spec.range);
   if(!allies.length)return false;
   for(const u of allies){
    u.drumBuff=Math.max(u.drumBuff||0,2.8);
    if(u.moraleValue!=null&&u.moraleValue<900)u.moraleValue=Math.min(950,u.moraleValue+35);
   }
   this.effects.push({type:'tower_aura',color:spec.color,x:origin.x,y:origin.y,r:spec.range*0.78,t:.55,max:.55});
   return true;
  }
  if(spec.mode==='chain'){
   const first=this.nearUnits(origin,spec.range).filter(u=>u.hp>0&&!u.garrisonId&&!u.neutral&&this.isHostile(owner,u.owner)&&worldDist(origin,u)<=spec.range).sort((a,c)=>worldDist(origin,a)-worldDist(origin,c))[0];
   if(!first)return false;
   const hits=[first];
   const maxChain=spec.chain||3,jumpR=spec.chainRange||95;
   while(hits.length<maxChain){
    const cur=hits[hits.length-1];
    const nxt=this.nearUnits(cur,jumpR+20).filter(v=>v.hp>0&&!v.garrisonId&&!v.neutral&&!hits.includes(v)&&this.isHostile(owner,v.owner)&&worldDist(cur,v)<=jumpR).sort((a,c)=>worldDist(cur,a)-worldDist(cur,c))[0];
    if(!nxt)break;
    hits.push(nxt);
   }
   const baseDmg=Math.round(spec.damage*(1+(level-1)*0.22));
   const pts=[{x:origin.x,y:origin.y-46}];
   hits.forEach((v,idx)=>{
    const falloff=idx===0?1:idx===1?0.82:0.68;
    const cover=v.terrain==='forest'?0.82:1;
    const mult=(v.shieldBuff>0?0.6:1)*cover;
    const dealt=Math.max(2,Math.round(baseDmg*falloff*mult));
    v.hp-=dealt;v.lastDamageOwner=owner;v.lastHitAt=this.time;
    pts.push({x:v.x,y:v.y-12});
    this.effects.push({type:'damage',x:v.x,y:v.y-42,value:dealt,ranged:true,t:.62,max:.62});
   });
   this.effects.push({type:'tower_chain',color:spec.color,points:pts,t:.30,max:.30});
   this.effects.push({type:'sound',sound:spec.sound,x:origin.x,y:origin.y,t:.2,max:.2});
   return true;
  }
  const target=this.nearUnits(origin,spec.range).filter(u=>u.hp>0&&!u.garrisonId&&!u.neutral&&this.isHostile(owner,u.owner)&&worldDist(origin,u)<=spec.range).sort((a,c)=>worldDist(origin,a)-worldDist(origin,c))[0];
  if(!target)return false;
  const dmg=Math.round(spec.damage*(1+(level-1)*0.22));
  const frostMult=this.activeEvent?.id==='frostwave'?1.45:1;
  if(spec.splash>0){
   for(const v of this.nearUnits(target,spec.splash+24)){
    if(v.hp<=0||v.garrisonId||!this.isHostile(owner,v.owner))continue;
    if(worldDist(target,v)<=spec.splash){
     const cover=v.terrain==='forest'?0.78:v.terrain==='bridge'?1.08:1;
     const mult=(v.shieldBuff>0?0.55:1)*cover;
     v.hp-=Math.max(2,Math.round(dmg*mult));v.lastDamageOwner=owner;v.lastHitAt=this.time;
     if(spec.slow>0&&!v.protected)UnitRules.applySlow(v,42,spec.slow*frostMult);
    }
   }
   if(spec.projectile==='cannon')this.magicEffect('ExplosionClass',target,.42,{fullFrames:true});
   if(spec.projectile==='frost')this.effects.push({type:'tower_frost',x:target.x,y:target.y,r:spec.splash,t:.45,max:.45});
  }else{
   const resist=(target.stats?.abilities?.ShieldWall||0)/100;
   const cover=target.terrain==='forest'?0.78:1;
   const mult=(target.shieldBuff>0?0.55:1)*cover;
   target.hp-=Math.max(2,Math.round(dmg*(1-resist)*mult));target.lastDamageOwner=owner;target.lastHitAt=this.time;
  }
  this.effects.push({type:'tower_shot',kind:spec.projectile,color:spec.color,x:origin.x,y:origin.y-36,tx:target.x,ty:target.y-12,t:.22,max:.22});
  this.effects.push({type:'damage',x:target.x,y:target.y-42,value:dmg,ranged:true,t:.62,max:.62});
  this.effects.push({type:'sound',sound:spec.sound,x:origin.x,y:origin.y,t:.2,max:.2});
  return true;
 }
 tickDynamicEvents(dt){
  if(!this.dynamicEventsEnabled||this.result)return;
  if(this.activeEvent&&this.activeEvent.duration>0){
   this.activeEvent.remaining-=dt;
   if(this.activeEvent.remaining<=0){
    const ended=this.activeEvent;
    this.activeEvent=null;
    this.emit(`战场事件结束：【${ended.name}】`);
   }
  }
  // Decisive Showdown climax after 05:00 if match is still contested
  if(!this.showdownActive&&this.time>=300){
   this.showdownActive=true;
   this.activeEvent={id:'showdown',name:'决战时刻',desc:'金币收入 +50% · 对建筑伤害 +70% · 废墟占领加速',color:'#f43f5e',remaining:9999,duration:0};
   this.emit('【动态事件】决战时刻降临！经济加速、攻城伤害大幅提升！');
   this.effects.push({type:'sound',sound:'sndUnitHeroic',x:this.width/2,y:this.height/2,t:.2,max:.2});
   return;
  }
  if(this.showdownActive||this.activeEvent||this.time<this.nextEventAt)return;
  this.nextEventAt=this.time+74+Math.random()*20;

  // Check if a hegemon bounty makes sense (>=3 teams alive and clear building lead)
  const activeColors=Object.keys(this.factions).filter(c=>c!=='Gray'&&(this.owned(c).length>0||this.units.some(u=>u.owner===c&&!u.neutral&&u.hp>0)));
  const aliveTeams=new Set(activeColors.map(c=>this.teamOf(c)));
  const ranked=activeColors.map(c=>({c,cnt:this.owned(c).length})).sort((a,b)=>b.cnt-a.cnt);
  const canBounty=aliveTeams.size>=3&&ranked.length>=2&&ranked[0].cnt>=ranked[1].cnt+2;

  const pool=['bloodmoon','frostwave','sanctuary','relic_drop'];
  if(canBounty)pool.push('bounty','bounty');
  const candidates=pool.filter(id=>id!==this.lastEventId);
  const pick=candidates[Math.floor(Math.random()*candidates.length)]||'bloodmoon';
  this.lastEventId=pick;

  if(pick==='bounty'){
   const leader=ranked[0].c;
   this.activeEvent={id:'bounty',name:'霸主悬赏令',targetOwner:leader,desc:`攻占【${COLOR_NAMES[leader]}】任一据点可获 +420G 与 +35% 大招充能`,color:'#f59e0b',remaining:46,duration:46};
   this.emit(`【动态事件】霸主悬赏令：攻陷${COLOR_NAMES[leader]}据点可获丰厚赏金！`);
  }else if(pick==='bloodmoon'){
   this.activeEvent={id:'bloodmoon',name:'血月狂潮',desc:'全图近战伤害 +20% · 攻击附带 +15% 吸血',color:'#ef4444',remaining:36,duration:36};
   this.emit('【动态事件】血月狂潮升起！全军近战杀意暴涨！');
  }else if(pick==='frostwave'){
   this.activeEvent={id:'frostwave',name:'凛冬寒潮',desc:'全图行军移速 -14% · 冰霜控制时间 +45%',color:'#38bdf8',remaining:34,duration:34};
   this.emit('【动态事件】凛冬寒潮席卷战场！行军减速，寒霜刺骨！');
  }else if(pick==='sanctuary'){
   this.activeEvent={id:'sanctuary',name:'圣光赐福',desc:'据点修复 ×1.6 · 治疗效果 +35% · 士气加速恢复',color:'#4ade80',remaining:34,duration:34};
   this.emit('【动态事件】圣光赐福降临！全图修复与治疗大幅增强！');
  }else if(pick==='relic_drop'){
   const center={x:this.width/2,y:this.height/2};
   const pts=(this.data?.roads?.points||[]).slice().sort((a,b)=>dist(a,center)-dist(b,center));
   const spot=pts[Math.min(pts.length-1,Math.floor(Math.random()*Math.min(5,pts.length)))]||this.nearest(center);
   if(spot){
    this.chests.push({id:this.nextId++,x:spot.x,y:spot.y,collected:false,gold:750,relic:true});
    this.spawnOgre({x:spot.x+16,y:spot.y+8});
    this.effects.push({type:'promotion_pillar',x:spot.x,y:spot.y,owner:'Green',t:1.8,max:1.8});
   }
   this.activeEvent={id:'relic_drop',name:'秘境圣匣降临',desc:'高额 750G 圣匣与守卫巨兽已降临中央要道！',color:'#facc15',remaining:24,duration:24};
   this.emit('【动态事件】秘境圣匣（750G）降临战场中央！');
  }
  this.effects.push({type:'sound',sound:'sndUnitHeroic',x:this.width/2,y:this.height/2,t:.2,max:.2});
 }
 tickTowers(dt){
  const overcharged=(owner,p)=>(this.customZones||[]).some(z=>z.kind==='overcharge'&&this.areAllies(z.owner,owner)&&worldDist(z,p)<=z.radius);
  for(const b of this.buildings){
   const spec=TOWER_SPECS[b.type];if(!spec||b.ruined||b.owner==='Gray')continue;
   const rate=overcharged(b.owner,b)?1.32:1;
   b.fireCd=(b.fireCd||0)-dt*rate;
   if(b.fireCd<=0){if(this.fireTowerAt(b.owner,b,spec,b.level))b.fireCd=spec.interval;else b.fireCd=0.25;}
  }
  for(const s of this.slots){
   const kind=s.type&&SLOT_TOWER_KIND[s.type];if(!kind)continue;
   const home=this.building(s.parent);if(!home||home.ruined||home.owner==='Gray')continue;
   const rate=overcharged(home.owner,s)?1.32:1;
   s.fireCd=(s.fireCd||0)-dt*rate;
   if(s.fireCd<=0){if(this.fireTowerAt(home.owner,s,TOWER_SPECS[kind],home.level))s.fireCd=TOWER_SPECS[kind].interval;else s.fireCd=0.25;}
  }
 }
 update(dt){if(this.result)return;this.time+=dt;const pUltRate=this.player?this.ultimateRate(this.player):0;if(pUltRate>0)this.ultimateCharge=Math.min(this.ultimateDuration,this.ultimateCharge+dt*pUltRate);else this.ultimateCharge=0;for(const k of Object.keys(this.spellCd))this.spellCd[k]=Math.max(0,this.spellCd[k]-dt);for(const [owner,f] of Object.entries(this.factions)){if(owner==='Gray')continue;if(owner!==this.player){const duration=120*(1+(this.bonusFor(owner)[12]||0)/100),uRate=this.ultimateRate(owner);f.ultimateCharge=uRate>0?Math.min(duration,(f.ultimateCharge||0)+dt*uRate):0;for(const k of Object.keys(this.cooldowns(owner)))f.spellCd[k]=Math.max(0,f.spellCd[k]-dt);}let r=this.rates(owner);f.gold+=r.gold*dt;f.mana=Math.min(500,f.mana+r.mana*dt);}
  for(const b of this.buildings){if(b.ruined&&!b.captureOwner)continue;if(!TOWER_SPECS[b.type])b.fireCd-=dt;const threat=this.defendingThreat(b);if(threat)this.defend(b,threat);}
  this.tickTowers(dt);
  this.tickDynamicEvents(dt);
  // Lv.4 Ace Aura, Authentic DivinePresence Allied Morale Aura, Intimidiation Dread Aura, Stronghold Inspiration & SacredSpring Regen (0.35s cadence, O(N) fast!)
  this.aceAuraClock-=dt;
  if(this.aceAuraClock<=0){
   this.aceAuraClock=0.35;
   const regenByOwner={};
   for(const c of Object.keys(this.factions))if(c!=='Gray')regenByOwner[c]=this.landmarkBonuses(c).fieldRegen;
   const sancBonus=this.activeEvent?.id==='sanctuary'?1.35:1;
   const intactStrongholds=this.buildings.filter(b=>!b.ruined&&b.owner!=='Gray'&&(b.type==='Castle'||b.type==='Town'));
   for(const u of this.units){
    if(u.hp<=0||u.garrisonId||u.neutral)continue;
    const ab=u.stats?.abilities||{};
    if(u.rank>=4){
     for(const ally of this.nearUnits(u,95)){
      if(ally.hp<=0||ally.garrisonId||!this.areAllies(u.owner,ally.owner)||worldDist(u,ally)>95)continue;
      ally.aceAura=0.65;
      if(ally.moraleValue!=null&&ally.moraleValue<900)ally.moraleValue=Math.min(920,ally.moraleValue+5);
     }
    }
    // Authentic Takeover DivinePresence (Monks / Zealots / TemplarGuard): radiates allied morale boost & dispels fear!
    if(ab.DivinePresence){
     const auraGain=(Number(ab.DivinePresence)||10)*2.0*0.35;
     for(const ally of this.nearUnits(u,135)){
      if(ally.hp<=0||ally.garrisonId||!this.areAllies(u.owner,ally.owner)||worldDist(u,ally)>135)continue;
      const aAb=ally.stats?.abilities||{};
      if(aAb.Undead||aAb.Mechanism)continue;
      ally.divineAura=0.65;
      if(ally.weakened>0)ally.weakened=Math.max(0,ally.weakened-0.35*0.8);
      else if(ally.moraleMode==='normal')ally.moraleValue=Math.min(980,(ally.moraleValue??ally.moraleBase??500)+auraGain);
     }
    }
    // Authentic Takeover Intimidiation Dread Aura (Raiders / Ancient Raiders / Undying Assassins / Shades / SoulReaper)
    if(ab.Intimidiation){
     const dreadDrain=(Number(ab.Intimidiation)||10)*0.55*(1+(u.bonus?.[47]||0)/100)*0.35;
     for(const foe of this.nearUnits(u,95)){
      if(foe.hp<=0||foe.garrisonId||!this.isHostile(u.owner,foe.owner)||worldDist(u,foe)>95)continue;
      const fAb=foe.stats?.abilities||{};
      if(fAb.Undead||fAb.Mechanism||fAb.Discipline||foe.protected>0||foe.heroic>0)continue;
      foe.dreadAura=0.65;
      foe.moraleValue=Math.max(0,(foe.moraleValue??foe.moraleBase??500)-dreadDrain);
      if(foe.moraleValue<=0&&foe.moraleMode==='normal'){foe.moraleMode='fear';foe.weakened=Math.max(foe.weakened||0,6.5);foe.moraleCalmClock=0;}
     }
    }
    // Authentic Friendly Stronghold Morale Inspiration
    if(!ab.Undead&&!ab.Mechanism&&u.moraleMode==='normal'){
     if(intactStrongholds.some(b=>this.areAllies(b.owner,u.owner)&&worldDist(u,b)<=135)){
      u.moraleValue=Math.min(820,(u.moraleValue??u.moraleBase??500)+10*0.35);
     }
    }
    const fRegen=regenByOwner[u.owner]||0;
    if(fRegen>0&&u.hp<u.maxHp&&this.time-(u.lastHitAt||-99)>4.5&&u.state!=='attack'){
     const beforeM=UnitRules.memberCount(u);
     u.hp=Math.min(u.maxHp,u.hp+u.maxHp*fRegen*0.35*sancBonus);
     if(UnitRules.memberCount(u)>beforeM)this.effects.push({type:'resurrect',owner:u.owner,x:u.x,y:u.y,t:.75,max:.75});
    }
   }
  }
  SpellRuntime.tick(this,dt);
  for(const u of this.units)OrderRuntime.tick(this,u,dt);
  // Multi-squad garrison repair & capture stacking (scales cleanly with stronghold tier so Lv.3 castles don't stall!)
  for(const b of this.buildings){
   const repairOwner=b.ruined?b.captureOwner:b.owner;
   if(!repairOwner||repairOwner==='Gray'){b.repairRate=0;continue;}
   const occupants=this.units.filter(u=>u.hp>0&&u.garrisonId===b.id&&u.owner===repairOwner);
   if(occupants.length&&(b.ruined||b.hp<b.maxHp)){
    const n=occupants.length;
    const evMult=this.activeEvent?.id==='sanctuary'?1.6:this.activeEvent?.id==='showdown'?(b.ruined?1.45:0.55):1;
    const basePerSquad=b.ruined?Math.max(16,b.maxHp*0.032):14;
    const rate=(n*basePerSquad+Math.max(0,n-1)*7)*evMult;
    b.repairRate=rate;
    b.hp=Math.min(b.maxHp,b.hp+rate*dt);
    if(b.ruined){
     b.captureProgress=b.hp/b.maxHp*4;
     if(b.hp>=b.maxHp)this.capture(b,b.captureOwner);
    }
   }else{
    b.repairRate=0;
    if(b.ruined&&b.captureOwner)b.captureProgress=b.hp/b.maxHp*4;
   }
  }
  for(const chest of this.chests){if(chest.collected)continue;const collector=this.units.find(u=>!u.neutral&&!u.garrisonId&&u.hp>0&&worldDist(u,this.nearest(chest))<30);if(collector){chest.collected=true;chest.collectedBy=collector.owner;const reward=chest.gold||500;this.factions[collector.owner].gold+=reward;this.effects.push({type:'treasure',x:chest.x,y:chest.y,value:reward,t:1.4,max:1.4});if(collector.order?.target===chest.id){collector.order=null;collector.path=[];}this.emit(COLOR_NAMES[collector.owner]+'取得宝箱：'+reward+' 金币');}}for(const u of this.units.filter(u=>u.hp<=0&&!u.rewarded)){u.rewarded=true;this.awardDefeatedXP(u);const killer=u.lastDamageOwner;if(!u.neutral&&!u.noBounty&&killer&&killer!==u.owner&&this.factions[killer]){this.kills[killer]=(this.kills[killer]||0)+1;const bonus=this.bonusFor(killer);this.factions[killer].gold+=bonus[41]||0;this.factions[killer].mana=Math.min(500,this.factions[killer].mana+(bonus[42]||0));}}this.chargeFromDeaths();for(const u of this.units.filter(u=>u.hp<=0)){const visualKey=UnitArt.prefix(u.record)+(u.facing||'Down')+'_Die',fallDuration=(AnimationTiming[visualKey]||30)/30,duration=Math.max(3,fallDuration);this.effects.push({type:'death',x:u.x,y:u.y,color:u.owner,unitType:u.type,unitName:u.record?.name,undead:!!u.stats?.abilities?.Undead,mechanism:!!u.stats?.abilities?.Mechanism,visualKey,fallDuration,t:duration,max:duration,sprite:TYPES[u.type].sprite+(u.tech>1?u.tech:'')});}this.units=this.units.filter(u=>u.hp>0);this.effects.forEach(e=>{if(e.id==null)e.id=this.effectSerial=(this.effectSerial||0)+1;e.t-=dt;});this.effects=this.effects.filter(e=>e.t>0);this.aiClock-=dt;if(this.aiClock<=0){this.ai();this.aiClock=0.25;}
  if(this.time-this.telemetryAt>=2){this.telemetryAt=this.time;this.sampleTelemetry();}
  if(this.sandbox||this.multiplayer){
   const colors=Object.keys(this.factions).filter(c=>c!=='Gray');
   const alive=c=>this.buildings.some(n=>n.owner===c&&(!n.ruined||n.captureOwner===c))||this.units.some(u=>u.owner===c&&!u.neutral&&u.hp>0);
   const survivors=colors.filter(alive);
   this.eliminated=colors.filter(c=>!alive(c));
   const survivingTeams=new Set(survivors.map(c=>this.teamOf(c)));
   const ownedTeams=new Set(this.buildings.filter(n=>n.owner!=='Gray'&&(!n.ruined||n.captureOwner)).map(n=>this.teamOf(n.captureOwner||n.owner)));
   if(survivors.length>0&&survivingTeams.size===1){
    this.winnerTeam=[...survivingTeams][0];this.winners=survivors;this.winner=survivors[0];
    this.result='finished';this.endReason='winner';
    this.emit('战争终结！胜利阵营：'+survivors.map(c=>COLOR_NAMES[c]).join(' & '));
   }else if(!survivors.length){
    this.result='finished';this.endReason='draw';
   }
  }else{ if(!this.owned().length&&!this.units.some(u=>u.owner===this.player)){this.result='defeat';this.emit('最后一支部队已覆灭。');}else if(this.buildings.every(b=>this.areAllies(b.owner,this.player)&&(!b.ruined||this.areAllies(b.captureOwner,this.player)))){this.result='victory';this.emit('最后一座敌方据点已归属我方！');} }
 }
 beginAttack(u,target,isBuilding){const dx=target.x-u.x,dy=(target.y-u.y)*2;u.attackFacing=Math.abs(dx)>Math.abs(dy)?(dx>0?'Right':'Left'):(dy>0?'Down':'Up');u.attackVisualSerial=(u.attackVisualSerial||0)+1;u.attackIsRanged=u.stats.range>0&&Math.hypot(dx,dy)>=27;u.attackVisualPhase=(!isBuilding&&((u.stats.abilities?.Charge&&u.chargeReady)||(u.ambushReady&&u.stats.abilities?.HorrificDash)))?3:NativeUnitAnimation.attackPhase(u,u.attackIsRanged);const key=UnitArt.prefix(u.record)+u.facing+'_Attack',rawDuration=Math.min(u.stats.attackInterval,(AnimationTiming[key]||25)/30),duration=Math.max(0.24,Math.min(u.stats.attackInterval*0.92,rawDuration*0.64));const freshEngage=!isBuilding&&((u.engagedUntil||0)<this.time-2);u.lastAttack=this.time;u.attackDuration=duration;if(!isBuilding&&worldDist(u,target)<=68){u.engagedUntil=this.time+2.8;target.engagedUntil=this.time+2.8;}if(freshEngage){const engageSnd=u.neutral?'sndBeginBattleOgre':u.stats?.abilities?.Mechanism?'sndBeginBattleBots':u.stats?.abilities?.Undead?'sndBeginBattleUndead':u.stats.range>60?'sndBeginBattleArchers':'sndBeginBattleSoldiers';this.effects.push({type:'sound',sound:engageSnd,volume:.2,x:u.x,y:u.y,t:.2,max:.2});}const rn=u.record?.name||'',atkSnd=u.neutral?'sndAttackOgre':(u.type==='siege'||rn==='FrostMortar')?'sndAttackSiege':/Gun|Giantbot/.test(rn)?(Math.random()<.5?'sndAttackGun1':'sndAttackGun2'):(u.type==='archers'||rn==='RoyalBallista')?(Math.random()<.5?'sndAttackBow1':'sndAttackBow2'):(u.type==='magic'||rn==='FireShaman')?(u.stats.range>30?(Math.random()<.5?'sndAttackMagic1':'sndAttackMagic2'):(Math.random()<.5?'sndAttackStaff1':'sndAttackStaff2')):['sndAttackSword1','sndAttackSword2','sndAttackSword3'][Math.floor(Math.random()*3)];this.effects.push({type:'sound',sound:atkSnd,x:u.x,y:u.y,t:.2,max:.2});u.pendingAttack={commandVersion:u.commandVersion||0,target:target.id,isBuilding,left:duration*(u.stats.range>0?(u.record.projectileTimingFactor_rawParam17||.75):.72)};}
 finishAttack(u,dt){const pending=u.pendingAttack;if(!pending)return;const partner=!pending.isBuilding&&this.unit(pending.target);if(partner&&OrderRuntime.mutualWithdrawal(this,u,partner)){u.pendingAttack=null;u.attackTarget=null;u.pursuit=null;return;}if(u.frozen>0||u.hp<=0||pending.commandVersion!==undefined&&pending.commandVersion!==(u.commandVersion||0)){u.pendingAttack=null;return;}pending.left-=dt;if(pending.left>0)return;u.pendingAttack=null;const target=this.unit(pending.target)||this.building(pending.target);if(!target||target.hp<=0||!this.isHostile(u.owner,target.owner)||target.garrisonId)return;const isBuilding=pending.isBuilding,t=u.stats,effRange=this.effectiveRange(u);if(worldDist(u,target)>effRange+(isBuilding?35:28))return;const alive=Math.max(1,Math.ceil(t.members*u.hp/u.maxHp));const bloodBonus=2.24;let rolled=0;for(let i=0;i<alive;i++)rolled+=(u.enchanted>0?t.damageMax:t.damageMin+Math.random()*(t.damageMax-t.damageMin))+(u.bloodlust>0?bloodBonus:0);const lm=this.landmarkBonuses(u.owner);const isRanged=t.range>35&&worldDist(u,target)>=27;const atkMorale=MoraleRuntime.modifiers(u);const tgtMorale=!isBuilding?MoraleRuntime.modifiers(target):{takenMult:1};let damage=rolled*(1+(t.abilities.Undead?(u.bonus?.[51]||0)/100:0))*(u.damageScale||1)*atkMorale.damageMult*tgtMorale.takenMult*lm.damageMult*(u.aceAura>0?1.10:1);const bonus=u.bonus||{};damage*=UnitRules.damageMultiplier(u,target,worldDist(u,target),isBuilding);if(isBuilding){damage*=lm.siegeMult;if(u.rank>=4&&u.type==='siege')damage*=1.25;if(this.activeEvent?.id==='showdown')damage*=1.70;}
  // Real terrain combat modifiers (Highland advantage, Forest ranged cover, Bridge splash)
  if(!isBuilding){
   if(isRanged&&u.terrain==='highland')damage*=1.12;
   if(!isRanged&&target.terrain==='highland')damage*=0.88;
   if(isRanged&&target.terrain==='forest')damage*=0.78;
   if(isRanged&&(target.dashEvadeUntil||0)>this.time)damage*=0.50;
   if(target.rank>=4&&(target.type==='infantry'||target.type==='vanguard'))damage*=0.84;
   if(!isRanged&&this.activeEvent?.id==='bloodmoon')damage*=1.20;
  }
  let didCharge=false,didBrace=false,didCrit=false,didAmbush=false;
  // Authentic Cavalry Charge + Rank-Breaking Knockback + LongSpear Anti-Charge Brace Counter
  if(t.abilities.Charge&&u.chargeReady){
   const rawChargeMult=Number(t.abilities.Charge)+(bonus[7]||0)/100;
   u.chargeReady=false;u.charging=false;u.chargeCooldown=8.5;u.aceChargeCd=9;didCharge=true;
   if(!isBuilding&&(target.stats?.abilities?.LongSpear||0)>0){
    // LongSpear infantry brace against cavalry charge: halve extra burst, block knockback, boost defender morale!
    damage*=1+(rawChargeMult-1)*0.45;
    didBrace=true;
    if(!target.stats?.abilities?.Undead&&!target.stats?.abilities?.Mechanism)target.moraleValue=Math.min(1000,(target.moraleValue??target.moraleBase??500)+25);
    this.effects.push({type:'brace',x:target.x,y:target.y-10,t:.45,max:.45});
   }else{
    damage*=rawChargeMult;
    if(!isBuilding){
     if(!target.stats?.abilities?.Mechanism&&!(target.shieldBuff>0))this.knockBack(target,u,14);
     if(!target.stats?.abilities?.Undead&&!target.stats?.abilities?.Mechanism&&!target.protected)target.moraleValue=Math.max(0,(target.moraleValue??target.moraleBase??500)-32);
    }
   }
  }
  // Authentic Shadow-Step Ambush Strike (Assassins / Undying Assassins / Shades / SoulReaper)
  if(!isBuilding&&!isRanged&&u.ambushReady&&t.abilities.HorrificDash){
   u.ambushReady=false;didAmbush=true;damage*=1.30;
   if(!target.stats?.abilities?.Undead&&!target.stats?.abilities?.Mechanism&&!target.protected)target.moraleValue=Math.max(0,(target.moraleValue??target.moraleBase??500)-28);
   this.effects.push({type:'shadow_dash',owner:u.owner,x:u.x,y:u.y,tx:target.x,ty:target.y,t:.32,max:.32});
  }
  // Authentic Edict #21 Mechanism Critical Strike (applies to ALL Mechanism units: Gunbots, Giantbots, Trebuchet, FrostMortar!)
  if(t.abilities.Mechanism&&(bonus[32]||0)>0&&Math.random()<(bonus[32]||0)/100){damage*=1.75;didCrit=true;}
  if(target.enchanted>0)damage*=1-target.enchantReduction;if(target.shieldBuff>0)damage*=0.6;if(!isBuilding&&OrderRuntime.withdrawing(this,target,u))damage*=1.25;
  if(!isBuilding&&isRanged&&(target.stats?.abilities?.ShieldWall||0)>0){this.effects.push({type:'shield_block',x:target.x,y:target.y-12,t:.30,max:.30});}
  if(!isBuilding&&t.abilities.SplashDamage){const splash=t.abilities.SplashDamage,raw=damage*(target.terrain==='bridge'?1.08:1),affected=v=>UnitRules.formation(v.stats.members).slice(0,Math.ceil(v.stats.members*v.hp/v.maxHp)).filter(([x,y])=>Math.hypot(v.x+x-target.x,(v.y+y/2-target.y)*2)<=splash).length;damage=raw*affected(target);for(const v of this.units)if(v!==target&&this.isHostile(u.owner,v.owner)&&v.hp>0&&!v.garrisonId&&worldDist(v,target)<splash+65){const hits=affected(v);if(!hits)continue;const mult=(v.shieldBuff>0?0.55:1)*(v.terrain==='bridge'?1.08:1);const dealt=Math.min(Math.max(0,v.hp),raw*hits*mult);v.hp-=raw*hits*mult;this.creditDamage(u,v,dealt);v.lastDamageOwner=u.owner;v.lastAttackerId=u.id;v.lastHitAt=this.time;}}if(!isBuilding&&(u.type==='siege'||t.abilities.BurnAura)&&t.abilities.SplashDamage){this.magicEffect('ExplosionClass',target,.48,{delay:.2,fullFrames:true});}
  const beforeMembers=!isBuilding?UnitRules.memberCount(target):0;
  target.hp-=damage;target.lastDamageOwner=u.owner;target.lastAttackerId=u.id;target.lastHitAt=this.time;
  if(!isBuilding&&worldDist(u,target)<=68){u.engagedUntil=this.time+2.8;target.engagedUntil=this.time+2.8;}
  const leechPct=(t.abilities.Lifesteal||0)+(u.pactBuff>0?35:0)+(!isRanged&&this.activeEvent?.id==='bloodmoon'?15:0);if(leechPct>0&&damage>0)u.hp=Math.min(u.maxHp,u.hp+damage*leechPct/100);
  if(!isBuilding){
   if(damage>0)MoraleRuntime.onAttack(u);
   UnitRules.onMoraleHit(u,target);
   const afterMembers=UnitRules.memberCount(target);
   if(afterMembers<beforeMembers)UnitRules.applyCasualtyMorale(target,beforeMembers-afterMembers,afterMembers,target.stats.members);
   if(target.justEnteredFear){target.justEnteredFear=false;if(!target.stats?.abilities?.Mechanism&&!(target.shieldBuff>0))this.knockBack(target,u,12);}
   UnitRules.applyHitEffects(u,target);
   // Authentic Wizards / FrostMortar FreezeBlast AoE Splash Chill!
   if(t.abilities.FreezeBlast){
    const blastDur=(2.2+(bonus[30]||0)*0.45)*(this.activeEvent?.id==='frostwave'?1.3:1);
    const splashPct=Math.round((Number(t.abilities.FreezeBlast)||40)*0.7);
    for(const v of this.nearUnits(target,62)){
     if(v===target||v.hp<=0||v.garrisonId||v.protected>0||!this.isHostile(u.owner,v.owner)||worldDist(v,target)>58)continue;
     UnitRules.applySlow(v,splashPct,blastDur);
    }
    this.effects.push({type:'tower_frost',x:target.x,y:target.y,r:52,t:.42,max:.42});
   }
   if(this.activeEvent?.id==='frostwave'&&(target.chilled>0||target.frozen>0)){if(target.chilled>0)target.chilled=Math.min(8,target.chilled*1.25);}
  }
  if(!isBuilding&&['Avatar','Ogre'].includes(u.record.name)&&!(target.shieldBuff>0)&&!target.stats?.abilities?.Mechanism){this.knockBack(target,u);target.state='knock';}if(!isBuilding)this.creditDamage(u,target,Math.min(Math.max(0,target.hp+damage),damage));if(!u.neutral)this.recordHostility(u.owner,target.owner,isBuilding?3:1);if(isBuilding)this.defend(target,u);this.effects.push({type:'damage',x:target.x,y:target.y-42,value:Math.max(1,Math.round(damage)),ranged:isRanged,charge:didCharge&&!didBrace,crit:didCrit,ambush:didAmbush,brace:didBrace,t:.68,max:.68});this.effects.push({type:isRanged?'arrow':'hit',projectileKey:isRanged?UnitArt.projectile(u.record):null,unitType:u.type,owner:u.owner,members:alive,charge:didCharge&&!didBrace,ambush:didAmbush,pierce:!!t.abilities.ArmorPierce,splash:!!t.abilities.SplashDamage,poison:!!t.abilities.Poisonous,frost:!!(t.abilities.FreezeArrow||t.abilities.FreezeBlast),fire:!!t.abilities.BurnAura,x:u.x,y:u.y-12,tx:target.x,ty:target.y-10,t:isRanged?.28:.24,max:isRanged?.28:.24});if(isBuilding&&target.hp<=0){this.destroy(target);this.issue(u,target,target.id);}}
 knockBack(u,attacker,amount=18){
  if(u.garrisonId||u.hp<=0||u.stats?.abilities?.Mechanism||!this.data.roads?.edges.length)return;const roads=this.data.roads,origin=this.projectRoad(u),away={x:u.x-attacker.x,y:(u.y-attacker.y)*2},links=this.roadLinks||(this.roadLinks=roads.points.map((_,i)=>roads.edges.flatMap(([a,b])=>a===i?[b]:b===i?[a]:[])));let point={x:origin.x,y:origin.y},remaining=amount,previous=-1;
  let choices=[origin.a,origin.b];const anchor=choices.find(i=>worldDist(point,roads.points[i])<.01);if(anchor!==undefined)choices=links[anchor];const path=[];
  while(remaining>.01&&choices.length){const next=choices.filter(i=>i!==previous&&worldDist(point,roads.points[i])>.01).map(i=>{const end=roads.points[i],d=worldDist(point,end);return{i,end,d,score:((end.x-point.x)*away.x+(end.y-point.y)*2*away.y)/d};}).sort((a,b)=>b.score-a.score)[0];if(!next||next.score<=0)break;const d=Math.min(remaining,next.d),end={x:point.x+(next.end.x-point.x)*d/next.d,y:point.y+(next.end.y-point.y)*d/next.d};path.push(end);remaining-=d;if(d<next.d)break;previous=choices.length===1&&anchor!==undefined?anchor:next.i;point=end;choices=links[next.i].filter(i=>worldDist(roads.points[i],origin)>.01);}
  if(path.length){u.knockPath=path;u.path=[];u.pathTarget=null;u.repath=0;}
 }
 stepKnockback(u,dt){let budget=100*dt;while(budget>0&&u.knockPath?.length){const p=u.knockPath[0],d=worldDist(u,p);if(d<.01){u.knockPath.shift();continue;}const step=Math.min(d,budget);u.x+=(p.x-u.x)/d*step;u.y+=(p.y-u.y)/d*step;budget-=step;if(step>=d)u.knockPath.shift();}u.state='knock';if(!u.knockPath?.length){u.knockPath=null;const target=u.order?.target&&(this.unit(u.order.target)||this.building(u.order.target)||this.chest(u.order.target));if(u.order)u.path=this.path(u,target||u.order);}}
 routeLength(from,path){let length=0,previous=from;for(const p of path){length+=worldDist(previous,p);previous=p;}return length;}
 steer(u,angle,dt){const previous=u.visualHeading??angle,turn=Math.atan2(Math.sin(angle-previous),Math.cos(angle-previous));u.heading=angle;u.visualHeading=previous+turn*(1-Math.exp(-dt*8));const x=Math.cos(u.visualHeading),y=Math.sin(u.visualHeading),horizontal=u.facing==='Left'||u.facing==='Right';if(horizontal?Math.abs(y)>Math.abs(x)*1.25:Math.abs(x)>Math.abs(y)*1.25)u.facing=horizontal?(y>0?'Down':'Up'):(x>0?'Right':'Left');else if(horizontal&&Math.abs(x)>.4)u.facing=x>0?'Right':'Left';else if(!horizontal&&Math.abs(y)>.4)u.facing=y>0?'Down':'Up';}
 lookAhead(u,distance=32){let start=u,remaining=distance;for(const p of u.path){const d=worldDist(start,p);if(d>=remaining)return {x:start.x+(p.x-start.x)*remaining/d,y:start.y+(p.y-start.y)*remaining/d};remaining-=d;start=p;}return start;}
 canEngage(u,v){if(OrderRuntime.mutualWithdrawal(this,u,v))return false;const d=worldDist(u,v),range=this.effectiveRange(u);if(u.order?.avoidCombat&&!u.order.manualMarch)return d<=range+8;if(u.stance==='hold'&&d>range)return false;if(d<=range+8)return true;if(u.order?.manualMarch)return false;if(d>Math.max(u.neutral?OrderRuntime.OGRE.acquire:115,range+35))return false;if(u.neutral&&worldDist(v,u.home)>OrderRuntime.OGRE.leash)return false;if(u.order?.forceMove)return false;if(!u.neutral&&u.order&&!u.defendHome&&u.order.target!==v.id&&u.path.length){const next=this.lookAhead(u),dx=next.x-u.x,dy=(next.y-u.y)*2;if(dx*(v.x-u.x)+dy*(v.y-u.y)*2<0)return false;}u.engagementCache??={};let memo=u.engagementCache[v.id];if(!memo||memo.until<this.time){const path=this.path(u,v);memo=u.engagementCache[v.id]={until:this.time+.5,reachable:path.length>0&&this.routeLength(u,path)<=Math.max(u.neutral?155:135,range+45)};}return memo.reachable;}
 move(u,dt){
  while(u.path.length&&worldDist(u,u.path[0])<.01)u.path.shift();if(!u.path.length){u.moveBlocked=0;u.moveVelocity=0;return;}u.state='move';
  // Keep the source stats intact. This shared presentation pace applies to all
  // countries; neutrals retain their deliberately slow original walk.
  // Disengage friction: squads actively locked in melee combat retreat at 46% speed!
  const engagedDisengage=(u.engagedUntil||0)>this.time&&(u.order?.avoidCombat||u.order?.manualMarch||OrderRuntime.withdrawing(this,u,this.unit(u.combatTarget||u.lastAttackerId)));
  const moraleSpeed=MoraleRuntime.modifiers(u).speedMult;
  const buffSpeed=(u.drumBuff>0?1.18:1)*(u.pactBuff>0?1.25:1)*(u.charging?1.32:1)*moraleSpeed*(u.type==='cavalry'&&u.rank<4&&u.terrain==='forest'?0.82:1)*(this.activeEvent?.id==='frostwave'?0.86:1);
  const speed=u.stats.speed*(u.neutral?1:.88)*(u.chilled>0?u.chillScale:1)*buffSpeed*(engagedDisengage?0.46:1),normal=UnitRules.horrificDashStep(u,dt,speed,this.time),next=u.path[0],dx=next.x-u.x,dy=(next.y-u.y)*2,length=Math.hypot(dx,dy),gate=u.order?.enter&&this.building(u.order.target),nearGate=gate&&worldDist(u,this.nearest(gate))<110,gap=nearGate?8:u.type==='cavalry'?64:48;
  // Shadow-step ghostly afterimage trail while dashing!
  if((u.horrificDashUntil||0)>this.time&&this.time-(u.dashGhostAt||0)>=0.09){
   u.dashGhostAt=this.time;
   this.effects.push({type:'dash_ghost',owner:u.owner,x:u.x,y:u.y,t:.30,max:.30});
  }
  let budget=normal;const blockers=[];
  for(const ally of this.nearUnits(u,gap+12)){if(ally===u||ally.owner!==u.owner||ally.garrisonId||ally.hp<=0||ally.state!=='move'||!ally.path?.length)continue;
   if(nearGate&&ally.order?.enter&&ally.order.target===gate.id)continue;
   const n=ally.path.find(p=>worldDist(ally,p)>.01);if(!n)continue;const vx=n.x-ally.x,vy=(n.y-ally.y)*2,direction=(dx*vx+dy*vy)/(length*Math.hypot(vx,vy));if(direction<.6)continue;
   const ax=ally.x-u.x,ay=(ally.y-u.y)*2,along=(ax*dx+ay*dy)/length,side=Math.abs(ax*dy-ay*dx)/length;
   if(side<12&&(along>.01||Math.hypot(ax,ay)<1&&ally.id<u.id)&&along<gap){const following=Math.max(0,Math.min(1,(along-5)/(gap-5)));budget=Math.min(budget,normal*following);blockers.push(ally);}
  }
  const desired=dt>0?budget/dt:0,previous=u.moveVelocity??0;
  u.moveVelocity=previous+(desired-previous)*(1-Math.exp(-dt/(desired>previous ? .12 : .07)));
  budget=Math.min(budget,u.moveVelocity*dt);
  u.moveBlocked=budget<.01?(u.moveBlocked||0)+dt:0;
  if(u.moveBlocked>.45&&blockers.length)budget=Math.max(budget,normal*.15);
  const looking=this.lookAhead(u);this.steer(u,Math.atan2((looking.y-u.y)*2,looking.x-u.x),dt);
  while(budget>0&&u.path.length){const p=u.path[0],d=worldDist(u,p);if(d<.01){u.path.shift();continue;}const step=Math.min(d,budget);u.x+=(p.x-u.x)/d*step;u.y+=(p.y-u.y)/d*step;u.walkDistance=(u.walkDistance||0)+step;budget-=step;if(step>=d)u.path.shift();}
 }

 destroy(b){for(const u of this.units.filter(u=>u.garrisonId===b.id))u.defendHome=b.id;if(b.ruined&&!b.captureOwner)return;b.ruined=true;b.visualSince=this.time;b.hp=0;b.queue=[];b.captureProgress=0;b.captureOwner=null;for(const u of this.units){if(u.garrisonId===b.id)this.deploy(u);if(u.order?.target===b.id){this.issue(u,b,b.id);u.state='move';}}this.emit('据点已被摧毁，进攻部队自动入驻修复。');this.effects.push({type:'collapse',x:b.x,y:b.y,t:2,max:2});}
 capture(b,owner){const prev=b.owner;this.recordHostility(owner,prev,6);this.factions[owner].gold+=this.bonusFor(owner)[22]||0;if(this.activeEvent?.id==='bounty'&&prev===this.activeEvent.targetOwner&&owner!==prev){this.factions[owner].gold+=420;const dur=owner===this.player?this.ultimateDuration:120*(1+(this.bonusFor(owner)[12]||0)/100);if(owner===this.player)this.ultimateCharge=Math.min(dur,this.ultimateCharge+dur*0.35);else this.factions[owner].ultimateCharge=Math.min(dur,(this.factions[owner].ultimateCharge||0)+dur*0.35);this.emit(`【悬赏兑现】${COLOR_NAMES[owner]}攻陷霸主据点，赢得 +420G 与大招充能！`);this.activeEvent=null;}b.owner=owner;b.conquered=true;b.ruined=false;b.visualSince=this.time;b.captureProgress=0;b.captureOwner=null;if(owner===this.player&&b.type==='Town')this.archersUnlocked=true;b.hp=b.maxHp;b.queue=[];const tLabel=TOWER_SPECS[b.type]?.name||LANDMARK_SPECS[b.type]?.name||(b.type==='Castle'?'城堡':b.visualType==='Warcamp'?'战营':b.type==='Town'?'城镇':'法师塔');b.name=`${COLOR_NAMES[owner]}${tLabel}`;this.emit((prev==='Gray'||prev===owner)?`${COLOR_NAMES[owner]}控制了${tLabel}`:`${COLOR_NAMES[owner]}攻占了${COLOR_NAMES[prev]}的${tLabel}`);this.effects.push({type:'capture',x:b.x,y:b.y,t:2,max:2});this.effects.push({type:'biome_wave',owner,x:b.x,y:b.y,r:b.type==='Castle'?310:TOWER_SPECS[b.type]?190:230,t:1.15,max:1.15});this.magicEffect('BuildingRizeEffectClass',{x:b.x,y:b.y+3},34/30);}
}
const api={Battle,TYPES,BUILD,TOWER_SPECS,LANDMARK_SPECS,TERRAIN_INFO,SLOT_TOWER_KIND,COLOR_NAMES,dist,SPELLS,ULTIMATES,SITE_LIMIT,OGRE_BALANCE,edictsForTechLevel};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Conquest=api;
})(typeof window!=='undefined'?window:globalThis);


