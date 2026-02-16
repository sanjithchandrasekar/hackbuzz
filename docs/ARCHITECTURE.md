# Automated Attendance System - Technical Architecture

## System Overview

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          AUTOMATED ATTENDANCE SYSTEM                        │
│                         IoT + Mobile + Web Architecture                     │
└─────────────────────────────────────────────────────────────────────────────┘

┌──────────────────┐    ┌──────────────────┐    ┌──────────────────┐
│   IoT LAYER      │    │   CLIENT LAYER   │    │   BACKEND LAYER  │
│                  │    │                  │    │                  │
│  ┌────────────┐  │    │  ┌────────────┐  │    │  ┌────────────┐  │
│  │ BLE Beacon │  │───▶│  │ React      │  │───▶│  │ Node.js    │  │
│  │ (iBeacon)  │  │    │  │ Native App │  │    │  │ Express    │  │
│  └────────────┘  │    │  └────────────┘  │    │  │ API        │  │
│                  │    │                  │    │  └────────────┘  │
│  ┌────────────┐  │    │  ┌────────────┐  │    │       │         │
│  │ QR Code    │  │───▶│  │ React Web  │  │    │       ▼         │
│  │ Display    │  │    │  │ Dashboard  │  │    │  ┌────────────┐  │
│  └────────────┘  │    │  └────────────┘  │    │  │   MySQL    │  │
│                  │    │                  │    │  │  Database  │  │
└──────────────────┘    └──────────────────┘    │  └────────────┘  │
                                                └──────────────────┘

## Security: Triple-Lock Verification
┌─────────────────────────────────────────────────────────────────────────────┐
│  LOCK 1: Device ID      │  LOCK 2: Time Window    │  LOCK 3: QR Hash Code  │
│  ───────────────────    │  ───────────────────    │  ───────────────────   │
│  Verify device is       │  Check timestamp is     │  Validate rotating     │
│  registered to student  │  within ±15 min of      │  QR code hash matches  │
│                         │  class session          │  current minute        │
└─────────────────────────────────────────────────────────────────────────────┘
```

## API Flow

```
Mobile App                    Backend API                    Database
    │                             │                              │
    ├─── 1. Scan BLE Beacon ──────┤                              │
    │                             │                              │
    ├─── 2. Get GPS Location ─────┤                              │
    │                             │                              │
    ├─── 3. Biometric Auth ───────┤                              │
    │                             │                              │
    ├─── 4. POST /check-in ───────┼──── 5. Validate Request ─────┤
    │    {device_id, student_id,  │         - Device Match       │
    │     beacon_uuid, gps,       │         - Time Window        │
    │     qr_hash, timestamp}     │         - QR Hash Valid      │
    │                             │                              │
    │                             ├──── 6. INSERT attendance ────┤
    │                             │                              │
    │◀── 7. Response {success} ───┤                              │
    │                             │                              │
```
