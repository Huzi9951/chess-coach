const PARTY_SOUND = 'https://www.myinstants.com/media/sounds/oh-no-no-no-funk.mp3'
let party: HTMLAudioElement | null = null

export function startParty(): void {
  if (!party) {
    party = new Audio(PARTY_SOUND)
    party.loop = true
  }
  void party.play().catch(() => undefined)
}

export function stopParty(): void {
  if (!party) return
  party.pause()
  party.currentTime = 0
}

let audio: AudioContext | null = null

function context(): AudioContext | null {
  const Ctx = window.AudioContext
  if (!Ctx) return null
  if (!audio) audio = new Ctx()
  if (audio.state === 'suspended') void audio.resume()
  return audio
}

export function playMove(capture: boolean): void {
  const ctx = context()
  if (!ctx) return
  const now = ctx.currentTime
  const notes = capture ? [196, 247] : [494, 659]
  for (const [index, freq] of notes.entries()) {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    const start = now + index * 0.04
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.07, start + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + 0.13)
  }
}
