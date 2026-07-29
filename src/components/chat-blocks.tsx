import { ExternalLink } from "lucide-react";
import {
  APP_PASSWORD_GUIDES,
  LLM_KEY_LINKS,
  detectMailAppPasswordProvider,
  type AppPasswordGuide,
  type ChatBlock,
  type FotoBuildBlock,
  type MailAppPasswordProvider,
  type SetupGuideBlock,
} from "@/lib/chat-blocks";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";

function ExtLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
    >
      {children}
      <ExternalLink className="size-3 opacity-70" aria-hidden />
    </a>
  );
}

function AppPasswordGuideCard({ guide }: { guide: AppPasswordGuide }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-medium text-foreground">{guide.title}</p>
      <ol className="list-decimal space-y-1 pl-4 text-[12px] leading-relaxed text-muted-foreground">
        {guide.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <ExtLink href={guide.url}>{guide.urlLabel}</ExtLink>
    </div>
  );
}

function LlmKeyGuide() {
  return (
    <div className="flex w-full max-w-[90%] flex-col gap-3 overflow-hidden rounded-xl border border-border bg-background px-3.5 py-3">
      <div>
        <p className="text-sm font-medium text-foreground">
          Qué es una API key
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
          Es una clave que te da el proveedor de IA (como una contraseña del
          modelo). La pegas en Maspeso y queda solo en esta máquina: tu plata no
          viaja con ella.
        </p>
      </div>
      <ol className="list-decimal space-y-1.5 pl-4 text-[12px] leading-relaxed text-muted-foreground">
        <li>
          Elige un proveedor abajo y crea una key (cuenta gratis o de pago).
        </li>
        <li>Cópiala → Ajustes → Conexiones → pégala → Guardar.</li>
        <li>Vuelve al chat y sigue (o toca “Ya conecté”).</li>
      </ol>
      <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5">
        <p className="text-[11px] tracking-wide text-muted-foreground uppercase">
          Crear key
        </p>
        <ul className="flex flex-col gap-1 text-[12px]">
          {LLM_KEY_LINKS.map((l) => (
            <li key={l.id}>
              <ExtLink href={l.url}>{l.label}</ExtLink>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function EmailAppPasswordGuide({ block }: { block: SetupGuideBlock }) {
  const focus =
    block.mailProvider && block.mailProvider !== "auto"
      ? block.mailProvider
      : null;
  const guides: MailAppPasswordProvider[] = focus
    ? [focus]
    : ["gmail", "outlook", "icloud"];

  return (
    <div className="flex w-full max-w-[90%] flex-col gap-3 overflow-hidden rounded-xl border border-border bg-background px-3.5 py-3">
      <div>
        <p className="text-sm font-medium text-foreground">
          Contraseña de aplicación
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
          No uses la contraseña con la que entras al correo. Los proveedores
          piden una clave especial de 16 caracteres solo para apps como
          Maspeso. Tu correo se lee en esta máquina.
        </p>
      </div>
      <div className="flex flex-col gap-4">
        {guides.map((id) => (
          <AppPasswordGuideCard key={id} guide={APP_PASSWORD_GUIDES[id]} />
        ))}
      </div>
    </div>
  );
}

function FotoBuildCard({ block }: { block: FotoBuildBlock }) {
  const currency = block.currency;
  const income = Math.max(block.incomeMinor, 0);
  const outRows = block.rows.filter((r) => r.kind !== "income");
  const outTotal = outRows.reduce((s, r) => s + r.amountMinor, 0);
  const free = block.freeMinor;
  const usedPct =
    income > 0 ? Math.min(100, Math.round((outTotal / income) * 100)) : 0;
  const freePct =
    income > 0 && free != null && free > 0
      ? Math.min(100, Math.round((free / income) * 100))
      : Math.max(0, 100 - usedPct);

  return (
    <div className="flex w-full max-w-[90%] flex-col gap-3 overflow-hidden rounded-xl border border-border bg-background px-3.5 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-foreground">Tu foto</p>
        {block.highlight && (
          <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-primary uppercase">
            + {block.highlight}
          </span>
        )}
      </div>

      {income > 0 && (
        <div className="flex flex-col gap-1.5">
          <div
            className="flex h-2.5 overflow-hidden rounded-full bg-muted"
            role="img"
            aria-label={`Obligaciones ${usedPct}%, libre ${freePct}%`}
          >
            <div
              className="bg-foreground/35 transition-[width] duration-500 ease-out"
              style={{ width: `${usedPct}%` }}
            />
            <div
              className="bg-primary transition-[width] duration-500 ease-out"
              style={{ width: `${freePct}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>Sale {usedPct}%</span>
            <span>Libre {freePct}%</span>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-0.5">
        {block.rows.map((row) => {
          const missing =
            row.kind === "debt" &&
            row.amountMinor === 0 &&
            block.debtsMissingMin.includes(row.label);
          return (
            <div
              key={`${row.kind}-${row.label}`}
              className="flex items-center justify-between gap-3 py-1 text-sm"
            >
              <span
                className={cn(
                  "min-w-0 truncate text-muted-foreground",
                  row.kind === "income" && "text-foreground",
                )}
              >
                {row.kind === "income" ? row.label : `− ${row.label}`}
                {missing && (
                  <span className="ml-1.5 text-[10px] text-muted-foreground">
                    sin cuota
                  </span>
                )}
              </span>
              <span
                className={cn(
                  "shrink-0 tabular-nums",
                  row.kind === "income"
                    ? "font-medium text-foreground"
                    : "text-muted-foreground",
                  missing && "text-muted-foreground/60",
                )}
              >
                {missing ? "—" : formatMoney(row.amountMinor, currency)}
              </span>
            </div>
          );
        })}
      </div>

      {free != null && (
        <div className="flex items-baseline justify-between gap-2 border-t border-border/60 pt-2.5">
          <span className="text-xs text-muted-foreground">
            {block.freeIncomplete ? "Libre (incompleto)" : "Libre este mes"}
          </span>
          <span
            className={cn(
              "tabular text-lg font-semibold tracking-tight",
              free < 0 ? "text-destructive" : "text-foreground",
            )}
          >
            {formatMoney(free, currency)}
          </span>
        </div>
      )}
    </div>
  );
}

/** Render de bloques del meta del mensaje (bajo la prosa del agente). */
export function ChatBlocks({ blocks }: { blocks: ChatBlock[] }) {
  if (blocks.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {blocks.map((block, i) => {
        if (block.type === "foto_build") {
          return <FotoBuildCard key={`foto-${i}`} block={block} />;
        }
        if (block.guide === "llm_key") {
          return <LlmKeyGuide key={`guide-${i}`} />;
        }
        return <EmailAppPasswordGuide key={`guide-${i}`} block={block} />;
      })}
    </div>
  );
}

/** Guía compacta para Integraciones (fuera del chat). */
export function EmailAppPasswordInline({ email }: { email: string }) {
  const provider = detectMailAppPasswordProvider(email);
  const guides: MailAppPasswordProvider[] =
    provider === "other"
      ? ["gmail", "outlook", "icloud"]
      : [provider];

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border/80 bg-card/40 px-3 py-2.5">
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        Necesitas una{" "}
        <strong className="font-medium text-foreground">
          contraseña de aplicación
        </strong>
        , no la de entrar al correo.
      </p>
      {guides.map((id) => {
        const g = APP_PASSWORD_GUIDES[id];
        return (
          <div key={id} className="flex flex-col gap-1">
            {guides.length > 1 && (
              <p className="text-[11px] font-medium text-foreground">
                {g.title}
              </p>
            )}
            <ExtLink href={g.url}>{g.urlLabel}</ExtLink>
          </div>
        );
      })}
    </div>
  );
}
