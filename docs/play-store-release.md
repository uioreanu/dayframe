# Dayframe 3.10.6 · build 23 — Google Play release preparation

Status: source update prepared. Signed APK and AAB not yet built or submitted to Google Play.

## Store listing copy

App name: Dayframe

Short description: Weather, journeys and your calendar in a free phone and tablet dashboard.

Full description:

Turn your Android phone or tablet into a calm daily dashboard. Check current and feels-like temperatures, explore a seven-day forecast, and tap a day for hourly weather details.

Choose Full view for charts or Numbers view for larger forecast readings. Day, Night and E-ink appearances adapt the display to your room. A compact phone layout stacks the dashboard, while tablets keep the landscape display.

Connect your Android calendar with optional read-only access. Munich-area departures and configurable commutes use MVG. Optional driving estimates use your own TomTom Routing API key. Live data depends on service availability. Browser example mode uses simulated journeys.

Dayframe is free and open source under the MIT license. No ads or in-app purchases. No Dayframe account is required. Optional third-party services can have their own charges and terms. Weather is supplied by Open-Meteo, with attribution in the app. Dayframe is an independent project and is not affiliated with MVG or TomTom.

## Console setup

- Application ID: `io.github.uioreanu.dayframe`. Version name 3.10.6, version code 23; minimum Android 6.0/API 23, target API 36.
- Price: Free. Category suggestion: Weather. No ads, no in-app purchases, no app account/login.
- Website: https://github.com/uioreanu/dayframe
- Privacy policy: https://uioreanu.github.io/dayframe/privacy.html
- Public support email: uioreanu@gmail.com (saved in Play Console).
- Upload `Dayframe-3.10.6.aab` to internal testing first after building and verifying it. Play App Signing now uses the same key as the public GitHub APK, so Play installs can update existing public installs. The legacy tablet application ID and key are separate.
- Complete identity/account verification, content rating and target-audience questionnaires accurately. Do not select an audience rating without answering the Console questionnaire.
- Review Data safety for coordinates/address searches, Android account backup of app settings, the optional user initiated Google Drive app-data settings sync, optional calendar-time briefing data and third-party processing. The Drive file contains home/work locations and commute settings; it excludes calendar contents and the TomTom key. Do not claim "no data collected" solely because the app has no analytics. Calendar titles remain local. Confirm applicable ephemeral-processing/service-provider exceptions against the actual deployment and Google's form.
- Confirm Open-Meteo and MVG usage terms for intended distribution. Free app pricing alone does not establish permission for all service usage.
- Ready store assets in `docs/store-assets/`: two phone screenshots (432×768), two tablet screenshots (1280×800), `icon-512.png` and `feature-1024x500.png`. Screenshots use example data, clearly labelled in the UI.
- If this is a personal account created after 13 November 2023, closed testing requires 12 opted-in testers continuously for 14 days before applying for production access. Internal testing alone does not satisfy this.

## Build and verification

`build-apk.py` builds the APK using existing SDK tools. Set `DAYFRAME_KEY_PASSWORD` for the private public-release keystore. Keep key files, password files and provider credentials outside Git. `build-update-windows.ps1` builds the legacy tablet APK with its original key and package.

`build-bundle.py` uses Google's AAPT2 and bundletool to produce and validate an Android App Bundle from the public APK, then signs it with JDK jarsigner. It takes `--apk`, `--tools`, `--bundletool`, `--jdk`, `--keystore` and `--output`. It requires `DAYFRAME_KEY_PASSWORD`; passwords are never passed as literal command arguments.

Run `python tools/build-demo.py` after asset changes. Run `python tools/check-layouts.py` with Playwright installed and Chrome available to check both views, settings and privacy at phone and tablet sizes.

Before production, physically test the public APK on the owner's phone and the legacy update on the Galaxy Tab A: both views, rotation, weather detail, keyboard and settings, permission grant/denial, calendar, live transit, key import/remove, resume and retained settings.

Official references: [account testing](https://support.google.com/googleplay/android-developer/answer/14151465), [app setup](https://support.google.com/googleplay/android-developer/answer/9859152), [app signing](https://support.google.com/googleplay/android-developer/answer/9842756), [bundle building](https://developer.android.com/build/building-cmdline).
