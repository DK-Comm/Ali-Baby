package com.dkcomm.alibaby;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BottleAlarm")
public class AlarmPlugin extends Plugin {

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

    @PluginMethod
    public void cancel(PluginCall call) {
        AlarmScheduler.cancel(getContext());
        call.resolve();
    }

    /** Coupe la sonnerie en cours sans toucher à la prochaine alarme. */
    @PluginMethod
    public void stop(PluginCall call) {
        AlarmService.stop(getContext());
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("ringing", AlarmService.ringing);
        call.resolve(ret);
    }
}
