# LeafSocial — Google Play Console Upload Checklist

All required URLs and Play-safe source files are ready for **API 36 (Android 16)**.

## 1. Build the `.aab` File
You have two easy options:
- **Option A — GitHub Actions (No computer setup needed):**
  1. Open `https://github.com/esamuel960/Leafsocial-/actions`
  2. Click **Build Play Store AAB (API 36)** → **Run workflow**
  3. Download the `LeafSocial-play-release-aab` artifact (`app-release.aab`)
  4. *(For Play upload signing)* Add 4 repository secrets under **Settings → Secrets and variables → Actions**:
     - `PLAY_KEYSTORE_BASE64` (base64 of your upload `.jks`)
     - `PLAY_KEYSTORE_PASS`
     - `PLAY_KEY_ALIAS`
     - `PLAY_KEY_PASS`
- **Option B — Android Studio:**
  Open `android-app-play/` → **Build → Generate Signed App Bundle / APK → Android App Bundle**.

## 2. Exact App Identity
- **Package Name:** `app.leafsocial.mobile`
- **Version:** `1.0.1` (`versionCode: 2`)
- **Min SDK:** `23` (Android 6.0)
- **Target / Compile SDK:** `36` (Android 16)
- **Permissions:** Only `INTERNET`, `ACCESS_NETWORK_STATE`, `CAMERA`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `VIBRATE` (uses system Photo Picker — **no broad `READ_MEDIA_*` permissions**!)

## 3. Required URLs (Live)
- **App URL:** `https://leafsocial-lilac.vercel.app/`
- **Privacy Policy URL:** `https://leafsocial-lilac.vercel.app/privacy.html`
- **Terms & Community Guidelines:** `https://leafsocial-lilac.vercel.app/terms.html`
- **Account Deletion URL:** `https://leafsocial-lilac.vercel.app/delete-account.html`
- **Support / Safety Email:** `puffd@live.com`

## 4. Store Graphic Assets (`assets/store/`)
- **Google Play Icon (512×512 PNG):** `assets/store/play-icon-512.png`
- **Feature Graphic (1024×500 PNG):** `assets/store/play-feature-graphic.png`
- **Apple App Store Icon (1024×1024 PNG, no alpha):** `assets/store/app-store-icon-1024.png`

## 5. Copy-Paste Store Listing Text
- **App Title (30 chars max):** `LeafSocial`
- **Short Description (80 chars max):**
  `Connect with friends, share 24h stories, chat, buy & sell, and create media.`
- **Full Description:**
  `LeafSocial brings your community together in one fast, lightweight app. Share posts, polls, photos, videos, and voice notes that stay until you delete them. Post 24-hour stories, chat in real time, join groups, discover local deals on LeafSocial Marketplace, customize your profile photo and cover, and create music and video content in Studio. Includes built-in block, mute, reporting, data export, and account deletion controls.`

## 6. Data Safety Form Answers (Quick Guide)
- **Encrypted in transit?** Yes (HTTPS/TLS only)
- **Can users request data deletion?** Yes (`https://leafsocial-lilac.vercel.app/delete-account.html`)
- **Data collected (encrypted in transit, NOT sold):**
  - Personal info: Name, Email address, Phone number (optional) — *App functionality, Account management*
  - Photos & videos / Audio: Uploaded voluntarily for posts, stories, avatars, Marketplace, Studio — *App functionality*
  - Messages: Direct chats sent by the user — *App functionality*
  - App info / User IDs: Account ID & user-generated reports — *Fraud prevention, security, compliance*
- **Third-party data sharing for ads?** No (optional payment processors only when initiating checkout)

## 7. Closed Testing (Personal Accounts)
- Upload `app-release.aab` to **Testing → Closed testing**
- Add **12+ real Gmail testers** (you already have 13 real users!)
- Keep at least 12 opted in **continuously for 14 days**, then click **Apply for production**

## 8. Reviewer Access Note
Provide either a dedicated test email/password created in Supabase **OR** note: *"Tap 'Explore Demo Workspace (No Sign-In Needed)' on the welcome screen, or sign in with the test account provided."*
