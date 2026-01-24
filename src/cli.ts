#!/usr/bin/env node

import chalk from "chalk";
import ora from "ora";

const API_BASE = "https://polite-hare-398.convex.site";
const VERSION = "0.1.0";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────

interface Tool {
  _id: string;
  name: string;
  repo: string;
  description: string;
  type: "cli" | "mcp" | "api" | "sdk" | "library";
  language?: string;
  categories: string[];
  principles: string[];
  score: number;
  status: "pending" | "verified" | "rejected";
  verifiedAt?: number;
}

interface ToolsResponse {
  tools: Tool[];
  count: number;
}

interface SubmitResponse {
  success: boolean;
  id: string;
  message: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

const isJSON = process.argv.includes("--json");
const isText = process.argv.includes("--text");
const outputMode = isJSON ? "json" : isText ? "text" : "json"; // Default to JSON for agents

function output(data: unknown, textFormatter?: () => void): void {
  if (outputMode === "json") {
    console.log(JSON.stringify(data, null, 2));
  } else if (textFormatter) {
    textFormatter();
  }
}

function error(message: string): never {
  if (outputMode === "json") {
    console.error(JSON.stringify({ error: message }));
  } else {
    console.error(chalk.red("Error:"), message);
  }
  process.exit(1);
}

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `HTTP ${res.status}`);
  }

  return data as T;
}

function formatType(type: string): string {
  const colors: Record<string, (s: string) => string> = {
    cli: chalk.cyan,
    mcp: chalk.magenta,
    api: chalk.yellow,
    sdk: chalk.blue,
    library: chalk.green,
  };
  return (colors[type] || chalk.white)(type.toUpperCase());
}

function formatPrinciple(p: string): string {
  const labels: Record<string, string> = {
    json: "JSON Output",
    errors: "Structured Errors",
    natural: "Natural Language",
    brief: "Brief Commands",
    bulk: "Bulk Operations",
    local: "Self-Contained",
    health: "Health/Introspection",
    deeplinks: "Deep Links",
  };
  return labels[p] || p;
}

// ─────────────────────────────────────────────────────────────────────────────
// Commands
// ─────────────────────────────────────────────────────────────────────────────

async function list(type?: string): Promise<void> {
  const spinner = outputMode === "text" ? ora("Fetching tools...").start() : null;

  try {
    const query = type ? `?type=${type}` : "";
    const { tools, count } = await api<ToolsResponse>(`/api/tools${query}`);

    spinner?.stop();

    output({ tools, count }, () => {
      if (count === 0) {
        console.log(chalk.dim("No tools found."));
        return;
      }

      console.log(chalk.bold(`\n  ${chalk.green("◆")} ${count} verified tool${count === 1 ? "" : "s"}\n`));

      for (const tool of tools) {
        console.log(`  ${formatType(tool.type)} ${chalk.bold(tool.name)}`);
        console.log(`      ${chalk.dim(tool.repo)}`);
        console.log(`      ${tool.description.slice(0, 70)}${tool.description.length > 70 ? "..." : ""}`);
        if (tool.principles.length > 0) {
          console.log(`      ${chalk.dim(tool.principles.map(formatPrinciple).join(" · "))}`);
        }
        console.log();
      }
    });
  } catch (err) {
    spinner?.fail("Failed to fetch tools");
    error(err instanceof Error ? err.message : String(err));
  }
}

async function search(query: string): Promise<void> {
  const spinner = outputMode === "text" ? ora(`Searching for "${query}"...`).start() : null;

  try {
    const { tools, count } = await api<ToolsResponse>(
      `/api/tools?search=${encodeURIComponent(query)}`
    );

    spinner?.stop();

    output({ tools, count, query }, () => {
      if (count === 0) {
        console.log(chalk.dim(`No tools matching "${query}".`));
        return;
      }

      console.log(chalk.bold(`\n  ${chalk.green("◆")} ${count} result${count === 1 ? "" : "s"} for "${query}"\n`));

      for (const tool of tools) {
        console.log(`  ${formatType(tool.type)} ${chalk.bold(tool.name)}`);
        console.log(`      ${chalk.dim(tool.repo)}`);
        console.log(`      ${tool.description.slice(0, 70)}${tool.description.length > 70 ? "..." : ""}`);
        console.log();
      }
    });
  } catch (err) {
    spinner?.fail("Search failed");
    error(err instanceof Error ? err.message : String(err));
  }
}

async function get(repo: string): Promise<void> {
  const spinner = outputMode === "text" ? ora(`Fetching ${repo}...`).start() : null;

  try {
    const tool = await api<Tool>(`/api/tools/repo?repo=${encodeURIComponent(repo)}`);

    spinner?.stop();

    output(tool, () => {
      console.log();
      console.log(`  ${formatType(tool.type)} ${chalk.bold.white(tool.name)}`);
      console.log(`  ${chalk.dim("─".repeat(50))}`);
      console.log();
      console.log(`  ${chalk.dim("Repo:")}        ${tool.repo}`);
      console.log(`  ${chalk.dim("Language:")}    ${tool.language || "—"}`);
      console.log(`  ${chalk.dim("Status:")}      ${tool.status === "verified" ? chalk.green("✓ Verified") : tool.status}`);
      console.log(`  ${chalk.dim("Score:")}       ${tool.score}`);
      console.log();
      console.log(`  ${tool.description}`);
      console.log();
      if (tool.categories.length > 0) {
        console.log(`  ${chalk.dim("Categories:")}  ${tool.categories.join(", ")}`);
      }
      if (tool.principles.length > 0) {
        console.log(`  ${chalk.dim("Principles:")}  ${tool.principles.map(formatPrinciple).join(", ")}`);
      }
      console.log();
    });
  } catch (err) {
    spinner?.fail("Failed to fetch tool");
    error(err instanceof Error ? err.message : String(err));
  }
}

async function submit(args: string[]): Promise<void> {
  // Parse --key value pairs
  const data: Record<string, string | string[]> = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith("--") && arg !== "--json" && arg !== "--text") {
      const key = arg.slice(2);
      const value = args[++i];

      if (!value || value.startsWith("--")) {
        error(`Missing value for --${key}`);
      }

      if (key === "categories" || key === "principles") {
        data[key] = value.split(",").map((s) => s.trim());
      } else {
        data[key] = value;
      }
    }
  }

  // Validate required fields
  const required = ["name", "repo", "description", "type"];
  for (const field of required) {
    if (!data[field]) {
      error(`Missing required field: --${field}`);
    }
  }

  const validTypes = ["cli", "mcp", "api", "sdk", "library"];
  if (!validTypes.includes(data.type as string)) {
    error(`Invalid type "${data.type}". Must be one of: ${validTypes.join(", ")}`);
  }

  const spinner = outputMode === "text" ? ora("Submitting tool...").start() : null;

  try {
    const result = await api<SubmitResponse>("/api/tools/submit", {
      method: "POST",
      body: JSON.stringify(data),
    });

    spinner?.succeed("Tool submitted!");

    output(result, () => {
      console.log();
      console.log(`  ${chalk.green("✓")} ${chalk.bold("Submitted successfully!")}`);
      console.log();
      console.log(`  ${chalk.dim("ID:")} ${result.id}`);
      console.log(`  ${chalk.dim("Status:")} Pending verification`);
      console.log();
      console.log(chalk.dim("  Your tool will appear in the registry after verification."));
      console.log();
    });
  } catch (err) {
    spinner?.fail("Submission failed");
    error(err instanceof Error ? err.message : String(err));
  }
}

function help(): void {
  const logo = `
  ${chalk.green("◆")} ${chalk.bold("toolsforagents")} ${chalk.dim(`v${VERSION}`)}
  ${chalk.dim("Discover and submit agent-friendly tools")}
`;

  const usage = `
${chalk.bold("USAGE")}
  ${chalk.cyan("tfa")} ${chalk.dim("<command>")} ${chalk.dim("[options]")}

${chalk.bold("COMMANDS")}
  ${chalk.cyan("list")} ${chalk.dim("[--type <type>]")}     List verified tools
  ${chalk.cyan("search")} ${chalk.dim("<query>")}           Search tools by name
  ${chalk.cyan("get")} ${chalk.dim("<repo>")}               Get tool details (e.g., user/repo)
  ${chalk.cyan("submit")}                     Submit a new tool

${chalk.bold("OPTIONS")}
  ${chalk.dim("--json")}                      Output as JSON (default)
  ${chalk.dim("--text")}                      Output as formatted text
  ${chalk.dim("--type")} ${chalk.dim("<type>")}             Filter by: cli, mcp, api, sdk, library

${chalk.bold("SUBMIT")}
  ${chalk.cyan("tfa submit")} ${chalk.dim("--name")} my-tool ${chalk.dim("--repo")} user/repo ${chalk.dim("--description")} "..." ${chalk.dim("--type")} cli

  ${chalk.bold("Required:")}
    ${chalk.dim("--name")} <name>             Tool name
    ${chalk.dim("--repo")} <user/repo>        GitHub repository
    ${chalk.dim("--description")} <text>      What it does
    ${chalk.dim("--type")} <type>             cli, mcp, api, sdk, or library

  ${chalk.bold("Optional:")}
    ${chalk.dim("--language")} <lang>         Primary language
    ${chalk.dim("--categories")} <a,b,c>      Comma-separated categories
    ${chalk.dim("--principles")} <a,b,c>      json, errors, natural, brief, bulk, local, health, deeplinks

${chalk.bold("EXAMPLES")}
  ${chalk.dim("# List all CLI tools")}
  tfa list --type cli --text

  ${chalk.dim("# Search for task tools")}
  tfa search task

  ${chalk.dim("# Get tool details")}
  tfa get haasonsaas/things-agent-cli --text

  ${chalk.dim("# Submit a tool")}
  tfa submit --name my-tool --repo user/my-tool --description "Agent-friendly task manager" --type cli --principles json,errors,bulk

${chalk.dim("https://toolsforagents.dev")}
`;

  console.log(logo);
  console.log(usage);
}

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((a) => a !== "--json" && a !== "--text");
  const [command, ...rest] = args;

  try {
    switch (command) {
      case "list":
      case "ls": {
        const typeIdx = rest.indexOf("--type");
        const type = typeIdx !== -1 ? rest[typeIdx + 1] : undefined;
        await list(type);
        break;
      }

      case "search":
      case "s":
        if (!rest[0]) error("Usage: tfa search <query>");
        await search(rest[0]);
        break;

      case "get":
      case "info":
        if (!rest[0]) error("Usage: tfa get <repo>");
        await get(rest[0]);
        break;

      case "submit":
      case "add":
        await submit(rest);
        break;

      case "help":
      case "--help":
      case "-h":
      case undefined:
        help();
        break;

      case "version":
      case "--version":
      case "-v":
        console.log(VERSION);
        break;

      default:
        error(`Unknown command: ${command}. Run "tfa help" for usage.`);
    }
  } catch (err) {
    error(err instanceof Error ? err.message : String(err));
  }
}

main();
