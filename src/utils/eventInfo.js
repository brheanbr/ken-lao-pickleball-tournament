// The extra details an organizer can give an event, shared by the form and
// the server's checks.
export const MAX_DESCRIPTION = 2000;
export const MAX_PAYMENT_INFO = 300;
export const MAX_FEE = 100_000;

// How many courts a new event starts with; the admin can add or remove
// courts afterwards.
export const MIN_COURTS = 1;
export const MAX_COURTS = 30;
export const DEFAULT_COURTS = 2;

// A sub-organizer's passcode for one event, set by the organizer or owner.
export const MIN_SUB_PASSCODE = 4;
export const MAX_SUB_PASSCODE = 40;

/** A whole number of courts in range, or NaN. Blank is the default. */
export function parseCourts(value) {
  if (value === undefined || value === null || String(value).trim() === '') return DEFAULT_COURTS;
  const courts = Number(value);
  return Number.isInteger(courts) && courts >= MIN_COURTS && courts <= MAX_COURTS ? courts : NaN;
}

/**
 * Reads a fee in pesos: blank is free (0); otherwise a non-negative amount
 * with at most two decimals ("200", "₱1,500.50"). NaN if it can't be read.
 */
export function parseFee(value) {
  if (value === undefined || value === null) return 0;
  const text = String(value).replace(/[₱,\s]/g, '');
  if (text === '') return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return NaN;
  const fee = Number(text);
  return fee > MAX_FEE ? NaN : fee;
}

const peso = (fee) =>
  new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: Number.isInteger(fee) ? 0 : 2,
  }).format(fee);

/** "₱200", "₱1,500.50" or "Free". */
export const formatFee = (fee) => (fee > 0 ? peso(fee) : 'Free');
