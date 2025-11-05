"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Pad = 0 | 1 | 2 | 3;

const PAD_CONFIG: { id: Pad; label: string; color: string; active: string; frequency: number }[] = [
  { id: 0, label: "G", color: "bg-green-500", active: "bg-green-400", frequency: 329.63 },
  { id: 1, label: "R", color: "bg-red-500", active: "bg-red-400", frequency: 261.63 },
  { id: 2, label: "Y", color: "bg-yellow-400", active: "bg-yellow-300", frequency: 220.0 },
  { id: 3, label: "B", color: "bg-blue-500", active: "bg-blue-400", frequency: 164.81 },
];

export default function Home() {
  const [sequence, setSequence] = useState<Pad[]>([]);
  const [userIndex, setUserIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [activePad, setActivePad] = useState<Pad | null>(null);
  const [message, setMessage] = useState<string>("Tap Start to play");
  const [score, setScore] = useState<number>(0);
  const [highScore, setHighScore] = useState<number>(0);
  const [strictMode, setStrictMode] = useState<boolean>(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const oscillatorRef = useRef<OscillatorNode | null>(null);

  useEffect(() => {
    const saved = Number(localStorage.getItem("simon_high_score") || 0);
    if (!Number.isNaN(saved)) setHighScore(saved);
  }, []);

  const ensureAudio = useCallback(() => {
    if (!audioCtxRef.current) {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const gain = ctx.createGain();
      gain.gain.value = 0.0001; // start silent
      gain.connect(ctx.destination);
      audioCtxRef.current = ctx;
      gainRef.current = gain;
    }
  }, []);

  const startTone = useCallback((frequency: number) => {
    ensureAudio();
    const ctx = audioCtxRef.current!;
    const gain = gainRef.current!;
    const oscillator = ctx.createOscillator();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    oscillator.connect(gain);
    oscillator.start();
    // quick fade-in
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0.08, now, 0.01);
    oscillatorRef.current = oscillator;
  }, [ensureAudio]);

  const stopTone = useCallback(() => {
    const ctx = audioCtxRef.current;
    const gain = gainRef.current;
    const osc = oscillatorRef.current;
    if (ctx && gain) {
      const now = ctx.currentTime;
      gain.gain.setTargetAtTime(0.0001, now, 0.02);
    }
    if (osc) {
      try {
        osc.stop();
      } catch {}
      oscillatorRef.current = null;
    }
  }, []);

  const sleep = useCallback((ms: number) => new Promise((res) => setTimeout(res, ms)), []);

  const getRandomPad = useCallback((): Pad => {
    return Math.floor(Math.random() * 4) as Pad;
  }, []);

  const resetGame = useCallback(() => {
    setSequence([]);
    setUserIndex(0);
    setScore(0);
    setMessage("Tap Start to play");
  }, []);

  const playPad = useCallback(
    async (pad: Pad, duration = 550) => {
      setActivePad(pad);
      const { frequency } = PAD_CONFIG[pad];
      startTone(frequency);
      await sleep(duration);
      stopTone();
      setActivePad(null);
      await sleep(120);
    },
    [sleep, startTone, stopTone]
  );

  const playError = useCallback(async () => {
    setMessage("Wrong! " + (strictMode ? "Restarting" : "Try again"));
    ensureAudio();
    const ctx = audioCtxRef.current!;
    const gain = gainRef.current!;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = 110;
    osc.connect(gain);
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0.12, now, 0.01);
    osc.start();
    await sleep(500);
    gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.03);
    osc.stop(ctx.currentTime + 0.05);
    await sleep(350);
  }, [ensureAudio, sleep, strictMode]);

  const playSequence = useCallback(
    async (seq: Pad[]) => {
      setIsPlaying(true);
      setMessage("Listen...");
      // Speed up slightly as sequence grows
      const base = 600;
      const decay = Math.max(240, base - seq.length * 18);
      for (const pad of seq) {
        await playPad(pad, decay);
      }
      setIsPlaying(false);
      setMessage("Your turn");
    },
    [playPad]
  );

  const handleStart = useCallback(async () => {
    resetGame();
    await sleep(200);
    const first = getRandomPad();
    const newSeq = [first];
    setSequence(newSeq);
    await playSequence(newSeq);
  }, [getRandomPad, playSequence, resetGame, sleep]);

  const handleUserPad = useCallback(
    async (pad: Pad) => {
      if (isPlaying || sequence.length === 0) return;
      // play immediate feedback
      await playPad(pad, 300);

      const expected = sequence[userIndex];
      if (pad !== expected) {
        await playError();
        if (strictMode) {
          await handleStart();
        } else {
          setUserIndex(0);
          await playSequence(sequence);
        }
        return;
      }

      const nextIndex = userIndex + 1;
      if (nextIndex === sequence.length) {
        const nextScore = sequence.length;
        setScore(nextScore);
        if (nextScore > highScore) {
          setHighScore(nextScore);
          localStorage.setItem("simon_high_score", String(nextScore));
        }
        // completed round
        setMessage("Nice! Listen...");
        const nextPad = getRandomPad();
        const newSeq = [...sequence, nextPad];
        setSequence(newSeq);
        setUserIndex(0);
        await sleep(500);
        await playSequence(newSeq);
      } else {
        setUserIndex(nextIndex);
      }
    },
    [getRandomPad, highScore, isPlaying, playError, playPad, playSequence, sequence, sleep, strictMode, userIndex, handleStart]
  );

  const pads = useMemo(() => PAD_CONFIG, []);

  return (
    <div className="min-h-screen w-full bg-neutral-900 text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h1 className="text-2xl font-semibold">Simon</h1>
            <p className="text-sm text-neutral-300">{message}</p>
          </div>
          <div className="text-right">
            <div className="text-xs uppercase text-neutral-400">Score</div>
            <div className="text-xl font-bold">{score}</div>
            <div className="text-[11px] text-neutral-400">Best {highScore}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 aspect-square select-none">
          {pads.map((p) => {
            const isActive = activePad === p.id;
            const base = p.color;
            const active = p.active;
            return (
              <button
                key={p.id}
                aria-label={`pad-${p.label}`}
                onClick={() => handleUserPad(p.id)}
                className={[
                  "rounded-2xl shadow-lg transition-all duration-100 focus:outline-none",
                  "border-4 border-black/40",
                  isActive ? `${active} scale-[0.98]` : `${base}`,
                ].join(" ")}
              />
            );
          })}
        </div>

        <div className="mt-6 flex items-center justify-between gap-3">
          <button
            onClick={handleStart}
            className="flex-1 rounded-full bg-white text-black py-3 font-medium hover:bg-neutral-200 active:bg-neutral-300 transition-colors"
          >
            {sequence.length === 0 ? "Start" : "Restart"}
          </button>
          <button
            onClick={() => setStrictMode((s) => !s)}
            className={`px-4 py-3 rounded-full border text-sm font-medium transition-colors ${
              strictMode
                ? "bg-red-500 border-red-400 text-white"
                : "border-white/30 text-white hover:bg-white/10"
            }`}
          >
            {strictMode ? "Strict: ON" : "Strict: OFF"}
          </button>
        </div>

        <p className="mt-3 text-center text-xs text-neutral-400">
          Mobile-friendly: tap the colored pads to repeat the sequence.
        </p>
      </div>
    </div>
  );
}
