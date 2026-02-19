/**
 * ESP32 Attendance Beacon with OLED Display
 * 
 * Hardware Required:
 * - ESP32 DevKit
 * - OLED Display (128x64, I2C)
 *   - SDA -> GPIO 21
 *   - SCL -> GPIO 22
 *   - VCC -> 3.3V
 *   - GND -> GND
 * 
 * Features:
 * - BLE Beacon broadcasting
 * - WiFi connectivity
 * - OTP fetching from backend
 * - OLED display for visual feedback
 * - Auto-refresh OTP every 30 seconds
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <BLEDevice.h>
#include <BLEUtils.h>
#include <BLEBeacon.h>
#include <esp_bt.h>        // For TX power control
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <ArduinoJson.h>

// ============================================================================
// CONFIGURATION - UPDATE THESE VALUES
// ============================================================================

// WiFi Credentials
const char* ssid = "S";                    // Your WiFi SSID
const char* password = "12345678";         // Your WiFi Password

// Backend Server Configuration
const char* serverIP = "10.78.19.114";     // Your laptop's IP address
const int serverPort = 3001;                // Backend server port
const char* apiEndpoint = "/api/beacon/otp"; // OTP endpoint

// Beacon Configuration
const char* beaconName = "CSE_Lab_Beacon";  // Beacon identifier
const char* courseId = "CS301";             // Default course (DBMS)
const char* location = "CS_LAB_1";          // Location identifier

// OLED Display Configuration
#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
#define OLED_RESET -1
#define SCREEN_ADDRESS 0x3C

// BLE UUID Configuration
#define BEACON_UUID "12345678-1234-1234-1234-123456789ABC"
#define BEACON_MAJOR 100
#define BEACON_MINOR 1

// Timing Configuration
#define OTP_REFRESH_INTERVAL 30000    // Refresh OTP every 30 seconds
#define WIFI_RETRY_DELAY 5000         // Wait 5s before WiFi retry
#define DISPLAY_UPDATE_DELAY 1000     // Update display every 1 second

// ============================================================================
// GLOBAL VARIABLES
// ============================================================================

Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);
BLEAdvertising *pAdvertising;

String currentOTP = "------";
String sessionStatus = "Waiting";
unsigned long lastOTPFetch = 0;
unsigned long lastDisplayUpdate = 0;
bool wifiConnected = false;
bool bleInitialized = false;
int rssi = 0;

// ============================================================================
// SETUP FUNCTION
// ============================================================================

void setup() {
    Serial.begin(115200);
    delay(1000);
    
    Serial.println("\n\n");
    Serial.println("========================================");
    Serial.println("   ESP32 ATTENDANCE BEACON STARTING    ");
    Serial.println("========================================");
    Serial.println();
    
    // Initialize OLED Display
    initializeDisplay();
    
    // Initialize WiFi
    initializeWiFi();
    
    // Initialize BLE Beacon
    initializeBLE();
    
    // Fetch OTP immediately on startup
    if (wifiConnected) {
        Serial.println("[SETUP] Fetching initial OTP...");
        fetchOTPFromServer();
        updateDisplay();
    }
    
    Serial.println("Setup Complete. Entering main loop...");
    Serial.println("========================================\n");
}

// ============================================================================
// MAIN LOOP
// ============================================================================

void loop() {
    unsigned long currentTime = millis();
    
    // Check WiFi connection
    if (WiFi.status() != WL_CONNECTED) {
        wifiConnected = false;
        reconnectWiFi();
    } else {
        wifiConnected = true;
    }
    
    // Fetch OTP from server
    if (wifiConnected && (currentTime - lastOTPFetch >= OTP_REFRESH_INTERVAL)) {
        fetchOTPFromServer();
        lastOTPFetch = currentTime;
        updateDisplay(); // Update display immediately after fetching OTP
    }
    
    // Update display
    if (currentTime - lastDisplayUpdate >= DISPLAY_UPDATE_DELAY) {
        updateDisplay();
        lastDisplayUpdate = currentTime;
    }
    
    delay(100); // Small delay to prevent watchdog issues
}

// ============================================================================
// DISPLAY FUNCTIONS
// ============================================================================

void initializeDisplay() {
    Serial.println("[DISPLAY] Initializing OLED...");
    
    if (!display.begin(SSD1306_SWITCHCAPVCC, SCREEN_ADDRESS)) {
        Serial.println("[ERROR] OLED initialization failed!");
        // Show error on serial but continue
        return;
    }
    
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 0);
    display.println("  ATTENDANCE BEACON");
    display.println();
    display.println("    Initializing...");
    display.display();
    
    Serial.println("[DISPLAY] OLED initialized successfully");
}

void updateDisplay() {
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    
    // Header
    display.setCursor(0, 0);
    display.print("BEACON: ");
    display.println(beaconName);
    display.drawLine(0, 10, SCREEN_WIDTH, 10, SSD1306_WHITE);
    
    // WiFi Status
    display.setCursor(0, 14);
    display.print("WiFi: ");
    if (wifiConnected) {
        display.print("OK");
        rssi = WiFi.RSSI();
        display.print(" (");
        display.print(rssi);
        display.println("dBm)");
    } else {
        display.println("DISCONNECTED");
    }
    
    // BLE Status
    display.setCursor(0, 24);
    display.print("BLE: ");
    display.println(bleInitialized ? "Broadcasting" : "ERROR");
    
    // Course & Location
    display.setCursor(0, 34);
    display.print("Course: ");
    display.println(courseId);
    
    // OTP Display (Large)
    display.drawLine(0, 44, SCREEN_WIDTH, 44, SSD1306_WHITE);
    display.setTextSize(1);
    display.setCursor(0, 48);
    display.print("OTP:");
    
    // Display OTP in larger font
    display.setTextSize(2);
    display.setCursor(10, 54);
    display.print(currentOTP);
    
    display.display();
}

void displayMessage(const char* line1, const char* line2 = "", const char* line3 = "") {
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    
    display.setCursor(0, 10);
    display.println(line1);
    
    if (strlen(line2) > 0) {
        display.setCursor(0, 25);
        display.println(line2);
    }
    
    if (strlen(line3) > 0) {
        display.setCursor(0, 40);
        display.println(line3);
    }
    
    display.display();
}

// ============================================================================
// WIFI FUNCTIONS
// ============================================================================

void initializeWiFi() {
    Serial.println("[WIFI] Connecting to WiFi...");
    displayMessage("WIFI", "Connecting...", ssid);
    
    WiFi.mode(WIFI_STA);
    WiFi.begin(ssid, password);
    
    int attempts = 0;
    while (WiFi.status() != WL_CONNECTED && attempts < 20) {
        delay(500);
        Serial.print(".");
        attempts++;
    }
    Serial.println();
    
    if (WiFi.status() == WL_CONNECTED) {
        wifiConnected = true;
        Serial.println("[WIFI] Connected!");
        Serial.print("[WIFI] IP Address: ");
        Serial.println(WiFi.localIP());
        Serial.print("[WIFI] Signal Strength: ");
        Serial.print(WiFi.RSSI());
        Serial.println(" dBm");
        
        displayMessage("WIFI CONNECTED", WiFi.localIP().toString().c_str(), "Fetching OTP...");
        delay(2000);
    } else {
        wifiConnected = false;
        Serial.println("[WIFI] Connection failed!");
        displayMessage("WIFI FAILED", "Check credentials", "Retrying...");
        delay(3000);
    }
}

void reconnectWiFi() {
    static unsigned long lastReconnectAttempt = 0;
    unsigned long currentTime = millis();
    
    if (currentTime - lastReconnectAttempt >= WIFI_RETRY_DELAY) {
        Serial.println("[WIFI] Reconnecting...");
        WiFi.disconnect();
        WiFi.reconnect();
        lastReconnectAttempt = currentTime;
    }
}

// ============================================================================
// BLE BEACON FUNCTIONS
// ============================================================================

void initializeBLE() {
    Serial.println("[BLE] Initializing BLE Beacon...");
    displayMessage("BLE BEACON", "Initializing...");
    
    try {
        BLEDevice::init(beaconName);
        
        // Set TX power to maximum for better phone detection
        esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_DEFAULT, ESP_PWR_LVL_P9);
        esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_ADV, ESP_PWR_LVL_P9);
        
        // Create BLE Server
        BLEServer *pServer = BLEDevice::createServer();
        
        // Setup advertising
        pAdvertising = BLEDevice::getAdvertising();
        
        // Create iBeacon data
        BLEBeacon beacon = BLEBeacon();
        beacon.setManufacturerId(0x4C00); // Apple Company ID
        
        // Parse UUID
        BLEUUID bleUUID = BLEUUID(BEACON_UUID);
        beacon.setProximityUUID(bleUUID);
        
        beacon.setMajor(BEACON_MAJOR);
        beacon.setMinor(BEACON_MINOR);
        beacon.setSignalPower(-59); // Calibrated RSSI at 1m
        
        BLEAdvertisementData advertisementData = BLEAdvertisementData();
        // Use flags compatible with both iOS and Android
        advertisementData.setFlags(0x1A); // LE General Discoverable + BR/EDR Not Supported
        
        String beaconData = "";
        beaconData += (char)26; // Length
        beaconData += (char)0xFF; // Manufacturer specific data
        beaconData += beacon.getData();
        advertisementData.addData(beaconData);
        
        pAdvertising->setAdvertisementData(advertisementData);
        
        // Set faster advertising interval for better phone detection (100ms)
        pAdvertising->setMinInterval(0x20); // 20ms minimum
        pAdvertising->setMaxInterval(0xA0); // 100ms maximum
        
        pAdvertising->start();
        
        bleInitialized = true;
        Serial.println("[BLE] Beacon started with HIGH POWER mode");
        Serial.print("[BLE] UUID: ");
        Serial.println(BEACON_UUID);
        Serial.print("[BLE] Major: ");
        Serial.print(BEACON_MAJOR);
        Serial.print(", Minor: ");
        Serial.println(BEACON_MINOR);
        
        displayMessage("BLE STARTED", "HIGH POWER MODE");
        delay(2000);
        
    } catch (std::exception &e) {
        bleInitialized = false;
        Serial.println("[BLE] Initialization failed!");
        Serial.println(e.what());
        displayMessage("BLE FAILED", "Check hardware");
        delay(3000);
    }
}

// ============================================================================
// SERVER COMMUNICATION FUNCTIONS
// ============================================================================

void fetchOTPFromServer() {
    if (!wifiConnected) {
        Serial.println("[OTP] WiFi not connected, skipping fetch");
        return;
    }
    
    HTTPClient http;
    String url = String("http://") + serverIP + ":" + serverPort + apiEndpoint;
    
    Serial.println("[OTP] Fetching from: " + url);
    
    http.begin(url);
    http.addHeader("Content-Type", "application/json");
    
    // Create JSON payload
    StaticJsonDocument<200> doc;
    doc["courseId"] = courseId;
    doc["location"] = location;
    doc["beaconId"] = beaconName;
    
    String payload;
    serializeJson(doc, payload);
    
    int httpResponseCode = http.POST(payload);
    
    if (httpResponseCode > 0) {
        String response = http.getString();
        Serial.print("[OTP] Response code: ");
        Serial.println(httpResponseCode);
        Serial.print("[OTP] Response: ");
        Serial.println(response);
        
        // Parse JSON response
        StaticJsonDocument<512> responseDoc;
        DeserializationError error = deserializeJson(responseDoc, response);
        
        if (!error) {
            if (responseDoc["success"] == true && responseDoc.containsKey("otp")) {
                currentOTP = responseDoc["otp"].as<String>();
                Serial.print("[OTP] New OTP: ");
                Serial.println(currentOTP);
            } else {
                Serial.println("[OTP] No active session or OTP not available");
                currentOTP = "------";
            }
        } else {
            Serial.print("[OTP] JSON parse error: ");
            Serial.println(error.c_str());
        }
    } else {
        Serial.print("[OTP] HTTP Error: ");
        Serial.println(httpResponseCode);
        Serial.println("[OTP] Backend server may not be running");
    }
    
    http.end();
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

void printSystemInfo() {
    Serial.println("\n=== SYSTEM INFO ===");
    Serial.print("Chip Model: ");
    Serial.println(ESP.getChipModel());
    Serial.print("Chip Revision: ");
    Serial.println(ESP.getChipRevision());
    Serial.print("CPU Frequency: ");
    Serial.print(ESP.getCpuFreqMHz());
    Serial.println(" MHz");
    Serial.print("Free Heap: ");
    Serial.print(ESP.getFreeHeap() / 1024);
    Serial.println(" KB");
    Serial.println("===================\n");
}
