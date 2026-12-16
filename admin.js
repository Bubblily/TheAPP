/* ============ Plus, données, diagnostic ============ */
'use strict';
PAGES.plus = {
  titre: 'Plus', rendre() {
    const m = ROLE === 'maitre';
    const tiles = [['achats', 'Achats et fournisseurs', 'Saisir un achat, contacts, quantités à commander', 'receipt', 1], ['finance', 'Finance', 'Compte de résultat, charges, seuil de rentabilité', 'money', 1], ['prix-glovo', 'Prix Glovo', 'Prix et disponibilité de chaque produit sur Glovo', 'bike', 0], ['commandes', 'Click & Collect', 'Commandes, horaires, délai, lien client', 'bag', 0], ['comptage', 'Comptage du stock', 'Compter les articles, voir les écarts', 'count', 0], ['historique', 'Historique caisse', 'Tickets des jours passés, fermetures' , 'hist', 0], ['gestion-caisse', 'Gestion de la caisse', 'Ordre des catégories, catégories et produits masqués', 'caisse', 1], ['diagnostic', 'Diagnostic', 'Anomalies des données, corrections à valider', 'warn', 1], ['donnees', 'Données de test', 'Importer un export de la base actuelle', 'db', 1]];
    return entete('Plus', m ? 'Compte Maître' : 'Compte Manager') + `<div class="main">
      <div class="tiles2">${tiles.filter(t => m || !t[4]).map(([h, t, d, i]) => `<a class="card tile2" href="#${h}"><i>${ic(i, 22)}</i><span><b style="display:block;font-size:16px">${esc(t)}</b><span class="muted" style="display:block;margin-top:4px">${esc(d)}</span></span></a>`).join('')}
      <button class="card tile2" style="text-align:left" data-a="ferm"><i>${ic('lock', 22)}</i><span><b style="display:block;font-size:16px">Fermeture de caisse</b><span class="muted" style="display:block;margin-top:4px">Fond de caisse, montant compté, écart du jour</span></span></button>
      <button class="card tile2" style="text-align:left" data-a="corr"><i>${ic('receipt', 22)}</i><span><b style="display:block;font-size:16px">Corriger les ventes du jour</b><span class="muted" style="display:block;margin-top:4px">Supprimer un ticket, retirer un article</span></span></button></div>
      <div class="card pad row" style="flex-wrap:wrap"><i style="width:44px;height:44px;border-radius:999px;background:var(--brandSoft);color:var(--brand);display:grid;place-items:center">${ic('user')}</i><span style="flex:1;min-width:180px"><b>${esc(window.FB?.user?.email || '')}</b><span class="muted" style="display:block">${m ? 'Compte Maître : accès complet' : 'Compte Manager : caisse, commandes, stock, recettes et analyse'} · ${esc(window.BUBBLILY_CONFIG?.nomBase || '')}</span></span><button class="btn" data-a="logout">Se déconnecter</button></div>
    </div>`;
  }
};
ACTIONS.logout = async () => { if (await confirmer('Se déconnecter ?', 'Il faudra saisir à nouveau l’e-mail et le mot de passe sur cet appareil.', 'Se déconnecter')) FB.deconnexion(); };

PAGES.donnees = {
  titre: 'Données de test', maitre: true, rendre() {
    const nV = ent(D.ventes).length, nC = ent(D.commandes).length, nCC = ent(D.clickCollect?.orders).length;
    const der = cache().ventes.length ? cache().ventes[cache().ventes.length - 1].date : null;
    const cfg = window.BUBBLILY_CONFIG || {};
    return entete('Données de test') + `<div class="main">
      <div class="card pad" style="display:flex;flex-direction:column;gap:8px"><h2>Base utilisée</h2>
        <div>Cette appli est branchée sur la base Firebase <b>${esc(cfg.firebase?.projectId || '')}</b> (${esc(cfg.nomBase || '')}). Ta base actuelle <b>bubblily-gestion</b> n’est jamais touchée.</div>
        <div class="muted">Tous les appareils connectés voient les mêmes données en direct.</div>
        <div class="kpis" style="margin-top:6px"><div class="kpi"><span>Ventes</span><b>${nf(nV)}</b>${der ? `<small>dernière le ${dateFr(der)} à ${heureFr(der)}</small>` : ''}</div><div class="kpi"><span>Achats</span><b>${nf(nC)}</b></div><div class="kpi"><span>Commandes en ligne</span><b>${nf(nCC)}</b></div><div class="kpi"><span>Connexion</span><b style="font-size:18px;color:${FB.horsLigne ? 'var(--red)' : 'var(--brandInk)'}">${FB.horsLigne ? 'Hors ligne' : 'En ligne'}</b></div></div></div>
      <div class="grid2"><div class="card pad" style="display:flex;flex-direction:column;gap:10px"><h2>Recopier la base actuelle</h2><div class="muted">Remplace toutes les données de test par un nouvel export de <b>stockapp</b> (console Firebase de bubblily-gestion → Realtime Database → stockapp → ⋮ → Exporter JSON). Les photos, l’ancien historique et la clé Pexels sont retirés ; le journal des corrections et les commandes en ligne de test sont effacés.</div><label class="btn car" style="text-align:center">Choisir le fichier d’export<input type="file" accept=".json,application/json" id="impf2" data-ch="impf2" hidden></label><div class="small" id="impmsg2"></div></div>
      <div class="card pad" style="display:flex;flex-direction:column;gap:10px"><h2>Récupérer les données</h2><div class="muted">Copie toutes les données actuelles (format JSON, même structure que Firebase) pour les coller ailleurs.</div><button class="btn" data-a="copyjson">Copier les données</button></div></div>
    </div>`;
  }
};
INPUTS.impf2 = async (v, t) => {
  const f = t.files[0]; t.value = ''; if (!f) return;
  if (!await confirmer('Remplacer les données de test ?', `Toutes les données de la base de test seront remplacées par le contenu de « ${esc(f.name)} ». Tous les appareils connectés recevront les nouvelles données.`, 'Remplacer', 'car')) return;
  FB.importerFichier(f, document.getElementById('impmsg2'));
};
Object.assign(ACTIONS, {
  copyjson: async () => { try { await navigator.clipboard.writeText(JSON.stringify(D)); toast('Données copiées (' + nf(JSON.stringify(D).length / 1e6, 1) + ' Mo)'); } catch (e) { toast('Copie refusée par le navigateur'); } }
});

/* ---- Diagnostic ---- */
let DG = null;
PAGES.diagnostic = {
  titre: 'Diagnostic', maitre: true, rendre() {
    if (!DG) DG = detecterAnomalies(D, { inc, now: new Date(), nouvelleCle });
    const n = k => DG.filter(a => a.niveau === k).length;
    return entete('Diagnostic', 'Anomalies dans les données', `<button class="btn" data-a="diagre">Relancer</button>`) + `<div class="main">
      <div class="kpis"><div class="kpi"><span>Critiques</span><b style="color:var(--red)">${n('critique')}</b></div><div class="kpi"><span>À corriger</span><b style="color:var(--car)">${n('important')}</b></div><div class="kpi"><span>À vérifier</span><b style="color:var(--blue)">${n('info')}</b></div></div>
      ${DG.length ? DG.map((a, i) => `<div class="card pad diag ${a.niveau}" style="display:flex;flex-direction:column;gap:8px"><div class="row"><b style="flex:1;font-size:15px">${esc(a.titre)}</b><span class="small">${esc(a.cat)}</span></div><div class="muted" style="line-height:1.5">${esc(a.detail)}</div>
        ${a.actions.length ? `<div style="display:flex;flex-direction:column;gap:6px">${a.actions.map((ac, j) => ac.input ? `<div class="row"><input class="inp" id="dg${i}_${j}" inputmode="decimal" value="${esc(ac.input.valeur)}" style="flex:1;min-width:120px" aria-label="${esc(ac.label)}"><button class="btn p" data-a="diagok" data-v="${i}|${j}">${esc(ac.label)}</button></div>` : `<button class="btn ${a.niveau === 'critique' ? 'car' : ''}" style="align-self:flex-start" data-a="diagok" data-v="${i}|${j}">${esc(ac.label)}</button>`).join('')}</div>` : '<div class="small">À corriger à la main (Recettes ou Stock).</div>'}</div>`).join('') : '<div class="card empty">Aucune anomalie détectée.</div>'}
    </div>`;
  }
};
Object.assign(ACTIONS, {
  diagre: () => { DG = null; rendre(); },
  diagok: async v => {
    const [i, j] = v.split('|').map(Number); const a = DG[i]; const ac = a?.actions[j]; if (!ac) return;
    const valeur = ac.input ? document.getElementById(`dg${i}_${j}`)?.value : undefined;
    let u; try { u = ac.build(valeur); } catch (e) { return toast(e.message); }
    if (!await confirmer(a.titre, `${esc(ac.label)}${ac.input ? ' : ' + esc(valeur) : ''}<br><span class="muted">${Object.keys(u).length} modification(s) sur la base de test.</span>`, 'Appliquer')) return;
    journal(u, 'diagnostic', a.titre + ' → ' + ac.label + (ac.input ? ' : ' + valeur : ''), null);
    ecrire(u); DG = null; toast('Correction appliquée'); rendre();
  }
});
