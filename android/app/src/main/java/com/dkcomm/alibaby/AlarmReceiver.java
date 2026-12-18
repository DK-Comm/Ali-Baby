package com.dkcomm.alibaby;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.content.ContextCompat;

public class AlarmReceiver extends BroadcastReceiver {
    static final String ACTION_FIRE = "com.dkcomm.alibaby.ALARM_FIRE";

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_FIRE.equals(action)) {
            final String title = intent.getStringExtra("title");
            final String body = intent.getStringExtra("body");
            final long alarmFor = intent.getLongExtra("for", 0);
            if (intent.getBooleanExtra("backup", false)) {
                if (AlarmScheduler.acked(context, alarmFor) || AlarmService.ringing) return;
                AlarmLog.add(context, "Relance : l'alarme de " + AlarmScheduler.hm(alarmFor) + " n'a pas été arrêtée");
            } else AlarmLog.add(context, "Déclenchée par Android");
            AlarmService.current = alarmFor;
            // On sonne TOUT DE SUITE : Android n'autorise le lancement de la sonnerie que quelques secondes après
            // le déclenchement. La vérification « biberon déjà donné ailleurs » vient ensuite et coupe la sonnerie si besoin.
            ring(context, title, body);
            boolean test = title != null && title.startsWith("Test");
            if (test || RemoteCheck.ctx(context).optString("token").isEmpty()) return;
            final PendingResult pr = goAsync();
            new Thread(() -> {
                try {
                    if (RemoteCheck.check(context, "Pendant la sonnerie")) {
                        AlarmScheduler.ack(context, alarmFor);
                        AlarmService.stop(context);
                        AlarmLog.add(context, "Sonnerie coupée : biberon déjà donné sur l'autre téléphone");
                    }
                } catch (Exception ignored) {
                } finally {
                    pr.finish();
                }
            }).start();
        } else if (RemoteCheck.ACTION_CHECK.equals(action)) {
            final PendingResult pr = goAsync();
            new Thread(() -> {
                try {
                    RemoteCheck.check(context, "Vérification avant les rappels");
                } catch (Exception ignored) {
                } finally {
                    pr.finish();
                }
            }).start();
        } else if (RemoteCheck.ACTION_REMIND.equals(action)) {
            RemoteCheck.remind(context, intent);
        } else if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            AlarmScheduler.restore(context);
            RemoteCheck.scheduleCheck(context, RemoteCheck.ctx(context));
        }
    }

    private static void ring(Context context, String title, String body) {
        Intent ring = new Intent(context, AlarmService.class).setAction(AlarmService.ACTION_RING).putExtra("for", AlarmService.current);
        if (title != null) ring.putExtra("title", title);
        if (body != null) ring.putExtra("body", body);
        try {
            ContextCompat.startForegroundService(context, ring);
            AlarmLog.add(context, "Sonnerie lancée");
        } catch (RuntimeException e) {
            AlarmLog.add(context, "Service refusé (" + e.getClass().getSimpleName() + ") : notification de secours");
            // Le système refuse le service (économie d'énergie…) : notification d'alarme avec sonnerie, au minimum.
            AlarmService.fallbackNotify(context, title, body);
        }
    }
}
