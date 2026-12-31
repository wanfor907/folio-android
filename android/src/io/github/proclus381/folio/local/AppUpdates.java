package io.github.proclus381.folio.local;

import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.Settings;
import java.io.File;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import org.json.JSONException;
import org.json.JSONObject;

final class AppUpdates {
    static final int PERMISSION = 13;
    private static boolean clearedAfterRestart;
    private final MainActivity activity;
    private final Consumer<String> send;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final File directory;
    // 任务与页面状态只在主线程切换。后台回调必须仍属于同一个请求。
    private UpdateSource request;
    private UpdateSource.Release release;
    private File apk;
    private boolean installing;
    private boolean waitingPermission;
    private boolean resumeInstall;
    private boolean closed;

    AppUpdates(MainActivity activity, Consumer<String> send) {
        this.activity = activity;
        this.send = send;
        directory = new File(activity.getCacheDir(), "folio-updates");
        worker.execute(() -> clearAfterRestart(directory));
    }

    // 只清理上个进程留下的下载。其他窗口必须等到首轮清理结束才能新建文件。
    private static synchronized void clearAfterRestart(File directory) {
        if (clearedAfterRestart) return;
        clearedAfterRestart = true;
        File[] previous = directory.listFiles();
        if (previous == null) return;
        for (File file : previous) {
            if (file.getName().matches("update-[0-9]+\\.apk") && file.isFile()) file.delete();
        }
    }

    void command(String message) {
        if (closed || installing || waitingPermission) return;
        if ("update:cancel".equals(message)) {
            if (request != null) {
                request.cancel();
                request = null;
                emit("cancelled");
            }
        } else if (request == null) {
            if ("update:check".equals(message)) check();
            else if ("update:download".equals(message) && release != null && apk == null) download(release);
            else if ("update:install".equals(message) && apk != null) install(true);
        }
    }

    private void check() {
        discard();
        release = null;
        UpdateSource source = request = new UpdateSource();
        emit("checking");
        worker.execute(() -> {
            try {
                String name = activity.getPackageName();
                long current = activity.getPackageManager().getPackageInfo(name, 0).getLongVersionCode();
                UpdateSource.Release latest = source.latest(name);
                activity.runOnUiThread(() -> {
                    if (request != source) return;
                    request = null;
                    if (latest.code > current) {
                        release = latest;
                        emit("available");
                    } else emit("current");
                });
            } catch (JSONException | PackageManager.NameNotFoundException e) {
                fail(source, "invalid");
            } catch (IOException | RuntimeException e) {
                fail(source, "network");
            }
        });
    }

    private void fail(UpdateSource source, String reason) {
        activity.runOnUiThread(() -> {
            if (request != source) return;
            request = null;
            if (!"download".equals(reason)) release = null;
            emit("error", reason, 0);
        });
    }

    private void download(UpdateSource.Release latest) {
        UpdateSource source = request = new UpdateSource();
        emit("downloading");
        worker.execute(() -> {
            File target;
            try {
                if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException();
                if (directory.getUsableSpace() < latest.size) throw new IOException();
                target = File.createTempFile("update-", ".apk", directory);
            } catch (IOException | SecurityException e) {
                fail(source, "storage");
                return;
            }
            try {
                boolean valid = source.download(latest, target, bytes -> activity.runOnUiThread(() -> {
                    if (request == source) emit("downloading", null, bytes);
                }));
                activity.runOnUiThread(() -> {
                    if (request == source) emit("verifying");
                });
                if (!valid || !UpdateInstaller.matches(activity, target, latest.code, latest.version)) {
                    target.delete();
                    fail(source, "verify");
                    return;
                }
                activity.runOnUiThread(() -> {
                    if (request != source) {
                        target.delete();
                        return;
                    }
                    request = null;
                    apk = target;
                    install(false);
                });
            } catch (IOException | RuntimeException e) {
                target.delete();
                fail(source, "download");
            }
        });
    }

    private void install(boolean userRequested) {
        resumeInstall = false;
        if (closed || installing || apk == null) return;
        if (!activity.hasWindowFocus()) {
            emit("ready");
            return;
        }
        try {
            if (!activity.getPackageManager().canRequestPackageInstalls()) {
                emit("permission");
                if (userRequested) {
                    waitingPermission = true;
                    Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                            Uri.parse("package:" + activity.getPackageName()));
                    activity.startActivityForResult(settings, PERMISSION);
                }
                return;
            }
        } catch (RuntimeException e) {
            waitingPermission = false;
            emit("error", "install", 0);
            return;
        }
        installing = true;
        emit("installing");
        File file = apk;
        UpdateSource.Release latest = release;
        worker.execute(() -> UpdateInstaller.install(activity, file, latest.code, latest.version, status -> {
            installing = false;
            if (closed) return;
            if (status == PackageInstaller.STATUS_SUCCESS) {
                discard();
                emit("installed");
            } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) {
                emit("cancelled");
            } else if (status == PackageInstaller.STATUS_FAILURE_INVALID) {
                discard();
                emit("error", "verify", 0);
            } else {
                emit("error", status == PackageInstaller.STATUS_FAILURE_STORAGE ? "storage" : "install", 0);
            }
        }));
    }

    // 从系统设置返回时重新向系统询问，不依赖厂商设置页的 resultCode。
    void permissionResult() {
        if (!waitingPermission) return;
        waitingPermission = false;
        resumeInstall = true;
        if (activity.hasWindowFocus()) onFocus();
    }

    void onFocus() {
        if (resumeInstall) install(false);
    }

    private void emit(String state) {
        emit(state, null, 0);
    }

    private void emit(String state, String reason, long received) {
        try {
            JSONObject body = new JSONObject().put("state", state).put("reason", reason)
                    .put("ready", apk != null).put("received", received);
            if (release != null) {
                body.put("version", release.version).put("size", release.size)
                        .put("zh-CN", release.zh).put("en", release.en);
            }
            send.accept("update:" + body);
        } catch (JSONException e) {
            send.accept("update:{\"state\":\"error\",\"reason\":\"invalid\"}");
        }
    }

    private void discard() {
        if (apk != null) apk.delete();
        apk = null;
    }

    void close() {
        closed = true;
        if (request != null) request.cancel();
        request = null;
        discard();
        worker.shutdown();
    }
}
