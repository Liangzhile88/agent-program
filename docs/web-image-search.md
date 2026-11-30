# Web Image Search 图片搜索工具

## 用途

当用户只有关键词、没有具体网页 URL 时，使用 `web-image-search` 搜索图片并返回可直接打开的图片地址。

适用：

```text
帮我找一张可爱的奶娃图片
查询赛博朋克城市图片
给我 5 张猫咪表情包链接
```

不适用：

```text
从已有 GitHub 仓库提取图片
从某个已知网页提取图片
```

后两种应使用 `web-assets`。

## Backend

### Serper Images

```text
POST https://google.serper.dev/images
X-API-KEY: <SERPER_API_KEY>
```

返回字段映射：

```text
imageUrl       -> ImageSearchHit.imageUrl
thumbnailUrl   -> ImageSearchHit.thumbnailUrl
link           -> ImageSearchHit.pageUrl
title          -> ImageSearchHit.title
imageWidth     -> ImageSearchHit.width
imageHeight    -> ImageSearchHit.height
```

### Tavily Images

使用 Tavily Search：

```json
{
  "query": "奶娃 图片",
  "include_images": true,
  "include_image_descriptions": true
}
```

从响应顶层 `images` 数组提取：

```text
images[].url          -> ImageSearchHit.imageUrl
images[].description  -> ImageSearchHit.title
```

## 回退

默认顺序：

```text
Serper Images
-> 结果为空或失败
-> Tavily Images
```

最多尝试两个 Provider。

## Tool 输出

```json
{
  "ok": true,
  "query": "奶娃 图片",
  "images": [
    {
      "providerId": "serper",
      "imageUrl": "https://images.example.com/baby.png",
      "thumbnailUrl": "https://images.example.com/thumb.png",
      "pageUrl": "https://example.com/baby",
      "title": "奶娃图片",
      "width": 1200,
      "height": 800
    }
  ],
  "attempts": []
}
```

## 与 web-assets 的区别

| 工具 | 使用场景 |
| --- | --- |
| `web-image-search` | 根据关键词寻找图片 |
| `web-assets` | 从给定网页或 GitHub 仓库中提取图片 |
| `web-fetch` | 读取网页文字正文 |

## 配置

复用现有：

```dotenv
SERPER_API_KEY=
TAVILY_API_KEY=
```

没有对应 Key 的 Provider 会跳过。

## 当前限制

- Tavily 顶层图片没有稳定来源页面时，`pageUrl` 为 `null`。
- 图片 URL 来自图片搜索 Provider，暂未逐张下载验证 MIME。
- 首版最多返回 20 张图片。
- 图片版权和使用许可仍需用户自行确认。
