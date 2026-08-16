# Kara for Android

App name: **Kara** · Package ID: **`com.kara.karamci`**

## The fast path: GitHub Actions builds the APK for you

This project includes `.github/workflows/android-apk.yml`. Push this repo to
GitHub (or just upload it as a new repo) and it runs automatically — or
trigger it manually from the **Actions** tab (**Build Android APK** →
**Run workflow**). It does, on GitHub's own servers (which have normal,
unrestricted internet access):

```
npm install
npm run build
npx cap add android
npx capacitor-assets generate --android
npx cap sync android
cd android && ./gradlew assembleDebug
```

When it finishes (~3–5 minutes), open the workflow run and download the
**`kara-debug-apk`** artifact — that's a zip containing one file,
**`app-debug.apk`**, ready to install on a phone. A second artifact,
**`kara-android-project`**, is the complete generated `android/` folder, in
case you want to open it in Android Studio, sign a release build, or make
native-side changes.

### Installing the APK on your phone

1. Download `kara-debug-apk` from the workflow run, unzip it to get
   `app-debug.apk`.
2. Transfer it to your phone (email, cloud drive, USB, etc.).
3. Open it on the phone. Android will prompt to allow installs from that
   source the first time — approve it, then install.

This is a debug-signed APK, which is exactly what "installable APK for
testing/sideloading" means — it is not eligible for the Play Store as-is
(that needs a release build signed with your own key; see below), but it
installs and runs like any other app.

## Why this repo doesn't already contain a built APK or an `android/` folder

Two separate constraints, worth naming directly:

- **This project was prepared in a sandbox with no route to the npm
  registry, Google's Android SDK repository, or Gradle's distribution
  servers** (each returns `403 host_not_allowed` from an allowlisted
  network proxy — checked directly, not assumed). So `npm install`, the
  Android SDK, and Gradle itself cannot be fetched there, and no APK could
  be compiled in that environment.
- **`android/` is deliberately not included or committed.** `npx cap add
  android` refuses to run if that folder already exists, and the GitHub
  Actions workflow regenerates it fresh on every run (`rm -rf android` →
  `cap add android`) rather than trusting a possibly-stale copy — the same
  reason it's listed in `.gitignore`.

GitHub Actions' runners aren't behind that restriction, which is why routing
the actual build through a workflow — rather than trying to hand you a
pre-built binary — is the part of this task that can actually be completed
end to end.

## Building a release (signed) APK or Play Store bundle instead

The workflow above produces a debug build. For a release build you'll need
a signing key. Quickest path once you have the `kara-android-project`
artifact (or after running `npx cap add android` yourself):

```bash
cd android
./gradlew assembleRelease   # → app/build/outputs/apk/release/app-release-unsigned.apk
```
or, for the Play Store:
```bash
./gradlew bundleRelease     # → app/build/outputs/bundle/release/app-release.aab
```

Both need a keystore and signing config added to `android/app/build.gradle`
before the output is a distributable, signed artifact — Android Studio's
**Build → Generate Signed Bundle / APK** wizard is the easiest way to set
that up interactively. If you'd like, I can also add a second workflow that
signs a release build using keystore secrets stored in the GitHub repo
settings — just ask.

## Running it locally instead (if you have Node + Android Studio already)

```bash
npm install
npm run android:add     # build + npx cap add android
npx capacitor-assets generate --android
npx cap sync android
npx cap open android    # opens Android Studio — click Run ▶
```

## What's unchanged

The UI, calendar engine, and every screen (Yau, Kalandar, Tarihi, Canza,
Bincike, Al'amura, Ranar Hausa, tri-calendar conversion, 18-language
framework) are exactly what they were in the web-app version — this stage
only adds the Capacitor/Android wrapper and CI pipeline around it.
