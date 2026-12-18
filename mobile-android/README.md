# BerauLoad Android (Capacitor)

Wrapper APK Android untuk **BerauLoad** menggunakan Capacitor (Mode Live Server) yang mengarah ke `https://jaringan.up3berau.my.id`.

## File APK Siap Pasang
- `BerauLoad-v1.6.0.apk`

## Cara Build Ulang
```bash
npm install
npx cap sync android
cd android
./gradlew assembleDebug
```
Hasil APK ada di `android/app/build/outputs/apk/debug/app-debug.apk`.
