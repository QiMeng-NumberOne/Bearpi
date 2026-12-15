#ifndef FRESHCHAIN_PROTOCOL_H
#define FRESHCHAIN_PROTOCOL_H

#define FRESHCHAIN_IA1_TELEMETRY_TOPIC "freshchain/ia1/telemetry"
#define FRESHCHAIN_ST1_TELEMETRY_TOPIC "freshchain/st1/telemetry"
#define FRESHCHAIN_IA1_COMMAND_TOPIC "freshchain/ia1/command"
#define FRESHCHAIN_ST1_COMMAND_TOPIC "freshchain/st1/command"
#define FRESHCHAIN_EVENT_TOPIC "freshchain/event"

#define FRESHCHAIN_SAMPLE_PERIOD_MS 1000U

typedef enum {
    FRESHCHAIN_MODE_AUTO = 0,
    FRESHCHAIN_MODE_MANUAL = 1
} FreshChainMode;

typedef enum {
    FRESHCHAIN_ENV_NORMAL = 0,
    FRESHCHAIN_ENV_WARNING = 1,
    FRESHCHAIN_ENV_ABNORMAL = 2,
    FRESHCHAIN_ENV_FAULT = 3
} FreshChainEnvironmentStatus;

typedef struct {
    float temperature;
    float humidity;
    float lux;
    unsigned char fan;
    unsigned char light;
    FreshChainMode mode;
    FreshChainEnvironmentStatus environmentStatus;
} FreshChainIa1Telemetry;

typedef struct {
    unsigned char gpsValid;
    double latitude;
    double longitude;
    float speed;
    unsigned char alarm;
    unsigned char buzzer;
    unsigned char inZone;
} FreshChainSt1Telemetry;

#endif

