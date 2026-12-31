import { describe, expect, it } from "vitest";
import { saveVideoLink } from "../src/features/app/presentations";
import { youtubeVideoId } from "../src/features/domain/youtube";
import type { AppRepository } from "../src/features/data/repository";
import type {
  AppRequestContext,
  Presentation,
  PresenterOnEvent
} from "../src/features/domain/types";

const context = { actor: { userId: "organizer" } } as AppRequestContext;

function setup() {
  const saved: Presentation[] = [];
  const repository = {
    listPresentersForEvent: async () => [
      { eventId: "event-1", userId: "pat", pipelineStatus: "confirmed" } as PresenterOnEvent
    ],
    findPresentation: async () => undefined,
    savePresentation: async (presentation: Presentation) => void saved.push(presentation)
  } as unknown as AppRepository;
  const save = (videoUrl: string, organizer = true) =>
    saveVideoLink({
      repository,
      context,
      organizer,
      eventId: "event-1",
      presentationId: "presentation_pat",
      payload: { videoUrl }
    });
  return { save, saved };
}

describe("video links", () => {
  it("lets an organizer set and take away a YouTube video", async () => {
    const { save } = setup();

    await expect(save("https://youtu.be/abcdefghijk")).resolves.toMatchObject({
      videoUrl: "https://youtu.be/abcdefghijk"
    });
    await expect(save(" ")).resolves.toMatchObject({ videoUrl: undefined });
  });

  it("refuses other addresses and other people", async () => {
    const { save, saved } = setup();

    await expect(save("https://example.org/video")).rejects.toMatchObject({
      code: "VALIDATION_FAILED"
    });
    await expect(save("https://youtu.be/abcdefghijk", false)).rejects.toMatchObject({
      code: "GRANT_REQUIRED"
    });
    expect(saved).toEqual([]);
  });

  it("reads the id out of the usual forms of address", () => {
    expect(youtubeVideoId("https://www.youtube.com/watch?v=abcdefghijk&t=3")).toBe("abcdefghijk");
    expect(youtubeVideoId("https://youtube.com.example.org/watch?v=abcdefghijk")).toBeUndefined();
  });
});
