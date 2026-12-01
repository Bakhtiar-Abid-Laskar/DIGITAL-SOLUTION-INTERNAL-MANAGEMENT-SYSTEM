# Phase 2 — Android & Expo Mobile App Inventory (`RepairShopApp/`)

> Read-only factual discovery inventory of `RepairShopApp/` and `RepairShopApp/android/`. Every screen, navigation destination, native manifest entry, Gradle configuration, permission, context, hook, service, utility, and UI component is recorded with `file:line` citations. Secret values and keystore passwords are omitted.

---

## 1. App-Wide & Native Android Infrastructure

### 1.1 Android Manifests & Permissions

#### Primary Manifest (`RepairShopApp/android/app/src/main/AndroidManifest.xml:1-43`)
- **Declared `<uses-permission>` entries (`AndroidManifest.xml:2-12`)**:
  - `android.permission.ACCESS_COARSE_LOCATION` (`:2`)
  - `android.permission.ACCESS_FINE_LOCATION` (`:3`)
  - `android.permission.CAMERA` (`:4`)
  - `android.permission.INTERNET` (`:5`)
  - `android.permission.MODIFY_AUDIO_SETTINGS` (`:6`)
  - `android.permission.POST_NOTIFICATIONS` (`:7`)
  - `android.permission.READ_EXTERNAL_STORAGE` (`:8`; merged release manifest adds `android:maxSdkVersion="32"` at `merged_manifests/release/processReleaseManifest/AndroidManifest.xml:19`)
  - `android.permission.RECORD_AUDIO` (`:9`; present in manifest while `RepairShopApp/app.json:56` sets `recordAudioAndroid: false`)
  - `android.permission.SYSTEM_ALERT_WINDOW` (`:10`)
  - `android.permission.VIBRATE` (`:11`)
  - `android.permission.WRITE_EXTERNAL_STORAGE` (`:12`)
- **Hardware Features (`<uses-feature>`)**: None declared in `AndroidManifest.xml:1-43` or `merged_manifests/release/processReleaseManifest/AndroidManifest.xml:1-438`.
- **Package Visibility (`<queries>`, `:13-19`)**: `ACTION_VIEW` with category `BROWSABLE` and `scheme="https"`.
- **`<application>` Attributes (`:20`)**: `android:name=".MainApplication"`, `android:label="@string/app_name"`, `android:icon="@mipmap/ic_launcher"`, `android:roundIcon="@mipmap/ic_launcher_round"`, `android:allowBackup="true"`, `android:theme="@style/AppTheme"`, `android:supportsRtl="true"`, `android:enableOnBackInvokedCallback="false"`, `android:fullBackupContent="@xml/secure_store_backup_rules"`, `android:dataExtractionRules="@xml/secure_store_data_extraction_rules"`. (`usesCleartextTraffic` placeholder set `"false"` in release and `"true"` in debug/debugOptimized via `AgpConfiguratorUtils.kt:38-54`.)
- **Metadata (`<meta-data>`, `:21-27`)**:
  - `com.google.firebase.messaging.default_notification_color` -> `@color/notification_icon_color` (`#2563EB`)
  - `com.google.firebase.messaging.default_notification_icon` -> `@drawable/notification_icon`
  - `expo.modules.notifications.default_notification_color` -> `@color/notification_icon_color`
  - `expo.modules.notifications.default_notification_icon` -> `@drawable/notification_icon`
  - `expo.modules.updates.ENABLED` = `false`
  - `expo.modules.updates.EXPO_UPDATES_CHECK_ON_LAUNCH` = `ALWAYS`
  - `expo.modules.updates.EXPO_UPDATES_LAUNCH_WAIT_MS` = `0`
- **Launcher Activity `.MainActivity` (`:28-41`)**:
  - Attributes: `android:configChanges="keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode"`, `android:launchMode="singleTask"`, `android:windowSoftInputMode="adjustResize"`, `android:theme="@style/Theme.App.SplashScreen"`, `android:exported="true"`, `android:screenOrientation="portrait"`.
  - Intent Filters:
    1. `android.intent.action.MAIN` + `android.intent.category.LAUNCHER` (`:29-32`).
    2. Deep links (`android.intent.action.VIEW` + `DEFAULT` + `BROWSABLE`, `:33-40`) for schemes `repairshop` (`:37`), `exp+repairshopapp` (`:38`), `exp+digitalsolution` (`:39`).

#### Variant & Merged Manifests
- **Debug (`RepairShopApp/android/app/src/debug/AndroidManifest.xml:1-7`)**: `SYSTEM_ALERT_WINDOW` (`:4`), `android:usesCleartextTraffic="true"` (`:6`).
- **DebugOptimized (`RepairShopApp/android/app/src/debugOptimized/AndroidManifest.xml:1-7`)**: Identical (`SYSTEM_ALERT_WINDOW` `:4`, `android:usesCleartextTraffic="true"` `:6`).
- **Merged Release Manifest (`RepairShopApp/android/app/build/intermediates/merged_manifests/release/processReleaseManifest/AndroidManifest.xml:1-438`)**:
  - Additional permissions: `ACCESS_NETWORK_STATE` (`:68`), `USE_BIOMETRIC` (`:69`), `USE_FINGERPRINT` (`:70`), `RECEIVE_BOOT_COMPLETED` (`:71`), `WAKE_LOCK` (`:72`), `com.google.android.c2dm.permission.RECEIVE` (`:73`), `com.repairshop.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` (`signature`, `:75-79`), `BIND_GET_INSTALL_REFERRER_SERVICE` (`:80`), OEM launcher badge permissions (`:86-101`).
  - Additional `<queries>`: `IMAGE_CAPTURE` (`:36`), `ACTION_VIDEO_CAPTURE` (`:41`), `androidx.camera.extensions.action.VENDOR_ACTION` (`:44`), `GET_CONTENT` (`:47`), `OPEN_DOCUMENT_TREE` (`:54`), `ACTION_SEND` (`:59`).
  - Additional `<meta-data>`: `com.google.mlkit.vision.DEPENDENCIES`=`barcode_ui` (`:164-165`), `org.unimodules.core.AppLoader#react-native-headless` (`:167-168`), `com.facebook.soloader.enabled`=`true` (`:170-171`), `OkHttpGlideModule` (`:277-278`), `com.google.android.gms.version` (`:397-398`).
  - Merged Activities: `expo.modules.imagepicker.ExpoCropImageActivity` (`:187`), `com.canhub.cropper.CropImageActivity` (`exported=true`, `:224-225`), `com.google.mlkit.vision.codescanner.internal.GmsBarcodeScanningDelegateActivity` (`:232`), `expo.modules.notifications.service.NotificationForwarderActivity` (`:307`), `com.google.android.gms.common.api.GoogleApiActivity` (`:374`), `androidx.compose.ui.tooling.PreviewActivity` (`exported=true`, `:378-379`).
  - Merged Services: `ModuleDependencies` (`:174`), `androidx.camera.core.impl.MetadataHolderService` (`:205`), `MlKitComponentDiscoveryService` (`:238`), `expo.modules.location.services.LocationTaskService` (`foregroundServiceType="location"`, `:281-283`), `expo.modules.notifications.service.ExpoFirebaseMessagingService` (`MESSAGING_EVENT` priority `-1`, `:285-290`), `com.google.firebase.messaging.FirebaseMessagingService` (`MESSAGING_EVENT` priority `-500`, `:332-338`), `ComponentDiscoveryService` (`:340`), `TransportBackendDiscovery` (`:421`), `JobInfoSchedulerService` (`BIND_JOB_SERVICE`, `:428-431`).
  - Merged Receivers: `expo.modules.notifications.service.NotificationsService` (`NOTIFICATION_EVENT`, `BOOT_COMPLETED`, `REBOOT`, `QUICKBOOT_POWERON`, `MY_PACKAGE_REPLACED`, `:293-304`), `com.google.firebase.iid.FirebaseInstanceIdReceiver` (`exported=true`, `c2dm.permission.SEND`, `:316-326`), `androidx.profileinstaller.ProfileInstallReceiver` (`exported=true`, `:401-418`), `AlarmManagerSchedulerBroadcastReceiver` (`:434`).
  - Merged Providers: `ImagePickerFileProvider` (`:191`), `CropFileProvider` (`:214`), `MlKitInitProvider` (`:253`), `FileSystemFileProvider` (`:258`), `SharingFileProvider` (`:267`), `FirebaseInitProvider` (`:367`), `androidx.startup.InitializationProvider` (EmojiCompat, ProcessLifecycle, ProfileInstaller, `:382-394`).

### 1.2 Gradle, SDKs, Build Types, Signing & ProGuard
- **`RepairShopApp/android/settings.gradle:1-39`**: Applies `com.facebook.react.settings` & `expo-autolinking-settings` (`:20-23`), runs `useExpoModules()` (`:32`), sets `rootProject.name = 'Digital Solution'` (`:34`), calls `useExpoVersionCatalog()` (`:36`), includes `:app` (`:38`).
- **`RepairShopApp/android/gradle/wrapper/gradle-wrapper.properties:3`**: Gradle `8.14.3`.
- **Resolved SDK & Toolchain Versions (`react-native/gradle/libs.versions.toml:3-9,24,31` & `JdkConfiguratorUtils.kt:41-57`)**: `minSdk = 24`, `targetSdk = 36`, `compileSdk = 36`, `buildTools = 36.0.0`, `ndkVersion = 27.1.12297006`, `agp = 8.11.0`, `kotlin = 2.1.20`, `fresco = 3.6.0`, Java `VERSION_17`, Kotlin `jvmToolchain(17)`.
- **`RepairShopApp/android/gradle.properties:1-65`**: `reactNativeArchitectures=armeabi-v7a,arm64-v8a,x86,x86_64` (`:30`), `newArchEnabled=true` (`:37`), `hermesEnabled=true` (`:41`), `edgeToEdgeEnabled=true` (`:46,64`), `expo.gif.enabled=true` (`:49`), `expo.webp.enabled=true` (`:51`), `expo.webp.animated=false` (`:54`), `EX_DEV_CLIENT_NETWORK_INSPECTOR=true` (`:57`), `expo.useLegacyPackaging=false` (`:60`), `android.enablePngCrunchInReleaseBuilds=true` (`:25`).
- **`RepairShopApp/android/app/build.gradle:1-226`**:
  - Plugins: `com.android.application` (`:1`), `org.jetbrains.kotlin.android` (`:2`), `com.facebook.react` (`:3`), `com.google.gms.google-services` (`:184`).
  - `defaultConfig`: `namespace` & `applicationId = 'com.repairshop.app'` (`:90,92`), `versionCode 4` (`:95`), `versionName "1.0.3"` (`:96`) *(differs from `RepairShopApp/app.json:6,34` `1.0.4` / `versionCode 5` and `RepairShopApp/package.json:3` `1.0.4`)*.
  - `signingConfigs.debug` (`:101-106`): uses local `debug.keystore` (`keyAlias` `androiddebugkey`; password values omitted).
  - `buildTypes`: `debug` (`:109-111`), `debugOptimized` (RNGP `AgpConfiguratorUtils.kt:45-54`), `release` (`:115-121`: `signingConfig signingConfigs.debug`, `shrinkResources` false, `minifyEnabled` false, `proguardFiles "proguard-android.txt", "proguard-rules.pro"`, `crunchPngs` true).
  - `assembleRelease` hook (`:186-225`): copies `app-release.apk` to `releases/DS{YYYYMMDD}v{version}.apk`, `releases/DS{YYYY-MM-DD}v{version}.apk`, and `DigitalSolution-release.apk`.
- **`RepairShopApp/android/app/proguard-rules.pro:1-14`**: `-keep class com.swmansion.reanimated.** { *; }` (`:11`), `-keep class com.facebook.react.turbomodule.** { *; }` (`:12`).

### 1.3 Kotlin Entry Points & Native Android Resources
- **`RepairShopApp/android/app/src/main/java/com/repairshop/app/MainActivity.kt:1-61`**: Sets `R.style.AppTheme` before `super.onCreate(null)` (`:18-19`), `getMainComponentName()` returns `"main"` (`:26`), wraps `DefaultReactActivityDelegate` in `ReactActivityDelegateWrapper` (`:33-40`), overrides `invokeDefaultOnBackPressed()` for Android <= R (`:48-60`).
- **`RepairShopApp/android/app/src/main/java/com/repairshop/app/MainApplication.kt:1-56`**: Configures `ReactNativeHostWrapper` / `DefaultReactNativeHost` (`".expo/.virtual-metro-entry"`, `PackageList`, `isNewArchEnabled`, `:21-36`), calls `loadReactNative` & `ApplicationLifecycleDispatcher.onApplicationCreate` (`:41-50`).
- **XML Resources**: `values/colors.xml:1-7` (`#FFFFFF`, `#023c69`, `notification_icon_color: #2563EB`), `values-night/colors.xml:1`, `values/strings.xml:1-3` (`app_name = "Digital Solution"`), `values/styles.xml:1-11` (`AppTheme` DayNight NoActionBar, `Theme.App.SplashScreen`), `drawable/ic_launcher_background.xml:1-6`, `drawable/rn_edit_text_material.xml:1-37`, `mipmap-anydpi-v26/ic_launcher*.xml`, `drawable-{mdpi..xxxhdpi}/{notification_icon,splashscreen_logo}.png`, `mipmap-{mdpi..xxxhdpi}/ic_launcher*.webp`.

### 1.4 Expo, EAS, Root JS, Tokens & PWA Config
- **`RepairShopApp/app.json:1-82`**: Name `"Digital Solution"`, slug `"digitalsolution"`, scheme `"repairshop"`, version `"1.0.4"`, jsEngine `"hermes"`, orientation `"portrait"`, iOS bundleId `"com.repairshop.app"` (`NSCameraUsageDescription`, `NSLocationWhenInUseUsageDescription`), Android package `"com.repairshop.app"`, `versionCode: 5`, permissions `["CAMERA", "ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "POST_NOTIFICATIONS"]`, `googleServicesFile: "./google-services.json"`, plugins (`expo-secure-store`, `expo-camera` `recordAudioAndroid: false`, `expo-location` `isAndroidBackgroundLocationEnabled: false`, `expo-notifications`, `expo-font`), EAS `projectId: "9e74d61a-0e68-4312-a3ce-4114cf44a72d"`, `owner: "bakhtiarabid02"`.
- **`RepairShopApp/google-services.json` & `RepairShopApp/android/app/google-services.json`**: Firebase Android client config (`project_id: "digitalsolution-76a79"`, `package_name: "com.repairshop.app"`).
- **`RepairShopApp/.env`**: Defines `EXPO_PUBLIC_SUPABASE_URL` (`:1`), `EXPO_PUBLIC_SUPABASE_ANON_KEY` (`:2`), `EXPO_PUBLIC_RESET_REDIRECT_URL` (`:4`).
- **`RepairShopApp/index.ts:1-9`**: Imports `'react-native-gesture-handler'` and registers `App`.
- **`RepairShopApp/App.tsx:1-78`**: Injects web CSS fixes (`font-size: 16px`, `overflow: hidden`, `:21-44`), creates singleton `new QueryClient()` (`:46`), loads `Inter` fonts via `useFonts` (`:49-57`; no `expo-splash-screen` call), mounts `GestureHandlerRootView > ErrorBoundary > QueryClientProvider > SafeAreaProvider > ToastProvider > PdfProgressProvider > AuthProvider > AppConfigProvider > RootNavigator` (`:60-68`).
- **`RepairShopApp/src/config/featureFlags.ts:1-56`**: `SALARY_COMING_SOON_ENABLED` reads `EXPO_PUBLIC_SALARY_COMING_SOON` defaulting to `true` (`:10-15`); `SALARY_COMING_SOON_ROLES = ['technician', 'reception', 'receptionist']` (`:17-21`); exports `normalizeRole`, `isSalaryComingSoonFor`, `isSalaryComingSoon`.
- **`RepairShopApp/src/tokens.ts:1-245`**: `FONTS` (`Inter` `:6-11`), `colors` (`:17-106`), `QUICK_ACTION_COLORS` (`:108-117`), `spacing`, `radius`, `typography`, `shadow`, `kpiAccents`, `SPRING` (`:119-197`), `FLAT_TAB_HEIGHT = 60` (`:202-204`), `STATUS_CARD` (`:220-229`), `PRIORITY_CARD` (`:237-241`).
- **`RepairShopApp/public/manifest.webmanifest:1-26` & `sw.js:1-77`**: Standalone Web PWA manifest (`theme_color: "#2563EB"`, icons `/assets/icon.png`) and Web Push service worker (`skipWaiting`, `clients.claim`, `push`, `notificationclick`, `pushsubscriptionchange`).
- **`RepairShopApp/vercel.json:1-49`**: Expo Web SPA deployment (`outputDirectory: "dist"`, `Permissions-Policy: camera=(self), geolocation=(self), microphone=()`, `X-Frame-Options: DENY`, SPA fallback rewrite to `/index.html`).

---

## 2. Navigation Graph, Contexts, Hooks, Services, Utils & Persistence

### 2.1 Navigation Files & Deep Linking (`RepairShopApp/src/navigation/`)
| File | Role / Type | Registered Routes (`file:line`) |
|---|---|---|
| `navigationRef.ts:1-3` | Global ref | `createNavigationContainerRef<any>()` used by `usePushNotifications.ts` (`:3`) |
| `RootNavigator.tsx:1-159` | Root Switch + Linking | `ResetPassword` (`reset-password`), `Auth` (`login`), `Inactive` (`inactive`), `AdminRoot`, `ReceptionistRoot`, `TechnicianRoot`, `Fallback` (`*`). Deep-link prefixes: `'repairshop://'`, `'exp+repairshopapp://'`, `'exp+digitalsolution://'`, web origin (`:21-156`) |
| `AdminTabs.tsx:1-110` | Admin Bottom Tabs | `Dashboard` (`OverviewScreen`, `:35`), `Jobs` (`AdminJobsScreen`, `:36`), `Add` (FAB Quick Actions `BottomSheet` -> `CustomerIntake` / `NewSaleScreen`, `:51-86`), `Sales` (`SalesListScreen`, `:47`), `Inventory` (`InventoryScreen`, `:48`) |
| `AdminStack.tsx:1-62` | Admin Native Stack | `AdminTabs` (`:33`) + 23 stack routes (`AdminJobDetail`, `JobDetail`, `Salary`, `Expenditure`, `AdminCreateStaff`, `Attendance`, `ProfileScreen`, `Profile`, `Notifications`, `CustomerIntake`, `JobAssignment`, `NewSaleScreen`, `Inventory`, `Customers`, `AllottedMaterialsScreen`, `SalesList`, `SaleDetail`, `Billing`, `PendingPayments`, `Users`, `Reports`, `PurchaseIntake`, `StaffAttendanceOverview`, `:36-58`) |
| `ReceptionistTabs.tsx:1-110` | Receptionist Bottom Tabs | `Dashboard` (`DashboardScreen`, `:36`), `Jobs` (`ReceptionistJobsStack`, `:37`), `New Job` (FAB Quick Actions `BottomSheet`, `:52-87`), `Attendance` (`AttendanceScreen`, `:48`), `Salary` (`shared/SalaryScreen`, `:49`) |
| `ReceptionistJobsStack.tsx:1-34` | Nested Jobs Stack | `JobList`, `JobDetail`, `Billing`, `CustomerIntake`, `JobAssignment`, `Notifications`, `Attendance`, `NewSaleScreen`, `AnalyticsScreen`, `InventoryScreen`, `ProfileScreen` (`:21-31`) |
| `ReceptionistStack.tsx:1-43` | Receptionist Stack | `ReceptionistTabs` (`:25`) + 15 stack routes (`:26-40`) |
| `TechnicianTabs.tsx:1-28` | Technician Bottom Tabs | `Dashboard` (`TechnicianDashboardScreen`, `:22`), `Jobs` (`TechnicianJobsStack`, `:23`), `Attendance` (`AttendanceScreen`, `:24`), `Salary` (`shared/SalaryScreen`, `:25`) |
| `TechnicianJobsStack.tsx:1-26` | Nested Tech Jobs Stack | `MyJobsList` (`:17`), `OnsiteVisit` (`:18`), `UpdateWork` (`:19`), `Notifications` (`:20`), `Attendance` (`:21`), `ProfileScreen` (`:22`), `AllottedMaterials` (`technician/AllottedMaterialsScreen`, `:23`) |
| `TechnicianStack.tsx:1-27` | Technician Stack | `TechnicianTabs` (`:17`) + 7 stack routes (`OnsiteVisit`, `UpdateWork`, `Notifications`, `ProfileScreen`, `Profile`, `AllottedMaterialsScreen` [`shared/AllottedMaterialsScreen`], `TechnicianReports`, `:18-24`) |
| `CustomTabBar.tsx:1-199` | Shared Tab Bar | Role accent styling, `FLAT_TAB_HEIGHT = 60`, elevated `-18px` center FAB (`'New Job'` / `'Add'`) |

- **Navigator & Linking Identifier Differences Observed**:
  - `RootNavigator.tsx:99` defines linking key `MyJobs: 'technician/jobs'`, while `TechnicianTabs.tsx:23` registers tab `'Jobs'`.
  - `ReceptionistTabs.tsx:49` and `TechnicianTabs.tsx:25` register `'Salary'`, which has no entry in `RootNavigator.tsx` linking config.
  - `TechnicianDashboardScreen.tsx:230` calls `navigation.navigate('Jobs', { screen: 'MyJobs' })`, while `TechnicianJobsStack.tsx:17` registers `'MyJobsList'`.
  - `TechnicianStack.tsx:23` mounts `screens/shared/AllottedMaterialsScreen.tsx`, while `TechnicianJobsStack.tsx:23` mounts `screens/technician/AllottedMaterialsScreen.tsx`.

### 2.2 Contexts, Hooks, Services, Utils, Types & Persistence
- **Contexts (`RepairShopApp/src/context/`)**:
  - `AuthContext.tsx:1-222`: Auth state, `onAuthStateChange` (`PASSWORD_RECOVERY`), `Linking` deep links via `parseAuthUrl`, `AppState` foreground `fetchUserRow`, `signOut()` calling `unregisterCurrentDeviceToken()`.
  - `AppConfigContext.tsx:1-127`: Parallel fetches `ui_job_statuses`, `ui_priorities`, `ui_service_locations`, `ui_payment_statuses`, `ui_sale_statuses`, `ui_payment_methods`, `ui_roles` (`:61-67`).
  - `PdfProgressContext.tsx:1-100`: `generatePdf` progress state + `<PdfProgressModal />`.
  - `ToastContext.tsx:1-247`: `showToast` banner + `showAlert` (`Alert.alert` native, custom modal/`confirm` web).
- **Hooks (`RepairShopApp/src/hooks/`)**:
  - `useBottomInsetPadding.ts:1-26` (`'nav'` / `'nav_actions'`), `useCameraPermission.ts:1-34` (`useCameraPermissions`), `useLocationPermission.ts:1-43` (foreground permission + `Linking.openSettings`), `usePushNotifications.ts:1-398` (Android `'default'` channel `"RepairShop"`, permission request, Expo token -> `.rpc('register_device_token')`, web push check, Realtime `notifications` INSERT chime + OS/web notification, cold-start handler, `unregisterCurrentDeviceToken`), `useRealtimeSubscription.ts:1-49`.
- **Libs (`RepairShopApp/src/lib/`)**:
  - `auth.ts:1-28` (`fetchUserRow`), `supabase.ts:1-68` (`ExpoSecureStoreAdapter` on native, `safeWebStorage` on web; reads `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY` with fallback literals `:55-56`), `invoiceService.ts:1-239` (calls Edge Function `generate-invoice`, prints/shares via `expo-print` & `expo-sharing` or web print), `jobCardService.ts:1-251`, plus mirrored `src/lib/shared/` (`@repairshop/shared`).
- **Utils (`RepairShopApp/src/utils/`)**:
  - `authLink.ts:1-43`, `compressImage.ts:1-15` (`1080px` width, `0.7` quality `WEBP`), `distance.ts:1-25` (Haversine meters), `errorMessages.ts:1-67`, `openWhatsAppChat.ts:1-49`, `playNotificationSound.ts:1-98` (`Web Audio` / `expo-av`), `rememberMe.ts:1-106`, `storagePaths.ts:1-7`, `supabaseStorage.ts:1-42` (`fetch().blob()` or `expo-file-system/legacy` base64), `webPushManager.ts:1-211`.
- **Local Types (`RepairShopApp/src/types/`)**: `attendance.ts`, `billing.ts`, `job.ts`, `onsiteVisit.ts`, `user.ts`.
- **Persistence / Offline State Summary**: Auth session & Remember-Me persist in `expo-secure-store` (native) / `localStorage` (web). React Query (`App.tsx:46`) holds in-memory query cache (`CustomersScreen`, `PendingPaymentsScreen`, `SalesListScreen`), and `storageUrlCache.ts` holds an in-memory signed-URL `Map`. Local SQLite/Room DB, WorkManager tasks, offline mutation queues, and `NetInfo` connectivity listeners do not exist in `RepairShopApp/`.

---

## 3. All Screens Inventory (`RepairShopApp/src/screens/` — 38 Files)

| # | Screen Name | File (`RepairShopApp/src/screens/...`) | Roles | Reached Via / Entry Status | Primary Data Calls & Realtime | Hardware Permissions | States (`L`/`E`/`Err`/`Off`) |
|---:|---|---|---|---|---|---|---|
| 1 | `LoginScreen` | `auth/LoginScreen.tsx:1-1009` | Public | Stack `Auth` (`login`), `Fallback` (`*`); JS entry when `!session` | `signInWithPassword`, `users`, `.rpc('record_user_login')`, `resetPasswordForEmail`, `rememberMe` | None | `L` btn / `Err` inline shake / `Off` network text |
| 2 | `ResetPasswordScreen` | `auth/ResetPasswordScreen.tsx:1-320` | Recovery session | Stack `ResetPassword` (`reset-password`) | `supabase.auth.updateUser`, `signOut` | None | `L` btn / `Err` inline+toast / `Off` fallback msg |
| 3 | `OverviewScreen` | `admin/OverviewScreen.tsx:1-423` | `admin` | `AdminTabs -> Dashboard` (`admin`); Admin entry | `notifications`, `jobs`, `invoices`, `sales`, `attendance`, `inventory`, `signOut` | None | `L` `'-'` / `E` sheets / `Err` none / `Off` none |
| 4 | `AdminJobsScreen` | `admin/AdminJobsScreen.tsx:1-220` | `admin` | `AdminTabs -> Jobs` (`admin/jobs`) | `.rpc('get_job_status_counts')`, `jobs`; Realtime `jobs` | None | `L`/`E` via `<JobList>` / `Err` thrown |
| 5 | `AdminJobDetailScreen` | `admin/AdminJobDetailScreen.tsx:1-254` | `admin` | `AdminJobDetail`, `JobDetail` | `jobs`, `job_technicians`, `job_materials`, `invoices`; Realtime 3 tables | None | `L` skeleton / `E` text / `Err` `<ErrorState>`+toast |
| 6 | `StaffScreen` | `admin/StaffScreen.tsx:1-774` | `admin` | `Users` (`admin/staff`) | `users`, `attendance`, `.rpc('admin_manage_staff_status')`, fn `admin-delete-user`, `.rpc('admin_update_staff_details')` | None | `L` skeleton / `E` `<EmptyState>` / `Err` toast |
| 7 | `AdminCreateStaffScreen` | `admin/AdminCreateStaffScreen.tsx:1-385` | `admin` | `AdminCreateStaff` (`admin/staff/new`) | `auth.getSession`, Edge fn `admin-create-user` | None | `L` btn / `Err` toast |
| 8 | `StaffAttendanceOverviewScreen` | `admin/StaffAttendanceOverviewScreen.tsx:1-809` | `admin` | `StaffAttendanceOverview` (`admin/attendance-overview`) | `users`, `attendance`, `auth.getUser`, `storageUrlCache` | None | `L` skeleton+spinner / `E` `<EmptyState>` / `Err` alert |
| 9 | `SalaryScreen` (Admin) | `admin/SalaryScreen.tsx:1-501` | `admin` | `Salary` (`admin/salary`) | `users`, Edge fn `calculate-monthly-salary` | None | `L` skeleton / `E` `<EmptyState>` / `Err` toast |
| 10 | `ExpenditureScreen` | `admin/ExpenditureScreen.tsx:1-661` | `admin` | `Expenditure` (`admin/expenditure`) | `payments` select & insert | None | `L` skeleton / `E` `<EmptyState>` / `Err` toast |
| 11 | `PurchaseIntakeScreen` | `admin/PurchaseIntakeScreen.tsx:1-1447` | `admin` | `PurchaseIntake` (`admin/purchases/new`) | `.rpc('search_suppliers')`, `.rpc('search_products_catalog')`, Storage `purchase-invoices`, `.rpc('log_inventory_purchase')` | `ImagePicker` Camera + MediaLibrary | `L` spinners / `Err` banner+toast |
| 12 | `ReportsScreen` | `admin/ReportsScreen.tsx:1-451` | `admin` | `Reports` (`admin/reports`) | `jobs`, `invoices`, `sales`, `users` | None | `L` skeleton / `E` text |
| 13 | `DashboardScreen` (Recept.) | `receptionist/DashboardScreen.tsx:1-309` | `receptionist` | `ReceptionistTabs -> Dashboard`; Receptionist entry | `notifications`, `jobs`, `signOut`; Realtime `jobs` | None | `L` `'-'` / `E` sheet |
| 14 | `JobListScreen` | `receptionist/JobListScreen.tsx:1-202` | `receptionist` | `ReceptionistTabs -> Jobs -> JobList` | `.rpc('get_job_status_counts')`, `jobs`; Realtime `jobs` | None | `L`/`E` via `<JobList>` |
| 15 | `JobDetailScreen` | `receptionist/JobDetailScreen.tsx:1-254` | `receptionist` | `JobDetail` (`jobs/:jobId`) | `jobs`, `job_technicians`, `job_materials`, `invoices`; Realtime 3 tables | None | `L` skeleton / `E` text / `Err` `<ErrorState>`+toast |
| 16 | `CustomerIntakeScreen` | `receptionist/CustomerIntakeScreen.tsx:1-465` | `admin`, `receptionist` | `CustomerIntake` + FAB sheet | `job_types_staff_catalog` fallback `job_types`, `ui_device_types` | None | `L` placeholder / `Err` inline+toast |
| 17 | `JobAssignmentScreen` | `receptionist/JobAssignmentScreen.tsx:1-424` | `admin`, `receptionist` | `JobAssignment` from `CustomerIntakeScreen` | `.rpc('generate_job_code')`, `.rpc('find_or_create_customer')`, `.rpc('find_or_create_device_type')`, `jobs`, `job_technicians`, `printJobCard`, `openWhatsAppChat` | None | `L` btn / `Err` toast |
| 18 | `BillingScreen` | `receptionist/BillingScreen.tsx:1-664` | `admin`, `receptionist` | `Billing` (`billing/:jobId?`) | `jobs`, `job_materials`, `invoices`, RPCs (`create_revised_invoice`, `find_or_create_customer`, `create_invoice`, `update_invoice`, `claim_invoice_serials`), fns (`notify-on-finance-event`, `send-invoice-email`), `generatePdf` | None | `L` skeleton / `E` text / `Err` `<ErrorState>`+toast |
| 19 | `NewSaleScreen` | `receptionist/NewSaleScreen.tsx:1-609` | `admin`, `receptionist` | `NewSaleScreen` (`sales/new`) + FAB sheet | `inventory`, RPCs (`find_or_create_customer`, `create_invoice`, `claim_invoice_serials`), `generatePdf`, `openWhatsAppChat` | None | `L` btn / `E` item checks / `Err` inline+toast |
| 20 | `CustomersScreen` | `receptionist/CustomersScreen.tsx:1-915` | `admin`, `receptionist` | `Customers` (`customers`) | React Query `.rpc('search_customers_v2')`, `jobs`, `sales`, `.rpc('update_customer_profile')`; Realtime `customers` | None | `L` skeleton+spinner / `E` `<EmptyState>` / `Err` toast / `Off` RQ cache |
| 21 | `AnalyticsScreen` | `receptionist/AnalyticsScreen.tsx:1-354` | `receptionist` | `AnalyticsScreen` (`analytics`) | `jobs` count queries | None | `L` skeleton |
| 22 | `AttendanceScreen` | `shared/AttendanceScreen.tsx:1-1261` | `admin`, `receptionist`, `technician` | Tab `Attendance` / Admin Stack `Attendance` | `attendance`, `geofence_settings`, `.rpc('check_leave_conflict')`, `employee_leave`, `<SelfieCapture>` Edge upload; Realtime `attendance` | Camera & Location via `<SelfieCapture>` (`:590,633`) | `L` `<LoadingState>` / `Err` alert+toast |
| 23 | `AllottedMaterialsScreen` (Shared) | `shared/AllottedMaterialsScreen.tsx:1-297` | `admin`, `receptionist`, `technician` | `AllottedMaterialsScreen` (`allotted-materials`) | `material_allotments`, `.rpc('return_allocated_material')`, `.rpc('notify_technician_allocated_material')`; Realtime | None | `L` skeleton / `E` `<EmptyState>` / `Err` `<ErrorState>`+toast |
| 24 | `InventoryScreen` | `shared/InventoryScreen.tsx:1-669` | `admin`, `receptionist` | Admin Tab `Inventory` / Stack `InventoryScreen` | `inventory`, `products`, `.rpc('get_purchase_history')`; Realtime | None | `L` skeleton / `E` `<EmptyState>` / `Err` toast |
| 25 | `PendingPaymentsScreen` | `shared/PendingPaymentsScreen.tsx:1-1238` | `admin`, `receptionist` | `PendingPayments` (`pending-payments`) | React Query `.rpc('get_pending_invoices')` fallback `invoices`, `.rpc('record_installment_payment')`, `Print`, fn `notify-on-finance-event`, `openWhatsAppChat`; Realtime | None | `L` skeleton / `E` `<EmptyState>` / `Err` `<ErrorState>`+toast / `Off` RQ cache |
| 26 | `SalesListScreen` | `shared/SalesListScreen.tsx:1-281` | `admin`, `receptionist` | Admin Tab `Sales` / Stack `SalesList` | React Query `invoice_items`, `invoices`; Realtime | None | `L` skeleton / `E` `<EmptyState>` / `Off` RQ cache |
| 27 | `SaleDetailScreen` | `shared/SaleDetailScreen.tsx:1-254` | `admin`, `receptionist` | `SaleDetail` (`sales/:invoiceId`) | `invoices`, `generatePdf`, `openWhatsAppChat` | None | `L` spinner / `Err` `<ErrorState>`+toast |
| 28 | `NotificationsScreen` | `shared/NotificationsScreen.tsx:1-489` | `admin`, `receptionist`, `technician` | `Notifications` (`notifications`) + Bell | `notifications` counts/list/updates; Realtime | None | `L` skeleton / `E` `<EmptyState>` |
| 29 | `ProfileScreen` | `shared/ProfileScreen.tsx:1-247` | `admin`, `receptionist`, `technician` | `ProfileScreen` (`profile`), `Profile` (`profile-settings`) | `users`, `auth.updateUser`, `auth.signInWithPassword`, Storage `avatars`, `signOut` | `ImagePicker.requestCameraPermissionsAsync()` (`:130`) | `L` child spinners / `Err` toast |
| 30 | `SalaryScreen` (Employee) | `shared/SalaryScreen.tsx:1-517` | `receptionist`, `technician` | Tab `Salary` (gated by `isSalaryComingSoonFor(role)` to `<ComingSoon />` `:477-485`) | `staff_rates`, `salary`, fn `calculate-monthly-salary`, `employee_leave`, `Print`, `Sharing`; Realtime `employee_leave` | Android `StorageAccessFramework.requestDirectoryPermissionsAsync()` (`:287`) | `L` spinner / `E` child cards / `Err` toast |
| 31 | `InactiveUserScreen` | `shared/InactiveUserScreen.tsx:1-137` | Inactive authenticated | Stack `Inactive` when `!isActive` | `refreshProfile`, `signOut` (`AuthContext`) | None | `L` btn / `Err`/`Off` `statusMessage` |
| 32 | `LoadingScreen` | `shared/LoadingScreen.tsx:1-23` | Bootstrap state | Rendered by `RootNavigator` while `isLoading` | None | None | `L` `<SkeletonList count={5} />` |
| 33 | `TechnicianDashboardScreen` | `technician/TechnicianDashboardScreen.tsx:1-457` | `technician` | `TechnicianTabs -> Dashboard`; Tech entry | `.rpc('get_job_status_counts')`, `jobs`, `notifications`, `.rpc('get_technician_pending_salary')`, `signOut`; Realtime (`jobs`, `job_technicians` unfiltered channel `tech-dashboard-${user.id}` `:202`) | None | `L` `'-'` / `E` `<EmptyState>` |
| 34 | `MyJobsScreen` | `technician/MyJobsScreen.tsx:1-227` | `technician` | `TechnicianTabs -> Jobs -> MyJobsList` | `.rpc('get_job_status_counts')`, `jobs`, `notifications`; Realtime `jobs` & `job_technicians` (`technician_id=eq.${user.id}`) | None | `L`/`E` via `<JobList>` |
| 35 | `OnsiteVisitScreen` | `technician/OnsiteVisitScreen.tsx:1-377` | `technician` | `OnsiteVisit` (`onsite-visit`) / redirect from `UpdateWorkScreen` | `jobs`, `job_technicians`, `onsite_visits`, `.rpc('record_onsite_arrival_checkin')`, 3 `<SelfieCapture>` steps | Camera & Location via 3 `<SelfieCapture>` (`:191,228,264`) | `L` skeleton / `Err` `<ErrorState>`+toast |
| 36 | `UpdateWorkScreen` | `technician/UpdateWorkScreen.tsx:1-803` | `technician` | `UpdateWork` (`work/:jobId?`) | `job_types`, `jobs`, `job_technicians`, `onsite_visits`, `job_materials`, `.rpc('set_job_service_type')`, `.rpc('complete_job_materials')`; Realtime | Scanner via `AddMaterialModal`; Selfie via `OnsiteVisitScreen` | `L` skeleton / `E` `<EmptyState>` / `Err` `<ErrorState>`+toast |
| 37 | `AllottedMaterialsScreen` (Tech) | `technician/AllottedMaterialsScreen.tsx:1-307` | `technician` | `TechnicianJobsStack -> AllottedMaterials` (`AddMaterialModal` passes `jobId`) | `material_allotments`, `.rpc('use_material_allotment')` | None | `L` skeleton / `E` `<EmptyState>` / `Err` `<ErrorState>`+`alert` |
| 38 | `TechnicianReportsScreen` | `technician/TechnicianReportsScreen.tsx:1-609` | `technician` | `TechnicianReports` (`technician/reports`) | `jobs` (`job_technicians`), `onsite_visits`, `job_materials` | None | `L` skeleton / `E` `<EmptyState>` |

### Screen-Level UI Elements & Behavior Details (Grouped by Role)

#### Auth (`LoginScreen`, `ResetPasswordScreen`)
- `LoginScreen.tsx:1-1009`: Service category cards (`:63,68`), Email/Password `TextInput`s (`:369,394`), Show/hide password (`:415`), Remember Me (`:430`), Forgot Password `<Modal>` (`:482-581`) with `resetPasswordForEmail` (`:227`), Sign In (`:448`), Contact Admin `mailto:` (`:243,474`), error shake animation (`triggerErrorShake` `:201`).
- `ResetPasswordScreen.tsx:1-320`: New/Confirm password `TextInput`s (`:127,152`) with eye toggles (`:136,161`), submit (`:174`), cancel (`:182`) or post-reset button (`:108`).

#### Admin (`Overview`, `AdminJobs`, `AdminJobDetail`, `Staff`, `AdminCreateStaff`, `StaffAttendanceOverview`, `Salary`, `Expenditure`, `PurchaseIntake`, `Reports`)
- `OverviewScreen.tsx:1-423`: 2x2 KPI grid (`:185-204`), 10 `quickActions` (`:154-189`), `Alerts` (`:206-235`), Notifications `<BottomSheet>` (`:239-302`), Menu `<BottomSheet>` (`:305-327`), Logout `<BottomSheet>` (`:330-339`).
- `AdminJobsScreen.tsx:1-220`: Wraps `<JobList />` (`onJobPress` -> `AdminJobDetail` `:207`), 6-status count RPC with fallback, Realtime `jobs`.
- `AdminJobDetailScreen.tsx:1-254`: `<JobDetailShell>`, Reassign technician `<TechnicianPicker>` (`:199-203`), `<LineItemTable editable={false}>` (`:169`), `<JobDetailActions>` (Billing, Print Job Card, WhatsApp Ready).
- `StaffScreen.tsx:1-774`: Add `+` -> `AdminCreateStaff` (`:403-407`), search/filter tabs (`:415-423`), Options `<BottomSheet>` (Edit, Attendance, Toggle Active, Delete, `:454-501`), Edit `<BottomSheet>` (`:504-579`), Attendance `<BottomSheet>` (`:582-608`).
- `AdminCreateStaffScreen.tsx:1-385`: Name/Email/Password/Phone inputs (`:115-151`), Role picker `<BottomSheet>` (`:189-210`), Admin role confirmation sheet (`:213-243`), `functions.invoke('admin-create-user')` (`:72`).
- `StaffAttendanceOverviewScreen.tsx:1-809`: 4 KPI cards (`Total Staff`, `Present`, `Late` 10:30 IST rule, `Absent`, `:408-420`), filter tabs, Allow/Deny review actions (`:357,363` updating `attendance` `:280`), Selfie Preview `<Modal>` with GPS coords (`:486-532`).
- `admin/SalaryScreen.tsx:1-501`: Month selector `<BottomSheet>` (`:244-257`), active staff list, Breakdown `<BottomSheet>` (`:260-319`) calling `calculate-monthly-salary` for preview/calculate/mark_paid (`:119,144,161`).
- `ExpenditureScreen.tsx:1-661`: Month picker, category summary & breakdown `<BottomSheet>` (`:338-392`), Add Expenditure `<BottomSheet>` (`:395-431` inserting into `payments` `:199`).
- `PurchaseIntakeScreen.tsx:1-1447`: 2-step form — Step 1 supplier typeahead (`search_suppliers`), GSTIN/contact, invoice # & date, invoice photo (`ImagePicker` Camera/MediaLibrary -> `compressImage` -> `purchase-invoices` Storage bucket `:299-315`), product typeahead (`search_products_catalog`); Step 2 SKU, HSN, unit pills, qty/rates/GST, live totals, low-stock/location/notes -> `.rpc('log_inventory_purchase')` (`:387`).
- `ReportsScreen.tsx:1-451`: Month picker `<BottomSheet>`, clickable bar chart (`Received`, `In Progress`, `Completed` -> `Jobs`), top-5 technician leaderboard (`:235-249`).

#### Receptionist (`Dashboard`, `JobList`, `JobDetail`, `CustomerIntake`, `JobAssignment`, `Billing`, `NewSale`, `Customers`, `Analytics`)
- `DashboardScreen.tsx:1-309`: `<RoleDashboard>` 4 KPIs (`:134-137`), 7 `quickActions` (`:123-130`), Notifications/Menu/Logout `<BottomSheet>`s (`:159-259`).
- `JobListScreen.tsx:1-202`: `<JobList />` -> `JobDetail` (`:193`).
- `JobDetailScreen.tsx:1-254`: Mirrors `AdminJobDetailScreen.tsx` for receptionist role.
- `CustomerIntakeScreen.tsx:1-465`: Step 1 `<CustomerTypeaheadMobile>` (`:272-286`), optional `job_types_staff_catalog` dropdown (`:300-306`), Device Type `<CreatableDropdown>` (`:321-333`), issue/items received, `<SegmentedControl>` location/priority (`:344,358`) -> `JobAssignment`.
- `JobAssignmentScreen.tsx:1-424`: Step 2 `<TechnicianPicker>` (`:279-284`), submits `.rpc('generate_job_code')`, `find_or_create_customer`, `find_or_create_device_type`, `.from('jobs').insert`, `.from('job_technicians').insert`; post-create view offers Print Job Card, Billing (`:151`), WhatsApp (`:186`), `Create Another`, `Done`.
- `BillingScreen.tsx:1-664`: Step 1 Review (`service_charge` + `job_materials`); Step 2 Itemized (`<ItemizedBillTable>`, `<ItemizedBillTotals>`, `<PaymentRecordingBox>`, Print PDF via `generatePdf`, WhatsApp `notify-on-finance-event` / `openWhatsAppChat`, Email `send-invoice-email`, Save/Update/Revise RPCs).
- `NewSaleScreen.tsx:1-609`: Step 1 `<SaleCustomerForm>` + `<SaleItemsList>`; Step 2 `<ItemizedBillTable>` + `<ItemizedBillTotals>` + inline payment card (`"Pay Full"`, amount, method chips, `:505-553`) -> `find_or_create_customer` + `create_invoice` + `claim_invoice_serials` -> `<SaleSuccessCard>`.
- `CustomersScreen.tsx:1-915`: Searchable customer list + 4-tab Customer Modal (`Overview` + `.rpc('update_customer_profile')`, `Ledger` `<CustomerLedgerView>`, `Jobs` -> `JobDetail`, `Sales`).
- `AnalyticsScreen.tsx:1-354`: Month picker + interactive status bar chart (`Received`, `In Progress`, `Completed`).

#### Shared & Technician (`Attendance`, `AllottedMaterials`, `Inventory`, `PendingPayments`, `SalesList`, `SaleDetail`, `Notifications`, `Profile`, `Salary`, `InactiveUser`, `Loading`, `TechnicianDashboard`, `MyJobs`, `OnsiteVisit`, `UpdateWork`, `TechnicianReports`)
- `AttendanceScreen.tsx:1-1261`: Month label + 7-day calendar strip (`:431-457`), daily check-in/check-out `<SelfieCapture />` (`:590,633`), `"Mark Leave"` / `"Mark Half Day"` (`:642,648` -> `confirmModalVisible` + `employee_leave` & `attendance`), 15/100 history (`:703`), selfie preview `<Modal>` (`:717-775`).
- `shared/AllottedMaterialsScreen.tsx:1-297`: Search `material_allotments`, open source job (`AdminJobDetail`/`JobDetail`/`UpdateWork`), Mark Returned (`.rpc('return_allocated_material')`), Remind (`.rpc('notify_technician_allocated_material')`).
- `technician/AllottedMaterialsScreen.tsx:1-307`: View allotments & apply chosen quantity to a job via `.rpc('use_material_allotment')` (`:108`).
- `InventoryScreen.tsx:1-669`: Tabs (Stock vs Purchase History), Stock filters (`All`/`Low`/`Out`), `<InventoryFormSheet>`, `<PurchaseDetailModalMobile>`, Admin FAB -> `PurchaseIntake`, Admin delete/soft-deactivate `products`.
- `PendingPaymentsScreen.tsx:1-1238`: Customer-grouped unpaid/partial invoices (`get_pending_invoices`), WhatsApp reminder (`notify-on-finance-event` / `openWhatsAppChat`), Installment `<Modal>` (`.rpc('record_installment_payment')`, receipt print).
- `SalesListScreen.tsx:1-281` & `SaleDetailScreen.tsx:1-254`: Searchable invoice list & single invoice detail with `<PaymentRecordingBox>`, Print, WhatsApp.
- `NotificationsScreen.tsx:1-489`: Web banner, filters, `"Mark All Read"`, role-aware routing across stacks (`:234-309`).
- `ProfileScreen.tsx:1-247`: Live-camera avatar (`PhotoPickerModal` -> `avatars` Storage), inline email/phone edit, password update (`ProfilePasswordCard`), Logout sheet.
- `shared/SalaryScreen.tsx:1-517`: Renders `<ComingSoon />` (`:477-485`) when `isSalaryComingSoonFor(role)` is `true` (default); full view displays `SalaryHeroCard`, `SalaryRatesCard`, `SalaryAttendanceSummary`, `SalaryBreakdownCard`, `LeaveApplicationCard`, `LeaveHistoryList`, `SalaryHistoryList` + PDF/HTML slip download.
- `InactiveUserScreen.tsx:1-137` & `LoadingScreen.tsx:1-23`: Inactive account block (`refreshProfile` / `signOut`) & bootstrap `<SkeletonList count={5} />`.
- `TechnicianDashboardScreen.tsx:1-457`: 4 KPI cards, urgent-only `<Switch>`, today's jobs (`UpdateWork`), conditional `Salary` action when `!isSalaryComingSoonFor(role)`.
- `MyJobsScreen.tsx:1-227`: Assigned job list (`job_technicians!inner`) with Realtime filtered by `technician_id=eq.${user.id}` (`:155-163`) -> `UpdateWork`.
- `OnsiteVisitScreen.tsx:1-377`: Sequential Arrival `<SelfieCapture>` (`.rpc('record_onsite_arrival_checkin')`), Device `<SelfieCapture>`, Departure `<SelfieCapture>` -> `UpdateWork`.
- `UpdateWorkScreen.tsx:1-803`: Onsite `<ArrivalSelfieBanner>` / `<CompletionSelfieBanner>` gates (or redirect to `OnsiteVisit`), Service Catalog `<Dropdown>` (`.rpc('set_job_service_type')`), Service Location save, Materials list + `<AddMaterialModal>`, Work notes, Status `<BottomSheet>`, `<MaterialUsageModal>` (`.rpc('complete_job_materials')`), Other Status Reason `<BottomSheet>`, `"Update & Notify"`.
- `TechnicianReportsScreen.tsx:1-609`: Monthly personal KPIs (Assigned, Completed, Onsite Visits, Parts Used -> `AllottedMaterialsScreen`) + filterable jobs.

---

## 4. Complete UI Component Catalog (`RepairShopApp/src/components/` — 65 Files)

| Directory | Component File (`RepairShopApp/src/components/...`) | Primary Function & Notable Details | Callers / References (`src/`) |
|---|---|---|---|
| *(root)* | `ComingSoon.tsx:1-2` | Re-export barrel for `./common/ComingSoon` | Exported at root level |
| `common/` | `AppHeader.tsx:1-172` | Role-aware top bar, back btn, notification bell badge | Shared across screens |
| `common/` | `AppPressable.tsx:1-19` | `Pressable` wrapper with `activeOpacity = 0.7` | Multiple screens/components |
| `common/` | `BottomSheet.tsx:1-155` | Reanimated `<Modal>` + `PanResponder` swipe-to-dismiss | Dashboards, `Staff`, `Salary`, `Expenditure`, `Reports`, `Attendance`, `UpdateWork` |
| `common/` | `Button.tsx:1-123` | Reanimated spring button (`primary`/`secondary`/`destructive`) + spinner | Screens & modals |
| `common/` | `CameraBarcodeScannerModalMobile.tsx:1-399` | Full-screen barcode/QR scanner `<CameraView>` + manual fallback (`useCameraPermissions` `:30`) | `SerialSelectionModalMobile`, `AddMaterialModal` |
| `common/` | `ComingSoon.tsx:1-126` | Feature-gated placeholder with `onBackToDashboard` | `shared/SalaryScreen.tsx:481` |
| `common/` | `DetailRow.tsx:1-85` | Label/value detail row | Detail views |
| `common/` | `EmptyState.tsx:1-130` | Centered empty placeholder | Screens & lists |
| `common/` | `ErrorBoundary.tsx:1-105` | React class error boundary | `App.tsx:61` |
| `common/` | `ErrorState.tsx:1-45` | Error card with retry action | Detail/list screens |
| `common/` | `LoadingState.tsx:1-31` | Animated loading view (`ActivityIndicator`) | `AttendanceScreen` |
| `common/` | `ModalShell.tsx:1-104` | Animated modal container | `MaterialUsageModal`, `AddMaterialModal`, `technician/AllottedMaterialsScreen` |
| `common/` | `PdfProgressModal.tsx:1-223` | PDF generation progress bar modal | `PdfProgressContext` |
| `common/` | `ScreenScrollView.tsx:1-71` | `ScrollView` using `useBottomInsetPadding` | Screens |
| `common/` | `SectionLabel.tsx:1-32` | Uppercase section heading | Screens & forms |
| `common/` | `SkeletonCard.tsx:1-98` | Shimmer `SkeletonCard` & `SkeletonList` | Screens & `LoadingScreen` |
| `common/` | `Toast.tsx:1-146` | Animated toast notification (`duration = 4000`) | `ToastContext` |
| `billing/` | `BillingFormCards.tsx:1-161` | `BillingAdjustmentsForm` & `BillingTotalsCard` | *(0 imports in `RepairShopApp/src/`)* |
| `billing/` | `ItemizedBillTable.tsx:1-538` | Editable invoice line-items + `<SerialSelectionModalMobile>` | `BillingScreen`, `NewSaleScreen` |
| `billing/` | `ItemizedBillTotals.tsx:1-176` | GST totals, discount, round-off summary | `BillingScreen`, `NewSaleScreen` |
| `billing/` | `PaymentRecordingBox.tsx:1-443` | Installment payment box (`.rpc('record_installment_payment')`) | `BillingScreen`, `SaleDetailScreen` |
| `customers/` | `CustomerLedgerView.tsx:1-1240` | Customer wallet/ledger, deposit modal (`.rpc('deposit_customer_advance')`), Excel export (`export-customer-ledger`) | `CustomersScreen:474` |
| `customers/` | `CustomerTypeaheadMobile.tsx:1-314` | Debounced `.rpc('search_customers_v2')` input | `CustomerIntakeScreen`, `SaleCustomerForm` |
| `inventory/` | `InventoryFormSheet.tsx:1-271` | `<BottomSheet>` product/stock editor | `InventoryScreen:488` |
| `inventory/` | `InventoryRow.tsx:1-129` | Memoized stock row card | `InventoryScreen` |
| `inventory/` | `ProductTypeaheadMobile.tsx:1-294` | `.rpc('search_products_catalog')` input | `PurchaseIntakeModalMobile` / product search |
| `inventory/` | `PurchaseDetailModalMobile.tsx:1-403` | Purchase order details modal | `InventoryScreen:466` |
| `inventory/` | `PurchaseIntakeModalMobile.tsx:1-1118` | Modal PO intake (`ImagePicker` camera/library + `.rpc('log_inventory_purchase')`) | *(0 imports in `RepairShopApp/src/`; replaced by `PurchaseIntakeScreen`)* |
| `inventory/` | `SerialSelectionModalMobile.tsx:1-555` | `.rpc('search_available_serials')` + `<CameraBarcodeScannerModalMobile>` | `ItemizedBillTable:302` |
| `jobs/` | `JobCard.tsx:1-178` | Animated job card | `JobList` |
| `jobs/` | `JobDetailActions.tsx:1-202` | Role-aware Job Card Print, Billing, WhatsApp Ready actions | `AdminJobDetailScreen`, `JobDetailScreen` |
| `jobs/` | `JobDetailShell.tsx:1-220` | Shared job detail card/layout container | `AdminJobDetailScreen`, `JobDetailScreen` |
| `jobs/` | `JobList.tsx:1-309` | Reusable search, filter tabs, skeleton, `FlatList` | `AdminJobsScreen`, `JobListScreen`, `MyJobsScreen` |
| `jobs/` | `PriorityBadge.tsx:1-84` | Semantic priority pill | Job cards/details |
| `jobs/` | `StatusBadge.tsx:1-75` | Semantic job status pill | Job cards/details |
| `jobs/` | `TechnicianPicker.tsx:1-143` | Active technician selector `<Modal>` (`.from('users')`) | `JobAssignmentScreen`, `AdminJobDetailScreen`, `JobDetailScreen` |
| `materials/` | `AddMaterialModal.tsx:1-317` | Searches `.from('inventory')`, inserts `.from('job_materials')`, scanner & AllottedMaterials link | `UpdateWorkScreen:601` |
| `materials/` | `AllottedMaterialsCard.tsx:1-245` | Allotment item card with Remind & Mark Returned | `shared/AllottedMaterialsScreen` |
| `materials/` | `MaterialCameraView.tsx:1-71` | `<CameraView>` + web fallback `launchCameraAsync` | *(Self-contained; not currently imported by `AddMaterialModal`)* |
| `materials/` | `MaterialList.tsx:1-146` | Displays `job_materials`, serial chips, conditional pricing/delete | `UpdateWorkScreen` |
| `profile/` | `PhotoPickerModal.tsx:1-51` | Live camera photo prompt (`"Take Live Photo"`, `"Cancel"`) | `ProfileScreen:222` |
| `profile/` | `ProfileInfoCard.tsx:1-206` | Avatar + inline phone & email edit card | `ProfileScreen:196` |
| `profile/` | `ProfilePasswordCard.tsx:1-78` | Old/New/Confirm password change form | `ProfileScreen` |
| `salary/` | `LeaveApplicationCard.tsx:1-144` | DateTimePicker start/end leave form | `shared/SalaryScreen` |
| `salary/` | `LeaveHistoryList.tsx:1-87` | Leave request status cards | `shared/SalaryScreen` |
| `salary/` | `SalaryAttendanceSummary.tsx:1-93` | Monthly attendance count grid + link to `Attendance` | `shared/SalaryScreen` |
| `salary/` | `SalaryBreakdownCard.tsx:1-140` | Earnings & deductions breakdown | `shared/SalaryScreen` |
| `salary/` | `SalaryHeroCard.tsx:1-142` | Net salary hero KPI & slip download trigger | `shared/SalaryScreen` |
| `salary/` | `SalaryHistoryList.tsx:1-137` | Paginated historical payroll slips | `shared/SalaryScreen` |
| `salary/` | `SalaryRatesCard.tsx:1-78` | Read-only pay/deduction/OT rate table | `shared/SalaryScreen` |
| `sales/` | `SaleCustomerForm.tsx:1-135` | `<CustomerTypeaheadMobile>` + customer fields | `NewSaleScreen:454` |
| `sales/` | `SaleItemsList.tsx:1-196` | Dynamic retail line items with inventory autocomplete | `NewSaleScreen:460` |
| `sales/` | `SalePaymentForm.tsx:1-377` | Standalone sale payment card | *(0 imports in `RepairShopApp/src/`)* |
| `sales/` | `SaleSuccessCard.tsx:1-65` | Sale completion summary + Print / WhatsApp / Done | `NewSaleScreen:427` |
| `shared/` | `CreatableDropdown.tsx:1-267` | Bottom-sheet picker with custom entry option | `CustomerIntakeScreen:321` |
| `shared/` | `Dropdown.tsx:1-221` | Bottom-sheet single select | `CustomerIntakeScreen`, `UpdateWorkScreen` |
| `shared/` | `LineItemTable.tsx:1-167` | Line item Qty/Cost table | `AdminJobDetailScreen`, `JobDetailScreen` |
| `shared/` | `RoleDashboard.tsx:1-405` | Shared dashboard layout (`RoleDashboard`, `KpiCard`) | Admin, Receptionist, Technician dashboards |
| `shared/` | `SegmentedControl.tsx:1-80` | Accessible radio pill selector | `CustomerIntakeScreen:344,358` |
| `shared/` | `SelfieCapture.tsx:1-554` | Camera + GPS + WebP compression + Drive Edge Function uploader | `AttendanceScreen`, `OnsiteVisitScreen` |
| `suppliers/` | `SupplierTypeaheadMobile.tsx:1-278` | Debounced `.rpc('search_suppliers')` typeahead | *(Self-contained; `PurchaseIntakeScreen` queries `search_suppliers` directly)* |
| `work/` | `ArrivalSelfieBanner.tsx:1-88` | Arrival verification gate banner | `UpdateWorkScreen:435` |
| `work/` | `CompletionSelfieBanner.tsx:1-81` | Departure selfie prompt banner | `UpdateWorkScreen:573` |
| `work/` | `MaterialUsageModal.tsx:1-136` | Used vs allocated material reconciliation dialog | `UpdateWorkScreen:629` |
