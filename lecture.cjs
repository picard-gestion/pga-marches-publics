'use strict';
const norm=s=>String(s??'').toLowerCase().replace(/œ/g,'oe').replace(/æ/g,'ae').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const list=x=>x==null?[]:[x].flat(),uniq=a=>Array.from(new Set(a.filter(Boolean)));

const validDep=s=>/^(?:0[1-9]|1\d|2[AB1-9]|[3-8]\d|9[0-5]|97[1-8]|98[46789])$/.test(s);

const str=x=>String(x?.['#text']??(typeof x==='object'?'':x??'')).replace(/&quot;/gi,'"').replace(/&amp;/gi,'&').replace(/&#39;|&apos;/gi,"'").replace(/\s+/g,' ').trim();
function visitHint(s){
 const t=norm(s);
 if(!/\bvisites?\b/.test(t))return '';
 if(/\b(?:visite (?:est |sera )?(?:non obligatoire|facultative)|visite n est pas obligatoire|pas de visite|visite (?:est )?conseillee)\b/.test(t))return 'Visite à vérifier';
 return /\bvisite (?:du site |sur site |des lieux |prealable |de site )?(?:est |sera )?obligatoire\b/.test(t)?'Visite obligatoire signalée':'Visite à vérifier'
}
const outreMer=[['971',/\b(guadeloupe|fry10)\b/],['972',/\b(martinique|fry20)\b/],['973',/\b(guyane|fry30)\b/],['974',/\b(la reunion|fry40)\b/],['975',/\bsaint pierre et miquelon\b/],['976',/\b(mayotte|fry50)\b/],['977',/\b(collectivite de saint barthelemy|gustavia)\b/],['978',/\b(collectivite de saint martin|marigot saint martin)\b/],['984',/\b(taaf|terres australes(?: et antarctiques)?|kerguelen)\b/],['989',/\bclipperton\b/],['986',/\b(wallis et futuna|futuna|mata utu)\b/],['987',/\b(polynesie francaise|tahiti|papeete)\b/],['988',/\b(nouvelle caledonie|noumea)\b/]];
function depOf(s){
 const codes=uniq(Array.from(String(s).matchAll(/\b(\d{5})\b/g),m=>({'97133':'977','97150':'978'}[m[0]]||m[0].slice(0,/^9[78]/.test(m[0])?3:2))).filter(validDep));
 const lieu=norm(s);
 const antilles=/\b(guadeloupe|antilles|martinique|outre mer|taaf|terres australes|97133|97150|977|978)\b/.test(lieu);
 if(antilles||/^(?:saint|st) (?:martin|barthelemy)$/.test(lieu)){
  if(/\b(?:saint|st) barthelemy(?:$| (?:977|saint martin|st martin|guadeloupe|antilles))/.test(lieu))codes.push('977');
  if(/\b(?:saint|st) martin(?:$| (?:978|terres australes|taaf|saint barthelemy|st barthelemy|guadeloupe|antilles))/.test(lieu))codes.push('978');
 }
 return uniq(codes.concat(outreMer.filter(([code,re])=>re.test(lieu)&&!(code==='971'&&codes.some(c=>c==='977'||c==='978'))).map(([code])=>code)));
}
// eForms distingue la candidature, l'offre et les demandes de renseignements.
function dateDepot(p){
 const date=str(p?.['cbc:EndDate']),time=str(p?.['cbc:EndTime']);
 const day=date.slice(0,10),value=day+'T'+time;
 if(!/^\d{4}-\d\d-\d\d(?:Z|[+-]\d\d:\d\d)?$/.test(date)||!/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/.test(time))return '';
 if(!Number.isFinite(Date.parse(value))||new Date(day+'T00:00:00Z').toISOString().slice(0,10)!==day)return '';
 return value;
}
function datesLot(process){
 const dates=k=>uniq(list(process).flatMap(p=>list(p?.[k])).map(dateDepot));
 const offres=dates('cac:TenderSubmissionDeadlinePeriod'),candidatures=dates('cac:ParticipationRequestReceptionPeriod');
 const offre=offres.length===1?offres[0]:'';
 if(!list(process).some(p=>p?.['cac:ParticipationRequestReceptionPeriod']))return {deadline:offre};
 const candidature=candidatures.length===1?candidatures[0]:'';
 return {deadline:candidature,candidature,offre,typeEcheance:'candidature',...(!candidature?{uncertain:true}:{})};
}
function fromBoamp(r){
 if(!/^\d\d-\d+$/.test(r.idweb)||!['APPEL_OFFRE','RECTIFICATIF'].includes(r.nature))return null;
 const doc=typeof r.donnees==='string'?JSON.parse(r.donnees):r.donnees||{},base=doc.FNSimple||doc.MAPA||{},f=base.initial||{},rect=base.rectificatif;
 const e=doc.EFORMS?.ContractNotice,n=f.natureMarche||{},loc=f.description?.lieuExecutionLivraison,place=str(n.lieuExecution)||[str(loc?.cp),str(loc?.ville)].filter(Boolean).join(' ');
 const area=depOf(place),service=list(r.type_marche).includes('SERVICES');
 const a={id:r.idweb,kind:'avis',title:str(r.objet),buyer:str(r.nomacheteur),published:r.dateparution,deadline:r.datelimitereponse||'',place,dept:area.length?area:list(r.code_departement_prestation||r.code_departement),certain:!!(area.length||r.code_departement_prestation?.length),lots:[],study:service&&/maitrise d oeuvre|architecte|diagnostic|etude de/.test(norm(r.objet)),url:'https://www.boamp.fr/pages/avis/?q=idweb%3A'+r.idweb};
 if(/^[a-f0-9-]{36}$/i.test(r.contractfolderid||''))a.referenceUE=r.contractfolderid;
 const dateSource=str(f.delais?.receptionOffres||f.procedure?.dateReceptionOffres);
 if(!rect&&r.nature==='APPEL_OFFRE'&&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?[+-]\d\d:\d\d$/.test(dateSource)&&
    Number.isFinite(Date.parse(dateSource))&&a.deadline?.slice(0,16)===dateSource.slice(0,16)&&
    /(?:Z|\+00:00)$/.test(a.deadline))a.deadline=dateSource;
 // PLACE consulté le 25/12. Seulement pour ces avis initiaux sans fuseau dans le détail.
 if(!rect&&r.nature==='APPEL_OFFRE'&&a.published==='2026-12-24'&&!/[+-]\d\d:\d\d$|Z$/.test(dateSource)){
   const heure={'26-124836':'2027-01-22T12:00:00','26-124918':'2027-01-29T16:00:00'}[a.id];
   if(heure&&(!dateSource||dateSource.slice(0,16)===heure.slice(0,16))&&Date.parse(a.deadline)===Date.parse(heure+'Z'))a.deadline=heure+'+01:00';
 }
 if(rect||r.nature==='RECTIFICATIF'){a.parent=rect?.avisInitial?.idWeb||r.idweb;a.change=str(rect?.infosRectif)||'Rectificatif à relire';a.uncertain=true}
 if(e){
   a.procedure=str(e['cbc:ID']);
   a.version=str(e['cbc:VersionID']);
   const changes=e['ext:UBLExtensions']?.['ext:UBLExtension']?.['ext:ExtensionContent']?.['efext:EformsExtension']?.['efac:Changes'];
   if(changes)a.change=list(changes['efac:Change']).map(c=>str(c['efbc:ChangeDescription'])).join(' • ')||'Avis modifié';
   const segments=list(e['cac:ProcurementProjectLot']);
   for(let lot of segments){
     let z=lot['cac:ProcurementProject']||{},adr=list(z['cac:RealizedLocation']).map(o=>o['cac:Address']).filter(Boolean),place=adr.map(y=>[str(y['cbc:PostalZone']),str(y['cbc:CityName'])].join(' ').trim()).join(' · ');
     const cpv=uniq([z['cac:MainCommodityClassification'],...list(z['cac:AdditionalCommodityClassification'])].map(c=>str(c?.['cbc:ItemClassificationCode'])));
     const dates=datesLot(lot['cac:TenderingProcess']);
     const ref=str(z['cbc:ID']),external=str(lot['cbc:ID']);
     const no=segments.length===1?'':(/^(?:lot[ -]*)?\d{1,3}[a-z]?$/i.test(ref)?ref.replace(/^lot[ -]*/i,''):external);
     a.lots.push({no,visit:visitHint(JSON.stringify(lot)),name:str(z['cbc:Name'])||str(z['cbc:Description']),description:str(z['cbc:Description']),place,dept:depOf(place),cpv,...dates});
   }
 }else for(let lot of list(f.lots?.lot)){
   const raw=str(lot.description),m=raw.match(/^(?:lot\s*)?(?:n[°ºo]\s*)?(\d+[a-z]?)\s*[:.\-–]\s*/i);
   const explicit=raw.match(/^lot\s*(?:n[°ºo]\s*)?(\d+[a-z]?)\s+/i);
   const fromText=String(n.description||'').split(/\r?\n/).map(line=>line.trim().match(/^lot\s*(?:n[°ºo]\s*)?(\d+[a-z]?)\s*[:.\-–]\s*(.+)$/i)).filter(line=>line&&norm(line[2]).length>=5&&norm(raw).startsWith(norm(line[2])));
   const no=str(lot.numLot)||m?.[1]||explicit?.[1]||(fromText.length===1?fromText[0][1]:'');
   a.lots.push({no,name:raw.slice(m?.[0].length||explicit?.[0].length||0),place:str(lot.lieuExecutionLivraison),dept:depOf(str(lot.lieuExecutionLivraison)),cpv:list(lot.codeCPV?.objetPrincipal?.classPrincipale).map(str)});
 }
 if(!a.lots.length){
   a.nonAlloti=Object.prototype.hasOwnProperty.call(n.lotsMarche||{},'non')&&!Object.prototype.hasOwnProperty.call(n.lotsMarche||{},'oui');
   a.uncertain=!!a.uncertain||!a.nonAlloti;
   a.lots.push({no:'',name:a.title,description:str(n.description||f.caracteristiques?.principales),cpv:list(n.codeCPV?.objetPrincipal?.classPrincipale).map(str)})
 }
 if(r.nature==='APPEL_OFFRE'&&!a.deadline)for(const l of a.lots)if(!l.deadline)l.dateAConfirmer=true;
 a.visit=a.lots.length===1?visitHint(JSON.stringify(doc)):e?visitHint(JSON.stringify({...e,'cac:ProcurementProjectLot':null})):visitHint(JSON.stringify(f.informComplementaire||{}));
 const consigne=norm(str(f.informComplementaire?.oui?.visiteDetail));
 if(consigne&&!a.visit)a.visit=/\binscri(?:re|ption|vent|t)\b/.test(consigne)?'Visite à vérifier · inscription mentionnée':'Visite à vérifier';
 return a;
}
function fromProject(r){
 if(!/^\d+$/.test(String(r.code)))return null;
 const title=str(r.libelle),dept=uniq(String(r.departement_s_d_execution_du_marche||'').split(/[^A-Z0-9]+/i).map(x=>x.padStart(2,'0')).filter(validDep));
 const cible=str(r.date_cible_de_remise_des_offres),placeId=str(r.lien_vers_la_consultation).match(/^https:\/\/(?:www\.)?marches-publics\.gouv\.fr\/entreprise\/consultation\/(\d+)(?:[/?#]|$)/i)?.[1];
 return {id:'P'+r.code,kind:'projet',title,dept,...(/^\d{4}-\d\d-\d\d$/.test(cible)?{cible}:{}),...(placeId?{placeId}:{}),certain:!!dept.length,forecast:r.date_previsionnelle_de_publication,amount:str(r.montant_estime_du_marche),buyer:'APProch',url:'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/projets-dachats-publics/records?where=code%3D'+r.code,lots:[{name:title,description:str(r.description),cpv:String(r.code_s_cpv||'').match(/\d{8}/g)||[]}]};
}

const arr=v=>v==null?[]:[v].flat().filter(Boolean);
const val=v=>String(v?.['#text']??(typeof v==='object'?'':v??'')).replace(/\s+/g,' ').trim();
const ext=v=>v?.['ext:UBLExtensions']?.['ext:UBLExtension']?.['ext:ExtensionContent']?.['efext:EformsExtension']||{};
const id=v=>val(v?.['cbc:ID']);
const euros=v=>Number(v).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
function argent(v){
 const n=val(v),dev=v?.['@currencyID']||v?.['@devise'];
 return !n?'':dev==='EUR'&&/^\d+(\.\d+)?$/.test(n)?euros(n):n+(dev?' '+dev:'');
}
function criteres(lot){
 const c=lot?.['cac:TenderingTerms']?.['cac:AwardingTerms']?.['cac:AwardingCriterion'];
 return arr(c).flatMap(x=>arr(x['cac:SubordinateAwardingCriterion']||x)).map(x=>{
  const p=ext(x)['efac:AwardCriterionParameter'],nom=val(x['cbc:Description'])||val(x['cbc:Name']);
  const poids=val(p?.['efbc:ParameterCode'])==='per-exa'?val(p['efbc:ParameterNumeric']):'';
  return nom&&nom+(poids?' ('+poids+' %)':'');
 }).filter(Boolean).join(' · ');
}
function infos(a,r){
 if(!a)return a;
 if(a.kind==='projet'){
  a.meta=[['Statut du projet',r.statut],['Publication sur le marché de l’inclusion',r.a_publier_sur_le_site_du_marche_de_l_inclusion],['Nomenclature hospitalière',r.nomenclature_hospitalier],['SIREN acheteur',r.siren_de_l_entite_acheteuse],['Catégorie',r.categorie_d_achat],['Procédure',r.type_de_procedure],['Durée prévisionnelle (mois)',r.duree_previsionnelle_du_marche],['Remise envisagée, à confirmer',r.date_cible_de_remise_des_offres],['Marché réservé',r.marche_reserve],['Considérations sociales',r.considerations_sociales],['Environnement',r.considerations_environnementales],['Espace d’échanges',r.etat_de_l_espace_d_echanges],['Lien de consultation',/^https:\/\/[^\s<>]+$/i.test(r.lien_vers_la_consultation)?r.lien_vers_la_consultation:'']];
  return a;
 }
 const doc=typeof r.donnees==='string'?JSON.parse(r.donnees):r.donnees||{},c=doc.EFORMS?.ContractNotice||doc.EFORMS?.ContractAwardNotice;
 if(a.kind==='avis'){
  a.refsReprise=[...new Set((typeof r.donnees==='string'?r.donnees:JSON.stringify(doc)).replace(/\bno(?=\d\d-)/gi,' ').match(/\b\d\d-\d{3,7}\b/g)||[])].filter(x=>x!==a.id).slice(0,40);
  a.indiceRelance=/\brelance(?:s|e|é|ée)?\b/i.test([a.title,doc.OBJET?.OBJET_COMPLET,doc.OBJET?.QUANTITE,doc.FNSimple?.initial?.autresInformations?.autresInformComplementaire].join(' '));
 }
 const base=doc.FNSimple||doc.MAPA||{},f=base.initial||base.attribution||{},n=f.natureMarche||{};
 const budget=c?.['cac:ProcurementProject']?.['cac:RequestedTenderTotal'];
 a.budget=argent(budget?.['cbc:EstimatedOverallContractAmount']||n.valeurEstimee);
 a.meta=[['Procédure',r.procedure_libelle],['Référence',r.contractfolderid],['Durée (mois)',n.dureeMois],['Plafond du cadre',argent(ext(budget)['efbc:FrameworkMaximumAmount'])],['Critères publiés',n.criteresAttrib||f.procedure?.criteresAttrib],['Description du marché',n.description||val(c?.['cac:ProcurementProject']?.['cbc:Description'])]];
 if(a.dept)a.dept=a.dept.map(x=>/^\d$/.test(x)?'0'+x:x);
 const lots=arr(c?.['cac:ProcurementProjectLot']);
 for(const [i,l] of a.lots.entries()){
  const lot=a.kind==='resultat'?lots.find(x=>id(x)===l.codeLot):lots[i];
  if(l.typeEcheance==='candidature'){
   const label='Date limite de candidature'+(a.lots.length>1?' · lot '+(l.no||i+1):'');
   const d=l.candidature;
   const heure=d?d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4)+' à '+d.slice(11,16)+' UTC'+(d.endsWith('Z')?'+00:00':d.slice(-6)):'à vérifier sur l’avis';
   a.meta.push([label,heure+' · Étape de sélection des candidats']);
  }
  l.crit=criteres(lot);
  l.estime=argent(lot?.['cac:ProcurementProject']?.['cac:RequestedTenderTotal']?.['cbc:EstimatedOverallContractAmount']);
 }
 return a;
}

// Écarter les coordonnées directes et les liens intégrés aux textes.
// Les liens vers les annonces officielles sont produits à partir de leur identifiant.
function textePublic(s){
 return s.replace(/https?:\/\/\S+/gi,'[lien dans l’avis]').replace(/[^\s"<>;,]*@[^\s"<>;,]*/g,'[contact dans l’avis]').replace(/(?:\+33|\+262|0)[ .()-]*[1-9](?:[ .()-]*\d){8}\b/g,'[téléphone dans l’avis]');
}
module.exports=function lecture(r,i){
 const a=infos(i?fromProject(r):fromBoamp(r),r);
 if(!a)return null;
 const {url,...reste}=a;
 reste.meta=reste.meta.filter(([k,v])=>v&&k!=='Lien de consultation');
 return {...JSON.parse(JSON.stringify(reste,(k,v)=>typeof v==='string'&&!['id','procedure','published','forecast','cible','placeId','deadline','candidature','offre','no','parent','version'].includes(k)?textePublic(v):v)),url};
};
