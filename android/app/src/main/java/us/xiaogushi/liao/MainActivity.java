package us.xiaogushi.liao;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Rect;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.*;
import androidx.webkit.*;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.android.material.button.MaterialButton;
import com.journeyapps.barcodescanner.*;
import org.json.*;
import java.util.*;
import java.util.concurrent.*;
import us.xiaogushi.liao.update.AppUpdater;

public class MainActivity extends AppCompatActivity implements ConnectionScreen.Actions {
    private final ExecutorService io = Executors.newFixedThreadPool(3);
    private final Handler ui = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private SharedPreferences prefs;
    private ConnectionScreen form;
    private WebView page;
    private WebUpdates webUpdates;
    private RoomChrome chrome;
    private Room room, priorRoom;
    private volatile RoomCache media;
    private AppUpdater updater;
    private ShareInbox inbox;
    private boolean ready, resumed, transferring, checking;
    private int generation, account;
    private String token = "";
    private Intent notification;
    private long checkedAt;

    private final ActivityResultLauncher<ScanOptions> scanner = registerForActivityResult(new ScanContract(), result -> {
        if (form != null && result.getContents() != null) form.scanned(result.getContents());
    });
    private final ActivityResultLauncher<String> scanPermission = registerForActivityResult(new ActivityResultContracts.RequestPermission(), allowed -> {
        if (form == null) return;
        if (allowed) openScanner();
        else form.status("未开启相机权限，可从相册识码或手动输入地址",false);
    });
    private final ActivityResultLauncher<String> photo = registerForActivityResult(new ActivityResultContracts.GetContent(), uri -> {
        if (uri == null || form == null) return;
        ConnectionScreen target = form;
        io.execute(() -> {
            try {
                String text = ConnectionScreen.decode(this, uri);
                runOnUiThread(() -> { if (form == target) target.scanned(text); });
            } catch (Exception e) { runOnUiThread(() -> target.status("未识别到二维码，请换一张清晰的图片",false)); }
        });
    });
    private final ActivityResultLauncher<String> notices = registerForActivityResult(new ActivityResultContracts.RequestPermission(), allowed -> {
        if (allowed) receive(true); else toast("未开启系统通知");
    });

    @Override protected void onCreate(Bundle state) {
        SplashScreen.installSplashScreen(this);
        super.onCreate(state);
        prefs = getSharedPreferences("rooms", MODE_PRIVATE);
        inbox = new ShareInbox(this);
        updater = new AppUpdater(this);
        chrome = new RoomChrome(this);
        root = new FrameLayout(this);
        WindowCompat.setDecorFitsSystemWindows(getWindow(),false);
        ViewCompat.setOnApplyWindowInsetsListener(root,(view,insets) -> {
            var bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(bars.left,bars.top,bars.right,bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(root);
        getOnBackPressedDispatcher().addCallback(this,new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(root);
                if (insets != null && insets.isVisible(WindowInsetsCompat.Type.ime())) {
                    WindowCompat.getInsetsController(getWindow(),root).hide(WindowInsetsCompat.Type.ime());
                    return;
                }
                WebView view = page;
                if (view == null) {
                    if (form != null && room != null) mount(room,false);
                    else moveTaskToBack(true);
                    return;
                }
                if (!ready) { settings(); return; }
                view.evaluateJavascript("typeof window.changLiaoBack==='function' && window.changLiaoBack()", consumed -> {
                    if (view == page && !"true".equals(consumed)) moveTaskToBack(true);
                });
            }
        });
        handleIncoming(getIntent());
        String current = prefs.getString("current","");
        if (current.isEmpty()) manage("");
        else resumeRoom(current);
    }

    private void handleIncoming(Intent intent) {
        if (intent == null) return;
        if ("open-message".equals(intent.getAction())) notification = intent;
        if (Intent.ACTION_SEND.equals(intent.getAction()) || Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            inbox.receive(intent);
            setIntent(new Intent(this, MainActivity.class));
        }
        deliver();
    }

    @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); handleIncoming(intent); }
    private void deliver() {
        if (!ready || account == 0 || !resumed || page == null || !active(page)) return;
        inbox.deliver(page,room.origin);
        if (notification != null) {
            int channel = notification.getIntExtra("channel",0), message = notification.getIntExtra("message",0);
            if (channel > 0 && message > 0 && notification.getIntExtra("account",0) == account
                && room.origin.equals(notification.getStringExtra("origin")))
                page.evaluateJavascript("window.changLiaoOpen && window.changLiaoOpen(" + account + "," + channel + "," + message + ")",null);
            notification = null;
        }
    }

    private void disposePage() {
        generation++;
        if (webUpdates != null) { webUpdates.close(); webUpdates = null; }
        media = null;
        ready = checking = transferring = false;
        if (page != null) {
            chrome.bind(null,null);
            page.stopLoading();
            root.removeAllViews();
            page.destroy();
            page = null;
        }
    }
    private void manage(String status) {
        disposePage();
        root.removeAllViews();
        priorRoom = null;
        form = new ConnectionScreen(this,prefs.getString("current",""),prefs.getStringSet("rooms",Collections.emptySet()),this);
        root.addView(form);
        if (!status.isEmpty()) form.status(status,false);
    }
    // A saved room never displays the editor unless the user opens it.
    private void resumeRoom(String origin) {
        connectionState(origin, null);
        probe(origin, false);
    }

    private void connectionState(String origin, String error) {
        disposePage();
        form = null;
        root.removeAllViews();
        LinearLayout panel = new LinearLayout(this);
        panel.setGravity(Gravity.CENTER);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(18), dp(12), dp(18), dp(12));
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.drum);
        panel.addView(logo, dp(96), dp(96));
        TextView message = new TextView(this);
        message.setGravity(Gravity.CENTER);
        message.setTextSize(16);
        message.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        message.setText(error == null ? "正在连接聊天室…" : error);
        panel.addView(message);
        if (error == null) {
            ProgressBar pending = new ProgressBar(this);
            panel.addView(pending, dp(32), dp(32));
        } else {
            MaterialButton retry = new MaterialButton(this);
            retry.setText("重新连接");
            retry.setOnClickListener(v -> resumeRoom(origin));
            panel.addView(retry);
        }
        MaterialButton change = new MaterialButton(this, null, com.google.android.material.R.attr.materialButtonOutlinedStyle);
        change.setText("管理聊天室地址");
        change.setOnClickListener(v -> manage(""));
        if (error == null) {
            change.setVisibility(View.GONE);
            change.postDelayed(() -> change.setVisibility(View.VISIBLE), 1800);
        }
        panel.addView(change);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.addView(panel);
        root.addView(scroll);
    }

    @Override public void scan() {
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) openScanner();
        else scanPermission.launch(Manifest.permission.CAMERA);
    }
    private void openScanner() {
        scanner.launch(new ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE).setBeepEnabled(false)
                .setOrientationLocked(false).setPrompt("对准聊天室二维码"));
    }
    @Override public void album() { photo.launch("image/*"); }
    @Override public void forget(String origin) {
        new MaterialAlertDialogBuilder(this).setTitle("从地址列表移除？").setMessage(origin + "\n只移除快捷入口，保留身份校验和本机草稿。")
            .setNegativeButton("取消",null).setPositiveButton("移除",(d,i) -> {
                Set<String> saved = new LinkedHashSet<>(prefs.getStringSet("rooms",Collections.emptySet()));
                saved.remove(origin);
                var edit = prefs.edit().putStringSet("rooms",saved);
                if (prefs.getString("current","").equals(origin)) {
                    edit.remove("current");
                    room = null;
                    endSession();
                }
                edit.apply();
                manage("已移除地址");
            }).show();
    }
    @Override public void connect(String raw) {
        String origin;
        try { origin = Room.normalize(raw); }
        catch (RuntimeException e) { form.status("请填写有效域名或 IP，不包含路径、账号或参数",false); return; }
        if (origin.startsWith("http://") && !prefs.getStringSet("rooms",Collections.emptySet()).contains(origin)) {
            new MaterialAlertDialogBuilder(this).setTitle("使用未加密的连接？")
                .setMessage(origin + "\n账号、密码和消息可能被他人读取或篡改。仅在可信网络继续，建议使用 HTTPS。")
                .setPositiveButton("了解风险，继续",(d,i) -> probe(origin,false)).setNegativeButton("取消",null).show();
        } else probe(origin,!raw.contains("://"));
    }

    private void probe(String origin, boolean offerHttp) {
        int operation = ++generation;
        if (form != null) form.status("正在验证聊天室身份和版本",true);
        io.execute(() -> {
            try {
                Room found = Room.probe(origin,prefs.getString("pin:"+origin,""));
                runOnUiThread(() -> {
                    if (operation != generation || isDestroyed()) return;
                    if (room != null && !room.origin.equals(origin)) endSession();
                    mount(found,false);
                });
            } catch (Exception ex) {
                runOnUiThread(() -> {
                    if (operation != generation || isDestroyed()) return;
                    boolean identity = ex instanceof java.security.GeneralSecurityException;
                    String message = identity ? "服务器身份不匹配，已阻止连接" : "暂时无法连接，请检查网络或聊天室地址";
                    if (form == null) { connectionState(origin, message); return; }
                    form.status(message,false);
                    if (offerHttp && !identity) connect(origin.replaceFirst("^https:", "http:"));
                });
            }
        });
    }

    private boolean active(WebView web) {
        return page == web && room != null && (room.origin + "/").equals(web.getUrl());
    }

    @SuppressWarnings("SetJavaScriptEnabled")
    private WebView makeWeb() {
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);
        WebView web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setGeolocationEnabled(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString() + " ChangLiao/" + BuildConfig.VERSION_NAME + " ApkDownload/1");
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_BOUND,true);
        return web;
    }

    private void failedMount(String message) {
        if (priorRoom == null) { connectionState(room.origin, message); return; }
        Room previous = priorRoom;
        priorRoom = null;
        toast("新地址启动失败，已回到原地址");
        mount(previous,true);
    }
    private void mount(Room target, boolean fallback) {
        disposePage();
        room = target;
        int operation = generation;
        io.execute(() -> {
            try {
                WebAssets cache = new WebAssets(this,target.origin,fallback);
                runOnUiThread(() -> {
                    if (operation == generation && !isDestroyed()) showWeb(target,cache,fallback);
                });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    if (generation != operation) return;
                    if (fallback) failedMount("本机前端不可用，请检查应用完整性");
                    else mount(target,true);
                });
            }
        });
    }

    private void showWeb(Room target, WebAssets cache, boolean fallback) {
        form = null;
        String origin = target.origin;
        WebView web = page = makeWeb();
        webUpdates = new WebUpdates(cache, web, io, this::toast);
        root.removeAllViews();
        root.addView(web, new FrameLayout.LayoutParams(-1,-1));
        // Keep the remaining left edge and the entire right edge for Android back.
        web.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob) -> {
            int top = Math.max(0,(v.getHeight()-dp(200))/2);
            v.setSystemGestureExclusionRects(Collections.singletonList(new Rect(0,top,dp(24),top+dp(200))));
        });
        chrome.bind(web,origin);
        web.setWebChromeClient(chrome);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (request.isForMainFrame() && (!request.getUrl().toString().equals(origin + "/") || !"GET".equals(request.getMethod())))
                    return new WebResourceResponse("text/plain","utf-8",403,"Blocked",Collections.emptyMap(),null);
                if (!WebAssets.same(origin, request.getUrl())) return null;
                if ("/android-drum.png".equals(request.getUrl().getPath()))
                    return new WebResourceResponse("image/png", null, getResources().openRawResource(R.drawable.drum));
                WebResourceResponse incoming = inbox.intercept(request);
                if (incoming != null) return incoming;
                RoomCache scope = media;
                WebResourceResponse file = scope == null ? null : scope.intercept(request);
                return file == null ? cache.intercept(request) : file;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                Uri url = request.getUrl();
                if (url.toString().equals(origin + "/")) return false;
                if ("changliao://apply-update".equals(url.toString())) {
                    if (request.hasGesture() && active(view) && resumed && webUpdates != null && webUpdates.canApply())
                        resumeRoom(origin);
                    return true;
                }
                if ("changliao://settings".equals(url.toString())) {
                    if (request.hasGesture() && active(view) && resumed) settings();
                    return true;
                }
                if (WebAssets.same(origin,url) && url.getQueryParameter("token") != null) {
                    if (request.hasGesture()) exportFile(view,url.getEncodedPath(),url.getLastPathSegment());
                    return true;
                }
                if (request.hasGesture() && ("https".equals(url.getScheme()) || "http".equals(url.getScheme()))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,url).addCategory(Intent.CATEGORY_BROWSABLE)); }
                    catch (ActivityNotFoundException e) { toast("没有可用浏览器"); }
                }
                return true;
            }
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon) {
                if (!url.equals(origin+"/")) { view.stopLoading(); return; }
                ready = false;
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (active(view) && !ready) checkMounted(view);
            }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail details) {
                if (page == view) connectionState(origin,"页面已被系统回收，请重新连接");
                return true;
            }
        });
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web,"ChatHost",Collections.singleton(origin),(view,message,source,main,reply) -> {
                if (!main || !active(view) || !WebAssets.same(origin,source)) return;
                handleMessage(message.getData(),view);
            });
        }
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            toast("请更新 Android System WebView 以使用分享、通知和锁屏播放");
        }
        web.setDownloadListener((url,ua,disposition,mime,length) -> {
            Uri uri = Uri.parse(url);
            if (WebAssets.same(origin,uri)) exportFile(web,uri.getEncodedPath(),URLUtil.guessFileName(url,disposition,mime));
            else toast("请选择当前聊天室的附件下载");
        });
        web.loadUrl(origin + "/");
        ui.postDelayed(() -> {
            if (page != web || ready) return;
            if (fallback) { failedMount("页面启动失败，请更新 Android System WebView 或更换地址"); return; }
            io.execute(() -> {
                boolean previous;
                try { previous = cache.reject(); }
                catch (Exception error) {
                    android.util.Log.w("WebAssets", "Cannot save rollback state");
                    previous = false;
                }
                boolean retryPrevious = previous;
                runOnUiThread(() -> {
                    if (page != web || ready) return;
                    toast("页面未能启动，正在恢复可用版本");
                    mount(target, !retryPrevious);
                });
            });
        },18000);
    }

    private void exportFile(WebView view, String path, String fileName) {
        if (!resumed || !active(view) || account <= 0 || !RoomDownload.allowed(path)) {
            toast("暂不支持此下载链接");
            return;
        }
        String name = ShareInbox.sanitizeFileName(fileName);
        String origin = room.origin, credential = token;
        new MaterialAlertDialogBuilder(this).setTitle("保存到下载文件夹？").setMessage(name)
            .setNegativeButton("取消",null).setPositiveButton("保存",(dialog,which) -> {
                if (!active(view) || !credential.equals(token)) return;
                toast("正在下载");
                io.execute(() -> {
                    try {
                        RoomDownload.save(getContentResolver(),origin,path,credential,name);
                        runOnUiThread(() -> toast("已保存到下载文件夹"));
                    } catch (Exception error) { runOnUiThread(() -> toast("保存失败，请检查网络和可用空间")); }
                });
            }).show();
    }

    private void checkMounted(WebView view) {
        view.evaluateJavascript("!!document.querySelector('#app[data-v-app]')", value -> {
            if (active(view) && !ready && "true".equals(value)) mounted();
        });
    }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private void handleMessage(String json, WebView view) {
        if (json == null || json.length() > 16384) return;
        try {
            JSONObject data = new JSONObject(json);
            switch (data.getString("action")) {
                case "settings": if (resumed) settings(); break;
                case "ready": mounted(); break;
                case "identity":
                    int id = data.getInt("account");
                    if (id == 0 && !data.optString("token").isEmpty()) break;
                    if (account > 0 && id != account) endSession();
                    account = id;
                    token = data.optString("token");
                    MessageService.channel = data.optInt("channel");
                    media = id > 0 ? new RoomCache(this,room.origin,id,MessageService.channel,token) : null;
                    if (id > 0) {
                        syncService();
                        deliver();
                        checkMigration();
                    }
                    break;
                case "download": exportFile(view,data.getString("path"),data.optString("name","附件")); break;
                case "storage":
                    RoomCache scope = media;
                    if (!resumed || scope == null || data.optInt("account") != account) return;
                    int requestId = data.getInt("request");
                    JSONArray selection = data.optJSONArray("remove");
                    io.execute(() -> {
                        JSONArray results = selection == null ? scope.list() : scope.remove(selection);
                        runOnUiThread(() -> {
                            if (scope == media && active(view))
                                view.evaluateJavascript("window.changLiaoStorage && window.changLiaoStorage(" + requestId + "," + results + ")",null);
                        });
                    });
                    break;
                case "stopPlayer": NativePlayerService.stop(this); break;
                case "play":
                    String url = room.origin + data.getString("path");
                    if (resumed && account > 0 && data.getString("path").matches("/api/(music/tracks/[0-9]+|books/[0-9]+/narration)/stream"))
                        NativePlayerService.play(this,url,data.optString("title","畅聊吧"),token, data.optLong("position",0));
                    break;
            }
        } catch (JSONException ex) { android.util.Log.w("Room","Ignored invalid page event"); }
    }
    private void mounted() {
        if (ready) return;
        ready = true;
        priorRoom = null;
        room.remember(prefs);
        if (webUpdates != null) webUpdates.check();
        checkedAt = 0;
        deliver();
        checkMigration();
    }

    private void checkMigration() {
        if (room == null || !ready || !resumed || checking || transferring || account <= 0 ||
            SystemClock.elapsedRealtime()-checkedAt < 60000 && checkedAt != 0) return;
        checkedAt = SystemClock.elapsedRealtime();
        Room current = room;
        if (current.key.isEmpty() || !Room.trustedTransport(current.origin)) return;
        checking = true;
        int id = account, operation = generation;
        String credential = token;
        io.execute(() -> {
            try {
                Room signed = Room.probe(current.origin,current.key);
                if (signed.next.isEmpty()) return;
                String pin = prefs.getString("pin:"+signed.next,current.key);
                if (!pin.equals(current.key)) throw new SecurityException();
                Room target = Room.probe(signed.next,current.key);
                if (!target.next.isEmpty()) throw new SecurityException();
                JSONObject identity = Room.json(target.origin+"/api/auth/me",credential).getJSONObject("account");
                JSONObject original = Room.json(current.origin+"/api/auth/me",credential).getJSONObject("account");
                int actor = original.getInt("actorId");
                if (identity.getInt("id") != id || original.getInt("id") != id || actor != identity.getInt("actorId"))
                    throw new SecurityException();
                runOnUiThread(() -> {
                    if (operation == generation && account == id && resumed && token.equals(credential)) transfer(current,target,id,actor);
                });
            } catch (Exception ex) {
                runOnUiThread(() -> { if (operation == generation) toast("新址验证未完成，继续使用原地址"); });
            } finally { runOnUiThread(() -> { if (operation == generation) checking = false; }); }
        });
    }

    private void transfer(Room prior, Room next, int id, int actor) {
        transferring = true;
        DraftTransfer transfer = new DraftTransfer(prior.origin,next.origin,id,actor);
        WebView helper = makeWeb();
        int operation = generation;
        helper.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return transfer.intercept(request);
            }
        });
        helper.loadUrl(transfer.url());
        ui.postDelayed(new Runnable() {
            int retries = 60;
            @Override public void run() {
                if (operation != generation || id != account || !resumed) { helper.destroy(); transferring = false; return; }
                helper.evaluateJavascript("window.transferDone || 0", result -> {
                    if (operation != generation) { helper.destroy(); return; }
                    if ("0".equals(result) && --retries > 0) { ui.postDelayed(this,250); return; }
                    helper.destroy();
                    transferring = false;
                    if ("1".equals(result) && id == account) {
                        toast("已验证新地址，正在切换");
                        endSession();
                        priorRoom = prior;
                        mount(next,false);
                    } else toast("草稿迁移未完成，继续使用原地址");
                });
            }
        },250);
    }

    private void endSession() {
        MessageService.stop(this);
        NativePlayerService.stop(this);
        media = null;
        account = 0;
        token = "";
    }
    private void syncService() {
        if (resumed && room != null && prefs.getBoolean("receive",false) && account > 0) {
            try { MessageService.start(this,room.origin,token,account); }
            catch (RuntimeException e) { toast("系统暂不允许启动后台通知"); }
        }
    }
    private void receive(boolean enabled) {
        prefs.edit().putBoolean("receive",enabled).apply();
        if (enabled) syncService(); else MessageService.stop(this);
        toast(enabled ? "已开启，登录后后台接收消息" : "已停止后台接收");
    }
    @Override public void settings() {
        boolean enabled = prefs.getBoolean("receive",false);
        String action = webUpdates == null ? "重新连接 / 应用新版页面" : webUpdates.menuTitle();
        String[] options = {"聊天室地址管理","添加透明桌面图标",action,enabled ? "关闭后台通知" : "开启后台通知",
            "自启动与省电设置","关于畅聊吧 · 检查更新","在系统中管理通知"};
        String details = room == null ? "" : "\n" + (room.origin.startsWith("http:") ? "未加密 · " : "") +
            room.origin.substring(room.origin.indexOf("://") + 3);
        new MaterialAlertDialogBuilder(this).setTitle("畅聊吧 " + BuildConfig.VERSION_NAME + details)
            .setItems(options,(dialog,index) -> {
                switch (index) {
                    case 0: manage(""); break;
                    case 1: DrumWidget.requestPin(this); break;
                    case 2:
                        if (room != null) resumeRoom(room.origin);
                        else toast("请先连接聊天室");
                        break;
                    case 3:
                        if (enabled) receive(false);
                        else if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                            notices.launch(Manifest.permission.POST_NOTIFICATIONS);
                        else receive(true);
                        break;
                    case 4:
                        new MaterialAlertDialogBuilder(this).setTitle("让消息及时送达")
                            .setMessage("在应用信息中允许通知和后台用电。如手机有自启动管理，请允许畅聊吧自启动。省电模式、强制停止或厂商清理仍可能中断接收。")
                            .setPositiveButton("打开应用信息",(d,i) -> system(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName()))))
                            .setNegativeButton("关闭",null).show();
                        break;
                    case 5: updater.showSettings(); break;
                    case 6: system(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName())); break;
                }
            }).setNegativeButton("关闭",null).show();
    }
    private void system(Intent intent) {
        try { startActivity(intent); } catch (ActivityNotFoundException ex) { toast("请在系统设置中打开应用信息"); }
    }
    private void toast(String msg) { Toast.makeText(this,msg,Toast.LENGTH_SHORT).show(); }
    private final Runnable periodic = new Runnable() {
        @Override public void run() {
            if (ready && resumed && webUpdates != null) webUpdates.check();
            checkMigration();
            ui.postDelayed(this,90000);
        }
    };
    @Override protected void onResume() {
        super.onResume();
        resumed = MessageService.visible = true;
        updater.onResume();
        if (page != null) page.onResume();
        syncService();
        deliver();
        ui.post(periodic);
    }
    @Override protected void onPause() {
        ui.removeCallbacks(periodic);
        resumed = MessageService.visible = false;
        if (page != null) page.onPause();
        super.onPause();
    }
    @Override public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (!resumed && level >= TRIM_MEMORY_BACKGROUND && page != null && !transferring) { disposePage(); }
    }
    @Override protected void onRestart() {
        super.onRestart();
        if (page == null && form == null && room != null && root.getChildCount() == 0) mount(room,false);
    }
    @Override protected void onDestroy() {
        disposePage();
        inbox.close();
        updater.close();
        io.shutdownNow();
        super.onDestroy();
    }
}
