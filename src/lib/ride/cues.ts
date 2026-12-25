import { prefs } from '../store/state';
import { durationText } from '../workout/format';

/** Beeps and spoken instructions. Browsers only allow sound after a tap, so `unlock` runs on Start. */
class Cues {
  private ctx: AudioContext | null = null;

  unlock() {
    if (!prefs.value.sound && !prefs.value.voice) return;
    try {
      this.ctx ??= new AudioContext();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null; // no audio output
    }
  }

  private tone(freq: number, at: number, length: number, volume = 0.18) {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime + at;
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + 0.012);
    gain.gain.setValueAtTime(volume, t + length - 0.05);
    gain.gain.linearRampToValueAtTime(0, t + length);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + length + 0.02);
  }

  count() {
    if (prefs.value.sound) this.tone(660, 0, 0.12);
  }

  /** Rising for harder, falling for easier. */
  change(harder: boolean) {
    if (!prefs.value.sound) return;
    this.tone(harder ? 880 : 660, 0, 0.16, 0.22);
    this.tone(harder ? 1320 : 440, 0.14, 0.34, 0.22);
  }

  done() {
    if (!prefs.value.sound) return;
    [660, 880, 1100, 1320].forEach((f, i) => this.tone(f, i * 0.14, i === 3 ? 0.5 : 0.16));
  }

  say(text: string) {
    if (!prefs.value.voice || typeof speechSynthesis === 'undefined') return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-US';
    speechSynthesis.speak(u);
  }
}

export const cues = new Cues();

/** "3 minutes at 240 watts" */
export function spokenStep(seconds: number, watts: number | null): string {
  const long = durationText(seconds)
    .replace(/(\d+)h/, (_, n) => `${n} hour${n === '1' ? '' : 's'} `)
    .replace(/(\d+)m/, (_, n) => `${n} minute${n === '1' ? '' : 's'} `)
    .replace(/(\d+)s/, (_, n) => `${n} seconds `)
    .trim();
  return watts === null ? `${long}, free ride` : `${long} at ${Math.round(watts)} watts`;
}
