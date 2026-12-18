/* ============ Caisse ============ */
'use strict';
const POS = { cat: 'favoris', q: '', cart: [], mode: 'surplace', pay: 'especes', recu: 0, glovo: false, gpay: 'virement', bons: { reduc: 0, cafes: 0 }, horsGlovo: false, open: false };
const PARTENAIRE = 'Nta Chef';
const bonsCfg = () => ({ remise: Number(D.bonsConfig?.remise) || 5, cafes: (D.bonsConfig?.cafes || []).map(Number) });

function produitsCaisse() { const m = reglagesCaisse().masquees || {}; return D.recettes.filter(r => r && r.canaux?.caisse !== false && !estAddon(r) && r.ingredientMaison !== true && !m[cleCat(r.cat || 'Sans catégorie')]); }
function favoris() {
  const c = cache(); if (c.fav) return c.fav;
  const lim = new Date(); lim.setDate(lim.getDate() - 30); const li = lim.toISOString(); const q = {};
  c.ventes.forEach(v => { if (v.date >= li && !v.isComboWrapper) q[v.recetteId] = (q[v.recetteId] || 0) + v.qty; });
  return c.fav = produitsCaisse().filter(r => q[r.id]).sort((a, b) => q[b.id] - q[a.id]).slice(0, 16);
}
function categoriesCaisse() {
  const c = cache(); if (c.cats) return c.cats;
  const avec = new Set(produitsCaisse().map(r => r.cat || 'Sans catégorie'));
  return c.cats = toutesCategoriesCaisse().filter(x => avec.has(x));
}
const menusCaisse = () => reglagesCaisse().masquees?.__menus ? [] : D.combos.filter(c => c.canaux?.caisse !== false);
function choixCategorie() {
  const cats = [['favoris', POS.glovo ? 'Sur Glovo' : 'Favoris'], ...(menusCaisse().length ? [['menus', 'Menus']] : []), ...categoriesCaisse().map(c => [c, c])];
  ouvrir({ titre: 'Catégories', corps: `<div class="optgrid">${cats.map(([k, l]) => `<button class="opt ${POS.cat === k && !POS.q ? 'on' : ''}" style="min-height:60px;font-weight:700" data-a="cat" data-v="${enc(k)}">${esc(l)}</button>`).join('')}</div>` });
}
const prixG = r => Number(r.prixGlovo) || 0;
function lignePrix(l) { return l.qty * l.prixUnit; }
function totaux() {
  const brut = POS.cart.reduce((s, l) => s + lignePrix(l), 0);
  const cfg = bonsCfg();
  const cafesEligibles = POS.cart.filter(l => !l.combo && cfg.cafes.includes(l.recetteId));
  const prixCafe = cafesEligibles.length ? Math.min(...cafesEligibles.map(l => l.prixBase)) : 0;
  const remBons = POS.glovo ? 0 : POS.bons.reduc * cfg.remise + POS.bons.cafes * prixCafe;
  return { brut, remBons, prixCafe, net: Math.max(0, brut - remBons) };
}
function cleLigne(id, s, t) { return id + '|' + s.map(x => x.id).sort().join(',') + '|' + t.map(x => x.id).sort().join(',') + (POS.glovo ? '|g' : ''); }
function ajouter(r, supps = [], tops = [], prixForce) {
  const k = cleLigne(r.id, supps, tops);
  const extra = [...supps, ...tops].reduce((s, a) => s + (POS.glovo ? (prixG(rec(a.id) || {}) || a.prix) : a.prix), 0);
  const base = POS.glovo ? (prixForce != null ? prixForce : prixG(r)) : r.prix;
  const ex = POS.cart.find(l => l.key === k && !l.combo);
  if (ex) ex.qty++;
  else POS.cart.push({ key: k, recetteId: r.id, nom: r.nom, qty: 1, prixBase: POS.glovo ? base : r.prix, prixUnit: +(base + extra).toFixed(2), supplements: supps, toppings: tops });
  rendre();
}
/* --- choix des suppléments et toppings --- */
function choixOptions(r) {
  const supps = r.supplementEligible ? D.recettes.filter(x => estSupp(x) && x.ingredientMaison !== true) : [];
  const tops = r.toppingEligible ? D.recettes.filter(x => estTopping(x) && x.ingredientMaison !== true) : [];
  const sel = new Set();
  const prixAff = x => POS.glovo ? (prixG(x) || x.prix) : x.prix;
  const html = () => `${[['Suppléments', supps], ['Toppings', tops]].filter(([, l]) => l.length).map(([t, l]) => `<h2 style="font-size:15px">${t}</h2><div class="optgrid">${l.map(x => `<button class="opt ${sel.has(x.id) ? 'on' : ''}" data-o="${x.id}"><span style="flex:1;font-weight:600">${esc(x.nom)}</span><span class="muted">+${dh(prixAff(x), x.prix % 1 ? 2 : 0)}</span></button>`).join('')}</div>`).join('')}`;
  const el = ouvrir({
    titre: r.nom, corps: `<div id="optz">${html()}</div>`,
    actions: [{ label: 'Sans option', fn: () => { ajouter(r); } }, { label: 'Ajouter', cls: 'p', fn: () => { const all = [...supps, ...tops].filter(x => sel.has(x.id)).map(x => ({ id: x.id, nom: x.nom, prix: x.prix })); ajouter(r, all.filter(a => supps.some(s => s.id === a.id)), all.filter(a => tops.some(s => s.id === a.id))); } }]
  });
  el.querySelector('#optz').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (!b) return; const id = Number(b.dataset.o); sel.has(id) ? sel.delete(id) : sel.add(id); el.querySelector('#optz').innerHTML = html(); });
}
/* --- menus (formules) --- */
function choixMenu(c) {
  const choix = choixAuto(c);
  if (choix.every(x => x != null)) { const inst = Date.now() + '-' + Math.random().toString(36).slice(2, 7); POS.cart.push({ key: 'combo|' + inst, recetteId: -1, nom: c.nom, qty: 1, prixBase: c.prix, prixUnit: POS.glovo ? (c.prixGlovo || c.prix) : c.prix, supplements: [], toppings: [], combo: { comboId: c.id, comboNom: c.nom, inst, composants: choix.map((id, i) => ({ recetteId: id, recetteNom: rec(id).nom, slotLabel: c.slots[i].label || '' })) } }); rendre(); return; }
  const html = () => c.slots.map((s, i) => `<h2 style="font-size:15px">${esc(s.label || 'Choix ' + (i + 1))}</h2><div class="optgrid">${(s.options || []).map(id => rec(id)).filter(Boolean).map(r => `<button class="opt ${choix[i] === r.id ? 'on' : ''}" data-s="${i}" data-o="${r.id}"><span style="flex:1;font-weight:600">${esc(r.nom)}</span></button>`).join('')}</div>`).join('');
  const el = ouvrir({
    titre: `${c.nom} · ${dh(POS.glovo ? (c.prixGlovo || c.prix) : c.prix)}`, corps: `<div id="mz">${html()}</div>`,
    actions: [{ label: 'Annuler' }, {
      label: 'Ajouter le menu', cls: 'p', fn: () => {
        if (choix.some(x => x == null)) { toast('Choisis un produit pour chaque étape'); return false; }
        ajout();
      }
    }]
  });
  el.querySelector('#mz').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (!b) return; choix[+b.dataset.s] = Number(b.dataset.o); el.querySelector('#mz').innerHTML = html(); });
  function ajout() {
        const inst = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
        POS.cart.push({ key: 'combo|' + inst, recetteId: -1, nom: c.nom, qty: 1, prixBase: c.prix, prixUnit: POS.glovo ? (c.prixGlovo || c.prix) : c.prix, supplements: [], toppings: [], combo: { comboId: c.id, comboNom: c.nom, inst, composants: choix.map((id, i) => ({ recetteId: id, recetteNom: rec(id).nom, slotLabel: c.slots[i].label || '' })) } });
        rendre();
  }
}
/* --- Glovo : prix manquant / produit absent --- */
function prixGlovoManquant(r) {
  const hors = r.canaux?.glovo === false;
  ouvrir({
    titre: `${r.nom} sur Glovo`, corps: `${hors ? `<p class="muted" style="margin:0">Ce produit est marqué « Pas sur Glovo ».</p>` : ''}<label class="f">Prix Glovo (DH)<input class="inp" id="pg" inputmode="decimal" value="${prixG(r) || ''}" placeholder="ex. ${Math.round(r.prix * 1.4)}"></label><label class="row" style="font-size:14px;font-weight:600"><input type="checkbox" id="mem" checked style="width:22px;height:22px"> Enregistrer ce prix${hors ? ' et rendre le produit disponible sur Glovo' : ''}</label>`,
    actions: [{ label: 'Annuler' }, {
      label: 'Ajouter', cls: 'glo', fn: el => {
        const p = num(el, '#pg'); if (!(p > 0)) { toast('Prix invalide'); return false; }
        if (el.querySelector('#mem').checked) { const i = idxRec(r); ecrire({ [`recettes/${i}/prixGlovo`]: p, [`recettes/${i}/canaux/glovo`]: true }); }
        ajouter(r, [], [], p);
      }
    }]
  });
}
function modifierPrixLigne(i) {
  const l = POS.cart[i];
  ouvrir({
    titre: `Prix de « ${l.nom} »`, corps: `<label class="f">Prix unitaire (DH)<input class="inp" id="pl" inputmode="decimal" value="${l.prixUnit}"></label>${POS.glovo && !l.combo ? `<label class="row" style="font-size:14px;font-weight:600"><input type="checkbox" id="mem" style="width:22px;height:22px"> Enregistrer comme prix Glovo du produit</label>` : ''}`,
    actions: [{ label: 'Annuler' }, { label: 'Valider', cls: 'p', fn: el => { const p = num(el, '#pl'); if (!(p >= 0)) { toast('Prix invalide'); return false; } l.prixUnit = p; if (el.querySelector('#mem')?.checked) { const r = rec(l.recetteId); ecrire({ [`recettes/${idxRec(r)}/prixGlovo`]: p }); } rendre(); } }]
  });
}
/* --- bons partenaires --- */
function dlgBons() {
  const cfg = bonsCfg(); const t = totaux();
  const nbCafes = POS.cart.filter(l => !l.combo && cfg.cafes.includes(l.recetteId)).reduce((s, l) => s + l.qty, 0);
  ouvrir({
    titre: `Bons ${PARTENAIRE}`, corps: `<label class="f">Bons de réduction (−${cfg.remise} DH chacun)<input class="inp" id="br" type="number" min="0" value="${POS.bons.reduc}"></label><label class="f">Cafés offerts (${nbCafes} café(s) éligible(s) dans le panier)<input class="inp" id="bc" type="number" min="0" max="${nbCafes}" value="${POS.bons.cafes}"></label><p class="muted" style="margin:0">Le partenaire rembourse ${cfg.remise} DH par bon. Remise actuelle : ${dh(t.remBons)}.</p>`,
    actions: [{ label: 'Annuler' }, { label: 'Appliquer', cls: 'p', fn: el => { POS.bons.reduc = Math.max(0, Math.floor(num(el, '#br') || 0)); POS.bons.cafes = Math.min(nbCafes, Math.max(0, Math.floor(num(el, '#bc') || 0))); rendre(); } }]
  });
}
/* --- encaissement : une seule écriture --- */
function encaisser() {
  if (!POS.cart.length) return;
  const t = totaux(); const now = new Date().toISOString(); const u = {};
  const comm = comGlovo();
  POS.cart.forEach(l => {
    const base = { recetteNom: l.nom, qty: l.qty, prixBase: l.prixBase, prixUnit: l.prixUnit, date: now, mode: POS.mode, ...(POS.pay === 'tpe' && !POS.glovo ? { tpe: true } : {}) };
    if (POS.glovo) Object.assign(base, { glovo: true, prixGlovo: l.prixUnit, commissionGlovo: +(l.prixUnit * comm).toFixed(2), glovoPaiement: POS.gpay });
    if (l.combo) {
      u['ventes/' + nouvelleCle()] = { ...base, recetteId: -1, isComboWrapper: true, comboId: l.combo.comboId, comboNom: l.combo.comboNom, comboInstanceId: l.combo.inst, comboComposants: l.combo.composants };
      l.combo.composants.forEach((c, i) => { u['ventes/' + nouvelleCle()] = { ...base, recetteId: c.recetteId, recetteNom: c.recetteNom, prixBase: 0, prixUnit: 0, isComboComponent: true, comboId: l.combo.comboId, comboNom: l.combo.comboNom, comboInstanceId: l.combo.inst, comboPartIndex: i, comboPartCount: l.combo.composants.length, slotLabel: c.slotLabel, ...(POS.glovo ? { prixGlovo: 0, commissionGlovo: 0 } : {}) }; });
    } else {
      u['ventes/' + nouvelleCle()] = { ...base, recetteId: l.recetteId, supplements: l.supplements, toppings: l.toppings };
    }
  });
  const cfg = bonsCfg();
  if (!POS.glovo && POS.bons.reduc > 0) u['bonsPartenaires/' + nouvelleCle()] = { date: now, partenaire: PARTENAIRE, type: 'reduction', qty: POS.bons.reduc, valeurUnit: cfg.remise, remiseUnit: cfg.remise };
  if (!POS.glovo && POS.bons.cafes > 0) u['bonsPartenaires/' + nouvelleCle()] = { date: now, partenaire: PARTENAIRE, type: 'cafe', qty: POS.bons.cafes, valeurUnit: cfg.remise, remiseUnit: t.prixCafe };
  const rendu = POS.recu > 0 ? POS.recu - t.net : null;
  POS.cart = []; POS.recu = 0; POS.bons = { reduc: 0, cafes: 0 }; POS.pay = 'especes';
  ecrire(u);
  toast(`✓ Vente enregistrée · ${dh2(t.net)}${rendu != null && rendu >= 0 ? ' · rendu ' + dh2(rendu) : ''}`);
}
/* --- tickets du jour : corrections --- */
function ticketsJour(ds) {
  const g = {};
  ventesJour(ds).forEach(v => { (g[v.date] = g[v.date] || []).push(v); });
  const bons = ent(D.bonsPartenaires).filter(([, b]) => b && jourV(b.date) === ds);
  return Object.entries(g).sort((a, b) => b[0].localeCompare(a[0])).map(([date, vs]) => {
    const rem = bons.filter(([, b]) => b.date === date).reduce((s, [, b]) => s + b.qty * (b.remiseUnit || 0), 0);
    return { date, vs, bons: bons.filter(([, b]) => b.date === date), total: vs.reduce((s, v) => s + v.qty * v.prixUnit, 0) - rem };
  });
}
function dlgCorrections() {
  const ds = auj();
  const html = () => {
    const tk = ticketsJour(ds);
    if (!tk.length) return '<div class="empty">Aucune vente aujourd’hui.</div>';
    return tk.map(t => {
      const glovo = t.vs.some(v => v.glovo), tpe = t.vs.some(v => v.tpe), cc = t.vs.some(v => v.canal === 'cc');
      return `<div class="card" style="padding:12px 14px"><div class="row"><b style="font-size:16px">${heureFr(t.date)}</b>${glovo ? '<span class="chip c-glo">Glovo</span>' : ''}${tpe ? '<span class="chip c-blue">Carte</span>' : ''}${cc ? '<span class="chip c-car">Click &amp; Collect</span>' : ''}<span class="sp"></span><b>${dh2(t.total)}</b><button class="btn sm dan" data-del="${enc(t.date)}">Supprimer le ticket</button></div>
      ${t.vs.filter(v => !v.isComboComponent).map(v => `<div class="row" style="padding:6px 0;border-top:1px solid var(--line2);margin-top:6px"><span style="flex:1">${v.qty} × ${esc(v.recetteNom)}${v.isComboWrapper ? ` <span class="small">(${(v.comboComposants || []).map(c => esc(c.recetteNom)).join(', ')})</span>` : ''}${(v.supplements || []).length + (v.toppings || []).length ? ` <span class="small">+ ${[...(v.supplements || []), ...(v.toppings || [])].map(a => esc(a.nom)).join(', ')}</span>` : ''}</span><span>${dh2(v.qty * v.prixUnit)}</span>${!v.isComboWrapper && v.qty > 1 ? `<button class="btn sm" data-moins="${v._k}" aria-label="Retirer un">−1</button>` : ''}</div>`).join('')}</div>`;
    }).join('');
  };
  const el = ouvrir({ titre: 'Ventes du jour', corps: `<div class="muted">Chaque correction est notée dans le journal du compte Maître.</div><div id="tk" style="display:flex;flex-direction:column;gap:10px">${html()}</div>`, actions: [{ label: 'Historique des jours passés', fn: () => { aller('historique'); } }, { label: 'Fermer', cls: 'p' }] });
  el.querySelector('#tk').addEventListener('click', async e => {
    const d = e.target.closest('[data-del]'), m = e.target.closest('[data-moins]');
    if (m) { const v = cache().ventes.find(x => x._k === m.dataset.moins); if (v) { ecrire(journal({ ['ventes/' + v._k + '/qty']: v.qty - 1 }, 'moins', `${v.recetteNom} : ${v.qty} → ${v.qty - 1} (ticket de ${heureFr(v.date)})`, v.prixUnit)); el.querySelector('#tk').innerHTML = html(); } }
    if (d) {
      const date = dec(d.dataset.del); const t = ticketsJour(ds).find(x => x.date === date); if (!t) return;
      if (d.dataset.ok !== '1') { d.dataset.ok = '1'; d.textContent = 'Confirmer la suppression'; d.classList.add('car'); return; }
      const u = {}; t.vs.forEach(v => u['ventes/' + v._k] = null); t.bons.forEach(([k]) => u['bonsPartenaires/' + k] = null);
      journal(u, 'ticket', `Ticket de ${heureFr(t.date)} : ` + t.vs.filter(v => !v.isComboComponent).map(v => v.qty + ' × ' + v.recetteNom).join(', '), t.total);
      ecrire(u); toast('Ticket supprimé'); el.querySelector('#tk').innerHTML = html();
    }
  });
}
/* --- fermeture de caisse --- */
function calculFermeture(ds) {
  const fs = ent(D.fermetures).map(([, f]) => f).filter(Boolean).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const avant = fs.filter(f => jourV(f.date) < ds); const fond = avant.length ? (avant[avant.length - 1].montantCompte || 0) : 0;
  const tk = ticketsJour(ds);
  const totalVentes = tk.reduce((s, t) => s + t.total, 0);
  const tpe = tk.filter(t => t.vs.some(v => v.tpe)).reduce((s, t) => s + t.total, 0);
  const glovoVir = tk.filter(t => t.vs.some(v => v.glovo && v.glovoPaiement !== 'especes')).reduce((s, t) => s + t.total, 0);
  return { fond, totalVentes, tpe, glovoVir, nb: tk.length, deja: fs.some(f => jourV(f.date) === ds), fs };
}
function dlgFermeture() {
  const ds = auj(); const f = calculFermeture(ds);
  const calc = el => { const achats = num(el, '#fa') || 0, compte = num(el, '#fm'); const att = f.fond + f.totalVentes - f.tpe - f.glovoVir - achats; el.querySelector('#fatt').textContent = dh2(att); el.querySelector('#fec').textContent = compte == null ? '—' : ((compte - att >= 0 ? '+' : '') + dh2(compte - att)); el.querySelector('#fec').style.color = compte == null ? '' : Math.abs(compte - att) < 0.01 ? 'var(--brand)' : Math.abs(compte - att) <= 10 ? 'var(--car)' : 'var(--red)'; return { achats, compte, att }; };
  const el = ouvrir({
    titre: 'Fermeture de caisse', corps: `${f.deja ? '<div class="chip c-car" style="align-self:flex-start">Une fermeture existe déjà aujourd’hui</div>' : ''}
    <table class="t"><tbody>
    <tr><th scope="row">Fond de caisse (dernière fermeture)</th><td class="r">${dh2(f.fond)}</td></tr>
    <tr><th scope="row">Ventes du jour (${f.nb} tickets, bons déduits)</th><td class="r">+ ${dh2(f.totalVentes)}</td></tr>
    <tr><th scope="row">Payé par carte (TPE)</th><td class="r">− ${dh2(f.tpe)}</td></tr>
    <tr><th scope="row">Glovo payé par virement</th><td class="r">− ${dh2(f.glovoVir)}</td></tr>
    </tbody></table>
    <div class="grid2"><label class="f">Achats payés avec la caisse (DH)<input class="inp" id="fa" inputmode="decimal" placeholder="0"></label><label class="f">Pour quoi ?<input class="inp" id="fan" placeholder="ex. lait, livraison"></label></div>
    <label class="f">Espèces comptées dans la caisse (DH)<input class="inp" id="fm" inputmode="decimal" placeholder="Montant compté"></label>
    <div class="kpis"><div class="kpi"><span>Espèces attendues</span><b id="fatt">—</b></div><div class="kpi"><span>Écart</span><b id="fec">—</b></div></div>
    <label class="f">Note<input class="inp" id="fno" placeholder="facultatif"></label>
    ${f.fs.length ? `<h2 style="font-size:15px">Dernières fermetures</h2>${f.fs.slice(-5).reverse().map(x => `<div class="row small" style="border-top:1px solid var(--line2);padding-top:6px"><span style="flex:1">${dateFr(x.date)} · compté ${dh2(x.montantCompte)}</span><span style="color:${Math.abs(x.ecart || 0) > 10 ? 'var(--red)' : 'inherit'}">écart ${(x.ecart >= 0 ? '+' : '') + nf(x.ecart, 2)} DH</span></div>`).join('')}` : ''}`,
    actions: [{ label: 'Annuler' }, {
      label: 'Enregistrer la fermeture', cls: 'p', fn: el => {
        const r = calc(el); if (r.compte == null) { toast('Saisis le montant compté'); return false; }
        const now = new Date().toISOString(); const nAch = val(el, '#fan');
        ecrire({ ['fermetures/' + nouvelleCle()]: { date: now, fondInitial: f.fond, totalVentes: +f.totalVentes.toFixed(2), totalTheorique: +(f.fond + f.totalVentes).toFixed(2), achats: r.achats ? [{ fournisseur: nAch, montant: r.achats }] : [], totalAchats: r.achats, tpe: +f.tpe.toFixed(2), glovoVirement: +f.glovoVir.toFixed(2), theoriqueAjuste: +r.att.toFixed(2), montantCompte: r.compte, ecart: +(r.compte - r.att).toFixed(2), note: val(el, '#fno'), nbVentes: f.nb } });
        toast('Fermeture enregistrée');
      }
    }],
    onOpen: el => { el.querySelector('.body').addEventListener('input', () => calc(el)); calc(el); }
  });
}
/* --- rendu --- */
PAGES.caisse = {
  titre: 'Caisse', rendre() {
    const g = POS.glovo; const t = totaux(); const cfg = bonsCfg();
    let prods;
    if (POS.cat === 'menus') prods = null;
    else if (POS.q) { const q = POS.q.toLowerCase(); prods = produitsCaisse().filter(r => r.nom.toLowerCase().includes(q)); }
    else if (POS.cat === 'favoris') prods = g ? produitsCaisse().filter(r => r.canaux?.glovo).concat(POS.horsGlovo ? favoris().filter(r => !r.canaux?.glovo) : []) : favoris();
    else prods = produitsCaisse().filter(r => (r.cat || 'Sans catégorie') === POS.cat);
    if (g && prods && !POS.horsGlovo) prods = prods.filter(r => r.canaux?.glovo);
    const qte = {}; POS.cart.forEach(l => { qte[l.recetteId] = (qte[l.recetteId] || 0) + l.qty; });
    const tile = r => {
      const on = r.canaux?.glovo, pg = prixG(r);
      const cls = g ? (!on ? 'off' : (!pg ? 'todo' : '')) : '';
      const prix = g ? (on ? (pg ? `<b style="color:var(--ink)">${dh(pg)}</b> · ${dh(r.prix)}` : `Prix Glovo à définir · ${dh(r.prix)}`) : `Pas sur Glovo · ${dh(r.prix)}`) : dh(r.prix, r.prix % 1 ? 2 : 0);
      return `<button class="tile ${cls}" data-a="tap" data-v="${r.id}"><span class="dot" style="background:${teinte(r.cat)}"></span><span style="display:flex;flex-direction:column;gap:2px"><b>${esc(r.nom).replace(/\//g, "/<wbr>")}</b><span class="pr">${prix}</span></span>${qte[r.id] ? `<span class="q">${qte[r.id]}</span>` : ''}</button>`;
    };
    const menus = menusCaisse();
    const grille = POS.cat === 'menus'
      ? `<div class="tiles">${menus.map(c => `<button class="tile" data-a="menu" data-v="${c.id}"><span class="dot" style="background:${teinte('menu')}"></span><span style="display:flex;flex-direction:column;gap:2px"><b>${esc(c.nom).replace(/\//g, "/<wbr>")}</b><span class="pr">${dh(g ? (c.prixGlovo || c.prix) : c.prix)} · ${c.slots.length} choix</span></span></button>`).join('')}</div>`
      : prods.length ? `<div class="tiles">${prods.map(tile).join('')}</div>` : `<div class="card empty">${g ? 'Aucun produit disponible sur Glovo dans cette vue. Active « Afficher les produits absents de Glovo » ou règle les prix dans Recettes › Prix Glovo.' : 'Aucun produit.'}</div>`;
    const lignes = POS.cart.length ? POS.cart.map((l, i) => `<div class="ln"><button style="flex:1;border:0;background:none;text-align:left;padding:0" data-a="lprix" data-v="${i}" aria-label="Modifier le prix de ${esc(l.nom)}"><div style="font-weight:700">${esc(l.nom)}</div><div class="small">${l.combo ? l.combo.composants.map(c => esc(c.recetteNom)).join(' · ') : [...l.supplements, ...l.toppings].map(a => '+ ' + esc(a.nom)).join(' · ') || dh2(l.prixUnit) + ' l’unité'}</div></button><button class="qb" data-a="moins" data-v="${i}" aria-label="Retirer un">−</button><b style="width:24px;text-align:center">${l.qty}</b><button class="qb plus" data-a="plusl" data-v="${i}" aria-label="Ajouter un">+</button><b style="width:70px;text-align:right">${dh2(lignePrix(l))}</b></div>`).join('') : '<div class="empty" style="padding:22px 0">Touche un produit pour commencer.</div>';
    const rendu = POS.recu > 0 ? POS.recu - t.net : null;
    const panier = `<section class="card cart ${POS.open ? 'open' : ''}" aria-label="Commande en cours">
      <div class="row" style="padding:12px 16px;border-bottom:1px solid var(--line2)"><button class="btn sm phone-only" data-a="cartopen" aria-label="Réduire la commande" style="display:${window.innerWidth < 700 ? 'inline-flex' : 'none'}">${ic('back', 16)}</button><h2 style="flex:1">${g ? 'Commande Glovo' : 'Commande en cours'}</h2>${g ? '' : `<div class="seg" role="group" aria-label="Sur place ou à emporter"><button class="btn sm ${POS.mode === 'surplace' ? 'on' : ''}" data-a="mode" data-v="surplace">Sur place</button><button class="btn sm ${POS.mode === 'emporter' ? 'on' : ''}" data-a="mode" data-v="emporter">À emporter</button></div>`}${POS.cart.length ? `<button class="btn sm" data-a="vider">Vider</button>` : ''}</div>
      <div class="lines">${lignes}</div>
      <div class="pay">${g ? `
        <div class="row" style="justify-content:space-between"><span class="muted">Total Glovo (CA)</span><b>${dh2(t.brut)}</b></div>
        <div class="row" style="justify-content:space-between"><span class="muted">Commission Glovo ${nf(comGlovo() * 100)} %</span><b style="color:var(--red)">− ${dh2(t.brut * comGlovo())}</b></div>
        <div class="row" style="justify-content:space-between"><b>Net reversé</b><b>${dh2(t.brut * (1 - comGlovo()))}</b></div>
        <div class="seg g"><button class="btn ${POS.gpay === 'virement' ? 'on' : ''}" data-a="gpay" data-v="virement">Virement Glovo</button><button class="btn ${POS.gpay === 'especes' ? 'on' : ''}" data-a="gpay" data-v="especes">Espèces (livreur)</button></div>
        <button class="big" style="background:var(--glo)" data-a="encaisser" ${POS.cart.length ? '' : 'disabled'}><span>Valider la commande Glovo</span><span>${dh2(t.brut)}</span></button>` : `
        <div class="seg"><button class="btn ${POS.pay === 'especes' ? 'on' : ''}" data-a="pay" data-v="especes">Espèces</button><button class="btn ${POS.pay === 'tpe' ? 'on' : ''}" data-a="pay" data-v="tpe">Carte (TPE)</button><button class="btn ${POS.bons.reduc + POS.bons.cafes ? 'on' : ''}" data-a="bons">Bon ${PARTENAIRE}${POS.bons.reduc + POS.bons.cafes ? ' (' + (POS.bons.reduc + POS.bons.cafes) + ')' : ''}</button></div>
        ${t.remBons ? `<div class="row" style="justify-content:space-between"><span class="muted">Sous-total ${dh2(t.brut)} · bons</span><b style="color:var(--red)">− ${dh2(t.remBons)}</b></div>` : ''}
        ${POS.pay === 'especes' ? `<div class="row"><span class="muted" style="font-weight:600">Reçu</span>${[20, 50, 100, 200].map(m => `<button class="btn sm ${POS.recu === m ? 'dk' : ''}" data-a="recu" data-v="${m}">${m}</button>`).join('')}<span class="sp"></span><span class="muted">${rendu == null ? '' : rendu >= 0 ? `Rendu <b style="color:var(--ink);font-size:17px">${dh2(rendu)}</b>` : `<b style="color:var(--red)">Manque ${dh2(-rendu)}</b>`}</span></div>` : ''}
        <button class="big" data-a="encaisser" ${POS.cart.length ? '' : 'disabled'}><span>Encaisser</span><span>${dh2(t.net)}</span></button>`}
      </div></section>`;
    const cats = categoriesCaisse();
    return entete('Caisse', '', `<button class="btn ${g ? 'glo' : ''}" data-a="glovo">${ic('bike')} ${g ? 'Quitter Glovo' : 'Glovo'}</button><button class="btn sec" data-a="corr">Corriger</button><a class="btn sec" href="#historique">${ic('hist', 18)} Historique</a><button class="btn sec" data-a="ferm">${ic('lock', 18)} Fermeture</button>${ROLE === 'maitre' ? `<a class="btn sec" href="#gestion-caisse" aria-label="Gérer la caisse">Gérer</a>` : ''}<button class="btn phone-menu" data-a="cactions" aria-label="Autres actions">${ic('menu', 18)} Actions</button>`) + `<div class="main">
      ${g ? `<div class="glob">${ic('bike', 22)}<div style="flex:1"><b style="font-size:16px">Mode Glovo</b><div style="font-size:13px;opacity:.9">Prix Glovo affichés · commission ${nf(comGlovo() * 100)} % comptée en charge</div></div><label class="row" style="font-size:13px;font-weight:600">Afficher les produits absents de Glovo <button class="tog ${POS.horsGlovo ? 'on' : ''}" style="background:${POS.horsGlovo ? '#fff3' : '#0002'}" data-a="horsg" aria-pressed="${POS.horsGlovo}" aria-label="Afficher les produits absents de Glovo"></button></label></div>` : ''}
      <div class="pos"><div style="display:flex;flex-direction:column;gap:12px">
        ${caJour()}
        <label class="row card" style="padding:0 14px;min-height:50px;border-radius:14px">${ic('search', 18)}<input id="posq" type="search" data-in="posq" value="${esc(POS.q)}" placeholder="Rechercher un produit…" aria-label="Rechercher un produit" style="border:0;outline:0;background:transparent;flex:1;font-size:16px;min-height:48px"></label>
        <button class="catbtn" data-a="catdlg">${ic('menu', 18)}<span style="flex:1;min-width:0;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${POS.q ? 'Recherche' : esc(POS.cat === 'favoris' ? (g ? 'Sur Glovo' : 'Favoris') : POS.cat === 'menus' ? 'Menus' : POS.cat)}</span><span class="small" style="font-weight:700;color:var(--brand);white-space:nowrap">Changer ▾</span></button>
        <div class="pgrid"><nav class="cats" aria-label="Catégories"><button class="${POS.cat === 'favoris' && !POS.q ? 'on' : ''}" data-a="cat" data-v="favoris">${g ? 'Sur Glovo' : 'Favoris'}</button>${menus.length ? `<button class="${POS.cat === 'menus' ? 'on' : ''}" data-a="cat" data-v="menus">Menus</button>` : ''}${cats.map(c => `<button class="${POS.cat === c && !POS.q ? 'on' : ''}" data-a="cat" data-v="${enc(c)}">${esc(c)}</button>`).join('')}</nav>
        <div>${grille}</div></div>
      </div>${panier}</div>${miniBar(t, g)}</div>`;
  },
  apres() { const c = document.querySelector('.pos .cart'); const p = document.querySelector('.pos'); if (!c || !p) return; const fixe = getComputedStyle(c).position === 'fixed'; p.style.paddingBottom = fixe ? (window.innerWidth < 700 ? 80 : c.offsetHeight + 8) + 'px' : ''; }
};
function miniBar(t, g) {
  const n = POS.cart.reduce((s, l) => s + l.qty, 0);
  return `<div class="mini ${POS.open ? 'open' : ''}"><button class="btn dk" style="flex:1;justify-content:space-between" data-a="cartopen"><span>${n ? n + ' article' + (n > 1 ? 's' : '') : 'Panier vide'}</span><span>${dh2(g ? t.brut : t.net)}</span></button>${n ? `<button class="btn ${g ? 'glo' : 'p'}" style="padding:0 18px" data-a="cartopen">${g ? 'Valider' : 'Encaisser'}</button>` : ''}</div>`;
}
/* Chiffre d'affaires du jour, en haut de la caisse */
function caJour() {
  const tk = ticketsJour(auj()); const ca = tk.reduce((s, x) => s + x.total, 0); const n = ventesJour(auj()).filter(v => !v.isComboComponent).reduce((s, v) => s + v.qty, 0);
  return `<button class="today" data-a="corr" aria-label="Voir les ventes du jour"><span class="muted" style="font-weight:600">Aujourd’hui</span><b>${dh2(ca)}</b><span class="muted">${tk.length} ticket${tk.length > 1 ? 's' : ''} · ${n} article${n > 1 ? 's' : ''}</span><span class="sp"></span><span class="small" style="font-weight:700;color:var(--brand)">Voir les tickets</span></button>`;
}
Object.assign(ACTIONS, {
  cgo: v => { fermer(); location.hash = v; },
  cactions: () => ouvrir({ titre: 'Actions de la caisse', corps: `<div style="display:flex;flex-direction:column;gap:10px">
      <button class="btn" style="justify-content:flex-start;text-align:left;min-height:54px;width:100%;white-space:normal;font-size:16px" data-a="corr">Corriger un ticket</button>
      <button class="btn" style="justify-content:flex-start;text-align:left;min-height:54px;width:100%;white-space:normal;font-size:16px" data-a="cgo" data-v="historique">${ic('hist', 18)} Historique des tickets</button>
      <button class="btn" style="justify-content:flex-start;text-align:left;min-height:54px;width:100%;white-space:normal;font-size:16px" data-a="ferm">${ic('lock', 18)} Fermeture de caisse</button>
      ${ROLE === 'maitre' ? `<button class="btn" style="justify-content:flex-start;text-align:left;min-height:54px;width:100%;white-space:normal;font-size:16px" data-a="cgo" data-v="gestion-caisse">Gérer la caisse (catégories, produits masqués)</button>` : ''}</div>`, actions: [{ label: 'Fermer' }] }),
  tap: v => { const r = rec(Number(v)); if (!r) return; if (POS.glovo && (!r.canaux?.glovo || !prixG(r))) return prixGlovoManquant(r); if (r.supplementEligible || r.toppingEligible) return choixOptions(r); ajouter(r); },
  menu: v => { const c = cache().combo.get(Number(v)); if (c) choixMenu(c); },
  cat: v => { POS.cat = dec(v); POS.q = ''; if (document.getElementById('dlg').classList.contains('open')) fermer(); rendre(); },
  catdlg: () => choixCategorie(),
  moins: v => { const l = POS.cart[+v]; if (!l) return; l.qty--; if (l.qty <= 0) POS.cart.splice(+v, 1); rendre(); },
  plusl: v => { const l = POS.cart[+v]; if (!l) return; if (l.combo) { const c = cache().combo.get(l.combo.comboId); if (c) choixMenu(c); return; } l.qty++; rendre(); },
  lprix: v => modifierPrixLigne(+v),
  vider: () => { POS.cart = []; POS.recu = 0; POS.bons = { reduc: 0, cafes: 0 }; rendre(); },
  mode: v => { POS.mode = v; rendre(); },
  pay: v => { POS.pay = v; if (v !== 'especes') POS.recu = 0; rendre(); },
  gpay: v => { POS.gpay = v; rendre(); },
  recu: v => { POS.recu = POS.recu === +v ? 0 : +v; rendre(); },
  bons: () => dlgBons(),
  encaisser: () => { encaisser(); POS.open = false; rendre(); },
  cartopen: () => { POS.open = !POS.open; rendre(); },
  glovo: () => { if (POS.cart.length) { toast('Encaisse ou vide le panier avant de changer de mode'); return; } POS.glovo = !POS.glovo; POS.cat = 'favoris'; rendre(); },
  horsg: () => { POS.horsGlovo = !POS.horsGlovo; rendre(); },
  corr: () => dlgCorrections(),
  ferm: () => dlgFermeture()
});
INPUTS.posq = v => { POS.q = v; rendre(); };
