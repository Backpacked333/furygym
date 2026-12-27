import type { Tone } from "@/components/ui";

/** What a Hyrox Hub post can be. The app lays each kind out differently. */
export const HUB_KINDS = {
  announcement: { label: "Announcement", tone: "accent" },
  video: { label: "Video", tone: "indigo" },
  offer: { label: "Member offer", tone: "warn" },
  shop: { label: "Shop", tone: "neutral" },
} as const satisfies Record<string, { label: string; tone: Tone }>;

export type HubKind = keyof typeof HUB_KINDS;
