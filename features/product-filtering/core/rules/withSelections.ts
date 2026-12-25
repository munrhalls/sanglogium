import type { Panel, PanelControl } from '@/features/product-filtering/core/types/panel';
import type { RangeSelection, UrlState, UrlValue } from '@/features/product-filtering/core/types/urlState';

// A panel with a state's selections drawn in it: the options that are ticked, the toggles that are on, the ranges that are set. What is offered and every count stay as they are.
// The server draws the address it answers this way; the browser draws a choice this way at once, before the new counts arrive.

const isRange = (value: UrlValue | undefined): value is RangeSelection =>
  value !== null && typeof value === 'object' && !Array.isArray(value) && typeof (value as RangeSelection).min === 'number' && typeof (value as RangeSelection).max === 'number';

function withSelection(control: PanelControl, selected: UrlValue | undefined): PanelControl {
  if (control.kind === 'checkbox') {
    const values = Array.isArray(selected) ? selected : [];
    return { ...control, options: control.options.map((option) => ({ ...option, ticked: values.includes(option.value) })) };
  }
  if (control.kind === 'toggle') return { ...control, on: selected === true };
  return { ...control, selected: isRange(selected) ? { min: selected.min, max: selected.max } : null };
}

export function withSelections(panel: Panel, state: UrlState): Panel {
  return {
    sections: panel.sections.map((section) => ({ ...section, controls: section.controls.map((control) => withSelection(control, state[control.path])) })),
  };
}
