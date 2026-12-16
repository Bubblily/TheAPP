/* ============ Diagnostic des données (repris de la v2) ============ */
// ==================== DIAGNOSTIC DES DONNÉES ====================
// Fonction pure : reçoit la base brute (telle que dans Firebase) et renvoie la liste des anomalies.
// Chaque action "build(valeur)" renvoie un objet de mises à jour Firebase (chemins relatifs à la base active).
// ctx.inc(n) = incrément serveur (increment de Firebase).
function diagNormNom(s){return String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/(.)\1+/g,'$1');}
function diagUniteCanon(u){
  const x=String(u||'').trim().toLowerCase();
  if(x==='u'||x==='unité'||x==='unite'||x==='unités'||x==='pièce'||x==='piece')return 'U';
  if(x==='kg')return 'Kg';if(x==='g')return 'g';if(x==='l')return 'L';if(x==='ml')return 'ml';if(x==='cl')return 'cl';
  return String(u||'').trim();
}
function diagEstUnite(u){return diagUniteCanon(u)==='U';}
function detecterAnomalies(d,ctx){
  ctx=ctx||{};const inc=ctx.inc||(n=>({'.sv':{increment:n}}));
  const now=ctx.now||new Date();
  const out=[];
  const add=(niveau,titre,detail,actions,cat)=>out.push({niveau,titre,detail,actions:actions||[],cat:cat||''});
  const ent=o=>o?(Array.isArray(o)?o.map((v,i)=>[String(i),v]):Object.entries(o)):[];
  const recettesE=ent(d.recettes).filter(([,r])=>r);
  const stock=d.stock||{},prix=d.prixMatieres||{},stockPrev=d.stockPrev||{},stockDates=d.stockDates||{},exclus=d.stockExclus||{},seuils=d.seuilsCommande||{};
  const commandesE=ent(d.commandes).filter(([,c])=>c);
  const ventesE=ent(d.ventes).filter(([,v])=>v).sort((a,b)=>String(a[1].date).localeCompare(String(b[1].date)));
  const histE=ent(d.historique).filter(([,h])=>h);
  const fmtJ=iso=>String(iso||'').slice(0,10);
  const nf=x=>Number(x).toLocaleString('fr-FR',{maximumFractionDigits:3});
  const recParId=new Map(recettesE.map(([,r])=>[r.id,r]));

  // Matières utilisées par les recettes (+ ingrédients maison) et leur unité
  const usage={},uniteMat={};
  recettesE.forEach(([,r])=>(r.ingredients||[]).forEach(i=>{const n=String(i.name||'').trim();usage[n]=(usage[n]||0)+1;if(!uniteMat[n])uniteMat[n]=i.unit;}));
  recettesE.forEach(([,r])=>{if(r.ingredientMaison===true&&r.nom){const n=r.nom.trim();if(!(n in usage))usage[n]=0;if(!uniteMat[n])uniteMat[n]=r.uniteProduite;}});

  // ---------- 1. Fermetures de caisse en double ----------
  const fermG={};
  ent(d.fermetures).forEach(([k,f])=>{if(!f)return;const key=[fmtJ(f.date),f.montantCompte,f.ecart,f.totalVentes].join('|');(fermG[key]=fermG[key]||[]).push([k,f]);});
  Object.values(fermG).filter(g=>g.length>1).forEach(g=>{
    g.sort((a,b)=>String(a[1].date).localeCompare(String(b[1].date)));
    const f=g[0][1];
    add('critique',`Fermeture de caisse du ${fmtJ(f.date)} enregistrée ${g.length} fois`,
      `Même montant compté (${nf(f.montantCompte)} DH) et même écart (${nf(f.ecart)} DH). Le fond de caisse et les totaux sont faussés.`,
      [{label:`Garder la première, supprimer les ${g.length-1} autres`,build:()=>{const u={};g.slice(1).forEach(([k])=>u['fermetures/'+k]=null);return u;}}],'Caisse');
  });

  // ---------- 2. Ventes en double (double appui, < 1,5 s) ----------
  for(let i=1;i<ventesE.length;i++){
    const [k1,a]=ventesE[i-1],[k2,b]=ventesE[i];
    if(a.comboId||b.comboId||a.glovo||b.glovo)continue;
    if(a.recetteId!==b.recetteId||a.qty!==b.qty||a.prixUnit!==b.prixUnit||a.date===b.date)continue;
    const dt=(new Date(b.date)-new Date(a.date))/1000;
    if(dt<0||dt>=1.5)continue;
    const hk=histE.find(([,h])=>h.type==='vente'&&h.date===b.date);
    add('important',`Vente en double : ${b.recetteNom} ×${b.qty} le ${fmtJ(b.date)}`,
      `Deux enregistrements identiques à ${dt.toFixed(1)} s d'intervalle (${String(a.date).slice(11,19)} et ${String(b.date).slice(11,19)} UTC) : très probablement un double appui. Montant en trop : ${nf(b.qty*b.prixUnit)} DH.`,
      [{label:'Supprimer le doublon',build:()=>{const u={['ventes/'+k2]:null};if(hk)u['historique/'+hk[0]]=null;return u;}}],'Ventes');
  }

  // ---------- 3. Achats en double ----------
  const achG={};
  commandesE.forEach(([k,c])=>{const key=[c.date,c.matiere,c.qty,c.prixTotal,c.fournisseur||''].join('|');(achG[key]=achG[key]||[]).push([k,c]);});
  Object.values(achG).filter(g=>g.length>1).forEach(g=>{
    const c=g[0][1];
    add('important',`Achat saisi ${g.length} fois : ${c.matiere} (${nf(c.qty)}) le ${c.date}`,
      `Même date, même quantité, même prix (${nf(c.prixTotal)} DH)${c.fournisseur?', même fournisseur ('+c.fournisseur+')':''}. Vérifie ta facture : si c'était bien un seul achat, le stock est gonflé de ${nf(c.qty*(g.length-1))}.`,
      [{label:`Supprimer ${g.length-1} doublon(s) et retirer la quantité du stock`,build:()=>{const u={};let q=0;g.slice(1).forEach(([k,x])=>{u['commandes/'+k]=null;if(!x.horsStock)q+=x.qty;});if(q)u['stock/'+c.matiere]=inc(-q);return u;}}],'Achats');
  });

  // ---------- 4. Prix d'achat aberrants ----------
  const parMat={};commandesE.forEach(([k,c])=>{(parMat[c.matiere]=parMat[c.matiere]||[]).push([k,c]);});
  const actionPrix=(m,k,c,ref)=>({label:`Prix total payé le ${c.date} (${c.qty} u.)`,input:{type:'number',valeur:+(c.prixTotal).toFixed(2)},build:(v)=>{
    v=parseFloat(v);if(!(v>0))throw new Error('Prix invalide');const pu=v/c.qty;
    const u={['commandes/'+k+'/prixTotal']:v,['commandes/'+k+'/prixUnit']:pu};
    if(prix[m]!=null&&Math.abs(prix[m]-c.prixUnit)<1e-9)u['prixMatieres/'+m]=pu;return u;}});
  Object.entries(parMat).forEach(([m,l])=>{
    if(l.length<2)return;
    if(l.length===2){
      const [[k1,c1],[k2,c2]]=l;if(!(c1.prixUnit>0&&c2.prixUnit>0))return;
      const ratio=Math.max(c1.prixUnit,c2.prixUnit)/Math.min(c1.prixUnit,c2.prixUnit);
      if(ratio<10)return;
      add('important',`Prix d'achat incohérents : ${m}`,
        `Achat du ${c1.date} : ${nf(c1.qty)} pour ${nf(c1.prixTotal)} DH (${nf(c1.prixUnit)} DH/u.) · achat du ${c2.date} : ${nf(c2.qty)} pour ${nf(c2.prixTotal)} DH (${nf(c2.prixUnit)} DH/u.). Écart ×${nf(Math.round(ratio))} : l'un des deux est probablement mal saisi, ce qui fausse le coût matière. Corrige le prix total de celui qui est faux.`,
        [actionPrix(m,k1,c1),actionPrix(m,k2,c2)],'Achats');
      return;
    }
    l.forEach(([k,c])=>{
      const autres=l.filter(([k2])=>k2!==k).map(([,x])=>x.prixUnit).filter(x=>x>0).sort((a,b)=>a-b);
      if(!autres.length||!(c.prixUnit>0))return;
      const med=autres[Math.floor(autres.length/2)];
      const ratio=c.prixUnit>med?c.prixUnit/med:med/c.prixUnit;
      if(ratio<10)return;
      add('important',`Prix d'achat suspect : ${m} le ${c.date}`,
        `${nf(c.qty)} pour ${nf(c.prixTotal)} DH, soit ${nf(c.prixUnit)} DH l'unité, alors que les autres achats sont autour de ${nf(med)} DH (×${nf(Math.round(ratio))}). Le coût matière (CMP) en est faussé.`,
        [{...actionPrix(m,k,c),input:{type:'number',valeur:+(med*c.qty).toFixed(2)}}],'Achats');
    });
  });

  // ---------- 5. Noms de matières en double (variantes d'écriture) ----------
  const tousNoms=new Set([...Object.keys(usage),...Object.keys(stock),...Object.keys(prix),...Object.keys(stockPrev),...commandesE.map(([,c])=>c.matiere)].filter(Boolean));
  const grp={};tousNoms.forEach(n=>{const k=diagNormNom(n);(grp[k]=grp[k]||[]).push(n);});
  const nomsFusion=new Set();
  Object.values(grp).filter(g=>g.length>1).forEach(g=>{
    g.forEach(n=>nomsFusion.add(n));
    const score=n=>(usage[n]||0)*1000+(stock[n]!=null?10:0)+(commandesE.filter(([,c])=>c.matiere===n).length);
    g.sort((a,b)=>score(b)-score(a));
    const desc=g.map(n=>`« ${n} » (${usage[n]||0} recette(s), stock ${stock[n]!=null?nf(stock[n]):'—'}, prix ${prix[n]!=null?nf(prix[n]):'—'})`).join(' · ');
    add('important',`Même matière écrite de ${g.length} façons : ${g.join(' / ')}`,
      `${desc}. Le stock, les achats et les prix sont éclatés sur plusieurs fiches.`,
      (()=>{let cibles=g.filter(n=>(usage[n]||0)>0);if(!cibles.length)cibles=g.filter(n=>stock[n]!=null);if(!cibles.length)cibles=[g[0]];
        return cibles.map(cible=>({label:`Tout regrouper sous « ${cible} »`,build:()=>fusionMatieres(d,g.filter(n=>n!==cible),cible)}));})(),'Matières');
  });

  // ---------- 6. Stock aberrant (sans commune mesure avec les achats) ----------
  Object.entries(stock).forEach(([n,v])=>{
    if(exclus[n]||!(v>0))return;
    const achete=commandesE.filter(([,c])=>c.matiere===n).reduce((s,[,c])=>s+(c.qty||0),0);
    if(!(achete>0)||v<=5*achete||v<=10)return;
    const u=uniteMat[n]||'';const suggere=(diagUniteCanon(u)==='Kg'||diagUniteCanon(u)==='L')?+(v/1000).toFixed(3):'';
    const pu=prix[n]||0;
    add('critique',`Stock aberrant : ${n} = ${nf(v)} ${u}`,
      `Tu n'en as acheté que ${nf(achete)} ${u} au total${pu?`, et ce stock est valorisé ${nf(Math.round(v*pu))} DH`:''}. ${suggere!==''?`Probablement une saisie en g/ml au lieu de ${u} (${nf(suggere)} ${u} ?).`:''} Saisis le stock réellement compté : il servira de nouveau comptage daté d'aujourd'hui.`,
      [{label:`Stock réel compté (${u})`,input:{type:'number',valeur:suggere},build:(val)=>{
        val=parseFloat(val);if(!(val>=0))throw new Error('Quantité invalide');
        const iso=now.toISOString();const ik=ctx.nouvelleCle?ctx.nouvelleCle('inventaires'):('diag'+Date.now());
        return {['stock/'+n]:val,['stockPrev/'+n]:val,['stockDates/'+n]:iso,
          ['inventaires/'+ik]:{date:iso,partiel:true,correctionDiagnostic:true,matieres:[n],stock:{[n]:val},
            pertes:{[n]:{theo:val,reel:val,ecart:0,pertePct:0,cmp:pu||0,exclu:true}},totalValeurTheo:0,totalValeurEcart:0,tauxPerteGlobal:0}};}}],'Stock');
  });

  // ---------- 7. Quantités décimales sur des articles à l'unité ----------
  const dec=Object.entries(stock).filter(([n,v])=>diagEstUnite(uniteMat[n])&&typeof v==='number'&&Math.abs(v-Math.round(v))>1e-9&&Math.abs(v-Math.round(v))<0.01);
  if(dec.length)add('info',`${dec.length} article(s) à l'unité avec un stock à virgule`,
    dec.map(([n,v])=>`${n} : ${nf(v)} → ${Math.round(v)}`).join(' · ')+'. Reste d\'une faute de frappe au comptage (ex. 549,999).',
    [{label:'Arrondir à l\'unité',build:()=>{const u={};dec.forEach(([n,v])=>u['stock/'+n]=Math.round(v));return u;}}],'Stock');

  // ---------- 8. Unités écrites différemment ----------
  const unitFix=[];
  recettesE.forEach(([ri,r])=>(r.ingredients||[]).forEach((ing,j)=>{const c=diagUniteCanon(ing.unit);if(c&&c!==ing.unit)unitFix.push([ri,j,ing.unit,c,ing.name]);}));
  if(unitFix.length){
    const ex=[...new Set(unitFix.map(x=>`« ${x[2]} » → « ${x[3]} »`))].join(', ');
    add('info',`${unitFix.length} ligne(s) de recette avec une unité non standard`,`${ex}. Une même matière se retrouve avec deux unités (ex. Serviettes en « U » et « unité »).`,
      [{label:'Uniformiser les unités',build:()=>{const u={};unitFix.forEach(([ri,j,,c])=>u[`recettes/${ri}/ingredients/${j}/unit`]=c);return u;}}],'Recettes');
  }

  // ---------- 9. Ingrédient présent deux fois dans une recette ----------
  recettesE.forEach(([ri,r])=>{
    const ings=r.ingredients||[];const c={};ings.forEach(i=>{const n=String(i.name||'').trim();c[n]=(c[n]||0)+1;});
    const dbl=Object.keys(c).filter(n=>c[n]>1);
    if(!dbl.length)return;
    add('important',`Recette « ${r.nom} » : ${dbl.join(', ')} présent ${dbl.length>1?'plusieurs':'deux'} fois`,
      ings.filter(i=>dbl.includes(String(i.name).trim())).map(i=>`${i.name} ${nf(i.qty)} ${i.unit}`).join(' + ')+'. La consommation est comptée plusieurs fois (le calcul de capacité, lui, ne voit que la première ligne).',
      [{label:'Fusionner les lignes (quantités additionnées)',build:()=>({[`recettes/${ri}/ingredients`]:fusionLignes(ings)})}],'Recettes');
  });

  // ---------- 10. Prix de matières orphelins ----------
  const orph=Object.keys(prix).filter(n=>!(n in usage)&&stock[n]==null&&!nomsFusion.has(n));
  if(orph.length)add('info',`${orph.length} prix enregistré(s) pour des matières qui n'existent plus`,orph.join(', ')+'.',
    [{label:'Supprimer ces prix',build:()=>{const u={};orph.forEach(n=>u['prixMatieres/'+n]=null);return u;}}],'Matières');

  // ---------- 11. Articles en stock qu'aucune recette n'utilise ----------
  const groupeUtilise=n=>(grp[diagNormNom(n)]||[n]).some(x=>x in usage);
  const inutil=Object.keys(stock).filter(n=>!groupeUtilise(n)&&!exclus[n]);
  inutil.forEach(n=>add('important',`« ${n} » est en stock mais aucune recette ne l'utilise`,
    `Stock : ${nf(stock[n])}. Il n'est donc jamais déduit par les ventes${/couvercle/i.test(n)?' : ajoute-le aux boissons servies avec couvercle (Recettes → modifier)':''}. Si l'article n'est plus utilisé, exclus-le du stock.`,
    [{label:'Exclure du stock',build:()=>({['stockExclus/'+n]:true})}],'Recettes'));

  // ---------- 12. Recettes de boissons sans gobelet / sans paille ----------
  const estBoisson=r=>/boisson|frapp|milkshake|jus|bubble|protein|th[ée]|infusion/i.test(r.cat||'');
  const estFroide=r=>/froid|frapp|milkshake|jus|bubble|iced|frappe/i.test((r.cat||'')+' '+(r.nom||''));
  const sansGob=[],sansPaille=[],sansServ=[];
  recettesE.forEach(([,r])=>{
    if(!estBoisson(r)||r.ingredientMaison)return;
    const noms=(r.ingredients||[]).map(i=>String(i.name).toLowerCase());
    if(/eau 33|scoop/i.test(r.nom))return;
    if(!noms.some(n=>n.startsWith('goblet')||n.startsWith('gobelet')))sansGob.push(r.nom);
    if(estFroide(r)&&!noms.some(n=>n.startsWith('paille')))sansPaille.push(r.nom);
    if(!noms.some(n=>n.startsWith('serviette')))sansServ.push(r.nom);
  });
  if(sansGob.length)add('important',`${sansGob.length} boisson(s) sans gobelet dans la recette`,sansGob.join(', ')+'. Les gobelets ne sont pas déduits quand elles sont vendues.',[],'Recettes');
  if(sansPaille.length)add('important',`${sansPaille.length} boisson(s) froide(s) sans paille dans la recette`,sansPaille.join(', ')+'.',[],'Recettes');
  if(sansServ.length)add('info',`${sansServ.length} boisson(s) sans serviette dans la recette`,sansServ.join(', ')+'. À vérifier : d\'autres boissons en comptent 1 à 1,5.',[],'Recettes');

  // ---------- 12b. Ingrédient maison rangé comme topping / supplément ----------
  recettesE.forEach(([ri,r])=>{
    if(r.ingredientMaison!==true||!/topping|suppl/i.test(r.cat||''))return;
    const nbV=ventesE.reduce((s,[,v])=>s+([...(v.supplements||[]),...(v.toppings||[])].some(a=>a.id===r.id)?(v.qty||0):0),0);
    add('important',`« ${r.nom} » est un ingrédient maison classé en « ${r.cat} »`,
      `Sa recette décrit la fabrication d'un lot entier (${r.mesureProduite} ${r.uniteProduite} : ${(r.ingredients||[]).map(i=>i.qty+' '+i.unit+' '+i.name).join(' + ')}). Il apparaît pourtant dans la caisse comme topping (${nbV} vente(s)) : chaque vente compterait un lot entier en stock et en coût. La version 2 l'ignore dans les calculs. Remets-le en « Ingrédient Maison » et vends plutôt une recette de topping qui en utilise une portion.`,
      [{label:'Classer en « Ingrédient Maison »',build:()=>({[`recettes/${ri}/cat`]:'Ingrédient Maison'})}],'Recettes');
  });

  // ---------- 12c. Pertes des comptages recalculées avec les recettes ACTUELLES ----------
  // Chaque comptage a enregistré sa perte avec les recettes du jour (sans suppléments, doses de l'époque).
  // On rejoue chaque comptage : comptage précédent + achats + productions − consommation (recettes actuelles,
  // suppléments compris) entre les deux. L'heure exacte des achats vient de leur clé Firebase.
  {
    const PUSH='-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';
    const heureCle=k=>{if(typeof k!=='string'||k.length<8||k[0]!=='-')return null;let t=0;for(const ch of k.slice(0,8)){const i=PUSH.indexOf(ch);if(i<0)return null;t=t*64+i;}return new Date(t).toISOString();};
    const achatsT=commandesE.filter(([,c])=>!c.horsStock).map(([k,c])=>({t:heureCle(k)||(c.date+'T12:00:00.000Z'),n:c.matiere,q:c.qty||0}));
    const prodT=[];
    ent(d.productionsIM).forEach(([k,p])=>{if(!p)return;const t=heureCle(k)||(p.date+'T12:00:00.000Z');
      prodT.push({t,n:String(p.recetteNom||'').trim(),q:p.qtyProduite||0});
      const r=recParId.get(p.recetteId);(r&&r.ingredients||[]).forEach(i=>prodT.push({t,n:String(i.name).trim(),q:-(i.qty||0)*(p.ratio||0)}));});
    const consoEntre=(n,a,b)=>{let t=0;ventesE.forEach(([,v])=>{if(!(v.date>=a&&v.date<b))return;
      const rs=[recParId.get(v.recetteId)];[...(v.supplements||[]),...(v.toppings||[])].forEach(x=>{const r=recParId.get(x.id);if(r&&r.ingredientMaison!==true)rs.push(r);});
      rs.forEach(r=>(r&&r.ingredients||[]).forEach(i=>{if(String(i.name).trim()===n)t+=(i.qty||0)*(v.qty||0);}));});return t;};
    const entreesEntre=(n,a,b)=>achatsT.concat(prodT).reduce((s,x)=>s+(x.n===n&&x.t>=a&&x.t<b?x.q:0),0);
    const invs=ent(d.inventaires).filter(([,i])=>i&&i.pertes).sort((a,b)=>String(a[1].date).localeCompare(String(b[1].date)));
    const precedent={};const upd={};const lignes=[];let T0=0,E0=0,T1=0,E1=0;
    invs.forEach(([k,inv])=>{
      let t0=0,e0=0,t1=0,e1=0,change=false;
      Object.entries(inv.pertes).forEach(([n,p])=>{
        const cmp=p.cmp||0,exclu=!!p.exclu;
        if(!exclu&&p.theo>0&&cmp>0){t0+=p.theo*cmp;if(p.ecart>0)e0+=p.ecart*cmp;}
        let theo=p.theo;
        const pr=precedent[n];
        if(pr){ // rejeu complet depuis le comptage précédent
          theo=Math.max(0,pr.reel+entreesEntre(n,pr.date,inv.date)-consoEntre(n,pr.date,inv.date));
        }else if(!p.supplementsDeduits){ // premier comptage : on retire seulement les suppléments non déduits
          let ad=0;ventesE.forEach(([,v])=>{if(!(v.date>=(d.stockInitDate||'')&&v.date<inv.date))return;
            [...(v.supplements||[]),...(v.toppings||[])].forEach(x=>{const r=recParId.get(x.id);if(!r||r.ingredientMaison===true)return;
              (r.ingredients||[]).forEach(i=>{if(String(i.name).trim()===n)ad+=(i.qty||0)*(v.qty||0);});});});
          theo=Math.max(0,p.theo-ad);
        }
        precedent[n]={date:inv.date,reel:Number(p.reel)||0};
        const ecart=theo-(Number(p.reel)||0);
        if(Math.abs(theo-p.theo)>1e-6){
          change=true;const base=`inventaires/${k}/pertes/${n}/`;
          if(p.theoInitial==null)upd[base+'theoInitial']=p.theo;
          upd[base+'theo']=theo;upd[base+'ecart']=ecart;upd[base+'pertePct']=theo>0?ecart/theo*100:0;upd[base+'supplementsDeduits']=true;
          if(String(stockDates[n]||'')===String(inv.date))upd['stockPrev/'+n]=theo;
          const pa=Math.max(0,p.ecart||0),pn=Math.max(0,ecart);
          if(Math.abs(pa-pn)>0.0005)lignes.push(`${fmtJ(inv.date)} · ${n} : perte ${nf(+pa.toFixed(3))} → ${nf(+pn.toFixed(3))}`);
        }
        if(!exclu&&theo>0&&cmp>0){t1+=theo*cmp;if(ecart>0)e1+=ecart*cmp;}
      });
      T0+=t0;E0+=e0;T1+=t1;E1+=e1;
      if(change){upd[`inventaires/${k}/totalValeurTheo`]=t1;upd[`inventaires/${k}/totalValeurEcart`]=e1;upd[`inventaires/${k}/tauxPerteGlobal`]=t1>0?e1/t1*100:0;}
    });
    if(lignes.length){
      const pct=(e,t)=>t>0?(100*e/t).toFixed(2).replace('.',',')+' %':'0 %';
      add('important',`Taux de perte à recalculer avec tes recettes actuelles : ${pct(E0,T0)} → ${pct(E1,T1)}`,
        `Chaque comptage a gardé la perte calculée avec les recettes de l'époque (suppléments non déduits, doses modifiées depuis, erreurs corrigées). Recalcul avec les recettes d'aujourd'hui : ${lignes.join(' · ')}. Les quantités comptées et le stock ne changent pas. À refaire après chaque correction de recette.`,
        [{label:'Recalculer les pertes de tous les comptages',build:()=>({...upd})}],'Pertes');
    }
  }

  // ---------- 12d. Comptages avec une très grosse perte ----------
  ent(d.inventaires).filter(([,i])=>i&&i.pertes).forEach(([k,inv])=>{
    Object.entries(inv.pertes).forEach(([n,p])=>{
      if(p.exclu||!(p.theo>0)||!(p.cmp>0))return;
      const val=Math.max(0,p.ecart)*p.cmp;
      if(!(p.pertePct>=50&&val>=20))return;
      const autresT=(inv.totalValeurTheo||0)-p.theo*p.cmp,autresE=(inv.totalValeurEcart||0)-val;
      add('important',`Comptage du ${fmtJ(inv.date)} : ${n} à ${nf(Math.round(p.pertePct))} % de perte (${nf(Math.round(val))} DH)`,
        `Théorique ${nf(+p.theo.toFixed(3))}, compté ${nf(p.reel)}. Si ce comptage était faux (article oublié dans un placard, saisie avant réception d'un achat…), tu peux l'exclure du taux de perte : la quantité comptée reste ton stock, seule la perte n'est plus prise en compte. Si la perte est réelle, laisse-le.`,
        [{label:'Exclure ce comptage du taux de perte',build:()=>({[`inventaires/${k}/pertes/${n}/exclu`]:true,
          [`inventaires/${k}/totalValeurTheo`]:Math.max(0,autresT),[`inventaires/${k}/totalValeurEcart`]:Math.max(0,autresE),
          [`inventaires/${k}/tauxPerteGlobal`]:autresT>0?Math.max(0,autresE)/autresT*100:0})}],'Pertes');
    });
  });

  // ---------- 13. Recettes en double ou oubliées ----------
  const parNom={};recettesE.forEach(([,r])=>{const k=diagNormNom(r.nom)+'|'+diagNormNom(r.cat);(parNom[k]=parNom[k]||[]).push(r);});
  const dblR=Object.values(parNom).filter(g=>g.length>1).map(g=>`${g[0].nom} (${g[0].cat}) ×${g.length}`);
  if(dblR.length)add('info','Recettes en double (même nom, même catégorie)',dblR.join(', ')+'.',[],'Recettes');
  const copies=recettesE.filter(([,r])=>/^copie de /i.test(r.nom||'')).map(([,r])=>`${r.nom} (${r.prix} DH)`);
  if(copies.length)add('info','Recette(s) dupliquée(s) jamais renommée(s)',copies.join(', ')+'.',[],'Recettes');

  // ---------- 14. Stock théorique négatif / articles jamais recomptés ----------
  const fullInv=ent(d.inventaires).map(([,i])=>i).filter(i=>i&&!i.partiel).map(i=>i.date).sort();
  const base=fullInv.length?fullInv[fullInv.length-1]:d.stockInitDate;
  const theo={};Object.keys(stock).forEach(n=>theo[n]=stock[n]||0);
  const lim30=new Date(now);lim30.setDate(lim30.getDate()-30);const lim30Iso=lim30.toISOString();const conso30={};
  ventesE.forEach(([,v])=>{
    const lignes=[];const r=recParId.get(v.recetteId);if(r)lignes.push(r);
    [...(v.supplements||[]),...(v.toppings||[])].forEach(a=>{const ra=recParId.get(a.id);if(ra&&ra.ingredientMaison!==true)lignes.push(ra);});
    lignes.forEach(rr=>(rr.ingredients||[]).forEach(ing=>{const n=String(ing.name).trim();const since=stockDates[n]||base;
      if(!since||v.date>=since)theo[n]=(theo[n]||0)-ing.qty*(v.qty||0);
      if(v.date>=lim30Iso)conso30[n]=(conso30[n]||0)+ing.qty*(v.qty||0);}));
  });
  const neg=Object.entries(theo).filter(([n,v])=>v<-1e-6&&!exclus[n]);
  if(neg.length)add('important',`${neg.length} article(s) avec un stock théorique négatif`,
    neg.map(([n,v])=>`${n} : ${nf(+v.toFixed(2))}`).join(' · ')+'. Il manque des achats saisis, ou la recette consomme trop : à recompter.',[],'Stock');
  const vieux=Object.keys(conso30).filter(n=>!exclus[n]&&(n in stock)).map(n=>[n,stockDates[n]||base]).filter(([,dte])=>dte&&(now-new Date(dte))/864e5>60);
  if(vieux.length)add('info',`${vieux.length} article(s) consommé(s) mais pas recompté(s) depuis plus de 60 jours`,
    vieux.map(([n,dte])=>`${n} (${fmtJ(dte)})`).join(', ')+'. Le stock affiché repose uniquement sur le calcul : fais un comptage.',[],'Stock');

  // ---------- 15. Ventes liées à une recette supprimée ----------
  const inconnues={};ventesE.forEach(([,v])=>{if(v.recetteId!==-1&&!recParId.has(v.recetteId))inconnues[v.recetteNom]=(inconnues[v.recetteNom]||0)+(v.qty||0);});
  if(Object.keys(inconnues).length)add('info','Ventes rattachées à une recette qui n\'existe plus',Object.entries(inconnues).map(([n,q])=>`${n} ×${q}`).join(', ')+'. Elles ne déduisent rien du stock et n\'ont pas de coût matière.',[],'Ventes');

  // ---------- 16. Historique caisse ≠ ventes ----------
  const vj={},hj={};
  ventesE.forEach(([,v])=>{vj[fmtJ(v.date)]=(vj[fmtJ(v.date)]||0)+(v.qty||0);});
  histE.forEach(([,h])=>{if(h.type!=='vente'||h.partenaire)return;(h.entries||[]).forEach(e=>{hj[fmtJ(h.date)]=(hj[fmtJ(h.date)]||0)+(e.qty||0);});});
  const jd=Object.keys({...vj,...hj}).filter(j=>(vj[j]||0)!==(hj[j]||0)).sort();
  if(jd.length)add('info',`Historique caisse différent des ventes sur ${jd.length} jour(s)`,
    `Dernier en date : ${jd.slice(-3).map(j=>`${j} (${vj[j]||0} vendus / ${hj[j]||0} dans l'historique)`).join(', ')}. Cause : l'ancienne version corrigeait les ventes sans mettre à jour l'historique. La nouvelle version enregistre chaque correction dans l'historique ; les ventes restent la référence.`,[],'Ventes');

  // ---------- 17. Écarts de caisse importants ----------
  const ecarts=ent(d.fermetures).map(([,f])=>f).filter(f=>f&&Math.abs(f.ecart||0)>=100);
  const ecU={};ecarts.forEach(f=>{ecU[fmtJ(f.date)+'|'+f.ecart]=f;});
  const ecL=Object.values(ecU).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  if(ecL.length)add('info',`${ecL.length} fermeture(s) avec un écart de caisse ≥ 100 DH`,ecL.map(f=>`${fmtJ(f.date)} : ${f.ecart>0?'+':''}${nf(f.ecart)} DH`).join(' · ')+'.',[],'Caisse');

  // ---------- 18. Sécurité ----------
  if(d.settings&&d.settings.pexelsKey)add('info','Clé API Pexels stockée dans la base','Tout compte connecté (Manager compris) peut la lire. Si tu ne t\'en sers plus, supprime-la ; sinon régénère-la de temps en temps sur pexels.com.',
    [{label:'Supprimer la clé de la base',build:()=>({'settings/pexelsKey':null})}],'Sécurité');

  const ordre={critique:0,important:1,info:2};
  out.sort((a,b)=>ordre[a.niveau]-ordre[b.niveau]);
  return out;
}
function fusionLignes(ings){
  const m=new Map();
  ings.forEach(i=>{const n=String(i.name).trim();if(m.has(n)){m.get(n).qty=+(m.get(n).qty+i.qty).toFixed(6);}else m.set(n,{...i,name:n});});
  return [...m.values()];
}
// Regroupe plusieurs noms de matière sous un seul (recettes, stock, prix, achats, seuils…)
function fusionMatieres(d,sources,cible){
  const u={};const ent=o=>o?(Array.isArray(o)?o.map((v,i)=>[String(i),v]):Object.entries(o)):[];
  const S=new Set(sources);
  ent(d.recettes).forEach(([ri,r])=>{
    if(!r||!(r.ingredients||[]).some(i=>S.has(String(i.name).trim())))return;
    u[`recettes/${ri}/ingredients`]=fusionLignes(r.ingredients.map(i=>S.has(String(i.name).trim())?{...i,name:cible}:i));
  });
  const stock=d.stock||{};
  if(sources.some(n=>stock[n]!=null)){u['stock/'+cible]=+[cible,...sources].reduce((s,n)=>s+(Number(stock[n])||0),0).toFixed(6);}
  ['stockPrev','stockDates','prixMatieres','seuilsCommande','stockExclus'].forEach(node=>{
    const o=d[node]||{};
    sources.forEach(n=>{if(o[n]!=null){if(o[cible]==null&&u[node+'/'+cible]===undefined&&node!=='stockPrev')u[node+'/'+cible]=o[n];u[node+'/'+n]=null;}});
  });
  sources.forEach(n=>{if(stock[n]!=null)u['stock/'+n]=null;});
  ent(d.commandes).forEach(([k,c])=>{if(c&&S.has(c.matiere))u['commandes/'+k+'/matiere']=cible;});
  return u;
}
