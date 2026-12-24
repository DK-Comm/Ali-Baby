package com.dkcomm.alibaby;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "BottleAlarm", permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class AlarmPlugin extends Plugin {

    /** Commande vocale demandée par la tuile ? (lu puis remis à zéro). */
    @PluginMethod
    public void takeVoice(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("voice", MainActivity.pendingVoice);
        MainActivity.pendingVoice = false;
        android.app.KeyguardManager km = (android.app.KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        ret.put("locked", km != null && km.isKeyguardLocked());
        call.resolve(ret);
    }

    /** Fin de la commande vocale : l'appli ne reste plus par-dessus l'écran verrouillé, et s'efface si le téléphone l'est. */
    @PluginMethod
    public void voiceDone(PluginCall call) {
        android.app.Activity a = getActivity();
        if (a instanceof MainActivity) {
            a.runOnUiThread(() -> {
                ((MainActivity) a).showOverLock(false);
                android.app.KeyguardManager km = (android.app.KeyguardManager) a.getSystemService(Context.KEYGUARD_SERVICE);
                if (km != null && km.isKeyguardLocked()) a.moveTaskToBack(true);
            });
        }
        call.resolve();
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (MainActivity.pendingVoice) notifyListeners("voice", new JSObject(), true);
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        Double at = call.getDouble("at");
        if (at == null) {
            call.reject("at manquant");
            return;
        }
        AlarmScheduler.schedule(getContext(), at.longValue(), call.getString("title", "Biberon"), call.getString("body", ""));
        call.resolve();
    }

    /** Son de l'alarme : activé ou vibreur seul, et volume en % (relatif au volume « alarme » du téléphone). */
    @PluginMethod
    public void setSound(PluginCall call) {
        AlarmService.saveSound(getContext(), call.getBoolean("on", true), call.getInt("volume", 100));
        call.resolve();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        AlarmScheduler.cancel(getContext());
        call.resolve();
    }

    /** Coupe la sonnerie en cours sans toucher à la prochaine alarme. */
    @PluginMethod
    public void stop(PluginCall call) {
        AlarmService.stopByUser(getContext(), "Arrêtée depuis l'appli");
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("ringing", AlarmService.ringing);
        call.resolve(ret);
    }

    /** Fait sonner une alarme d'essai dans `in` secondes (10 par défaut). */
    @PluginMethod
    public void test(PluginCall call) {
        int in = call.getInt("in", 10);
        AlarmScheduler.test(getContext(), System.currentTimeMillis() + in * 1000L, call.getBoolean("real", false));
        call.resolve();
    }

    /** Demande l'autorisation des notifications (Android 13 et plus). */
    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) {
            diagnose(call);
            return;
        }
        requestPermissionForAlias("notifications", call, "afterNotifications");
    }

    @PermissionCallback
    private void afterNotifications(PluginCall call) {
        diagnose(call);
    }

    /** État de tout ce qui peut empêcher l'alarme ou les rappels. */
    @PluginMethod
    public void diagnose(PluginCall call) {
        Context c = getContext();
        AlarmService.channels(c);
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        JSObject r = new JSObject();
        r.put("sdk", Build.VERSION.SDK_INT);
        r.put("maker", Build.MANUFACTURER);
        r.put("notifications", nm == null || nm.areNotificationsEnabled());
        r.put("alarmChannel", channelOn(nm, AlarmService.CHANNEL));
        r.put("reminderChannel", channelOn(nm, "biberon"));
        r.put("exact", Build.VERSION.SDK_INT < 31 || am == null || am.canScheduleExactAlarms());
        r.put("battery", pm == null || pm.isIgnoringBatteryOptimizations(c.getPackageName()));
        r.put("dnd", Build.VERSION.SDK_INT < Build.VERSION_CODES.M || nm == null || nm.isNotificationPolicyAccessGranted());
        r.put("fullScreen", Build.VERSION.SDK_INT < 34 || nm == null || nm.canUseFullScreenIntent());
        r.put("nextAlarm", AlarmScheduler.next(c));
        call.resolve(r);
    }

    /** Contexte pour la vérification à distance (dépôt, dernier biberon, tour de garde, rappels). */
    @PluginMethod
    public void setRemote(PluginCall call) {
        RemoteCheck.save(getContext(), call.getData());
        call.resolve();
    }

    /** Ajoute une ligne à l'historique de l'alarme (événements côté appli). */
    @PluginMethod
    public void log(PluginCall call) {
        AlarmLog.add(getContext(), call.getString("msg", ""));
        call.resolve();
    }

    @PluginMethod
    public void history(PluginCall call) {
        JSObject r = new JSObject();
        try {
            r.put("items", new com.getcapacitor.JSArray(AlarmLog.all(getContext()).toString()));
        } catch (Exception e) {
            r.put("items", new com.getcapacitor.JSArray());
        }
        call.resolve(r);
    }

    private static boolean channelOn(NotificationManager nm, String id) {
        if (nm == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true;
        NotificationChannel ch = nm.getNotificationChannel(id);
        return ch == null || ch.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    /** Ouvre l'écran système qui règle le point bloquant. */
    @PluginMethod
    public void openSettings(PluginCall call) {
        Context c = getContext();
        String what = call.getString("what", "app");
        Uri pkg = Uri.parse("package:" + c.getPackageName());
        Intent i;
        switch (what) {
            case "notifications":
                i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName());
                break;
            case "exact":
                i = Build.VERSION.SDK_INT >= 31 ? new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkg) : null;
                break;
            case "battery":
                i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg);
                break;
            case "dnd":
                i = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
                break;
            case "fullScreen":
                i = Build.VERSION.SDK_INT >= 34 ? new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg) : null;
                break;
            default:
                i = null;
        }
        if (i == null) i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            c.startActivity(i);
        } catch (Exception e) {
            c.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        call.resolve();
    }
}
