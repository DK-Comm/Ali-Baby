package com.dkcomm.alibaby;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    public static final String EXTRA_VOICE = "alibaby.voice";
    /** Ouverte par la tuile vocale et pas encore prise en charge par l'écran (lu par BottleAlarm.takeVoice). */
    static volatile boolean pendingVoice = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AlarmPlugin.class);
        super.onCreate(savedInstanceState);
        AlarmService.channels(this);
        wakeIfAlarm(getIntent());
        voiceIfAsked(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        voiceIfAsked(intent); // avant super : les plugins lisent pendingVoice dans handleOnNewIntent
        super.onNewIntent(intent);
        wakeIfAlarm(intent);
    }

    /** Ouverte par la tuile : par-dessus l'écran verrouillé le temps de la commande vocale. */
    private void voiceIfAsked(Intent intent) {
        if (intent == null || !intent.getBooleanExtra(EXTRA_VOICE, false)) return;
        intent.removeExtra(EXTRA_VOICE);
        pendingVoice = true;
        showOverLock(true);
    }

    void showOverLock(boolean on) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(on);
            setTurnScreenOn(on);
        } else if (on) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
    }

    /** Ouverte par l'alarme : s'affiche par-dessus l'écran verrouillé et allume l'écran. */
    private void wakeIfAlarm(Intent intent) {
        if (intent == null || !intent.getBooleanExtra(AlarmService.EXTRA_ALARM, false)) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
    }
}
