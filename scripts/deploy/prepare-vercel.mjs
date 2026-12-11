import { mkdirSync, writeFileSync } from "node:fs";

// Use the same local project settings that next-on-pages creates for a Pages build.
const project = { projectId: "_", orgId: "_", settings: { framework: "nextjs" } };
mkdirSync(".vercel", { recursive: true });
try {
  writeFileSync(".vercel/project.json", JSON.stringify(project), { flag: "wx" });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
}
