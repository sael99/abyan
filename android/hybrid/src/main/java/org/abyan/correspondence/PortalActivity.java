package org.abyan.correspondence;

import android.Manifest;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.remoteconfig.FirebaseRemoteConfig;
import java.util.Collections;
import java.util.Set;
import org.abyan.correspondence.demo.MainActivity;

public final class PortalActivity extends MainActivity {
    static final String ORIGIN = "https://188.245.14.17";
    private FirebaseRemoteConfig config;
    private JavaScriptReplyProxy waiting;
    @Override public void onCreate(Bundle state) {
        if (FirebaseApp.initializeApp(this) != null) config = FirebaseRemoteConfig.getInstance();
        super.onCreate(state);
        if (config != null) {
            applyIcon();
            config.fetchAndActivate().addOnSuccessListener(this, changed -> applyIcon());
        }
    }
    private void applyIcon() {
        String variant = config.getString("launcher_icon");
        String selected = "gold".equals(variant) ? ".Gold" : "mint".equals(variant) ? ".Mint" : ".Standard";
        setLauncherEnabled(selected, true);
        for (String alias : new String[]{".Standard", ".Gold", ".Mint"}) {
            if (!alias.equals(selected)) setLauncherEnabled(alias, false);
        }
    }
    private void setLauncherEnabled(String alias, boolean enabled) {
        ComponentName component = new ComponentName(this, getPackageName() + alias);
        PackageManager pm = getPackageManager();
        int state = enabled ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
        if (pm.getComponentEnabledSetting(component) != state)
            pm.setComponentEnabledSetting(component, state, PackageManager.DONT_KILL_APP);
    }
    private String notificationUrl(Intent intent) {
        Uri data = intent.getData();
        return data != null && data.toString().startsWith(ORIGIN + "/") ? data.toString() : null;
    }
    @Override protected String startUrl() {
        String notification = notificationUrl(getIntent());
        if (notification != null) return notification;
        String start = config == null ? "" : config.getString("start_section");
        return ORIGIN + ("operations".equals(start) ? "/operations/" : "correspondence".equals(start) ? "/correspondence/" : "/");
    }
    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (notificationUrl(intent) != null) web.loadUrl(notificationUrl(intent));
    }
    @Override protected void configureBridge(WebView view) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(view, "AbyanMobile", Collections.singleton(ORIGIN),
            (sender, message, origin, mainFrame, reply) -> {
                if (!mainFrame || !ORIGIN.equals(origin.toString()) || !"/push/".equals(Uri.parse(sender.getUrl() == null ? "" : sender.getUrl()).getPath())) return;
                String operation = message.getData();
                if (!"subscribe".equals(operation) && !"unsubscribe".equals(operation)) return;
                if (config == null) { reply.postMessage("unconfigured"); return; }
                if ("subscribe".equals(operation) && Build.VERSION.SDK_INT >= 33 &&
                    checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    if (waiting != null) { reply.postMessage("busy"); return; }
                    waiting = reply;
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 7);
                } else sendToken(reply);
            });
    }
    private void sendToken(JavaScriptReplyProxy reply) {
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(this, task ->
            reply.postMessage(task.isSuccessful() ? "token:" + task.getResult() : "unavailable"));
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results) {
        super.onRequestPermissionsResult(code,permissions,results);
        if (code != 7 || waiting == null) return;
        JavaScriptReplyProxy reply = waiting;
        waiting = null;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) sendToken(reply);
        else reply.postMessage("denied");
    }
}
