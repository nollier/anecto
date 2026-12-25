# Expo SDK 54

The app runs on Expo SDK 54, not the latest SDK. Before writing any code, check the API of the installed version:

- Types and comments of the installed packages: `node_modules/<package>/build/*.d.ts` (run `npm ci` first). For `app.json`: `node_modules/@expo/config-types/build/ExpoConfig.d.ts`.
- SDK 54 release notes: https://expo.dev/changelog/sdk-54

docs.expo.dev no longer hosts SDK 54: `/versions/v54.0.0/` silently redirects to the latest SDK. When a page there disagrees with the installed types, the types win.
