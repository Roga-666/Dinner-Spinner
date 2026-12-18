# Dinner Spinner

A swipe-powered restaurant picker for Android and the web.

## Use
- Swipe the wheel in either direction. A faster release produces a longer spin; slow swipes rotate it more gently. Tap the center or **Spin** for a random starting velocity.
- Tap Breakfast, Dinner, or Fast Food to switch lists. Hold a category for 0.5 seconds (or right-click it on desktop) to add, edit, or remove restaurants. Settings also provides an accessible route to each list.
- Dark theme is the default. Settings offers independent restaurant-name and full-wedge logo-art toggles. The wheel fits the complete name into its wedge with measured text wrapping and scaling.
- Each completed spin has a dated history entry. Choose Ate here, Skipped, or Decide later. Open the bar-chart button for per-restaurant statistics, category/date filters, and editable outcomes. Dismissing the popup leaves a pending decision, not a skip.
- Backups include categories, display settings, and spin history. Older list-only backups are supported. Imports explicitly replace local data. Data stays on the device unless you export it.
- The app looks for exact-name restaurant matches on Wikidata and uses their listed logos from Wikimedia Commons. It requests high-resolution logos, searches matched Wikimedia Commons and Wikipedia logo files as fallbacks, and uses known official website icons only if better art is unavailable. A user can enter an official site or HTTPS image URL. Low-resolution sources are never enlarged beyond their native pixel dimensions in the wheel. Some restaurants have no matching public logo; initials are used instead. Logo lookup requires internet; information about the restaurant name or domain is sent to the lookup providers.
- The included sample restaurants are editable. The wheel itself works offline; the PWA caches application files after loading, and the Android app bundles the same files locally.

## PWA
GitHub Pages: in repository **Settings → Pages**, choose **Deploy from a branch**, **main**, **/docs**, and Save. The project uses relative paths and requires no server/API keys. On Android Chrome, open the site and select **Install app** or **Add to Home screen**.

To run locally:
```sh
python3 -m http.server 8080 --directory docs
```

## Android
The Java Android app bundles the PWA in a restricted WebView with native JSON file import/export, haptic feedback, and matching status/navigation colors.
Open `android/` in Android Studio with JDK 17, Android API 35 and Gradle 8.9, then build an APK. Or run the GitHub Actions workflow **Build Android APK**.
The workflow publishes stable-signed releases tagged `droidify-<versionCode>` for the [Roga App Repository](https://roga-666.github.io/App-Store/). It refuses to publish without the four permanent signing secrets and rejects incompatible signing certificates on subsequent updates. Run `scripts/setup-dinner-spinner-signing.sh` from the App-Store repository on your own computer to create and privately configure the signing key. Back up the keystore and password securely. Export an in-app backup before the one-time transition from a debug-signed APK, since Android may require uninstalling it; restore the backup after installing the stable-signed version. Increase `versionCode` for every future release.

## Tests
```sh
node --test tests/model.test.js
```

### Image selection and test spins (1.2)
- Adding a restaurant opens the image picker. Select a Wikimedia/Wikidata logo, preview a custom HTTPS image, upload a local photo, or use initials. Tap the thumbnail in the restaurant list at any time to change the image. Online suggestions depend on matching public artwork and internet access; website icons are a lower-resolution fallback.
- Uploaded artwork is resized to at most 1024 pixels on its longest side and compressed for local storage and JSON backup portability. Chosen images stay selected until changed manually.
- The main screen sizes the wheel to the available viewport; dialogs scroll independently.
- Slow manual repositioning does not count as a completed spin. Stats lets you delete a single spin or reset all history, without changing restaurants, logos, or settings.
