"use client";

import { useSyncExternalStore } from "react";
import styles from "./VintageClock.module.css";

// A once-per-second ticker shared by every clock on the page.
let current = 0;
function subscribe(onChange: () => void) {
  current = Date.now();
  const id = setInterval(() => {
    current = Date.now();
    onChange();
  }, 1000);
  return () => clearInterval(id);
}
const getSnapshot = () => current;
const getServerSnapshot = () => 0;

/** Live clock in the style of the Figma "Vintage timers" white digital clock. */
export default function VintageClock({ timeZone }: { timeZone: string }) {
  const ms = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const now = ms ? new Date(ms) : null;

  let hours = "";
  let minutes = "";
  if (now) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    hours = String(Number(parts.find((p) => p.type === "hour")?.value ?? 0));
    minutes = parts.find((p) => p.type === "minute")?.value ?? "00";
  }
  // In DSEG7, "!" is a blank cell as wide as a digit, so "9:05" stays right-aligned.
  const h = hours.padStart(2, "!");
  const colonOn = now ? now.getSeconds() % 2 === 0 : true;
  const label = now ? `${hours}:${minutes}` : "";

  return (
    <div className={styles.wrap} role="timer" aria-label={label ? `Current time ${label}` : "Clock"}>
      <div className={styles.clock} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.shadow} src="/clock/shadow.png" alt="" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.frame} src="/clock/frame.svg" alt="" />
        <div className={styles.tint} />
        <div className={styles.screen}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/clock/screen.svg" alt="" />
        </div>
        <div className={`${styles.digits} ${styles.ghost}`}>88:88</div>
        {now && (
          <div className={`${styles.digits} ${styles.lit}`}>
            {h}
            <span className={colonOn ? undefined : styles.colonOff}>:</span>
            {minutes}
          </div>
        )}
      </div>
    </div>
  );
}
