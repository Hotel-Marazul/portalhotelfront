"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LogOut, MoreHorizontal } from "lucide-react";
import { navItemsFor } from "../../config/navigation";
import { displayNameFromEmail, initialsFromName, ROLE_LABELS, useCurrentUser } from "../../hooks/useCurrentUser";
import { useWhatsappWaiting } from "../../hooks/useWhatsappWaiting";
import Sheet from "../ui/Sheet";
import { cx } from "../ui/cx";
import { isActivePath, NAV_ICONS, useLogout } from "./nav-shared";

// As quatro telas do dia a dia ficam a um toque; o resto vai para "Mais".
const PRIMARY_KEYS = ["dashboard", "reservas", "hospedes", "whatsapp"];

/** Navegação do celular (abaixo de 768px). No computador quem navega é a Sidebar. */
export default function BottomNav() {
  const [moreOpen, setMoreOpen] = useState(false);
  const pathname = usePathname();
  const logout = useLogout();
  const { user } = useCurrentUser();
  const { count: whatsappCount } = useWhatsappWaiting();
  const name = user ? displayNameFromEmail(user.email) : "";

  const items = navItemsFor(user?.role);
  const primary = PRIMARY_KEYS.flatMap((key) => items.filter((item) => item.key === key));
  const more = items.filter((item) => !PRIMARY_KEYS.includes(item.key));
  const moreActive = more.some((item) => isActivePath(pathname, item.path));

  const tabClass = (active: boolean) => cx(
    "relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] no-underline transition-colors",
    active ? "font-medium text-accent-700" : "text-fg-3",
  );

  return (
    <>
      <nav
        aria-label="Navegação principal"
        className="fixed inset-x-0 bottom-0 z-[1200] flex border-t border-border-soft bg-bg pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {primary.map((item) => {
          const Icon = NAV_ICONS[item.key];
          const active = isActivePath(pathname, item.path);
          const waiting = item.key === "whatsapp" && whatsappCount > 0;
          return (
            <Link
              key={item.key}
              href={item.path}
              aria-current={active ? "page" : undefined}
              aria-label={waiting ? `${item.label}, ${whatsappCount} conversas aguardando` : undefined}
              className={tabClass(active)}
            >
              <span className="relative">
                {Icon && <Icon aria-hidden="true" className="size-5" />}
                {waiting && (
                  <span aria-hidden="true" className="absolute -top-1.5 left-3.5 rounded-full bg-accent px-1 font-mono text-[9px] leading-[14px] text-on-dark">
                    {whatsappCount}
                  </span>
                )}
              </span>
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
        <button type="button" onClick={() => setMoreOpen(true)} aria-haspopup="dialog" aria-expanded={moreOpen} className={tabClass(moreActive)}>
          <MoreHorizontal aria-hidden="true" className="size-5" />
          <span>Mais</span>
        </button>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen} title="Mais" closeLabel="Fechar menu">
        <div className="flex flex-col gap-1">
          {more.map((item) => {
            const Icon = NAV_ICONS[item.key];
            const active = isActivePath(pathname, item.path);
            return (
              <Link
                key={item.key}
                href={item.path}
                onClick={() => setMoreOpen(false)}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex min-h-12 items-center gap-3 rounded-block px-3 text-[15px] no-underline",
                  active ? "bg-accent-100 font-medium text-accent-700" : "text-fg hover:bg-muted",
                )}
              >
                {Icon && <Icon aria-hidden="true" className="size-5 text-fg-3" />}
                {item.label}
              </Link>
            );
          })}
        </div>

        <div className="mt-6 flex flex-col gap-3 border-t border-rule pt-4">
          {user && (
            <div className="flex items-center gap-3 px-3">
              <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-nav-active text-xs font-semibold">{initialsFromName(name)}</span>
              <span className="flex min-w-0 flex-col text-[13px]">
                <span className="truncate font-medium">{name}</span>
                <span className="text-fg-3">{ROLE_LABELS[user.role]}</span>
              </span>
            </div>
          )}
          <button type="button" onClick={() => void logout()} className="flex min-h-12 items-center gap-3 rounded-block px-3 text-[15px] text-fg-2 hover:bg-muted hover:text-fg">
            <LogOut aria-hidden="true" className="size-5" />
            Sair
          </button>
        </div>
      </Sheet>
    </>
  );
}
