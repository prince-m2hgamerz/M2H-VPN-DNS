import zlib from "node:zlib";
import {
  PUBLIC_TRUST_ROOTS,
  sha256Hex,
  verifyEd25519Signature,
} from "./crypto";
import type { MirrorProbeResult } from "./types";

interface AtomicGitFile {
  path: string;
  content: Buffer;
}

export async function publishAtomicFilesToGitHub(params: {
  message: string;
  files: AtomicGitFile[];
}): Promise<{
  committed: boolean;
  commitSha?: string;
  deployTriggered: boolean;
  note?: string;
}> {
  const token = process.env.GITHUB_PUBLISH_TOKEN;
  const repo = process.env.GITHUB_PUBLISH_REPO || "prince-m2hgamerz/M2H-VPN-DNS";
  const branch = process.env.GITHUB_PUBLISH_BRANCH || "main";

  if (!token) {
    return {
      committed: false,
      deployTriggered: false,
      note: "GITHUB_PUBLISH_TOKEN not set; signed payload saved in Firestore history only.",
    };
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "m2h-vpndns-admin",
    "Content-Type": "application/json",
  };

  // 1. Get branch head commit + base tree
  const refRes = await fetch(
    `https://api.github.com/repos/${repo}/git/refs/heads/${branch}`,
    { headers, cache: "no-store" },
  );
  if (!refRes.ok) {
    throw new Error(`GitHub ref fetch failed (${refRes.status}): ${await refRes.text()}`);
  }
  const refData = (await refRes.json()) as { object: { sha: string } };
  const headSha = refData.object.sha;

  const commitRes = await fetch(
    `https://api.github.com/repos/${repo}/git/commits/${headSha}`,
    { headers, cache: "no-store" },
  );
  if (!commitRes.ok) {
    throw new Error(`GitHub commit fetch failed (${commitRes.status})`);
  }
  const commitData = (await commitRes.json()) as { tree: { sha: string } };

  // 2. Upload blobs in parallel
  const treeEntries = await Promise.all(
    params.files.map(async (file) => {
      const blobRes = await fetch(
        `https://api.github.com/repos/${repo}/git/blobs`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            content: file.content.toString("base64"),
            encoding: "base64",
          }),
        },
      );
      if (!blobRes.ok) {
        throw new Error(`GitHub blob failed for ${file.path}: ${blobRes.status}`);
      }
      const blob = (await blobRes.json()) as { sha: string };
      return {
        path: file.path,
        mode: "100644" as const,
        type: "blob" as const,
        sha: blob.sha,
      };
    }),
  );

  // 3. Create tree
  const treeRes = await fetch(`https://api.github.com/repos/${repo}/git/trees`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      base_tree: commitData.tree.sha,
      tree: treeEntries,
    }),
  });
  if (!treeRes.ok) {
    throw new Error(`GitHub tree creation failed (${treeRes.status})`);
  }
  const treeData = (await treeRes.json()) as { sha: string };

  // 4. Create commit
  const newCommitRes = await fetch(
    `https://api.github.com/repos/${repo}/git/commits`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        message: params.message,
        tree: treeData.sha,
        parents: [headSha],
      }),
    },
  );
  if (!newCommitRes.ok) {
    throw new Error(`GitHub commit creation failed (${newCommitRes.status})`);
  }
  const newCommit = (await newCommitRes.json()) as { sha: string };

  // 5. Fast-forward branch ref
  const patchRef = await fetch(
    `https://api.github.com/repos/${repo}/git/refs/heads/${branch}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({ sha: newCommit.sha, force: false }),
    },
  );
  if (!patchRef.ok) {
    throw new Error(`GitHub ref update failed (${patchRef.status})`);
  }

  let deployTriggered = false;
  const hookUrl = process.env.VERCEL_PUBLIC_DEPLOY_HOOK_URL;
  if (hookUrl) {
    try {
      const hookRes = await fetch(hookUrl, { method: "POST" });
      deployTriggered = hookRes.ok;
    } catch {
      deployTriggered = false;
    }
  }

  return {
    committed: true,
    commitSha: newCommit.sha,
    deployTriggered,
  };
}

export async function probeLiveManifestMirrors(): Promise<MirrorProbeResult[]> {
  const origin =
    process.env.M2H_PUBLIC_ORIGIN || PUBLIC_TRUST_ROOTS.officialOrigin;
  const paths = [
    { path: "/manifest.json", gzip: false, sigPath: "/manifest.sig" },
    { path: "/manifest.json.gz", gzip: true, sigPath: "/manifest.sig" },
    { path: "/data/manifest.json", gzip: false, sigPath: "/data/manifest.sig" },
    { path: "/data/manifest.json.gz", gzip: true, sigPath: "/data/manifest.sig" },
  ];

  const results = await Promise.all(
    paths.map(async (item): Promise<MirrorProbeResult> => {
      const url = `${origin}${item.path}`;
      const sigUrl = `${origin}${item.sigPath}`;
      const checkedAt = new Date().toISOString();
      try {
        const [res, sigRes] = await Promise.all([
          fetch(url, { cache: "no-store" }),
          fetch(sigUrl, { cache: "no-store" }),
        ]);
        const rawBuf = Buffer.from(await res.arrayBuffer());
        const jsonBuf = item.gzip ? zlib.gunzipSync(rawBuf) : rawBuf;
        const sigText = (await sigRes.text()).trim();

        const valid =
          res.ok &&
          sigRes.ok &&
          verifyEd25519Signature(
            jsonBuf,
            sigText,
            PUBLIC_TRUST_ROOTS.manifestPublicKeyHex,
          );

        const parsed = JSON.parse(jsonBuf.toString("utf8")) as {
          key_id?: string;
          generated_at?: number;
          expires_at?: number;
        };

        const nowSec = Math.floor(Date.now() / 1000);
        return {
          url,
          sig_url: sigUrl,
          http_status: res.status,
          sig_http_status: sigRes.status,
          sha256: sha256Hex(jsonBuf),
          signature_valid: valid,
          key_id_match: parsed.key_id === PUBLIC_TRUST_ROOTS.manifestKeyId,
          generated_at: parsed.generated_at ?? null,
          stale: parsed.expires_at ? nowSec > parsed.expires_at : false,
          error: valid ? null : "Signature or HTTP check failed",
          checked_at: checkedAt,
        };
      } catch (err) {
        return {
          url,
          sig_url: sigUrl,
          http_status: null,
          sig_http_status: null,
          sha256: null,
          signature_valid: false,
          key_id_match: false,
          generated_at: null,
          stale: false,
          error: err instanceof Error ? err.message : "Probe error",
          checked_at: checkedAt,
        };
      }
    }),
  );

  return results;
}

export async function probeLiveVersionMirrors(): Promise<
  Array<{
    url: string;
    http_status: number | null;
    sig_http_status: number | null;
    latest_version: string | null;
    latest_build: number | null;
    signature_valid: boolean;
    date_header: string | null;
    sha256: string | null;
    error: string | null;
  }>
> {
  const origin =
    process.env.M2H_PUBLIC_ORIGIN || PUBLIC_TRUST_ROOTS.officialOrigin;
  const targets = [
    { url: `${origin}/version.json`, sigUrl: `${origin}/version.sig` },
    { url: `${origin}/m2h/version.json`, sigUrl: `${origin}/m2h/version.sig` },
    { url: `${origin}/data/version.json`, sigUrl: `${origin}/data/version.sig` },
    { url: `${origin}/updates/version.json`, sigUrl: `${origin}/updates/version.sig` },
  ];

  return Promise.all(
    targets.map(async (t) => {
      try {
        const [res, sigRes] = await Promise.all([
          fetch(t.url, { cache: "no-store" }),
          fetch(t.sigUrl, { cache: "no-store" }),
        ]);
        const buf = Buffer.from(await res.arrayBuffer());
        const sigText = (await sigRes.text()).trim();
        const valid =
          res.ok &&
          sigRes.ok &&
          verifyEd25519Signature(
            buf,
            sigText,
            PUBLIC_TRUST_ROOTS.versionPublicKeyHex,
          );
        const parsed = JSON.parse(buf.toString("utf8")) as {
          latest_version?: string;
          latest_build?: number;
        };
        return {
          url: t.url,
          http_status: res.status,
          sig_http_status: sigRes.status,
          latest_version: parsed.latest_version ?? null,
          latest_build: parsed.latest_build ?? null,
          signature_valid: valid,
          date_header: res.headers.get("date"),
          sha256: sha256Hex(buf),
          error: valid ? null : "Signature or HTTP check failed",
        };
      } catch (err) {
        return {
          url: t.url,
          http_status: null,
          sig_http_status: null,
          latest_version: null,
          latest_build: null,
          signature_valid: false,
          date_header: null,
          sha256: null,
          error: err instanceof Error ? err.message : "Probe error",
        };
      }
    }),
  );
}
