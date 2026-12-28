import { faCircleCheck, faCircleExclamation, faXmark } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState
} from "react";
import { errorMessage } from "../lib/format";

interface Toast {
  id: number;
  kind: "success" | "error";
  message: string;
  action?: ToastAction;
}

export interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastApi {
  success: (message: string, action?: ToastAction) => void;
  error: (error: unknown) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const SUCCESS_MS = 6000;
// Longer when there is something to press.
const ACTION_MS = 12000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const api = useMemo<ToastApi>(() => {
    const push = (kind: Toast["kind"], message: string, action?: ToastAction) => {
      const id = ++nextId.current;
      setToasts((current) => [...current.slice(-3), { id, kind, message, action }]);
      // Errors stay until dismissed so there is time to read them.
      if (kind === "success") {
        window.setTimeout(() => dismiss(id), action ? ACTION_MS : SUCCESS_MS);
      }
    };

    return {
      success: (message, action) => push("success", message, action),
      error: (error) => push("error", errorMessage(error))
    };
  }, [dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-60 flex flex-col items-center gap-3 p-4 sm:top-0 sm:bottom-auto sm:items-end sm:p-6"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.kind === "error" ? "alert" : "status"}
            className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg bg-white p-4 text-sm/6 shadow-lg ring-1 ring-zinc-950/10 dark:bg-zinc-800 dark:ring-white/10"
          >
            <FontAwesomeIcon
              icon={toast.kind === "error" ? faCircleExclamation : faCircleCheck}
              className={
                toast.kind === "error" ? "mt-1 size-4 text-red-600" : "mt-1 size-4 text-green-600"
              }
            />
            <p className="min-w-0 flex-1 break-words text-zinc-950 dark:text-white">
              {toast.message}
            </p>
            {toast.action ? (
              <button
                type="button"
                onClick={() => {
                  dismiss(toast.id);
                  toast.action!.onClick();
                }}
                className="font-semibold text-accent hover:underline"
              >
                {toast.action.label}
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(toast.id)}
              className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
            >
              <FontAwesomeIcon icon={faXmark} className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const value = useContext(ToastContext);
  if (!value) {
    throw new Error("useToast requires ToastProvider");
  }

  return value;
}
