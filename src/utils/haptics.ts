// src/utils/haptics.ts
export const haptics = {
    tap: () => navigator.vibrate?.(10),
    success: () => navigator.vibrate?.([30, 50, 30]),
    error: () => navigator.vibrate?.([80, 40, 80]),
    scan: () => navigator.vibrate?.(50),
};