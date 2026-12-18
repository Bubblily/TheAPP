/* ============ Bubblily — liaison avec Firebase (connexion, temps réel, écritures) ============
   Organisation de la base :
   - stockapp/   toutes les données de gestion (même forme que la base actuelle)  → comptes connectés
   - journal/    journal des corrections de caisse                                  → lecture Maître, ajout par tous
   - cc_orders/  commandes Click & Collect                                          → création publique, suivi par l'équipe
   - public/     carte, horaires et créneaux pris, pour la page client              → lecture publique
*/
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail, sendEmailVerification } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getDatabase, ref, onValue, update, set, get, increment, off } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js';

const CFG = window.BUBBLILY_CONFIG;
const app = initializeApp(CFG.firebase);
const auth = getAuth(app);
const db = getDatabase(app);
// compte Maître principal : l'adresse exacte de config.js, e-mail vérifié (même règle que dans la base)
const estMaitrePrincipal = m => CFG.maitres.map(x => x.toLowerCase()).includes(String(m || '').toLowerCase());
/* nœuds de stockapp que le Manager n'a pas le droit de lire (finances) */
const NOEUDS_MAITRE = ['chargesFixes', 'chargesVariables', 'chargesExceptionnelles'];
const NOEUDS_MANAGER = ['bonsConfig', 'clickCollect', 'combos', 'commandes', 'dateLancement', 'fermetures', 'fournisseursInfo', 'inventaires', 'pertTheorique', 'prixMatieres', 'productionsIM', 'recettes', 'settings', 'seuilsCommande', 'stock', 'stockDates', 'stockExclus', 'stockInitDate', 'stockPrev', 'stockPrevDate', 'tpeCommission', 'ventes'];

/* chemins logiques de l'appli → chemins réels dans la base */
function chemin(p) {
  if (p === 'journalCaisse' || p.startsWith('journalCaisse/')) return 'journal' + p.slice(13);
  if (p === 'clickCollect/orders' || p.startsWith('clickCollect/orders/')) return 'cc_orders' + p.slice(19);
  if (p === 'ccSignal' || p.startsWith('ccSignal/')) return 'cc_signal' + p.slice(8);
  if (p.startsWith('equipe/') || p.startsWith('demandes/') || p === 'bloques' || p.startsWith('bloques/')) return p;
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
  /* écriture qui renvoie l'erreur (page client : on doit savoir si la commande est acceptée) */
  envoyer(upd) { const out = {}; for (const [p, v] of Object.entries(upd)) out[chemin(p)] = propre(v); return update(ref(db), out); },
  async connexion(mail, mdp) { return signInWithEmailAndPassword(auth, mail, mdp); },
  async deconnexion() { await signOut(auth); location.hash = ''; location.reload(); },
  async oubli(mail) { return sendPasswordResetEmail(auth, mail); },
  /* remplace toutes les données par un export (déjà nettoyé) */
  async importer(data) {
    await update(ref(db), { stockapp: data, journal: null, cc_orders: null, public: null });
  }
};

/* ---------- état local reçu de la base ---------- */
let S = null, ORD = {}, JOUR = {}, PUBV = null, BLQ = {};
function reconstruire() {
  if (!S) return;
  D = S; migrer();
  D.clickCollect.orders = ORD;
  D.journalCaisse = JOUR;
  D.bloques = BLQ;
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

/* ---------- signal lu par l'appli Android (sonnerie même en veille) ---------- */
let pendingEnvoye = null;
function majSignal() {
  const n = Object.values(ORD).filter(o => o && o.statut === 'nouvelle').length;
  if (n === pendingEnvoye) return; pendingEnvoye = n;
  update(ref(db), { 'cc_signal/pending': n }).catch(e => console.warn('signal', e));
}
/* ---------- alerte nouvelle commande ---------- */
let vus = null, actx = null, sonnerie = null;
const APPLI_NATIVE = /BubblilyApp/.test(navigator.userAgent);
function bip() {
  if (APPLI_NATIVE) return;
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
const ecran = html => { document.getElementById('app').innerHTML = `<div class="login"><div class="card pad" style="display:flex;flex-direction:column;gap:12px">${html}<button class="btn" id="lout">Se déconnecter</button></div></div>`; document.getElementById('lout').onclick = () => FB.deconnexion(); };

async function demarrerEquipe(user) {
  FB.user = user;
  // 1. Maître principal : son e-mail doit être vérifié (protège contre un faux compte à la même adresse)
  if (estMaitrePrincipal(user.email) && !user.emailVerified) {
    ecran(`<b style="font-size:20px">Vérifie ton adresse e-mail</b><div class="muted">Par sécurité, le compte Maître doit confirmer son adresse <b>${esc(user.email)}</b>. Envoie-toi le lien, ouvre-le depuis ta boîte mail, puis touche « C’est fait ».</div><div id="vmsg" class="small"></div><button class="big" id="venv"><span>M’envoyer le lien</span></button><button class="btn p" id="vok">C’est fait</button>`);
    document.getElementById('venv').onclick = async () => { try { await sendEmailVerification(user); document.getElementById('vmsg').textContent = 'E-mail envoyé à ' + user.email + ' (regarde aussi les spams).'; } catch (e) { document.getElementById('vmsg').textContent = 'Envoi impossible (' + e.code + ').'; } };
    document.getElementById('vok').onclick = async () => { await user.reload(); if (auth.currentUser.emailVerified) { await auth.currentUser.getIdToken(true); location.reload(); } else document.getElementById('vmsg').textContent = 'L’adresse n’est pas encore vérifiée : ouvre le lien reçu par e-mail.'; };
    return;
  }
  // 2. Rôle : Maître principal, ou rôle donné par le Maître dans « equipe »
  let role = null;
  if (estMaitrePrincipal(user.email)) role = 'maitre';
  else { try { const r = await get(ref(db, 'equipe/' + user.uid + '/role')); role = r.val(); } catch (e) { role = null; } }
  if (role !== 'maitre' && role !== 'manager') {
    // compte inconnu : il demande l'accès au Maître et n'accède à rien en attendant
    try { await set(ref(db, 'demandes/' + user.uid), { email: user.email || '', date: new Date().toISOString() }); } catch (e) { }
    ecran(`<b style="font-size:20px">Accès en attente</b><div class="muted">Le compte <b>${esc(user.email || '')}</b> n’a pas encore accès à Bubblily. Le Maître doit l’accepter dans <b>Plus → Équipe</b>. Cette page s’ouvrira toute seule dès que c’est fait.</div>`);
    const essai = async () => { try { const r = await get(ref(db, 'equipe/' + user.uid + '/role')); if (r.val()) location.reload(); } catch (e) { } setTimeout(essai, 15000); };
    setTimeout(essai, 15000);
    return;
  }
  ROLE = role;
  if (role === 'maitre') update(ref(db), { ['equipe/' + user.uid]: { role: 'maitre', email: user.email || '' } }).catch(() => { });
  bootMsg('Chargement des données…');
  const ecoute = (p, f, err) => { const r = ref(db, p); onValue(r, f, err); abo.push(r); };
  const vide = () => ecran(`<b style="font-size:20px">La base est vide</b>${ROLE === 'maitre' ? '<div class="muted">Importe un export JSON de l’ancienne base (bubblily-gestion → stockapp) pour commencer.</div><label class="btn car" style="text-align:center">Choisir le fichier d’export<input type="file" accept=".json,application/json" id="impf" hidden></label><div id="impmsg" class="small"></div>' : '<div class="muted">Le compte Maître doit d’abord importer les données.</div>'}`);
  if (ROLE === 'maitre') {
    ecoute('stockapp', snap => {
      S = snap.val();
      if (!S) { S = null; vide(); const fi = document.getElementById('impf'); if (fi) fi.onchange = () => importerFichier(fi.files[0], document.getElementById('impmsg')); return; }
      reconstruire();
    }, e => bootMsg('Accès refusé à la base (' + e.code + ').'));
    ecoute('journal', snap => { JOUR = snap.val() || {}; if (S) { D.journalCaisse = JOUR; if (ROUTE === 'historique') rendre(); } });
    ecoute('equipe', snap => { FB.equipe = snap.val() || {}; if (S && ROUTE === 'equipe') rendre(); });
    ecoute('demandes', snap => { FB.demandes = snap.val() || {}; if (S) rendre(); });
  } else {
    // Manager : chaque partie de stockapp est lue séparément, sans les finances
    const part = {}; let recus = 0;
    NOEUDS_MANAGER.forEach(n => ecoute('stockapp/' + n, snap => {
      if (!(n in part)) recus++;
      part[n] = snap.val();
      if (recus < NOEUDS_MANAGER.length) return;
      S = {}; for (const k of NOEUDS_MANAGER) if (part[k] !== null && part[k] !== undefined) S[k] = part[k];
      if (!S.recettes) { S = null; vide(); return; }
      reconstruire();
    }, e => bootMsg('Accès refusé (' + e.code + ').')));
  }
  ecoute('cc_orders', snap => {
    ORD = snap.val() || {};
    if (vus === null) vus = new Set(Object.keys(ORD));
    else { const neuves = Object.keys(ORD).filter(k => !vus.has(k)); neuves.forEach(k => vus.add(k)); if (neuves.some(k => ORD[k]?.statut === 'nouvelle')) toast('🔔 Nouvelle commande Click & Collect'); }
    alerteCommandes();
    majSignal();
    if (S) reconstruire();
  });
  ecoute('public', snap => { PUBV = snap.val(); });
  ecoute('bloques', snap => { BLQ = snap.val() || {}; if (S) reconstruire(); });
}

/* gestion de l'équipe par le Maître */
FB.equipe = {}; FB.demandes = {};
FB.accepter = (uid, role) => update(ref(db), { ['equipe/' + uid]: { role, email: FB.demandes[uid]?.email || FB.equipe[uid]?.email || '' }, ['demandes/' + uid]: null });
FB.changerRole = (uid, role) => update(ref(db), { ['equipe/' + uid + '/role']: role });
FB.retirer = uid => update(ref(db), { ['equipe/' + uid]: null, ['demandes/' + uid]: null });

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
