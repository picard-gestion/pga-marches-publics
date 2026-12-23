'use strict';
const {catalogue,norm,categories}=require('./profils.cjs');
const sources={
 pf:'https://www.service-public.pf/dsp/appels-doffres/',
 wf:'https://www.wallis-et-futuna.gouv.fr/Publications/Appels-d-offres-Avis-d-attribution-des-marches',
 sb:'https://v2.marches-securises.fr/entreprise/?module=liste_consultations&r=Saint-Barthelemy_977_20261202W2_01',
 sm:'https://www.com-saint-martin.fr/offres_publiques/marches_publics'
};
const clean=s=>String(s).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&(?:nbsp|#160);/g,' ').replace(/&(?:#039|rsquo|#x27);/gi,'’').replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
const mois='janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre'.split(' ');
function date(t,z){
 const m=norm(t).match(/(\d{1,2}) ([a-z]+) (20\d\d) (?:a )?(\d{1,2}) ?h? ?(\d\d)\b/);
 if(!m)return '';
 const pad=x=>String(x).padStart(2,'0'),v=m[3]+'-'+pad(mois.indexOf(m[2])+1)+'-'+pad(m[1])+'T'+pad(m[4])+':'+m[5]+':00'+z;
 return Number.isFinite(Date.parse(v))?v:'';
}
function parse(k,s){
 let data=[];
 if(k==='pf'){
  for(const block of s.split(/<b>\s*OBJET\s*<\/b>/i).slice(1)){
   const txt=clean(block.slice(0,3200)),name=clean(block.split('</p>')[0]).replace(/^:\s*/,'');
   const due=date(txt.match(/DATE ET HEURE LIMITES?[^()]{0,135}\(heure de Papeete\)/i)?.[0],'-10:00');
   const url=block.match(/href="(https:\/\/www\.service-public\.pf\/dsp\/wp-content\/uploads\/[^"]+)"/i)?.[1];
   if(name&&due&&url)data.push({name,due,url,rect:/rectificatif/i.test(txt.split('DATE ET HEURE')[0])});
  }
 }
 if(k==='wf'){
  for(const b of clean(s).split(/Avis de marché\s*:/i).slice(1)){
   const ref=b.match(/Référence\s*:\s*([\w.-]+)/i)?.[1],due=date(b.match(/Date limite de réception des offres\s*:[^()]{0,85}\(heure de Wallis\)/i)?.[0],'+12:00');
   if(ref&&due)data.push({name:b.split(/L['’]Administration|Référence\s*:/i)[0].trim(),ref,due,url:sources.wf});
  }
 }
 if(k==='sm'){
  for(const a of s.matchAll(/href="(\/offres_publiques\/marches_publics\/mp_(\d+-\d+))">([\s\S]*?)<\/a>/gi))data.push({ref:a[2],url:new URL(a[1],sources.sm).href,name:clean(a[3].match(/<h2>(.*?)<\/h2>/)?.[1]||''),jour:date(clean(a[3]).match(/Date limite de réponse\s*:\s*(\d+ \S+ 20\d\d)/i)?.[1]+' à 12h00','-04:00').slice(0,10)});
 }
 if(k==='sb'){
  const t=clean(s).split('Saint-Barthelemy_977_20261202W2_01')[1]?.split('Télécharger')[0]||'';
  const due=date(t.match(/Date de clôture[^()]{1,85}\(heure locale du pouvoir adjudicateur\)/i)?.[0],'-04:00');
  if(due&&t.includes('26MA09')&&t.includes('977 Saint-Barthélemy'))data.push({ref:'26MA09',name:'Habillage de trois bâtiments préfabriqués de l’IME de l’Anse des Cayes',due,url:sources.sb});
 }
 if(!data.length)throw Error('Aucune fiche lisible');
 return data;
}
function lotsNC(x){
 const t=x.objet.split('Type de prix ')[1];
 if(t)return [...t.matchAll(/(?:^| )(\d{2}[A-Z]?) (.+?) (?:Forfait|BPU, (?:DETRM|DE))(?= |$)/g)].map(m=>m[1]+' · '+m[2]);
 if(x.key==='3637')return x.objet.split(/LOT (?=\d+ )/).slice(1).map(l=>l.replace(/; *$/,'').replace(/^(\d+) /,'$1 · '));
 return [];
}
// Synthèse des faits utiles uniquement. Les textes, noms de contacts, pièces et pages restent chez l'acheteur.
const lieux={nc:['988','Nouvelle-Calédonie','Marchés publics NC'],gp:['971','Guadeloupe','eGuadeloupe'],pf:['987','Polynésie française','Santé Polynésie'],wf:['986','Wallis-et-Futuna','Administration de Wallis-et-Futuna'],sm:['978','Saint-Martin','Collectivité de Saint-Martin'],sb:['977','Saint-Barthélemy','Collectivité de Saint-Barthélemy']};
const termes='adduction|ravalement|électrification|réseaux|étanchéité|études|énergie|eau potable|refroidissement|froid|photovoltaïque|faux plafond|gros œuvre|fondations|peintures|menuiserie aluminium|menuiserie bois|ascenseur|revêtements|sols|dalle|dallage|charpente|chaussée|chaussées|fluide|sanitaires|courants forts|courants faibles|assistance à maîtrise|médical|contrôle technique|poste électrique|quai|gradins|cuisine|parking|vestiaires|plafond|façades|frigorifiques|isothermes|alimentation|passerelle|réseau|clôture|talus|étanchéité|réhabilitation|logement|maîtrise d’œuvre|éclairage|bâtiments préfabriqués'.split('|');
const geo=['Ouvéa','Djeouni','Wagueta','Fayaoué','Nouméa','Maré','Normandie','Kaméré','Taravao','Tiputa','Mata’Utu','Bourail','Ducos','Anse des Cayes','Saint-Martin','Wallis','Futuna','Païta','Lifou','Moindou','Mont-Dore','Papeete','Koutio','Dumbéa','La Foa','Thio','Koné','Poindimié','Tadine','Vieux-Habitants','Capesterre','Basse-Terre','Pointe-à-Pitre'];
const contient=(s,t)=>new RegExp('\\b'+norm(t)+'s?\\b').test(s);
function themes(name,objet=''){
 const words=norm(name+' '+objet);
 const v=categories({name,objet}).filter(t=>!['services','gestion','équipement','fourniture'].includes(t));
 if(/\b(?:bta|electrification|cfo|cfa|prises reefers)\b/.test(words))v.push('électricité');
 if(/\bcvc\b/.test(words))v.push('climatisation');
 if(/\b(mac(on|onnerie)|ouvrages maconnes)\b/.test(words))v.push('maçonnerie');
 if(/\b(facades?|ravalement)\b/.test(words))v.push('ravalement');
 if(/\b(eau potable|eaux usees)\b/.test(words))v.push('réseaux');
 if(/\b(plafond|plafonds)\b/.test(words))v.push('plafond');
 if(/\b(?:voiries|vrd|route|chaussees?)\b/.test(words))v.push('voirie');
 if(/\b(?:maitre d oeuvre|moe)\b/.test(words))v.push('maîtrise d’œuvre');
 return [...new Set(v.concat(termes.filter(t=>contient(words,t))))];
}
const deja={'510072':'26-119296','510135':'26-117819','510139':'26-116933','510137':'26-115350','510138':'26-115374'};
const ports={'2026-T-AO-81-SAMPPB':'3098982','2026-T-AO-98-TP':'3116667'};
const key=s=>require('node:crypto').createHash('sha256').update(s).digest('hex').slice(0,20);
function fiche(k,x,now){
 const [dept,name,source]=lieux[k],raw=norm(x.name),portal=k==='gp'||k==='nc';
 if(!raw||/^(?:test |consultation de test |essai de dematerialisation)|manifestation d interet|avis d attribution|consultation des titulaires/.test(raw))return;
 const due=x.due||(portal&&x.day&&x.heure?x.day+'T'+x.heure+':00'+(k==='gp'?'-04:00':'+11:00'):'');
 if(!Number.isFinite(Date.parse(due))||Date.parse(due)<=now)return;
 const travaux=/travaux/i.test(x.categorie)||/\b(travaux|rehabilitation|renovation|b[aâ]timents?|dallage|amenagement|construction|maitrise d oeuvre|etudes? comparatives|electrification|assainissement|climatisation|espaces verts|nettoyage|menuiserie|orgue|btp|pre[s]?fabriques|voiries?)\b/.test(raw);
 if(!travaux&&!/\b(maitrise d ouvrages?|eau potable|chauffage|plomberie|menuiseries?|electricite|platrerie|orgues?|facades|charpente|espaces verts|etancheite|desamiantage|couverture|maconnerie|demolition|assainissement|toiture|nettoyage|plafonds?|ventilation|peinture|taille de pierre|serrurerie|metallerie|vitrail|vitraux|agencement|isolation|revetement de sol)\b/.test(raw)||/\b(vehicule|formation|repas|location de voitures|informatique|assurance)\b/.test(raw))return;
 const ref=portal?x.key:x.ref||key(norm(x.name));
 if(!/^[a-z0-9_-]{1,56}$/i.test(ref))return;
 const id='TR-'+k.toUpperCase()+'-'+ref;
 const villes=geo.filter(t=>contient(norm(x.name+' '+(x.organisme||'')),t));
 const place=[...villes,name].join(' · ');
 const labels=themes(x.name),theme=labels.slice(0,6).join(' · ')||'Travaux';
 const reference=portal&&/^[a-z0-9_-]{2,36}$/i.test(x.ref||'')&&!/\d{9}/.test(x.ref)?x.ref:ref;
 let title=theme+' — '+(villes.join(' · ')||name)+(k==='pf'?'':' · '+reference);
 const objet=themes(x.name,x.objet);
 if(/^DAPM-CSPP-/.test(x.ref))title=objet.join(' · ')+' — '+reference;
 let lots=(k==='nc'?lotsNC(x):[]).map(t=>{
  const [no,what]=t.split(' · '),tags=themes(what);
  return {no,name:tags.join(' · ')||'Prestation à vérifier',place,dept:[dept],cpv:[]};
 });
 const nombre=Number(x.objet?.match(/répartis en (\d+) lots/i)?.[1]);
 if(!lots.length||nombre&&lots.length!==nombre||new Set(lots.map(l=>l.no)).size!==lots.length||lots.some(l=>!/^\d{1,3}[A-Z]?$/.test(l.no))){
   lots=[{no:'',name:objet.join(' · ')||theme,place,dept:[dept],cpv:[]}];
 }
 if(/appel a candidatures/.test(raw))for(const l of lots)l.typeEcheance='candidature';
 const url=k==='pf'?sources.pf:x.url;
 const avertissement=portal?'Heure du portail, fuseau local présumé. Vérifier le règlement.':k==='pf'?'Heure de Papeete. Retrouver la consultation sur la page de la Direction de la santé.':k==='wf'&&ports[ref]?'Vérifier la remise sur PLACE.':'Vérifier la dernière publication de l’acheteur.';
 if(/^fourniture de materiaux/.test(raw))title='Fourniture de matériaux · '+title;
 const profil=k==='wf'&&ports[ref]?'https://www.marches-publics.gouv.fr/entreprise/consultation/'+ports[ref]+'?orgAcronyme=g6l':'';
 return {id,source,territoire:k,kind:'avis',title,place,buyer:source,dept:[dept],certain:true,deadline:due,published:x.published||'',lots,url,profil,incertitudeHoraire:portal,precision:avertissement,meta:[]};
}
async function scan(){
 const all={};
 await Promise.all(Object.keys(lieux).map(async k=>{
  for(let n=0;n<2;n++)try{
   if(n)await new Promise(r=>setTimeout(r,2400));
   if(k==='gp'||k==='nc'){all[k]=await catalogue(k);break}
   const r=await fetch(sources[k],{signal:AbortSignal.timeout(24000)});
   if(!r.ok||new URL(r.url).host!==new URL(sources[k]).host)throw Error('accès à vérifier');
   const items=parse(k,await r.text());
   all[k]={total:items.length,items};break;
  }catch{if(n)console.warn('::warning::Lecture territoriale incomplète '+k)}
 }));
 return all;
}
function assembler(base,feeds,stamp,ancien){
 const rows=[],stat=[],ids=new Set(),known=new Set(),titles=new Set(),refs=new Set();
 for(const a of base){
   refs.add(a.id);
   for(const u of [a.url,a.profil,...a.lots.map(l=>l.document)])if(u)known.add(u.replace('/app.php/','/'));
   if(!a.parent&&a.title)for(const l of a.lots){
    const jour=(l.deadline||a.deadline||'').slice(0,10);
    for(const d of l.dept?.length?l.dept:a.dept||[])titles.add(d+'|'+jour+'|'+norm(a.title));
   }
 }
 for(const k of Object.keys(lieux)){
  const f=feeds[k],s={k,lu:stamp,total:0,ajouts:0,communs:0,partiel:!['nc','gp'].includes(k)};
  stat.push(s);
  if(!f||!Array.isArray(f.items)||f.items.length!==f.total){
   const last=ancien?.stat?.find(x=>x.k===k);
   s.erreur=true;s.lu=last?.lu||0;
   if(s.lu<=stamp&&s.lu>stamp-36*3600000)for(const a of ancien.rows||[]){
    if(a.territoire!==k||Date.parse(a.deadline)<=stamp||ids.has(a.id)||known.has(a.url)||k==='gp'&&refs.has(deja[a.id.slice(6)]))continue;
    ids.add(a.id);rows.push({...a,ancien:true});s.ajouts++;
   }
   continue;
  }
  s.total=f.total;
  for(const x of f.items){
   if(k==='sm'&&refs.has(x.ref)){s.communs++;continue}
   const a=fiche(k,x,stamp);if(!a)continue;
   if(ids.has(a.id)||known.has(a.url)&&!['wf','pf'].includes(k)||a.profil&&known.has(a.profil)||k==='gp'&&refs.has(deja[x.key])||
      norm(x.name).length>=30&&titles.has(a.dept[0]+'|'+a.deadline.slice(0,10)+'|'+norm(x.name))){s.communs++;continue}
   ids.add(a.id);rows.push(a);s.ajouts++;
  }
 }
 return {version:1,stamp,stat,rows:rows.sort((a,b)=>a.id.localeCompare(b.id))};
}
module.exports={sources,parse,date,clean,lotsNC,fiche,assembler,scan};
