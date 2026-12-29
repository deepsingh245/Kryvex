import {
  DEFAULT_GENERATOR_OPTIONS,
  generatePassword,
} from "@kryvex/password-generator";

export interface SuggestionOptions {
  /** The field's own limit, if the site declares one. */
  maxLength?: number | undefined;
  symbols: boolean;
}

/**
 * A strong password that also passes the usual site rules. A random draw can
 * miss a digit or an uppercase letter by chance (about one in ten for digits
 * at this length), so draws are repeated until every kind is present. That
 * keeps all acceptable passwords equally likely.
 */
export function suggestPassword({
  maxLength,
  symbols,
}: SuggestionOptions): string {
  const length = Math.max(
    8,
    Math.min(DEFAULT_GENERATOR_OPTIONS.length, maxLength ?? Infinity),
  );
  const required = [
    /[a-z]/,
    /[A-Z]/,
    /\d/,
    ...(symbols ? [/[^a-zA-Z\d]/] : []),
  ];
  let password: string;
  do {
    password = generatePassword({
      ...DEFAULT_GENERATOR_OPTIONS,
      length,
      includeSymbols: symbols,
      excludeAmbiguous: true,
    });
  } while (!required.every((kind) => kind.test(password)));
  return password;
}
