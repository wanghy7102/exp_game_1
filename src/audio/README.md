# Audio

Create one AudioManager per scene with a looping music track. Original synth audio plays through a lazy, self-healing Web Audio `AudioContext` (`WebAudioBank.ts`) with WAV `HTMLAudioElement` fallback (`SynthCues.ts`). Call `activate` from a user gesture, play polyphonic one-shot cues per trigger, synchronize mute with preferences and pause with scene state, and dispose on shutdown. Check rejected play promises, `AbortError` pause races, repeated restarts, and overlapping effects in a real browser.
