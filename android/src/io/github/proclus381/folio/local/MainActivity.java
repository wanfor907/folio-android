package io.github.proclus381.folio.local;

import android.annotation.SuppressLint;
import android.annotation.TargetApi;
import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;
import java.util.LinkedHashSet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int OPEN = 10;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private FrameLayout frame;
    private WebView web;
    private SharedPreferences preview;
    private boolean navigationButtons;
    private int barColor;
    private LibraryClient library;
    private DocumentBridge bridge;
    private ValueCallback<Uri[]> fileCallback;
    private Uri pendingBook;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        preview = getPreferences(MODE_PRIVATE);
        int launchColor = launchColor();
        getWindow().setBackgroundDrawable(new ColorDrawable(launchColor));
        frame = new FrameLayout(this);
        web = Build.VERSION.SDK_INT >= 35 ? new InteractiveWebView(this) : new WebView(this);
        web.setBackgroundColor(launchColor);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        frame.addView(web, -1, -1);
        setContentView(frame);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                // 为打孔屏、手势条和软键盘各留一次空间，避免页面也计算同一份内边距。
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                if (Build.VERSION.SDK_INT >= 35) {
                    Insets nav = insets.getInsets(WindowInsets.Type.navigationBars());
                    Insets taps = insets.getInsets(WindowInsets.Type.tappableElement());
                    boolean buttons = !Insets.min(nav, taps).equals(Insets.NONE);
                    if (buttons != navigationButtons) {
                        navigationButtons = buttons;
                        setBarColor(barColor);
                    }
                }
                return WindowInsets.CONSUMED;
            });
            frame.requestApplyInsets();
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }

        setBarColor(launchColor);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUseWideViewPort(true);
        settings.setTextZoom(100);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        library = new LibraryClient(this);
        web.setWebViewClient(library);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                       FileChooserParams params) {
                if (!LibraryClient.PAGE.equals(view.getUrl()) || fileCallback != null) return false;
                // 有的文件管理器把 EPUB、MD 和备份 ZIP 标记为普通二进制，由 Folio 校验文件内容。
                String accept = String.join(",", params.getAcceptTypes());
                String type = accept.contains("image/") ? "image/*" : "*/*";
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(type).putExtra(Intent.EXTRA_ALLOW_MULTIPLE,
                                params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                fileCallback = callback;
                if (!showPicker(pick, OPEN)) finishPicker(null);
                return true;
            }
        });
        if (state == null) receiveBook(getIntent());
        web.loadUrl(LibraryClient.PAGE);
    }

    // 端口仅发给固定的本地主文档。网页没有可调用任意 Java 方法的公共接口。
    void connect() {
        if (bridge != null || isDestroyed()) return;
        WebMessagePort[] ports = web.createWebMessageChannel();
        bridge = new DocumentBridge(this, library, ports[0], io);
        web.postWebMessage(new WebMessage("folio-android", new WebMessagePort[] {ports[1]}),
                Uri.parse(LibraryClient.ORIGIN));
        bridge.updateDeviceAppearance(isDark(getResources().getConfiguration()));
        if (pendingBook != null) {
            bridge.open(pendingBook, false);
            pendingBook = null;
        }
    }

    void disconnect() {
        if (bridge != null) bridge.close();
        bridge = null;
        library.clear();
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        receiveBook(intent);
    }

    private void receiveBook(Intent intent) {
        if (!Intent.ACTION_VIEW.equals(intent.getAction()) || !isDocument(intent.getData())
                || (intent.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0) return;
        if (bridge == null) pendingBook = intent.getData();
        else bridge.open(intent.getData(), false);
    }

    private static boolean isDocument(Uri uri) {
        return uri != null && "content".equals(uri.getScheme()) && uri.getAuthority() != null;
    }

    boolean showPicker(Intent intent, int request) {
        try {
            startActivityForResult(intent, request);
            return true;
        } catch (android.content.ActivityNotFoundException | SecurityException e) {
            notice("系统文件选择器不可用", "The system file picker is unavailable.");
            return false;
        }
    }

    private void finishPicker(Intent result) {
        if (fileCallback == null) return;
        LinkedHashSet<Uri> files = new LinkedHashSet<>();
        if (result != null) {
            if (isDocument(result.getData())) files.add(result.getData());
            if (result.getClipData() != null) {
                for (int i = 0; i < result.getClipData().getItemCount(); ++i) {
                    Uri uri = result.getClipData().getItemAt(i).getUri();
                    if (isDocument(uri)) files.add(uri);
                }
            }
        }
        ValueCallback<Uri[]> callback = fileCallback;
        fileCallback = null;
        callback.onReceiveValue(files.isEmpty() ? null : files.toArray(new Uri[0]));
    }

    @Override protected void onActivityResult(int request, int code, Intent data) {
        super.onActivityResult(request, code, data);
        Intent result = code == RESULT_OK ? data : null;
        if (request == OPEN) finishPicker(result);
        else if (request == DocumentBridge.SAVE && result != null && (bridge == null || !bridge.isExporting())) {
            noticeExportInterrupted();
        } else if (bridge != null) {
            Uri uri = result == null ? null : result.getData();
            bridge.result(request, isDocument(uri) ? uri : null);
        }
    }

    void noticeExportInterrupted() {
        notice("保存已中断，请重新导出。请勿使用未写完的文件。",
                "Saving was interrupted. Export again and avoid using the incomplete file.");
    }

    void notice(String chinese, String english) {
        String language = preview.getString("language", "");
        boolean useChinese = language.isEmpty()
                ? "zh".equals(getResources().getConfiguration().getLocales().get(0).getLanguage())
                : "zh-CN".equals(language);
        Toast.makeText(this, useChinese ? chinese : english, Toast.LENGTH_SHORT).show();
    }

    // 页面配置仍由网页保存。这里只缓存两项已校验的选项，供页面加载前的底色和原生提示使用。
    void updatePreview(String language, String appearance) {
        preview.edit().putString("language", language).putString("appearance", appearance).apply();
    }

    private int launchColor() {
        String appearance = preview.getString("appearance", "system");
        boolean dark = "dark".equals(appearance)
                || ("system".equals(appearance) && isDark(getResources().getConfiguration()));
        return dark ? 0xff000000 : 0xffe6e3db;
    }

    private static boolean isDark(Configuration configuration) {
        return (configuration.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    @Override public void onConfigurationChanged(Configuration configuration) {
        super.onConfigurationChanged(configuration);
        // Android 15 起三键区可保留设备自己的按键色。切换系统外观时同步刷新其衬底。
        if (Build.VERSION.SDK_INT >= 35) {
            getWindow().setNavigationBarColor(isDark(configuration) ? Color.BLACK : 0xffe6e3db);
            setBarColor(barColor);
        }
        if (bridge != null) bridge.updateDeviceAppearance(isDark(configuration));
    }

    void setBarColor(int color) {
        barColor = color;
        boolean light = Color.luminance(color) > 0.21f;
        frame.setBackgroundColor(color);
        if (Build.VERSION.SDK_INT < 35) {
            getWindow().setStatusBarColor(color);
            getWindow().setNavigationBarColor(color);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            // 状态栏和手势条跟随页面。三键导航则按系统衬底决定按键明暗。
            int status = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS;
            int nav = WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            boolean lightNav = navigationButtons ? !isDark(getResources().getConfiguration()) : light;
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) c.setSystemBarsAppearance((light ? status : 0) | (lightNav ? nav : 0), status | nav);
        } else {
            int bars = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            getWindow().getDecorView().setSystemUiVisibility(light ? bars : 0);
        }
    }

    @Override public void onBackPressed() {
        back();
    }

    private void back() {
        web.evaluateJavascript("window.folioAndroidBack?.() === true", result -> {
            if (!"true".equals(result) && !isFinishing()) {
                if (isTaskRoot()) moveTaskToBack(true);
                else finish();
            }
        });
    }

    @Override protected void onPause() {
        if (Build.VERSION.SDK_INT >= 35) ((InteractiveWebView) web).pauseRefreshHints();
        web.evaluateJavascript("if (window.folio?.reader) window.folio.saveNow()", null);
        web.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        web.onResume();
        if (bridge != null) bridge.updateDeviceAppearance(isDark(getResources().getConfiguration()));
        if (Build.VERSION.SDK_INT >= 35) ((InteractiveWebView) web).resumeRefreshHints();
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && bridge != null) bridge.onFocus();
    }

    @Override protected void onDestroy() {
        finishPicker(null);
        disconnect();
        UpdateInstaller.detach(this);
        io.shutdown();
        frame.removeView(web);
        web.destroy();
        super.onDestroy();
    }

    @TargetApi(35)
    private static final class InteractiveWebView extends WebView {
        // 留足松手后的翻页和惯性滚动时间，静置时只执行一次释放回调。
        private static final long REFRESH_SETTLE_MS = 1000;
        private final PowerManager powerManager;
        private final Runnable releaseRefreshHint = this::clearRefreshHint;
        private final BroadcastReceiver powerSaveReceiver = new BroadcastReceiver() {
            @Override public void onReceive(Context context, Intent intent) {
                updatePowerSaving();
            }
        };
        private boolean refreshResumed;
        private boolean powerSaving;
        private boolean highRefreshRequested;
        private float webViewFrameRate;

        InteractiveWebView(Context context) {
            super(context);
            powerManager = context.getSystemService(PowerManager.class);
            setOnTouchListener((view, event) -> {
                if (event.getActionMasked() == MotionEvent.ACTION_CANCEL) clearRefreshHint();
                else requestHighRefresh();
                return false;
            });
            setOnGenericMotionListener((view, event) -> {
                if (event.getActionMasked() == MotionEvent.ACTION_SCROLL) requestHighRefresh();
                return false;
            });
            setOnKeyListener((view, key, event) -> {
                if (event.getAction() == KeyEvent.ACTION_DOWN) {
                    switch (key) {
                        case KeyEvent.KEYCODE_DPAD_LEFT:
                        case KeyEvent.KEYCODE_DPAD_RIGHT:
                        case KeyEvent.KEYCODE_DPAD_UP:
                        case KeyEvent.KEYCODE_DPAD_DOWN:
                        case KeyEvent.KEYCODE_PAGE_UP:
                        case KeyEvent.KEYCODE_PAGE_DOWN:
                        case KeyEvent.KEYCODE_MOVE_HOME:
                        case KeyEvent.KEYCODE_MOVE_END:
                        case KeyEvent.KEYCODE_SPACE:
                            requestHighRefresh();
                            break;
                        default:
                            break;
                    }
                }
                return false;
            });
            setOnScrollChangeListener((view, x, y, oldX, oldY) -> {
                if (highRefreshRequested) requestHighRefresh();
            });
        }

        void resumeRefreshHints() {
            if (powerManager == null) return;
            getContext().registerReceiver(powerSaveReceiver,
                    new IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED), Context.RECEIVER_NOT_EXPORTED);
            refreshResumed = true;
            updatePowerSaving();
        }

        void pauseRefreshHints() {
            if (!refreshResumed) return;
            refreshResumed = false;
            clearRefreshHint();
            getContext().unregisterReceiver(powerSaveReceiver);
        }

        private void updatePowerSaving() {
            powerSaving = powerManager.isPowerSaveMode();
            if (powerSaving) clearRefreshHint();
        }

        @Override public void onWindowFocusChanged(boolean focused) {
            super.onWindowFocusChanged(focused);
            if (!focused) clearRefreshHint();
        }

        // Chromium 绘制时也会更新帧率提示。交互结束后恢复它最近一次的提示。
        @Override public void setRequestedFrameRate(float frameRate) {
            if (highRefreshRequested) webViewFrameRate = frameRate;
            else super.setRequestedFrameRate(frameRate);
        }

        private void requestHighRefresh() {
            if (!refreshResumed || powerSaving || !hasWindowFocus()) return;
            if (!highRefreshRequested) {
                webViewFrameRate = getRequestedFrameRate();
                highRefreshRequested = true;
                super.setRequestedFrameRate(View.REQUESTED_FRAME_RATE_CATEGORY_HIGH);
            }
            removeCallbacks(releaseRefreshHint);
            postDelayed(releaseRefreshHint, REFRESH_SETTLE_MS);
        }

        private void clearRefreshHint() {
            if (!highRefreshRequested) return;
            highRefreshRequested = false;
            removeCallbacks(releaseRefreshHint);
            super.setRequestedFrameRate(webViewFrameRate);
        }
    }
}
