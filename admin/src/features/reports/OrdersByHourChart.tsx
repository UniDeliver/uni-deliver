import { EmptyState, Table, Td } from '../../components/ui';

const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;
const hourRange = (h: number) => `${hourLabel(h)}–${hourLabel((h + 1) % 24)}`;
const orderCount = (n: number) => `${n} order${n === 1 ? '' : 's'}`;

/** Round top value for the axis (at least 2, always even), so the middle line is a whole number. */
function axisMax(peak: number): number {
  if (peak <= 10) return Math.max(2, Math.ceil(peak / 2) * 2);
  const step = 10 ** Math.floor(Math.log10(peak));
  return [1, 2, 4, 6, 8, 10].map(m => m * step).find(v => v >= peak)!;
}

/** Column chart of orders placed in each hour of the day (wireframe §1). `hours` has 24 counts. */
export function OrdersByHourChart({ hours }: { hours: number[] }) {
  const peak = Math.max(0, ...hours);
  if (peak === 0) return <EmptyState>No orders placed yet today</EmptyState>;
  const max = axisMax(peak);
  const busiest = hours.indexOf(peak);

  return (
    <div className="space-y-3">
      <div className="flex gap-2 pt-5" role="group" aria-label="Orders placed in each hour, Asia/Colombo time">
        <div aria-hidden="true" className="relative h-40 w-7 text-right text-[11px] tabular-nums text-ink-soft">
          {[max, max / 2, 0].map(v => (
            <span key={v} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(v / max) * 100}%` }}>
              {v}
            </span>
          ))}
        </div>
        <div className="flex-1 min-w-0">
          <div className="relative h-40">
            {[0, 50, 100].map(p => (
              <div key={p} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${p}%` }} />
            ))}
            <div className="absolute inset-0 flex">
              {hours.map((n, h) => (
                <div
                  key={h}
                  tabIndex={n ? 0 : undefined}
                  role={n ? 'img' : undefined}
                  aria-label={n ? `${hourRange(h)}: ${orderCount(n)}` : undefined}
                  className="group relative flex-1 h-full flex items-end justify-center px-px rounded"
                >
                  {n > 0 && (
                    <div className="w-full max-w-6 rounded-t bg-secondary group-hover:bg-brand group-focus:bg-brand" style={{ height: `${(n / max) * 100}%` }} />
                  )}
                  {h === busiest && (
                    <span
                      aria-hidden="true"
                      className="absolute left-1/2 -translate-x-1/2 pb-0.5 text-[11px] font-bold tabular-nums text-ink group-hover:hidden group-focus:hidden"
                      style={{ bottom: `${(n / max) * 100}%` }}
                    >
                      {n}
                    </span>
                  )}
                  <div
                    aria-hidden="true"
                    className={`hidden group-hover:block group-focus:block absolute z-10 mb-1 px-2.5 py-1.5 rounded-lg bg-card border border-line shadow-raised text-xs whitespace-nowrap pointer-events-none ${
                      h < 3 ? 'left-0' : h > 20 ? 'right-0' : 'left-1/2 -translate-x-1/2'
                    }`}
                    style={{ bottom: `${Math.min((n / max) * 100, 85)}%` }}
                  >
                    <span className="font-bold text-ink">{orderCount(n)}</span> <span className="text-ink-soft">{hourRange(h)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div aria-hidden="true" className="flex pt-1.5 text-[11px] tabular-nums text-ink-soft">
            {hours.map((_, h) => (
              <span key={h} className="flex-1 w-0 flex justify-center whitespace-nowrap">
                {h % 3 === 0 && hourLabel(h)}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="text-label">
        <summary className="cursor-pointer font-semibold text-secondary w-fit">Show as table</summary>
        <div className="mt-2 max-w-xs">
          <Table head={['Hour', 'Orders']} right={[1]}>
            {hours.map((n, h) =>
              n > 0 ? (
                <tr key={h}>
                  <Td>{hourRange(h)}</Td>
                  <Td className="tabular-nums text-right">{n}</Td>
                </tr>
              ) : null,
            )}
          </Table>
        </div>
      </details>
    </div>
  );
}
