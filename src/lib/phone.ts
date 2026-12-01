// South African cell numbers to E.164 (082... / 2782... / +2782... -> +2782...). Mirrors normalize_phone() in the database.
export function normalisePhone(input: string): string {
  const p = (input ?? "").replace(/[\s\-()]/g, "");
  if (/^0\d{9}$/.test(p)) return "+27" + p.slice(1);
  if (/^27\d{9}$/.test(p)) return "+" + p;
  return p;
}
export const isValidSaCell = (input: string) => /^\+27\d{9}$/.test(normalisePhone(input));
