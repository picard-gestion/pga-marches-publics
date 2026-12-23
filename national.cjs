'use strict';
// Sources publiques exclusivement. Aucune requête liée à un abonnement.
const api='https://api.ted.europa.eu/v3/notices/search';
const fields=('publication-number notice-title publication-date notice-type title-lot description-lot classification-cpv description-proc buyer-name notice-identifier procedure-identifier buyer-profile identifier-lot internal-identifier-lot estimated-value-lot place-of-performance-subdiv-lot place-of-performance-post-code-lot place-of-performance-city-lot document-url-lot deadline-receipt-tender-date-lot deadline-receipt-tender-time-lot deadline-receipt-request-date-lot deadline-receipt-request-time-lot notice-version change-notice-version-identifier title-proc estimated-value-cur-lot place-of-performance-country-lot estimated-value-proc estimated-value-cur-proc BT-262-Lot BT-263-Lot').split(' ');
const day=n=>new Date(n).toISOString().slice(0,10).replace(/-/g,'');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function fetchPage(body){
 for(let trial=0;;trial++)try{
  const res=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(70000)});
  if(!res.ok)throw Error('HTTP '+res.status);
  const x=await res.json();
  if(x.timedOut)throw Error('Délai TED dépassé');
  return x;
 }catch(e){if(trial>=3)throw e;await wait(15000*(trial+1))}
}
async function scan(now,request=fetchPage){
 const since=day(now-60*86400000),d=day(now-86400000);
 const query='(buyer-country = FRA OR place-of-performance = FRA OR place-of-performance = REU OR place-of-performance = GLP OR place-of-performance = MTQ OR place-of-performance = GUF OR place-of-performance = MYT) AND form-type = competition AND (deadline-receipt-tender-date-lot >= '+d+' OR deadline-receipt-request-date-lot >= '+d+' OR publication-date >= '+since+')';
 const opts={query,scope:'ACTIVE',fields,paginationMode:'ITERATION',limit:240},m=new Map();
 let total,read=0;
 for(;;){
  if(m.size&&request===fetchPage)await wait(2400);
  const x=await request(opts);
  total??=x.totalNoticeCount;
  if(!Number.isSafeInteger(total)||total<=0||x.totalNoticeCount!==total||x.timedOut||!x.notices?.length)throw Error('Total TED incohérent');
  for(const r of x.notices){
   const id=r['publication-number'];
   if(!/^\d+-\d{4}$/.test(id))throw Error('Identifiant TED manquant');
   delete r.links;
   for(const k of Object.keys(r))if(r[k]?.fra)r[k]={fra:r[k].fra};
   if(m.has(id)&&JSON.stringify(m.get(id))!==JSON.stringify(r))throw Error('Deux avis différents pour '+id);
   read++;m.set(id,r);
  }
  if(read===total){console.log('TED · '+read+'/'+total+' lignes · '+m.size+' publications distinctes');return Array.from(m.values())}
  if(read>total||!x.iterationNextToken)throw Error('Lecture TED interrompue '+m.size+'/'+total);
  opts.iterationNextToken=x.iterationNextToken;
 }
}
const arr=v=>v==null?[]:[].concat(v),unique=v=>[...new Set(v.filter(Boolean))];
const clean=v=>String(v||'').replace(/<[^>]*>/g,' ').replace(/https?:\/\/\S+|\S*@\S*|(?:\+33|\+262|0)[ .()-]*[1-9](?:[ .()-]*\d){8}\b/gi,'[voir avis]').replace(/\s+/g,' ').trim();
const uuid=s=>/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s)?s.toLowerCase():'';
const hosts=new Set('www.marches-publics.info agysoft.marches-publics.info www.marches-publics.gouv.fr www.achatpublic.com www.marches-securises.fr marches.maximilien.fr marches.megalis.bretagne.bzh marches.ternum-bfc.fr demat-ampa.fr www.xmarches.fr marchespublics596280.fr www.e-marchespublics.com plateforme.alsacemarchespublics.eu marchespublics.auvergnerhonealpes.eu marches.departement13.fr marchespublics.ain.fr www.klekoon.com'.split(' '));
function profile(values){
 let home='';
 for(const value of values){
  let u;try{u=new URL(String(value).replace(/&amp;/g,'&'))}catch{continue}
  if(!hosts.has(u.hostname)||u.protocol!=='https:'||u.port||u.username||u.password)continue;
  const path=u.pathname+u.search;
  const org=u.searchParams.get('orgAcronyme'),id=u.searchParams.get('id');
  if(/^\/(?:index\.php)?$/i.test(u.pathname)&&/^Entreprise\.Entreprise(?:AdvancedSearch|DetailsConsultation)$/i.test(u.searchParams.get('page'))&&/^\d+$/.test(id)&&org&&/^[\w-]+$/.test(org)&&!['www.marches-publics.info','www.achatpublic.com'].includes(u.hostname))return u.origin+'/entreprise/consultation/'+id+'?orgAcronyme='+org;
  const aws=path.match(/^\/mpiaws\/index\.cfm\?fuseaction=dematEnt\.login&type=DCE&IDM=(\d+)$/i);
  if(aws&&u.hostname==='www.marches-publics.info')return u.origin+'/mpiaws/index.cfm?fuseaction=dematEnt.login&type=DCE&IDM='+aws[1];
  if(/^\/(?:(?:app\.php\/)?entreprise\/consultation\/\d+\?orgAcronyme=[\w-]+|\?page=Entreprise\.EntrepriseAdvancedSearch&AllCons&id=\d+&orgAcronyme=[\w-]+|mpiaws\/index\.cfm\?fuseaction=dematEnt\.login&type=DCE&IDM=\d+|sdm\/ach\/pub\/affichePub\.do\?(?:selectedMenu=a-pub&)?PCSLID=[\w-]+(?:&cycNum=\d+)?|entreprise\/detailConsultation\.php\?key=\d+|appel-offre\/\d+|detail-consultation\/\d+\/\d+)$/i.test(path))return u.origin+path;
  home||=u.origin+'/';
 }
 return home;
}
function enrich(a,r){
 const d=typeof r.donnees==='string'?JSON.parse(r.donnees):r.donnees,urls=[];
 JSON.stringify(d,(k,v)=>{if(/^(?:urlDocConsul|cbc:BuyerProfileURI|cbc:URI|cbc:EndpointID|cbc:AccessToolsURI|urlProfilAcheteur|urlProfilAch|URL_PROFIL_ACHETEUR|URL_DOCUMENT|URL_PARTICIPATION)$/.test(k))urls.push(v?.['#text']||v);return v});
 const p=profile(urls);if(p)a.profil=p;
 // Conserver séparément les références du dossier et du destinataire des offres.
 // Seules les adresses de fiches reconnues sont retenues, jamais les contacts.
 const lots=arr(d?.EFORMS?.ContractNotice?.['cac:ProcurementProjectLot']);
 if(lots.length&&lots.length===a.lots?.length){
  const links=v=>unique(v.map(x=>profile([x?.['#text']||x])).filter(u=>u&&new URL(u).pathname!=='/'));
  lots.forEach((lot,i)=>{
   const terms=arr(lot['cac:TenderingTerms']);
   const docs=links(terms.flatMap(t=>arr(t['cac:CallForTendersDocumentReference'])).flatMap(r=>arr(r['cac:Attachment'])).flatMap(x=>arr(x['cac:ExternalReference'])).map(x=>x['cbc:URI']));
   const depots=links(terms.flatMap(t=>arr(t['cac:TenderRecipientParty'])).map(x=>x['cbc:EndpointID']));
   const l=a.lots[i];
   if(docs.length===1)l.document=docs[0];
   if(depots.length===1)l.depot=depots[0];
   if(docs.length>1||depots.length>1)l.liensMultiples=true;
  });
  if(a.lots.some(l=>l.document||l.depot||l.liensMultiples)&&!a.lots.every(l=>l.document===p&&!l.liensMultiples&&(!l.depot||l.depot===p)))delete a.profil;
 }
 const ref=uuid(r.contractfolderid);if(ref)a.referenceUE=ref;
 return a;
}
const nuts={FRY10:'971',FRY20:'972',FRY30:'973',FRY40:'974',FRY50:'976'};
for(const [k,s] of Object.entries({'10':'75 77 78 91 92 93 94 95',B0:'18 28 36 37 41 45',C1:'21 58 71 89',C2:'25 39 70 90',D1:'14 50 61',D2:'27 76',E1:'59 62',E2:'02 60 80',F1:'67 68',F2:'08 10 51 52',F3:'54 55 57 88',G0:'44 49 53 72 85',H0:'22 29 35 56',I1:'24 33 40 47 64',I2:'19 23 87',I3:'16 17 79 86',J1:'11 30 34 48 66',J2:'09 12 31 32 46 65 81 82',K1:'03 15 43 63',K2:'01 07 26 38 42 69 73 74',L0:'04 05 06 13 83 84',M0:'2A 2B'}))s.split(' ').forEach((d,i)=>nuts['FR'+k+(i+1)]=d);
const money=(n,c)=>c==='EUR'&&Number(n)>0&&isFinite(n)?Number(n).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €':'';
function notice(r){
 const id=r['publication-number'],fr=k=>r[k]?.fra||r[k]?.eng;
 const title=clean(fr('title-proc')||fr('notice-title')),published=r['publication-date'].slice(0,10);
 const ids=arr(r['identifier-lot']),n=ids.length||1,lots=[];
 const get=(k,i)=>{const a=arr(fr(k)??r[k]);return a.length===n?a[i]:undefined};
 const dep=x=>nuts[x]||'';
 for(let i=0;i<n;i++){
  const name=clean(get('title-lot',i)),description=clean(get('description-lot',i)||(!name&&n===1?fr('description-proc'):''));
  const no=clean(get('internal-identifier-lot',i)).match(/^(?:lot\s*)?(\d+[a-z]?)$/i)?.[1]||(n>1?clean(ids[i]):'');
  const ville=clean(get('place-of-performance-city-lot',i)),cp=clean(get('place-of-performance-post-code-lot',i));
  const code=dep(get('place-of-performance-subdiv-lot',i))||(/^97[1-8]\d\d$/.test(cp)?cp.slice(0,3):/^(0[1-9]|1\d|[2-8]\d|9[0-5])\d{3}$/.test(cp)&&!cp.startsWith('20')?cp.slice(0,2):'');
  const candid=!!r['deadline-receipt-request-date-lot'],key='deadline-receipt-'+(candid?'request':'tender');
  const dt=String(get(key+'-date-lot',i)||'').slice(0,10)+'T'+get(key+'-time-lot',i);
  const deadline=/(Z|[+-]\d\d:\d\d)$/.test(dt)&&Number.isFinite(Date.parse(dt))?dt:'';
  const cpv=unique([get('BT-262-Lot',i),...(n===1?arr(r['classification-cpv']):[])]).filter(x=>/^\d{8}$/.test(x)).map(String);
  const estime=money(get('estimated-value-lot',i),get('estimated-value-cur-lot',i));
  lots.push({no,name:name||title,description,cpv,place:[cp,ville].filter(Boolean).join(' '),dept:code?[code]:[],deadline,estime,...(candid?{typeEcheance:'candidature',candidature:deadline}:{}),...(!name||!deadline||!ids.length?{uncertain:true}:{})});
 }
 const a={kind:'avis',id:'TED-'+id,source:'TED',title,buyer:clean(arr(fr('buyer-name')).join(', ')),published,deadline:'',place:'',dept:unique(arr(r['place-of-performance-subdiv-lot']).map(dep)),certain:false,lots,procedure:uuid(r['notice-identifier']),version:String(r['notice-version']||1),referenceUE:uuid(r['procedure-identifier']),url:'https://ted.europa.eu/fr/notice/-/detail/'+id,profil:profile([...arr(r['document-url-lot']),...arr(r['buyer-profile'])]),budget:money(r['estimated-value-proc'],r['estimated-value-cur-proc']),meta:[]};
 if(r['change-notice-version-identifier'])a.change='Avis modifié sur TED, consulter la dernière version';
 return a;
}
function join(rows,raw,now){
 const ref=a=>a.referenceUE&&a.referenceUE+'|'+a.published+'|'+clean(a.title).toLowerCase();
 const found=new Map(),index=new Map(),same=new Map(),stats={total:raw.length,versions:0,passes:0,communs:0,ajouts:0};
 for(const a of rows)if(!a.parent&&!a.clos){if(a.procedure)index.set(a.procedure,a);if(ref(a))same.set(ref(a),a)}
 const old=new Set(raw.map(r=>uuid((r['change-notice-version-identifier']||'').slice(0,36))).filter(Boolean));
 for(const r of raw){
  if(old.has(uuid(r['notice-identifier']))){stats.versions++;continue}
  const a=notice(r),key=a.procedure||a.id,prev=found.get(key);
  if(prev)stats.versions++;
  if(!prev||prev.published<a.published||prev.published===a.published&&+prev.version<+a.version)found.set(key,a);
 }
 const extra=[];
 for(const a of found.values()){
  const b=index.get(a.procedure)||same.get(ref(a));
  if(b&&Number(b.version||1)>=Number(a.version)&&(!a.lots.some(l=>l.deadline)||b.deadline||b.lots.some(l=>l.deadline))){b.ted=a.url;b.profil||=a.profil;stats.communs++;continue}
  if(a.lots.every(l=>l.deadline&&Date.parse(l.deadline)<=now)){stats.passes++;continue}
  if(b&&!b.deadline&&!b.lots.some(l=>l.deadline)&&a.lots.some(l=>l.deadline)&&b.lots.length===a.lots.length&&b.lots.every((l,i)=>String(l.no||'')===String(a.lots[i].no||''))&&+a.version===+(b.version||1)){
   b.ted=a.url;b.profil||=a.profil;
   b.lots.forEach((l,i)=>{const t=a.lots[i];if(t.deadline){l.deadline=t.deadline;l.dateTED=true;if(t.candidature){l.typeEcheance='candidature';l.candidature=t.deadline}}});
   stats.communs++;continue;
  }
  if(!a.title||!a.lots.length)throw Error('Avis TED incomplet '+a.id);
  extra.push(a);
 }
 stats.ajouts=extra.length;
 return {source:'TED',producteur:'Office des publications de l’Union européenne',origine:api,licence:'https://ted.europa.eu/fr/legal-notice',stats,rows:extra.sort((a,b)=>a.id.localeCompare(b.id))};
}
module.exports={scan,join,enrich,profile,notice};
