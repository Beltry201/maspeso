import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  CONNECTION_DEFS,
  getConnectionSecrets,
  isConnectionConfigured,
  saveConnectionSecrets,
  type ConnectionId,
  type ConnectionSecrets,
} from "@/lib/agent";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Avisa al padre para refrescar el picker de modelos. */
  onSaved?: () => void;
};

export function ConnectionsPanel({ open, onOpenChange, onSaved }: Props) {
  const llmDefs = CONNECTION_DEFS.filter((d) => d.kind === "llm");
  const integrationDefs = CONNECTION_DEFS.filter(
    (d) => d.kind === "integration",
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex h-full w-full flex-col gap-0 border-l border-border bg-background p-0 sm:max-w-md"
      >
        <SheetHeader className="shrink-0 border-b border-border px-5 py-4 text-left">
          <SheetTitle className="font-display text-lg">Conexiones</SheetTitle>
          <SheetDescription>
            API keys locales. Solo en esta máquina — no van al ledger en la
            nube.
          </SheetDescription>
        </SheetHeader>

        <Tabs defaultValue="llm" className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b border-border px-5 pt-3">
            <TabsList className="w-full">
              <TabsTrigger value="llm" className="flex-1">
                Modelos
              </TabsTrigger>
              <TabsTrigger value="integrations" className="flex-1">
                Integraciones
              </TabsTrigger>
            </TabsList>
          </div>

          <ScrollArea className="min-h-0 flex-1">
            <TabsContent value="llm" className="mt-0 px-5 py-4">
              <div className="flex flex-col gap-6">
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
            </TabsContent>

            <TabsContent value="integrations" className="mt-0 px-5 py-4">
              <div className="flex flex-col gap-6">
                {integrationDefs.map((def) =>
                  def.comingSoon ? (
                    <div key={def.id} className="flex flex-col gap-1">
                      <p className="text-sm font-medium text-foreground">
                        {def.label}
                      </p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {def.description}
                      </p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        Pronto — aún no se conecta.
                      </p>
                    </div>
                  ) : (
                    <ConnectionForm
                      key={def.id}
                      id={def.id}
                      label={def.label}
                      description={def.description}
                      keyHint={def.keyHint}
                      onSaved={onSaved}
                    />
                  ),
                )}
              </div>
            </TabsContent>
          </ScrollArea>
        </Tabs>
      </SheetContent>
    </Sheet>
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
            API key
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
