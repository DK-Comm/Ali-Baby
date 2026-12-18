package com.dkcomm.alibaby;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Écran d'alarme natif, indépendant de l'appli web : s'affiche par-dessus l'écran verrouillé, allume l'écran,
 * et propose Arrêter / Encore 5 min. Se ferme tout seul quand la sonnerie s'arrête ailleurs.
 */
public class AlarmActivity extends Activity {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean seenRinging = false;
    private final Runnable watch = new Runnable() {
        @Override
        public void run() {
            if (AlarmService.ringing) seenRinging = true;
            else if (seenRinging) {
                finish();
                return;
            }
            handler.postDelayed(this, 700);
        }
    };

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        Intent in = getIntent();
        String title = in.getStringExtra("title");
        String body = in.getStringExtra("body");
        float d = getResources().getDisplayMetrics().density;

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.rgb(14, 22, 34));
        root.setPadding((int) (28 * d), (int) (40 * d), (int) (28 * d), (int) (40 * d));

        TextView icon = text("🍼", 64, Color.WHITE, false);
        TextView clock = text(new SimpleDateFormat("HH:mm", Locale.FRENCH).format(new Date()), 72, Color.WHITE, true);
        TextView t = text(title == null ? "Biberon" : title, 24, Color.WHITE, true);
        TextView s = text(body == null ? "" : body, 18, Color.rgb(170, 190, 215), false);
        root.addView(icon);
        root.addView(clock);
        root.addView(t);
        root.addView(s);

        Button stop = button("Arrêter", Color.rgb(46, 120, 220), d);
        stop.setOnClickListener(v -> {
            AlarmService.stopByUser(this, "Arrêtée (écran d'alarme)");
            finish();
        });
        Button snooze = button("Encore 5 min", Color.rgb(52, 60, 76), d);
        snooze.setOnClickListener(v -> {
            AlarmService.stopByUser(this, "Reportée de 5 min (écran d'alarme)");
            AlarmScheduler.snooze(this, title, body);
            finish();
        });
        Button open = button("Ouvrir Ali-Baby", Color.TRANSPARENT, d);
        open.setTextColor(Color.rgb(170, 190, 215));
        open.setOnClickListener(v -> {
            startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, (int) (64 * d));
        lp.topMargin = (int) (14 * d);
        View gap = new View(this);
        root.addView(gap, new LinearLayout.LayoutParams(1, (int) (36 * d)));
        root.addView(stop, lp);
        root.addView(snooze, lp);
        root.addView(open, lp);
        setContentView(root);
        handler.post(watch);
    }

    private TextView text(String s, int sp, int color, boolean bold) {
        TextView v = new TextView(this);
        v.setText(s);
        v.setTextSize(sp);
        v.setTextColor(color);
        v.setGravity(Gravity.CENTER);
        if (bold) v.setTypeface(Typeface.DEFAULT_BOLD);
        return v;
    }

    private Button button(String s, int bg, float d) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(20);
        b.setTextColor(Color.WHITE);
        GradientDrawable g = new GradientDrawable();
        g.setColor(bg);
        g.setCornerRadius(32 * d);
        b.setBackground(g);
        return b;
    }

    @Override
    public void onBackPressed() {
        // Le retour ne coupe pas l'alarme : il faut choisir Arrêter ou Encore 5 min.
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacks(watch);
        super.onDestroy();
    }

    static Intent intent(Context c, String title, String body) {
        return new Intent(c, AlarmActivity.class).putExtra("title", title).putExtra("body", body)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION | Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS);
    }
}
