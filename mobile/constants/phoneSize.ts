/**
 * One app, every phone: text and gaps follow the size of the phone (owner, 2027-01-01).
 *
 * They used to be the same number of points everywhere. A 360 wide Android got a Pro Max's
 * headings and margins, and the pictures had to give up the room: half size on a short phone.
 *
 * The app is drawn for 412 by 800 points and up, which is a big Android or a Pro Max, so
 * nothing changes there. Below that it shrinks with the tighter of the two, down to 0.78.
 * ⚠️ BUTTONS DO NOT SHRINK. 44 points is the smallest thing a thumb hits every time.
 */
const WIDE = 412;
const TALL = 800;

export const fitFor = (width: number, height: number) => {
  const fit = Math.min(Math.min(width, height) / WIDE, Math.max(width, height) / TALL);
  return fit > 0 ? Math.max(0.78, Math.min(1, fit)) : 1;
};
/** Headings shrink all the way. Reading text stops at 14, and small print stays as it is. */
export const textFor = (size: number, fit: number) => (size <= 14 ? size : Math.max(14, Math.round(size * fit * 2) / 2));
export const gapFor = (size: number, fit: number) => Math.round(size * fit);
