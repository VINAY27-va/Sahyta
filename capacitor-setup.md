# SAHYTA — Capacitor Android App Setup Guide (Phase 6)

To build the native Android application wrapper (`.apk` / `.aab`), follow these steps on a machine with **Java Development Kit (JDK 17+)** and **Android Studio / SDK** installed.

---

## 1. Initial Installation

Navigate to the frontend directory:
```bash
cd sahyta/frontend
```

Install capacitor dependencies:
```bash
npm install
```

---

## 2. Scaffold Android Project

First, build the production web assets (Vite will bundle everything into the `dist/` directory):
```bash
npm run build
```

Then, initialize and create the Android native scaffold:
```bash
npx cap init Sahyta com.sahyta.app --web-dir=dist
npx cap add android
```

---

## 3. Install Native Plugins

For native feature enhancements, install the official plugins:
```bash
# Push Notification alerts via Firebase Cloud Messaging (FCM)
npm install @capacitor/push-notifications

# Background GPS worker location updates
npm install @capacitor/geolocation

# Native Camera capture for route photo status reports
npm install @capacitor/camera

# Native connection online/offline check
npm install @capacitor/network

# Haptics SOS vibration alarms
npm install @capacitor/haptics

# Louder local notifications (Extreme Siren Alerts)
npm install @capacitor/local-notifications
```

Sync changes into the native Android folder:
```bash
npx cap sync
```

---

## 4. Run & Build APK

Open Android Studio to compile and test:
```bash
npx cap open android
```

Within Android Studio:
1. Wait for Gradle Sync to complete.
2. Select **Build > Build Bundle(s) / APK(s) > Build APK(s)** to generate the signed APK.
3. The APK will be available under:
   `android/app/build/outputs/apk/debug/app-debug.apk`

---

## Native Features Activated:
- **Background Tracking** — Runs offline location storage safely.
- **FCM Push Notifications** — Real-time emergency broadcasts.
- **Hardware Haptics** — Vibration pulses on critical SOS alerts.
- **Siren Volume Bypass** — Bypasses silence configs for Extreme threat indicators.
