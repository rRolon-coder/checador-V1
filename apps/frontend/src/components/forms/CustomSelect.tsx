import { createPortal } from 'react-dom';
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import './CustomSelect.css';

export type CustomSelectOption = { value: string; label: string; disabled?: boolean };

type CustomSelectProps = {
  value: string;
  options: CustomSelectOption[];
  onChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  autoFocus?: boolean;
  describedBy?: string;
  'aria-label'?: string;
  className?: string;
};

export function CustomSelect({ value, options, onChange, placeholder = 'Selecciona una opción', disabled = false, required = false, autoFocus = false, describedBy, className = '' , 'aria-label': ariaLabel }: CustomSelectProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);
  const listboxId = useId();
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const selectedIndex = options.findIndex(option => option.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const portalTarget = buttonRef.current?.closest('dialog') ?? document.body;

  const updatePosition = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const viewportPadding = 12;
    const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - viewportPadding);
    const spaceAbove = Math.max(0, rect.top - viewportPadding);
    const openAbove = spaceBelow < 160 && spaceAbove > spaceBelow;
    const maxHeight = openAbove ? spaceAbove : spaceBelow;
    setMenuStyle({
      left: rect.left,
      top: openAbove ? Math.max(viewportPadding, rect.top - maxHeight) : rect.bottom + 4,
      width: rect.width,
      maxHeight,
    });
  };
  const openMenu = () => {
    if (disabled) return;
    updatePosition();
    setHighlighted(selectedIndex >= 0 ? selectedIndex : options.findIndex(option => !option.disabled));
    setOpen(true);
  };
  const closeMenu = () => { setOpen(false); setHighlighted(-1); };
  const choose = (option: CustomSelectOption) => {
    if (option.disabled) return;
    onChange?.(option.value);
    closeMenu();
    buttonRef.current?.focus();
  };
  const move = (direction: 1 | -1) => {
    const available = options.map((option, index) => option.disabled ? -1 : index).filter(index => index >= 0);
    if (!available.length) return;
    const current = available.indexOf(highlighted);
    setHighlighted(available[(current + direction + available.length) % available.length] ?? available[0] ?? -1);
  };

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!buttonRef.current?.contains(target) && !menuRef.current?.contains(target)) closeMenu();
    };
    const reposition = () => updatePosition();
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) openMenu(); else move(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!open) openMenu(); else if (options[highlighted]) choose(options[highlighted]);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault(); closeMenu();
    } else if (event.key === 'Home' && open) {
      event.preventDefault(); setHighlighted(options.findIndex(option => !option.disabled));
    } else if (event.key === 'End' && open) {
      event.preventDefault(); setHighlighted(options.map((option, index) => option.disabled ? -1 : index).filter(index => index >= 0).pop() ?? -1);
    }
  };

  return <div className={`custom-select ${className}`}>
    <button ref={buttonRef} type="button" role="combobox" className="custom-select-trigger" disabled={disabled} autoFocus={autoFocus} value={value}
      aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listboxId : undefined} aria-activedescendant={open && highlighted >= 0 ? `${listboxId}-option-${highlighted}` : undefined} aria-label={ariaLabel} aria-describedby={describedBy} aria-required={required || undefined} aria-invalid={required && !value ? true : undefined} onClick={() => open ? closeMenu() : openMenu()} onKeyDown={onKeyDown} onChange={event => { const next = event.currentTarget.value; const option = options.find(item => item.value === next); if (option) choose(option); }}>
      <span className={selected ? '' : 'custom-select-placeholder'}>{selected?.label ?? placeholder}</span>
      <span className="custom-select-chevron" aria-hidden="true">⌄</span>
    </button>
    {open ? createPortal(<ul ref={menuRef} id={listboxId} className="custom-select-menu" role="listbox" aria-label={ariaLabel ?? placeholder} style={menuStyle}>
      {options.map((option, index) => <li key={option.value} id={`${listboxId}-option-${index}`} role="option" aria-selected={option.value === value} aria-disabled={option.disabled || undefined}
        className={`${option.value === value ? 'is-selected ' : ''}${index === highlighted ? 'is-highlighted' : ''}${option.disabled ? 'is-disabled' : ''}`}
        onMouseEnter={() => !option.disabled && setHighlighted(index)} onPointerDown={event => { if (event.pointerType === 'mouse') event.preventDefault(); }} onClick={() => choose(option)}>{option.label}</li>)}
    </ul>, portalTarget) : null}
    {required ? <span className="custom-select-required" aria-hidden="true">{value ? '' : '*'}</span> : null}
  </div>;
}
