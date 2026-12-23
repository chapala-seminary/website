/* Whether an address is worth sending to at all.
 *
 * Catches the typing slips that can never be delivered -- "gmail..com",
 * "name@.com", "name@gmail.com." -- so the daily notes do not try them
 * again and again (Dr. Cook, 21 Dec 2026). */
export const SENDABLE_EMAIL = /^(?!.*\.\.)[^@\s.][^@\s]*@[^@\s.][^@\s]*\.[^@\s.]{2,}$/;
export const sendable = (email) => SENDABLE_EMAIL.test(String(email || '').trim());

/* A name as it is kept: on one line. */
export const oneLine = (name) => (name == null ? name : String(name).replace(/[\r\n\t\v\f\u0085\u2028\u2029]+/g, ' ').trim());

/* A name as it is printed in an email: one line, not too long, and left out
 * when it holds a web or email address, which no student's name does. */
export function mailName(name) {
  const n = oneLine(name || '').slice(0, 60).trim();
  return /:\/\/|www\.|@|[a-z0-9-]{2,}\.[a-z]{2,}(?![\p{L}\p{N}])/iu.test(n) ? '' : n;
}

/* Text for the log: whatever a mail service said, without anyone's address. */
export const withoutAddresses = (text) => String(text ?? '').replace(/[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+/g, '[address]');

/* A note that has failed this many times for a student is not tried again.
 * Each failure is a day's run; the address is almost always bad or blocked,
 * and the weekly summary lists it for a personal word instead. */
export const MAX_FAILED_SENDS = 2;
