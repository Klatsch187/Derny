package io.github.klatsch187.derny;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import androidx.annotation.NonNull;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DernyPlugin.class);
        super.onCreate(savedInstanceState);
        // The app is dark, whatever the system is set to.
        EdgeToEdge.enable(this, SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT));
        // The ride screen is laid out to the pixel; larger system text would push numbers out of it.
        getBridge().getWebView().getSettings().setTextZoom(100);
    }

    private DernyPlugin derny() {
        return (DernyPlugin) getBridge().getPlugin("Derny").getInstance();
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        derny().onLeaving();
    }

    @Override
    public void onPictureInPictureModeChanged(boolean small, @NonNull Configuration newConfig) {
        super.onPictureInPictureModeChanged(small, newConfig);
        derny().onSmallChanged(small);
    }
}
