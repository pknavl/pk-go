import { useCallback, useState } from "react";
import { useToast } from "../components/toast";

/** Runs a change, reporting failure (and optionally success) as a pop-up message. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const run = useCallback(
    async (action: () => Promise<string | void>): Promise<boolean> => {
      setBusy(true);
      try {
        const message = await action();
        if (message) {
          toast.success(message);
        }
        return true;
      } catch (error) {
        toast.error(error);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [toast]
  );

  return { busy, run };
}
