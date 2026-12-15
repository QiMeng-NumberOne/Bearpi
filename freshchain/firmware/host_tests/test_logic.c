#include <assert.h>
#include <math.h>
#include <stdio.h>

#include "../ia1_node/ia1_control.h"
#include "../st1_node/st1_tracker.h"

static void test_ia1_hysteresis(void)
{
    Ia1Control control;
    Ia1Config config = {20.0f, 40.0f, 24.0f, 30.0f, 45.0f, 75.0f};
    ia1_control_init(&control, &config);

    ia1_control_step(&control, 26.0f, 55.0f, 10.0f);
    assert(control.lightOn == 1);
    assert(control.fanOn == 0);
    assert(control.status == IA1_ENV_ABNORMAL);

    ia1_control_step(&control, 26.0f, 55.0f, 30.0f);
    assert(control.lightOn == 1);
    ia1_control_step(&control, 26.0f, 55.0f, 45.0f);
    assert(control.lightOn == 0);

    ia1_control_step(&control, 31.0f, 55.0f, 45.0f);
    assert(control.fanOn == 1);
    ia1_control_step(&control, 29.0f, 55.0f, 45.0f);
    assert(control.fanOn == 1);
    ia1_control_step(&control, 23.0f, 40.0f, 45.0f);
    assert(control.fanOn == 0);

    ia1_control_apply_command(&control, IA1_COMMAND_LIGHT_ON);
    assert(control.mode == IA1_MODE_MANUAL && control.lightOn == 1);
    ia1_control_apply_command(&control, IA1_COMMAND_AUTO);
    assert(control.mode == IA1_MODE_AUTO);
}

static void test_st1_geofence(void)
{
    St1Tracker tracker;
    st1_tracker_init(&tracker);
    st1_tracker_step(&tracker, 0, 0.0, 0.0);
    assert(tracker.status == ST1_STATUS_GPS_SEARCHING);

    st1_tracker_step(&tracker, 1, 31.2304, 121.4737);
    assert(tracker.geofenceReady == 1);
    assert(tracker.status == ST1_STATUS_IN_ZONE);

    st1_tracker_apply_command(&tracker, ST1_COMMAND_START_TRANSPORT);
    st1_tracker_step(&tracker, 1, 31.23045, 121.47375);
    assert(tracker.status == ST1_STATUS_IN_TRANSIT);
    st1_tracker_step(&tracker, 1, 31.2320, 121.4750);
    assert(tracker.status == ST1_STATUS_OUT_OF_ZONE);
    assert(tracker.alarmLatched == 1);
    st1_tracker_apply_command(&tracker, ST1_COMMAND_SILENCE);
    assert(tracker.buzzerEnabled == 0);
    st1_tracker_apply_command(&tracker, ST1_COMMAND_END_TRANSPORT);
    assert(tracker.status == ST1_STATUS_DELIVERED);
}

int main(void)
{
    test_ia1_hysteresis();
    test_st1_geofence();
    assert(st1_distance_m(31.2, 121.4, 31.2, 121.4) < 0.001);
    puts("freshchain firmware logic tests: PASS");
    return 0;
}

