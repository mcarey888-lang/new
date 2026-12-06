import { PrivacyChoices } from "@/components/PrivacyChoices";
import { LegacyHonoursSection } from "@/components/legacy/LegacyHonours";
import { User, Users, Shield, Zap, Circle, Check, ArrowRight, Flag, TrendingUp, MapPin, Compass, ChevronRight, CheckCircle, AlertCircle, RefreshCw, CreditCard, LogOut, Trash2, Trophy, PenLine, Activity, Lock, Camera, ChevronLeft } from "lucide-react-native";
import { useAuth, useUser, useClerk } from "@clerk/expo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useQueryClient } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { Image as ExpoImage } from "expo-image";
import { router } from "expo-router";
import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useLocalSearchParams } from "expo-router";
import { openMapSearch } from "@/utils/openMaps";
import {
  ActivityIndicator,
  Alert,
  Linking,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp, type CompletedGoal } from "@/context/AppContext";
import { useChallenges } from "@/context/ChallengesContext";
import { getChallenge, DIFF_COLOR as CHALLENGE_DIFF_COLOR } from "@/constants/challenges";
import { logoutRevenueCat, useSubscription } from "@/lib/revenuecat";
import { MEMBERSHIP, accessFromEntitlements, cachedEntitlementIds } from "@workspace/membership";
import { T } from "@/constants/theme";
import { PROFILE_FEED } from "@/constants/profileFeed";
import { publicDisplayName } from "@/utils/publicDisplayName";
import { BASECAMP, EXPLORE, SP, TYPE } from "@/constants/tokens";
import {
  SREmptyState, SREyebrow, SRSectionHeader,
} from "@/components/ui";
import { useScreenView } from "@/lib/analytics";
import { ACHIEVEMENTS, TIER_COLOR, TIER_LABEL } from "@/utils/achievements";
import { Mountain, Target, Award, CalendarDays } from "lucide-react-native";
import { useStage8 } from "@/context/Stage8Context";

function getIconForMetric(metric: string, color: string, size = 18) {
  switch (metric) {
    case "elevation": return <TrendingUp size={size} color={color} />;
    case "hikes": return <Mountain size={size} color={color} />;
    case "stages": return <Compass size={size} color={color} />;
    case "weeks": return <CalendarDays size={size} color={color} />;
    default: return <Trophy size={size} color={color} />;
  }
}

function getIconForCategory(category: string, color: string, size = 20) {
  switch (category) {
    case "mountain": return <Mountain size={size} color={color} />;
    case "elevation": return <TrendingUp size={size} color={color} />;
    case "expedition": return <Compass size={size} color={color} />;
    case "training": return <Target size={size} color={color} />;
    default: return <Award size={size} color={color} />;
  }
}
import { authenticatedHeaders, responseError } from "@/utils/authRequest";
import { mergeActivityKinds } from "@/utils/activityReliability";
import { discardActiveHike } from "@/utils/activeHikeSession";
import { ElevationBankCard } from "@/components/ElevationBankCard";
import { ElevationBankHero } from "@/components/elevation/ElevationBankHero";
import { monthlyGain, movingHours } from "@/utils/elevationBankHero";
import { calculateManualBankAscent } from "@/utils/manualBankAscent";
import { useElevationBank } from "@/hooks/useElevationBank";
import { RankExperience } from "@/components/RankExperience";
import { evaluateRank } from "@/utils/rankEvaluator";
import type { RankSignal } from "@/utils/rankDomain";
import { readDevRankEvidence } from "@/utils/devProfiles";
import { englishPlaceName } from "@/utils/placeNames";
import {
  PrimaryProfilePresentation,
  CompactProfileTabsBar,
  type PrimaryProfileTab,
} from "@/components/profile/PrimaryProfilePresentation";
import { CommunityHub, type CommunityHubProps } from "@/components/profile/CommunityHub";
import { DemoCommunityPreview } from "@/components/profile/DemoCommunityPreview";
import { CompletedHikesSection } from "@/components/track/CompletedHikesSection";
import { useCommunity } from "@/hooks/useCommunity";
import { useSavedDemoYear } from "@/hooks/useSavedDemoYear";
import { savedDemoYear } from "@/utils/savedDemoYear";
import { SavedDemoYearSummary, SavedDemoYearActivity, SavedDemoYearPhotos } from "@/components/profile/SavedDemoYear";
import { hasApprovedMountainImage, mountainImageUri } from "@/utils/mountainImage";

type Difficulty = "Easy" | "Moderate" | "Hard" | "Alpine";

const illustrativeActivityImage = require("@/assets/images/local-hill-illustration.png");

function ActivityThumbnail({ subject }: { subject: string | null }) {
  const [failed, setFailed] = useState(false);
  const photoUri = subject && hasApprovedMountainImage(subject)
    ? mountainImageUri(subject, { width: 128, height: 128 })
    : null;
  useEffect(() => { setFailed(false); }, [photoUri]);
  return (
    <ExpoImage
      source={photoUri && !failed ? { uri: photoUri } : illustrativeActivityImage}
      onError={() => setFailed(true)}
      style={styles.activityMarker}
      contentFit="cover"
      accessibilityLabel={photoUri && !failed ? `${subject} mountain photo` : "Illustrative hill artwork"}
    />
  );
}

const DIFF_COLORS: Record<Difficulty, string> = {
  Easy: T.green, Moderate: T.blue, Hard: T.orange, Alpine: "#FF4444",
};

const DIFF_ICONS: Record<Difficulty, string> = {
  Easy: "🌿", Moderate: "🏔️", Hard: "⛰️", Alpine: "🗻",
};

/* `elevation` is the ascent of a normal route up the hill, not the height of
   its summit — that is what the readiness comparison below needs. The two get
   confused easily, so anything putting this on screen has to say "ascent":
   Kilimanjaro's usual trek gains about 1,200 m, while the mountain itself is
   5,895 m, and a card reading "Tanzania · 1200m" states the second and means
   the first. */
const REFERENCE_PEAKS: { name: string; icon: string; elevation: number; difficulty: Difficulty; location: string }[] = [
  { name: "Mam Tor",       icon: "check", elevation: 130,  difficulty: "Easy",     location: "Peak District" },
  { name: "Pen y Fan",     icon: "check", elevation: 296,  difficulty: "Easy",     location: "Brecon Beacons" },
  { name: "Whernside",     icon: "check", elevation: 380,  difficulty: "Easy",     location: "Yorkshire Dales" },
  { name: "Kinder Scout",  icon: "check", elevation: 300,  difficulty: "Moderate", location: "Peak District" },
  { name: "Ingleborough",  icon: "check", elevation: 450,  difficulty: "Moderate", location: "Yorkshire Dales" },
  { name: "Skiddaw",       icon: "check", elevation: 620,  difficulty: "Moderate", location: "Lake District" },
  { name: "Cairn Gorm",    icon: "check", elevation: 610,  difficulty: "Moderate", location: "Cairngorms" },
  { name: "Snowdon",       icon: "check", elevation: 730,  difficulty: "Moderate", location: "Snowdonia" },
  { name: "Blencathra",    icon: "check", elevation: 640,  difficulty: "Hard",     location: "Lake District" },
  { name: "Helvellyn",     icon: "check", elevation: 800,  difficulty: "Hard",     location: "Lake District" },
  { name: "Ben Macdui",    icon: "check", elevation: 700,  difficulty: "Hard",     location: "Cairngorms" },
  { name: "Great Gable",   icon: "check", elevation: 810,  difficulty: "Hard",     location: "Lake District" },
  { name: "Scafell Pike",  icon: "check", elevation: 900,  difficulty: "Hard",     location: "Lake District" },
  { name: "Ben Nevis",     icon: "check", elevation: 1290, difficulty: "Hard",     location: "Scottish Highlands" },
  { name: "Kilimanjaro",   icon: "check", elevation: 1200, difficulty: "Alpine",   location: "Tanzania" },
  { name: "Mont Blanc",    icon: "check", elevation: 2400, difficulty: "Alpine",   location: "French Alps" },
  { name: "Denali",        icon: "check", elevation: 3000, difficulty: "Alpine",   location: "Alaska, USA" },
];

function maskId(id: string) {
  if (id.length > 20) return id.slice(0, 6) + "…" + id.slice(-4);
  return id;
}

function computeChallengeBadges(ac: { activities: { elevationGain: number }[]; }) {
  const b: { icon: string; label: string }[] = [];
  if (ac.activities.length >= 1) b.push({ icon: "check", label: "First activity logged" });
  b.push({ icon: "check", label: "Challenge completed" });
  if (ac.activities.length >= 3) b.push({ icon: "check", label: "3 activities logged" });
  const maxElev = ac.activities.length > 0 ? Math.max(...ac.activities.map(a => a.elevationGain)) : 0;
  if (maxElev >= 500) b.push({ icon: "check", label: "500m+ in one session" });
  return b;
}

export default function AccountScreen() {
  return <PrimaryProfileScreen />;
}

export function PrimaryProfileScreen({ screenName = "account", community: suppliedCommunity }: { screenName?: string; community?: CommunityHubProps }) {
  useScreenView(screenName);
  const insets = useSafeAreaInsets();
  const { summitGoal, sessions, shellMode, activeExpedition, exploreHikes, expeditions, trainingPlan, completedPlanSessions, resetAllData, unlockedAchievements, completedGoals, isLoading: localLoading } = useApp();
  const { presentation: bankPresentation, refetch: refetchBank } = useElevationBank();
  const sampleProfile = useSavedDemoYear();
  const sampleYear = useMemo(
    () => sampleProfile.enabled && sampleProfile.createdAt ? savedDemoYear(sampleProfile.createdAt) : null,
    [sampleProfile.enabled, sampleProfile.createdAt],
  );
  const sampleMonthly = useMemo(() => sampleYear
    ? monthlyGain(
        sampleYear.hikes.map(hike => ({ effectiveAt: `${hike.date}T12:00:00`, ascentM: hike.ascentM })),
        12,
        new Date(`${sampleYear.hikes[0].date}T12:00:00`),
      )
    : [], [sampleYear]);
  const { activeChallenges, getProgress, clearChallenges } = useChallenges();
  const { projection: stage8Projection, pendingEvidence: stage8Pending, catalogue: stage8Catalogue, achievements: stage8Achievements } = useStage8();
  const stage8Tracked = Object.values(stage8Projection.progress)
    .filter((item) => item.status === "active" || item.status === "completed");
  const stage8ConfirmedAwards = Object.values(stage8Projection.awards)
    .filter((award) => award.status === "confirmed");
  const { isSignedIn, getToken } = useAuth();
  const manualBank = calculateManualBankAscent(sessions, exploreHikes);
  const { user } = useUser();
  const { signOut } = useClerk();
  const queryClient = useQueryClient();
  const { scrollTo } = useLocalSearchParams<{ scrollTo?: string }>();
  const scrollRef = useRef<ScrollView>(null);
  const communityY = useRef(0);
  const [tab, setTab] = useState<PrimaryProfileTab>("feed");
  const [achievementsSection, setAchievementsSection] = useState<"awards" | "activity">("awards");
  const [badgeDraft, setBadgeDraft] = useState<{ id: string; title: string; nonce: number } | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const memberCommunity = useCommunity(!suppliedCommunity && !showSettings && (tab === "feed" || tab === "photos"));
  const community = suppliedCommunity ?? (isSignedIn ? memberCommunity : undefined);
  const sharedPhotos = useMemo(
    () => community?.posts.filter(post => post.visibility === "members" && post.hasPhoto) ?? [],
    [community?.posts],
  );
  const [visiblePhotoCount, setVisiblePhotoCount] = useState(8);
  /* Collapsible header: the main tabs' measured offset decides the threshold;
     state only flips when the scroll position crosses it. */
  const tabsY = useRef<number | null>(null);
  const collapsedRef = useRef(false);
  const [headerCollapsed, setHeaderCollapsed] = useState(false);
  const setCollapsed = useCallback((next: boolean) => {
    if (collapsedRef.current === next) return;
    collapsedRef.current = next;
    setHeaderCollapsed(next);
  }, []);


  const [devRankEvidence, setDevRankEvidence] = useState<readonly import("@/utils/challengeDomain").EvidenceReference[]>([]);

  useEffect(() => {
    if (!__DEV__) return;
    AsyncStorage.getItem("summitready_dev_profile_id")
      .then((id) => setDevRankEvidence(id ? readDevRankEvidence(id, user?.id ?? "dev-fixture-owner") : []))
      .catch(() => setDevRankEvidence([]));
  }, [user?.id]);

  useEffect(() => {
    if (scrollTo === "achievements") {
      setTab("achievements");
      setAchievementsSection("awards");
      const timer = setTimeout(() => {
        scrollRef.current?.scrollTo({ y: 0, animated: true });
      }, 350);
      return () => clearTimeout(timer);
    }
  }, [scrollTo]);

  useEffect(() => {
    if (tab !== "feed" || !badgeDraft) return;
    const timer = setTimeout(() => scrollRef.current?.scrollTo({ y: communityY.current, animated: true }), 350);
    return () => clearTimeout(timer);
  }, [tab, badgeDraft]);

  function prepareBadgePost(id: string, title: string) {
    setBadgeDraft({ id, title, nonce: Date.now() });
    setTab("feed");
  }

  const completedChallenges = activeChallenges.filter(ac => ac.completed);
  const inProgressChallenges = activeChallenges.filter(ac => !ac.completed);
  const totalChallengeElevation = completedChallenges.reduce(
    (s, ac) => s + ac.activities.reduce((as, a) => as + a.elevationGain, 0),
    0,
  );
  const totalChallengeActivities = completedChallenges.reduce(
    (s, ac) => s + ac.activities.length,
    0,
  );

  const rankResult = useMemo(() => evaluateRank({
    ownerUserId: __DEV__ ? (user?.id ?? "dev-fixture-owner") : (user?.id ?? "signed-out"),
    evidence: __DEV__ ? devRankEvidence : [],
    signalAvailability: {
      eligibleActivities: __DEV__ ? "available" : "unavailable",
      eligibleElevation: __DEV__ ? "available" : "unavailable",
      distinctMountains: __DEV__ ? "available" : "unavailable",
      summitCompletions: __DEV__ ? "available" : "unavailable",
      activeWeeks: __DEV__ ? "available" : "unavailable",
      expeditionMilestones: __DEV__ ? "available" : "unavailable",
    } satisfies Record<RankSignal, "available" | "unavailable">,
  }), [user?.id, devRankEvidence]);

  const uniqueCurrentActivities = useMemo(() => mergeActivityKinds(
    sessions.filter(session => session.completed),
    exploreHikes,
  ), [sessions, exploreHikes]);
  const recentActivity = useMemo(() => [
    ...sessions.filter(s => s.completed && !exploreHikes.some(h => s.sourceHikeId === h.id)).map(s => ({
      id: `session:${s.id}`, title: s.hillName ?? (s.type === "bigDay" ? "Big day" : s.type === "hill" ? "Hill session" : "Cardio session"),
      date: s.date, distance: s.distance, elevation: s.elevationGain, kind: "Session",
      hikeId: null,
      imageSubject: s.hillName ?? null,
    })),
    ...exploreHikes.map(h => ({
      id: `hike:${h.id}`, title: h.name, date: h.date, distance: h.distance, elevation: h.elevationGain, kind: "Hike",
      hikeId: h.id,
      imageSubject: h.canonicalRouteIdentityKey || h.canonicalMountainId ? h.name : null,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12), [sessions, exploreHikes]);
  // Lifetime stats
  const lifetimeSessions = uniqueCurrentActivities.length + completedGoals.reduce((s, g) => s + g.sessionsLogged, 0);
  const lifetimeElevation = uniqueCurrentActivities.reduce((s, activity) => s + activity.elevationGain, 0)
    + completedGoals.reduce((s, g) => s + g.totalElevationTrained, 0);

  // Max elevation any goal was trained for — used to compute "ready for" peaks
  const maxTrainedElevation = Math.max(
    summitGoal?.elevationGain ?? 0,
    ...completedGoals.map(g => g.elevationGain),
  );

  // Already trained / currently training peak names (case-insensitive) to exclude from ready-for list
  const trainedNames = new Set([
    summitGoal?.mountainName?.toLowerCase(),
    ...completedGoals.map(g => g.mountainName.toLowerCase()),
  ]);

  const readyForPeaks = REFERENCE_PEAKS
    .filter(p => p.elevation <= maxTrainedElevation && !trainedNames.has(p.name.toLowerCase()))
    .slice(0, 8);
  const { customerInfo, access, isSubscribed, isError: subscriptionError, restore, isRestoring, refetchCustomerInfo } = useSubscription();
  const isPaid = access.tier !== "explore";
  const planLabel = access.tier === "pro" ? "SummitReady Pro" : access.tier === "expeditions" ? "SummitReady Expeditions" : "Explore Free";

  const [restoreMsg, setRestoreMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [resettingData, setResettingData] = useState(false);

  // Clerk user info
  const displayEmail = user?.primaryEmailAddress?.emailAddress ?? null;
  const displayName = publicDisplayName(user);
  const avatarInitial = displayName[0].toUpperCase();
  const userId = user?.id ?? null;

  /* SummitReady stores photos per expedition journal, on this device — there
     is no account-wide photo library. The Photos tab shows what genuinely
     exists rather than promising a gallery production does not have. */
  const [journalPhotos, setJournalPhotos] = useState<{ id: string; uri: string }[]>([]);
  const journalStorageKey = userId && activeExpedition?.id
    ? `summitready:expedition-journal:${userId}:${activeExpedition?.id}`
    : null;
  useEffect(() => {
    let cancelled = false;
    setJournalPhotos([]);
    if (!journalStorageKey) return () => { cancelled = true; };
    AsyncStorage.getItem(journalStorageKey)
      .then(raw => {
        if (cancelled || !raw) return;
        const saved: unknown = JSON.parse(raw);
        if (Array.isArray(saved)) {
          setJournalPhotos(saved.filter(
            (item): item is { id: string; uri: string } =>
              !!item && typeof item.id === "string" && typeof item.uri === "string",
          ));
        }
      })
      .catch(() => { if (!cancelled) setJournalPhotos([]); });
    return () => { cancelled = true; };
  }, [journalStorageKey]);

  const activeEntitlements = customerInfo?.entitlements?.active;
  const entitlement = access.tier === "pro"
    ? activeEntitlements?.[MEMBERSHIP.entitlements.pro] ?? activeEntitlements?.[MEMBERSHIP.entitlements.legacy]
    : access.tier === "expeditions" ? activeEntitlements?.[MEMBERSHIP.entitlements.expeditions] : undefined;
  const expiresDate = entitlement?.expirationDate
    ? new Date(entitlement.expirationDate).toLocaleDateString("en-GB", {
        day: "numeric", month: "long", year: "numeric",
      })
    : null;
  const willRenew = entitlement?.willRenew ?? false;

  const completedCount = Object.values(completedPlanSessions ?? {}).filter(Boolean).length;
  const totalPlanSessions = trainingPlan.reduce((a, w) => a + w.sessions.length, 0);
  const currentWeek = trainingPlan.find(w => w.isCurrentWeek);
  const myRoutes = summitGoal?.virtualHills?.slice(0, 3) ?? [];
  const nextPlanSession = currentWeek
    ? currentWeek.sessions.find(
        (_, index) => !completedPlanSessions?.[`${currentWeek.weekNumber}-${index}`],
      ) ?? null
    : null;

  async function handleSignOut() {
    if (Platform.OS === "web") {
      doSignOut();
    } else {
      Alert.alert(
        "Sign out",
        "Are you sure you want to sign out?",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Sign out", style: "destructive", onPress: doSignOut },
        ]
      );
    }
  }

  async function doSignOut() {
    await discardActiveHike();
    try { await logoutRevenueCat(); } catch {}
    queryClient.clear();
    if (Platform.OS !== "web") {
      try { await (await import("@/utils/offlineOwnerRuntime")).offlineOwner.clear(); }
      catch {
        Alert.alert("Sign out needs attention", "This device could not remove local recording access. Please retry sign out.");
        return;
      }
    }
    try { await signOut(); } catch {}
    router.replace("/");
  }

  async function handleResetData() {
    if (Platform.OS === "web") {
      doResetData();
    } else {
      Alert.alert(
        "Reset all data",
        "This will permanently delete your goals, expeditions, training plan, session history, saved routes, and hills. This cannot be undone.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Reset", style: "destructive", onPress: doResetData },
        ]
      );
    }
  }

  async function doResetData() {
    if (resettingData) return;
    setResettingData(true);
    try {
      await discardActiveHike();
      await clearChallenges();
      await resetAllData();
      router.replace("/");
    } catch {
      Alert.alert("Reset failed", "Your data could not be reset. Please try again.");
      setResettingData(false);
    }
  }

  async function handleDeleteAccount() {
    if (Platform.OS === "web") {
      if (!window.confirm("Delete your account, saved app records and uploaded media? This cannot be undone. Provider erasure or legally retained purchase records may need follow-up. This does not cancel your store subscription.")) return;
      doDeleteAccount();
    } else {
      Alert.alert(
        "Delete account",
        "This removes your account, saved app records and uploaded media. Provider erasure and any lawfully retained purchase records may need follow-up. This does not cancel your store subscription.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Delete account", style: "destructive", onPress: doDeleteAccount },
        ]
      );
    }
  }

  async function doDeleteAccount() {
    setDeletingAccount(true);
    const domain = process.env.EXPO_PUBLIC_DOMAIN ?? "summitready.uk";
    let deletionMessage = "";
    try {
      const token = await getToken();
      const { privacyErasureIdentifiers } = await import("@/lib/privacy");
      const res = await fetch(`https://${domain}/api/user/me`, {
        method: "DELETE",
        headers: { ...authenticatedHeaders(token), "Content-Type": "application/json" },
        body: JSON.stringify({ erasureIdentifiers: await privacyErasureIdentifiers() }),
      });
      if (!res.ok) {
        throw await responseError(res, "Could not delete account data");
      }
      const result = await res.json();
      if (result.accountDeleted !== true && result.deleted !== true) {
        throw new Error("Account deletion is not confirmed. Please retry or contact support.");
      }
      deletionMessage = result.pendingProviders?.length || result.retainedProviders?.length
        ? `Account removed. Provider erasure/retention review is pending. Keep request reference ${result.requestId} and contact support@summitready.uk for progress. Deletion does not cancel your store subscription.`
        : "Account removed. Deletion does not cancel your store subscription.";
    } catch (err: unknown) {
      setDeletingAccount(false);
      const msg = err instanceof Error ? err.message : "Could not delete account. Please try signing out and back in, then try again.";
      Alert.alert("Delete failed", msg);
      return;
    }
    let localCleanupFailed = false;
    try { await discardActiveHike(); } catch { localCleanupFailed = true; }
    try {
      const { savePrivacyChoice } = await import("@/lib/privacy");
      await savePrivacyChoice(false, false);
    } catch { localCleanupFailed = true; }
    try { await logoutRevenueCat(); } catch {}
    if (userId) {
      try {
        const allKeys = await AsyncStorage.getAllKeys();
        const userKeys = allKeys.filter(k => k.includes(userId));
        if (userKeys.length > 0) await AsyncStorage.multiRemove(userKeys);
      } catch { localCleanupFailed = true; }
      if (Platform.OS !== "web") {
        try {
          const { deleteLegacyPhotosForOwner } = await import("@/components/legacy/legacyPhotoStorage");
          await deleteLegacyPhotosForOwner(userId);
        } catch { localCleanupFailed = true; }
      }
    }
    if (Platform.OS !== "web") {
      try { await (await import("@/utils/offlineOwnerRuntime")).offlineOwner.clear(); }
      catch {
        Alert.alert("Sign out needs attention", "This device could not remove local recording access. Please retry sign out.");
        return;
      }
    }
    try { await signOut(); } catch {}
    setDeletingAccount(false);
    const outcome = deletionMessage + (localCleanupFailed ? " Some device data could not be cleared; remove this app's storage or contact support." : "");
    if (Platform.OS === "web") window.alert(outcome);
    else Alert.alert("Account deletion outcome", outcome);
    router.replace("/");
  }

  async function handleRestore() {
    setRestoreMsg(null);
    try {
      const info = await restore();
      const restored = accessFromEntitlements(cachedEntitlementIds(info));
      setRestoreMsg(restored.tier !== "explore"
        ? { type: "success", text: `${restored.tier === "pro" ? "Pro" : "Expeditions"} access restored successfully.` }
        : { type: "error", text: "No active subscription was confirmed. Your free features and saved history are still available." });
    } catch {
      setRestoreMsg({ type: "error", text: "No purchases found to restore." });
    }
  }

  // Leave the persistent shell toggle clear above the editorial cover.
  const topInset = Platform.OS === "web" ? 67 : insets.top + 48;
  const botPad = Platform.OS === "web" ? 100 : insets.bottom + 100;
  const topInsetRef = useRef(topInset);
  topInsetRef.current = topInset;
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = tabsY.current;
    if (y === null) return;
    setCollapsed(event.nativeEvent.contentOffset.y >= y - topInsetRef.current);
  }, [setCollapsed]);
  const changeTab = useCallback((nextTab: PrimaryProfileTab) => {
    setTab(nextTab);
    setCollapsed(false);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [setCollapsed]);
  const expandHeader = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }, []);
  useEffect(() => { if (showSettings) setCollapsed(false); }, [showSettings, setCollapsed]);

  return (
    <LinearGradient colors={T.bgGrad} style={{ flex: 1 }}>
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[styles.scroll, { paddingBottom: botPad }, tab === "feed" && !showSettings && styles.feedScroll]}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={32}
      >
        {!showSettings ? (
          <PrimaryProfilePresentation
            displayName={displayName}
            displayEmail={displayEmail}
            avatarInitial={avatarInitial}
            avatarImageUrl={user?.hasImage ? user.imageUrl : null}
            demoAvatar={!!sampleYear && !user?.hasImage}
            isSignedIn={!!isSignedIn}
            rankName={rankResult.currentRank ?? "Unranked"}
            nextRankName={rankResult.nextRank}
            nextRankAscent={rankResult.nextRequirements.find(requirement => requirement.signal === "eligibleElevation")}
            metrics={sampleYear ? [
              { value: `${sampleYear.ascentM.toLocaleString("en-GB")} m`, label: "Sample ascent" },
              { value: String(sampleYear.hikes.length), label: "Sample hikes" },
              { value: String(sampleYear.expeditions.length), label: "Sample expeditions" },
            ] : [
              { value: `${Math.round(lifetimeElevation).toLocaleString()} m`, label: "Lifetime ascent" },
              { value: String(lifetimeSessions), label: "Activities" },
              { value: `${unlockedAchievements.length}/${ACHIEVEMENTS.length}`, label: "Achievements" },
            ]}
            selectedTab={tab}
            onTabChange={changeTab}
            onOpenSettings={() => setShowSettings(true)}
            topInset={topInset}
            onTabsLayout={(y) => { tabsY.current = y; }}
            tabsCollapsed={headerCollapsed}
          />
        ) : (
          <View style={[styles.settingsHeader, { paddingTop: topInset + 8 }]}>
            <TouchableOpacity
              onPress={() => setShowSettings(false)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Back to profile"
              style={styles.settingsBack}
            >
              <ChevronLeft size={19} color={BASECAMP.text} />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <SREyebrow tone={BASECAMP.accent}>SUMMITREADY</SREyebrow>
              <Text style={styles.settingsTitle}>Account & settings</Text>
            </View>
          </View>
        )}

        {tab === "profile" && !showSettings && isSignedIn && !sampleProfile.loading && !sampleYear && (
          <TouchableOpacity
            onPress={sampleProfile.add}
            disabled={sampleProfile.busy}
            accessibilityRole="button"
            testID="add-saved-demo-year"
            style={{ marginTop: 14, marginBottom: 14, padding: 16, borderRadius: 12, backgroundColor: BASECAMP.accentDim, borderWidth: 1, borderColor: BASECAMP.accentLine }}
          >
            <Text style={{ color: BASECAMP.accent, fontFamily: "Inter_700Bold" }}>
              {sampleProfile.busy ? "Saving sample year…" : "Add a sample year to my profile"}
            </Text>
            <Text style={{ color: BASECAMP.textMuted, marginTop: 5, lineHeight: 18 }}>
              Private example hikes, photo stories, ascent and three completed expeditions. Your real activity stays unchanged.
            </Text>
          </TouchableOpacity>
        )}
        {tab === "profile" && !!sampleProfile.error && isSignedIn && (
          <Text style={{ color: BASECAMP.textMuted, marginBottom: 12 }} testID="saved-demo-year-error">
            Sample profile unavailable: {sampleProfile.error}
          </Text>
        )}

        {(tab === "profile" || tab === "feed") && !showSettings && (
          <TouchableOpacity
            onPress={() => router.push("/mountain-legacy" as never)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Open Mountain Legacy, your lifetime summit register"
            testID="profile-mountain-legacy"
            style={{ marginTop: 14, marginBottom: 14, padding: 16, borderRadius: 12, backgroundColor: BASECAMP.panelSub, borderWidth: 1, borderColor: BASECAMP.accentLine, flexDirection: "row", alignItems: "center", gap: 12 }}
          >
            <Mountain size={22} color={BASECAMP.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: BASECAMP.text, fontFamily: "Inter_700Bold", fontSize: 15 }}>Mountain Legacy</Text>
              <Text style={{ color: BASECAMP.textMuted, marginTop: 3, lineHeight: 18, fontFamily: "Inter_400Regular", fontSize: 12.5 }}>
                {isSignedIn ? "Every summit of a lifetime, including the ones from before SummitReady." : "Sign in to collect the summits of a lifetime."}
              </Text>
            </View>
            <ChevronRight size={18} color={BASECAMP.textDim} />
          </TouchableOpacity>
        )}

        {tab === "feed" && !showSettings && (
          community ? (
            <View style={[styles.feedPaper, { paddingBottom: botPad }]} onLayout={event => { communityY.current = event.nativeEvent.layout.y; }}>
              <CommunityHub {...community} draftBadge={badgeDraft} />
            </View>
          ) : (
            <View style={[styles.feedPaper, { paddingBottom: botPad }]}>
              <Text style={[styles.communityNote, { color: PROFILE_FEED.muted }]}>Sign in to see stories, photos and achievements shared by SummitReady members. Your activity and journal photos remain private.</Text>
              <DemoCommunityPreview />
            </View>
          )
        )}

        {tab === "saved" && !showSettings && (
          <View style={styles.feedContent}>
            <CompletedHikesSection />
          </View>
        )}

        {tab === "achievements" && !showSettings && (
          <View style={styles.achievementSwitcher} accessibilityRole="tablist">
            {(["awards", "activity"] as const).map(section => (
              <TouchableOpacity
                key={section}
                testID={`achievements-${section}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: achievementsSection === section }}
                onPress={() => {
                  setAchievementsSection(section);
                  scrollRef.current?.scrollTo({ y: 0, animated: false });
                }}
                style={[styles.achievementSwitch, achievementsSection === section && styles.achievementSwitchActive]}
              >
                <Text style={[styles.achievementSwitchText, achievementsSection === section && styles.achievementSwitchTextActive]}>
                  {section === "awards" ? "Awards" : "Activity"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {tab === "profile" && !showSettings && (<>
        {/* The approved composition presents either recorded credit or an
            explicitly fictional sample layer. Only the API supplies real credit. */}
        <Animated.View entering={FadeInDown.delay(30).duration(400)} style={{ marginBottom: 16 }}>
          <ElevationBankHero
            mode={sampleYear ? "sample" : "bank"}
            lifetimeAscentM={sampleYear ? sampleYear.ascentM : bankPresentation.kind === "ready" || bankPresentation.kind === "empty" ? bankPresentation.data.lifetimeAscentM : null}
            hikes={sampleYear ? sampleYear.hikes.length : bankPresentation.kind === "ready" || bankPresentation.kind === "empty" ? bankPresentation.data.creditedActivities : null}
            mountains={sampleYear ? new Set(sampleYear.hikes.map(hike => hike.name)).size : null}
            expeditions={sampleYear ? sampleYear.expeditions.length : expeditions.length}
            movingHours={sampleYear ? null : movingHours(exploreHikes.reduce((total, hike) => total + hike.timeTaken * 60, 0))}
            sampleMonths={sampleYear ? 12 : undefined}
            monthly={sampleYear ? sampleMonthly : bankPresentation.kind === "ready" || bankPresentation.kind === "empty"
              ? monthlyGain(bankPresentation.data.recentCredits.map(c => ({
                  effectiveAt: c.effectiveAt,
                  ascentM: c.creditedAscentM,
                })), 9)
              : []}
            photoAsset={require("@/assets/images/hero-base-camp.png")}
            yearOnYearPercent={null}
            onPress={sampleYear ? undefined : () => router.push("/elevation-history")}
            onInfoPress={sampleYear ? undefined : () => router.push("/elevation-history")}
          />
          {!sampleYear && bankPresentation.kind === "loading" && (
            <Text style={{ color: BASECAMP.textDim, marginTop: 10, marginHorizontal: 4 }} testID="elevation-bank-loading">
              Loading your recorded ascent…
            </Text>
          )}
          {!sampleYear && bankPresentation.kind === "unavailable" && (
            <View style={{ marginTop: 10, marginHorizontal: 4 }} testID="elevation-bank-unavailable">
              <Text style={{ color: BASECAMP.textDim }}>
                {isSignedIn ? "Recorded balance unavailable right now." : "Sign in to see your recorded ascent."}
              </Text>
              {isSignedIn && (
                <TouchableOpacity onPress={refetchBank} accessibilityRole="button" testID="elevation-bank-retry" style={{ marginTop: 8 }}>
                  <Text style={{ color: BASECAMP.accent }}>Try again</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {!sampleYear && isSignedIn && !localLoading && manualBank.status === "available" && manualBank.activities > 0 && (
            <Text style={{ color: BASECAMP.textDim, marginTop: 10, marginHorizontal: 4 }}>
              + {manualBank.lifetimeM.toLocaleString("en-GB")} m self-reported on this device · not verified credit
            </Text>
          )}
          {!sampleYear && bankPresentation.kind === "empty" && (
            <Text style={{ color: BASECAMP.textDim, marginTop: 10, marginHorizontal: 4 }}>
              No recorded ascent yet. Your next tracked hike is a great place to start.
            </Text>
          )}
        </Animated.View>
        {sampleYear && (
          <>
            <View style={{ backgroundColor: BASECAMP.panelSub, borderColor: BASECAMP.panelBorder, borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 16 }}>
              <TouchableOpacity onPress={() => router.push("/elevation-history")} accessibilityRole="button" accessibilityLabel="View your real Elevation Bank" style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: BASECAMP.text, fontFamily: "Inter_600SemiBold", fontSize: 13 }}>Your real Elevation Bank</Text>
                  <Text style={{ color: BASECAMP.textMuted, marginTop: 4, fontSize: 12 }}>
                    {bankPresentation.kind === "ready" || bankPresentation.kind === "empty"
                      ? `${bankPresentation.data.lifetimeAscentM.toLocaleString("en-GB")} m recorded · ${bankPresentation.data.creditedActivities} credited hikes`
                      : bankPresentation.kind === "loading" ? "Loading recorded activity…" : "Recorded balance unavailable"}
                  </Text>
                </View>
                <ChevronRight size={17} color={BASECAMP.accent} />
              </TouchableOpacity>
              {bankPresentation.kind === "unavailable" && isSignedIn && (
                <TouchableOpacity onPress={refetchBank} accessibilityRole="button" testID="elevation-bank-retry" style={{ marginTop: 10 }}>
                  <Text style={{ color: BASECAMP.accent }}>Try again</Text>
                </TouchableOpacity>
              )}
              {isSignedIn && !localLoading && manualBank.status === "available" && manualBank.activities > 0 && (
                <Text style={{ color: BASECAMP.textDim, marginTop: 9, fontSize: 11 }}>
                  + {manualBank.lifetimeM.toLocaleString("en-GB")} m self-reported on this device · not verified credit
                </Text>
              )}
            </View>
            <SavedDemoYearSummary
              year={sampleYear}
              onRemove={sampleProfile.remove}
              busy={sampleProfile.busy}
              onOpenActivity={() => { setAchievementsSection("activity"); setTab("achievements"); scrollRef.current?.scrollTo({ y: 0, animated: true }); }}
              onOpenPhotos={() => { setTab("photos"); scrollRef.current?.scrollTo({ y: 0, animated: true }); }}
            />
          </>
        )}
        <TouchableOpacity
          style={styles.communityEntry}
          accessibilityRole="button"
          accessibilityLabel="Open SummitReady member stories"
          onPress={() => {
            setTab("feed");
            setTimeout(() => scrollRef.current?.scrollTo({ y: communityY.current, animated: true }), 350);
          }}
        >
          <View style={styles.communityEntryIcon}><Users size={20} color={BASECAMP.accent} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.communityTitle}>Mountain stories</Text>
            <Text style={styles.communityNote}>Choose what you share with SummitReady members</Text>
          </View>
          <ChevronRight size={17} color={BASECAMP.accent} />
        </TouchableOpacity>

        {/* Current Context Banner */}
        <Animated.View entering={FadeInDown.delay(20).duration(400)} style={{ marginBottom: 16 }}>
          <View style={[styles.profileCard, { borderColor: T.blue + "40", paddingVertical: 14, flexDirection: "row", alignItems: "center", gap: 12 }]}>
            <LinearGradient colors={[T.blueDim, "transparent"]} style={StyleSheet.absoluteFill} />
            <View style={[styles.avatar, { backgroundColor: T.blueDim, width: 44, height: 44, borderRadius: 12 }]}>
              {shellMode === "expedition" ? <Compass size={20} color={T.blue} /> : <MapPin size={20} color={T.blue} />}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 11, fontFamily: "Inter_600SemiBold", color: T.blue, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 2 }}>
                {shellMode === "expedition" ? "Active Expedition" : "Training Goal"}
              </Text>
              <Text style={styles.displayName} numberOfLines={1}>
                {shellMode === "expedition"
                  ? (activeExpedition?.challengeName ?? "No active expedition")
                  : (summitGoal?.mountainName ?? "No active goal")}
              </Text>
              <Text style={styles.userId} numberOfLines={1}>
                {shellMode === "expedition"
                  ? (activeExpedition?.location ?? "Select a stage in Explore")
                  : (summitGoal?.location ?? "Set a goal to begin")}
              </Text>
            </View>
          </View>
        </Animated.View>

        {shellMode === "expedition" && myRoutes.length > 0 && (
          <View style={styles.routesSection}>
            <View style={styles.routesHeader}>
              <Text style={styles.sectionLabel}>MY ROUTES</Text>
              <TouchableOpacity
                onPress={() => router.push("/(expedition)/route" as any)}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="View all my routes"
              >
                <Text style={styles.routesSeeAll}>View all</Text>
              </TouchableOpacity>
            </View>
            {myRoutes.map((hill, index) => (
              <TouchableOpacity
                key={`${hill.name}-${index}`}
                style={styles.routeRow}
                onPress={() => router.push("/(expedition)/route" as any)}
                activeOpacity={0.78}
                accessibilityRole="button"
                accessibilityLabel={`Open route for ${englishPlaceName(hill.name)}`}
              >
                <Mountain size={15} color={EXPLORE.accent} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.routeName} numberOfLines={1}>{englishPlaceName(hill.name)}</Text>
                  <Text style={styles.routeMeta}>{hill.elevation}m gain · {hill.distance}km</Text>
                </View>
                <ChevronRight size={15} color={BASECAMP.textDim} />
              </TouchableOpacity>
            ))}
          </View>
        )}

        {shellMode !== "expedition" && nextPlanSession && (
          <TouchableOpacity
            style={styles.nextUp}
            onPress={() => router.push("/(tabs)/plan")}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Next up: ${nextPlanSession.label}. Open training plan`}
          >
            <View style={styles.nextUpMarker} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.nextUpKicker}>NEXT UP · WEEK {currentWeek?.weekNumber}</Text>
              <Text style={styles.nextUpTitle} numberOfLines={1}>{nextPlanSession.label}</Text>
              <Text style={styles.nextUpMeta} numberOfLines={1}>{nextPlanSession.description}</Text>
            </View>
            <ChevronRight size={16} color={BASECAMP.accent} />
          </TouchableOpacity>
        )}

        {/* Log Session button */}
        <Animated.View entering={FadeInDown.delay(60).duration(400)} style={styles.section}>
          <TouchableOpacity
            style={styles.logBtn}
            onPress={() => router.push("/(tabs)/log")}
            activeOpacity={0.82}
          >
            <LinearGradient colors={[T.greenDim, "transparent"]} style={StyleSheet.absoluteFill} />
            <PenLine size={18} color={T.green} />
            <Text style={styles.logBtnText}>Log a Session</Text>
            <ChevronRight size={16} color={T.textMuted} style={{ marginLeft: "auto" }} />
          </TouchableOpacity>
        </Animated.View>

        </>)}
        {showSettings && (<>
        <Animated.View entering={FadeInDown.delay(30).duration(400)} style={styles.profileCard}>
          <View style={styles.avatarRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.sectionLabel}>ACCOUNT</Text>
              <Text style={styles.displayName} numberOfLines={1}>{displayName}</Text>
              {userId && <Text style={[styles.userId, { marginTop: 3 }]}>ID: {maskId(userId)}</Text>}
            </View>
            <View style={[styles.guestBadge, { backgroundColor: T.greenDim, borderColor: T.green + "40" }]}>
              <View style={[styles.guestDot, { backgroundColor: T.green }]} />
              <Text style={[styles.guestBadgeText, { color: T.green }]}>{isSignedIn ? "Signed in" : "Guest"}</Text>
            </View>
          </View>
          <View style={styles.signedInNote}>
            <Shield size={12} color={T.green} />
            <Text style={styles.signedInNoteText}>
              Your account is secured. Sign in on any device to restore your purchases.
            </Text>
          </View>
        </Animated.View>
        </>)}
        {showSettings && (<>
        {/* Subscription card */}
        <Animated.View entering={FadeInDown.delay(80).duration(400)} style={styles.section}>
          <Text style={styles.sectionLabel}>SUBSCRIPTION</Text>
          {subscriptionError && (
            <View style={styles.syncErrorBanner}>
              <AlertCircle size={13} color={T.orange} />
              <Text style={styles.syncErrorText}>Couldn't verify subscription status — showing last known state.</Text>
            </View>
          )}
          <View style={[styles.subCard, isPaid && { borderColor: T.green + "50" }]}>
            <LinearGradient
              colors={isPaid ? [T.greenDim, "transparent"] : ["transparent", "transparent"]}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.subRow}>
              <View style={[styles.subIconBox, { backgroundColor: isPaid ? T.greenDim : T.surface }]}>
                {isPaid ? <Zap size={18} color={T.green} /> : <Circle size={18} color={T.textMuted} />}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.subPlanName, isPaid && { color: T.green }]}>
                  {planLabel}
                </Text>
                {isPaid && expiresDate ? (
                  <Text style={styles.subDetail}>
                    {willRenew ? `Renews ${expiresDate}` : `Expires ${expiresDate} · Won't renew`}
                  </Text>
                ) : (
                  <Text style={styles.subDetail}>{isPaid ? "Full expedition collection" : "Unlimited hike recording · No subscription required"}</Text>
                )}
              </View>
              <View style={[styles.subStatusBadge, { backgroundColor: isPaid ? T.green + "20" : T.surface }]}>
                <Text style={[styles.subStatusText, { color: isPaid ? T.green : T.textMuted }]}>
                  {isPaid ? "Active" : "Free"}
                </Text>
              </View>
            </View>

            {isSubscribed && (
              <View style={styles.subFeatures}>
                {["Adaptive AI training", "Unlimited hill sessions", "Advanced analytics", "AI coach feedback"].map(f => (
                  <View key={f} style={styles.subFeatureRow}>
                    <Check size={12} color={T.green} />
                    <Text style={styles.subFeatureText}>{f}</Text>
                  </View>
                ))}
              </View>
            )}

            {!isSubscribed && (
              <TouchableOpacity
                style={styles.upgradeBtn}
                onPress={() => router.push("/paywall")}
                activeOpacity={0.85}
              >
                <LinearGradient colors={["#3ECF75", "#2AB860"]} style={styles.upgradeBtnGrad}>
                  <Zap size={14} color="#fff" />
                  <Text style={styles.upgradeBtnText}>Upgrade to Pro</Text>
                  <ArrowRight size={13} color="#fff" />
                </LinearGradient>
              </TouchableOpacity>
            )}
          </View>
        </Animated.View>

        </>)}
        {tab === "stats" && !showSettings && (<>
        <Animated.View entering={FadeInDown.duration(400)} style={{ marginBottom: 18 }}>
          <ElevationBankCard expanded emphasis onPress={() => router.push("/elevation-history")} />
        </Animated.View>
        {/* Progress summary */}
        <Animated.View entering={FadeInDown.delay(120).duration(400)} style={styles.section}>
          <Text style={styles.sectionLabel}>YOUR PROGRESS</Text>
          <View style={styles.statsGrid}>
            <View style={styles.statBox}>
              <LinearGradient colors={[T.blueDim, "transparent"]} style={StyleSheet.absoluteFill} />
              <Text style={styles.statVal}>{uniqueCurrentActivities.length}</Text>
              <Text style={styles.statLbl}>Sessions logged</Text>
            </View>
            <View style={styles.statBox}>
              <LinearGradient colors={[T.greenDim, "transparent"]} style={StyleSheet.absoluteFill} />
              <Text style={styles.statVal}>{completedCount}</Text>
              <Text style={styles.statLbl}>Plan sessions done</Text>
            </View>
            <View style={styles.statBox}>
              <LinearGradient colors={[T.orangeDim, "transparent"]} style={StyleSheet.absoluteFill} />
              <Text style={styles.statVal}>{currentWeek ? `Wk ${currentWeek.weekNumber}` : "—"}</Text>
              <Text style={styles.statLbl}>Current week</Text>
            </View>
            <View style={styles.statBox}>
              <LinearGradient colors={[T.purpleDim, "transparent"]} style={StyleSheet.absoluteFill} />
              <Text style={styles.statVal}>{totalPlanSessions}</Text>
              <Text style={styles.statLbl}>Plan sessions total</Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.viewSessionsBtn}
            onPress={() => router.push("/sessions")}
            activeOpacity={0.75}
          >
            <View style={styles.viewSessionsIconWrap}>
              <Activity size={15} color={T.green} />
            </View>
            <Text style={styles.viewSessionsBtnText}>View all sessions</Text>
            <ChevronRight size={15} color={T.green} style={{ marginLeft: "auto" }} />
          </TouchableOpacity>

          {summitGoal && (
            <TouchableOpacity
              style={styles.goalPill}
              onPress={() => router.push("/setup?mode=change")}
              activeOpacity={0.75}
            >
              <Flag size={13} color={T.green} />
              <View style={{ flex: 1 }}>
                <Text style={styles.goalPillText} numberOfLines={1}>
                  {summitGoal.mountainName}
                </Text>
                <Text style={styles.goalPillSub}>
                  {summitGoal.elevationGain}m · {new Date(summitGoal.summitDate).toLocaleDateString("en-GB", { month: "short", year: "numeric" })}
                </Text>
              </View>
              <View style={styles.changeSummitBtn}>
                <PenLine size={12} color={T.green} />
                <Text style={styles.changeSummitText}>Change</Text>
              </View>
            </TouchableOpacity>
          )}

        </Animated.View>

        </>)}
        {tab === "achievements" && achievementsSection === "activity" && !showSettings && (<>
        {sampleYear && <>
          <SavedDemoYearActivity year={sampleYear} />
          <SavedDemoYearPhotos year={sampleYear} />
        </>}
        <Animated.View entering={FadeInDown.duration(400)} style={styles.section}>
          <Text style={styles.sectionLabel}>RECENT ACTIVITY</Text>
          {recentActivity.length ? recentActivity.map(activity => (
            <TouchableOpacity
              key={activity.id}
              style={styles.activityRow}
              testID={`recent-activity-${activity.id}`}
              disabled={!activity.hikeId}
              activeOpacity={0.75}
              accessibilityRole={activity.hikeId ? "button" : undefined}
              accessibilityLabel={activity.hikeId ? `Open completed hike: ${activity.title}` : undefined}
              accessibilityHint={activity.hikeId ? "Shows your saved recording and route map when available" : undefined}
              onPress={() => {
                if (activity.hikeId) {
                  router.push({ pathname: "/hike-detail", params: { id: activity.hikeId } });
                }
              }}
            >
              <ActivityThumbnail subject={activity.imageSubject} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.activityTitle} numberOfLines={1}>{activity.title}</Text>
                <Text style={styles.activityMeta}>{activity.kind} · {activity.date}</Text>
                <Text style={styles.activityMeta}>{activity.distance} km · {activity.elevation} m ascent</Text>
              </View>
              {activity.hikeId && <ChevronRight size={18} color={BASECAMP.textDim} />}
            </TouchableOpacity>
          )) : <SREmptyState icon={<Activity size={20} color={BASECAMP.textDim} />} title="No activity yet" body="Your completed sessions and recorded hikes will appear here." />}
          <TouchableOpacity onPress={() => router.push("/sessions")} style={styles.activityLink} accessibilityRole="button" accessibilityLabel="View all sessions"><Text style={styles.activityLinkText}>View all sessions</Text><ChevronRight size={16} color={BASECAMP.accent} /></TouchableOpacity>
        </Animated.View>
        {/* Training History */}
        {completedGoals.length === 0 && (
          <Animated.View entering={FadeInDown.delay(125).duration(400)} style={styles.section}>
            <Text style={styles.sectionLabel}>TRAINING HISTORY</Text>
            <View style={styles.emptyState}>
              <Trophy size={28} color={T.textDim} />
              <Text style={styles.emptyStateTitle}>No completed goals yet</Text>
              <Text style={styles.emptyStateText}>
                Complete a training goal and your history will appear here.
              </Text>
            </View>
          </Animated.View>
        )}
        {completedGoals.length > 0 && (
          <Animated.View entering={FadeInDown.delay(125).duration(400)} style={styles.section}>
            <Text style={styles.sectionLabel}>
              TRAINING HISTORY · {completedGoals.length} previous {completedGoals.length === 1 ? "goal" : "goals"}
            </Text>
            {[...completedGoals].reverse().map((g: CompletedGoal, i) => {
              const dc = DIFF_COLORS[g.difficulty];
              const totalKm = (g.totalElevationTrained / 1000).toFixed(1);
              const dateStr = new Date(g.completedAt).toLocaleDateString("en-GB", { month: "short", year: "numeric" });
              return (
                <View key={i} style={styles.historyCard}>
                  <LinearGradient colors={[dc + "0D", "transparent"]} style={StyleSheet.absoluteFill} />
                  <View style={styles.historyTop}>
                    <Text style={styles.historyEmoji}>{DIFF_ICONS[g.difficulty]}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.historyMtn} numberOfLines={1}>{g.mountainName}</Text>
                      <Text style={styles.historyElev}>{g.elevationGain}m elevation gain</Text>
                    </View>
                    <View style={[styles.historyDiffBadge, { backgroundColor: dc + "22", borderColor: dc + "40" }]}>
                      <Text style={[styles.historyDiffText, { color: dc }]}>{g.difficulty}</Text>
                    </View>
                  </View>
                  <View style={styles.historyStatsRow}>
                    <View style={styles.historyStatItem}>
                      <Text style={styles.historyStatVal}>{g.sessionsLogged}</Text>
                      <Text style={styles.historyStatLbl}>sessions</Text>
                    </View>
                    <View style={styles.historyStatDivider} />
                    <View style={styles.historyStatItem}>
                      <Text style={styles.historyStatVal}>{totalKm}km</Text>
                      <Text style={styles.historyStatLbl}>elevation trained</Text>
                    </View>
                    <View style={styles.historyStatDivider} />
                    <View style={styles.historyStatItem}>
                      <Text style={styles.historyStatVal}>{g.trainingWeeks}wk</Text>
                      <Text style={styles.historyStatLbl}>plan</Text>
                    </View>
                    <View style={styles.historyStatDivider} />
                    <View style={styles.historyStatItem}>
                      <Text style={styles.historyStatVal}>{dateStr}</Text>
                      <Text style={styles.historyStatLbl}>completed</Text>
                    </View>
                  </View>
                </View>
              );
            })}
            {/* Lifetime totals banner */}
            <View style={styles.lifetimeBanner}>
              <TrendingUp size={13} color={T.green} />
              <Text style={styles.lifetimeText}>
                Lifetime: <Text style={{ color: T.text }}>{lifetimeSessions} sessions</Text>
                {"  ·  "}
                <Text style={{ color: T.text }}>{(lifetimeElevation / 1000).toFixed(1)}km</Text> total elevation
              </Text>
            </View>
          </Animated.View>
        )}

        </>)}
        {tab === "achievements" && achievementsSection === "activity" && !showSettings && (<>
        {/* Hills you're ready for */}
        {readyForPeaks.length > 0 && (
          <Animated.View entering={FadeInDown.delay(128).duration(400)} style={styles.section}>
            <Text style={styles.sectionLabel}>HILLS YOU'RE READY FOR</Text>
            <Text style={styles.readySubtext}>
              Based on your training{completedGoals.length > 0 ? " history" : " goal"} — these peaks are within your range
            </Text>
            <View style={styles.readyGrid}>
              {readyForPeaks.map((peak, i) => {
                const dc = DIFF_COLORS[peak.difficulty];
                return (
                  <TouchableOpacity
                    key={i}
                    style={[styles.readyChip, { borderColor: dc + "30" }]}
                    onPress={() => openMapSearch(peak.name)}
                    activeOpacity={0.75}
                  >
                    <Check size={16} color={dc} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.readyChipName}>{peak.name}</Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 1 }}>
                        <MapPin size={10} color={T.textMuted} />
                        <Text style={styles.readyChipSub}>{peak.location} · {peak.elevation}m ascent</Text>
                      </View>
                    </View>
                    <View style={[styles.readyDiffBadge, { backgroundColor: dc + "22" }]}>
                      <Text style={[styles.readyDiffText, { color: dc }]}>{peak.difficulty}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Animated.View>
        )}

        </>)}
        {tab === "profile" && !showSettings && (<>
        {/* ── Rank Experience ────────────────────────────────────────────────── */}
        <Animated.View entering={FadeInDown.delay(128).duration(400)}>
          <RankExperience
            currentRank={rankResult.currentRank}
            nextRank={rankResult.nextRank}
            overallProgress={rankResult.progress}
            requirements={rankResult.nextRequirements}
            promotionBlocked={rankResult.promotionBlocked}
            blockedReasons={rankResult.blockedReasons}
            onPressJourney={() => router.push("/rank")}
            primaryColor={T.blue}
          />
        </Animated.View>

        </>)}
        {tab === "achievements" && achievementsSection === "awards" && !showSettings && (<>
        {/* Verified progress */}
        {(Object.keys(stage8Projection.progress).length > 0 || Object.keys(stage8Projection.awards).length > 0 || stage8Pending.length > 0) && (
          <Animated.View entering={FadeInDown.delay(127).duration(400)} style={styles.section}>
            <Text style={styles.sectionLabel}>VERIFIED PROGRESS</Text>
            <Text style={styles.readySubtext}>
              {stage8ConfirmedAwards.length} confirmed award{stage8ConfirmedAwards.length === 1 ? "" : "s"} · {stage8Tracked.length} tracked definition{stage8Tracked.length === 1 ? "" : "s"}
              {stage8Pending.length > 0 ? ` · ${stage8Pending.length} pending` : ""}
            </Text>
            {stage8Catalogue.map((definition) => {
              const progress = Object.values(stage8Projection.progress)
                .find((item) => item.definitionId === definition.definitionId);
              return progress ? (
                <Text key={definition.definitionId} style={styles.readySubtext}>
                  {progress.status === "active" || progress.status === "completed"
                    ? `${definition.title} · ${progress.status} · ${progress.value}/${progress.target}`
                    : `${definition.title} · ${progress.status}: ${progress.pendingReason ?? "Awaiting authoritative producer"}`}
                </Text>
              ) : null;
            })}
          </Animated.View>
        )}

        </>)}
        {tab === "achievements" && achievementsSection === "awards" && !showSettings && (<>
        {/* Achievements */}
        <Animated.View
          entering={FadeInDown.delay(130).duration(400)}
          style={styles.section}
        >
          <Text style={styles.sectionLabel}>
            ACHIEVEMENTS · {unlockedAchievements.length}/{ACHIEVEMENTS.length}
          </Text>
          <View style={styles.achieveGrid}>
            {Array.from({ length: Math.ceil(ACHIEVEMENTS.length / 2) }, (_, rowIdx) => {
              const pair = ACHIEVEMENTS.slice(rowIdx * 2, rowIdx * 2 + 2);
              return (
                <View key={rowIdx} style={styles.achieveRow}>
                  {pair.map(a => {
                    const isUnlocked = unlockedAchievements.includes(a.id);
                    const tierColor = TIER_COLOR[a.tier];
                    return (
                      <View
                        key={a.id}
                        style={[
                          styles.achieveCard,
                          isUnlocked ? { borderColor: tierColor + "55" } : { opacity: 0.35 },
                        ]}
                      >
                        {isUnlocked && (
                          <LinearGradient
                            colors={[tierColor + "18", "transparent"]}
                            style={StyleSheet.absoluteFill}
                          />
                        )}
                        <View style={styles.achieveCardTop}>
                          <View style={styles.achieveIconWrap}>
                            {isUnlocked ? getIconForCategory(a.category, TIER_COLOR[a.tier], 24) : <Lock size={20} color={T.textDim} />}
                          </View>
                          {isUnlocked && (
                            <View style={[styles.achieveTierBadge, { backgroundColor: tierColor + "22" }]}>
                              <Text style={[styles.achieveTierText, { color: tierColor }]}>
                                {TIER_LABEL[a.tier]}
                              </Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.achieveTitle} numberOfLines={2}>{a.title}</Text>
                        <Text style={styles.achieveDesc} numberOfLines={2}>{a.description}</Text>
                        {isUnlocked && (
                          <TouchableOpacity
                            onPress={() => community
                              ? prepareBadgePost(a.id, a.title)
                              : void Share.share({ message: `I earned ${a.title} on SummitReady. ${a.description}` })}
                            style={styles.shareAchievement}
                            accessibilityRole="button"
                            accessibilityLabel={`Share unlocked achievement ${a.title}`}
                          ><Text style={styles.shareAchievementText}>Share</Text><ArrowRight size={13} color={BASECAMP.accent} /></TouchableOpacity>
                        )}
                      </View>
                    );
                  })}
                  {pair.length === 1 && <View style={styles.achieveCardPlaceholder} />}
                </View>
              );
            })}
          </View>
          {stage8ConfirmedAwards.length > 0 && (
            <View style={{ marginTop: 18 }}>
              <Text style={styles.sectionLabel}>CONFIRMED AWARDS</Text>
              {stage8ConfirmedAwards.map(award => {
                const definition = stage8Achievements.find(item => item.achievementId === award.achievementId);
                return <View key={award.awardIdentity} style={styles.activityRow}>
                  <Award size={22} color={BASECAMP.accent} />
                  <Text style={[styles.activityTitle, { flex: 1 }]}>{definition?.title ?? "Verified award"}</Text>
                  <TouchableOpacity onPress={() => community
                    ? prepareBadgePost(award.achievementId, definition?.title ?? "a confirmed award")
                    : void Share.share({ message: `I earned ${definition?.title ?? "a confirmed award"} on SummitReady.` })} accessibilityRole="button" accessibilityLabel={`Share confirmed award ${definition?.title ?? "Confirmed award"}`} style={styles.shareAchievement}><Text style={styles.shareAchievementText}>Share</Text></TouchableOpacity>
                </View>;
              })}
            </View>
          )}
        </Animated.View>

        </>)}
        {tab === "achievements" && achievementsSection === "awards" && !showSettings && isSignedIn && <LegacyHonoursSection />}
        {tab === "achievements" && achievementsSection === "awards" && !showSettings && (<>
        {/* Active Challenges */}
        {inProgressChallenges.length > 0 && (
          <Animated.View entering={FadeInDown.delay(128).duration(400)} style={styles.section}>
            <Text style={styles.sectionLabel}>
              ACTIVE CHALLENGES · {inProgressChallenges.length}
            </Text>
            {inProgressChallenges.map((ac, i) => {
              const template = getChallenge(ac.challengeId);
              if (!template) return null;
              const dc = CHALLENGE_DIFF_COLOR[template.difficulty];
              const progress = getProgress(ac.challengeId);
              const pct = Math.min(progress / template.targetValue, 1);
              const progressLabel = template.metric === "hikes"
                ? `${progress} / ${template.targetValue} hikes`
                : `${progress.toLocaleString()}m / ${template.targetValue.toLocaleString()}m`;
              return (
                <TouchableOpacity
                  key={ac.challengeId + i}
                  style={[styles.activeChallengeCard, { borderColor: dc + "40" }]}
                  onPress={() => router.push({ pathname: "/challenge-detail", params: { id: ac.challengeId } })}
                  activeOpacity={0.8}
                >
                  <LinearGradient colors={[dc + "12", "transparent"]} style={StyleSheet.absoluteFill} />
                  <View style={styles.activeChallengeTop}>
                    <View style={styles.activeChallengeIconWrap}>
                      {getIconForMetric(template.metric, dc)}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.activeChallengeTitle} numberOfLines={1}>{template.title}</Text>
                      <Text style={styles.activeChallengeProgress}>{progressLabel}</Text>
                    </View>
                    <View style={[styles.challengeDiffBadge, { backgroundColor: dc + "22", borderColor: dc + "40" }]}>
                      <Text style={[styles.challengeDiffText, { color: dc }]}>{template.difficulty}</Text>
                    </View>
                    <ChevronRight size={15} color={T.textDim} />
                  </View>
                  <View style={styles.activeProgressBarTrack}>
                    <View style={[styles.activeProgressBarFill, { width: `${Math.round(pct * 100)}%` as any, backgroundColor: dc }]} />
                  </View>
                  <Text style={[styles.activeProgressPct, { color: dc }]}>{Math.round(pct * 100)}% complete</Text>
                </TouchableOpacity>
              );
            })}
          </Animated.View>
        )}

        </>)}
        {tab === "achievements" && achievementsSection === "awards" && !showSettings && (<>
        {/* Completed Challenges */}
        {completedChallenges.length > 0 && (
          <Animated.View entering={FadeInDown.delay(129).duration(400)} style={styles.section}>
            <Text style={styles.sectionLabel}>
              COMPLETED CHALLENGES · {completedChallenges.length}
            </Text>

            {/* Summary totals */}
            <View style={styles.challengeSummaryRow}>
              <LinearGradient colors={[T.greenDim, "transparent"]} style={StyleSheet.absoluteFill} />
              <View style={styles.challengeSummaryItem}>
                <Text style={styles.challengeSummaryVal}>{totalChallengeElevation.toLocaleString()}m</Text>
                <Text style={styles.challengeSummaryLbl}>elevation gained</Text>
              </View>
              <View style={styles.challengeSummaryDivider} />
              <View style={styles.challengeSummaryItem}>
                <Text style={styles.challengeSummaryVal}>{totalChallengeActivities}</Text>
                <Text style={styles.challengeSummaryLbl}>activities logged</Text>
              </View>
              <View style={styles.challengeSummaryDivider} />
              <View style={styles.challengeSummaryItem}>
                <Text style={styles.challengeSummaryVal}>{completedChallenges.length}</Text>
                <Text style={styles.challengeSummaryLbl}>challenges done</Text>
              </View>
            </View>

            {/* Individual challenge cards */}
            {[...completedChallenges].reverse().map((ac, i) => {
              const template = getChallenge(ac.challengeId);
              if (!template) return null;
              const elev = ac.activities.reduce((s, a) => s + a.elevationGain, 0);
              const dc = CHALLENGE_DIFF_COLOR[template.difficulty];
              const dateStr = ac.completedAt
                ? new Date(ac.completedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
                : "—";
              const badges = computeChallengeBadges(ac);
              return (
                <View key={ac.challengeId + i} style={[styles.challengeCard, { borderColor: dc + "30" }]}>
                  <LinearGradient colors={[dc + "0D", "transparent"]} style={StyleSheet.absoluteFill} />
                  <View style={styles.challengeCardTop}>
                    <View style={styles.challengeIconWrap}>
                      {getIconForMetric(template.metric, T.textDim)}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.challengeTitle} numberOfLines={1}>{template.title}</Text>
                      <Text style={styles.challengeDate}>Completed {dateStr}</Text>
                    </View>
                    <View style={[styles.challengeDiffBadge, { backgroundColor: dc + "22", borderColor: dc + "40" }]}>
                      <Text style={[styles.challengeDiffText, { color: dc }]}>{template.difficulty}</Text>
                    </View>
                  </View>
                  <View style={styles.challengeStatsRow}>
                    <View style={styles.challengeStatItem}>
                      <Text style={styles.challengeStatVal}>{elev.toLocaleString()}m</Text>
                      <Text style={styles.challengeStatLbl}>elevation</Text>
                    </View>
                    <View style={styles.challengeStatDivider} />
                    <View style={styles.challengeStatItem}>
                      <Text style={styles.challengeStatVal}>{ac.activities.length}</Text>
                      <Text style={styles.challengeStatLbl}>activities</Text>
                    </View>
                    <View style={styles.challengeStatDivider} />
                    <View style={styles.challengeStatItem}>
                      <Text style={styles.challengeStatVal}>{template.targetValue.toLocaleString()}{template.metric === "hikes" ? "" : "m"}</Text>
                      <Text style={styles.challengeStatLbl}>target</Text>
                    </View>
                  </View>
                  {badges.length > 0 && (
                    <View style={styles.challengeBadgeRow}>
                      <Trophy size={11} color={T.orange} />
                      <View style={styles.challengeBadgeList}>
                        {badges.map(b => (
                          <View key={b.label} style={styles.challengeBadgeChip}>
                            <Check size={12} color={T.green} />
                            <Text style={styles.challengeBadgeLabel}>{b.label}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}
                </View>
              );
            })}
          </Animated.View>
        )}

        </>)}
        {showSettings && (<>
        {/* Setup / Goal actions */}
        <Animated.View entering={FadeInDown.delay(150).duration(400)} style={styles.section}>
          <Text style={styles.sectionLabel}>TRAINING SETUP</Text>
          <View style={styles.actionList}>
            <TouchableOpacity style={styles.actionRow} onPress={() => router.push("/setup")} activeOpacity={0.7}>
              <Compass size={16} color={T.blue} />
              <View style={{ flex: 1 }}>
                <Text style={styles.actionText}>Review or change setup</Text>
                <Text style={styles.actionSub}>Update your goal, fitness level or mountain</Text>
              </View>
              <ChevronRight size={16} color={T.textDim} />
            </TouchableOpacity>
          </View>
        </Animated.View>

        {/* Billing actions */}
        <Animated.View entering={FadeInDown.delay(160).duration(400)} style={styles.section}>
          <Text style={styles.sectionLabel}>BILLING</Text>
          <View style={styles.actionList}>
            {restoreMsg && (
              <View style={[styles.restoreMsg, { borderColor: restoreMsg.type === "success" ? T.green + "30" : T.orange + "30", backgroundColor: restoreMsg.type === "success" ? T.greenDim : T.orangeDim }]}>
                {restoreMsg.type === "success" ? <CheckCircle size={14} color={T.green} /> : <AlertCircle size={14} color={T.orange} />}
                <Text style={[styles.restoreMsgText, { color: restoreMsg.type === "success" ? T.green : T.orange }]}>{restoreMsg.text}</Text>
              </View>
            )}
            <TouchableOpacity style={styles.actionRow} onPress={handleRestore} disabled={isRestoring} activeOpacity={0.7}>
              {isRestoring
                ? <ActivityIndicator size="small" color={T.blue} />
                : <RefreshCw size={16} color={T.blue} />}
              <Text style={styles.actionText}>Restore purchases</Text>
              <ChevronRight size={16} color={T.textDim} />
            </TouchableOpacity>
            {isSubscribed && (
              <TouchableOpacity style={styles.actionRow} onPress={() => router.push("/subscription")} activeOpacity={0.7}>
                <CreditCard size={16} color={T.green} />
                <Text style={styles.actionText}>Manage subscription</Text>
                <ChevronRight size={16} color={T.textDim} />
              </TouchableOpacity>
            )}
          </View>
        </Animated.View>

        {/* Support */}
        <Animated.View entering={FadeInDown.delay(200).duration(400)} style={styles.section}>
          <Text style={styles.sectionLabel}>SUPPORT</Text>
          <View style={styles.actionList}>
            <TouchableOpacity style={styles.actionRow} onPress={() => Linking.openURL("mailto:support@summitready.uk")} activeOpacity={0.7}>
              <Shield size={16} color={T.blue} />
              <Text style={styles.actionText}>Contact support</Text>
              <ChevronRight size={16} color={T.textDim} />
            </TouchableOpacity>
          </View>
        </Animated.View>

        {/* Account actions */}
        <Animated.View entering={FadeInDown.delay(240).duration(400)} style={styles.section}>
          <Text style={styles.sectionLabel}>ACCOUNT</Text>
          <PrivacyChoices settings />
          <View style={styles.actionList}>
            <TouchableOpacity style={styles.actionRow} onPress={handleSignOut} activeOpacity={0.7}>
              <LogOut size={16} color={T.orange} />
              <Text style={[styles.actionText, { color: T.orange }]}>Sign out</Text>
              <ChevronRight size={16} color={T.textDim} />
            </TouchableOpacity>
            <TouchableOpacity style={[styles.actionRow, { borderColor: "#FF444420" }]} onPress={handleResetData} disabled={resettingData} activeOpacity={0.7}>
              {resettingData
                ? <ActivityIndicator size="small" color="#FF4444" />
                : <Trash2 size={16} color="#FF4444" />}
              <View style={{ flex: 1 }}>
                <Text style={[styles.actionText, { color: "#FF4444" }]}>Reset all data</Text>
                <Text style={styles.actionSub}>Deletes all local goals, expeditions, plans, sessions and routes</Text>
              </View>
              <ChevronRight size={16} color={T.textDim} />
            </TouchableOpacity>
            <TouchableOpacity style={[styles.actionRow, { borderColor: "#FF444420" }]} onPress={handleDeleteAccount} disabled={deletingAccount} activeOpacity={0.7}>
              {deletingAccount
                ? <ActivityIndicator size="small" color="#FF4444" />
                : <Trash2 size={16} color="#FF4444" />}
              <View style={{ flex: 1 }}>
                <Text style={[styles.actionText, { color: "#FF4444" }]}>Delete account</Text>
                <Text style={styles.actionSub}>Remove your account and app records; provider follow-up may be needed. Does not cancel subscriptions.</Text>
              </View>
              <ChevronRight size={16} color={T.textDim} />
            </TouchableOpacity>
          </View>
        </Animated.View>

        </>)}
        {tab === "photos" && !showSettings && (
          <Animated.View entering={FadeInDown.duration(400)} style={styles.section}>
            {sampleYear && <SavedDemoYearPhotos year={sampleYear} />}
            <SRSectionHeader title="Your journal photos" />
            {journalPhotos.length > 0 ? (
              <View style={styles.photoGrid}>
                {journalPhotos.slice(0, visiblePhotoCount).map(photo => (
                  <ExpoImage
                    key={photo.id}
                    source={{ uri: photo.uri }}
                    style={styles.photo}
                    contentFit="cover"
                    cachePolicy="none"
                    accessibilityLabel="Expedition journal photo"
                  />
                ))}
              </View>
            ) : (
              /* SummitReady stores photos against an EXPEDITION JOURNAL, on
                 this device. There is no account-wide photo library, so this
                 says what it can show rather than implying an empty gallery
                 that would fill itself. */
              <SREmptyState
                icon={<Camera size={20} color={BASECAMP.textDim} />}
                title="No photos yet"
                body={activeExpedition?.id
                  ? "Photos you add to your expedition journal appear here. They stay on this device."
                  : "Start an expedition and add photos to its journal — they will appear here. Photos stay on this device."}
                style={{ marginTop: 10 }}
              />
            )}
            {!!community && (
              <View style={styles.memberPhotos}>
                <Text style={styles.sectionLabel}>SHARED BY MEMBERS</Text>
                <Text style={styles.communityNote}>Only photos members chose to share appear here.</Text>
                <View style={styles.photoGrid}>
                  {sharedPhotos.slice(0, visiblePhotoCount).map(post => {
                    const source = community.photoSource(post);
                    return source ? <ExpoImage key={post.id} source={source} style={styles.photo} contentFit="cover" cachePolicy="none" accessibilityLabel={`Photo shared by ${post.authorName}`} /> : null;
                  })}
                </View>
              </View>
            )}
            {(journalPhotos.length > visiblePhotoCount || sharedPhotos.length > visiblePhotoCount) && (
              <TouchableOpacity
                onPress={() => setVisiblePhotoCount(count => count + 8)}
                style={styles.activityLink}
                accessibilityRole="button"
                accessibilityLabel="Show more photos"
              >
                <Text style={styles.activityLinkText}>Show more photos</Text>
              </TouchableOpacity>
            )}
          </Animated.View>
        )}

        {/* App info */}
        {showSettings && <>
        <Animated.View entering={FadeInDown.delay(240).duration(400)} style={styles.appInfo}>
          <Text style={styles.appInfoText}>SummitReady · v1.0</Text>
          <View style={styles.legalLinks}>
            <TouchableOpacity onPress={() => Linking.openURL("https://summitready.uk/privacy")} activeOpacity={0.7}>
              <Text style={styles.legalLink}>Privacy Policy</Text>
            </TouchableOpacity>
            <Text style={styles.legalDot}>·</Text>
            <TouchableOpacity onPress={() => Linking.openURL("https://summitready.uk/terms")} activeOpacity={0.7}>
              <Text style={styles.legalLink}>Terms of Service</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
        </>}
      </ScrollView>
      {headerCollapsed && !showSettings ? (
        <CompactProfileTabsBar
          selectedTab={tab}
          onTabChange={changeTab}
          onExpand={expandHeader}
          topInset={topInset}
        />
      ) : null}

    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  achievementSwitcher: {
    flexDirection: "row",
    marginTop: SP.md,
    marginBottom: SP.sm,
    borderRadius: 10,
    padding: 4,
    backgroundColor: BASECAMP.panelSub,
    borderWidth: 1,
    borderColor: BASECAMP.panelBorder,
  },
  achievementSwitch: { flex: 1, minHeight: 44, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  achievementSwitchActive: { backgroundColor: BASECAMP.accentDim },
  achievementSwitchText: { ...TYPE.smallBold, color: BASECAMP.textMuted },
  achievementSwitchTextActive: { color: BASECAMP.accent },
  activityRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: BASECAMP.panelBorder },
  activityMarker: { width: 46, height: 46, borderRadius: 11, backgroundColor: BASECAMP.accentDim },
  activityTitle: { ...TYPE.bodyBold, color: BASECAMP.text },
  activityMeta: { ...TYPE.caption, color: BASECAMP.textMuted, marginTop: 3 },
  activityLink: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 8 },
  activityLinkText: { ...TYPE.smallBold, color: BASECAMP.accent },
  communityEntry: {
    flexDirection: "row", alignItems: "center", gap: 12,
    minHeight: 76, padding: 14, marginBottom: 16,
    borderWidth: 1, borderColor: BASECAMP.panelBorder,
    borderRadius: 12, backgroundColor: BASECAMP.panelSub,
  },
  communityEntryIcon: {
    width: 38, height: 38, borderRadius: 10,
    alignItems: "center", justifyContent: "center",
    backgroundColor: BASECAMP.accentDim,
  },
  feedContent: { marginTop: -12 },
  communityUnavailable: { marginBottom: 20 },
  communityTitle: { ...TYPE.heading, color: BASECAMP.text, marginTop: 6 },
  communityNote: { ...TYPE.small, color: BASECAMP.textMuted, marginTop: 7, lineHeight: 19 },
  memberPhotos: { marginTop: 24 },
  shareAchievement: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 5 },
  shareAchievementText: { ...TYPE.smallBold, color: BASECAMP.accent },
  settingsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: SP.md,
    paddingHorizontal: 2,
    paddingBottom: SP.lg,
  },
  settingsBack: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
    backgroundColor: BASECAMP.glass,
    borderWidth: 1,
    borderColor: BASECAMP.glassBorder,
  },
  settingsTitle: {
    ...TYPE.title,
    color: BASECAMP.text,
  },
  nextUp: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    gap: SP.md,
    paddingHorizontal: SP.md,
    paddingVertical: SP.md,
    marginBottom: SP.md,
    backgroundColor: BASECAMP.panelSub,
    borderLeftWidth: 2,
    borderLeftColor: BASECAMP.accent,
  },
  nextUpMarker: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: BASECAMP.accent,
  },
  nextUpKicker: {
    ...TYPE.eyebrow,
    color: BASECAMP.textDim,
    fontSize: 9,
    letterSpacing: 1.2,
  },
  nextUpTitle: {
    marginTop: 2,
    ...TYPE.bodyBold,
    color: BASECAMP.text,
  },
  nextUpMeta: {
    ...TYPE.caption,
    color: BASECAMP.textDim,
  },
  routesSection: {
    marginBottom: SP.md,
  },
  routesHeader: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  routesSeeAll: {
    ...TYPE.smallBold,
    color: EXPLORE.accent,
  },
  routeRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: SP.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: BASECAMP.hairline,
  },
  routeName: {
    ...TYPE.bodyBold,
    color: BASECAMP.textStrong,
  },
  routeMeta: {
    ...TYPE.caption,
    color: BASECAMP.textDim,
  },
  identity: { marginBottom: SP.md },
  identityRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  identityAvatar: {
    width: 58, height: 58, borderRadius: 18,
    alignItems: "center", justifyContent: "center", flexShrink: 0,
    backgroundColor: BASECAMP.accentDim,
    borderWidth: 1, borderColor: BASECAMP.accentLine,
  },
  identityName: { marginTop: 4, ...TYPE.title, fontSize: 22, lineHeight: 26, color: BASECAMP.text },
  identityMeta: { marginTop: 2, ...TYPE.caption, color: BASECAMP.textDim },
  identityStats: { marginTop: 16, flexDirection: "row", gap: SP.sm },
  identityStat: { flex: 1, minWidth: 0 },
  identityStatValue: { fontSize: 18, lineHeight: 22, fontFamily: "Inter_700Bold", color: BASECAMP.text },
  identityStatLabel: { marginTop: 1, fontSize: 9.5, lineHeight: 12, fontFamily: "Inter_400Regular", color: BASECAMP.textDim },
  /* The tabs span the screen, so they pull out of the scroll view's gutter
     rather than sitting inside it. */
  tabs: { marginHorizontal: -18, marginBottom: SP.xs },

  photoGrid: { marginTop: 10, flexDirection: "row", flexWrap: "wrap", gap: 6 },
  photo: {
    width: "32%", aspectRatio: 1, borderRadius: 12,
    backgroundColor: BASECAMP.panelSub,
  },

  scroll: { paddingHorizontal: 18, gap: 20 },
  feedScroll: { flexGrow: 1, paddingBottom: 0 },
  feedPaper: {
    // Meet the tabs' divider: compensate for the scroll gap and tab margin.
    marginTop: -(20 + SP.sm),
    marginHorizontal: -18,
    paddingHorizontal: 18,
    paddingTop: 14,
    flexGrow: 1,
    backgroundColor: PROFILE_FEED.background,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
  },
  header: { marginBottom: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  eyebrow: { fontSize: 10, fontFamily: "Inter_600SemiBold", color: T.textDim, letterSpacing: 1.2 },
  title: { fontSize: 26, fontFamily: "Inter_700Bold", color: T.text },

  section: { gap: 8 },

  logBtn: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: T.card, borderRadius: 8,
    borderWidth: 1, borderColor: T.green + "30",
    paddingHorizontal: 16, paddingVertical: 15, overflow: "hidden",
  },
  logBtnText: { fontSize: 15, fontFamily: "Inter_600SemiBold", color: T.text, flex: 1 },

  sectionLabel: {
    fontSize: 11, fontFamily: "Inter_600SemiBold",
    color: T.textMuted, letterSpacing: 0.8, textTransform: "uppercase",
  },

  profileCard: {
    backgroundColor: T.card, borderRadius: 10,
    borderWidth: 1, borderColor: T.cardBorder,
    padding: 16, gap: 12, overflow: "hidden",
  },
  avatarRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 52, height: 52, borderRadius: 16,
    alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: T.border,
  },
  avatarInitial: { fontSize: 22, fontFamily: "Inter_700Bold", color: T.green },
  displayName: { fontSize: 15, fontFamily: "Inter_700Bold", color: T.text },
  userId: { fontSize: 11, fontFamily: "Inter_400Regular", color: T.textMuted, marginTop: 2 },
  guestBadge: {
    flexDirection: "row", alignItems: "center", gap: 5,
    paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 10, borderWidth: 1,
  },
  guestDot: { width: 6, height: 6, borderRadius: 3 },
  guestBadgeText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  signInBtn: { borderRadius: 7, overflow: "hidden" },
  signInBtnGrad: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 13,
  },
  signInBtnText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#fff" },
  signedInNote: {
    flexDirection: "row", alignItems: "flex-start", gap: 8,
    backgroundColor: T.greenDim, borderRadius: 6, padding: 10,
  },
  signedInNoteText: { flex: 1, fontSize: 12, fontFamily: "Inter_400Regular", color: T.green, lineHeight: 17 },

  subCard: {
    backgroundColor: T.card, borderRadius: 10,
    borderWidth: 1, borderColor: T.cardBorder,
    padding: 16, gap: 12, overflow: "hidden",
  },
  subRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  subIconBox: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  subPlanName: { fontSize: 16, fontFamily: "Inter_700Bold", color: T.text },
  subDetail: { fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted, marginTop: 2 },
  subStatusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 },
  subStatusText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  subFeatures: { gap: 6, paddingTop: 4 },
  subFeatureRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  subFeatureText: { fontSize: 13, fontFamily: "Inter_400Regular", color: T.textMuted },
  upgradeBtn: { borderRadius: 7, overflow: "hidden" },
  upgradeBtnGrad: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 13,
  },
  upgradeBtnText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#fff" },

  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statBox: {
    flex: 1, minWidth: "45%",
    backgroundColor: T.card, borderRadius: 8,
    borderWidth: 1, borderColor: T.cardBorder,
    padding: 14, gap: 4, overflow: "hidden",
  },
  statVal: { fontSize: 22, fontFamily: "Inter_700Bold", color: T.text },
  statLbl: { fontSize: 11, fontFamily: "Inter_400Regular", color: T.textMuted },
  viewSessionsBtn: {
    flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: T.green + "14", borderRadius: 7,
    borderWidth: 1, borderColor: T.green + "45",
    paddingHorizontal: 14, paddingVertical: 13,
    marginTop: 10,
  },
  viewSessionsIconWrap: {
    width: 28, height: 28, borderRadius: 8,
    backgroundColor: T.green + "20",
    alignItems: "center", justifyContent: "center",
  },
  viewSessionsBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: T.text },

  goalPill: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: T.card, borderRadius: 7,
    borderWidth: 1, borderColor: T.green + "30",
    paddingVertical: 10, paddingHorizontal: 14, marginTop: 2,
  },
  goalPillText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: T.text },
  goalPillSub: { fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted },
  changeSummitBtn: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: T.greenDim, borderRadius: 4,
    borderWidth: 1, borderColor: T.green + "40",
    paddingHorizontal: 9, paddingVertical: 5,
  },
  changeSummitText: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: T.green },

  modeRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    marginTop: 8, paddingHorizontal: 2,
  },
  modeRowLabel: { fontSize: 13, fontFamily: "Inter_500Medium", color: T.textMuted },
  modePill: {
    flexDirection: "row",
    backgroundColor: T.surface,
    borderRadius: 9, borderWidth: 1, borderColor: T.border,
    padding: 3,
  },
  modeSeg: {
    paddingHorizontal: 14, paddingVertical: 6, borderRadius: 7.5,
  },
  modeSegActive: { backgroundColor: T.green },
  modeSegText: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: T.textMuted },
  modeSegTextActive: { color: T.bg, fontFamily: "Inter_700Bold" },

  actionList: { gap: 8 },
  actionRow: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: T.card, borderRadius: 7,
    borderWidth: 1, borderColor: T.cardBorder,
    paddingVertical: 14, paddingHorizontal: 16,
  },
  actionText: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular", color: T.text },
  actionSub: { fontSize: 11, fontFamily: "Inter_400Regular", color: T.textMuted, marginTop: 1 },
  restoreMsg: {
    flexDirection: "row", alignItems: "center", gap: 8,
    borderRadius: 6, padding: 12, borderWidth: 1,
  },
  restoreMsgText: { flex: 1, fontSize: 13, fontFamily: "Inter_400Regular" },

  achieveGrid: { gap: 10 },
  achieveRow: { flexDirection: "row", gap: 10 },
  achieveCard: {
    flex: 1,
    backgroundColor: T.card, borderRadius: 8,
    borderWidth: 1, borderColor: T.cardBorder,
    padding: 12, gap: 6, overflow: "hidden",
  },
  achieveCardPlaceholder: { flex: 1 },
  achieveCardTop: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", marginBottom: 2,
  },
  achieveIconWrap: { alignItems: "center", justifyContent: "center" },
  achieveTitle: { fontSize: 13, fontFamily: "Inter_700Bold", color: T.text },
  achieveDesc: { fontSize: 11, fontFamily: "Inter_400Regular", color: T.textMuted, lineHeight: 15 },
  achieveTierBadge: {
    paddingHorizontal: 7, paddingVertical: 3,
    borderRadius: 8,
  },
  achieveTierText: { fontSize: 9, fontFamily: "Inter_700Bold", letterSpacing: 0.5, textTransform: "uppercase" },

  historyCard: {
    backgroundColor: T.card, borderRadius: 8,
    borderWidth: 1, borderColor: T.cardBorder,
    padding: 14, gap: 12, overflow: "hidden",
  },
  historyTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  historyEmoji: { fontSize: 22 },
  historyMtn: { fontSize: 15, fontFamily: "Inter_700Bold", color: T.text },
  historyElev: { fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted, marginTop: 1 },
  historyDiffBadge: {
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 8, borderWidth: 1,
  },
  historyDiffText: { fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.3 },
  historyStatsRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: T.surface, borderRadius: 5, padding: 10,
  },
  historyStatItem: { flex: 1, alignItems: "center", gap: 2 },
  historyStatVal: { fontSize: 13, fontFamily: "Inter_700Bold", color: T.text },
  historyStatLbl: { fontSize: 9, fontFamily: "Inter_400Regular", color: T.textMuted, textAlign: "center" },
  historyStatDivider: { width: 1, height: 28, backgroundColor: T.border },
  lifetimeBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: T.greenDim, borderRadius: 6, padding: 10,
    borderWidth: 1, borderColor: T.green + "25",
  },
  lifetimeText: { flex: 1, fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted, lineHeight: 17 },

  readySubtext: { fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted, marginTop: -2, marginBottom: 2 },
  readyGrid: { gap: 8 },
  readyChip: {
    flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: T.card, borderRadius: 7,
    borderWidth: 1, borderColor: T.cardBorder,
    paddingVertical: 11, paddingHorizontal: 14,
  },
  readyChipEmoji: { fontSize: 20 },
  readyChipName: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: T.text },
  readyChipSub: { fontSize: 11, fontFamily: "Inter_400Regular", color: T.textMuted, marginTop: 1 },
  readyDiffBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  readyDiffText: { fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.3 },

  challengeSummaryRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: T.card, borderRadius: 8,
    borderWidth: 1, borderColor: T.green + "30",
    padding: 14, overflow: "hidden",
  },
  challengeSummaryItem: { flex: 1, alignItems: "center", gap: 3 },
  challengeSummaryVal: { fontSize: 16, fontFamily: "Inter_700Bold", color: T.text },
  challengeSummaryLbl: { fontSize: 10, fontFamily: "Inter_400Regular", color: T.textMuted, textAlign: "center" },
  challengeSummaryDivider: { width: 1, height: 32, backgroundColor: T.border },

  activeChallengeCard: {
    backgroundColor: T.card, borderRadius: 8,
    borderWidth: 1, borderColor: T.cardBorder,
    padding: 14, gap: 8, overflow: "hidden",
  },
  activeChallengeTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  activeChallengeIconWrap: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  activeChallengeTitle: { fontSize: 14, fontFamily: "Inter_700Bold", color: T.text },
  activeChallengeProgress: { fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted, marginTop: 2 },
  activeProgressBarTrack: {
    height: 6, borderRadius: 3,
    backgroundColor: T.surface,
    overflow: "hidden",
  },
  activeProgressBarFill: {
    height: 6, borderRadius: 3,
  },
  activeProgressPct: { fontSize: 11, fontFamily: "Inter_600SemiBold" },

  challengeCard: {
    backgroundColor: T.card, borderRadius: 8,
    borderWidth: 1, borderColor: T.cardBorder,
    padding: 14, gap: 10, overflow: "hidden",
  },
  challengeCardTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  challengeIconWrap: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  challengeTitle: { fontSize: 14, fontFamily: "Inter_700Bold", color: T.text },
  challengeDate: { fontSize: 11, fontFamily: "Inter_400Regular", color: T.textMuted, marginTop: 1 },
  challengeDiffBadge: {
    paddingHorizontal: 8, paddingVertical: 4,
    borderRadius: 8, borderWidth: 1,
  },
  challengeDiffText: { fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.3 },
  challengeStatsRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: T.surface, borderRadius: 5, padding: 10,
  },
  challengeStatItem: { flex: 1, alignItems: "center", gap: 2 },
  challengeStatVal: { fontSize: 13, fontFamily: "Inter_700Bold", color: T.text },
  challengeStatLbl: { fontSize: 9, fontFamily: "Inter_400Regular", color: T.textMuted, textAlign: "center" },
  challengeStatDivider: { width: 1, height: 28, backgroundColor: T.border },
  challengeBadgeRow: {
    flexDirection: "row", alignItems: "flex-start", gap: 7,
    paddingTop: 2,
  },
  challengeBadgeList: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 6 },
  challengeBadgeChip: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: T.surface, borderRadius: 8,
    paddingHorizontal: 7, paddingVertical: 4,
    borderWidth: 1, borderColor: T.border,
  },
  challengeBadgeEmoji: { fontSize: 13 },
  challengeBadgeLabel: { fontSize: 10, fontFamily: "Inter_400Regular", color: T.textMuted },

  appInfo: { alignItems: "center", gap: 6, paddingTop: 8, paddingBottom: 4 },
  appInfoText: { fontSize: 11, fontFamily: "Inter_400Regular", color: T.textMuted },
  legalLinks: { flexDirection: "row", alignItems: "center", gap: 8 },
  legalLink: { fontSize: 11, fontFamily: "Inter_400Regular", color: T.textDim, textDecorationLine: "underline" },
  legalDot: { fontSize: 11, color: T.textMuted },

  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)" },
  modalSheet: {
    backgroundColor: T.card,
    borderTopLeftRadius: 12, borderTopRightRadius: 12,
    borderWidth: 1, borderColor: T.border,
    padding: 20, gap: 12,
  },
  modalHandle: {
    width: 36, height: 4, borderRadius: 2,
    backgroundColor: T.border, alignSelf: "center", marginBottom: 4,
  },
  modalTitleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  modalIconBox: {
    width: 42, height: 42, borderRadius: 13,
    backgroundColor: T.blueDim,
    alignItems: "center", justifyContent: "center",
  },
  modalTitle: { fontSize: 17, fontFamily: "Inter_700Bold", color: T.text },
  modalSubtitle: { fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted },
  modalLabel: {
    fontSize: 11, fontFamily: "Inter_600SemiBold",
    color: T.textMuted, letterSpacing: 0.4, textTransform: "uppercase",
  },
  modalInput: {
    backgroundColor: T.surface, borderRadius: 12,
    borderWidth: 1, borderColor: T.border,
    paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, fontFamily: "Inter_400Regular", color: T.text,
  },
  errorRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  errorText: { fontSize: 13, fontFamily: "Inter_400Regular", color: T.orange },
  modalNote: {
    flexDirection: "row", alignItems: "flex-start", gap: 8,
    backgroundColor: T.surface, borderRadius: 5, padding: 10,
  },
  modalNoteText: { flex: 1, fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted, lineHeight: 17 },
  modalBtnRow: { flexDirection: "row", gap: 10 },
  cancelBtn: {
    flex: 1, paddingVertical: 13, borderRadius: 7,
    borderWidth: 1, borderColor: T.border,
    alignItems: "center", justifyContent: "center",
  },
  cancelText: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: T.textMuted },
  confirmBtn: { flex: 2, borderRadius: 7, overflow: "hidden" },
  confirmBtnGrad: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 8, paddingVertical: 13,
  },
  confirmText: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#fff" },
  syncErrorBanner: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: T.orange + "15", borderRadius: 5, padding: 10, marginBottom: 8,
  },
  syncErrorText: { flex: 1, fontSize: 12, fontFamily: "Inter_400Regular", color: T.orange },
  emptyState: { alignItems: "center", gap: 8, paddingVertical: 24, paddingHorizontal: 12 },
  emptyStateTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: T.textMuted, textAlign: "center" },
  emptyStateText: { fontSize: 13, fontFamily: "Inter_400Regular", color: T.textDim, textAlign: "center", lineHeight: 19 },
});
