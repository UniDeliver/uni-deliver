export function formatLkr(cents: number): string {
  const rupees = cents / 100;
  return `LKR ${rupees.toLocaleString('en-LK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}
