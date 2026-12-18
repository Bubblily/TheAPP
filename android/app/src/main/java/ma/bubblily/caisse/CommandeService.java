package ma.bubblily.caisse;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Service toujours actif (même écran éteint) qui écoute la base Firebase en direct.
 * Il lit seulement le nœud public « cc_signal » : { last: { k, t }, pending: n }.
 * - un nouveau « last » (commande d'un client)  → sonnerie d'alarme en boucle ;
 * - « pending » qui retombe à 0 (commande acceptée dans l'appli) → la sonnerie s'arrête.
 */
public class CommandeService extends Service {

    static final String URL_SIGNAL = "https://bubblily-v2-default-rtdb.firebaseio.com/cc_signal.json";
    private static final String TAG = "BubblilyService";
    private static final String CANAL_ECOUTE = "ecoute";
    private static final String CANAL_COMMANDE = "commandes2";
    private static final int NOTIF_ECOUTE = 1, NOTIF_COMMANDE = 2;
    private static final long DUREE_MAX_SONNERIE = 5 * 60 * 1000L;   // s'arrête seule après 5 minutes

    private static CommandeService instance;
    private final Handler main = new Handler(Looper.getMainLooper());
    private volatile boolean actif = false;
    private Thread fil;
    private HttpURLConnection connexion;
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private MediaPlayer lecteur;
    private boolean sonne = false;

    private JSONObject etat = new JSONObject();
    private boolean premierEtat = true;
    private long dernierVu = 0;
    private int pending = 0;

    /* ---------- démarrage ---------- */
    static void demarrer(Context c) {
        Intent i = new Intent(c, CommandeService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception e) { Log.w(TAG, "démarrage impossible", e); }
    }

    static void arreterSonnerie(Context c) {
        if (instance != null) instance.main.post(instance::stopSonnerie);
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        creerCanaux();
        Notification n = notifEcoute("Connexion…");
        if (Build.VERSION.SDK_INT >= 34) startForeground(NOTIF_ECOUTE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(NOTIF_ECOUTE, n);

        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "bubblily:ecoute");
        wakeLock.setReferenceCounted(false);
        wakeLock.acquire();
        WifiManager wm = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        if (wm != null) {
            wifiLock = wm.createWifiLock(Build.VERSION.SDK_INT >= 29 ? WifiManager.WIFI_MODE_FULL_HIGH_PERF : WifiManager.WIFI_MODE_FULL, "bubblily:wifi");
            wifiLock.setReferenceCounted(false);
            wifiLock.acquire();
        }
        actif = true;
        fil = new Thread(this::boucle, "bubblily-ecoute");
        fil.start();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "arret".equals(intent.getAction())) stopSonnerie();
        return START_STICKY;   // Android relance le service s'il est tué
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onDestroy() {
        actif = false;
        try { if (connexion != null) connexion.disconnect(); } catch (Exception ignored) { }
        if (fil != null) fil.interrupt();
        stopSonnerie();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
        instance = null;
        super.onDestroy();
    }

    /* ---------- écoute en direct (flux Firebase REST) ---------- */
    private void boucle() {
        long attente = 2000;
        while (actif) {
            try {
                URL url = new URL(URL_SIGNAL);
                connexion = (HttpURLConnection) url.openConnection();
                connexion.setRequestProperty("Accept", "text/event-stream");
                connexion.setConnectTimeout(15000);
                connexion.setReadTimeout(90000);   // Firebase envoie un « keep-alive » toutes les 30 s environ
                connexion.setInstanceFollowRedirects(true);
                int code = connexion.getResponseCode();
                if (code != 200) throw new Exception("HTTP " + code);
                majEcoute("À l’écoute des commandes");
                attente = 2000;
                BufferedReader r = new BufferedReader(new InputStreamReader(connexion.getInputStream(), StandardCharsets.UTF_8));
                String ligne, evenement = null;
                while (actif && (ligne = r.readLine()) != null) {
                    if (ligne.startsWith("event:")) evenement = ligne.substring(6).trim();
                    else if (ligne.startsWith("data:")) {
                        String data = ligne.substring(5).trim();
                        if ("put".equals(evenement) || "patch".equals(evenement)) recevoir(evenement, data);
                        else if ("cancel".equals(evenement) || "auth_revoked".equals(evenement)) throw new Exception("flux fermé : " + evenement);
                    }
                }
                throw new Exception("flux terminé");
            } catch (Exception e) {
                if (!actif) break;
                Log.w(TAG, "connexion perdue : " + e.getMessage());
                majEcoute("Reconnexion…");
                try { Thread.sleep(attente); } catch (InterruptedException ie) { break; }
                attente = Math.min(attente * 2, 30000);
            } finally {
                try { if (connexion != null) connexion.disconnect(); } catch (Exception ignored) { }
            }
        }
    }

    private synchronized void recevoir(String evenement, String data) {
        try {
            JSONObject msg = new JSONObject(data);
            String chemin = msg.optString("path", "/");
            Object valeur = msg.opt("data");
            if (valeur == JSONObject.NULL) valeur = null;
            if ("put".equals(evenement)) poser(chemin, valeur);
            else if (valeur instanceof JSONObject) {
                JSONObject p = (JSONObject) valeur;
                java.util.Iterator<String> it = p.keys();
                while (it.hasNext()) { String k = it.next(); poser(joindre(chemin, k), p.opt(k)); }
            }
            JSONObject last = etat.optJSONObject("last");
            long t = last == null ? 0 : last.optLong("t", 0);
            int ancienPending = pending;
            pending = etat.optInt("pending", 0);
            if (premierEtat) { premierEtat = false; dernierVu = Math.max(dernierVu, t); return; }
            if (t > dernierVu) {
                dernierVu = t;
                main.post(this::sonner);
            } else if (pending == 0 && ancienPending > 0) {
                main.post(this::stopSonnerie);
            }
        } catch (Exception e) { Log.w(TAG, "message illisible", e); }
    }

    private static String joindre(String base, String k) { return base.endsWith("/") ? base + k : base + "/" + k; }

    /** Applique une valeur à un chemin du type « / », « /last », « /last/t ». */
    private void poser(String chemin, Object valeur) throws Exception {
        String[] parts = chemin.replaceAll("^/+|/+$", "").split("/");
        if (chemin.replaceAll("/", "").isEmpty()) {
            etat = valeur instanceof JSONObject ? (JSONObject) valeur : new JSONObject();
            return;
        }
        JSONObject o = etat;
        for (int i = 0; i < parts.length - 1; i++) {
            JSONObject suivant = o.optJSONObject(parts[i]);
            if (suivant == null) { suivant = new JSONObject(); o.put(parts[i], suivant); }
            o = suivant;
        }
        String k = parts[parts.length - 1];
        if (valeur == null) o.remove(k); else o.put(k, valeur);
    }

    /* ---------- sonnerie ---------- */
    private void sonner() {
        afficherNotifCommande();
        if (sonne) return;
        sonne = true;
        try {
            Uri son = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (son == null) son = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            lecteur = new MediaPlayer();
            lecteur.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)            // volume « alarme » : sonne même en mode silencieux
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            lecteur.setDataSource(this, son);
            lecteur.setLooping(true);
            lecteur.prepare();
            lecteur.start();
        } catch (Exception e) { Log.w(TAG, "son impossible", e); }
        try {
            Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (v != null) {
                long[] motif = {0, 600, 400, 600, 400};
                if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(motif, 0)); else v.vibrate(motif, 0);
            }
        } catch (Exception ignored) { }
        main.postDelayed(this::stopSonnerie, DUREE_MAX_SONNERIE);
    }

    private void stopSonnerie() {
        main.removeCallbacksAndMessages(null);
        sonne = false;
        try { if (lecteur != null) { lecteur.stop(); lecteur.release(); } } catch (Exception ignored) { }
        lecteur = null;
        try { Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE); if (v != null) v.cancel(); } catch (Exception ignored) { }
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null && pending == 0) nm.cancel(NOTIF_COMMANDE);
    }

    /* ---------- notifications ---------- */
    private void creerCanaux() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        NotificationChannel e = new NotificationChannel(CANAL_ECOUTE, "Écoute des commandes", NotificationManager.IMPORTANCE_MIN);
        e.setDescription("Indique que Bubblily reste à l’écoute des commandes en ligne");
        e.setShowBadge(false);
        nm.createNotificationChannel(e);
        NotificationChannel c = new NotificationChannel(CANAL_COMMANDE, "Nouvelles commandes", NotificationManager.IMPORTANCE_HIGH);
        c.setDescription("Alerte à chaque nouvelle commande Click & Collect");
        c.setSound(null, null);   // le son est joué par l'appli (alarme en boucle)
        c.enableVibration(false);
        c.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(c);
    }

    private PendingIntent ouvrirCommandes() {
        Intent i = new Intent(this, MainActivity.class);
        i.putExtra("commandes", true);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this, 3, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification.Builder base(String canal) {
        return Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, canal) : new Notification.Builder(this);
    }

    private Notification notifEcoute(String texte) {
        Intent i = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(this, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return base(CANAL_ECOUTE).setSmallIcon(R.drawable.ic_notif).setContentTitle("Bubblily").setContentText(texte)
                .setOngoing(true).setContentIntent(pi).build();
    }

    private void majEcoute(String texte) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIF_ECOUTE, notifEcoute(texte));
    }

    private void afficherNotifCommande() {
        Intent a = new Intent(this, ArretReceiver.class);
        PendingIntent arret = PendingIntent.getBroadcast(this, 2, a, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = base(CANAL_COMMANDE).setSmallIcon(R.drawable.ic_notif)
                .setContentTitle("🔔 Nouvelle commande Click & Collect")
                .setContentText("Touchez pour l’ouvrir et l’accepter")
                .setCategory(Notification.CATEGORY_ALARM)
                .setPriority(Notification.PRIORITY_MAX)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setContentIntent(ouvrirCommandes())
                .setFullScreenIntent(ouvrirCommandes(), true)
                .addAction(new Notification.Action.Builder(null, "Arrêter la sonnerie", arret).build());
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.notify(NOTIF_COMMANDE, b.build());
    }
}
