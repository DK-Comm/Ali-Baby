package com.dkcomm.alibaby;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

/** Alarme sonore du prochain biberon (heure du biberon moins le temps de préparation). */
final class AlarmScheduler {
    static final String PREFS = "bottle_alarm";

    private AlarmScheduler() {}

    private static PendingIntent firePi(Context c) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(AlarmReceiver.ACTION_FIRE);
        return PendingIntent.getBroadcast(c, 4201, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void schedule(Context c, long at, String title, String body) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        p.edit().putLong("at", at).putString("title", title).putString("body", body).apply();
        AlarmService.stop(c);
        set(c, at);
    }

    static void set(Context c, long at) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent fire = firePi(c);
        PendingIntent show = PendingIntent.getActivity(c, 4202, new Intent(c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        try {
            // Réveil « horloge » : exact, passe le mode économie d'énergie, visible dans la barre d'état.
            am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, show), fire);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire);
        }
    }

    static void cancel(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(firePi(c));
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply();
        AlarmService.stop(c);
    }

    /** Après un redémarrage du téléphone : les alarmes système sont perdues, on reprogramme. */
    static void restore(Context c) {
        long at = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong("at", 0);
        if (at > System.currentTimeMillis()) set(c, at);
    }
}
