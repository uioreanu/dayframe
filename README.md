# Dayframe

**Weather, departures and your day on a tablet you already own.**

## Dayframe 3.9.1 · build 16

Updated from the tablet's 3.9 source. Both Full and Numbers views show driving and configured public transport options. The mistaken S3 cycling option has been removed; [route removed] remains, alongside walking bus routes and [route removed]. Forecast cards open hourly weather details, and transfer delays are marked in journey results.

The Android app now supports live Munich-area transit through the unofficial MVG endpoint and optional TomTom driving routes. Import your own TomTom Routing API key in Settings; Android encrypts it locally. MVG receives configured addresses and journey coordinates; TomTom receives home and work coordinates for driving requests. The browser demo starts with sample data. Review provider terms before distributing a service using these APIs.

The source is current; the older public APK linked below remains available until a separately signed public release is prepared. The tablet update is `Dayframe-3.9.1.apk`, built with the original tablet identity and signing key. Install over the existing tablet app to retain settings. See [tablet build and deployment instructions](docs/tablet-build.md).

Public builds retain `io.github.uioreanu.dayframe`. The tablet script explicitly uses `de.dayframe.dashboard`; for Android Studio tablet builds pass `-PdayframeApplicationId=de.dayframe.dashboard`. Never change the installed app's ID or signing key during an update. Signing files and TomTom credentials stay outside Git. Set `DAYFRAME_KEY_PASSWORD` for a password-protected release keystore; the legacy tablet key uses its existing development password.

Dayframe turns an Android tablet into a dashboard you can read across the room. It was designed around a 2016 Galaxy Tab A and works with Android 6.0 and newer. Leave the app open on a stand, let it dim at night, and switch to Numbers view when you want the forecast at a glance.

[Download the Android APK](https://github.com/uioreanu/dayframe/releases/latest) · [Try the browser demo](https://uioreanu.github.io/dayframe/)

## Full view

Current and feels-like temperatures, a seven-day forecast, three hourly trend charts, departure examples and the next appointments. Tap a forecast day for more detail.

![Dayframe Full view showing sample weather, three hourly charts, journeys, traffic and agenda](docs/screenshots/full-view.png)

## Numbers view

Tap **Numbers** beside the city to switch to large type. Read the temperature and feels-like forecast at 6, 12, 18 and 24 hours. The line behind the seven-day forecast traces each day’s high.

![Dayframe Numbers view showing large forecast readings and example journeys](docs/screenshots/numbers-view.png)

## Settings

Choose a weather location and an appearance. **Auto** switches at sunrise and sunset, **Day** and **Night** let you choose manually, and **E-ink** uses high-contrast black and white. You can show or hide the agenda, switch between sample journeys and the sample stop board, or try a sample forecast and calendar.

![Dayframe Settings showing appearance, weather location, sample transit, agenda and screen options](docs/screenshots/settings.png)

## Install on an Android tablet

1. Download **Dayframe-3.6-public.apk** from [Releases](https://github.com/uioreanu/dayframe/releases/latest).
2. Open it from your tablet’s file manager. If prompted, allow that file manager to install the APK.
3. Set your weather location and tap **Connect calendar** if you want to show your own agenda.
4. Enable **Keep screen on while open** for wall-display use. Reopen Dayframe after a reboot.

The APK targets API 36 and supports Android 6.0 (API 23) and later. The browser demo starts with sample data. Android-only controls, including calendar access and night brightness, work in the APK.

## Data and privacy

- **Weather** comes from [Open-Meteo](https://open-meteo.com/). Dayframe sends the selected location’s coordinates for its forecast and uses the city search text to find places. Weather data is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and values are rounded on display.
- **Departures and traffic:** the browser demo uses simulated examples. Android can request live MVG journeys and TomTom routes when configured; results depend on provider availability.
- **Calendar** access is optional and read-only. Event titles and agenda entries stay on the tablet. The optional self-hosted briefing can receive summary facts, including the next event’s time, when you configure a briefing endpoint. The app can summarize the display locally.
- Dayframe stores display preferences and its weather cache on the device.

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
