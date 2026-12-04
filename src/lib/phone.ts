// Cell numbers to E.164. South African numbers can be typed locally (082... / 2782... / +2782... -> +2782...); any other
// country is accepted when it is typed with its country code (+1 555 123 4567). Mirrors normalize_phone() in the database.
export function normalisePhone(input: string): string {
  const p = (input ?? "").replace(/[\s\-()]/g, "");
  if (/^0\d{9}$/.test(p)) return "+27" + p.slice(1);
  if (/^27\d{9}$/.test(p)) return "+" + p;
  return p;
}
export const isValidPhone = (input: string) => {
  const p = normalisePhone(input);
  if (p.startsWith("+27")) return /^\+27\d{9}$/.test(p);   // a South African number must be complete
  return /^\+[1-9]\d{7,14}$/.test(p);                       // anywhere else: E.164, country code required
};
export const PHONE_HELP = "Enter a cell number, like 082 123 4567, or with the country code, like +1 555 123 4567.";
