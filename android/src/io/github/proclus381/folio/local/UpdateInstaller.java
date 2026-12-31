package io.github.proclus381.folio.local;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageInstaller.SessionParams;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.function.Consumer;

final class UpdateInstaller {
    // 只在主线程保留一次用户发起的安装。进程重建后不再弹出旧请求。
    private static UpdateInstaller active;
    private final Activity activity;
    private final int id;
    private final Consumer<Integer> result;
    private PendingIntent callback;

    private UpdateInstaller(Activity activity, int id, Consumer<Integer> result) {
        this.activity = activity;
        this.id = id;
        this.result = result;
    }

    private static Signature signer(PackageInfo info) {
        if (info.signingInfo == null || info.signingInfo.hasMultipleSigners()) return null;
        // 轮换历史的最后一项是当前签名，旧证书不能替代当前证书。
        Signature[] history = info.signingInfo.getSigningCertificateHistory();
        return history == null || history.length == 0 ? null : history[history.length - 1];
    }

    static boolean matches(Context context, File apk, long code, String version) {
        try {
            if (!apk.isFile() || apk.length() == 0 || !apk.getCanonicalPath().startsWith(
                    context.getCacheDir().getCanonicalPath() + File.separator)) return false;
            PackageManager manager = context.getPackageManager();
            String name = context.getPackageName();
            PackageInfo installed = manager.getPackageInfo(name, PackageManager.GET_SIGNING_CERTIFICATES);
            if (code <= installed.getLongVersionCode()) return false;
            PackageInfo update = manager.getPackageArchiveInfo(apk.getAbsolutePath(),
                    PackageManager.GET_SIGNING_CERTIFICATES);
            if (update == null || !name.equals(update.packageName) || code != update.getLongVersionCode()
                    || version == null || !version.equals(update.versionName)) return false;
            Signature current = signer(installed);
            return current != null && current.equals(signer(update));
        } catch (IOException | PackageManager.NameNotFoundException | RuntimeException e) {
            return false;
        }
    }

    // 后台完成复验和写入，返回后调用方即可清理下载文件。
    static void install(Activity activity, File apk, long code, String version, Consumer<Integer> result) {
        if (!matches(activity, apk, code, version)) {
            activity.runOnUiThread(() -> result.accept(PackageInstaller.STATUS_FAILURE_INVALID));
            return;
        }
        int sessionId = -1;
        try {
            PackageManager manager = activity.getPackageManager();
            if (!manager.canRequestPackageInstalls()) {
                activity.runOnUiThread(() -> result.accept(PackageInstaller.STATUS_FAILURE_BLOCKED));
                return;
            }
            PackageInstaller installer = manager.getPackageInstaller();
            long size = apk.length();
            SessionParams params = new SessionParams(SessionParams.MODE_FULL_INSTALL);
            params.setAppPackageName(activity.getPackageName());
            params.setSize(size);
            if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(SessionParams.USER_ACTION_REQUIRED);
            sessionId = installer.createSession(params);
            try (PackageInstaller.Session session = installer.openSession(sessionId);
                 FileInputStream input = new FileInputStream(apk);
                 OutputStream output = session.openWrite("base.apk", 0, size)) {
                byte[] buffer = new byte[65536];
                long written = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    output.write(buffer, 0, count);
                    written += count;
                }
                if (written != size) throw new IOException();
                session.fsync(output);
            }
            UpdateInstaller request = new UpdateInstaller(activity, sessionId, result);
            activity.runOnUiThread(request::commit);
        } catch (IOException | RuntimeException e) {
            if (sessionId >= 0) abandon(activity, sessionId);
            activity.runOnUiThread(() -> result.accept(PackageInstaller.STATUS_FAILURE));
        }
    }

    private boolean foreground() {
        return !activity.isFinishing() && !activity.isDestroyed() && activity.hasWindowFocus();
    }

    private void commit() {
        if (active != null || !foreground()) {
            abandon(activity, id);
            result.accept(PackageInstaller.STATUS_FAILURE_ABORTED);
            return;
        }
        active = this;
        try (PackageInstaller.Session session = activity.getPackageManager().getPackageInstaller().openSession(id)) {
            // 系统需填入状态和确认页，回调仅指向本应用未导出的接收器，并按会话隔离。
            Intent target = new Intent(activity, ResultReceiver.class).setAction(action(activity, id))
                    .putExtra(PackageInstaller.EXTRA_SESSION_ID, id);
            int flags = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
            callback = PendingIntent.getBroadcast(activity, id, target, flags);
            session.commit(callback.getIntentSender());
        } catch (IOException | RuntimeException e) {
            cancel(PackageInstaller.STATUS_FAILURE);
        }
    }

    private static String action(Context context, int id) {
        return context.getPackageName() + ".INSTALL_RESULT." + id;
    }

    private static void abandon(Context context, int id) {
        try {
            context.getPackageManager().getPackageInstaller().abandonSession(id);
        } catch (RuntimeException ignored) {
            // 系统可能已完成或移除了此会话。
        }
    }

    private void cancel(int status) {
        abandon(activity, id);
        finish(status);
    }

    private void finish(int status) {
        active = null;
        if (callback != null) callback.cancel();
        result.accept(status);
    }

    static void detach(Activity activity) {
        if (active != null && active.activity == activity) active.cancel(PackageInstaller.STATUS_FAILURE_ABORTED);
    }

    public static final class ResultReceiver extends BroadcastReceiver {
        @Override public void onReceive(Context context, Intent intent) {
            int id = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1);
            if (id < 0 || !action(context, id).equals(intent.getAction())) return;
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            UpdateInstaller request = active;
            if (request == null || request.id != id) {
                if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) abandon(context, id);
                return;
            }
            if (status != PackageInstaller.STATUS_PENDING_USER_ACTION) {
                request.finish(status);
                return;
            }
            if (!request.foreground()) {
                request.cancel(PackageInstaller.STATUS_FAILURE_ABORTED);
                return;
            }
            try {
                @SuppressWarnings("deprecation")
                Intent confirm = Build.VERSION.SDK_INT >= 33
                        ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class)
                        : intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (confirm == null) request.cancel(PackageInstaller.STATUS_FAILURE);
                else request.activity.startActivity(confirm);
            } catch (RuntimeException e) {
                request.cancel(PackageInstaller.STATUS_FAILURE);
            }
        }
    }
}
