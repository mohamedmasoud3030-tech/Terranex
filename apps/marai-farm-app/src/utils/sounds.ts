/**
 * أصوات التطبيق: نغمات مولدة محليًا بالـWebAudio (مفيش ملفات صوت ولا حقوق)،
 * خفيفة جدًا. الصوت ما بيشتغلش غير بعد أول لمسة من المستخدم (قاعدة iOS).
 */
const KEY_ENABLED = 'terranex_sound_enabled';
const KEY_VOLUME = 'terranex_sound_volume';

export type SoundVolume = 'low' | 'mid' | 'high';

const VOLUME_VALUE: Record<SoundVolume, number> = { low: 0.25, mid: 0.55, high: 0.9 };

let ctx: AudioContext | null = null;

const getCtx = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
  return ctx;
};

export const isSoundEnabled = (): boolean => {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem(KEY_ENABLED) !== '0';
};

export const setSoundEnabled = (enabled: boolean): void => {
  window.localStorage.setItem(KEY_ENABLED, enabled ? '1' : '0');
};

export const getSoundVolume = (): SoundVolume => {
  const stored = window.localStorage.getItem(KEY_VOLUME) as SoundVolume | null;
  return stored === 'low' || stored === 'mid' || stored === 'high' ? stored : 'mid';
};

export const setSoundVolume = (volume: SoundVolume): void => {
  window.localStorage.setItem(KEY_VOLUME, volume);
};

interface ToneOptions {
  freq: number;
  duration: number;
  gain: number;
  type?: OscillatorType;
  delay?: number;
}

const tone = ({ freq, duration, gain, type = 'sine', delay = 0 }: ToneOptions): void => {
  const audio = getCtx();
  if (!audio) return;
  const start = audio.currentTime + delay;
  const osc = audio.createOscillator();
  const vol = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  vol.gain.setValueAtTime(0, start);
  vol.gain.linearRampToValueAtTime(gain, start + 0.01);
  vol.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(vol).connect(audio.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
};

const play = (builder: (level: number) => void): void => {
  if (!isSoundEnabled()) return;
  const level = VOLUME_VALUE[getSoundVolume()];
  try {
    builder(level);
  } catch {
    // أي فشل في الصوت مينفعش يعطل الاستخدام.
  }
};

/** تكة خفيفة عند أي ضغطة. */
export const playTick = (): void => play((level) => tone({ freq: 920, duration: 0.035, gain: 0.12 * level, type: 'triangle' }));

/** تأكيد بعد الحفظ. */
export const playConfirm = (): void =>
  play((level) => {
    tone({ freq: 660, duration: 0.09, gain: 0.2 * level });
    tone({ freq: 990, duration: 0.13, gain: 0.18 * level, delay: 0.09 });
  });

/** تنبيه لما العلف يقرب ينفد. */
export const playAlert = (): void =>
  play((level) => {
    tone({ freq: 540, duration: 0.12, gain: 0.22 * level, type: 'square' });
    tone({ freq: 400, duration: 0.16, gain: 0.22 * level, type: 'square', delay: 0.16 });
  });

/** يتنادى مرة واحدة بعد أول لمسة عشان المتصفح يسمح بالصوت. */
export const warmUpAudio = (): void => {
  getCtx();
};
