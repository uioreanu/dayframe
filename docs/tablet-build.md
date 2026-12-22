# Dayframe

## Dayframe 3.10.6 · build 23

Google account sync is optional. Enable it from Settings on each phone or tablet using the same Google account. It stores home/work locations and commute preferences in Dayframe's hidden Drive app-data area. The TomTom key and calendar contents are excluded. Turning the option off stops future sync; remove Dayframe from the Google Account's Drive app connections to delete its app-data folder.

Dayframe is a free weather, public transport and calendar dashboard for Android phones and tablets. It keeps both Full and Numbers views, adapts to portrait and landscape, and supports Android 6.0 and newer (API 23+), including the Galaxy Tab A.

The weather dashboard shows current and feels-like temperatures, forecasts, charts, humidity and wind. Numbers view provides a larger chart-free layout. Choose Day, Night or E-ink appearance, or use automatic sunrise and sunset switching. Calendar titles remain on the device.

### Tablet update

Extract the package on the Windows PC that built the existing tablet version. Open PowerShell in the extracted `Dayframe` folder and run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\build-update-windows.ps1
```

The script generates `Dayframe-3.10.6.apk` with the original local signing key and SDK. If those files were moved, pass `-PreviousWorkspace` with the old workspace path. Install over the existing Dayframe app to retain its data and settings.

Open `Dayframe-3.9-preview.html` in a browser to try both layouts with sample data. The preview has no Android calendar access.

### Settings and public transport

Set your weather location and departure stop in Settings. You can search for an address to find nearby stops. Enter your own commute destinations, boarding stops, optional route numbers and first-mile access times. If a boarding-stop override is blank, routes use the selected departure stop. MVG receives coordinates for transit routing. Example mode uses simulated trips.

Commute rows show boarding times, reported delays and trip details when available. Tap a row to inspect its legs. A row marked “first leg only” does not guarantee a connection to the destination.

### Optional TomTom driving options

On your PC, save a UTF-8 text file containing only your TomTom Routing API key, then copy it to the tablet. In Dayframe, open **Settings → Car routes · TomTom → Import key file** and choose it. Dayframe encrypts the key using Android Keystore and uses it from native Android code. After import, delete the plaintext file from the tablet and keep any copy in a password manager.

The car panel shows a main route and an alternative when available, with distance and travel time including traffic. TomTom receives the configured home and destination coordinates when driving options are requested.

### Install on your tablet

1. Copy the APK to your tablet and open it in **My Files**.
2. If Android asks, allow app installation from **My Files**. Tap **Install**, then open **Dayframe**.
3. Keep Dayframe in the foreground for wall-display use. **Keep screen on while open** is enabled by default.
4. To show appointments, sync the desired calendar with the tablet's calendar app, tap **Connect calendar**, and grant calendar read access.

### Build from source

The included `build-update-windows.ps1` uses the existing Android SDK and signing key to produce an APK that can replace the installed version. Run the script from the extracted source directory. Use `-PreviousWorkspace` if the original workspace moved.

Open the source folder in Android Studio with JDK 17 and Android SDK Platform 36. Use **Build APK(s)** for a sideloadable development APK. For Google Play, generate a signed Android App Bundle with the established release signing setup. Keep the existing application ID for in-place updates. The public application ID is `io.github.uioreanu.dayframe`; the original tablet build uses `de.dayframe.dashboard`. Dayframe targets API 36 and declares a minimum of API 23.

The standalone Windows build also works with Python 3, a JDK, Android SDK Platform 36 and SDK Build Tools 36.0.0:

```powershell
python build-apk.py --platform 'C:\Android\sdk\platforms\android-36' --tools 'C:\Android\sdk\build-tools\36.0.0'
```

By default this writes `build/Dayframe-dev.apk` and uses a local development signing key. Keep that key private to install future development APKs over that build. A differently signed build requires uninstalling the previous build first and removes its local settings.

### Data sources

Weather and place search use Open-Meteo. Munich-area departures use the unofficial MVG endpoint and depend on its availability. Check both providers' terms and permitted usage for your intended distribution.

Dayframe reads Android's calendar provider after permission is granted. The calendar provider or app may separately sync with your account. Display settings and recent weather and departure data are stored in the app on the device. If Android Backup is enabled, app settings may be restored from the device's Google account backup. The encrypted TomTom key is excluded.

The browser preview opens with example data, and the Android app starts with live data. The browser has no access to the Android calendar. Live browser transit requests depend on the provider's browser access policy.

### Optional AI briefing

The briefing can compose two to four short sentences locally from displayed data. An optional AI service rewrites the same facts, and Dayframe uses the local version when that service is unreachable or the facts have changed. Requests run at most once every 15 minutes per configured client. Example mode uses only the local briefing.

To enable AI, run `python briefing-server.py` on a host with Python 3 and configure `OPENAI_API_KEY` and `DAYFRAME_BRIEFING_TOKEN` in the service environment. Generate a random service token with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Expose `/dayframe/briefing` through a TLS reverse proxy, then enter its HTTPS URL and service token in Dayframe. The tablet stores the service token in local settings. The OpenAI API key stays on the server. API use can incur charges.

The service receives a few English facts about weather, displayed transit departures or alerts, and the time of the next calendar event. Calendar titles and the remaining agenda stay on the tablet.

[Open-Meteo terms](https://open-meteo.com/en/terms) · [InkTavla reference](https://github.com/Fluddel94/InkTavla)
