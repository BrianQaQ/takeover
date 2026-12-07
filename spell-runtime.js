/* Spell behavior recovered from level/Level.as; shared by every faction. */
(function(root){
'use strict';
const P=typeof module!=='undefined'?require('./progression.js'):root.Progression;
const R=typeof module!=='undefined'?require('./unit-rules.js'):root.UnitRules;
const Timing=typeof module!=='undefined'?require('./animation-timing.js'):root.AnimationTiming;
const distance=(a,b)=>Math.hypot(a.x-b.x,(a.y-b.y)*2);
const living=u=>!u.stats.abilities.Undead&&!u.stats.abilities.Mechanism;
const members=u=>Math.max(0,Math.ceil(u.stats.members*u.hp/u.maxHp));
function summon(b,owner,p,type,record){
 const u=b.spawn({owner,x:p.x,y:p.y-45,level:1},type);u.garrisonId=null;
 if(record){u.record=record;u.tech=record.techLevel;u.unitName=record.name;u.stats=R.stats(record,type,1,b.bonusFor(owner));u.hp=u.maxHp=u.stats.hp;}
 return u;
}
function cast(b,type,p,owner=b.player){
 const f=b.factions[owner],spec=b.spellSpec(type,owner),bonus=b.bonusFor(owner);
 if(b.result||!f||!spec)return '法术不可用';if(spec.locked)return '请先在条令中解锁此魔法';
 if(type==='ultimate')return ultimate(b,p,owner);
 if(b.cooldowns(owner)[type]>0)return '法术冷却中';if(f.mana<spec.cost)return '魔力不足';
 if(!p||p.x<0||p.x>b.width||p.y<0||p.y>b.height)return '请在战场内施法';
 // Handle new expanded faction spells (tactic1 / tactic2)
 if(spec.customId){
  f.mana-=spec.cost;
  const r=spec.radius||120,dur=spec.duration||8;
  b.customZones??=[];
  const customSnd={shield:'sndBannerSet',nova:'sndSpellLordsJudgement',drums:'sndBannerSet',pact:'sndBannerSet',flame:'sndHitSiege',blizzard:'sndSpellIceBlast',overcharge:'sndSpellFrostEnchantment',plague:'sndSpellTerror'}[spec.customId]||'sndBannerSet';
  b.effects.push({type:'sound',sound:customSnd,volume:.28,x:p.x,y:p.y,t:.2,max:.2});
  if(spec.customId==='shield'){
   b.effects.push({type:'tower_aura',color:'#fde047',x:p.x,y:p.y,r,t:.8,max:.8});
   for(const u of b.units)if(u.hp>0&&!u.garrisonId&&b.areAllies(u.owner,owner)&&distance(u,p)<=r){const beforeM=members(u);u.shieldBuff=dur;u.protected=Math.max(u.protected||0,dur);u.poison=0;u.weakened=0;u.hp=Math.min(u.maxHp,u.hp+u.maxHp*0.1);if(members(u)>beforeM)b.effects.push({type:'resurrect',owner,x:u.x,y:u.y,t:.75,max:.75});}
  }else if(spec.customId==='nova'){
   b.magicEffect('SpellThunderClass',p,undefined,{owner});
   b.effects.push({type:'tower_aura',color:'#fef08a',x:p.x,y:p.y,r,t:.75,max:.75});
   for(const u of b.units){
    if(u.hp<=0||u.garrisonId||distance(u,p)>r)continue;
    if(b.areAllies(u.owner,owner)){const beforeM=members(u);u.hp=Math.min(u.maxHp,u.hp+u.maxHp*0.32);u.poison=0;u.weakened=0;u.chilled=0;if(members(u)>beforeM)b.effects.push({type:'resurrect',owner,x:u.x,y:u.y,t:.75,max:.75});}
    else{const dmg=Math.round(u.maxHp*0.26);u.hp-=dmg;u.lastDamageOwner=owner;b.effects.push({type:'damage',x:u.x,y:u.y-42,value:dmg,ranged:true,t:.7,max:.7});}
   }
  }else if(spec.customId==='drums'){
   b.effects.push({type:'tower_aura',color:'#fb923c',x:p.x,y:p.y,r,t:.8,max:.8});
   for(const u of b.units)if(u.hp>0&&!u.garrisonId&&b.areAllies(u.owner,owner)&&distance(u,p)<=r){u.drumBuff=dur;u.bloodlust=Math.max(u.bloodlust||0,dur);}
  }else if(spec.customId==='pact'){
   b.effects.push({type:'tower_aura',color:'#c084fc',x:p.x,y:p.y,r,t:.8,max:.8});
   for(const u of b.units)if(u.hp>0&&!u.garrisonId&&b.areAllies(u.owner,owner)&&distance(u,p)<=r){u.pactBuff=dur;}
  }else{
   // Persistent ground zones: flame, blizzard, overcharge, plague
   b.customZones.push({kind:spec.customId,owner,x:p.x,y:p.y,radius:r,left:dur,pulse:0.15});
   const fxColor={flame:'#fb923c',blizzard:'#38bdf8',overcharge:'#7dd3fc',plague:'#a855f7'}[spec.customId]||'#fde047';
   b.effects.push({type:'tower_aura',color:fxColor,x:p.x,y:p.y,r,t:.7,max:.7});
  }
  b.emit(spec.name);
  return null;
 }
 const row=spec.row;if([5,13].includes(row.id)&&b.pop(owner)>=b.cap(owner))return '补给上限不足';
 f.mana-=spec.cost;
 const nativeSnd={0:'sndSpellLordsJudgement',1:'sndBannerSet',2:'sndBannerSet',4:'sndSpellSummonStoneworms',5:'sndSpellDisentomb',6:'sndBannerSet',8:'sndSpellIceBlastLaunch',9:'sndSpellFrostEnchantment',10:'sndBannerSet',12:'sndSpellTerror',13:'sndSpellDisentomb',14:'sndBannerSet'}[row.id];
 if(nativeSnd)b.effects.push({type:'sound',sound:nativeSnd,volume:.3,x:p.x,y:p.y,t:.2,max:.2});
 // Native ordinary magic is limited by mana, without an invented timed CD.
 const duration=row.time*(row.type===1?1+(bonus[6]||0)/100:1)+(row.id===4?bonus[21]||0:0);
 const cycle=(Timing.StoneWormsEffectClass-2)/30;
 b.magicEffect(row.id===8?'IceBlastEffectClass':spec.fx,p,duration||undefined,{owner,ground:[1,2,6,10,14].includes(row.id),loop:row.type===1||row.id===4,fps:30});
 if(row.type===1||row.id===4){b.zones??=[];b.zones.push({x:p.x,y:p.y,owner,row,left:duration,pulse:row.id===4?cycle:0,cycle:row.id===4?cycle:.5});}
 const banner={1:'BannerHealClass',2:'BannerHeroismClass',6:'BannerBloodlustClass',10:'BannerLiberationClass',14:'BannerDesecrationClass'}[row.id];if(banner)b.magicEffect(banner,p,duration,{owner,loop:true});
 if(row.id===12){b.magicEffect('TerrorFlyingBatEffectClass',p,undefined,{owner});b.magicEffect('TerrorSplashEffectClass',p,undefined,{owner,ground:true});}
 if(row.id===8){b.magicImpacts??=[];b.magicImpacts.push({x:p.x,y:p.y,owner,row,left:(Timing.IceBlastEffectClass-2)/30,bonus});}
 for(const u of b.units){if(u.hp<=0||u.garrisonId||distance(u,p)>(row.id===0?95:row.radius))continue;const ally=b.areAllies(u.owner,owner);
  if(row.id===0&&!ally){let damage=0;for(let i=0;i<members(u);i++)damage+=Math.ceil((row.power/2+Math.random()*(row.power*(1+(bonus[10]||0)/100)-row.power/2))*u.stats.hpPerMember/100);u.hp-=damage*(1-(u.stats.abilities.ShieldWall||0)/100);u.lastDamageOwner=owner;}
  if(row.id===9&&ally){u.enchanted=row.time;u.enchantReduction=row.power/100;}
  if(row.id===12&&!ally&&!u.protected){
   if(living(u)){if(bonus[43]&&Math.random()<bonus[43]/100){convert(b,u,owner);}else if(u.heroic>0){u.heroic=0;u.moraleMode='normal';u.moraleValue=51;}else if(!(u.weakened>0)&&!u.stats.abilities.Discipline){u.weakened=10;u.moraleMode='fear';}}
   else{const d=Math.round(u.maxHp*0.18);u.hp-=d;u.lastDamageOwner=owner;b.effects.push({type:'damage',x:u.x,y:u.y-42,value:d,ranged:true,t:.65,max:.65});}
  }
 }
 if(row.id===5)summon(b,owner,p,'infantry',P.unit('Red','Infantry',2));
 if(row.id===13){const tier=bonus[49]||0,type=tier===2?(Math.random()<.5?'infantry':'magic'):tier===1?'infantry':Math.random()<.5?'archers':'infantry';summon(b,owner,p,type,P.unit('Purple',{archers:'Archers',infantry:'Infantry',magic:'Magic'}[type],tier?2:1));}
 b.emit(spec.name);return null;
}
function convert(b,u,owner){const pos={x:u.x,y:u.y};if(u.garrisonId){b.deploy(u);pos.x=u.x;pos.y=u.y;}u.hp=0;u.noBounty=true;summon(b,owner,pos,u.type);b.magicEffect('TerrorSpellEffectClass',pos,undefined,{owner});}
function ultimate(b,p,owner,declared=false){
 if(!declared){const status=b.spellState('ultimate',owner);if(status.requiresTower)return '占领并修复魔法塔后开始蓄能';if(!status.ready)return '大招正在蓄能';
  if(owner===b.player)b.ultimateCharge=0;else b.factions[owner].ultimateCharge=0;
  const fx='UltimateMessage'+({Green:1,Red:2,Purple:3,Blue:4}[owner])+'Class',duration=Timing[fx]/30;
  b.magicEffect(fx,{x:0,y:0},duration,{owner,type:'declaration'});b.ultimatePending??=[];b.ultimatePending.push({owner,p,left:duration});return null;
 }
 const spec=b.spellSpec('ultimate',owner),enemies=b.units.filter(u=>b.isHostile(u.owner,owner)&&!u.neutral&&u.hp>0),bonus=b.bonusFor(owner);
 if(owner==='Green'){
  const homes=b.owned(owner),home=homes.sort((a,c)=>enemies.reduce((sum,u)=>sum+1/Math.max(1,distance(u,c)),0)-enemies.reduce((sum,u)=>sum+1/Math.max(1,distance(u,a)),0))[0];if(!home)return null;
  // Authentic temporary Lord's Avatar summon: replace any prior lingering Avatar so it can't infinitely stack
  for(const oldAv of b.units)if(oldAv.avatar&&oldAv.owner===owner&&oldAv.hp>0){oldAv.hp=0;oldAv.noBounty=true;b.effects.push({type:'promotion_pillar',x:oldAv.x,y:oldAv.y,owner,t:0.9,max:0.9});}
  const pos=b.nearest({x:home.x,y:home.y+45});
  const u=summon(b,owner,pos,'magic',P.UNITS.find(r=>r.name==='Avatar'));u.avatar=true;u.avatarLife=95;u.avatarMaxLife=95;
  b.magicEffect('SignOfAdventEffectClass',u,undefined,{owner});
 }
 if(owner==='Red'){
  b.meteors??=[];
  for(let i=0;i<30;i++)for(let k=0;k<3;k++){
   const pos=b.nearest({x:Math.random()*b.width,y:Math.random()*b.height}),delay=i*.2+k*.05;
   b.magicEffect('FireballEffectClass',pos,undefined,{owner,delay});b.meteors.push({owner,x:pos.x,y:pos.y,left:delay+(Timing.FireballEffectClass-2)/30});
  }
 }
 if(owner==='Blue'){
  let kill=true;for(const u of enemies){let killed=0;const count=members(u);for(let i=0;i<count;i++){if(kill){killed++;const f=b.factions[owner];if(Math.random()>.5)f.mana=Math.min(500,f.mana+spec.row.power);else f.gold+=spec.row.power;}kill=!kill;}u.hp=Math.max(0,u.hp-killed*u.stats.hpPerMember);b.magicEffect('GrandTransformationEffectClass',u,undefined,{owner});}
 }
 if(owner==='Purple'){
  // Player balance override: half the eligible field squads, rounded down.
  const choices=enemies.filter(u=>!u.garrisonId&&!u.stats.abilities.Mechanism),count=Math.floor(choices.length/2);for(let i=0;i<count;i++){
   const u=choices.splice(Math.floor(Math.random()*choices.length),1)[0];convert(b,u,owner);
  }
 }
 b.emit(spec.name+'已释放');return null;
}
function tick(b,dt){
 for(const declaration of b.ultimatePending||[]){declaration.left-=dt;if(declaration.left<=0)ultimate(b,declaration.p,declaration.owner,true);}b.ultimatePending=(b.ultimatePending||[]).filter(d=>d.left>0);
 for(const impact of b.magicImpacts||[]){impact.left-=dt;if(impact.left>0)continue;for(const u of b.units)if(u.hp>0&&!u.garrisonId&&b.isHostile(u.owner,impact.owner)&&!u.protected&&distance(u,impact)<=impact.row.radius)R.applySlow(u,110,impact.row.time+(impact.bonus[30]||0));b.effects.push({type:'sound',sound:'sndSpellIceBlast',volume:.32,x:impact.x,y:impact.y,t:.2,max:.2});b.magicEffect('IceBlastExplosionClass',impact,undefined,{owner:impact.owner});}b.magicImpacts=(b.magicImpacts||[]).filter(m=>m.left>0);
 for(const z of b.zones||[]){const step=Math.min(dt,z.left);if(z.row.id===4){
   z.pulse-=step;while(z.pulse<=0&&z.left>0){z.pulse+=z.cycle;const damage=Math.ceil(z.row.power/2+Math.random()*z.row.power/2);
    for(const u of b.units)if(u.hp>0&&!u.garrisonId&&b.isHostile(u.owner,z.owner)&&distance(u,z)<=z.row.radius){u.hp-=damage*members(u);u.lastDamageOwner=z.owner;b.knockBack(u,z);}
    for(const n of b.buildings)if(b.isHostile(n.owner,z.owner)&&(!n.ruined||n.captureOwner)&&distance(n,z)**2-50**2<=z.row.radius**2){n.hp-=Math.round(n.maxHp*damage/100);if(n.hp<=0)b.destroy(n);}
    b.magicEffect('StonewormsExplosionEffect',z,undefined,{owner:z.owner});
   }
  }else {z.pulse-=step;let heals=0;while(z.pulse<=0){heals++;z.pulse+=.5;}for(const u of b.units){if(u.hp<=0||u.garrisonId||distance(u,z)>z.row.radius)continue;
   if(!b.areAllies(u.owner,z.owner)){if(z.row.id===14&&b.bonusFor(z.owner)[45]){u.hp-=z.row.power*heals;u.lastDamageOwner=z.owner;}continue;}
   if([1,14].includes(z.row.id)&&!u.stats.abilities.Mechanism){const beforeM=members(u);u.hp=Math.min(u.maxHp,u.hp+z.row.power*heals);if(members(u)>beforeM)b.effects.push({type:'resurrect',owner:z.owner,x:u.x,y:u.y,t:.75,max:.75});if(z.row.id===1){u.poison=0;u.weakened=0;}}
   if(z.row.id===2&&living(u)&&!(u.heroic>0)){u.heroic=10;u.weakened=0;u.moraleMode='heroic';}if(z.row.id===6)u.bloodlust=.55;
   if(z.row.id===10){u.protected=.5;u.frozen=u.poison=u.weakened=u.chilled=u.dreadAura=0;}
  }}z.left-=dt;
 }b.zones=(b.zones||[]).filter(z=>z.left>0);
 for(const m of b.meteors||[]){m.left-=dt;if(m.left>0)continue;const damage=Math.ceil(4+Math.random()*4);
  for(const u of b.units)if(u.hp>0&&!u.garrisonId&&distance(u,m)<=150){u.hp-=damage*members(u);u.lastDamageOwner=m.owner;}
  for(const n of b.buildings)if((!n.ruined||n.captureOwner)&&distance(n,m)**2-50**2<=150**2){n.hp-=Math.round(n.maxHp*(n.owner===m.owner?Math.floor(damage/2):damage)/100);if(n.hp<=0)b.destroy(n);}
  b.magicEffect('FireBallExplosionClass',m,undefined,{owner:m.owner});b.magicEffect('CraterFromExplosionClass',m,7,{ground:true,static:true,owner:m.owner});
 }b.meteors=(b.meteors||[]).filter(m=>m.left>0);
 // Tick expanded faction spell zones (flame, blizzard, overcharge, plague)
 for(const z of b.customZones||[]){
  z.left-=dt;z.pulse-=dt;
  if(z.pulse<=0&&z.left>0){
   z.pulse=0.65;
   const col={flame:'#f97316',blizzard:'#38bdf8',overcharge:'#60a5fa',plague:'#a855f7'}[z.kind]||'#fde047';
   b.effects.push({type:'tower_aura',color:col,x:z.x,y:z.y,r:z.radius*0.82,t:.65,max:.65});
   if(z.kind==='overcharge'){
    for(const u of b.units)if(u.hp>0&&!u.garrisonId&&b.areAllies(u.owner,z.owner)&&distance(u,z)<=z.radius)u.overchargeBuff=Math.max(u.overchargeBuff||0,1.2);
   }else{
    for(const u of b.units){
     if(u.hp<=0||u.garrisonId||!b.isHostile(u.owner,z.owner)||distance(u,z)>z.radius)continue;
     if(z.kind==='flame'){const d=Math.round(14+u.maxHp*0.045);u.hp-=d;u.lastDamageOwner=z.owner;}
     else if(z.kind==='blizzard'){const d=Math.round(10+u.maxHp*0.03);u.hp-=d;u.lastDamageOwner=z.owner;if(!u.protected)R.applySlow(u,55,2.2);}
     else if(z.kind==='plague'){const d=Math.round(13+u.maxHp*0.042);u.hp-=d;u.lastDamageOwner=z.owner;u.weakened=Math.max(u.weakened||0,2.2);}
    }
    if(z.kind==='flame'){
     for(const n of b.buildings)if(b.isHostile(n.owner,z.owner)&&!n.ruined&&distance(n,z)<=z.radius+35){n.hp-=Math.round(n.maxHp*0.032);if(n.hp<=0)b.destroy(n);}
    }
   }
  }
 }
 b.customZones=(b.customZones||[]).filter(z=>z.left>0);
}
const api={cast,ultimate,tick};if(typeof module!=='undefined')module.exports=api;else root.SpellRuntime=api;
})(typeof window!=='undefined'?window:globalThis);

