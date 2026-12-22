// Small synthesised sounds, so there are no audio files to ship or license.
import { create } from 'zustand'
import { useGame } from './game'

let ctx: AudioContext | null = null

// Browsers only let a page make sound once someone has clicked or typed in it, and a sound started from a
// network message (a chat line arriving) does not count. So the audio is woken on the first click or key
// press, ready for whatever arrives later.
function wake() {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'running') {
      removeEventListener('pointerdown', wake)
      removeEventListener('keydown', wake)
    } else void ctx.resume()
  } catch {
    // No sound in this browser.
  }
}
addEventListener('pointerdown', wake)
addEventListener('keydown', wake)

function tone(freq: number, at: number, length: number, volume = 0.1) {
  try {
    ctx ??= new AudioContext()
    void ctx.resume()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const t = ctx.currentTime + at
    osc.type = 'sine'
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + length + 0.05)
  } catch {
    // Sound is a nicety; silence is fine if the browser refuses.
  }
}

// A rising three-note bell for the end of a focus session, falling for the end of a break.
export function bell(rising: boolean) {
  const notes = rising ? [523, 659, 784] : [784, 659, 523]
  notes.forEach((f, i) => tone(f, i * 0.22, 1.1))
}

// Three knuckle raps on a door.
export function knockSound() {
  ;[0, 0.16, 0.32].forEach((at) => tone(170, at, 0.12, 0.22))
}

let ringTimer: ReturnType<typeof setInterval> | undefined
const ringOnce = () => {
  tone(880, 0, 0.35, 0.09)
  tone(1109, 0.18, 0.5, 0.09)
}
export const ringtone = {
  start() {
    ringtone.stop()
    ringOnce()
    ringTimer = setInterval(ringOnce, 1800)
  },
  stop() {
    clearInterval(ringTimer)
    ringTimer = undefined
  },
}

// While you are focusing or in a meeting, chat chimes keep quiet: the unread counts and the little
// notices still say what came in. The timer's bell, your own alarms, calls and knocks still sound.
const QUIET_STATUSES = ['Focusing', 'In a meeting']
const focusing = () => QUIET_STATUSES.includes(useGame.getState().status)

// Sounds for the room's chatter and reactions, which you can turn off from the chat. Kept in this browser.
const CHAT_SOUND_KEY = 'guildhouse.chatSound'
export const useChatSound = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({
  on: (() => {
    try {
      return localStorage.getItem(CHAT_SOUND_KEY) !== '0'
    } catch {
      return true
    }
  })(),
  set: (on) => {
    try {
      localStorage.setItem(CHAT_SOUND_KEY, on ? '1' : '0')
    } catch {
      // It will simply not be remembered.
    }
    set({ on })
  },
}))

// One sound now and then, not one per message, so a lively room does not turn into a din.
const lastAt: Record<string, number> = {}
function spaced(kind: string, gapMs: number) {
  const now = Date.now()
  if (now - (lastAt[kind] ?? 0) < gapMs) return false
  lastAt[kind] = now
  return true
}

// A single soft note, quieter than the ping: something was said in the room. At most once every five
// seconds, and not while you are typing in the chat yourself.
export function roomChime() {
  if (focusing() || !useChatSound.getState().on) return
  // Typing here right now: the caret stays in the chat box after you switch to another window, so it
  // only counts while this window has the focus.
  if (document.hasFocus() && document.activeElement instanceof HTMLElement && document.activeElement.closest('.chat')) return
  if (!spaced('room', 5000)) return
  tone(784, 0, 0.3, 0.045)
}

// Reactions sound like a little voice, a sprite's: very high, airy and flute-like, in the manner of a
// cozy game. No words, just the shape of them: a soft source is shaped by three filters into vowels (the
// way a mouth does), the pitch rises and falls like speech, and a quick flutter keeps it alive.
// Each vowel's three resonances, in Hz, for an adult; the child voice scales them up.
const VOWELS = {
  a: [800, 1200, 2600],
  e: [580, 1800, 2550],
  i: [300, 2300, 3000],
  w: [300, 700, 2200],
  u: [340, 750, 2300],
  // Not vowels, but the mouth shapes that open "let's" and "go".
  l: [360, 1000, 2500],
  g: [300, 1700, 2400],
  // The breathy opening of "he", just short of a full "e".
  h: [560, 1850, 2600],
}
type Vowel = keyof typeof VOWELS
const VOICE = {
  // Its own pitch in Hz, its vowels scaled up from an adult's, and how much quicker than speech it talks.
  pitch: 720,
  formants: 1.45,
  speed: 1.35,
  // A triangle wave: soft and flute-like, where a sawtooth buzzes. Quieter, so it is turned up to match.
  wave: 'triangle' as OscillatorType,
  loudness: 1.8,
  smooth: 6000,
  // The flutter: 1.5% of the pitch, nine times a second.
  vibrato: 0.015,
  vibratoRate: 9,
}

interface Syllable {
  at: number
  length: number
  // The pitch over the syllable, as multiples of the voice's own pitch, evenly spaced in time.
  pitch: number[]
  from: Vowel
  to: Vowel
  volume?: number
  // A short breath before it, for an "h".
  breath?: number
  // How much of the syllable holds its first vowel before sliding into the second.
  hold?: number
  // A vowel to open into and stay on before closing into `to`, for a drawn-out word ("ya-a-ay").
  through?: Vowel
  // How long the voice stays full before fading, as a share of the syllable.
  sustain?: number
  // A stronger or slower flutter than the voice's own, for a wobbly sound.
  vibrato?: number
  vibratoRate?: number
}

function syllable({ at, length, pitch, from, to, volume = 0.09, breath = 0, hold = 0, through, sustain = 0.55, vibrato = VOICE.vibrato, vibratoRate = VOICE.vibratoRate }: Syllable) {
  try {
    ctx ??= new AudioContext()
    void ctx.resume()
    const t = ctx.currentTime + at / VOICE.speed
    const len = length / VOICE.speed
    const source = ctx.createOscillator()
    source.type = VOICE.wave
    pitch.forEach((m, i) => (i ? source.frequency.linearRampToValueAtTime(m * VOICE.pitch, t + (len * i) / (pitch.length - 1)) : source.frequency.setValueAtTime(m * VOICE.pitch, t)))
    const flutter = ctx.createOscillator()
    const depth = ctx.createGain()
    flutter.frequency.value = vibratoRate
    depth.gain.value = VOICE.pitch * vibrato
    flutter.connect(depth).connect(source.frequency)
    flutter.start(t)
    flutter.stop(t + len + 0.05)
    // Rounds off the top so it reads as a voice.
    const smooth = ctx.createBiquadFilter()
    smooth.type = 'lowpass'
    smooth.frequency.value = VOICE.smooth
    smooth.Q.value = 0.5
    source.connect(smooth)
    const envelope = ctx.createGain()
    const loud = volume * VOICE.loudness
    envelope.gain.setValueAtTime(0, t)
    envelope.gain.linearRampToValueAtTime(loud, t + 0.02)
    envelope.gain.setValueAtTime(loud, t + len * sustain)
    envelope.gain.exponentialRampToValueAtTime(0.0001, t + len)
    VOWELS[from].forEach((_, k) => {
      const band = ctx!.createBiquadFilter()
      band.type = 'bandpass'
      band.Q.value = k ? 11 : 5
      band.frequency.setValueAtTime(VOWELS[from][k] * VOICE.formants, t)
      if (through) {
        band.frequency.linearRampToValueAtTime(VOWELS[through][k] * VOICE.formants, t + len * 0.18)
        band.frequency.setValueAtTime(VOWELS[through][k] * VOICE.formants, t + len * 0.75)
        band.frequency.linearRampToValueAtTime(VOWELS[to][k] * VOICE.formants, t + len * 0.95)
      } else {
        if (hold) band.frequency.setValueAtTime(VOWELS[from][k] * VOICE.formants, t + len * hold)
        band.frequency.linearRampToValueAtTime(VOWELS[to][k] * VOICE.formants, t + len * (hold ? 0.85 : 0.8))
      }
      const level = ctx!.createGain()
      level.gain.value = [1, 0.6, 0.22][k]
      smooth.connect(band).connect(level).connect(envelope)
    })
    envelope.connect(ctx.destination)
    source.start(t)
    source.stop(t + len + 0.05)
    if (breath) {
      const noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.06), ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length)
      const puff = ctx.createBufferSource()
      puff.buffer = noise
      const shape = ctx.createBiquadFilter()
      shape.type = 'bandpass'
      shape.frequency.value = 1900 * VOICE.formants
      shape.Q.value = 0.8
      const level = ctx.createGain()
      level.gain.value = volume * breath
      puff.connect(shape).connect(level).connect(ctx.destination)
      puff.start(Math.max(ctx.currentTime, t - 0.04))
    }
  } catch {
    // Sound is a nicety.
  }
}

const REACTIONS: Record<string, () => void> = {
  // "Hi!": short and punchy, starting high and dropping.
  wave: () => syllable({ at: 0, length: 0.2, pitch: [1.65, 1.45, 1.3], from: 'a', to: 'i', hold: 0.2, sustain: 0.7, volume: 0.1 }),
  // "Hehehe~": a shy little giggle, each "he" a step higher, the last one longer and a bit wobbly.
  heart: () => {
    syllable({ at: 0, length: 0.1, pitch: [1.4, 1.35], from: 'h', to: 'e', volume: 0.065 })
    syllable({ at: 0.13, length: 0.1, pitch: [1.48, 1.42], from: 'h', to: 'e', volume: 0.07 })
    syllable({ at: 0.26, length: 0.2, pitch: [1.58, 1.48, 1.52], from: 'h', to: 'e', volume: 0.08, vibrato: 0.04, vibratoRate: 8 })
  },
  // "Haha!": two beats, the second a little higher, longer and stronger, like an exclamation.
  laugh: () => {
    syllable({ at: 0, length: 0.12, pitch: [1.22, 1.16], from: 'a', to: 'a', volume: 0.075 })
    syllable({ at: 0.15, length: 0.2, pitch: [1.42, 1.5, 1.28], from: 'a', to: 'a', volume: 0.1 })
  },
  // "Yaay!": one drawn-out syllable that arcs up to a peak and comes back down.
  cheer: () => syllable({ at: 0, length: 0.48, pitch: [1, 1.4, 1.65, 1.5, 1.25], from: 'i', through: 'a', to: 'i', sustain: 0.8 }),
}
export function reactionSound(kind: string) {
  if (focusing() || !useChatSound.getState().on) return
  const play = REACTIONS[kind]
  if (play && spaced('reaction', 1200)) play()
}

// A soft two-note chime: someone messaged you or used your name.
export function ping() {
  if (focusing()) return
  tone(988, 0, 0.18, 0.08)
  tone(1319, 0.09, 0.3, 0.08)
}

// The pat of a sticky note pressed onto the board.
export function pat() {
  tone(190, 0, 0.07, 0.2)
  tone(120, 0.03, 0.09, 0.16)
}

// An alarm clock: two bright notes, over and over, until it is silenced.
let alarmTimer: ReturnType<typeof setInterval> | undefined
const alarmOnce = () => [0, 0.16, 0.5, 0.66].forEach((at, i) => tone(i % 2 ? 1568 : 1319, at, 0.14, 0.12))
export const alarmBell = {
  start() {
    alarmBell.stop()
    alarmOnce()
    alarmTimer = setInterval(alarmOnce, 1400)
  },
  stop() {
    clearInterval(alarmTimer)
    alarmTimer = undefined
  },
}
