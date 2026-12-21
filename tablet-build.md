# Dayframe

## Dayframe 3.10.1 · build 18

- Current and feels-like temperatures sit side by side. Tap the current weather icon or any of the taller daily forecast cards for temperature, feels-like, wind and humidity charts.
- Both views keep driving and all configured public transport options visible. The mistaken S3 cycling option has been removed; [route removed] remains available. Change the stop, biking time or eligible walking bus lines in **Settings → Boarding stops and access times**. A hooked arrow marks a delay on a later transfer.

### Build the tablet upgrade on the Windows PC

Extract this package on the PC that built 3.7. Open PowerShell in the extracted `Dayframe` folder and run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\build-update-windows.ps1
```

The script generates `Dayframe-3.10.1.apk` beside itself using the original local signing key and SDK. If those files were moved, pass `-PreviousWorkspace` followed by the path to the old workspace. Install the APK over the existing Dayframe app to retain its data and the saved TomTom key.

Open `Dayframe-3.9-preview.html` in a browser to try both layouts with sample data. The preview has no Android calendar access.



A landscape-friendly weather, departure and calendar display for an Android tablet. Dayframe starts with Munich weather, the [private stop removed] stop and Auto appearance. Use Settings to find another place or stop, choose Day, Night or E-ink manually, or hide the agenda or transit panel. The weather card shows current temperature, feels-like temperature, humidity and wind. The E-ink appearance uses black and white and has no animations. A reader's Android and screen refresh settings determine how the panel refreshes.

In Numbers view, weather icons sit beside each day's temperatures and the line behind the seven-day forecast follows the forecast daily highs. The left panel shows large temperature and feels-like values for 6, 12, 18 and 24 hours, leaving more room for Departures and Agenda.

On a landscape tablet, Numbers view reduces spacing before scaling to the visible height. The seven-day forecast extends into the spare space beside the clock on wider screens. The white temperature trend line has a dark outline in Day and Night modes.

Commute rows show when to board, any reported delay in red, and the trip duration from boarding to the destination including transfers. An earlier stop-board result with no confirmed connection shows the boarding time without a trip duration. The route details show individual legs and distinguish schedule-only times. If [private stop removed]'s board lists an earlier reachable [route removed] than the journey planner, the row can show that departure separately. Route details identify its direction and show that the onward connection has not been confirmed.

The weather area shows seven daily forecasts beside current and feels-like temperatures. Tap a day to see its hourly temperature, feels-like temperature, humidity, and its maximum wind and precipitation chance. The three dashboard charts show the next 24 hours. Temperature and feels-like charts share the same scale. Tap the briefing beside the greeting to read it in full. Tap **Numbers** beside the location for a larger chart-free layout. Tap **Full view** to restore the complete dashboard. Tap the Dayframe icon to switch between Day and Night immediately. Select Auto in Settings to resume switching at sunrise and sunset.

To find a stop from home, search for your street, house number, postcode and city in **Settings**, select the address, then tap **Use address to find stops**. Choose a stop and save. MVG receives the address and coordinates during the lookup. The dashboard shows the stop name. The **Inner city** and **Outer city** filters estimate direction from the destination relative to central Munich. Unknown directions remain visible under **Both**. Set destination overrides in **Fine-tune departure directions** if a route curves or crosses the city.

## School and work commutes

### Optional TomTom driving options

On your PC, save a UTF-8 text file containing only your TomTom **Routing API** key, then copy the file to the tablet. In Dayframe, open **Settings → Car routes · TomTom → Import key file** and choose it. Dayframe encrypts the key using Android Keystore and uses it from native Android code. After the import succeeds, delete the plaintext file from the tablet and keep any copy you need in a password manager.

The car panel shows the main route and one alternative when available. It lists distance in kilometres and total travel time including traffic, with any reported delay in red. The tablet refreshes every two minutes from 06:00 to 09:30 on weekdays. Use **Refresh** for an on-demand check. Dayframe uses the saved home address and the work address. If the work lookup fails, provide the office latitude and longitude under the car settings. TomTom receives both coordinates when driving options are requested.

Once a matching home address is saved, the departure panel defaults to routes to **[private destination removed]** and **[private employer removed], [private workplace removed]**. Under **Settings → Commute destinations**, you can replace both destinations and give them optional display names. Expand **Boarding stops and access times** to change the three boarding stops or first-mile minutes. The defaults are walking to [private stop removed] for bus [route removed], cycling to [private stop removed] for [route removed], and cycling to [private stop removed] for [route removed]. The [route removed] route to the default work destination prefers a transfer to [route removed] and bus [route removed] via [private route removed]. Custom destinations are routed without that preference. Tap a row to see the legs and reported delays. A row marked “first leg only” is a departure from the boarding stop and does not guarantee a connection to your destination. Use the checkbox in Commute destinations to return to the standalone stop board.

Walking and bike access times use a distance-based estimate unless you enter your own times. The estimate includes a separate two-minute boarding buffer when asking MVG for a trip. MVG receives coordinates for transit routing. Example mode uses simulated trips. Each result starts with the boarding time when it is available. If the default work address cannot be resolved, Dayframe tries [private workplace removed] and identifies it in the route details.

## Install on your tablet

1. Copy the development APK to your tablet and open it in **My Files**.
2. If Android asks, allow app installation from **My Files**. Tap **Install**, then open **Dayframe**.
3. Keep Dayframe in the foreground for wall-display use. **Keep screen on while open** is enabled by default. To dim automatically, select **Auto** and choose a night brightness. Auto uses sunrise and sunset at the weather location. If those times are unavailable, Night runs from 21:00 to 07:00 on the tablet's clock.
4. To show appointments, first sync the desired calendar with the tablet's calendar app. Tap **Connect calendar** in Dayframe and grant calendar read access. You can turn the agenda off or revoke access in Android Settings.

The app resumes refreshes when reopened and distinguishes current data from cached or unavailable data. Android can stop a foreground app after a reboot, update or system interruption. Open Dayframe again after a reboot.

## Build from source

On the Windows PC that built 3.3, the included `build-update-windows.ps1` uses that workspace's existing Android SDK and signing key to produce an APK that can replace the installed version. Run the script from the extracted source directory. Use `-PreviousWorkspace` if you moved the original workspace.

Open the source folder in Android Studio with JDK 17 and Android SDK Platform 36. Use **Build APK(s)** for a sideloadable development APK. For a Play Console release, use **Generate Signed Bundle / APK**, select **Android App Bundle** and use your release signing setup. Keep the existing application ID for in-place updates. The public default is `io.github.uioreanu.dayframe`; the original tablet build uses `de.dayframe.dashboard`. Dayframe targets API 36 and declares a minimum of API 23.

The standalone Windows build also works with Python 3, a JDK, the Android SDK Platform 36 directory and SDK Build Tools 36.0.0:

```powershell
python build-apk.py --platform 'C:\Android\sdk\platforms\android-36' --tools 'C:\Android\sdk\build-tools\36.0.0'
```

By default this writes `build/Dayframe-dev.apk` and uses a local development signing key. Keep the key privately if you want to install future development APKs over that build. A differently signed build requires uninstalling the previous build first, which also removes its local settings.

## Data sources

Weather and place search use Open-Meteo. The forecast values are rounded on display and attributed in the dashboard. The free Open-Meteo service is for non-commercial use. Munich-area departures use the unofficial MVG endpoint and depend on its availability. Check both providers' terms and permitted usage for your intended distribution before publishing.

Calendar titles stay on the tablet. Dayframe reads Android's calendar provider after permission is granted. The calendar provider or app you use may separately sync with your account. The dashboard stores display settings and recent weather and departure data locally.

The browser preview opens with example data, and the Android app starts with live data. The browser has no access to the Android calendar. Live browser transit requests depend on the provider's browser access policy.

## Optional AI briefing

The briefing under the greeting uses two to four short sentences. Dayframe can compose it locally from the data it is displaying. The optional AI service rewrites the same facts, and Dayframe uses the local version when the service is unreachable or the facts have changed since the last AI update. Requests run at most once every 15 minutes per configured client, and example mode uses only the local briefing.

To enable AI, run `python briefing-server.py` on a host with Python 3 and configure `OPENAI_API_KEY` and `DAYFRAME_BRIEFING_TOKEN` in the service's environment. Generate a random service token with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. The process binds to `127.0.0.1:8765` by default. Expose just `/dayframe/briefing` via your TLS reverse proxy, then enter its HTTPS URL and the service token in Dayframe's **AI briefing setup**. The tablet stores the service token in its local settings. The OpenAI API key stays on the server. OpenAI API usage can incur charges.

The service receives a few English facts about the weather, the displayed transit departure or alert, and the time of the next calendar event. Calendar titles and the remaining agenda stay on the tablet.

[Open-Meteo terms](https://open-meteo.com/en/terms) · [InkTavla reference](https://github.com/Fluddel94/InkTavla)
