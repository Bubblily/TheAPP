/* ============ Analyse et Finance ============ */
'use strict';
const AN = { p: 'mois', mk: moisCle(new Date()), ds: auj(), tri: 'ca', g: 'mois' };
function bonsPeriode(pred) { return ent(D.bonsPartenaires).filter(([, b]) => b && pred(jourV(b.date))).reduce((s, [, b]) => s + b.qty * (b.remiseUnit || 0), 0); }
/* Statistiques d'une période (pred reçoit une date YYYY-MM-DD) */
function stats(pred) {
  const vs = cache().ventes.filter(v => pred(jourV(v.date)));
  let ca = 0, cout = 0, units = 0, glovoCA = 0, ccCA = 0, tpe = 0; const jours = new Set(); const prod = {};
  vs.forEach(v => {
    const m = v.qty * v.prixUnit; const c = coutVente(v, String(v.date).slice(0, 7));
    ca += m; cout += c; jours.add(jourV(v.date));
    if (!v.isComboComponent) units += v.qty;
    if (v.glovo) glovoCA += m; else if (v.canal === 'cc') ccCA += m;
    if (v.tpe) tpe += m;
    const k = v.isComboComponent || v.isComboWrapper ? (v.comboNom || v.recetteNom) + ' (menu)' : v.recetteNom;
    const p = prod[k] = prod[k] || { nom: k, ca: 0, q: 0, cout: 0 }; p.ca += m; p.cout += c; if (!v.isComboComponent) p.q += v.qty;
  });
  const bons = bonsPeriode(pred); ca -= bons;
  const tx = tauxPerte();
  return { ca, cout, units, jours: jours.size, glovoCA, ccCA, comptoirCA: ca - glovoCA - ccCA, tpe, bons, mb: ca - cout, mbp: ca - cout * (1 + tx), tx, prod: Object.values(prod), fraisTPE: tpe * comTPE(), comGlovo: glovoCA * comGlovo(), nbTickets: new Set(vs.map(v => v.date)).size };
}
function moisDisponibles() { const s = new Set(cache().ventes.map(v => String(v.date).slice(0, 7))); s.add(moisCle(new Date())); return [...s].sort(); }
PAGES.analyse = {
  titre: 'Analyse', rendre() {
    let pred, lib, cmpTxt = '';
    if (AN.p === 'jour') { pred = d => d === AN.ds; lib = new Date(AN.ds + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); }
    else if (AN.p === 'mois') { pred = d => d.slice(0, 7) === AN.mk; lib = moisLabel(AN.mk); }
    else { const ouv = D.dateLancement || '0000'; pred = d => d >= ouv; lib = 'Depuis l’ouverture (' + (D.dateLancement ? dateFr(D.dateLancement) + '/' + D.dateLancement.slice(0, 4) : '—') + ')'; }
    const s = stats(pred);
    if (AN.p === 'mois') { const pm = decaleMois(AN.mk, -1); const sp = stats(d => d.slice(0, 7) === pm); if (sp.ca > 0) cmpTxt = (s.ca >= sp.ca ? '+' : '') + nf((s.ca / sp.ca - 1) * 100) + ' % vs ' + moisLabel(pm).split(' ')[0]; }
    const mois = moisDisponibles(); const cas = mois.map(m => ({ m, ca: stats(d => d.slice(0, 7) === m).ca })); const mx = Math.max(1, ...cas.map(x => x.ca));
    let graph;
    if (AN.p === 'jour') {
      const h = {}; cache().ventes.filter(v => jourV(v.date) === AN.ds).forEach(v => { const k = new Date(v.date).getHours(); h[k] = (h[k] || 0) + v.qty * v.prixUnit; });
      const hs = []; for (let i = 7; i <= 22; i++) hs.push(i); const hm = Math.max(1, ...hs.map(i => h[i] || 0));
      graph = `<h2>Ventes par heure</h2><div class="bars" role="img" aria-label="Chiffre d’affaires par heure">${hs.map(i => `<div><small>${h[i] ? nf(h[i]) : ''}</small><i style="height:${Math.round(170 * (h[i] || 0) / hm)}px;background:var(--brand)"></i><span>${i}h</span></div>`).join('')}</div>`;
    } else {
      const bascule = `<div class="sg" role="group" aria-label="Type de graphique"><button class="${AN.g === 'mois' ? 'on' : ''}" data-a="ang" data-v="mois" aria-pressed="${AN.g === 'mois'}">CA par mois</button><button class="${AN.g === 'heure' ? 'on' : ''}" data-a="ang" data-v="heure" aria-pressed="${AN.g === 'heure'}">Moyenne par heure</button></div>`;
      if (AN.g === 'heure') {
        const dans = AN.p === 'mois' ? (d => moisCle(new Date(d)) === AN.mk) : (() => true);
        const h = {}, jours = new Set();
        cache().ventes.forEach(v => { if (!dans(v.date)) return; const k = new Date(v.date).getHours(); h[k] = (h[k] || 0) + v.qty * v.prixUnit; jours.add(jourV(v.date)); });
        const nj = jours.size || 1; const hs = []; const hk = Object.keys(h).map(Number); const h0 = Math.min(8, ...hk), h1 = Math.max(22, ...hk); for (let i = h0; i <= h1; i++) hs.push(i);
        const moy = i => (h[i] || 0) / nj; const hm = Math.max(1, ...hs.map(moy)); const pic = hs.reduce((b, i) => moy(i) > moy(b) ? i : b, hs[0]);
        graph = `<div class="ghead"><h2>CA moyen par heure</h2>${bascule}</div><div class="small" style="margin-top:-4px">Moyenne sur ${jours.size} jours ouverts ${AN.p === 'mois' ? 'en ' + moisLabel(AN.mk) : 'depuis l’ouverture'} · heure la plus forte : ${pic}h–${pic + 1}h (${dh(moy(pic))} en moyenne)</div><div class="bars" role="img" aria-label="Chiffre d’affaires moyen par heure">${hs.map(i => `<div class="${i === pic ? 'on' : ''}"><small>${moy(i) >= 1 ? nf(moy(i)) : ''}</small><i style="height:${Math.round(170 * moy(i) / hm)}px"></i><span class="${i % 2 ? 'hodd' : ''}">${i}h</span></div>`).join('')}</div>`;
      } else graph = `<div class="ghead"><h2>Chiffre d’affaires par mois</h2>${bascule}</div><div class="small" style="margin-top:-4px">Mois en cours : partiel</div><div class="bars" role="img" aria-label="Chiffre d’affaires par mois">${cas.map(x => `<div class="${AN.p === 'mois' && x.m === AN.mk ? 'on' : ''}"><small>${x.ca >= 1000 ? nf(x.ca / 1000, 1) + 'k' : nf(x.ca)}</small><i style="height:${Math.round(170 * x.ca / mx)}px"></i><span>${MOIS[+x.m.slice(5) - 1].slice(0, 4)}</span></div>`).join('')}</div>`;
    }
    const prods = s.prod.map(p => ({ ...p, m: p.ca > 0 ? (p.ca - p.cout) / p.ca : null })).sort((a, b) => AN.tri === 'marge' ? (a.m ?? 9) - (b.m ?? 9) : b[AN.tri] - a[AN.tri]);
    const nav = AN.p === 'jour' ? `<input class="inp" type="date" data-ch="ands" value="${AN.ds}" style="width:auto" aria-label="Jour">` : AN.p === 'mois' ? `<button class="btn" data-a="anm" data-v="-1" aria-label="Mois précédent">‹</button><b>${moisLabel(AN.mk)}</b><button class="btn" data-a="anm" data-v="1" aria-label="Mois suivant">›</button>` : '';
    const tk = AN.p === 'jour' ? ticketsJour(AN.ds) : [];
    return entete('Analyse', esc(lib), `<div class="seg" role="group" aria-label="Période">${[['jour', 'Jour'], ['mois', 'Mois'], ['tout', 'Depuis l’ouverture']].map(([k, l]) => `<button class="btn sm ${AN.p === k ? 'on' : ''}" data-a="anp" data-v="${k}">${l}</button>`).join('')}</div>${nav}`) + `<div class="main">
      <div class="kpis"><div class="kpi"><span>Chiffre d’affaires</span><b>${dh(s.ca)}</b><small>${cmpTxt || s.nbTickets + ' tickets'}</small></div><div class="kpi"><span>${AN.p === 'jour' ? 'Panier moyen' : 'CA moyen / jour ouvert'}</span><b>${AN.p === 'jour' ? dh2(s.nbTickets ? s.ca / s.nbTickets : 0) : dh(s.jours ? s.ca / s.jours : 0)}</b><small>${AN.p === 'jour' ? s.units + ' articles' : s.jours + ' jours ouverts'}</small></div><div class="kpi"><span>Marge brute</span><b style="color:var(--brandInk)">${s.ca ? pct(s.mb / s.ca) : '—'}</b><small>${dh(s.mb)}</small></div><div class="kpi"><span>Marge avec pertes</span><b>${s.ca ? pct(s.mbp / s.ca) : '—'}</b><small>taux de perte ${pct(s.tx, 2)}</small></div></div>
      <div class="card pad">${graph}</div>
      <div class="kpis"><div class="kpi"><span>Comptoir</span><b>${dh(s.comptoirCA)}</b></div><div class="kpi"><span>Click &amp; Collect</span><b style="color:var(--carInk)">${dh(s.ccCA)}</b></div><div class="kpi"><span>Glovo</span><b style="color:var(--gloInk)">${dh(s.glovoCA)}</b><small>commission ${dh(s.comGlovo)}</small></div><div class="kpi"><span>Payé par carte</span><b>${dh(s.tpe)}</b><small>frais ${dh2(s.fraisTPE)}</small></div></div>
      <div class="row"><h2 style="flex:1">Produits</h2><nav class="pills"><button class="pill ${AN.tri === 'ca' ? 'on' : ''}" data-a="antri" data-v="ca">Par CA</button><button class="pill ${AN.tri === 'q' ? 'on' : ''}" data-a="antri" data-v="q">Par quantité</button><button class="pill ${AN.tri === 'marge' ? 'on' : ''}" data-a="antri" data-v="marge">Marges les plus faibles</button></nav></div>
      <div class="scroll"><table class="t stack"><thead><tr><th scope="col">Produit</th><th scope="col" class="r">CA</th><th scope="col" class="r">Vendus</th><th scope="col" class="r">Part du CA</th><th scope="col" class="r">Marge brute</th></tr></thead><tbody>
      ${prods.slice(0, 40).map(p => `<tr><th scope="row" style="font-weight:700">${esc(p.nom)}</th><td class="r">${dh(p.ca)}</td><td class="r">${nf(p.q)}</td><td class="r">${s.ca ? nf(p.ca / s.ca * 100, 1) + ' %' : ''}</td><td class="r" style="font-weight:700;color:${coulMarge(p.m)}">${p.m == null ? '—' : pct(p.m)}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Aucune vente sur la période.</td></tr>'}
      </tbody></table></div><div class="small">Marges : vert au-dessus de 65 %, orange sous 58 %, rouge sous 50 %. Les menus sont regroupés sous leur nom.</div>
      ${AN.p === 'jour' && tk.length ? `<h2>Tickets du jour (${tk.length})</h2><div class="card" style="padding:4px 16px">${tk.map(t => `<div class="ln"><b style="width:56px">${heureFr(t.date)}</b><span style="flex:1">${t.vs.filter(v => !v.isComboComponent).map(v => v.qty + ' × ' + esc(v.recetteNom)).join(' · ')}</span>${t.vs.some(v => v.glovo) ? '<span class="chip c-glo">Glovo</span>' : ''}${t.vs.some(v => v.canal === 'cc') ? '<span class="chip c-car">C&amp;C</span>' : ''}${t.vs.some(v => v.tpe) ? '<span class="chip c-blue">Carte</span>' : ''}<b>${dh2(t.total)}</b></div>`).join('')}</div>` : ''}
    </div>`;
  }
};
Object.assign(ACTIONS, { ang: v => { AN.g = v; rendre(); }, anp: v => { AN.p = v; rendre(); }, anm: v => { AN.mk = decaleMois(AN.mk, +v); rendre(); }, antri: v => { AN.tri = v; rendre(); } });
INPUTS.ands = v => { if (v) { AN.ds = v; rendre(); } };

/* ---------- Finance ---------- */
const FI = { mk: moisCle(new Date()) };
const fixesMois = () => ent(D.chargesFixes).filter(([, c]) => c).reduce((s, [, c]) => s + (Number(c.montant) || 0), 0);
const varMois = mk => ent(D.chargesVariables).filter(([, c]) => c && c.mois === mk).reduce((s, [, c]) => s + (Number(c.montant) || 0), 0);
const joursDansMois = mk => { const [y, m] = mk.split('-').map(Number); return new Date(y, m, 0).getDate(); };
function resultatMois(mk) {
  const s = stats(d => d.slice(0, 7) === mk); const ouv = D.dateLancement || mk + '-01'; const today = auj();
  let jrs = 0; const n = joursDansMois(mk); for (let i = 1; i <= n; i++) { const d = mk + '-' + pad2(i); if (d >= ouv && d <= today) jrs++; }
  const fixes = fixesMois() * jrs / n; const vari = varMois(mk);
  return { s, fixes, fixesPlein: fixesMois(), vari, res: s.mb - fixes - vari - s.fraisTPE - s.comGlovo, prorata: jrs / n };
}
function resultatCumule() { const ouv = (D.dateLancement || auj()).slice(0, 7); return moisDisponibles().filter(m => m >= ouv && m <= moisCle(new Date())).reduce((s, m) => s + resultatMois(m).res, 0); }
function dlgCharge(type) {
  ouvrir({
    titre: { fixe: 'Charge fixe mensuelle', variable: 'Charge du mois', exc: 'Dépense exceptionnelle' }[type], corps: `<label class="f">Libellé<input class="inp" id="cn" placeholder="ex. Électricité"></label><label class="f">Montant (DH)<input class="inp" id="cm" inputmode="decimal"></label>${type === 'variable' ? `<label class="f">Mois<input class="inp" id="cmo" type="month" value="${FI.mk}"></label>` : ''}${type === 'exc' ? `<label class="f">Date<input class="inp" id="cd" type="date" value="${auj()}"></label>` : ''}`,
    actions: [{ label: 'Annuler' }, {
      label: 'Ajouter', cls: 'p', fn: el => {
        const n = val(el, '#cn'), m = num(el, '#cm'); if (!n || !(m > 0)) { toast('Libellé et montant requis'); return false; }
        const k = nouvelleCle();
        if (type === 'fixe') ecrire({ ['chargesFixes/' + k]: { nom: n, montant: m } });
        if (type === 'variable') ecrire({ ['chargesVariables/' + k]: { nom: n, montant: m, mois: val(el, '#cmo') || FI.mk } });
        if (type === 'exc') ecrire({ ['chargesExceptionnelles/' + k]: { nom: n, montant: m, date: val(el, '#cd') || auj(), desc: '', type: 'unique' } });
        toast('Charge ajoutée');
      }
    }]
  });
}
PAGES.finance = {
  titre: 'Finance', maitre: true, rendre() {
    const r = resultatMois(FI.mk); const s = r.s;
    const tm = s.ca ? s.mb / s.ca : 0; const charges = r.fixesPlein + r.vari;
    const seuil = tm > 0 ? charges / tm : 0; const jrsOuv = Math.max(1, s.jours);
    const exc = ent(D.chargesExceptionnelles).filter(([, c]) => c).sort((a, b) => (b[1].montant || 0) - (a[1].montant || 0)); const inv = exc.reduce((t, [, c]) => t + (Number(c.montant) || 0), 0);
    const cumul = resultatCumule();
    const ligne = (l, v, b, col) => `<tr><th scope="row" style="font-weight:${b ? 700 : 500}">${l}</th><td class="r" style="${b ? 'font-weight:700;' : ''}${col ? 'color:' + col : ''}">${v}</td></tr>`;
    return entete('Finance', '', `<button class="btn" data-a="fim" data-v="-1" aria-label="Mois précédent">‹</button><b>${moisLabel(FI.mk)}</b><button class="btn" data-a="fim" data-v="1" aria-label="Mois suivant">›</button>`) + `<div class="main">
      <div class="kpis"><div class="kpi"><span>Résultat du mois</span><b style="color:${r.res < 0 ? 'var(--red)' : 'var(--brandInk)'}">${r.res < 0 ? '− ' : ''}${dh(Math.abs(r.res))}</b><small>après toutes les charges${r.prorata < 1 ? ' (au prorata des jours)' : ''}</small></div><div class="kpi"><span>Seuil de rentabilité</span><b>${dh(seuil)}</b><small>CA mensuel · ≈ ${dh(seuil / 30)} par jour</small></div><div class="kpi"><span>CA moyen / jour ouvert</span><b style="color:${s.ca / jrsOuv >= seuil / 30 ? 'var(--brandInk)' : 'var(--carInk)'}">${dh(s.ca / jrsOuv)}</b><small>${seuil ? nf(s.ca / jrsOuv / (seuil / 30) * 100) + ' % du seuil journalier' : ''}</small></div></div>
      <div class="grid2"><div style="display:flex;flex-direction:column;gap:10px"><h2>Compte de résultat</h2><table class="t"><tbody>
        ${ligne('Chiffre d’affaires', dh(s.ca), true)}${ligne('Coût matière (recettes + suppléments)', '− ' + dh(s.cout))}${ligne('Marge brute', dh(s.mb) + ' · ' + (s.ca ? pct(tm) : ''), true)}
        ${ent(D.chargesFixes).filter(([, c]) => c).map(([, c]) => ligne(esc(c.nom), '− ' + dh((Number(c.montant) || 0) * r.prorata))).join('')}
        ${ent(D.chargesVariables).filter(([, c]) => c && c.mois === FI.mk).map(([, c]) => ligne(esc(c.nom), '− ' + dh(c.montant))).join('')}
        ${ligne('Frais carte TPE (' + nf(comTPE() * 100, 1) + ' %)', '− ' + dh2(s.fraisTPE))}${ligne('Commission Glovo (' + nf(comGlovo() * 100) + ' %)', '− ' + dh2(s.comGlovo))}
      </tbody><tfoot><tr><th scope="row">Résultat</th><td class="r" style="color:${r.res < 0 ? 'var(--red)' : 'var(--brandInk)'}">${r.res < 0 ? '− ' : ''}${dh(Math.abs(r.res))}</td></tr></tfoot></table></div>
      <div style="display:flex;flex-direction:column;gap:12px">
        <div class="card pad" style="display:flex;flex-direction:column;gap:8px"><h2>Investissement de départ</h2><b style="font-size:26px">${dh(inv)}</b><div class="small">${exc.length} dépenses : ${exc.slice(0, 4).map(([, c]) => esc(c.nom) + ' ' + nf(c.montant)).join(', ')}…</div><div style="height:10px;border-radius:999px;background:var(--line2);overflow:hidden"><div style="height:100%;width:${Math.max(1, Math.min(100, cumul / inv * 100))}%;background:var(--car)"></div></div><div class="small">Résultat cumulé depuis l’ouverture : <b style="color:${cumul < 0 ? 'var(--red)' : 'var(--brandInk)'}">${cumul < 0 ? '− ' : ''}${dh(Math.abs(cumul))}</b>${cumul > 0 ? ' · ' + nf(cumul / inv * 100, 1) + ' % amorti' : ' · l’amortissement commencera quand il sera positif'}</div></div>
        <div class="card pad" style="display:flex;flex-direction:column;gap:10px"><h2>Réglages</h2>
          <label class="row" style="font-weight:600">Commission carte TPE (%)<span class="sp"></span><input class="inp" style="width:100px" data-ch="fitpe" inputmode="decimal" value="${nf(comTPE() * 100, 2)}"></label>
          <label class="row" style="font-weight:600">Commission Glovo (%)<span class="sp"></span><input class="inp" style="width:100px" data-ch="pgcom" inputmode="decimal" value="${nf(comGlovo() * 100, 1)}"></label>
          <label class="row" style="font-weight:600">Date d’ouverture<span class="sp"></span><input class="inp" style="width:170px" type="date" data-ch="fiouv" value="${D.dateLancement || ''}"></label></div>
      </div></div>
      <div class="grid2">${[['fixe', 'Charges fixes mensuelles', ent(D.chargesFixes).filter(([, c]) => c).map(([k, c]) => [k, c.nom, c.montant, 'chargesFixes'])], ['variable', 'Charges de ' + moisLabel(FI.mk).split(' ')[0], ent(D.chargesVariables).filter(([, c]) => c && c.mois === FI.mk).map(([k, c]) => [k, c.nom, c.montant, 'chargesVariables'])], ['exc', 'Dépenses exceptionnelles', exc.map(([k, c]) => [k, c.nom, c.montant, 'chargesExceptionnelles'])]].map(([t, titre, l]) => `<div class="card pad" style="display:flex;flex-direction:column;gap:6px"><div class="row"><h2 style="flex:1;font-size:16px">${titre}</h2><button class="btn sm" data-a="charge" data-v="${t}">${ic('plus', 16)} Ajouter</button></div>${l.length ? l.map(([k, n, m, node]) => `<div class="row" style="border-top:1px solid var(--line2);padding-top:6px"><span style="flex:1">${esc(n)}</span><b>${dh(m)}</b><button class="btn sm dan" data-a="delcharge" data-v="${node}/${k}" aria-label="Supprimer ${esc(n)}">${ic('x', 14)}</button></div>`).join('') : '<div class="muted">Aucune.</div>'}</div>`).join('')}</div>
    </div>`;
  }
};
Object.assign(ACTIONS, {
  fim: v => { FI.mk = decaleMois(FI.mk, +v); rendre(); }, charge: v => dlgCharge(v),
  delcharge: async v => { if (await confirmer('Supprimer cette charge ?', 'Elle ne sera plus comptée dans le résultat.', 'Supprimer', 'car')) ecrire({ [v]: null }); }
});
INPUTS.fitpe = v => { const p = parseFloat(String(v).replace(',', '.')); if (p >= 0 && p < 20) ecrire({ tpeCommission: p }); };
INPUTS.fiouv = v => { if (v) ecrire({ dateLancement: v }); };
