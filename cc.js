/* ============ Click & Collect : suivi en caisse + page client ============ */
'use strict';
const ccSet = () => D.clickCollect.settings;
const ccOrders = () => ent(D.clickCollect.orders).filter(([, o]) => o).map(([k, o]) => ({ ...o, _k: k }));
const minutes = hm => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };
const hm = m => pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
/* Créneaux de retrait du jour : à partir de maintenant + délai, dans les horaires, selon la capacité */
function creneaux() {
  const s = ccSet(); const now = new Date(); const nowM = now.getHours() * 60 + now.getMinutes(); const pas = Number(s.pas || 15);
  const pris = PUBLIC ? { ...(D.public?.pris || {}) } : {}; ccOrders().forEach(o => { if (o.statut !== 'refusee') pris[o.jour + ' ' + o.heure] = (pris[o.jour + ' ' + o.heure] || 0) + 1; });
  const gen = (ds, start, label) => { const out = []; const first = Math.ceil(start / pas) * pas; for (let m = first; m <= minutes(s.fin) && out.length < 24; m += pas) out.push({ h: hm(m), jour: ds, label, plein: (pris[ds + ' ' + hm(m)] || 0) >= Number(s.capacite || 4) }); return out; };
  let out = gen(auj(), Math.max(minutes(s.debut), nowM + Number(s.delai || 15)), 'Aujourd’hui');
  if (!out.some(x => !x.plein)) { const d = new Date(); d.setDate(d.getDate() + 1); out = gen(jour(d), minutes(s.debut), 'Demain'); }
  return out;
}
const STATUTS = { nouvelle: ['Nouvelle', 'c-car'], preparation: ['En préparation', 'c-blue'], prete: ['Prête', 'c-ok'], retiree: ['Retirée', 'c-gray'], refusee: ['Refusée', 'c-red'], absente: ['Non retirée', 'c-red'] };
/* ---------- confiance et blocage des numéros ----------
   Le numéro (chiffres seuls, format 06…) sert d'identifiant client.
   Après N commandes non retirées, le numéro est bloqué : la base refuse alors ses nouvelles commandes. */
const telCle = t => { let d = String(t || '').replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.startsWith('212')) d = '0' + d.slice(3); return d; };
const seuilAbsences = () => Number(ccSet().seuilAbsences) || 2;
const bloques = () => D.bloques || {};
function historiqueClient(cle) {
  const os = ccOrders().filter(o => (o.telCle || telCle(o.tel)) === cle);
  return { retirees: os.filter(o => o.statut === 'retiree').length, absentes: os.filter(o => o.statut === 'absente').length, total: os.length, bloque: !!bloques()[cle] };
}
function pastilleConfiance(o) {
  const cle = o.telCle || telCle(o.tel); const h = historiqueClient(cle);
  if (h.bloque) return `<span class="chip c-red" title="Ce numéro est bloqué">🚫 Numéro bloqué</span>`;
  if (h.absentes) return `<span class="chip c-red" title="Commandes non retirées par ce numéro">⚠ ${h.absentes} non retirée${h.absentes > 1 ? 's' : ''}</span>`;
  if (h.retirees) return `<span class="chip c-ok" title="Commandes déjà retirées par ce numéro">✓ ${h.retirees} retirée${h.retirees > 1 ? 's' : ''}</span>`;
  return `<span class="chip c-gray" title="Première commande de ce numéro">Nouveau client</span>`;
}
function delaiTexte(o) {
  if (o.jour !== auj()) { const d = new Date(); d.setDate(d.getDate() + 1); return { t: o.jour === jour(d) ? 'demain' : 'le ' + dateFr(o.jour), c: 'var(--ink2)' }; }
  const now = new Date(); const d = minutes(o.heure) - (now.getHours() * 60 + now.getMinutes());
  if (o.statut === 'prete' && d < 0) return { t: `en attente depuis ${-d} min`, c: 'var(--red)' };
  if (d < 0) return { t: `en retard de ${-d} min`, c: 'var(--red)' };
  return { t: d === 0 ? 'maintenant' : `dans ${d} min`, c: d <= 10 ? 'var(--car)' : 'var(--ink2)' };
}
function ccStatut(k, statut) { ecrire({ [`clickCollect/orders/${k}/statut`]: statut, [`clickCollect/orders/${k}/maj`]: new Date().toISOString() }); }
function ccEncaisser(o) {
  ouvrir({
    titre: `Encaisser ${o.num} · ${dh2(o.total)}`, corps: `<p style="margin:0">${esc(o.client)} paie au comptoir. La vente est ajoutée aux ventes du jour (à emporter).</p>`,
    actions: [{ label: 'Annuler' }, { label: 'Carte (TPE)', fn: () => valider(true) }, { label: 'Espèces', cls: 'p', fn: () => valider(false) }]
  });
  function valider(tpe) {
    const now = new Date().toISOString(); const u = {};
    const base = { date: now, mode: 'emporter', canal: 'cc', ccOrder: o.num, ...(tpe ? { tpe: true } : {}) };
    o.items.forEach(it => {
      if (it.comboId) {
        const inst = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
        u['ventes/' + nouvelleCle()] = { ...base, recetteId: -1, recetteNom: it.nom, qty: it.qty, prixBase: it.prixUnit, prixUnit: it.prixUnit, isComboWrapper: true, comboId: it.comboId, comboNom: it.nom, comboInstanceId: inst, comboComposants: it.composants };
        it.composants.forEach((c, i) => { u['ventes/' + nouvelleCle()] = { ...base, recetteId: c.recetteId, recetteNom: c.recetteNom, qty: it.qty, prixBase: 0, prixUnit: 0, isComboComponent: true, comboId: it.comboId, comboNom: it.nom, comboInstanceId: inst, comboPartIndex: i, comboPartCount: it.composants.length, slotLabel: c.slotLabel }; });
      } else u['ventes/' + nouvelleCle()] = { ...base, recetteId: it.recetteId, recetteNom: it.nom, qty: it.qty, prixBase: it.prixUnit, prixUnit: it.prixUnit, supplements: [], toppings: [] };
    });
    u[`clickCollect/orders/${o._k}/statut`] = 'retiree'; u[`clickCollect/orders/${o._k}/encaisse`] = now;
    ecrire(u); toast(`✓ ${o.num} encaissée et remise`);
  }
}
function ccReglages() {
  const s = ccSet();
  ouvrir({
    titre: 'Réglages du Click & Collect', corps: `<div class="grid2">
      <label class="f">Délai de préparation (min)<input class="inp" id="sd" type="number" min="0" value="${s.delai}"></label>
      <label class="f">Créneaux toutes les (min)<input class="inp" id="sp" type="number" min="5" step="5" value="${s.pas}"></label>
      <label class="f">Premier retrait<input class="inp" id="sdeb" type="time" value="${s.debut}"></label>
      <label class="f">Dernier retrait<input class="inp" id="sfin" type="time" value="${s.fin}"></label>
      <label class="f">Commandes max par créneau<input class="inp" id="sc" type="number" min="1" value="${s.capacite}"></label>
      <label class="f">Bloquer un numéro après (non retirées)<input class="inp" id="sabs" type="number" min="1" value="${seuilAbsences()}"></label></div>
      <label class="f">Adresse du comptoir (affichée au client)<input class="inp" id="sa" value="${esc(s.adresse || '')}" placeholder="Rue, quartier, ville"></label>`,
    actions: [{ label: 'Annuler' }, { label: 'Enregistrer', cls: 'p', fn: el => { ecrire({ 'clickCollect/settings': { ...s, delai: num(el, '#sd') ?? 15, pas: num(el, '#sp') || 15, debut: val(el, '#sdeb') || '07:30', fin: val(el, '#sfin') || '22:00', capacite: num(el, '#sc') || 4, seuilAbsences: num(el, '#sabs') || 2, adresse: val(el, '#sa') } }); toast('Réglages enregistrés'); } }]
  });
}
PAGES.commandes = {
  titre: 'Click & Collect', rendre() {
    const s = ccSet(); const os = ccOrders(); const ds = auj();
    const actives = os.filter(o => ['nouvelle', 'preparation', 'prete'].includes(o.statut)).sort((a, b) => (a.jour + a.heure).localeCompare(b.jour + b.heure));
    const finies = os.filter(o => ['retiree', 'refusee', 'absente'].includes(o.statut) && o.jour === ds);
    const bl = Object.entries(bloques());
    const n = k => os.filter(o => o.statut === k).length;
    const carte = o => {
      const [lab, cls] = STATUTS[o.statut]; const dl = delaiTexte(o);
      const cta = { nouvelle: `<button class="btn" data-a="ccref" data-v="${o._k}">Refuser</button><button class="btn car" data-a="ccacc" data-v="${o._k}">Accepter</button>`, preparation: `<button class="btn dk" data-a="ccprete" data-v="${o._k}">Marquer prête</button>`, prete: `<button class="btn" data-a="ccabs" data-v="${o._k}">Non retirée</button><button class="btn p" data-a="ccenc" data-v="${o._k}">Encaisser et remettre</button>` }[o.statut] || '';
      return `<article class="card order" style="${o.statut === 'nouvelle' ? 'border-color:var(--car)' : o.statut === 'prete' ? 'border-color:var(--brand)' : ''}">
        <div class="h"><div class="small" style="font-weight:700">Retrait</div><b>${esc(o.heure)}</b><div style="font-size:12px;font-weight:700;color:${dl.c || 'var(--ink2)'}">${esc(dl.t || dl)}</div></div>
        <div style="flex:1;min-width:240px;display:flex;flex-direction:column;gap:8px">
          <div class="row" style="flex-wrap:wrap"><b style="font-size:16px">${esc(o.client)}</b><a class="muted" href="tel:${esc(telCle(o.tel))}">${esc(o.tel)}</a>${pastilleConfiance(o)}<span class="sp"></span><span class="chip ${cls}">${lab}</span></div>
          <div>${o.items.map(i => `${i.qty} × ${esc(i.nom)}${i.composants ? ` <span class="small">(${i.composants.map(c => esc(c.recetteNom)).join(', ')})</span>` : ''}`).join(' · ')}</div>
          ${o.note ? `<div class="small">Note : ${esc(o.note)}</div>` : ''}
          <div class="row"><span class="muted">N° ${esc(o.num)} · à payer au retrait</span><span class="sp"></span><b style="font-size:17px;margin-right:4px">${dh(o.total, o.total % 1 ? 2 : 0)}</b>${cta}</div>
        </div></article>`;
    };
    return entete('Click & Collect', '', `<span class="muted" style="font-weight:600">Commandes en ligne ${s.ouvert ? 'ouvertes' : 'fermées'}</span><button class="tog ${s.ouvert ? 'on' : ''}" data-a="ccouv" aria-pressed="${s.ouvert}" aria-label="Ouvrir ou fermer les commandes en ligne"></button>`) + `<div class="main">
      ${actives.length ? actives.map(carte).join('') : '<div class="card empty">Aucune commande en cours. Les nouvelles commandes apparaissent ici, en haut de la page.</div>'}
      <div class="kpis"><div class="kpi"><span>À accepter</span><b style="color:var(--car)">${n('nouvelle')}</b></div><div class="kpi"><span>En préparation</span><b>${n('preparation')}</b></div><div class="kpi"><span>Prêtes à retirer</span><b style="color:var(--brand)">${n('prete')}</b></div><div class="kpi"><span>Retirées aujourd’hui</span><b>${finies.filter(o => o.statut === 'retiree').length}</b></div></div>
      <div class="card pad row">${ic('clock')}<span style="flex:1">Préparation <b>${s.delai} min</b> minimum · créneaux de ${s.pas} min · ${s.debut} – ${s.fin} · ${s.capacite} commandes max par créneau</span><button class="btn" data-a="ccset">Réglages</button></div>
      <div class="card pad" style="display:flex;flex-direction:column;gap:10px"><h2>Page de commande client</h2><div class="muted">Les clients commandent sans compte depuis leur téléphone et paient au retrait. Partage ce lien (QR code, Instagram, WhatsApp) : les commandes arrivent ici en direct et la tablette sonne.</div><div class="row" style="flex-wrap:wrap"><code style="flex:1;min-width:200px;word-break:break-all;background:var(--soft);padding:10px;border-radius:10px">${esc(lienClient())}</code><button class="btn" data-a="cclien">Copier le lien</button><a class="btn p" href="#client">Ouvrir la page client</a></div></div>
      ${finies.length ? `<details class="card pad"><summary style="font-weight:700;cursor:pointer">Terminées aujourd’hui (${finies.length})</summary><div style="display:flex;flex-direction:column;gap:6px;margin-top:10px">${finies.map(o => `<div class="row" style="flex-wrap:wrap"><span class="chip ${STATUTS[o.statut][1]}">${STATUTS[o.statut][0]}</span><span style="flex:1;min-width:160px">${esc(o.num)} · ${esc(o.client)} · retrait ${esc(o.heure)}</span><b>${dh(o.total)}</b></div>`).join('')}</div></details>` : ''}
      <details class="card pad"><summary style="font-weight:700;cursor:pointer">Numéros bloqués (${bl.length})</summary><div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">
        <div class="muted">Un numéro est bloqué automatiquement après <b>${seuilAbsences()}</b> commandes non retirées (réglable dans Réglages). Un numéro bloqué ne peut plus commander en ligne : la page client lui demande d’appeler la boutique.</div>
        ${bl.length ? bl.map(([cle, b]) => `<div class="row" style="flex-wrap:wrap"><b style="flex:1;min-width:140px">${esc(cle)}</b><span class="small">${esc(b.raison || '')} · ${b.date ? dateFr(b.date) : ''}</span><button class="btn" data-a="ccdebloq" data-v="${esc(cle)}">Débloquer</button></div>`).join('') : '<div class="small">Aucun numéro bloqué.</div>'}
        <div class="row" style="flex-wrap:wrap"><input class="inp" id="blnum" inputmode="tel" placeholder="06…" style="flex:1;min-width:140px"><button class="btn dan" data-a="ccbloqman">Bloquer ce numéro</button></div>
      </div></details>
    </div>`;
  }
};
Object.assign(ACTIONS, {
  ccacc: k => { ccStatut(k, 'preparation'); toast('Commande acceptée'); },
  ccprete: k => { ccStatut(k, 'prete'); toast('Commande prête'); },
  ccref: async k => { if (await confirmer('Refuser la commande ?', 'Le client ne sera pas prévenu automatiquement : appelle-le si besoin.', 'Refuser', 'car')) ccStatut(k, 'refusee'); },
  ccenc: k => { const o = ccOrders().find(x => x._k === k); if (o) ccEncaisser(o); },
  ccabs: async k => {
    const o = ccOrders().find(x => x._k === k); if (!o) return;
    const cle = o.telCle || telCle(o.tel); const h = historiqueClient(cle); const n = h.absentes + 1; const seuil = seuilAbsences();
    const bloquer = n >= seuil;
    if (!await confirmer('Commande non retirée ?', `${esc(o.client)} (${esc(o.tel)}) n’est pas venu chercher ${esc(o.num)}. Ce sera sa ${n}${n === 1 ? 're' : 'e'} commande non retirée.${bloquer ? `<br><b>Son numéro sera bloqué</b> : il ne pourra plus commander en ligne.` : ` Au bout de ${seuil}, son numéro sera bloqué.`}`, 'Confirmer', 'car')) return;
    const u = { ['clickCollect/orders/' + k + '/statut']: 'absente', ['clickCollect/orders/' + k + '/maj']: new Date().toISOString() };
    if (bloquer && cle) u['bloques/' + cle] = { date: new Date().toISOString(), raison: n + ' commandes non retirées' };
    ecrire(u); toast(bloquer ? 'Numéro bloqué' : 'Commande marquée non retirée');
  },
  ccdebloq: async cle => { if (await confirmer('Débloquer ce numéro ?', `${esc(cle)} pourra de nouveau commander en ligne.`, 'Débloquer')) { ecrire({ ['bloques/' + cle]: null }); toast('Numéro débloqué'); } },
  ccbloqman: () => { const cle = telCle(document.getElementById('blnum')?.value); if (cle.length < 9) return toast('Numéro invalide'); ecrire({ ['bloques/' + cle]: { date: new Date().toISOString(), raison: 'bloqué à la main' } }); toast('Numéro bloqué'); },
  ccset: () => ccReglages(),
  ccouv: () => ecrire({ 'clickCollect/settings/ouvert': !ccSet().ouvert }),
  cccopy: async () => { const v = document.getElementById('cclien').value; try { await navigator.clipboard.writeText(v); toast('Lien copié'); } catch (e) { document.getElementById('cclien').select(); toast('Sélectionne le lien et copie-le'); } }
});

const lienClient = () => location.href.split('#')[0] + '#client';
ACTIONS.cclien = async () => { try { await navigator.clipboard.writeText(lienClient()); toast('Lien copié'); } catch (e) { toast('Copie impossible : ' + lienClient()); } };
/* ---------- page client (#client) ---------- */
const CL = { cat: null, cart: [], step: 'menu', slot: null, nom: '', tel: '', note: '', last: null };
const produitsCC = () => D.recettes.filter(r => r && r.canaux?.cc && !estAddon(r) && r.ingredientMaison !== true);
function clTotal() { return CL.cart.reduce((s, l) => s + l.qty * l.prixUnit, 0); }
function clAjouter(r) { const ex = CL.cart.find(l => l.recetteId === r.id); if (ex) ex.qty++; else CL.cart.push({ recetteId: r.id, nom: r.nom, qty: 1, prixUnit: r.prix }); rendre(); }
function clMenu(c) {
  const choix = choixAuto(c);
  const html = () => c.slots.map((s, i) => `<h2 style="font-size:15px">${esc(s.label || 'Choix ' + (i + 1))}</h2><div class="optgrid">${(s.options || []).map(id => rec(id)).filter(Boolean).map(r => `<button class="opt ${choix[i] === r.id ? 'on' : ''}" data-s="${i}" data-o="${r.id}"><span style="flex:1;font-weight:600">${esc(r.nom)}</span></button>`).join('')}</div>`).join('');
  const el = ouvrir({
    titre: `${c.nom} · ${dh(c.prix)}`, corps: `<div id="cmz">${html()}</div>`, actions: [{ label: 'Annuler' }, {
      label: 'Ajouter', cls: 'p', fn: () => {
        if (choix.some(x => x == null)) { toast('Fais un choix à chaque étape'); return false; }
        CL.cart.push({ comboId: c.id, nom: c.nom, qty: 1, prixUnit: c.prix, composants: choix.map((id, i) => ({ recetteId: id, recetteNom: rec(id).nom, slotLabel: c.slots[i].label || '' })) }); rendre();
      }
    }]
  });
  el.querySelector('#cmz').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (!b) return; choix[+b.dataset.s] = Number(b.dataset.o); el.querySelector('#cmz').innerHTML = html(); });
}
function clValider() {
  const tel = CL.tel.replace(/\s/g, '');
  if (!CL.cart.length) return toast('Ton panier est vide');
  if (!CL.slot) return toast('Choisis une heure de retrait');
  if (CL.nom.trim().length < 2) return toast('Indique ton prénom');
  if (!/^(\+?\d{9,13})$/.test(tel)) return toast('Numéro de téléphone invalide');
  const s = creneaux().find(x => x.jour + '|' + x.h === CL.slot); if (!s || s.plein) { CL.slot = null; rendre(); return toast('Ce créneau vient d’être pris, choisis-en un autre'); }
  const k = nouvelleCle(); const num = 'CC-' + k.slice(-4).toUpperCase().replace(/[^A-Z0-9]/g, '7');
  const o = { num, date: new Date().toISOString(), jour: s.jour, heure: s.h, client: CL.nom.trim(), tel: CL.tel.trim(), telCle: telCle(tel), note: CL.note.trim(), items: CL.cart, total: +clTotal().toFixed(2), statut: 'nouvelle' };
  const u = { ['clickCollect/orders/' + k]: o, 'ccSignal/last': { k, t: Date.now() } };
  const fini = () => { CL.last = o; CL.cart = []; CL.step = 'ok'; CL.slot = null; CL.envoi = false; window.scrollTo(0, 0); rendre(); };
  if (!PUBLIC || !window.FB) { ecrire(u); return fini(); }
  if (CL.envoi) return; CL.envoi = true; toast('Envoi de la commande…');
  // page publique : on attend la réponse de la base (un numéro bloqué est refusé par la base)
  FB.envoyer(u).then(fini).catch(() => { CL.envoi = false; ouvrir({ titre: 'Commande impossible', corps: '<p style="margin:0">Ce numéro ne peut pas commander en ligne. Appelle-nous ou passe directement à la boutique.</p>', actions: [{ label: 'OK', cls: 'p' }] }); });
}
PAGES.client = {
  titre: 'Commander', sansNav: true, rendre() {
    const s = ccSet();
    const head = `<div class="row"><div class="logo" style="background:#fff">${'<svg class="i" viewBox="0 0 24 24" style="stroke:var(--brand)"><circle cx="8" cy="15" r="3"/><circle cx="16" cy="15" r="3"/><circle cx="12" cy="8" r="3"/></svg>'}</div><b style="font-size:19px">Bubblily</b><span class="sp"></span><span class="chip" style="background:#ffffff2e;color:#fff">${s.ouvert ? 'Ouvert · ' + s.debut + ' – ' + s.fin : 'Commandes fermées'}</span></div>`;
    const retour = PUBLIC ? '' : `<a href="#commandes" class="small" style="display:block;text-align:center;padding:16px">Revenir à la caisse</a>`;
    if (CL.step === 'ok' && CL.last) {
      const o = CL.last;
      return `<div class="client"><div style="padding:40px 20px;display:flex;flex-direction:column;gap:16px;align-items:center;text-align:center"><div class="logo" style="width:72px;height:72px;border-radius:999px">${ic('check', 34).replace('class="i"', 'class="i" style="stroke:#fff;stroke-width:2.5"')}</div><h1 style="margin:0;font-size:26px">Commande envoyée !</h1><p class="muted" style="margin:0;font-size:15px">Merci ${esc(o.client)}. On la prépare pour l’heure choisie.</p></div>
        <div style="padding:0 20px;display:flex;flex-direction:column;gap:14px"><div class="card pad"><div class="row"><div><div class="small" style="font-weight:700">Retrait</div><b style="font-size:34px">${esc(o.heure)}</b>${o.jour !== auj() ? '<div class="small" style="font-weight:700">demain</div>' : ''}</div><span class="sp"></span><div style="text-align:right"><div class="small" style="font-weight:700">Numéro</div><b style="font-size:22px;color:var(--brand)">${esc(o.num)}</b></div></div>
        <div style="border-top:1px dashed var(--line);margin-top:12px;padding-top:12px;display:flex;flex-direction:column;gap:6px">${o.items.map(i => `<div class="row"><span style="flex:1">${i.qty} × ${esc(i.nom)}</span><b>${dh(i.qty * i.prixUnit)}</b></div>`).join('')}<div class="row" style="border-top:1px solid var(--line2);padding-top:8px;font-size:16px"><b style="flex:1">À payer au retrait</b><b>${dh(o.total)}</b></div></div></div>
        <div class="card pad" style="background:var(--brandSoft);border-color:transparent"><b>Au comptoir</b><p style="margin:6px 0 0">Donne ton numéro <b>${esc(o.num)}</b> ou ton prénom, puis paie en espèces ou par carte.${s.adresse ? '<br>' + esc(s.adresse) : ''}</p></div>
        <button class="btn" data-a="clnew" style="min-height:52px">Passer une autre commande</button>${retour}</div></div>`;
    }
    if (!s.ouvert) return `<div class="client"><div class="hero">${head}<h1>Les commandes en ligne sont fermées pour le moment</h1><div>Reviens un peu plus tard, ou passe directement au comptoir.</div></div>${retour}</div>`;
    const prods = produitsCC(); const cats = [...new Set(prods.map(r => r.cat))];
    const menus = D.combos.filter(c => c.canaux?.cc !== false);
    if (!CL.cat) CL.cat = menus.length ? 'menus' : cats[0];
    const nb = CL.cart.reduce((s, l) => s + l.qty, 0);
    if (CL.step === 'panier') {
      const sl = creneaux();
      return `<div class="client"><header class="top"><button class="btn sm" data-a="clback" aria-label="Retour au menu">${ic('back')}</button><h1>Ton panier</h1></header>
        <div style="padding:16px 20px;display:flex;flex-direction:column;gap:16px">
        <div class="card" style="padding:4px 16px">${CL.cart.length ? CL.cart.map((l, i) => `<div class="ln"><span style="flex:1"><b>${esc(l.nom)}</b>${l.composants ? `<span class="small" style="display:block">${l.composants.map(c => esc(c.recetteNom)).join(' · ')}</span>` : ''}</span><button class="qb" data-a="clmoins" data-v="${i}" aria-label="Retirer un">−</button><b>${l.qty}</b><button class="qb plus" data-a="clplus" data-v="${i}" aria-label="Ajouter un">+</button><b style="width:56px;text-align:right">${dh(l.qty * l.prixUnit)}</b></div>`).join('') : '<div class="empty">Panier vide</div>'}</div>
        <div style="display:flex;flex-direction:column;gap:8px"><h2>Heure de retrait</h2><div class="muted">${sl[0]?.label || 'Aujourd’hui'} · préparation en ${s.delai} min minimum</div>
        ${sl.length ? `<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px" role="radiogroup" aria-label="Créneau de retrait">${sl.map(x => `<button class="slot ${CL.slot === x.jour + '|' + x.h ? 'on' : ''}" role="radio" aria-checked="${CL.slot === x.jour + '|' + x.h}" ${x.plein ? 'disabled' : ''} data-a="clslot" data-v="${x.jour}|${x.h}">${x.h}${x.plein ? '<span class="small" style="display:block">complet</span>' : ''}</button>`).join('')}</div>` : '<div class="card empty">Plus de créneau disponible aujourd’hui.</div>'}</div>
        <div style="display:flex;flex-direction:column;gap:10px"><h2>Tes coordonnées</h2>
        <label class="f">Prénom<input class="inp" id="clnom" data-in="clnom" value="${esc(CL.nom)}" autocomplete="given-name"></label>
        <label class="f">Téléphone (pour te prévenir si besoin)<input class="inp" id="cltel" data-in="cltel" type="tel" inputmode="tel" value="${esc(CL.tel)}" placeholder="06 12 34 56 78" autocomplete="tel"></label>
        <label class="f">Une précision ? (facultatif)<input class="inp" id="clnote" data-in="clnote" value="${esc(CL.note)}" placeholder="ex. sans sucre"></label></div>
        </div>
        <div class="cbar card" style="padding:12px;display:flex;flex-direction:column;gap:8px"><div class="small row">${ic('receipt', 16)} Paiement au comptoir au retrait : espèces ou carte</div><button class="big" data-a="clok" ${CL.cart.length ? '' : 'disabled'}><span>Valider${CL.slot ? ' · retrait ' + (CL.slot.split('|')[0] !== auj() ? 'demain ' : '') + CL.slot.split('|')[1] : ''}</span><span>${dh(clTotal())}</span></button></div></div>`;
    }
    const liste = CL.cat === 'menus'
      ? menus.map(c => `<div class="card" style="padding:14px;display:flex;gap:12px;align-items:center"><span class="dot" style="width:52px;height:52px;border-radius:14px;background:${teinte(c.nom)};flex:none"></span><div style="flex:1"><b>${esc(c.nom)}</b><div class="small">${c.slots.map(s => esc(s.label)).join(' + ')}</div><b style="font-size:14px">${dh(c.prix)}</b></div><button class="qb plus" data-a="clmenu" data-v="${c.id}" aria-label="Composer ${esc(c.nom)}">+</button></div>`).join('')
      : prods.filter(r => r.cat === CL.cat).map(r => { const q = CL.cart.filter(l => l.recetteId === r.id).reduce((s, l) => s + l.qty, 0); return `<div class="ln"><span style="flex:1"><b>${esc(r.nom)}</b><span class="small" style="display:block">${dh(r.prix, r.prix % 1 ? 2 : 0)}</span></span>${q ? `<b style="color:var(--brand)">× ${q}</b>` : ''}<button class="qb" data-a="cladd" data-v="${r.id}" aria-label="Ajouter ${esc(r.nom)}">+</button></div>`; }).join('');
    const sl = creneaux();
    return `<div class="client"><div class="hero">${head}<h1>Commande en ligne, retire au comptoir</h1><div style="opacity:.9">Sans attente, et tu paies sur place au retrait.</div><div class="row card" style="padding:12px 14px;color:var(--ink)">${ic('clock', 18)}<span style="flex:1">Retrait au plus tôt : <b>${(() => { const x = sl.find(y => !y.plein); return x ? (x.label === 'Demain' ? 'demain ' : '') + x.h : '—'; })()}</b></span></div></div>
      <nav class="pills" style="padding:14px 20px 4px" aria-label="Catégories">${menus.length ? `<button class="pill ${CL.cat === 'menus' ? 'on' : ''}" data-a="clcat" data-v="menus">Formules</button>` : ''}${cats.map(c => `<button class="pill ${CL.cat === c ? 'on' : ''}" data-a="clcat" data-v="${enc(c)}">${esc(c)}</button>`).join('')}</nav>
      <div style="padding:12px 20px;display:flex;flex-direction:column;gap:10px">${liste || '<div class="empty">Rien dans cette catégorie.</div>'}</div>${retour}
      ${nb ? `<div class="cbar"><button class="big" style="background:var(--ink);color:var(--bg)" data-a="clpanier"><span>${nb} article${nb > 1 ? 's' : ''} · Voir le panier</span><span>${dh(clTotal())}</span></button></div>` : ''}</div>`;
  }
};
Object.assign(ACTIONS, {
  clcat: v => { CL.cat = dec(v); rendre(); },
  cladd: v => { const r = rec(Number(v)); if (r) clAjouter(r); },
  clmenu: v => { const c = cache().combo.get(Number(v)); if (c) clMenu(c); },
  clpanier: () => { CL.step = 'panier'; window.scrollTo(0, 0); rendre(); },
  clback: () => { CL.step = 'menu'; rendre(); },
  clmoins: v => { const l = CL.cart[+v]; l.qty--; if (l.qty <= 0) CL.cart.splice(+v, 1); rendre(); },
  clplus: v => { CL.cart[+v].qty++; rendre(); },
  clslot: v => { CL.slot = v; rendre(); },
  clok: () => clValider(),
  clnew: () => { CL.step = 'menu'; CL.last = null; rendre(); }
});
INPUTS.clnom = v => { CL.nom = v; }; INPUTS.cltel = v => { CL.tel = v; }; INPUTS.clnote = v => { CL.note = v; };
