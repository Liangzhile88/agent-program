# Web Assets 图片链接工具

## 用途

`web-assets` 用于从以下来源生成可直接打开的图片链接：

- 普通网页
- GitHub 仓库或目录
- 已知图片 URL

它不会把二进制图片交给文本 Fetch API，而是先发现图片 URL，再验证或通过 GitHub Tree API 确认文件存在。

## 调用

Agent 可以在需要图片素材时调用：

```json
{
  "url": "https://github.com/TareLX/Milk-Frog",
  "maxAssets": 3
}
```

返回：

```json
{
  "ok": true,
  "sourceUrl": "https://github.com/TareLX/Milk-Frog",
  "images": [
    {
      "url": "https://raw.githubusercontent.com/TareLX/Milk-Frog/main/assets/generated/items/bath-wash.png",
      "sourceUrl": "https://github.com/TareLX/Milk-Frog",
      "alt": "bath-wash.png",
      "contentType": "image/png",
      "bytes": null,
      "validation": "github-tree"
    }
  ],
  "skipped": 197
}
```

## 验证模式

### `http`

普通网页图片和直接图片 URL 使用 HTTP 验证：

```text
HEAD 请求
-> Content-Type 是否为 image/*
-> 失败时使用 GET Range bytes=0-0
```

未通过图片 MIME 验证的资源不会返回。

### `github-tree`

GitHub 仓库使用 Git Tree API：

```text
GET /repos/{owner}/{repo}/git/trees/{branch}?recursive=1
```

确认对应文件是 `blob` 后，构造：

```text
https://raw.githubusercontent.com/{owner}/{repo}/{branch}/{path}
```

如果当前环境无法访问 `raw.githubusercontent.com`，仍可返回 `github-tree` 验证链接，因为文件存在性已由 GitHub API 确认。

## 普通网页提取

从 HTML 中提取：

- `<img src>`
- `data-src`
- `data-original`
- `srcset`
- `og:image`
- CSS `url(...)`

相对地址会转换为绝对 URL，并按 URL 去重。

## 配置

可选：

```dotenv
GITHUB_TOKEN=
```

配置 GitHub Token 后：

- GitHub API 速率限制更高。
- 可以访问 Token 有权限的私有仓库。

Token 不会写入返回结果或 `.dsh` 配置。

## 安全边界

- 只允许 HTTP/HTTPS。
- 继续使用 ResearchScope 域名范围。
- 默认只验证链接，不下载图片。
- 每个资源只读取必要响应头或单个字节。
- 不执行 SVG 中的脚本。
- 通过并发限制避免大量请求同时发出。

## CLI 使用

当 web-search 或 web-fetch 启用时，`web-assets` 会自动加入 Agent 工具列表。

可以直接问：

```text
帮我列出这个 GitHub 仓库前 10 个可以直接打开的图片链接：
https://github.com/TareLX/Milk-Frog
```

系统提示要求模型优先调用 `web-assets`，不能猜测 GitHub raw 路径。

如果只有图片关键词而没有具体网页，应使用 [Web Image Search](web-image-search.md)。
