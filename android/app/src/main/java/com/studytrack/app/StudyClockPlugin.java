package com.studytrack.app;

import android.os.SystemClock;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Minimal native plugin exposing Android's monotonic SystemClock.elapsedRealtime().
 * Elapsed realtime continues ticking reliably during device sleep and is immune to
 * wall-clock adjustments. Requires zero Android permissions.
 */
@CapacitorPlugin(name = "StudyClock")
public class StudyClockPlugin extends Plugin {

    @PluginMethod
    public void getElapsedRealtime(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("elapsedMs", SystemClock.elapsedRealtime());
        call.resolve(ret);
    }
}
