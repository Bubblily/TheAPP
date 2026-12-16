/* ============ Stock, comptage, achats ============ */
'use strict';
const ST = { filtre: 'prio', q: '', cat: 'all', cop: '', cj: '' };
const unite = n => cache().mat[n]?.unit || '';
const fmtQ = (q, n) => estUnite(unite(n)) ? nf(Math.floor(q)) : nfq(+q.toFixed(3));
function dateRupture(n) { const jc = couverture(n); if (jc == null) return null; const d = new Date(); d.setDate(d.getDate() + Math.floor(jc)); return d; }
function chipCouv(n) {
  const s = statutMat(n), jc = couverture(n);
  if (s === 'rupture') return '<span class="chip c-red">Rupture</span>';
  if (jc == null) return '<span class="chip c-gray">Pas de conso</span>';
  const j = Math.floor(jc); const t = j > 365 ? '> 1 an' : j + ' jour' + (j > 1 ? 's' : '');
  return `<span class="chip ${j < 3 ? 'c-red' : j < 14 ? 'c-car' : 'c-gray'}">${t}</span>`;
}
function dernierComptage(n) { return (D.stockDates || {})[n] || null; }
function joursDepuis(iso) { return iso ? Math.floor((Date.now() - new Date(iso)) / 864e5) : null; }
/* ---- comptage : enregistre la quantité réelle d'un ou plusieurs articles (une seule écriture) ---- */
function enregistrerComptage(entrees) {
  const prev = previsionnel(); const iso = new Date().toISOString(); const pertes = {}; const u = {};
  let T = 0, E = 0;
  Object.entries(entrees).forEach(([n, reel]) => {
    const theo = prev[n] || 0, ecart = theo - reel, c = cmp(n);
    pertes[n] = { theo, reel, ecart, pertePct: theo > 0 ? ecart / theo * 100 : 0, cmp: c };
    if (theo > 0 && c > 0) { T += theo * c; if (ecart > 0) E += ecart * c; }
    u['stock/' + n] = reel; u['stockPrev/' + n] = theo; u['stockDates/' + n] = iso;
  });
  u.stockPrevDate = iso; if (!D.stockInitDate) u.stockInitDate = iso;
  u['inventaires/' + nouvelleCle()] = { date: iso, partiel: true, matieres: Object.keys(entrees), stock: entrees, prevSnapshot: Object.fromEntries(Object.entries(pertes).map(([n, p]) => [n, p.theo])), pertes, tauxPerteGlobal: T > 0 ? E / T * 100 : 0, totalValeurTheo: T, totalValeurEcart: E };
  ecrire(u); return pertes;
}
function ficheArticle(n) {
  const c = cache(); const p = previsionnel()[n] || 0; const brut = c.prevBrut[n] || 0; const cj = consoJour()[n] || 0; const u = unite(n);
  const utilisePar = D.recettes.filter(r => (r.ingredients || []).some(i => String(i.name).trim() === n));
  const achats = c.commandes.filter(x => x.matiere === n).slice(-5).reverse();
  let derP = null; ent(D.inventaires).forEach(([, i]) => { if (i?.pertes?.[n] && (!derP || i.date > derP.date)) derP = { date: i.date, ...i.pertes[n] }; });
  const dc = dernierComptage(n) || dateBaseComptage();
  ouvrir({
    titre: n, corps: `<div class="kpis"><div class="kpi"><span>Stock théorique</span><b>${fmtQ(p, n)} ${esc(u)}</b>${brut < 0 ? `<small style="color:var(--red)">calcul : ${nfq(+brut.toFixed(3))} (à recompter)</small>` : ''}</div><div class="kpi"><span>Conso / jour (30 j)</span><b>${nfq(+cj.toFixed(2))}</b></div><div class="kpi"><span>Couverture</span><b>${couverture(n) == null ? '—' : Math.floor(couverture(n)) + ' j'}</b></div><div class="kpi"><span>Coût moyen</span><b>${dh2(cmp(n))}</b></div></div>
      <div class="muted">Dernier comptage : ${dc ? dateFr(dc) + ' (il y a ' + joursDepuis(dc) + ' j)' : 'jamais'} · stock enregistré ${nfq(+(Number(D.stock?.[n]) || 0).toFixed(3))} ${esc(u)} (comptage + achats)</div>
      ${derP ? `<div class="muted">Comptage du ${dateFr(derP.date)} : théorique ${nfq(+derP.theo.toFixed(3))}, compté ${nfq(derP.reel)}, ${derP.ecart > 0.0005 ? `<b style="color:var(--red)">perte ${nfq(+derP.ecart.toFixed(3))}</b>` : 'pas de perte'}${derP.exclu ? ' (exclu du taux de perte)' : ''}</div>` : ''}
      <label class="f">Compter maintenant (${esc(u)})<div class="row"><input class="inp" id="fc" inputmode="decimal" placeholder="Quantité réelle" style="flex:1"><button class="btn p" data-fc>Enregistrer</button></div></label>
      <h2 style="font-size:15px">Utilisé dans ${utilisePar.length} recette(s)</h2><div class="muted">${utilisePar.map(r => esc(r.nom) + ' (' + nfq((r.ingredients.find(i => String(i.name).trim() === n) || {}).qty) + ')').join(' · ') || 'Aucune : il n’est jamais déduit par les ventes.'}</div>
      ${achats.length ? `<h2 style="font-size:15px">Derniers achats</h2>${achats.map(a => `<div class="row small"><span style="flex:1">${dateFr(a.date)} · ${nfq(a.qty)} ${esc(u)}${a.fournisseur ? ' · ' + esc(a.fournisseur) : ''}</span><b>${dh2(a.prixTotal)}</b></div>`).join('')}` : ''}`,
    actions: [{ label: (D.stockExclus || {})[n] ? 'Réafficher dans le stock' : 'Exclure du stock', cls: 'dan', fn: () => { ecrire({ ['stockExclus/' + n]: (D.stockExclus || {})[n] ? null : true }); toast((D.stockExclus || {})[n] ? n + ' exclu' : n + ' réaffiché'); } }, { label: 'Saisir un achat', fn: () => { setTimeout(() => dlgAchat(null, n), 10); } }, { label: 'Fermer', cls: 'p' }],
    onOpen: el => el.querySelector('[data-fc]').addEventListener('click', () => { let v = num(el, '#fc'); if (v == null || v < 0) return toast('Quantité invalide'); if (estUnite(u)) v = Math.round(v); const pe = enregistrerComptage({ [n]: v }); fermer(); toast(`✓ ${n} : ${nfq(v)} ${u}${pe[n].ecart > 0.0005 ? ' · perte ' + nfq(+pe[n].ecart.toFixed(3)) : ''}`); })
  });
}
function dlgProduction() {
  const ims = D.recettes.filter(r => r.ingredientMaison === true && r.mesureProduite > 0);
  if (!ims.length) return toast('Aucun ingrédient maison défini');
  const det = el => { const r = ims.find(x => x.id === Number(val(el, '#pr'))); const q = num(el, '#pq') || 0; el.querySelector('#pdet').innerHTML = r ? `Lot de référence : ${nfq(r.mesureProduite)} ${esc(r.uniteProduite)}<br>${(r.ingredients || []).map(i => `− ${nfq(+(i.qty * q / r.mesureProduite).toFixed(4))} ${esc(i.unit)} ${esc(i.name)}`).join('<br>')}` : ''; };
  ouvrir({
    titre: 'Production maison', corps: `<label class="f">Ingrédient maison<select class="inp" id="pr">${ims.map(r => `<option value="${r.id}">${esc(r.nom)} (${esc(r.uniteProduite)})</option>`).join('')}</select></label><label class="f">Quantité produite<input class="inp" id="pq" inputmode="decimal" placeholder="ex. 1"></label><div class="muted" id="pdet"></div>`,
    actions: [{ label: 'Annuler' }, {
      label: 'Enregistrer la production', cls: 'p', fn: el => {
        const r = ims.find(x => x.id === Number(val(el, '#pr'))); const q = num(el, '#pq'); if (!r || !(q > 0)) { toast('Quantité invalide'); return false; }
        const ratio = q / r.mesureProduite; const ds = auj(); const u = { ['stock/' + r.nom.trim()]: inc(q) };
        (r.ingredients || []).forEach(i => { const k = String(i.name).trim(); u['stock/' + k] = inc(-convertir(i.qty * ratio, i.unit, unite(k) || i.unit)); });
        u['productionsIM/' + nouvelleCle()] = { recetteId: r.id, recetteNom: r.nom, qtyProduite: q, unite: r.uniteProduite, ratio, date: ds, mk: ds.slice(0, 7) };
        ecrire(u); toast(`✓ ${nfq(q)} ${r.uniteProduite} de ${r.nom} produits`);
      }
    }],
    onOpen: el => { el.querySelector('.body').addEventListener('input', () => det(el)); el.querySelector('#pr').addEventListener('change', () => det(el)); det(el); }
  });
}
PAGES.stock = {
  titre: 'Stock', rendre() {
    const mats = matieresActives(); const prev = previsionnel();
    const stat = mats.map(n => ({ n, s: statutMat(n), jc: couverture(n), p: prev[n] || 0, v: (prev[n] || 0) * cmp(n), cat: cache().mat[n]?.cat || '' }));
    const rupt = stat.filter(x => x.s === 'rupture'), bas = stat.filter(x => x.s === 'bas');
    const vieux = stat.filter(x => (consoJour()[x.n] || 0) > 0 && joursDepuis(dernierComptage(x.n) || dateBaseComptage()) > 60);
    const valeur = stat.reduce((s, x) => s + x.v, 0);
    const cats = [...new Set(stat.map(x => x.cat).filter(Boolean))].sort();
    let rows = stat;
    if (ST.filtre === 'prio') rows = [...rupt, ...bas].sort((a, b) => (a.jc ?? -1) - (b.jc ?? -1));
    else if (ST.filtre === 'vieux') rows = vieux;
    if (ST.cat !== 'all') rows = rows.filter(x => x.cat === ST.cat);
    if (ST.q) rows = rows.filter(x => x.n.toLowerCase().includes(ST.q.toLowerCase()));
    if (ST.filtre === 'tout') rows = rows.slice().sort((a, b) => a.n.localeCompare(b.n, 'fr'));
    const seuilJ = parseFloat(String(ST.cj).replace(',', '.'));
    if (ST.cop && seuilJ >= 0) {
      const jcOf = x => x.s === 'rupture' ? 0 : x.jc;
      rows = rows.filter(x => { const j = jcOf(x); if (j == null) return false; return ST.cop === 'ge' ? j >= seuilJ : j <= seuilJ; }).sort((a, b) => ST.cop === 'ge' ? jcOf(b) - jcOf(a) : jcOf(a) - jcOf(b));
    }
    const exclus = Object.keys(D.stockExclus || {}).filter(k => D.stockExclus[k]);
    return entete('Stock', 'Couverture calculée sur les ventes des 30 derniers jours', `<button class="btn" data-a="prod">Production maison</button><button class="btn" data-a="achat">Saisir un achat</button><a class="btn p" href="#comptage">${ic('count', 18)} Comptage</a>`) + `<div class="main">
      <div class="kpis"><div class="kpi"><span>En rupture</span><b style="color:var(--red)">${rupt.length}</b></div><div class="kpi"><span>Moins de 14 jours</span><b style="color:var(--car)">${bas.length}</b></div><div class="kpi"><span>Pas recomptés depuis 60 j</span><b>${vieux.length}</b></div><div class="kpi"><span>Valeur du stock</span><b>${dh(valeur)}</b><small>au coût moyen d’achat</small></div><div class="kpi"><span>Taux de perte</span><b>${pct(tauxPerte(), 2)}</b></div></div>
      <nav class="pills" aria-label="Filtre"><button class="pill ${ST.filtre === 'prio' ? 'on' : ''}" data-a="stf" data-v="prio">À commander (${rupt.length + bas.length})</button><button class="pill ${ST.filtre === 'vieux' ? 'on' : ''}" data-a="stf" data-v="vieux">À recompter (${vieux.length})</button><button class="pill ${ST.filtre === 'tout' ? 'on' : ''}" data-a="stf" data-v="tout">Tout (${stat.length})</button></nav>
      <div class="stbar">
        <label class="stsearch">${ic('search', 16)}<input id="stq" type="search" data-in="stq" value="${esc(ST.q)}" placeholder="Rechercher un article" aria-label="Rechercher un article"></label>
        <select class="inp" data-ch="stcat" aria-label="Catégorie"><option value="all">Toutes catégories</option>${cats.map(c => `<option ${ST.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
        <div class="stcouv" role="group" aria-label="Filtre de couverture"><span class="lbl">Couverture</span><div class="sg">${[['', 'Toutes'], ['le', '≤'], ['ge', '≥']].map(([k, l]) => `<button class="${ST.cop === k ? 'on' : ''}" data-a="stcop" data-v="${k}" aria-pressed="${ST.cop === k}"${k ? ` aria-label="Couverture ${k === 'le' ? 'inférieure ou égale' : 'supérieure ou égale'} à"` : ''}>${l}</button>`).join('')}</div>${ST.cop ? `<label class="stj"><input id="stcj" type="number" min="0" step="1" inputmode="numeric" data-in="stcj" value="${esc(ST.cj)}" placeholder="14" aria-label="Nombre de jours"><span>jours</span></label>` : ''}</div>
      </div>
      <div class="scroll"><table class="t stack"><thead><tr><th scope="col">Article</th><th scope="col" class="r">Stock théorique</th><th scope="col">Couverture</th><th scope="col">Rupture</th><th scope="col" class="r">Valeur</th></tr></thead><tbody>
      ${rows.length ? rows.map(x => { const dr = dateRupture(x.n); const dc = dernierComptage(x.n) || dateBaseComptage(); return `<tr class="click" data-a="fiche" data-v="${enc(x.n)}"><th scope="row" style="font-weight:700">${esc(x.n)}<div class="small">${x.cat ? esc(x.cat) + ' · ' : ''}${(consoJour()[x.n] || 0) > 0 ? nfq(+consoJour()[x.n].toFixed(2)) + ' ' + esc(unite(x.n)) + ' / jour · ' : ''}compté le ${dc ? dateFr(dc) : '—'}</div></th><td class="r">${fmtQ(x.p, x.n)} ${esc(unite(x.n))}</td><td>${chipCouv(x.n)}</td><td>${x.s === 'rupture' ? 'Maintenant' : dr && x.jc < 366 ? dateFr(jour(dr)) : '—'}</td><td class="r">${dh(x.v)}</td></tr>`; }).join('') : `<tr><td colspan="5" class="empty">${ST.filtre === 'prio' ? 'Rien d’urgent à commander.' : 'Aucun article.'}</td></tr>`}
      </tbody></table></div>
      ${exclus.length ? `<details class="card pad"><summary style="font-weight:700;cursor:pointer">Articles exclus du stock (${exclus.length})</summary><div class="row" style="margin-top:10px">${exclus.map(n => `<button class="btn sm" data-a="fiche" data-v="${enc(n)}">${esc(n)}</button>`).join('')}</div></details>` : ''}
    </div>`;
  }
};
Object.assign(ACTIONS, { stcop: v => { ST.cop = v; if (!v) ST.cj = ''; else { if (ST.cj === '') ST.cj = '14'; if (ST.filtre === 'prio') ST.filtre = 'tout'; } rendre(); setTimeout(() => { const i = document.querySelector('[data-in="stcj"]'); if (i && v) { i.focus(); i.select(); } }, 0); }, stf: v => { ST.filtre = v; rendre(); }, fiche: v => ficheArticle(dec(v)), prod: () => dlgProduction(), achat: () => dlgAchat() });
INPUTS.stq = v => { ST.q = v; rendre(); }; INPUTS.stcat = v => { ST.cat = v; rendre(); }; INPUTS.stcj = v => { ST.cj = v; rendre(); };

/* ---- page Comptage ---- */
const CPT = { filtre: 'vieux', q: '', saisis: {} };
PAGES.comptage = {
  titre: 'Comptage', rendre() {
    const prev = previsionnel(); const mats = matieresActives();
    let rows = mats;
    if (CPT.filtre === 'vieux') rows = mats.filter(n => (consoJour()[n] || 0) > 0 && joursDepuis(dernierComptage(n) || dateBaseComptage()) > 30);
    if (CPT.q) rows = mats.filter(n => n.toLowerCase().includes(CPT.q.toLowerCase()));
    const faits = Object.keys(CPT.saisis);
    return entete('Comptage', 'Chaque ligne est enregistrée dès que tu la valides', `<a class="btn" href="#stock">Terminer</a>`) + `<div class="main">
      <div class="card pad row"><b style="flex:1">${faits.length} article(s) compté(s) dans cette session</b><span class="muted">Un écart positif (plus que prévu) n’est pas compté comme perte.</span></div>
      <div class="row"><nav class="pills" style="flex:1"><button class="pill ${CPT.filtre === 'vieux' ? 'on' : ''}" data-a="cptf" data-v="vieux">Pas comptés depuis 30 j</button><button class="pill ${CPT.filtre === 'tout' ? 'on' : ''}" data-a="cptf" data-v="tout">Tout</button></nav><input class="inp" id="cptq" type="search" data-in="cptq" value="${esc(CPT.q)}" placeholder="Rechercher un article" style="width:240px" aria-label="Rechercher un article"></div>
      <div class="scroll"><table class="t stack"><thead><tr><th scope="col">Article</th><th scope="col" class="r">Théorique</th><th scope="col">Compté</th><th scope="col">Écart</th></tr></thead><tbody>
      ${rows.map(n => { const s = CPT.saisis[n]; const id = 'c_' + enc(n).replace(/[^a-zA-Z0-9]/g, '_'); const u = unite(n); const dc = dernierComptage(n) || dateBaseComptage();
        const ec = s ? (s.ecart > 0.0005 ? `<span class="chip ${s.pertePct > 50 ? 'c-red' : s.pertePct > 10 ? 'c-car' : 'c-ok'}">−${nfq(+s.ecart.toFixed(3))} · ${nf(s.pertePct, 1)} %</span>` : s.ecart < -0.0005 ? `<span class="chip c-blue">+${nfq(+(-s.ecart).toFixed(3))} · à vérifier</span>` : '<span class="chip c-ok">Juste</span>') : '';
        return `<tr><th scope="row" style="font-weight:700">${esc(n)}<div class="small">Compté le ${dc ? dateFr(dc) : '—'}</div></th><td class="r">${s ? fmtQ(s.theo, n) : fmtQ(prev[n] || 0, n)} ${esc(u)}</td><td><div class="row" style="flex-wrap:nowrap"><input class="inp" id="${id}" inputmode="decimal" style="width:96px" value="${s ? s.reel : ''}" placeholder="—" aria-label="Quantité comptée ${esc(n)}" data-cpt="${enc(n)}"><span class="small">${esc(u)}</span><button class="btn sm p" data-a="cptok" data-v="${enc(n)}" aria-label="Valider ${esc(n)}">${ic('check', 16)}</button></div></td><td>${ec}</td></tr>`; }).join('') || '<tr><td colspan="4" class="empty">Tous les articles ont été comptés récemment.</td></tr>'}
      </tbody></table></div></div>`;
  }
};
Object.assign(ACTIONS, {
  cptf: v => { CPT.filtre = v; CPT.q = ''; rendre(); },
  cptok: v => { const n = dec(v); const inp = document.querySelector(`[data-cpt="${v}"]`); let q = parseFloat(String(inp?.value || '').replace(',', '.')); if (isNaN(q) || q < 0) return toast('Quantité invalide'); if (estUnite(unite(n))) q = Math.round(q); const pe = enregistrerComptage({ [n]: q }); CPT.saisis[n] = pe[n]; toast(`✓ ${n} enregistré`); }
});
INPUTS.cptq = v => { CPT.q = v; rendre(); };
document.addEventListener('keydown', e => { const t = e.target.closest && e.target.closest('[data-cpt]'); if (t && e.key === 'Enter') ACTIONS.cptok(t.dataset.cpt); });

/* ---- achats ---- */
function fournisseurs() {
  const c = cache(); const m = {};
  c.commandes.forEach(x => { const f = (x.fournisseur || '').trim(); if (!f) return; m[f] = m[f] || { nom: f, n: 0, total: 0 }; m[f].n++; m[f].total += x.prixTotal || 0; });
  Object.values(D.fournisseursInfo || {}).forEach(fi => { if (fi?.nom) { m[fi.nom] = m[fi.nom] || { nom: fi.nom, n: 0, total: 0 }; m[fi.nom].tel = fi.tel; m[fi.nom].email = fi.email; } });
  return Object.values(m).sort((a, b) => b.n - a.n);
}
function dlgAchat(k, matiere) {
  const a = k ? cache().commandes.find(x => x._k === k) : null; const mats = matieresActives();
  const pu = el => { const q = num(el, '#aq'), p = num(el, '#ap'); el.querySelector('#apu').textContent = q > 0 && p > 0 ? `Prix unitaire : ${dh2(p / q)} / ${unite(val(el, '#am'))}` : ''; };
  ouvrir({
    titre: a ? 'Modifier l’achat' : 'Saisir un achat', corps: `<label class="f">Article<select class="inp" id="am" ${a ? 'disabled' : ''}>${mats.map(n => `<option ${(a ? a.matiere : matiere) === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
      <div class="grid2"><label class="f">Quantité reçue<input class="inp" id="aq" inputmode="decimal" value="${a ? a.qty : ''}"></label><label class="f">Prix total payé (DH)<input class="inp" id="ap" inputmode="decimal" value="${a ? a.prixTotal : ''}"></label>
      <label class="f">Date<input class="inp" id="ad" type="date" value="${a ? a.date : auj()}"></label><label class="f">Fournisseur<input class="inp" id="af" list="flist" value="${esc(a?.fournisseur || '')}" placeholder="ex. CUISIMAT"><datalist id="flist">${fournisseurs().map(f => `<option value="${esc(f.nom)}">`).join('')}</datalist></label></div><div class="muted" id="apu"></div>`,
    actions: [...(a ? [{ label: 'Supprimer', cls: 'dan', fn: async () => { setTimeout(async () => { if (await confirmer('Supprimer cet achat ?', `${esc(a.matiere)} · ${nfq(a.qty)} · ${dh2(a.prixTotal)}. La quantité est retirée du stock.`, 'Supprimer', 'car')) { const u = { ['commandes/' + a._k]: null }; if (!a.horsStock) u['stock/' + a.matiere] = inc(-a.qty); ecrire(u); toast('Achat supprimé'); } }, 10); } }] : []), { label: 'Annuler' }, {
      label: 'Enregistrer', cls: 'p', fn: async el => {
        const m = a ? a.matiere : val(el, '#am'), q = num(el, '#aq'), p = num(el, '#ap'), d = val(el, '#ad') || auj(), f = val(el, '#af');
        if (!(q > 0) || !(p > 0)) { toast('Quantité et prix requis'); return false; }
        if (a) { const u = { [`commandes/${a._k}/qty`]: q, [`commandes/${a._k}/prixTotal`]: p, [`commandes/${a._k}/prixUnit`]: p / q, [`commandes/${a._k}/date`]: d, [`commandes/${a._k}/mk`]: d.slice(0, 7), [`commandes/${a._k}/fournisseur`]: f }; if (!a.horsStock && q !== a.qty) u['stock/' + m] = inc(q - a.qty); ecrire(u); toast('Achat modifié'); return; }
        const dc = dernierComptage(m); let ajout = true;
        if (dc && d < jourV(dc)) { fermer(); ajout = await new Promise(res => ouvrir({ titre: 'Achat antérieur au dernier comptage', corps: `<p style="margin:0">Cet achat est daté du ${dateFr(d)}, avant le dernier comptage de ${esc(m)} (${dateFr(dc)}). Il est sans doute déjà compté dans le stock.</p>`, actions: [{ label: 'Ne pas toucher au stock', fn: () => res(false) }, { label: 'L’ajouter quand même', cls: 'p', fn: () => res(true) }], onClose: () => res(false) })); }
        const u = { ['commandes/' + nouvelleCle()]: { matiere: m, qty: q, prixTotal: p, prixUnit: p / q, date: d, fournisseur: f, mk: d.slice(0, 7), ...(ajout ? {} : { horsStock: true }) }, ['prixMatieres/' + m]: p / q };
        if (ajout) u['stock/' + m] = inc(q);
        ecrire(u); toast(`✓ Achat enregistré : ${nfq(q)} ${unite(m)} de ${m}`);
      }
    }],
    onOpen: el => { el.querySelector('.body').addEventListener('input', () => pu(el)); pu(el); }
  });
}
function dlgFournisseur(nom) {
  const fi = Object.entries(D.fournisseursInfo || {}).find(([, x]) => x?.nom === nom);
  ouvrir({
    titre: nom ? 'Contact ' + nom : 'Nouveau fournisseur', corps: `<label class="f">Nom<input class="inp" id="fn" value="${esc(nom || '')}" ${nom ? 'readonly' : ''}></label><label class="f">Téléphone<input class="inp" id="ft" type="tel" value="${esc(fi?.[1].tel || '')}"></label><label class="f">E-mail<input class="inp" id="fe" type="email" value="${esc(fi?.[1].email || '')}"></label>`,
    actions: [{ label: 'Annuler' }, { label: 'Enregistrer', cls: 'p', fn: el => { const n = val(el, '#fn'); if (!n) { toast('Nom requis'); return false; } ecrire({ ['fournisseursInfo/' + (fi ? fi[0] : nouvelleCle())]: { nom: n, tel: val(el, '#ft'), email: val(el, '#fe') } }); toast('Fournisseur enregistré'); } }]
  });
}
const ACH = { mk: moisCle(new Date()) };
const decaleMois = (mk, d) => { const [y, m] = mk.split('-').map(Number); return moisCle(new Date(y, m - 1 + d, 1)); };
PAGES.achats = {
  titre: 'Achats', maitre: true, rendre() {
    const c = cache(); const l = c.commandes.filter(x => String(x.date).slice(0, 7) === ACH.mk).sort((a, b) => b.date.localeCompare(a.date));
    const tot = l.reduce((s, x) => s + (x.prixTotal || 0), 0); const totP = c.commandes.filter(x => String(x.date).slice(0, 7) === decaleMois(ACH.mk, -1)).reduce((s, x) => s + (x.prixTotal || 0), 0);
    const sansF = c.commandes.filter(x => !(x.fournisseur || '').trim()).length;
    const reco = matieresActives().filter(n => ['rupture', 'bas'].includes(statutMat(n))).map(n => { const cj = consoJour()[n] || 0; const q = Math.max(0, cj * 30 - (previsionnel()[n] || 0)); return { n, q: estUnite(unite(n)) ? Math.ceil(q / 50) * 50 : +q.toFixed(2), cout: q * cmp(n) }; }).filter(x => x.q > 0);
    return entete('Achats et fournisseurs', '', `<button class="btn" data-a="achm" data-v="-1" aria-label="Mois précédent">‹</button><b>${moisLabel(ACH.mk)}</b><button class="btn" data-a="achm" data-v="1" aria-label="Mois suivant">›</button><button class="btn p" data-a="achat">${ic('plus', 18)} Saisir un achat</button>`) + `<div class="main">
      <div class="kpis"><div class="kpi"><span>Achats du mois</span><b>${dh(tot)}</b><small>${l.length} achat(s)</small></div><div class="kpi"><span>Mois précédent</span><b>${dh(totP)}</b></div><div class="kpi"><span>Achats sans fournisseur</span><b style="color:var(--car)">${sansF} / ${c.commandes.length}</b><small>à compléter pour les relances</small></div></div>
      <div class="scroll"><table class="t stack"><thead><tr><th scope="col">Date</th><th scope="col">Article</th><th scope="col" class="r">Quantité</th><th scope="col" class="r">Prix unit.</th><th scope="col" class="r">Total</th></tr></thead><tbody>
      ${l.length ? l.map(x => `<tr class="click" data-a="achedit" data-v="${x._k}"><td>${dateFr(x.date)}</td><th scope="row" style="font-weight:700">${esc(x.matiere)}<div class="small" style="color:${x.fournisseur ? 'var(--ink2)' : 'var(--car)'}">${x.fournisseur ? esc(x.fournisseur) : 'Fournisseur non renseigné'}${x.horsStock ? ' · hors stock' : ''}</div></th><td class="r">${nfq(x.qty)} ${esc(unite(x.matiere))}</td><td class="r">${dh2(x.prixUnit)}</td><td class="r"><b>${dh2(x.prixTotal)}</b></td></tr>`).join('') : '<tr><td colspan="5" class="empty">Aucun achat ce mois-ci.</td></tr>'}
      </tbody></table></div>
      <div class="grid2"><div class="card pad" style="display:flex;flex-direction:column;gap:8px"><h2>À commander</h2>${reco.length ? reco.map(x => `<div class="row" style="border-top:1px solid var(--line2);padding-top:8px"><span style="flex:1">${esc(x.n)}</span><b>${nfq(x.q)} ${esc(unite(x.n))} · ≈ ${dh(x.cout)}</b></div>`).join('') : '<div class="muted">Rien d’urgent.</div>'}<div class="small">Quantités pour 30 jours de ventes, au coût moyen d’achat</div></div>
      <div class="card pad" style="display:flex;flex-direction:column;gap:8px"><div class="row"><h2 style="flex:1">Fournisseurs</h2><button class="btn sm" data-a="fourn" data-v="">Ajouter</button></div>${fournisseurs().slice(0, 12).map(f => `<div class="row" style="border-top:1px solid var(--line2);padding-top:8px"><span style="flex:1"><b>${esc(f.nom)}</b><span class="small" style="display:block">${f.n} achat(s)${f.tel ? ' · ' + esc(f.tel) : ' · pas de contact'}</span></span><button class="btn sm" data-a="fourn" data-v="${enc(f.nom)}">${f.tel ? 'Modifier' : 'Ajouter un contact'}</button></div>`).join('')}</div></div>
    </div>`;
  }
};
Object.assign(ACTIONS, { achm: v => { ACH.mk = decaleMois(ACH.mk, +v); rendre(); }, achedit: k => dlgAchat(k), fourn: v => dlgFournisseur(v ? dec(v) : '') });
