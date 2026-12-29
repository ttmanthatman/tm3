package us.xiaogushi.liao;

import android.content.Context;
import android.graphics.*;
import android.text.InputType;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.widget.*;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.textfield.*;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import java.util.Set;

final class ConnectionScreen extends ScrollView {
    interface Actions {
        void connect(String raw);
        void scan();
        void album();
        void settings();
        void forget(String origin);
    }
    private final LinearLayout column;
    private final ImageView icon;
    private final TextInputEditText input;
    private final TextView message;
    private final MaterialButton connect;

    ConnectionScreen(Context context, String current, Set<String> history, Actions actions) {
        super(context);
        setFillViewport(true);
        setBackgroundResource(R.color.paper);
        column = new LinearLayout(context);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setGravity(Gravity.CENTER_HORIZONTAL | Gravity.CENTER_VERTICAL);
        column.setPadding(dp(24), dp(18), dp(24), dp(18));
        addView(column, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT));
        icon = new ImageView(context);
        icon.setImageResource(R.drawable.drum);
        column.addView(icon, dp(152), dp(152));
        TextView heading = label("畅聊吧", 29);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        heading.setTextColor(context.getColor(R.color.brand));
        label("连接你的聊天室", 16).setPadding(0, dp(6), 0, dp(20));
        TextInputLayout field = new TextInputLayout(context, null, com.google.android.material.R.attr.textInputOutlinedStyle);
        field.setHint("聊天室地址或 IP，可带端口");
        input = new TextInputEditText(field.getContext());
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setImeOptions(EditorInfo.IME_ACTION_GO);
        input.setText(current);
        field.setEndIconMode(TextInputLayout.END_ICON_CLEAR_TEXT);
        field.addView(input);
        column.addView(field, row());
        message = label("省略协议时优先使用 HTTPS", 13);
        message.setPadding(0, dp(8), 0, dp(10));
        message.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        connect = button("连接聊天室", false, () -> actions.connect(String.valueOf(input.getText())));
        column.addView(connect, row());
        input.setOnEditorActionListener((v,id,event) -> id == EditorInfo.IME_ACTION_GO && connect.performClick());
        LinearLayout tools = new LinearLayout(context);
        tools.addView(button("扫一扫", true, actions::scan), equal());
        tools.addView(new Space(context), dp(12), 1);
        tools.addView(button("相册识码", true, actions::album), equal());
        column.addView(tools, row());
        if (!history.isEmpty()) label("已保存的聊天室", 15).setPadding(0, dp(18), 0, dp(4));
        for (String origin : history) {
            LinearLayout line = new LinearLayout(context);
            MaterialButton select = button(origin, true, () -> actions.connect(origin));
            select.setAllCaps(false);
            select.setMaxLines(2);
            select.setEllipsize(android.text.TextUtils.TruncateAt.END);
            line.addView(select, equal());
            MaterialButton remove = button("移除", true, () -> actions.forget(origin));
            remove.setContentDescription("移除 " + origin);
            line.addView(remove);
            column.addView(line, row());
        }
        column.addView(button("应用设置与更新", true, actions::settings), row());
    }

    private LinearLayout.LayoutParams row() { return new LinearLayout.LayoutParams(-1, -2); }
    private LinearLayout.LayoutParams equal() { return new LinearLayout.LayoutParams(0, -2, 1); }
    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private TextView label(String s, int size) {
        TextView v = new TextView(getContext());
        v.setText(s);
        v.setTextSize(size);
        v.setGravity(Gravity.CENTER);
        column.addView(v, row());
        return v;
    }
    private MaterialButton button(String title, boolean outline, Runnable onClick) {
        MaterialButton button = new MaterialButton(getContext(), null, outline ?
            com.google.android.material.R.attr.materialButtonOutlinedStyle : com.google.android.material.R.attr.materialButtonStyle);
        button.setText(title);
        button.setMinHeight(dp(56));
        button.setOnClickListener(v -> onClick.run());
        return button;
    }
    @Override protected void onMeasure(int w, int h) {
        boolean compact = MeasureSpec.getSize(h) < dp(480);
        icon.setVisibility(compact ? GONE : VISIBLE);
        int pad = Math.max(0, (MeasureSpec.getSize(w) - dp(510)) / 2);
        setPadding(pad, 0, pad, 0);
        super.onMeasure(w, h);
    }
    void status(String text, boolean busy) {
        message.setText(text);
        connect.setEnabled(!busy);
        connect.setText(busy ? "正在验证…" : "连接聊天室");
    }
    void scanned(String text) {
        try {
            input.setText(Room.normalize(text));
            status("请核对扫码得到的地址，再连接", false);
        } catch (IllegalArgumentException ex) { status("二维码中没有可用的聊天室地址", false); }
    }
    static String decode(Context ctx, android.net.Uri uri) throws Exception {
        Bitmap bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(ctx.getContentResolver(), uri), (decoder, info, src) -> {
            decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            int edge = Math.max(info.getSize().getWidth(), info.getSize().getHeight());
            decoder.setTargetSampleSize(Math.max(1, (edge + 2047) / 2048));
        });
        int w = bitmap.getWidth(), h = bitmap.getHeight();
        int[] pixels = new int[w*h];
        bitmap.getPixels(pixels, 0, w, 0, 0, w, h);
        bitmap.recycle();
        return new com.google.zxing.qrcode.QRCodeReader().decode(new BinaryBitmap(
            new HybridBinarizer(new RGBLuminanceSource(w,h,pixels))), java.util.Collections.singletonMap(DecodeHintType.TRY_HARDER,true)).getText();
    }
}
