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

/**
 * The box for a save's picture: its own shape, as wide as there is room for, and never
 * taller than 46% of the screen, so the title stays in view under a tall reel.
 * ⚠️ YouTube has no clean file for an ordinary video: it is 16:9 with black bars baked into
 * a 4:3 file. Drawn to fill a 16:9 box, the bars are what gets cut.
 */
export const pictureFor = (file: { w: number; h: number }, room: number, screenHeight: number, youtube = false) => {
  const ratio = file.w / file.h;
  const shape = youtube && Math.abs(ratio - 4 / 3) < 0.02 ? 16 / 9 : ratio;
  const height = Math.min(room / shape, screenHeight * 0.46);
  return { width: Math.round(height * shape), height: Math.round(height) };
};
