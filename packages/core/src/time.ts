/** Date e orari RFC 3339 in UTC, con suffisso "Z" obbligatorio. */

const RFC3339_UTC = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,9})?Z$/;

/** Controlla che una stringa sia una data RFC 3339 in UTC realmente esistente. */
export function isRfc3339Utc(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = RFC3339_UTC.exec(value);
  if (!m) return false;
  const [, y, mo, d, h, mi, s] = m.map(Number) as [number, number, number, number, number, number, number];
  if (mo < 1 || mo > 12 || h > 23 || mi > 59 || s > 59) return false;
  const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return d >= 1 && d <= daysInMonth;
}
