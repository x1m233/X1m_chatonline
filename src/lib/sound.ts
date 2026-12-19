let context: AudioContext | null = null;

export function playNotificationChime(): void {
  try {
    const AudioCtor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    if (!context) context = new AudioCtor();
    if (context.state === 'suspended') void context.resume();
    const now = context.currentTime;
    const master = context.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    master.connect(context.destination);
    [660, 880].forEach((frequency, index) => {
      const oscillator = context!.createOscillator();
      const gain = context!.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, now + index * 0.11);
      gain.gain.setValueAtTime(index === 0 ? 0.7 : 0.5, now + index * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42 + index * 0.11);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(now + index * 0.11);
      oscillator.stop(now + 0.55 + index * 0.11);
    });
  } catch {
    // Sound is a progressive enhancement; browsers may block audio without a gesture.
  }
}
