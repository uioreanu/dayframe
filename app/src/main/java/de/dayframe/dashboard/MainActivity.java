package de.dayframe.dashboard;

import android.Manifest;
import android.app.Activity;
import android.content.ContentUris;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.CalendarContract.Instances;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Collections;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

public final class MainActivity extends Activity {
    private static final String APP_HOST = "dayframe.invalid";
    private static final String HOME = "https://" + APP_HOST + "/index.html";
    private static final int CALENDAR_PERMISSION = 1;
    private static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
    private final ExecutorService calendarExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean calendarLoading = new AtomicBoolean();
    private WebView webView;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        openDashboard();
        immersive();
    }

    @SuppressWarnings("SetJavaScriptEnabled")
    private void openDashboard() {
        webView = new WebView(this);
        webView.setBackgroundColor(0xfff3f1e7);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(false);
        webView.addJavascriptInterface(new DashboardBridge(), "DayframeAndroid");
        webView.setWebViewClient(new DashboardClient());
        setContentView(webView);
        webView.loadUrl(HOME);
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    @SuppressWarnings("deprecation")
    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            script("window.dayframeResume && window.dayframeResume()");
        }
    }

    @Override protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (webView == null) { super.onBackPressed(); return; }
        webView.evaluateJavascript("window.dayframeCloseSettings && window.dayframeCloseSettings()", value -> {
            if (!"true".equals(value)) super.onBackPressed();
        });
    }

    @Override protected void onDestroy() {
        calendarExecutor.shutdownNow();
        if (webView != null) {
            setContentView(new View(this));
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private void script(String javascript) {
        if (webView != null) webView.evaluateJavascript(javascript, null);
    }

    private final class DashboardBridge {
        @JavascriptInterface public void display(boolean awake, int brightness) {
            runOnUiThread(() -> {
                if (awake) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                WindowManager.LayoutParams window = getWindow().getAttributes();
                float level = brightness > 0 ? Math.max(10, Math.min(100, brightness)) / 100f : -1f;
                if (window.screenBrightness != level) {
                    window.screenBrightness = level;
                    getWindow().setAttributes(window);
                }
            });
        }

        @JavascriptInterface public void connectCalendar() {
            runOnUiThread(() -> {
                if (checkSelfPermission(Manifest.permission.READ_CALENDAR) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.READ_CALENDAR}, CALENDAR_PERMISSION);
                } else {
                    script("window.dayframeResume && window.dayframeResume()");
                }
            });
        }

        @JavascriptInterface public void loadCalendar(long from, long until) {
            if (isDestroyed() || !calendarLoading.compareAndSet(false, true)) return;
            try {
                calendarExecutor.execute(() -> {
                    JSONObject result;
                    try {
                        boolean allowed = checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED;
                        result = calendarResult(allowed ? "ready" : "permission", allowed ? readCalendar(from, until) : new JSONArray());
                    } catch (RuntimeException | JSONException error) {
                        result = calendarResult("error", new JSONArray());
                    } finally {
                        calendarLoading.set(false);
                    }
                    final String encoded = result.toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
                    runOnUiThread(() -> script("window.dayframeCalendar && window.dayframeCalendar(" + encoded + ")"));
                });
            } catch (java.util.concurrent.RejectedExecutionException ignored) {
                calendarLoading.set(false);
            }
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == CALENDAR_PERMISSION) script("window.dayframeResume && window.dayframeResume()");
    }

    private static JSONObject calendarResult(String state, JSONArray events) {
        JSONObject result = new JSONObject();
        try {
            result.put("state", state);
            result.put("events", events);
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
        return result;
    }

    private static long allDayLocal(long time) {
        Calendar utc = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        utc.setTimeInMillis(time);
        Calendar local = Calendar.getInstance();
        local.clear();
        local.set(utc.get(Calendar.YEAR), utc.get(Calendar.MONTH), utc.get(Calendar.DAY_OF_MONTH));
        return local.getTimeInMillis();
    }

    private JSONArray readCalendar(long from, long until) throws JSONException {
        Uri.Builder range = Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(range, from - 86400000L);
        ContentUris.appendId(range, until + 86400000L);
        String[] columns = {Instances.TITLE, Instances.BEGIN, Instances.END, Instances.ALL_DAY};
        SimpleDateFormat day = new SimpleDateFormat("EEE", Locale.ENGLISH);
        Calendar today = Calendar.getInstance();
        today.setTimeInMillis(from);
        today.set(Calendar.HOUR_OF_DAY, 0);
        today.set(Calendar.MINUTE, 0);
        today.set(Calendar.SECOND, 0);
        today.set(Calendar.MILLISECOND, 0);
        JSONArray events = new JSONArray();
        try (Cursor cursor = getContentResolver().query(range.build(), columns, Instances.VISIBLE + "=1",
                null, Instances.BEGIN + " ASC, " + Instances.TITLE + " ASC")) {
            if (cursor == null) throw new IllegalStateException("Calendar provider unavailable");
            while (cursor.moveToNext() && events.length() < 60) {
                boolean allDay = cursor.getInt(3) != 0;
                long start = allDay ? allDayLocal(cursor.getLong(1)) : cursor.getLong(1);
                long end = allDay ? allDayLocal(cursor.getLong(2)) : cursor.getLong(2);
                if (Math.max(start + 60000L, end) <= from || start >= until) continue;
                String title = cursor.getString(0);
                JSONObject event = new JSONObject();
                event.put("title", title == null || title.trim().isEmpty() ? "Untitled event" : title);
                event.put("start", start);
                event.put("end", Math.max(start + 60000L, end));
                event.put("allDay", allDay);
                event.put("dayLabel", start <= today.getTimeInMillis() ? "Today" : day.format(new java.util.Date(start)));
                events.put(event);
            }
        }
        return events;
    }

    private final class DashboardClient extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return externalLink(request.getUrl());
        }

        @SuppressWarnings("deprecation")
        @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return externalLink(Uri.parse(url));
        }

        private boolean externalLink(Uri url) {
            if (HOME.equals(url.toString())) return false;
            if ("https".equals(url.getScheme()) &&
                    ("open-meteo.com".equals(url.getHost()) || "creativecommons.org".equals(url.getHost()))) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
                catch (android.content.ActivityNotFoundException ignored) { }
            }
            return true;
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!request.isForMainFrame() && "https".equals(uri.getScheme()) &&
                    !APP_HOST.equals(uri.getHost()) && "/dayframe/briefing".equals(uri.getPath()) &&
                    ("POST".equals(request.getMethod()) || "OPTIONS".equals(request.getMethod()))) {
                return null; // WebView checks TLS and CORS for the configured briefing service.
            }
            if (!"GET".equals(request.getMethod()) || !"https".equals(uri.getScheme()) || !APP_HOST.equals(uri.getHost())) {
                return failure(403, "Forbidden");
            }
            String path = uri.getPath();
            if ("/weather-panels.jpg".equals(path)) {
                try {
                    return new WebResourceResponse("image/jpeg", null, getAssets().open("weather-panels.jpg"));
                } catch (IOException error) {
                    return failure(500, "Artwork unavailable");
                }
            }
            if ("/index.html".equals(path) || "/dayframe.js".equals(path) || "/briefing.js".equals(path)
                    || "/weather-display.js".equals(path) || "/commutes.js".equals(path) || "/drive.js".equals(path)) {
                try {
                    return new WebResourceResponse(path.endsWith(".html") ? "text/html" : "text/javascript",
                        "UTF-8", 200, "OK",
                        Collections.singletonMap("Content-Security-Policy",
                            "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; connect-src 'self' https:; base-uri 'none'; form-action 'none'"),
                        getAssets().open(path.substring(1)));
                } catch (IOException error) {
                    return failure(500, "Asset unavailable");
                }
            }
            String upstream = upstream(path);
            if (upstream == null || uri.getEncodedQuery() == null) return failure(404, "Not found");
            return fetch(upstream + "?" + uri.getEncodedQuery());
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view == webView && !isDestroyed()) {
                setContentView(new View(MainActivity.this));
                view.destroy();
                openDashboard();
            }
            return true;
        }
    }

    private static String upstream(String path) {
        if ("/data/forecast".equals(path)) return "https://api.open-meteo.com/v1/forecast";
        if ("/data/places".equals(path)) return "https://geocoding-api.open-meteo.com/v1/search";
        return null;
    }

    private static WebResourceResponse fetch(String url) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(6500);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "Dayframe/0.1 Android");
            int status = connection.getResponseCode();
            if (status == 401 || status == 403 || status == 429) return failure(status, "Provider rejected request");
            if (status != 200) return failure(502, "Provider error");
            try (InputStream response = connection.getInputStream()) {
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                int count;
                while ((count = response.read(buffer)) != -1) {
                    if (bytes.size() + count > MAX_RESPONSE_BYTES) return failure(502, "Provider response too large");
                    bytes.write(buffer, 0, count);
                }
                return new WebResourceResponse("application/json", "UTF-8", 200, "OK",
                    Collections.singletonMap("Cache-Control", "no-store"), new ByteArrayInputStream(bytes.toByteArray()));
            }
        } catch (IOException error) {
            return failure(503, "Provider unavailable");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static WebResourceResponse failure(int status, String reason) {
        return new WebResourceResponse("application/json", "UTF-8", status, reason, Collections.emptyMap(),
            new ByteArrayInputStream("{}".getBytes(StandardCharsets.UTF_8)));
    }
}
