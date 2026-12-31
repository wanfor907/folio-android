package io.github.proclus381.folio.local;

import android.content.Context;
import android.content.Intent;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

final class LibraryClient extends WebViewClient {
    // 固定书库的来源，升级时继续使用同一个 IndexedDB。资源已随 APK 安装，无需网页缓存。
    static final String ORIGIN = "https://appassets.androidplatform.net";
    static final String PAGE = ORIGIN + "/index.html?dev";
    private static final String FILES = "/.open/";
    // 沿用 Folio 桌面版的限制，唯一的内联脚本是上游 index.html 里的 importmap。
    private static final String POLICY =
            "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' "
            + "'sha256-hj9YLHtXa6XlhEuI0Piw3nIiX7fW9qt8Edtric8vsHM=';"
            + " worker-src 'self' blob:; style-src 'self' 'unsafe-inline';"
            + " img-src 'self' data: blob: https:; font-src 'self' data: blob:;"
            + " connect-src 'self' data: blob: https:; object-src 'none';"
            + " frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
    private final MainActivity activity;
    private final Context app;
    private final Map<String, Uri> documents = new ConcurrentHashMap<>();

    LibraryClient(MainActivity activity) {
        this.activity = activity;
        app = activity.getApplicationContext();
    }

    // 只给当前页面一次性读取用户选中文档的机会，不向脚本暴露系统 URI 或通用读取接口。
    String lend(Uri document) {
        String path = FILES + UUID.randomUUID();
        documents.put(path, document);
        return path;
    }

    void forget(String path) {
        documents.remove(path);
    }

    void clear() {
        documents.clear();
    }

    @Override public void onPageStarted(WebView view, String url, Bitmap icon) {
        activity.disconnect();
    }

    @Override public void onPageFinished(WebView view, String url) {
        if (PAGE.equals(url) && PAGE.equals(view.getUrl())) activity.connect();
    }

    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (request.isForMainFrame() && PAGE.equals(url.toString())) return false;
        if (request.isForMainFrame() && request.hasGesture()
                && "https".equals(url.getScheme()) && !"appassets.androidplatform.net".equals(url.getHost())) {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW, url).addCategory(Intent.CATEGORY_BROWSABLE));
            } catch (android.content.ActivityNotFoundException ignored) {
                activity.notice("没有可打开此链接的浏览器", "No browser is available to open this link.");
            }
        }
        return true;
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!"https".equals(uri.getScheme())) return missing();
        if (!"appassets.androidplatform.net".equals(uri.getHost())) {
            return request.isForMainFrame() ? missing() : null;
        }
        String path = uri.getPath();
        if (!"GET".equals(request.getMethod()) || uri.getPort() != -1 || path == null
                || !path.startsWith("/") || path.contains("\\") || path.contains("/..")
                || (request.isForMainFrame() && !PAGE.equals(uri.toString()))) return missing();
        try {
            if (path.startsWith(FILES)) {
                Uri file = documents.remove(path);
                if (file == null) return missing();
                InputStream stream = app.getContentResolver().openInputStream(file);
                return stream == null ? missing() : response("application/octet-stream", stream);
            }
            return response(mime(path), app.getAssets().open("web" + path, AssetManager.ACCESS_STREAMING));
        } catch (IOException | SecurityException | IllegalArgumentException e) {
            return missing();
        }
    }

    private static String mime(String name) {
        switch (name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
            case "html": return "text/html";
            case "js": case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "webmanifest": return "application/manifest+json";
            case "txt": return "text/plain";
            case "woff2": return "font/woff2";
            case "ttf": return "font/ttf";
            case "png": return "image/png";
            case "webp": return "image/webp";
            case "wasm": return "application/wasm";
            default: return "application/octet-stream";
        }
    }

    private static WebResourceResponse response(String mime, InputStream stream) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");
        headers.put("Content-Security-Policy", POLICY);
        return new WebResourceResponse(mime, mime.startsWith("text/") ? "UTF-8" : null, 200, "OK", headers, stream);
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
    }
}
