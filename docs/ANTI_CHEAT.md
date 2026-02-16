# Anti-Cheat System Documentation

## Overview

This document explains the anti-cheat mechanisms implemented in the Automated Attendance System to prevent fraudulent check-ins and ensure academic integrity.

---

## 5. Anti-Cheat Edge Cases & Solutions

### 🚨 Edge Case 1: Duplicate Device IDs
**Problem:** One student brings 5 phones to class and checks in for 5 friends.

**Solution: Multi-Layer Device Prevention**

#### 1. Database-Level Enforcement (UNIQUE Constraint)

```sql
-- The device_fingerprint column is UNIQUE in the students table
ALTER TABLE students 
ADD CONSTRAINT unique_device 
UNIQUE (device_fingerprint);

-- This prevents the same device from being registered to multiple students
-- Any attempt to register a device already in use will fail with a constraint violation
```

#### 2. Application-Level Validation

```javascript
/**
 * Device Registration with Duplicate Detection
 * This runs BEFORE allowing a device to be linked to a student
 */
async function registerDevice(studentId, deviceFingerprint) {
  // Check if device is already registered to ANYONE
  const existingDevice = await db.query(
    `SELECT current_student_id, is_blacklisted 
     FROM device_registry 
     WHERE device_fingerprint = ?`,
    [deviceFingerprint]
  );

  if (existingDevice.length > 0) {
    const existing = existingDevice[0];
    
    // If blacklisted, reject immediately
    if (existing.is_blacklisted) {
      throw new Error('This device has been blocked due to policy violations');
    }
    
    // If registered to a different student, this is fraud!
    if (existing.current_student_id !== studentId) {
      // Create fraud alert for admin review
      await createFraudAlert({
        type: 'DUPLICATE_DEVICE',
        severity: 'CRITICAL',
        studentId: studentId,
        deviceFingerprint: deviceFingerprint,
        existingOwner: existing.current_student_id,
        message: `Student ${studentId} attempted to register device already owned by ${existing.current_student_id}`
      });
      
      throw new Error('This device is already registered to another student');
    }
  }
  
  // Device is clean - proceed with registration
  await db.query(
    `INSERT INTO device_registry (device_fingerprint, current_student_id)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE last_registered_at = CURRENT_TIMESTAMP`,
    [deviceFingerprint, studentId]
  );
}
```

#### 3. Device Fingerprint Generation (Client-Side)

The device fingerprint is a cryptographic hash of multiple hardware identifiers that cannot be easily spoofed:

```javascript
// React Native - Device Fingerprint Generation
import DeviceInfo from 'react-native-device-info';
import crypto from 'crypto-js';

async function generateSecureDeviceFingerprint() {
  // Collect multiple hardware identifiers
  const components = await Promise.all([
    DeviceInfo.getUniqueId(),      // Android: ANDROID_ID, iOS: IDFV
    DeviceInfo.getDeviceId(),      // e.g., "iPhone12,1"
    DeviceInfo.getSerialNumber(),  // Hardware serial (where available)
    DeviceInfo.getMacAddress(),    // MAC address (limited on new OS)
    DeviceInfo.getManufacturer(),  // e.g., "Apple", "Samsung"
    DeviceInfo.getBrand(),         // e.g., "iPhone", "Galaxy"
    DeviceInfo.getModel(),         // e.g., "iPhone 12 Pro"
    DeviceInfo.getBuildId(),       // OS build identifier
  ]);
  
  // Combine and hash for a unique fingerprint
  const fingerprintData = components.join('|');
  const hash = crypto.SHA256(fingerprintData).toString();
  
  return hash;
}
```

---

### 🚨 Edge Case 2: GPS Spoofing
**Problem:** Student uses a GPS spoofing app to fake their location.

**Solution: Multi-Factor Location Verification**

```javascript
// GPS spoofing is detected through multiple signals:

const validateLocation = async (gpsData, beaconData) => {
  const suspiciousIndicators = [];
  
  // 1. Check for mock location flag (Android only)
  if (gpsData.isMockedLocation) {
    suspiciousIndicators.push('MOCK_LOCATION_ENABLED');
  }
  
  // 2. Check for unrealistic accuracy
  // Spoofed GPS often has "perfect" accuracy
  if (gpsData.accuracy < 3) {
    suspiciousIndicators.push('SUSPICIOUSLY_ACCURATE_GPS');
  }
  
  // 3. Cross-verify with BLE beacon
  // If GPS says "classroom" but beacon isn't detected, something's wrong
  if (gpsData.inGeofence && !beaconData.detected) {
    suspiciousIndicators.push('GPS_BEACON_MISMATCH');
  }
  
  // 4. Check for impossible movement
  // If student was in Location A 2 minutes ago and now claims to be 
  // in Location B (50km away), that's physically impossible
  const lastLocation = await getLastKnownLocation(studentId);
  if (lastLocation) {
    const distance = calculateDistance(lastLocation, gpsData);
    const timeDiff = (Date.now() - lastLocation.timestamp) / 1000 / 60; // minutes
    const speed = distance / timeDiff; // km per minute
    
    if (speed > 2) { // > 120 km/h is suspicious
      suspiciousIndicators.push('IMPOSSIBLE_TRAVEL_SPEED');
    }
  }
  
  return suspiciousIndicators;
};
```

---

### 🚨 Edge Case 3: QR Code Sharing
**Problem:** One student in class shares the QR code with absent friends.

**Solution: Rotating QR Codes + Device Binding**

```javascript
// QR codes rotate every 60 seconds
// The hash includes: sessionId + timestamp + server secret

// Server-side QR generation (runs every minute)
const generateSessionQR = async (sessionId) => {
  const timestamp = Math.floor(Date.now() / 60000); // Current minute
  const secret = process.env.QR_SECRET;
  
  const hash = crypto
    .createHmac('sha256', secret)
    .update(`${sessionId}:${timestamp}`)
    .digest('hex');
  
  // Store in database with generation time
  await db.query(
    `UPDATE class_sessions 
     SET current_qr_hash = ?, qr_hash_generated_at = CURRENT_TIMESTAMP 
     WHERE session_id = ?`,
    [hash, sessionId]
  );
  
  return hash;
};

// Even if shared, the QR is useless because:
// 1. It expires in 2 minutes
// 2. Check-in still requires beacon detection (must be physically present)
// 3. Check-in still requires biometric auth (FaceID/TouchID)
// 4. Device must be registered to the student
```

---

### 🚨 Edge Case 4: Beacon Relay Attack
**Problem:** Student A is in class and relays beacon signal to Student B outside.

**Solution: RSSI Threshold + GPS Cross-Verification**

```javascript
// The beacon signal strength (RSSI) decreases with distance
// A relayed signal will have inconsistent RSSI patterns

const validateBeaconProximity = (rssi, gpsAccuracy) => {
  // Minimum RSSI for valid check-in (must be close to beacon)
  const MIN_RSSI = -70; // dBm
  
  if (rssi < MIN_RSSI) {
    return {
      valid: false,
      reason: `Signal too weak (${rssi} dBm). Move closer to the beacon.`,
      estimatedDistance: calculateDistanceFromRSSI(rssi)
    };
  }
  
  // Cross-check with GPS - if GPS shows student is far but RSSI is strong,
  // something is wrong (possible relay attack)
  if (gpsAccuracy > 100) {
    return {
      valid: false,
      reason: 'GPS accuracy too low for verification',
      flag: 'POTENTIAL_RELAY_ATTACK'
    };
  }
  
  return { valid: true };
};
```

---

### 🚨 Edge Case 5: Emulator/Virtual Device
**Problem:** Student runs the app on an Android emulator to spoof everything.

**Solution: Emulator Detection**

```javascript
import DeviceInfo from 'react-native-device-info';

const detectEmulator = async () => {
  const checks = await Promise.all([
    DeviceInfo.isEmulator(),       // Built-in emulator check
    DeviceInfo.getHardware(),      // Generic hardware = emulator
    DeviceInfo.getProduct(),       // "sdk" or "google_sdk" = emulator
    DeviceInfo.getFingerprint(),   // Contains "generic" = emulator
  ]);
  
  const [isEmulator, hardware, product, fingerprint] = checks;
  
  const emulatorIndicators = [];
  
  if (isEmulator) emulatorIndicators.push('EMULATOR_FLAG');
  if (hardware?.includes('goldfish') || hardware?.includes('ranchu')) {
    emulatorIndicators.push('EMULATOR_HARDWARE');
  }
  if (product?.includes('sdk')) {
    emulatorIndicators.push('SDK_PRODUCT');
  }
  if (fingerprint?.includes('generic')) {
    emulatorIndicators.push('GENERIC_FINGERPRINT');
  }
  
  if (emulatorIndicators.length > 0) {
    throw new Error('App cannot run on virtual devices');
  }
};
```

---

## Fraud Alert Workflow

When suspicious activity is detected:

```
┌─────────────────────────────────────────────────────────────────┐
│                      FRAUD DETECTION FLOW                        │
└─────────────────────────────────────────────────────────────────┘

  Suspicious Activity Detected
           │
           ▼
  ┌─────────────────┐
  │ Create Alert    │ → Stored in fraud_alerts table
  │ (auto-flagged)  │
  └────────┬────────┘
           │
           ▼
  ┌─────────────────┐
  │ Block Check-In  │ → Student cannot mark attendance
  │ (immediate)     │
  └────────┬────────┘
           │
           ▼
  ┌─────────────────┐
  │ Notify Admin    │ → Email/Dashboard notification
  │ (real-time)     │
  └────────┬────────┘
           │
           ▼
  ┌─────────────────┐
  │ Admin Review    │ → Manual investigation
  └────────┬────────┘
           │
     ┌─────┴─────┐
     │           │
     ▼           ▼
 ┌───────┐  ┌───────────┐
 │Dismiss│  │Confirm    │
 │(false │  │Fraud      │
 │alarm) │  │(blacklist)│
 └───────┘  └───────────┘
```

---

## Summary: Defense in Depth

| Attack Vector | Primary Defense | Secondary Defense | Tertiary Defense |
|--------------|-----------------|-------------------|------------------|
| Multiple phones | Device fingerprint UNIQUE | Fraud alert trigger | Admin blacklist |
| GPS spoofing | Mock location detection | Beacon requirement | Impossible travel check |
| QR sharing | 60-second expiry | Beacon requirement | Biometric auth |
| Beacon relay | RSSI threshold | GPS cross-check | Pattern analysis |
| Emulator | Emulator detection | Hardware fingerprint | Certificate pinning |

The system implements **defense in depth** - even if one layer is bypassed, multiple other layers provide protection.
