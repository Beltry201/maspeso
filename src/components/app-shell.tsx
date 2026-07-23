import type { ReactNode } from "react";

type Props = {
  rail: ReactNode;
  /** Panel del agente dockeado (solo desktop, cuando está abierto). */
  agent?: ReactNode;
  /** Canvas ancho (Foto: composición de bloques); estrecho para vistas de lectura. */
  wide?: boolean;
  children: ReactNode;
};

/** Shell desktop: rail | canvas | agente. El agente reflowea, no tapa. */
export function AppShell({ rail, agent, wide, children }: Props) {
  return (
    <div className="relative flex h-dvh overflow-hidden bg-background">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,rgba(15,110,86,0.08),transparent_50%),radial-gradient(ellipse_at_90%_10%,rgba(196,127,23,0.06),transparent_40%)] dark:bg-[radial-gradient(ellipse_at_20%_0%,rgba(42,155,120,0.12),transparent_50%),radial-gradient(ellipse_at_90%_10%,rgba(217,160,58,0.08),transparent_40%)]"
      />
      {rail}
      <main className="relative min-w-0 flex-1 overflow-y-auto">
        <div
          className={`mx-auto flex min-h-full w-full flex-col px-8 py-10 ${
            wide ? "max-w-6xl" : "max-w-2xl"
          }`}
        >
          {children}
        </div>
      </main>
      {agent}
    </div>
  );
}
