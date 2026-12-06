import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, useColorScheme,
  type TextInputProps, type ViewStyle,
} from "react-native";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Check, ChevronLeft } from "lucide-react-native";
import { HIT, SP, TYPE } from "@/constants/tokens";
import { hasApprovedMountainImage, mountainImageUri } from "@/utils/mountainImage";
import { useColors } from "@/hooks/useColors";
import { LEGACY_DAYLIGHT } from "@/constants/colors";

/** Semantic Mountain Legacy palette derived from useColors, so the feature
 *  follows the app's light and dark schemes instead of fixed dark surfaces. */
export function useLegacyTheme() {
  const existing = useColors();
  const scheme = useColorScheme();
  const c = scheme === "dark" ? existing : { ...existing, ...LEGACY_DAYLIGHT };
  return useMemo(() => ({
    scheme: scheme === "dark" ? "dark" as const : "light" as const,
    bg: c.background,
    panel: c.card,
    panelSub: c.secondary,
    border: c.border,
    text: c.foreground,
    textStrong: c.secondaryForeground,
    textMuted: c.mutedForeground,
    textDim: c.mutedForeground,
    textFaint: `${c.mutedForeground}88`,
    accent: c.primary,
    accentInk: c.primaryForeground,
    accentDim: `${c.primary}22`,
    accentLine: `${c.primary}66`,
    hairline: c.border,
    warning: c.warning,
    danger: c.danger,
    panelGradient: [c.card, c.secondary, c.background] as const,
    scrim: [`${c.background}00`, `${c.background}C8`] as const,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [scheme]);
}
export type LegacyTheme = ReturnType<typeof useLegacyTheme>;

/** Approved mountain artwork with a designed ridge placeholder — never a broken image. */
export function PeakArt({ name, height = 120, style, rounded = 10 }: { name: string; height?: number; style?: ViewStyle; rounded?: number }) {
  const t = useLegacyTheme();
  const uri = hasApprovedMountainImage(name) ? mountainImageUri(name, { width: 480, height: 360 }) : null;
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  return (
    <View style={[{ height, borderRadius: rounded, overflow: "hidden", backgroundColor: t.panelSub }, style]}>
      {uri && !failed ? (
        <ExpoImage source={{ uri }} onError={() => setFailed(true)} style={StyleSheet.absoluteFill}
          contentFit="cover" accessibilityLabel={`${name} mountain artwork`} />
      ) : (
        <View style={StyleSheet.absoluteFill} accessible accessibilityLabel={`${name}, artwork not available`}>
          <LinearGradient colors={t.panelGradient} style={StyleSheet.absoluteFill} />
          <View style={[ridge, { left: "-10%", bottom: -height * 0.9, width: height * 1.3, height: height * 1.3, backgroundColor: t.border }]} />
          <View style={[ridge, { left: "38%", bottom: -height * 1.05, width: height * 1.5, height: height * 1.5, backgroundColor: t.accentDim }]} />
        </View>
      )}
      <LinearGradient colors={["rgba(5,9,11,0)", "rgba(5,9,11,0.72)"]} style={StyleSheet.absoluteFill} />
    </View>
  );
}
const ridge: ViewStyle = { position: "absolute", borderRadius: 14, transform: [{ rotate: "45deg" }] };

export function Chip({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  const t = useLegacyTheme();
  return (
    <Pressable onPress={onPress} testID={testID} hitSlop={HIT.slop}
      accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={label}
      style={[base.chip, { backgroundColor: on ? t.accent : t.panelSub, borderColor: on ? t.accent : t.border }]}>
      {on ? <Check size={12} color={t.accentInk} strokeWidth={3} /> : null}
      <Text style={[base.chipText, { color: on ? t.accentInk : t.textStrong }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const t = useLegacyTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text style={[base.eyebrow, { color: t.textMuted }]}>{label.toUpperCase()}</Text>
      <TextInput placeholderTextColor={t.textFaint} accessibilityLabel={label} {...props}
        style={[base.input, { backgroundColor: t.panelSub, borderColor: t.border, color: t.text }, props.multiline && { minHeight: 96, textAlignVertical: "top" }, props.style]} />
      {hint ? <Text style={[base.caption, { color: t.textDim }]}>{hint}</Text> : null}
    </View>
  );
}

export function Notice({ text, tone = "info", testID }: { text: string; tone?: "info" | "warn" | "error"; testID?: string }) {
  const t = useLegacyTheme();
  const color = tone === "error" ? t.danger : tone === "warn" ? t.warning : t.textMuted;
  return (
    <View testID={testID} accessibilityRole={tone === "error" ? "alert" : undefined}
      style={[base.notice, { borderColor: tone === "info" ? t.border : `${color}66`, backgroundColor: t.panel }]}>
      <Text style={[base.noticeText, { color }]}>{text}</Text>
    </View>
  );
}

export function SkeletonBlock({ height, style }: { height: number; style?: ViewStyle }) {
  const t = useLegacyTheme();
  return <View style={[{ height, borderRadius: 10, backgroundColor: t.panelSub, opacity: 0.7 }, style]} />;
}

export function Panel({ children, style, testID }: { children: React.ReactNode; style?: ViewStyle; testID?: string }) {
  const t = useLegacyTheme();
  return <View testID={testID} style={[{ borderRadius: 10, borderWidth: 1, borderColor: t.border, backgroundColor: t.panel, overflow: "hidden" }, style]}>{children}</View>;
}

export function LButton({ label, onPress, variant = "primary", icon, disabled, compact, accessibilityHint, testID, style }: {
  label: string; onPress?: () => void; variant?: "primary" | "secondary" | "quiet"; icon?: React.ReactNode;
  disabled?: boolean; compact?: boolean; accessibilityHint?: string; testID?: string; style?: ViewStyle;
}) {
  const t = useLegacyTheme();
  const v = variant === "primary" ? { bg: t.accent, fg: t.accentInk, bd: t.accent }
    : variant === "secondary" ? { bg: t.panelSub, fg: t.text, bd: t.border } : { bg: "transparent", fg: t.textMuted, bd: "transparent" };
  return (
    <Pressable onPress={onPress} disabled={disabled} testID={testID} accessibilityRole="button" accessibilityLabel={label}
      accessibilityHint={accessibilityHint} accessibilityState={{ disabled: !!disabled }}
      style={({ pressed }) => [base.button, compact && { minHeight: 40, paddingHorizontal: SP.md },
        { backgroundColor: v.bg, borderColor: v.bd, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }, style]}>
      {icon}
      <Text style={[base.buttonText, compact && { fontSize: 12.5 }, { color: v.fg }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function Segmented<V extends string>({ options, value, onChange, testID }: {
  options: { value: V; label: string }[]; value: V; onChange: (v: V) => void; testID?: string;
}) {
  const t = useLegacyTheme();
  return (
    <View style={[base.seg, { backgroundColor: t.panelSub, borderColor: t.border }]} testID={testID} accessibilityRole="tablist">
      {options.map(o => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            accessibilityLabel={o.label} testID={testID ? `${testID}-${o.value}` : undefined}
            style={[base.segItem, on && { backgroundColor: t.accent }]}>
            <Text style={[base.segText, { color: on ? t.accentInk : t.textMuted }]} numberOfLines={1}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Header({ title, onBack, backTestID }: { title: string; onBack: () => void; backTestID?: string }) {
  const t = useLegacyTheme();
  return (
    <View style={base.header}>
      <Pressable onPress={onBack} hitSlop={HIT.slop} accessibilityRole="button" accessibilityLabel="Back" testID={backTestID}
        style={[base.headerBack, { backgroundColor: t.panelSub, borderColor: t.border }]}>
        <ChevronLeft size={20} color={t.text} />
      </Pressable>
      <Text style={[base.headerTitle, { color: t.text }]} accessibilityRole="header" numberOfLines={1}>{title.toUpperCase()}</Text>
      <View style={{ width: 40 }} />
    </View>
  );
}

export function EmptyState({ title, body, icon, action, onAction, testID }: {
  title: string; body?: string; icon?: React.ReactNode; action?: string; onAction?: () => void; testID?: string;
}) {
  const t = useLegacyTheme();
  return (
    <View style={base.empty} testID={testID}>
      {icon}
      <Text style={[base.emptyTitle, { color: t.text }]}>{title}</Text>
      {body ? <Text style={[base.emptyBody, { color: t.textMuted }]}>{body}</Text> : null}
      {action && onAction ? <LButton label={action} onPress={onAction} variant="secondary" compact /> : null}
    </View>
  );
}

export function Pill({ label, tone }: { label: string; tone: string }) {
  return (
    <View style={[base.pill, { borderColor: `${tone}80`, backgroundColor: `${tone}1F` }]}>
      <Text style={[base.pillText, { color: tone }]} numberOfLines={1}>{label.toUpperCase()}</Text>
    </View>
  );
}

export function Spinner() {
  const t = useLegacyTheme();
  return <ActivityIndicator color={t.accent} />;
}

export const base = StyleSheet.create({
  chip: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1 },
  chipText: { ...TYPE.smallBold },
  eyebrow: { ...TYPE.eyebrow },
  caption: { ...TYPE.caption, lineHeight: 16 },
  input: { minHeight: 48, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, fontFamily: "Inter_500Medium", fontSize: 15 },
  notice: { borderWidth: 1, borderRadius: 8, padding: SP.md },
  noticeText: { fontFamily: "Inter_400Regular", fontSize: 12.5, lineHeight: 18 },
  button: { minHeight: 50, borderRadius: 10, borderWidth: 1, paddingHorizontal: SP.lg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  buttonText: { fontFamily: "Inter_700Bold", fontSize: 15 },
  seg: { flexDirection: "row", borderRadius: 10, borderWidth: 1, padding: 3, gap: 3 },
  segItem: { flex: 1, minHeight: 38, borderRadius: 7, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  segText: { fontFamily: "Inter_600SemiBold", fontSize: 12.5 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, minHeight: 48 },
  headerBack: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  headerTitle: { ...TYPE.eyebrow, letterSpacing: 2, flex: 1, textAlign: "center" },
  empty: { alignItems: "center", gap: SP.sm, paddingVertical: SP.xxl, paddingHorizontal: SP.lg },
  emptyTitle: { fontFamily: "Inter_700Bold", fontSize: 17, textAlign: "center" },
  emptyBody: { fontFamily: "Inter_400Regular", fontSize: 13.5, lineHeight: 20, textAlign: "center", marginBottom: SP.sm },
  pill: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 4 },
  pillText: { ...TYPE.eyebrow, fontSize: 9.5 },
});
