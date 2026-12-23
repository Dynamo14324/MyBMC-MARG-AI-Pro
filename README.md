# MyBMC MARG AI Pro

Zero-friction (**"jhunzat-free"**), offline-first AI civic grievance, background Drive Mode, IMU bump detection, and closure-dispute forensics Android app for Mumbai (BMC MARG) and Maharashtra.

## Why This Exists (Lessons from Dead & Viral Civic Apps)

1. **Zero Manual Form Friction**: Unlike multi-step citizen portals or form-heavy draft apps, snapping a photo (or capturing via Background Drive Mode / IMU Bump Radar) automatically resolves exact **24 BMC Ward + 227 Prabhag GeoJSON boundaries**, reverse-geocodes the street/landmark, runs **on-device YOLO26n ONNX + optional Gemini/OpenAI VLM**, drafts a bilingual **English + Marathi** legal grievance, and opens a **1-Tap Multi-Channel Blaster** (Ward Assistant Commissioner Email with attached proof, WhatsApp MyBMC Assist `89992 28999` / Ward Road Engineer, X `@mybmcWard*`, and `marg.mcgm.gov.in` clipboard pack).
2. **Road Agency Jurisdiction Guardrail**: Automatically flags non-BMC corridors (**MMRDA** on Western/Eastern Express Highways & Atal Setu, **MSRDC** on Bandra-Worli Sea Link, **BMC Coastal Road Cell**, and neighboring MMR/Maharashtra ULBs) so complaints never bounce between agencies.
3. **Bombay HC 48-Hour SLA & Fake-Closure Forensics**: Enforces the Bombay High Court's 48-hour pothole repair mandate (Oct 13, 2025) and tackles "on-paper-only" closures (Aug 2026 HC observation) with **SHA-256 tamper-evident evidence**, **Before-vs-Closure EXIF GPS distance & hash verification**, **RTI Section 6(1) drafts**, and **Evidence ZIP exports**.
4. **Accountability Map & Leaderboard**: 24-Ward GeoJSON choropleth map + Ward SLA compliance scoreboard inspired by *NammaKasa* and *Pothole Reporter*.

## Tech Stack

- **Frontend & Edge AI**: React 19, TypeScript, Vite, Tailwind CSS v4, Leaflet, `onnxruntime-web` (bundled WASM + `yolo26n_640.onnx` RDD2022 full-frame detector), `exifr`, `fflate`, `idb`.
- **Native Android (Capacitor 8 + Kotlin)**:
  - `DriveModeService` + `DriveModePlugin`: Background CameraX + FusedLocation + 50Hz IMU bump-triggered frame capture foreground service.
  - `ImuBumpPlugin`: Low-battery standalone Accelerometer Z-axis jolt detector.
  - `CivicDispatchPlugin`: Android 15/16 edge-to-edge safe-area insets, `FileProvider` JPEG email attachments, WhatsApp/X direct share, and Evidence ZIP export.
  - `VideoImportPlugin`: `MediaMetadataRetriever` dashcam / Meta Ray-Ban clip frame sampler + Android `ACTION_SEND` share ingress.

## Build & Verify

```bash
npm install
bash tools/build-apk.sh
```

See [`ATTRIBUTION.md`](ATTRIBUTION.md) and [`LICENSE`](LICENSE) (AGPL-3.0).
