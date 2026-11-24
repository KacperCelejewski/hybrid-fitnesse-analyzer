export function LogoMark({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="logo-mark">
      <rect width="32" height="32" rx="8" fill="var(--ink)" />
      <rect x="6" y="14" width="20" height="4" rx="2" fill="var(--paper)" opacity="0.35" />
      <rect x="17" y="8.5" width="3.4" height="15" rx="1.7" fill="var(--accent)" />
    </svg>
  )
}

export default function Logo() {
  return (
    <span className="logo">
      <LogoMark />
      <span className="logo-word">LoadPace</span>
    </span>
  )
}
