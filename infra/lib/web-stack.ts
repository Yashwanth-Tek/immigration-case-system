/**
 * The immigration app, served by CloudFront, the same way as the ECM web app (aidefinitive-ecm-web's web-stack.ts):
 *
 *   browser ──► CloudFront (WAF, security headers)
 *                 /assets/*    the built app, cached for a year (file names change with their content)
 *                 other paths  index.html: the app routes in the browser (/cases, /admin, ...)
 *
 * Served at immigration.<env>.ecm.distrupturs.com with its own certificate. The bucket is private, read by CloudFront
 * with origin access control. Sign-in details come from ECM's API (login-config); the cases from the workflow engine.
 * The engine only answers browsers from the addresses in its stage's webOrigins (aidefinitive-workflows'
 * infra/config/stages.json): this app's address has to be added there.
 */
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as iam from "aws-cdk-lib/aws-iam";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import * as wafv2 from "aws-cdk-lib/aws-wafv2";
import type { Construct } from "constructs";
import { existsSync } from "node:fs";
import { join } from "node:path";

import { apiUrl, appDomain, enabledRegions, type Stage, workflowApiUrl, ZONE } from "./stages";

/** Any path without a file extension loads the app; a missing file (/assets/nothing.js) is still a 404. */
export const SPA_ROUTING = `
function handler(event) {
  var request = event.request;
  if (request.uri.indexOf('.') === -1) { request.uri = '/index.html'; }
  return request;
}`;

/** Only our own code runs; the browser talks to ECM's API, the workflow engine's API, Cognito and S3 (uploads,
 * previews), and nothing else. */
export function contentSecurityPolicy(regions: string[], apis: string[]): string {
  const s3 = [...regions.map((region) => `https://*.s3.${region}.amazonaws.com`), "https://*.s3.amazonaws.com"];
  const connect = [
    ...apis,
    ...regions.flatMap((region) => [
      `https://*.execute-api.${region}.amazonaws.com`,
      `https://cognito-idp.${region}.amazonaws.com`,
    ]),
  ];
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'", // React sets style attributes (the logo's swing, the hero's ribbons)
    ["img-src 'self' data: blob:", ...s3].join(" "), // the tab icon is a data: image; previews are signed S3 links
    "font-src 'self'",
    ["frame-src 'self' blob:", ...s3].join(" "), // PDF previews
    ["connect-src 'self'", ...connect, ...s3].join(" "),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export interface WebStackProps extends StackProps {
  stage: Stage;
  /** The built app: dist/, from npm run build:cloud. */
  webDist: string;
}

export class WebStack extends Stack {
  readonly distribution: cloudfront.Distribution;

  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);
    const { stage, webDist } = props;
    if (!existsSync(join(webDist, "index.html")))
      throw new Error(`${webDist}/index.html is missing: build the app first (npm run build:cloud)`);

    const logs = new s3.Bucket(this, "LogsBucket", {
      bucketName: `aidefinitive-immigration-web-logs-${stage.name}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
      encryption: s3.BucketEncryption.S3_MANAGED, // S3 access logs can only go to an SSE-S3 bucket
      enforceSSL: true,
      versioned: true,
      removalPolicy: RemovalPolicy.RETAIN,
      lifecycleRules: [{ expiration: Duration.days(365) }],
    });
    const app = new s3.Bucket(this, "AppBucket", {
      bucketName: `aidefinitive-immigration-web-${stage.name}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
      encryption: s3.BucketEncryption.S3_MANAGED, // public files once served, read by CloudFront with OAC
      enforceSSL: true,
      versioned: true,
      removalPolicy: RemovalPolicy.RETAIN,
      serverAccessLogsBucket: logs,
      serverAccessLogsPrefix: `aidefinitive-immigration-web-${stage.name}/`,
    });
    const domainName = appDomain(stage);
    const zone = route53.HostedZone.fromHostedZoneAttributes(this, "Zone", ZONE);
    // CloudFront needs its certificate in us-east-1, where this stack is.
    const certificate = new acm.Certificate(this, "Certificate", {
      domainName,
      validation: acm.CertificateValidation.fromDns(zone),
    });

    const securityHeadersBehavior: cloudfront.ResponseSecurityHeadersBehavior = {
      contentSecurityPolicy: {
        contentSecurityPolicy: contentSecurityPolicy(enabledRegions(stage.env), [apiUrl(stage), workflowApiUrl(stage)]),
        override: true,
      },
      strictTransportSecurity: {
        accessControlMaxAge: Duration.days(365),
        includeSubdomains: true,
        preload: true,
        override: true,
      },
      contentTypeOptions: { override: true },
      frameOptions: { frameOption: cloudfront.HeadersFrameOption.DENY, override: true },
      referrerPolicy: {
        referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
        override: true,
      },
    };
    const headers = new cloudfront.ResponseHeadersPolicy(this, "SecurityHeaders", {
      responseHeadersPolicyName: `immigration-web-${stage.name}`,
      securityHeadersBehavior,
    });
    // index.html: the browser checks for a new one on every load, so a deploy shows at once (its assets are hashed).
    const pageHeaders = new cloudfront.ResponseHeadersPolicy(this, "PageHeaders", {
      responseHeadersPolicyName: `immigration-web-page-${stage.name}`,
      securityHeadersBehavior,
      customHeadersBehavior: {
        customHeaders: [{ header: "Cache-Control", value: "no-cache", override: true }],
      },
    });
    const appOrigin = origins.S3BucketOrigin.withOriginAccessControl(app);

    this.distribution = new cloudfront.Distribution(this, "Distribution", {
      comment: `immigration web app (${stage.name})`,
      defaultRootObject: "index.html",
      defaultBehavior: {
        origin: appOrigin,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy: pageHeaders,
        cachePolicy: new cloudfront.CachePolicy(this, "PageCache", {
          cachePolicyName: `immigration-web-page-${stage.name}`,
          defaultTtl: Duration.seconds(0), // index.html: a deploy shows at once
          maxTtl: Duration.minutes(1),
          minTtl: Duration.seconds(0),
        }),
        functionAssociations: [
          {
            eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
            function: new cloudfront.Function(this, "SpaRouting", {
              functionName: `immigration-web-routing-${stage.name}`,
              code: cloudfront.FunctionCode.fromInline(SPA_ROUTING),
              runtime: cloudfront.FunctionRuntime.JS_2_0,
            }),
          },
        ],
      },
      additionalBehaviors: {
        "/assets/*": {
          origin: appOrigin,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          responseHeadersPolicy: headers,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        },
      },
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      domainNames: [domainName],
      certificate,
      minimumProtocolVersion: cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
      webAclId: this.webAcl(stage).attrArn,
    });

    const alias = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(this.distribution));
    new route53.ARecord(this, "AppRecord", { zone, recordName: domainName, target: alias });
    new route53.AaaaRecord(this, "AppRecordIpv6", { zone, recordName: domainName, target: alias });
    new CfnOutput(this, "AppUrl", { value: `https://${domainName}` });

    new s3deploy.BucketDeployment(this, "App", {
      sources: [s3deploy.Source.asset(webDist)],
      destinationBucket: app,
      distribution: this.distribution,
      distributionPaths: ["/index.html"],
    });
    this.checkovSkips();
  }

  /** Checks that can't pass yet, each with its reason (the rest are in .checkov.yaml). */
  private checkovSkips(): void {
    const distribution = this.distribution.node.defaultChild as cloudfront.CfnDistribution;
    distribution.addMetadata("checkov", {
      skip: [
        {
          id: "CKV_AWS_86",
          comment:
            "CloudFront's standard logs need a bucket with ACLs, which this stack's buckets refuse (BucketOwnerEnforced); to add: CloudFront logging to CloudWatch Logs.",
        },
      ],
    });
    (this.node.findChild("LogsBucket").node.defaultChild as s3.CfnBucket).addMetadata("checkov", {
      skip: [{ id: "CKV_AWS_18", comment: "The access logs bucket can't log its own access to itself." }],
    });
    // CDK's BucketDeployment publishes the app: its function writes and deletes in the app bucket, by design.
    for (const construct of this.node.findAll())
      if (construct instanceof iam.CfnPolicy && construct.node.path.includes("CDKBucketDeployment"))
        construct.addMetadata("checkov", {
          skip: [
            {
              id: "CKV_AWS_111",
              comment: "CDK's BucketDeployment writes and deletes the app's files; it's limited to the app bucket.",
            },
          ],
        });
  }

  /** AWS's common and known-bad-input rules, and a per-IP rate limit. CloudFront's WAF lives in us-east-1. */
  private webAcl(stage: Stage): wafv2.CfnWebACL {
    const visibility = (metricName: string) => ({
      cloudWatchMetricsEnabled: true,
      metricName,
      sampledRequestsEnabled: true,
    });
    const managed = (name: string, priority: number): wafv2.CfnWebACL.RuleProperty => ({
      name,
      priority,
      overrideAction: { none: {} },
      statement: { managedRuleGroupStatement: { vendorName: "AWS", name } },
      visibilityConfig: visibility(name),
    });
    return new wafv2.CfnWebACL(this, "WebAcl", {
      name: `immigration-web-${stage.name}`,
      scope: "CLOUDFRONT",
      defaultAction: { allow: {} },
      visibilityConfig: visibility(`immigration-web-${stage.name}`),
      rules: [
        managed("AWSManagedRulesCommonRuleSet", 0),
        managed("AWSManagedRulesKnownBadInputsRuleSet", 1),
        {
          name: "RateLimit",
          priority: 2,
          action: { block: {} },
          statement: { rateBasedStatement: { limit: 2000, aggregateKeyType: "IP" } },
          visibilityConfig: visibility("RateLimit"),
        },
      ],
    });
  }
}
