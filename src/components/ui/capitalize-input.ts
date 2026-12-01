import { capitalizeWords } from "@/lib/format";

type Field = HTMLInputElement | HTMLTextAreaElement;

/** Capitalises the words typed so far in place and keeps the caret where it was. Returns whether the text changed. */
export function capitalizeField(field: Field): boolean {
  const next = capitalizeWords(field.value);
  if (next === field.value) return false;
  const { selectionStart, selectionEnd } = field;
  field.value = next;
  field.setSelectionRange(selectionStart, selectionEnd);
  return true;
}

/** Sets the text and tells React about it, for a value that changed without a keystroke (after an IME composition). */
export function replaceFieldText(field: Field, text: string): void {
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, text);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
