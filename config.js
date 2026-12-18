/* Bubblily — configuration de la base Firebase utilisée par l'appli.
   Pour brancher l'appli sur une autre base, il suffit de changer ce fichier. */
window.BUBBLILY_CONFIG = {
  nomBase: 'Bubblily V2',
  firebase: {
    apiKey: 'AIzaSyB9RmJ2E_DmKQT10S1ccvPTVYY9I8S0AYE',
    authDomain: 'bubblily-v2.firebaseapp.com',
    databaseURL: 'https://bubblily-v2-default-rtdb.firebaseio.com',
    projectId: 'bubblily-v2',
    storageBucket: 'bubblily-v2.firebasestorage.app',
    messagingSenderId: '339270047833',
    appId: '1:339270047833:web:b32d7745d27b7c4469f948'
  },
  // compte Maître principal (adresse exacte, e-mail vérifié). Les autres comptes sont acceptés par le Maître dans Plus → Équipe
  maitres: ['abehrouz.nasreddine@gmail.com', 'abehrouznasreddine@gmail.com']
};
