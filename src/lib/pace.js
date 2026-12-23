const PREFIX = 'pithia-pace-';

/**
 * Watches whether the device keeps up with a moving background, and says when
 * to make it lighter.
 *
 * It compares the browser's real frame rate with what the same device managed
 * just before the background started moving. Comparing with the device itself
 * matters: phones on low battery run every page at 30 frames, and that alone is
 * no reason to cut back.
 *
 * Level 0 is full quality. Each step makes the background lighter, and after
 * the last step it should stand still. The level is remembered for this visit.
 *
 * @param {string} name
 * @param {number} steps
 * @param {() => void} onSlower called after each step down
 */
export function createPace(name, steps, onSlower) {
  let level = Math.min(recall(name), steps);
  /** @type {number[]} */
  let gaps = [];
  let spent = 0;
  let usual = 0;
  let strikes = 0;

  /** Enough frames to judge by, or enough waiting for them. */
  const enough = (frames, ms) => gaps.length >= frames || (spent >= ms && gaps.length >= 8);
  const restart = () => {
    gaps = [];
    spent = 0;
  };

  return {
    get level() {
      return level;
    },
    /** The device can't keep up at all: show a still picture. */
    get still() {
      return level >= steps;
    },
    /** False during the first moments, while nothing should move yet. */
    get ready() {
      return usual > 0;
    },
    /** Call on every animation frame, with the milliseconds since the last one. */
    frame(gap) {
      if (level >= steps || gap <= 0 || gap > 1000) return; // or back from another tab
      gaps.push(gap);
      spent += gap;

      if (!usual) {
        if (!enough(20, 700)) return;
        usual = Math.min(40, gaps.sort((a, b) => a - b)[gaps.length >> 1]);
        restart();
        return;
      }

      if (!enough(45, 1200)) return;
      const average = spent / gaps.length;
      restart();
      if (average <= Math.max(24, usual * 1.5)) {
        strikes = 0;
        return;
      }
      strikes += average > 80 ? 2 : 1;
      if (strikes < 2) return;
      strikes = 0;
      level += 1;
      remember(name, level);
      if (import.meta.env.DEV) console.info(`[${name}] slow here, now at level ${level} of ${steps}`);
      onSlower();
    },
  };
}

function recall(name) {
  try {
    return Number(sessionStorage.getItem(PREFIX + name)) || 0;
  } catch {
    return 0;
  }
}

function remember(name, level) {
  try {
    sessionStorage.setItem(PREFIX + name, String(level));
  } catch {
    // storage is blocked: measured again on the next page
  }
}
