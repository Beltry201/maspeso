import {
  Banknote,
  MessageCircle,
  PencilLine,
  Target,
  Upload,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = {
  onTalk: () => void;
  onImport: () => void;
  onManualEntry: () => void;
  onUpdateLiquidity: () => void;
  onNewGoal: () => void;
  onRegisterIncome: () => void;
};

/** Acciones rápidas visibles (además de los shortcuts del rail). */
export function QuickActions({
  onTalk,
  onImport,
  onManualEntry,
  onUpdateLiquidity,
  onNewGoal,
  onRegisterIncome,
}: Props) {
  const actions = [
    {
      label: "Hablar",
      icon: MessageCircle,
      onClick: onTalk,
      analyticsId: "quick.talk",
    },
    {
      label: "Traer extracto",
      icon: Upload,
      onClick: onImport,
      analyticsId: "quick.import",
    },
    {
      label: "Registrar movimiento",
      icon: PencilLine,
      onClick: onManualEntry,
      analyticsId: "quick.manual",
    },
    {
      label: "Registrar ingreso",
      icon: Banknote,
      onClick: onRegisterIncome,
      analyticsId: "quick.income",
    },
    {
      label: "Actualizar liquidez",
      icon: Wallet,
      onClick: onUpdateLiquidity,
      analyticsId: "quick.liquidity",
    },
    {
      label: "Nueva meta",
      icon: Target,
      onClick: onNewGoal,
      analyticsId: "quick.new_goal",
    },
  ];

  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Acciones rápidas">
      {actions.map(({ label, icon: Icon, onClick, analyticsId }) => (
        <Button
          key={label}
          type="button"
          variant="outline"
          size="sm"
          className="gap-1.5 text-xs"
          data-analytics={analyticsId}
          data-analytics-surface="quick"
          onClick={onClick}
        >
          <Icon className="size-3.5" aria-hidden />
          {label}
        </Button>
      ))}
    </div>
  );
}
