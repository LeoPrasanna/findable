import type { ImportPlatform } from './importParse';

/**
 * The step-by-step guides behind /import/[platform], as data.
 *
 * ⚠️ BUTTON NAMES ARE THE WHOLE VALUE HERE, AND OTHER COMPANIES CHANGE THEM. Where
 * each guide's wording came from (2026-12-25):
 *   instagram  the owner's phone (search "export") + published guides
 *   facebook   Meta's help page (212802592074644); the category name is from the file
 *   youtube    Google's Takeout help + a published Takeout walkthrough
 *   linkedin   LinkedIn's help page (a1339364), which also says: not on mobile
 *   tiktok     published guides only; its help page could not be loaded
 *   threads    Meta's help summary + a published guide
 * Fixing a label is an over-the-air change. Fix it here, nowhere else.
 */
export interface GuideRow {
  label: string;
  note?: string;
  /** 'next' = chevron, 'on'/'off' = tick circle. */
  mark?: 'next' | 'on' | 'off';
  /** Where the finger goes. */
  tap?: boolean;
}
export interface GuideStep {
  title: string;
  hint: string;
  /** The example screen's own header. */
  head: string;
  menu?: boolean;            // ☰ in the header, tapped
  search?: string;           // text typed in a search field
  link?: string;             // small underlined action above the rows, tapped
  rows?: GuideRow[];
  button?: string;           // main button, tapped
}
export interface Guide {
  platform: ImportPlatform;
  name: string;
  /** One line on the list: what comes in. */
  brings: string;
  onComputer?: boolean;
  open?: { label: string; url: string };
  steps: GuideStep[];
}

const next = (label: string, tap?: boolean, note?: string): GuideRow => ({ label, note, mark: 'next', tap });
const tick = (label: string, on: boolean, tap?: boolean): GuideRow => ({ label, mark: on ? 'on' : 'off', tap });

export const GUIDES: Guide[] = [
  {
    platform: 'instagram', name: 'Instagram', brings: 'Your saved reels and posts',
    open: { label: 'Open Instagram', url: 'https://www.instagram.com/' },
    steps: [
      { title: 'Open your Instagram profile and tap the menu', hint: 'The menu is at the top right.', head: 'your_name', menu: true, rows: [next('Edit profile'), next('Share profile')] },
      { title: 'Search “export” and tap Export your information', hint: 'The quickest way there, with no menus to dig through.', head: 'Settings and activity', search: 'export', rows: [next('Export your information', true)] },
      { title: 'Tap Create export', hint: 'Instagram puts together a copy of your data.', head: 'Accounts Center', button: 'Create export', rows: [{ label: 'No exports yet', note: 'They will show up here' }] },
      { title: 'Choose your Instagram profile', hint: 'Pick the account whose saves you want in Findable.', head: 'Create export', rows: [next('your_name', true, 'Instagram'), next('Your Name', false, 'Facebook')] },
      { title: 'Choose Export to device', hint: 'This gives you a file you can hand to Findable.', head: 'Where to export', rows: [next('Export to device', true), next('Export to external service')] },
      { title: 'Customize it: clear all, then tick only Saved', hint: 'Findable doesn’t need your messages or photos.', head: 'Customize information', link: 'Clear all', rows: [tick('Messages', false), tick('Likes', false), tick('Comments', false), tick('Saved', true, true), tick('Media', false)] },
      { title: 'Set the date range to All time', hint: 'Otherwise your older saves get left behind.', head: 'Date range', rows: [tick('Last year', false), tick('Last 3 years', false), tick('All time', true, true)] },
      { title: 'Change the format to JSON', hint: 'Findable can only read the JSON file.', head: 'Format', rows: [tick('HTML', false), tick('JSON', true, true)] },
      { title: 'Check all three, then tap Start export', hint: 'Asked for your password? Only type it in Instagram.', head: 'Confirm your export', rows: [next('Customize information', false, 'Saved only'), next('Date range', false, 'All time'), next('Format', false, 'JSON')], button: 'Start export' },
      { title: 'When the email arrives, download the file', hint: 'Then come back here. We’ll keep your place.', head: 'Available downloads', rows: [{ label: 'your_name', note: 'Ready to download' }], button: 'Download' },
    ],
  },
  {
    platform: 'youtube', name: 'YouTube', brings: 'Shorts and videos in Watch later and your playlists',
    open: { label: 'Open Takeout', url: 'https://takeout.google.com/' },
    steps: [
      { title: 'Open Google Takeout', hint: 'It opens in your browser. Sign in with the account you use for YouTube.', head: 'takeout.google.com', rows: [next('Create a new export')] },
      { title: 'Tap Deselect all', hint: 'Otherwise Google packs up everything, from Gmail to Photos.', head: 'Select data to include', link: 'Deselect all', rows: [tick('Calendar', false), tick('Drive', false), tick('Mail', false)] },
      { title: 'Tick YouTube and YouTube Music', hint: 'It’s the last thing in a long list, so scroll right down.', head: 'Select data to include', rows: [tick('Tasks', false), tick('YouTube and YouTube Music', true, true)] },
      { title: 'Tap All YouTube data included', hint: 'It’s just under YouTube, and opens a shorter list.', head: 'YouTube and YouTube Music', rows: [next('Multiple formats'), next('All YouTube data included', true)] },
      { title: 'Deselect all again, then tick only playlists', hint: 'Watch later is in here. Your viewing history stays out.', head: 'YouTube content options', link: 'Deselect all', rows: [tick('comments', false), tick('history', false), tick('playlists', true, true), tick('subscriptions', false)], button: 'OK' },
      { title: 'Tap Next step, then Create export', hint: 'Leave the file type on .zip.', head: 'Choose file type and destination', link: 'Next step', rows: [{ label: 'Send download link via email' }, { label: 'Export once' }, { label: '.zip' }], button: 'Create export' },
      { title: 'When the email arrives, download the file', hint: 'Then come back here. We’ll keep your place.', head: 'Your Google data is ready', button: 'Download' },
    ],
  },
  {
    platform: 'linkedin', name: 'LinkedIn', brings: 'Your saved posts and articles', onComputer: true,
    steps: [
      { title: 'Open LinkedIn on a computer', hint: 'LinkedIn doesn’t offer this on phones. Keep this guide open beside you.', head: 'linkedin.com', rows: [{ label: 'Home' }, { label: 'My Network' }, { label: 'Me' }] },
      { title: 'Click Me, then Settings & Privacy', hint: 'Me is your photo, at the top of the page.', head: 'linkedin.com', link: 'Me', rows: [next('Settings & Privacy', true), next('Help')] },
      { title: 'Click Data Privacy', hint: 'It’s in the menu on the left.', head: 'Settings', rows: [next('Account preferences'), next('Visibility'), next('Data Privacy', true)] },
      { title: 'Click Download your data', hint: 'It’s under “How LinkedIn uses your data”.', head: 'Data Privacy', rows: [next('Manage your data and activity'), next('Download your data', true)] },
      { title: 'Pick the larger download, then Request archive', hint: 'Findable only reads Saved Items from it. The rest never leaves your phone.', head: 'Download your data', rows: [tick('Download larger data archive', true, true), tick('Pick specific files', false)], button: 'Request archive' },
      { title: 'Download it when the email arrives', hint: 'Usually within 24 hours. The link stops working after 72 hours.', head: 'Your archive is ready', button: 'Download archive' },
      { title: 'Send the file to your phone', hint: 'Email it to yourself or use your cloud drive. Leave it zipped.', head: 'New message', rows: [{ label: 'To: you' }, { label: 'LinkedIn data export.zip' }], button: 'Send' },
    ],
  },
  {
    platform: 'tiktok', name: 'TikTok', brings: 'Videos in your Favorites',
    open: { label: 'Open TikTok', url: 'https://www.tiktok.com/' },
    steps: [
      { title: 'Open your TikTok profile and tap the menu', hint: 'The menu is at the top right.', head: 'Your Name', menu: true, rows: [next('Edit profile'), next('Share profile')] },
      { title: 'Tap Settings and privacy, then Account', hint: 'Account is the first thing on the list.', head: 'Settings and privacy', rows: [next('Account', true), next('Privacy'), next('Security')] },
      { title: 'Tap Download your data', hint: 'TikTok puts together a copy of your data.', head: 'Account', rows: [next('Account information'), next('Download your data', true)] },
      { title: 'Choose All data and JSON', hint: 'Findable only reads your Favorites. The rest never leaves your phone.', head: 'Download your data', rows: [tick('All data', true), tick('TXT', false), tick('JSON', true, true)], button: 'Request data' },
      { title: 'Come back in a few days and download it', hint: 'Same screen, in the Download data tab. We’ll keep your place here.', head: 'Download data', rows: [{ label: 'Your data', note: 'Ready to download' }], button: 'Download' },
    ],
  },
  {
    platform: 'facebook', name: 'Facebook', brings: 'Your saved videos and posts',
    open: { label: 'Open Facebook', url: 'https://www.facebook.com/' },
    steps: [
      { title: 'Open the menu, then Settings & privacy', hint: 'Then tap Settings.', head: 'Menu', rows: [next('Help & support'), next('Settings & privacy', true)] },
      { title: 'Tap Accounts Center', hint: 'Then tap Your information and permissions.', head: 'Settings', rows: [next('Accounts Center', true, 'Password, security, your information')] },
      { title: 'Tap Export your information, then Create export', hint: 'Facebook puts together a copy of your data.', head: 'Your information and permissions', rows: [next('Export your information', true), next('Search history')], button: 'Create export' },
      { title: 'Choose your profile, then Export to device', hint: 'This gives you a file you can hand to Findable.', head: 'Where to export', rows: [next('Export to device', true), next('Export to external service')] },
      { title: 'Clear all, then tick only your saved items', hint: 'Findable doesn’t need your messages or photos.', head: 'Customize information', link: 'Clear all', rows: [tick('Posts', false), tick('Messages', false), tick('Saved items and collections', true, true)] },
      { title: 'Set All time and JSON, then Start export', hint: 'Findable can only read the JSON file.', head: 'Confirm your export', rows: [next('Date range', false, 'All time'), next('Format', false, 'JSON')], button: 'Start export' },
      { title: 'When it’s ready, download the file', hint: 'You get about four days. Then come back here.', head: 'Available downloads', rows: [{ label: 'Your Name', note: 'Ready to download' }], button: 'Download' },
    ],
  },
  {
    platform: 'threads', name: 'Threads', brings: 'Your saved threads',
    open: { label: 'Open Threads', url: 'https://www.threads.com/' },
    steps: [
      { title: 'Open your Threads profile and tap the menu', hint: 'The menu is at the top right.', head: 'your_name', menu: true, rows: [next('Edit profile'), next('Share profile')] },
      { title: 'Tap Account', hint: 'It’s in Settings.', head: 'Settings', rows: [next('Privacy'), next('Account', true), next('Help')] },
      { title: 'Tap Download your information', hint: 'Threads puts together a copy of your data.', head: 'Account', rows: [next('Security'), next('Download your information', true)] },
      { title: 'Choose JSON, then send the request', hint: 'Findable can only read the JSON file.', head: 'Download your information', rows: [tick('HTML', false), tick('JSON', true, true)], button: 'Submit' },
      { title: 'When the email arrives, download the file', hint: 'You get about four days. Then come back here.', head: 'Available downloads', rows: [{ label: 'your_name', note: 'Ready to download' }], button: 'Download' },
    ],
  },
];

/** Which card someone was on. The steps happen in another app, sometimes days apart. */
export const guideStepKey = (platform: string) => `@savehere:import:step:${platform}`;
