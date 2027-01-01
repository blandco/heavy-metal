import { services } from '../services';
import { account, type SaveState } from './account';
import { AvatarPicker } from './avatar-picker';

type View = 'signIn' | 'register' | 'member' | 'delete';

const MIN_PASSWORD = 10;
const SAVE_TEXT: Record<SaveState, string> = {
  saved: 'Your scores, shafts, trophies and settings are saved to your account.',
  saving: 'Saving…',
  waiting: 'Saved on this device. It will reach your account when you are back online.',
};
/** Deliberately vague about whether an address has an account. */
const ERRORS: Record<string, string> = {
  'auth/invalid-credential': 'That email or password is not right.',
  'auth/wrong-password': 'That email or password is not right.',
  'auth/user-not-found': 'That email or password is not right.',
  'auth/invalid-email': 'That does not look like an email address.',
  'auth/email-already-in-use': 'Could not create that account. If it is already yours, sign in or reset the password.',
  'auth/weak-password': `Use a password of at least ${MIN_PASSWORD} characters.`,
  'auth/password-does-not-meet-requirements': `Use a password of at least ${MIN_PASSWORD} characters.`,
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again.',
  'auth/network-request-failed': 'No connection. Check your internet and try again.',
  'app/delete-incomplete': 'Your saved data is gone, but the account was not fully deleted. Please try deleting it again.',
  'auth/user-mismatch': 'That is a different Google account from the one you are signed in with.',
};
const CANCELLED = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request']);

let dialog: HTMLDialogElement | null = null;
let view: View = 'signIn';
let busy = false;
let picker: AvatarPicker | null = null;
let onAvatar = (): void => {};

export const isAccountPanelOpen = (): boolean => dialog !== null;

/** Email and passwords need a real form, so this sits above the canvas as an HTML dialog. Calls back when the avatar changes. */
export function openAccountPanel(avatarChanged: () => void): void {
  if (dialog) return;
  onAvatar = avatarChanged;
  services.input.releaseAll();
  view = account.signedIn ? 'member' : 'signIn';
  busy = false;
  const panel = (dialog = document.createElement('dialog'));
  panel.className = 'account';
  panel.setAttribute('aria-labelledby', 'account-title');
  // The game and Phaser listen on the window. Typing must not play, and clicks must not press the menu underneath.
  for (const type of ['keydown', 'keyup', 'mousedown', 'mouseup', 'mousemove', 'touchstart', 'touchend', 'touchmove', 'touchcancel']) {
    panel.addEventListener(type, (e) => e.stopPropagation());
  }
  panel.addEventListener('close', closeAccountPanel);
  document.body.append(panel);
  render();
  panel.showModal();
  // Ready before the first click, because browsers only allow a pop-up straight after one.
  setBusy(true);
  account.load().then(() => setBusy(false), () => say('Sign-in could not load. Check your internet, then close this and try again.', true));
  unwatch = account.onChange(onAccountChange);
}

let unwatch = (): void => {};

export function closeAccountPanel(): void {
  if (!dialog) return;
  const panel = dialog;
  dialog = null;
  picker = null;
  unwatch();
  panel.remove();
  services.input.releaseAll();
}

function onAccountChange(): void {
  const member = view === 'member' || view === 'delete';
  if (member !== account.signedIn) show(account.signedIn ? 'member' : 'signIn');
  else if (view === 'member') {
    find('#account-save').textContent = SAVE_TEXT[account.saveState];
    find('#account-email').textContent = account.member?.email ?? '';
    picker?.refresh();
  }
}

const find = <T extends HTMLElement = HTMLElement>(selector: string): T => dialog!.querySelector<T>(selector)!;

function show(next: View): void {
  const email = dialog?.querySelector<HTMLInputElement>('input[type=email]')?.value ?? '';
  view = next;
  render();
  const field = dialog?.querySelector<HTMLInputElement>('input[type=email]');
  if (field) field.value = email;
}

function render(): void {
  if (!dialog) return;
  // Every string here is fixed text. Anything from the account goes in through textContent.
  dialog.innerHTML = VIEWS[view]() + '<p id="account-message" role="status"></p><button type="button" class="plain" data-do="close">Close</button>';
  picker = view === 'member' ? new AvatarPicker(() => onAvatar()) : null;
  if (picker) find('#account-save').after(picker.element);
  if (view === 'member') onAccountChange();
  for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-do]')) button.onclick = () => ACTIONS[button.dataset.do!]!();
  const form = dialog.querySelector('form');
  if (form) form.onsubmit = (e) => {
    e.preventDefault();
    if (!busy) void run(view === 'signIn' ? signIn : view === 'register' ? register : remove);
  };
  setBusy(busy);
}

const emailField = '<label>Email<input type="email" name="email" autocomplete="username" required></label>';
const google = '<button type="button" data-do="google">Continue with Google</button><p class="or">or</p>';

const privacy = '<p class="privacy"><a href="/privacy.html" target="_blank" rel="noopener">What we store, and how to delete it</a></p>';

// The member view starts on its heading, so a held Enter key can't press the first avatar.
const VIEWS: Record<View, () => string> = {
  signIn: () => `<h2 id="account-title">Sign in</h2>
    <p>Keep your scores, shafts and settings on every device, and wear the trophies you win from bosses. You can play without an account. Accounts are for players 13 and over, or older where your local law requires it.</p>${google}
    <form>${emailField}<label>Password<input type="password" name="password" autocomplete="current-password" required></label>
    <button type="submit">Sign in</button></form>
    <button type="button" class="plain" data-do="register">Create an account</button>
    <button type="button" class="plain" data-do="reset">Forgot password</button>${privacy}`,
  register: () => `<h2 id="account-title">Create an account</h2>
    <p>We will email you a link to confirm your address. After that, sign in. Accounts are for players 13 and over, or older where your local law requires it.</p>${google}
    <form>${emailField}<label>Password, at least ${MIN_PASSWORD} characters<input type="password" name="password" autocomplete="new-password" minlength="${MIN_PASSWORD}" required></label>
    <button type="submit">Create account</button></form>
    <button type="button" class="plain" data-do="signIn">I have an account</button>${privacy}`,
  member: () => `<h2 id="account-title" tabindex="-1" autofocus>Account</h2><p id="account-email"></p><p id="account-save"></p>
    <button type="button" data-do="signOut">Sign out</button>
    <button type="button" class="plain danger" data-do="delete">Delete account</button>${privacy}`,
  delete: () => `<h2 id="account-title">Delete account</h2>
    <p>This deletes your account and its saved scores, shafts, trophies and settings on every device. It cannot be undone.</p>
    <form>${account.member?.password
      ? '<label>Your password<input type="password" name="password" autocomplete="current-password" required></label>'
      : '<p>Google will ask you to confirm it is you.</p>'}
    <button type="submit" class="danger">Delete for good</button></form>
    <button type="button" class="plain" data-do="member">Keep my account</button>`,
};

const ACTIONS: Record<string, () => void> = {
  close: closeAccountPanel,
  signIn: () => show('signIn'),
  register: () => show('register'),
  member: () => show('member'),
  delete: () => show('delete'),
  google: () => void run(async () => (await account.load()).signInGoogle()),
  signOut: () => void run(() => account.signOut()),
  reset: () => void run(async () => {
    const field = find<HTMLInputElement>('input[type=email]');
    if (!field.reportValidity()) return;
    const sent = 'If that address has an account, a reset link is on its way.';
    try {
      await (await account.load()).resetPassword(field.value.trim());
    } catch (error) {
      if (codeOf(error) !== 'auth/user-not-found') throw error;
    }
    say(sent);
  }),
};

const value = (name: string): string => dialog?.querySelector<HTMLInputElement>(`input[name=${name}]`)?.value ?? '';

async function signIn(): Promise<void> {
  const confirmed = await (await account.load()).signInPassword(value('email').trim(), value('password'));
  if (!confirmed) say('Confirm your email first. We just sent you a new link.');
}

async function register(): Promise<void> {
  const email = value('email').trim();
  await (await account.load()).register(email, value('password'));
  show('signIn');
  say('Check your email for a link to confirm your address, then sign in here.');
}

async function remove(): Promise<void> {
  await account.delete(value('password'));
  say('Your account and its saved data are deleted.');
}

async function run(job: () => Promise<void>): Promise<void> {
  say('');
  setBusy(true);
  try {
    await job();
  } catch (error) {
    const code = codeOf(error);
    if (!CANCELLED.has(code)) {
      if (!ERRORS[code]) console.error(error);
      say(ERRORS[code] ?? 'Something went wrong. Please try again.', true);
    }
  } finally {
    setBusy(false);
  }
}

const codeOf = (error: unknown): string => String((error as { code?: unknown } | null)?.code ?? '');

function say(message: string, failed = false): void {
  const line = dialog?.querySelector<HTMLElement>('#account-message');
  if (!line) return;
  line.textContent = message;
  line.classList.toggle('failed', failed);
}

/** Close always works, even while waiting. So does the avatar, which is saved here first. */
function setBusy(on: boolean): void {
  busy = on;
  for (const b of dialog?.querySelectorAll<HTMLButtonElement>('button:not([data-do=close], .avatar button)') ?? []) b.disabled = on;
}
