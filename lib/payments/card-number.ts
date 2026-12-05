/**
 * Spots a card number typed where none belongs, such as a name or an address,
 * so that it can be refused before it is sent or stored. Pure and client-safe;
 * it returns only yes or no, never what it found.
 */

const MIN_DIGITS = 13;
const MAX_DIGITS = 19;

/** What may sit between two digits of one number: spacing, dashes, dots and invisible format characters. */
const SEPARATOR = /[\s.\p{Pd}\p{Cf}\u2212]/u;

/** Whether the last 13 to 19 of these digits, at any of those lengths, pass the Luhn check. */
function endsInCardNumber(digits: number[]): boolean {
  let sum = 0;
  for (let length = 1; length <= Math.min(digits.length, MAX_DIGITS); length++) {
    const digit = digits[digits.length - length];
    const doubled = length % 2 === 0 ? digit * 2 : digit;
    sum += doubled > 9 ? doubled - 9 : doubled;
    if (length >= MIN_DIGITS && sum % 10 === 0) return true;
  }
  return false;
}

/**
 * True when `value` holds 13 to 19 digits that pass the Luhn check, whether
 * they stand alone, sit in other text or are part of a longer run of digits.
 * Digits count as one run across separators only. Full-width and other
 * compatibility numerals count too (Unicode NFKC).
 */
export function containsCardNumber(value: string): boolean {
  let run: number[] = [];
  for (const character of value.normalize("NFKC")) {
    if (character >= "0" && character <= "9") {
      run.push(Number(character));
      if (run.length > MAX_DIGITS) run.shift();
      if (endsInCardNumber(run)) return true;
    } else if (!SEPARATOR.test(character)) {
      run = [];
    }
  }
  return false;
}
