package us.xiaogushi.liao;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.text.TextUtils;
import android.util.Log;
import android.widget.Toast;

import androidx.core.content.ContextCompat;

import java.util.Locale;

/**
 * 后台音频播放前台服务（mediaPlayback）。调用入口只有静态 {@link #play} / {@link #stop}，
 * 全部逻辑收在本文件内。
 *
 * 不变式：
 * - 所有状态变化都发生在主线程（Service 回调、MediaSession 回调、MediaPlayer 监听均回到创建线程）。
 * - onStartCommand 无论哪种 action 都先 startForeground，满足 startForegroundService 的 5 秒规则。
 * - 不使用 setWakeMode/WakeLock（需要 WAKE_LOCK 权限，本项目未申请）。
 */
public final class NativePlayerService extends Service {

    private static final String TAG = "NativePlayerService";
    private static final String CHANNEL_ID = "native_player";
    private static final int NOTIFICATION_ID = 1101;
    private static final long TICK_MS = 1000L;
    private static final String DEFAULT_TITLE = "正在播放";

    public static final String ACTION_PLAY = "us.xiaogushi.liao.player.action.PLAY";
    public static final String ACTION_STOP = "us.xiaogushi.liao.player.action.STOP";
    public static final String ACTION_TOGGLE = "us.xiaogushi.liao.player.action.TOGGLE";
    private static final String EXTRA_URL = "url";
    private static final String EXTRA_TITLE = "title";

    private static final int REQ_LAUNCH = 0;
    private static final int REQ_TOGGLE = 1;
    private static final int REQ_STOP = 2;

    private final Handler handler = new Handler(Looper.getMainLooper());

    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;
    private MediaSession session;
    private MediaPlayer player;
    private BroadcastReceiver noisyReceiver;

    private long resumePosition;
    private String title;
    private boolean prepared;
    private boolean playing;
    private boolean holdingFocus;
    private boolean ducked;
    /** AUDIOFOCUS_LOSS_TRANSIENT 期间暂停，焦点恢复后自动续播。 */
    private boolean resumeOnFocusGain;
    /** AUDIOFOCUS_LOSS（持久）发生在 prepare 期间时，禁止 prepared 后自动开播。 */
    private boolean suppressAutoStart;

    /** 播放中每秒刷新 PlaybackState 与通知进度文本；暂停即停刷省电。 */
    private final Runnable ticker = new Runnable() {
        @Override public void run() {
            if (player == null || !playing) return;
            publishState(PlaybackState.STATE_PLAYING, 1f);
            updateNotification();
            handler.postDelayed(this, TICK_MS);
        }
    };

    private final AudioManager.OnAudioFocusChangeListener focusListener = this::onAudioFocusChange;

    private final class SessionCallback extends MediaSession.Callback {
        @Override public void onPlay() { togglePlayback(); }
        @Override public void onPause() { pausePlayback(false); }
        @Override public void onSeekTo(long pos) { seekTo(pos); }
        @Override public void onStop() { shutdownAndStop(); }
    }

    // ---- 静态 API（唯一对外入口） ----

    /**
     * 播放（重复调用 = 切歌）。url 必须是已校验、不含凭证的同源直链；
     * 调用方须处于前台（Android 12+ 后台启动前台服务会被系统拒绝，见 docs/android.md）。
     */
    public static void play(Context context, String url, String title, String bearer, long position) {
        if (context == null || TextUtils.isEmpty(url) || url.trim().isEmpty()) {
            Log.w(TAG, "play ignored: empty context or url");
            return;
        }
        Intent intent = new Intent(context, NativePlayerService.class)
            .setAction(ACTION_PLAY)
            .putExtra(EXTRA_URL, url).putExtra("position",position).putExtra("bearer",bearer)
            .putExtra(EXTRA_TITLE, title);
        context.startForegroundService(intent);
    }

    /** 停止并清理（也用于通知栏“关闭”）。服务未运行时不启动服务。 */
    public static void stop(Context context) {
        if (context == null) return;
        context.stopService(new Intent(context, NativePlayerService.class));
    }

    // ---- 生命周期 ----

    @Override
    public void onCreate() {
        super.onCreate();
        audioManager = (AudioManager) getApplicationContext().getSystemService(Context.AUDIO_SERVICE);
        focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build())
            .setOnAudioFocusChangeListener(focusListener, handler)
            .build();
        ensureChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        ensureChannel();
        ensureSession();
        // stop() 也可能经由 startForegroundService 送达，必须先入前台满足 5 秒规则，
        // 随后在 ACTION_STOP 分支里立即退出并移除通知。
        startForeground(NOTIFICATION_ID, buildNotification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        String action = intent == null ? null : intent.getAction();
        if (ACTION_PLAY.equals(action)) {
            handlePlay(intent);
        } else if (ACTION_TOGGLE.equals(action)) {
            togglePlayback();
        } else {
            shutdownAndStop(); // ACTION_STOP 或系统重启送达的 null intent
        }
        return START_NOT_STICKY; // 被杀后不自动重建，避免用空状态恢复播放
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        shutdown();
        super.onDestroy();
    }

    // ---- 播放控制 ----

    private void handlePlay(Intent intent) {
        String newUrl = intent.getStringExtra(EXTRA_URL);
        String newTitle = intent.getStringExtra(EXTRA_TITLE);
        if (TextUtils.isEmpty(newUrl) || newUrl.trim().isEmpty()) {
            Log.w(TAG, "handlePlay: empty url extra");
            failStop("播放地址无效，已停止");
            return;
        }
        resumePosition = intent.getLongExtra("position",0);
        title = TextUtils.isEmpty(newTitle) || newTitle.trim().isEmpty() ? DEFAULT_TITLE : newTitle.trim();

        releasePlayer(); // 切歌语义：释放旧实例重建
        prepared = false;
        playing = false;
        ducked = false;
        resumeOnFocusGain = false;
        suppressAutoStart = false;
        if (!requestAudioFocus()) { failStop("无法获取音频焦点"); return; }
        ensureNoisyReceiver();
        try {
            player = createPlayer();
            player.setDataSource(new RoomMedia(newUrl, intent.getStringExtra("bearer")));
            player.setOnPreparedListener(this::onPrepared);
            player.setOnCompletionListener(mp -> {
                if (mp == player) finishPlayback();
            });
            player.setOnErrorListener((mp, what, extra) -> {
                if (mp != player) return true;
                Log.e(TAG, "MediaPlayer error what=" + what + " extra=" + extra);
                failStop("音频播放失败，已停止");
                return true;
            });
            player.prepareAsync();
        } catch (Exception e) {
            // setDataSource 抛 IOException/IllegalArgument/IllegalState/Security 均走此分支
            Log.e(TAG, "setDataSource/prepareAsync failed", e);
            failStop("无法播放该音频，已停止");
            return;
        }

        if (session != null) {
            session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, 0L)
                .build());
        }
        publishState(PlaybackState.STATE_BUFFERING, 0f);
        updateNotification();
    }

    private MediaPlayer createPlayer() {
        MediaPlayer mp = new MediaPlayer();
        mp.setAudioAttributes(new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build());
        // 刻意不调用 setWakeMode：它需要 WAKE_LOCK 权限（manifest 未申请）。权衡见 docs/android.md。
        return mp;
    }

    private void onPrepared(MediaPlayer mp) {
        if (mp != player) return; // 已切歌或已停止
        prepared = true;
        if (resumePosition > 0) mp.seekTo(resumePosition, MediaPlayer.SEEK_CLOSEST);
        if (session != null) {
            session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, safeDuration())
                .build());
        }
        if (resumeOnFocusGain || suppressAutoStart) {
            // 准备期间焦点丢失：停在暂停态，等焦点恢复或用户手动播放
            publishState(PlaybackState.STATE_PAUSED, 0f);
            updateNotification();
            return;
        }
        startPlayback();
    }

    private void startPlayback() {
        if (player == null || !prepared) return;
        if (!holdingFocus && !requestAudioFocus()) return; // 暂停期间焦点被系统回收时补取
        player.start();
        playing = true;
        resumeOnFocusGain = false;
        suppressAutoStart = false;
        if (ducked) {
            player.setVolume(1f, 1f);
            ducked = false;
        }
        publishState(PlaybackState.STATE_PLAYING, 1f);
        updateNotification();
        scheduleTick();
    }

    private void pausePlayback(boolean resumeWhenFocusReturns) {
        if (player == null) return;
        try {
            player.pause();
        } catch (IllegalStateException e) {
            Log.w(TAG, "pause before prepared", e);
        }
        playing = false;
        resumeOnFocusGain = resumeWhenFocusReturns;
        handler.removeCallbacks(ticker);
        publishState(PlaybackState.STATE_PAUSED, 0f);
        updateNotification();
    }

    private void togglePlayback() {
        if (player == null || !prepared) return;
        if (playing) pausePlayback(false);
        else startPlayback();
    }

    private void seekTo(long pos) {
        if (player == null || !prepared) return;
        long duration = safeDuration();
        long target = duration > 0 ? Math.max(0L, Math.min(pos, duration)) : Math.max(0L, pos);
        player.seekTo((int) target);
        publishState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, playing ? 1f : 0f);
        updateNotification();
    }

    /** 单曲自然播完：不循环、不自动续播，清理后退出服务并移除通知（单曲模式语义）。 */
    private void finishPlayback() {
        shutdownAndStop();
    }

    /** 播放失败（URL 无效 / setDataSource 异常 / onError）：提示用户后清理退出。 */
    private void failStop(String message) {
        Toast.makeText(getApplicationContext(), message, Toast.LENGTH_SHORT).show();
        shutdownAndStop();
    }

    // ---- 音频焦点与设备事件 ----

    private boolean requestAudioFocus() {
        int result = audioManager.requestAudioFocus(focusRequest);
        holdingFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        return holdingFocus;
    }

    private void onAudioFocusChange(int change) {
        switch (change) {
            case AudioManager.AUDIOFOCUS_GAIN:
                if (ducked && player != null) player.setVolume(1f, 1f);
                ducked = false;
                if (resumeOnFocusGain) startPlayback(); // startPlayback 会清 resumeOnFocusGain
                break;
            case AudioManager.AUDIOFOCUS_LOSS:
                // 持久丢失：暂停且不自动恢复，留在暂停态由用户决定
                suppressAutoStart = true;
                pausePlayback(false);
                break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                pausePlayback(true);
                break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                ducked = true;
                if (player != null && playing) player.setVolume(0.1f, 0.1f);
                break;
            default:
                break;
        }
    }

    /** 拔耳机/断开蓝牙（AUDIO_BECOMING_NOISY）→ 暂停，避免外放打扰。 */
    private void ensureNoisyReceiver() {
        if (noisyReceiver != null) return;
        noisyReceiver = new BroadcastReceiver() {
            @Override public void onReceive(Context context, Intent intent) {
                pausePlayback(false);
            }
        };
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        ContextCompat.registerReceiver(this, noisyReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    // ---- MediaSession ----

    private void ensureSession() {
        if (session != null) return;
        session = new MediaSession(this, TAG);
        session.setCallback(new SessionCallback());
        session.setActive(true);
        publishState(PlaybackState.STATE_NONE, 0f);
    }

    private void publishState(int state, float speed) {
        if (session == null) return;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SEEK_TO
                | PlaybackState.ACTION_STOP)
            .setState(state, safePosition(), speed)
            .build());
    }

    // ---- 通知 ----

    private void ensureChannel() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "后台播放", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("音频后台播放控制通知");
        channel.setShowBadge(false);
        nm.createNotificationChannel(channel);
    }

    private Notification buildNotification() {
        String progress = prepared
            ? formatTime(safePosition()) + " / " + formatTime(safeDuration())
            : "缓冲中…";
        Notification.Builder builder = new Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_chat)
            .setContentTitle(title == null ? DEFAULT_TITLE : title)
            .setContentText(progress)
            .setShowWhen(false)
            .setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setOngoing(playing) // 播放中不可划掉；暂停态可划掉，deleteIntent 同 stop()
            .setContentIntent(launchIntent())
            .setDeleteIntent(actionIntent(ACTION_STOP, REQ_STOP))
            .addAction(new Notification.Action.Builder(
                Icon.createWithResource(this, playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play),
                playing ? "暂停" : "播放",
                actionIntent(ACTION_TOGGLE, REQ_TOGGLE)).build())
            .addAction(new Notification.Action.Builder(
                Icon.createWithResource(this, android.R.drawable.ic_menu_close_clear_cancel),
                "关闭",
                actionIntent(ACTION_STOP, REQ_STOP)).build());
        if (session != null) {
            builder.setStyle(new Notification.MediaStyle()
                .setMediaSession(session.getSessionToken())
                .setShowActionsInCompactView(0, 1));
        }
        return builder.build();
    }

    private void updateNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        // POST_NOTIFICATIONS 被拒时 notify 静默丢弃，不影响播放（见 docs/android.md）
        nm.notify(NOTIFICATION_ID, buildNotification());
    }

    private PendingIntent actionIntent(String action, int requestCode) {
        Intent intent = new Intent(this, NativePlayerService.class).setAction(action);
        return PendingIntent.getService(this, requestCode, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private PendingIntent launchIntent() {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch == null) return null;
        return PendingIntent.getActivity(this, REQ_LAUNCH, launch,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    // ---- 清理 ----

    private void shutdownAndStop() {
        shutdown();
        stopSelf();
    }

    private void shutdown() {
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
        if (holdingFocus && audioManager != null && focusRequest != null) {
            audioManager.abandonAudioFocusRequest(focusRequest);
            holdingFocus = false;
        }
        if (noisyReceiver != null) {
            try {
                unregisterReceiver(noisyReceiver);
            } catch (IllegalArgumentException e) {
                Log.w(TAG, "noisy receiver already unregistered", e);
            }
            noisyReceiver = null;
        }
        if (session != null) {
            try {
                session.setActive(false);
            } catch (Exception e) {
                Log.w(TAG, "session deactivate failed", e);
            }
            session.release();
            session = null;
        }
        stopForeground(STOP_FOREGROUND_REMOVE);
    }

    private void releasePlayer() {
        MediaPlayer current = player;
        player = null;
        prepared = false;
        playing = false;
        if (current == null) return;
        try {
            current.release();
        } catch (RuntimeException e) {
            Log.w(TAG, "player release failed", e);
        }
    }

    // ---- 小工具 ----

    private long safePosition() {
        if (player == null || !prepared) return 0L;
        int position = player.getCurrentPosition();
        return Math.max(0, position);
    }

    private long safeDuration() {
        if (player == null || !prepared) return 0L;
        int duration = player.getDuration();
        return duration > 0 ? duration : 0L;
    }

    private void scheduleTick() {
        handler.removeCallbacks(ticker);
        handler.postDelayed(ticker, TICK_MS);
    }

    private static String formatTime(long ms) {
        long totalSeconds = Math.max(0L, ms / 1000L);
        long hours = totalSeconds / 3600L;
        long minutes = (totalSeconds % 3600L) / 60L;
        long seconds = totalSeconds % 60L;
        return hours > 0
            ? String.format(Locale.US, "%d:%02d:%02d", hours, minutes, seconds)
            : String.format(Locale.US, "%02d:%02d", minutes, seconds);
    }
}
