/* Whether an address is worth sending to at all.
 *
 * Catches the typing slips that can never be delivered -- "gmail..com",
 * "name@.com", "name@gmail.com." -- so the daily notes do not try them
 * again and again (Dr. Cook, 21 Dec 2026). */
export const SENDABLE_EMAIL = /^(?!.*\.\.)[^@\s.][^@\s]*@[^@\s.][^@\s]*\.[^@\s.]{2,}$/;
export const sendable = (email) => SENDABLE_EMAIL.test(String(email || '').trim());

/* A note that has failed this many times for a student is not tried again.
 * Each failure is a day's run; the address is almost always bad or blocked,
 * and the weekly summary lists it for a personal word instead. */
export const MAX_FAILED_SENDS = 2;
