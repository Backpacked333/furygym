function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing environment variable ${name}. See apps/web/.env.example.`);
  return value;
}

export const env = {
  get supabaseUrl() {
    return required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
  },
  get supabaseAnonKey() {
    return required("NEXT_PUBLIC_SUPABASE_ANON_KEY", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  },
  get supabaseServiceRoleKey() {
    return required("SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_SERVICE_ROLE_KEY);
  },
  get siteUrl() {
    return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  },
  get stripeSecretKey() {
    return process.env.STRIPE_SECRET_KEY || null;
  },
  get stripeWebhookSecret() {
    return process.env.STRIPE_WEBHOOK_SECRET || null;
  },
  get stripeAutomaticTax() {
    return process.env.STRIPE_AUTOMATIC_TAX === "true";
  },
  get anthropicApiKey() {
    return process.env.ANTHROPIC_API_KEY || null;
  },
  get anthropicModel() {
    return process.env.ANTHROPIC_MODEL || null;
  },
  /** Apple's push service. Null unless all four are set. */
  get apns() {
    const { APNS_KEY_ID: keyId, APNS_TEAM_ID: teamId, APNS_PRIVATE_KEY: key, APNS_BUNDLE_ID: bundleId } = process.env;
    // Hosts that keep a variable on one line store the key's line breaks as \n.
    return keyId && teamId && key && bundleId ? { keyId, teamId, privateKey: key.replace(/\\n/g, "\n"), bundleId } : null;
  },
  get pushSecret() {
    return process.env.PUSH_SECRET || null;
  },
  /** The WHOOP app registered by the gym. Null unless both are set. */
  get whoop() {
    const { WHOOP_CLIENT_ID: clientId, WHOOP_CLIENT_SECRET: clientSecret } = process.env;
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  },
  /** Protects members' face photos for camera tracking. Null means photos cannot be kept. */
  get visionPhotoKey() {
    const key = process.env.VISION_PHOTO_KEY || "";
    return key.length >= 32 ? key : null;
  },
  get iosAppScheme() {
    return process.env.IOS_APP_SCHEME || "hyroxgym";
  },
};
