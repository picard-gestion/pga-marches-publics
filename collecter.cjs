'use strict';
// Aucune liste d'entreprises ou de destinataires. Le résultat ne dépend d'aucun profil.
const fs=require('node:fs'),path=require('node:path');
const sources=[
 ['boamp','https://www.boamp.fr/api/explore/v2.1/catalog/datasets/boamp/records','dateparution','idweb','DILA · BOAMP'],
 ['approch','https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/projets-dachats-publics/records','date_previsionnelle_de_publication','code','DAE · APProch']
];
const jour=n=>new Date(n).toISOString().slice(0,10),pause=ms=>new Promise(r=>setTimeout(r,ms));
async function get(url){
 for(let attempt=0;;attempt++){
  try{
   const r=await fetch(url,{signal:AbortSignal.timeout(60000),redirect:'error'});
   if(!r.ok)throw Error('HTTP '+r.status);
   const v=await r.json();
   if(!Array.isArray(v.results)||!Number.isInteger(v.total_count))throw Error('Réponse incomplète');
   return v;
  }catch(e){if(attempt>=3)throw e;await pause(1500*2**attempt)}
 }
}
// Au-delà de la fenêtre d'offset de la plateforme, reprendre au dernier jour lu.
async function pages(i,where,consume,request=get){
 const [,base,day,id]=sources[i],seen=new Set();
 let total=null,offset=0,apres='',dernier='',dansJour=0;
 for(;;){
  const filter=apres?'('+where+") and "+day+" >= '"+apres+"'":where;
  const url=base+'?'+new URLSearchParams({where:filter,order_by:day+' asc,'+id+' asc',limit:100,offset});
  const data=await request(url);
  if(total===null)total=data.total_count;
  if(seen.size+data.total_count-offset!==total||!data.results.length&&seen.size<total)throw Error('Source modifiée ou page manquante · '+[i,seen.size,total,offset,data.total_count,data.results.length].join('/'));
  for(const x of data.results){
   const key=String(x[id]),date=String(x[day]).slice(0,10);
   if(!x[id]||seen.has(key)||!/^\d{4}-\d\d-\d\d$/.test(date)||date<dernier)throw Error('Ordre ou identifiant invalide · '+key);
   dansJour=date===dernier?dansJour+1:1;dernier=date;
   seen.add(key);consume(x);
  }
  if(seen.size===total)return total;
  if(seen.size>total)throw Error('Total incohérent');
  offset+=data.results.length;
  if(offset>=9800){
   if(dansJour>=9800)throw Error('Fenêtre journalière saturée, publication suspendue');
   apres=dernier;offset=dansJour;
  }
 }
}
// Export en flux. Comparer à un comptage indépendant et refuser tout résultat tronqué.
async function exportComplet(i,where,consume){
 const [,base,,id]=sources[i];
 const count=await get(base+'?'+new URLSearchParams({where,limit:1,select:id}));
 const url=base.replace(/records$/,'exports/jsonl')+'?'+new URLSearchParams({where,limit:-1});
 const r=await fetch(url,{signal:AbortSignal.timeout(240000),redirect:'error'});
 if(!r.ok)throw Error('Export HTTP '+r.status);
 const ids=new Set();
 const reader=require('node:readline').createInterface({input:require('node:stream').Readable.fromWeb(r.body),crlfDelay:Infinity});
 for await(const line of reader){
  if(!line.trim())continue;
  const row=JSON.parse(line),key=String(row[id]);
  if(!row[id]||ids.has(key))throw Error('Identifiant manquant ou répété');
  ids.add(key);consume(row);
 }
 if(ids.size!==count.total_count)throw Error('Export '+ids.size+' sur '+count.total_count);
 return ids.size;
}
async function collect(i,now,lecture,request=get){
 const [source,base,,,producteur]=sources[i],today=jour(now-86400000);
 const depuis=jour(now-60*86400000);
 // Les consultations en deux étapes peuvent n'indiquer que la date de candidature par lot.
 const sansRemise="(datelimitereponse is null and (datefindiffusion >= '"+today+"' or dateparution >= '"+depuis+"'))";
 // Un report eForms peut être décrit dans le texte sans actualisation des champs de date.
 const modifies="(datefindiffusion >= '"+today+"' or (dateparution >= '"+depuis+"' and search(donnees, 'ChangeDescription')))";
 const where=i?"(date_previsionnelle_de_publication >= '"+today+"' or date_cible_de_remise_des_offres >= '"+today+"')":
  "(nature='APPEL_OFFRE' and (datelimitereponse >= '"+today+"' or "+sansRemise+" or "+modifies+")) or (nature='RECTIFICATIF' and dateparution >= '"+depuis+"')";
 const avis=new Map(),sansRemiseRecents=new Set();
 function add(raw){
  const x=lecture(raw,i);
  if(!x?.id||!x.lots?.length)throw Error('Fiche sans identifiant ou lots');
  if(!i&&request===get)require('./controle.cjs').verifierBrut(raw,x);
  if(!i&&x.change&&!x.parent&&Date.parse(x.deadline)<now&&
     /(?:date limite|report|remise des (?:offres|plis)|prolongation)/i.test(x.change)){
    x.uncertain=true;
    for(const l of x.lots)if(Date.parse(l.deadline||x.deadline)<now)l.dateAConfirmer=true;
  }
  // La fin de diffusion sert au tri des avis sans échéance et ne devient jamais une date de dépôt.
  if(!i&&raw.nature==='APPEL_OFFRE'&&!raw.datelimitereponse&&raw.datefindiffusion&&raw.datefindiffusion<today)
   for(const l of x.lots)if(!l.deadline)l.diffusionTerminee=true;
  if(!i&&raw.nature==='APPEL_OFFRE'&&raw.datelimitereponse==null&&raw.dateparution>=depuis)sansRemiseRecents.add(x.id);
  avis.set(x.id,x);
 }
 let total;
 if(request===get){
  try{total=await exportComplet(i,where,add)}
  catch(e){console.warn(source,e.message,'· reprise par pages');avis.clear();sansRemiseRecents.clear()}
 }
 if(total==null)total=await pages(i,where,add,request);
 if(!total)throw Error('Aucun avis, vérifier la source');
 if(i&&request===get){
  const q="date_cible_de_remise_des_offres >= '"+today+"'";
  const attendu=await get(base+'?'+new URLSearchParams({where:q,limit:1,select:'code'}));
  const retenus=[...avis.values()].filter(x=>x.cible>=today);
  if(retenus.length!==attendu.total_count)throw Error('Écart sur les projets avec remise prévisionnelle');
  console.log('Contrôle APProch · '+retenus.length+' projets avec remise cible sur '+attendu.total_count+' · '+retenus.filter(x=>!x.forecast||x.forecast<today).length+' sans publication future indexée');
 }
 const parents=new Set();
 if(!i){
  if(request===get){
   // Contre-comptage indépendant de la sélection principale pour ne pas perdre les procédures sans date d’offre.
   const filtre="nature='APPEL_OFFRE' and dateparution >= '"+depuis+"' and datelimitereponse is null";
   const attendu=await get(base+'?'+new URLSearchParams({where:filtre,limit:1,select:'idweb'}));
   const sansDate=[...sansRemiseRecents].map(id=>avis.get(id));
   if(sansDate.length!==attendu.total_count)throw Error('Écart sur les consultations sans date de remise : '+sansDate.length+'/'+attendu.total_count);
   console.log('Contrôle BOAMP · '+sansDate.length+' avis sans remise indexée sur '+attendu.total_count+' · '+sansDate.filter(x=>x.lots.some(l=>l.candidature)).length+' avec date de candidature');
  }
  const traites=new Set(),clos=new Set();
  // Reports vérifiés sur les profils acheteurs, même si la date indexée a expiré.
  const reports=now<Date.parse('2027-01-12T10:00:00+01:00')?['26-105576']:[];
  let ids=reports.filter(x=>!avis.has(x));
  for(;;){
   for(const x of avis.values())if(/^\d\d-\d+$/.test(x.parent)&&!avis.has(x.parent))parents.add(x.parent);
   const lot=[...new Set([...ids,...parents])].filter(x=>!traites.has(x)&&!avis.has(x)).slice(0,40);
   if(!lot.length)break;
   lot.forEach(x=>traites.add(x));
   const q="idweb in ("+lot.map(x=>"'"+x+"'").join(',')+")";
   const d=await request(base+'?limit=40&where='+encodeURIComponent(q));
   if(d.total_count!==d.results.length)throw Error('Parents incomplets');
   for(const r of d.results)if(lot.includes(r.idweb)){
    if(r.nature==='APPEL_OFFRE'||r.nature==='RECTIFICATIF')add(r);
    else clos.add(r.idweb);
   }
  }
  for(const x of avis.values())if(x.parent){
   const chain=new Set([x.id]);let id=x.parent;
   while(avis.get(id)?.parent&&!chain.has(id)){chain.add(id);id=avis.get(id).parent}
   if(clos.has(id))x.clos=true;
   else if(avis.has(id)&&!chain.has(id))x.parent=id;
   else x.uncertain=true;
  }
  for(const id of clos)parents.delete(id);
  for(const x of avis.values())if(x.lots.some(l=>l.diffusionTerminee)&&x.lots.every(l=>l.diffusionTerminee||Date.parse(l.deadline)<now)&&!parents.has(x.id))x.clos=true;
 }
 const rows=[...avis.values()].sort((a,b)=>a.id.localeCompare(b.id));
 return {version:1,source,producteur,licence:'Licence Ouverte 2.0',origine:base,stamp:now,total,unlinked:[...parents].filter(x=>!avis.has(x)).length,count:rows.length,rows};
}
function publier(dir,flux){
 const dest=path.join(dir,flux.source+'.json');
 const {rows,...meta}=flux;
 const s=JSON.stringify(meta).slice(0,-1)+',"rows":[\n'+rows.map(x=>JSON.stringify(x)).join(',\n')+'\n]}\n';
 if(Buffer.byteLength(s)>47000000)throw Error('Découpage du flux nécessaire');
 if(JSON.parse(s).rows.length!==flux.count)throw Error('Écriture incomplète');
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(dest+'.tmp',s);fs.renameSync(dest+'.tmp',dest);
 console.log(flux.source,flux.total,'publications',flux.count,'fiches avec parents',flux.unlinked,'liens non retrouvés',Buffer.byteLength(s),'octets');
}
async function main(reprise=false){
 const lire=require('./lecture.cjs'),now=Date.now();
 const national=require('./national.cjs'),dir=process.argv[2]||'donnees';
 const profiles=require('./profils.cjs'),run=profiles.scan().catch(()=>null);
 const territoires=require('./territoires.cjs'),regions=territoires.scan().catch(()=>({}));
 const ted=national.scan(now).catch(e=>{console.warn('TED indisponible',e.message);return null});
 const b=await collect(0,now,(r,i)=>national.enrich(lire(r,i),r)),a=await collect(1,now,lire);
 const raw=await ted;
 if(raw)try{
  const c=structuredClone(b.rows),supp=national.join(c,raw,now);
  if(Buffer.byteLength(JSON.stringify({...b,rows:c,national:supp}))>46500000)throw Error('Volume TED excessif');
  b.rows=c;b.national=supp;console.log('TED',supp.stats);
 }catch(e){console.warn('TED non intégré',e.message)}
 if(!b.national){b.national={indisponible:true};console.log('::warning::TED incomplet, relevé BOAMP et APProch conservé')}
 let previous,precedent;
 try{const ancien=JSON.parse(fs.readFileSync(path.join(dir,'boamp.json'),'utf8'));previous=ancien.portails;precedent=ancien.territoires}catch{}
 try{
  const c=structuredClone(b.rows),t=structuredClone(b.national);
  const portails=profiles.project(c.concat(t.rows||[]),await run||[],now,previous);
  if(Buffer.byteLength(JSON.stringify({...b,rows:c,national:t,portails}))>46500000)throw Error('Volume des liens excessif');
  b.rows=c;b.national=t;b.portails=portails;
 }catch(e){console.log('::warning::Index acheteurs indisponible · '+e.message.slice(0,100))}
 try{
  const supplement=territoires.assembler(b.rows.concat(b.national.rows||[],b.portails?.rows||[]),await regions,now,precedent);
  if(Buffer.byteLength(JSON.stringify({...b,territoires:supplement}))>46800000)throw Error('Volume territorial excessif');
  b.territoires=supplement;
  for(const s of supplement.stat)console.log(s.k,s.total,'lus',s.communs,'rapprochés',s.ajouts,'compléments',s.erreur?'lecture en échec':'');
 }catch(e){console.warn('::warning::Index territorial indisponible',e.message.slice(0,90))}
 const audit=await require('./controle.cjs').bilan(dir,b,a);
 if(audit.boamp.absents?.length||audit.approch.absents?.length){
  if(!reprise)return main(true);
  console.warn('::warning::Écarts persistants après deuxième collecte');
 }
 publier(dir,b);publier(dir,a);
}
module.exports={sources,pages,collect,publier};
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});
