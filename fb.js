/* ============ Bubblily — liaison avec Firebase (connexion, temps réel, écritures) ============
   Organisation de la base :
   - stockapp/   toutes les données de gestion (même forme que la base actuelle)  → comptes connectés
   - journal/    journal des corrections de caisse                                  → lecture Maître, ajout par tous
   - cc_orders/  commandes Click & Collect                                          → création publique, suivi par l'équipe
   - public/     carte, horaires et créneaux pris, pour la page client              → lecture publique
*/
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getDatabase, ref, onValue, update, set, increment, off } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

const CFG = window.BUBBLILY_CONFIG;
const app = initializeApp(CFG.firebase);
const auth = getAuth(app);
const db = getDatabase(app);
const normMail = m => { m = String(m || '').toLowerCase().trim(); const [u, d] = m.split('@'); return (d === 'gmail.com' ? u.replace(/\./g, '') : u) + '@' + d; };
const estMaitre = m => CFG.maitres.map(normMail).includes(normMail(m));

/* chemins logiques de l'appli → chemins réels dans la base */
function chemin(p) {
  if (p === 'journalCaisse' || p.startsWith('journalCaisse/')) return 'journal' + p.slice(13);
  if (p === 'clickCollect/orders' || p.startsWith('clickCollect/orders/')) return 'cc_orders' + p.slice(19);
  return 'stockapp/' + p;
}
const propre = v => v === undefined ? null : (v && typeof v === 'object') ? JSON.parse(JSON.stringify(v)) : v;

const FB = window.FB = {
  horsLigne: false, user: null, pret: false,
  ecrire(upd) {
    const out = {};
    for (const [p, v] of Object.entries(upd)) out[chemin(p)] = v && typeof v === 'object' && '__inc' in v ? increment(v.__inc) : propre(v);
    return update(ref(db), out).catch(e => { console.error(e); toast('⚠️ Enregistrement refusé par la base (' + (e.code || e.message) + ')'); });
  },
  async connexion(mail, mdp) { return signInWithEmailAndPassword(auth, mail, mdp); },
  async deconnexion() { await signOut(auth); location.hash = ''; location.reload(); },
  async oubli(mail) { return sendPasswordResetEmail(auth, mail); },
  /* remplace toutes les données par un export (déjà nettoyé) */
  async importer(data) {
    await update(ref(db), { stockapp: data, journal: null, cc_orders: null, public: null });
  }
};

/* ---------- état local reçu de la base ---------- */
let S = null, ORD = {}, JOUR = {}, PUBV = null;
function reconstruire() {
  if (!S) return;
  D = S; migrer();
  D.clickCollect.orders = ORD;
  D.journalCaisse = JOUR;
  invalider(); if (typeof DG !== 'undefined') DG = null;
  if (!FB.pret) { FB.pret = true; ROUTE = route(); }
  rendre();
  publierCatalogue();
}
const bootMsg = t => { const b = document.getElementById('bootMsg'); if (b) b.textContent = t; };

/* ---------- page client publique (sans connexion) ---------- */
function demarrerPublic() {
  PUBLIC = true; ROUTE = 'client';
  bootMsg('Chargement de la carte…');
  onValue(ref(db, 'public'), snap => {
    const p = snap.val();
    if (!p) { document.getElementById('app').innerHTML = '<div id="boot"><div style="font-weight:800;font-size:22px">Bubblily</div><p>La commande en ligne n’est pas encore disponible.</p></div>'; return; }
    const ordersLocales = D.clickCollect?.orders || {};
    D = { recettes: p.recettes || [], combos: p.combos || [], clickCollect: { settings: p.settings || {}, orders: ordersLocales }, public: { pris: p.pris || {} }, settings: {}, ventes: {}, commandes: {}, stock: {} };
    invalider(); rendre();
  }, e => bootMsg('Impossible de charger la carte (' + e.code + ').'));
}

/* La carte publique est recalculée par l'appli de l'équipe et publiée seulement si elle a changé */
function catalogue() {
  const combos = D.combos.filter(c => c && c.canaux?.cc !== false);
  const ids = new Set(D.recettes.filter(r => r && r.canaux?.cc).map(r => r.id));
  combos.forEach(c => (c.slots || []).forEach(s => (s.options || []).forEach(id => ids.add(id))));
  const recettes = D.recettes.filter(r => r && ids.has(r.id)).map(r => ({ id: r.id, nom: r.nom || '', cat: r.cat || '', prix: Number(r.prix) || 0, canaux: { cc: !!r.canaux?.cc }, ingredientMaison: r.ingredientMaison === true }));
  const pris = {}; const a = auj();
  Object.values(ORD).forEach(o => { if (o && o.statut !== 'refusee' && o.jour >= a) { const k = o.jour + ' ' + o.heure; pris[k] = (pris[k] || 0) + 1; } });
  return { recettes, combos: combos.map(c => ({ id: c.id, nom: c.nom, prix: Number(c.prix) || 0, canaux: { cc: true }, slots: (c.slots || []).map(s => ({ label: s.label || '', options: s.options || [] })) })), settings: D.clickCollect.settings, pris };
}
let pubT = null;
function publierCatalogue() {
  if (PUBLIC || !FB.user) return;
  clearTimeout(pubT);
  pubT = setTimeout(() => {
    const c = catalogue();
    if (PUBV && JSON.stringify(c) === JSON.stringify({ recettes: PUBV.recettes || [], combos: PUBV.combos || [], settings: PUBV.settings || {}, pris: PUBV.pris || {} })) return;
    set(ref(db, 'public'), c).catch(e => console.warn('catalogue', e));
  }, 1500);
}

/* ---------- alerte nouvelle commande ---------- */
let vus = null, actx = null, sonnerie = null;
function bip() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = actx.currentTime;
    [0, 0.25, 0.5].forEach((d, i) => { const o = actx.createOscillator(), g = actx.createGain(); o.type = 'sine'; o.frequency.value = i === 2 ? 1175 : 880; g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.6, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.22); o.connect(g).connect(actx.destination); o.start(t0 + d); o.stop(t0 + d + 0.25); });
  } catch (e) { }
  try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch (e) { }
}
function alerteCommandes() {
  const nouvelles = Object.values(ORD).filter(o => o && o.statut === 'nouvelle').length;
  if (nouvelles && !sonnerie) { bip(); sonnerie = setInterval(() => { if (!Object.values(ORD).some(o => o && o.statut === 'nouvelle')) { clearInterval(sonnerie); sonnerie = null; } else bip(); }, 8000); }
}
// le navigateur n'autorise le son qu'après un premier geste : on prépare le son au premier toucher
document.addEventListener('pointerdown', () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume(); } catch (e) { } }, { once: true });

/* ---------- connexion ---------- */
function ecranConnexion(msg) {
  document.getElementById('app').innerHTML = `<div class="login"><form class="card pad" id="lf" autocomplete="on">
    <div class="row" style="gap:12px"><div class="logo"><svg class="i" viewBox="0 0 24 24" style="stroke:#fff"><circle cx="8" cy="15" r="3"/><circle cx="16" cy="15" r="3"/><circle cx="12" cy="8" r="3"/></svg></div><div><b style="font-size:22px;display:block">Bubblily</b><span class="muted">${esc(CFG.nomBase)}</span></div></div>
    <label class="f">E-mail<input class="inp" id="lmail" type="email" autocomplete="username" required></label>
    <label class="f">Mot de passe<input class="inp" id="lmdp" type="password" autocomplete="current-password" required></label>
    <div id="lmsg" class="small" style="color:var(--red);min-height:18px">${msg ? esc(msg) : ''}</div>
    <button class="big" type="submit"><span>Se connecter</span></button>
    <button class="btn" type="button" id="loubli">Mot de passe oublié</button>
    <a class="small" href="#client" style="text-align:center">Commander en ligne (page client)</a>
  </form></div>`;
  const f = document.getElementById('lf');
  f.addEventListener('submit', async e => {
    e.preventDefault(); const m = document.getElementById('lmsg'); m.textContent = 'Connexion…'; m.style.color = 'var(--ink2)';
    try { await FB.connexion(document.getElementById('lmail').value.trim(), document.getElementById('lmdp').value); }
    catch (err) { m.style.color = 'var(--red)'; m.textContent = /invalid-credential|wrong-password|user-not-found/.test(err.code) ? 'E-mail ou mot de passe incorrect.' : /too-many/.test(err.code) ? 'Trop d’essais : réessaie dans quelques minutes.' : /network/.test(err.code) ? 'Pas de connexion internet.' : 'Connexion impossible (' + err.code + ').'; }
  });
  document.getElementById('loubli').addEventListener('click', async () => {
    const mail = document.getElementById('lmail').value.trim(); const m = document.getElementById('lmsg');
    if (!mail) { m.textContent = 'Écris d’abord ton e-mail.'; return; }
    try { await FB.oubli(mail); m.style.color = 'var(--brandInk)'; m.textContent = 'Un e-mail pour choisir un nouveau mot de passe a été envoyé.'; } catch (err) { m.textContent = 'Envoi impossible (' + err.code + ').'; }
  });
}

let abo = [];
function demarrerEquipe(user) {
  FB.user = user; ROLE = estMaitre(user.email) ? 'maitre' : 'manager';
  bootMsg('Chargement des données…');
  const ecoute = (p, f, err) => { const r = ref(db, p); onValue(r, f, err); abo.push(r); };
  ecoute('stockapp', snap => {
    S = snap.val();
    if (!S) { S = null; document.getElementById('app').innerHTML = `<div class="login"><div class="card pad" style="display:flex;flex-direction:column;gap:12px"><b style="font-size:20px">La base est vide</b>${ROLE === 'maitre' ? '<div class="muted">Importe un export JSON de l’ancienne base (bubblily-gestion → stockapp) pour commencer.</div><label class="btn car" style="text-align:center">Choisir le fichier d’export<input type="file" accept=".json,application/json" id="impf" hidden></label><div id="impmsg" class="small"></div>' : '<div class="muted">Le compte Maître doit d’abord importer les données.</div>'}<button class="btn" id="lout">Se déconnecter</button></div></div>`; document.getElementById('lout').onclick = () => FB.deconnexion(); const fi = document.getElementById('impf'); if (fi) fi.onchange = () => importerFichier(fi.files[0], document.getElementById('impmsg')); return; }
    reconstruire();
  }, e => { bootMsg('Accès refusé à la base (' + e.code + ').'); });
  ecoute('cc_orders', snap => {
    ORD = snap.val() || {};
    if (vus === null) vus = new Set(Object.keys(ORD));
    else { const neuves = Object.keys(ORD).filter(k => !vus.has(k)); neuves.forEach(k => vus.add(k)); if (neuves.some(k => ORD[k]?.statut === 'nouvelle')) toast('🔔 Nouvelle commande Click & Collect'); }
    alerteCommandes();
    if (S) reconstruire();
  });
  ecoute('public', snap => { PUBV = snap.val(); });
  if (ROLE === 'maitre') ecoute('journal', snap => { JOUR = snap.val() || {}; if (S) { D.journalCaisse = JOUR; if (ROUTE === 'historique') rendre(); } });
}

/* nettoyage d'un export de la base actuelle avant import */
function nettoyer(x) {
  delete x.historique; delete x.sauvegardes;
  if (x.settings) delete x.settings.pexelsKey;
  const tab = v => Array.isArray(v) ? v.filter(Boolean) : v && typeof v === 'object' ? Object.keys(v).sort((a, b) => a - b).map(k => v[k]).filter(Boolean) : [];
  x.recettes = tab(x.recettes).map(r => ({ ...r, image: '' }));
  x.combos = tab(x.combos).map(c => ({ ...c, image: '' }));
  return x;
}
async function importerFichier(file, msgEl) {
  if (!file) return;
  const say = t => { if (msgEl) msgEl.textContent = t; else toast(t); };
  try {
    say('Lecture du fichier…');
    let x = JSON.parse(await file.text());
    if (x.stockapp && x.recettes === undefined) x = x.stockapp;
    if (!x.recettes || !x.ventes) { say('Ce fichier ne ressemble pas à un export de stockapp.'); return; }
    const avant = D; D = nettoyer(x); migrer(); const data = D; D = avant;
    say('Envoi vers la base (' + (JSON.stringify(data).length / 1e6).toFixed(1) + ' Mo)…');
    await FB.importer(data);
    say('Import terminé.'); toast('Données importées');
  } catch (e) { console.error(e); say('Import impossible : ' + (e.code || e.message)); }
}
FB.importerFichier = importerFichier;

onValue(ref(db, '.info/connected'), s => { const h = s.val() === false; if (h !== FB.horsLigne) { FB.horsLigne = h; if (FB.pret) rendre(); } });

const routeClient = () => (location.hash || '').replace('#', '') === 'client';
let premier = true;
onAuthStateChanged(auth, user => {
  if (!premier && !user) { location.reload(); return; }
  premier = false;
  if (user && !routeClient()) demarrerEquipe(user);
  else if (routeClient()) demarrerPublic();
  else ecranConnexion();
});
window.addEventListener('hashchange', () => { if (!FB.user && !PUBLIC && routeClient()) demarrerPublic(); else if (PUBLIC && !routeClient()) location.reload(); });
