/* CPU planning: every action uses the same paid interfaces as the player. */
(function(root){
'use strict';
const Intel=typeof module!=='undefined'?require('./ai-economy-intel.js'):root.AiEconomyIntel;
const Planner=typeof module!=='undefined'?require('./ai-combat-planner.js'):root.AiCombatPlanner;
const Diff=typeof module!=='undefined'?require('./difficulty.js'):root.Difficulty;
const Morale=typeof module!=='undefined'?require('./morale-runtime.js'):root.MoraleRuntime;
const memory=new WeakMap(), physical=(a,b)=>Math.hypot(a.x-b.x,(a.y-b.y)*2);
const alive=u=>u.hp>0, field=u=>alive(u)&&!u.garrisonId;
const secured=(n,owner)=>n.owner===owner&&(!n.ruined||n.captureOwner===owner);
const types=['infantry','archers','cavalry','siege','magic','vanguard','specialist'];
function stateFor(b,owner){
 let states=memory.get(b);if(!states){states={};memory.set(b,states);}
 return states[owner]||(states[owner]={decision:-Infinity,recruit:0,upgrade:0,spell:0,task:null,maneuver:null,maneuverAt:0,withdrawals:new Map(),recovering:new Set(),lastSpells:new Map(),orders:new Map(),targetBias:new Map(),lootSeen:new Set(),lootUpgrade:false,upgradeBudget:false,recruitPlan:null,backstab:null,backstabCheckAt:28+Math.random()*14,lastCoalitionEmit:-999,lastBackstabEmit:-999,intel:Intel.createLedger(),personality:types.map(()=>.88+Math.random()*.24)});
}
const AI_PERSONALITIES={
 steady:{label:'噩梦 · 全面稳健',desc:'统一噩梦战术 AI：兼顾经济建设、全兵种混编、战损评估、弱势联手牵制与择机偷袭'}
};
function configuration(b,owner=null){
 const diffSettings=Diff?Diff.get('nightmare'):b.settings;
 return {opening:6.5,decision:0.6,recruitEvery:1.15,recruitBurst:3,attackRatio:1.0,reinforcementRadius:290,minWave:2,upgradeAt:28,rankCap:3,huntOgres:true,treasureBias:195,chestRatio:1.15,openingArmy:2,armyFirst:true,upgradeChance:.65,lootUpgradeChance:.7,counterWeight:1.45,tacticalLevel:4,spellEvery:0.85,towerChance:0.28,typeWeights:[4,4,4,3,4,4,4],...b.settings,...diffSettings};
}
function route(b,from,to,cache){
 const key=`${from.id??`${from.x},${from.y}`}:${to.id??`${to.x},${to.y}`}`;
 if(cache?.has(key))return cache.get(key);
 const path=b.path(from,to),distance=path.length?b.routeLength(from,path):physical(from,to)<30?0:Infinity;
 cache?.set(key,distance);return distance;
}
function traits(u){return u.stats?.abilities||{};}
function remaining(u){return Math.max(0,Math.ceil((u.stats?.members||1)*u.hp/Math.max(1,u.maxHp)));}
/* Value surviving members, counters and effective HP together. */
function armyStrength(units,opponents=[],building=false){
 const foes=opponents.filter(alive),foeMembers=foes.reduce((n,u)=>n+remaining(u),0)||1;
 const ranged=foes.reduce((n,u)=>n+(u.stats?.range>0?remaining(u):0),0)/foeMembers;
 const cavalry=foes.reduce((n,u)=>n+(u.type==='cavalry'?remaining(u):0),0)/foeMembers;
 const shields=foes.reduce((n,u)=>n+(traits(u).ShieldWall||0)*remaining(u),0)/foeMembers;
 let hp=0,dps=0;
 for(const u of units.filter(alive)){
  const s=u.stats||{},a=traits(u),count=remaining(u);
  const average=Number.isFinite(s.damage)?s.damage/Math.max(1,s.members||count):1;
  let damage=count*((s.damageMin??average)+(s.damageMax??average))/2;
  const mMod=Morale?.modifiers?Morale.modifiers(u):{damageMult:u.heroic>0?1.5:u.weakened>0?.5:1,hasteMult:1,takenMult:1};
  damage*=u.damageScale??1;damage*=mMod.damageMult*mMod.hasteMult;
  if(u.bloodlust>0)damage+=count*4;
  if(a.Undead)damage*=1+(u.bonus?.[51]||0)/100;
  if(building)damage*=1+(a.SiegeWeapon||0)*.1+(u.bonus?.[18]||0)/100;
  else if(s.range>0){const pierce=Math.min(100,Number(a.ArmorPierce)||0)/100;damage*=1-shields*(1-pierce)/100;if(!a.MartialArtists)damage*=1-(s.meleePenalty||0)/100*.25;}
  if(a.LongSpear)damage*=1+a.LongSpear/100*cavalry;
  if(a.Charge&&u.chargeReady)damage*=1+Math.min(1,(Number(a.Charge)-1)*.25);
  if(a.HorrificDash)damage*=1+(ranged>0?.14:.07);
  if(a.DivinePresence)damage*=1.08;
  if(a.Intimidiation)damage*=1.07;
  if(a.SplashDamage)damage*=1.2;
  if(a.FreezeBlast)damage*=1.18;
  else if(a.FreezeArrow||a.Poisonous)damage*=1.10;
  if(u.frozen>0)damage*=.35;
  let health=u.hp/Math.max(.35,1-(a.ShieldWall||0)/100*ranged)/mMod.takenMult;
  if(u.enchanted>0)health/=Math.max(.4,1-(u.enchantReduction||0));
  if(u.poison>0)health=Math.max(1,health-(u.poisonDamage||0)*Math.min(4,u.poison));
  hp+=health;dps+=damage/Math.max(.4,s.attackInterval||2)*(s.range>50?1.08:1);
 }
 return {hp,dps,power:Math.sqrt(Math.max(0,hp*dps)),count:units.filter(alive).length};
}
function hostileField(b,owner){return b.units.filter(u=>b.isHostile(u.owner,owner)&&field(u)&&!u.neutral);}
function battleForecast(allies,enemies){
 const project=(team,foes)=>team.filter(alive).map(u=>{const s=armyStrength([u],foes);return {hp:s.hp,dps:s.dps,cost:u.record?.cost||0};});
 return Planner.forecast(project(allies,enemies),project(enemies,allies));
}
function investmentFor(b,owner,troops,available,bases,goal,cfg,urgent){
 const cheapest=bases.length?Math.min(...bases.flatMap(n=>b.allowedUnits(n).map(t=>b.recruitCost(t,owner)))):100;
 const capacity=Math.max(1,b.cap(owner)-(troops.length-available.length)),minimum=Math.min(capacity,goal?.empty?1:cfg.minWave);
 const ourPower=armyStrength(available,goal?.guards||[]).power,needed=(goal?.power||0)*(goal?.kind==='chest'?cfg.chestRatio:cfg.attackRatio);
 return Planner.investment({time:b.time,opening:cfg.opening,tier:cfg.tacticalLevel||0,gold:b.factions[owner].gold,income:b.rates(owner).gold,freeSupply:Math.max(0,b.cap(owner)-b.pop(owner)),cheapest,available:available.length,minimum,ourPower,needed,goal,underPressure:urgent.length>0,armyFirst:cfg.armyFirst});
}
function guardsAt(b,n,owner,cfg,cache){
 return b.units.filter(u=>alive(u)&&b.isHostile(u.owner,owner)&&!u.neutral&&(u.garrisonId===n.id||
  (!u.garrisonId&&physical(u,n)<=cfg.reinforcementRadius&&route(b,u,n,cache)<cfg.reinforcementRadius*1.6)||
  (u.owner===n.owner&&u.garrisonId&&physical(u,n)<cfg.reinforcementRadius*.7)));
}
function guardForChest(b,chest){return b.units.filter(u=>u.neutral&&alive(u)&&physical(u.home||u,chest)<170);}
function targetAssessment(b,owner,n,troops,cfg,cache){
 const guards=guardsAt(b,n,owner,cfg,cache),defense=armyStrength(guards,troops).power;
 // Castle HP and siege bonuses affect duration, not the ability to beat defenders.
 const siegeTime=n.ruined&&!n.captureOwner?0:(n.hp||0)/Math.max(1,armyStrength(troops,guards,true).dps);
 const distance=Math.min(...troops.map(u=>route(b,u,n,cache))),tier=cfg.tacticalLevel||0;
 const sites=(b.slots||[]).filter(s=>s.parent===n.id&&s.type);
 const value=sites.reduce((sum,s)=>sum+({mine:90,farm:65,obelisk:70,watchtower:50,frosttower:60,cannontower:70,healthtower:65,drumtower:60,arcanespire:72}[s.type]||0),0)+(n.type==='MageTower'?(b.owned(owner).some(h=>h.type==='MageTower')?75:115):0)+(root.Conquest?.LANDMARK_SPECS?.[n.type]?165:0);
 // Factor nearby hostile support towers into required assault power so AI brings proper mixed armies!
 const supportTowers=b.buildings.filter(t=>!t.ruined&&t.owner!=='Gray'&&b.isHostile(t.owner,owner)&&root.Conquest?.TOWER_SPECS?.[t.type]&&physical(t,n)<240).length+sites.filter(s=>root.Conquest?.SLOT_TOWER_KIND?.[s.type]).length;
 const towerDefenseBonus=supportTowers*(guards.length?48:24);
 let reinforcements=[],forecast=0;
 if(tier>=2&&!n.ruined&&n.owner!=='Gray'){
  const arrival=Math.min(...troops.map(u=>route(b,u,n,cache)/Math.max(1,(u.stats?.speed||24)*.88))),horizon=Math.min(18,arrival+Math.min(8,siegeTime));
  reinforcements=b.units.filter(u=>alive(u)&&u.owner===n.owner&&!u.neutral&&!guards.includes(u)).sort((a,c)=>physical(a,n)-physical(c,n)).slice(0,6).filter(u=>route(b,u,n,cache)/Math.max(1,u.stats.speed*.88)+(u.garrisonId?2:0)<=horizon);
  forecast=armyStrength(reinforcements,troops).power*(tier===2?.5:tier===3?.75:1);
 }
 return {kind:'castle',target:n,guards,power:defense+forecast+towerDefenseBonus,siegeTime,distance,empty:guards.length===0&&!reinforcements.length&&supportTowers===0,value};
}
function options(b,owner,troops,bases,cfg,cache){
 const anchors=troops.length?troops:bases;if(!anchors.length)return [];
 const out=b.buildings.filter(n=>!secured(n,owner)&&(n.ruined&&!n.captureOwner||b.isHostile(n.captureOwner||n.owner,owner))).map(n=>targetAssessment(b,owner,n,anchors,cfg,cache));
 for(const chest of (b.chests||[]).filter(c=>!c.collected)){
  const guards=guardForChest(b,chest),nearEnemy=hostileField(b,owner).filter(u=>physical(u,chest)<cfg.reinforcementRadius*.65);
  if(guards.length&&!cfg.huntOgres)continue;
  out.push({kind:'chest',target:chest,guards:[...guards,...nearEnemy],power:armyStrength([...guards,...nearEnemy],troops).power,distance:Math.min(...anchors.map(u=>route(b,u,chest,cache))),empty:!guards.length&&!nearEnemy.length});
 }
 return out.filter(o=>Number.isFinite(o.distance));
}
function objectiveScore(o,ourPower,cfg){
 const ratio=o.power/Math.max(1,ourPower);
 return o.distance+Math.min(70,(o.siegeTime||0)*2)+(o.kind==='chest'?-cfg.treasureBias:0)+(o.target.ruined&&!o.target.captureOwner?-160:0)+Math.max(0,ratio-.65)*240+(o.empty?-85:0)-(o.value||0)*Math.min(1,(cfg.tacticalLevel||0)*.25);
}
function factionPowerMap(b){
 const map={};
 for(const c of Object.keys(b.factions||{})){
  if(c==='Gray')continue;
  const owned=b.buildings.filter(n=>n.owner===c&&(!n.ruined||n.captureOwner===c));
  const units=b.units.filter(u=>u.owner===c&&!u.neutral&&alive(u));
  if(!owned.length&&!units.length)continue;
  const territory=owned.reduce((s,n)=>s+(n.type==='Castle'?3.0:n.type==='MageTower'?2.2:root.Conquest?.LANDMARK_SPECS?.[n.type]?2.3:root.Conquest?.TOWER_SPECS?.[n.type]?0.75:1.9)+(n.level-1)*0.45,0);
  const sites=(b.slots||[]).filter(s=>s.type&&owned.some(n=>n.id===s.parent)).length*0.35;
  const army=armyStrength(units).power/42;
  map[c]={owned:owned.length,units:units.length,territory,army,total:territory+sites+army*0.85};
 }
 return map;
}
function strategicDiplomacy(b,owner,state,cache){
 const powerMap=factionPowerMap(b);
 const survivors=Object.keys(powerMap);
 const teams=new Set(survivors.map(c=>b.teamOf(c)));
 const base={active:false,leader:null,intensity:0,underdogs:new Set(),grudge:new Set(),backstabTarget:null,powerMap};
 if(teams.size<3||!powerMap[owner])return base;
 // Aggregate power by team so alliances are evaluated fairly too.
 const teamPower={};
 for(const c of survivors){const t=b.teamOf(c);teamPower[t]=(teamPower[t]||0)+powerMap[c].total;}
 const ranked=survivors.slice().sort((a,c)=>teamPower[b.teamOf(c)]-teamPower[b.teamOf(a)]||powerMap[c].total-powerMap[a].total);
 const leader=ranked[0],leaderTeam=b.teamOf(leader),leaderPower=teamPower[leaderTeam];
 const otherTeams=[...teams].filter(t=>t!==leaderTeam);
 const avgOther=otherTeams.reduce((s,t)=>s+teamPower[t],0)/Math.max(1,otherTeams.length);
 const dominance=leaderPower/Math.max(1,avgOther);
 const myTeamPower=teamPower[b.teamOf(owner)]||1;
 const active=!b.areAllies(owner,leader)&&dominance>=1.26&&leaderPower>=myTeamPower*1.14;
 if(!active){state.backstab=null;return base;}
 const intensity=Math.min(1,Math.max(0.2,(dominance-1.2)/0.7));
 const underdogs=new Set(survivors.filter(c=>!b.areAllies(c,leader)&&!b.areAllies(c,owner)));
 const grudge=new Set();
 for(const other of underdogs){
  const rec=b.hostilityLog?.[`${owner}:${other}`];
  if(rec&&b.time-rec.at<28&&rec.weight>=3)grudge.add(other);
 }
 // Opportunistic backstab window: underdogs cooperate tacitly against the hegemon,
 // but may still sneak-attack an exposed fellow underdog!
 if(state.backstab&&(b.time>=state.backstab.until||!underdogs.has(state.backstab.targetOwner)))state.backstab=null;
 if(!state.backstab&&b.time>=(state.backstabCheckAt||30)&&underdogs.size){
  state.backstabCheckAt=b.time+22+Math.random()*16;
  const myBases=b.owned(owner);
  let tempting=null;
  for(const u of underdogs){
   const uBases=b.buildings.filter(n=>n.owner===u&&!n.ruined);
   if(!uBases.length)continue;
   const uArmy=b.units.filter(x=>x.owner===u&&!x.neutral&&alive(x));
   const exposed=uBases.some(n=>{
    const nearDef=uArmy.some(x=>x.garrisonId===n.id||physical(x,n)<220);
    const nearMe=myBases.some(h=>route(b,h,n,cache)<540);
    return !nearDef&&nearMe;
   });
   const opportunism=exposed?0.46:(powerMap[owner].total>=powerMap[u].total*1.05?0.24:0.12);
   if(Math.random()<opportunism){tempting=u;break;}
  }
  if(tempting)state.backstab={targetOwner:tempting,until:b.time+26,announced:false};
 }
 return {active:true,leader,intensity,underdogs,grudge,backstabTarget:state.backstab?.targetOwner||null,powerMap};
}
function chooseTask(b,owner,troops,bases,state,cfg,cache,diplomacy){
 // A safe-loot runner is already reserved outside this main force. Do not
 // give its chest to a second scout or replace the whole army's objective.
 const choices=options(b,owner,troops,bases,cfg,cache).filter(o=>o.kind!=='chest'||o.target.id!==state.lootRunner?.chest),power=armyStrength(troops).power;
 const dip=diplomacy||{active:false,leader:null,intensity:0,underdogs:new Set(),grudge:new Set(),backstabTarget:null};
 for(const o of choices){
  const key=o.kind+':'+o.target.id;if(!state.targetBias.has(key))state.targetBias.set(key,Math.random()*40-20);
  const tier=cfg.tacticalLevel||0;o.economy=o.kind==='castle'?Intel.estimate(state.intel,o.target.owner):null;
  o.value=(o.value||0)+(tier>=2&&o.kind==='castle'?Intel.resourceValue(state.intel,o.target):0);
  o.forecast=tier>=2&&o.guards.length?battleForecast(troops,o.guards):null;
  // Visible production and spending give a soft reinforcement risk, not
  // fabricated defenders or access to another country's gold balance.
  const replacementRisk=tier>=3&&o.economy?Math.min(35,o.economy.incomeGold*3+(o.economy.walletMin+o.economy.walletMax)*.012)*o.economy.confidence:0;
  let diploDelta=0;
  if(dip.active&&o.kind==='castle'){
   const tOwner=o.target.captureOwner||o.target.owner;
   if(tOwner&&tOwner!=='Gray'){
    if(b.areAllies(tOwner,dip.leader)){
     diploDelta-=220+280*dip.intensity;
     // Pincer coordination bonus if another underdog is already pressuring this leader base!
     const allyUnderdogPressuring=b.units.some(u=>alive(u)&&!u.neutral&&dip.underdogs.has(u.owner)&&(u.order?.target===o.target.id||physical(u,o.target)<280));
     if(allyUnderdogPressuring)diploDelta-=130;
    }else if(dip.underdogs.has(tOwner)){
     if(dip.grudge.has(tOwner)){
      diploDelta-=20; // Retaliate against backstabbing underdog!
     }else if(dip.backstabTarget===tOwner&&(o.empty||o.power<power*0.55)){
      diploDelta-=95; // Opportunistic backstab against exposed weak flank!
     }else if(o.empty&&o.distance<340){
      diploDelta+=95; // Mild restraint — may still snipe a completely empty neighbor!
     }else{
      diploDelta+=220+260*dip.intensity; // Tacit coalition restraint against fellow underdog!
     }
    }
   }
  }
  o.score=objectiveScore(o,power,cfg)+state.targetBias.get(key)+replacementRisk+(o.forecast?.loss||0)*Math.min(110,tier*28)+diploDelta;
 }
 const full=b.pop(owner)>=b.cap(owner);
 for(const o of choices){
  const tOwner=o.kind==='castle'?(o.target.captureOwner||o.target.owner):null;
  const coalitionPush=dip.active&&tOwner&&b.areAllies(tOwner,dip.leader)?(1-0.08*dip.intensity):1;
  o.viable=armyStrength(troops,o.guards).power>=o.power*(o.kind==='chest'?cfg.chestRatio:(full?1:cfg.attackRatio)*coalitionPush);
 }
 choices.sort((a,c)=>Number(c.viable)-Number(a.viable)||a.score-c.score||a.target.id-c.target.id);
 const prior=state.task,old=prior&&choices.find(o=>o.kind===prior.kind&&o.target.id===prior.target);
 // Safe nearby loot can be collected by one available unit below; it never replaces the whole army mission.
 const detour=choices.find(o=>o.kind==='castle'&&o.viable&&o.empty&&old&&o.target.id!==old.target.id&&o.distance+60<old.distance&&(!dip.active||!dip.underdogs.has(o.target.owner)||dip.backstabTarget===o.target.owner||dip.grudge.has(o.target.owner)));
 if(detour&&prior?.phase==='attack'&&b.time-prior.phaseAt>=8&&!troops.some(u=>physical(u,old.target)<160)){state.task={kind:'castle',target:detour.target.id,phase:'attack',started:b.time,phaseAt:b.time,wave:new Set(troops.map(u=>u.id)),rally:null};return detour;}
 const treasureReady=prior?.phase==='gather'&&cfg.treasureBias>=200&&old?.kind==='castle'&&choices[0]?.kind==='chest'&&choices[0].viable;
 const pivotToHegemon=dip.active&&prior?.phase==='gather'&&old?.kind==='castle'&&dip.underdogs.has(old.target.owner)&&!dip.grudge.has(old.target.owner)&&dip.backstabTarget!==old.target.owner&&choices[0]?.kind==='castle'&&b.areAllies(choices[0].target.owner,dip.leader);
 // Keep the mission through fighting, broken wall and entry. Once claimed,
 // reserveUnits assigns one repairer; the remaining army gets its next goal.
 if(prior&&!pivotToHegemon){
  const clearlyOutmatched=old&&old.power>power*1.7&&choices[0]?.viable;
  if(old&&b.time-prior.started<8&&!clearlyOutmatched)return old;
  if(old&&!treasureReady&&!(prior.phase==='gather'&&!old.viable&&choices[0]?.viable)&&(prior.phase!=='gather'||b.time-prior.started<12||!choices[0]||choices[0].score>old.score-120))return old;
 }
 const selected=choices[0];if(!selected){state.task=null;return null;}
 // Clean, throttled war-feed telemetry when an underdog coalition pivots or backstabs!
 if(dip.active&&selected.kind==='castle'){
  const tOwner=selected.target.captureOwner||selected.target.owner;
  const names=root.Conquest?.COLOR_NAMES||{Green:'翡翠王国',Red:'赤焰部落',Blue:'凛冬教团',Purple:'黑暗神国'};
  if(b.areAllies(tOwner,dip.leader)&&b.time-state.lastCoalitionEmit>55&&dip.intensity>=0.32){
   state.lastCoalitionEmit=b.time;
   b.emit(`${names[owner]||owner}联合施压领跑方【${names[dip.leader]||dip.leader}】`);
  }else if(dip.underdogs.has(tOwner)&&dip.backstabTarget===tOwner&&!state.backstab?.announced&&b.time-state.lastBackstabEmit>45){
   state.lastBackstabEmit=b.time;
   if(state.backstab)state.backstab.announced=true;
   b.emit(`${names[owner]||owner}趁虚突袭${names[tOwner]||tOwner}侧翼！`);
  }
 }
 state.task={kind:selected.kind,target:selected.target.id,phase:'gather',started:b.time,phaseAt:b.time,wave:new Set(),rally:null};
 return selected;
}
function send(b,u,target,state,forceMove=false,cache,avoidCombat=false){
 if(!target||!Number.isFinite(route(b,u,target,cache)))return false;if(u.neutral)return false;
 const isBuilding='queue' in target,enter=isBuilding&&b.canEnter(target,u.owner);
 const old=state.orders.get(u.id),same=u.order&&u.order.target===(target.id??null)&&(target.id!=null||physical(u.order,target)<5)&&u.order.enter===!!enter&&!!u.order.forceMove===forceMove&&!!u.order.avoidCombat===avoidCombat;
 if(u.garrisonId===target.id&&enter)return true;
 if(same&&(!old||b.time-old.at<6||u.path?.length))return true;
 if(same&&(u.pendingAttack||u.state==='attack'||u.combatTarget&&b.unit(u.combatTarget)?.hp>0))return true;
 // Do not restart a healthy path every decision; retry only a cleared order.
 if(forceMove&&target.id!==u.defendHome)u.defendHome=null;
 b.issue(u,target,target.id??null,{forceMove,avoidCombat});state.orders.set(u.id,{at:b.time});return true;
}
function dangerAt(b,home,owner,cache){
 return hostileField(b,owner).filter(u=>b.isHomeThreat(u,home,true)&&route(b,u,home,cache)<Math.max(260,u.stats.contactRange+100));
}
function lootOpportunity(b,owner,u,chest,cfg,cache){
 if(!chest||chest.collected||guardForChest(b,chest).length||u.hp<u.maxHp*.55||u.pendingAttack||u.state==='attack'||u.defendHome)return null;
 const distance=route(b,u,chest,cache),seconds=distance/Math.max(1,u.stats.speed*.88),enemies=hostileField(b,owner);
 if(!Number.isFinite(distance)||seconds>14||enemies.some(v=>physical(v,chest)<150||physical(v,u)<120))return null;
 const need=Math.max(0,b.recruitCost('infantry',owner)*2-b.factions[owner].gold),value=(chest.gold||500)+Math.min(150,need);
 // Losing an engaged attack or a rescue costs more than making this short economic detour.
 if(u.order?.target&&u.order.target!==chest.id){const target=b.building(u.order.target);if(target&&target.owner!==owner&&physical(u,target)<160)return null;}
 return {value:value/Math.max(5,seconds+3),distance};
}
function lootKeepsWave(b,owner,u,troops,taken,state,cfg,cache){
 const task=state.task;if(!task||!['attack','guard'].includes(task.phase)||!task.wave.has(u.id))return true;
 const target=b.building(task.target)||b.chest(task.target);if(!target||'queue' in target&&secured(target,owner))return true;
 const whole=troops.filter(v=>!taken.has(v.id)&&task.wave.has(v.id)),main=whole.filter(v=>v.id!==u.id);
 const goal='queue' in target?targetAssessment(b,owner,target,main,cfg,cache):{guards:[...guardForChest(b,target),...hostileField(b,owner).filter(v=>physical(v,target)<140)]};
 const empty=goal.empty??goal.guards.length===0,minimum=Math.min(Math.max(1,b.cap(owner)-taken.size),empty?1:cfg.minWave);
 if(main.length<minimum)return false;
 const needed=Math.max(goal.power||0,armyStrength(goal.guards,main).power)*(task.kind==='chest'?cfg.chestRatio:b.pop(owner)>=b.cap(owner)?1:cfg.attackRatio);
 if(armyStrength(main,goal.guards).power<needed)return false;
 if((cfg.tacticalLevel||0)>=3&&goal.guards.length){const before=battleForecast(whole,goal.guards),after=battleForecast(main,goal.guards);return after.win&&after.loss<=before.loss+.16;}
 return true;
}
function reserveUnits(b,owner,troops,bases,state,cfg,cache){
 const taken=new Set(),urgent=[];
 const liveIds=new Set(troops.map(u=>u.id));for(const id of state.recovering)if(!liveIds.has(id))state.recovering.delete(id);
 for(const [id,until] of state.withdrawals)if(!liveIds.has(id)||b.time>=until)state.withdrawals.delete(id);
 for(const [id] of state.orders)if(!liveIds.has(id))state.orders.delete(id);
 // Cap repair/capture reservations so a wide empire never paralyzes its field army!
 const repairBudget=Math.max(1,Math.min(3,Math.floor(troops.length*0.34)));
 let repairAssigned=0;
 const repairTargets=b.buildings
  .filter(n=>secured(n,owner)&&(n.ruined||n.hp<n.maxHp*.78))
  .sort((a,c)=>(c.ruined?1:0)-(a.ruined?1:0)||(a.hp/Math.max(1,a.maxHp))-(c.hp/Math.max(1,c.maxHp)));
 for(const home of repairTargets){
  if(repairAssigned>=repairBudget)break;
  if(dangerAt(b,home,owner,cache).length)continue;
  const crew=troops.filter(u=>!taken.has(u.id)).sort((a,c)=>(a.garrisonId===home.id?-1:0)-(c.garrisonId===home.id?-1:0)||route(b,a,home,cache)-route(b,c,home,cache));
  const want=Math.min(repairBudget-repairAssigned,(home.ruined&&troops.length>=5)?2:1);
  for(let k=0;k<want&&k<crew.length;k++){
   if(send(b,crew[k],home,state,true,cache)){taken.add(crew[k].id);repairAssigned++;}
  }
 }
 // Defense may respond during the initial development-only window.
 const threats=b.buildings.filter(n=>secured(n,owner)).map(home=>({home,enemies:dangerAt(b,home,owner,cache)})).filter(t=>t.enemies.length);
 for(const t of threats){t.fallIn=(t.home.hp||0)/Math.max(1,armyStrength(t.enemies,[],true).dps);const helpers=troops.filter(u=>route(b,u,t.home,cache)/Math.max(1,u.stats.speed*.88)<t.fallIn+2);t.saveable=armyStrength(helpers,t.enemies).power>=armyStrength(t.enemies,helpers).power*.85;t.rescueScore=(t.saveable?1000:0)+(t.home.type==='Castle'?60:0)+(t.home.type==='MageTower'?35:0)-t.fallIn;}
 threats.sort((a,c)=>c.rescueScore-a.rescueScore);
 for(const threat of threats){
  if(!threat.saveable&&threats.some(t=>t.saveable)&&cfg.counterWeight>=1)continue;
  const defenders=troops.filter(u=>!taken.has(u.id)&&u.defendHome===threat.home.id);
  for(const u of defenders){taken.add(u.id);u.defendUntil=b.time+5;}
  const candidates=troops.filter(u=>!taken.has(u.id)).sort((a,c)=>route(b,a,threat.home,cache)-route(b,c,threat.home,cache));
  const need=armyStrength(threat.enemies,defenders).power*1.12;
  for(const u of candidates){
   const commitment=state.orders.get(u.id);if(u.defendHome&&u.defendHome!==threat.home.id&&b.time-(commitment?.at||0)<6&&threats.some(t=>t.home.id===u.defendHome&&t.saveable))continue;
   if(cfg.counterWeight>=1&&route(b,u,threat.home,cache)/Math.max(1,u.stats.speed*.88)>threat.fallIn+2)continue;
   if(armyStrength(defenders,threat.enemies).power>=need)break;
   const enemy=threat.enemies.slice().sort((a,c)=>route(b,u,a,cache)-route(b,u,c,cache))[0];
   if(enemy&&send(b,u,enemy,state,false,cache)){u.defendHome=threat.home.id;u.defendUntil=b.time+5;defenders.push(u);taken.add(u.id);state.recovering.delete(u.id);state.withdrawals.delete(u.id);}
  }
  if(armyStrength(defenders,threat.enemies).power<need)urgent.push(threat);
 }
 for(const u of troops){
  if(taken.has(u.id))continue;
  if(u.defendHome&&!threats.some(t=>t.home.id===u.defendHome)){
   const home=b.building(u.defendHome);
   if(home&&secured(home,owner)&&(b.time<(u.defendUntil||0)||!u.garrisonId)){
    if(send(b,u,home,state,true,cache)){taken.add(u.id);continue;}
   }
   u.defendHome=null;
  }
  if(state.withdrawals.has(u.id)){taken.add(u.id);continue;}
  const recovering=state.recovering.has(u.id);
  if(recovering&&u.hp>=u.maxHp*.98){state.recovering.delete(u.id);continue;}
  if((recovering||((u.engagedUntil||0)<=b.time&&u.hp<u.maxHp*(cfg.counterWeight>=1?.42:.3))||!u.path?.length&&u.state!=='attack'&&u.hp<u.maxHp*.88&&bases.some(n=>physical(u,n)<120))&&bases.length){
   const safe=bases.filter(n=>!dangerAt(b,n,owner,cache).length),home=(safe.length?safe:bases).slice().sort((a,c)=>route(b,u,a,cache)-route(b,u,c,cache))[0];
   if(home&&send(b,u,home,state,true,cache,true)){state.recovering.add(u.id);taken.add(u.id);}
  }
 }
 if(b.time>=cfg.opening){
  const runner=troops.find(u=>u.id===state.lootRunner?.unit),chest=state.lootRunner&&b.chest(state.lootRunner.chest);
  if(runner&&!taken.has(runner.id)&&lootKeepsWave(b,owner,runner,troops,taken,state,cfg,cache)&&lootOpportunity(b,owner,runner,chest,cfg,cache)){send(b,runner,chest,state,true,cache);taken.add(runner.id);}else state.lootRunner=null;
  if(!state.lootRunner){let best=null;for(const u of troops.filter(u=>!taken.has(u.id))){if(!lootKeepsWave(b,owner,u,troops,taken,state,cfg,cache))continue;for(const c of b.chests||[]){const offer=lootOpportunity(b,owner,u,c,cfg,cache);if(offer&&(!best||offer.value>best.offer.value))best={u,chest:c,offer};}}if(best&&send(b,best.u,best.chest,state,true,cache)){state.lootRunner={unit:best.u.id,chest:best.chest.id};taken.add(best.u.id);}}
 }

 return {available:troops.filter(u=>!taken.has(u.id)),urgent,threats};
}
function buildingCost(b,owner,type){return Math.round(({farm:70,mine:90,obelisk:100,watchtower:105,frosttower:125,cannontower:150,healthtower:120,drumtower:115,arcanespire:145}[type]||100)*(1+(b.bonusFor(owner)[31]||0)/100));}
function unlockedMagic(b,owner){return typeof b.spellState==='function'&&['fire','heal','summon'].some(type=>!b.spellState(type,owner).locked);}
function development(b,owner,troops,bases,state,cfg,urgent,cache){
 const purse=b.factions[owner],territory=b.buildings.filter(n=>secured(n,owner)),slots=(b.slots||[]).filter(s=>!s.type&&territory.some(n=>n.id===s.parent));
 const income=b.rates(owner),pop=b.pop(owner),cap=b.cap(owner),army=troops.filter(u=>u.hp>u.maxHp*.35);
 const cheapest=bases.length?Math.min(...bases.flatMap(n=>b.allowedUnits(n).map(t=>b.recruitCost(t,owner)))):100;
 let reserve=0;
 for(const chest of b.chests||[]){if(chest.collected&&chest.collectedBy===owner&&!state.lootSeen.has(chest.id)){state.lootSeen.add(chest.id);state.lootUpgrade=state.lootUpgrade||Math.random()<cfg.lootUpgradeChance;}}
 const armyReady=army.length>=Math.min(cfg.minWave,cap),openingReady=pop>=Math.min(cap,cfg.openingArmy);const underPressure=urgent.length||bases.some(n=>dangerAt(b,n,owner,cache).length);const warReserve=cfg.armyFirst?Math.min(cheapest*1.35,420):Math.min(cheapest,280),investment=state.investment;
 if(slots.length&&typeof b.buildFor==='function'){
  const sites=(b.slots||[]).filter(s=>territory.some(n=>n.id===s.parent));
  const hasFarm=sites.some(s=>s.type==='farm'),hasMine=sites.some(s=>s.type==='mine'),magic=unlockedMagic(b,owner),incomeTarget=Math.min(8.8,Math.max(4.2,cheapest/52));
  let type=null;
  // recruitEvery is a decision interval, not an affordable training interval.
  // Using it as an income target filled every site with mines on nightmare
  // and left no farm capacity for a mixed army.
  if(pop>=cap&&investment?.preparing)type='farm';
  else if(!underPressure&&income.gold<incomeTarget&&openingReady&&(pop<cap||hasFarm||!hasMine&&slots.length>=2))type='mine';
  else if(pop>=cap&&(!hasFarm||urgent.length))type='farm';
  else if(!urgent.length&&openingReady&&income.gold<Math.max(3.6,bases.length*2.0)&&(troops.length>=1||slots.length>=2&&purse.gold>=buildingCost(b,owner,'mine')+cheapest))type='mine';
  else if(!urgent.length&&troops.length>=2&&(magic||cfg.obeliskPriority)&&income.mana<Math.max(cfg.obeliskPriority?2.8:1.6,bases.length*.95))type='obelisk';
  else if(troops.length>=1&&Math.random()<(cfg.towerChance||0.26)){
   const pool={Green:['healthtower','watchtower','drumtower','arcanespire'],Red:['drumtower','cannontower','watchtower'],Blue:['frosttower','arcanespire','watchtower','healthtower'],Purple:['arcanespire','frosttower','cannontower','drumtower']}[owner]||['watchtower','healthtower','arcanespire'];
   type=pool[Math.floor(Math.random()*pool.length)];
  }
  else if(pop>=cap||pop>=cap-1&&troops.length>=3)type='farm';
  if(type){
   const cost=buildingCost(b,owner,type),first=underPressure||investment?.commit&&type!=='farm'?cheapest:troops.length?0:cheapest;
   if(purse.gold>=cost+first){
    slots.sort((a,c)=>dangerAt(b,b.building(a.parent),owner,cache).length-dangerAt(b,b.building(c.parent),owner,cache).length||a.id-c.id);
    b.buildFor(owner,slots[0].id,type);
   }else if(pop>=cap||troops.length>=2&&!urgent.length&&!cfg.armyFirst&&army.length>=cfg.minWave)reserve=cost;
  }
 }
 // Accumulate an upgrade budget instead of buying bronze infantry forever.
 if(typeof b.upgradeFor==='function'&&!underPressure&&!investment?.delayUpgrade&&army.length>=2&&(b.time>=cfg.upgradeAt||state.lootUpgrade)&&b.time>=state.upgrade&&(!cfg.armyFirst||armyReady)){
  const castle=bases.filter(n=>n.type==='Castle'&&n.level<cfg.rankCap&&!dangerAt(b,n,owner,cache).length).sort((a,c)=>a.level-c.level||a.id-c.id)[0];
  if(castle){
   if(!state.upgradeBudget&&!state.lootUpgrade){state.upgradeBudget=Math.random()<cfg.upgradeChance;if(!state.upgradeBudget){state.upgrade=b.time+20;return reserve;}}
   const cost=150*castle.level;
   if(purse.gold>=cost+reserve+warReserve&&b.upgradeFor(owner,castle.id)===null){state.upgrade=b.time+30;state.upgradeBudget=false;state.lootUpgrade=false;}
   else if(!reserve&&!cfg.armyFirst&&armyReady&&income.gold>=2.8)reserve=Math.min(cost,income.gold*8);
  }else{state.upgradeBudget=false;state.lootUpgrade=false;}
 }
 return urgent.length?0:Math.min(reserve,investment?.reserveCeiling??Infinity);
}
const TARGET_RATIO={infantry:.13,vanguard:.16,archers:.14,specialist:.16,cavalry:.16,magic:.14,siege:.11};
function desiredTypes(troops,goal,cfg,state,owner,allowedSet){
 const counts=Object.fromEntries(types.map(t=>[t,troops.filter(u=>u.type===t).length]));
 const foes=goal?.guards||[],ranged=foes.filter(u=>u.stats?.range>30).length,cavalry=foes.filter(u=>u.type==='cavalry').length,melee=foes.length-ranged;
 const n=Math.max(1,troops.length);
 const hasMissingNonSiege=types.some(t=>t!=='siege'&&(!allowedSet||allowedSet.has(t))&&counts[t]===0);
 const intactTarget=goal?.kind==='castle'&&!goal.target.ruined;
 const ranked=types.filter(t=>!allowedSet||allowedSet.has(t)).map(type=>{
  const idx=types.indexOf(type);
  const ratio=counts[type]/n;
  // Core combined-arms drive: fill underrepresented roles and penalize spamming one unit type!
  let score=(TARGET_RATIO[type]-ratio)*46+(state.personality[idx]-1)*3.0;
  if(counts[type]===0){
   if(type==='siege'){
    score+=troops.length>=2?(intactTarget?11.5:7.5):-10;
   }else{
    score+=6.8; // Strong incentive to bring every available class into the army!
   }
  }else{
   // Steep diminishing returns when stacking duplicates while other unit classes are still absent
   score-=counts[type]*(hasMissingNonSiege?7.5:4.2);
   if(type==='siege'&&counts.siege>=Math.max(1,Math.floor(troops.length/3)))score-=11;
  }
  // Tactical counter adjustments
  if(type==='infantry'&&cavalry>0)score+=3.0*cfg.counterWeight;
  if(type==='vanguard'&&(cavalry>0||melee>0))score+=2.8*cfg.counterWeight;
  if(type==='archers'&&melee>=ranged)score+=2.2*cfg.counterWeight;
  if(type==='specialist'&&(intactTarget||melee>0||ranged>0))score+=2.8*cfg.counterWeight;
  if(type==='cavalry'&&(ranged>0||troops.length>=2))score+=(ranged>0?4.2:1.8)*cfg.counterWeight;
  if(type==='magic'&&(foes.length>0||troops.length>=1))score+=2.5*cfg.counterWeight;
  if(type==='siege'&&intactTarget&&(goal.siegeTime||0)>6&&troops.length>=2&&counts.siege<2)score+=6.2*cfg.counterWeight;
  // Gentle controlled variation (±1.5) so army build order stays organic without ruining diversity
  score+=(Math.random()-0.5)*3.0;
  return {type,score};
 });
 ranked.sort((a,c)=>c.score-a.score||types.indexOf(a.type)-types.indexOf(c.type));
 return ranked.map(t=>t.type);
}
function recruit(b,owner,troops,bases,goal,state,cfg,reserve,urgent,cache){
 if(!bases.length||b.time<state.recruit)return;state.recruit=b.time+cfg.recruitEvery;const purse=b.factions[owner];const usefulTarget=goal&&goal.target&&!secured(goal.target,owner);if(!urgent.length&&!usefulTarget&&troops.length>=Math.max(2,cfg.minWave))return;
 const allowedSet=new Set(bases.flatMap(base=>b.allowedUnits(base)));
 if(!allowedSet.size)return;
 const ordered=bases.slice().sort((a,c)=>{
  const priority=urgent[0]?.home||goal?.target;
  return (priority?route(b,a,priority,cache)-route(b,c,priority,cache):0)||c.level-a.level||a.id-c.id;
 });
 const limit=b.time<cfg.opening?1:urgent.length?Math.max(2,cfg.recruitBurst):Math.max(cfg.recruitBurst,state.investment?.burst||1);
 for(let i=0;i<limit&&b.pop(owner)<b.cap(owner);i++){
  let wanted=desiredTypes(troops,goal,cfg,state,owner,allowedSet);
  if(!wanted.length)break;
  // Persist a committed recruitment plan while saving up, instead of impulse-buying cheap infantry every tick!
  if(state.recruitPlan&&(b.time>=state.recruitPlan.until||!allowedSet.has(state.recruitPlan.type)||troops.filter(u=>u.type===state.recruitPlan.type).length>state.recruitPlan.prevCount)){
   state.recruitPlan=null;
  }
  if(state.recruitPlan&&!urgent.length){
   wanted=[state.recruitPlan.type,...wanted.filter(t=>t!==state.recruitPlan.type)];
  }
  const topChoice=wanted[0];
  const topCost=b.recruitCost(topChoice,owner);
  const availGold=purse.gold-reserve;
  if(!urgent.length&&availGold<topCost){
   const deficit=topCost-availGold;
   const waitSec=deficit/Math.max(1.2,b.rates(owner).gold);
   if(waitSec<=28){
    if(!state.recruitPlan||state.recruitPlan.type!==topChoice){
     state.recruitPlan={type:topChoice,prevCount:troops.filter(u=>u.type===topChoice).length,until:b.time+Math.min(26,waitSec+6)};
    }
    break;
   }
  }
  let recruited=false;
  for(const type of wanted){
   if(purse.gold-reserve<b.recruitCost(type,owner))continue;
   for(const base of ordered){
    if(!b.allowedUnits(base).includes(type))continue;
    if(b.queue(base,type)===null){
     troops=b.units.filter(u=>u.owner===owner&&!u.neutral&&alive(u));
     if(state.recruitPlan?.type===type)state.recruitPlan=null;
     recruited=true;break;
    }
   }
   if(recruited)break;
  }
  if(!recruited)break;
 }
}
function rallyPoint(b,units,target,bases,cache,minimum,needed,opponents){
 const anchor=(bases.length?bases:units).slice().sort((a,c)=>route(b,a,target,cache)-route(b,c,target,cache))[0];
 const front=units.filter(field).slice().sort((a,c)=>route(b,a,target,cache)-route(b,c,target,cache))[0];
 if(front&&(!anchor||route(b,front,target,cache)+80<route(b,anchor,target,cache))){
  const group=units.filter(u=>physical(u,front)<105);
  if(group.length>=minimum&&armyStrength(group,opponents).power>=needed)return b.nearest(front);
 }
 return anchor?b.nearest({x:anchor.x,y:anchor.y+('queue' in anchor?45:0)}):null;
}
function phase(state,name,time){if(state.task.phase!==name){state.task.phase=name;state.task.phaseAt=time;}}
function maneuverOrders(b,owner,available,bases,goal,state,cfg,threats,cache,diplomacy){
 const used=new Set(),level=cfg.tacticalLevel||0,intactCache=new Map();let wholeForecast=null;
 const dip=diplomacy||{active:false,leader:null,intensity:0,underdogs:new Set(),grudge:new Set(),backstabTarget:null};
 function mainIntact(squad){
  if(!goal)return true;if(goal.heldForRepair)return false;const ids=new Set(squad.map(u=>u.id)),main=available.filter(u=>!ids.has(u.id));
  const key=squad.map(u=>u.id).sort((a,c)=>a-c).join(':');if(intactCache.has(key))return intactCache.get(key);
  const minimum=Math.min(Math.max(1,b.cap(owner)-(b.units.filter(u=>u.owner===owner&&alive(u)).length-available.length)),goal.empty?1:cfg.minWave);
  let intact=main.length>=minimum&&armyStrength(main,goal.guards).power>=(goal.power||0)*Math.min(1.1,cfg.attackRatio);
  if(intact&&level>=3&&goal.guards.length){wholeForecast??=battleForecast(available,goal.guards);const split=battleForecast(main,goal.guards);intact=split.win&&split.loss<=wholeForecast.loss+.16;}
  intactCache.set(key,intact);return intact;
 }
 let mission=state.maneuver;
 if(mission){
  const target=mission.kind==='raid'?b.building(mission.target):b.unit(mission.target),squads=available.filter(u=>mission.ids.has(u.id));
  const complete=!target||(mission.kind==='raid'?secured(target,owner)&&!target.ruined:!alive(target)||target.garrisonId);
  const overwhelmed=squads.length&&armyStrength(squads).power<armyStrength(hostileField(b,owner).filter(v=>squads.some(u=>physical(u,v)<130)),squads).power*.8;
  const undermanned=!mainIntact(squads);
  if(complete||b.time>mission.until||!squads.length||overwhelmed||threats.length||undermanned){
   if(!complete&&!threats.length&&(overwhelmed||b.time>mission.until||undermanned))for(const u of squads){const home=bases.filter(n=>!dangerAt(b,n,owner,cache).length).sort((a,c)=>route(b,u,a,cache)-route(b,u,c,cache))[0];if(home&&send(b,u,home,state,true,cache,true)){state.withdrawals.set(u.id,b.time+4);used.add(u.id);}}
   state.maneuver=null;state.maneuverAt=b.time+6+Math.random()*4;
  }
  else for(const u of squads){if(send(b,u,target,state,false,cache))used.add(u.id);}
 }
 if(state.maneuver||level<2||b.time<cfg.opening||b.time<state.maneuverAt||threats.length||available.length<2||goal?.heldForRepair)return used;
 // Keep the main army intact. A small paid detachment can exploit a different
 // objective while the main force gathers or holds an opponent's attention.
 const spare=Math.min(level>=3?2:1,Math.max(1,Math.floor(available.length*.35)));
 const isRaider=u=>u.type==='cavalry'||u.record?.name==='FrostVanguard'||(traits(u).HorrificDash&&!(u.stats?.range>35));
 const candidates=available.filter(u=>!used.has(u.id)&&u.hp>=u.maxHp*.7&&!u.pendingAttack&&u.state!=='attack'&&!(u.combatTarget&&b.unit(u.combatTarget)?.hp>0)&&u.type!=='siege').sort((a,c)=>Number(isRaider(c))-Number(isRaider(a))||c.stats.speed-a.stats.speed||a.id-c.id);
 if(!candidates.length)return used;
 const offers=[];
 for(const n of b.buildings.filter(n=>!secured(n,owner)&&n.owner!=='Gray'&&b.isHostile(n.owner,owner)&&n.id!==goal?.target.id)){
  const squad=candidates.slice(0,spare),guards=guardsAt(b,n,owner,{...cfg,reinforcementRadius:150},cache),strength=armyStrength(squad,guards),distance=Math.min(...squad.map(u=>route(b,u,n,cache)));
  if(!mainIntact(squad)||!Number.isFinite(distance)||guards.some(u=>u.garrisonId)||strength.power<armyStrength(guards,squad).power*(level>=3?1:1.1))continue;
  const siege=(n.hp||0)/Math.max(1,armyStrength(squad,guards,true).dps);
  if(siege>45&&!n.ruined)continue;
  const flight=distance/Math.max(1,squad[0].stats.speed*.88),incoming=hostileField(b,owner).filter(v=>v.order?.target===n.id).some(v=>route(b,v,n,cache)/Math.max(1,v.stats.speed*.88)<flight);
  if(incoming)continue;
  let diploScore=0,backstab=false;
  if(dip.active){
   if(b.areAllies(n.owner,dip.leader))diploScore+=95*dip.intensity;
   else if(dip.underdogs.has(n.owner)){
    if(dip.grudge.has(n.owner))diploScore+=20;
    else if(guards.length===0&&(dip.backstabTarget===n.owner||distance<480)){
     // Opportunistic sneak-attack raid on an undefended fellow underdog flank!
     diploScore+=dip.backstabTarget===n.owner?95:12;
     backstab=true;
    }else{
     diploScore-=145;
    }
   }
  }
  offers.push({kind:'raid',target:n,squad,backstab,score:180-distance*.2-(guards.length?80:0)+state.personality[2]*15+Intel.resourceValue(state.intel,n)*.3+diploScore});
 }
 if(level>=3)for(const v of hostileField(b,owner)){
  if(!['archers','magic','siege','specialist'].includes(v.type)&&v.hp>v.maxHp*.55)continue;
  const u=candidates.find(isRaider)||candidates[0],distance=route(b,u,v,cache);
  if(distance>250)continue;
  const support=hostileField(b,owner).filter(e=>physical(e,v)<140),squad=candidates.filter(c=>route(b,c,v,cache)<distance+90).slice(0,spare);
  if(!mainIntact(squad)||armyStrength(squad,support).power<armyStrength(support,squad).power*.95)continue;
  const bonusLeader=dip.active&&b.areAllies(v.owner,dip.leader)?35*dip.intensity:0;
  offers.push({kind:'harass',target:v,squad,score:120-distance*.25+(v.type==='siege'?35:0)+(1-v.hp/v.maxHp)*40+bonusLeader});
 }
 offers.sort((a,c)=>c.score-a.score||a.target.id-c.target.id);const best=offers[0];if(!best)return used;
 const ids=new Set();for(const u of best.squad)if(send(b,u,best.target,state,false,cache)){ids.add(u.id);used.add(u.id);state.task?.wave.delete(u.id);}
 if(ids.size){
  state.maneuver={kind:best.kind,target:best.target.id,ids,until:b.time+(best.kind==='raid'?32:10)};
  if(best.backstab&&b.time-state.lastBackstabEmit>45){
   state.lastBackstabEmit=b.time;
   const names=root.Conquest?.COLOR_NAMES||{Green:'翡翠王国',Red:'赤焰部落',Blue:'凛冬教团',Purple:'黑暗神国'};
   b.emit(`${names[owner]||owner}趁虚偷袭${names[best.target.owner]||best.target.owner}侧翼！`);
  }
 }
 return used;
}
function waveOrders(b,owner,wave,target,opponents,state,cfg,cache){
 if((cfg.tacticalLevel||0)<2){for(const u of wave)send(b,u,target,state,false,cache);return;}
 const enemies=opponents.filter(field);
 const isBackline=u=>(u.stats?.range||0)>55;
 const isFlanker=u=>u.type==='cavalry'||u.record?.name==='FrostVanguard'||(traits(u).HorrificDash&&!isBackline(u));
 const isFront=u=>u.avatar||(!isBackline(u)&&!isFlanker(u));
 const front=wave.filter(isFront),frontmost=front.slice().sort((a,c)=>route(b,a,target,cache)-route(b,c,target,cache))[0];
 function behind(u,gap,escape=false){
  if(!frontmost)return false;const d=physical(frontmost,target);if(d<1)return false;
  const p=b.nearest({x:frontmost.x+(frontmost.x-target.x)*gap/d,y:frontmost.y+(frontmost.y-target.y)*gap/d}),old=state.orders.get(u.id);
  if(u.order&&!u.order.target&&u.path?.length&&old&&b.time-old.at<1.5)return true;
  return send(b,u,p,state,true,cache,escape);
 }
 for(const u of wave){
  const nearby=enemies.filter(v=>physical(u,v)<Math.max(165,u.stats.contactRange+30)),melee=nearby.filter(v=>!(v.stats.range>35));
  if(isBackline(u)&&frontmost&&melee.some(v=>physical(u,v)<72)&&physical(u,frontmost)<175&&physical(frontmost,target)<physical(u,target)+50){if(behind(u,62,true))continue;}
  // Do not cancel a windup or change an actual contact opponent every AI tick.
  if(u.pendingAttack||u.combatTarget&&b.unit(u.combatTarget)?.hp>0)continue;
  if(isFlanker(u)&&enemies.length){
   const backline=nearby.filter(v=>v.stats.range>40).sort((a,c)=>physical(u,a)-physical(u,c))[0];
   const escort=front.some(v=>physical(u,v)<165),isolated=backline&&armyStrength([u],[backline]).power>=armyStrength(enemies.filter(v=>physical(v,backline)<120),[u]).power;
   if(backline&&(escort||isolated)){send(b,u,backline,state,false,cache);continue;}
   if(frontmost&&physical(u,target)+120<physical(frontmost,target)){if(behind(u,-80))continue;}
  }
  if(traits(u).LongSpear){const horse=nearby.filter(v=>v.type==='cavalry'||v.record?.name==='FrostVanguard').sort((a,c)=>physical(u,a)-physical(u,c))[0];if(horse){send(b,u,horse,state,false,cache);continue;}}
  if(u.type==='siege'&&frontmost&&enemies.length&&physical(u,target)+75<physical(frontmost,target)){if(behind(u,70))continue;}
  if(isBackline(u)&&u.type!=='siege'){const victim=nearby.slice().sort((a,c)=>(a.hp/a.maxHp)-(c.hp/c.maxHp)||physical(u,a)-physical(u,c))[0];if(victim){send(b,u,victim,state,false,cache);continue;}}
  send(b,u,target,state,false,cache);
 }
}
function offensiveOrders(b,owner,troops,bases,available,goal,state,cfg,cache,diplomacy){
 if(b.time<cfg.opening||!goal||!state.task||!available.length)return;
 const task=state.task,target=goal.target;if(goal.heldForRepair)return;
 const chestOpponents=goal.kind==='chest'?[...guardForChest(b,target),...hostileField(b,owner).filter(u=>physical(u,target)<140)]:[];
 if(goal.kind==='chest'&&!chestOpponents.length){
  phase(state,'collect',b.time);
  const scout=available.find(u=>task.wave.has(u.id)&&u.order?.target===target.id)||available.filter(u=>!u.garrisonId&&u.hp>u.maxHp*.35).sort((a,c)=>route(b,a,target,cache)-route(b,c,target,cache))[0]||available[0];
  send(b,scout,target,state,true,cache);task.wave=new Set([scout.id]);return;
 }
 const opponents=goal.kind==='chest'?chestOpponents:goal.guards;
 const our=armyStrength(available,opponents).power;
 const effectiveCapacity=Math.max(1,b.cap(owner)-(troops.length-available.length)),full=b.pop(owner)>=b.cap(owner);
 const defense=goal.kind==='castle'?Math.max(goal.power||0,armyStrength(opponents,available).power):armyStrength(opponents,available).power;
 const tOwner=goal.kind==='castle'?(target.captureOwner||target.owner):null;
 const coalitionPush=diplomacy?.active&&tOwner&&b.areAllies(tOwner,diplomacy.leader)?(1-0.08*diplomacy.intensity):1;
 const needed=defense*(goal.kind==='chest'?cfg.chestRatio:(full?1:cfg.attackRatio)*coalitionPush);
 const empty=goal.empty||target.ruined&&!target.captureOwner;
 const minimum=Math.min(effectiveCapacity,empty?1:cfg.minWave);
 // Reevaluate serious losses but retain normal engagement orders.
 if(task.phase==='attack'||task.phase==='guard'){
  const wave=available.filter(u=>task.wave.has(u.id)),near=wave.filter(u=>physical(u,target)<190||u.state==='attack');
  if(empty&&goal.kind==='castle'){
   waveOrders(b,owner,wave,target,opponents,state,cfg,cache);
   if(!wave.length)send(b,available[0],target,state,false,cache);return;
  }
  const localPower=armyStrength(near,opponents).power,nearDanger=near.length&&localPower<needed*.6;
  if(nearDanger)task.badSince??=b.time;else task.badSince=null;
  const sustainedLoss=nearDanger&&b.time-task.badSince>=3;
  if(!sustainedLoss&&(our>=needed*.85||near.length&&localPower>=needed*.65||b.time-task.phaseAt<4)){
   if(our>=needed)for(const u of available.filter(u=>!task.wave.has(u.id))){task.wave.add(u.id);wave.push(u);}
   waveOrders(b,owner,wave,goal.kind==='chest'?opponents[0]:target,opponents,state,cfg,cache);
   return;
  }
  phase(state,'gather',b.time);task.badSince=null;task.rally=null;task.wave.clear();task.regroupUntil=b.time+5;
 }
 // Wait for recruitment inside a safe home. Deploy to the rally only once
 // the available force can launch, so the tower does not empty into idle squads.
 if(our<needed||available.length<minimum||b.time<(task.regroupUntil||0)){phase(state,'gather',b.time);task.rally=null;task.wave.clear();for(const u of available){const home=bases.filter(n=>!dangerAt(b,n,owner,cache).length).sort((a,c)=>route(b,u,a,cache)-route(b,u,c,cache))[0];if(home)send(b,u,home,state,true,cache,u.state==='attack'||!!u.combatTarget);}return;}
 if(!task.rally)task.rally=rallyPoint(b,available,target,bases,cache,minimum,needed,opponents);
 const gathered=available.filter(u=>empty||!task.rally||physical(u,task.rally)<105);
 if(armyStrength(gathered,opponents).power>=needed&&gathered.length>=minimum){
  phase(state,goal.kind==='chest'?'guard':'attack',b.time);task.wave=new Set(gathered.map(u=>u.id));
  waveOrders(b,owner,gathered,goal.kind==='chest'?opponents[0]:target,opponents,state,cfg,cache);
 }else if(task.rally){
  for(const u of available){if(physical(u,task.rally)<45&&!u.order&&!u.garrisonId)continue;send(b,u,task.rally,state,true,cache);}
 }
}
function cluster(units,radius,weight=()=>1){return units.map(u=>({u,score:units.filter(v=>physical(u,v)<=radius).reduce((n,v)=>n+weight(v),0)})).sort((a,c)=>c.score-a.score||a.u.id-c.u.id)[0]?.u;}
function fighting(u,enemies){return u.state==='attack'||enemies.some(v=>physical(u,v)<Math.max(110,(u.stats?.contactRange||27)+55));}
function spellTarget(b,owner,type,troops,bases,goal,state){
 const spec=b.spellSpec(type,owner);if(!spec)return null;
 const enemies=b.units.filter(u=>b.isHostile(u.owner,owner)&&field(u)),allies=troops.filter(field),active=allies.filter(u=>{const castle=u.order?.target&&b.building(u.order.target);return fighting(u,enemies)||castle&&b.isHostile(castle.owner,owner)&&physical(u,castle)<u.stats.contactRange+80;}),radius=spec.row?.radius||75;
 const hostiles=enemies.filter(u=>!u.neutral&&active.some(v=>physical(u,v)<230));
 if(type==='ultimate'){
  if((b.ultimatePending||[]).some(p=>p.owner===owner))return null;
  const enemyArmy=b.units.filter(u=>alive(u)&&b.isHostile(u.owner,owner)&&!u.neutral),threatened=bases.some(n=>dangerAt(b,n,owner).length),advanced=(b.settings.tacticalLevel||0)>=3;
  if(!enemyArmy.length)return null;
  if(owner==='Green'&&(enemyArmy.length<(advanced?2:3)&&!threatened||troops.some(u=>u.avatar)))return null;
  const convertible=enemyArmy.filter(u=>!u.garrisonId&&!traits(u).Mechanism);
  if(owner==='Purple'&&convertible.length<2)return null;
  if(owner==='Blue'&&enemyArmy.reduce((n,u)=>n+remaining(u),0)<(advanced?4:8))return null;
  if(owner==='Red'&&(enemyArmy.length<(advanced?2:3)&&!threatened||armyStrength(troops).power>armyStrength(enemyArmy).power*1.5&&!threatened))return null;
  if(!active.length&&!threatened&&!['attack','guard'].includes(state.task?.phase))return null;
  return cluster(enemyArmy,150);
 }
 const row=spec.row?.id;
 if(spec.customId){
  if(['shield','drums','overcharge','pact'].includes(spec.customId))return cluster(active,radius);
  if(spec.customId==='nova')return cluster([...active,...enemies.filter(u=>active.some(v=>physical(u,v)<180))],radius);
  return cluster(enemies.filter(u=>active.some(v=>physical(u,v)<220)),radius);
 }
 if(row===10)return cluster(allies.filter(u=>!u.protected&&['poison','frozen','chilled','weakened'].some(k=>u[k]>0)),radius);
 if(row===1||row===14){
  const wounded=allies.filter(u=>!traits(u).Mechanism&&u.maxHp-u.hp>=20&&u.hp<u.maxHp*.88);
  if(wounded.length)return cluster(wounded,radius,u=>u.maxHp-u.hp);
  if(row===14&&b.bonusFor(owner)[45]&&hostiles.length>1)return cluster(hostiles,radius);
  return null;
 }
 if(row===2)return cluster(active.filter(u=>!traits(u).Undead&&!traits(u).Mechanism&&!(u.heroic>0)),radius);
 if(row===6)return cluster(active.filter(u=>!(u.bloodlust>0)),radius);
 if(row===9)return cluster(active.filter(u=>(u.enchanted||0)<2),radius);
 if(spec.mode==='summon'){
  if(b.pop(owner)>=b.cap(owner)||!active.length)return null;
  const front=active.slice().sort((a,c)=>(a.stats?.range||0)-(c.stats?.range||0)||a.id-c.id)[0];return b.nearest(front);
 }
 if(row===12)return cluster(enemies.filter(u=>!traits(u).Undead&&!traits(u).Mechanism&&!traits(u).Discipline&&!u.protected&&!(u.weakened>0)&&active.some(v=>physical(u,v)<180)),radius);
 if(row===8)return cluster(enemies.filter(u=>!u.protected&&(u.frozen||0)<1&&active.some(v=>physical(u,v)<210)),radius);
 if(row===4){
  const castles=b.buildings.filter(n=>!secured(n,owner)&&(!n.ruined||n.captureOwner)&&active.some(u=>physical(u,n)<200));
  return cluster([...enemies.filter(u=>active.some(v=>physical(u,v)<200)),...castles],radius);
 }
 return cluster(enemies.filter(u=>active.some(v=>physical(u,v)<210)),radius);
}
function spells(b,owner,troops,bases,goal,state,cfg){
 if(typeof b.spellState!=='function'||b.time<state.spell)return;state.spell=b.time+(cfg.spellEvery||2);
 if(b.time<cfg.opening&&!bases.some(n=>dangerAt(b,n,owner).length))return;
 const offers=[];
 for(const type of ['ultimate','tactic1','tactic2','heal','fire','summon']){
  const status=b.spellState(type,owner);if(!status.ready||status.locked||status.affordable===false)continue;
  const p=spellTarget(b,owner,type,troops,bases,goal,state);if(!p)continue;
  const row=b.spellSpec(type,owner).row,previous=state.lastSpells.get(type);
  const repeat=row?.type===1?6:(cfg.tacticalLevel||0)>=3?2:4;
  if(previous&&b.time-previous.time<repeat&&physical(previous,p)<(row?.radius||75))continue;
  if((b.zones||[]).some(z=>z.owner===owner&&z.row.id===row?.id&&z.left>1&&physical(z,p)<(row?.radius||75)))continue;
  if((b.magicImpacts||[]).some(z=>z.owner===owner&&z.row.id===row?.id&&physical(z,p)<(row?.radius||75)))continue;
  const allies=troops.filter(u=>field(u)&&physical(u,p)<=(row?.radius||75)),foes=b.units.filter(u=>b.isHostile(u.owner,owner)&&field(u)&&physical(u,p)<=(row?.radius||75));
  let value=foes.reduce((n,u)=>n+remaining(u),0)*.5;
  if(status.spec.customId){
   const cid=status.spec.customId;
   if(['shield','drums','overcharge','pact'].includes(cid))value=allies.length*4.2;
   else if(cid==='nova')value=allies.length*3.6+foes.reduce((n,u)=>n+remaining(u),0)*.8;
   else value=foes.reduce((n,u)=>n+remaining(u),0)*.75+2.2;
  }
  if([1,14].includes(row?.id))value=allies.reduce((n,u)=>n+(u.maxHp-u.hp)/Math.max(1,u.stats.hpPerMember),0)*.7+(allies.some(u=>u.hp<u.maxHp*.45)?5:0);
  if([2,6,9].includes(row?.id))value=allies.length*3;
  if(row?.id===10)value=allies.filter(u=>['poison','frozen','chilled','weakened'].some(k=>u[k]>0)).length*5;
  if(row?.id===4)value+=b.buildings.filter(n=>!secured(n,owner)&&physical(n,p)<100).length*5;
  if(status.spec.mode==='summon')value=4+Math.max(0,armyStrength(foes,allies).power/Math.max(1,armyStrength(allies,foes).power)-.8)*3;
  if(type==='ultimate')value=25;
  offers.push({type,p,value:value/Math.sqrt(Math.max(1,status.spec.cost/50))});
 }
 offers.sort((a,c)=>c.value-a.value);
 for(const offer of offers)if(b.cast(offer.type,offer.p,owner)===null){state.lastSpells.set(offer.type,{time:b.time,x:offer.p.x,y:offer.p.y});state.lastSpell=offer.type;return;}
}
function plan(b,owner){
 const cfg=configuration(b,owner),state=stateFor(b,owner),cache=new Map();
 Intel.observe(state.intel,{time:b.time,buildings:b.buildings,slots:b.slots,units:b.units});
 const diplomacy=strategicDiplomacy(b,owner,state,cache);
 let troops=b.units.filter(u=>u.owner===owner&&!u.neutral&&alive(u));const bases=b.owned(owner).filter(n=>b.allowedUnits(n).length>0);
 let reservation=reserveUnits(b,owner,troops,bases,state,cfg,cache),goal=chooseTask(b,owner,reservation.available,bases,state,cfg,cache,diplomacy);
 state.investment=investmentFor(b,owner,troops,reservation.available,bases,goal,cfg,reservation.urgent);
 const reserve=development(b,owner,troops,bases,state,cfg,reservation.urgent,cache);
 recruit(b,owner,troops,bases,goal,state,cfg,reserve,reservation.urgent,cache);
 troops=b.units.filter(u=>u.owner===owner&&!u.neutral&&alive(u));
 reservation=reserveUnits(b,owner,troops,bases,state,cfg,cache);
 // New purchases change siege duration and counters; retain the selected
 // mission while refreshing its assessment instead of using a stale force.
 if(goal?.kind==='castle'&&!goal.heldForRepair)goal=targetAssessment(b,owner,goal.target,reservation.available.length?reservation.available:bases,cfg,cache);
 const maneuver=maneuverOrders(b,owner,reservation.available,bases,goal,state,cfg,reservation.threats,cache,diplomacy);
 offensiveOrders(b,owner,troops,bases,reservation.available.filter(u=>!maneuver.has(u.id)),goal,state,cfg,cache,diplomacy);

 spells(b,owner,troops,bases,goal,state,cfg);
 return {phase:state.task?.phase||'defend',target:state.task?.target||null,maneuver:state.maneuver?.kind||null,available:reservation.available.length,reserve,threats:reservation.threats.length,lastSpell:state.lastSpell||null,investment:state.investment,diplomacy:{active:diplomacy.active,leader:diplomacy.leader,backstab:diplomacy.backstabTarget},enemyEconomy:goal?.kind==='castle'?Intel.estimate(state.intel,goal.target.owner):null};
}
function run(b){
 if(b.result)return;
 const owners=Object.keys(b.factions).filter(o=>o!=='Gray'&&!(b.humanOwners||[]).includes(o));
 if(!owners.length)return;
 // Stagger planning: execute at most 1 due AI faction per tick to eliminate multi-faction frame spikes!
 const start=(b._aiCursor||0)%owners.length;
 for(let step=0;step<owners.length;step++){
  const idx=(start+step)%owners.length,owner=owners[idx];
  const state=stateFor(b,owner),cfg=configuration(b,owner);
  if(b.time<state.decision+Math.max(0.55,cfg.decision)-1e-6)continue;
  state.decision=b.time;
  b._aiCursor=(idx+1)%owners.length;
  plan(b,owner);
  return;
 }
}
const api={run,plan,armyStrength,AI_PERSONALITIES};if(typeof module!=='undefined')module.exports=api;else root.EnemyAI=api;
})(typeof window!=='undefined'?window:globalThis);

