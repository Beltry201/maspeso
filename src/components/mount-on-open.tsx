import { Suspense, useState, type ReactNode } from "react";

/**
 * Monta un modal la primera vez que se abre y lo deja montado, para no pagar
 * su costo al arrancar ni perder la animación de cierre.
 */
export function MountOnOpen({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened ? <Suspense fallback={null}>{children}</Suspense> : null;
}
