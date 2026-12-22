import { describe, expect, it } from "vitest";
import { spokenNameValue, spokenPriceMad, spokenWeightKg } from "./voice-field-values";
import { searchPlaces } from "./hamoula-cities";

describe("Darija field isolation", () => {
  it.each([
    ["ألف وخمسمية درهم", 1500],
    ["جوج آلاف درهم", 2000],
    ["مية وخمسين درهم", 150],
    ["١٢٠٠ درهم", 1200],
    ["1 500 MAD", 1500],
    ["mille cinq cents dirhams", 1500],
    ["300 DH", 300],
    ["ثمن 800 درهم", 800],
    ["خمس مية درهم", 500],
    ["ربع مية درهم", 400],
  ])("price: %s", (spoken, expected) => expect(spokenPriceMad(spoken)).toBe(expected));
  it.each([
    "جوج طن",
    "500 كيلو",
    "الرباط 500 درهم",
    "600 أو 700 درهم",
    "100 ريال",
    "100 سنتيم",
    "0600000009",
    "0",
    "12 34",
    "12.5 MAD",
  ])("reject unrelated/ambiguous price: %s", (spoken) => expect(spokenPriceMad(spoken)).toBeNull());
  it.each([
    ["جوج طن", 2000],
    ["نص طن", 500],
    ["طن ونص", 1500],
    ["طنين", 2000],
    ["1.5 طن", 1500],
    ["١٫٥ طن", 1500],
    ["1,5 tonne", 1500],
    ["خمسمية كيلو", 500],
    ["750 كيلوغرام", 750],
    ["deux tonnes", 2000],
    ["20 طن", 20000],
    ["30 طن", 30000],
    ["جوج طن ونص", 2500],
    ["جوج طن و500 كيلو", 2500],
    ["طن و250 كيلو", 1250],
    ["طن وربع مية كيلو", 1400],
    ["2 tonnes et 350 kg", 2350],
    ["deux tonnes et demie", 2500],
    ["une tonne et demie", 1500],
    ["demi-tonne", 500],
    ["ربع طن", 250],
    ["ثلاثة أرباع طن", 750],
  ])("weight: %s", (spoken, expected) => expect(spokenWeightKg(spoken)).toBe(expected));
  it.each([
    "1500 درهم",
    "300",
    "31 طن",
    "0 كيلو",
    "700 كيلو أو 800 كيلو",
    "0600000009 كيلو",
    "2 طن و1500 كيلو",
    "30 طن و500 كيلو",
    "2 طن و500 درهم",
  ])("reject unrelated or invalid weight: %s", (spoken) =>
    expect(spokenWeightKg(spoken)).toBeNull(),
  );
  it.each([
    ["سميتي محمد العلوي", "محمد العلوي"],
    ["Saïd El-Mourabit", "Saïd El-Mourabit"],
    ["عبد الله بن عمر", "عبد الله بن عمر"],
  ])("keeps name spelling: %s", (spoken, expected) =>
    expect(spokenNameValue(spoken)).toBe(expected),
  );
  it.each(["123", "محمد 123", "", "مراكش 1200 درهم"])("reject invalid name: %s", (spoken) =>
    expect(spokenNameValue(spoken)).toBeNull(),
  );
  it.each([
    ["كازا", "الدار البيضاء"],
    ["Casablanca", "الدار البيضاء"],
    ["Meknes", "مكناس"],
    ["طنجة", "طنجة"],
    ["عين السبع", "الدار البيضاء - عين السبع"],
  ])("place alias: %s", (spoken, expected) =>
    expect(searchPlaces(spoken).some((c) => c.label === expected)).toBe(true),
  );
});
