/** Bluetooth SIG assigned numbers used by the app. */
export const SERVICE = {
  fitnessMachine: 0x1826,
  cyclingPower: 0x1818,
  heartRate: 0x180d,
  battery: 0x180f,
} as const;

export const CHAR = {
  machineFeature: 0x2acc,
  indoorBikeData: 0x2ad2,
  powerRange: 0x2ad8,
  controlPoint: 0x2ad9,
  machineStatus: 0x2ada,
  cyclingPowerMeasurement: 0x2a63,
  heartRateMeasurement: 0x2a37,
  batteryLevel: 0x2a19,
} as const;
