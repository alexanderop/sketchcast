import * as Schema from "effect/Schema";

import { de } from "./de.ts";
import { en, type Texts } from "./en.ts";

export type { Texts } from "./en.ts";

const CATALOGS = { en, de };

export const LANGUAGES = Object.keys(CATALOGS) as ReadonlyArray<keyof typeof CATALOGS>;
export const Language = Schema.Literals(LANGUAGES);
export type Language = typeof Language.Type;

const TEXTS = Object.fromEntries(
  LANGUAGES.map((language) => [language, { ...en, ...CATALOGS[language] }]),
) as Readonly<Record<Language, Texts>>;

export const textsOf = (language: Language): Texts => TEXTS[language];
