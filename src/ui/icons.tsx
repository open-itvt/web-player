import type { ReactNode } from 'react'

const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

function Svg({ size = 22, children, fill }: { size?: number; children: ReactNode; fill?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...(fill ? { fill: 'currentColor' } : base)}>
      {children}
    </svg>
  )
}

export const PlayIcon = () => <Svg fill><path d="M7 4.5v15l12-7.5z" /></Svg>
export const PauseIcon = () => <Svg fill><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></Svg>
export const Seek10Icon = ({ dir }: { dir: 'back' | 'fwd' }) => (
  <Svg size={26}>
    {dir === 'back' ? (
      <>
        <path d="M4 4v5h5" />
        <path d="M4.6 9A8 8 0 1112 20" />
      </>
    ) : (
      <>
        <path d="M20 4v5h-5" />
        <path d="M19.4 9A8 8 0 1012 20" />
      </>
    )}
    <text x="12" y="15.2" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="currentColor" stroke="none" fontFamily="Inter,sans-serif">10</text>
  </Svg>
)
export const VolumeIcon = ({ muted }: { muted: boolean }) => (
  <Svg>
    <path d="M4 9v6h4l5 4V5L8 9z" />
    {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 9a4 4 0 010 6" />}
  </Svg>
)
export const GearIcon = () => (
  <Svg>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </Svg>
)
export const PipIcon = () => <Svg><rect x="3" y="5" width="18" height="14" rx="2" /><rect x="12" y="11" width="7" height="5" rx="1" fill="currentColor" /></Svg>
export const CastIcon = () => <Svg><path d="M3 8V6a2 2 0 012-2h14a2 2 0 012 2v12a2 2 0 01-2 2h-5M3 12a8 8 0 018 8M3 16a4 4 0 014 4" /><circle cx="3.5" cy="20.5" r="1" fill="currentColor" /></Svg>
export const FullscreenIcon = ({ exit }: { exit?: boolean }) => (
  <Svg>{exit ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}</Svg>
)
export const ChevronLeft = () => <Svg size={18}><path d="M15 6l-6 6 6 6" /></Svg>
export const CloseIcon = () => <Svg size={18}><path d="M6 6l12 12M18 6L6 18" /></Svg>
export const ListIcon = () => <Svg size={18}><path d="M4 6h16M4 12h16M4 18h10" /></Svg>
export const CalendarIcon = () => <Svg size={18}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></Svg>
export const RefreshIcon = () => <Svg size={18}><path d="M20 11a8 8 0 00-14.9-3M4 5v4h4M4 13a8 8 0 0014.9 3M20 19v-4h-4" /></Svg>
