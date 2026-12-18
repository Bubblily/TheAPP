/* ============ Bubblily v3 — socle : données, calculs, interface ============ */
'use strict';
let D = {};                 // la base de travail (même forme que Firebase "stockapp")
let ROLE = 'manager';
let PUBLIC = false;          // page client ouverte sans connexion

/* ---------- utilitaires ---------- */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = s => encodeURIComponent(String(s)).replace(/'/g, '%27');
const dec = s => decodeURIComponent(s);
const pad2 = n => String(n).padStart(2, '0');
const jour = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());   // date locale
const moisCle = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1);
const jourV = iso => jour(new Date(iso));
const auj = () => jour(new Date());
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const moisLabel = mk => { const [y, m] = mk.split('-').map(Number); return MOIS[m - 1].replace(/^./, c => c.toUpperCase()) + ' ' + y; };
const nf = (x, d = 0) => Number(x || 0).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const nfq = x => Number(x || 0).toLocaleString('fr-FR', { maximumFractionDigits: 3 });
const dh = (x, d = 0) => nf(x, d) + ' DH';
const dh2 = x => nf(x, 2) + ' DH';
const pct = (x, d = 1) => nf(x * 100, d) + ' %';
const dateFr = s => { const d = new Date(s.length <= 10 ? s + 'T12:00:00' : s); return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1); };
const heureFr = s => { const d = new Date(s); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
const ent = o => o ? (Array.isArray(o) ? o.map((v, i) => [String(i), v]) : Object.entries(o)) : [];

/* Clés à la manière de Firebase (l'heure est lisible dans la clé) */
const PUSH = '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';
let lastPush = 0, lastRand = [];
function nouvelleCle() {
  let now = Date.now(); const dup = now === lastPush; lastPush = now;
  const t = []; for (let i = 7; i >= 0; i--) { t[i] = PUSH.charAt(now % 64); now = Math.floor(now / 64); }
  if (!dup) { for (let i = 0; i < 12; i++) lastRand[i] = Math.floor(Math.random() * 64); }
  else { let i; for (i = 11; i >= 0 && lastRand[i] === 63; i--) lastRand[i] = 0; if (i >= 0) lastRand[i]++; }
  return t.join('') + lastRand.map(i => PUSH.charAt(i)).join('');
}
const inc = n => ({ __inc: n });

let stockageOK = true;
/* Ajouts de la v3 : canaux de vente, prix Glovo, réglages Click & Collect (appliqué à l'import et à chaque chargement) */
function migrer() {
  D.recettes = ent(D.recettes).map(([, r]) => r).filter(Boolean);
  const dernierGlovo = {};
  ent(D.ventes).sort((a, b) => String(a[1].date).localeCompare(String(b[1].date))).forEach(([, v]) => { if (v.glovo && v.prixGlovo) dernierGlovo[v.recetteId] = v.prixGlovo; });
  D.recettes.forEach(r => {
    if (!r.canaux) {
      const addon = estAddon(r), im = r.ingredientMaison === true;
      const ccOK = !addon && !im && !/^autre$/i.test(r.cat || '') && !/^copie de/i.test(r.nom || '');
      r.canaux = { caisse: !im, cc: ccOK, glovo: !!dernierGlovo[r.id] };
      if (dernierGlovo[r.id]) r.prixGlovo = dernierGlovo[r.id];
    }
  });
  D.combos = ent(D.combos).map(([, c]) => c).filter(Boolean);
  D.combos.forEach(c => { if (!c.canaux) c.canaux = { caisse: true, cc: true, glovo: false }; });
  D.settings = D.settings || {};
  if (D.settings.glovoCommission == null) D.settings.glovoCommission = 24;
  D.clickCollect = D.clickCollect || {};
  D.clickCollect.settings = D.clickCollect.settings || { ouvert: true, delai: 15, debut: '07:30', fin: '22:00', pas: 15, capacite: 4, adresse: '' };
  D.clickCollect.orders = D.clickCollect.orders || {};
}

/* ---------- écritures : appliquées tout de suite à l'écran, puis envoyées à Firebase en une seule mise à jour ---------- */
function appliquer(upd) {
  for (const [p, v] of Object.entries(upd)) {
    const ps = p.split('/'); let o = D;
    for (let i = 0; i < ps.length - 1; i++) { if (o[ps[i]] == null || typeof o[ps[i]] !== 'object') o[ps[i]] = {}; o = o[ps[i]]; }
    const k = ps[ps.length - 1];
    if (v && typeof v === 'object' && '__inc' in v) o[k] = +((Number(o[k]) || 0) + v.__inc).toFixed(6);
    else if (v === null || v === undefined) { if (Array.isArray(o)) o[k] = null; else delete o[k]; }
    else o[k] = JSON.parse(JSON.stringify(v));
  }
}
function ecrire(upd) {
  appliquer(upd); invalider();
  if (window.FB) window.FB.ecrire(upd);
  rendre();
}
/* ---------- caches et calculs ---------- */
let C = null;  // cache des calculs, recalculé après chaque écriture
function invalider() { C = null; }
function cache() {
  if (C) return C;
  C = {};
  C.rec = new Map(D.recettes.map(r => [r.id, r]));
  C.combo = new Map(D.combos.map(c => [c.id, c]));
  C.ventes = ent(D.ventes).filter(([, v]) => v).map(([k, v]) => { const x = { ...v, _k: k }; if (x.glovo && x.prixGlovo) x.prixUnit = x.prixGlovo; return x; }).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  C.commandes = ent(D.commandes).filter(([, c]) => c).map(([k, c]) => ({ ...c, _k: k })).sort((a, b) => String(a.date).localeCompare(String(b.date)));
  // matières
  const m = {};
  D.recettes.forEach(r => (r.ingredients || []).forEach(i => { const k = String(i.name).trim(); if (!m[k]) m[k] = { unit: i.unit, cat: i.cat || '' }; else if (!m[k].cat && i.cat) m[k].cat = i.cat; }));
  D.recettes.filter(r => r.ingredientMaison === true && r.nom && r.uniteProduite).forEach(r => { const k = r.nom.trim(); if (!m[k]) m[k] = { unit: r.uniteProduite, cat: 'Fait maison' }; });
  Object.keys(D.stock || {}).forEach(k => { if (!m[k]) m[k] = { unit: '', cat: '' }; });
  C.mat = m;
  return C;
}
const rec = id => cache().rec.get(id);
/* position dans la base : retrouvée par l'identifiant, car les objets sont remplacés à chaque mise à jour reçue */
const cleCat = c => String(c).replace(/[.#$\[\]\/]/g, '_');   // clé autorisée par Firebase
function idxRec(r) { const i = D.recettes.findIndex(x => x && x.id === r.id); if (i < 0) throw new Error('Recette introuvable'); return i; }
function idxCombo(c) { const i = D.combos.findIndex(x => x && x.id === c.id); if (i < 0) throw new Error('Menu introuvable'); return i; }
const estTopping = r => /^topping/i.test((r.cat || '').trim());
const estSupp = r => /^suppl[ée]ment/i.test((r.cat || '').trim());
function estAddon(r) { return estTopping(r) || estSupp(r); }
const estUnite = u => ['u', 'unité', 'unite', 'pièce'].includes(String(u || '').toLowerCase().trim());
function convertir(q, de, vers) {
  de = String(de || '').toLowerCase().trim(); vers = String(vers || '').toLowerCase().trim();
  if (de === vers) return q;
  const f = { 'kg>g': 1000, 'g>kg': .001, 'l>ml': 1000, 'ml>l': .001, 'l>cl': 100, 'cl>l': .01 }[de + '>' + vers];
  return f ? q * f : q;
}
/* Recettes consommées par une ligne de vente (produit + suppléments/toppings ; un ingrédient maison en topping est ignoré) */
function lignesConso(v) {
  const out = []; const r = rec(v.recetteId); if (r) out.push({ r, q: v.qty || 0 });
  [...(v.supplements || []), ...(v.toppings || [])].forEach(a => { const ra = rec(a.id); if (ra && ra.ingredientMaison !== true) out.push({ r: ra, q: v.qty || 0 }); });
  return out;
}
function dateBaseComptage() {
  const full = ent(D.inventaires).map(([, i]) => i).filter(i => i && !i.partiel).map(i => i.date).sort();
  return full.length ? full[full.length - 1] : D.stockInitDate;
}
/* Stock théorique : dernier comptage + achats − consommation des ventes depuis le comptage de chaque article */
function previsionnel() {
  const c = cache(); if (c.prev) return c.prev;
  const prev = {}; Object.keys(c.mat).forEach(n => prev[n] = Number((D.stock || {})[n]) || 0);
  const base = dateBaseComptage(); const sd = D.stockDates || {};
  c.ventes.forEach(v => lignesConso(v).forEach(({ r, q }) => (r.ingredients || []).forEach(i => {
    const k = String(i.name).trim(); const since = sd[k] || base; if (since && v.date < since) return;
    prev[k] = (prev[k] || 0) - convertir(i.qty, i.unit, c.mat[k]?.unit || i.unit) * q;
  })));
  c.prevBrut = { ...prev };
  Object.keys(prev).forEach(k => prev[k] = Math.max(0, prev[k]));
  c.prev = prev; return prev;
}
function consoJour(jours = 30) {
  const c = cache(); if (c.cj) return c.cj;
  const lim = new Date(); lim.setDate(lim.getDate() - jours); const li = lim.toISOString(); const m = {};
  c.ventes.forEach(v => { if (v.date < li) return; lignesConso(v).forEach(({ r, q }) => (r.ingredients || []).forEach(i => { const k = String(i.name).trim(); m[k] = (m[k] || 0) + convertir(i.qty, i.unit, c.mat[k]?.unit || i.unit) * q; })); });
  Object.keys(m).forEach(k => m[k] /= jours); c.cj = m; return m;
}
function cmp(n, mk) {
  const c = cache(); c.cmpC = c.cmpC || {}; const key = n + '|' + (mk || '');
  if (key in c.cmpC) return c.cmpC[key];
  const l = c.commandes.filter(x => x.matiere === n && (!mk || String(x.date).slice(0, 7) === mk));
  const q = l.reduce((s, x) => s + (x.qty || 0), 0), p = l.reduce((s, x) => s + (x.prixTotal || 0), 0);
  return c.cmpC[key] = q > 0 ? p / q : (Number((D.prixMatieres || {})[n]) || 0);
}
const coutRecette = (r, mk) => (r.ingredients || []).reduce((s, i) => s + (i.qty || 0) * cmp(String(i.name).trim(), mk), 0);
function coutVente(v, mk) {
  let s = 0; const r = rec(v.recetteId); if (r) s += coutRecette(r, mk);
  [...(v.supplements || []), ...(v.toppings || [])].forEach(a => { const ra = rec(a.id); if (ra && ra.ingredientMaison !== true) s += coutRecette(ra, mk); });
  return s * (v.qty || 0);
}
/* Taux de perte cumulé, recalculé à partir de chaque comptage */
function tauxPerte() {
  let T = 0, E = 0;
  ent(D.inventaires).forEach(([, i]) => { if (!i) return; if (i.totalValeurTheo != null) { T += i.totalValeurTheo; E += i.totalValeurEcart || 0; } });
  return T > 0 ? E / T : (Number(D.pertTheorique) || 0) / 100;
}
const comGlovo = () => (Number(D.settings?.glovoCommission) || 24) / 100;
const comTPE = () => (Number(D.tpeCommission) || 0) / 100;
function matieresActives() { const ex = D.stockExclus || {}; return Object.keys(cache().mat).filter(n => !ex[n]).sort((a, b) => a.localeCompare(b, 'fr')); }
function couverture(n) { const p = previsionnel()[n] || 0, cj = consoJour()[n] || 0; return cj > 0 ? p / cj : null; }
function statutMat(n) { const p = previsionnel()[n] || 0; const jc = couverture(n); if (p <= 0 && (consoJour()[n] || 0) > 0) return 'rupture'; if (p <= 0) return 'vide'; if (jc !== null && jc < 14) return 'bas'; return 'ok'; }
function ventesJour(ds) { return cache().ventes.filter(v => jourV(v.date) === ds); }

/* ---------- interface : icônes, toasts, fenêtres ---------- */
const ICO = {
  caisse: 'M4 7h16v10H4zM8 11h.01M12 11h.01M16 11h.01', bag: 'M6 7h12l-1 13H7L6 7zM9 7a3 3 0 0 1 6 0', stock: 'M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7',
  rec: 'M6 4h10l3 3v13H6zM9 10h7M9 14h7M9 18h4', chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2', menu: 'M4 6h16M4 12h16M4 18h16', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  back: 'M15 18l-6-6 6-6', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12l5 5 9-10', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', bike: 'M6 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 17h7l3-8h3M13 17l-2-6H8',
  receipt: 'M5 4h14v16l-3-2-2 2-2-2-2 2-2-2-3 2z', money: 'M12 3v18M17 7H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6', lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', hist: 'M12 8v4l3 2M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  warn: 'M12 9v4M12 17h.01M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', db: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  plus: 'M12 5v14M5 12h14', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', count: 'M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11', home: 'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'
};
const ic = (n, s = 20) => `<svg class="i" viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true"><path d="${ICO[n] || ''}"/></svg>`;
let toastT;
function toast(m) { const t = document.getElementById('toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); }

/* Fenêtre : ouvrir({titre, corps, actions:[{label, cls, fn(el) -> false pour garder ouverte}], large}) */
let dlgOnClose = null;
function ouvrir({ titre, corps, actions = [], onOpen, onClose }) {
  const el = document.getElementById('dlg');
  el.innerHTML = `<div class="dlg"><header><h3>${esc(titre)}</h3><button class="btn sm" data-dlgx aria-label="Fermer">${ic('x', 18)}</button></header><div class="body">${corps}</div>${actions.length ? `<footer>${actions.map((a, i) => `<button class="btn ${a.cls || ''}" data-dlga="${i}">${esc(a.label)}</button>`).join('')}</footer>` : ''}</div>`;
  el.classList.add('open'); dlgOnClose = onClose || null;
  el.onclick = async e => {
    if (e.target === el || e.target.closest('[data-dlgx]')) return fermer();
    const b = e.target.closest('[data-dlga]');
    if (b) { const a = actions[+b.dataset.dlga]; if (!a.fn) return fermer(); b.disabled = true; try { const r = await a.fn(el); if (r !== false) fermer(); } finally { b.disabled = false; } }
  };
  if (onOpen) onOpen(el);
  setTimeout(() => { const f = el.querySelector('input:not([type=hidden]),select,textarea'); if (f && window.innerWidth > 700) f.focus(); }, 30);
  return el;
}
function fermer() { const el = document.getElementById('dlg'); el.classList.remove('open'); el.innerHTML = ''; const f = dlgOnClose; dlgOnClose = null; if (f) f(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.getElementById('dlg').classList.contains('open')) fermer(); });
/* Remplace confirm() (bloqué dans la page) */
function confirmer(titre, texte, label = 'Confirmer', cls = 'p') {
  return new Promise(res => ouvrir({ titre, corps: `<p style="margin:0">${texte}</p>`, actions: [{ label: 'Annuler', fn: () => res(false) }, { label, cls, fn: () => res(true) }], onClose: () => res(false) }));
}
const val = (el, sel) => (el.querySelector(sel)?.value ?? '').trim();
const num = (el, sel) => { const v = parseFloat(String(val(el, sel)).replace(',', '.')); return isNaN(v) ? null : v; };

/* ---------- navigation ---------- */
const PAGES = {};      // id -> {titre, rendre(), maitre?:bool}
const COURT = { commandes: 'Cmdes', recettes: 'Recet.', analyse: 'Stats' };
const TABS = [['caisse', 'Caisse', 'caisse'], ['commandes', 'Commandes', 'bag'], ['stock', 'Stock', 'stock'], ['recettes', 'Recettes', 'rec'], ['analyse', 'Analyse', 'chart'], ['plus', 'Plus', 'menu']];
const ONGLET_DE = { comptage: 'stock', achats: 'plus', finance: 'plus', diagnostic: 'plus', 'prix-glovo': 'recettes', donnees: 'plus', historique: 'caisse', 'gestion-caisse': 'caisse', equipe: 'plus' };
let ROUTE = 'caisse';
function route() { const h = (location.hash || '').replace('#', ''); return PAGES[h] ? h : 'caisse'; }
function aller(r) { if (location.hash !== '#' + r) location.hash = r; else rendre(); }
window.addEventListener('hashchange', () => { ROUTE = route(); window.scrollTo(0, 0); rendre(); });
function nbCCNouvelles() { return ent(D.clickCollect?.orders).filter(([, o]) => o && o.statut === 'nouvelle').length; }
function barreNav() {
  const actif = ONGLET_DE[ROUTE] || ROUTE; const n = nbCCNouvelles();
  return `<nav class="nav" aria-label="Navigation">${TABS.map(([id, lab, i]) => `<a href="#${id}" class="${actif === id ? 'on' : ''}" ${actif === id ? 'aria-current="page"' : ''}><i>${ic(i)}</i><span class="lg">${lab}</span><span class="ct">${COURT[id] || lab}</span>${id === 'commandes' && n ? `<em>${n}</em>` : ''}</a>`).join('')}</nav>`;
}
function entete(titre, sub, droite = '') {
  return `<header class="top"><h1>${esc(titre)}</h1>${sub ? `<span class="sub">${sub}</span>` : ''}${window.FB && FB.horsLigne ? '<span class="chip c-red" title="Les changements seront envoyés dès le retour de la connexion">Hors ligne</span>' : `<span class="chip c-copy" title="Base Firebase : ${esc(window.BUBBLILY_CONFIG?.firebase?.projectId || '')}">${esc(window.BUBBLILY_CONFIG?.nomBase || '')}</span>`}${droite ? `<div class="acts">${droite}</div>` : ''}</header>`;
}
let rendreEnCours = false;
function rendre() {
  if (!D.recettes) return;
  const app = document.getElementById('app');
  const p = PAGES[ROUTE] || PAGES.caisse;
  if (PUBLIC && ROUTE !== 'client') { ROUTE = 'client'; }
  const p2 = PAGES[ROUTE] || PAGES.caisse;
  if (p2 !== p) return rendre();
  if (p.maitre && ROLE !== 'maitre') { app.innerHTML = entete('Accès réservé') + `<div class="main"><div class="card pad empty">Cette page est réservée au compte Maître.</div></div>` + barreNav(); return; }
  const y = window.scrollY;
  const focusId = document.activeElement && document.activeElement.id; const selS = document.activeElement && document.activeElement.selectionStart;
  app.innerHTML = p.rendre() + (p.sansNav ? '' : barreNav());
  if (p.apres) p.apres();
  window.scrollTo(0, y);
  if (focusId) { const f = document.getElementById(focusId); if (f) { f.focus(); try { if (selS != null) f.setSelectionRange(selS, selS); } catch (e) { } } }
  document.title = (p.titre || 'Bubblily') + ' · Bubblily';
}
/* Délégation des clics : data-a="action" data-v="valeur" */
const ACTIONS = {};
document.addEventListener('click', e => {
  if (e.target.closest('#dlg') && !e.target.closest('[data-a]')) return;
  const b = e.target.closest('[data-a]'); if (!b) return;
  const f = ACTIONS[b.dataset.a]; if (f) { e.preventDefault(); f(b.dataset.v, b, e); }
});
const INPUTS = {};
document.addEventListener('input', e => { const t = e.target.closest('[data-in]'); if (t && INPUTS[t.dataset.in]) INPUTS[t.dataset.in](t.value, t, e); });
document.addEventListener('change', e => { const t = e.target.closest('[data-ch]'); if (t && INPUTS[t.dataset.ch]) INPUTS[t.dataset.ch](t.value, t, e); });
const TINTS = ['light-dark(#F6E2CF,#3B2A1C)', 'light-dark(#DCEBF7,#1C2B3B)', 'light-dark(#DDF0E6,#18352A)', 'light-dark(#F3E6C8,#3A321C)', 'light-dark(#EDE1F5,#2E2238)', 'light-dark(#F8DCE0,#3B1F24)'];
function teinte(cat) { let h = 0; String(cat).split('').forEach(c => h = (h * 31 + c.charCodeAt(0)) >>> 0); return TINTS[h % TINTS.length]; }

/* Menus : une étape qui n'a qu'un seul produit possible est remplie d'office */
function optionsEtape(s) { return (s.options || []).map(id => rec(id)).filter(Boolean); }
function choixAuto(c) { return c.slots.map(s => { const o = optionsEtape(s); return o.length === 1 ? o[0].id : null; }); }
