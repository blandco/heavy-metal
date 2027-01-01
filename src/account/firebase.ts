import { initializeApp } from 'firebase/app';
import {
  EmailAuthProvider, GoogleAuthProvider, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser, getAuth,
  onAuthStateChanged, reauthenticateWithCredential, reauthenticateWithPopup, sendEmailVerification,
  sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, type User,
} from 'firebase/auth';
import { connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, runTransaction, serverTimestamp } from 'firebase/firestore/lite';
import { DATA_VERSION, fromAccount, mergePlayer, samePlayer, toAccount, type PlayerData } from './player-data';
import { FIREBASE_CONFIG } from '../config/firebase.config';

// Loaded only once someone signs in or opens the sign-in panel, so guests never download it.

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);
// A constant in the build, so the live site can never point at the emulators.
if (import.meta.env.DEV) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9299', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8181);
}

export interface Member {
  uid: string;
  email: string;
  /** Signs in with a password, rather than through Google. */
  password: boolean;
}

const usesPassword = (user: User) => !user.providerData.some((p) => p.providerId === 'google.com');
const asMember = (user: User): Member => ({ uid: user.uid, email: user.email ?? '', password: usesPassword(user) });

/** Reports who is signed in. Someone whose address isn't confirmed yet counts as nobody. */
export function watchMember(listener: (member: Member | null) => void): void {
  onAuthStateChanged(auth, (user) => listener(user?.emailVerified ? asMember(user) : null));
}

export async function signInGoogle(): Promise<void> {
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, google);
}

/** False if the address still has to be confirmed, in which case a new link is on its way. */
export async function signInPassword(email: string, password: string): Promise<boolean> {
  const { user } = await signInWithEmailAndPassword(auth, email, password);
  if (user.emailVerified) return true;
  await requireConfirmation(user);
  return false;
}

/** Creates the account, sends the confirmation link and stays signed out until it is used. */
export async function register(email: string, password: string): Promise<void> {
  const { user } = await createUserWithEmailAndPassword(auth, email, password);
  await requireConfirmation(user);
}

async function requireConfirmation(user: User): Promise<void> {
  try {
    await sendEmailVerification(user);
  } finally {
    await signOut(auth);
  }
}

export const resetPassword = (email: string): Promise<void> => sendPasswordResetEmail(auth, email);
export const leave = (): Promise<void> => signOut(auth);

/** Asks for the password or Google again. Firebase insists on this before deleting an account. */
export async function confirmIdentity(password: string): Promise<void> {
  const user = auth.currentUser!;
  if (usesPassword(user)) await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email!, password));
  else await reauthenticateWithPopup(user, new GoogleAuthProvider());
}

/** Saved data goes first: once the sign-in is gone, nothing could remove it. */
export async function deleteMember(): Promise<void> {
  const user = auth.currentUser!;
  await deleteDoc(doc(db, 'players', user.uid));
  try {
    await deleteUser(user);
  } catch (error) {
    console.error(error);
    throw Object.assign(new Error('The saved data is gone, but the sign-in is not.'), { code: 'app/delete-incomplete' });
  }
}

/** Asks Firebase whether the account was deleted, perhaps on another device. */
async function accountIsGone(): Promise<boolean> {
  try {
    await auth.currentUser?.reload();
    return false;
  } catch (error) {
    if (['auth/user-not-found', 'auth/user-token-expired', 'auth/user-disabled'].includes((error as { code?: string }).code ?? '')) return true;
    throw error;
  }
}

/** Combines this browser's progress with the account's and saves the result.
 *  Returns null if the account itself was deleted elsewhere. If only its data is missing, this puts it back. */
export async function syncPlayer(uid: string, local: PlayerData, syncedBefore: boolean): Promise<PlayerData | null> {
  const ref = doc(db, 'players', uid);
  // Anyone who has synced has a document. Without one, an old device must not revive a deleted account's data.
  if (syncedBefore && !(await getDoc(ref)).exists() && (await accountIsGone())) return null;
  return runTransaction(db, async (tx) => {
    const saved = (await tx.get(ref)).data();
    if (saved && saved.version !== DATA_VERSION) throw new Error(`Saved data is version ${saved.version}. Reload the page to update the game.`);
    const account = saved ? fromAccount(saved) : null;
    const merged = account ? mergePlayer(local, account) : local;
    if (!account || !samePlayer(merged, account)) tx.set(ref, { ...toAccount(merged), updatedAt: serverTimestamp() });
    return merged;
  });
}
