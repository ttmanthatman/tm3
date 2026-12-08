export function githubPackageManifestUrl(owner: string, repo: string, branch: string) {
  return `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/package.json?ref=${encodeURIComponent(branch)}`;
}
export function parseGitHubRepo(url: string) {
  const trimmed = url.trim().replace(/\.git$/, "");
  const ssh = trimmed.match(/^git@github\.com:([\w.-]+)\/([\w.-]+)$/);
  if (ssh) return { owner: ssh[1], repo: ssh[2] };
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase() !== "github.com" || !["http:", "https:", "ssh:"].includes(parsed.protocol)) return null;
    const [owner, repo] = parsed.pathname.replace(/^\/+/, "").split("/");
    return owner && repo ? { owner, repo } : null;
  } catch { return null; }
}
