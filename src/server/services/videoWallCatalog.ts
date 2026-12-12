import type { VideoWallEntry } from "../../shared/videoWall.js";

type SeriesVideo = Extract<VideoWallEntry, { kind: "youtube" }>;

// 《魔鬼家书分集解说》原播放列表的顺序。
const episodes = [
  ["JyzgWEjTPKQ", "午饭之后再说"],
  ["dMeDlvjtCPk", "教会里都是普通人"],
  ["NwlUnkKktt8", "早餐桌上的试探"],
  ["X0t_YHFNGR8", "祷告给谁听"],
  ["CVYf_kyiLM0", "战争来了"],
  ["himH-zkdnA8", "明天还没有来"],
  ["-QxwyjPaFeQ", "信仰被阵营接管"],
  ["EOyV0B67wj8", "感觉消失以后"],
  ["7MEERbhHgEo", "欲望上涨，满足下降"],
  ["3644Nd423yE", "该开口时沉默"],
  ["KyTWX5K1xi0", "谁在为这个笑话买单"],
  ["FbPiiAToF44", "一条没有路标的下坡路"],
  ["S7RPwGE2MW8", "一趟散步打乱了计划"],
  ["bGQLbi0FZBk", "我怎么这么谦卑"],
  ["xSm5yqyviss", "把心押在明天"],
  ["njwL6pBpTJk", "星期天的鉴赏家"],
  ["rV-yvyNL4kY", "我只要一小片吐司"],
  ["jvD6gGG9GgM", "热恋退去以后"],
  ["LyRqfNzIdqk", "给感情找借口"],
  ["k-CWc43cZxk", "被一个不存在的人吸引"],
  ["ywMleeu_lyY", "谁偷了我的时间"],
  ["ImZ5h9Ql10I", "地狱最怕的声音"],
  ["tKNC65bnbSQ", "耶稣替谁站台"],
  ["0SwKZqa_7I4", "我们这个圈子"],
  ["g2imRyF6mJE", "非得再加点什么"],
  ["HtCr-ofbb-0", "我都是为你好"],
  ["8SmTBLI-P2E", "祈求到底有没有用"],
  ["Ejx0w-PJJvM", "日子久了以后"],
  ["hU4HofmGSnE", "害怕的时候也能勇敢"],
  ["hWPwQHGKlZg", "疼痛就更真实吗"],
  ["kbaNg2vRDp0", "他看见了基督"]
] as const;

export const screwtapeOverview: SeriesVideo = {
  id: "youtube:SWY1VaeMl_8", kind: "youtube", videoId: "SWY1VaeMl_8", overview: true,
  title: "C. S. Lewis《魔鬼家书》快速全解读｜魔鬼怎样让人一点点远离上帝？"
};

export const screwtapeEpisodes: SeriesVideo[] = episodes.map(([videoId, title], index) => ({
  id: `youtube:${videoId}`, kind: "youtube", videoId,
  title, episode: index + 1
}));
