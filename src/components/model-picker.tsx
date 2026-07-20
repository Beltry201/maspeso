import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  catalogForPicker,
  loadSelectedModel,
  modelKey,
  saveSelectedModel,
  type SelectedModel,
} from "@/lib/agent";

type Props = {
  /** Bloquea cambio mientras el agente piensa / guarda. */
  locked: boolean;
  value?: SelectedModel;
  onChange?: (sel: SelectedModel) => void;
};

const PROVIDER_LABEL: Record<string, string> = {
  xai: "xAI",
  anthropic: "Anthropic",
  openai: "OpenAI",
  custom_openai: "Custom",
};

export function ModelPicker({ locked, value, onChange }: Props) {
  const selected = value ?? loadSelectedModel();
  const catalog = catalogForPicker();
  const currentKey = modelKey(selected);

  const groups = (["xai", "anthropic", "openai", "custom_openai"] as const).map(
    (provider) => ({
      provider,
      label: PROVIDER_LABEL[provider],
      models: catalog.filter((m) => m.provider === provider),
    }),
  );

  return (
    <Select
      value={currentKey}
      disabled={locked}
      onValueChange={(key) => {
        if (locked) return;
        const opt = catalog.find((m) => m.key === key);
        if (!opt) return;
        if (!opt.ready) return;
        const next: SelectedModel = {
          provider: opt.provider,
          modelId: opt.modelId,
        };
        saveSelectedModel(next);
        onChange?.(next);
      }}
    >
      <SelectTrigger
        size="sm"
        className="h-8 w-[11.5rem] border-border bg-card text-xs"
        title={
          locked
            ? "Espera a que termine la respuesta para cambiar de modelo"
            : "Modelo global del agente"
        }
      >
        <SelectValue placeholder="Modelo" />
      </SelectTrigger>
      <SelectContent align="end">
        {groups.map((g) => (
          <SelectGroup key={g.provider}>
            <SelectLabel>{g.label}</SelectLabel>
            {g.models.map((m) => (
              <SelectItem
                key={m.key}
                value={m.key}
                disabled={!m.ready}
                className="text-xs"
              >
                {m.label}
                {!m.ready ? " · sin key" : ""}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
