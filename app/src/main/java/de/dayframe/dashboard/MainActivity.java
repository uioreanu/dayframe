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
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Collections;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

public final class MainActivity extends Activity {
    private static final String APP_HOST = "dayframe.invalid";
    private static final String HOME = "https://" + APP_HOST + "/index.html";
    private static final int CALENDAR_PERMISSION = 1;
    private static final int ROUTING_KEY_IMPORT = 2;
    private static final int GOOGLE_DRIVE_AUTH = 3;
    private static final String GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
    private static final String GOOGLE_DRIVE_FILE = "dayframe-settings.json";
    private static final String ROUTING_KEY_ALIAS = "dayframe.routing";
    private static final int MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
    private final ExecutorService calendarExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService driveExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean calendarLoading = new AtomicBoolean();
    private WebView webView;
    private String pendingDrivePayload;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        openDashboard();
        immersive();
        seedRoutingKey();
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
        // Keep controls clear of phone cutouts, gesture navigation and the keyboard.
        webView.setOnApplyWindowInsetsListener((view, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(
                    android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.displayCutout()
                    | android.view.WindowInsets.Type.ime());
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        setContentView(webView);
        webView.requestApplyInsets();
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
        driveExecutor.shutdownNow();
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

    private void reportRoutingKey(String message, boolean changed) {
        script("window.dayframeRoutingKeyChanged && window.dayframeRoutingKeyChanged("
            + JSONObject.quote(message) + "," + changed + ")");
    }

    private boolean hasRoutingKey() {
        return getSharedPreferences("routing", MODE_PRIVATE).contains("ciphertext");
    }

    private void seedRoutingKey() {
        android.content.SharedPreferences prefs = getSharedPreferences("routing", MODE_PRIVATE);
        if (hasRoutingKey() || prefs.getBoolean("seedHandled", false)) return;
        calendarExecutor.execute(() -> {
            try (InputStream input = getAssets().open("routing-seed.txt")) {
                byte[] bytes = new byte[101];
                int length = 0;
                while (length < bytes.length) {
                    int count = input.read(bytes, length, bytes.length - length);
                    if (count < 0) break;
                    length += count;
                }
                String key = new String(bytes, 0, length, StandardCharsets.UTF_8);
                if (key.matches("[A-Za-z0-9._~-]{8,100}") && !hasRoutingKey() && !prefs.getBoolean("seedHandled", false)) {
                    saveRoutingKey(key);
                    runOnUiThread(() -> reportRoutingKey("TomTom key configured.", true));
                }
            } catch (IOException | GeneralSecurityException | RuntimeException ignored) {
                // The standard build has no seed; the file importer remains available.
            }
        });
    }

    private void authorizeGoogleSync(String payload) {
        if (payload == null || payload.length() > 32768) {
            reportGoogleSync(false, "The settings file is too large to sync.", null, 0);
            return;
        }
        try {
            JSONObject source = new JSONObject(payload);
            if (source.optInt("schemaVersion", 0) != 1 || !(source.opt("settings") instanceof JSONObject)) {
                reportGoogleSync(false, "The settings file format is not supported.", null, 0);
                return;
            }
            JSONObject clean = new JSONObject();
            clean.put("schemaVersion", 1);
            clean.put("updatedAt", Math.max(0, source.optLong("updatedAt", 0)));
            JSONObject incoming = source.getJSONObject("settings");
            JSONObject settings = new JSONObject();
            String[] allowed = {"address", "stop", "direction", "inDestinations", "outDestinations",
                "school", "work", "schoolName", "workName", "walkBoarding", "walkLines", "walkMinutes",
                "bikeABoarding", "bikeBBoarding", "bikeAMinutes", "bikeBMinutes", "driveCoordinates"};
            for (String key : allowed) if (incoming.has(key)) settings.put(key, incoming.get(key));
            clean.put("settings", settings);
            pendingDrivePayload = clean.toString();

            AuthorizationRequest request = AuthorizationRequest.builder()
                .setRequestedScopes(Collections.singletonList(new Scope(GOOGLE_DRIVE_SCOPE)))
                .build();
            Identity.getAuthorizationClient(this).authorize(request)
                .addOnSuccessListener(this, this::finishGoogleAuthorization)
                .addOnFailureListener(this, error -> {
                    pendingDrivePayload = null;
                    reportGoogleSync(false, "Could not connect to your Google account. Check Google Play services and try again.", null, 0);
                });
        } catch (JSONException | RuntimeException error) {
            pendingDrivePayload = null;
            reportGoogleSync(false, "Could not prepare the settings for Google Drive.", null, 0);
        }
    }

    @SuppressWarnings("deprecation")
    private void finishGoogleAuthorization(AuthorizationResult authorization) {
        if (authorization == null) {
            pendingDrivePayload = null;
            reportGoogleSync(false, "Google account authorization failed. Try again.", null, 0);
            return;
        }
        if (authorization.hasResolution()) {
            try {
                startIntentSenderForResult(authorization.getPendingIntent().getIntentSender(),
                    GOOGLE_DRIVE_AUTH, null, 0, 0, 0);
            } catch (android.content.IntentSender.SendIntentException error) {
                pendingDrivePayload = null;
                reportGoogleSync(false, "Google could not open the account authorization screen.", null, 0);
            }
            return;
        }
        String accessToken = authorization.getAccessToken();
        String payload = pendingDrivePayload;
        pendingDrivePayload = null;
        if (accessToken == null || payload == null) {
            reportGoogleSync(false, "Google did not provide Drive access. Try again.", null, 0);
            return;
        }
        driveExecutor.execute(() -> performGoogleDriveSync(accessToken, payload));
    }

    private void performGoogleDriveSync(String accessToken, String payload) {
        try {
            JSONObject local = new JSONObject(payload);
            String query = "name = '" + GOOGLE_DRIVE_FILE + "' and trashed = false";
            String listUrl = "https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q="
                + URLEncoder.encode(query, "UTF-8") + "&fields=files%28id%2Cname%2CmodifiedTime%29";
            JSONObject listing = new JSONObject(new String(driveRequest(accessToken, "GET", listUrl, null), StandardCharsets.UTF_8));
            JSONArray files = listing.optJSONArray("files");
            JSONObject chosen;
            String message;
            if (files == null || files.length() == 0) {
                long updatedAt = Math.max(System.currentTimeMillis(), local.optLong("updatedAt", 0));
                local.put("updatedAt", updatedAt);
                createGoogleDriveFile(accessToken, local);
                chosen = local;
                message = "Settings saved to your Google account.";
            } else {
                String fileId = files.getJSONObject(0).getString("id");
                String fileUrl = "https://www.googleapis.com/drive/v3/files/" + fileId + "?alt=media";
                JSONObject remote = new JSONObject(new String(driveRequest(accessToken, "GET", fileUrl, null), StandardCharsets.UTF_8));
                if (remote.optInt("schemaVersion", 0) != 1 || !(remote.opt("settings") instanceof JSONObject)) {
                    throw new IOException("The Google Drive settings file has an unsupported format.");
                }
                if (local.optLong("updatedAt", 0) > remote.optLong("updatedAt", 0)) {
                    updateGoogleDriveFile(accessToken, fileId, local);
                    chosen = local;
                    message = "Settings synced to your Google account.";
                } else {
                    chosen = remote;
                    message = "Settings synced from your Google account.";
                }
            }
            JSONObject result = new JSONObject();
            result.put("settings", chosen.getJSONObject("settings"));
            long updatedAt = chosen.optLong("updatedAt", System.currentTimeMillis());
            result.put("updatedAt", updatedAt);
            runOnUiThread(() -> reportGoogleSync(true, message, result.optJSONObject("settings"), updatedAt));
        } catch (IOException | JSONException | RuntimeException error) {
            runOnUiThread(() -> reportGoogleSync(false,
                "Google Drive sync failed. Check your connection and try again.", null, 0));
        }
    }

    private void createGoogleDriveFile(String accessToken, JSONObject contents) throws IOException, JSONException {
        String boundary = "dayframe" + Long.toHexString(System.currentTimeMillis());
        JSONObject metadata = new JSONObject();
        metadata.put("name", GOOGLE_DRIVE_FILE);
        metadata.put("parents", new JSONArray().put("appDataFolder"));
        String body = "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"
            + metadata + "\r\n--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"
            + contents + "\r\n--" + boundary + "--\r\n";
        String url = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id";
        driveRequest(accessToken, "POST", url, "multipart/related; boundary=" + boundary, body.getBytes(StandardCharsets.UTF_8));
    }

    private void updateGoogleDriveFile(String accessToken, String fileId, JSONObject contents) throws IOException {
        String url = "https://www.googleapis.com/upload/drive/v3/files/" + fileId + "?uploadType=media";
        driveRequest(accessToken, "POST", url, "application/json; charset=UTF-8",
            contents.toString().getBytes(StandardCharsets.UTF_8), true);
    }

    private byte[] driveRequest(String token, String method, String url, String contentType) throws IOException {
        return driveRequest(token, method, url, contentType, null, false);
    }

    private byte[] driveRequest(String token, String method, String url, String contentType, byte[] body) throws IOException {
        return driveRequest(token, method, url, contentType, body, false);
    }

    private byte[] driveRequest(String token, String method, String url, String contentType,
                                byte[] body, boolean patchOverride) throws IOException {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(15000);
            connection.setRequestMethod(method);
            connection.setRequestProperty("Authorization", "Bearer " + token);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "Dayframe/3.10 Android");
            if (patchOverride) connection.setRequestProperty("X-HTTP-Method-Override", "PATCH");
            if (body != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", contentType);
                connection.setFixedLengthStreamingMode(body.length);
                try (java.io.OutputStream output = connection.getOutputStream()) { output.write(body); }
            }
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new IOException("Google Drive returned HTTP " + status);
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    if (bytes.size() + count > 32768) throw new IOException("Google Drive settings file is too large.");
                    bytes.write(buffer, 0, count);
                }
                return bytes.toByteArray();
            }
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void reportGoogleSync(boolean ok, String message, JSONObject settings, long updatedAt) {
        if (isDestroyed()) return;
        JSONObject result = new JSONObject();
        try {
            result.put("ok", ok);
            result.put("message", message);
            result.put("updatedAt", updatedAt);
            if (settings != null) result.put("settings", settings);
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
        script("window.dayframeGoogleSyncResult && window.dayframeGoogleSyncResult(JSON.parse("
            + JSONObject.quote(result.toString()) + "))");
    }

    private SecretKey routingStorageKey(boolean create) throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(ROUTING_KEY_ALIAS, null);
        if (existing != null || !create) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ROUTING_KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build());
        return generator.generateKey();
    }

    private void saveRoutingKey(String key) throws GeneralSecurityException, IOException {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, routingStorageKey(true));
        byte[] ciphertext = cipher.doFinal(key.getBytes(StandardCharsets.UTF_8));
        boolean saved = getSharedPreferences("routing", MODE_PRIVATE).edit()
            .putString("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP))
            .putString("ciphertext", Base64.encodeToString(ciphertext, Base64.NO_WRAP))
            .putBoolean("seedHandled", true).commit();
        if (!saved) throw new IOException("Routing credential was not saved");
    }

    private String routingKey() throws GeneralSecurityException, IOException {
        android.content.SharedPreferences prefs = getSharedPreferences("routing", MODE_PRIVATE);
        String ciphertext = prefs.getString("ciphertext", null);
        String iv = prefs.getString("iv", null);
        if (ciphertext == null || iv == null) return null;
        SecretKey storedKey = routingStorageKey(false);
        if (storedKey == null) return null;
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, storedKey, new GCMParameterSpec(128, Base64.decode(iv, Base64.DEFAULT)));
        return new String(cipher.doFinal(Base64.decode(ciphertext, Base64.DEFAULT)), StandardCharsets.UTF_8);
    }

    @SuppressWarnings("deprecation")
    @Override protected void onActivityResult(int requestCode, int resultCode, Intent result) {
        super.onActivityResult(requestCode, resultCode, result);
        if (requestCode == GOOGLE_DRIVE_AUTH) {
            if (resultCode != RESULT_OK || result == null) {
                pendingDrivePayload = null;
                reportGoogleSync(false, "Google account authorization was cancelled.", null, 0);
                return;
            }
            try {
                AuthorizationResult authorization = Identity.getAuthorizationClient(this)
                    .getAuthorizationResultFromIntent(result);
                finishGoogleAuthorization(authorization);
            } catch (ApiException | RuntimeException error) {
                pendingDrivePayload = null;
                reportGoogleSync(false, "Google account authorization failed. Try again.", null, 0);
            }
            return;
        }
        if (requestCode != ROUTING_KEY_IMPORT || resultCode != RESULT_OK || result == null || result.getData() == null) return;
        Uri document = result.getData();
        calendarExecutor.execute(() -> {
            try (InputStream input = getContentResolver().openInputStream(document)) {
                if (input == null) throw new IOException("Key file could not be opened");
                ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                byte[] chunk = new byte[128];
                int count;
                while ((count = input.read(chunk)) != -1) {
                    if (bytes.size() + count > 512) {
                        runOnUiThread(() -> reportRoutingKey("Use a text file containing only the TomTom key.", false));
                        return;
                    }
                    bytes.write(chunk, 0, count);
                }
                String key = new String(bytes.toByteArray(), StandardCharsets.UTF_8).replaceFirst("^\ufeff", "").trim();
                if (!key.matches("[A-Za-z0-9._~-]{8,100}")) {
                    runOnUiThread(() -> reportRoutingKey("Use a text file containing only the TomTom key.", false));
                    return;
                }
                saveRoutingKey(key);
                runOnUiThread(() -> reportRoutingKey("Key imported. You can delete the text file.", true));
            } catch (IOException | GeneralSecurityException | RuntimeException error) {
                runOnUiThread(() -> reportRoutingKey("The key could not be imported. Check the file and try again.", false));
            }
        });
    }

    private final class DashboardBridge {
        @JavascriptInterface public String getVersionLabel() {
            return "Dayframe " + BuildConfig.VERSION_NAME + " · build " + BuildConfig.VERSION_CODE;
        }

        @JavascriptInterface public void syncGoogleDrive(String payload) {
            runOnUiThread(() -> authorizeGoogleSync(payload));
        }

        @JavascriptInterface public boolean routingKeyConfigured() {
            return hasRoutingKey();
        }

        @SuppressWarnings("deprecation")
        @JavascriptInterface public void importRoutingKey() {
            runOnUiThread(() -> {
                Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                picker.addCategory(Intent.CATEGORY_OPENABLE);
                picker.setType("text/plain");
                try { startActivityForResult(picker, ROUTING_KEY_IMPORT); }
                catch (android.content.ActivityNotFoundException error) {
                    reportRoutingKey("The Android file picker is unavailable.", false);
                }
            });
        }

        @JavascriptInterface public void removeRoutingKey() {
            runOnUiThread(() -> {
                getSharedPreferences("routing", MODE_PRIVATE).edit()
                    .remove("iv").remove("ciphertext").putBoolean("seedHandled", true).apply();
                reportRoutingKey("TomTom key removed.", true);
            });
        }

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
            if ("/data/drive".equals(path) && !request.isForMainFrame()) return drive(uri);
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

    private WebResourceResponse drive(Uri uri) {
        String start = uri.getQueryParameter("start");
        String end = uri.getQueryParameter("end");
        String point = "-?\\d{1,3}(?:\\.\\d+)?,-?\\d{1,3}(?:\\.\\d+)?";
        if (start == null || end == null || !start.matches(point) || !end.matches(point)) {
            return failure(400, "Invalid coordinates");
        }
        try {
            String key = routingKey();
            if (key == null) return failure(401, "Import a TomTom key");
            return fetch("https://api.tomtom.com/routing/1/calculateRoute/" + start + ":" + end
                + "/json?traffic=true&travelMode=car&routeType=fastest&maxAlternatives=1&routeRepresentation=summaryOnly&key=" + key);
        } catch (IOException | GeneralSecurityException | RuntimeException error) {
            return failure(401, "Reimport the TomTom key");
        }
    }

    private static String upstream(String path) {
        if ("/data/forecast".equals(path)) return "https://api.open-meteo.com/v1/forecast";
        if ("/data/places".equals(path)) return "https://geocoding-api.open-meteo.com/v1/search";
        if ("/data/stops".equals(path)) return "https://www.mvg.de/api/bgw-pt/v3/locations";
        if ("/data/nearby".equals(path)) return "https://www.mvg.de/api/bgw-pt/v3/stations/nearby";
        if ("/data/departures".equals(path)) return "https://www.mvg.de/api/bgw-pt/v3/departures";
        if ("/data/routes".equals(path)) return "https://www.mvg.de/api/bgw-pt/v3/routes";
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
