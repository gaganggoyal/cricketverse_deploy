import Link from 'next/link'

export function Brand() {
  return <Link className="qc-brand" href="/" aria-label="QuickCric home">
    <svg width="48" height="36" viewBox="0 0 54 38" fill="currentColor" aria-hidden>
      <path d="M26 6H9l11 4h1zm-7 8H0l17 5zm-1 9H6l14 5z"/>
      <circle cx="35" cy="19" r="17"/>
      <path d="M23 6q4 19 24 26M27 4q4 18 23 24" stroke="#0a1120" strokeWidth="2" fill="none"/>
    </svg><span>Quick<b>Cric</b></span>
  </Link>
}
