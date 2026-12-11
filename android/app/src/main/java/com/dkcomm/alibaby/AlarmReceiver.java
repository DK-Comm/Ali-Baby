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
            ContextCompat.startForegroundService(context, new Intent(context, AlarmService.class).setAction(AlarmService.ACTION_RING));
        } else if (Intent.ACTION_BOOT_COMPLETED.equals(action)) {
            AlarmScheduler.restore(context);
        }
    }
}
