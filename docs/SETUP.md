# Run, publish and share

## 1. On your phone (about 10 minutes)

1. Install Node 22 on your computer and Expo Go from the Play Store on your phone.
2. In the project folder run `npm install`, then `npm start`.
3. Put the phone and computer on the same Wi-Fi and scan the QR code with Expo Go.

If the phone cannot connect, run `npx expo start --tunnel`. If Expo Go says the project uses a different SDK version, skip to step 3 below and use an APK. This project uses Expo SDK 58.

Check these on the phone, because they could not be tested in a browser:

- The keyboard does not cover the boxes in Add a job, Match, Settings and Agent.
- Share on a saved draft opens the Android share sheet.
- Close and reopen the app: your jobs are still there.
- If you add an API key: ask one question, approve one change, close the app, reopen it and ask again.

## 2. On GitHub

Create an empty repo named `huntmate`, then:

```bash
git init
git add .
git commit -m "HuntMate: job follow-up tracker with an approval-gated agent"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/huntmate.git
git push -u origin main
```

The Actions tab then runs the type check, the tests and a web build on every push. Do not commit your own job list or an API key.

## 3. As an Android app file (APK)

GitHub builds it, so nothing needs installing on your computer.

1. On GitHub open **Actions**, choose **android-apk**, then **Run workflow**.
2. When it finishes, open **Releases** and download `HuntMate.apk` on your phone.

This build is signed with the standard test key that comes with the project template. That is fine for trying the app. Before giving it to many people, create your own signing key.

On the phone, also check the app lock: turn it on in Settings, close the app, reopen it, and unlock with your fingerprint. Then leave the app for more than 30 seconds and come back.

## 4. As a website

Import the GitHub repo in Vercel. `vercel.json` already holds the settings. The site runs in basic mode until a visitor adds their own key.
