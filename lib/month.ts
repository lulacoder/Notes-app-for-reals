/** The month in UTC, such as "2026-12". Free questions are counted by it. */
export function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}
