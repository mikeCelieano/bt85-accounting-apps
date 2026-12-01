/** Capitalises the first letter of the text and of every word. Nothing is lowercased, so "CV" stays "CV". */
export function capitalizeWords(value: string): string {
  return value.replace(/(^|\s)(\p{Ll})/gu, (_, before: string, letter: string) => {
    const upper = letter.toLocaleUpperCase("id");
    return before + (upper.length === letter.length ? upper : letter);
  });
}
