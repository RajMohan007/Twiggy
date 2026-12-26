/** Capitalise the first letter of each word and collapse repeated spaces. */
export const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|\s)(\S)/g, (_, sp, c) => sp + c.toUpperCase()).replace(/\s{2,}/g, " ");

/** Keep only digits, drop a leading +91 country code, and cap at 10 digits. */
export const tenDigits = (s: string) => {
  let d = s.replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
  return d.slice(0, 10);
};
