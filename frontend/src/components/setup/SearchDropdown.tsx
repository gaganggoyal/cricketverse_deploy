'use client'
import { useEffect, useId, useRef, useState } from 'react'
import { Search } from 'lucide-react'

export function SearchDropdown<T>({
  items, getLabel, getSubLabel, getKey, onSelect, placeholder, label, renderIcon,
  isDisabled, disabledLabel = 'Already selected',
}: {
  items: T[]
  getLabel: (item: T) => string
  getSubLabel?: (item: T) => string
  getKey: (item: T) => string
  onSelect: (item: T) => void
  placeholder: string
  label: string
  renderIcon?: (item: T) => React.ReactNode
  isDisabled?: (item: T) => boolean
  disabledLabel?: string
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const id = useId()
  const boxRef = useRef<HTMLDivElement>(null)
  const needle = query.trim().toLowerCase()
  const filtered = items.filter(i => (getLabel(i) + ' ' + (getSubLabel?.(i) ?? '')).toLowerCase().includes(needle))

  useEffect(() => {
    if (open && active >= 0) boxRef.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  function select(item: T) {
    if (isDisabled?.(item)) return
    onSelect(item)
    setOpen(false)
    setQuery('')
    setActive(-1)
  }

  return <div className="setup-search" ref={boxRef} onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }}>
    <Search size={18} aria-hidden />
    <input role="combobox" aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined}
      aria-activedescendant={open && active >= 0 ? id + '-' + active : undefined}
      autoComplete="off" placeholder={placeholder} value={query}
      onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
      onChange={e => { setQuery(e.target.value); setActive(-1); setOpen(true) }}
      onKeyDown={e => {
        if (e.nativeEvent?.isComposing) return
        if (e.key === 'Escape') setOpen(false)
        if (e.key === 'Enter' && open) {
          // Phone keyboards often only offer Enter and no arrow keys.
          const item = filtered.length === 1 ? filtered[0] : filtered[active]
          if (item) {
            e.preventDefault()
            select(item)
          }
        }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        setOpen(true)
        const step = e.key === 'ArrowDown' ? 1 : -1
        let i = active < 0 && step < 0 ? filtered.length : active
        for (let n = 0; n < filtered.length; n++) {
          i = (i + step + filtered.length) % filtered.length
          if (!isDisabled?.(filtered[i])) { setActive(i); break }
        }
      }} />
    {open && <div className="setup-results" role="listbox" id={id} aria-label={label}>
      {!filtered.length && <p>No matches</p>}
      {filtered.map((item, index) => {
        const disabled = isDisabled?.(item) ?? false
        return <button key={getKey(item)} role="option" id={id + '-' + index} aria-selected={active === index}
          disabled={disabled} tabIndex={-1} onMouseDown={e => e.preventDefault()} onClick={() => select(item)}>
          {renderIcon?.(item)}
          <span>{getLabel(item)}{getSubLabel && <small>{getSubLabel(item)}</small>}</span>
          {disabled && <small>{disabledLabel}</small>}
        </button>
      })}
    </div>}
  </div>
}
