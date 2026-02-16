# ESP32 Attendance Beacon with OLED Display

Complete hardware setup and installation guide for the ESP32-based attendance beacon system.

## 📋 Hardware Requirements

### Components Needed:
1. **ESP32 DevKit** (any variant with WiFi + BLE)
2. **OLED Display** (128x64, I2C interface, SSD1306 driver)
3. **Jumper Wires** (Male-to-Female)
4. **USB Cable** (for programming and power)
5. **Power Supply** (5V USB adapter or power bank)

### Optional:
- Enclosure/Case for the beacon
- Longer USB cable for mounting

## 🔌 Wiring Diagram

```
ESP32 DevKit          OLED Display (I2C)
==============        ==================
GPIO 21 (SDA)    →    SDA
GPIO 22 (SCL)    →    SCL
3.3V             →    VCC
GND              →    GND
```

**Important Notes:**
- Use 3.3V for OLED power (NOT 5V - it may damage the display)
- Double-check connections before powering on
- Some OLED displays have VCC and GND pins reversed - check your module

## 🛠️ Arduino IDE Setup

### 1. Install Arduino IDE
Download from: https://www.arduino.cc/en/software

### 2. Install ESP32 Board Support
1. Open Arduino IDE
2. Go to **File → Preferences**
3. Add to "Additional Board Manager URLs":
   ```
   https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json
   ```
4. Go to **Tools → Board → Boards Manager**
5. Search for "ESP32" and install "esp32 by Espressif Systems"

### 3. Install Required Libraries
Go to **Sketch → Include Library → Manage Libraries** and install:

1. **Adafruit GFX Library** by Adafruit
2. **Adafruit SSD1306** by Adafruit
3. **ArduinoJson** by Benoit Blanchon (use version 6.x)

**Note:** BLE and WiFi libraries are included with ESP32 board support.

## ⚙️ Configuration

### 1. Update WiFi Credentials
```cpp
const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";
```

### 2. Update Server IP
```cpp
const char* serverIP = "YOUR_LAPTOP_IP";  // e.g., "10.78.19.114"
const int serverPort = 3001;               // Backend port
```

**To find your laptop's IP:**
- Windows: Open CMD and type `ipconfig`
- Look for "IPv4 Address" under your active network adapter

### 3. Update Beacon Configuration
```cpp
const char* beaconName = "CSE_Lab_Beacon";   // Unique name for this beacon
const char* courseId = "CS301";              // Course code (DBMS)
const char* location = "CS_LAB_1";           // Location identifier
```

### 4. Update UUID (Optional)
```cpp
#define BEACON_UUID "12345678-1234-1234-1234-123456789ABC"
#define BEACON_MAJOR 100  // Change for different classrooms
#define BEACON_MINOR 1    // Change for different beacon instances
```

## 📤 Upload to ESP32

### 1. Select Board
- **Tools → Board → ESP32 Arduino → ESP32 Dev Module**

### 2. Select Port
- **Tools → Port → COM# (ESP32)**
- If not visible, install CP210x or CH340 USB driver

### 3. Configure Settings
- Upload Speed: 921600
- Flash Frequency: 80MHz
- Flash Mode: QIO
- Flash Size: 4MB
- Partition Scheme: Default

### 4. Upload
- Click the **Upload** button (→ icon)
- Wait for "Hard resetting via RTS pin..."

## 🖥️ Backend API Endpoint

Add this endpoint to your `backend/src/server.js`:

```javascript
/**
 * POST /api/beacon/otp
 * Beacon requests current OTP for a course
 */
app.post('/api/beacon/otp', async (req, res) => {
    const { courseId, location, beaconId } = req.body;
    
    try {
        // Get latest active session for this course
        const { rows: sessions } = await pool.query(
            `SELECT session_id, otp, status, session_date, start_time
             FROM class_sessions
             WHERE course_id = $1 
               AND status = 'active'
               AND session_date = CURRENT_DATE
             ORDER BY created_at DESC
             LIMIT 1`,
            [courseId]
        );
        
        if (sessions.length === 0) {
            return res.json({
                success: false,
                message: 'No active session found',
                otp: null
            });
        }
        
        const session = sessions[0];
        
        return res.json({
            success: true,
            otp: session.otp,
            sessionId: session.session_id,
            courseId: courseId,
            status: session.status,
            sessionDate: session.session_date,
            startTime: session.start_time
        });
        
    } catch (error) {
        console.error('[BEACON] Error:', error);
        return res.status(500).json({
            success: false,
            error: error.message
        });
    }
});
```

## 🔍 Testing & Troubleshooting

### Serial Monitor
1. Open **Tools → Serial Monitor**
2. Set baud rate to **115200**
3. You should see:
```
========================================
   ESP32 ATTENDANCE BEACON STARTING    
========================================
[DISPLAY] Initializing OLED...
[DISPLAY] OLED initialized successfully
[WIFI] Connecting to WiFi...
[WIFI] Connected!
[WIFI] IP Address: 192.168.x.x
[BLE] Initializing BLE Beacon...
[BLE] Beacon started successfully
[OTP] Fetching from: http://10.78.19.114:3001/api/beacon/otp
```

### Common Issues

#### 1. OLED Not Working
- Check wiring (SDA/SCL correct?)
- Verify I2C address (try 0x3D if 0x3C doesn't work)
- Test with I2C scanner sketch

#### 2. WiFi Connection Failed
- Check SSID and password
- Ensure ESP32 is within WiFi range
- Check if WiFi is 2.4GHz (ESP32 doesn't support 5GHz)

#### 3. OTP Not Fetching
- Verify backend server is running on port 3001
- Check server IP is correct
- Test endpoint with: `curl http://YOUR_IP:3001/api/beacon/otp`
- Ensure both devices are on same network

#### 4. BLE Not Broadcasting
- Check Serial Monitor for BLE errors
- Try restarting ESP32
- Verify BLE is enabled on your phone/device

## 📱 OLED Display Information

The OLED shows:
```
┌─────────────────────────┐
│ BEACON: CSE_Lab_Beacon │
├─────────────────────────┤
│ WiFi: OK (-45dBm)       │
│ BLE: Broadcasting       │
│ Course: CS301           │
├─────────────────────────┤
│     OTP: 1234           │
└─────────────────────────┘
```

## 🔋 Power Considerations

- **USB Power:** 5V 500mA minimum
- **Average Current:** ~150-250mA
- **Power Bank:** Will run for 20-40 hours on 10,000mAh bank
- For permanent installation, use quality 5V 1A adapter

## 📡 BLE Beacon Range

- **Indoor Range:** 10-30 meters
- **Signal Strength:** Adjustable in code (-59 to -95 dBm)
- **Walls:** Reduce range by 30-50%
- **Optimal Placement:** 1.5-2m height, central location

## 🔐 Security Notes

- Change default UUID for production
- Use unique MAJOR/MINOR values per classroom
- Backend should validate beacon requests
- Consider adding authentication token

## 📝 Customization

### Change Refresh Rate
```cpp
#define OTP_REFRESH_INTERVAL 30000  // Change to 15000 for 15 seconds
```

### Adjust Display Size
```cpp
display.setTextSize(3);  // Larger OTP display
```

### Add More Info
See `updateDisplay()` function to add course name, student count, etc.

## 🆘 Support

If issues persist:
1. Check Serial Monitor for error messages
2. Verify hardware connections with multimeter
3. Test each component separately (WiFi, BLE, OLED)
4. Check backend API with curl/Postman first

## 📚 Additional Resources

- [ESP32 Documentation](https://docs.espressif.com/projects/esp-idf/en/latest/esp32/)
- [Adafruit OLED Guide](https://learn.adafruit.com/monochrome-oled-breakouts)
- [BLE Beacon Specification](https://developer.apple.com/ibeacon/)

---

**Created for:** Attendance Management System  
**Version:** 1.0  
**Date:** February 2026
