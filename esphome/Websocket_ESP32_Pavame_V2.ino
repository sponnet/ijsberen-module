#include <WiFi.h>
#include <PubSubClient.h>
#include <ESPAsyncWebServer.h>
#include <AsyncTCP.h>

#define POMP1_PIN 21
#define POMP2_PIN 19
#define FOUT1_PIN 5 // LET OP: fout 1 is in de kast NIET op GPIO5 aangesloten; juiste pin nog na te gaan
#define FOUT2_PIN 15
#define WATERNIVEAU_PIN 4
#define HOGE_SNELHEID_PIN 23


extern const char* ssid;
extern const char* password;

AsyncWebServer server(80);
AsyncWebSocket ws("/ws");


// HiveMQ broker
const char *mqtt_server = "broker.hivemq.com";
const int mqtt_port = 1883; // kan ook 8883 voor TLS (secure  connection)
const char *mqtt_topic = "KZCY_Boom_zwembad_pavame";

WiFiClient espClient;
PubSubClient client(espClient);

float chlorine = 0.0;
float ph = 7.0;
float flow = 0.0;
float temperature = 25.0;

void setup_wifi()
{
  delay(10);
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED)
  {
    delay(500);
    Serial.print(".");
  }
  Serial.println("WiFi connected");
}

void reconnect()
{
  while (!client.connected())
  {
    Serial.print("Attempting MQTT connection...");
    if (client.connect("ESP32Client"))
    {
      Serial.println("connected");
    }
    else
    {
      Serial.print("failed, rc=");
      Serial.print(client.state());
      delay(5000);
    }
  }
}

void setup()
{
  Serial.begin(115200);
  setup_wifi();
  client.setServer(mqtt_server, mqtt_port);

  // Initialiseer digital inputs
  pinMode(POMP1_PIN, INPUT_PULLUP);
  pinMode(POMP2_PIN, INPUT_PULLUP);
  pinMode(FOUT1_PIN, INPUT_PULLUP);
  pinMode(FOUT2_PIN, INPUT_PULLUP);
  pinMode(WATERNIVEAU_PIN, INPUT_PULLUP);

  // Initialiseer digital output
  pinMode(HOGE_SNELHEID_PIN, OUTPUT);
  digitalWrite(HOGE_SNELHEID_PIN, LOW);

  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED)
    delay(1000);

  ws.onEvent([](AsyncWebSocket *server, AsyncWebSocketClient *client,
                AwsEventType type, void *arg, uint8_t *data, size_t len)
             {
    if (type == WS_EVT_CONNECT) {
      Serial.println("Client connected");
    } });

  server.addHandler(&ws);
  server.begin(); 
}

void loop()
{
  if (!client.connected())
  {
    reconnect();
  }
  client.loop();

  // Sensor uitlezen (voorbeeld)
  chlorine = analogRead(34) * 0.01;
  ph = analogRead(35) * 0.01;
  flow = analogRead(32) * 0.01;
  temperature = analogRead(33) * 0.1;

  // JSON bericht maken
  String payload = "{\"chlorine\":" + String(chlorine) +
                   ",\"ph\":" + String(ph) +
                   ",\"flow\":" + String(flow) +
                   ",\"temperature\":" + String(temperature) + "}";

  // Publiceren naar HiveMQ
  client.publish(mqtt_topic, payload.c_str());

  delay(2000); // elke 2 seconden
}
extern const char *ssid;
extern const char *password;

// ========== Pin Mapping ==========
// Analog inputs (sensoren)
#define DEBIT_PIN A0 // Debiet (flow) sensor - analog
#define PH_PIN A3    // pH sensor - analog
#define CHLOR_PIN A6 // Chlor (chlorine) sensor - analog
#define TEMP_PIN A7  // Temperatuur sensor - analog

// Digital inputs (status/fault)
#define POMP1_PIN 21      // Pomp 1 status input (INPUT_PULLUP, active LOW)
#define POMP2_PIN 19      // Pomp 2 status input (INPUT_PULLUP, active LOW)
#define FOUT1_PIN 5       // Fout 1 input (INPUT_PULLUP, active LOW) - LET OP: in de kast NIET op GPIO5 aangesloten; juiste pin nog na te gaan
#define FOUT2_PIN 15      // Fout 2 input (INPUT_PULLUP, active LOW)
#define WATERNIVEAU_PIN 4 // Waterniveau (hoog/laag) - INPUT_PULLUP, active LOW

// Digital output
#define HOGE_SNELHEID_PIN 23 // Hoge snelheid / regeloutput (OUTPUT)

AsyncWebServer server(80);
AsyncWebSocket ws("/ws");

// Sensor data variables
// chlorine = analogRead(34) * 0.01;  //alleen waarde aanpassen
// ph = 7.0 * 0.01;
// flow = 0.0 * 0.01;
// temperature = 25.0 * 0.01;
int pomp1Status = 1;
int pomp2Status = 1;
int fout1Status = 1;
int fout2Status = 1;
int waterniveauStatus = 1;
int hogeSnelheidStatus = 0;

void notifyClients()
{
  String json = "{\"chlorine\":" + String(chlorine) +
                ",\"ph\":" + String(ph) +
                ",\"flow\":" + String(flow) +
                ",\"temperature\":" + String(temperature) +
                ",\"pomp1\":" + String(pomp1Status) +
                ",\"pomp2\":" + String(pomp2Status) +
                ",\"fout1\":" + String(fout1Status) +
                ",\"fout2\":" + String(fout2Status) +
                ",\"waterniveau\":" + String(waterniveauStatus) +
                ",\"hogeSnelheid\":" + String(hogeSnelheidStatus) + "}";
  ws.textAll(json);
}


// void loop()
// {
//   // Lees analoge sensoren uit
//   chlorine = analogRead(CHLOR_PIN) * 0.01;  // Chlor sensor (A6)
//   ph = analogRead(PH_PIN) * 0.01;           // pH sensor (A3)
//   flow = analogRead(DEBIT_PIN) * 0.01;      // Debiet sensor (A0)
//   temperature = analogRead(TEMP_PIN) * 0.1; // Temperatuur sensor (A7)

//   // Lees digitale inputs uit (active LOW, dus LOW = actief)
//   pomp1Status = digitalRead(POMP1_PIN);             // Pomp 1 status (pin 21)
//   pomp2Status = digitalRead(POMP2_PIN);             // Pomp 2 status (pin 19)
//   fout1Status = digitalRead(FOUT1_PIN);             // Fout 1 (pin 5)
//   fout2Status = digitalRead(FOUT2_PIN);             // Fout 2 (pin 15)
//   waterniveauStatus = digitalRead(WATERNIVEAU_PIN); // Waterniveau (pin 4)

//   notifyClients();
//   delay(2000); // elke 2 seconden update
// }