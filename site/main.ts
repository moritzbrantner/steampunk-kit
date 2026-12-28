import { showcase } from "@moritzbrantner/asset-kit-core/stage";
import { scenes } from "./scenes.ts";

await showcase({
  title: "Steampunk",
  tagline: "Machines that really run: every wheel is driven, every puff has a stroke behind it.",
  repository: "https://github.com/moritzbrantner/steampunk-kit",
  theme: { accent: "#d99a3c", paper: "#1d1917", ink: "#f1e7d8" },
  scenes,
});
