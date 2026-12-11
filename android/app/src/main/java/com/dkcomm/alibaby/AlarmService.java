package com.dkcomm.alibaby;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/** Fait sonner l'alarme (flux « alarme », en boucle, avec vibration) jusqu'à l'arrêt, 3 minutes au plus. */
public class AlarmService extends Service {
    static final String ACTION_RING = "com.dkcomm.alibaby.ALARM_RING";
    static final String ACTION_STOP = "com.dkcomm.alibaby.ALARM_STOP";
    private static final String CHANNEL = "biberon_alarme";
    private static final int NOTIF_ID = 4210;
    private static final long MAX_MS = 3 * 60 * 1000;
    static volatile boolean ringing = false;

    private MediaPlayer player;
    private Vibrator vibrator;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeout = this::stopSelf;

    static void stop(Context c) {
        c.stopService(new Intent(c, AlarmService.class));
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }
        SharedPreferences p = getSharedPreferences(AlarmScheduler.PREFS, Context.MODE_PRIVATE);
        String title = p.getString("title", "Biberon");
        String body = p.getString("body", "");

        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Alarme du biberon", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Alarme sonore avant le prochain biberon");
            ch.setSound(null, null); // le son est joué par le service, sur le flux alarme
            ch.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
        int immutable = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent open = PendingIntent.getActivity(this, 4203, new Intent(this, MainActivity.class), immutable);
        PendingIntent stop = PendingIntent.getService(this, 4204, new Intent(this, AlarmService.class).setAction(ACTION_STOP), immutable);
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(body)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(open)
            .setDeleteIntent(stop)
            .addAction(0, "Arrêter", stop);
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0;
        try {
            ServiceCompat.startForeground(this, NOTIF_ID, b.build(), type);
        } catch (RuntimeException e) {
            // Démarrage en avant-plan refusé : on sonne quand même tant que le système nous laisse vivre.
        }
        ring();
        return START_NOT_STICKY;
    }

    private void ring() {
        if (ringing) return;
        ringing = true;
        try {
            Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            player.setDataSource(this, uri);
            player.setLooping(true);
            player.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
            player.prepare();
            player.start();
        } catch (Exception e) {
            player = null;
        }
        try {
            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            long[] pattern = { 0, 700, 500 };
            if (vibrator != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                else vibrator.vibrate(pattern, 0);
            }
        } catch (Exception e) {
            vibrator = null;
        }
        handler.postDelayed(timeout, MAX_MS);
    }

    @Override
    public void onDestroy() {
        ringing = false;
        handler.removeCallbacks(timeout);
        try {
            if (player != null) {
                player.stop();
                player.release();
            }
        } catch (Exception ignored) {}
        player = null;
        try {
            if (vibrator != null) vibrator.cancel();
        } catch (Exception ignored) {}
        super.onDestroy();
    }
}
