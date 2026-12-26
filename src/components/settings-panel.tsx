import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  CONNECTION_DEFS,
  getConnectionSecrets,
  isConnectionConfigured,
  saveConnectionSecrets,
  type ConnectionId,
  type ConnectionSecrets,
} from "@/lib/agent";
import {
  exportAnalyticsSnapshot,
  getInstallId,
} from "@/lib/analytics";
import {
  exportDiagnosticPack,
  openDiagnosticsExportsFolder,
} from "@/lib/diagnostics";
import { EmailBankSection } from "@/components/email-bank-section";
import { LLM_KEY_LINKS } from "@/lib/chat-blocks";
import { getAppVersion } from "@/lib/app-version";
import { factoryReset } from "@/lib/factory-reset";
import {
  formatReleaseDate,
  notesForVersion,
  recentReleaseNotes,
} from "@/lib/release-notes";
import {
  checkForAppUpdate,
  downloadAndInstallUpdate,
} from "@/lib/updater";
import type { Update } from "@tauri-apps/plugin-updater";
import { loadProfile, updateProfilePersona } from "@/lib/ledger";
import {
  loadThemePreference,
  saveThemePreference,
  type ThemePreference,
} from "@/lib/theme";
import {
  loadNotificationPrefs,
  saveNotificationPrefs,
  sendOsNotification,
  type AlertKind,
  type KindChannelPref,
  type NotificationPrefs,
} from "@/lib/alerts";
import type { AgentTone, ProfileActivity } from "@/lib/types";
import { isMacPlatform } from "@/lib/shortcuts";
import { cn } from "@/lib/utils";

export type SettingsSection =
  | "general"
  | "you"
  | "notifications"
  | "connections"
  | "integrations"
  | "feedback"
  | "danger";

const SECTIONS: { id: SettingsSection; label: string }[] = [
  { id: "general", label: "General" },
  { id: "you", label: "Tú" },
  { id: "notifications", label: "Avisos" },
  { id: "connections", label: "Modelos LLM" },
  { id: "integrations", label: "Integraciones" },
  { id: "feedback", label: "Feedback" },
  { id: "danger", label: "Zona de peligro" },
];

const ACTIVITY_OPTIONS: { value: ProfileActivity; label: string }[] = [
  { value: "study", label: "Estudiando" },
  { value: "first_job", label: "Primer empleo" },
  { value: "stable_job", label: "Trabajo estable" },
  { value: "freelance", label: "Freelance" },
  { value: "other", label: "Otra" },
];

const TONE_OPTIONS: { value: AgentTone; label: string; hint: string }[] = [
  { value: "direct", label: "Directo", hint: "Sin rodeos" },
  { value: "balanced", label: "Equilibrado", hint: "Claro y cercano" },
  { value: "soft", label: "Suave", hint: "Más motivador" },
];

const INTENTION_CHIPS = [
  "Quiero salir de deudas",
  "Estoy ahorrando para…",
  "Sé directo conmigo",
  "Sé un poco más suave",
  "Mi ingreso es irregular",
  "Apoyo a mi familia",
];

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sección al abrir (p.ej. connections desde el agente). */
  initialSection?: SettingsSection;
  onSaved?: () => void;
};

export function SettingsPanel({
  open,
  onOpenChange,
  initialSection = "general",
  onSaved,
}: Props) {
  const [section, setSection] = useState<SettingsSection>(initialSection);

  useEffect(() => {
    if (open) setSection(initialSection);
  }, [open, initialSection]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 border-l border-border bg-background p-0 sm:max-w-xl"
      >
        <SheetHeader className="shrink-0 border-b border-border px-5 py-4 text-left">
          <SheetTitle className="font-display text-lg">Ajustes</SheetTitle>
          <SheetDescription>
            Preferencias locales. Tu plata y tus keys se quedan en esta máquina.
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1">
          <nav
            aria-label="Secciones de ajustes"
            className="flex w-36 shrink-0 flex-col gap-0.5 border-r border-border p-2"
          >
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className={cn(
                  "rounded-md px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  section === s.id
                    ? "bg-primary/10 font-medium text-primary"
                    : "text-muted-foreground hover:bg-card hover:text-foreground",
                  s.id === "danger" && section !== s.id && "text-destructive/80",
                )}
              >
                {s.label}
              </button>
            ))}
          </nav>

          <ScrollArea className="min-h-0 flex-1">
            <div className="px-5 py-4">
              {section === "general" && <GeneralSection />}
              {section === "you" && <YouSection />}
              {section === "notifications" && <NotificationsSection />}
              {section === "connections" && (
                <LlmModelsSection onSaved={onSaved} />
              )}
              {section === "integrations" && (
                <IntegrationsSection onSaved={onSaved} />
              )}
              {section === "feedback" && <FeedbackSection />}
              {section === "danger" && (
                <DangerSection onResetDone={() => onOpenChange(false)} />
              )}
            </div>
          </ScrollArea>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function GeneralSection() {
  const [theme, setTheme] = useState<ThemePreference>(() =>
    loadThemePreference(),
  );
  const [version, setVersion] = useState<string>("…");
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState<Update | null>(null);
  const [pendingVersion, setPendingVersion] = useState<string | null>(null);

  useEffect(() => {
    void getAppVersion().then(setVersion);
  }, []);

  async function handleCheckUpdate() {
    setUpdateBusy(true);
    setUpdateStatus(null);
    setPendingUpdate(null);
    setPendingVersion(null);
    const result = await checkForAppUpdate();
    if (result.status === "unavailable") {
      setUpdateStatus("Solo disponible en la app de escritorio.");
      setUpdateBusy(false);
      return;
    }
    if (result.status === "up_to_date") {
      setUpdateStatus("Ya estás al día.");
      setUpdateBusy(false);
      return;
    }
    if (result.status === "error") {
      setUpdateStatus(result.message);
      setUpdateBusy(false);
      return;
    }
    // Mostrar notas antes de instalar (no descargar a ciegas).
    setPendingUpdate(result.update);
    setPendingVersion(result.version);
    setUpdateStatus(`Hay una versión nueva: ${result.version}.`);
    setUpdateBusy(false);
  }

  async function handleInstallPending() {
    if (!pendingUpdate || !pendingVersion) return;
    setUpdateBusy(true);
    setUpdateStatus(`Descargando ${pendingVersion}…`);
    const installed = await downloadAndInstallUpdate(pendingUpdate);
    if (installed.status === "error") {
      setUpdateStatus(installed.message);
      setUpdateBusy(false);
    }
  }

  const notes = recentReleaseNotes(6);
  const pendingNotes = pendingVersion
    ? notesForVersion(pendingVersion)
    : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Label className="text-xs">Apariencia</Label>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { value: "system", label: "Sistema" },
              { value: "light", label: "Claro" },
              { value: "dark", label: "Oscuro" },
            ] as const
          ).map((opt) => (
            <Button
              key={opt.value}
              type="button"
              size="sm"
              variant={theme === opt.value ? "default" : "outline"}
              onClick={() => {
                setTheme(opt.value);
                saveThemePreference(opt.value);
              }}
            >
              {opt.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label className="text-xs">Idioma</Label>
        <p className="text-sm text-foreground">Español (Colombia)</p>
        <p className="text-xs text-muted-foreground">
          Por ahora la app y el agente hablan solo en español colombiano.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Label className="text-xs">Versión</Label>
        <p className="font-mono text-sm text-foreground">{version}</p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="w-fit"
          disabled={updateBusy}
          onClick={() => void handleCheckUpdate()}
        >
          {/* Ancho fijo al texto más largo: evita que el botón cambie de tamaño
              al pasar a "Buscando…" (el resize animado deja artefactos en WKWebView). */}
          <span className="grid place-items-center">
            <span aria-hidden className="invisible col-start-1 row-start-1">
              Buscar actualización
            </span>
            <span className="col-start-1 row-start-1">
              {updateBusy && !pendingUpdate ? "Buscando…" : "Buscar actualización"}
            </span>
          </span>
        </Button>
        {updateStatus ? (
          <p className="text-xs text-muted-foreground">{updateStatus}</p>
        ) : null}
        {pendingUpdate && pendingVersion ? (
          <div className="flex flex-col gap-2 rounded-md border border-border bg-card/40 p-3">
            <p className="text-xs font-medium text-foreground">
              Novedades de {pendingVersion}
            </p>
            {pendingNotes ? (
              <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                {pendingNotes.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            ) : pendingUpdate.body ? (
              <p className="whitespace-pre-wrap text-xs text-muted-foreground">
                {pendingUpdate.body.slice(0, 480)}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Se actualiza en esta instalación. Tus datos se quedan en la
                máquina.
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                disabled={updateBusy}
                onClick={() => void handleInstallPending()}
              >
                {updateBusy ? "Actualizando…" : "Instalar y reiniciar"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={updateBusy}
                onClick={() => {
                  setPendingUpdate(null);
                  setPendingVersion(null);
                  setUpdateStatus(null);
                }}
              >
                Después
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 border-t border-border pt-4">
        <div className="flex flex-col gap-1">
          <Label className="text-xs">Novedades</Label>
          <p className="text-xs text-muted-foreground">
            Qué se añadió o corrigió en cada versión.
          </p>
        </div>
        <ul className="flex flex-col gap-4">
          {notes.map((n) => (
            <li key={n.version} className="flex flex-col gap-1.5">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-sm text-foreground">
                  {n.version}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatReleaseDate(n.date)}
                </span>
                {version === n.version ? (
                  <span className="text-[10px] uppercase tracking-wide text-primary">
                    actual
                  </span>
                ) : null}
              </div>
              <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                {n.highlights.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const KIND_LABELS: { kind: AlertKind; label: string; hint: string }[] = [
  {
    kind: "payment_due",
    label: "Próximos pagos",
    hint: "TC, deudas y suscripciones con fecha",
  },
  {
    kind: "intercept_pending",
    label: "Movimientos por correo",
    hint: "Cuando llega una alerta bancaria",
  },
  {
    kind: "obligation_digest",
    label: "Resumen semanal",
    hint: "Lunes: qué toca pagar",
  },
  {
    kind: "balance_stale",
    label: "Saldos viejos",
    hint: "Cuentas sin actualizar hace un mes",
  },
  {
    kind: "balance_confirm",
    label: "Confirmar saldo",
    hint: "Tras registrar movimientos",
  },
];

function NotificationsSection() {
  const [prefs, setPrefs] = useState<NotificationPrefs>(() =>
    loadNotificationPrefs(),
  );
  const [permMsg, setPermMsg] = useState<string | null>(null);

  function patch(next: NotificationPrefs) {
    setPrefs(next);
    saveNotificationPrefs(next);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-muted-foreground leading-relaxed">
          Avisos en tu equipo para pagos y movimientos. Tus datos no salen de
          esta máquina.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Label className="text-xs">
          {isMacPlatform() ? "Notification Center" : "Notificaciones del sistema"}
        </Label>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={prefs.masterOs ? "default" : "outline"}
            onClick={() => patch({ ...prefs, masterOs: true })}
          >
            Activados
          </Button>
          <Button
            type="button"
            size="sm"
            variant={!prefs.masterOs ? "default" : "outline"}
            onClick={() => patch({ ...prefs, masterOs: false })}
          >
            Solo en la app
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <Label className="text-xs">Por tipo</Label>
        {KIND_LABELS.map((row) => (
          <div key={row.kind} className="flex flex-col gap-1.5">
            <p className="text-sm font-medium">{row.label}</p>
            <p className="text-xs text-muted-foreground">{row.hint}</p>
            <Select
              value={prefs.kind[row.kind]}
              onValueChange={(v) =>
                patch({
                  ...prefs,
                  kind: {
                    ...prefs.kind,
                    [row.kind]: v as KindChannelPref,
                  },
                })
              }
            >
              <SelectTrigger className="w-full max-w-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="os">
                  App + {isMacPlatform() ? "Mac" : "sistema"}
                </SelectItem>
                <SelectItem value="in_app">Solo en la app</SelectItem>
                <SelectItem value="off">Apagado</SelectItem>
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <Label className="text-xs">Horas quietas</Label>
        <p className="text-xs text-muted-foreground">
          Sin avisos del sistema de {prefs.quietHoursStart} a{" "}
          {prefs.quietHoursEnd} (Bogotá).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="time"
            className="w-32"
            value={prefs.quietHoursStart}
            onChange={(e) =>
              patch({ ...prefs, quietHoursStart: e.target.value || "21:00" })
            }
          />
          <span className="text-xs text-muted-foreground">a</span>
          <Input
            type="time"
            className="w-32"
            value={prefs.quietHoursEnd}
            onChange={(e) =>
              patch({ ...prefs, quietHoursEnd: e.target.value || "08:00" })
            }
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-fit"
          onClick={() => {
            void (async () => {
              setPermMsg("Enviando…");
              const result = await sendOsNotification({
                id: "test",
                kind: "obligation_digest",
                status: "active",
                priority: "normal",
                title: "Maspeso",
                body: "Así se ven los avisos. Tranquilo: es solo una prueba.",
                payload: { route: "foto" },
                dedupeKey: "test",
                firesAt: new Date().toISOString(),
                expiresAt: null,
                createdAt: new Date().toISOString(),
                resolvedAt: null,
              });
              if (!result.ok) {
                setPermMsg(result.error ?? "No se pudo enviar.");
                return;
              }
              if (result.viaOsascript) {
                setPermMsg(
                  "Enviado por el sistema (modo desarrollo). Deberías oír “Glass” y ver el banner unos segundos. Si no, revisa Enfoque / No molestar.",
                );
              } else {
                setPermMsg(
                  "Enviado como Maspeso. Si no ves el banner, Centro de notificaciones (esquina superior derecha) o Ajustes → Notificaciones → Maspeso.",
                );
              }
            })();
          }}
        >
          Probar aviso
        </Button>
        {permMsg && (
          <p className="text-xs text-muted-foreground leading-relaxed">
            {permMsg}
          </p>
        )}
        <div
          className="mt-1 rounded-lg border border-border bg-card px-3 py-2.5 shadow-sm"
          aria-hidden={permMsg == null}
        >
          <p className="text-[11px] font-medium text-muted-foreground">
            Vista previa (en la app)
          </p>
          <p className="mt-1 text-sm font-medium text-foreground">Maspeso</p>
          <p className="text-xs text-muted-foreground">
            Así se ven los avisos. Tranquilo: es solo una prueba.
          </p>
        </div>
      </div>
    </div>
  );
}

function YouSection() {
  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [activity, setActivity] = useState<ProfileActivity | "">("");
  const [profession, setProfession] = useState("");
  const [intention, setIntention] = useState("");
  const [tone, setTone] = useState<AgentTone | "">("");
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadProfile()
      .then((p) => {
        if (cancelled) return;
        setName(p.displayName ?? "");
        setAge(p.age != null ? String(p.age) : "");
        setActivity(p.activity ?? "");
        setProfession(p.profession ?? "");
        setIntention(p.intention ?? "");
        setTone(p.agentTone ?? "");
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function appendChip(chip: string) {
    setIntention((prev) => {
      const t = prev.trim();
      if (!t) return chip;
      if (t.includes(chip)) return t;
      return `${t}${t.endsWith(".") || t.endsWith("…") ? " " : ". "}${chip}`;
    });
  }

  async function save() {
    setBusy(true);
    setStatus(null);
    try {
      const ageNum = age.trim() === "" ? null : Number.parseInt(age, 10);
      if (ageNum != null && (Number.isNaN(ageNum) || ageNum < 13 || ageNum > 120)) {
        setStatus("Edad entre 13 y 120, o déjala vacía.");
        return;
      }
      await updateProfilePersona({
        displayName: name.trim() || null,
        age: ageNum,
        activity: activity || null,
        profession: profession.trim() || null,
        intention: intention.trim() || null,
        agentTone: tone || null,
      });
      setStatus("Guardado");
      window.setTimeout(() => setStatus(null), 1500);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "No pude guardar.");
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) {
    return <p className="text-sm text-muted-foreground">Cargando…</p>;
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-xs leading-relaxed text-muted-foreground">
        Contexto para el agente — opcional. No es un formulario financiero.
      </p>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="settings-name" className="text-xs">
          Nombre
        </Label>
        <Input
          id="settings-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Cómo te llamamos"
          className="bg-card"
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="settings-age" className="text-xs">
            Edad
          </Label>
          <Input
            id="settings-age"
            inputMode="numeric"
            value={age}
            onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))}
            placeholder="25"
            className="bg-card"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label className="text-xs">Actividad</Label>
          <Select
            value={activity || undefined}
            onValueChange={(v) => setActivity(v as ProfileActivity)}
          >
            <SelectTrigger className="w-full bg-card">
              <SelectValue placeholder="Elegir…" />
            </SelectTrigger>
            <SelectContent>
              {ACTIVITY_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="settings-profession" className="text-xs">
          Profesión / ocupación
        </Label>
        <Input
          id="settings-profession"
          value={profession}
          onChange={(e) => setProfession(e.target.value)}
          placeholder="Ej. diseño, ingeniería, ventas"
          className="bg-card"
        />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="settings-intention" className="text-xs">
          Carta al agente
        </Label>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Qué quieres lograr y cómo quieres que te hable. Un párrafo basta.
        </p>
        <Textarea
          id="settings-intention"
          value={intention}
          onChange={(e) => setIntention(e.target.value)}
          placeholder="Ej. Quiero salir de la tarjeta antes de 2027. Sé directo. Ingreso irregular; apoyo en casa."
          rows={5}
          className="bg-card"
        />
        <div className="flex flex-wrap gap-1.5">
          {INTENTION_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => appendChip(chip)}
              className="rounded-md border border-border bg-card px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label className="text-xs">Tono</Label>
        <p className="text-xs text-muted-foreground">
          Calibra el lenguaje. El agente sigue siendo crítico con la plata, no
          contigo.
        </p>
        <div className="flex flex-wrap gap-2">
          {TONE_OPTIONS.map((opt) => (
            <Button
              key={opt.value}
              type="button"
              size="sm"
              variant={tone === opt.value ? "default" : "outline"}
              onClick={() =>
                setTone((prev) => (prev === opt.value ? "" : opt.value))
              }
              title={opt.hint}
            >
              {opt.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2 pt-1">
        <Button type="button" size="sm" disabled={busy} onClick={() => void save()}>
          {busy ? "Guardando…" : "Guardar"}
        </Button>
        {status && (
          <span className="text-xs text-muted-foreground">{status}</span>
        )}
      </div>
    </div>
  );
}

function LlmModelsSection({ onSaved }: { onSaved?: () => void }) {
  const llmDefs = CONNECTION_DEFS.filter((d) => d.kind === "llm");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 rounded-lg border border-border/80 bg-card/40 px-3 py-2.5">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Una <strong className="font-medium text-foreground">API key</strong> es
          la clave que te da el proveedor de IA. La pegas aquí y queda solo en
          esta máquina — tu plata no se sube con ella.
        </p>
        <ul className="flex flex-col gap-1 text-[12px]">
          {LLM_KEY_LINKS.map((l) => (
            <li key={l.id}>
              <a
                href={l.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
              >
                Crear key · {l.label}
                <ExternalLink className="size-3 opacity-70" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      </div>
      {llmDefs.map((def) => (
        <ConnectionForm
          key={def.id}
          id={def.id}
          label={def.label}
          description={def.description}
          keyHint={def.keyHint}
          hasBaseUrl={def.hasBaseUrl}
          hasDefaultModel={def.id === "custom_openai"}
          onSaved={onSaved}
        />
      ))}
    </div>
  );
}

function IntegrationsSection({ onSaved }: { onSaved?: () => void }) {
  const integrationDefs = CONNECTION_DEFS.filter((d) => d.kind === "integration");
  return (
    <div className="flex flex-col gap-6">
      <EmailBankSection onChanged={onSaved} />
      <div className="flex flex-col gap-6 border-t border-border pt-6">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Herramientas externas que el agente puede usar bajo demanda.
        </p>
      {integrationDefs.map((def) => (
        <ConnectionForm
          key={def.id}
          id={def.id}
          label={def.label}
          description={def.description}
          keyHint={def.keyHint}
          onSaved={onSaved}
        />
      ))}
      </div>
    </div>
  );
}

function FeedbackSection() {
  return <AnalyticsExportSection />;
}

function DangerSection({ onResetDone }: { onResetDone: () => void }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runReset() {
    setBusy(true);
    setError(null);
    try {
      await factoryReset();
      onResetDone();
      window.location.reload();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No pude borrar los datos.",
      );
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-foreground">Borrar todos mis datos</p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Elimina ingresos, deudas, metas, extractos, chat, API keys y
          preferencias de esta máquina. No se puede deshacer.
        </p>
        <Button
          type="button"
          size="sm"
          variant="destructive"
          className="mt-3 w-fit"
          onClick={() => setConfirmOpen(true)}
        >
          Borrar todo
        </Button>
      </div>

      <div className="flex flex-col gap-1 border-t border-border pt-5">
        <p className="text-sm font-medium text-foreground">Desinstalar</p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {isMacPlatform()
            ? "En macOS: arrastra Maspeso a la Papelera."
            : "En Windows: desinstala Maspeso desde Configuración → Aplicaciones, o usa el desinstalador del menú Inicio."}{" "}
          Si ya borraste los datos arriba, no queda ledger en el disco de la app.
        </p>
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar todos tus datos?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borra la foto, el chat, las keys y los extractos guardados. La
              app vuelve como recién instalada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              className={cn(
                "bg-destructive text-white hover:bg-destructive/90",
              )}
              onClick={(e) => {
                e.preventDefault();
                void runReset();
              }}
            >
              {busy ? "Borrando…" : "Sí, borrar todo"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AnalyticsExportSection() {
  const [installShort, setInstallShort] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getInstallId()
      .then((id) => setInstallShort(id.slice(0, 8)))
      .catch(() => setInstallShort(null));
  }, []);

  async function copyInstallId() {
    const id = await getInstallId();
    await navigator.clipboard.writeText(id);
    setStatus("Install ID copiado.");
  }

  async function handleExportDiagnostic() {
    setBusy(true);
    setStatus(null);
    try {
      const res = await exportDiagnosticPack();
      setStatus(`Exportado: ${res.fileName}`);
    } catch (err) {
      setStatus(
        err instanceof Error
          ? err.message
          : "No pude exportar el diagnóstico.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleExportAnalytics() {
    setBusy(true);
    setStatus(null);
    try {
      const res = await exportAnalyticsSnapshot();
      setStatus(`Exportado: ${res.fileName}`);
    } catch (err) {
      setStatus(
        err instanceof Error ? err.message : "No pude exportar analytics.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium text-foreground">
          Diagnóstico (beta)
        </p>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Incluye errores recientes y uso de la app. Sin montos ni chat. Pásalo
          por WhatsApp/USB.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label className="text-xs">Install ID</Label>
        <div className="flex items-center gap-2">
          <code className="rounded-md bg-card px-2 py-1.5 text-xs text-foreground">
            {installShort ?? "…"}
          </code>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => void copyInstallId()}
          >
            Copiar
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          disabled={busy}
          onClick={() => void handleExportDiagnostic()}
        >
          {busy ? "Exportando…" : "Exportar diagnóstico"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setStatus(null);
            void openDiagnosticsExportsFolder()
              .then(() => setStatus("Carpeta abierta."))
              .catch((err: unknown) =>
                setStatus(
                  err instanceof Error
                    ? err.message
                    : "No pude abrir la carpeta de exports.",
                ),
              );
          }}
        >
          Abrir carpeta
        </Button>
      </div>

      <div className="flex flex-col gap-1 border-t border-border pt-4">
        <p className="text-xs text-muted-foreground">
          Solo uso (clics y sesiones), sin logs de error.
        </p>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="w-fit"
          disabled={busy}
          onClick={() => void handleExportAnalytics()}
        >
          Exportar analytics
        </Button>
      </div>

      {status && (
        <p className="break-all text-xs text-muted-foreground">{status}</p>
      )}
    </div>
  );
}

function ConnectionForm({
  id,
  label,
  description,
  keyHint,
  hasBaseUrl,
  hasDefaultModel,
  onSaved,
}: {
  id: ConnectionId;
  label: string;
  description: string;
  keyHint: string;
  hasBaseUrl?: boolean;
  hasDefaultModel?: boolean;
  onSaved?: () => void;
}) {
  const [form, setForm] = useState<ConnectionSecrets>(() =>
    getConnectionSecrets(id),
  );
  const [savedFlash, setSavedFlash] = useState(false);
  const configured = isConnectionConfigured(id);

  useEffect(() => {
    setForm(getConnectionSecrets(id));
  }, [id]);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <span
          className={
            configured
              ? "text-[11px] text-primary"
              : "text-[11px] text-muted-foreground"
          }
        >
          {configured ? "Conectado" : "Sin key"}
        </span>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {description}
      </p>
      <div className="flex flex-col gap-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-key`} className="text-xs">
            Clave del modelo (API key)
          </Label>
          <Input
            id={`${id}-key`}
            type="password"
            autoComplete="off"
            placeholder={keyHint}
            value={form.apiKey}
            onChange={(e) =>
              setForm((f) => ({ ...f, apiKey: e.target.value }))
            }
            className="bg-card"
          />
          <p className="text-[11px] text-muted-foreground">
            Pégala tal cual la copiaste del proveedor. No la compartas.
          </p>
        </div>
        {hasBaseUrl && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-url`} className="text-xs">
              Base URL
            </Label>
            <Input
              id={`${id}-url`}
              placeholder="https://openrouter.ai/api/v1"
              value={form.baseUrl ?? ""}
              onChange={(e) =>
                setForm((f) => ({ ...f, baseUrl: e.target.value }))
              }
              className="bg-card"
            />
          </div>
        )}
        {hasDefaultModel && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-model`} className="text-xs">
              Modelo
            </Label>
            <Input
              id={`${id}-model`}
              placeholder="ej. llama-3.1-70b"
              value={form.defaultModel ?? ""}
              onChange={(e) =>
                setForm((f) => ({ ...f, defaultModel: e.target.value }))
              }
              className="bg-card"
            />
          </div>
        )}
        <div className="flex items-center gap-2 pt-0.5">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              saveConnectionSecrets(id, form);
              setSavedFlash(true);
              onSaved?.();
              window.setTimeout(() => setSavedFlash(false), 1500);
            }}
          >
            Guardar
          </Button>
          {configured && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                const cleared = { apiKey: "" };
                setForm(cleared);
                saveConnectionSecrets(id, cleared);
                onSaved?.();
              }}
            >
              Quitar
            </Button>
          )}
          {savedFlash && (
            <span className="text-xs text-muted-foreground">Guardado</span>
          )}
        </div>
      </div>
    </div>
  );
}
