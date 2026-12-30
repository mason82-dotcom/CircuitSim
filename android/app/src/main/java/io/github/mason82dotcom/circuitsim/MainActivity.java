package io.github.mason82dotcom.circuitsim;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Button;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.Toast;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.json.JSONObject;

public final class MainActivity extends ComponentActivity {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    static final String HOME = ORIGIN + "/assets/site/index.html";
    private static final int OPEN = 10, SAVE = 11, IMPORT = 12, ORIGINAL = 13, BACKUP = 14;
    private static final int MAX_IMPORT = 2 * 1024 * 1024;
    private static final int MAX_EXPORT = 32 * 1024 * 1024;
    WebView web;
    private ValueCallback<Uri[]> chooser;
    private byte[] pendingExport;
    private JavaScriptReplyProxy pendingReply;
    private final ExecutorService documentIO = Executors.newSingleThreadExecutor();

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
        // Keep content clear of the mandatory system bars (edge-to-edge since Android 15).
        // A WebView ignores its own padding, so the insets go to a container around it.
        android.widget.FrameLayout root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(0xff0b1119);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                // With edge-to-edge the window no longer resizes for the keyboard by itself.
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(bars.left,bars.top,bars.right,bars.bottom);
                // Consumed: otherwise the page adds env(safe-area-inset-bottom) on top of this padding.
                return WindowInsets.CONSUMED;
            } else v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        root.addView(web, new android.widget.FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        root.requestApplyInsets();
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
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                // A terminated renderer cannot be reused. Let the user decide when to restart.
                if(v.getParent() instanceof ViewGroup parent)parent.removeView(v);
                v.destroy();
                if(web==v){web=null;chooser=null;pendingReply=null;pendingExport=null;showRendererRecovery(detail.didCrash());}
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (local(r.getUrl())) return false;
                String target = r.getUrl().toString();
                // Only explicit user navigation from the wrapper may open these public references.
                if (r.isForMainFrame() && r.hasGesture() && HOME.equals(v.getUrl()) &&
                    ("https://www.voltsimulator.com/gallery/".equals(target) ||
                     "https://www.voltsimulator.com/circuits/555-timer-astable/".equals(target))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl()).addCategory(Intent.CATEGORY_BROWSABLE)); }
                    catch (android.content.ActivityNotFoundException e) { toast("Kein Browser verfügbar"); }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if(pendingReply!=null){cb.onReceiveValue(null);return true;}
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
                        String action = json.optString("action");
                        if (pendingReply != null || chooser != null) {
                            send(reply,"error","Dateivorgang bereits aktiv",null); return;
                        }
                        if ("import".equals(action) || "importOriginal".equals(action) || "importBackup".equals(action)) {
                            pendingReply=reply;
                            Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                                .setType("*/*").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            try { startActivityForResult(i,"importOriginal".equals(action)?ORIGINAL:"importBackup".equals(action)?BACKUP:IMPORT); }
                            catch(Exception e) { finishDocument("error","Dateiauswahl nicht verfügbar",null); }
                            return;
                        }
                        boolean raw = "exportOriginal".equals(action);
                        if (!raw && !"export".equals(action)) { send(reply,"error","Unbekannter Dateivorgang",null); return; }
                        String name = json.getString("name");
                        String mime = raw?"application/octet-stream":json.getString("mime");
                        if (!name.matches("[A-Za-z0-9._-]{1,100}") || (!raw && !(mime.equals("text/plain") || mime.equals("text/csv")))) {
                            send(reply,"error","Ungültiges Exportformat",null); return;
                        }
                        String data=json.getString("data");
                        if(raw && data.length()>((MAX_IMPORT+2)/3)*4){send(reply,"error","Originaldatei größer als 2 MiB",null);return;}
                        byte[] bytes = raw?android.util.Base64.decode(data,android.util.Base64.NO_WRAP):data.getBytes(StandardCharsets.UTF_8);
                        if(raw && (bytes.length==0 || bytes.length>MAX_IMPORT)){send(reply,"error","Originaldatei leer oder zu groß",null);return;}
                        if (bytes.length > MAX_EXPORT) { send(reply,"error","Export größer als 32 MiB",null); return; }
                        pendingReply=reply;
                        pendingExport = bytes;
                        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType(mime).putExtra(Intent.EXTRA_TITLE,name).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                        try { startActivityForResult(i,SAVE); }
                        catch(Exception e) { finishDocument("error","Speicherort nicht verfügbar",null); }
                    } catch (Exception e) { if(pendingReply==reply)finishDocument("error","Dateivorgang fehlgeschlagen",null); else send(reply,"error","Ungültige Anfrage",null); }
                });
        }
        getOnBackPressedDispatcher().addCallback(this,new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { handleBack(); }
        });
        web.loadUrl(HOME);
    }
    private void toast(String text) { Toast.makeText(this,text,Toast.LENGTH_SHORT).show(); }
    private void send(JavaScriptReplyProxy reply,String status,String message,String text) {
        if(!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER))return;
        try {
            JSONObject result=new JSONObject().put("status",status).put("message",message);
            if(text!=null)result.put("text",text);
            reply.postMessage(result.toString());
        } catch(Exception ignored) { /* Page may have been destroyed. */ }
    }
    private void finishDocument(String status,String message,String text) {
        JavaScriptReplyProxy reply=pendingReply;
        pendingReply=null;pendingExport=null;
        if(reply!=null && !isDestroyed())send(reply,status,message,text);
    }
    private byte[] readDocumentBytes(Uri uri,int limit) throws Exception {
        try(InputStream in=getContentResolver().openInputStream(uri);
            ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            if(in==null)throw new IllegalStateException("Keine Eingabedatei");
            byte[] buf=new byte[8192];int n;
            while((n=in.read(buf))!=-1) {
                if(out.size()+n>limit)throw new IllegalArgumentException("Datei größer als "+limit/(1024*1024)+" MiB");
                out.write(buf,0,n);
            }
            if(out.size()==0)throw new IllegalArgumentException("Datei ist leer");
            return out.toByteArray();
        }
    }
    private String readDocument(Uri uri,int limit) throws Exception {
        String text=StandardCharsets.UTF_8.newDecoder()
            .onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
            .decode(ByteBuffer.wrap(readDocumentBytes(uri,limit))).toString();
        if(text.startsWith("\uFEFF"))text=text.substring(1);
        if(text.trim().isEmpty())throw new IllegalArgumentException("Datei ist leer");
        return text;
    }
    private String readOriginal(Uri uri) throws Exception {
        byte[] bytes=readDocumentBytes(uri,MAX_IMPORT);
        String name="original.bin";
        try(android.database.Cursor cursor=getContentResolver().query(uri,
                new String[]{android.provider.OpenableColumns.DISPLAY_NAME},null,null,null)) {
            if(cursor!=null && cursor.moveToFirst() && !cursor.isNull(0)) {
                String candidate=cursor.getString(0);
                if(candidate!=null && !candidate.trim().isEmpty())name=candidate.substring(0,Math.min(255,candidate.length()));
            }
        }
        return new JSONObject().put("name",name)
            .put("base64",android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP)).toString();
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if(uri!=null && !"content".equals(uri.getScheme()))uri=null;
        if(request==OPEN && chooser!=null) {
            chooser.onReceiveValue(uri==null?null:new Uri[]{uri});chooser=null;
        } else if((request==SAVE || request==IMPORT || request==BACKUP || request==ORIGINAL) && pendingReply!=null) {
            if(uri==null){finishDocument("cancelled","Dateivorgang abgebrochen",null);return;}
            final Uri selected=uri; final byte[] bytes=pendingExport;
            documentIO.execute(()->{
                boolean reading=request==IMPORT||request==BACKUP||request==ORIGINAL;
                String status="ok",message=reading?"Datei gelesen":"Datei gespeichert",text=null;
                try {
                    if(request==IMPORT)text=readDocument(selected,MAX_IMPORT);
                    else if(request==BACKUP)text=readDocument(selected,MAX_EXPORT);
                    else if(request==ORIGINAL)text=readOriginal(selected);
                    else {
                        if(bytes==null)throw new IllegalStateException("Exportdaten fehlen");
                        try(OutputStream out=getContentResolver().openOutputStream(selected,"wt")) {
                            if(out==null)throw new IllegalStateException("Keine Ausgabedatei");
                            out.write(bytes);
                        }
                    }
                } catch(Exception e) {
                    android.util.Log.w("CircuitSimDocument","Document "+(reading?"read":"write")+" failed: "+e.getClass().getSimpleName());
                    status="error";message=e instanceof IllegalArgumentException?e.getMessage():"Datei konnte nicht "+(reading?"gelesen":"gespeichert")+" werden ("+e.getClass().getSimpleName()+")";
                }
                final String s=status,m=message,t=text;
                runOnUiThread(()->finishDocument(s,m,t));
            });
        }
    }
    private void showRendererRecovery(boolean crashed) {
        LinearLayout panel=new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        int pad=(int)(24*getResources().getDisplayMetrics().density);
        panel.setPadding(pad,pad,pad,pad);
        panel.setGravity(android.view.Gravity.CENTER);
        TextView text=new TextView(this);
        text.setText((crashed?"Simulationsansicht abgestürzt.":"Simulationsansicht vom System beendet.")+"\nDie letzte automatische Sicherung wird nach dem Neuladen angeboten. Gespeicherte Projekte bleiben im lokalen Speicher, sofern dieser intakt ist.");
        text.setTextSize(16);
        panel.addView(text);
        Button restart=new Button(this);restart.setText("CircuitSim neu laden");
        restart.setOnClickListener(v->recreate());panel.addView(restart);
        Button exit=new Button(this);exit.setText("Beenden");exit.setOnClickListener(v->finish());panel.addView(exit);
        setContentView(panel);
    }
    private void handleBack() {
        if(web==null){finish();return;}
        if(web.canGoBack())web.goBack();
        else new AlertDialog.Builder(this).setMessage("CircuitSim beenden? Die letzte automatische Sicherung wird beim nächsten Start angeboten.")
            .setNegativeButton("Abbrechen",null).setPositiveButton("Beenden",(d,w)->finish()).show();
    }
    @Override protected void onDestroy() {
        if(chooser!=null){chooser.onReceiveValue(null);chooser=null;}
        pendingExport=null;pendingReply=null;documentIO.shutdownNow();
        if(web!=null){web.stopLoading();web.destroy();web=null;}
        super.onDestroy();
    }
}
