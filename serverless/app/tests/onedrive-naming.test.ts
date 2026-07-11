import { describe, expect, it } from "vitest";
import {
  eventVolumeLabel,
  presentationFileName,
  splitDisplayName
} from "../src/features/integrations/onedrive-naming";

describe("onedrive naming", () => {
  it("splits display names into first and last parts", () => {
    expect(splitDisplayName("Pat Smith")).toEqual({ firstName: "Pat", lastName: "Smith" });
    expect(splitDisplayName("Pat")).toEqual({ firstName: "Pat" });
    expect(splitDisplayName("Mary Jane van Der Berg")).toEqual({
      firstName: "Mary",
      lastName: "Berg"
    });
    expect(splitDisplayName("  ")).toEqual({ firstName: "Presenter" });
  });

  it("labels events by volume number, falling back to slug", () => {
    expect(eventVolumeLabel({ volumeNumber: 42, slug: "v42" })).toBe("v42");
    expect(eventVolumeLabel({ slug: "design-weekend" })).toBe("design-weekend");
  });

  it("uses the plain first-name convention when there is no conflict", () => {
    expect(
      presentationFileName({
        volumeLabel: "v42",
        displayName: "Pat Smith",
        existingNames: []
      })
    ).toBe("PechaKucha-v42-Pat.pptx");
  });

  it("appends the last-name initial on a first-name conflict", () => {
    expect(
      presentationFileName({
        volumeLabel: "v42",
        displayName: "Pat Smith",
        existingNames: ["PechaKucha-v42-Pat.pptx"]
      })
    ).toBe("PechaKucha-v42-PatS.pptx");
  });

  it("uses -lastName when the initial also conflicts", () => {
    expect(
      presentationFileName({
        volumeLabel: "v42",
        displayName: "Pat Smith",
        existingNames: ["PechaKucha-v42-Pat.pptx", "PechaKucha-v42-PatS.pptx"]
      })
    ).toBe("PechaKucha-v42-Pat-Smith.pptx");
  });

  it("falls back to a numeric suffix for identical full names", () => {
    expect(
      presentationFileName({
        volumeLabel: "v42",
        displayName: "Pat Smith",
        existingNames: [
          "PechaKucha-v42-Pat.pptx",
          "PechaKucha-v42-PatS.pptx",
          "PechaKucha-v42-Pat-Smith.pptx"
        ]
      })
    ).toBe("PechaKucha-v42-Pat-Smith-2.pptx");
  });

  it("treats conflicts case-insensitively and strips invalid characters", () => {
    expect(
      presentationFileName({
        volumeLabel: "v42",
        displayName: 'Pat "The Colon:" Smith?',
        existingNames: ["pechakucha-v42-pat.pptx"]
      })
    ).toBe("PechaKucha-v42-PatS.pptx");
  });
});
