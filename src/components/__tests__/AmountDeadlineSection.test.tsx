import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '../../i18n';
import { en } from '../../i18n/en';
import { es } from '../../i18n/es';
import { AmountDeadlineSection } from '../CreateVaultSections';

function renderSection(locale: 'en' | 'es', amount = '') {
  const onAmountChange = vi.fn();
  const amountRef = { current: null };
  const deadlineRef = { current: null };
  render(
    <LocaleProvider initialLocale={locale} catalogs={{ en, es }}>
      <AmountDeadlineSection
        amount={amount}
        amountRef={amountRef}
        amountExceedsBalance={false}
        deadline=""
        deadlineRef={deadlineRef}
        selectedPreset={null}
        onAmountChange={onAmountChange}
        onDeadlineChange={vi.fn()}
        onPresetSelect={vi.fn()}
      />
    </LocaleProvider>,
  );
  return { onAmountChange, amountInput: screen.getByLabelText(/amount|monto/i) };
}

afterEach(() => {
  document.documentElement.lang = 'en';
});

describe('AmountDeadlineSection locale-aware amount input', () => {
  it('formats the display value and shows the accepted format hint for es', () => {
    renderSection('es', '1234.56');
    expect(screen.getByLabelText(/monto/i)).toHaveValue('1.234,56');
    expect(screen.getByText(/usa "," para decimales y "\." para miles/i)).toHaveTextContent('1.234,56');
  });

  it('stores a canonical dot-decimal value when typing Spanish formatted input', () => {
    const { onAmountChange, amountInput } = renderSection('es');
    fireEvent.change(amountInput, { target: { value: '1.234,56' } });
    expect(onAmountChange).toHaveBeenCalledWith('1234.56', false);
  });

  it('flags over-precision input instead of silently accepting it', () => {
    const { onAmountChange, amountInput } = renderSection('es');
    fireEvent.change(amountInput, { target: { value: '0,12345678' } });
    expect(onAmountChange).toHaveBeenCalledWith('0.1234567', true);
  });

  it('keeps English input canonical', () => {
    const { onAmountChange, amountInput } = renderSection('en');
    fireEvent.change(amountInput, { target: { value: '1,234.56' } });
    expect(onAmountChange).toHaveBeenCalledWith('1234.56', false);
  });
});
