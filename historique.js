/* ============ Historique caisse (tickets, fermetures, corrections) et gestion de la caisse ============ */
'use strict';
/* Journal des corrections : ajouté à la même écriture que la correction elle-même */
function journal(u, type, label, montant) {
  u['journalCaisse/' + nouvelleCle()] = { date: new Date().toISOString(), role: ROLE, type, label, montant: montant == null ? null : +Number(montant).toFixed(2) };
  return u;
}
const HI = { tab: 'tickets', ds: auj(), mk: moisCle(new Date()) };
const decaleJour = (ds, n) => { const d = new Date(ds + 'T12:00:00'); d.setDate(d.getDate() + n); return jour(d); };
function fermeturesListe() { return ent(D.fermetures).filter(([, f]) => f).map(([k, f]) => ({ ...f, _k: k })).sort((a, b) => String(b.date).localeCompare(String(a.date))); }
function journalListe() { return ent(D.journalCaisse).filter(([, j]) => j).map(([k, j]) => ({ ...j, _k: k })).sort((a, b) => String(b.date).localeCompare(String(a.date))); }
const couleurEcart = e => Math.abs(e || 0) < 0.01 ? 'var(--brandInk)' : Math.abs(e) <= 10 ? 'var(--carInk)' : 'var(--red)';
const signe = x => (x > 0 ? '+' : x < 0 ? '− ' : '') + nf(Math.abs(x || 0), 2) + ' DH';
function ficheFermeture(k) {
  const f = fermeturesListe().find(x => x._k === k); if (!f) return;
  const l = (t, v, b) => `<tr><th scope="row" style="font-weight:${b ? 700 : 500}">${t}</th><td class="r" style="${b ? 'font-weight:700' : ''}">${v}</td></tr>`;
  ouvrir({
    titre: 'Fermeture du ' + new Date(f.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }), corps: `<table class="t"><tbody>
    ${l('Heure', heureFr(f.date))}${l('Fond de caisse', dh2(f.fondInitial))}${l('Ventes du jour (' + (f.nbVentes || 0) + ')', '+ ' + dh2(f.totalVentes))}${f.tpe != null ? l('Payé par carte', '− ' + dh2(f.tpe)) : ''}${f.glovoVirement ? l('Glovo par virement', '− ' + dh2(f.glovoVirement)) : ''}
    ${(f.achats || []).map(a => l('Achat payé en caisse' + (a.fournisseur ? ' · ' + esc(a.fournisseur) : ''), '− ' + dh2(a.montant))).join('')}
    ${l('Espèces attendues', dh2(f.theoriqueAjuste), true)}${l('Espèces comptées', dh2(f.montantCompte), true)}</tbody>
    <tfoot><tr><th scope="row">Écart</th><td class="r" style="color:${couleurEcart(f.ecart)}">${signe(f.ecart)}</td></tr></tfoot></table>${f.note ? `<div class="muted">Note : ${esc(f.note)}</div>` : ''}`
  });
}
PAGES.historique = {
  titre: 'Historique caisse', rendre() {
    const m = ROLE === 'maitre';
    const tabs = [['tickets', 'Tickets'], ['fermetures', 'Fermetures'], ...(m ? [['corrections', 'Corrections']] : [])];
    if (!m && HI.tab === 'corrections') HI.tab = 'tickets';
    let corps = '', droite = '';
    if (HI.tab === 'tickets') {
      const tk = ticketsJour(HI.ds); const ca = tk.reduce((s, t) => s + t.total, 0);
      const part = f => tk.filter(f).reduce((s, t) => s + t.total, 0);
      const carte = part(t => t.vs.some(v => v.tpe)), glovo = part(t => t.vs.some(v => v.glovo)), cc = part(t => t.vs.some(v => v.canal === 'cc'));
      const ferm = fermeturesListe().filter(f => jourV(f.date) === HI.ds);
      droite = `<button class="btn" data-a="hij" data-v="-1" aria-label="Jour précédent">‹</button><input class="inp" type="date" data-ch="hids" value="${HI.ds}" style="width:auto" aria-label="Jour"><button class="btn" data-a="hij" data-v="1" aria-label="Jour suivant" ${HI.ds >= auj() ? 'disabled' : ''}>›</button>`;
      corps = `<div class="kpis"><div class="kpi"><span>Chiffre d’affaires</span><b>${dh2(ca)}</b><small>${tk.length} ticket${tk.length > 1 ? 's' : ''}</small></div><div class="kpi"><span>Espèces</span><b>${dh2(ca - carte - glovo)}</b></div><div class="kpi"><span>Carte</span><b>${dh2(carte)}</b></div><div class="kpi"><span>Glovo · Click &amp; Collect</span><b>${dh(glovo)} · ${dh(cc)}</b></div></div>
        ${ferm.length ? ferm.map(f => `<button class="card pad row" style="text-align:left;width:100%" data-a="hiferm" data-v="${f._k}">${ic('lock')}<span style="flex:1"><b>Caisse fermée à ${heureFr(f.date)}</b><span class="small" style="display:block">Compté ${dh2(f.montantCompte)}</span></span><b style="color:${couleurEcart(f.ecart)}">écart ${signe(f.ecart)}</b></button>`).join('') : `<div class="muted">${HI.ds < auj() ? 'Pas de fermeture enregistrée ce jour-là.' : 'Caisse pas encore fermée aujourd’hui.'}</div>`}
        ${tk.length ? `<div class="card" style="padding:4px 16px">${tk.map(t => `<div class="ln" style="flex-wrap:wrap"><b style="width:52px">${heureFr(t.date)}</b><span style="flex:1;min-width:180px">${t.vs.filter(v => !v.isComboComponent).map(v => `${v.qty} × ${esc(v.recetteNom)}${v.isComboWrapper ? ` <span class="small">(${(v.comboComposants || []).map(c => esc(c.recetteNom)).join(', ')})</span>` : ''}${[...(v.supplements || []), ...(v.toppings || [])].length ? ` <span class="small">+ ${[...(v.supplements || []), ...(v.toppings || [])].map(a => esc(a.nom)).join(', ')}</span>` : ''}`).join(' · ')}</span>${t.vs.some(v => v.glovo) ? '<span class="chip c-glo">Glovo</span>' : ''}${t.vs.some(v => v.canal === 'cc') ? '<span class="chip c-car">C&amp;C</span>' : ''}${t.vs.some(v => v.tpe) ? '<span class="chip c-blue">Carte</span>' : ''}${t.bons.length ? '<span class="chip c-gray">Bon</span>' : ''}<b style="width:84px;text-align:right">${dh2(t.total)}</b></div>`).join('')}</div>` : '<div class="card empty">Aucune vente ce jour-là.</div>'}`;
    } else if (HI.tab === 'fermetures') {
      const fs = fermeturesListe().filter(f => String(f.date).slice(0, 7) === HI.mk);
      const tot = fs.reduce((s, f) => s + (f.ecart || 0), 0);
      droite = `<button class="btn" data-a="him" data-v="-1" aria-label="Mois précédent">‹</button><b>${moisLabel(HI.mk)}</b><button class="btn" data-a="him" data-v="1" aria-label="Mois suivant">›</button>`;
      corps = `<div class="kpis"><div class="kpi"><span>Fermetures</span><b>${fs.length}</b></div><div class="kpi"><span>Écart cumulé du mois</span><b style="color:${couleurEcart(tot)}">${signe(tot)}</b></div><div class="kpi"><span>Jours avec écart &gt; 10 DH</span><b>${fs.filter(f => Math.abs(f.ecart || 0) > 10).length}</b></div></div>
        <div class="scroll"><table class="t stack"><thead><tr><th scope="col">Jour</th><th scope="col" class="r">Ventes</th><th scope="col" class="r">Attendu</th><th scope="col" class="r">Compté</th><th scope="col" class="r">Écart</th></tr></thead><tbody>
        ${fs.map(f => `<tr class="click" data-a="hiferm" data-v="${f._k}"><th scope="row" style="font-weight:700">${new Date(f.date).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' })} · ${heureFr(f.date)}${f.note ? `<div class="small">${esc(f.note)}</div>` : ''}</th><td class="r">${dh2(f.totalVentes)}</td><td class="r">${dh2(f.theoriqueAjuste)}</td><td class="r">${dh2(f.montantCompte)}</td><td class="r" style="font-weight:700;color:${couleurEcart(f.ecart)}">${signe(f.ecart)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Aucune fermeture ce mois-ci.</td></tr>'}
        </tbody></table></div>`;
    } else {
      const js = journalListe(); const types = { ticket: 'Ticket supprimé', moins: 'Quantité réduite', diagnostic: 'Correction de données' };
      corps = `<div class="muted">Toutes les corrections de ventes faites en caisse, avec le compte qui les a faites. Visible uniquement par le compte Maître.</div>
        <div class="scroll"><table class="t stack"><thead><tr><th scope="col">Quand</th><th scope="col">Compte</th><th scope="col">Correction</th><th scope="col" class="r">Montant</th></tr></thead><tbody>
        ${js.map(j => `<tr><th scope="row" style="font-weight:600">${dateFr(j.date)} · ${heureFr(j.date)}</th><td>${j.role === 'manager' ? '<span class="chip c-blue">Manager</span>' : '<span class="chip c-ok">Maître</span>'}</td><td><b>${esc(types[j.type] || j.type)}</b><div class="small">${esc(j.label)}</div></td><td class="r" style="color:var(--red)">${j.montant != null ? '− ' + dh2(j.montant) : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Aucune correction enregistrée depuis la mise en place de cette version.</td></tr>'}
        </tbody></table></div>`;
    }
    return entete('Historique caisse', '', droite) + `<div class="main"><nav class="pills" aria-label="Historique">${tabs.map(([k, l]) => `<button class="pill ${HI.tab === k ? 'on' : ''}" data-a="hitab" data-v="${k}">${l}</button>`).join('')}</nav>${corps}</div>`;
  }
};
Object.assign(ACTIONS, {
  hitab: v => { HI.tab = v; rendre(); }, hij: v => { HI.ds = decaleJour(HI.ds, +v); if (HI.ds > auj()) HI.ds = auj(); rendre(); },
  him: v => { HI.mk = decaleMois(HI.mk, +v); rendre(); }, hiferm: k => ficheFermeture(k)
});
INPUTS.hids = v => { if (v) { HI.ds = v > auj() ? auj() : v; rendre(); } };

/* ---------- gestion de la caisse : catégories et produits affichés ---------- */
function reglagesCaisse() { return D.settings?.caisse || { ordre: [], masquees: {} }; }
const GC = { ouverte: null };
PAGES['gestion-caisse'] = {
  titre: 'Gestion de la caisse', maitre: true, rendre() {
    const rc = reglagesCaisse(); const toutes = toutesCategoriesCaisse();
    return entete('Gestion de la caisse', 'Ordre et affichage des catégories et des produits', `<a class="btn p" href="#caisse">Voir la caisse</a>`) + `<div class="main">
      <div class="muted">Touche les flèches pour changer l’ordre des catégories dans la caisse. Une catégorie ou un produit masqué n’apparaît plus à la caisse, mais reste dans les recettes, les ventes passées et le stock.</div>
      <div class="card" style="overflow:hidden">${toutes.map((c, i) => {
        const prods = D.recettes.filter(r => r && (r.cat || 'Sans catégorie') === c && !estAddon(r) && r.ingredientMaison !== true);
        const vis = prods.filter(r => r.canaux?.caisse !== false).length; const cache_ = !!rc.masquees?.[cleCat(c)]; const ouv = GC.ouverte === c;
        return `<div style="border-bottom:1px solid var(--line2)"><div class="row" style="padding:10px 14px;${cache_ ? 'opacity:.6' : ''}">
          <div style="display:flex;flex-direction:column;gap:4px"><button class="btn sm" data-a="gcup" data-v="${enc(c)}" ${i === 0 ? 'disabled' : ''} aria-label="Monter ${esc(c)}">▲</button><button class="btn sm" data-a="gcdown" data-v="${enc(c)}" ${i === toutes.length - 1 ? 'disabled' : ''} aria-label="Descendre ${esc(c)}">▼</button></div>
          <button style="flex:1;border:0;background:none;text-align:left;padding:6px 0" data-a="gcopen" data-v="${enc(c)}"><b style="font-size:16px;display:block">${esc(c)}</b><span class="small">${vis} / ${prods.length} produit(s) affiché(s) · ${ouv ? 'masquer la liste' : 'voir les produits'}</span></button>
          <span class="small" style="font-weight:700">${cache_ ? 'Masquée' : 'Affichée'}</span><button class="tog ${cache_ ? '' : 'on'}" data-a="gccat" data-v="${enc(c)}" aria-pressed="${!cache_}" aria-label="Afficher la catégorie ${esc(c)}"></button></div>
          ${ouv ? `<div style="padding:0 14px 12px 68px;display:flex;flex-direction:column">${prods.map(r => `<div class="row" style="border-top:1px solid var(--line2);padding:8px 0"><span style="flex:1"><b style="font-size:14px">${esc(r.nom)}</b><span class="small" style="display:block">${dh(r.prix, r.prix % 1 ? 2 : 0)}</span></span><button class="tog ${r.canaux?.caisse !== false ? 'on' : ''}" data-a="gcprod" data-v="${r.id}" aria-pressed="${r.canaux?.caisse !== false}" aria-label="Afficher ${esc(r.nom)} à la caisse"></button></div>`).join('')}</div>` : ''}</div>`;
      }).join('')}</div>
      <div class="card pad row"><span style="flex:1"><b>Menus</b><span class="small" style="display:block">${D.combos.filter(c => c.canaux?.caisse !== false).length} / ${D.combos.length} menus affichés à la caisse</span></span><span class="small" style="font-weight:700">${rc.masquees?.__menus ? 'Masqués' : 'Affichés'}</span><button class="tog ${rc.masquees?.__menus ? '' : 'on'}" data-a="gccat" data-v="__menus" aria-label="Afficher les menus à la caisse"></button></div>
    </div>`;
  }
};
function toutesCategoriesCaisse() {
  const rc = reglagesCaisse(); const n = {}; cache().ventes.forEach(v => { const r = rec(v.recetteId); if (r) n[r.cat] = (n[r.cat] || 0) + v.qty; });
  const cats = [...new Set(D.recettes.filter(r => r && !estAddon(r) && r.ingredientMaison !== true).map(r => r.cat || 'Sans catégorie'))];
  const ord = rc.ordre || [];
  return cats.sort((a, b) => { const ia = ord.indexOf(a), ib = ord.indexOf(b); if (ia >= 0 || ib >= 0) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib); return (n[b] || 0) - (n[a] || 0); });
}
function deplacerCat(c, d) { const l = toutesCategoriesCaisse(); const i = l.indexOf(c); const j = i + d; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; ecrire({ 'settings/caisse/ordre': l }); }
Object.assign(ACTIONS, {
  gcup: v => deplacerCat(dec(v), -1), gcdown: v => deplacerCat(dec(v), 1),
  gcopen: v => { const c = dec(v); GC.ouverte = GC.ouverte === c ? null : c; rendre(); },
  gccat: v => { const c = dec(v); const m = !!reglagesCaisse().masquees?.[cleCat(c)]; ecrire({ ['settings/caisse/masquees/' + cleCat(c)]: m ? null : true }); },
  gcprod: v => { const r = rec(Number(v)); if (r) ecrire({ [`recettes/${idxRec(r)}/canaux/caisse`]: r.canaux?.caisse === false }); }
});
