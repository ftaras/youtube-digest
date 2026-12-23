import { createHash } from "node:crypto";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import { afterAll, beforeAll, expect, test } from "vitest";
import { runScript } from "./test/run-script.js";

// A real registry stands in for both Google's registry and ghcr.io.
let registry: StartedTestContainer;
let host: string;

beforeAll(async () => {
  registry = await new GenericContainer("registry:3")
    .withExposedPorts(5000)
    .start();
  host = `localhost:${String(registry.getMappedPort(5000))}`;
}, 120_000);

afterAll(async () => {
  await registry.stop();
});

const first = "1111111111111111111111111111111111111111";
const second = "2222222222222222222222222222222222222222";

test(
  "moves production from one commit's image to the next in both registries",
  { timeout: 120_000 },
  async () => {
    const env = {
      AR_IMAGE: `${host}/google/app`,
      GHCR_IMAGE: `${host}/github/app`,
    };
    const images: Record<string, string> = {};
    for (const repository of ["google/app", "github/app"]) {
      await pushImage(repository, first);
      images[repository] = await pushImage(repository, second);
    }

    const moved = await runScript("move-production-tags.sh", [first], { env });
    const movedAgain = await runScript("move-production-tags.sh", [second], {
      env,
    });

    expect(moved.exitCode, moved.output).toBe(0);
    expect(movedAgain.exitCode, movedAgain.output).toBe(0);
    expect(await digestOf("google/app", "production")).toBe(
      images["google/app"],
    );
    expect(await digestOf("github/app", "production")).toBe(
      images["github/app"],
    );
  },
);

const manifestType = "application/vnd.oci.image.manifest.v1+json";

/**
 * Pushes a tiny image tagged `tag`, through the registry's HTTP API, and
 * resolves to its manifest digest. Images with different tags differ, so
 * their digests do too.
 */
async function pushImage(repository: string, tag: string): Promise<string> {
  const config = await pushBlob(
    repository,
    JSON.stringify({
      architecture: "amd64",
      os: "linux",
      config: { Labels: { commit: tag } },
      rootfs: { type: "layers", diff_ids: [] },
    }),
  );
  const manifest = JSON.stringify({
    schemaVersion: 2,
    mediaType: manifestType,
    config: {
      mediaType: "application/vnd.oci.image.config.v1+json",
      ...config,
    },
    layers: [],
  });
  const response = await fetch(
    `http://${host}/v2/${repository}/manifests/${tag}`,
    {
      method: "PUT",
      headers: { "content-type": manifestType },
      body: manifest,
    },
  );
  expect(response.status).toBe(201);
  return sha256(manifest);
}

async function pushBlob(repository: string, content: string) {
  const digest = sha256(content);
  const start = await fetch(`http://${host}/v2/${repository}/blobs/uploads/`, {
    method: "POST",
  });
  const location = new URL(
    start.headers.get("location") ?? "",
    `http://${host}`,
  );
  location.searchParams.set("digest", digest);
  const upload = await fetch(location, { method: "PUT", body: content });
  expect(upload.status).toBe(201);
  return { digest, size: Buffer.byteLength(content) };
}

/** The manifest digest `tag` points to in `repository`. */
async function digestOf(repository: string, tag: string) {
  const response = await fetch(
    `http://${host}/v2/${repository}/manifests/${tag}`,
    { method: "HEAD", headers: { accept: manifestType } },
  );
  return response.headers.get("docker-content-digest");
}

function sha256(content: string): string {
  return `sha256:${createHash("sha256").update(content).digest("hex")}`;
}
