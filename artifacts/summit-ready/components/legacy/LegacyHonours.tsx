import React, { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Award, ChevronRight } from "lucide-react-native";
import { SP, TYPE } from "@/constants/tokens";
import { useMountainLegacy } from "@/hooks/useMountainLegacy";
import { useLegacyTheme, type LegacyTheme } from "./LegacyParts";

/** Legacy honours shown alongside the training awards. They use the shared
 *  `legacy_`-prefixed definitions from the domain package and never feed
 *  the training award thresholds or credits. */
export function LegacyHonoursSection() {
  const t = useLegacyTheme();
  const s = useMemo(() => make(t), [t]);
  const legacy = useMountainLegacy();
  const badges = legacy.badges.filter(b => b.id.startsWith("legacy_"));
  return (
    <View style={s.wrap} testID="account-legacy-honours">
      <Text style={s.label}>MOUNTAIN LEGACY · {legacy.ready ? badges.length : "…"}</Text>
      {legacy.error && !legacy.ready ? <Text style={s.body}>Legacy honours are unavailable right now. Open Mountain Legacy to retry.</Text>
        : !legacy.ready ? <Text style={s.body}>Loading legacy honours…</Text>
        : badges.length === 0 ? <Text style={s.body}>Add the summits you climbed before SummitReady to earn lifetime honours. Training awards are counted separately.</Text>
        : badges.map(b => (
          <View key={b.id} style={s.row} testID={`account-legacy-badge-${b.id}`}>
            <Award size={18} color={t.accent} />
            <View style={{ flex: 1 }}><Text style={s.title}>{b.title}</Text><Text style={s.body}>{b.description}</Text></View>
          </View>
        ))}
      <Pressable onPress={() => router.push("/mountain-legacy" as never)} accessibilityRole="button" accessibilityLabel="Open Mountain Legacy" style={s.link}>
        <Text style={s.linkText}>Open Mountain Legacy</Text><ChevronRight size={14} color={t.accent} />
      </Pressable>
    </View>
  );
}

const make = (t: LegacyTheme) => StyleSheet.create({
  wrap: { gap: SP.sm, marginBottom: SP.xl },
  label: { ...TYPE.eyebrow, color: t.textMuted },
  row: { flexDirection: "row", gap: SP.md, alignItems: "center", padding: SP.md, borderRadius: 10, backgroundColor: t.panel, borderWidth: 1, borderColor: t.border },
  title: { ...TYPE.bodyBold, color: t.text },
  body: { ...TYPE.caption, color: t.textMuted, lineHeight: 16 },
  link: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 40 },
  linkText: { ...TYPE.smallBold, color: t.accent },
});
