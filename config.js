/* Bubblily — configuration de la base Firebase utilisée par l'appli.
   Pour brancher l'appli sur une autre base, il suffit de changer ce fichier. */
window.BUBBLILY_CONFIG = {
  nomBase: 'Base de test',
  firebase: {
    apiKey: 'AIzaSyAvgM9gfyW4mlrK11RiaU8zMTa1ooRubjQ',
    authDomain: 'bubblily-test.firebaseapp.com',
    databaseURL: 'https://bubblily-test-default-rtdb.firebaseio.com',
    projectId: 'bubblily-test',
    storageBucket: 'bubblily-test.firebasestorage.app',
    messagingSenderId: '110271333672',
    appId: '1:110271333672:web:01a5991583b66dd855fc1d'
  },
  // comptes Maître (accès complet) ; tout autre compte connecté est Manager
  maitres: ['abehrouz.nasreddine@gmail.com']
};
