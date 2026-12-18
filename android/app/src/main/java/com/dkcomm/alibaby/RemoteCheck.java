package com.dkcomm.alibaby;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Base64;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Biberon donné sur l'autre téléphone pendant que l'appli est fermée ici : juste avant les rappels et au moment
 * de l'alarme, le téléphone lit le dépôt GitHub. Si un biberon plus récent y est, l'alarme et les rappels
 * sont recalés sur lui (avec le tour de garde), sans sonner pour rien.
 */
final class RemoteCheck {
    static final String PREFS = "bottle_remote";
    static final String ACTION_CHECK = "com.dkcomm.alibaby.REMOTE_CHECK";
    static final String ACTION_REMIND = "com.dkcomm.alibaby.REMIND";
    private static final int RC_CHECK = 4207;
    private static final int RC_REMIND = 4300;
    private static final int CAP_FIRST = 1001, CAP_MAX = 6; // rappels programmés par l'appli (alarm.ts)

    private RemoteCheck() {}

    static final class Result {
        String latestTs;
        String author;
        List<String> ts = new ArrayList<>();
    }

    // ---- Contexte transmis par l'appli à chaque programmation ----

    static void save(Context c, JSONObject ctx) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("ctx", ctx.toString()).apply();
        cancelNativeReminders(c);
        scheduleCheck(c, ctx);
    }

    static JSONObject ctx(Context c) {
        try {
            return new JSONObject(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("ctx", "{}"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static PendingIntent pi(Context c, String action, int rc, Intent extra) {
        Intent i = extra != null ? extra : new Intent();
        i.setClass(c, AlarmReceiver.class).setAction(action);
        return PendingIntent.getBroadcast(c, rc, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void exact(Context c, long at, PendingIntent p) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        try {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
        }
    }

    /** Vérification 1 min avant le premier rappel (ou avant l'alarme s'il n'y a pas de rappel). */
    static void scheduleCheck(Context c, JSONObject ctx) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(pi(c, ACTION_CHECK, RC_CHECK, null));
        long feedAt = ctx.optLong("feedAt", 0);
        if (feedAt <= 0 || ctx.optString("token").isEmpty()) return;
        long lead = ctx.optInt("prepMin", 0);
        JSONArray rem = ctx.optJSONArray("reminders");
        if (rem != null) for (int i = 0; i < rem.length(); i++) lead = Math.max(lead, rem.optInt(i));
        long at = feedAt - (lead + 1) * 60000L;
        if (at > System.currentTimeMillis() + 30000) exact(c, at, pi(c, ACTION_CHECK, RC_CHECK, null));
    }

    // ---- Lecture du dépôt ----

    private static final SimpleDateFormat ISO = iso();

    private static SimpleDateFormat iso() {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f;
    }

    static long parse(String ts) {
        try {
            synchronized (ISO) {
                return ISO.parse(ts).getTime();
            }
        } catch (Exception e) {
            return 0;
        }
    }

    private static String monthOf(long t) {
        Calendar k = Calendar.getInstance();
        k.setTimeInMillis(t);
        return String.format(Locale.US, "%04d-%02d", k.get(Calendar.YEAR), k.get(Calendar.MONTH) + 1);
    }

    private static String get(String url, String token) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(3000);
        h.setReadTimeout(3000);
        h.setRequestProperty("Authorization", "Bearer " + token);
        h.setRequestProperty("Accept", "application/vnd.github+json");
        h.setRequestProperty("Cache-Control", "no-cache");
        int code = h.getResponseCode();
        if (code == 404) return null;
        if (code != 200) throw new Exception("HTTP " + code);
        try (InputStream in = h.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            int n;
            while ((n = in.read(b)) > 0) out.write(b, 0, n);
            return out.toString("UTF-8");
        } finally {
            h.disconnect();
        }
    }

    /** Biberons enregistrés dans le dépôt (mois en cours, et mois du tour de garde). null si injoignable. */
    static Result fetch(JSONObject ctx) {
        String token = ctx.optString("token"), owner = ctx.optString("owner"), repo = ctx.optString("repo");
        if (token.isEmpty() || owner.isEmpty() || repo.isEmpty()) return null;
        Set<String> months = new LinkedHashSet<>();
        long now = System.currentTimeMillis();
        months.add(monthOf(now));
        long base = parse(ctx.optString("baseTs"));
        if (base > 0) months.add(monthOf(base));
        long dutyBase = parse(ctx.optString("dutyBase"));
        if (dutyBase > 0) months.add(monthOf(dutyBase));
        Result r = new Result();
        try {
            for (String m : months) {
                String body = get("https://api.github.com/repos/" + owner + "/" + repo + "/contents/data/" + m + ".json", token);
                if (body == null) continue;
                String content = new JSONObject(body).optString("content").replace("\n", "");
                JSONArray a = new JSONArray(new String(Base64.decode(content, Base64.DEFAULT), "UTF-8"));
                for (int i = 0; i < a.length(); i++) {
                    JSONObject f = a.getJSONObject(i);
                    if (f.optBoolean("deleted")) continue;
                    String ts = f.optString("ts");
                    r.ts.add(ts);
                    if (r.latestTs == null || ts.compareTo(r.latestTs) > 0) {
                        r.latestTs = ts;
                        r.author = f.optString("author");
                    }
                }
            }
        } catch (Exception e) {
            return null;
        }
        return r;
    }

    // ---- Recalage ----

    /**
     * Vérifie le dépôt. Renvoie true si un biberon plus récent a été trouvé (alarme et rappels recalés :
     * l'alarme qui allait sonner ne doit pas sonner).
     */
    static boolean check(Context c, String when) {
        JSONObject ctx = ctx(c);
        if (ctx.optString("token").isEmpty()) return false;
        Result r = fetch(ctx);
        if (r == null) {
            AlarmLog.add(c, when + " : dépôt injoignable, alarme maintenue");
            return false;
        }
        String base = ctx.optString("baseTs");
        if (r.latestTs == null || r.latestTs.compareTo(base) <= 0) {
            AlarmLog.add(c, when + " : aucun nouveau biberon");
            return false;
        }
        long latest = parse(r.latestTs);
        int interval = ctx.optInt("intervalMin", 180);
        int prep = ctx.optInt("prepMin", 0);
        String me = ctx.optString("me");
        // Tour de garde : chaque biberon enregistré depuis le choix consomme une case.
        String dutyBase = ctx.optString("dutyBase");
        JSONArray who = ctx.optJSONArray("dutyWho");
        int shift = 0;
        if (!dutyBase.isEmpty()) for (String t : r.ts) if (t.compareTo(dutyBase) > 0) shift++;
        long feedAt = 0;
        for (int i = 0; i < 6; i++) {
            String w = who != null && i + shift < who.length() ? who.optString(i + shift) : "";
            if (w.trim().isEmpty() || w.trim().equalsIgnoreCase(me.trim())) {
                feedAt = latest + (i + 1) * interval * 60000L;
                break;
            }
        }
        cancelAppReminders(c);
        cancelNativeReminders(c);
        String hhmm = new SimpleDateFormat("HH:mm", Locale.FRENCH).format(new Date(latest));
        String who0 = r.author == null || r.author.isEmpty() ? "l'autre parent" : r.author;
        try {
            ctx.put("baseTs", r.latestTs);
            ctx.put("feedAt", feedAt);
        } catch (Exception ignored) {}
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("ctx", ctx.toString()).apply();
        if (feedAt == 0) {
            AlarmScheduler.cancel(c);
            AlarmLog.add(c, when + " : biberon donné par " + who0 + " à " + hhmm + ", prochains biberons attribués à l'autre parent : pas d'alarme");
            return true;
        }
        String baby = ctx.optString("babyName");
        String title = (baby.isEmpty() ? "Biberon" : "Biberon de " + baby) + " : à préparer";
        String at = new SimpleDateFormat("HH:mm", Locale.FRENCH).format(new Date(feedAt));
        long alarmAt = feedAt - prep * 60000L;
        if (alarmAt > System.currentTimeMillis()) AlarmScheduler.schedule(c, alarmAt, title, "Prévu à " + at);
        else AlarmScheduler.cancel(c);
        scheduleNativeReminders(c, ctx, feedAt, baby, at);
        scheduleCheck(c, ctx);
        AlarmLog.add(c, when + " : biberon donné par " + who0 + " à " + hhmm + ", alarme recalée sur le biberon de " + at);
        return true;
    }

    /** Rappels déjà programmés par l'appli (ancien horaire) : annulés. */
    private static void cancelAppReminders(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        int flags = PendingIntent.FLAG_NO_CREATE | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        for (int id = CAP_FIRST; id < CAP_FIRST + CAP_MAX; id++) {
            Intent i = new Intent().setClassName(c.getPackageName(), "com.capacitorjs.plugins.localnotifications.TimedNotificationPublisher");
            PendingIntent p = PendingIntent.getBroadcast(c, id, i, flags);
            if (p != null) {
                if (am != null) am.cancel(p);
                p.cancel();
            }
        }
    }

    private static void cancelNativeReminders(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        for (int k = 0; k < CAP_MAX; k++) am.cancel(pi(c, ACTION_REMIND, RC_REMIND + k, null));
    }

    private static void scheduleNativeReminders(Context c, JSONObject ctx, long feedAt, String baby, String at) {
        JSONArray rem = ctx.optJSONArray("reminders");
        if (rem == null) return;
        String who = baby.isEmpty() ? "Biberon" : "Biberon de " + baby;
        for (int k = 0; k < Math.min(CAP_MAX, rem.length()); k++) {
            int min = rem.optInt(k);
            long t = feedAt - min * 60000L;
            if (t <= System.currentTimeMillis() + 1000) continue;
            Intent i = new Intent().putExtra("title", min > 0 ? who + " dans " + min + " min" : who + " : c’est l’heure").putExtra("body", "Prévu à " + at).putExtra("id", RC_REMIND + k);
            exact(c, t, pi(c, ACTION_REMIND, RC_REMIND + k, i));
        }
    }

    /** Affiche un rappel programmé ici (après un recalage, appli fermée). */
    static void remind(Context c, Intent i) {
        boolean sound = c.getSharedPreferences(AlarmService.SOUND_PREFS, Context.MODE_PRIVATE).getBoolean("on", true);
        AlarmService.channels(c);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, sound ? "biberon" : "biberon_muet")
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(i.getStringExtra("title"))
            .setContentText(i.getStringExtra("body"))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(c, 4208, new Intent(c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        try {
            NotificationManagerCompat.from(c).notify(i.getIntExtra("id", RC_REMIND), b.build());
        } catch (SecurityException ignored) {}
    }
}
