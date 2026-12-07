/* Original audio assets with rich unit, combat, spell, morale, and faction ultimate cues. */
(function(root){
'use strict';
const clips=new Map(),recent=new Map(),voices=new Set(),heard=new Set(),moraleHeard=new Map(),frozenHeard=new Set();
let enabled=false,context=null,music=null,musicKind='',lastBattle=null;

const pick=arr=>arr[Math.floor(Math.random()*arr.length)];

function clip(name){
 if(!clips.has(name)){
  clips.set(name,fetch('assets/takeover/audio/'+name+'.mp3')
   .then(r=>{if(!r.ok)throw Error('Missing original sound');return r.arrayBuffer();})
   .then(b=>context.decodeAudioData(b))
   .catch(()=>null));
 }
 return clips.get(name);
}

function play(name,volume=.26){
 if(!enabled||!name)return;
 const now=performance.now();
 if(now-(recent.get(name)||-Infinity)<95||voices.size>=10)return;
 recent.set(name,now);
 clip(name).then(buffer=>{
  if(!buffer||!enabled||performance.now()-now>380||voices.size>=10)return;
  const source=context.createBufferSource(),gain=context.createGain();
  source.buffer=buffer;gain.gain.value=volume;
  source.connect(gain);gain.connect(context.destination);
  voices.add(source);
  source.onended=()=>voices.delete(source);
  source.start();
 });
}

function dispatchSound(units){
 if(!units||!units.length)return 'sndSendSoldiers';
 if(units.length>=3)return 'sndSendCrowd';
 const u=units[0];
 if(u.type==='siege')return 'sndSendSiege';
 if(u.stats?.abilities?.Mechanism)return 'sndSendBots';
 if(u.record?.name==='Dragon Lancers'||u.record?.name==='FrostVanguard')return 'sndSendReptiles';
 if(u.type==='cavalry')return 'sndSendHorses';
 return 'sndSendSoldiers';
}

function deathSound(e){
 if(e.color==='Gray')return 'sndDeadOgre';
 if(e.unitType==='siege')return 'sndDeadSiege';
 if(e.mechanism)return 'sndDeadBot';
 if(e.unitName==='Dragon Lancers'||e.unitName==='FrostVanguard')return 'sndDeadReptile';
 if(e.unitType==='cavalry')return pick(['sndDeadHorse1','sndDeadHorse2']);
 if(e.color==='Purple'||e.undead)return pick(['sndDeadUndead1','sndDeadUndead2']);
 return pick(['sndDeadMan1','sndDeadMan2','sndDeadMan3']);
}

function ultimateSound(owner){
 return {
  Green:'sndUltimateDeclareAvatar',
  Red:'sndUltimateDeclareCataclysm',
  Blue:'sndUltimateDeclareTransformation',
  Purple:'sndUltimateDeclareUndead'
 }[owner]||'sndUltimateDeclaration';
}

function setEnabled(value){
 enabled=!!value;
 if(enabled){
  context??=new (root.AudioContext||root.webkitAudioContext)();
  context.resume().catch(()=>{});
  for(const key of [
   'sndButtonClick','sndWindowClose','sndSendSoldiers','sndSendHorses','sndSendSiege','sndSendBots','sndSendCrowd',
   'sndChestGold','sndChestOpen','sndAttackOgre','sndAttackSword1','sndAttackSword2','sndAttackBow1','sndAttackGun1',
   'sndAttackMagic1','sndAttackSiege','sndUnitHeroic','sndUnitFeared','sndUnitFrozen','sndSquadLevelUp',
   'sndBannerSet','sndDestructionStronghold','sndUltimateDeclaration'
  ])clip(key);
 }else{
  music?.pause();
  for(const v of voices){try{v.stop();}catch{}}
  voices.clear();
 }
 return enabled;
}

function tick(b,playing){
 if(!enabled)return;
 if(lastBattle!==b){lastBattle=b;heard.clear();moraleHeard.clear();frozenHeard.clear();}
 const kind=playing?'musicGameplayClass':'musicMenuClass';
 if(kind!==musicKind){
  music?.pause();
  music=new Audio('assets/takeover/audio/'+kind+'.mp3');
  music.loop=true;music.volume=.12;musicKind=kind;
 }
 if(music.paused)music.play().catch(()=>{});
 if(!b)return;

 for(const e of b.effects||[]){
  if(e.id==null||heard.has(e.id))continue;
  heard.add(e.id);
  if(e.sound)play(e.sound,e.volume??.25);
  else if(e.type==='treasure'){play('sndChestOpen',.26);play('sndChestGold',.28);}
  else if(e.type==='collapse')play('sndDestructionStronghold',.34);
  else if(e.type==='capture')play('sndBannerSet',.3);
  else if(e.type==='declaration'){play('sndUltimateDeclaration',.34);play(ultimateSound(e.owner),.38);}
  else if(e.type==='death')play(deathSound(e),.2);
 }

 const alive=new Set();
 for(const u of b.units||[]){
  alive.add(u.id);
  const mode=MoraleRuntime.status(u);
  if(moraleHeard.get(u.id)!==mode){
   moraleHeard.set(u.id,mode);
   const sound=MoraleRuntime.art[mode]?.sound;
   if(sound)play(sound,.26);
  }
  if(u.frozen>0){
   if(!frozenHeard.has(u.id)){frozenHeard.add(u.id);play('sndUnitFrozen',.24);}
  }else{
   frozenHeard.delete(u.id);
  }
 }
 for(const id of moraleHeard.keys())if(!alive.has(id)){moraleHeard.delete(id);frozenHeard.delete(id);}
 if(heard.size>2000){
  const keep=new Set((b.effects||[]).map(e=>e.id));
  for(const id of heard)if(!keep.has(id))heard.delete(id);
 }
}

root.NativeAudio={play,setEnabled,tick,dispatchSound};
})(window);
