package io.github.klatsch187.derny;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import androidx.core.app.NotificationChannelCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Logger;

/**
 * Runs during a ride so that Android keeps Derny and its Bluetooth connections alive while
 * another app is in front. Its notification shows the current step and leads back to the ride.
 */
public class RideService extends Service {

    private static final String CHANNEL = "ride";
    private static final int ID = 1;
    private static boolean wanted = false;
    private static boolean running = false;

    @SuppressLint("MissingPermission") // without the permission Android just doesn't show the text
    static void show(Context context, String title, String text) {
        wanted = true;
        if (running) {
            NotificationManagerCompat.from(context).notify(ID, notification(context, title, text));
            return;
        }
        // Only allowed for apps that may use Bluetooth, and Android ends the app if it tries without.
        if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
        ) return;
        try {
            Intent start = new Intent(context, RideService.class).putExtra("title", title).putExtra("text", text);
            ContextCompat.startForegroundService(context, start);
        } catch (IllegalStateException e) {
            Logger.warn("Derny", "The ride can't run in the background: " + e.getMessage());
        }
    }

    static void stop(Context context) {
        wanted = false;
        // Android ends the app if a service is stopped before it got to show its notification.
        if (running) context.stopService(new Intent(context, RideService.class));
    }

    private static Notification notification(Context context, String title, String text) {
        Intent open = new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_ride)
            .setColor(0xFFF3DE24)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
            .setCategory(NotificationCompat.CATEGORY_WORKOUT)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .build();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        NotificationManagerCompat.from(this).createNotificationChannel(
            new NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW).setName("Current ride").build()
        );
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE : 0;
        ServiceCompat.startForeground(this, ID, notification(this, intent.getStringExtra("title"), intent.getStringExtra("text")), type);
        running = true;
        if (!wanted) stopSelf();
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
