// The stack's tests, run with Node's own test runner: npm run test:infra
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";

import { appDomain, getStages, type Stage, workflowApiUrl } from "../lib/stages";
import { contentSecurityPolicy, WebStack } from "../lib/web-stack";

const STAGE: Stage = { env: "dev", name: "dev", region: "us-east-1", account: "111111111111", tenant: "legal-service" };
// As in cdk.json: S3 access logs delivered through the logs bucket's policy, not ACLs.
const CONTEXT = { "@aws-cdk/aws-s3:serverAccessLogsUseBucketPolicy": true };

function builtApp(): string {
  const dist = mkdtempSync(join(tmpdir(), "dist-"));
  writeFileSync(join(dist, "index.html"), "<!doctype html>");
  return dist;
}

const template = Template.fromStack(
  new WebStack(new App({ context: CONTEXT }), "web", {
    stage: STAGE,
    webDist: builtApp(),
    env: { account: STAGE.account, region: STAGE.region },
  }),
);

describe("the immigration web stack", () => {
  it("keeps the app's bucket private, read by CloudFront only", () => {
    template.hasResourceProperties("AWS::S3::Bucket", {
      BucketName: "aidefinitive-immigration-web-dev",
      PublicAccessBlockConfiguration: {
        BlockPublicAcls: true,
        BlockPublicPolicy: true,
        IgnorePublicAcls: true,
        RestrictPublicBuckets: true,
      },
    });
    template.resourceCountIs("AWS::CloudFront::OriginAccessControl", 1);
  });

  it("serves the app at immigration.dev.ecm.distrupturs.com behind a WAF", () => {
    assert.equal(appDomain(STAGE), "immigration.dev.ecm.distrupturs.com");
    template.hasResourceProperties("AWS::CloudFront::Distribution", {
      DistributionConfig: Match.objectLike({
        Aliases: ["immigration.dev.ecm.distrupturs.com"],
        WebACLId: Match.anyValue(),
      }),
    });
    template.hasResourceProperties("AWS::Route53::RecordSet", {
      Name: "immigration.dev.ecm.distrupturs.com.",
      Type: "A",
    });
  });

  it("lets the browser call ECM, the workflow engine and Cognito, and nothing else", () => {
    const csp = contentSecurityPolicy(["us-east-1"], ["https://api.dev.ecm.distrupturs.com", workflowApiUrl(STAGE)]);
    const connect = csp.split("; ").find((part) => part.startsWith("connect-src")) ?? "";
    assert.match(connect, /https:\/\/workflows\.dev\.ecm\.distrupturs\.com/);
    assert.match(connect, /https:\/\/cognito-idp\.us-east-1\.amazonaws\.com/);
    assert.match(csp, /script-src 'self'(;|$)/);
  });

  it("only builds environments that are switched on", () => {
    assert.equal(getStages("dev").length, 1);
    assert.throws(() => getStages("prd"), /isn't enabled/);
  });
});
