package io.github.mason82dotcom.circuitsim;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.Toast;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayInputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    static final String HOME = ORIGIN + "/assets/site/index.html";
    private static final int OPEN = 10, SAVE = 11;
    private static final int MAX_EXPORT = 32 * 1024 * 1024;
    WebView web;
    private ValueCallback<Uri[]> chooser;
    private byte[] pendingExport;

    private boolean local(Uri u) {
        return "https".equals(u.getScheme()) && "appassets.androidplatform.net".equals(u.getHost())
            && (u.getPort() == -1 || u.getPort() == 443) && u.getPath() != null
            && u.getPath().startsWith("/assets/site/");
    }
    private WebResourceResponse denied() {
        return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xff0b1119);
        // Keep content clear of mandatory Android 15 system bars.
        web.setOnApplyWindowInsetsListener((v, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                v.setPadding(bars.left,bars.top,bars.right,bars.bottom);
            } else v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(web);
        web.requestApplyInsets();
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                if (!local(r.getUrl())) return denied();
                WebResourceResponse response = loader.shouldInterceptRequest(r.getUrl());
                // Android's MIME map may not recognize ES module files.
                if (response != null && r.getUrl().getPath().endsWith(".mjs")) response.setMimeType("text/javascript");
                return response != null ? response : denied();
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !local(r.getUrl());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = cb;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(i, OPEN); }
                catch (Exception e) { chooser.onReceiveValue(null); chooser = null; toast("Dateiauswahl nicht verfügbar"); }
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest request) { request.deny(); }
        });
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(web, "CircuitSimNative",
                Collections.singleton(ORIGIN), (view,message,origin,isMainFrame,reply) -> {
                    if (!isMainFrame || !ORIGIN.equals(origin.toString()) || !local(Uri.parse(view.getUrl()))) return;
                    try {
                        JSONObject json = new JSONObject(message.getData());
                        if (!"export".equals(json.optString("action"))) return;
                        String name = json.getString("name");
                        String mime = json.getString("mime");
                        if (!name.matches("[A-Za-z0-9._-]{1,100}") || !(mime.equals("text/plain") || mime.equals("text/csv"))) {
                            toast("Ungültiges Exportformat"); return;
                        }
                        byte[] bytes = json.getString("data").getBytes(StandardCharsets.UTF_8);
                        if (bytes.length > MAX_EXPORT || pendingExport != null) { toast("Export zu groß oder bereits aktiv"); return; }
                        pendingExport = bytes;
                        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType(mime).putExtra(Intent.EXTRA_TITLE,name);
                        try { startActivityForResult(i,SAVE); }
                        catch(Exception e) { pendingExport=null; toast("Speicherort nicht verfügbar"); }
                    } catch (Exception e) { toast("Export fehlgeschlagen"); }
                });
        }
        web.loadUrl(HOME);
    }
    private void toast(String text) { Toast.makeText(this,text,Toast.LENGTH_SHORT).show(); }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if(request==OPEN && chooser!=null) {
            chooser.onReceiveValue(uri==null?null:new Uri[]{uri});chooser=null;
        } else if(request==SAVE) {
            byte[] bytes=pendingExport;pendingExport=null;
            if(uri!=null && bytes!=null) {
                try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")) {
                    if(out==null)throw new IllegalStateException("no output");
                    out.write(bytes);toast("Datei gespeichert");
                } catch(Exception e) { toast("Datei konnte nicht gespeichert werden"); }
            }
        }
    }
    @Override public void onBackPressed() {
        if(web.canGoBack())web.goBack();
        else new AlertDialog.Builder(this).setMessage("CircuitSim beenden? Ungespeicherte Schaltung geht verloren.")
            .setNegativeButton("Abbrechen",null).setPositiveButton("Beenden",(d,w)->finish()).show();
    }
    @Override protected void onDestroy() {
        if(chooser!=null){chooser.onReceiveValue(null);chooser=null;}
        pendingExport=null;
        if(web!=null){web.stopLoading();web.destroy();web=null;}
        super.onDestroy();
    }
}
