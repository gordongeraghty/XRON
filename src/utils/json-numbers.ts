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

function isKept(token: string): boolean {
  const value = Number(token);
  if (!Number.isFinite(value)) return false;
  if (/^-?\d+$/.test(token)) return BigInt(token) === BigInt(value);

  // At most 17 significant digits. Leading zeros do not count, and neither do
  // trailing zeros after the decimal point.
  let digits = token.split(/[eE]/)[0].replace('-', '');
  if (digits.includes('.')) {
    let end = digits.length;
    while (digits[end - 1] === '0') end--;
    digits = digits.slice(0, end).replace('.', '');
  }
  digits = digits.replace(/^0+/, '');
  // Zero, though it holds other digits: too small to keep
  if (value === 0 && digits !== '') return false;
  return digits.length <= 17;
}
