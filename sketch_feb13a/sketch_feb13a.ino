#include <WiFi.h>
#include <HTTPClient.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

// --- SETTINGS ---
const char* ssid = "S";           // Matches your laptop's SSID
const char* password = "12345678"; 
// Updated to your Laptop's IP and Port 3000
const char* otp_url = "http://10.78.19.114:3000/get_otp.php"; 

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64
Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22); // Using D21 and D22 for OLED

  if(!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) { 
    for(;;); 
  }

  display.clearDisplay();
  display.setTextColor(WHITE);
  display.println("Connecting WiFi...");
  display.display();

  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) { delay(500); }
}

void loop() {
  if (WiFi.status() == WL_CONNECTED) {
    HTTPClient http;
    http.begin(otp_url);
    int httpCode = http.GET();

    if (httpCode > 0) {
      String new_otp = http.getString(); // Fetches the 840851 code
      
      display.clearDisplay();
      display.setTextSize(1);
      display.setCursor(0,0);
      display.println("FACULTY DASHBOARD");
      display.drawLine(0, 10, 128, 10, WHITE);
      
      display.setTextSize(3); // Large font for visibility
      display.setCursor(10, 25);
      display.println(new_otp); // Displays the refreshed OTP
      display.display();
    }
    http.end();
  }
  delay(2000); // Refreshes every 2 seconds
}