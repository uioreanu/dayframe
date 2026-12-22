# Dayframe

**Weather, departures and your day on a tablet you already own.**

## Dayframe 3.10.6 · build 23

Free for Android phones and tablets, with source under the MIT license. No ads or in-app purchases. Both Full and Numbers views adapt to phone portrait and tablet landscape. Phone controls have larger touch targets, the daily forecast scrolls horizontally, and journeys and traffic stack into readable rows. Configure your own stops and commute routes in Settings.

[Download the latest published phone and tablet APK](https://github.com/uioreanu/dayframe/releases/download/v3.10.5/Dayframe-3.10.5-public.apk). Install over an existing public version to retain settings. For the original tablet installation, use [the legacy tablet update](https://github.com/uioreanu/dayframe/releases/download/v3.10.5/Dayframe-3.10.5-legacy.apk) instead, without uninstalling.

The Google Play bundle, store screenshots, icon, feature graphic, privacy policy and listing copy are prepared. **Google Play is not live yet.** See [release preparation and remaining Console steps](docs/play-store-release.md).

Android supports live Munich-area transit through the unofficial MVG endpoint and optional TomTom driving routes. Import your own Routing API key in Settings; Android encrypts it locally. MVG receives configured addresses and journey coordinates; TomTom receives home and work coordinates. The browser demo uses example data. Optional third-party services have their own usage terms and possible charges. See the [privacy policy](https://uioreanu.github.io/dayframe/privacy.html).

Public builds retain `io.github.uioreanu.dayframe`. The legacy tablet script uses `de.dayframe.dashboard`; for Android Studio tablet builds pass `-PdayframeApplicationId=de.dayframe.dashboard`. Keep the matching signing identity for updates. Signing files and provider credentials stay outside Git. Set `DAYFRAME_KEY_PASSWORD` for your private public-release keystore. See [tablet build instructions](docs/tablet-build.md).

![Dayframe on a phone](docs/store-assets/phone-full.png)

Dayframe turns an Android tablet into a dashboard you can read across the room. It was designed around a 2016 Galaxy Tab A and works with Android 6.0 and newer. Leave the app open on a stand, let it dim at night, and switch to Numbers view when you want the forecast at a glance.

[Download the Android APK](https://github.com/uioreanu/dayframe/releases/latest) · [Try the browser demo](https://uioreanu.github.io/dayframe/)

## Full view

Current and feels-like temperatures, a seven-day forecast, three hourly trend charts, departure examples and the next appointments. Tap a forecast day for more detail.

![Dayframe Full view showing sample weather, three hourly charts, journeys, traffic and agenda](docs/screenshots/full-view.png)

## Numbers view

Tap **Numbers** beside the city to switch to large type. Read the temperature and feels-like forecast at 6, 12, 18 and 24 hours. The line behind the seven-day forecast traces each day’s high.

![Dayframe Numbers view showing large forecast readings and example journeys](docs/screenshots/numbers-view.png)

## Settings

Choose a weather location, commute destinations, boarding stops and an appearance. **Auto** switches at sunrise and sunset, **Day** and **Night** let you choose manually, and **E-ink** uses high-contrast black and white. You can show or hide the agenda, switch between sample journeys and the sample stop board, or try a sample forecast and calendar.

![Dayframe Settings showing appearance, weather location, sample transit, agenda and screen options](docs/screenshots/settings.png)

## Install on an Android tablet

1. Download **Dayframe-3.10.5-public.apk** from [Releases](https://github.com/uioreanu/dayframe/releases/latest).
2. Open it from your tablet’s file manager. If prompted, allow that file manager to install the APK.
3. Set your weather location and tap **Connect calendar** if you want to show your own agenda.
4. Enable **Keep screen on while open** for wall-display use. Reopen Dayframe after a reboot.

The APK targets API 36 and supports Android 6.0 (API 23) and later. The browser demo starts with sample data. Android-only controls, including calendar access and night brightness, work in the APK.

## Data and privacy

- **Weather** comes from [Open-Meteo](https://open-meteo.com/). Dayframe sends the selected location’s coordinates for its forecast and uses the city search text to find places. Weather data is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and values are rounded on display.
- **Departures and traffic:** the browser demo uses simulated examples. Android can request live MVG journeys and TomTom routes when configured; results depend on provider availability.
- **Calendar** access is optional and read-only. Event titles and agenda entries stay on the tablet. The optional self-hosted briefing can receive summary facts, including the next event’s time, when you configure a briefing endpoint. The app can summarize the display locally.
- Dayframe stores display preferences and its weather cache on the device.
- Optionally enable Google account sync in Settings to keep home/work locations and commute preferences in the app's private Google Drive data area across devices. Calendar contents and the TomTom key are excluded. See the [privacy policy](https://uioreanu.github.io/dayframe/privacy.html).

## Build from source

Open the project in Android Studio with JDK 17 and Android SDK Platform 36 and build the app module. For a command-line build, install Python 3 and Android SDK Build Tools 36.0.0, then run:

```powershell
python build-apk.py --platform 'C:\Android\sdk\platforms\android-36' --tools 'C:\Android\sdk\build-tools\36.0.0'
```

This creates a development APK in `build/`. Future updates to the public APK must use its original signing key. Keep release signing credentials outside the repository.

## Support Dayframe

Dayframe is free. If it’s useful on your tablet, you can [buy me a coffee via PayPal](https://www.paypal.biz/CalinU). Tips are optional.

## License

Dayframe’s source code is available under the [MIT License](LICENSE). Weather data is covered by the license listed above.

Dayframe was inspired by [InkTavla](https://github.com/Fluddel94/InkTavla), an e-paper dashboard for weather, transport and calendars.
