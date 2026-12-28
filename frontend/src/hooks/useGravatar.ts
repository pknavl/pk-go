import { useEffect, useState } from "react";

/**
 * Where Gravatar keeps a photo for an address. It answers 404 when there is none,
 * so the image simply fails to load.
 */
async function gravatarUrl(email: string): Promise<string> {
  const bytes = new TextEncoder().encode(email.trim().toLowerCase());
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
  return `https://gravatar.com/avatar/${hex}?s=256&d=404`;
}

export function useGravatar(email: string | undefined): string | undefined {
  const [found, setFound] = useState<{ email: string; url: string }>();

  useEffect(() => {
    let current = true;
    if (email) {
      void gravatarUrl(email)
        .then((url) => current && setFound({ email, url }))
        .catch(() => {});
    }
    return () => {
      current = false;
    };
  }, [email]);

  return email && found?.email === email ? found.url : undefined;
}
