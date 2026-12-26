/**
 * Pantallas que se cargan aparte de la portada. `preloadViews` las trae cuando
 * la app ya está lista, así que al navegar no hay espera.
 */
import { lazy } from "react";

const load = {
  calendario: () => import("./calendario-view"),
  chat: () => import("./chat-screen"),
  foto: () => import("./foto-view"),
  importModal: () => import("./import-modal"),
  ingresos: () => import("./ingresos-view"),
  inversiones: () => import("./inversiones-view"),
  manualEntry: () => import("./manual-entry-modal"),
  metas: () => import("./metas-view"),
  movimiento: () => import("./movimiento-view"),
  obligaciones: () => import("./obligaciones-view"),
  plan: () => import("./payment-plan-view"),
  settings: () => import("./settings-panel"),
};

export const CalendarioView = lazy(() =>
  load.calendario().then((m) => ({ default: m.CalendarioView })),
);
export const ChatScreen = lazy(() =>
  load.chat().then((m) => ({ default: m.ChatScreen })),
);
export const FotoView = lazy(() =>
  load.foto().then((m) => ({ default: m.FotoView })),
);
export const ImportModal = lazy(() =>
  load.importModal().then((m) => ({ default: m.ImportModal })),
);
export const IngresosView = lazy(() =>
  load.ingresos().then((m) => ({ default: m.IngresosView })),
);
export const InversionesView = lazy(() =>
  load.inversiones().then((m) => ({ default: m.InversionesView })),
);
export const ManualEntryModal = lazy(() =>
  load.manualEntry().then((m) => ({ default: m.ManualEntryModal })),
);
export const MetasView = lazy(() =>
  load.metas().then((m) => ({ default: m.MetasView })),
);
export const MovimientoView = lazy(() =>
  load.movimiento().then((m) => ({ default: m.MovimientoView })),
);
export const ObligacionesView = lazy(() =>
  load.obligaciones().then((m) => ({ default: m.ObligacionesView })),
);
export const PaymentPlanView = lazy(() =>
  load.plan().then((m) => ({ default: m.PaymentPlanView })),
);
export const SettingsPanel = lazy(() =>
  load.settings().then((m) => ({ default: m.SettingsPanel })),
);

export function preloadViews(): void {
  for (const fetchView of Object.values(load)) {
    void fetchView().catch(() => undefined);
  }
}
