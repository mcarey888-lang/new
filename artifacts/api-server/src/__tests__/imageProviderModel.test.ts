import { afterEach, describe, expect, it, vi } from "vitest";
import { editImages, generateImageBuffer, openai } from "@workspace/integrations-openai-ai-server/image";
import { OpenAIImageProvider } from "../services/artwork/imageProvider.js";

afterEach(() => vi.restoreAllMocks());

describe("current image-provider model contract (mocked, no paid requests)", () => {
  it("generates landscape bytes using the supported replacement model", async () => {
    const generate = vi.spyOn(openai.images, "generate").mockResolvedValue({
      created: 0, data: [{ b64_json: Buffer.from("image-bytes").toString("base64") }],
    } as never);
    expect(await generateImageBuffer("Skiddaw", "1536x1024", { outputFormat: "jpeg" }))
      .toEqual(Buffer.from("image-bytes"));
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({
      model: "gpt-image-2", size: "1536x1024", output_format: "jpeg",
    }));
  });

  it("uses the same replacement model for actual reference-image edits", async () => {
    const edit = vi.spyOn(openai.images, "edit").mockResolvedValue({
      created: 0, data: [{ b64_json: Buffer.from("edited-image").toString("base64") }],
    } as never);
    expect(await editImages([Buffer.from("reference")], "Skiddaw", undefined, {
      size: "1536x1024", mimeTypes: ["image/jpeg"],
    })).toEqual(Buffer.from("edited-image"));
    expect(edit).toHaveBeenCalledWith(expect.objectContaining({
      model: "gpt-image-2", size: "1536x1024", image: [expect.anything()],
    }));
    expect(new OpenAIImageProvider().name).toBe("openai-gpt-image-2");
  });
});
