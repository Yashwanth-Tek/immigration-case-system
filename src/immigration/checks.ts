/** Text rules the forms share (new case, add a person, add an employer): what a name or job title may hold, and the
 * capital first letter. */

/** Names as on the passport: letters (any alphabet), spaces, hyphens, apostrophes and periods. */
export const NAME_TEXT = /^\p{L}[\p{L}\p{M} .'-]*$/u;

/** A job title: letters, digits and the punctuation titles use ("Data Engineer II", "R&D Lead, C++"). */
export const JOB_TEXT = /^[\p{L}\d][\p{L}\p{M}\d .,&/()'+#-]*$/u;

/** Whether the first letter is a small letter that has a capital (letters with no capitals, as in Chinese, pass). */
export function startsSmall(value: string): boolean {
  const first = [...value.trim()][0] ?? "";
  return first !== first.toLocaleUpperCase();
}

/** Whether a full name's first and last parts both start with a capital ("Maria Silva", "Maria de Souza"). */
export function namePartsCapital(name: string): boolean {
  const parts = name.trim().split(/\s+/);
  return !startsSmall(parts[0] ?? "") && !startsSmall(parts[parts.length - 1] ?? "");
}
