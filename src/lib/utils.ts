export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export function createTurnId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function highlightImportantText(text: string) {
  return text.split(/(\+?\d[\d\s().-]{3,}\d|\$\s?\d+(?:[.,]\d+)?|\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b)/g);
}
