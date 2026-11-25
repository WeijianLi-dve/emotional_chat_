import { calculatePopoverPlacement } from './FormControls';

const elementAt = (top: number, bottom: number) =>
  ({
    getBoundingClientRect: () => ({
      top,
      bottom,
      height: bottom - top,
    }),
  }) as unknown as HTMLElement;

const setViewportHeight = (height) => {
  Object.defineProperty(window, 'innerHeight', {
    configurable: true,
    value: height,
  });
};

describe('SelectMenu popover placement', () => {
  afterEach(() => setViewportHeight(768));

  it('opens upward and limits height when there is not enough space below', () => {
    setViewportHeight(600);
    const placement = calculatePopoverPlacement(elementAt(430, 475), 21);

    expect(placement.openUp).toBe(true);
    expect(placement.maxHeight).toBeLessThanOrEqual(418);
    expect(placement.maxHeight).toBeLessThanOrEqual(260);
  });

  it('opens downward when the list fits below the trigger', () => {
    setViewportHeight(900);
    const placement = calculatePopoverPlacement(elementAt(120, 165), 4);

    expect(placement.openUp).toBe(false);
    expect(placement.maxHeight).toBe(160);
  });
});
