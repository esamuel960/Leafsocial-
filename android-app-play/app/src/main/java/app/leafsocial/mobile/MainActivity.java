package app.leafsocial.mobile;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.drawable.ClipDrawable;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.SystemClock;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class MainActivity extends Activity {
    private static final String HOME_URL = "https://leafsocial-lilac.vercel.app/?source=android-app";
    private static final String PRIMARY_HOST = "leafsocial-lilac.vercel.app";
    private static final String SUPABASE_HOST = "hgqcflcebwulalpatdxk.supabase.co";
    private static final String APP_UA_SUFFIX = " LeafSocialApp/1.0.2";

    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_MEDIA_PERMS = 1002;

    private FrameLayout rootLayout;
    private FrameLayout contentFrame;
    private FrameLayout fullscreenContainer;
    private WebView webView;
    private ProgressBar progressBar;
    private LinearLayout offlineOverlay;

    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingPermissionRequest;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;

    private String lastUrl = HOME_URL;
    private long lastBackPressMs = 0L;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        if (window != null && Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            window.setStatusBarColor(Color.parseColor("#0c4124"));
            window.setNavigationBarColor(Color.parseColor("#0c4124"));
        }

        buildLayout();
        configureWebView();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                new OnBackInvokedCallback() {
                    @Override
                    public void onBackInvoked() {
                        handleBackNavigation();
                    }
                });
        }

        String launchUrl = resolveLaunchUrl(getIntent());
        if (savedInstanceState != null && launchUrl == null) {
            webView.restoreState(savedInstanceState);
        } else {
            String target = (launchUrl != null && !launchUrl.isEmpty()) ? launchUrl : HOME_URL;
            lastUrl = target;
            webView.getSettings().setCacheMode(isOnline() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
            webView.loadUrl(target);
        }
    }

    private void buildLayout() {
        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.parseColor("#0c4124"));
        rootLayout.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        // Handle edge-to-edge safe areas cleanly on Android 11-16
        rootLayout.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                int left = 0, top = 0, right = 0, bottom = 0;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    Insets sys = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                    left = sys.left;
                    top = sys.top;
                    right = sys.right;
                    bottom = sys.bottom;
                } else {
                    left = insets.getSystemWindowInsetLeft();
                    top = insets.getSystemWindowInsetTop();
                    right = insets.getSystemWindowInsetRight();
                    bottom = insets.getSystemWindowInsetBottom();
                }
                if (contentFrame != null) {
                    contentFrame.setPadding(left, top, right, bottom);
                }
                return insets;
            }
        });

        contentFrame = new FrameLayout(this);
        contentFrame.setBackgroundColor(Color.parseColor("#f3f6f4"));
        rootLayout.addView(contentFrame, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#f3f6f4"));
        contentFrame.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        // Slim 3dp emerald top progress bar
        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setVisibility(View.GONE);
        ColorDrawable track = new ColorDrawable(Color.parseColor("#dcf0e3"));
        ClipDrawable fill = new ClipDrawable(
                new ColorDrawable(Color.parseColor("#22a057")),
                Gravity.START,
                ClipDrawable.HORIZONTAL);
        LayerDrawable barDrawable = new LayerDrawable(new android.graphics.drawable.Drawable[]{track, fill});
        barDrawable.setId(0, android.R.id.background);
        barDrawable.setId(1, android.R.id.progress);
        progressBar.setProgressDrawable(barDrawable);
        int barHeight = dp(3);
        FrameLayout.LayoutParams pbLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, barHeight, Gravity.TOP);
        contentFrame.addView(progressBar, pbLp);

        // Native offline overlay
        offlineOverlay = buildOfflineOverlay();
        offlineOverlay.setVisibility(View.GONE);
        contentFrame.addView(offlineOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        // Fullscreen container for HTML5 video / Stories
        fullscreenContainer = new FrameLayout(this);
        fullscreenContainer.setBackgroundColor(Color.BLACK);
        fullscreenContainer.setVisibility(View.GONE);
        rootLayout.addView(fullscreenContainer, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(rootLayout);
    }

    private LinearLayout buildOfflineOverlay() {
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setGravity(Gravity.CENTER);
        wrap.setBackgroundColor(Color.parseColor("#f3f6f4"));
        int pad = dp(28);
        wrap.setPadding(pad, pad, pad, pad);

        TextView badge = new TextView(this);
        badge.setText("LS");
        badge.setTextColor(Color.WHITE);
        badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        badge.setTypeface(Typeface.DEFAULT_BOLD);
        badge.setGravity(Gravity.CENTER);
        GradientDrawable badgeBg = new GradientDrawable();
        badgeBg.setColor(Color.parseColor("#0c4124"));
        badgeBg.setCornerRadius(dp(18));
        badge.setBackground(badgeBg);
        LinearLayout.LayoutParams badgeLp = new LinearLayout.LayoutParams(dp(64), dp(64));
        badgeLp.bottomMargin = dp(18);
        wrap.addView(badge, badgeLp);

        TextView title = new TextView(this);
        title.setText(R.string.offline_title);
        title.setTextColor(Color.parseColor("#102016"));
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 21);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        titleLp.bottomMargin = dp(8);
        wrap.addView(title, titleLp);

        TextView body = new TextView(this);
        body.setText(R.string.offline_body);
        body.setTextColor(Color.parseColor("#52665a"));
        body.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f);
        body.setGravity(Gravity.CENTER);
        body.setLineSpacing(dp(3), 1.0f);
        LinearLayout.LayoutParams bodyLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        bodyLp.bottomMargin = dp(22);
        wrap.addView(body, bodyLp);

        Button retryBtn = new Button(this);
        retryBtn.setText(R.string.retry);
        retryBtn.setAllCaps(false);
        retryBtn.setTextColor(Color.WHITE);
        retryBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        retryBtn.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable btnBg = new GradientDrawable();
        btnBg.setColor(Color.parseColor("#0c4124"));
        btnBg.setCornerRadius(dp(12));
        retryBtn.setBackground(btnBg);
        retryBtn.setPadding(dp(24), dp(12), dp(24), dp(12));
        LinearLayout.LayoutParams retryLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
        retryLp.bottomMargin = dp(10);
        retryBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                webView.getSettings().setCacheMode(isOnline() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
                showOfflineOverlay(false);
                webView.loadUrl(lastUrl != null ? lastUrl : HOME_URL);
            }
        });
        wrap.addView(retryBtn, retryLp);

        Button homeBtn = new Button(this);
        homeBtn.setText(R.string.go_home);
        homeBtn.setAllCaps(false);
        homeBtn.setTextColor(Color.parseColor("#0c4124"));
        homeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        homeBtn.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable outlineBg = new GradientDrawable();
        outlineBg.setColor(Color.WHITE);
        outlineBg.setStroke(dp(1), Color.parseColor("#c8d5cd"));
        outlineBg.setCornerRadius(dp(12));
        homeBtn.setBackground(outlineBg);
        LinearLayout.LayoutParams homeLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(44));
        homeBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                lastUrl = HOME_URL;
                webView.getSettings().setCacheMode(WebSettings.LOAD_CACHE_ELSE_NETWORK);
                showOfflineOverlay(false);
                webView.loadUrl(HOME_URL);
            }
        });
        wrap.addView(homeBtn, homeLp);

        return wrap;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        String ua = settings.getUserAgentString();
        if (ua != null && !ua.contains("LeafSocialApp/")) {
            settings.setUserAgentString(ua + APP_UA_SUFFIX);
        }

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimeType, long contentLength) {
                handleDownload(url, userAgent, contentDisposition, mimeType);
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                return handleUriNavigation(uri);
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUriNavigation(url != null ? Uri.parse(url) : null);
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                if (url != null && url.startsWith("https://")) {
                    lastUrl = url;
                }
                showOfflineOverlay(false);
                if (progressBar != null) {
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(10);
                }
                super.onPageStarted(view, url, favicon);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                CookieManager.getInstance().flush();
                if (progressBar != null) {
                    progressBar.setProgress(100);
                    progressBar.setVisibility(View.GONE);
                }
                super.onPageFinished(view, url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    showOfflineOverlay(true);
                }
                super.onReceivedError(view, request, error);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (progressBar == null) return;
                if (newProgress >= 100) {
                    progressBar.setProgress(100);
                    progressBar.setVisibility(View.GONE);
                } else {
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(Math.max(8, newProgress));
                }
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;

                boolean allowMultiple = params != null && params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
                String[] rawTypes = params != null ? params.getAcceptTypes() : null;
                List<String> cleanTypes = new ArrayList<>();
                if (rawTypes != null) {
                    for (String t : rawTypes) {
                        if (t == null) continue;
                        for (String part : t.split(",")) {
                            String trimmed = part.trim();
                            if (!trimmed.isEmpty() && !cleanTypes.contains(trimmed)) {
                                cleanTypes.add(trimmed);
                            }
                        }
                    }
                }

                Intent picker = new Intent(Intent.ACTION_GET_CONTENT);
                picker.addCategory(Intent.CATEGORY_OPENABLE);
                if (allowMultiple) {
                    picker.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
                if (cleanTypes.isEmpty()) {
                    picker.setType("*/*");
                } else if (cleanTypes.size() == 1) {
                    picker.setType(cleanTypes.get(0));
                } else {
                    picker.setType("*/*");
                    picker.putExtra(Intent.EXTRA_MIME_TYPES, cleanTypes.toArray(new String[0]));
                }

                try {
                    startActivityForResult(Intent.createChooser(picker, "Choose file for LeafSocial"), REQ_FILE_CHOOSER);
                    return true;
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "No file picker found on this device.", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                if (request == null) return;
                String[] resources = request.getResources();
                if (resources == null || resources.length == 0) {
                    request.deny();
                    return;
                }
                List<String> needed = new ArrayList<>();
                for (String res : resources) {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                            && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                        needed.add(Manifest.permission.RECORD_AUDIO);
                    }
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                            && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                        needed.add(Manifest.permission.CAMERA);
                    }
                }
                if (needed.isEmpty()) {
                    request.grant(resources);
                } else {
                    pendingPermissionRequest = request;
                    requestPermissions(needed.toArray(new String[0]), REQ_MEDIA_PERMS);
                }
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customView = view;
                customViewCallback = callback;
                fullscreenContainer.addView(view, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
                fullscreenContainer.setVisibility(View.VISIBLE);
                contentFrame.setVisibility(View.GONE);
            }

            @Override
            public void onHideCustomView() {
                if (customView == null) return;
                fullscreenContainer.removeView(customView);
                fullscreenContainer.setVisibility(View.GONE);
                contentFrame.setVisibility(View.VISIBLE);
                customView = null;
                if (customViewCallback != null) {
                    customViewCallback.onCustomViewHidden();
                    customViewCallback = null;
                }
            }

            @Override
            public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("LeafSocial")
                        .setMessage(message)
                        .setPositiveButton("OK", (d, w) -> result.confirm())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("LeafSocial")
                        .setMessage(message)
                        .setPositiveButton("OK", (d, w) -> result.confirm())
                        .setNegativeButton("Cancel", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsPrompt(WebView view, String url, String message, String defaultValue,
                                      final JsPromptResult result) {
                final EditText input = new EditText(MainActivity.this);
                input.setText(defaultValue != null ? defaultValue : "");
                int pad = dp(16);
                FrameLayout box = new FrameLayout(MainActivity.this);
                box.setPadding(pad, dp(8), pad, 0);
                box.addView(input);
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle("LeafSocial")
                        .setMessage(message)
                        .setView(box)
                        .setPositiveButton("OK", (d, w) -> result.confirm(input.getText().toString()))
                        .setNegativeButton("Cancel", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }
        });
    }

    private boolean handleUriNavigation(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.US) : "";
        String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.US) : "";

        // Handle app deep link scheme inside WebView
        if ("leafsocial".equals(scheme)) {
            String path = uri.getQueryParameter("path");
            if (path != null && path.startsWith("/")) {
                webView.loadUrl("https://" + PRIMARY_HOST + path);
            } else {
                webView.loadUrl(HOME_URL);
            }
            return true;
        }

        // Open non-web schemes (WhatsApp, phone, email, SMS, etc.) in native apps
        if (!"http".equals(scheme) && !"https".equals(scheme)) {
            return openExternal(uri);
        }

        // Direct APK / mobileconfig links opened inside app should go to DownloadManager / browser
        String path = uri.getPath() != null ? uri.getPath().toLowerCase(Locale.US) : "";
        if (path.endsWith(".apk") || path.endsWith(".mobileconfig")) {
            return openExternal(uri);
        }

        // Keep LeafSocial, Supabase Auth, and payment checkout pages inside the app
        boolean keepInApp = host.equals(PRIMARY_HOST)
                || host.equals(SUPABASE_HOST)
                || host.endsWith(".supabase.co")
                || host.equals("checkout.paystack.com")
                || host.equals("standard.paystack.co")
                || host.equals("checkout.flutterwave.com")
                || host.equals("checkout.stripe.com");

        if (keepInApp) {
            return false;
        }

        // External sites (WhatsApp wa.me, X, TikTok, Instagram, Facebook, Google OAuth) open cleanly outside WebView
        return openExternal(uri);
    }

    private boolean openExternal(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
            return true;
        } catch (ActivityNotFoundException | SecurityException e) {
            Toast.makeText(this, "No app found to open this link.", Toast.LENGTH_SHORT).show();
            return true;
        }
    }

    private void handleDownload(String url, String userAgent, String contentDisposition, String mimeType) {
        if (url == null) return;
        if (url.startsWith("blob:") || url.startsWith("data:")) {
            Toast.makeText(this, "To save studio exports directly, open in Chrome.", Toast.LENGTH_LONG).show();
            return;
        }
        try {
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            String fileName = URLUtil.guessFileName(url, contentDisposition, mimeType);
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null) req.addRequestHeader("Cookie", cookies);
            if (userAgent != null) req.addRequestHeader("User-Agent", userAgent);
            req.setMimeType(mimeType);
            req.setTitle(fileName);
            req.setDescription("Downloading from LeafSocial");
            req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (dm != null) {
                dm.enqueue(req);
                Toast.makeText(this, "Downloading " + fileName + "…", Toast.LENGTH_SHORT).show();
            }
        } catch (Exception e) {
            openExternal(Uri.parse(url));
        }
    }

    private String resolveLaunchUrl(Intent intent) {
        if (intent == null || intent.getData() == null) return null;
        Uri data = intent.getData();
        String scheme = data.getScheme() != null ? data.getScheme().toLowerCase(Locale.US) : "";
        if ("leafsocial".equals(scheme)) {
            String path = data.getQueryParameter("path");
            if (path != null && path.startsWith("/")) {
                return "https://" + PRIMARY_HOST + path;
            }
            return HOME_URL;
        }
        if ("https".equals(scheme) && PRIMARY_HOST.equalsIgnoreCase(data.getHost())) {
            return data.toString();
        }
        return null;
    }

    private boolean isOnline() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return true;
            Network active = cm.getActiveNetwork();
            if (active == null) return false;
            NetworkCapabilities caps = cm.getNetworkCapabilities(active);
            return caps != null && (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET));
        } catch (Exception e) {
            return true;
        }
    }

    private void showOfflineOverlay(boolean show) {
        if (offlineOverlay == null) return;
        offlineOverlay.setVisibility(show ? View.VISIBLE : View.GONE);
        if (show && progressBar != null) {
            progressBar.setVisibility(View.GONE);
        }
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String target = resolveLaunchUrl(intent);
        if (target != null && webView != null) {
            lastUrl = target;
            webView.loadUrl(target);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE_CHOOSER) {
            if (filePathCallback == null) return;
            Uri[] results = null;
            if (resultCode == Activity.RESULT_OK && data != null) {
                ClipData clip = data.getClipData();
                if (clip != null && clip.getItemCount() > 0) {
                    results = new Uri[clip.getItemCount()];
                    for (int i = 0; i < clip.getItemCount(); i++) {
                        results[i] = clip.getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_MEDIA_PERMS && pendingPermissionRequest != null) {
            boolean allGranted = grantResults != null && grantResults.length > 0;
            if (grantResults != null) {
                for (int r : grantResults) {
                    if (r != PackageManager.PERMISSION_GRANTED) {
                        allGranted = false;
                        break;
                    }
                }
            }
            if (allGranted) {
                pendingPermissionRequest.grant(pendingPermissionRequest.getResources());
            } else {
                // Grant only resources whose runtime permission is satisfied
                List<String> ok = new ArrayList<>();
                for (String res : pendingPermissionRequest.getResources()) {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                            && checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        ok.add(res);
                    } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                            && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        ok.add(res);
                    }
                }
                if (ok.isEmpty()) pendingPermissionRequest.deny();
                else pendingPermissionRequest.grant(ok.toArray(new String[0]));
            }
            pendingPermissionRequest = null;
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    private void handleBackNavigation() {
        if (customView != null) {
            if (webView != null && webView.getWebChromeClient() != null) {
                webView.getWebChromeClient().onHideCustomView();
            }
            return;
        }
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        long now = SystemClock.elapsedRealtime();
        if (now - lastBackPressMs < 2000L) {
            finish();
        } else {
            lastBackPressMs = now;
            Toast.makeText(this, "Press Back again to exit LeafSocial", Toast.LENGTH_SHORT).show();
        }
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        handleBackNavigation();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        if (webView != null) webView.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
