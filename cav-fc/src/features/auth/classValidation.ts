// Valori ammessi per la classe (specifica sezioni 5.3 e 6.4).
// Il controllo definitivo avviene anche nel database.
export const CLASS_YEARS = [1, 2, 3, 4, 5] as const;
export const CLASS_SECTIONS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;

export type ClassYear = (typeof CLASS_YEARS)[number];
export type ClassSection = (typeof CLASS_SECTIONS)[number];

export function isClassYear(value: unknown): value is ClassYear {
  return typeof value === 'number' && (CLASS_YEARS as readonly number[]).includes(value);
}

export function isClassSection(value: unknown): value is ClassSection {
  return typeof value === 'string' && (CLASS_SECTIONS as readonly string[]).includes(value);
}

export function formatClass(year: ClassYear, section: ClassSection): string {
  return `${year}${section}`;
}
