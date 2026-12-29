package us.xiaogushi.liao;

import android.os.SystemClock;
import android.util.Log;
import android.webkit.WebView;
import org.json.JSONObject;
import java.util.concurrent.Executor;
import java.util.function.Consumer;

/** Owned by one mounted page. The activity already pauses its periodic timer in the background. */
final class WebUpdates {
    private final WebAssets assets;
    private final WebView view;
    private final Executor io;
    private final Consumer<String> notice;
    private boolean running, closed;
    private long checkedAt;

    WebUpdates(WebAssets assets, WebView view, Executor io, Consumer<String> notice) {
        this.assets = assets;
        this.view = view;
        this.io = io;
        this.notice = notice;
    }

    void close() {
        closed = true;
        assets.close();
    }

    String menuTitle() {
        String next = assets.pendingVersion();
        return next.isEmpty() ? "重新连接 · 当前页面 v" + assets.version() : "应用已下载的页面 v" + next;
    }

    boolean canApply() { return !assets.pendingVersion().isEmpty(); }

    void check() {
        long now = SystemClock.elapsedRealtime();
        if (closed || running || (checkedAt != 0 && now - checkedAt < 15000)) return;
        checkedAt = now;
        running = true;
        io.execute(() -> {
            boolean downloaded = false;
            try {
                assets.confirm();
                downloaded = assets.refresh();
            } catch (Exception ex) {
                Log.i("WebAssets", "Keeping the last verified page: " + ex.getClass().getSimpleName());
            }
            boolean changed = downloaded;
            view.post(() -> {
                if (closed) return;
                running = false;
                String next = assets.pendingVersion();
                if (changed) notice.accept("聊天室页面 v" + next + " 已保存，下次启动自动使用");
                view.evaluateJavascript("window.dispatchEvent(new CustomEvent('changliao-web-update',{detail:" +
                    JSONObject.quote(next) + "}))", null);
            });
        });
    }
}
