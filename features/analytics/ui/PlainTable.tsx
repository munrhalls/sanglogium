import type { ReactNode } from "react";

const FIRST = "py-2 pr-2 text-left font-normal sm:pr-4";
const REST = "py-2 pl-2 text-right tabular-nums sm:pl-4";

export function PlainTable({
  head,
  rows,
  empty,
}: {
  head: string[];
  rows: { key: string; cells: ReactNode[] }[];
  empty: string;
}) {
  if (rows.length === 0) return <p className="mt-2 text-sm">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="mt-2 w-full border-collapse text-sm">
        <thead>
          <tr className="border-b">
            {head.map((h, i) => (
              <th key={i} scope="col" className={i === 0 ? FIRST : REST}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-b">
              {r.cells.map((c, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className={FIRST}>
                    {c}
                  </th>
                ) : (
                  <td key={i} className={REST}>
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
