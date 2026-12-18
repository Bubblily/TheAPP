package ma.bubblily.caisse;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Relance l'écoute des commandes après un redémarrage de l'appareil ou une mise à jour de l'appli. */
public class DemarrageReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        CommandeService.demarrer(context);
    }
}
