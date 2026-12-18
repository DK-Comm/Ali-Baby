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
            AlarmLog.add(context, "Déclenchée par Android");
            final String title = intent.getStringExtra("title");
            final String body = intent.getStringExtra("body");
            boolean test = title != null && title.startsWith("Test");
            if (test || RemoteCheck.ctx(context).optString("token").isEmpty()) {
                ring(context, title, body);
                return;
            }
            // Dernière vérification : biberon déjà donné sur l'autre téléphone ? (5 s au plus, sinon on sonne)
            final PendingResult pr = goAsync();
            new Thread(() -> {
                try {
                    if (!RemoteCheck.check(context, "Avant de sonner")) ring(context, title, body);
                } catch (Exception e) {
                    ring(context, title, body);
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
        Intent ring = new Intent(context, AlarmService.class).setAction(AlarmService.ACTION_RING);
        if (title != null) ring.putExtra("title", title);
        if (body != null) ring.putExtra("body", body);
        try {
            ContextCompat.startForegroundService(context, ring);
        } catch (RuntimeException e) {
            AlarmLog.add(context, "Service refusé (" + e.getClass().getSimpleName() + ") : notification de secours");
            // Le système refuse le service (économie d'énergie…) : notification d'alarme avec sonnerie, au minimum.
            AlarmService.fallbackNotify(context, title, body);
        }
    }
}
