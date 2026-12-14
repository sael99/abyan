package org.abyan.correspondence;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

public final class PushService extends FirebaseMessagingService {
    @Override public void onNewToken(String token) { if(DevicePush.INSTANCE.allowed(this)) DevicePush.INSTANCE.enqueue(this); }
    @Override public void onMessageReceived(RemoteMessage message) {
        Map<String,String> data = message.getData();
        String kind = data.get("kind"), id = data.get("itemId");
        String path;
        boolean hasId = id != null && id.matches("[a-zA-Z0-9_-]{1,160}");
        if (kind == null || !DevicePush.accepts(this,kind,id,data.get("binding"))) return;
        switch (kind) {
            case "letter": path = "/correspondence/" + (hasId ? "?letter=" + id : ""); break;
            case "operations": path = "/operations/" + (hasId ? "incidents/" + id : ""); break;
            case "news": path = "/news" + (hasId ? "/" + id : ""); break;
            case "announcement": path = "/announcements" + (hasId ? "/" + id : ""); break;
            case "citizen": path = "/services/track" + (hasId ? "?reference=" + id : ""); break;
            case "test": path = "/push/"; break;
            default: return;
        }
        NotificationManager manager = getSystemService(NotificationManager.class);
        boolean isPublic="news".equals(kind)||"announcement".equals(kind);
        boolean urgent="operations".equals(kind)||"urgent".equals(data.get("priority"));
        String channel=urgent?"urgent_updates":isPublic?"public_news":"private_updates";
        NotificationChannel category=new NotificationChannel(channel,urgent?"التكليفات والمراسلات العاجلة":isPublic?"أخبار وإعلانات أبين":"تحديثات الحساب",urgent?NotificationManager.IMPORTANCE_HIGH:NotificationManager.IMPORTANCE_DEFAULT);
        category.enableVibration(urgent);
        manager.createNotificationChannel(category);
        boolean newsScreen=isPublic || "test".equals(kind);
        if(isPublic)FeedWorker.INSTANCE.refresh(this, retry -> kotlin.Unit.INSTANCE);
        Uri uri = Uri.parse(AbyanThemeKt.ORIGIN + path);
        Intent intent = "operations".equals(kind) ? new Intent(Intent.ACTION_VIEW, uri)
            : new Intent(this, newsScreen ? NewsActivity.class : ("citizen".equals(kind) ? CitizenActivity.class : StaffActivity.class)).setData(uri);
        if (!"citizen".equals(kind)) intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if(isPublic && hasId)intent.putExtra("article",id);
        PendingIntent open = PendingIntent.getActivity(this,0,intent,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification notification = new Notification.Builder(this,channel).setSmallIcon(R.drawable.notice)
            .setVisibility(isPublic?Notification.VISIBILITY_PUBLIC:Notification.VISIBILITY_PRIVATE)
            .setContentTitle(isPublic?data.get("title"):"منصة أبين").setContentText(isPublic?("news".equals(kind)?"أخبار المحافظة":"إعلانات المحافظة"):data.get("title")).setContentIntent(open).setAutoCancel(true).build();
        if ("letter".equals(kind)) notification.extras.putString("abyanAccount","staff");
        if ("citizen".equals(kind)) notification.extras.putString("abyanAccount","citizen:"+id);
        if ("operations".equals(kind)) notification.extras.putString("abyanAccount","operations");
        synchronized (DevicePush.class) {
            if (manager.areNotificationsEnabled() && DevicePush.accepts(this,kind,id,data.get("binding"))) {
                manager.notify(data.get("event"),1,notification);
            }
        }
    }
}
