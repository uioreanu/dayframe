# Google Drive settings sync

Dayframe can optionally sync home/work locations and commute preferences between installations under the same Google account. It stores one JSON file in Drive's private `appDataFolder`, using only the non-sensitive `drive.appdata` OAuth scope. Calendar data, the TomTom key, the weather cache and the briefing token are excluded.

## Cloud project setup

Use the Google account that should own Dayframe's Drive app-data. In one Google Cloud project:

1. Enable the Google Drive API.
2. Set up the OAuth consent screen for **Dayframe**. The project account currently supplies `prophp@gmail.com` as the OAuth support email; the Play listing support email remains `uioreanu@gmail.com`.
3. Create Android OAuth clients for these package IDs and signing certificate SHA-1 fingerprints:

| Variant | Package ID | SHA-1 signing certificate |
| --- | --- | --- |
| Public phone/tablet | `io.github.uioreanu.dayframe` | `4D:5F:97:CE:19:F1:B5:A8:7D:74:0D:14:2D:B9:13:EB:CB:48:E9:D2` |
| Original tablet install | `de.dayframe.dashboard` | `2F:21:80:D5:57:40:0D:97:9A:E8:9F:45:BE:F5:3A:BE:FD:45:33:4D` |

The public fingerprint matches the public APK and Play App Signing key. The second fingerprint is for updates to the original tablet package. Both clients must live in the same Cloud project so their installs can reach the same app-data area. The configured client IDs are `1082206445727-goo3oeng93r7792j4coke2ol3a3he6q6.apps.googleusercontent.com` (public app) and `1082206445727-0ktbi12vrt80n576ptbj6hltf0lnrck9.apps.googleusercontent.com` (original tablet). These IDs are public identifiers, not credentials. These fingerprints identify signing certificates; they are not signing keys or credentials. No client secret or `google-services.json` belongs in the repository.

## Using sync

Install the same Dayframe variant on each device, open Settings and enable **Sync these settings with my Google account**. Connect each device to the same Google account. While the OAuth consent screen is in Testing, only listed test users can connect; `prophp@gmail.com` is listed for device testing. Google currently shows a pre-verification testing cap of 100 OAuth users across the lifetime of the app. The first device with saved settings creates the file; a newly connected device loads the existing file. Subsequent changes sync when saved, when the app resumes, or when connectivity returns. Turning off the setting stops future sync on that device. Google removes the private app-data folder when the user removes Dayframe's Drive connection.

The private Drive app-data folder is hidden from the normal Drive file list and can only be accessed by this app's project. See the [privacy policy](https://uioreanu.github.io/dayframe/privacy.html).
