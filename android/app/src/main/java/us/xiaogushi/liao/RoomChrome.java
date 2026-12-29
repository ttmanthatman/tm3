package us.xiaogushi.liao;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.MediaStore;
import android.webkit.*;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.FileProvider;
import java.io.File;
import java.util.ArrayList;
import java.util.Collections;

/** Grants are scoped to one visible top-level room and one user interaction. */
final class RoomChrome extends WebChromeClient {
    private final AppCompatActivity host;
    private final ActivityResultLauncher<Intent> picker;
    private final ActivityResultLauncher<String[]> permissions;
    private ValueCallback<Uri[]> files;
    private PermissionRequest pending;
    private WebView current;
    private String origin;
    private Uri camera;
    private boolean capture;

    RoomChrome(AppCompatActivity host) {
        this.host = host;
        picker = host.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
            Uri[] selected = null;
            if (result.getResultCode() == Activity.RESULT_OK && valid()) {
                if (camera != null) selected = new Uri[]{camera};
                else {
                    Uri[] uris = FileChooserParams.parseResult(result.getResultCode(), result.getData());
                    ArrayList<Uri> accepted = new ArrayList<>();
                    if (uris != null) for (Uri uri : uris) if (uri != null && "content".equals(uri.getScheme())
                            && !(host.getPackageName()+".fileprovider").equals(uri.getAuthority())) accepted.add(uri);
                    if (!accepted.isEmpty()) selected = accepted.toArray(new Uri[0]);
                }
            }
            finish(selected);
        });
        permissions = host.registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), grants -> {
            boolean ok = valid() && !grants.containsValue(false);
            if (capture) {
                capture = false;
                if (ok) photo(); else finish(null);
            } else if (pending != null) {
                if (ok) pending.grant(pending.getResources()); else pending.deny();
                pending = null;
            }
        });
    }

    private boolean valid() { return current != null && (origin + "/").equals(current.getUrl()); }
    void bind(WebView view, String url) {
        if (pending != null) pending.deny();
        pending = null;
        finish(null);
        current = view;
        origin = url;
    }

    @Override public void onPermissionRequest(PermissionRequest request) {
        if (!valid() || pending != null || files != null || !WebAssets.same(origin, request.getOrigin())) {
            request.deny();
            return;
        }
        ArrayList<String> needs = new ArrayList<>();
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) needs.add(Manifest.permission.RECORD_AUDIO);
            else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) needs.add(Manifest.permission.CAMERA);
            else { request.deny(); return; }
        }
        pending = request;
        new AlertDialog.Builder(host).setTitle("允许使用相机或麦克风？")
            .setMessage(origin + " 请求使用" + (needs.contains(Manifest.permission.CAMERA) ? "相机" : "") +
                (needs.contains(Manifest.permission.RECORD_AUDIO) ? "麦克风" : ""))
            .setPositiveButton("允许一次", (d,w) -> { if (pending == request) permissions.launch(needs.toArray(new String[0])); })
            .setNegativeButton("拒绝", (d,w) -> deny(request)).setOnCancelListener(d -> deny(request)).show();
    }
    private void deny(PermissionRequest request) { if (pending == request) { pending = null; request.deny(); } }
    @Override public void onPermissionRequestCanceled(PermissionRequest request) { if (pending == request) pending = null; }
    @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> reply, FileChooserParams params) {
        if (!valid() || files != null || pending != null || view != current) { reply.onReceiveValue(null); return true; }
        files = reply;
        Intent choose = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
        String[] types = params.getAcceptTypes();
        if (types.length == 1 && types[0].matches("[a-z]+/[a-zA-Z0-9*.+-]+")) choose.setType(types[0]);
        new AlertDialog.Builder(host).setTitle("选择附件").setItems(new String[]{"相册或文件","拍照"}, (d,which) -> {
            if (which == 0) launch(choose);
            else if (host.checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) photo();
            else { capture = true; permissions.launch(new String[]{Manifest.permission.CAMERA}); }
        }).setOnCancelListener(d -> finish(null)).show();
        return true;
    }

    private void photo() {
        File dir = new File(host.getCacheDir(), "camera");
        try {
            java.nio.file.Files.createDirectories(dir.toPath());
            camera = FileProvider.getUriForFile(host,host.getPackageName()+".fileprovider",File.createTempFile("photo",".jpg",dir));
            launch(new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT,camera)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION));
        } catch (Exception ex) { finish(null); unavailable(); }
    }
    private void launch(Intent intent) {
        try { picker.launch(intent); }
        catch (ActivityNotFoundException e) { finish(null); unavailable(); }
    }
    private void unavailable() { android.widget.Toast.makeText(host,"设备上没有可用的相机或文件选择器",0).show(); }
    private void finish(Uri[] selection) {
        if (files != null) files.onReceiveValue(selection);
        files = null;
        camera = null;
        capture = false;
    }
}
