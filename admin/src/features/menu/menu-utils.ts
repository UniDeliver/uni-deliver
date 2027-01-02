export function parseLkrCents(value: string): number | null {
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;

  const rupees = Number(match[1]);
  const cents = Number((match[2] ?? '').padEnd(2, '0'));
  const total = rupees * 100 + cents;
  return Number.isSafeInteger(total) && total > 0 ? total : null;
}

export function formatLkrCents(amount: number): string {
  const rupees = Math.floor(amount / 100);
  const cents = String(amount % 100).padStart(2, '0');
  return `LKR ${rupees.toLocaleString('en-LK')}.${cents}`;
}

export function lkrInputValue(amount: number): string {
  const rupees = Math.floor(amount / 100);
  const cents = String(amount % 100).padStart(2, '0');
  return `${rupees}.${cents}`;
}
