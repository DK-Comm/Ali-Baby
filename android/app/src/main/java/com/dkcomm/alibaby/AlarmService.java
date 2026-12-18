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
import android.media.AudioManager;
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
    static final String CHANNEL_SOUND = "biberon_alarme_son2"; // son embarqué (l'ancien canal utilisait la sonnerie du téléphone)
    static final String EXTRA_ALARM = "alibaby_alarm";
    private static final int NOTIF_ID = 4210;
    private static final long MAX_MS = 5 * 60 * 1000;
    static volatile boolean ringing = false;
    /** Heure prévue de l'alarme qui sonne (pour ne pas la relancer une fois arrêtée). */
    static volatile long current = 0;

    private MediaPlayer player;
    private Ringtone ringtone;
    private Vibrator vibrator;
    private PowerManager.WakeLock wake;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeout = () -> {
        AlarmLog.add(this, "Arrêt automatique après 5 min sans réponse (relance prévue)");
        stopSelf();
    };
    private int prevFilter = -1; // mode « Ne pas déranger » à rétablir après la sonnerie
    private int prevVolume = -1; // volume « alarme » à rétablir après la sonnerie

    static void stop(Context c) {
        c.stopService(new Intent(c, AlarmService.class));
        NotificationManagerCompat.from(c).cancel(NOTIF_ID + 1);
    }

    /** Arrêt par une personne (écran d'alarme, notification, appli) : pas de relance pour cette alarme. */
    static void stopByUser(Context c, String why) {
        AlarmScheduler.ack(c, current);
        if (ringing) AlarmLog.add(c, why);
        stop(c);
    }

    /** Son embarqué dans l'appli : ne dépend ni de la sonnerie choisie sur le téléphone ni de sa marque. */
    static Uri ownUri(Context c) {
        return Uri.parse("android.resource://" + c.getPackageName() + "/" + R.raw.alarme_biberon);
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
        nm.deleteNotificationChannel("biberon_alarme_son");
        snd.setSound(ownUri(c), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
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
        PendingIntent open = PendingIntent.getActivity(c, 4203, AlarmActivity.intent(c, title, body), immutable);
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
            Notification n = builder(c, CHANNEL_SOUND, title, body).setAutoCancel(true).build();
            n.flags |= Notification.FLAG_INSISTENT; // le son se répète jusqu'à ce qu'on touche la notification
            NotificationManagerCompat.from(c).notify(NOTIF_ID + 1, n);
        } catch (SecurityException ignored) {}
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            AlarmScheduler.ack(this, current);
            if (ringing) AlarmLog.add(this, "Arrêtée (bouton Arrêter de la notification)");
            stopSelf();
            return START_NOT_STICKY;
        }
        if (intent != null && intent.hasExtra("for")) current = intent.getLongExtra("for", 0);
        SharedPreferences p = getSharedPreferences(AlarmScheduler.PREFS, Context.MODE_PRIVATE);
        String title = intent != null && intent.getStringExtra("title") != null ? intent.getStringExtra("title") : p.getString("title", "Biberon");
        String body = intent != null && intent.getStringExtra("body") != null ? intent.getStringExtra("body") : p.getString("body", "");

        channels(this);
        Notification n = builder(this, CHANNEL, title, body).setOngoing(true)
            .setDeleteIntent(PendingIntent.getService(this, 4206, new Intent(this, AlarmService.class).setAction(ACTION_STOP), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
            .build();
        n.flags |= Notification.FLAG_INSISTENT;
        // Android 14+ : type « exempté système », réservé aux applis d'alarme (autorisation USE_EXACT_ALARM).
        // Il démarre même appli en arrière-plan depuis longtemps. Sinon type « lecture média », puis sans type.
        int[] types = Build.VERSION.SDK_INT >= 34
            ? new int[] { ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK }
            : Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? new int[] { ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK } : new int[] { 0 };
        boolean fg = false;
        String err = "";
        for (int type : types) {
            try {
                ServiceCompat.startForeground(this, NOTIF_ID, n, type);
                fg = true;
                break;
            } catch (RuntimeException e) {
                err = e.getClass().getSimpleName();
            }
        }
        if (!fg) {
            AlarmLog.add(this, "Avant-plan refusé (" + err + ") : notification de secours");
            // Avant-plan refusé : notification de secours, et on sonne tant que le système nous laisse vivre.
            fallbackNotify(this, title, body);
        }
        ring();
        // Écran d'alarme par-dessus tout, même si le téléphone est en cours d'utilisation (sinon : bandeau en haut).
        try {
            startActivity(AlarmActivity.intent(this, title, body));
        } catch (Exception e) {
            AlarmLog.add(this, "Écran d'alarme non ouvert directement (" + e.getClass().getSimpleName() + ")");
        }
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
        Uri uri = ownUri(this);
        SharedPreferences sp = getSharedPreferences(SOUND_PREFS, Context.MODE_PRIVATE);
        boolean soundOn = sp.getBoolean("on", true);
        float vol = sp.getInt("volume", 100) / 100f;
        if (soundOn) forceAudible();
        AlarmLog.add(this, soundOn ? "Sonnerie démarrée (volume " + Math.round(vol * 100) + " %)" : "Vibreur démarré (son coupé dans l'appli)");
        if (soundOn) try {
            player = new MediaPlayer();
            player.setAudioAttributes(attrs);
            player.setDataSource(this, uri);
            player.setLooping(true);
            player.setVolume(vol, vol);
            player.prepare();
            player.start();
        } catch (Exception e) {
            AlarmLog.add(this, "Son de l'appli en échec (" + e.getClass().getSimpleName() + "), sonnerie d'alarme du téléphone");
            if (player != null) player.release();
            player = null;
            try {
                // Secours : sonnerie d'alarme du téléphone.
                ringtone = RingtoneManager.getRingtone(this, alarmUri());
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

    /**
     * L'alarme doit sonner quoi qu'il arrive : lève le mode « Ne pas déranger » / Sommeil le temps de la sonnerie
     * (si l'accès a été donné à l'appli) et remonte le volume « alarme » s'il est trop bas. Tout est rétabli à l'arrêt.
     */
    private void forceAudible() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        try {
            if (nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                int f = nm.getCurrentInterruptionFilter();
                if (f != NotificationManager.INTERRUPTION_FILTER_ALL && f != NotificationManager.INTERRUPTION_FILTER_UNKNOWN) {
                    if (nm.isNotificationPolicyAccessGranted()) {
                        nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL);
                        prevFilter = f;
                        AlarmLog.add(this, "« Ne pas déranger » levé le temps de l'alarme");
                    } else {
                        AlarmLog.add(this, "« Ne pas déranger » actif et accès non donné : l'alarme peut être muette");
                    }
                }
            }
        } catch (Exception e) {
            AlarmLog.add(this, "« Ne pas déranger » non modifiable (" + e.getClass().getSimpleName() + ")");
        }
        try {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                int max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM);
                int cur = am.getStreamVolume(AudioManager.STREAM_ALARM);
                int floor = (int) Math.ceil(max * 0.6);
                if (cur < floor) {
                    am.setStreamVolume(AudioManager.STREAM_ALARM, floor, 0);
                    prevVolume = cur;
                    AlarmLog.add(this, "Volume alarme remonté de " + cur + " à " + floor + " sur " + max);
                }
            }
        } catch (Exception e) {
            AlarmLog.add(this, "Volume alarme non modifiable (" + e.getClass().getSimpleName() + ")");
        }
    }

    private void restoreAudio() {
        try {
            if (prevVolume >= 0) {
                AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
                if (am != null) am.setStreamVolume(AudioManager.STREAM_ALARM, prevVolume, 0);
            }
        } catch (Exception ignored) {}
        prevVolume = -1;
        try {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (prevFilter >= 0 && nm != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) nm.setInterruptionFilter(prevFilter);
        } catch (Exception ignored) {}
        prevFilter = -1;
    }

    @Override
    public void onDestroy() {
        ringing = false;
        restoreAudio();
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
