package dev.karim.pianotrial;

import android.app.Activity;
import android.content.ContentValues;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.webkit.WebViewAssetLoader;
import java.io.ByteArrayInputStream;
import java.io.OutputStream;
import java.util.Collections;

// A thin offline shell: the whole app is one HTML file plus its sample bank, served from the APK's
// assets over a secure origin so Web Audio, AudioWorklet and the WAV bridge all work without network.
public final class MainActivity extends Activity {
    private static final String TAG = "PianoRoom";
    private static final String HOST = WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String HOME = "https://" + HOST + "/assets/index.html";
    private WebView web;
    private final Saver saver = new Saver();

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(18, 16, 15));
        getWindow().setNavigationBarColor(Color.rgb(18, 16, 15));
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(18, 16, 15));
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setGeolocationEnabled(false);
        s.setSupportMultipleWindows(false);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !r.getUrl().toString().startsWith("https://" + HOST + "/assets/");
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri url = r.getUrl();
                if ("https".equals(url.getScheme()) && HOST.equals(url.getHost()) && url.getPath() != null
                        && url.getPath().startsWith("/assets/")) {
                    WebResourceResponse asset = loader.shouldInterceptRequest(url);
                    if (asset != null) return asset;
                    android.util.Log.e(TAG, "Asset missing: " + url);
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        });
        web.addJavascriptInterface(saver, "AndroidSave");
        setContentView(web);
        web.loadUrl(HOME);
    }

    @Override protected void onDestroy() {
        saver.abort();
        if (web != null) {
            web.removeJavascriptInterface("AndroidSave");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    // Writes a finished take straight into the phone's Downloads through MediaStore, so no storage
    // permission and no share sheet is needed. Chunked because a three-minute WAV is too big to hold
    // as one base64 string in the WebView bridge.
    private final class Saver {
        private OutputStream stream;
        private Uri target;

        @JavascriptInterface public synchronized String begin(String name, String mime) {
            abort();
            try {
                if (name == null || !name.matches("[A-Za-z0-9._-]{1,100}\\.wav") || !"audio/wav".equals(mime)) return "ERR format";
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                v.put(MediaStore.Downloads.MIME_TYPE, mime);
                v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                v.put(MediaStore.Downloads.IS_PENDING, 1);
                target = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (target == null) return "ERR target";
                stream = getContentResolver().openOutputStream(target);
                if (stream == null) { abort(); return "ERR stream"; }
                return "OK";
            } catch (Exception e) {
                abort();
                return "ERR begin";
            }
        }

        @JavascriptInterface public synchronized String chunk(String b64) {
            if (stream == null || b64 == null || b64.length() > 180000) return "ERR chunk";
            try {
                stream.write(Base64.decode(b64, Base64.NO_WRAP));
                return "OK";
            } catch (Exception e) {
                abort();
                return "ERR write";
            }
        }

        @JavascriptInterface public synchronized String end() {
            if (stream == null || target == null) return "ERR missing";
            try {
                stream.close();
                stream = null;
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.IS_PENDING, 0);
                if (getContentResolver().update(target, v, null, null) < 1) { abort(); return "ERR commit"; }
                target = null;
                return "OK";
            } catch (Exception e) {
                abort();
                return "ERR end";
            }
        }

        @JavascriptInterface public synchronized void abort() {
            try { if (stream != null) stream.close(); } catch (Exception ignored) { }
            stream = null;
            try { if (target != null) getContentResolver().delete(target, null, null); } catch (Exception ignored) { }
            target = null;
        }
    }
}
