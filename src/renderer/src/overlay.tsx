import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { OverlayState } from '../../shared/ipc'
import './index.css'

const BARS = 28

function Pill(): React.JSX.Element {
  const [state, setState] = useState<OverlayState>('idle')
  const [detail, setDetail] = useState<string>('')
  const levelsRef = useRef<number[]>(new Array(BARS).fill(0.06))
  const [, force] = useState(0)
  const rafRef = useRef<number>()

  useEffect(() => {
    const offState = window.murmur.onOverlayState((s, d) => {
      setState(s)
      setDetail(d ?? '')
    })
    const offAmp = window.murmur.onAmplitude((level) => {
      const arr = levelsRef.current
      arr.push(Math.min(1, Math.max(0.04, level)))
      if (arr.length > BARS) arr.shift()
    })
    return () => {
      offState()
      offAmp()
    }
  }, [])

  // Smooth decay + repaint loop so the waveform keeps moving between amplitude
  // events instead of freezing.
  useEffect(() => {
    const tick = (): void => {
      const arr = levelsRef.current
      for (let i = 0; i < arr.length; i++) arr[i] *= 0.92
      force((n) => (n + 1) % 1000)
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [])

  const isListening = state === 'listening'
  const isProcessing = state === 'processing'
  const isError = state === 'error'
  const isInserted = state === 'inserted'

  const accent = isError
    ? '#f87171'
    : isInserted
      ? '#4ade80'
      : isProcessing
        ? '#fbbf24'
        : '#38bdf8'

  const label = isError
    ? detail || 'Error'
    : isInserted
      ? 'Inserted'
      : isProcessing
        ? detail === 'command'
          ? 'Editing…'
          : 'Polishing…'
      : detail === 'hands-free'
        ? 'Listening (hands-free)'
        : detail === 'command'
          ? 'Listening for command'
          : 'Listening'

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        margin: '18px auto',
        width: 300,
        padding: '12px 18px',
        borderRadius: 999,
        background: 'rgba(12,16,24,0.92)',
        border: `1px solid ${accent}55`,
        boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
        backdropFilter: 'blur(12px)'
      }}
    >
      <div
        style={{
          width: 10,
          height: 10,
          borderRadius: 999,
          background: accent,
          boxShadow: `0 0 10px ${accent}`,
          animation: isProcessing ? 'pulse 1s infinite' : undefined
        }}
      />
      <div style={{ flex: 1, height: 34, display: 'flex', alignItems: 'center', gap: 2 }}>
        {levelsRef.current.map((v, i) => (
          <div
            key={i}
            style={{
              flex: 1,
              height: `${Math.max(8, v * 100)}%`,
              minHeight: 3,
              borderRadius: 2,
              background: accent,
              opacity: isListening ? 0.55 + v * 0.45 : 0.35,
              transition: 'height 60ms linear'
            }}
          />
        ))}
      </div>
      <div style={{ color: '#e5e9f0', fontSize: 12, whiteSpace: 'nowrap', minWidth: 78 }}>
        {label}
      </div>
      <style>{`@keyframes pulse{0%,100%{opacity:1}50%{opacity:0.4}}`}</style>
    </div>
  )
}

createRoot(document.getElementById('overlay-root')!).render(<Pill />)
