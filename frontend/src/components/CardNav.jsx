import { useId, useState } from 'react'
import './CardNav.css'

export default function CardNav({
  logo,
  logoAlt = 'Logo',
  items = [],
  className = '',
  baseColor = '#fff',
  menuColor,
  buttonBgColor,
  buttonTextColor,
  ctaLabel = '开始使用',
  onCtaClick
}) {
  const [expanded, setExpanded] = useState(false)
  const menuId = useId()

  return (
    <div className={`card-nav-container ${className}`}>
      <nav
        className={`card-nav ${expanded ? 'open' : ''}`}
        style={{ backgroundColor: baseColor }}
        onKeyDown={event => { if (event.key === 'Escape') setExpanded(false) }}
      >
        <div className="card-nav-top">
          <button
            type="button"
            className={`hamburger-menu ${expanded ? 'open' : ''}`}
            onClick={() => setExpanded(open => !open)}
            aria-label={expanded ? '关闭菜单' : '展开菜单'}
            aria-expanded={expanded}
            aria-controls={menuId}
            style={{ color: menuColor || '#000' }}
          >
            <span className="hamburger-line" />
            <span className="hamburger-line" />
          </button>

          <div className="logo-container">
            {logo ? <img src={logo} alt={logoAlt} className="logo" /> : <span className="logo-text">tiku</span>}
          </div>

          <button type="button" className="card-nav-cta-button" onClick={() => { setExpanded(false); onCtaClick() }}
            style={{ backgroundColor: buttonBgColor, color: buttonTextColor }}>
            {ctaLabel}
          </button>
        </div>

        <div id={menuId} className="card-nav-content" hidden={!expanded}>
          {expanded && items.slice(0, 3).map(item => (
            <div key={item.label} className="nav-card" style={{ backgroundColor: item.bgColor, color: item.textColor }}>
              <div className="nav-card-label">{item.label}</div>
              <div className="nav-card-links">
                {(item.links || []).map(link => (
                  <a key={link.label} className="nav-card-link" href={link.href} aria-label={link.ariaLabel}
                    onClick={() => setExpanded(false)}>
                    {link.label}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      </nav>
    </div>
  )
}
