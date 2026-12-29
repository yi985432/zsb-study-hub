package com.huilu.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;

/**
 * Huilu Android shell.
 *
 * The entire UI is the shared offline PWA under assets/web (same files as huilu-pwa).
 * Persistence is NOT WebView localStorage: window.AndroidDB is a SQLite bridge, so the web
 * store adapter (store.js) reads/writes HuiluDb directly. That keeps web = IndexedDB and
 * Android = SQLite while sharing one UI.
 */
public class MainActivity extends AppCompatActivity {

    private static final String TAG = "Huilu";
    private static final String ASSET_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + ASSET_HOST + "/assets/web/index.html";

    private WebView webView;
    private FrameLayout root;
    private HuiluDb db;
    private boolean darkChrome = false;
    private ExecutorService httpExecutor;
    private ValueCallback<Uri[]> filePathCallback;
    private static final int FILE_CHOOSER_REQUEST_CODE = 1001;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        hideStatusBar();

        db = new HuiluDb(this);
        httpExecutor = Executors.newCachedThreadPool();
        // Debug builds expose the WebView to `adb forward` + chrome://inspect for verification.
        // Release builds never enable remote debugging.
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#F1ECE2"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#F1ECE2"));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        // Real container padding: edge-to-edge drawing behind system bars, content kept clear.
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, windowInsets) -> {
            Insets system = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            view.setPadding(system.left, system.top, system.right, Math.max(system.bottom, ime.bottom));
            return WindowInsetsCompat.CONSUMED;
        });

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new Bridge(), "AndroidDB");

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .setDomain(ASSET_HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (ASSET_HOST.equals(uri.getHost())) {
                    return false;
                }
                openExternal(uri);
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.d(TAG, message.message() + " @" + message.lineNumber());
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams fileChooserParams) {
                if (filePathCallback != null) {
                    try { filePathCallback.onReceiveValue(null); } catch (Exception ignored) {}
                    filePathCallback = null;
                }
                filePathCallback = callback;
                Intent intent = null;
                try {
                    intent = fileChooserParams != null ? fileChooserParams.createIntent() : null;
                } catch (Exception ignored) {
                    intent = null;
                }
                if (intent == null) {
                    intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                }
                try {
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST_CODE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView == null) {
                    finish();
                    return;
                }
                // Let the web app close modals / leave practice / return to Today first.
                webView.evaluateJavascript(
                        "(function(){try{return (window.huiluBack && window.huiluBack()) ? 'handled' : 'exit';}catch(e){return 'exit';}})()",
                        value -> {
                            if (value == null || !value.contains("handled")) {
                                finish();
                            }
                        });
            }
        });

        applySystemBars(false);
        webView.loadUrl(START_URL);
    }

    private void applySystemBars(boolean dark) {
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(!dark);
        bars.setAppearanceLightNavigationBars(!dark);
        hideStatusBar();
    }

    /** 隐藏顶部系统状态栏（时间/电量等），保留底部导航栏；上滑可短暂呼出查看。 */
    private void hideStatusBar() {
        if (getWindow() == null) return;
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.statusBars());
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideStatusBar();
    }

    private void openExternal(Uri uri) {
        if (uri == null) {
            return;
        }
        String scheme = uri.getScheme();
        if (scheme == null) {
            return;
        }
        scheme = scheme.toLowerCase();
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            return;
        }
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
            // No browser installed; nothing else to do.
        }
    }

    private static String sanitizeFilename(String raw) {
        String name = raw == null ? "" : raw.trim();
        name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
        name = name.replaceAll("\\.+$", "");
        if (name.isEmpty() || ".".equals(name) || "..".equals(name)) {
            name = "huilu-export.txt";
        }
        if (name.length() > 96) {
            name = name.substring(0, 96);
        }
        return name;
    }

    private String saveExportFile(String filename, String mime, String content) {
        return saveExportBytes(filename, mime, (content == null ? "" : content).getBytes(StandardCharsets.UTF_8));
    }

    private String saveExportBytes(String filename, String mime, byte[] data) {
        JSONObject result = new JSONObject();
        try {
            byte[] payload = data == null ? new byte[0] : data;
            String safe = sanitizeFilename(filename);
            String mimeType = (mime == null || mime.trim().isEmpty()) ? "application/octet-stream" : mime.trim();
            String location;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Huilu");
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    throw new IllegalStateException("无法在下载目录创建文件");
                }
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    if (out == null) {
                        throw new IllegalStateException("无法打开输出流");
                    }
                    out.write(payload);
                    out.flush();
                }
                ContentValues done = new ContentValues();
                done.put(MediaStore.Downloads.IS_PENDING, 0);
                getContentResolver().update(uri, done, null, null);
                location = "下载/Huilu/" + safe;
            } else {
                File base = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (base == null) {
                    throw new IllegalStateException("外部存储不可用");
                }
                File dir = new File(base, "Huilu");
                if (!dir.exists() && !dir.mkdirs()) {
                    throw new IllegalStateException("无法创建导出目录");
                }
                File outFile = new File(dir, safe);
                try (FileOutputStream out = new FileOutputStream(outFile)) {
                    out.write(payload);
                    out.flush();
                }
                location = outFile.getAbsolutePath();
            }
            result.put("ok", true);
            result.put("location", location);
        } catch (Exception e) {
            try {
                result.put("ok", false);
                result.put("error", e.getMessage() == null ? e.toString() : e.getMessage());
            } catch (Exception ignored) {
                // JSONObject.put(String, Object) never throws for strings.
            }
        }
        return result.toString();
    }

    /**
     * Native HTTP/1.1 client for WebDAV (GET / PUT / MKCOL / PROPFIND / OPTIONS) and OpenAI-compatible calls.
     * Uses plain Socket / SSLSocket because Android's HttpURLConnection rejects non-standard methods
     * such as MKCOL with ProtocolException. Supports chunked responses, gzip fallback, redirects,
     * connect/read timeouts and TLS hostname verification. Runs off the UI thread.
     */
    private static String readHttpLine(InputStream in) throws Exception {
        ByteArrayOutputStream buf = new ByteArrayOutputStream(128);
        while (true) {
            int b = in.read();
            if (b == -1) {
                if (buf.size() == 0) return null;
                break;
            }
            if (b == '\n') break;
            if (b != '\r') buf.write(b);
            if (buf.size() > 65536) throw new Exception("HTTP 响应行过长");
        }
        return buf.toString(StandardCharsets.UTF_8.name());
    }

    private static byte[] readExact(InputStream in, int count) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(16, count));
        byte[] chunk = new byte[8192];
        int remaining = count;
        while (remaining > 0) {
            int n = in.read(chunk, 0, Math.min(chunk.length, remaining));
            if (n < 0) throw new Exception("HTTP 响应体提前结束");
            out.write(chunk, 0, n);
            remaining -= n;
        }
        return out.toByteArray();
    }

    private static void skipExact(InputStream in, int count) throws Exception {
        byte[] tmp = readExact(in, count);
        tmp = null;
    }

    private String performHttp(String method, String urlStr, String headersJson, String body) {
        return performHttp(method, urlStr, headersJson, body, 30000);
    }

    private String performHttp(String method, String urlStr, String headersJson, String body, int timeoutMs) {
        JSONObject result = new JSONObject();
        int safeTimeout = Math.max(3000, Math.min(timeoutMs <= 0 ? 30000 : timeoutMs, 120000));
        int connectTimeout = Math.min(15000, safeTimeout);
        try {
            String curMethod = (method == null || method.trim().isEmpty()) ? "GET" : method.trim().toUpperCase(Locale.US);
            if (!curMethod.matches("[A-Z]{3,20}")) throw new Exception("非法 HTTP 方法");
            String curBody = body == null ? "" : body;
            URL current = new URL(urlStr);
            int maxBodyBytes = 64 * 1024 * 1024;

            Map<String, String> baseHeaders = new LinkedHashMap<>();
            if (headersJson != null && !headersJson.trim().isEmpty()) {
                JSONObject hj = new JSONObject(headersJson);
                Iterator<String> it = hj.keys();
                while (it.hasNext()) {
                    String k = it.next();
                    String v = hj.optString(k, "");
                    if (k == null || k.isEmpty() || k.matches("(?i)host|connection|content-length|accept-encoding")) continue;
                    if (k.contains("\r") || k.contains("\n") || v.contains("\r") || v.contains("\n")) continue;
                    baseHeaders.put(k, v);
                }
            }

            for (int hop = 0; hop < 5; hop++) {
                String proto = current.getProtocol();
                if (!"http".equalsIgnoreCase(proto) && !"https".equalsIgnoreCase(proto)) {
                    throw new Exception("仅支持 http:// 或 https:// 地址");
                }
                String host = current.getHost();
                if (host == null || host.isEmpty()) throw new Exception("URL 缺少主机名");
                boolean isHttps = "https".equalsIgnoreCase(proto);
                int port = current.getPort() != -1 ? current.getPort() : (isHttps ? 443 : 80);
                String path = current.getPath();
                if (path == null || path.isEmpty()) path = "/";
                path = path.replace(" ", "%20");
                if (current.getQuery() != null) path = path + "?" + current.getQuery();

                Socket sock = null;
                try {
                    Socket raw = new Socket();
                    raw.connect(new InetSocketAddress(host, port), connectTimeout);
                    raw.setTcpNoDelay(true);
                    raw.setSoTimeout(safeTimeout);
                    if (isHttps) {
                        SSLSocketFactory ssf = (SSLSocketFactory) SSLSocketFactory.getDefault();
                        SSLSocket ssl = (SSLSocket) ssf.createSocket(raw, host, port, true);
                        ssl.setSoTimeout(safeTimeout);
                        ssl.startHandshake();
                        if (!HttpsURLConnection.getDefaultHostnameVerifier().verify(host, ssl.getSession())) {
                            try { ssl.close(); } catch (Exception ignored) {}
                            throw new Exception("HTTPS 证书域名不匹配：" + host);
                        }
                        sock = ssl;
                    } else {
                        sock = raw;
                    }

                    StringBuilder req = new StringBuilder();
                    req.append(curMethod).append(' ').append(path).append(" HTTP/1.1\r\n");
                    String hostHeader = ((isHttps && port == 443) || (!isHttps && port == 80)) ? host : (host + ":" + port);
                    req.append("Host: ").append(hostHeader).append("\r\n");
                    req.append("Connection: close\r\n");
                    req.append("Accept-Encoding: identity\r\n");
                    req.append("User-Agent: Huilu-Android/0.3.0\r\n");
                    for (Map.Entry<String, String> e : baseHeaders.entrySet()) {
                        req.append(e.getKey()).append(": ").append(e.getValue()).append("\r\n");
                    }
                    byte[] payload = curBody.getBytes(StandardCharsets.UTF_8);
                    boolean sendBody = payload.length > 0 || (!"GET".equals(curMethod) && !"HEAD".equals(curMethod) && !"DELETE".equals(curMethod));
                    if (sendBody) {
                        req.append("Content-Length: ").append(payload.length).append("\r\n");
                    }
                    req.append("\r\n");

                    OutputStream out = new BufferedOutputStream(sock.getOutputStream());
                    out.write(req.toString().getBytes(StandardCharsets.ISO_8859_1));
                    if (sendBody && payload.length > 0) out.write(payload);
                    out.flush();

                    InputStream in = new BufferedInputStream(sock.getInputStream());
                    String statusLine = readHttpLine(in);
                    if (statusLine == null || statusLine.isEmpty()) throw new Exception("服务器无响应（连接被关闭）");
                    String[] parts = statusLine.split(" ", 3);
                    if (parts.length < 2 || !parts[0].startsWith("HTTP/")) throw new Exception("非法 HTTP 状态行：" + statusLine);
                    int status;
                    try { status = Integer.parseInt(parts[1].trim()); } catch (Exception e) { throw new Exception("非法状态码：" + statusLine); }

                    Map<String, String> respHeaders = new LinkedHashMap<>();
                    String line;
                    while ((line = readHttpLine(in)) != null && !line.isEmpty()) {
                        int colon = line.indexOf(':');
                        if (colon > 0) respHeaders.put(line.substring(0, colon).trim().toLowerCase(Locale.US), line.substring(colon + 1).trim());
                    }

                    byte[] respBytes = new byte[0];
                    if (status != 204 && status != 304 && !"HEAD".equals(curMethod) && !(status >= 100 && status < 200)) {
                        String te = respHeaders.get("transfer-encoding");
                        if (te == null) te = "";
                        String cl = respHeaders.get("content-length");
                        if (cl == null) cl = "";
                        ByteArrayOutputStream bos = new ByteArrayOutputStream();
                        if (te.toLowerCase(Locale.US).contains("chunked")) {
                            while (true) {
                                String sizeLine = readHttpLine(in);
                                if (sizeLine == null) break;
                                int semi = sizeLine.indexOf(';');
                                String hex = (semi >= 0 ? sizeLine.substring(0, semi) : sizeLine).trim();
                                if (hex.isEmpty()) continue;
                                long sz = Long.parseLong(hex, 16);
                                if (sz == 0) {
                                    String tl;
                                    while ((tl = readHttpLine(in)) != null && !tl.isEmpty()) { /* skip trailers */ }
                                    break;
                                }
                                if (bos.size() + sz > maxBodyBytes) throw new Exception("响应体过大");
                                bos.write(readExact(in, (int) sz), 0, (int) sz);
                                skipExact(in, 2); // CRLF after chunk
                            }
                        } else if (!cl.isEmpty()) {
                            long len = Long.parseLong(cl.trim());
                            if (len > maxBodyBytes) throw new Exception("响应体过大");
                            byte[] all = readExact(in, (int) len);
                            bos.write(all, 0, all.length);
                        } else {
                            byte[] buf = new byte[8192];
                            int n;
                            while ((n = in.read(buf)) != -1) {
                                if (bos.size() + n > maxBodyBytes) throw new Exception("响应体过大");
                                bos.write(buf, 0, n);
                            }
                        }
                        respBytes = bos.toByteArray();
                        String ce = respHeaders.get("content-encoding");
                        if (ce == null) ce = "";
                        if (ce.toLowerCase(Locale.US).contains("gzip") && respBytes.length > 2 && (respBytes[0] & 0xff) == 0x1f) {
                            try (java.util.zip.GZIPInputStream gz = new java.util.zip.GZIPInputStream(new java.io.ByteArrayInputStream(respBytes))) {
                                ByteArrayOutputStream gun = new ByteArrayOutputStream();
                                byte[] b = new byte[8192]; int gn;
                                while ((gn = gz.read(b)) != -1) gun.write(b, 0, gn);
                                respBytes = gun.toByteArray();
                            }
                        }
                    }

                    // Follow redirects (relative or absolute Location).
                    String location = respHeaders.get("location");
                    if (status >= 300 && status < 400 && location != null && !location.isEmpty()) {
                        current = new URL(current, location);
                        if ((status == 301 || status == 302 || status == 303) && !"GET".equals(curMethod) && !"HEAD".equals(curMethod)) {
                            curMethod = "GET";
                            curBody = "";
                        }
                        continue;
                    }

                    String bodyText = new String(respBytes, StandardCharsets.UTF_8);
                    boolean ok = status >= 200 && status < 300;
                    result.put("ok", ok);
                    result.put("status", status);
                    result.put("body", bodyText);
                    result.put("error", ok ? "" : "HTTP " + status);
                    return result.toString();
                } finally {
                    if (sock != null) {
                        try { sock.close(); } catch (Exception ignored) {}
                    }
                }
            }
            result.put("ok", false);
            result.put("status", 0);
            result.put("body", "");
            result.put("error", "重定向次数过多");
            return result.toString();
        } catch (Exception e) {
            try {
                String msg = e.getMessage() == null ? e.toString() : e.getMessage();
                if (e instanceof java.net.SocketTimeoutException) msg = "请求超时（服务器未在限定时间内返回数据）";
                result.put("ok", false);
                result.put("status", 0);
                result.put("body", "");
                result.put("error", msg);
            } catch (Exception ignored) {
                // Never let the bridge throw.
            }
        }
        return result.toString();
    }

    /** JS bridge exposed as window.AndroidDB. Called from WebView's JavaBridge thread. */
    private final class Bridge {

        @JavascriptInterface
        public String getItem(String key) {
            if (key == null) {
                return null;
            }
            return db.getValue(key, null);
        }

        @JavascriptInterface
        public boolean setItem(String key, String value) {
            if (key == null || value == null) {
                return false;
            }
            return db.setValue(key, value);
        }

        @JavascriptInterface
        public void removeItem(String key) {
            if (key != null) {
                db.removeValue(key);
            }
        }

        @JavascriptInterface
        public void clearAll() {
            db.clearAll();
        }

        @JavascriptInterface
        public long appendRevlog(String json) {
            if (json == null) {
                return 0;
            }
            return db.appendRevlog(json);
        }

        @JavascriptInterface
        public int countRevlog() {
            return db.countRevlog();
        }

        @JavascriptInterface
        public String getRevlog(int limit) {
            return db.getRevlog(limit);
        }

        @JavascriptInterface
        public long popRevlog() {
            return db.popRevlog();
        }

        @JavascriptInterface
        public boolean replaceRevlog(String jsonArray) {
            return db.replaceRevlog(jsonArray);
        }

        @JavascriptInterface
        public int deleteRevlogByEventIds(String eventIdsJson) {
            return db.deleteRevlogByEventIds(eventIdsJson);
        }

        @JavascriptInterface
        public String getItemsByPrefix(String prefix) {
            return db.getItemsByPrefix(prefix);
        }

        @JavascriptInterface
        public String httpRequest(String method, String url, String headersJson, String body) {
            return performHttp(method, url, headersJson, body);
        }

        @JavascriptInterface
        public void httpRequestAsync(final String reqId, final String method, final String url, final String headersJson, final String body, final int timeoutMs) {
            final ExecutorService exec = httpExecutor;
            if (exec == null || reqId == null) return;
            exec.submit(() -> {
                String raw = performHttp(method, url, headersJson, body, timeoutMs);
                final String jsCall = "window.__huiluHttpDone && window.__huiluHttpDone("
                        + JSONObject.quote(reqId) + "," + JSONObject.quote(raw) + ");";
                webView.post(() -> {
                    if (webView != null) {
                        try { webView.evaluateJavascript(jsCall, null); } catch (Exception ignored) {}
                    }
                });
            });
        }

        @JavascriptInterface
        public String getStorageInfo() {
            String mode = db.getReadableDatabase().isOpen() ? "sqlite" : "unavailable";
            return "{\"engine\":\"SQLite\",\"database\":\"huilu.db\",\"version\":1,\"mode\":\"" + mode + "\"}";
        }

        @JavascriptInterface
        public void setChrome(final boolean dark, final String background) {
            runOnUiThread(() -> {
                darkChrome = dark;
                int color = dark ? Color.parseColor("#141815") : Color.parseColor("#F1ECE2");
                if (background != null && background.matches("#[0-9a-fA-F]{6}")) {
                    try {
                        color = Color.parseColor(background);
                    } catch (Exception ignored) {
                        // Keep the fallback color.
                    }
                }
                if (root != null) {
                    root.setBackgroundColor(color);
                }
                if (webView != null) {
                    webView.setBackgroundColor(color);
                }
                applySystemBars(darkChrome);
            });
        }

        @JavascriptInterface
        public String saveFile(String filename, String mime, String content) {
            if (content == null) {
                content = "";
            }
            return saveExportFile(filename, mime, content);
        }

        @JavascriptInterface
        public String saveBytes(String filename, String mime, String base64) {
            try {
                byte[] data = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
                return saveExportBytes(filename, mime, data);
            } catch (Exception e) {
                try {
                    JSONObject err = new JSONObject();
                    err.put("ok", false);
                    err.put("error", "Base64 解码失败：" + e.getMessage());
                    return err.toString();
                } catch (Exception ignored) {
                    return "{\"ok\":false,\"error\":\"Base64 decode failed\"}";
                }
            }
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideStatusBar();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST_CODE) {
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null && data.getData() != null) {
                results = new Uri[]{ data.getData() };
            }
            if (filePathCallback != null) {
                try { filePathCallback.onReceiveValue(results); } catch (Exception ignored) {}
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onDestroy() {
        if (filePathCallback != null) {
            try { filePathCallback.onReceiveValue(null); } catch (Exception ignored) {}
            filePathCallback = null;
        }
        if (webView != null) {
            if (webView.getParent() instanceof ViewGroup) {
                ((ViewGroup) webView.getParent()).removeView(webView);
            }
            webView.destroy();
            webView = null;
        }
        if (db != null) {
            db.close();
            db = null;
        }
        if (httpExecutor != null) {
            httpExecutor.shutdownNow();
            httpExecutor = null;
        }
        super.onDestroy();
    }
}
