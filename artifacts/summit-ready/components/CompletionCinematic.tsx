// ─────────────────────────────────────────────────────────────────────────────
// CompletionCinematic.tsx
//
// Fullscreen Modal — plays the completion MP4, then shows a stats overlay.
//
// Transition design:
//   • Modal is transparent so the handoff frame is briefly visible underneath
//   • The video fades IN from opacity 0 once it is ready to play
//   • This produces a seamless crossfade from frozen mountain shot → video
//   • No black flash, no jarring cut
//
// Video sizing:
//   • object-fit: cover / ResizeMode.COVER — fills edge-to-edge, no letterbox bars
//
// Video rendering split:
//   • Native → expo-av <Video>   (reliable sizing on device)
//   • Web    → plain <video>     (expo-av ignores flex dims on web and renders at
//                                 its intrinsic 1080px; HTML element honours 100%/cover)
//
// All animations use Reanimated (Animated.timing + useNativeDriver:true silently
// fails on Expo web preview).
// ─────────────────────────────────────────────────────────────────────────────

import { LinearGradient } from "expo-linear-gradient";
import { ResizeMode, Video } from "expo-av";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Modal,
  Platform,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "@/constants/theme";

// Metro resolves require() to:
//   native → numeric asset ID
//   web    → URL string
const COMPLETION_VIDEO = require("../assets/videos/completion.mp4");

// ─────────────────────────────────────────────────────────────────────────────

interface CompletionCinematicProps {
  visible: boolean;
  /**
   * Set true while the cinematic zoom is still playing (before visible becomes
   * true). Mounts a hidden <video preload="auto"> so the browser fully buffers
   * the MP4 during the ~8 s zoom, eliminating the decode-latency pause at the
   * moment of handoff.
   */
  preload?: boolean;
  expeditionName: string;
  /** Total elevation in metres, shown in the overlay */
  totalElevationM: number;
  /** Total distance from activities linked to this expedition */
  totalDistanceKm: number;
  /** Distinct expedition stages the user completed */
  summitNames: string[];
  /** Called once the user taps "Continue" — parent should dismiss */
  onContinue: () => void;
}

// ─────────────────────────────────────────────────────────────────────────────

export function CompletionCinematic(props: CompletionCinematicProps) {
  // Each open owns its media refs, callbacks and overlay state. Unmounting a
  // closed playthrough prevents late media events from affecting the next one.
  return (
    <>
      {Platform.OS === "web" && props.preload && !props.visible && (
        <video
          src={COMPLETION_VIDEO as string}
          style={{ position: "absolute", width: 0, height: 0, opacity: 0 }}
          preload="auto"
          muted
          playsInline
        />
      )}
      {props.visible && <CompletionCinematicPlayback {...props} />}
    </>
  );
}

function CompletionCinematicPlayback({
  visible,
  expeditionName,
  totalElevationM,
  totalDistanceKm,
  summitNames,
  onContinue,
}: CompletionCinematicProps) {
  const insets = useSafeAreaInsets();

  // Native video ref
  const nativeVideoRef = useRef<Video>(null);
  // Web video ref (typed as any to avoid importing DOM lib types)
  const webVideoRef = useRef<any>(null);

  // ── Video fade-in — starts at 0, animates to 1 when the video is ready ───
  const videoOpacity   = useSharedValue(0);
  const overlayOpacity = useSharedValue(0);

  const videoStyle   = useAnimatedStyle(() => ({ opacity: videoOpacity.value }));
  const overlayStyle = useAnimatedStyle(() => ({ opacity: overlayOpacity.value }));

  const [overlayMounted, setOverlayMounted] = useState(false);
  const playbackActiveRef                    = useRef(true);
  const overlayShownRef                      = useRef(false);
  const videoReadyRef                        = useRef(false);

  // ── Show overlay ──────────────────────────────────────────────────────────
  const triggerOverlay = useCallback(() => {
    if (!playbackActiveRef.current || overlayShownRef.current) return;
    overlayShownRef.current = true;
    setOverlayMounted(true);
    overlayOpacity.value = withTiming(1, { duration: 600 });
  }, []);

  // ── Fade video in once it is ready to play ────────────────────────────────
  const triggerVideoFadeIn = useCallback(() => {
    if (!playbackActiveRef.current || videoReadyRef.current) return;
    videoReadyRef.current = true;
    // 200 ms fade: quick crossfade — video is preloaded so it's ready instantly
    videoOpacity.value = withTiming(1, { duration: 200 });
  }, []);

  // ── Reset on every open ───────────────────────────────────────────────────
  useEffect(() => {
    playbackActiveRef.current = true;
    if (!visible) {
      videoOpacity.value   = 0;
      overlayOpacity.value = 0;
      setOverlayMounted(false);
      overlayShownRef.current = false;
      videoReadyRef.current   = false;
      return;
    }

    // Reset for new play-through
    videoOpacity.value   = 0;
    overlayOpacity.value = 0;
    setOverlayMounted(false);
    overlayShownRef.current = false;
    videoReadyRef.current   = false;

    // Seek native video to start
      nativeVideoRef.current?.setPositionAsync(0)?.catch(() => {});
    // Seek web video to start and play
    if (webVideoRef.current) {
      // Seeking can be unavailable while metadata is loading; that alone is
      // not playback failure. A rejected/thrown play, however, needs Continue.
      try { webVideoRef.current.currentTime = 0; } catch {}
      try {
        webVideoRef.current.play?.()?.catch(triggerOverlay);
      } catch {
        triggerOverlay();
      }
    }
    return () => { playbackActiveRef.current = false; };
  }, [visible, triggerOverlay]);

  // ── Native playback status ────────────────────────────────────────────────
  const handleNativeStatus = useCallback(
    (status: import("expo-av").AVPlaybackStatus) => {
      if (!status.isLoaded) {
        // isLoaded:false is also the normal loading state. Only an explicit
        // native media error is evidence that playback failed.
        if (status.error) triggerOverlay();
        return;
      }

      // Fade video in on first playing frame
      if (status.isPlaying) triggerVideoFadeIn();

      // Trigger overlay near end
      const pos = status.positionMillis ?? 0;
      const dur = status.durationMillis ?? 0;
      if ((dur > 0 && pos >= dur - 1000) || status.didJustFinish) {
        triggerOverlay();
      }
    },
    [triggerVideoFadeIn, triggerOverlay],
  );

  // ── Share ─────────────────────────────────────────────────────────────────
  const handleShare = useCallback(async () => {
    try {
      await Share.share({
        message:
          `🏔️ I just completed the ${expeditionName} expedition on SummitReady!\n` +
          `Elevation climbed: ${Math.round(totalElevationM).toLocaleString()}m\n` +
          `Distance covered: ${totalDistanceKm.toFixed(1)}km` +
          (summitNames.length > 0 ? `\nSummits climbed: ${summitNames.join(", ")}` : ""),
        title: "Expedition Complete!",
      });
    } catch {
      // cancelled
    }
  }, [expeditionName, summitNames, totalDistanceKm, totalElevationM]);

  // ─────────────────────────────────────────────────────────────────────────

  return (
    <>
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      hardwareAccelerated
      onRequestClose={onContinue}
    >
      {/*
       * Root is transparent so the handoff frame shows through during the
       * video fade-in, giving a seamless cinematic crossfade.
       */}
      <View style={styles.root}>

        {/* ── Video — fades in once ready, covers edge-to-edge ──────────── */}
        <Animated.View style={[StyleSheet.absoluteFill, videoStyle]}>
          {Platform.OS === "web" ? (
            // Native HTML <video>:
            //  • width/height 100% fill the container correctly (expo-av ignores flex)
            //  • object-fit: cover fills edge-to-edge, no letterbox bars
            <video
              ref={webVideoRef}
              src={COMPLETION_VIDEO as string}
              style={{
                width:     "100%",
                height:    "100%",
                objectFit: "cover",
                display:   "block",
              }}
              autoPlay={visible}
              playsInline
              controls={false}
              loop={false}
              muted={false}
              onError={triggerOverlay}
              onCanPlay={triggerVideoFadeIn}
              onTimeUpdate={(e: any) => {
                const el  = e.currentTarget;
                const pos = el.currentTime * 1000;
                const dur = el.duration  * 1000;
                if (dur > 0 && pos >= dur - 1000) triggerOverlay();
              }}
              onEnded={triggerOverlay}
            />
          ) : (
            <Video
              ref={nativeVideoRef}
              source={COMPLETION_VIDEO}
              style={StyleSheet.absoluteFill}
              resizeMode={ResizeMode.COVER}
              shouldPlay={visible}
              isLooping={false}
              isMuted={false}
              onPlaybackStatusUpdate={handleNativeStatus}
              onError={triggerOverlay}
              useNativeControls={false}
            />
          )}
        </Animated.View>

        {/* ── Completion overlay ─────────────────────────────────────────── */}
        {overlayMounted && (
          <Animated.View
            style={[StyleSheet.absoluteFill, styles.overlayContainer, overlayStyle]}
            pointerEvents="box-none"
          >
            <LinearGradient
              colors={["transparent", "rgba(0,0,0,0.88)"]}
              style={StyleSheet.absoluteFill}
            />

            <View style={[styles.overlayContent, { paddingBottom: insets.bottom + 32 }]}>
              <Text style={styles.badge}>EXPEDITION COMPLETE</Text>

              <Text style={styles.overlayTitle}>{expeditionName}</Text>

              <View style={styles.statRow}>
                <Text style={styles.statValue}>
                  {Math.round(totalElevationM).toLocaleString()}m
                </Text>
                <Text style={styles.statLabel}>Total elevation climbed</Text>
              </View>

              <View style={styles.summaryRow}>
                <View style={styles.summaryStat}>
                  <Text style={styles.summaryValue}>{totalDistanceKm.toFixed(1)}km</Text>
                  <Text style={styles.summaryLabel}>Distance covered</Text>
                </View>
                <View style={styles.summaryDivider} />
                <View style={styles.summaryStat}>
                  <Text style={styles.summaryValue}>{summitNames.length}</Text>
                  <Text style={styles.summaryLabel}>
                    {summitNames.length === 1 ? "Summit climbed" : "Summits climbed"}
                  </Text>
                </View>
              </View>

              {summitNames.length > 0 && (
                <View style={styles.summitsCard}>
                  <Text style={styles.summitsHeading}>MOUNTAINS CLIMBED</Text>
                  <Text style={styles.summitsList}>{summitNames.join("  •  ")}</Text>
                </View>
              )}

              <TouchableOpacity
                style={styles.shareBtn}
                onPress={handleShare}
                activeOpacity={0.8}
              >
                <Text style={styles.shareBtnText}>🏆  Share Achievement</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.continueBtn}
                onPress={onContinue}
                activeOpacity={0.8}
              >
                <Text style={styles.continueBtnText}>Continue</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        )}
      </View>
    </Modal>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  root: {
    flex: 1,
    // Transparent — handoff frame visible underneath during video fade-in
  },

  // ── Overlay ────────────────────────────────────────────────────────────────
  overlayContainer: {
    justifyContent: "flex-end",
  },
  overlayContent: {
    alignItems:        "center",
    paddingHorizontal: 28,
    paddingTop:        32,
  },
  badge: {
    fontSize:          11,
    fontWeight:        "700",
    color:             T.green,
    letterSpacing:     2,
    borderWidth:       1,
    borderColor:       T.green,
    borderRadius:      20,
    paddingHorizontal: 12,
    paddingVertical:   4,
    marginBottom:      20,
    overflow:          "hidden",
  },
  overlayTitle: {
    fontSize:      28,
    fontWeight:    "800",
    color:         "#fff",
    textAlign:     "center",
    marginBottom:  24,
    letterSpacing: -0.5,
  },
  statRow: {
    alignItems:   "center",
    marginBottom: 18,
  },
  statValue: {
    fontSize:      52,
    fontWeight:    "800",
    color:         "#fff",
    letterSpacing: -2,
    lineHeight:    56,
  },
  statLabel: {
    fontSize:  14,
    color:     "rgba(255,255,255,0.55)",
    marginTop: 4,
  },
  divider: {
    width:           48,
    height:          1,
    backgroundColor: "rgba(255,255,255,0.15)",
    marginBottom:    28,
  },
  summaryRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  summaryStat: {
    flex: 1,
    alignItems: "center",
  },
  summaryValue: {
    color: "#fff",
    fontSize: 21,
    fontWeight: "800",
  },
  summaryLabel: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 11,
    marginTop: 3,
  },
  summaryDivider: {
    width: 1,
    height: 34,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  summitsCard: {
    width: "100%",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(61,211,127,0.28)",
    backgroundColor: "rgba(5,18,14,0.62)",
    alignItems: "center",
    marginBottom: 18,
  },
  summitsHeading: {
    color: T.green,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1.5,
    marginBottom: 5,
  },
  summitsList: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
    textAlign: "center",
  },
  shareBtn: {
    width:           "100%",
    height:          54,
    borderRadius:     7,
    backgroundColor: T.green,
    alignItems:      "center",
    justifyContent:  "center",
    marginBottom:    12,
  },
  shareBtnText: {
    fontSize:   17,
    fontWeight: "700",
    color:      "#000",
  },
  continueBtn: {
    width:           "100%",
    height:          54,
    borderRadius:     7,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems:      "center",
    justifyContent:  "center",
  },
  continueBtnText: {
    fontSize:   17,
    fontWeight: "600",
    color:      "#fff",
  },
});
