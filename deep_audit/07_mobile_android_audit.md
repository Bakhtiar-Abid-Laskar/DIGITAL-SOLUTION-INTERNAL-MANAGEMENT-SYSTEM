# Phase 6: Mobile Android & Expo Application Audit

**Audit Target:** React Native / Expo Mobile Application (`RepairShopApp/` and `RepairShopApp/android/`)  
**Evaluation Date:** 2026-11-30  
**Status:** COMPLETE — RUNTIME NAVIGATION DEFECTS & RELEASE BUILD VULNERABILITIES IDENTIFIED  

---

## 1. Mobile Architecture & Screen Inventory

The mobile application is built with **Expo 51 / React Native 0.74** and TypeScript, targeting Android and iOS, providing dedicated role-based workflows for Administrators, Receptionists, and Bench/Field Technicians.

### 1.1 Complete Screen & Navigator Inventory

The application defines **38 screens** and **65 components** structured under `src/navigation/`:

| Role Stack | Top-Level Tabs | Declared Child Stacks & Screens | Role Boundaries Preserved |
| :--- | :--- | :--- | :---: |
| **RootNavigator** | N/A | `Auth`, `Inactive`, `AdminRoot`, `ReceptionistRoot`, `TechnicianRoot` | YES |
| **AdminStack** | `Dashboard`, `Jobs`, `Add`, `Sales`, `Inventory` | 24 screens including `AdminJobDetail`, `Salary`, `Expenditure`, `Reports` | YES (Admin only) |
| **ReceptionistStack** | `Dashboard`, `Jobs`, `New Job`, `Attendance`, `Salary` | 16 screens including `CustomerIntake`, `Billing`, `JobAssignment`, `SalesList` | YES (Salary gated) |
| **TechnicianStack** | `Dashboard`, `Jobs`, `Attendance`, `Salary` | 8 screens including `MyJobsList`, `OnsiteVisit`, `UpdateWork`, `AllottedMaterials` | YES (Salary & billing gated) |

---

## 2. Findings & Architectural Issues

### Finding AUD-MOB-001 (HIGH — Mismatched Screen Name Drops Navigation Filter in Technician Dashboard)
- **ID:** `AUD-MOB-001`
- **Severity:** HIGH
- **Category:** Logic / Navigation Broken Link
- **Location:** `RepairShopApp/src/screens/technician/TechnicianDashboardScreen.tsx:43` vs `RepairShopApp/src/navigation/TechnicianJobsStack.tsx:16`
- **Evidence:**
  In `RepairShopApp/src/screens/technician/TechnicianDashboardScreen.tsx:43`:
  ```typescript
  navigation.navigate('Jobs', { screen: 'MyJobs', params: { filter: filterType } });
  ```
  In `RepairShopApp/src/navigation/TechnicianJobsStack.tsx:16`:
  ```typescript
  <Stack.Navigator screenOptions={{ headerShown: false }}>
    <Stack.Screen name="MyJobsList" component={MyJobsScreen} />
  ```
- **What is wrong:** The stack navigator `TechnicianJobsStack` declares its primary job listing screen with `name="MyJobsList"`. However, the Technician Dashboard quick-filter buttons (`In Progress`, `Waiting for Materials`, `Assigned`) issue a nested navigation request specifying target screen `name="MyJobs"`.
- **Impact:** React Navigation cannot resolve screen `"MyJobs"` inside stack `"Jobs"`. The navigation action fails to route to the filtered list with the intended status parameter, logging a console warning:
  `The action 'NAVIGATE' with payload {"name":"Jobs","params":{"screen":"MyJobs",...}} was not handled by any navigator.`
  The technician is left on the default view without the filter applied.
- **How to reproduce / verify:**
  Log in as a technician on the mobile app. Tap any status card on the dashboard (e.g. "In Progress"). Observe that the app does not filter the jobs list by that status.
- **Recommendation:** Align the screen names: either change `TechnicianJobsStack.tsx:16` to `name="MyJobs"` or update `TechnicianDashboardScreen.tsx:43` to `screen: 'MyJobsList'`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-MOB-002 (HIGH — Insecure Debug Keystore Configured for Android Release Builds)
- **ID:** `AUD-MOB-002`
- **Severity:** HIGH
- **Category:** Security / Release Build
- **Location:** `RepairShopApp/android/app/build.gradle:108`
- **Evidence:**
  ```groovy
  buildTypes {
      debug {
          signingConfig signingConfigs.debug
      }
      release {
          // Caution! In production, you need to generate your own keystore file.
          signingConfig signingConfigs.debug
  ```
- **What is wrong:** In `build.gradle`, the `release` build type is explicitly wired to `signingConfigs.debug`, which uses the publicly known React Native development keystore (`debug.keystore`, password `'android'`).
- **Impact:** Any release APK or Android App Bundle (AAB) generated locally via `./gradlew assembleRelease` or `./gradlew bundleRelease` is signed with an insecure debug certificate. Google Play Store automatically rejects bundles signed with debug certificates, and devices with Play Protect will flag the application as potentially malicious.
- **How to reproduce / verify:**
  Inspect line 108 of `RepairShopApp/android/app/build.gradle`.
- **Recommendation:** Configure a production release keystore via environment variables (`MYAPP_UPLOAD_STORE_FILE`, `MYAPP_UPLOAD_KEY_ALIAS`, `MYAPP_UPLOAD_STORE_PASSWORD`) in `build.gradle`.
- **Confidence:** 1.0 (verified in code).

---

### Finding AUD-MOB-003 (MEDIUM — Native Android Gradle Version Drift vs Expo `app.json`)
- **ID:** `AUD-MOB-003`
- **Severity:** MEDIUM
- **Category:** Drift / Build Configuration
- **Location:** `RepairShopApp/android/app/build.gradle:111-112` vs `RepairShopApp/app.json:20,38`
- **Evidence:**
  In `RepairShopApp/android/app/build.gradle:111-112`:
  ```groovy
  versionCode 4
  versionName "1.0.3"
  ```
  In `RepairShopApp/app.json:20,38`:
  ```json
  "version": "1.0.4",
  "android": {
    "versionCode": 5
  }
  ```
- **What is wrong:** The native Android Gradle configuration defines version `1.0.3` (code `4`), while Expo configuration defines version `1.0.4` (code `5`).
- **Impact:** Building with EAS uses `app.json` (code 5), whereas direct Gradle CLI builds produce code 4. Uploading a code 4 APK to Google Play Console will fail with a version collision error if code 5 has already been published.
- **How to reproduce / verify:**
  Compare `RepairShopApp/android/app/build.gradle` lines 111-112 with `RepairShopApp/app.json` lines 20 and 38.
- **Recommendation:** Sync `build.gradle` to `versionCode 5` and `versionName "1.0.4"`.
- **Confidence:** 1.0 (verified in code).

---

## 3. Hardware Integrations, GPS & Offline Capabilities

### 3.1 Attendance Selfie & GPS Verification
- **Camera Capture:** `RepairShopApp/src/components/shared/SelfieCapture.tsx` uses `expo-camera` with the front camera forced for attendance check-in.
- **Location Accuracy:** Requests `Location.Accuracy.High` with a 10-second timeout, falling back to `Location.Accuracy.Balanced` and `getLastKnownPositionAsync()`. High-accuracy GPS coordinates (`gps_lat`, `gps_lng`) are required before check-in submission.
- **Geofence Enforcement:** Geofence radius validation is computed on the device against shop coordinates fetched from `geofence_settings` (default radius 40m).

### 3.2 Role Confidentiality & Salary Screen Feature Flag
- **Staff Gating:** `RepairShopApp/src/screens/shared/SalaryScreen.tsx:470` evaluates `isSalaryComingSoonFor(role)`.
- For `technician` and `receptionist` roles, the screen renders `ComingSoon.tsx`, completely preventing staff from querying salary, advance payments, or staff rate endpoints from the mobile app.
