package io.github.proclus381.folio.local;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import java.io.BufferedOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayDeque;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class DocumentBridge extends WebMessagePort.WebMessageCallback {
    private static final int TREE = 11;
    static final int SAVE = 12;
    private static final Pattern BOOK = Pattern.compile(
            ".+\\.(pdf|epub|txt|text|md|markdown|xml|tei|json|json\\.gz)$", Pattern.CASE_INSENSITIVE);
    private final MainActivity activity;
    private final ContentResolver resolver;
    private final LibraryClient client;
    private final ExecutorService io;
    private final WebMessagePort port;
    private final AppUpdates updates;
    private volatile boolean closed;
    private Boolean systemDark;
    private boolean exporting;
    private long expected;
    // 输出流和已写入字节数只由同一个后台线程操作。
    private OutputStream output;
    private ParcelFileDescriptor descriptor;
    private long written;

    DocumentBridge(MainActivity activity, LibraryClient client, WebMessagePort port, ExecutorService io) {
        this.activity = activity;
        this.resolver = activity.getContentResolver();
        this.client = client;
        this.port = port;
        this.io = io;
        updates = new AppUpdates(activity, this::send);
        port.setWebMessageCallback(this);
    }

    private void send(String value) {
        activity.runOnUiThread(() -> {
            if (!closed) port.postMessage(new WebMessage(value));
        });
    }

    void updateDeviceAppearance(boolean dark) {
        if (systemDark != null && systemDark == dark) return;
        systemDark = dark;
        send(dark ? "system-appearance:dark" : "system-appearance:light");
    }

    @Override public void onMessage(WebMessagePort from, WebMessage message) {
        String value = message.getData();
        if (closed || value == null) return;
        if (value.startsWith("update:")) {
            updates.command(value);
        } else if (value.equals("folder")) {
            activity.showPicker(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), TREE);
        } else if (value.startsWith("save:") && !exporting) {
            try {
                JSONObject details = new JSONObject(value.substring(5));
                String name = details.getString("name").replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
                String lower = name.toLowerCase(Locale.ROOT);
                String mime = lower.endsWith(".pdf") ? "application/pdf"
                        : lower.endsWith(".zip") ? "application/zip" : null;
                expected = details.getLong("size");
                if (mime == null || expected <= 0) throw new JSONException("Invalid file");
                exporting = true;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(mime).putExtra(Intent.EXTRA_TITLE, name);
                if (!activity.showPicker(intent, SAVE)) result(SAVE, null);
            } catch (JSONException e) {
                send("failed");
            }
        } else if (exporting && value.startsWith("+")) {
            io.execute(() -> append(value));
        } else if (exporting && value.equals("abort")) {
            io.execute(() -> finish(false));
        } else if (value.matches("#[0-9a-fA-F]{6}")) {
            activity.setBarColor(Color.parseColor(value));
        } else if (value.matches("preferences:(en|zh-CN):(system|light|dark)")) {
            String[] fields = value.split(":", 3);
            activity.updatePreview(fields[1], fields[2]);
        }
    }

    void onFocus() {
        updates.onFocus();
    }

    boolean isExporting() {
        return exporting;
    }

    void result(int request, Uri uri) {
        if (request == AppUpdates.PERMISSION) updates.permissionResult();
        if (request == TREE && uri != null) open(uri, true);
        if (request != SAVE || !exporting) return;
        if (uri == null) {
            exporting = false;
            send("cancelled");
            return;
        }
        io.execute(() -> {
            try {
                descriptor = resolver.openFileDescriptor(uri, "w");
                if (descriptor == null) throw new IOException();
                output = new BufferedOutputStream(new ParcelFileDescriptor.AutoCloseOutputStream(descriptor));
                written = 0;
                send("next");
            } catch (IOException | RuntimeException e) {
                finish(false);
            }
        });
    }

    // 每次确认一段，网页收到回执才发下一段，大文件无须在 Java 堆中展开成一整条字符串。
    private void append(String message) {
        try {
            if (output == null || message.length() > 262145) throw new IOException();
            byte[] part = Base64.decode(message.substring(1), Base64.NO_WRAP);
            if (part.length == 0 || written + part.length > expected) throw new IOException();
            output.write(part);
            written += part.length;
            if (written == expected) {
                output.flush();
                finish(true);
            } else send("next");
        } catch (IOException | RuntimeException e) {
            finish(false);
        }
    }

    private void finish(boolean success) {
        // 失败时要求文档提供者丢弃未完成的数据，不能据一个返回 URI 直接删除用户的文件。
        if (!success && descriptor != null) {
            try {
                descriptor.closeWithError("Folio export interrupted");
            } catch (IOException | RuntimeException ignored) {}
        }
        descriptor = null;
        if (output != null) {
            try {
                output.close();
            } catch (IOException | RuntimeException e) {
                success = false;
            }
            output = null;
        }
        String status = success ? "saved" : "failed";
        activity.runOnUiThread(() -> {
            exporting = false;
            if (!closed) send(status);
        });
    }

    void open(Uri uri, boolean tree) {
        // 扫描文件夹也属于导入过程，结束之前先不显示启动更新提示。
        send("read-start");
        io.execute(() -> {
            JSONArray list = new JSONArray();
            try {
                if (tree) scan(uri, list);
                else {
                    String name = title(uri, "Book");
                    String type = resolver.getType(uri);
                    if (!BOOK.matcher(name).matches()) {
                        if ("application/pdf".equals(type)) name += ".pdf";
                        else if ("application/epub+zip".equals(type)) name += ".epub";
                        else if ("text/markdown".equals(type)) name += ".md";
                        else if ("text/plain".equals(type)) name += ".txt";
                        else throw new IOException();
                    }
                    include(list, uri, name);
                }
                if (!closed) {
                    send((tree ? "folder:" : "book:") + list);
                    return;
                }
            } catch (IOException | JSONException | RuntimeException e) {
                send("read-error");
            }
            for (int i = 0; i < list.length(); ++i) client.forget(list.optJSONObject(i).optString("url"));
        });
    }

    private String title(Uri uri, String fallback) {
        try (Cursor row = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (row != null && row.moveToFirst() && !row.isNull(0)) return clean(row.getString(0));
        }
        return fallback;
    }

    private static String clean(String name) {
        return name.replace('/', '_').replace('\\', '_');
    }

    private void include(JSONArray list, Uri uri, String name) throws JSONException {
        list.put(new JSONObject().put("path", name).put("url", client.lend(uri)));
    }

    // 仅读取用户选中的目录树，保留子目录层级，用于 Folio 的书架和分区。
    private void scan(Uri tree, JSONArray list) throws IOException, JSONException {
        String root = DocumentsContract.getTreeDocumentId(tree);
        String name = title(DocumentsContract.buildDocumentUriUsingTree(tree, root), "Books");
        ArrayDeque<String[]> queue = new ArrayDeque<>();
        Set<String> seen = new HashSet<>();
        queue.add(new String[]{root, name});
        String[] columns = { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE };
        while (!queue.isEmpty() && !closed) {
            String[] dir = queue.removeFirst();
            if (!seen.add(dir[0])) continue;
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, dir[0]);
            try (Cursor rows = resolver.query(children, columns, null, null, null)) {
                if (rows == null) throw new IOException();
                while (rows.moveToNext() && !closed) {
                    String id = rows.getString(0);
                    String item = rows.getString(1);
                    if (id == null || item == null || item.startsWith(".")) continue;
                    String path = dir[1] + "/" + clean(item);
                    if (Document.MIME_TYPE_DIR.equals(rows.getString(2))) queue.add(new String[]{id, path});
                    else if (BOOK.matcher(item).matches()) {
                        include(list, DocumentsContract.buildDocumentUriUsingTree(tree, id), path);
                    }
                }
            }
        }
    }

    void close() {
        closed = true;
        updates.close();
        if (exporting) activity.noticeExportInterrupted();
        port.close();
        io.execute(() -> finish(false));
    }
}
