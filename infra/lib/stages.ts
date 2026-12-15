/**
 * The environments (dev, stg, prd) in each region, as in the ECM web app (aidefinitive-ecm-web's infra/lib/stages.ts):
 * the immigration app is deployed where ECM and the workflow engine are, with the same stage names, and calls that
 * stage's ECM API and workflow engine.
 */

export const ENVS = ["dev", "stg", "prd"] as const;
export type Env = (typeof ENVS)[number];

interface EnvConfig {
  enabled: boolean; // a disabled env isn't synthesized or deployed in this region
  account: string; // the AWS account id: required, never taken from the credentials running cdk
  tenant: string; // the firm whose app this is (its ECM slug): the app signs people in to this tenant only
}

// Each region and the envs deployed there. The first region is the home region: its names don't include the region.
export const REGIONS: Record<string, Partial<Record<Env, EnvConfig>>> = {
  "us-east-1": {
    dev: { enabled: true, account: "448592647491", tenant: "legal-service" },
    stg: { enabled: false, account: "448592647491", tenant: "legal-service" },
    prd: { enabled: false, account: "448592647491", tenant: "legal-service" },
  },
};

export interface Stage {
  env: Env;
  name: string; // in every resource name: the env, then the region outside the home region
  region: string;
  account: string;
  tenant: string;
}

export function getStages(env: string): Stage[] {
  if (!ENVS.includes(env as Env)) throw new Error(`env must be one of ${ENVS.join(", ")}`);
  const home = Object.keys(REGIONS)[0];
  const stages = Object.entries(REGIONS).flatMap(([region, envs]) => {
    const config = envs[env as Env];
    if (!config?.enabled) return [];
    if (!/^\d{12}$/.test(config.account))
      throw new Error(`account must be a 12-digit AWS account id, not "${config.account}"`);
    if (!/^[a-z0-9-]+$/.test(config.tenant)) throw new Error(`tenant must be an ECM slug, not "${config.tenant}"`);
    return [
      {
        env: env as Env,
        name: region === home ? env : `${env}-${region}`,
        region,
        account: config.account,
        tenant: config.tenant,
      },
    ];
  });
  if (stages.length === 0) throw new Error(`env ${env} isn't enabled in any region in infra/lib/stages.ts`);
  return stages;
}

/** ECM's Route 53 zone (aidefinitive-ecm's ecm-dns stack), shared by every environment. */
export const ZONE = { hostedZoneId: "Z09387173HBPIX421W7A2", zoneName: "ecm.distrupturs.com" };

/** The app's address: immigration.<env>.ecm.distrupturs.com, or immigration.ecm.distrupturs.com in production. */
export function appDomain(stage: Stage): string {
  return stage.env === "prd" ? `immigration.${ZONE.zoneName}` : `immigration.${stage.env}.${ZONE.zoneName}`;
}

/** ECM's API for this stage, matching aidefinitive-ecm's infra/config/stages.py. */
export function apiUrl(stage: Stage): string {
  return stage.env === "prd" ? `https://api.${ZONE.zoneName}` : `https://api.${stage.env}.${ZONE.zoneName}`;
}

/** The workflow engine's API (aidefinitive-workflows' apiDomain), where the immigration cases live. */
export function workflowApiUrl(stage: Stage): string {
  return stage.env === "prd" ? `https://workflows.${ZONE.zoneName}` : `https://workflows.${stage.env}.${ZONE.zoneName}`;
}

/** The regions whose APIs and user pools the browser may call (the CSP). */
export function enabledRegions(env: Env): string[] {
  return Object.entries(REGIONS)
    .filter(([, envs]) => envs[env]?.enabled)
    .map(([region]) => region);
}
