/**
 * ESP32 Attendance Beacon — STABLE VERSION
 *
 * Fixed: Removed esp_ble_gap_register_callback() which was overwriting
 *        the Arduino BLE library's internal handler and breaking all BLE.
 *
 * Hardware: ESP32 + OLED (SDA=21, SCL=22)
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <BLEDevice.h>
#include <BLEUtils.h>
#include <BLEServer.h>
#include <BLEService.h>
#include <BLECharacteristic.h>
#include <BLEAdvertising.h>
#include <esp_bt.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <ArduinoJson.h>

// ============================================================================
// CONFIGURATION
// ============================================================================
const char* ssid        = "S";
const char* password    = "12345678";
const char* serverIP    = "10.78.19.114";
const int   serverPort  = 3001;
const char* apiEndpoint = "/api/beacon/otp";
const char* beaconName  = "CSE_Lab_Beacon";
const char* courseId    = "CS301";
const char* location    = "CS_LAB_1";

#define SCREEN_WIDTH   128
#define SCREEN_HEIGHT  64
#define OLED_RESET     -1
#define SCREEN_ADDRESS 0x3C

// GATT UUIDs — used by Web Bluetooth to find this device
#define ATTENDANCE_SERVICE_UUID  "12345678-1234-1234-1234-123456789ABC"
#define BEACON_INFO_CHAR_UUID    "12345678-1234-1234-1234-123456789ABD"

#define OTP_REFRESH_INTERVAL   30000
#define WIFI_RETRY_DELAY        5000
#define DISPLAY_UPDATE_DELAY    1000

// ============================================================================
// FORWARD DECLARATIONS
// ============================================================================
void initializeDisplay();
void initializeWiFi();
void initializeBLE();
void updateDisplay();
void displayMessage(const char* l1, const char* l2, const char* l3);
void reconnectWiFi();
void fetchOTPFromServer();

// ============================================================================
// GLOBALS
// ============================================================================
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, OLED_RESET);

BLEServer*         pServer        = nullptr;
BLEService*        pService       = nullptr;
BLECharacteristic* pBeaconInfoChar = nullptr;
BLEAdvertising*    pAdvertising   = nullptr;

String        currentOTP        = "------";
unsigned long lastOTPFetch      = 0;
unsigned long lastDisplayUpdate = 0;
bool          wifiConnected     = false;
bool          bleInitialized    = false;
int           wifiRssi          = 0;
int           clientCount       = 0;

// Flag set by BLE callback, handled safely in main loop
// (Never call delay() or BLEDevice::startAdvertising() directly inside a BLE callback
// — it blocks the BLE FreeRTOS task and deadlocks after the 1st connection)
volatile bool needsAdvRestart = false;

// ============================================================================
// BLE Server Callbacks
// RULE: Never call delay() or startAdvertising() here directly!
//       Just set a flag — the main loop restarts advertising safely.
// ============================================================================
class AttendanceServerCallbacks : public BLEServerCallbacks {
    void onConnect(BLEServer* pSrv) override {
        clientCount++;
        Serial.printf("[BLE] Client #%d connected\n", clientCount);
        needsAdvRestart = true;  // signal loop to restart advertising
    }
    void onDisconnect(BLEServer* pSrv) override {
        clientCount = max(0, clientCount - 1);
        Serial.printf("[BLE] Client disconnected. Remaining: %d\n", clientCount);
        needsAdvRestart = true;  // signal loop to restart advertising
    }
};

// ============================================================================
// SETUP
// ============================================================================
void setup() {
    Serial.begin(115200);
    delay(1000);
    Serial.println("\n========================================");
    Serial.println("   ESP32 ATTENDANCE BEACON — STABLE     ");
    Serial.println("========================================\n");

    initializeDisplay();
    initializeWiFi();
    initializeBLE();

    if (wifiConnected) {
        fetchOTPFromServer();
        updateDisplay();
    }

    Serial.println("Setup complete.\n");
}

// ============================================================================
// LOOP
// ============================================================================
void loop() {
    unsigned long now = millis();

    // WiFi watchdog
    if (WiFi.status() != WL_CONNECTED) {
        wifiConnected = false;
        reconnectWiFi();
    } else {
        wifiConnected = true;
    }

    // OTP refresh every 30s
    if (wifiConnected && (now - lastOTPFetch >= OTP_REFRESH_INTERVAL)) {
        fetchOTPFromServer();
        lastOTPFetch = now;
        updateDisplay();
    }

    // OLED update every 1s
    if (now - lastDisplayUpdate >= DISPLAY_UPDATE_DELAY) {
        updateDisplay();
        lastDisplayUpdate = now;
    }

    // Advertising restart — handles flag set by BLE callbacks
    // Done here (main loop) not inside callback to avoid BLE stack deadlock
    if (needsAdvRestart) {
        needsAdvRestart = false;
        BLEDevice::startAdvertising();
        Serial.println("[BLE] Advertising restarted — ready for next student");
    }

    // Advertising watchdog — force restart every 10s as safety net
    static unsigned long lastAdvRestart = 0;
    if (now - lastAdvRestart >= 10000) {
        BLEDevice::startAdvertising();
        lastAdvRestart = now;
    }

    delay(100);
}

// ============================================================================
// BLE INITIALIZATION — Clean GATT server, no conflicting GAP callbacks
// ============================================================================
void initializeBLE() {
    Serial.println("[BLE] Initializing...");
    displayMessage("BLE BEACON", "Initializing...", "");

    // Init BLE with device name
    BLEDevice::init(beaconName);

    // TX power: 0 dBm → ~15 metre range — clearly detectable within classroom
    esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_DEFAULT, ESP_PWR_LVL_N0);
    esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_ADV,     ESP_PWR_LVL_N0);
    esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_SCAN,    ESP_PWR_LVL_N0);

    // Create GATT server
    pServer = BLEDevice::createServer();
    pServer->setCallbacks(new AttendanceServerCallbacks());

    // Create Attendance Service
    pService = pServer->createService(ATTENDANCE_SERVICE_UUID);

    // Characteristic: beacon name (readable by phone)
    pBeaconInfoChar = pService->createCharacteristic(
        BEACON_INFO_CHAR_UUID,
        BLECharacteristic::PROPERTY_READ
    );
    pBeaconInfoChar->setValue(beaconName);

    pService->start();

    // Advertising — broadcast service UUID so Chrome can filter it
    pAdvertising = BLEDevice::getAdvertising();
    pAdvertising->addServiceUUID(ATTENDANCE_SERVICE_UUID);
    pAdvertising->setScanResponse(true);

    // Set device name visible in Chrome picker
    BLEAdvertisementData scanRspData;
    scanRspData.setName(beaconName);
    pAdvertising->setScanResponseData(scanRspData);

    // Fast advertising interval — phones find it quicker
    pAdvertising->setMinInterval(0x20); // 20ms
    pAdvertising->setMaxInterval(0xA0); // 100ms

    pAdvertising->start();

    bleInitialized = true;
    Serial.println("[BLE] Started — GATT server active");
    Serial.printf("[BLE] Name:    %s\n", beaconName);
    Serial.printf("[BLE] Service: %s\n", ATTENDANCE_SERVICE_UUID);
    Serial.println("[BLE] Range:   ~10 metres (TX = -6 dBm)");

    displayMessage("BLE READY", "~10m Range", "Chrome: OK");
    delay(2000);
}

// ============================================================================
// DISPLAY
// ============================================================================
void initializeDisplay() {
    if (!display.begin(SSD1306_SWITCHCAPVCC, SCREEN_ADDRESS)) {
        Serial.println("[ERROR] OLED failed");
        return;
    }
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 0);
    display.println("ATTENDANCE BEACON");
    display.println("  Initializing...");
    display.display();
    Serial.println("[DISPLAY] OLED ready");
}

void updateDisplay() {
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);

    // Line 1: Beacon name
    display.setCursor(0, 0);
    display.print("BEACON: "); display.println(beaconName);
    display.drawLine(0, 10, SCREEN_WIDTH, 10, SSD1306_WHITE);

    // Line 2: WiFi
    display.setCursor(0, 14);
    display.print("WiFi: ");
    if (wifiConnected) {
        wifiRssi = WiFi.RSSI();
        display.print("OK (");
        display.print(wifiRssi);
        display.println("dBm)");
    } else {
        display.println("DISCONNECTED");
    }

    // Line 3: BLE + client count
    display.setCursor(0, 24);
    display.print("BLE: ");
    display.print(bleInitialized ? "ON" : "ERR");
    display.print("  Clients: ");
    display.println(clientCount);

    // Line 4: Range info
    display.setCursor(0, 34);
    display.println("Range: ~10m | -6dBm");

    // Separator + OTP
    display.drawLine(0, 44, SCREEN_WIDTH, 44, SSD1306_WHITE);
    display.setCursor(0, 48);
    display.setTextSize(1);
    display.print("OTP:");
    display.setTextSize(2);
    display.setCursor(10, 54);
    display.print(currentOTP);

    display.display();
}

void displayMessage(const char* l1, const char* l2, const char* l3) {
    display.clearDisplay();
    display.setTextSize(1);
    display.setTextColor(SSD1306_WHITE);
    display.setCursor(0, 10);  display.println(l1);
    if (strlen(l2) > 0) { display.setCursor(0, 25); display.println(l2); }
    if (strlen(l3) > 0) { display.setCursor(0, 40); display.println(l3); }
    display.display();
}

// ============================================================================
// WIFI
// ============================================================================
void initializeWiFi() {
    Serial.println("[WIFI] Connecting...");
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
        Serial.print("[WIFI] IP: "); Serial.println(WiFi.localIP());
        displayMessage("WIFI OK", WiFi.localIP().toString().c_str(), "");
        delay(2000);
    } else {
        wifiConnected = false;
        Serial.println("[WIFI] Failed — BLE still works");
        displayMessage("WIFI FAILED", "BLE still works", "");
        delay(2000);
    }
}

void reconnectWiFi() {
    static unsigned long lastRetry = 0;
    if (millis() - lastRetry >= WIFI_RETRY_DELAY) {
        WiFi.disconnect();
        WiFi.reconnect();
        lastRetry = millis();
    }
}

// ============================================================================
// OTP FETCH
// ============================================================================
void fetchOTPFromServer() {
    if (!wifiConnected) return;

    HTTPClient http;
    String url = String("http://") + serverIP + ":" + serverPort + apiEndpoint;
    Serial.println("[OTP] Fetching: " + url);

    http.begin(url);
    http.addHeader("Content-Type", "application/json");

    StaticJsonDocument<200> doc;
    doc["courseId"] = courseId;
    doc["location"] = location;
    doc["beaconId"] = beaconName;
    String payload;
    serializeJson(doc, payload);

    int code = http.POST(payload);
    if (code > 0) {
        StaticJsonDocument<512> resp;
        if (!deserializeJson(resp, http.getString())) {
            if (resp["success"] == true && resp.containsKey("otp")) {
                currentOTP = resp["otp"].as<String>();
                Serial.println("[OTP] Got: " + currentOTP);
            } else {
                currentOTP = "------";
            }
        }
    } else {
        Serial.printf("[OTP] HTTP error: %d\n", code);
    }

    http.end();
}
