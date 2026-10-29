import Link from "next/link";
import { cx } from "../ui/cx";
import { formatCompactCurrency, formatRate, formatWholeCurrency, moneyChangeNote, type ManagementCategory } from "./gestao-data";

const NUMBER = "py-[11px] text-right font-mono text-[13px]";
const HEAD = "py-2 text-xs font-medium text-fg-3";

/** Por categoria: ocupação, diária média contra o mês anterior, RevPAR e receita com barra proporcional à maior. */
export default function CategoryTable({ categories }: { categories: ManagementCategory[] }) {
  const highest = Math.max(0, ...categories.map((category) => category.revenue));

  return (
    <section aria-labelledby="por-categoria" className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="por-categoria" className="m-0 text-[15px] font-semibold">Por categoria</h2>
        <Link href="/categoria" className="text-[13px] text-fg-3 underline-offset-4 hover:text-accent">Ajustar tarifas</Link>
      </div>
      {categories.length === 0 ? (
        <p className="m-0 text-[13px] text-fg-3">Nenhuma categoria com quartos em operação.</p>
      ) : (
        <div className="overflow-x-auto min-[1200px]:overflow-visible">
          <table className="w-full min-w-[520px] border-collapse">
            <thead>
              <tr>
                <th scope="col" className={cx(HEAD, "text-left")}>Categoria</th>
                <th scope="col" className={cx(HEAD, "text-right")}>Ocupação</th>
                <th scope="col" className={cx(HEAD, "text-right")}>Diária média</th>
                <th scope="col" className={cx(HEAD, "text-right")}>RevPAR</th>
                <th scope="col" className={cx(HEAD, "pl-7 text-left")}>Receita</th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => {
                const change = moneyChangeNote(category.averageDailyRateChange);
                const share = highest > 0 ? (category.revenue / highest) * 100 : 0;
                return (
                  <tr key={category.id} className="border-t border-rule">
                    <th scope="row" className="py-[11px] text-left font-medium">
                      {category.name} <span className="text-xs font-normal text-fg-3">{category.rooms} {category.rooms === 1 ? "quarto" : "quartos"}</span>
                    </th>
                    <td className={NUMBER}>{formatRate(category.occupancy)}</td>
                    <td className={NUMBER}>
                      {category.averageDailyRate === null ? "—" : formatWholeCurrency(category.averageDailyRate)}
                      {change && (
                        <span className={cx("ml-1.5", change.startsWith("−") ? "text-danger" : "text-accent")} title="Contra o mês anterior">{change}</span>
                      )}
                    </td>
                    <td className={NUMBER}>{category.revpar === null ? "—" : formatWholeCurrency(category.revpar)}</td>
                    <td className="w-[34%] py-[11px] pl-7">
                      <span className="flex items-center gap-2.5">
                        <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-[3px] bg-muted">
                          <span className="block h-full bg-accent" style={{ width: `${share}%` }} />
                        </span>
                        <span className="w-[88px] whitespace-nowrap text-right font-mono text-[13px]" title={formatWholeCurrency(category.revenue)}>
                          {formatCompactCurrency(category.revenue)}
                        </span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
