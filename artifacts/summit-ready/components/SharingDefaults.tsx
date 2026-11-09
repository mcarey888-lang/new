import React, { useEffect, useRef, useState } from "react";
import { Modal, View, Text, Pressable, ActivityIndicator } from "react-native";
import { useAuth } from "@clerk/expo";
import { loadActivityAudience, saveActivityAudience, type ActivityAudience } from "@/utils/activityAudience";
import { BASECAMP } from "@/constants/tokens";

/** First-use consent applies to future content, never existing private records. */
export function SharingDefaults() {
  const { userId, isLoaded, getToken } = useAuth();
  const ownerRef = useRef(userId); ownerRef.current = userId;
  const tokenRef = useRef(getToken); tokenRef.current = getToken;
  const [pendingOwner, setPendingOwner] = useState<string | null>(null);
  const [choice, setChoice] = useState<ActivityAudience>("public");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setPendingOwner(null); setBusy(false); setError(null); setChoice("public");
    if (isLoaded && userId) void loadActivityAudience(userId, () => tokenRef.current({ skipCache: true }))
      .then(audience => { if (active && !audience) setPendingOwner(userId); })
      .catch(() => {
        if (active) { setPendingOwner(userId); setError("Could not load your choice. Please choose before sharing."); }
      });
    return () => { active = false; };
  }, [isLoaded, userId]);
  async function confirm() {
    const owner = pendingOwner;
    if (!owner || owner !== ownerRef.current || busy) return;
    setBusy(true); setError(null);
    try {
      await saveActivityAudience(owner, choice, async () =>
        ownerRef.current === owner ? tokenRef.current({ skipCache: true }) : null);
      if (ownerRef.current === owner) setPendingOwner(null);
    } catch {
      if (ownerRef.current === owner) setError("Could not save. Please try again.");
    } finally { if (ownerRef.current === owner) setBusy(false); }
  }
  return <Modal transparent visible={!!pendingOwner && pendingOwner === userId} animationType="fade" onRequestClose={() => {}}>
    <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "center", padding: 24 }}>
      <View style={{ backgroundColor: BASECAMP.ink, padding: 24, borderRadius: 16, gap: 16 }}>
        <Text style={{ color: BASECAMP.textStrong, fontSize: 22 }}>Share your adventures</Text>
        <Text style={{ color: BASECAMP.textMuted }}>Choose once for new posts and recorded routes. Public means signed-in SummitReady members, including your GPS track and start/end locations. Existing content stays unchanged.</Text>
        {(["public", "private"] as const).map(value => <Pressable key={value} disabled={busy} accessibilityRole="radio"
          accessibilityState={{ checked: choice === value }} onPress={() => setChoice(value)}
          style={{ minHeight: 48, padding: 14, borderWidth: 1, borderRadius: 8, borderColor: choice === value ? BASECAMP.accent : BASECAMP.panelBorder }}>
          <Text style={{ color: choice === value ? BASECAMP.accent : BASECAMP.textStrong }}>{value === "public" ? "Public" : "Only me"}</Text>
        </Pressable>)}
        <Text style={{ color: BASECAMP.textMuted }}>You can change this in Edit profile or choose an audience before posting.</Text>
        {error ? <Text accessibilityRole="alert" style={{ color: BASECAMP.textStrong }}>{error}</Text> : null}
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void confirm()}
          style={{ minHeight: 48, padding: 14, backgroundColor: BASECAMP.accent, borderRadius: 8 }}>
          {busy ? <ActivityIndicator color={BASECAMP.ink} /> : <Text style={{ color: BASECAMP.ink, textAlign: "center" }}>Confirm sharing choice</Text>}
        </Pressable>
      </View>
    </View>
  </Modal>;
}
