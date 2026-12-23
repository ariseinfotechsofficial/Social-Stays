/** 10-digit Indian mobile, accepting +91 / 91 / 0 in front and any spaces or dashes. */
export function normalisePhone(raw: string) {
  const digits = raw.replace(/\D/g, "").replace(/^(?:91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

export const NAME_ERROR = "Please enter your name.";
export const PHONE_ERROR = "Enter a 10-digit mobile number.";
