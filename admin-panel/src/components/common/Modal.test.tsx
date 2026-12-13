import { shouldCloseOnBackdropClick } from './Modal';

describe('shouldCloseOnBackdropClick', () => {
  const backdrop = { nodeName: 'DIV' } as unknown as EventTarget;
  const input = { nodeName: 'INPUT' } as unknown as EventTarget;

  it('returns true when outside click is enabled and press started & ended on backdrop', () => {
    expect(shouldCloseOnBackdropClick(true, true, backdrop, backdrop)).toBe(true);
  });

  it('returns false when drag-selecting text starts inside input and mouse-up lands on backdrop', () => {
    expect(shouldCloseOnBackdropClick(true, false, backdrop, backdrop)).toBe(false);
  });

  it('returns false when click ends inside dialog content even if press somehow started on backdrop', () => {
    expect(shouldCloseOnBackdropClick(true, true, input, backdrop)).toBe(false);
  });

  it('returns false when closeOnOutsideClick is disabled', () => {
    expect(shouldCloseOnBackdropClick(false, true, backdrop, backdrop)).toBe(false);
  });
});
