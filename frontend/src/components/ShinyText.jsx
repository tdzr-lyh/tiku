import './ShinyText.css'

export default function ShinyText({
  text,
  speed = 2,
  className = '',
  color = '#b8c5d4',
  shineColor = '#ffffff',
  spread = 120
}) {
  return (
    <span
      className={`shiny-text ${className}`}
      style={{ '--shine-base': color, '--shine-highlight': shineColor, '--shine-angle': `${spread}deg`, '--shine-speed': `${speed}s` }}
    >
      {text}
    </span>
  )
}
