# iOS & Android Testing Guide - Phase 2 Hours 12-24

## 📱 **Hours 12-18: iOS Safari Testing**

### **What Was Implemented:**

✅ **iOS Audio Constraints**
- Enabled `echoCancellation` and `noiseSuppression` for better quality
- Uses iOS-optimized audio settings

✅ **AudioContext.resume()**
- Detects iOS and suspended AudioContext
- Automatically resumes context after user gesture
- Logs resume status for debugging

✅ **Screen Wake Lock**
- Prevents screen from locking during recording (requires user permission on iOS)
- Gracefully degrades if not available

✅ **iOS-Specific Error Messages**
- "enable in Settings > Safari > Microphone" for permission errors
- "HTTPS required on iOS" for security errors
- "iOS 14.5+ required" for API support errors

✅ **Mobile-Responsive UI**
- Buttons full-width on mobile (< 600px)
- Touch-optimized padding and sizes
- Better typography and spacing

---

## 🧪 **iOS Testing Procedure**

### **Setup**

1. **Get your computer's local IP:**
   ```bash
   # On Windows (Git Bash)
   ipconfig | grep "IPv4 Address"
   
   # On Mac/Linux
   ifconfig | grep "inet "
   ```
   Note the IP address (e.g., `192.168.1.100`)

2. **Ensure both servers are running:**
   ```bash
   # Terminal 1: Web server (port 3000)
   cd ~/heimdall/apps/web && pnpm dev
   
   # Terminal 2: WebSocket server (port 8788)
   cd ~/heimdall/apps/server && PORT=8788 node dist/index.js
   ```

3. **Access on iOS device:**
   - Use Safari on iPhone/iPad
   - Navigate to: `http://192.168.1.100:3000`
   - ⚠️ Must use HTTP (not HTTPS) for local testing, or serve over HTTPS

### **Test Cases**

#### **Test 1: Microphone Permission**
- [ ] Click "Start Listening"
- [ ] iOS should prompt for microphone access
- [ ] Allow access
- [ ] Audio should begin capturing
- **Expected:** Status shows "Listening..." with frame count

#### **Test 2: Basic Transcription**
- [ ] Start recording
- [ ] Speak clearly: "Hello world"
- [ ] Stop recording
- **Expected:**
  - Live partial shown immediately
  - Final transcript appears
  - TTFP/TTFF displayed (should be ~1200-2000ms)

#### **Test 3: Continuous Recording**
- [ ] Start recording
- [ ] Speak multiple sentences
- [ ] Watch partial/final updates
- **Expected:** All transcripts accumulate, no crashes

#### **Test 4: Auto-Reconnection**
- [ ] Start recording
- [ ] On Mac/dev machine: Ctrl+C server (kill WebSocket)
- [ ] Watch iOS browser show "Reconnecting..."
- [ ] Restart server
- **Expected:** Browser auto-reconnects within 1-8 seconds

#### **Test 5: Screen Lock**
- [ ] Start recording
- [ ] Let device screen lock naturally
- [ ] Unlock screen
- **Expected:** Recording should continue or resume gracefully

#### **Test 6: Background App**
- [ ] Start recording
- [ ] Press home button to background app
- [ ] Wait 10 seconds
- [ ] Return to app
- **Expected:** App reconnects if needed, no crashes

#### **Test 7: Metrics Display**
- [ ] After 3 sessions, open browser console
- [ ] Type: `window.latencyMetrics.getSummary()`
- **Expected:** Statistics showing TTFP/TTFF percentiles

---

## 🤖 **Hours 18-24: Android Chrome Testing**

### **What Needs Implementation:**

✅ **Android Audio Constraints** (similar to iOS)
- Sample rate optimization
- Noise suppression

✅ **Touch Optimization**
- Larger tap targets
- Prevent accidental touches

✅ **Network Handling**
- Mobile networks may have higher latency
- Handle network state changes

✅ **Memory Management**
- Prevent memory leaks on lower-end devices
- Proper cleanup on pause/resume

### **Device Requirements**

- **iPhone/iPad:** iOS 14.5+ with Safari
- **Android Phone:** Android 9+ with Chrome
- **Network:** Same WiFi as dev machine (or hotspot with static IP)
- **USB Debugging:** Optional (for DevTools) but helpful

---

## 🔍 **Debugging on iOS/Android**

### **iOS Safari Debugging (Mac Only)**

1. Connect iPhone via USB
2. On iPhone: Settings > Safari > Advanced > Web Inspector ✅
3. On Mac: Safari > Develop > [Device Name]
4. Open Console to see logs

### **Android Chrome Debugging**

1. Connect phone via USB
2. Enable USB Debugging: Settings > Developer Options > USB Debugging
3. On Chrome: `chrome://inspect`
4. Find your device and click "Inspect"
5. See real-time logs and errors

### **Network Simulation**

**iOS (Safari DevTools):**
- Network > Throttle > Fast 3G / Slow 3G

**Android (Chrome DevTools):**
- Network > Offline / Slow 3G / Fast 3G

---

## ✅ **Acceptance Criteria (Done When...)**

### **iOS**
- [ ] Permission prompt appears correctly
- [ ] Microphone captures audio
- [ ] Transcription works end-to-end
- [ ] Auto-reconnection works
- [ ] Metrics display correctly
- [ ] No crashes on screen lock
- [ ] TTFP/TTFF within 1000-2500ms

### **Android**
- [ ] All iOS criteria pass on Android
- [ ] Chrome DevTools shows no memory leaks
- [ ] Touch interactions responsive
- [ ] Works on network changes (WiFi ↔ data)
- [ ] UI renders correctly on various screen sizes

---

## 📊 **Performance Targets**

| Metric | Desktop | iOS | Android |
|--------|---------|-----|---------|
| TTFP | 1285ms | <2000ms | <2000ms |
| TTFF | 1900ms | <3000ms | <3000ms |
| Audio Frame Rate | Stable | Stable | May vary |
| Memory | <50MB | <80MB | <100MB |

---

## 🚨 **Known Issues & Workarounds**

### **iOS Safari**

**Issue:** AudioContext suspended
- **Workaround:** Implemented auto-resume on user gesture ✅

**Issue:** Screen lock stops recording
- **Workaround:** Added wake lock acquisition (iOS 16.1+)

**Issue:** HTTPS required for microphone on live sites
- **Workaround:** Use HTTP for localhost testing, HTTPS for production

### **Android Chrome**

**Issue:** Lower audio quality on some devices
- **Workaround:** Noise suppression enabled by default

**Issue:** Network interruptions
- **Workaround:** Auto-reconnection with exponential backoff ✅

---

## 📝 **Test Results Template**

```
Device: [iPhone 14 Pro / Samsung Galaxy S21]
OS: [iOS 17.2 / Android 13]
Browser: [Safari / Chrome]
Date: [2026-02-04]

Test Results:
- Permission Prompt: ✅ / ❌
- Audio Capture: ✅ / ❌
- Transcription: ✅ / ❌
- Auto-Reconnect: ✅ / ❌
- Screen Lock: ✅ / ❌
- Metrics: ✅ / ❌

TTFP (p50): XXXms
TTFF (p50): XXXms

Notes:
[Any issues or observations]
```

---

## 🚀 **Next Steps After Mobile Testing**

1. **Hours 24-30:** UI/UX Enhancements
   - Activity meter
   - Connection status indicator
   - Better error messages

2. **Hours 30-36:** Load Testing
   - 5+ concurrent sessions
   - Performance under stress

3. **Hours 36-42:** Performance Reporting
   - Metrics export
   - Analytics dashboard

4. **Hours 42-48:** Final Polish & Docs
   - Deployment guide
   - User documentation
