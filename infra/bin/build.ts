/**
 * Builds the app for one environment, with that environment's addresses from infra/lib/stages.ts, so the build and
 * the stack never disagree:
 *
 *   npm run build:cloud -- dev   -> dist/, calling api.dev..., workflows.dev... for the dev tenant
 */
import { build } from "vite";

import { apiUrl, getStages, workflowApiUrl } from "../lib/stages";

const env = process.argv[2] ?? "dev";
const [stage] = getStages(env); // every region of an env serves the same tenant; the home region's addresses are used
if (!stage) throw new Error(`env ${env} isn't enabled`);

const addresses = {
  VITE_ECM_API_URL: apiUrl(stage),
  VITE_ENGINE_API_URL: workflowApiUrl(stage),
  VITE_TENANT: stage.tenant,
};
Object.assign(process.env, addresses);
for (const [name, value] of Object.entries(addresses)) console.log(`${name}=${value}`);

await build({ mode: "production" });
