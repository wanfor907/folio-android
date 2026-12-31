package io.github.proclus381.folio.local;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.function.LongConsumer;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

// 只访问本项目的正式发布。网页、电子书和远程清单都不能指定下载地址。
final class UpdateSource {
    private static final String REPO = "/wanfor907/folio-android/releases/";
    private static final String BASE = "https://github.com" + REPO;
    private static final int MAX_FEED = 65536;
    private static final long MAX_APK = 256L * 1024 * 1024;

    static final class Release {
        final String version;
        final long code;
        final long size;
        final byte[] digest;
        final JSONArray zh;
        final JSONArray en;

        Release(JSONObject data, String packageName) throws JSONException {
            if (!packageName.equals(data.get("package"))) throw new JSONException("package");
            version = data.getString("version");
            if (!version.matches("[0-9]{1,9}\\.[0-9]{1,9}\\.[0-9]{1,9}")) throw new JSONException("version");
            code = number(data, "code", Integer.MAX_VALUE);
            size = number(data, "size", MAX_APK);
            String hash = data.getString("sha256");
            if (!hash.matches("[0-9a-fA-F]{64}")) throw new JSONException("sha256");
            digest = new byte[32];
            for (int i = 0; i < digest.length; i++) {
                digest[i] = (byte) Integer.parseInt(hash.substring(i * 2, i * 2 + 2), 16);
            }
            zh = notes(data, "zh-CN");
            en = notes(data, "en");
            if (zh.length() != en.length()) throw new JSONException("notes");
        }

        private static long number(JSONObject data, String field, long max) throws JSONException {
            Object value = data.get(field);
            if (!(value instanceof Integer || value instanceof Long)) throw new JSONException(field);
            long number = ((Number) value).longValue();
            if (number < 1 || number > max) throw new JSONException(field);
            return number;
        }

        private static JSONArray notes(JSONObject data, String key) throws JSONException {
            JSONArray lines = data.getJSONArray(key);
            if (lines.length() == 0) throw new JSONException(key);
            for (int i = 0; i < lines.length(); i++) {
                Object line = lines.get(i);
                if (!(line instanceof String) || ((String) line).trim().isEmpty()) throw new JSONException(key);
            }
            return lines;
        }
    }

    private volatile boolean cancelled;
    private volatile HttpsURLConnection connection;

    void cancel() {
        cancelled = true;
        HttpsURLConnection current = connection;
        // 不让连接关闭时的网络等待卡住 WebView 主线程。
        if (current != null) new Thread(current::disconnect, "FolioCancelUpdate").start();
    }

    private void ensureActive() throws IOException {
        if (cancelled) throw new InterruptedIOException();
    }

    static boolean trusted(URL url) {
        if (!"https".equals(url.getProtocol()) || url.getUserInfo() != null ||
                (url.getPort() != -1 && url.getPort() != 443)) return false;
        String host = url.getHost();
        return ("github.com".equals(host) && url.getPath().startsWith(REPO))
                || "release-assets.githubusercontent.com".equals(host)
                || "objects.githubusercontent.com".equals(host)
                || "github-releases.githubusercontent.com".equals(host);
    }

    private HttpsURLConnection open(String path) throws IOException {
        URL url = new URL(BASE + path);
        for (int hops = 0; hops <= 5 && trusted(url); hops++) {
            ensureActive();
            HttpsURLConnection http = (HttpsURLConnection) url.openConnection();
            connection = http;
            http.setUseCaches(false);
            http.setConnectTimeout(15000);
            http.setReadTimeout(25000);
            http.setRequestProperty("Accept-Encoding", "identity");
            http.setRequestProperty("User-Agent", "Folio-Android");
            http.setInstanceFollowRedirects(false);
            ensureActive();
            int status = http.getResponseCode();
            if (status == 200) return http;
            String redirect = http.getHeaderField("Location");
            if (redirect == null || !(status == 301 || status == 302 || status == 303
                    || status == 307 || status == 308)) throw new IOException();
            url = new URL(url, redirect);
            http.disconnect();
        }
        throw new IOException();
    }

    private void disconnect() {
        if (connection != null) connection.disconnect();
        connection = null;
    }

    Release latest(String packageName) throws IOException, JSONException {
        try {
            HttpsURLConnection http = open("latest/download/folio-update.json");
            if (http.getContentLengthLong() > MAX_FEED) throw new JSONException("size");
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            try (InputStream in = http.getInputStream()) {
                byte[] buffer = new byte[4096];
                int count;
                while ((count = in.read(buffer)) != -1) {
                    ensureActive();
                    if (bytes.size() + count > MAX_FEED) throw new JSONException("size");
                    bytes.write(buffer, 0, count);
                }
            }
            return new Release(new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8)), packageName);
        } finally {
            disconnect();
        }
    }

    // 只下载检查时用户看到的那个版本，即使期间又发布了新版也不会改下另一份文件。
    boolean download(Release release, File file, LongConsumer progress) throws IOException {
        try {
            String version = release.version;
            HttpsURLConnection http = open("download/v" + version + "/Folio-" + version + ".apk");
            long length = http.getContentLengthLong();
            if (length >= 0 && length != release.size) return false;
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long total = 0;
            int last = 0;
            try (InputStream in = http.getInputStream(); FileOutputStream out = new FileOutputStream(file)) {
                byte[] buffer = new byte[65536];
                int count;
                while ((count = in.read(buffer)) != -1) {
                    ensureActive();
                    total += count;
                    if (total > release.size) return false;
                    out.write(buffer, 0, count);
                    digest.update(buffer, 0, count);
                    int percent = (int) (100 * total / release.size);
                    if (percent > last) {
                        last = percent;
                        progress.accept(total);
                    }
                }
            }
            return total == release.size && MessageDigest.isEqual(digest.digest(), release.digest);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        } finally {
            disconnect();
        }
    }
}
