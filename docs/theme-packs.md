# 聊天室主题包制作指南

## 安装和更新

在「系统设置 → 外观与体验 → 壁纸与皮肤」打开主题库。点击任一主题旁的下载按钮导出 ZIP。解压后编辑 `theme.json`，按需要替换图片，把这些文件直接压到 ZIP 根目录。使用「上传主题包」导入，检查手机和桌面预览，点「完成编辑」。保存外观后，成员就能在个人设置里选用。需要全站启用时，在保存前选为全站默认皮肤。

- 只有管理员可以上传。包内图片通过公开地址提供，勿放入私人内容。上传先存放资源，保存外观时才发布主题。
- 要创建新主题，给它一个新的 `id`。要更新原有自定义主题，沿用相同的 `id` 并确认替换草稿，已选择它的成员会跟着更新。内置主题的标识保留，重新上传内置包会创建自定义副本。最多保留 24 个自定义主题。
- 全站壁纸来源可选皮肤配套图、图库壁纸、卷轴背景或皮肤底色。成员在「个人壁纸」里可跟随全站、单独选图或关闭壁纸。要显示皮肤配套图和图上的彩蛋，全站使用皮肤配套壁纸，个人壁纸跟随全站。系统减少动态效果设置会抑制动效，时钟仍显示北京时间。
- 删除自定义主题并保存后，选用它的成员回到全站默认。删除不会清理服务器上已上传的图片，便于恢复原有引用。备份或迁移时一起保留数据库和存储目录下的 `theme-packs`。

## 从一个配色包开始

只要将下面的内容存为 UTF-8 的 `theme.json` 并压缩，便可以上传。省略的基础颜色沿用微信绿。

```json
{
  "version": 1,
  "id": "garden",
  "name": "清晨花园",
  "font": "song",
  "palette": {
    "accent": "#256552",
    "accentDark": "#194537",
    "chatBg": "#edf4eb",
    "bubbleMine": "#ccecd8",
    "bubbleMineText": "#123c30",
    "bubbleOther": "#fffef6",
    "bubbleOtherText": "#273e32"
  },
  "resources": {
    "bubble": { "radius": 14, "border": "#bfd9c8", "mineEnd": "#e2f3c8", "shadow": true },
    "inputRadius": 10,
    "banner": { "title": "晨间相聚", "subtitle": "清晨花园" }
  }
}
```

`version` 固定为 1，名称最多 24 个字符。自定义标识用不超过 32 个小写英文字母、数字、下划线和短横线，避免连续或首尾短横线。字体接受 `system`、`sans`、`song`、`kai`。配色使用六位十六进制颜色。全套可选颜色键见[老城暖阳](../public/themes/old-town-winter/theme.json)，包括菜单、输入框、置顶、滚动公告、圣经和书架。

## 增加墙纸和定时彩蛋

将下列字段加入 `resources`，并把引用的三张图片放进 ZIP。示例中的灯笼只在北京时间每天 18 点至午夜出现。

```json
{
  "landscape": {
    "image": "garden.webp",
    "width": 1536,
    "height": 1024,
    "narrowFocus": 0.6,
    "layers": [
      {
        "image": "lantern.png",
        "x": 860, "y": 240, "width": 80, "height": 116,
        "motion": "sway", "duration": 6, "opacity": 0.9,
        "hours": [18, 19, 20, 21, 22, 23]
      }
    ]
  },
  "portrait": { "image": "garden-phone.webp", "width": 1024, "height": 1536 }
}
```

- `landscape` 为默认画面，`portrait` 可选。两幅图独立设置图层。尺寸须与原图像素一致。坐标原点在原图左上方，图层和钟面的坐标指中心点。画面裁切、缩放和滚动时装饰随原图移动。
- `narrowFocus` 取 0 到 1，启用全景平移并设置窄屏初始焦点。宽屏默认居中，全站手动平移设置优先。不填时默认居中铺满。`cover` 和 `coverY` 可指定个人主题列表的封面与垂直位置百分比。
- 每幅画面最多 12 个图层。`motion` 支持静止 `still`、浮动 `float`、明暗变化 `pulse`、旋转 `spin`、摇摆 `sway`。`duration` 为 2 到 180 秒，`opacity` 为 0 到 1。省略 `hours` 时全天可见。
- 可加最多 6 个 `clocks`、100 个 `lights`，也支持 `towerTip` 塔尖标记和 `sunlight` 阳光。具体坐标格式见[冬夜公园](../public/themes/christmas/theme.json)和[二七塔雪霁](../public/themes/sunny-winter/theme.json)。

## 改造气泡和粒子效果

- `resources.bubble` 控制普通文字气泡。圆角 `radius` 取 0 到 24 像素。`mineEnd` 和 `otherEnd` 分别设置两方的渐变终色。特殊消息保留原有排版和特效。
- 在最外层设置 `"snowCaps": true`，将 1 到 12 个透明图片文件名放入 `resources.caps`。每条消息稳定选取其中一幅作顶部装饰。默认大小和位置有变化，可用 `"capStyle": { "align": "right", "width": 40, "height": 14 }` 固定在右侧。支持 left、center 和 right，宽度取 10 到 100 的百分比，高度取 4 到 20 像素。
- 在最外层设置 `"snowfall": true`，用 `resources.particles` 指定可平铺的透明纹理，`resources.fallSeconds` 指定近层滚动周期。可换成花瓣、落叶等素材。两种效果未指定图片时使用原积雪和飘雪素材。
- 可选的 `resources.chrome` 为频道栏、工具面板、输入区和气泡启用整套装饰样式。复制冬夜公园的完整颜色表再改色，六位颜色后可加两位透明度。删掉整个 `chrome` 字段即可使用常规界面样式。

## 文件限制

ZIP 和解压总量各不超过 16 MiB，最多 32 个文件。清单不超过 48 KiB。只允许引用包内静态 PNG、WebP、JPEG，扩展名用小写，文件主体用 1 到 80 位英文字母、数字、短横线或下划线。单图不超过 8 MiB、1600 万像素，总计不超过 3600 万像素。服务端重新编码后也会检查大小。请先应用照片旋转方向。

不接受子目录、额外文件、加密 ZIP、脚本、CSS、SVG 或远程链接。在 macOS 上可以进入主题目录后运行 `zip -X ../garden.zip theme.json garden.webp garden-phone.webp lantern.png`，按实际文件名调整，避免带入隐藏文件。格式定义见 [themePack.ts](../src/shared/themePack.ts)。
