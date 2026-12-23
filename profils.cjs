'use strict';
// Relevé des consultations publiques sans authentification. Aucun texte de page exporté.
const sites=['www.marches-publics.gouv.fr','marches.maximilien.fr','marches.megalis.bretagne.bzh','demat-ampa.fr','marchespublics596280.fr','plateforme.alsacemarchespublics.eu','marches.ternum-bfc.fr','marches.departement13.fr','marchespublics.ain.fr','www.marches-publics.info'];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const text=s=>String(s||'').replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<[^>]*>/ig,' ').replace(/&(?:nbsp|#160);/gi,' ').replace(/&(?:#0?39|rsquo|apos);/gi,"'").replace(/&amp;/gi,'&').replace(/&eacute;/gi,'é').replace(/&quot;/gi,'"').replace(/\s+/g,' ').trim();
const norm=s=>text(s).toLowerCase().replace(/œ/g,'oe').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const uniq=a=>[...new Set(a)];
function date(s){
 const m=norm(s).match(/\b(\d{1,2}) ([a-z]+) (20\d\d)\b/);
 if(!m)return '';
 const i='jan fev mar avr mai jui juil aou sep oct nov dec'.split(' ').indexOf(m[2].startsWith('juil')?'juil':m[2].slice(0,3))+1;
 const d=m[3]+'-'+String(i).padStart(2,'0')+'-'+m[1].padStart(2,'0');
 return i&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d)?d:'';
}
// Lecture régionale sur demande, en dehors de la rotation nationale.
const region=new Map([['nc','https://portail.marchespublics.nc/index.php'],['gp','https://www.eguadeloupe.com']]);
function parse(s,i){
 const n=text(s).match(/Nombre de résultats\s*:\s*([\d ]+)\s*Afficher/i),p=s.match(/numPageTop" type="text" value="(\d+)"/);
 if(!n&&/Aucun résultat trouvé/i.test(text(s)))return {total:0,page:1,items:[]};
 if(!n)throw Error('total absent');
 const total=Number(n[1].replace(/ /g,'')),page=Number(p?.[1]||1);
 const items=s.split('id="row-consultation-').slice(1).map(v=>{
  const path=v.match(/entreprise\/consultation\/(\d+)\?orgAcronyme=([\w-]+)/),id=v.match(/_refCons" value="(\d+)"/)?.[1],org=v.match(/_orgCons" value="([\w-]+)"/)?.[1];
  if(!path&&(!id||!org))throw Error('référence absente');
  const key=id||path[1],buyer=org||path[2];
  const zone=v.split('<!-- BEGIN LIEUX EXE -->')[1]?.split('<!-- END')[0]||'';
  const dept=uniq(Array.from(zone.matchAll(/\((\d{2,3}|2[AB])\)/g),m=>m[1])).sort();
  const limit=text(v.split('cons_dateEnd')[1]?.split('</label>')[0]);
  const published=date(text(v.split('cons_intitule')[0]));
  const name=text(v.split('<!-- BEGIN REFERENCE')[1]?.split('<!--END REFERENCE')[0]).split(' | ').slice(1).join(' ')||text(v).split(' | ')[1]?.split(' Objet :')[0]||'';
  const objet=text(v.split('<!-- BEGIN OBJET -->')[1]?.split('<!-- END OBJET -->')[0]);
  const url=(region.get(i)||'https://'+sites[i])+'/entreprise/consultation/'+key+'?orgAcronyme='+buyer;
  const ligne=region.has(i)?text(v):'';
  const extra=ligne?{heure:limit.match(/\b\d\d:\d\d\b/)?.[0],categorie:ligne.split('> ')[1]?.split(/ \d{1,2} /)[0],ref:ligne.split(' | ')[0].split(/ 20\d\d /).pop(),organisme:ligne.split('Organisme : ')[1]?.split(' (')[0]}:{};
  return {url,key,buyer,dept,published,day:date(limit),name,objet,...extra};
 });
 return {page,total,items};
}
async function request(url,body,jar){
 const headers={};
 if(jar)headers.cookie=Object.entries(jar).map(x=>x.join('=')).join('; ');
 const r=await fetch(url,{headers,...(body?{method:'POST',body}:{}),redirect:'error',signal:AbortSignal.timeout(35000)});
 if(!r.ok)throw Error('HTTP '+r.status);
 if(jar)for(const v of r.headers.getSetCookie()){
  const t=v.split(';')[0],i=t.indexOf('=');if(i>0)jar[t.slice(0,i)]=t.slice(i+1);
 }
 return r.text();
}
async function catalogue(i,get=request){
 const url=region.has(i)?region.get(i)+(i==='nc'?'':'/')+'?AllCons=&page=Entreprise.EntrepriseAdvancedSearch':'https://'+sites[i]+'/?page=Entreprise.EntrepriseAdvancedSearch&AllCons',jar={},seen=new Map();
 let html=await get(url,null,jar),d=parse(html,i),total=d.total,page=1,size=10;
 if(!total)return {total,pages:1,items:[]};
 async function next(event){
  const ps=html.match(/name="PRADO_PAGESTATE"[^>]+value="([^"]+)"/)?.[1],p='ctl0$CONTENU_PAGE$resultSearch$';
  if(!ps||!html.includes(p+event))throw Error('commande de pagination absente');
  const b=new URLSearchParams({PRADO_PAGESTATE:ps,PRADO_POSTBACK_TARGET:p+event,PRADO_POSTBACK_PARAMETER:''});
  for(const end of ['Top','Bottom']){b.set(p+'listePageSize'+end,String(size));b.set(p+'numPage'+end,String(page))}
  if(get===request)await wait(850);
  html=await get(url,b,jar);d=parse(html,i);
 }
 if(total>10&&html.includes('value="20">20</option>')){size=20;await next('listePageSizeTop')}
 if(total>size&&html.includes('tableauResultSearch$ctl0$ctl2')&&html.includes("Trier Par 'Référence'"))await next('tableauResultSearch$ctl0$ctl2');
 for(;;){
  if(d.total!==total||d.page!==page||d.items.length!==Math.min(total-seen.size,size))throw Error('page ou total incohérent '+page+'/'+d.page+' · '+d.items.length+' · '+d.total+'/'+total);
  for(const item of d.items){
   if(seen.has(item.url))throw Error('doublon page '+page);
   seen.set(item.url,item);
  }
  if(seen.size===total)return {total,pages:page,items:[...seen.values()]};
  await next('PagerTop$ctl2');page++;
 }
}
async function aws(get=request){
 const url='https://www.marches-publics.info/avis/index.cfm?fuseaction=pub.affResultats&IDs=25';
 const fiches=new Map();let pages=0,total=0;
 async function read(opts){
  if(get===request&&pages)await wait(950);
  const html=await get(url,new URLSearchParams({IDE:'EC',IDN:'X',IDP:'X',IDR:'X',...opts}));pages++;
  const n=text(html).match(/trouve\s+(\d+)\s+avis/i);
  // Le portail renvoie une phrase seule pour une journée vide, notamment avant
  // la première publication. La page précédente reste à lire dans tous les cas.
  const vide=norm(html).includes('il n y a pas d avis correspondant aux criteres selectionnes dans la base de donnees en ce moment');
  if(vide&&!n&&!html.includes('refPub='))return 0;
  if(!n||vide)throw Error('total AWS absent ou contradictoire');
  const count=Number(n[1]),a=html.split('refPub=').slice(1);
  if(!a.length&&count&&!opts.IDN){
   let sub=0;for(const IDN of ['T','S','F'])sub+=await read({...opts,IDN});
   if(sub!==count)throw Error('écart AWS par nature');
   return sub;
  }
  if(count!==a.length)throw Error('liste AWS tronquée');
  for(const v of a){
   const ref=v.match(/^([\w-]+)&/)?.[1],idm=v.match(/IDM=(\d+)/)?.[1];
   if(!ref||fiches.has(ref))throw Error('référence AWS absente ou répétée');
   const tail=v.split('</table>')[1]||'',txt=text(tail.split('</td>')[0]);
   const name=txt.replace(/^.*?\(\s*\d{5}\s*\)\s*/,'').replace(/^\s*\[.*?\]\s*/,'').split(' [March')[0].trim();
   fiches.set(ref,{key:ref,url:idm?'https://www.marches-publics.info/mpiaws/index.cfm?fuseaction=dematEnt.login&type=DCE&IDM='+idm:'',name});
  }
  return count;
 }
 for(const dateParution of ['TODAY','YESTERDAY'])total+=await read({dateParution});
 return {total,pages,items:[...fiches.values()]};
}
// Annuaire de liens vers les portails autorisant explicitement la création libre de liens.
// Les libellés de navigation sont produits localement, sans reprise des textes ou des documents.
const labels='agencement|agriculture|aménagement|architecture|architecte|archives|assainissement|assurance|audit|bâtiment|bibliothèque|bois|bureau|canalisation|carrelage|centre culturel|charpente|chauffage|climatisation|cloisons|collège|construction|contrôle technique|couverture|crèche|curage|cuisine|déchets|démolition|désamiantage|diagnostic|éclairage|école|électricité|électrique|élagage|entretien|équipement|espaces verts|étanchéité|étude|extension|fenêtres|fourniture|gestion|gymnase|hôpital|informatique|infrastructure|installation|isolation|logements|lycée|maçonnerie|maintenance|maîtrise d’œuvre|menuiserie|métallerie|mobilier|musée|nettoyage|orgue|parc|patrimoine|peinture|piscine|plâtrerie|plomberie|réfection|réhabilitation|rénovation|réparation|réseaux divers|restauration|revêtement de sol|route|sécurité|serrurerie|services|sport|taille de pierre|terrassement|toiture|transport|travaux|ventilation|vitrail|vitraux|voirie|VRD'.split('|');
const terms=labels.map(l=>[l,new RegExp('\\b'+norm(l)+'s?\\b')]);
function categories(x){
 const words=norm(x.name+' '+x.objet);
 return terms.filter(([,re])=>re.test(words)).map(([l])=>l);
}
const canon=u=>{
 const aws=String(u||'').match(/^https:\/\/www\.marches-publics\.info\/mpiaws\/index\.cfm\?.*?[?&]idm=(\d+)(?:&|$)/i);
 return aws?'AWS:'+aws[1]:String(u||'').replace('/app.php/','/').replace(/\/\?page=Entreprise.EntrepriseAdvancedSearch&AllCons&id=(\d+)&orgAcronyme=/,'/entreprise/consultation/$1?orgAcronyme=');
};
async function scan(){
 const end=Date.now()+1000*60*13;
 return Promise.all(sites.map(async(host,i)=>{
  for(let n=0;n<2;n++){
   try{
    if(n)await wait(3000);
    const bound=(...args)=>{if(Date.now()>end)throw Error('délai');return request(...args)};
    const load=async(...args)=>{await wait(850);return bound(...args)};
    return await (i===9?aws(load):catalogue(i,load));
   }catch(e){console.warn(host,'lecture '+(n+1),e.message.slice(0,100))}
  }
  return null;
 }));
}
function project(base,feeds,stamp,previous,signal){
 const known=new Map(),index=new Map(),stat=[],rows=[];
 for(const a of base)if(!a.clos&&!a.parent){
  if(a.profil&&a.profil.split('/')[3])known.set(canon(a.profil),a);
  if(a.title){
   const t=norm(a.title);
   if(t.length>30)index.set(t,index.has(t)?null:a);
  }
 }
 for(const [i,host] of sites.entries()){
  const data=feeds[i],links=i>=2&&i<=8;
  if(!data||data.total!==data.items.length||new Set(data.items.map(x=>x.key+'-'+x.buyer)).size!==data.total){
   const last=previous?.stat?.find(x=>x.host===host);
   const reprise=links&&last?.stamp&&stamp-last.stamp<36*3600000;
   const old=reprise?previous.rows.filter(a=>a.source===host&&!known.has(a.url)&&(!a.jour||a.jour>=new Date(stamp-86400000).toISOString().slice(0,10))):[];
   rows.push(...old);
   stat.push({host,erreur:true,stamp:reprise?last.stamp:0,conserves:old.length});
   console.log('::warning::Lecture incomplète '+host+' · reprise '+old.length);
   continue;
  }
  const s={host,stamp,total:data.total,pages:data.pages,rapproches:0,ajouts:0,controleSeul:0,tests:0,sansJour:0};
  for(const x of data.items){
   if(/^(?:consultation de test|test |test$|consultation test|essai de dematerialisation)/.test(norm(x.name))){s.tests++;continue}
   const byTitle=index.get(norm(x.name));
   const a=known.get(canon(x.url))||(byTitle&&byTitle.profil?.startsWith('https://'+host+'/')&&x.day&&byTitle.lots.some(l=>(l.deadline||byTitle.deadline||'').slice(0,10)===x.day)?byTitle:null);
   if(a){
    s.rapproches++;
    if(links&&!a.profil?.split('/')[3])a.profil=x.url;
    continue;
   }
   if(!links){
    s.controleSeul++;
    // Signal strictement local, séparé du JSON public. Aucune reprise de texte ni de lien AWS.
    if(i===9&&signal)signal({ref:x.key,idm:x.url.match(/[?&]IDM=(\d+)/i)?.[1]||'',categories:categories(x),rapprochementPossible:byTitle?.id||''});
    continue;
   }
   const tags=categories(x),id='PA-'+i+'-'+x.key+'-'+x.buyer;
   if(!x.day)s.sansJour++;
   const title=(tags.length?tags.join(' · '):'Objet à consulter')+' · '+x.key;
   rows.push({id,source:host,url:x.url,kind:'avis',title,dept:x.dept,buyer:'Acheteur à vérifier',place:'',published:x.published,jour:x.day,deadline:'',uncertain:true,lots:[{name:title,description:'',no:'',cpv:[]}],meta:x.day?[['Jour limite indiqué, heure à vérifier',x.day]]:[]});
   s.ajouts++;
  }
  if(s.rapproches+s.ajouts+s.controleSeul+s.tests!==s.total)throw Error('Contrôle incomplet');
  console.log(host,s.total,'lus sur',data.total,s.rapproches,'rapprochés',s.ajouts,'liens supplémentaires',s.controleSeul,'hors diffusion');
  stat.push(s);
 }
 return {version:1,stat,rows:rows.sort((a,b)=>a.id.localeCompare(b.id))};
}
module.exports={sites,parse,catalogue,aws,norm,scan,project,categories};
