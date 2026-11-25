import React, { useEffect, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { Calendar, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';

const ControlWrap = styled.div`
  position: relative;
`;

const Trigger = styled.button`
  width: 100%;
  height: ${(props) => (props.$compact ? '36px' : '42px')};
  padding: 0 12px;
  display: flex;
  align-items: center;
  gap: 10px;
  color: ${(props) => (props.$placeholder ? 'var(--text-tertiary)' : 'var(--text-primary)')};
  text-align: left;
  background: var(--bg-subtle);
  border: 1px solid var(--border-default);
  border-radius: ${(props) => (props.$compact ? '9px' : '10px')};
  cursor: pointer;
  font: inherit;
  font-size: ${(props) => (props.$compact ? '12px' : '13px')};
  font-weight: 550;
  transition:
    border-color 0.18s ease,
    box-shadow 0.18s ease;

  &:hover,
  &:focus-visible {
    outline: none;
    border-color: var(--accent-primary);
    box-shadow: 0 0 0 3px var(--accent-soft);
  }

  .value {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .chevron {
    flex: 0 0 auto;
    color: var(--text-tertiary);
    transform: rotate(${(props) => (props.$open ? '180deg' : '0')});
    transition: transform 0.18s ease;
  }
`;

const SwitchWrap = styled.label`
  position: relative;
  width: 42px;
  height: 24px;
  flex: 0 0 42px;
  display: block;
  cursor: pointer;

  input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }

  .track {
    position: absolute;
    inset: 0;
    display: block;
  background: ${(props) =>
    props.$checked ? 'var(--accent-primary)' : 'var(--border-default)'};
  border-radius: 999px;
  transition:
    background 0.18s ease,
    box-shadow 0.18s ease;
  }

  .track::after {
    position: absolute;
    top: 3px;
    left: ${(props) => (props.$checked ? '21px' : '3px')};
    width: 18px;
    height: 18px;
    content: '';
    background: #fff;
    border-radius: 50%;
    box-shadow: 0 1px 4px rgba(15, 23, 42, 0.22);
    transition: left 0.18s ease;
  }

  input:focus-visible + .track {
    outline: none;
    box-shadow: 0 0 0 3px var(--accent-soft);
  }

  input:disabled + .track {
    cursor: not-allowed;
    opacity: 0.55;
  }
`;

const Popover = styled.div`
  position: absolute;
  top: ${(props) => (props.$openUp ? 'auto' : 'calc(100% + 7px)')};
  bottom: ${(props) => (props.$openUp ? 'calc(100% + 7px)' : 'auto')};
  left: 0;
  z-index: 220;
  width: 100%;
  max-height: ${(props) => `${props.$maxHeight || 260}px`};
  padding: 6px;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-gutter: stable;
  background: var(--bg-panel);
  border: 1px solid var(--border-default);
  border-radius: 13px;
  box-shadow: 0 18px 46px rgba(15, 23, 42, 0.18);
  touch-action: pan-y;

  &::-webkit-scrollbar {
    width: 7px;
  }

  &::-webkit-scrollbar-thumb {
    background: var(--border-default);
    border: 2px solid var(--bg-panel);
    border-radius: 999px;
  }
`;

const Option = styled.button`
  width: 100%;
  min-height: 37px;
  flex: 0 0 auto;
  padding: 8px 10px;
  display: flex;
  align-items: center;
  gap: 9px;
  color: ${(props) => (props.$selected ? 'var(--accent-primary)' : 'var(--text-primary)')};
  text-align: left;
  background: ${(props) => (props.$selected ? 'var(--accent-soft)' : 'transparent')};
  border: 0;
  border-radius: 8px;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  font-weight: ${(props) => (props.$selected ? '650' : '500')};

  &:hover {
    background: var(--bg-hover);
  }

  .check {
    width: 15px;
    flex: 0 0 15px;
    color: var(--accent-primary);
  }
`;

const CalendarTrigger = styled(Trigger)`
  justify-content: space-between;
`;

const CalendarPopover = styled(Popover)`
  width: 304px;
  max-width: calc(100vw - 48px);
  padding: 12px;
`;

const CalendarHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;

  strong {
    font-size: 13px;
  }
`;

const CalendarNav = styled.div`
  display: flex;
  gap: 4px;

  button {
    width: 28px;
    height: 28px;
    display: grid;
    place-items: center;
    color: var(--text-secondary);
    background: transparent;
    border: 0;
    border-radius: 7px;
    cursor: pointer;
  }

  button:hover {
    color: var(--text-primary);
    background: var(--bg-hover);
  }
`;

const WeekRow = styled.div`
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
  margin-bottom: 4px;

  span {
    padding: 4px 0;
    color: var(--text-tertiary);
    font-size: 10px;
    text-align: center;
  }
`;

const DaysGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
`;

const DayButton = styled.button`
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  color: ${(props) =>
    props.$selected
      ? '#fff'
      : props.$outside
      ? 'var(--text-tertiary)'
      : 'var(--text-primary)'};
  background: ${(props) => (props.$selected ? 'var(--accent-primary)' : 'transparent')};
  border: ${(props) =>
    props.$today && !props.$selected
      ? '1px solid var(--accent-primary)'
      : '1px solid transparent'};
  border-radius: 9px;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  font-weight: ${(props) => (props.$selected ? '700' : '500')};

  &:hover {
    background: ${(props) =>
      props.$selected ? 'var(--accent-primary)' : 'var(--bg-hover)'};
  }
`;

const CalendarFooter = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 9px;
  padding-top: 9px;
  border-top: 1px solid var(--border-default);

  button {
    padding: 4px 6px;
    color: var(--accent-primary);
    background: transparent;
    border: 0;
    border-radius: 6px;
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 650;
  }
`;

const useOutsideClose = (open: boolean, onClose: () => void) => {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const handlePointer = (event) => {
      if (!ref.current?.contains(event.target)) onClose();
    };
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, onClose]);
  return ref;
};

type SwitchControlProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
};

export const SwitchControl = ({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}: SwitchControlProps) => (
  <SwitchWrap $checked={checked}>
    <input
      type="checkbox"
      role="switch"
      aria-checked={Boolean(checked)}
      aria-label={ariaLabel}
      checked={Boolean(checked)}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
    <span className="track" aria-hidden="true" />
  </SwitchWrap>
);

export const calculatePopoverPlacement = (
  element: HTMLElement | null,
  optionCount: number,
) => {
  if (!element || typeof window === 'undefined') {
    return { openUp: false, maxHeight: 260 };
  }
  const desiredHeight = Math.min(260, optionCount * 37 + 12);
  const rect = element.getBoundingClientRect();
  const spaceBelow = Math.max(0, window.innerHeight - rect.bottom - 12);
  const spaceAbove = Math.max(0, rect.top - 12);
  const openUp = spaceBelow < desiredHeight && spaceAbove > spaceBelow;
  const availableSpace = openUp ? spaceAbove : spaceBelow;
  return {
    openUp,
    maxHeight: Math.max(80, Math.min(260, desiredHeight, availableSpace)),
  };
};

type SelectOption = {
  value: string | number;
  label: string;
};

type SelectMenuProps = {
  name?: string;
  value: string | number;
  onChange: (value: any) => void;
  options: SelectOption[];
  placeholder?: string;
  compact?: boolean;
  title?: string;
  ariaLabel?: string;
};

export const SelectMenu = ({
  name,
  value,
  onChange,
  options,
  placeholder = '请选择',
  compact = false,
  title,
  ariaLabel,
}: SelectMenuProps) => {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState({
    openUp: false,
    maxHeight: 260,
  });
  const ref = useOutsideClose(open, () => setOpen(false));
  const selected = options.find((option) => String(option.value) === String(value));

  useEffect(() => {
    if (!open) return undefined;
    const updatePlacement = () => {
      setPlacement(calculatePopoverPlacement(ref.current, options.length));
    };
    updatePlacement();
    window.addEventListener('resize', updatePlacement);
    window.addEventListener('scroll', updatePlacement, true);
    return () => {
      window.removeEventListener('resize', updatePlacement);
      window.removeEventListener('scroll', updatePlacement, true);
    };
  }, [open, options.length, ref]);

  return (
    <ControlWrap ref={ref} title={title}>
      {name && <input type="hidden" name={name} value={value ?? ''} />}
      <Trigger
        type="button"
        $open={open}
        $placeholder={!selected}
        $compact={compact}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => {
          if (!open) {
            setPlacement(calculatePopoverPlacement(ref.current, options.length));
          }
          setOpen((current) => !current);
        }}
      >
        <span className="value">{selected?.label || placeholder}</span>
        <ChevronDown size={14} className="chevron" />
      </Trigger>
      {open && (
        <Popover
          role="listbox"
          $openUp={placement.openUp}
          $maxHeight={placement.maxHeight}
        >
          {options.map((option) => {
            const isSelected = String(option.value) === String(value);
            return (
              <Option
                key={option.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                $selected={isSelected}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
              >
                <span className="check">{isSelected && <Check size={14} />}</span>
                {option.label}
              </Option>
            );
          })}
        </Popover>
      )}
    </ControlWrap>
  );
};

const toDateValue = (date: Date) => {
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
};

const parseDate = (value?: string | null) => {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day);
};

type DateFieldProps = {
  name?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
};

export const DateField = ({
  name,
  value,
  onChange,
  placeholder = '选择日期',
}: DateFieldProps) => {
  const selectedDate = parseDate(value);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(
    selectedDate || new Date()
  );
  const ref = useOutsideClose(open, () => setOpen(false));
  const today = toDateValue(new Date());

  useEffect(() => {
    if (selectedDate) setCursor(selectedDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const days = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const first = new Date(year, month, 1);
    const start = new Date(year, month, 1 - first.getDay());
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return {
        date,
        value: toDateValue(date),
        day: date.getDate(),
        outside: date.getMonth() !== month,
      };
    });
  }, [cursor]);

  const changeMonth = (offset) => {
    setCursor((current) => new Date(current.getFullYear(), current.getMonth() + offset, 1));
  };

  return (
    <ControlWrap ref={ref}>
      {name && <input type="hidden" name={name} value={value || ''} />}
      <CalendarTrigger
        type="button"
        $open={open}
        $placeholder={!value}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="value">
          {selectedDate
            ? `${selectedDate.getFullYear()}/${String(selectedDate.getMonth() + 1).padStart(2, '0')}/${String(selectedDate.getDate()).padStart(2, '0')}`
            : placeholder}
        </span>
        <Calendar size={15} />
      </CalendarTrigger>
      {open && (
        <CalendarPopover role="dialog" aria-label="选择日期">
          <CalendarHeader>
            <strong>
              {cursor.getFullYear()} 年 {cursor.getMonth() + 1} 月
            </strong>
            <CalendarNav>
              <button type="button" aria-label="上个月" onClick={() => changeMonth(-1)}>
                <ChevronLeft size={15} />
              </button>
              <button type="button" aria-label="下个月" onClick={() => changeMonth(1)}>
                <ChevronRight size={15} />
              </button>
            </CalendarNav>
          </CalendarHeader>
          <WeekRow>
            {['日', '一', '二', '三', '四', '五', '六'].map((day) => (
              <span key={day}>{day}</span>
            ))}
          </WeekRow>
          <DaysGrid>
            {days.map((item) => (
              <DayButton
                key={item.value}
                type="button"
                $selected={item.value === value}
                $today={item.value === today}
                $outside={item.outside}
                onClick={() => {
                  onChange(item.value);
                  setOpen(false);
                }}
              >
                {item.day}
              </DayButton>
            ))}
          </DaysGrid>
          <CalendarFooter>
            <button
              type="button"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
            >
              清除
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(today);
                setCursor(new Date());
                setOpen(false);
              }}
            >
              今天
            </button>
          </CalendarFooter>
        </CalendarPopover>
      )}
    </ControlWrap>
  );
};
