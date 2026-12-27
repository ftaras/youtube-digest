import { createHash } from "node:crypto";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import { expect } from "vitest";

const manifestType = "application/vnd.oci.image.manifest.v1+json";

/** A real image registry in a container, spoken to through its HTTP API. */
export class Registry {
  private constructor(
    private readonly container: StartedTestContainer,
    /** `localhost:<port>`, the start of an image name in this registry. */
    readonly host: string,
  ) {}

  static async start(): Promise<Registry> {
    const container = await new GenericContainer("registry:3")
      .withExposedPorts(5000)
      .start();
    return new Registry(
      container,
      `localhost:${String(container.getMappedPort(5000))}`,
    );
  }

  async stop(): Promise<void> {
    await this.container.stop();
  }

  /**
   * Pushes a tiny one-layer image tagged `tag`, and resolves to its manifest
   * digest. `content` goes into its layer and its config, so images with
   * different content differ, and so do their digests.
   */
  async pushImage(
    repository: string,
    tag: string,
    content: string = tag,
  ): Promise<string> {
    const layer = await this.pushBlob(repository, `layer ${content}`);
    const config = await this.pushBlob(
      repository,
      JSON.stringify({
        architecture: "amd64",
        os: "linux",
        config: { Labels: { commit: content } },
        rootfs: { type: "layers", diff_ids: [layer.digest] },
      }),
    );
    const manifest = JSON.stringify({
      schemaVersion: 2,
      mediaType: manifestType,
      config: {
        mediaType: "application/vnd.oci.image.config.v1+json",
        ...config,
      },
      layers: [
        { mediaType: "application/vnd.oci.image.layer.v1.tar", ...layer },
      ],
    });
    const response = await fetch(
      `http://${this.host}/v2/${repository}/manifests/${tag}`,
      {
        method: "PUT",
        headers: { "content-type": manifestType },
        body: manifest,
      },
    );
    expect(response.status).toBe(201);
    return sha256(manifest);
  }

  /** The manifest digest `tag` points to in `repository`, or null if none. */
  async digestOf(repository: string, tag: string): Promise<string | null> {
    const response = await fetch(
      `http://${this.host}/v2/${repository}/manifests/${tag}`,
      { method: "HEAD", headers: { accept: manifestType } },
    );
    return response.ok ? response.headers.get("docker-content-digest") : null;
  }

  private async pushBlob(repository: string, content: string) {
    const digest = sha256(content);
    const start = await fetch(
      `http://${this.host}/v2/${repository}/blobs/uploads/`,
      { method: "POST" },
    );
    const location = new URL(
      start.headers.get("location") ?? "",
      `http://${this.host}`,
    );
    location.searchParams.set("digest", digest);
    const upload = await fetch(location, { method: "PUT", body: content });
    expect(upload.status).toBe(201);
    return { digest, size: Buffer.byteLength(content) };
  }
}

function sha256(content: string): string {
  return `sha256:${createHash("sha256").update(content).digest("hex")}`;
}
