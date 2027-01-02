// Lets a script import the app's TypeScript. Node strips the types itself; the app's imports
// leave off the extension, which is added here.
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    const bare = specifier.startsWith(".") && !/\.[a-z]+$/.test(specifier);
    return nextResolve(
      bare && context.parentURL?.endsWith(".ts") ? `${specifier}.ts` : specifier,
      context
    );
  }
});

export const loadRecords = () => import("../src/features/domain/records.ts");
