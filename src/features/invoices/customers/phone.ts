export const PHONE_MESSAGE = "Nomor telepon tidak valid. Contoh: 0812-3456-7890 atau (022) 123-4567.";

// Same rule as the database check, so a number that passes here is never refused there.
const PHONE_PATTERN = /^[+(]?[0-9][0-9() -]*$/;
const MIN_LENGTH = 6;
const MAX_LENGTH = 20;

/** Landline and mobile numbers as people write them: digits, spaces, dashes, brackets and a leading + */
export function isValidPhone(value: string): boolean {
  const phone = value.trim();
  return (
    phone.length >= MIN_LENGTH &&
    phone.length <= MAX_LENGTH &&
    PHONE_PATTERN.test(phone) &&
    phone.replace(/\D/g, "").length >= MIN_LENGTH
  );
}

/** `null` when the number is fine; a blank number is only fine when `required` is false. */
export function validatePhoneNumber(value: string, required: boolean): string | null {
  if (value.trim() === "") return required ? "Isi nomor telepon." : null;
  return isValidPhone(value) ? null : PHONE_MESSAGE;
}
