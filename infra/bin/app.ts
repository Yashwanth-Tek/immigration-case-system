/**
 * CDK app: the immigration web stack of one environment, in every region where it's enabled (infra/lib/stages.ts).
 *
 *   npm run build:cloud -- --env dev && npx cdk synth -c env=dev   -> immigration-web-dev
 */
import { App, Tags } from "aws-cdk-lib";
import { fileURLToPath } from "node:url";

import { getStages } from "../lib/stages";
import { WebStack } from "../lib/web-stack";

const app = new App();
const env = (app.node.tryGetContext("env") as string | undefined) ?? "dev";
for (const stage of getStages(env))
  new WebStack(app, `immigration-web-${stage.name}`, {
    stage,
    webDist: fileURLToPath(new URL("../../dist", import.meta.url)),
    env: { account: stage.account, region: stage.region },
  });

// Every resource carries these tags.
for (const [key, value] of Object.entries({ app: "immigration-web", env, owner: "platform", "data-class": "public" }))
  Tags.of(app).add(key, value);
