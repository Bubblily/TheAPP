/* ============ Recettes, menus, prix Glovo ============ */
'use strict';
const RC = { tab: 'produits', sel: null, q: '', fermees: new Set() };
function typeRecette(r) { return r.ingredientMaison === true ? 'maison' : estAddon(r) ? 'supplements' : 'produits'; }
const margeR = r => r.prix > 0 ? (r.prix - coutRecette(r)) / r.prix : null;
const coulMarge = m => m == null ? 'var(--ink2)' : m >= .65 ? 'var(--brandInk)' : m >= .58 ? 'var(--ink)' : m >= .5 ? 'var(--carInk)' : 'var(--red)';
function idxR(r) { return idxRec(r); }
function editerRecette(r, copie) {
  const neuf = !r || copie; const base = r ? JSON.parse(JSON.stringify(r)) : { nom: '', cat: '', prix: 0, ingredients: [], canaux: { caisse: true, cc: true, glovo: false } };
  if (copie) base.nom = 'Copie de ' + base.nom;
  const mats = Object.keys(cache().mat).sort((a, b) => a.localeCompare(b, 'fr'));
  const cats = [...new Set(D.recettes.map(x => x.cat).filter(Boolean))];
  let ings = (base.ingredients || []).map(i => ({ ...i }));
  const ligne = (i, k) => `<div class="row" data-ing="${k}" style="flex-wrap:nowrap"><input class="inp" list="mlist" data-f="name" value="${esc(i.name)}" placeholder="Matière" style="flex:2"><input class="inp" data-f="qty" inputmode="decimal" value="${i.qty ?? ''}" placeholder="Qté" style="width:84px"><input class="inp" data-f="unit" value="${esc(i.unit || '')}" placeholder="Unité" style="width:74px"><button class="btn sm dan" data-rm="${k}" aria-label="Retirer">${ic('x', 16)}</button></div>`;
  const lire = el => { ings = [...el.querySelectorAll('[data-ing]')].map(d => ({ name: d.querySelector('[data-f=name]').value.trim(), qty: parseFloat(String(d.querySelector('[data-f=qty]').value).replace(',', '.')) || 0, unit: d.querySelector('[data-f=unit]').value.trim(), cat: '' })); };
  const el = ouvrir({
    titre: neuf ? 'Nouvelle recette' : 'Modifier ' + base.nom, corps: `<div class="grid2"><label class="f">Nom<input class="inp" id="rn" value="${esc(base.nom)}"></label><label class="f">Catégorie<input class="inp" id="rc" list="clist" value="${esc(base.cat || '')}"><datalist id="clist">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label><label class="f">Prix (DH)<input class="inp" id="rp" inputmode="decimal" value="${base.prix || ''}"></label><label class="f">Prix Glovo (DH)<input class="inp" id="rg" inputmode="decimal" value="${base.prixGlovo || ''}" placeholder="facultatif"></label></div>
      <div class="row"><label class="row" style="font-weight:600"><input type="checkbox" id="cca" ${base.canaux?.caisse !== false ? 'checked' : ''} style="width:22px;height:22px"> Vendu en caisse</label><label class="row" style="font-weight:600"><input type="checkbox" id="ccc" ${base.canaux?.cc ? 'checked' : ''} style="width:22px;height:22px"> Click &amp; Collect</label><label class="row" style="font-weight:600"><input type="checkbox" id="ccg" ${base.canaux?.glovo ? 'checked' : ''} style="width:22px;height:22px"> Sur Glovo</label></div>
      <div class="row"><label class="row" style="font-weight:600"><input type="checkbox" id="rse" ${base.supplementEligible ? 'checked' : ''} style="width:22px;height:22px"> Accepte des suppléments</label><label class="row" style="font-weight:600"><input type="checkbox" id="rte" ${base.toppingEligible ? 'checked' : ''} style="width:22px;height:22px"> Accepte des toppings</label><label class="row" style="font-weight:600"><input type="checkbox" id="rim" ${base.ingredientMaison ? 'checked' : ''} style="width:22px;height:22px"> Ingrédient maison</label></div>
      <div class="grid2" id="imz" style="${base.ingredientMaison ? '' : 'display:none'}"><label class="f">Quantité produite par lot<input class="inp" id="rmq" inputmode="decimal" value="${base.mesureProduite || ''}"></label><label class="f">Unité produite<input class="inp" id="rmu" value="${esc(base.uniteProduite || '')}" placeholder="Kg, L…"></label></div>
      <h2 style="font-size:15px">Ingrédients</h2><datalist id="mlist">${mats.map(n => `<option value="${esc(n)}">`).join('')}</datalist><div id="ingz" style="display:flex;flex-direction:column;gap:8px">${ings.map(ligne).join('')}</div><button class="btn" data-addi>${ic('plus', 18)} Ajouter un ingrédient</button><div class="muted" id="rcout"></div>`,
    actions: [...(!neuf ? [{ label: 'Supprimer', cls: 'dan', fn: () => { setTimeout(async () => { if (await confirmer('Supprimer la recette ?', `« ${esc(base.nom)} » sera retirée des recettes. Les ventes passées restent enregistrées.`, 'Supprimer', 'car')) { ecrire({ recettes: D.recettes.filter(x => x && x.id !== r.id) }); RC.sel = null; toast('Recette supprimée'); } }, 10); } }] : []), { label: 'Annuler' }, {
      label: 'Enregistrer', cls: 'p', fn: el => {
        lire(el); const nom = val(el, '#rn'); if (!nom) { toast('Nom requis'); return false; }
        const ingr = ings.filter(i => i.name && i.qty > 0).map(i => { const u = cache().mat[i.name]?.unit; return { ...i, unit: i.unit || u || 'U', cat: cache().mat[i.name]?.cat || '' }; });
        const im = el.querySelector('#rim').checked;
        if (im && !(num(el, '#rmq') > 0 && val(el, '#rmu'))) { toast('Indique la quantité et l’unité produites'); return false; }
        const obj = { ...(neuf ? {} : r), id: neuf ? Date.now() : r.id, nom, cat: val(el, '#rc') || 'Sans catégorie', prix: num(el, '#rp') || 0, image: '', ingredients: ingr, supplementEligible: el.querySelector('#rse').checked, toppingEligible: el.querySelector('#rte').checked, ingredientMaison: im, mesureProduite: im ? num(el, '#rmq') : 0, uniteProduite: im ? val(el, '#rmu') : '', prixGlovo: num(el, '#rg') || null, canaux: { caisse: el.querySelector('#cca').checked, cc: el.querySelector('#ccc').checked, glovo: el.querySelector('#ccg').checked } };
        if (!obj.prixGlovo) delete obj.prixGlovo;
        if (neuf) ecrire({ ['recettes/' + D.recettes.length]: obj }); else ecrire({ ['recettes/' + idxR(r)]: obj });
        RC.sel = obj.id; toast('Recette enregistrée');
      }
    }],
    onOpen: el => {
      const maj = () => { lire(el); const c = ings.reduce((s, i) => s + i.qty * cmp(i.name), 0); const p = num(el, '#rp') || 0; el.querySelector('#rcout').textContent = `Coût matière ${dh2(c)}${p ? ' · marge ' + pct((p - c) / p) : ''}`; };
      el.querySelector('.body').addEventListener('input', maj);
      el.querySelector('#rim').addEventListener('change', e => { el.querySelector('#imz').style.display = e.target.checked ? '' : 'none'; });
      el.querySelector('.body').addEventListener('click', e => {
        if (e.target.closest('[data-addi]')) { lire(el); ings.push({ name: '', qty: '', unit: '' }); el.querySelector('#ingz').innerHTML = ings.map(ligne).join(''); }
        const rm = e.target.closest('[data-rm]'); if (rm) { lire(el); ings.splice(+rm.dataset.rm, 1); el.querySelector('#ingz').innerHTML = ings.map(ligne).join(''); maj(); }
      });
      el.querySelector('#ingz').addEventListener('change', e => { const d = e.target.closest('[data-ing]'); if (e.target.dataset.f === 'name' && d) { const u = d.querySelector('[data-f=unit]'); if (!u.value) u.value = cache().mat[e.target.value.trim()]?.unit || ''; } });
      maj();
    }
  });
}
function editerMenu(c) {
  const neuf = !c; const b = c ? JSON.parse(JSON.stringify(c)) : { nom: '', prix: 0, slots: [{ label: 'Boisson', options: [] }, { label: 'Waffle', options: [] }], canaux: { caisse: true, cc: true, glovo: false } };
  const prods = D.recettes.filter(r => !estAddon(r) && r.ingredientMaison !== true).sort((x, y) => (x.cat + x.nom).localeCompare(y.cat + y.nom, 'fr'));
  const cats = [...new Set(prods.map(r => r.cat || 'Sans catégorie'))];
  const ouverts = new Set(); b.slots.forEach((s, i) => { if (!s.options.length) ouverts.add('e' + i); });
  b.slots.forEach((s, i) => s.options.forEach(id => { const r = rec(id); if (r) ouverts.add(i + '|' + (r.cat || 'Sans catégorie')); }));
  const resume = s => s.options.length ? s.options.map(id => rec(id)?.nom).filter(Boolean).map(esc).join(', ') : '<span style="color:var(--car)">aucun produit</span>';
  const html = () => b.slots.map((s, i) => `<div class="card pad" style="display:flex;flex-direction:column;gap:8px"><div class="row"><input class="inp" data-sl="${i}" value="${esc(s.label)}" style="flex:1" aria-label="Nom de l’étape"><button class="btn sm dan" data-rms="${i}">Retirer l’étape</button></div>
    <div class="small" data-res="${i}"><b>${s.options.length} au choix :</b> ${resume(s)}</div>
    <details class="metape" data-k="e${i}" ${ouverts.has('e' + i) ? 'open' : ''}><summary><span style="flex:1">Choisir les produits</span><span class="small">${cats.length} catégories</span></summary><div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">${cats.map(cat => { const ps = prods.filter(r => (r.cat || 'Sans catégorie') === cat); const n = ps.filter(r => s.options.includes(r.id)).length; const k = i + '|' + cat;
      return `<details class="mcat" data-k="${esc(k)}" ${ouverts.has(k) ? 'open' : ''}><summary><span style="flex:1">${esc(cat)}</span><span class="chip ${n ? 'c-ok' : 'c-gray'}" data-cn="${esc(k)}">${n}/${ps.length}</span><button type="button" class="btn sm" data-tout="${i}" data-cat="${esc(cat)}">${n === ps.length ? 'Aucun' : 'Tout'}</button></summary><div class="optgrid" style="margin-top:8px">${ps.map(r => `<label class="opt ${s.options.includes(r.id) ? 'on' : ''}" style="cursor:pointer"><input type="checkbox" data-so="${i}" value="${r.id}" ${s.options.includes(r.id) ? 'checked' : ''}> <span style="font-weight:600">${esc(r.nom)}</span></label>`).join('')}</div></details>`; }).join('')}</div></details></div>`).join('');
  const majEtape = (el, i) => { const s = b.slots[i]; el.querySelector(`[data-res="${i}"]`).innerHTML = `<b>${s.options.length} au choix :</b> ${resume(s)}`; cats.forEach(cat => { const ps = prods.filter(r => (r.cat || 'Sans catégorie') === cat); const n = ps.filter(r => s.options.includes(r.id)).length; const d = el.querySelector(`details[data-k="${CSS.escape(i + '|' + cat)}"]`); if (!d) return; d.querySelector('[data-cn]').textContent = n + '/' + ps.length; d.querySelector('[data-cn]').classList.toggle('c-ok', n > 0); d.querySelector('[data-cn]').classList.toggle('c-gray', !n); d.querySelector('[data-tout]').textContent = n === ps.length ? 'Aucun' : 'Tout'; }); };
  const el = ouvrir({
    titre: neuf ? 'Nouveau menu' : 'Modifier ' + b.nom, corps: `<div class="grid2"><label class="f">Nom<input class="inp" id="mn" value="${esc(b.nom)}"></label><label class="f">Prix (DH)<input class="inp" id="mp" inputmode="decimal" value="${b.prix || ''}"></label></div><div class="row"><label class="row" style="font-weight:600"><input type="checkbox" id="mcc" ${b.canaux?.cc !== false ? 'checked' : ''} style="width:22px;height:22px"> Proposé en Click &amp; Collect</label></div><div id="slz" style="display:flex;flex-direction:column;gap:10px">${html()}</div><button class="btn" data-adds>${ic('plus', 18)} Ajouter une étape</button>`,
    actions: [...(!neuf ? [{ label: 'Supprimer', cls: 'dan', fn: () => { setTimeout(async () => { if (await confirmer('Supprimer le menu ?', esc(b.nom), 'Supprimer', 'car')) ecrire({ combos: D.combos.filter(x => x.id !== c.id) }); }, 10); } }] : []), { label: 'Annuler' }, {
      label: 'Enregistrer', cls: 'p', fn: el => {
        b.nom = val(el, '#mn'); b.prix = num(el, '#mp') || 0; b.canaux = { ...(b.canaux || {}), cc: el.querySelector('#mcc').checked, caisse: true };
        if (!b.nom || b.slots.some(s => !s.options.length)) { toast('Nom requis et au moins un produit par étape'); return false; }
        if (neuf) { b.id = Date.now(); b.cat = 'Combos'; b.image = ''; ecrire({ ['combos/' + D.combos.length]: b }); } else ecrire({ ['combos/' + idxCombo(c)]: b });
        toast('Menu enregistré');
      }
    }],
    onOpen: el => {
      const z = el.querySelector('#slz');
      z.addEventListener('input', e => { const i = e.target.dataset.sl; if (i != null) b.slots[+i].label = e.target.value; });
      z.addEventListener('change', e => { const i = e.target.dataset.so; if (i == null) return; const s = b.slots[+i]; const id = Number(e.target.value); s.options = e.target.checked ? [...s.options, id] : s.options.filter(x => x !== id); e.target.closest('.opt').classList.toggle('on', e.target.checked); majEtape(z, +i); });
      z.addEventListener('toggle', e => { const d = e.target; if (d.dataset?.k) d.open ? ouverts.add(d.dataset.k) : ouverts.delete(d.dataset.k); }, true);
      z.addEventListener('click', e => { const t = e.target.closest('[data-tout]'); if (!t) return; e.preventDefault(); const i = +t.dataset.tout, cat = t.dataset.cat; const s = b.slots[i]; const ids = prods.filter(r => (r.cat || 'Sans catégorie') === cat).map(r => r.id); const tous = ids.every(id => s.options.includes(id)); s.options = tous ? s.options.filter(x => !ids.includes(x)) : [...new Set([...s.options, ...ids])]; ouverts.add(i + '|' + cat); ouverts.add('e' + i); z.innerHTML = html(); });
      el.querySelector('.body').addEventListener('click', e => { if (e.target.closest('[data-adds]')) { ouverts.add('e' + b.slots.length); b.slots.push({ label: 'Étape ' + (b.slots.length + 1), options: [] }); z.innerHTML = html(); } const r = e.target.closest('[data-rms]'); if (r && b.slots.length > 1) { b.slots.splice(+r.dataset.rms, 1); z.innerHTML = html(); } });
    }
  });
}
function ficheRecHTML(r) {
      const c = coutRecette(r); const m = margeR(r);
      return `<div style="display:flex;flex-direction:column;gap:12px"><div class="card pad" style="display:flex;flex-direction:column;gap:12px">
        <div class="row"><div style="flex:1"><div class="small" style="font-weight:700">${esc(r.cat)}</div><h2 style="font-size:22px">${esc(r.nom)}</h2></div><button class="btn" data-a="duprec" data-v="${r.id}">Dupliquer</button><button class="btn p" data-a="editrec" data-v="${r.id}">Modifier</button></div>
        <div class="kpis"><div class="kpi"><span>Prix</span><b>${dh(r.prix, r.prix % 1 ? 2 : 0)}</b></div><div class="kpi"><span>Coût matière</span><b>${dh2(c)}</b></div><div class="kpi"><span>Marge brute</span><b style="color:${coulMarge(m)}">${m == null ? '—' : pct(m)}</b></div>${r.ingredientMaison ? `<div class="kpi"><span>Lot produit</span><b>${nfq(r.mesureProduite)} ${esc(r.uniteProduite)}</b></div>` : ''}</div>
        ${r.ingredientMaison ? '' : `<div>${[['caisse', 'Vendu en caisse', 'Visible dans la grille de la caisse'], ['cc', 'Click &amp; Collect', 'Proposé sur la page de commande en ligne'], ['glovo', 'Glovo', r.prixGlovo ? 'Prix Glovo ' + dh(r.prixGlovo) : 'Prix Glovo à définir']].map(([k, t, d]) => `<div class="row" style="border-top:1px solid var(--line2);padding:8px 0"><span style="flex:1"><b style="font-size:14px">${t}</b><span class="small" style="display:block">${d}</span></span><button class="tog ${k === 'glovo' ? 'g' : ''} ${r.canaux?.[k] ? 'on' : ''}" data-a="canal" data-v="${r.id}|${k}" aria-pressed="${!!r.canaux?.[k]}" aria-label="${t}"></button></div>`).join('')}</div>`}
        ${estAddon(r) ? '' : `<div class="small">Accepte : ${[r.supplementEligible && 'suppléments', r.toppingEligible && 'toppings'].filter(Boolean).join(', ') || 'aucune option'}</div>`}
        </div>
        <table class="t"><thead><tr><th scope="col">Ingrédient</th><th scope="col" class="r">Quantité</th><th scope="col" class="r">Coût</th></tr></thead><tbody>${(r.ingredients || []).map(i => { const k = String(i.name).trim(); const cc = i.qty * cmp(k); return { i, k, cc }; }).sort((a, b) => b.cc - a.cc).map(({ i, k, cc }) => `<tr class="click" data-a="fiche" data-v="${enc(k)}"><th scope="row" style="font-weight:600">${esc(k)}</th><td class="r">${nfq(i.qty)} ${esc(i.unit)}</td><td class="r">${dh2(cc)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">Aucun ingrédient</td></tr>'}</tbody><tfoot><tr><th scope="row">Total</th><td></td><td class="r">${dh2(c)}</td></tr></tfoot></table>
        ${r.ingredientMaison ? `<button class="btn p" data-a="prod">Enregistrer une production</button>` : ''}</div>`;
}
function ficheRecDlg(id) { const r = rec(id); if (!r) return; ouvrir({ titre: r.nom, corps: ficheRecHTML(r) }); }
PAGES.recettes = {
  titre: 'Recettes', rendre() {
    const tabs = [['produits', 'Produits'], ['supplements', 'Suppléments et toppings'], ['menus', 'Menus'], ['maison', 'Fait maison']];
    const top = entete('Recettes', `${D.recettes.length} recettes`, `<button class="btn p" data-a="${RC.tab === 'menus' ? 'newmenu' : 'newrec'}">${ic('plus', 18)} ${RC.tab === 'menus' ? 'Nouveau menu' : 'Nouvelle recette'}</button>`);
    const nav = `<nav class="pills" aria-label="Types de recettes">${tabs.map(([k, l]) => `<button class="pill ${RC.tab === k ? 'on' : ''}" data-a="rtab" data-v="${k}">${l}</button>`).join('')}<a class="pill" href="#prix-glovo" style="display:inline-flex;align-items:center;text-decoration:none;background:var(--gloSoft);color:var(--gloInk);border-color:transparent;font-weight:700">Prix Glovo</a></nav>`;
    if (RC.tab === 'menus') {
      return top + `<div class="main">${nav}<div class="tiles2">${D.combos.map(c => `<button class="card pad" style="text-align:left;display:flex;flex-direction:column;gap:6px" data-a="editmenu" data-v="${c.id}"><div class="row"><b style="font-size:16px;flex:1">${esc(c.nom)}</b><b>${dh(c.prix)}</b></div>${c.slots.map(s => `<div class="small"><b>${esc(s.label)}</b> : ${s.options.map(id => rec(id)?.nom).filter(Boolean).map(esc).join(', ')}</div>`).join('')}<div class="row">${c.canaux?.cc !== false ? '<span class="chip c-car">Click &amp; Collect</span>' : ''}</div></button>`).join('')}</div></div>`;
    }
    let l = D.recettes.filter(r => typeRecette(r) === RC.tab);
    if (!RC.init && window.innerWidth < 820) { RC.init = true; D.recettes.forEach(x => RC.fermees.add(x.cat || 'Sans catégorie')); }
    if (RC.q) l = l.filter(r => (r.nom + ' ' + r.cat).toLowerCase().includes(RC.q.toLowerCase()));
    l.sort((a, b) => (a.cat || '').localeCompare(b.cat || '', 'fr') || a.nom.localeCompare(b.nom, 'fr'));
    const r = l.find(x => x.id === RC.sel) || l[0];
    const etroit = window.innerWidth < 820;
    const fiche = etroit ? '' : r ? ficheRecHTML(r) : '<div class="card empty">Aucune recette.</div>';
    return top + `<div class="main">${nav}<div class="split"><div class="card list"><label class="row" style="padding:0 12px;border-bottom:1px solid var(--line2);min-height:50px">${ic('search', 16)}<input id="rq" type="search" data-in="rq" value="${esc(RC.q)}" placeholder="Rechercher" aria-label="Rechercher une recette" style="border:0;outline:0;background:transparent;flex:1;min-height:48px;font-size:16px"></label>
      ${groupesRec(l).map(([cat, items]) => { const ferme = RC.fermees.has(cat) && !RC.q; return `<button class="grp" data-a="rgrp" data-v="${esc(cat)}" aria-expanded="${!ferme}"><span style="flex:1">${esc(cat)}</span><span class="small">${items.length}</span><span aria-hidden="true" style="width:16px;text-align:center">${ferme ? '▸' : '▾'}</span></button>` + (ferme ? '' : items.map(x => { const m = margeR(x); return `<button class="${x === r && !etroit ? 'on' : ''}" data-a="rsel" data-v="${x.id}"><span style="flex:1"><b style="display:block;font-size:14px">${esc(x.nom)}</b><span class="small">${dh(x.prix, x.prix % 1 ? 2 : 0)}${x.canaux?.glovo ? ' · Glovo' : ''}${x.canaux?.caisse === false ? ' · masqué en caisse' : ''}</span></span><b style="font-size:13px;color:${coulMarge(m)}">${m == null ? '' : nf(m * 100) + ' %'}</b></button>`; }).join('')); }).join('') || '<div class="empty">Aucune recette.</div>'}</div>${fiche}</div></div>`;
  }
};
function groupesRec(l) { const g = new Map(); l.forEach(r => { const c = r.cat || 'Sans catégorie'; if (!g.has(c)) g.set(c, []); g.get(c).push(r); }); const ordre = reglagesCaisse().ordre || []; return [...g].sort((a, b) => { const ia = ordre.indexOf(a[0]), ib = ordre.indexOf(b[0]); return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a[0].localeCompare(b[0], 'fr'); }); }
Object.assign(ACTIONS, {
  rgrp: v => { RC.fermees.has(v) ? RC.fermees.delete(v) : RC.fermees.add(v); rendre(); },
  rtab: v => { RC.tab = v; RC.sel = null; RC.q = ''; rendre(); }, rsel: v => { RC.sel = Number(v); if (window.innerWidth < 820) ficheRecDlg(RC.sel); else rendre(); },
  editrec: v => editerRecette(rec(Number(v))), duprec: v => editerRecette(rec(Number(v)), true), newrec: () => editerRecette(null),
  editmenu: v => editerMenu(cache().combo.get(Number(v))), newmenu: () => editerMenu(null),
  canal: v => { const [id, k] = v.split('|'); const r = rec(Number(id)); if (!r) return; if (k === 'glovo' && !r.canaux?.glovo && !r.prixGlovo) toast('Pense à renseigner son prix Glovo'); ecrire({ [`recettes/${idxR(r)}/canaux/${k}`]: !r.canaux?.[k] }); if (window.innerWidth < 820 && document.getElementById('dlg').classList.contains('open') && ROUTE === 'recettes') ficheRecDlg(r.id); }
});
INPUTS.rq = v => { RC.q = v; rendre(); };

/* ---- Prix Glovo ---- */
const PG = { f: 'tous' };
PAGES['prix-glovo'] = {
  titre: 'Prix Glovo', rendre() {
    const all = D.recettes.filter(r => !estAddon(r) && r.ingredientMaison !== true && r.canaux?.caisse !== false).sort((a, b) => (b.canaux?.glovo ? 1 : 0) - (a.canaux?.glovo ? 1 : 0) || (a.cat || '').localeCompare(b.cat || '', 'fr') || a.nom.localeCompare(b.nom, 'fr'));
    const on = all.filter(r => r.canaux?.glovo && r.prixGlovo), todo = all.filter(r => r.canaux?.glovo && !r.prixGlovo), off = all.filter(r => !r.canaux?.glovo);
    const l = { tous: all, on, todo, off }[PG.f]; const com = comGlovo();
    return entete('Prix Glovo', 'Recettes › Prix et disponibilité sur Glovo', `<a class="btn" href="#recettes">Retour aux recettes</a>`) + `<div class="main">
      <div class="kpis"><div class="kpi"><span>Sur Glovo</span><b style="color:var(--gloInk)">${on.length}</b></div><div class="kpi"><span>Prix à définir</span><b style="color:var(--car)">${todo.length}</b></div><div class="kpi"><span>Pas sur Glovo</span><b>${off.length}</b></div><div class="kpi"><label for="pgc" style="font-size:13px;color:var(--ink2);font-weight:600">Commission Glovo (%)</label><input class="inp" id="pgc" data-ch="pgcom" inputmode="decimal" value="${nf(com * 100, 1)}" style="font-size:22px;font-weight:800;margin-top:4px"></div></div>
      <nav class="pills"><button class="pill ${PG.f === 'tous' ? 'on' : ''}" data-a="pgf" data-v="tous">Tous</button><button class="pill ${PG.f === 'on' ? 'on' : ''}" data-a="pgf" data-v="on">Sur Glovo</button><button class="pill ${PG.f === 'todo' ? 'on' : ''}" data-a="pgf" data-v="todo">Prix à définir</button><button class="pill ${PG.f === 'off' ? 'on' : ''}" data-a="pgf" data-v="off">Pas sur Glovo</button></nav>
      <div class="scroll"><table class="t stack"><thead><tr><th scope="col">Produit</th><th scope="col" class="r">Comptoir</th><th scope="col">Prix Glovo</th><th scope="col" class="r">Net reçu</th><th scope="col" class="r">Marge nette</th><th scope="col">Sur Glovo</th></tr></thead><tbody>
      ${l.map(r => { const pg = Number(r.prixGlovo) || 0; const net = pg * (1 - com); const mn = net - coutRecette(r); return `<tr><th scope="row" style="font-weight:700;${r.canaux?.glovo ? '' : 'color:var(--ink2)'}">${esc(r.nom)}<div class="small">${esc(r.cat)}</div></th><td class="r">${dh(r.prix, r.prix % 1 ? 2 : 0)}</td><td><input class="inp" style="width:100px;${r.canaux?.glovo && !pg ? 'border-style:dashed;border-color:var(--car)' : ''}" inputmode="decimal" data-ch="pgp" data-id="${r.id}" value="${pg || ''}" placeholder="${r.canaux?.glovo ? 'À définir' : '—'}" aria-label="Prix Glovo ${esc(r.nom)}"></td><td class="r">${pg ? dh2(net) : ''}</td><td class="r" style="color:${pg ? (mn / pg < .3 ? 'var(--red)' : 'inherit') : ''}">${pg ? dh2(mn) : ''}</td><td><button class="tog g ${r.canaux?.glovo ? 'on' : ''}" data-a="canal" data-v="${r.id}|glovo" aria-pressed="${!!r.canaux?.glovo}" aria-label="Disponible sur Glovo : ${esc(r.nom)}"></button></td></tr>`; }).join('') || '<tr><td colspan="6" class="empty">Aucun produit.</td></tr>'}
      </tbody></table></div><div class="muted">Net reçu = prix Glovo − commission. Marge nette = net reçu − coût matière. Un produit « Pas sur Glovo » n’apparaît pas en mode Glovo à la caisse. Les prix déjà connus viennent de tes ventes Glovo passées.</div></div>`;
  }
};
Object.assign(ACTIONS, { pgf: v => { PG.f = v; rendre(); } });
INPUTS.pgp = (v, t) => { const r = rec(Number(t.dataset.id)); const p = parseFloat(String(v).replace(',', '.')); const u = { [`recettes/${idxR(r)}/prixGlovo`]: p > 0 ? p : null }; if (p > 0 && !r.canaux?.glovo) u[`recettes/${idxR(r)}/canaux/glovo`] = true; ecrire(u); };
INPUTS.pgcom = v => { const p = parseFloat(String(v).replace(',', '.')); if (p >= 0 && p < 100) { ecrire({ 'settings/glovoCommission': p }); toast('Commission Glovo : ' + nf(p, 1) + ' %'); } };
