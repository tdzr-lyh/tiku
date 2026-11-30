import { useEffect, useId, useMemo, useRef, useState } from 'react'
import GlassSurface from './GlassSurface'
import Magnet from './Magnet'

export default function GlassSelect({
  label,
  value,
  options = [],
  placeholder = '请选择',
  onChange,
  disabled = false,
  className = ''
}) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const menuId = useId().replace(/:/g, '-')

  const selectedItem = useMemo(() => options.find(option => `${option.value}` === `${value}`), [options, value])

  useEffect(() => {
    const handlePointerDown = event => {
      if (!rootRef.current?.contains(event.target)) {
        setOpen(false)
      }
    }

    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  return (
    <div ref={rootRef} className={`glass-select ${open ? 'glass-select--open' : ''} ${className}`.trim()}>
      {label ? <div className="field-label glass-select__label">{label}</div> : null}

      <Magnet padding={50} magnetStrength={18} disabled={disabled}>
        <button
          type="button"
          className={`glass-select__trigger ${open ? 'glass-select__trigger--open' : ''}`}
          onClick={() => !disabled && setOpen(prev => !prev)}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={menuId}
        >
          <span className="glass-select__trigger-text">{selectedItem?.label || placeholder}</span>
          <span className="glass-select__chevron" aria-hidden="true">
            <svg viewBox="0 0 20 20" width="18" height="18">
              <path
                d="M5 7.5L10 12.5L15 7.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </button>
      </Magnet>

      {open ? (
        <GlassSurface
          id={menuId}
          width="100%"
          height="auto"
          borderRadius={26}
          backgroundOpacity={0.2}
          saturation={1.24}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 'calc(100% + 0.7rem)',
            zIndex: 40
          }}
          className="glass-select__menu-surface"
        >
          <div className="glass-select__menu" role="listbox" aria-label={label || '选择项'}>
            {options.map(option => {
              const isActive = `${option.value}` === `${value}`
              return (
                <button
                  key={option.value}
                  type="button"
                  className={`glass-select__option ${isActive ? 'glass-select__option--active' : ''}`}
                  onClick={() => {
                    onChange?.(option.value)
                    setOpen(false)
                  }}
                  role="option"
                  aria-selected={isActive}
                >
                  <span className="glass-select__option-label">{option.label}</span>
                  {option.meta ? <span className="glass-select__option-meta">{option.meta}</span> : null}
                </button>
              )
            })}
          </div>
        </GlassSurface>
      ) : null}
    </div>
  )
}
