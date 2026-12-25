import { Platform } from 'react-native';
import { File } from 'expo-file-system';

/** ponytail: the whole zip is read into memory. A Saved-only export is about 1 MB, so
 *  anything this big means "everything" was ticked. Read just the zip's index through
 *  File.open() if LinkedIn or TikTok archives ever genuinely reach it. */
const MAX_BYTES = 150 * 1024 * 1024;

/** The system file picker. Null when cancelled. */
export async function pickExportFile(): Promise<Uint8Array | null> {
  const file = Platform.OS === 'web' ? await pickOnWeb() : await pickOnDevice();
  if (!file) return null;
  if (file.size > MAX_BYTES) {
    throw new Error('This file is too big to open here. Make a new export with only your saved posts ticked.');
  }
  return new Uint8Array(await file.arrayBuffer());
}

async function pickOnDevice() {
  // No type filter: Android labels a zip several different ways, and a filter that
  // guesses wrong greys out the one file the user came for.
  const picked = await File.pickFileAsync();
  return picked.canceled ? null : picked.result;
}

/** expo-file-system has no picker on web. */
function pickOnWeb() {
  return new Promise<globalThis.File | null>(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.zip,.json,.csv';
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
