/**
 * Minimal Web Audio API completion chime & structured tactile haptic feedback.
 * Zero external assets; works completely offline and degrades gracefully.
 */

export type HapticStyle = 'selection' | 'light' | 'medium' | 'success' | 'warning';

const HAPTIC_PATTERNS: Record<HapticStyle, number | number[]> = {
  selection: 8,
  light: 14,
  medium: 24,
  success: [14, 42, 22],
  warning: [28, 36, 28],
};

let globalHapticsEnabled = true;

export function setHapticsEnabled(enabled: boolean): void {
  globalHapticsEnabled = enabled;
}

export function isHapticsEnabled(): boolean {
  return globalHapticsEnabled;
}

function prefersReducedMotion(): boolean {
  try {
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function triggerHaptic(styleOrMs: HapticStyle | number = 'light'): void {
  if (!globalHapticsEnabled) return;
  if (prefersReducedMotion() && styleOrMs === 'selection') return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const pattern = typeof styleOrMs === 'number' ? styleOrMs : HAPTIC_PATTERNS[styleOrMs];
      navigator.vibrate(pattern);
    }
  } catch {
    // Hardware/browser may block vibrate without user gesture — safely ignore
  }
}

export function playCompletionTone(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [523.25, 659.25, 783.99]; // C5 E5 G5 subtle triad
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.14);
      gain.gain.setValueAtTime(0.0001, now + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, now + i * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.14);
      osc.stop(now + i * 0.14 + 0.5);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Audio blocked or unsupported
  }
}
