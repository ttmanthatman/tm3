package us.xiaogushi.liao;

import android.app.Activity;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;

/** A single transparent home-screen target, independent of the launcher's icon mask. */
public final class DrumWidget extends AppWidgetProvider {
    static void requestPin(Activity activity) {
        AppWidgetManager manager = AppWidgetManager.getInstance(activity);
        ComponentName widget = new ComponentName(activity, DrumWidget.class);
        if (manager != null && manager.isRequestPinAppWidgetSupported()
                && manager.requestPinAppWidget(widget, null, null)) return;
        new MaterialAlertDialogBuilder(activity)
            .setTitle(R.string.widget_name)
            .setMessage("长按桌面空白处，打开小组件或桌面工具，找到畅聊吧，拖动透明图标到桌面。")
            .setPositiveButton("知道了", null).show();
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        Intent launch = Intent.makeMainActivity(new ComponentName(context, MainActivity.class));
        PendingIntent open = PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_IMMUTABLE);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.drum_widget);
        views.setOnClickPendingIntent(R.id.open_chat, open);
        manager.updateAppWidget(ids, views);
    }
}
