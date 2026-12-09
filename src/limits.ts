export const LIMITS = {
  videoBytes: 40 * 1024 * 1024,
  gifBytes: 8 * 1024 * 1024,
  posterBytes: 400 * 1024,
  maxDurationSec: 10,
  maxFps: 15,
  maxWidth: 480,
  maxFrames: 120,
  pageSize: 24,
  submissionsPerHour: 10,
  pendingSubmissions: 80,
} as const;
