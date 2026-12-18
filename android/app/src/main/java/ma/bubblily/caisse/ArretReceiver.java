package ma.bubblily.caisse;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Bouton « Arrêter la sonnerie » de la notification. */
public class ArretReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        CommandeService.arreterSonnerie(context);
    }
}
