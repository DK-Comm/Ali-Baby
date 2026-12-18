package com.dkcomm.alibaby;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** Alarme sonore du prochain biberon (heure du biberon moins le temps de préparation). */
final class AlarmScheduler {
    static final String PREFS = "bottle_alarm";
    private static final int RC_FIRE = 4201;
    private static final int RC_TEST = 4205;
    private static final int RC_SNOOZE = 4209;
    private static final int RC_BACKUP = 4211;
    /** Relance si l'alarme n'a pas été arrêtée à la main (service bloqué, personne réveillée, etc.). */
    static final long BACKUP_MS = 6 * 60 * 1000;

    private AlarmScheduler() {}

    private static PendingIntent firePi(Context c, int rc, String title, String body) {
        return firePi(c, rc, title, body, 0);
    }

    private static PendingIntent firePi(Context c, int rc, String title, String body, long alarmFor) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(AlarmReceiver.ACTION_FIRE);
        if (alarmFor > 0) i.putExtra("for", alarmFor);
        if (rc == RC_BACKUP) i.putExtra("backup", true);
        if (title != null) i.putExtra("title", title);
        if (body != null) i.putExtra("body", body);
        return PendingIntent.getBroadcast(c, rc, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void schedule(Context c, long at, String title, String body) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        p.edit().putLong("at", at).putString("title", title).putString("body", body).apply();
        // Ne pas couper une alarme en train de sonner : l'appli reprogramme à chaque ouverture,
        // y compris quand c'est l'alarme elle-même qui l'ouvre en plein écran.
        boolean ok = set(c, at, firePi(c, RC_FIRE, title, body, at));
        set(c, at + BACKUP_MS, firePi(c, RC_BACKUP, title, body, at));
        AlarmLog.add(c, "Programmée pour " + hm(at) + ", relance " + hm(at + BACKUP_MS) + " si non arrêtée" + (ok ? "" : " (mode dégradé : alarmes exactes refusées)"));
    }

    static String hm(long at) {
        return new java.text.SimpleDateFormat("EEE HH:mm", java.util.Locale.FRENCH).format(new java.util.Date(at));
    }

    /** Alarme d'essai, indépendante de la vraie alarme du biberon. `real` : même chemin que la vraie (vérification GitHub comprise). */
    static void test(Context c, long at, boolean real) {
        set(c, at, firePi(c, RC_TEST, real ? "Simulation de l'alarme du biberon" : "Test de l'alarme", "Si tu entends ceci, l'alarme du biberon fonctionne."));
        AlarmLog.add(c, "Test programmé pour " + hm(at));
    }

    private static boolean set(Context c, long at, PendingIntent fire) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return false;
        PendingIntent show = PendingIntent.getActivity(c, 4202, new Intent(c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        try {
            // Réveil « horloge » : exact, passe le mode économie d'énergie, visible dans la barre d'état.
            am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, show), fire);
            return true;
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire);
            return false;
        }
    }

    /** « Encore 5 min » sur l'écran d'alarme. */
    static void snooze(Context c, String title, String body) {
        long at = System.currentTimeMillis() + 5 * 60 * 1000;
        set(c, at, firePi(c, RC_SNOOZE, title, body));
        AlarmLog.add(c, "Rappel d'alarme programmé pour " + hm(at));
    }

    /** L'alarme `alarmFor` a été arrêtée par quelqu'un : pas de relance. */
    static void ack(Context c, long alarmFor) {
        if (alarmFor > 0) c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong("ack", alarmFor).apply();
    }

    static boolean acked(Context c, long alarmFor) {
        return alarmFor > 0 && c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong("ack", 0) == alarmFor;
    }

    static long next(Context c) {
        long at = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong("at", 0);
        return at > System.currentTimeMillis() ? at : 0;
    }

    static void cancel(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) {
            am.cancel(firePi(c, RC_FIRE, null, null));
            am.cancel(firePi(c, RC_BACKUP, null, null));
            am.cancel(firePi(c, RC_SNOOZE, null, null));
        }
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (p.getLong("at", 0) > System.currentTimeMillis()) AlarmLog.add(c, "Annulée (prévue " + hm(p.getLong("at", 0)) + ")");
        long ack = p.getLong("ack", 0);
        p.edit().clear().putLong("ack", ack).apply();
        // La sonnerie en cours n'est arrêtée que par l'utilisateur ou par un nouveau biberon (côté appli).
    }

    /** Après un redémarrage ou une mise à jour : les alarmes système sont perdues, on reprogramme. */
    static void restore(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long at = p.getLong("at", 0);
        if (at > System.currentTimeMillis()) {
            set(c, at, firePi(c, RC_FIRE, p.getString("title", null), p.getString("body", null), at));
            set(c, at + BACKUP_MS, firePi(c, RC_BACKUP, p.getString("title", null), p.getString("body", null), at));
            AlarmLog.add(c, "Reprogrammée après redémarrage / mise à jour : " + hm(at));
        }
    }
}
