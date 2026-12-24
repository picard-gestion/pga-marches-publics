'use strict';
// Second parcours des données publiques. Aucune pièce, coordonnée ou préférence.
const fs=require('node:fs'),path=require('node:path');
const key=x=>String(x?.['#text']??x??'').trim().replace(/^lot[ -]*/i,'').replace(/^0+(?=\d)/,'').toUpperCase();
const nums=r=>new Set(r.lots.map(l=>key(l.no)).filter(Boolean));
function verifierBrut(raw,r){
 if(raw.idweb!==r.id)throw Error('Identifiant BOAMP altéré');
 const doc=typeof raw.donnees==='string'?JSON.parse(raw.donnees):raw.donnees;
 const eu=doc?.EFORMS?.ContractNotice?.['cac:ProcurementProjectLot'];
 const blocs=eu??(doc?.FNSimple??doc?.MAPA)?.initial?.lots?.lot;
 if(blocs==null)return;
 const source=[blocs].flat();
 if(!source.length)return;
 if(source.length!==r.lots.length)throw Error('Nombre de lots différent de la source '+r.id);
 for(const [i,l] of source.entries()){
  const ref=eu?l?.['cac:ProcurementProject']?.['cbc:ID']:l?.numLot;
  const no=key(ref);
  if((!eu||source.length>1)&&/^(?:lot[ -]*)?\d{1,3}[a-z]?$/i.test(String(ref?.['#text']??ref).trim())&&key(r.lots[i].no)!==no)
   throw Error('Numéro de lot différent de la source '+r.id);
 }
}
function comparer(ancien,flux){
 const avant=new Map((ancien?.rows||[]).map(r=>[r.id,r])),vus=new Set();
 const alertes=[],perdus=[];
 for(const r of flux.rows){
  if(!r.id||vus.has(r.id)||!r.lots?.length)throw Error('Avis absent, répété ou vide');
  vus.add(r.id);
  const a=avant.get(r.id),motifs=[];
  if(a&&!r.clos&&!a.clos){
   const ids=nums(r);
   if(a.lots.length>r.lots.length||[...nums(a)].some(n=>!ids.has(n)))motifs.push('lots');
   if(a.deadline!==r.deadline)motifs.push('date');
   if(a.version!==r.version)motifs.push('version');
   const anciennes=new Map(a.lots.map(l=>[key(l.no),l]));
   for(const [i,l] of r.lots.entries()){
    const prev=anciennes.size===a.lots.length?anciennes.get(key(l.no)):a.lots[i];
    if(!prev)continue;
    if(prev.document!==l.document)motifs.push('acces');
    if(prev.deadline!==l.deadline)motifs.push('date');
    if(prev.name!==l.name)motifs.push('intitule');
   }
  }
  if(motifs.length)alertes.push([r.id,[...new Set(motifs)]]);
 }
 for(const [id,r] of avant)if(!vus.has(id)&&!r.clos&&[r,...r.lots].some(x=>Date.parse(x.deadline)>flux.stamp))perdus.push(id);
 return {alertes,perdus};
}
// Requête indépendante, sans le filtre de diffusion de la collecte principale.
async function recenser(flux){
 const projet=flux.source==='approch',champ=projet?'code':'idweb';
 const date=new Date(flux.stamp).toISOString().slice(0,10);
 const where=projet?"(date_previsionnelle_de_publication >= '"+date+"' or date_cible_de_remise_des_offres >= '"+date+"')":
  "(nature='APPEL_OFFRE' and datelimitereponse >= '"+date+"') or (nature='RECTIFICATIF' and dateparution >= '"+new Date(flux.stamp-30*86400000).toISOString().slice(0,10)+"')";
 const url=flux.origine.replace(/records$/,'exports/json')+'?'+new URLSearchParams({where,select:champ,limit:-1});
 for(let essai=0;essai<2;essai++){
  try{
   const rep=await fetch(url,{signal:AbortSignal.timeout(60000),redirect:'error'});
   if(!rep.ok)throw Error('lecture');
   const brut=await rep.json();
   if(!Array.isArray(brut)||!brut.length)throw Error('vide');
   const attendus=new Set(brut.map(r=>(projet?'P':'')+r[champ]));
   if(attendus.size!==brut.length||[...attendus].some(x=>!(projet?/^P\d+$/:/^\d+-\d+$/).test(x)))throw Error('incomplet');
   const recus=new Set(flux.rows.map(r=>r.id));
   const absents=[...attendus].filter(id=>!recus.has(id));
   if(absents.length&&!essai)continue;
   return {lus:attendus.size,absents};
  }catch{if(essai)return {indisponible:true}}
 }
}
async function verifierHoraire(b,request=fetch){
 const a=b.rows.find(x=>x.id==='26-118379');
 if(!a||a.clos||a.published!=='2026-12-08'||a.version||a.parent||a.change||a.updated||
   !/k[eé]lonia/i.test(a.title)||a.lots.map(l=>l.no).join(',')!=='1,2,3,4,5,6'||
   Date.parse(a.deadline)!==Date.parse('2027-02-19T12:00Z')||
   a.lots.some(l=>l.deadline&&Date.parse(l.deadline)!==Date.parse(a.deadline))||
   b.rows.some(r=>r.parent===a.id&&!r.clos))return null;
 const url='https://marches-publics.regionreunion.com/index.php/entreprise/consultation/506643?orgAcronyme=u6i';
 let statut='indisponible';
 try{
  const rep=await request(url,{signal:AbortSignal.timeout(16000),redirect:'error'});
  if(!rep.ok)throw Error('Profil');
  const texte=(await rep.text()).replace(/<[^>]*>/g,' ').replace(/&nbsp;|\s+/gi,' ').replace(/\s+/g,' ');
  const m=texte.match(/limite de remise des plis.{0,80}?(\d\d\/\d\d\/\d{4} \d\d:\d\d)/i);
  if(m&&texte.includes('2026-DBP-0363'))statut=m[1]==='19/02/2027 12:00'?'midi':'modifie';
 }catch{}
 a.horaireRegionModifie=statut==='modifie';
 a.uncertain=true;
 for(const l of a.lots)l.dateAConfirmer=true;
 if(statut==='midi'){
  a.deadlineBOAMP=a.deadline;
  a.deadline='2027-02-19T12:00:00+04:00';
  for(const l of a.lots)if(l.deadline)l.deadline=a.deadline;
 }
 return {id:a.id,statut,url,heureAConfirmer:true};
}
function autotest(){
 const a={id:'10-11',lots:[{no:'1'},{no:'2'}],deadline:'2030-01-01'},b={...a,lots:[{no:'1'}]};
 const test=comparer({rows:[a]},{stamp:1,rows:[b]});
 if(!test.alertes[0]?.[1].includes('lots')||comparer({rows:[a]},{stamp:1,rows:[]}).perdus.length!==1)throw Error('Autotest historique');
 const brut={idweb:a.id,donnees:{MAPA:{initial:{lots:{lot:[{numLot:'01'},{numLot:'2'}]}}}}};
 verifierBrut(brut,a);
 let detecte=false;try{verifierBrut(brut,b)}catch{detecte=true}
 if(!detecte)throw Error('Autotest source');
}
async function bilan(dir,b,a,lire=recenser){
 autotest();
 const cas={id:'26-118379',title:'Kélonia',published:'2026-12-08',deadline:'2027-02-19T12:00:00Z',lots:Array.from({length:6},(_,i)=>({no:String(i+1)}))};
 const copie=structuredClone(cas);
 const page=async()=>({ok:true,text:async()=>'2026-DBP-0363 · Date et heure limite de remise des plis : 19/02/2027 12:00'});
 await verifierHoraire({rows:[copie]},page);
 if(copie.deadline!=='2027-02-19T12:00:00+04:00'||copie.lots.length!==6||await verifierHoraire({rows:[{...cas,version:'02'}]},page)!==null)
  throw Error('Autotest heure de remise et rectificatif');
 let ancien;
 try{ancien=JSON.parse(fs.readFileSync(path.join(dir,'boamp.json'),'utf8'))}catch{}
 if(b.stamp!==a.stamp)throw Error('Relevés décalés');
 const [boamp,approch]=await Promise.all([lire(b),lire(a)]);
 const horaire=await verifierHoraire(b);
 const {alertes,perdus}=comparer(ancien,b);
 const indisponibles=[...(b.national?.indisponible||!b.national?['TED']:[]),
  ...['portails','territoires'].filter((k,i)=>b[k]?.stat?.length!==[10,6][i]||b[k].stat.some(s=>s.erreur))];
 if(horaire&&horaire.statut!=='midi')indisponibles.push('Horaire régional à revoir');
 const resume={version:1,stamp:b.stamp,precedent:ancien?.stamp||null,boamp,approch,indisponibles,perdus,alertes,horaire,
  lots:b.rows.reduce((n,r)=>n+r.lots.length,0),avis:b.rows.length,projets:a.rows.length,autotest:true};
 if(boamp.indisponible||approch.indisponible||boamp.absents?.length||approch.absents?.length||indisponibles.length||perdus.length||alertes.length)
  console.warn('::warning::Contrôle à examiner · voir le rapport de collecte');
 const compact={...resume,alertes:alertes.length,perdus:perdus.length,boamp:{...boamp,absents:boamp.absents?.length},approch:{...approch,absents:approch.absents?.length}};
 b.controle=compact;
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,'controle.json'),JSON.stringify(resume,null,1)+'\n');
 console.log('Contrôle croisé',JSON.stringify(compact));
 return resume;
}
module.exports={bilan,comparer,verifierBrut,autotest,recenser,verifierHoraire};
if(require.main===module)autotest();
