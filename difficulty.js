/* Consolidated single Nightmare difficulty: full tactical AI with fair economy rules. */
(function(root){
'use strict';
const nightmare={
 label:'噩梦',
 techLead:0,
 rankCap:3,
 initialCastle:1,
 pacing:[2,3,5,9],
 opening:6.5,
 decision:0.6,
 recruitEvery:1.15,
 recruitBurst:3,
 attackRatio:1.0,
 reinforcementRadius:290,
 minWave:2,
 upgradeAt:28,
 three:600,
 two:990,
 huntOgres:true,
 treasureBias:195,
 chestRatio:1.15,
 openingArmy:2,
 armyFirst:true,
 upgradeChance:0.65,
 lootUpgradeChance:0.7,
 counterWeight:1.45,
 tacticalLevel:4,
 spellEvery:0.85,
 towerChance:0.28,
 initialAIGold:0,
 initialAIMana:0,
 typeWeights:[4,4,4,3,4,4,4],
 summary:'统一噩梦难度：全兵种混编、战损评估、协同突袭、精准施法与弱势联手制衡'
};
const modes={nightmare};
function get(){return nightmare;}
function stars(seconds){return seconds<=nightmare.three?3:seconds<=nightmare.two?2:1;}
function enemyBonus(name,playerBonus,original={}){const out={...original};for(let type=0;type<5;type++)out[type]=Math.max(0,playerBonus[type]||0);return out;}
const api={modes,get,stars,enemyBonus,order:['nightmare']};
if(typeof module!=='undefined')module.exports=api;else root.Difficulty=api;
})(typeof window!=='undefined'?window:globalThis);
