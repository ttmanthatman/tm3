import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { parseReleaseMetadata, readUnreleasedSection } from "./check-release-consistency.js";

const reviewSchema = z.object({
  format: z.literal(1),
  currentVersion: z.string(),
  targetVersion: z.string(),
  baseCommit: z.string(),
  headCommit: z.string(),
  unreleasedNotes: z.array(z.string()),
  commits: z.array(z.object({
    sha: z.string(),
    subject: z.string(),
    notes: z.array(z.string()),
    omissionReason: z.string()
  }).strict())
}).strict();
export type ReleaseReview = z.infer<typeof reviewSchema>;

function git(root: string, args: string[]) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

/** Review every commit after the current version was introduced, not just the last task. */
export function createReleaseReview(root: string, targetVersion: string): ReleaseReview {
  const { version } = parseReleaseMetadata(fs.readFileSync(path.join(root, "src/shared/release.ts"), "utf8"));
  const pattern = `^export const APP_VERSION = "${version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}";$`;
  const baseCommit = git(root, ["log", "-1", "--format=%H", "-G", pattern, "--", "src/shared/release.ts"]);
  if (!baseCommit) throw new Error(`could not find the commit introducing version ${version}`);
  const headCommit = git(root, ["rev-parse", "HEAD"]);
  const log = git(root, ["log", "--reverse", "--format=%H%x00%s", `${baseCommit}..${headCommit}`]);
  return {
    format: 1, currentVersion: version, targetVersion, baseCommit, headCommit,
    unreleasedNotes: readUnreleasedSection(fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8")).notes,
    commits: log ? log.split("\n").map(line => {
      const [sha, subject] = line.split("\0");
      return { sha, subject, notes: [], omissionReason: "" };
    }) : []
  };
}

export function writeReleaseReviewTemplate(root: string, targetVersion: string, file: string) {
  const destination = path.resolve(root, file);
  const relative = path.relative(root, destination);
  if (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) {
    try { git(root, ["check-ignore", "-q", "--", relative]); }
    catch { throw new Error("release review must be saved in an ignored directory or outside the repository"); }
  }
  const review = createReleaseReview(root, targetVersion);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, `${JSON.stringify(review, null, 2)}\n`);
  return review;
}

export function validateReleaseReview(root: string, targetVersion: string, file?: string) {
  if (!file) throw new Error("release review is required; generate --review-template and supply the completed --review file");
  const review = reviewSchema.parse(JSON.parse(fs.readFileSync(path.resolve(root, file), "utf8")));
  const expected = createReleaseReview(root, targetVersion);
  for (const key of ["currentVersion", "targetVersion", "baseCommit", "headCommit", "unreleasedNotes"] as const) {
    if (JSON.stringify(review[key]) !== JSON.stringify(expected[key])) {
      throw new Error(`release review is stale (${key}); regenerate after commits or notes change`);
    }
  }
  if (review.commits.length !== expected.commits.length) throw new Error("release review must cover every commit exactly once");
  review.commits.forEach((commit, index) => {
    const actual = expected.commits[index];
    if (commit.sha !== actual.sha || commit.subject !== actual.subject) throw new Error("release review commit list does not match Git history");
    if (commit.notes.length) {
      if (commit.omissionReason.trim()) throw new Error(`review ${commit.sha}: choose release notes or an omission reason`);
      for (const note of commit.notes) {
        if (!expected.unreleasedNotes.includes(note)) throw new Error(`review ${commit.sha}: cite an exact Unreleased note`);
      }
    } else if (commit.omissionReason.trim().length < 12) {
      throw new Error(`review ${commit.sha}: map to release notes or give a specific omission reason`);
    }
  });
  return review;
}
