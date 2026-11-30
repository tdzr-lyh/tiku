import './GlassSurface.css'

export default function GlassSurface({
  children,
  width = '100%',
  height = 'auto',
  borderRadius = 24,
  backgroundOpacity = 0.12,
  className = '',
  style,
  ...props
}) {
  return (
    <div
      className={`glass-surface ${className}`}
      style={{ width, height, borderRadius, '--glass-frost': backgroundOpacity, ...style }}
      {...props}
    >
      <div className="glass-surface__content">{children}</div>
    </div>
  )
}
