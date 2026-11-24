import { createContext, useCallback, useContext, useRef, useState, type JSX, type ReactNode } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from "@mui/material";

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/**
 * Sustituye a `window.confirm()`. En Electron, el diálogo nativo y bloqueante
 * de `window.confirm()` deja el foco del renderer en un estado inconsistente
 * al cerrarse (el FocusTrap de los Dialog de MUI pierde la referencia al
 * elemento activo), y tras aceptar ya no se puede escribir en ningún campo
 * hasta recargar. Este diálogo, al ser un <Dialog> de React normal, gestiona
 * el foco correctamente y no tiene ese problema.
 */
export function ConfirmProvider({ children }: { children: ReactNode }): JSX.Element {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((input) => {
    setOptions(typeof input === "string" ? { message: input } : input);
    return new Promise<boolean>((resolve) => { resolver.current = resolve; });
  }, []);

  const close = (result: boolean) => {
    setOptions(null);
    resolver.current?.(result);
    resolver.current = null;
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog open={Boolean(options)} onClose={() => close(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{options?.title ?? "Confirmar acción"}</DialogTitle>
        <DialogContent><DialogContentText sx={{ whiteSpace: "pre-wrap" }}>{options?.message}</DialogContentText></DialogContent>
        <DialogActions>
          <Button onClick={() => close(false)}>{options?.cancelLabel ?? "Cancelar"}</Button>
          <Button variant="contained" color={options?.danger === false ? "primary" : "error"} onClick={() => close(true)} autoFocus>
            {options?.confirmLabel ?? "Aceptar"}
          </Button>
        </DialogActions>
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm() debe usarse dentro de <ConfirmProvider>.");
  return ctx;
}
