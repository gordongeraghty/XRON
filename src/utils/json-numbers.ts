/**
 * Numbers that JSON.parse cannot keep, such as a 19-digit ID, which it rounds.
 * Text that holds one must not be parsed and written out again.
 */

export const INEXACT_NUMBER_MESSAGE =
  'The JSON holds a number that JavaScript cannot keep exactly. Write such numbers as strings.';

/** Does this JSON text hold such a number outside its strings? */
export function holdsInexactNumber(json: string): boolean {
  for (let i = 0; i < json.length; i++) {
    const ch = json[i];
    if (ch === '"') {
      for (i++; i < json.length && json[i] !== '"'; i++) {
        if (json[i] === '\\') i++;
      }
    } else if (ch === '-' || (ch >= '0' && ch <= '9')) {
      let end = i + 1;
      while (end < json.length && '0123456789.eE+-'.includes(json[end])) end++;
      if (!isKept(json.slice(i, end))) return true;
      i = end - 1;
    }
  }
  return false;
}

/** Is the number that JavaScript writes back the same decimal number? */
function isKept(token: string): boolean {
  // Up to 15 digits and no exponent is always kept.
  if (token.length <= 15 && !/e/i.test(token)) return true;
  const value = Number(token);
  return Number.isFinite(value) && decimal(String(value)) === decimal(token);
}

/** One form for every way to write a number: its digits without outer zeros, and its power of ten. */
function decimal(token: string): string {
  const [mantissa, exponent = '0'] = token.replace(/^-/, '').split(/e/i);
  const [whole, fraction = ''] = mantissa.split('.');
  const digits = whole + fraction;
  let start = 0;
  while (digits[start] === '0') start++;
  let end = digits.length;
  while (end > start && digits[end - 1] === '0') end--;
  if (start === end) return '0';
  return `${digits.slice(start, end)}e${Number(exponent) - fraction.length + digits.length - end}`;
}
