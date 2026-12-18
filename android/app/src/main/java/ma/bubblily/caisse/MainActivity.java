package ma.bubblily.caisse;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Écran principal : l'appli Bubblily (version web) dans une fenêtre plein écran. */
public class MainActivity extends Activity {

    static final String ADRESSE = "https://bubblily.github.io/TheAPP/";
    static volatile boolean visible = false;

    private WebView web;
    private ValueCallback<Uri[]> fichierCallback;
    private static final int CHOIX_FICHIER = 41;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        // repère utilisé par l'appli web pour ne pas doubler la sonnerie
        s.setUserAgentString(s.getUserAgentString() + " BubblilyApp/2");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String h = u.getHost() == null ? "" : u.getHost();
                if (h.endsWith("bubblily.github.io") || h.endsWith("firebaseapp.com") || h.endsWith("googleapis.com")) return false;
                // liens externes (WhatsApp, téléphone, Google Maps…) : ouverts dans l'appli concernée
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            // bouton « Choisir le fichier d'export » de la page Données
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fichierCallback != null) fichierCallback.onReceiveValue(null);
                fichierCallback = callback;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try { startActivityForResult(Intent.createChooser(i, "Choisir le fichier"), CHOIX_FICHIER); }
                catch (Exception e) { fichierCallback = null; return false; }
                return true;
            }
        });
        setContentView(web);

        String cible = ADRESSE + ancre(getIntent());
        if (savedInstanceState != null) web.restoreState(savedInstanceState);
        else web.loadUrl(cible);

        demanderAutorisations();
        CommandeService.demarrer(this);
    }

    private String ancre(Intent i) {
        return i != null && i.getBooleanExtra("commandes", false) ? "#commandes" : "";
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent.getBooleanExtra("commandes", false)) {
            CommandeService.arreterSonnerie(this);
            web.evaluateJavascript("location.hash='commandes'", null);
        }
    }

    private void demanderAutorisations() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7);
        }
        // sans cette exemption, Android coupe la connexion quand l'écran est éteint
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        SharedPreferences p = getSharedPreferences("bubblily", MODE_PRIVATE);
        if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName()) && !p.getBoolean("batterieDemandee", false)) {
            p.edit().putBoolean("batterieDemandee", true).apply();
            try {
                Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                i.setData(Uri.parse("package:" + getPackageName()));
                startActivity(i);
            } catch (Exception ignored) { }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == CHOIX_FICHIER && fichierCallback != null) {
            Uri[] r = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) r = new Uri[]{data.getData()};
            fichierCallback.onReceiveValue(r);
            fichierCallback = null;
        }
    }

    @Override
    protected void onResume() { super.onResume(); visible = true; web.onResume(); }

    @Override
    protected void onPause() { visible = false; web.onPause(); super.onPause(); }

    @Override
    protected void onSaveInstanceState(Bundle outState) { super.onSaveInstanceState(outState); web.saveState(outState); }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else moveTaskToBack(true);   // l'appli reste active en arrière-plan pour écouter les commandes
    }

    @Override
    protected void onDestroy() {
        if (web != null) { web.setVisibility(View.GONE); web.destroy(); }
        super.onDestroy();
    }
}
