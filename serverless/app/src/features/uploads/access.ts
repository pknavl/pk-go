import { requireOrganizer } from "../auth/access";
import type { AppRequestContext } from "../domain/types";
import type { PrivateAssetKeyParts } from "./service";

/**
 * Receipts are organizer-only; presentation files are accessible to
 * organizers and the presenter who owns them (owner is encoded in the key).
 */
export function assertPrivateAssetAccess(
  context: AppRequestContext,
  parts: PrivateAssetKeyParts
): void {
  if (parts.assetKind === "receipt") {
    requireOrganizer(context);
    return;
  }

  if (parts.userId !== context.actor.userId) {
    requireOrganizer(context);
  }
}
