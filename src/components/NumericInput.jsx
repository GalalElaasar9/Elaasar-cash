import React, { forwardRef } from 'react';
import { convertArabicDigits, sanitizeDecimalInput } from '../utils/formatters';

/**
 * NumericInput — Always displays and emits standard Latin digits (0-9) across all client
 * locales and Arabic-configured mobile/desktop browsers by avoiding browser-localized `<input type="number">`
 * rendering while keeping a mobile numeric/decimal keypad.
 */
const NumericInput = forwardRef(function NumericInput(
  {
    value,
    onChange,
    onValueChange,
    allowDecimal = true,
    allowNegative = false,
    dir = 'ltr',
    lang = 'en',
    inputMode,
    min: _min,
    max: _max,
    step: _step,
    type: _type,
    className = '',
    ...rest
  },
  ref
) {
  const displayValue =
    value === null || value === undefined ? '' : convertArabicDigits(String(value));

  const hasExplicitAlign = /\btext-(left|right|center)\b/.test(className);
  const resolvedClassName =
    !hasExplicitAlign && dir === 'ltr'
      ? `text-right ${className}`.trim()
      : className;

  const handleChange = (e) => {
    const cleaned = sanitizeDecimalInput(e.target.value, { allowDecimal, allowNegative });
    if (e.target.value !== cleaned) {
      e.target.value = cleaned;
    }
    if (onValueChange) {
      onValueChange(cleaned, e);
    }
    if (onChange) {
      onChange(e);
    }
  };

  return (
    <input
      ref={ref}
      type="text"
      inputMode={inputMode || (allowDecimal ? 'decimal' : 'numeric')}
      lang={lang}
      dir={dir}
      autoComplete="off"
      value={displayValue}
      onChange={handleChange}
      className={resolvedClassName}
      {...rest}
    />
  );
});

export default NumericInput;
