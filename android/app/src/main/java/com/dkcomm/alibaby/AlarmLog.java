package com.dkcomm.alibaby;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/** Historique des 60 derniers événements de l'alarme (programmation, déclenchement, sonnerie, erreurs). */
final class AlarmLog {
    private static final String PREFS = "bottle_alarm_log";
    private static final int MAX = 60;

    private AlarmLog() {}

    static synchronized void add(Context c, String msg) {
        try {
            SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray a = new JSONArray(p.getString("items", "[]"));
            a.put(new JSONObject().put("t", System.currentTimeMillis()).put("m", msg));
            JSONArray out = new JSONArray();
            for (int i = Math.max(0, a.length() - MAX); i < a.length(); i++) out.put(a.get(i));
            p.edit().putString("items", out.toString()).commit();
        } catch (Exception ignored) {}
    }

    static synchronized JSONArray all(Context c) {
        try {
            return new JSONArray(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("items", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }
}
