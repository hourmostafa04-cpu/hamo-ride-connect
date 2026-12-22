import { normalizeNum, parseSpokenNumbers } from "./darija-numbers";

/** Preserve accents, punctuation within names, and Moroccan Arabic spelling. */
export function spokenNameValue(text: string): string | null {
  const value = text
    .trim()
    .replace(/^(?:سميتي|اسمي|إسمي|الاسم ديالي|je m'appelle)\s+/iu, "")
    .replace(/[.!؟،,]+$/u, "")
    .replace(/\s+/g, " ")
    .trim();
  if (
    value.length < 2 ||
    value.length > 60 ||
    !/^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u.test(value)
  )
    return null;
  return value;
}

const latin = (s: string) =>
  s
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));

const NUMBER_PREFIX =
  /^(?:الثمن|ثمن|السعر|المبلغ|بغيت|هو|prix|montant|poids|الوزن|وزن|الحمولة)\s+/iu;
const PRICE_UNIT = /(?:درهم|دراهم|درهام|dh|dhs|mad|dirhams?)\s*$/iu;
const KG_UNIT = /(?:كيلوغرام(?:ات)?|كيلو|كيلوات|كلغ|كغ|kg|kilos?|kilogrammes?)\s*$/iu;
const TON_UNIT = /(?:طن(?:ان|ين|ه|ة)?|أطنان|اطنان|طون|tonnes?|t)\s*$/iu;

function clean(text: string) {
  return latin(text)
    .trim()
    .replace(/[.!؟،;؛]+$/u, "")
    .replace(NUMBER_PREFIX, "")
    .trim();
}

/** A field-only amount must be one numeric group, not a route/phone/weight or multiple options. */
function singleNumber(text: string): number | null {
  let s = text.trim().replace(/^ب(?=\d)/u, "");
  // Grouping with thousands separators; leave decimal separators intact.
  s = s.replace(/(\d)[ \u00a0\u202f\u066c,'](?=\d{3}(?:\D|$))/gu, "$1");
  if (/^\d+(?:[.,\u066b]\d+)?$/u.test(s)) return Number(s.replace(/[,\u066b]/u, "."));
  // French hundreds and common compound tens frequently appear in Darija.
  const frenchUnits: Record<string, number> = {
    un: 1,
    deux: 2,
    trois: 3,
    quatre: 4,
    cinq: 5,
    six: 6,
    sept: 7,
    huit: 8,
    neuf: 9,
  };
  s = s
    .replace(/\b(un|deux|trois|quatre|cinq|six|sept|huit|neuf)[ -]+cents?\b/gi, (_, word: string) =>
      String(100 * (frenchUnits[word.toLowerCase()] ?? 1)),
    )
    .replace(/\bcents?\b/gi, "100")
    .replace(/\bquatre[ -]+vingts?[ -]+dix\b/gi, "90")
    .replace(/\bquatre[ -]+vingts?\b/gi, "80")
    .replace(/\bsoixante[ -]+dix\b/gi, "70");
  // ASR sometimes splits compound Darija hundreds into two words. Treat
  // "ربع مية" and "ربعمية" the same, rather than adding 4 + 100.
  const normalized = normalizeNum(s).replace(
    /(?<![\p{L}])(تلت|تلات|ثلاث|ربع|اربع|خمس|ست|سبع|تمن|تمان|تسع)\s+(?:ميه|مايه)(?![\p{L}])/gu,
    "$1ميه",
  );
  const words = normalized.split(" ").filter(Boolean);
  const numbers = parseSpokenNumbers(normalized);
  if (numbers.length !== 1 || numbers[0]?.start !== 0 || numbers[0].end !== words.length - 1)
    return null;
  return numbers[0].value;
}

/** Actual MAD only. Reject ambiguous utterances instead of guessing centime conversion or using the largest number. */
export function spokenPriceMad(text: string): number | null {
  const s = clean(text).replace(PRICE_UNIT, "").trim();
  // Require an unambiguous integral amount; do not silently merge multiple written numbers.
  if (/\d+\s+\d{1,2}(?:\s|$)/u.test(s)) return null;
  const n = singleNumber(s);
  return n !== null && Number.isSafeInteger(n) && n > 0 && n <= 2_000_000 ? n : null;
}

/** Explicit mass unit required. The result is in kg, with no truck-size guess. */
export function spokenWeightKg(text: string): number | null {
  let s = clean(text);
  // Mixed mass utterances: explicit units in both parts, never infer a missing unit.
  const mixed =
    /^(.*?)\s*(?:طن|طون|tonnes?)\s*(?:و|et|\+)\s*(.*?)\s*(?:كيلوغرام(?:ات)?|كيلو|كيلوات|كلغ|كغ|kg|kilos?|kilogrammes?)$/iu.exec(
      s,
    );
  if (mixed) {
    const whole = mixed[1]?.trim() ? singleNumber(mixed[1]) : 1;
    const remainder = singleNumber(mixed[2] ?? "");
    if (
      whole === null ||
      remainder === null ||
      !Number.isInteger(whole) ||
      !Number.isInteger(remainder) ||
      whole <= 0 ||
      remainder < 0 ||
      remainder >= 1000
    )
      return null;
    const kg = whole * 1000 + remainder;
    return kg <= 30000 ? kg : null;
  }
  // French half-ton expressions frequently occur in mixed Darija.
  s = s
    .replace(/\b(?:une demi[ -]tonne|demi[ -]tonne)$/iu, "نص طن")
    .replace(/\b(tonnes?)\s+et\s+demie?$/iu, "$1 ونص")
    .replace(/^une tonne(?![\p{L}])/iu, "طن");
  if (/^(?:ربع)\s+(?:طن|طون|tonne)$/iu.test(s)) return 250;
  if (/^(?:ثلاثة أرباع|تلاتة رباع)\s+(?:طن|طون|tonne)$/iu.test(s)) return 750;
  // Darija dual and common fractional forms. Keep the decimal exact.
  if (/^(?:طنين|طنان)$/u.test(s)) return 2000;
  if (/^(?:نص|نصف)\s+(?:طن|طون|tonne)$/iu.test(s)) return 500;
  if (/^(?:طن|طون|tonne)\s+(?:و\s*)?(?:نص|نصف)$/iu.test(s)) return 1500;
  const afterHalf = /^(.*?)\s+(?:طن|طون|tonnes?)\s+(?:و\s*)?(?:نص|نصف)$/iu.exec(s);
  if (afterHalf?.[1]) {
    const whole = singleNumber(afterHalf[1]);
    const kg = whole === null ? 0 : (whole + 0.5) * 1000;
    return Number.isSafeInteger(kg) && kg > 0 && kg <= 30000 ? kg : null;
  }
  let multiplier = 0;
  if (KG_UNIT.test(s)) {
    multiplier = 1;
    s = s.replace(KG_UNIT, "").trim();
  } else if (TON_UNIT.test(s)) {
    multiplier = 1000;
    s = s.replace(TON_UNIT, "").trim();
  } else return null;
  if (!s && multiplier === 1000) return 1000;
  let extra = 0;
  if (multiplier === 1000 && /\s+(?:و\s*)?(?:نص|نصف)$/u.test(s)) {
    extra = 0.5;
    s = s.replace(/\s+(?:و\s*)?(?:نص|نصف)$/u, "");
  }
  const value = singleNumber(s);
  if (value === null) return null;
  const kg = (value + extra) * multiplier;
  return Number.isSafeInteger(kg) && kg > 0 && kg <= 30000 ? kg : null;
}
