import { Hub } from "aws-amplify/utils";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState
} from "react";
import { Access, getAccess } from "../lib/access";
import { configureAmplify } from "../lib/amplify";
import { accentFor, saveAppearance } from "../lib/appearance";
import { setTimeFormat } from "../lib/dates";
import { CurrentMeResponse, getMe, SESSION_REVOKED_EVENT } from "../lib/api";
import { getSessionIdentity, logout, SessionIdentity } from "../lib/auth";
import { getConfig } from "../lib/config";
import { errorMessage } from "../lib/format";

interface AuthValue {
  restoring: boolean;
  session: SessionIdentity | null;
  me: CurrentMeResponse | null;
  /** Why the account could not be loaded after signing in. */
  loadError: string;
  /** Explains an unexpected return to the sign-in page. */
  signedOutReason: string;
  /** Call once Cognito reports the user as signed in. */
  completeSignIn: () => Promise<void>;
  refreshMe: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [restoring, setRestoring] = useState(true);
  const [session, setSession] = useState<SessionIdentity | null>(null);
  const [me, setMe] = useState<CurrentMeResponse | null>(null);
  const [loadError, setLoadError] = useState("");
  const [signedOutReason, setSignedOutReason] = useState("");

  const appearance = me?.user.appearance;
  const userId = me?.user.userId;
  // Set while rendering, so that the first screen already uses it.
  if (userId) {
    setTimeFormat(appearance?.timeFormat);
  }
  // Signed out, the last person's choice stays for the sign-in page.
  useEffect(() => {
    if (userId) {
      saveAppearance({ ...appearance, accentColor: accentFor({ userId, appearance }).id });
    }
  }, [userId, appearance]);

  const reset = useCallback((reason: string) => {
    setSession(null);
    setMe(null);
    setLoadError("");
    setSignedOutReason(reason);
  }, []);

  const load = useCallback(async (identity: SessionIdentity) => {
    setSession(identity);
    setLoadError("");
    setSignedOutReason("");
    try {
      setMe(await getMe({ baseUrl: getConfig().appApiUrl, token: identity.token }));
    } catch (error) {
      setLoadError(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    configureAmplify();

    const stopListening = Hub.listen("auth", ({ payload }) => {
      if (
        payload.event === "tokenRefresh_failure" &&
        payload.data?.error?.name === "NotAuthorizedException"
      ) {
        reset("Your session expired; sign in again");
      }
    });

    // Clearing Cognito's stored tokens stops a reload from restoring the session.
    const revoked = () => {
      void logout()
        .catch(() => {})
        .finally(() => reset("You've been signed out; sign in again"));
    };
    window.addEventListener(SESSION_REVOKED_EVENT, revoked);

    void (async () => {
      try {
        await load(await getSessionIdentity());
      } catch {
        // No session to restore.
      } finally {
        setRestoring(false);
      }
    })();

    return () => {
      window.removeEventListener(SESSION_REVOKED_EVENT, revoked);
      stopListening();
    };
  }, [load, reset]);

  const value = useMemo<AuthValue>(
    () => ({
      restoring,
      session,
      me,
      loadError,
      signedOutReason,
      completeSignIn: async () => load(await getSessionIdentity()),
      refreshMe: async () => {
        if (session) {
          setMe(await getMe({ baseUrl: getConfig().appApiUrl, token: session.token }));
        }
      },
      signOut: async () => {
        await logout();
        reset("");
      }
    }),
    [restoring, session, me, loadError, signedOutReason, load, reset]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth requires AuthProvider");
  }

  return value;
}

/** For pages behind sign-in: the signed-in user, their access and the arguments API calls need. */
export function useSignedIn(): {
  me: CurrentMeResponse;
  access: Access;
  api: { baseUrl: string; token: string };
} {
  const { me, session } = useAuth();
  if (!me || !session) {
    throw new Error("useSignedIn requires a signed-in user");
  }

  const access = useMemo(() => getAccess(me), [me]);
  const api = useMemo(
    () => ({ baseUrl: getConfig().appApiUrl, token: session.token }),
    [session.token]
  );

  return { me, access, api };
}
