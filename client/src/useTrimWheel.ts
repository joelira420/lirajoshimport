import { useCallback, useEffect, useRef, useState } from "react";
import type { DeviceEvent } from "./useSerialDevice";

// How the trim wheel's messages turn into the value on the screen and the servo.
// These numbers come from the Aeroworks app; they are the only things to change
// if the real product behaves differently.
export const TRIM_MAX = 10; // the value runs from -10 to +10 (the Aeroworks app uses -1 to +1)

// The click size depends on the sensitivity level (5 to 50). One "High" or "Low" message moves one level.
export const LEVEL_MIN = 5;
export const LEVEL_MAX = 50;
export const LEVEL_START = 20;
const STEP_AT_MIN = 0.0076; // value change per click at level 5 (on the -1..+1 scale)
const STEP_AT_MAX = 0.01; // value change per click at level 50


export const SERVO_MIN = 450;
export const SERVO_MAX = 1100;
export const SERVO_CENTER = 760;

const GLIDE_STEP = 0.1; // how far the value moves toward 0 every 10 ms on Reset (0.01 on the -1..+1 scale)
export const SERVO_SEND_EVERY_MS = 30; // do not flood the port: at most one servo message every 30 ms

export type WheelFlash = "Up" | "Down" | null;

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

// How far one click moves the value (in units) at a sensitivity level.
export function stepForLevel(level: number): number {
  return (STEP_AT_MIN + ((level - LEVEL_MIN) / (LEVEL_MAX - LEVEL_MIN)) * (STEP_AT_MAX - STEP_AT_MIN)) * TRIM_MAX;
}

// The sensitivity as shown on screen, from 0.2 (level 5) to 2.0 (level 50).
export function levelToSensitivity(level: number): number {
  return 0.2 + ((level - LEVEL_MIN) / (LEVEL_MAX - LEVEL_MIN)) * 1.8;
}

// The number the servo needs for a value from -10 to +10.
export function servoNumber(value: number): number {
  const trim = value / TRIM_MAX; // -1 to +1
  return Math.round(clamp(SERVO_CENTER + trim * (SERVO_MAX - SERVO_CENTER), SERVO_MIN, SERVO_MAX));
}

// Keeps the value and the sensitivity of the trim wheel, and moves the servo to match.
//  {"Direction":"Up"} / {"Direction":"Down"}      move the value up or down
//  {"Sensitivity":"High"} / {"Sensitivity":"Low"}  change how far each click moves it
//  {"Action":"Reset"}                              the value glides back to 0
// `send` writes one line of text to the product (the servo wants {"Value":855}).
export function useTrimWheel(send: (text: string) => void) {
  const [value, setValue] = useState(0);
  const [level, setLevel] = useState(LEVEL_START);
  const [flash, setFlash] = useState<WheelFlash>(null);

  const valueRef = useRef(0);
  const levelRef = useRef(LEVEL_START);
  const sendRef = useRef(send);
  const glideTimer = useRef<number | undefined>(undefined);
  const flashTimer = useRef<number | undefined>(undefined);
  const servoTimer = useRef<number | undefined>(undefined);
  const latestServo = useRef<number | undefined>(undefined);
  const sentServo = useRef<number | undefined>(undefined);

  useEffect(() => {
    sendRef.current = send;
  });

  useEffect(
    () => () => {
      window.clearInterval(glideTimer.current);
      window.clearTimeout(flashTimer.current);
      window.clearTimeout(servoTimer.current);
    },
    [],
  );

  // Sends the latest servo number if it is new.
  const flushServo = useCallback(() => {
    const n = latestServo.current;
    if (n === undefined || n === sentServo.current) return;
    sentServo.current = n;
    sendRef.current(`{"Value":${n}}\n`);
  }, []);

  const queueServo = useCallback(
    (n: number) => {
      latestServo.current = n;
      if (servoTimer.current !== undefined) return; // the timer below sends the newest number
      flushServo();
      servoTimer.current = window.setTimeout(() => {
        servoTimer.current = undefined;
        flushServo();
      }, SERVO_SEND_EVERY_MS);
    },
    [flushServo],
  );

  // Sets the value and moves the servo to match.
  const setTo = useCallback(
    (v: number) => {
      valueRef.current = v;
      setValue(v);
      queueServo(servoNumber(v));
    },
    [queueServo],
  );

  const glideToZero = useCallback(() => {
    window.clearInterval(glideTimer.current);
    glideTimer.current = window.setInterval(() => {
      const v = valueRef.current;
      const next = Math.abs(v) <= GLIDE_STEP ? 0 : round3(v > 0 ? v - GLIDE_STEP : v + GLIDE_STEP);
      setTo(next);
      if (next === 0) window.clearInterval(glideTimer.current);
    }, 10);
  }, [setTo]);

  const handle = useCallback(
    (e: DeviceEvent) => {
      if (e.name === "Direction" && (e.state === "Up" || e.state === "Down")) {
        window.clearInterval(glideTimer.current); // turning the wheel stops a reset in progress
        const dir = e.state === "Up" ? 1 : -1;
        setTo(round3(clamp(valueRef.current + dir * stepForLevel(levelRef.current), -TRIM_MAX, TRIM_MAX)));
        setFlash(e.state);
        window.clearTimeout(flashTimer.current);
        flashTimer.current = window.setTimeout(() => setFlash(null), 300);
      } else if (e.name === "Sensitivity" && (e.state === "High" || e.state === "Low")) {
        const next = clamp(levelRef.current + (e.state === "High" ? 1 : -1), LEVEL_MIN, LEVEL_MAX);
        levelRef.current = next;
        setLevel(next);
      } else if (e.name === "Action" && e.state === "Reset") {
        glideToZero();
      }
    },
    [setTo, glideToZero],
  );

  // Moves the servo to where the screen says it should be (used when the product connects).
  const syncServo = useCallback(() => {
    sentServo.current = undefined;
    queueServo(servoNumber(valueRef.current));
  }, [queueServo]);

  return {
    value,
    sensitivity: levelToSensitivity(level),
    servo: servoNumber(value),
    flash,
    handle,
    reset: glideToZero,
    syncServo,
  };
}

export type TrimState = ReturnType<typeof useTrimWheel>;