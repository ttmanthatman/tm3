package us.xiaogushi.liao;

import android.app.*;
import android.content.*;
import android.os.*;
import androidx.core.app.NotificationCompat;
import org.json.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

/** Opt-in, credential held in process memory only. Never starts a WebView. */
public final class MessageService extends Service {
    private static final String LIVE = "live", GROUP = "channels", DIRECT = "direct";
    private static final int RUNNING = 1;
    static volatile boolean visible;
    static volatile int channel;
    private final ScheduledExecutorService executor = Executors.newSingleThreadScheduledExecutor();
    private final AtomicInteger generation = new AtomicInteger();
    private String session;
    private NotificationManager manager;
    private SharedPreferences prefs;

    static void start(Context context, String origin, String token, int account) {
        if (account <= 0 || token.isEmpty()) return;
        Intent intent = new Intent(context, MessageService.class).putExtra("origin", origin)
                .putExtra("token", token).putExtra("account", account);
        context.startForegroundService(intent);
    }
    static void stop(Context context) {
        context.stopService(new Intent(context, MessageService.class));
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        for (android.service.notification.StatusBarNotification item : notifications.getActiveNotifications()) {
            if ("chat".equals(item.getTag())) notifications.cancel(item.getTag(),item.getId());
        }
    }

    @Override public void onCreate() {
        super.onCreate();
        prefs = getSharedPreferences("rooms", MODE_PRIVATE);
        manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(LIVE, "后台接收状态", NotificationManager.IMPORTANCE_LOW));
        manager.createNotificationChannel(new NotificationChannel(GROUP, "频道消息", NotificationManager.IMPORTANCE_DEFAULT));
        manager.createNotificationChannel(new NotificationChannel(DIRECT, "私聊消息", NotificationManager.IMPORTANCE_HIGH));
    }
    private PendingIntent open(int room, int message, int account, String origin) {
        Intent show = new Intent(this, MainActivity.class).setAction("open-message")
                .putExtra("channel",room).putExtra("message",message).putExtra("account",account).putExtra("origin",origin);
        return PendingIntent.getActivity(this, room, show, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || "stop".equals(intent.getAction())) {
            prefs.edit().putBoolean("receive",false).apply();
            stopSelf();
            return START_NOT_STICKY;
        }
        String origin = intent.getStringExtra("origin"), token = intent.getStringExtra("token");
        int account = intent.getIntExtra("account", 0);
        PendingIntent stop = PendingIntent.getService(this, 0, new Intent(this, MessageService.class).setAction("stop"), PendingIntent.FLAG_IMMUTABLE);
        startForeground(RUNNING, new NotificationCompat.Builder(this,LIVE).setSmallIcon(R.drawable.ic_stat_chat)
                .setContentTitle("畅聊吧 · 后台接收已开启").setOngoing(true).setOnlyAlertOnce(true)
                .setContentIntent(open(0,0,account,origin)).addAction(0,"停止",stop).build());
        if (token != null && !token.equals(session)) {
            session = token;
            int id = generation.incrementAndGet();
            executor.execute(() -> receive(id, origin, token, account, 0));
        }
        return START_NOT_STICKY;
    }

    private void receive(int id, String origin, String token, int account, int failures) {
        if (generation.get() != id) return;
        String key = "cursor:" + origin + ":" + account;
        int cursor = prefs.getInt(key, -1), delay = visible ? 25 : 12;
        try {
            JSONObject data = Room.json(origin + "/api/android/events" + (cursor < 0 ? "" : "?after=" + cursor), token);
            JSONArray events = data.getJSONArray("events");
            for (int i=0; i<events.length(); i++) {
                if (generation.get() != id) return;
                JSONObject event = events.getJSONObject(i);
                int room = event.getInt("channelId"), message = event.getInt("id");
                if (message <= cursor || (visible && room == channel)) continue;
                boolean direct = event.getBoolean("direct");
                manager.notify("chat",room,new NotificationCompat.Builder(this,direct ? DIRECT : GROUP)
                        .setSmallIcon(R.drawable.ic_stat_chat).setContentTitle(direct ? "收到私聊消息" : "频道有新消息")
                        .setContentText("点按查看消息").setAutoCancel(true).setOnlyAlertOnce(true)
                        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                        .setContentIntent(open(room,message,account,origin)).build());
            }
            if (generation.get() != id) return;
            prefs.edit().putInt(key, data.getInt("cursor")).apply();
            failures = 0;
            if (events.length() == 50) delay = 1;
        } catch (Exception ex) {
            if (generation.get() != id) return;
            if (ex instanceof Room.Status && (((Room.Status)ex).code == 401 || ((Room.Status)ex).code == 403 || ((Room.Status)ex).code == 404)) {
                stopSelf();
                return;
            }
            delay = Math.min(180, 12 << Math.min(4, failures++));
        }
        int attempt = failures;
        if (generation.get() == id && !executor.isShutdown())
            executor.schedule(() -> receive(id, origin, token, account, attempt), delay, TimeUnit.SECONDS);
    }
    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public void onDestroy() {
        generation.incrementAndGet();
        executor.shutdownNow();
        session = null;
        super.onDestroy();
    }
}
