package org.abyan.correspondence.demo;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final int PICK_FILE = 1;
    protected WebView web;
    private LinearLayout error;
    private ValueCallback<Uri[]> pendingFile;
    private final Uri home = Uri.parse(BuildAddress.URL);

    private boolean isPlatform(Uri uri) {
        return home.getScheme().equals(uri.getScheme()) &&
            home.getHost().equals(uri.getHost()) && home.getPort() == uri.getPort();
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowFileAccessFromFileURLs(false);
        web.getSettings().setAllowUniversalAccessFromFileURLs(false);
        web.getSettings().setAllowContentAccess(false);
        configureBridge(web);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !isPlatform(request.getUrl());
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (isPlatform(Uri.parse(url))) onPlatformPageReady(view);
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError failure) {
                if (request.isForMainFrame()) showError();
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse failure) {
                if (request.isForMainFrame()) showError();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (view.getUrl() == null || !isPlatform(Uri.parse(view.getUrl()))) return false;
                if (pendingFile != null) pendingFile.onReceiveValue(null);
                pendingFile = callback;
                try {
                    startActivityForResult(params.createIntent(), PICK_FILE);
                } catch (ActivityNotFoundException e) {
                    pendingFile = null;
                    callback.onReceiveValue(null);
                }
                return true;
            }
        });
        error = new LinearLayout(this);
        error.setOrientation(LinearLayout.VERTICAL);
        error.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        error.setGravity(Gravity.CENTER);
        error.setPadding(32, 32, 32, 32);
        TextView message = new TextView(this);
        message.setText("تعذّر الاتصال بمنصة أبين. تحقق من اتصال الإنترنت ثم أعد المحاولة.");
        message.setTextSize(18);
        message.setGravity(Gravity.CENTER);
        error.addView(message);
        Button retry = new Button(this);
        retry.setText("إعادة المحاولة");
        retry.setOnClickListener(view -> loadHome());
        error.addView(retry);
        root.addView(error, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        loadHome();
    }

    private void loadHome() {
        error.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        web.loadUrl(startUrl());
    }

    protected String startUrl() { return BuildAddress.URL; }
    protected void configureBridge(WebView view) {}
    protected void onPlatformPageReady(WebView view) {}

    private void showError() {
        web.setVisibility(View.GONE);
        error.setVisibility(View.VISIBLE);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != PICK_FILE || pendingFile == null) return;
        Uri[] files = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
        if (files != null) {
            for (Uri file : files) {
                if (file == null || !"content".equals(file.getScheme())) {
                    files = null;
                    break;
                }
            }
        }
        ValueCallback<Uri[]> callback = pendingFile;
        pendingFile = null;
        callback.onReceiveValue(files);
    }

    @Override public void onBackPressed() {
        if (error.getVisibility() != View.VISIBLE && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (pendingFile != null) pendingFile.onReceiveValue(null);
        pendingFile = null;
        ((FrameLayout) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
