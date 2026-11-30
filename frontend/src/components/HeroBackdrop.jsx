import './HeroBackdrop.css'

export default function HeroBackdrop({ className = '' }) {
  return <div className={`hero-backdrop ${className}`} aria-hidden="true" />
}
