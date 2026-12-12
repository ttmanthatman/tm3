export const VIDEO_WALL_TITLE = "比抖音还好看";
export const VIDEO_WALL_UPLOAD_LIMIT = 1024 ** 3;
export const VIDEO_WALL_TITLE_LIMIT = 120;

type VideoDetails = { id: string; title: string };
export type VideoWallEntry = VideoDetails & (
  | { kind: "youtube"; videoId: string; episode?: number; overview?: true }
  | { kind: "external"; url: string }
  | { kind: "upload" }
);

export interface VideoWallCatalog {
  entries: VideoWallEntry[];
  featuredId: string;
}
