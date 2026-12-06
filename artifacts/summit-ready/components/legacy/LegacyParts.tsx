import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, useColorScheme,
  type TextInputProps, type ViewStyle,
} from "react-native";
import { Image as ExpoImage } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Check, ChevronDown, ChevronLeft, Info } from "lucide-react-native";
import { HIT, LEGACY_PROFILE, SP, TYPE } from "@/constants/tokens";
import { hasApprovedMountainImage, mountainImageUri } from "@/utils/mountainImage";

/** Mountain Legacy tokens, matching the Profile Elevation Bank card: navy/black
 *  surfaces, blue ascent accent, Inter. The app's light and dark palettes in
 *  constants/colors are identical dark palettes, so Legacy follows them with one
 *  scheme rather than inventing a separate daylight theme. Status colours come
 *  from LEGACY_PROFILE in constants/tokens. */
export function useLegacyTheme() {
  const scheme = useColorScheme();
  return useMemo(() => {
    const L = LEGACY_PROFILE;
    return {
      scheme: scheme === "light" ? "light" as const : "dark" as const,
      bg: L.bg, panel: L.panel, panelSub: L.panelSub, border: L.border, hairline: L.hairline,
      text: L.text, textStrong: L.textStrong, textMuted: L.textMuted, textDim: L.textDim, textFaint: L.textFaint,
      accent: L.accent, accentText: L.accentText, accentInk: L.accentInk, accentDim: L.accentDim, accentLine: L.accentLine,
      warning: L.warning, danger: L.danger, verified: L.verified,
      panelGradient: L.gradient, scrim: L.scrim, photoScrim: L.photoScrim,
      onPhoto: L.onPhoto, onPhotoMuted: L.onPhotoMuted,
      photoLabelSurface: L.photoLabelSurface,
    };
  }, [scheme]);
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
      <LinearGradient colors={t.photoScrim} locations={[0.25, 0.6, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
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
      style={({ pressed }) => [base.button, compact && { minHeight: 44, paddingHorizontal: SP.md },
        { backgroundColor: v.bg, borderColor: v.bd, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }, style]}>
      {icon}
      <Text style={[base.buttonText, compact && { fontSize: 14 }, { color: v.fg }]}>{label}</Text>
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

export function Header({ title, onBack, backTestID, action }: { title: string; onBack: () => void; backTestID?: string; action?: React.ReactNode }) {
  const t = useLegacyTheme();
  return (
    <View style={base.header}>
      <Pressable onPress={onBack} hitSlop={HIT.slop} accessibilityRole="button" accessibilityLabel="Back" testID={backTestID}
        style={[base.headerBack, { backgroundColor: t.panelSub, borderColor: t.border }]}>
        <ChevronLeft size={20} color={t.text} />
      </Pressable>
      <Text style={[base.headerTitle, { color: t.text }]} accessibilityRole="header" numberOfLines={1}>{title.toUpperCase()}</Text>
      {action ?? <View style={{ width: 44 }} />}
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

/** Short label always visible; longer explanation behind an accessible toggle. */
export function Disclosure({ label = "How this works", children, testID, open: controlledOpen, onOpenChange }: { label?: string; children: React.ReactNode; testID?: string; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  const t = useLegacyTheme();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const toggle = () => { setInternalOpen(!open); onOpenChange?.(!open); };
  return (
    <View testID={testID}>
      <Pressable onPress={toggle} hitSlop={HIT.slop} accessibilityRole="button"
        accessibilityLabel={label} accessibilityState={{ expanded: open }} testID={testID ? `${testID}-toggle` : undefined}
        style={base.discRow}>
        <Info size={14} color={t.accent} />
        <Text style={[base.discLabel, { color: t.accentText }]}>{label}</Text>
        <ChevronDown size={14} color={t.accent} style={open ? { transform: [{ rotate: "180deg" }] } : undefined} />
      </Pressable>
      {open ? (
        <View style={[base.discBody, { borderLeftColor: t.accentLine }]}>
          {typeof children === "string" ? <Text style={[base.discText, { color: t.textMuted }]}>{children}</Text> : children}
        </View>
      ) : null}
    </View>
  );
}

export function Spinner() {
  const t = useLegacyTheme();
  return <ActivityIndicator color={t.accent} />;
}

export const base = StyleSheet.create({
  chip: { minHeight: 40, paddingHorizontal: 12, borderRadius: 18, flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1 },
  chipText: { ...TYPE.smallBold },
  eyebrow: { ...TYPE.eyebrow },
  caption: { ...TYPE.caption, lineHeight: 16 },
  input: { minHeight: 48, borderRadius: 8, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, fontFamily: "Inter_500Medium", fontSize: 15 },
  notice: { borderWidth: 1, borderRadius: 8, padding: SP.md },
  noticeText: { fontFamily: "Inter_400Regular", fontSize: 12.5, lineHeight: 18 },
  button: { minHeight: 50, borderRadius: 10, borderWidth: 1, paddingHorizontal: SP.lg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  buttonText: { fontFamily: "Inter_700Bold", fontSize: 15 },
  seg: { flexDirection: "row", borderRadius: 10, borderWidth: 1, padding: 3, gap: 3 },
  segItem: { flex: 1, minHeight: 42, borderRadius: 7, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  segText: { fontFamily: "Inter_600SemiBold", fontSize: 12.5 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, minHeight: 56, paddingVertical: 6 },
  headerBack: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  headerTitle: { ...TYPE.eyebrow, letterSpacing: 2, flex: 1, textAlign: "center" },
  empty: { alignItems: "center", gap: SP.sm, paddingVertical: SP.xxl, paddingHorizontal: SP.lg },
  emptyTitle: { fontFamily: "Inter_700Bold", fontSize: 17, textAlign: "center" },
  emptyBody: { fontFamily: "Inter_400Regular", fontSize: 13.5, lineHeight: 20, textAlign: "center", marginBottom: SP.sm },
  pill: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 9, paddingVertical: 4 },
  discRow: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: HIT.minTarget, alignSelf: "flex-start" },
  discLabel: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
  discBody: { borderLeftWidth: 2, paddingLeft: SP.md, gap: 6, marginBottom: SP.xs },
  discText: { fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 19 },
  pillText: { ...TYPE.eyebrow, fontSize: 10 },
});
