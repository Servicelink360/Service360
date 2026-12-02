import { IConfig } from "@app/interfaces/IConfig";

const readReactEnv = (key: string): string => {
  if (typeof process === "undefined" || !process.env) {
    return "";
  }
  const v = process.env[key];
  return typeof v === "string" ? v : "";
};

/** © SERVICELINK {current year} — year updates automatically. */
const buildFooterText = (): string => {
  const brand = readReactEnv("REACT_APP_FOOTER_BRAND") || "SERVICELINK";
  return `© ${brand} ${new Date().getFullYear()}`;
};

const truthyEnv = (key: string): boolean => {
  const v = readReactEnv(key).trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes" || v === "on";
};

/**
 * Demo sample seeding for Asset/PPE report templates.
 * Production default: OFF. Set REACT_APP_ALLOW_SAMPLE_SEED=true or REACT_APP_DEMO_MODE=true.
 */
export const allowSampleSeed = (): boolean =>
  truthyEnv("REACT_APP_ALLOW_SAMPLE_SEED") || truthyEnv("REACT_APP_DEMO_MODE");

// UAT: DEV | UAT | PRODUCTION | DEBUG
const env: IConfig = {
  version: readReactEnv("REACT_APP_VERSION"),
  siteName: readReactEnv("REACT_APP_SITE_NAME"),
  footerText: buildFooterText(),
  footerCompanyUrl: readReactEnv("REACT_APP_FOOTER_COMPANY_URL") || "https://servicelink.net.au/",
  orderApiURL: readReactEnv("REACT_APP_ORDER_API_URL"),
};

export default env;
