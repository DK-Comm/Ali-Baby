package com.dkcomm.alibaby;

import android.app.Notification;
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
import android.media.Ringtone;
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
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;

/** Fait sonner l'alarme (flux « alarme », en boucle, avec vibration) jusqu'à l'arrêt, 3 minutes au plus. */
public class AlarmService extends Service {
    static final String ACTION_RING = "com.dkcomm.alibaby.ALARM_RING";
    static final String ACTION_STOP = "com.dkcomm.alibaby.ALARM_STOP";
    static final String CHANNEL = "biberon_alarme";
    static final String CHANNEL_SOUND = "biberon_alarme_son";
    static final String EXTRA_ALARM = "alibaby_alarm";
    private static final int NOTIF_ID = 4210;
    private static final long MAX_MS = 3 * 60 * 1000;
    static volatile boolean ringing = false;

    private MediaPlayer player;
    private Ringtone ringtone;
    private Vibrator vibrator;
    private PowerManager.WakeLock wake;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeout = this::stopSelf;

    static void stop(Context c) {
        c.stopService(new Intent(c, AlarmService.class));
        NotificationManagerCompat.from(c).cancel(NOTIF_ID + 1);
    }

    static Uri alarmUri() {
        Uri uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        if (uri == null) uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        return uri;
    }

    static final String SOUND_PREFS = "bottle_alarm_sound";

    static void saveSound(Context c, boolean on, int volume) {
        c.getSharedPreferences(SOUND_PREFS, Context.MODE_PRIVATE).edit().putBoolean("on", on).putInt("volume", Math.max(10, Math.min(100, volume))).apply();
    }

    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Alarme du biberon", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Alarme sonore avant le prochain biberon");
        ch.setSound(null, null); // le son est joué par le service, sur le flux alarme
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setBypassDnd(true);
        nm.createNotificationChannel(ch);
        NotificationChannel snd = new NotificationChannel(CHANNEL_SOUND, "Alarme du biberon (secours)", NotificationManager.IMPORTANCE_HIGH);
        snd.setDescription("Utilisée si le téléphone empêche la sonnerie continue");
        snd.setSound(alarmUri(), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
        snd.enableVibration(true);
        snd.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        snd.setBypassDnd(true);
        nm.createNotificationChannel(snd);
        NotificationChannel mute = new NotificationChannel("biberon_muet", "Prochain biberon (vibreur)", NotificationManager.IMPORTANCE_HIGH);
        mute.setDescription("Rappels avant le prochain biberon, sans son");
        mute.setSound(null, null);
        mute.enableVibration(true);
        mute.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(mute);
    }

    private static NotificationCompat.Builder builder(Context c, String channel, String title, String body) {
        int immutable = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        Intent show = new Intent(c, MainActivity.class).putExtra(EXTRA_ALARM, true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent open = PendingIntent.getActivity(c, 4203, show, immutable);
        PendingIntent stop = PendingIntent.getService(c, 4204, new Intent(c, AlarmService.class).setAction(ACTION_STOP), immutable);
        return new NotificationCompat.Builder(c, channel)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title == null ? "Biberon" : title)
            .setContentText(body == null ? "" : body)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(open)
            // Plein écran par-dessus l'écran verrouillé, comme une application Horloge.
            .setFullScreenIntent(open, true)
            .addAction(0, "Arrêter", stop);
    }

    /** Secours : le service n'a pas pu démarrer. Notification d'alarme avec sonnerie (non continue). */
    static void fallbackNotify(Context c, String title, String body) {
        channels(c);
        try {
            NotificationManagerCompat.from(c).notify(NOTIF_ID + 1, builder(c, CHANNEL_SOUND, title, body).setAutoCancel(true).build());
        } catch (SecurityException ignored) {}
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
        String title = intent != null && intent.getStringExtra("title") != null ? intent.getStringExtra("title") : p.getString("title", "Biberon");
        String body = intent != null && intent.getStringExtra("body") != null ? intent.getStringExtra("body") : p.getString("body", "");

        channels(this);
        Notification n = builder(this, CHANNEL, title, body).setOngoing(true)
            .setDeleteIntent(PendingIntent.getService(this, 4206, new Intent(this, AlarmService.class).setAction(ACTION_STOP), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
            .build();
        n.flags |= Notification.FLAG_INSISTENT;
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0;
        try {
            ServiceCompat.startForeground(this, NOTIF_ID, n, type);
        } catch (RuntimeException e) {
            // Avant-plan refusé : notification de secours, et on sonne tant que le système nous laisse vivre.
            fallbackNotify(this, title, body);
        }
        ring();
        return START_NOT_STICKY;
    }

    private void ring() {
        if (ringing) return;
        ringing = true;
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "alibaby:alarm");
                wake.acquire(MAX_MS + 5000);
            }
        } catch (Exception ignored) {}
        AudioAttributes attrs = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        Uri uri = alarmUri();
        SharedPreferences sp = getSharedPreferences(SOUND_PREFS, Context.MODE_PRIVATE);
        boolean soundOn = sp.getBoolean("on", true);
        float vol = sp.getInt("volume", 100) / 100f;
        if (soundOn) try {
            player = new MediaPlayer();
            player.setAudioAttributes(attrs);
            player.setDataSource(this, uri);
            player.setLooping(true);
            player.setVolume(vol, vol);
            player.prepare();
            player.start();
        } catch (Exception e) {
            if (player != null) player.release();
            player = null;
            try {
                // Secours : lecteur de sonnerie système.
                ringtone = RingtoneManager.getRingtone(this, uri);
                if (ringtone != null) {
                    ringtone.setAudioAttributes(attrs);
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        ringtone.setLooping(true);
                        ringtone.setVolume(vol);
                    }
                    ringtone.play();
                }
            } catch (Exception ignored) {
                ringtone = null;
            }
        }
        try {
            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            long[] pattern = { 0, 700, 500 };
            if (vibrator != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0), attrs);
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
            if (ringtone != null) ringtone.stop();
        } catch (Exception ignored) {}
        ringtone = null;
        try {
            if (vibrator != null) vibrator.cancel();
        } catch (Exception ignored) {}
        try {
            if (wake != null && wake.isHeld()) wake.release();
        } catch (Exception ignored) {}
        super.onDestroy();
    }
}
