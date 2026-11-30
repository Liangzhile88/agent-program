import {
  discoverConfigFiles,
  resolveAppConfig,
  type LoadConfigOptions,
} from "../config/index.js";

function withoutFlag(
  args: readonly string[],
  flag: string,
): readonly string[] {
  return args.filter((argument) => argument !== flag);
}

export function handleConfigCommand(
  argv: readonly string[],
  options: LoadConfigOptions = {},
): boolean {
  if (argv[0] !== "config") {
    return false;
  }

  const action = argv[1] ?? "show";
  const rawArgs = argv.slice(2);
  const showSources = rawArgs.includes("--sources");
  const args = withoutFlag(rawArgs, "--sources");

  if (action === "path") {
    const files =
      args.length === 0
        ? discoverConfigFiles(options)
        : resolveAppConfig(args, options).files;
    console.log(
      files
        .map(
          (file) =>
            `${file.source}\t${file.exists ? "found" : "missing"}\t${file.path}`,
        )
        .join("\n"),
    );
    return true;
  }

  if (action === "validate") {
    const resolved = resolveAppConfig(args, options);
    const found = resolved.files.filter((file) => file.exists).length;
    console.log(`配置有效，发现 ${found} 个配置文件。`);
    return true;
  }

  if (action === "show") {
    const resolved = resolveAppConfig(args, options);
    console.log(JSON.stringify(resolved.config, null, 2));

    if (showSources) {
      console.log("\n配置来源：");
      for (const [path, source] of Object.entries(resolved.sources).sort()) {
        console.log(`${path}: ${source}`);
      }
    }

    return true;
  }

  throw new Error(
    `未知 config 命令：${action}，可选 path、validate、show。`,
  );
}
