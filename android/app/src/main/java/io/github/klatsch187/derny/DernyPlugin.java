package io.github.klatsch187.derny;

import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import android.util.Rational;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.util.Locale;

/** What Derny needs from Android and a web page can't do. The web side is in src/native/index.ts. */
@CapacitorPlugin(name = "Derny")
public class DernyPlugin extends Plugin {

    private boolean riding = false;
    private TextToSpeech speech;

    /* ---------- the ride ---------- */

    @PluginMethod
    public void keepScreenOn(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getBridge().executeOnMainThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    /** A ride started or moved on to its next step. */
    @PluginMethod
    public void riding(PluginCall call) {
        String title = call.getString("title", "Derny");
        String text = call.getString("text", "");
        boolean devices = Boolean.TRUE.equals(call.getBoolean("devices", false));
        getBridge().executeOnMainThread(() -> {
            boolean first = !riding;
            riding = true;
            if (first) allowSmallWindow(true);
            // Without a connected device (the demo) Android doesn't allow the service, and it isn't needed.
            if (devices) RideService.show(getContext(), title, text);
            call.resolve();
        });
    }

    @PluginMethod
    public void rideOver(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            if (riding) allowSmallWindow(false);
            riding = false;
            RideService.stop(getContext());
            call.resolve();
        });
    }

    /* ---------- small window on top of other apps ---------- */

    private boolean canBeSmall() {
        return getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);
    }

    private PictureInPictureParams smallWindow(boolean automatic) {
        PictureInPictureParams.Builder b = new PictureInPictureParams.Builder().setAspectRatio(new Rational(16, 10));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) b.setAutoEnterEnabled(automatic).setSeamlessResizeEnabled(false);
        return b.build();
    }

    private void allowSmallWindow(boolean on) {
        if (canBeSmall()) getActivity().setPictureInPictureParams(smallWindow(on));
    }

    @PluginMethod
    public void popOut(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            if (canBeSmall()) getActivity().enterPictureInPictureMode(smallWindow(riding));
            call.resolve();
        });
    }

    /** The rider goes to another app. Android 12 and later shrink the window by themselves. */
    void onLeaving() {
        if (riding && canBeSmall() && Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            getActivity().enterPictureInPictureMode(smallWindow(true));
        }
    }

    void onSmallChanged(boolean small) {
        notifyListeners("small", new JSObject().put("small", small), true);
    }

    /* ---------- speech ---------- */

    @PluginMethod
    public void say(PluginCall call) {
        String text = call.getString("text", "");
        if (speech == null) {
            speech = new TextToSpeech(getContext(), (status) -> {
                if (status != TextToSpeech.SUCCESS) return;
                speech.setLanguage(Locale.US);
                speech.speak(text, TextToSpeech.QUEUE_FLUSH, null, "derny");
            });
        } else {
            speech.speak(text, TextToSpeech.QUEUE_FLUSH, null, "derny");
        }
        call.resolve();
    }

    /* ---------- files ---------- */

    /** Lets the rider choose where a file goes: Downloads, Drive and so on. */
    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            // With a specific type, Android would add its own ending to names like ride.fit.
            .setType("application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "derny"));
        startActivityForResult(call, intent, "onPlaceChosen");
    }

    @ActivityCallback
    private void onPlaceChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri place = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || place == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(place, "wt")) {
            out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            call.resolve(new JSObject().put("saved", true));
        } catch (Exception e) {
            Logger.error("Derny", "Saving failed", e);
            call.reject("The file could not be saved.");
        }
    }

    @Override
    protected void handleOnDestroy() {
        RideService.stop(getContext());
        if (speech != null) speech.shutdown();
        super.handleOnDestroy();
    }
}
