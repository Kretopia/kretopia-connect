import type { ReactNode } from "react";
import type { KretoSceneId } from "@/components/brand/KretoScene";
import { FeatureTabBar, FeatureTabIntro, type FeatureTabDef } from "@/components/features/kit/FeatureTabs";

export type KrePayTabDef = FeatureTabDef;
export const KrePayTabBar = FeatureTabBar;

/** The head of a KrePay tab: the shared intro banner, signed KrePay. */
export function KrePayTabIntro(props: { title: string; body: string; scene: KretoSceneId; children?: ReactNode }) {
  return <FeatureTabIntro eyebrow="KrePay" {...props} />;
}
