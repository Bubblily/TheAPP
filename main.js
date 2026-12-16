/* ============ Démarrage ============ */
'use strict';
{
  const ecrireBase = ecrire;
  // après chaque écriture, le diagnostic doit être recalculé
  ecrire = function (u) { DG = null; ecrireBase(u); };
  // le démarrage (connexion puis chargement en temps réel) est fait par js/fb.js
  // les délais des commandes Click & Collect avancent avec le temps
  setInterval(() => { if (!document.getElementById('dlg').classList.contains('open') && ['commandes'].includes(ROUTE)) rendre(); }, 30000);
}
{ let rt; let w = window.innerWidth; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (Math.abs(window.innerWidth - w) > 40) { w = window.innerWidth; if (!document.getElementById('dlg').classList.contains('open')) rendre(); } }, 200); }); }
